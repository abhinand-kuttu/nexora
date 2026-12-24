import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getActiveBusinessCookie, getUserMemberships } from "@/lib/data/workspace";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { encryptWhatsAppToken } from "@/lib/whatsapp/crypto";
import {
  discoverMetaWhatsAppAccounts,
  exchangeMetaOAuthCode,
  getMetaOAuthAppConfig,
  isWhatsAppIntegrationPaused,
  resolveMatchedWhatsAppAccount,
  verifySignedOAuthState,
  WHATSAPP_OAUTH_STATE_COOKIE,
  WHATSAPP_PAUSED_MESSAGE,
} from "@/lib/whatsapp/oauth";
import type { Json } from "@/types/database";

function redirectWithClearedCookie(targetUrl: URL): NextResponse {
  const response = NextResponse.redirect(targetUrl);
  response.cookies.set(WHATSAPP_OAUTH_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}

function redirectError(baseUrl: string, message: string): NextResponse {
  const target = new URL("/dashboard/settings/whatsapp", baseUrl);
  target.searchParams.set("wa_error", message);
  return redirectWithClearedCookie(target);
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const oauthConfig = getMetaOAuthAppConfig(origin);
  const redirectBaseUrl = oauthConfig.appUrl || origin;

  if (!isSupabaseConfigured()) {
    return redirectWithClearedCookie(
      new URL("/login?error=supabase_not_configured", redirectBaseUrl)
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return redirectWithClearedCookie(
      new URL("/login?next=/dashboard/settings/whatsapp", redirectBaseUrl)
    );
  }

  const memberships = await getUserMemberships(user.id);
  if (memberships.length === 0) {
    return redirectWithClearedCookie(new URL("/onboarding", redirectBaseUrl));
  }

  const [cookieBusinessId, profileRes, cookieStore] = await Promise.all([
    getActiveBusinessCookie(),
    supabase
      .from("profiles")
      .select("default_business_id")
      .eq("id", user.id)
      .maybeSingle(),
    cookies(),
  ]);

  const preferredId =
    cookieBusinessId ?? profileRes.data?.default_business_id ?? null;
  const activeMembership =
    memberships.find((m) => m.business_id === preferredId) ?? memberships[0];

  if (
    activeMembership.role !== "owner" &&
    activeMembership.role !== "admin"
  ) {
    return redirectError(
      redirectBaseUrl,
      "Only business owners or admins can complete a WhatsApp Business connection."
    );
  }

  if (isWhatsAppIntegrationPaused()) {
    return redirectError(redirectBaseUrl, WHATSAPP_PAUSED_MESSAGE);
  }

  const metaError =
    searchParams.get("error_description") ||
    searchParams.get("error_message") ||
    searchParams.get("error");
  if (metaError) {
    return redirectError(
      redirectBaseUrl,
      `Meta WhatsApp authorization was cancelled or rejected: ${metaError}`
    );
  }

  const stateParam = searchParams.get("state") ?? "";
  const nonceCookie = cookieStore.get(WHATSAPP_OAUTH_STATE_COOKIE)?.value;
  if (!nonceCookie) {
    return redirectError(
      redirectBaseUrl,
      "WhatsApp OAuth session cookie is missing or expired. Please start the connection again."
    );
  }

  let verifiedState: ReturnType<typeof verifySignedOAuthState> = null;
  try {
    verifiedState = verifySignedOAuthState(stateParam, {
      businessId: activeMembership.business_id,
      userId: user.id,
      nonce: nonceCookie,
    });
  } catch {
    return redirectError(
      redirectBaseUrl,
      "Server OAuth state verification secret is not configured."
    );
  }

  if (!verifiedState) {
    return redirectError(
      redirectBaseUrl,
      "WhatsApp OAuth CSRF check failed or workspace changed during login. Please try again."
    );
  }

  const code = (searchParams.get("code") ?? "").trim();
  if (!code) {
    return redirectError(
      redirectBaseUrl,
      "Meta did not return an authorization code. Please try connecting again."
    );
  }

  if (!oauthConfig.configured || !oauthConfig.encryptionConfigured) {
    return redirectError(
      redirectBaseUrl,
      "Meta OAuth app or token encryption key is not configured on the server."
    );
  }

  const businessId = activeMembership.business_id;
  const nowIso = new Date().toISOString();

  try {
    const tokenResult = await exchangeMetaOAuthCode({
      code,
      redirectUri: oauthConfig.redirectUri,
      originFallback: redirectBaseUrl,
    });

    const discovery = await discoverMetaWhatsAppAccounts(
      tokenResult.accessToken,
      { originFallback: redirectBaseUrl }
    );

    if (discovery.accounts.length === 0) {
      const noAccountError =
        "No WhatsApp Business phone numbers were found on the authorized Meta account.";
      const baseErrorPayload = {
        business_id: businessId,
        status: "error" as const,
        connection_method: "oauth" as const,
        meta_user_id: discovery.metaUserId,
        waba_id: null,
        waba_name: null,
        phone_number_id: null,
        display_phone_number: null,
        verified_name: null,
        quality_rating: null,
        available_accounts: [] as Json,
        encrypted_access_token: null,
        token_iv: null,
        token_auth_tag: null,
        token_expires_at: null,
        connected_by: user.id,
        last_error: noAccountError,
      };
      const { error: noAccountUpsertError } = await supabase
        .from("whatsapp_connections")
        .upsert(
          {
            ...baseErrorPayload,
            meta_business_id: null,
            meta_business_name: null,
          },
          { onConflict: "business_id" }
        );
      if (
        noAccountUpsertError &&
        (noAccountUpsertError.code === "PGRST204" ||
          noAccountUpsertError.code === "42703")
      ) {
        await supabase
          .from("whatsapp_connections")
          .upsert(baseErrorPayload, { onConflict: "business_id" });
      }
      return redirectError(redirectBaseUrl, noAccountError);
    }

    const encrypted = encryptWhatsAppToken(tokenResult.accessToken);
    const singleMatch = resolveMatchedWhatsAppAccount(discovery.accounts);

    const baseConnectionPayload = {
      business_id: businessId,
      status: singleMatch
        ? ("connected" as const)
        : ("pending_selection" as const),
      connection_method: "oauth" as const,
      meta_user_id: discovery.metaUserId,
      waba_id: singleMatch ? singleMatch.waba.wabaId : null,
      waba_name: singleMatch ? singleMatch.waba.wabaName : null,
      phone_number_id: singleMatch ? singleMatch.phone.phoneNumberId : null,
      display_phone_number: singleMatch
        ? singleMatch.phone.displayPhoneNumber
        : null,
      verified_name: singleMatch ? singleMatch.phone.verifiedName : null,
      quality_rating: singleMatch ? singleMatch.phone.qualityRating : null,
      available_accounts: discovery.accounts as unknown as Json,
      encrypted_access_token: encrypted.encryptedAccessToken,
      token_iv: encrypted.tokenIv,
      token_auth_tag: encrypted.tokenAuthTag,
      token_expires_at: tokenResult.tokenExpiresAt,
      connected_by: user.id,
      connected_at: singleMatch ? nowIso : null,
      disconnected_at: null,
      last_error: null,
    };

    let { error: upsertError } = await supabase
      .from("whatsapp_connections")
      .upsert(
        {
          ...baseConnectionPayload,
          meta_business_id: singleMatch?.waba.metaBusinessId ?? null,
          meta_business_name: singleMatch?.waba.metaBusinessName ?? null,
        },
        { onConflict: "business_id" }
      );

    if (
      upsertError &&
      (upsertError.code === "PGRST204" || upsertError.code === "42703")
    ) {
      const fallback = await supabase
        .from("whatsapp_connections")
        .upsert(baseConnectionPayload, { onConflict: "business_id" });
      upsertError = fallback.error;
    }

    if (upsertError) {
      return redirectError(redirectBaseUrl, upsertError.message);
    }

    const successTarget = new URL(
      "/dashboard/settings/whatsapp",
      redirectBaseUrl
    );
    if (singleMatch) {
      successTarget.searchParams.set("wa_connected", "1");
    } else {
      successTarget.searchParams.set("wa_status", "pending_selection");
    }
    return redirectWithClearedCookie(successTarget);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Unable to complete Meta WhatsApp OAuth connection.";
    return redirectError(redirectBaseUrl, message);
  }
}

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { getActiveBusinessCookie, getUserMemberships } from "@/lib/data/workspace";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  buildMetaOAuthAuthorizeUrl,
  createSignedOAuthState,
  getMetaOAuthAppConfig,
  isWhatsAppIntegrationPaused,
  WHATSAPP_OAUTH_STATE_COOKIE,
  WHATSAPP_OAUTH_STATE_TTL_MS,
  WHATSAPP_PAUSED_MESSAGE,
} from "@/lib/whatsapp/oauth";

function settingsErrorRedirect(
  baseUrl: string,
  message: string
): NextResponse {
  const target = new URL("/dashboard/settings/whatsapp", baseUrl);
  target.searchParams.set("wa_error", message);
  return NextResponse.redirect(target);
}

export async function GET(request: NextRequest) {
  const { origin } = new URL(request.url);
  const oauthConfig = getMetaOAuthAppConfig(origin);
  const redirectBaseUrl = oauthConfig.appUrl || origin;

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(
      new URL("/login?error=supabase_not_configured", redirectBaseUrl)
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.redirect(
      new URL("/login?next=/dashboard/settings/whatsapp", redirectBaseUrl)
    );
  }

  const memberships = await getUserMemberships(user.id);
  if (memberships.length === 0) {
    return NextResponse.redirect(new URL("/onboarding", redirectBaseUrl));
  }

  const [cookieBusinessId, profileRes] = await Promise.all([
    getActiveBusinessCookie(),
    supabase
      .from("profiles")
      .select("default_business_id")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  const preferredId =
    cookieBusinessId ?? profileRes.data?.default_business_id ?? null;
  const activeMembership =
    memberships.find((m) => m.business_id === preferredId) ?? memberships[0];

  if (
    activeMembership.role !== "owner" &&
    activeMembership.role !== "admin"
  ) {
    return settingsErrorRedirect(
      redirectBaseUrl,
      "Only business owners or admins can connect a WhatsApp Business Account."
    );
  }

  if (isWhatsAppIntegrationPaused()) {
    return settingsErrorRedirect(redirectBaseUrl, WHATSAPP_PAUSED_MESSAGE);
  }

  if (!oauthConfig.configured) {
    return settingsErrorRedirect(
      redirectBaseUrl,
      `Meta OAuth app is not configured on the server. Missing: ${oauthConfig.missingVars.join(", ")}.`
    );
  }

  if (!oauthConfig.encryptionConfigured) {
    return settingsErrorRedirect(
      redirectBaseUrl,
      "Server encryption key (WHATSAPP_TOKEN_ENCRYPTION_KEY) is not configured."
    );
  }

  // Ensure request cookies are awaited per Next.js 16 async cookies convention
  await cookies();

  const { state, payload } = createSignedOAuthState({
    businessId: activeMembership.business_id,
    userId: user.id,
  });

  const authorizeUrl = buildMetaOAuthAuthorizeUrl({
    config: oauthConfig,
    state,
  });

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(WHATSAPP_OAUTH_STATE_COOKIE, payload.nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(WHATSAPP_OAUTH_STATE_TTL_MS / 1000),
  });

  return response;
}

import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isValidUuid } from "@/lib/validation";
import { isWhatsAppTokenEncryptionConfigured } from "./crypto";
import type {
  WhatsAppDiscoveredPhoneNumber,
  WhatsAppDiscoveredWaba,
} from "@/types/nexora";

export const WHATSAPP_OAUTH_STATE_COOKIE = "nexora_wa_oauth_state";
export const WHATSAPP_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
export const WHATSAPP_PAUSED_MESSAGE =
  "WhatsApp integration is currently paused. Live Meta API calls and automated deliveries are disabled.";

const META_NUMERIC_ID_REGEX = /^\d{5,32}$/;

/**
 * Validates that a Meta Graph object ID (e.g., WABA ID or Phone Number ID)
 * is a strictly numeric string of 5–32 digits before interpolating into Graph URLs.
 */
export function isValidMetaNumericId(value: string): boolean {
  return META_NUMERIC_ID_REGEX.test(value.trim());
}

export interface MetaOAuthAppConfig {
  configured: boolean;
  missingVars: string[];
  appId: string;
  appSecret: string;
  embeddedSignupConfigId: string;
  appUrl: string;
  redirectUri: string;
  apiVersion: string;
  encryptionConfigured: boolean;
}

export interface WhatsAppOAuthStatePayload {
  nonce: string;
  businessId: string;
  userId: string;
  issuedAt: number;
}

export interface MetaOAuthTokenResult {
  accessToken: string;
  expiresIn: number | null;
  tokenExpiresAt: string | null;
}

export interface MetaWhatsAppDiscoveryResult {
  metaUserId: string | null;
  accounts: WhatsAppDiscoveredWaba[];
}

/**
 * Global safety kill-switch. Defaults to paused (true) unless explicitly set to "false".
 */
export function isWhatsAppIntegrationPaused(): boolean {
  return process.env.WHATSAPP_INTEGRATION_PAUSED !== "false";
}

export function getMetaOAuthAppConfig(
  originFallback?: string
): MetaOAuthAppConfig {
  const appId = (process.env.NEXT_PUBLIC_META_APP_ID ?? "").trim();
  const appSecret = (process.env.META_APP_SECRET ?? "").trim();
  const embeddedSignupConfigId = (
    process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID ?? ""
  ).trim();
  const rawAppUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    originFallback ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  const apiVersion =
    (process.env.WHATSAPP_API_VERSION ?? "").trim() || "v21.0";
  const encryptionConfigured = isWhatsAppTokenEncryptionConfigured();

  const missingVars: string[] = [];
  if (!appId) missingVars.push("NEXT_PUBLIC_META_APP_ID");
  if (!appSecret) missingVars.push("META_APP_SECRET");
  if (!rawAppUrl) missingVars.push("NEXT_PUBLIC_APP_URL");

  return {
    configured: missingVars.length === 0,
    missingVars,
    appId,
    appSecret,
    embeddedSignupConfigId,
    appUrl: rawAppUrl,
    redirectUri: rawAppUrl
      ? `${rawAppUrl}/api/whatsapp/oauth/callback`
      : "",
    apiVersion,
    encryptionConfigured,
  };
}

function getOAuthStateSigningSecret(): string {
  const secret = (
    process.env.META_APP_SECRET ??
    process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY ??
    ""
  ).trim();
  if (!secret) {
    throw new Error(
      "Missing server signing secret (META_APP_SECRET or WHATSAPP_TOKEN_ENCRYPTION_KEY) for WhatsApp OAuth state."
    );
  }
  return secret;
}

export function createSignedOAuthStateWithSecret(
  params: {
    businessId: string;
    userId: string;
    nonce?: string;
    issuedAt?: number;
  },
  secret: string
): { state: string; payload: WhatsAppOAuthStatePayload } {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret) {
    throw new Error("OAuth state signing secret cannot be empty.");
  }
  if (!isValidUuid(params.businessId) || !isValidUuid(params.userId)) {
    throw new Error("Invalid businessId or userId for OAuth state.");
  }

  const payload: WhatsAppOAuthStatePayload = {
    nonce: params.nonce ?? randomBytes(16).toString("hex"),
    businessId: params.businessId,
    userId: params.userId,
    issuedAt: params.issuedAt ?? Date.now(),
  };

  const encodedPayload = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");
  const signature = createHmac("sha256", trimmedSecret)
    .update(encodedPayload)
    .digest("base64url");

  return {
    state: `${encodedPayload}.${signature}`,
    payload,
  };
}

export function verifySignedOAuthStateWithSecret(
  state: string,
  secret: string,
  expected: {
    businessId: string;
    userId: string;
    nonce?: string;
    nowMs?: number;
    maxAgeMs?: number;
  }
): WhatsAppOAuthStatePayload | null {
  const trimmedSecret = secret.trim();
  if (!trimmedSecret || !state) return null;

  const parts = state.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, receivedSig] = parts;
  if (!encodedPayload || !receivedSig) return null;

  const expectedSig = createHmac("sha256", trimmedSecret)
    .update(encodedPayload)
    .digest("base64url");

  const expectedBuf = Buffer.from(expectedSig, "utf8");
  const receivedBuf = Buffer.from(receivedSig, "utf8");
  if (
    expectedBuf.length !== receivedBuf.length ||
    !timingSafeEqual(expectedBuf, receivedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as Partial<WhatsAppOAuthStatePayload>;

    if (
      typeof parsed.nonce !== "string" ||
      parsed.nonce.length < 16 ||
      typeof parsed.businessId !== "string" ||
      typeof parsed.userId !== "string" ||
      typeof parsed.issuedAt !== "number" ||
      !Number.isFinite(parsed.issuedAt)
    ) {
      return null;
    }

    if (
      parsed.businessId !== expected.businessId ||
      parsed.userId !== expected.userId
    ) {
      return null;
    }

    if (expected.nonce && parsed.nonce !== expected.nonce) {
      return null;
    }

    const nowMs = expected.nowMs ?? Date.now();
    const maxAgeMs = expected.maxAgeMs ?? WHATSAPP_OAUTH_STATE_TTL_MS;
    if (parsed.issuedAt > nowMs + 60_000 || nowMs - parsed.issuedAt > maxAgeMs) {
      return null;
    }

    return {
      nonce: parsed.nonce,
      businessId: parsed.businessId,
      userId: parsed.userId,
      issuedAt: parsed.issuedAt,
    };
  } catch {
    return null;
  }
}

export function createSignedOAuthState(params: {
  businessId: string;
  userId: string;
  nonce?: string;
}): { state: string; payload: WhatsAppOAuthStatePayload } {
  return createSignedOAuthStateWithSecret(params, getOAuthStateSigningSecret());
}

export function verifySignedOAuthState(
  state: string,
  expected: {
    businessId: string;
    userId: string;
    nonce?: string;
    nowMs?: number;
  }
): WhatsAppOAuthStatePayload | null {
  return verifySignedOAuthStateWithSecret(
    state,
    getOAuthStateSigningSecret(),
    expected
  );
}

export function buildMetaOAuthAuthorizeUrl({
  config,
  state,
}: {
  config: MetaOAuthAppConfig;
  state: string;
}): string {
  const url = new URL(
    `https://www.facebook.com/${encodeURIComponent(
      config.apiVersion
    )}/dialog/oauth`
  );
  url.searchParams.set("client_id", config.appId);
  url.searchParams.set("redirect_uri", config.redirectUri);
  url.searchParams.set("state", state);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "whatsapp_business_management,whatsapp_business_messaging"
  );

  if (config.embeddedSignupConfigId) {
    url.searchParams.set("config_id", config.embeddedSignupConfigId);
    url.searchParams.set("override_default_response_type", "true");
    url.searchParams.set(
      "extras",
      JSON.stringify({
        setup: {},
        featureType: "",
        sessionInfoVersion: "3",
      })
    );
  }

  return url.toString();
}

export async function exchangeMetaOAuthCode({
  code,
  redirectUri,
  originFallback,
}: {
  code: string;
  redirectUri?: string;
  originFallback?: string;
}): Promise<MetaOAuthTokenResult> {
  const cfg = getMetaOAuthAppConfig(originFallback);
  if (!cfg.appId || !cfg.appSecret) {
    throw new Error(
      "Meta OAuth app credentials (NEXT_PUBLIC_META_APP_ID, META_APP_SECRET) are not configured."
    );
  }

  const body = new URLSearchParams({
    client_id: cfg.appId,
    client_secret: cfg.appSecret,
    code: code.trim(),
  });
  if (redirectUri?.trim()) {
    body.set("redirect_uri", redirectUri.trim());
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(
    cfg.apiVersion
  )}/oauth/access_token`;

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: body.toString(),
    cache: "no-store",
  });

  const json = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: { message?: string };
  };

  if (!response.ok || !json.access_token) {
    throw new Error(
      json.error?.message ||
        `Meta OAuth code exchange failed (HTTP ${response.status}).`
    );
  }

  const expiresIn =
    typeof json.expires_in === "number" && Number.isFinite(json.expires_in)
      ? json.expires_in
      : null;

  return {
    accessToken: json.access_token,
    expiresIn,
    tokenExpiresAt: expiresIn
      ? new Date(Date.now() + expiresIn * 1000).toISOString()
      : null,
  };
}

interface RawMetaPhoneNumber {
  id?: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
}

interface RawMetaWaba {
  id?: string;
  name?: string;
  phone_numbers?: { data?: RawMetaPhoneNumber[] };
}

function mergeWabaIntoMap(
  map: Map<string, WhatsAppDiscoveredWaba>,
  raw: RawMetaWaba,
  metaBusiness?: { id?: string | null; name?: string | null }
) {
  const wabaId = (raw.id ?? "").trim();
  if (!wabaId) return;

  const existing = map.get(wabaId) ?? {
    wabaId,
    wabaName: (raw.name ?? "").trim() || `WhatsApp Business (${wabaId})`,
    metaBusinessId: null,
    metaBusinessName: null,
    phoneNumbers: [],
  };

  if (raw.name?.trim()) {
    existing.wabaName = raw.name.trim();
  }

  const bizId = metaBusiness?.id?.trim();
  if (bizId && !existing.metaBusinessId) {
    existing.metaBusinessId = bizId;
  }

  const bizName = metaBusiness?.name?.trim();
  if (bizName && !existing.metaBusinessName) {
    existing.metaBusinessName = bizName;
  }

  const seenPhoneIds = new Set(
    existing.phoneNumbers.map((p) => p.phoneNumberId)
  );
  for (const phone of raw.phone_numbers?.data ?? []) {
    const phoneId = (phone.id ?? "").trim();
    if (!phoneId || seenPhoneIds.has(phoneId)) continue;
    seenPhoneIds.add(phoneId);
    const parsed: WhatsAppDiscoveredPhoneNumber = {
      phoneNumberId: phoneId,
      displayPhoneNumber:
        (phone.display_phone_number ?? "").trim() || phoneId,
      verifiedName: phone.verified_name?.trim() || null,
      qualityRating: phone.quality_rating?.trim() || null,
    };
    existing.phoneNumbers.push(parsed);
  }

  map.set(wabaId, existing);
}

/**
 * Discovers owned and shared WhatsApp Business Accounts (WABAs) and phone numbers
 * for an authorized user token using read-only Meta Graph metadata endpoints.
 */
export async function discoverMetaWhatsAppAccounts(
  accessToken: string,
  hints?: {
    hintBusinessId?: string;
    hintWabaId?: string;
    hintPhoneNumberId?: string;
    originFallback?: string;
  }
): Promise<MetaWhatsAppDiscoveryResult> {
  const cfg = getMetaOAuthAppConfig(hints?.originFallback);
  const apiBase = `https://graph.facebook.com/${encodeURIComponent(
    cfg.apiVersion
  )}`;
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
  };

  let metaUserId: string | null = null;
  try {
    const meRes = await fetch(`${apiBase}/me?fields=id,name`, {
      method: "GET",
      headers: authHeaders,
      cache: "no-store",
    });
    if (meRes.ok) {
      const meJson = (await meRes.json().catch(() => ({}))) as { id?: string };
      metaUserId = meJson.id?.trim() || null;
    }
  } catch {
    // Non-fatal metadata enrichment
  }

  const wabaMap = new Map<string, WhatsAppDiscoveredWaba>();
  const wabaIdsNeedingPhoneFetch = new Set<string>();

  const rawHintBusinessId = hints?.hintBusinessId?.trim();
  const rawHintWabaId = hints?.hintWabaId?.trim();
  const rawHintPhoneId = hints?.hintPhoneNumberId?.trim();
  const hintBusinessId =
    rawHintBusinessId && isValidMetaNumericId(rawHintBusinessId)
      ? rawHintBusinessId
      : undefined;
  const hintWabaId =
    rawHintWabaId && isValidMetaNumericId(rawHintWabaId)
      ? rawHintWabaId
      : undefined;
  const hintPhoneId =
    rawHintPhoneId && isValidMetaNumericId(rawHintPhoneId)
      ? rawHintPhoneId
      : undefined;

  if (hintWabaId) {
    wabaIdsNeedingPhoneFetch.add(hintWabaId);
  }

  // 1. Discover via /me/businesses (owned + client shared WABAs)
  try {
    const bizFields =
      "id,name,owned_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name,quality_rating}},client_whatsapp_business_accounts{id,name,phone_numbers{id,display_phone_number,verified_name,quality_rating}}";
    const bizRes = await fetch(
      `${apiBase}/me/businesses?fields=${encodeURIComponent(bizFields)}`,
      {
        method: "GET",
        headers: authHeaders,
        cache: "no-store",
      }
    );
    if (bizRes.ok) {
      const bizJson = (await bizRes.json().catch(() => ({}))) as {
        data?: Array<{
          id?: string;
          name?: string;
          owned_whatsapp_business_accounts?: { data?: RawMetaWaba[] };
          client_whatsapp_business_accounts?: { data?: RawMetaWaba[] };
        }>;
      };
      for (const biz of bizJson.data ?? []) {
        const metaBusiness = {
          id: biz.id?.trim() || null,
          name: biz.name?.trim() || null,
        };
        for (const waba of biz.owned_whatsapp_business_accounts?.data ?? []) {
          mergeWabaIntoMap(wabaMap, waba, metaBusiness);
        }
        for (const waba of biz.client_whatsapp_business_accounts?.data ?? []) {
          mergeWabaIntoMap(wabaMap, waba, metaBusiness);
        }
      }
    }
  } catch {
    // Continue to debug_token discovery
  }

  // 2. Discover granular WABA target_ids granted during Embedded Signup via /debug_token
  if (cfg.appId && cfg.appSecret) {
    try {
      const appAccessToken = `${cfg.appId}|${cfg.appSecret}`;
      const debugUrl = new URL(`${apiBase}/debug_token`);
      debugUrl.searchParams.set("input_token", accessToken);
      debugUrl.searchParams.set("access_token", appAccessToken);

      const debugRes = await fetch(debugUrl.toString(), {
        method: "GET",
        cache: "no-store",
      });
      if (debugRes.ok) {
        const debugJson = (await debugRes.json().catch(() => ({}))) as {
          data?: {
            user_id?: string;
            granular_scopes?: Array<{
              scope?: string;
              target_ids?: string[];
            }>;
          };
        };
        if (!metaUserId && debugJson.data?.user_id) {
          metaUserId = debugJson.data.user_id.trim() || null;
        }
        for (const gs of debugJson.data?.granular_scopes ?? []) {
          if (
            gs.scope === "whatsapp_business_management" ||
            gs.scope === "whatsapp_business_messaging"
          ) {
            for (const targetId of gs.target_ids ?? []) {
              const trimmedId = targetId.trim();
              if (
                trimmedId &&
                isValidMetaNumericId(trimmedId) &&
                !wabaMap.has(trimmedId)
              ) {
                wabaIdsNeedingPhoneFetch.add(trimmedId);
              }
            }
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  // 3. Fetch phone numbers for any discovered/hinted WABA not yet hydrated
  for (const wabaId of wabaIdsNeedingPhoneFetch) {
    if (wabaMap.has(wabaId) && (wabaMap.get(wabaId)?.phoneNumbers.length ?? 0) > 0) {
      continue;
    }
    try {
      const wabaFields =
        "id,name,phone_numbers{id,display_phone_number,verified_name,quality_rating}";
      const wabaRes = await fetch(
        `${apiBase}/${encodeURIComponent(wabaId)}?fields=${encodeURIComponent(
          wabaFields
        )}`,
        {
          method: "GET",
          headers: authHeaders,
          cache: "no-store",
        }
      );
      if (wabaRes.ok) {
        const wabaJson = (await wabaRes.json().catch(() => ({}))) as RawMetaWaba;
        mergeWabaIntoMap(wabaMap, { ...wabaJson, id: wabaJson.id ?? wabaId });
      }
    } catch {
      // Skip unreachable WABA
    }
  }

  // 4. If Embedded Signup provided a specific phoneNumberId hint that wasn't listed yet, query it directly
  if (hintPhoneId && hintWabaId) {
    const existingWaba = wabaMap.get(hintWabaId);
    const hasPhone = existingWaba?.phoneNumbers.some(
      (p) => p.phoneNumberId === hintPhoneId
    );
    if (!hasPhone) {
      try {
        const phoneRes = await fetch(
          `${apiBase}/${encodeURIComponent(
            hintPhoneId
          )}?fields=id,display_phone_number,verified_name,quality_rating`,
          {
            method: "GET",
            headers: authHeaders,
            cache: "no-store",
          }
        );
        if (phoneRes.ok) {
          const phoneJson = (await phoneRes
            .json()
            .catch(() => ({}))) as RawMetaPhoneNumber;
          mergeWabaIntoMap(wabaMap, {
            id: hintWabaId,
            name: existingWaba?.wabaName,
            phone_numbers: {
              data: [{ ...phoneJson, id: phoneJson.id ?? hintPhoneId }],
            },
          });
        }
      } catch {
        // Ignore if Meta rejected direct lookup
      }
    }
  }

  // 5. Enrich Meta Business Portfolio metadata from hintBusinessId when missing
  if (hintBusinessId && wabaMap.size > 0) {
    const existingBizMatch = Array.from(wabaMap.values()).find(
      (w) => w.metaBusinessId === hintBusinessId && Boolean(w.metaBusinessName)
    );
    let resolvedBizId = hintBusinessId;
    let resolvedBizName: string | null =
      existingBizMatch?.metaBusinessName ?? null;

    if (!resolvedBizName) {
      try {
        const bizRes = await fetch(
          `${apiBase}/${encodeURIComponent(hintBusinessId)}?fields=id,name`,
          {
            method: "GET",
            headers: authHeaders,
            cache: "no-store",
          }
        );
        if (bizRes.ok) {
          const bizJson = (await bizRes.json().catch(() => ({}))) as {
            id?: string;
            name?: string;
          };
          resolvedBizId = bizJson.id?.trim() || hintBusinessId;
          resolvedBizName = bizJson.name?.trim() || null;
        }
      } catch {
        // Non-fatal metadata enrichment
      }
    }

    for (const waba of wabaMap.values()) {
      const matchesHintBiz = waba.metaBusinessId === hintBusinessId;
      const matchesHintWaba = Boolean(hintWabaId && waba.wabaId === hintWabaId);
      const matchesHintPhone = Boolean(
        hintPhoneId &&
          waba.phoneNumbers.some((p) => p.phoneNumberId === hintPhoneId)
      );
      const singleUnattributedWaba =
        !waba.metaBusinessId && wabaMap.size === 1;

      if (
        matchesHintBiz ||
        (!waba.metaBusinessId &&
          (matchesHintWaba || matchesHintPhone || singleUnattributedWaba))
      ) {
        if (!waba.metaBusinessId) {
          waba.metaBusinessId = resolvedBizId;
        }
        if (resolvedBizName && !waba.metaBusinessName) {
          waba.metaBusinessName = resolvedBizName;
        }
      }
    }
  }

  const accounts = Array.from(wabaMap.values()).filter(
    (waba) => waba.phoneNumbers.length > 0
  );

  return {
    metaUserId,
    accounts,
  };
}

export function resolveMatchedWhatsAppAccount(
  accounts: WhatsAppDiscoveredWaba[],
  hintWabaId?: string,
  hintPhoneNumberId?: string,
  hintBusinessId?: string
): {
  waba: WhatsAppDiscoveredWaba;
  phone: WhatsAppDiscoveredPhoneNumber;
} | null {
  const cleanWabaId = hintWabaId?.trim();
  const cleanPhoneId = hintPhoneNumberId?.trim();
  const cleanBusinessId = hintBusinessId?.trim();

  if (cleanWabaId && cleanPhoneId) {
    const waba = accounts.find((a) => a.wabaId === cleanWabaId);
    const phone = waba?.phoneNumbers.find(
      (p) => p.phoneNumberId === cleanPhoneId
    );
    return waba && phone ? { waba, phone } : null;
  }

  if (cleanWabaId) {
    const waba = accounts.find((a) => a.wabaId === cleanWabaId);
    if (waba && waba.phoneNumbers.length === 1) {
      return { waba, phone: waba.phoneNumbers[0] };
    }
    return null;
  }

  if (cleanPhoneId) {
    for (const waba of accounts) {
      const phone = waba.phoneNumbers.find(
        (p) => p.phoneNumberId === cleanPhoneId
      );
      if (phone) {
        return { waba, phone };
      }
    }
    return null;
  }

  if (cleanBusinessId) {
    const portfolioAccounts = accounts.filter(
      (a) => a.metaBusinessId === cleanBusinessId
    );
    const portfolioFlattened: Array<{
      waba: WhatsAppDiscoveredWaba;
      phone: WhatsAppDiscoveredPhoneNumber;
    }> = [];
    for (const waba of portfolioAccounts) {
      for (const phone of waba.phoneNumbers) {
        portfolioFlattened.push({ waba, phone });
      }
    }
    if (portfolioFlattened.length === 1) {
      return portfolioFlattened[0];
    }
    if (portfolioAccounts.length > 0) {
      return null;
    }
  }

  const flattened: Array<{
    waba: WhatsAppDiscoveredWaba;
    phone: WhatsAppDiscoveredPhoneNumber;
  }> = [];
  for (const waba of accounts) {
    for (const phone of waba.phoneNumbers) {
      flattened.push({ waba, phone });
    }
  }

  if (flattened.length === 1) {
    return flattened[0];
  }

  return null;
}

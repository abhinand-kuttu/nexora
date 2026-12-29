// ============================================================================
// NEXORA — PHASE 4: SCHEDULED MULTI-TENANT WHATSAPP MARKETING (EDGE FUNCTION)
// ============================================================================
// Triggered every 15 minutes by Supabase Cron (`*/15 * * * *`).
// Responsibilities:
//   1. Authenticate via timing-safe `x-cron-secret` (WHATSAPP_CRON_SECRET) or
//      service-role Bearer token.
//   2. Honor WHATSAPP_INTEGRATION_PAUSED kill-switch (paused unless === "false").
//   3. Query due approved, automated campaigns for active businesses.
//   4. Load ONLY each business's own `whatsapp_connections` row and decrypt its
//      AES-256-GCM access token with WebCrypto (zero cross-tenant fallback).
//   5. Enforce customer opt-in, active status, non-unsubscribed, valid E.164,
//      frequency cooldown (default 14 days), idempotency key, and batch cap (25).
//   6. Deliver via official Meta WhatsApp Business Cloud API (`type: "template"`)
//      and record results in `marketing_message_logs`, advancing `next_run_at`.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const DEFAULT_FREQUENCY_DAYS = 14;
const MAX_BATCH_PER_RUN = 25;
const OPTOUT_FOOTER = "Reply STOP to opt out";

interface TenantWhatsAppCredentials {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
  apiVersion: string;
}

interface WhatsAppConnectionDbRow {
  business_id: string;
  status: string;
  waba_id: string | null;
  phone_number_id: string | null;
  encrypted_access_token: string | null;
  token_iv: string | null;
  token_auth_tag: string | null;
  token_expires_at: string | null;
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

function normalizeWhatsAppPhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (!cleaned) return null;
  if (!cleaned.startsWith("+") && !cleaned.startsWith("00")) return null;
  const withPlus = cleaned.startsWith("00") ? `+${cleaned.slice(2)}` : cleaned;
  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) return null;
  return withPlus;
}

function isWithinCooldown(
  lastIso: string | null,
  frequencyDays: number,
  now: Date
): boolean {
  if (!lastIso) return false;
  const lastMs = Date.parse(lastIso);
  if (!Number.isFinite(lastMs)) return false;
  const safeDays = Math.max(1, Math.floor(frequencyDays || DEFAULT_FREQUENCY_DAYS));
  return now.getTime() - lastMs < safeDays * 86_400_000;
}

function computeCycleKey(referenceDate: Date, frequencyDays: number): string {
  const safeDays = Math.max(1, Math.floor(frequencyDays || DEFAULT_FREQUENCY_DAYS));
  const epochDay = Math.floor(referenceDate.getTime() / 86_400_000);
  const cycleIndex = Math.floor(epochDay / safeDays);
  const cycleStartIso = new Date(cycleIndex * safeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return `${safeDays}d-${cycleStartIso}`;
}

function buildMarketingPreview(params: {
  businessName: string;
  offerLabel: string;
  promoCode: string;
  promoMessage: string;
}): string {
  const cleanBusiness = params.businessName.trim() || "Nexora Business";
  const cleanOffer = params.offerLabel.trim();
  const cleanCode = params.promoCode.trim();
  const cleanMessage = params.promoMessage.trim();

  const lines = [
    cleanOffer ? `${cleanBusiness} — ${cleanOffer}` : cleanBusiness,
    cleanMessage,
  ];
  if (cleanCode) {
    lines.push(`Promo Code: ${cleanCode}`);
  }
  lines.push(OPTOUT_FOOTER);
  return lines.join("\n\n");
}

function buildMarketingTemplateBodyParameters(params: {
  businessName: string;
  offerLabel: string;
  promoCode: string;
  promoMessage: string;
}): string[] {
  const cleanBusiness = params.businessName.trim() || "Nexora Business";
  const cleanOffer = params.offerLabel.trim();
  const cleanCode = params.promoCode.trim();
  const cleanMessage = params.promoMessage.trim() || "Special offer available now.";

  let offerSummary = "Special Customer Offer";
  if (cleanOffer && cleanCode) {
    offerSummary = `${cleanOffer} (Code: ${cleanCode})`;
  } else if (cleanOffer) {
    offerSummary = cleanOffer;
  } else if (cleanCode) {
    offerSummary = `Use Code: ${cleanCode}`;
  }

  return [cleanBusiness, offerSummary, cleanMessage, OPTOUT_FOOTER];
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function decryptTokenWebCrypto(
  encryptedAccessToken: string,
  tokenIv: string,
  tokenAuthTag: string,
  secret: string
): Promise<string> {
  const normalizedSecret = secret.trim();
  if (!normalizedSecret) {
    throw new Error("Missing WHATSAPP_TOKEN_ENCRYPTION_KEY.");
  }

  const keyDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedSecret)
  );
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyDigest,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const iv = base64ToBytes(tokenIv.trim());
  const ciphertext = base64ToBytes(encryptedAccessToken.trim());
  const authTag = base64ToBytes(tokenAuthTag.trim());

  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error("Invalid encrypted WhatsApp token metadata.");
  }

  const combined = new Uint8Array(ciphertext.length + authTag.length);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 },
    cryptoKey,
    combined
  );
  const plaintext = new TextDecoder().decode(decryptedBuffer).trim();
  if (!plaintext) {
    throw new Error("Decrypted WhatsApp token is empty.");
  }
  return plaintext;
}

async function loadTenantCredentials(
  supabase: ReturnType<typeof createClient>,
  businessId: string,
  encryptionKey: string
): Promise<{ credentials: TenantWhatsAppCredentials | null; error?: string }> {
  const { data: conn, error } = await supabase
    .from("whatsapp_connections")
    .select(
      "business_id, status, waba_id, phone_number_id, encrypted_access_token, token_iv, token_auth_tag, token_expires_at"
    )
    .eq("business_id", businessId)
    .maybeSingle<WhatsAppConnectionDbRow>();

  if (error) {
    return { credentials: null, error: error.message };
  }

  if (
    !conn ||
    conn.status !== "connected" ||
    !conn.waba_id ||
    !conn.phone_number_id ||
    !conn.encrypted_access_token ||
    !conn.token_iv ||
    !conn.token_auth_tag
  ) {
    return {
      credentials: null,
      error: "Business does not have an active connected WhatsApp Business Account.",
    };
  }

  if (conn.token_expires_at) {
    const expMs = Date.parse(conn.token_expires_at);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return {
        credentials: null,
        error: "Business Meta WhatsApp access token has expired.",
      };
    }
  }

  try {
    const accessToken = await decryptTokenWebCrypto(
      conn.encrypted_access_token,
      conn.token_iv,
      conn.token_auth_tag,
      encryptionKey
    );
    const apiVersion =
      (Deno.env.get("WHATSAPP_API_VERSION") ?? "").trim() || "v21.0";

    return {
      credentials: {
        wabaId: conn.waba_id,
        phoneNumberId: conn.phone_number_id,
        accessToken,
        apiVersion,
      },
    };
  } catch {
    return {
      credentials: null,
      error: "Failed to decrypt business WhatsApp access token.",
    };
  }
}

async function sendMetaMarketingTemplate(params: {
  credentials: TenantWhatsAppCredentials;
  recipientE164: string;
  templateName: string;
  templateLanguage: string;
  bodyParameters: string[];
}): Promise<{
  ok: boolean;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
}> {
  const digits = params.recipientE164.slice(1);
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(
    params.credentials.apiVersion
  )}/${encodeURIComponent(params.credentials.phoneNumberId)}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.credentials.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: digits,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: params.templateLanguage },
          components: [
            {
              type: "body",
              parameters: params.bodyParameters.map((text) => ({
                type: "text",
                text,
              })),
            },
          ],
        },
      }),
    });

    const json = await response.json().catch(() => ({}));
    const messageId = json?.messages?.[0]?.id as string | undefined;

    if (response.ok && messageId) {
      return { ok: true, messageId };
    }

    const code = String(
      json?.error?.error_subcode ?? json?.error?.code ?? `HTTP_${response.status}`
    );
    const message =
      json?.error?.message ?? `Meta Graph API error (HTTP ${response.status})`;
    return {
      ok: false,
      errorCode: code,
      errorMessage: message,
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "NETWORK_ERROR",
      errorMessage: err instanceof Error ? err.message : "Network error",
    };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST" && req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  const cronSecret = (Deno.env.get("WHATSAPP_CRON_SECRET") ?? "").trim();

  const authHeader = (req.headers.get("authorization") ?? "").trim();
  const cronHeader = (req.headers.get("x-cron-secret") ?? "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const authorized =
    (Boolean(serviceRoleKey) &&
      timingSafeEqualStrings(bearerToken, serviceRoleKey)) ||
    (Boolean(cronSecret) && timingSafeEqualStrings(cronHeader, cronSecret));

  if (!authorized || !supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (Deno.env.get("WHATSAPP_INTEGRATION_PAUSED") !== "false") {
    return new Response(
      JSON.stringify({
        ok: true,
        paused: true,
        message: "WhatsApp integration is currently paused.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const encryptionKey = (Deno.env.get("WHATSAPP_TOKEN_ENCRYPTION_KEY") ?? "").trim();
  if (!encryptionKey) {
    return new Response(
      JSON.stringify({ error: "Missing WHATSAPP_TOKEN_ENCRYPTION_KEY secret." }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const summary = {
    checkedCampaigns: 0,
    sent: 0,
    skipped: 0,
    skippedNotConnected: 0,
    skippedChannelSms: 0,
    failed: 0,
  };

  const { data: dueCampaigns, error: campaignsErr } = await supabase
    .from("marketing_campaigns")
    .select(
      "id, business_id, title, template_name, template_language, promo_message, offer_label, promo_code, frequency_days, target_mode, selected_customer_ids, approval_status, automation_enabled, next_run_at, businesses(id, name, status)"
    )
    .eq("automation_enabled", true)
    .eq("approval_status", "approved")
    .or(`next_run_at.is.null,next_run_at.lte.${nowIso}`);

  if (campaignsErr) {
    return new Response(JSON.stringify({ error: campaignsErr.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  for (const campaign of dueCampaigns ?? []) {
    summary.checkedCampaigns += 1;
    const biz = Array.isArray(campaign.businesses)
      ? campaign.businesses[0]
      : campaign.businesses;
    if (!biz || biz.status !== "active") continue;

    const { data: prefsRow, error: prefsErr } = await supabase
      .from("notification_preferences")
      .select("*")
      .eq("business_id", biz.id)
      .maybeSingle();

    if (
      prefsErr &&
      prefsErr.code !== "PGRST204" &&
      prefsErr.code !== "42703" &&
      !prefsErr.message?.includes("schema cache")
    ) {
      summary.skipped += 1;
      continue;
    }

    if (prefsRow?.customer_notification_channel === "sms") {
      summary.skippedChannelSms += 1;
      continue;
    }

    const tenantCreds = await loadTenantCredentials(
      supabase,
      biz.id,
      encryptionKey
    );
    if (!tenantCreds.credentials) {
      summary.skippedNotConnected += 1;
      continue;
    }

    const { data: customers, error: custErr } = await supabase
      .from("customers")
      .select("id, full_name, phone, is_active, marketing_opt_in, marketing_unsubscribed_at")
      .eq("business_id", biz.id)
      .eq("is_active", true)
      .eq("marketing_opt_in", true)
      .is("marketing_unsubscribed_at", null);

    if (custErr) {
      summary.failed += 1;
      continue;
    }

    const selectedSet = new Set<string>(campaign.selected_customer_ids ?? []);
    const candidates: Array<{ id: string; e164Phone: string }> = [];

    for (const customer of customers ?? []) {
      if (campaign.target_mode === "selected" && !selectedSet.has(customer.id)) {
        continue;
      }
      const e164Phone = normalizeWhatsAppPhone(customer.phone ?? "");
      if (!e164Phone) {
        summary.skipped += 1;
        continue;
      }
      candidates.push({ id: customer.id, e164Phone });
    }

    const frequencyDays = Math.min(
      90,
      Math.max(7, Number(campaign.frequency_days) || DEFAULT_FREQUENCY_DAYS)
    );

    if (candidates.length > 0) {
      const cutoffIso = new Date(
        now.getTime() - frequencyDays * 86_400_000
      ).toISOString();

      const { data: recentLogs, error: logsErr } = await supabase
        .from("marketing_message_logs")
        .select("customer_id, status, sent_at, created_at")
        .eq("business_id", biz.id)
        .in("status", ["pending", "sent", "delivered"])
        .gte("created_at", cutoffIso);

      if (logsErr) {
        summary.failed += 1;
        continue;
      }

      const latestByCustomer = new Map<string, string>();
      for (const row of recentLogs ?? []) {
        const ts = row.sent_at ?? row.created_at;
        const prev = latestByCustomer.get(row.customer_id);
        if (!prev || ts > prev) {
          latestByCustomer.set(row.customer_id, ts);
        }
      }

      const eligibleBatch = candidates
        .filter((c) => {
          const inCooldown = isWithinCooldown(
            latestByCustomer.get(c.id) ?? null,
            frequencyDays,
            now
          );
          if (inCooldown) {
            summary.skipped += 1;
            return false;
          }
          return true;
        })
        .slice(0, MAX_BATCH_PER_RUN);

      const cycleKey = computeCycleKey(now, frequencyDays);
      const copyParams = {
        businessName: biz.name ?? "Nexora Business",
        offerLabel: campaign.offer_label ?? "",
        promoCode: campaign.promo_code ?? "",
        promoMessage: campaign.promo_message ?? "",
      };
      const renderedPreview = buildMarketingPreview(copyParams);
      const bodyParameters = buildMarketingTemplateBodyParameters(copyParams);

      for (const recipient of eligibleBatch) {
        const idempotencyKey = `mkt:${campaign.id}:${recipient.id}:${cycleKey}`;
        const { data: claimedLog, error: claimErr } = await supabase
          .from("marketing_message_logs")
          .insert({
            business_id: biz.id,
            campaign_id: campaign.id,
            customer_id: recipient.id,
            recipient_phone: recipient.e164Phone,
            cycle_key: cycleKey,
            idempotency_key: idempotencyKey,
            waba_id: tenantCreds.credentials.wabaId,
            phone_number_id: tenantCreds.credentials.phoneNumberId,
            status: "pending",
            rendered_preview: renderedPreview,
          })
          .select("id")
          .single();

        if (claimErr) {
          if (claimErr.code === "23505") {
            summary.skipped += 1;
          } else {
            summary.failed += 1;
          }
          continue;
        }

        const sendRes = await sendMetaMarketingTemplate({
          credentials: tenantCreds.credentials,
          recipientE164: recipient.e164Phone,
          templateName: campaign.template_name || "nexora_customer_promo",
          templateLanguage: campaign.template_language || "en_US",
          bodyParameters,
        });

        const finishedIso = new Date().toISOString();
        await supabase
          .from("marketing_message_logs")
          .update({
            status: sendRes.ok ? "sent" : "failed",
            provider_message_id: sendRes.messageId ?? null,
            error_code: sendRes.ok ? null : (sendRes.errorCode ?? "DELIVERY_FAILED"),
            error_message: sendRes.ok
              ? null
              : (sendRes.errorMessage ?? "WhatsApp marketing delivery failed."),
            sent_at: sendRes.ok ? finishedIso : null,
          })
          .eq("id", claimedLog.id)
          .eq("business_id", biz.id);

        if (sendRes.ok) {
          summary.sent += 1;
        } else {
          summary.failed += 1;
        }
      }
    }

    const nextRunAt = new Date(
      now.getTime() + frequencyDays * 86_400_000
    ).toISOString();

    await supabase
      .from("marketing_campaigns")
      .update({
        last_run_at: nowIso,
        next_run_at: nextRunAt,
      })
      .eq("id", campaign.id)
      .eq("business_id", biz.id);
  }

  return new Response(JSON.stringify({ ok: true, summary }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});

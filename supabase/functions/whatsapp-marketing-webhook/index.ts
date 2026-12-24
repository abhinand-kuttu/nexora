// ============================================================================
// NEXORA — PHASE 4: META WHATSAPP MARKETING WEBHOOK (EDGE FUNCTION)
// ============================================================================
// Handles:
//   1. GET: Meta webhook verification (`hub.mode === "subscribe"`, timing-safe
//      `hub.verify_token` vs WHATSAPP_WEBHOOK_VERIFY_TOKEN, echoes `hub.challenge`).
//   2. POST: Strict HMAC-SHA256 verification of `X-Hub-Signature-256` using
//      META_APP_SECRET (rejects unsigned/invalid payloads with 401).
//   3. Status updates (`sent` / `delivered` / `read` / `failed`) updating
//      `marketing_message_logs` by `provider_message_id`.
//   4. Incoming opt-out replies (`STOP`, `UNSUBSCRIBE`, `CANCEL`, `OPTOUT`)
//      matched by `metadata.phone_number_id` -> `whatsapp_connections` and
//      sender phone number, immediately setting `marketing_opt_in = false` and
//      `marketing_unsubscribed_at = now()` on matching customers for that tenant.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const OPT_OUT_KEYWORDS = new Set(["STOP", "UNSUBSCRIBE", "CANCEL", "OPTOUT"]);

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

async function verifyMetaWebhookSignature(
  rawBody: Uint8Array,
  signatureHeader: string,
  appSecret: string
): Promise<boolean> {
  const trimmedHeader = signatureHeader.trim();
  const trimmedSecret = appSecret.trim();
  if (!trimmedHeader.startsWith("sha256=") || !trimmedSecret) {
    return false;
  }

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(trimmedSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, rawBody);
  const expectedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const expectedHeader = `sha256=${expectedHex}`;
  return timingSafeEqualStrings(trimmedHeader.toLowerCase(), expectedHeader);
}

function normalizePhoneDigits(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("+")) return cleaned.slice(1).replace(/\D/g, "");
  if (cleaned.startsWith("00")) return cleaned.slice(2).replace(/\D/g, "");
  return cleaned.replace(/\D/g, "");
}

function isOptOutMessageText(rawText: string): boolean {
  const trimmed = rawText.trim().toUpperCase();
  if (!trimmed) return false;
  const compact = trimmed.replace(/[\s-]+/g, "");
  if (OPT_OUT_KEYWORDS.has(compact)) return true;

  const firstWord = trimmed.split(/\s+/)[0]?.replace(/[^A-Z]/g, "") ?? "";
  return OPT_OUT_KEYWORDS.has(firstWord);
}

function parseMetaTimestampIso(rawTimestamp?: string | number): string {
  if (rawTimestamp !== undefined && rawTimestamp !== null) {
    const num = Number(rawTimestamp);
    if (Number.isFinite(num) && num > 0) {
      const ms = num < 10_000_000_000 ? num * 1000 : num;
      return new Date(ms).toISOString();
    }
  }
  return new Date().toISOString();
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: {
        metadata?: {
          phone_number_id?: string;
          display_phone_number?: string;
        };
        statuses?: Array<{
          id?: string;
          status?: string;
          timestamp?: string | number;
          errors?: Array<{
            code?: number | string;
            title?: string;
            message?: string;
            error_data?: { details?: string };
          }>;
        }>;
        messages?: Array<{
          from?: string;
          type?: string;
          text?: { body?: string };
          button?: { text?: string; payload?: string };
          interactive?: {
            button_reply?: { title?: string; id?: string };
          };
        }>;
      };
    }>;
  }>;
}

Deno.serve(async (req: Request) => {
  if (req.method === "GET") {
    const url = new URL(req.url);
    const mode = (url.searchParams.get("hub.mode") ?? "").trim();
    const verifyToken = (url.searchParams.get("hub.verify_token") ?? "").trim();
    const challenge = url.searchParams.get("hub.challenge") ?? "";

    const expectedVerifyToken = (
      Deno.env.get("WHATSAPP_WEBHOOK_VERIFY_TOKEN") ?? ""
    ).trim();

    if (
      mode === "subscribe" &&
      Boolean(expectedVerifyToken) &&
      timingSafeEqualStrings(verifyToken, expectedVerifyToken)
    ) {
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }

    return new Response("Forbidden", { status: 403 });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const appSecret = (Deno.env.get("META_APP_SECRET") ?? "").trim();
  const signatureHeader = (req.headers.get("x-hub-signature-256") ?? "").trim();
  const rawBody = new Uint8Array(await req.arrayBuffer());

  const signatureValid = await verifyMetaWebhookSignature(
    rawBody,
    signatureHeader,
    appSecret
  );
  if (!signatureValid) {
    return new Response(JSON.stringify({ error: "Invalid webhook signature" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  let payload: MetaWebhookPayload;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBody)) as MetaWebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: "Missing Supabase service configuration" }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const stats = {
    statusesProcessed: 0,
    optOutsProcessed: 0,
  };

  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      if (!value) continue;

      const phoneNumberId = (value.metadata?.phone_number_id ?? "").trim();

      if (phoneNumberId) {
        for (const statusEvent of value.statuses ?? []) {
          const providerMessageId = (statusEvent.id ?? "").trim();
          const rawStatus = (statusEvent.status ?? "").trim().toLowerCase();
          if (!providerMessageId || !rawStatus) continue;

          const eventIso = parseMetaTimestampIso(statusEvent.timestamp);

          if (rawStatus === "sent") {
            await supabase
              .from("marketing_message_logs")
              .update({
                status: "sent",
                sent_at: eventIso,
              })
              .eq("provider_message_id", providerMessageId)
              .eq("phone_number_id", phoneNumberId)
              .in("status", ["pending", "sent"]);
            stats.statusesProcessed += 1;
          } else if (rawStatus === "delivered" || rawStatus === "read") {
            await supabase
              .from("marketing_message_logs")
              .update({
                status: "delivered",
                delivered_at: eventIso,
              })
              .eq("provider_message_id", providerMessageId)
              .eq("phone_number_id", phoneNumberId);
            stats.statusesProcessed += 1;
          } else if (rawStatus === "failed") {
            const firstErr = statusEvent.errors?.[0];
            const errCode =
              firstErr?.code !== undefined ? String(firstErr.code) : "META_FAILED";
            const errMsg =
              firstErr?.error_data?.details ||
              firstErr?.message ||
              firstErr?.title ||
              "Meta reported message delivery failure.";
            await supabase
              .from("marketing_message_logs")
              .update({
                status: "failed",
                error_code: errCode,
                error_message: errMsg,
              })
              .eq("provider_message_id", providerMessageId)
              .eq("phone_number_id", phoneNumberId);
            stats.statusesProcessed += 1;
          }
        }
      }

      const incomingMessages = value.messages ?? [];
      if (incomingMessages.length > 0 && phoneNumberId) {
        const { data: connections } = await supabase
          .from("whatsapp_connections")
          .select("business_id")
          .eq("phone_number_id", phoneNumberId)
          .eq("status", "connected");

        const businessIds = Array.from(
          new Set((connections ?? []).map((c) => c.business_id).filter(Boolean))
        );

        if (businessIds.length > 0) {
          for (const msg of incomingMessages) {
            const rawText =
              msg.text?.body ??
              msg.button?.text ??
              msg.button?.payload ??
              msg.interactive?.button_reply?.title ??
              "";
            if (!isOptOutMessageText(rawText)) continue;

            const senderDigits = normalizePhoneDigits(msg.from ?? "");
            if (!senderDigits) continue;

            const nowIso = new Date().toISOString();
            for (const businessId of businessIds) {
              const { data: bizCustomers } = await supabase
                .from("customers")
                .select("id, phone, marketing_opt_in")
                .eq("business_id", businessId);

              const matchingIds = (bizCustomers ?? [])
                .filter((c) => normalizePhoneDigits(c.phone ?? "") === senderDigits)
                .map((c) => c.id);

              if (matchingIds.length > 0) {
                await supabase
                  .from("customers")
                  .update({
                    marketing_opt_in: false,
                    marketing_unsubscribed_at: nowIso,
                  })
                  .eq("business_id", businessId)
                  .in("id", matchingIds);
                stats.optOutsProcessed += matchingIds.length;
              }
            }
          }
        }
      }
    }
  }

  return new Response(JSON.stringify({ ok: true, stats }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});

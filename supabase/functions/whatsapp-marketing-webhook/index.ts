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

function normalizePricingCategory(
  raw?: string
): "marketing" | "utility" | "authentication" | "service" | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (
    value === "marketing" ||
    value === "utility" ||
    value === "authentication" ||
    value === "service"
  ) {
    return value;
  }
  return null;
}

function calculateUsagePriceBreakdown(params: {
  providerCostPaise: number;
  serviceMarginBps: number;
  gstBps: number;
}) {
  const providerCostPaise = Math.max(0, Math.round(params.providerCostPaise));
  const serviceMarginBps = Math.max(0, Math.round(params.serviceMarginBps));
  const gstBps = Math.max(0, Math.round(params.gstBps));

  const serviceMarginPaise = Math.round(
    (providerCostPaise * serviceMarginBps) / 10000
  );
  const subtotalPaise = providerCostPaise + serviceMarginPaise;
  const taxPaise = Math.round((subtotalPaise * gstBps) / 10000);
  const finalChargePaise = subtotalPaise + taxPaise;

  return {
    providerCostPaise,
    serviceMarginPaise,
    taxPaise,
    finalChargePaise,
  };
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
          conversation?: {
            id?: string;
          };
          pricing?: {
            billable?: boolean;
            pricing_model?: string;
            category?: string;
          };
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
          context?: { id?: string; from?: string };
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
    pricingEventsProcessed: 0,
  };

  const liveBillingEnvEnabled =
    Deno.env.get("WHATSAPP_BILLING_LIVE_ENABLED") === "true";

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

          if (statusEvent.pricing) {
            const pricingCategory = normalizePricingCategory(
              statusEvent.pricing.category
            );
            if (pricingCategory) {
              let resolvedTenant: { business_id: string; waba_id: string | null } | null =
                null;

              const { data: marketingLogMatches } = await supabase
                .from("marketing_message_logs")
                .select("business_id, waba_id")
                .eq("provider_message_id", providerMessageId)
                .eq("phone_number_id", phoneNumberId)
                .limit(2);

              if (marketingLogMatches?.length === 1 && marketingLogMatches[0]?.business_id) {
                resolvedTenant = marketingLogMatches[0];
              } else {
                const { data: reportLogMatches } = await supabase
                  .from("whatsapp_report_logs")
                  .select("business_id, waba_id")
                  .eq("provider_message_id", providerMessageId)
                  .eq("phone_number_id", phoneNumberId)
                  .limit(2);

                if (reportLogMatches?.length === 1 && reportLogMatches[0]?.business_id) {
                  resolvedTenant = reportLogMatches[0];
                } else {
                  const { data: connectionMatches } = await supabase
                    .from("whatsapp_connections")
                    .select("business_id, waba_id")
                    .eq("phone_number_id", phoneNumberId)
                    .eq("status", "connected")
                    .limit(2);

                  if (connectionMatches?.length === 1 && connectionMatches[0]?.business_id) {
                    resolvedTenant = connectionMatches[0];
                  }
                }
              }

              if (resolvedTenant?.business_id) {
                const usageIdempotencyKey = `meta_usage:${providerMessageId}`;
                const billable = statusEvent.pricing.billable === true;
                const pricingModel =
                  (statusEvent.pricing.pricing_model ?? "CBP").trim() || "CBP";

                let providerCostPaise = 0;
                let serviceMarginPaise = 0;
                let taxPaise = 0;
                let finalChargePaise = 0;

                if (billable) {
                  const { data: rateConfig } = await supabase
                    .from("whatsapp_pricing_configs")
                    .select("provider_cost_paise, service_margin_bps, gst_bps")
                    .eq("pricing_category", pricingCategory)
                    .maybeSingle();

                  if (rateConfig) {
                    const breakdown = calculateUsagePriceBreakdown({
                      providerCostPaise: Number(rateConfig.provider_cost_paise),
                      serviceMarginBps: Number(rateConfig.service_margin_bps),
                      gstBps: Number(rateConfig.gst_bps),
                    });
                    providerCostPaise = breakdown.providerCostPaise;
                    serviceMarginPaise = breakdown.serviceMarginPaise;
                    taxPaise = breakdown.taxPaise;
                    finalChargePaise = breakdown.finalChargePaise;
                  }
                }

                let usageEvent: {
                  id: string;
                  business_id: string;
                  ledger_entry_id: string | null;
                  billable: boolean;
                  provider_cost_paise: number;
                  service_margin_paise: number;
                  tax_paise: number;
                  final_charge_paise: number;
                } | null = null;

                const { data: insertedUsage, error: usageInsertError } =
                  await supabase
                    .from("whatsapp_provider_usage_events")
                    .insert({
                      business_id: resolvedTenant.business_id,
                      waba_id: resolvedTenant.waba_id ?? "",
                      phone_number_id: phoneNumberId,
                      provider_message_id: providerMessageId,
                      conversation_id: statusEvent.conversation?.id ?? null,
                      pricing_category: pricingCategory,
                      billable,
                      pricing_model: pricingModel,
                      provider_cost_paise: providerCostPaise,
                      service_margin_paise: serviceMarginPaise,
                      tax_paise: taxPaise,
                      final_charge_paise: finalChargePaise,
                      source: "meta_webhook",
                      idempotency_key: usageIdempotencyKey,
                      raw_pricing_payload: statusEvent.pricing,
                      occurred_at: eventIso,
                    })
                    .select(
                      "id, business_id, ledger_entry_id, billable, provider_cost_paise, service_margin_paise, tax_paise, final_charge_paise"
                    )
                    .maybeSingle();

                if (!usageInsertError && insertedUsage?.id) {
                  usageEvent = insertedUsage;
                  stats.pricingEventsProcessed += 1;
                } else if (usageInsertError?.code === "23505") {
                  const { data: existingUsage } = await supabase
                    .from("whatsapp_provider_usage_events")
                    .select(
                      "id, business_id, ledger_entry_id, billable, provider_cost_paise, service_margin_paise, tax_paise, final_charge_paise"
                    )
                    .eq("idempotency_key", usageIdempotencyKey)
                    .maybeSingle();
                  if (existingUsage?.id) {
                    usageEvent = existingUsage;
                  }
                }

                if (
                  usageEvent &&
                  usageEvent.ledger_entry_id === null &&
                  usageEvent.billable &&
                  Number(usageEvent.final_charge_paise) > 0 &&
                  liveBillingEnvEnabled
                ) {
                  const chargePaise = Number(usageEvent.final_charge_paise);
                  const { data: walletRow } = await supabase
                    .from("whatsapp_billing_wallets")
                    .select("live_billing_enabled, available_balance_paise")
                    .eq("business_id", usageEvent.business_id)
                    .maybeSingle();

                  if (
                    walletRow?.live_billing_enabled === true &&
                    Number(walletRow.available_balance_paise) >= chargePaise
                  ) {
                    const debitIdempotencyKey = `meta_usage_debit:${providerMessageId}`;
                    let ledgerEntryId: string | null = null;

                    const { data: ledgerRow, error: ledgerInsertError } =
                      await supabase
                        .from("whatsapp_wallet_ledger")
                        .insert({
                          business_id: usageEvent.business_id,
                          entry_type: "usage_deduction",
                          direction: "debit",
                          amount_paise: chargePaise,
                          provider_cost_paise: Number(usageEvent.provider_cost_paise),
                          service_margin_paise: Number(usageEvent.service_margin_paise),
                          tax_paise: Number(usageEvent.tax_paise),
                          total_charge_paise: chargePaise,
                          reference_type: "provider_usage_event",
                          reference_id: usageEvent.id,
                          idempotency_key: debitIdempotencyKey,
                          description: `WhatsApp ${pricingCategory} usage (${providerMessageId})`,
                        })
                        .select("id")
                        .maybeSingle();

                    if (!ledgerInsertError && ledgerRow?.id) {
                      ledgerEntryId = ledgerRow.id;
                    } else if (ledgerInsertError?.code === "23505") {
                      const { data: existingLedger } = await supabase
                        .from("whatsapp_wallet_ledger")
                        .select("id")
                        .eq("business_id", usageEvent.business_id)
                        .eq("idempotency_key", debitIdempotencyKey)
                        .maybeSingle();
                      ledgerEntryId = existingLedger?.id ?? null;
                    }

                    if (ledgerEntryId) {
                      await supabase
                        .from("whatsapp_provider_usage_events")
                        .update({ ledger_entry_id: ledgerEntryId })
                        .eq("id", usageEvent.id)
                        .is("ledger_entry_id", null);
                    }
                  }
                }
              }
            }
          }
        }
      }

      const incomingMessages = value.messages ?? [];
      if (incomingMessages.length > 0 && phoneNumberId) {
        const { data: connections } = await supabase
          .from("whatsapp_connections")
          .select("business_id")
          .eq("phone_number_id", phoneNumberId)
          .eq("status", "connected")
          .limit(2);

        const connectedBusinessIds = Array.from(
          new Set((connections ?? []).map((c) => c.business_id).filter(Boolean))
        );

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

          const optOutAtIso = new Date().toISOString();
          const contextMessageId = (msg.context?.id ?? "").trim();

          // 1. Strict reply context attribution when Meta includes context.id
          if (contextMessageId) {
            const { data: contextMatches } = await supabase
              .from("marketing_message_logs")
              .select("business_id, customer_id")
              .eq("provider_message_id", contextMessageId)
              .eq("phone_number_id", phoneNumberId)
              .limit(2);

            if (contextMatches?.length === 1 && contextMatches[0]?.business_id) {
              const matchedBusinessId = contextMatches[0].business_id;
              const matchedCustomerId = contextMatches[0].customer_id;

              if (matchedCustomerId) {
                const { data: updatedRows } = await supabase
                  .from("customers")
                  .update({
                    marketing_opt_in: false,
                    marketing_unsubscribed_at: optOutAtIso,
                  })
                  .eq("business_id", matchedBusinessId)
                  .eq("id", matchedCustomerId)
                  .select("id");
                stats.optOutsProcessed += updatedRows?.length ?? 0;
              } else {
                const { data: bizCustomers } = await supabase
                  .from("customers")
                  .select("id, phone")
                  .eq("business_id", matchedBusinessId);

                const matchingIds = (bizCustomers ?? [])
                  .filter((c) => normalizePhoneDigits(c.phone ?? "") === senderDigits)
                  .map((c) => c.id);

                if (matchingIds.length > 0) {
                  await supabase
                    .from("customers")
                    .update({
                      marketing_opt_in: false,
                      marketing_unsubscribed_at: optOutAtIso,
                    })
                    .eq("business_id", matchedBusinessId)
                    .in("id", matchingIds);
                  stats.optOutsProcessed += matchingIds.length;
                }
              }
              continue;
            }
          }

          // 2. Fall back to unambiguous connected phone_number_id or most recent log
          let businessId: string | null = null;
          if (connectedBusinessIds.length === 1) {
            businessId = connectedBusinessIds[0];
          } else if (connectedBusinessIds.length > 1) {
            const { data: recentLogs } = await supabase
              .from("marketing_message_logs")
              .select("business_id, recipient_phone, created_at")
              .eq("phone_number_id", phoneNumberId)
              .order("created_at", { ascending: false })
              .limit(20);

            const matchedLog = (recentLogs ?? []).find(
              (log) => normalizePhoneDigits(log.recipient_phone ?? "") === senderDigits
            );
            if (matchedLog?.business_id) {
              businessId = matchedLog.business_id;
            }
          }

          if (!businessId) continue;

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
                marketing_unsubscribed_at: optOutAtIso,
              })
              .eq("business_id", businessId)
              .in("id", matchingIds);
            stats.optOutsProcessed += matchingIds.length;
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

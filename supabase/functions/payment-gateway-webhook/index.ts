// ============================================================================
// NEXORA — PHASE 5: RAZORPAY PAYMENT GATEWAY WEBHOOK (EDGE FUNCTION)
// ============================================================================
// Security & Idempotency:
//   1. Reads raw request body bytes before parsing JSON.
//   2. Verifies X-Razorpay-Signature HMAC-SHA256 using RAZORPAY_WEBHOOK_SECRET
//      with constant-time comparison. Fails closed (401) if missing/invalid.
//   3. Allows processing only when PAYMENT_GATEWAY_LIVE_ENABLED === "true" OR
//      RAZORPAY_MODE === "test".
//   4. Dispatches installation fee, WhatsApp recharge, payment.failed, refund,
//      and subscription lifecycle events to atomic service_role RPCs.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const SUBSCRIPTION_EVENTS = new Set([
  "subscription.authenticated",
  "subscription.activated",
  "subscription.charged",
  "subscription.pending",
  "subscription.halted",
  "subscription.cancelled",
  "subscription.completed",
]);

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

async function verifyRazorpaySignature(
  rawBody: Uint8Array,
  signatureHeader: string,
  webhookSecret: string
): Promise<boolean> {
  const trimmedSig = signatureHeader.trim().toLowerCase();
  const trimmedSecret = webhookSecret.trim();
  if (!trimmedSig || !trimmedSecret) {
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

  return timingSafeEqualStrings(trimmedSig, expectedHex);
}

function unixSecondsToIso(value?: number | null): string | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return new Date(value * 1000).toISOString();
}

function isUuidLike(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value
  );
}

interface RazorpayWebhookPayload {
  event?: string;
  account_id?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        subscription_id?: string;
        invoice_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        error_code?: string;
        error_description?: string;
        notes?: Record<string, string>;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
        notes?: Record<string, string>;
      };
    };
    refund?: {
      entity?: {
        id?: string;
        payment_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };
    subscription?: {
      entity?: {
        id?: string;
        plan_id?: string;
        status?: string;
        current_start?: number;
        current_end?: number;
        notes?: Record<string, string>;
      };
    };
  };
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const webhookSecret = (Deno.env.get("RAZORPAY_WEBHOOK_SECRET") ?? "").trim();
  const signatureHeader = (req.headers.get("x-razorpay-signature") ?? "").trim();
  const rawBody = new Uint8Array(await req.arrayBuffer());

  const signatureValid = await verifyRazorpaySignature(
    rawBody,
    signatureHeader,
    webhookSecret
  );
  if (!signatureValid) {
    return new Response(JSON.stringify({ error: "Invalid webhook signature" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  let payload: RazorpayWebhookPayload;
  try {
    payload = JSON.parse(
      new TextDecoder().decode(rawBody)
    ) as RazorpayWebhookPayload;
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON payload" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const liveEnabled = Deno.env.get("PAYMENT_GATEWAY_LIVE_ENABLED") === "true";
  const testModeEnabled =
    (Deno.env.get("RAZORPAY_MODE") ?? "").trim().toLowerCase() === "test";

  if (!liveEnabled && !testModeEnabled) {
    return new Response(
      JSON.stringify({
        ok: true,
        skipped: true,
        reason: "payment_gateway_not_live",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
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

  const eventName = (payload.event ?? "").trim().toLowerCase();
  const headerEventId = (req.headers.get("x-razorpay-event-id") ?? "").trim();
  const webhookEventId =
    headerEventId || `${eventName}:${payload.created_at ?? Date.now()}`;
  const nowIso = new Date().toISOString();

  if (headerEventId) {
    const { error: eventInsertError } = await supabase
      .from("razorpay_webhook_events")
      .insert({
        event_id: headerEventId,
        event_name: eventName || "unknown",
        status: "processing",
      });

    if (eventInsertError) {
      if (eventInsertError.code === "23505") {
        const { data: existingEvent } = await supabase
          .from("razorpay_webhook_events")
          .select("status")
          .eq("event_id", headerEventId)
          .maybeSingle();

        if (existingEvent?.status === "processed") {
          return new Response(
            JSON.stringify({
              ok: true,
              duplicate: true,
              eventId: headerEventId,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } }
          );
        }

        return new Response(
          JSON.stringify({
            error: "Webhook event is currently being processed",
            eventId: headerEventId,
          }),
          { status: 409, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(JSON.stringify({ error: eventInsertError.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  let response: Response;
  try {
    response = await dispatchPaymentWebhookEvent({
      supabase,
      payload,
      eventName,
      webhookEventId,
      nowIso,
    });
  } catch (err) {
    if (headerEventId) {
      await supabase
        .from("razorpay_webhook_events")
        .delete()
        .eq("event_id", headerEventId)
        .eq("status", "processing");
    }
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Webhook processing failed",
      }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  if (headerEventId) {
    if (response.status >= 500) {
      await supabase
        .from("razorpay_webhook_events")
        .delete()
        .eq("event_id", headerEventId)
        .eq("status", "processing");
    } else if (response.status === 200) {
      await supabase
        .from("razorpay_webhook_events")
        .update({
          status: "processed",
          processed_at: new Date().toISOString(),
        })
        .eq("event_id", headerEventId);
    }
  }

  return response;
});

async function dispatchPaymentWebhookEvent(params: {
  supabase: ReturnType<typeof createClient>;
  payload: RazorpayWebhookPayload;
  eventName: string;
  webhookEventId: string;
  nowIso: string;
}): Promise<Response> {
  const { supabase, payload, eventName, webhookEventId, nowIso } = params;

  // --------------------------------------------------------------------------
  // 1. payment.captured / order.paid (installation_fee or whatsapp_recharge)
  // --------------------------------------------------------------------------
  if (eventName === "payment.captured" || eventName === "order.paid") {
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;
    const gatewayOrderId = (
      orderEntity?.id ??
      paymentEntity?.order_id ??
      ""
    ).trim();
    const paymentId = (paymentEntity?.id ?? "").trim();
    const paidAmount = Math.round(
      Number(orderEntity?.amount ?? paymentEntity?.amount ?? 0)
    );
    const paidCurrency = (
      orderEntity?.currency ??
      paymentEntity?.currency ??
      ""
    )
      .trim()
      .toUpperCase();

    if (!gatewayOrderId || !paymentId) {
      return new Response(
        JSON.stringify({ ok: true, skipped: true, reason: "missing_ids" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const notesPurpose = (
      orderEntity?.notes?.purpose ??
      paymentEntity?.notes?.purpose ??
      ""
    )
      .trim()
      .toLowerCase();
    const notesBusinessIdRaw = (
      orderEntity?.notes?.business_id ??
      paymentEntity?.notes?.business_id ??
      ""
    ).trim();
    const notesBusinessId = isUuidLike(notesBusinessIdRaw)
      ? notesBusinessIdRaw
      : null;

    let resolvedPurpose = notesPurpose;
    if (!resolvedPurpose) {
      const { data: trackedRow } = await supabase
        .from("razorpay_payments")
        .select("purpose")
        .eq("gateway_order_id", gatewayOrderId)
        .maybeSingle();
      if (trackedRow?.purpose) {
        resolvedPurpose = String(trackedRow.purpose).trim().toLowerCase();
      }
    }

    if (resolvedPurpose === "installation_fee") {
      const { data: rpcResult, error: rpcError } = await supabase.rpc(
        "apply_verified_razorpay_installation_payment",
        {
          p_business_id: notesBusinessId,
          p_gateway_order_id: gatewayOrderId,
          p_payment_id: paymentId,
          p_paid_amount_paise: paidAmount,
          p_paid_currency: paidCurrency,
          p_webhook_event_id: webhookEventId,
          p_verified_at: nowIso,
        }
      );

      if (rpcError) {
        return new Response(JSON.stringify({ error: rpcError.message }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        });
      }

      const result = (rpcResult ?? {}) as {
        ok?: boolean;
        reason?: string;
        duplicate?: boolean;
        payment_row_id?: string;
      };

      if (!result.ok) {
        if (
          result.reason === "amount_or_currency_mismatch" ||
          result.reason === "business_id_mismatch"
        ) {
          return new Response(
            JSON.stringify({ error: result.reason }),
            { status: 400, headers: { "Content-Type": "application/json" } }
          );
        }
        return new Response(
          JSON.stringify({
            ok: true,
            skipped: true,
            reason: result.reason ?? "skipped",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }

      return new Response(
        JSON.stringify({
          ok: true,
          event: eventName,
          purpose: "installation_fee",
          paymentRowId: result.payment_row_id,
          duplicate: Boolean(result.duplicate),
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Default: WhatsApp wallet recharge top-up
    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "apply_verified_razorpay_topup",
      {
        p_gateway_order_id: gatewayOrderId,
        p_payment_id: paymentId,
        p_paid_amount_paise: paidAmount,
        p_paid_currency: paidCurrency,
        p_webhook_event_id: webhookEventId,
        p_verified_at: nowIso,
      }
    );

    if (rpcError) {
      return new Response(JSON.stringify({ error: rpcError.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = (rpcResult ?? {}) as {
      ok?: boolean;
      reason?: string;
      duplicate?: boolean;
      order_id?: string;
    };

    if (!result.ok) {
      if (result.reason === "amount_or_currency_mismatch") {
        return new Response(
          JSON.stringify({ error: "Amount or currency mismatch" }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: result.reason ?? "skipped",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    // Mirror verified status into razorpay_payments for unified billing history
    await supabase
      .from("razorpay_payments")
      .update({
        status: "paid",
        gateway_payment_id: paymentId,
        webhook_verified: true,
        verified_webhook_event_id: webhookEventId,
        verified_at: nowIso,
      })
      .eq("gateway_order_id", gatewayOrderId)
      .eq("purpose", "whatsapp_recharge");

    return new Response(
      JSON.stringify({
        ok: true,
        event: eventName,
        purpose: "whatsapp_recharge",
        orderId: result.order_id,
        duplicate: Boolean(result.duplicate),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // --------------------------------------------------------------------------
  // 1b. payment.authorized (never credit wallet or activate subscription)
  // --------------------------------------------------------------------------
  if (eventName === "payment.authorized") {
    return new Response(
      JSON.stringify({
        ok: true,
        skipped: true,
        event: eventName,
        reason: "authorization_only_not_captured",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // --------------------------------------------------------------------------
  // 2. payment.failed (order-based & subscription-based failures)
  // --------------------------------------------------------------------------
  if (eventName === "payment.failed") {
    const paymentEntity = payload.payload?.payment?.entity;
    const gatewayOrderId = (paymentEntity?.order_id ?? "").trim();
    const paymentId = (paymentEntity?.id ?? "").trim();
    const subscriptionId = (
      paymentEntity?.subscription_id ??
      paymentEntity?.notes?.subscription_id ??
      ""
    ).trim();
    const notesPurpose = (paymentEntity?.notes?.purpose ?? "")
      .trim()
      .toLowerCase();
    const notesBusinessIdRaw = (paymentEntity?.notes?.business_id ?? "").trim();
    const notesBusinessId = isUuidLike(notesBusinessIdRaw)
      ? notesBusinessIdRaw
      : null;
    const amountPaise = paymentEntity?.amount
      ? Math.round(Number(paymentEntity.amount))
      : 0;
    const currency = (paymentEntity?.currency ?? "INR").trim().toUpperCase() || "INR";

    if (!gatewayOrderId && !subscriptionId && !paymentId) {
      return new Response(
        JSON.stringify({ ok: true, skipped: true, reason: "missing_identifiers" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (gatewayOrderId) {
      await supabase
        .from("razorpay_payments")
        .update({
          status: "failed",
          ...(paymentId ? { gateway_payment_id: paymentId } : {}),
          verified_webhook_event_id: webhookEventId,
        })
        .eq("gateway_order_id", gatewayOrderId)
        .in("status", ["created", "authorized"]);

      await supabase
        .from("whatsapp_recharge_orders")
        .update({
          status: "failed",
          ...(paymentId ? { gateway_payment_id: paymentId } : {}),
          verified_webhook_event_id: webhookEventId,
        })
        .eq("gateway_order_id", gatewayOrderId)
        .in("status", ["created", "pending_verification"]);
    } else if (subscriptionId || notesPurpose === "monthly_subscription") {
      if (paymentId) {
        const { data: existingByPaymentId } = await supabase
          .from("razorpay_payments")
          .select("id, status")
          .eq("gateway_payment_id", paymentId)
          .maybeSingle();

        if (existingByPaymentId?.id) {
          if (
            existingByPaymentId.status === "created" ||
            existingByPaymentId.status === "authorized"
          ) {
            await supabase
              .from("razorpay_payments")
              .update({
                status: "failed",
                verified_webhook_event_id: webhookEventId,
              })
              .eq("id", existingByPaymentId.id)
              .in("status", ["created", "authorized"]);
          }
        } else {
          let resolvedBusinessId = notesBusinessId;

          if (!resolvedBusinessId && subscriptionId) {
            const { data: subRow } = await supabase
              .from("business_subscriptions")
              .select("business_id")
              .eq("razorpay_subscription_id", subscriptionId)
              .maybeSingle();
            if (subRow?.business_id) {
              resolvedBusinessId = subRow.business_id;
            }
          }

          if (!resolvedBusinessId && subscriptionId) {
            const { data: subPaymentRow } = await supabase
              .from("razorpay_payments")
              .select("business_id")
              .eq("gateway_subscription_id", subscriptionId)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            if (subPaymentRow?.business_id) {
              resolvedBusinessId = subPaymentRow.business_id;
            }
          }

          if (resolvedBusinessId && amountPaise > 0) {
            await supabase.from("razorpay_payments").insert({
              business_id: resolvedBusinessId,
              purpose: "monthly_subscription",
              gateway_subscription_id: subscriptionId || null,
              gateway_payment_id: paymentId,
              amount_paise: amountPaise,
              currency,
              status: "failed",
              webhook_verified: true,
              verified_webhook_event_id: webhookEventId,
              metadata: {
                event: "payment.failed",
                ...(paymentEntity?.error_code
                  ? { error_code: paymentEntity.error_code }
                  : {}),
                ...(paymentEntity?.error_description
                  ? { error_description: paymentEntity.error_description }
                  : {}),
              },
            });
          }
        }
      } else if (subscriptionId) {
        await supabase
          .from("razorpay_payments")
          .update({
            status: "failed",
            verified_webhook_event_id: webhookEventId,
          })
          .eq("gateway_subscription_id", subscriptionId)
          .eq("purpose", "monthly_subscription")
          .is("gateway_payment_id", null)
          .in("status", ["created", "authorized"]);
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        event: eventName,
        ...(gatewayOrderId ? { gatewayOrderId } : {}),
        ...(subscriptionId ? { subscriptionId } : {}),
        ...(paymentId ? { paymentId } : {}),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // --------------------------------------------------------------------------
  // 3. refund.processed
  // --------------------------------------------------------------------------
  if (eventName === "refund.processed") {
    const refundEntity = payload.payload?.refund?.entity;
    const refundId = (refundEntity?.id ?? "").trim();
    const paymentId = (refundEntity?.payment_id ?? "").trim();
    const refundPaise = Math.round(Number(refundEntity?.amount ?? 0));
    const refundCurrency = (refundEntity?.currency ?? "INR").trim().toUpperCase();

    if (!refundId || !paymentId || refundPaise <= 0) {
      return new Response(
        JSON.stringify({ ok: true, skipped: true, reason: "invalid_refund" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "apply_verified_razorpay_refund",
      {
        p_gateway_payment_id: paymentId,
        p_refund_id: refundId,
        p_refund_amount_paise: refundPaise,
        p_refund_currency: refundCurrency,
        p_webhook_event_id: webhookEventId,
      }
    );

    if (rpcError) {
      return new Response(JSON.stringify({ error: rpcError.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = (rpcResult ?? {}) as {
      ok?: boolean;
      reason?: string;
      duplicate?: boolean;
      order_id?: string;
    };

    if (!result.ok) {
      if (
        result.reason === "currency_mismatch" ||
        result.reason === "invalid_refund_amount"
      ) {
        return new Response(
          JSON.stringify({ error: result.reason }),
          { status: 400, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: result.reason ?? "skipped",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    await supabase
      .from("razorpay_payments")
      .update({
        status: "refunded",
        verified_webhook_event_id: webhookEventId,
      })
      .eq("gateway_payment_id", paymentId)
      .eq("status", "paid");

    return new Response(
      JSON.stringify({
        ok: true,
        event: eventName,
        orderId: result.order_id,
        duplicate: Boolean(result.duplicate),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // --------------------------------------------------------------------------
  // 4. subscription.* lifecycle events
  // --------------------------------------------------------------------------
  if (SUBSCRIPTION_EVENTS.has(eventName)) {
    const subscriptionEntity = payload.payload?.subscription?.entity;
    const paymentEntity = payload.payload?.payment?.entity;
    const subscriptionId = (subscriptionEntity?.id ?? "").trim();

    if (!subscriptionId) {
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: "missing_subscription_id",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    const notesBusinessIdRaw = (
      subscriptionEntity?.notes?.business_id ??
      paymentEntity?.notes?.business_id ??
      ""
    ).trim();
    const businessId = isUuidLike(notesBusinessIdRaw)
      ? notesBusinessIdRaw
      : null;
    const planId = (subscriptionEntity?.plan_id ?? "").trim() || null;
    const paymentId = (paymentEntity?.id ?? "").trim() || null;
    const amountPaise = paymentEntity?.amount
      ? Math.round(Number(paymentEntity.amount))
      : null;
    const currency = (paymentEntity?.currency ?? "INR").trim().toUpperCase();
    const periodStart = unixSecondsToIso(subscriptionEntity?.current_start);
    const periodEnd = unixSecondsToIso(subscriptionEntity?.current_end);

    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "apply_verified_razorpay_subscription_event",
      {
        p_event_name: eventName,
        p_business_id: businessId,
        p_subscription_id: subscriptionId,
        p_plan_id: planId,
        p_payment_id: paymentId,
        p_amount_paise: amountPaise,
        p_currency: currency,
        p_period_start: periodStart,
        p_period_end: periodEnd,
        p_webhook_event_id: webhookEventId,
      }
    );

    if (rpcError) {
      return new Response(JSON.stringify({ error: rpcError.message }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const result = (rpcResult ?? {}) as {
      ok?: boolean;
      reason?: string;
      business_id?: string;
      payment_row_id?: string | null;
      duplicate_payment?: boolean;
      duplicate_event?: boolean;
    };

    if (!result.ok) {
      return new Response(
        JSON.stringify({
          ok: true,
          skipped: true,
          reason: result.reason ?? "skipped",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        event: eventName,
        subscriptionId,
        businessId: result.business_id,
        paymentRowId: result.payment_row_id ?? null,
        duplicatePayment: Boolean(result.duplicate_payment),
        duplicateEvent: Boolean(result.duplicate_event),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  return new Response(
    JSON.stringify({ ok: true, skipped: true, event: eventName }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
}

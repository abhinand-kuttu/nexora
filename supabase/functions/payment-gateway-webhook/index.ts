// ============================================================================
// NEXORA — PHASE 5: RAZORPAY PAYMENT GATEWAY WEBHOOK (EDGE FUNCTION)
// ============================================================================
// Security & Idempotency:
//   1. Reads raw request body bytes before parsing JSON.
//   2. Verifies X-Razorpay-Signature HMAC-SHA256 using RAZORPAY_WEBHOOK_SECRET
//      with constant-time comparison. Fails closed (401) if missing/invalid.
//   3. Enforces PAYMENT_GATEWAY_LIVE_ENABLED === "true" before mutating balances.
//   4. Credits wallet via immutable whatsapp_wallet_ledger (`rzp_topup:<paymentId>`)
//      and records refunds idempotently (`rzp_refund:<refundId>`).
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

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

interface RazorpayWebhookPayload {
  event?: string;
  account_id?: string;
  created_at?: number;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        amount_paid?: number;
        currency?: string;
        status?: string;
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

  if (Deno.env.get("PAYMENT_GATEWAY_LIVE_ENABLED") !== "true") {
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

  const eventName = (payload.event ?? "").trim();
  const webhookEventId =
    (req.headers.get("x-razorpay-event-id") ?? "").trim() ||
    `${eventName}:${payload.created_at ?? Date.now()}`;

  if (eventName === "payment.captured" || eventName === "order.paid") {
    const paymentEntity = payload.payload?.payment?.entity;
    const orderEntity = payload.payload?.order?.entity;
    const gatewayOrderId = (
      orderEntity?.id ??
      paymentEntity?.order_id ??
      ""
    ).trim();
    const paymentId = (paymentEntity?.id ?? "").trim();
    const paidAmount = Number(orderEntity?.amount ?? paymentEntity?.amount ?? 0);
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

    const { data: rpcResult, error: rpcError } = await supabase.rpc(
      "apply_verified_razorpay_topup",
      {
        p_gateway_order_id: gatewayOrderId,
        p_payment_id: paymentId,
        p_paid_amount_paise: Math.round(paidAmount),
        p_paid_currency: paidCurrency,
        p_webhook_event_id: webhookEventId,
        p_verified_at: new Date().toISOString(),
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

  return new Response(
    JSON.stringify({ ok: true, skipped: true, event: eventName }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
});

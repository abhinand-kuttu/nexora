import "server-only";

import { createHmac, timingSafeEqual } from "crypto";

function verifyHmacHexSignature(
  payload: string,
  signature: string,
  keySecret: string
): boolean {
  const trimmedSignature = signature.trim().toLowerCase();
  const trimmedSecret = keySecret.trim();
  if (!trimmedSignature || !trimmedSecret) {
    return false;
  }

  const expectedHex = createHmac("sha256", trimmedSecret)
    .update(payload)
    .digest("hex");

  const actualBuf = Buffer.from(trimmedSignature, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Verifies Razorpay Standard Checkout signature for Orders:
 * HMAC-SHA256(`${orderId}|${paymentId}`, keySecret)
 */
export function verifyRazorpayOrderSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const orderId = params.orderId.trim();
  const paymentId = params.paymentId.trim();
  if (!orderId || !paymentId) {
    return false;
  }
  return verifyHmacHexSignature(
    `${orderId}|${paymentId}`,
    params.signature,
    params.keySecret
  );
}

/**
 * Verifies Razorpay Standard Checkout signature for Subscriptions:
 * HMAC-SHA256(`${paymentId}|${subscriptionId}`, keySecret)
 */
export function verifyRazorpaySubscriptionSignature(params: {
  subscriptionId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  const subscriptionId = params.subscriptionId.trim();
  const paymentId = params.paymentId.trim();
  if (!subscriptionId || !paymentId) {
    return false;
  }
  return verifyHmacHexSignature(
    `${paymentId}|${subscriptionId}`,
    params.signature,
    params.keySecret
  );
}

function buildBasicAuthHeader(keyId: string, keySecret: string): string {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

export interface CreateRazorpayOrderParams {
  keyId: string;
  keySecret: string;
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status?: string;
}

export async function createRazorpayOrder(
  params: CreateRazorpayOrderParams
): Promise<RazorpayOrderResponse> {
  const response = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: buildBasicAuthHeader(params.keyId, params.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: Math.round(params.amountPaise),
      currency: (params.currency ?? "INR").toUpperCase(),
      receipt: params.receipt,
      notes: params.notes ?? {},
    }),
  });

  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    amount?: number;
    currency?: string;
    receipt?: string;
    status?: string;
    error?: { description?: string };
  };

  if (!response.ok || !json.id) {
    throw new Error(
      json.error?.description ??
        `Razorpay order creation failed with status ${response.status}.`
    );
  }

  return {
    id: json.id,
    amount: Number(json.amount ?? params.amountPaise),
    currency: (json.currency ?? params.currency ?? "INR").toUpperCase(),
    receipt: json.receipt,
    status: json.status,
  };
}

export interface CreateRazorpaySubscriptionParams {
  keyId: string;
  keySecret: string;
  planId: string;
  totalCount?: number;
  customerNotify?: 0 | 1;
  notes?: Record<string, string>;
}

export interface RazorpaySubscriptionResponse {
  id: string;
  plan_id?: string;
  status?: string;
  short_url?: string;
  customer_id?: string;
}

export async function createRazorpaySubscription(
  params: CreateRazorpaySubscriptionParams
): Promise<RazorpaySubscriptionResponse> {
  const response = await fetch("https://api.razorpay.com/v1/subscriptions", {
    method: "POST",
    headers: {
      Authorization: buildBasicAuthHeader(params.keyId, params.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      plan_id: params.planId,
      total_count: params.totalCount ?? 120,
      customer_notify: params.customerNotify ?? 1,
      notes: params.notes ?? {},
    }),
  });

  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    plan_id?: string;
    status?: string;
    short_url?: string;
    customer_id?: string;
    error?: { description?: string };
  };

  if (!response.ok || !json.id) {
    throw new Error(
      json.error?.description ??
        `Razorpay subscription creation failed with status ${response.status}.`
    );
  }

  return {
    id: json.id,
    plan_id: json.plan_id,
    status: json.status,
    short_url: json.short_url,
    customer_id: json.customer_id,
  };
}

export interface CancelRazorpaySubscriptionParams {
  keyId: string;
  keySecret: string;
  subscriptionId: string;
  cancelAtCycleEnd?: boolean;
}

export async function cancelRazorpaySubscription(
  params: CancelRazorpaySubscriptionParams
): Promise<RazorpaySubscriptionResponse> {
  const subscriptionId = params.subscriptionId.trim();
  if (!subscriptionId) {
    throw new Error("Missing Razorpay subscription ID.");
  }

  const response = await fetch(
    `https://api.razorpay.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: buildBasicAuthHeader(params.keyId, params.keySecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        cancel_at_cycle_end: params.cancelAtCycleEnd === false ? 0 : 1,
      }),
    }
  );

  const json = (await response.json().catch(() => ({}))) as {
    id?: string;
    plan_id?: string;
    status?: string;
    short_url?: string;
    customer_id?: string;
    error?: { description?: string };
  };

  if (!response.ok || !json.id) {
    throw new Error(
      json.error?.description ??
        `Razorpay subscription cancellation failed with status ${response.status}.`
    );
  }

  return {
    id: json.id,
    plan_id: json.plan_id,
    status: json.status,
    short_url: json.short_url,
    customer_id: json.customer_id,
  };
}

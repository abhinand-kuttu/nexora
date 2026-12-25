import "server-only";

import type { BillingPlatformStatus } from "@/types/nexora";

/**
 * Fail-closed switch for live WhatsApp usage ledger deductions.
 */
export function isWhatsAppBillingLiveEnabled(): boolean {
  return process.env.WHATSAPP_BILLING_LIVE_ENABLED === "true";
}

/**
 * Fail-closed switch for live Razorpay order creation and webhook wallet credits.
 */
export function isPaymentGatewayLiveEnabled(): boolean {
  return process.env.PAYMENT_GATEWAY_LIVE_ENABLED === "true";
}

export function getRazorpayCredentials(): {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
} {
  return {
    keyId: (process.env.RAZORPAY_KEY_ID ?? "").trim(),
    keySecret: (process.env.RAZORPAY_KEY_SECRET ?? "").trim(),
    webhookSecret: (process.env.RAZORPAY_WEBHOOK_SECRET ?? "").trim(),
  };
}

export function isRazorpayConfigured(): boolean {
  const creds = getRazorpayCredentials();
  return Boolean(creds.keyId && creds.keySecret && creds.webhookSecret);
}

/**
 * Returns non-secret platform billing flags and Razorpay readiness.
 */
export function getBillingPlatformStatus(): BillingPlatformStatus {
  const creds = getRazorpayCredentials();
  const missingRazorpayVars: string[] = [];
  if (!creds.keyId) missingRazorpayVars.push("RAZORPAY_KEY_ID");
  if (!creds.keySecret) missingRazorpayVars.push("RAZORPAY_KEY_SECRET");
  if (!creds.webhookSecret) missingRazorpayVars.push("RAZORPAY_WEBHOOK_SECRET");

  return {
    whatsappBillingLiveEnabled: isWhatsAppBillingLiveEnabled(),
    paymentGatewayLiveEnabled: isPaymentGatewayLiveEnabled(),
    razorpayConfigured: missingRazorpayVars.length === 0,
    missingRazorpayVars,
  };
}

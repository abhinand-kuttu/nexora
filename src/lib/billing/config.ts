import "server-only";

import type { BillingPlatformStatus } from "@/types/nexora";

export type RazorpayMode = "test" | "live";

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

/**
 * Fail-closed switch for client-facing WhatsApp Wallet, Rate Card, and Ledger UI.
 * Requires both SHOW_CLIENT_WHATSAPP_WALLET === "true" and live WhatsApp billing enabled.
 */
export function isClientWhatsAppWalletVisible(): boolean {
  return (
    process.env.SHOW_CLIENT_WHATSAPP_WALLET === "true" &&
    isWhatsAppBillingLiveEnabled()
  );
}

/**
 * Returns the configured Razorpay mode ("test" by default, never implicit "live").
 */
export function getRazorpayMode(): RazorpayMode {
  return (process.env.RAZORPAY_MODE ?? "").trim().toLowerCase() === "live"
    ? "live"
    : "test";
}

export function getRazorpayMonthlyPlanId(): string {
  return (process.env.RAZORPAY_MONTHLY_PLAN_ID ?? "").trim();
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
 * Returns true only when RAZORPAY_MODE === "test" and key is an rzp_test_ key.
 */
export function isRazorpayTestModeEnabled(): boolean {
  const creds = getRazorpayCredentials();
  return (
    getRazorpayMode() === "test" &&
    isRazorpayConfigured() &&
    creds.keyId.startsWith("rzp_test_")
  );
}

/**
 * Authoritative checkout gate:
 * - Allows verified test mode (RAZORPAY_MODE === "test" + rzp_test_ key).
 * - NEVER allows rzp_live_ keys unless RAZORPAY_MODE === "live" && PAYMENT_GATEWAY_LIVE_ENABLED === "true".
 */
export function isRazorpayCheckoutAllowed(): boolean {
  if (!isRazorpayConfigured()) {
    return false;
  }
  const mode = getRazorpayMode();
  const creds = getRazorpayCredentials();
  if (mode === "test") {
    return creds.keyId.startsWith("rzp_test_");
  }
  return isPaymentGatewayLiveEnabled() && creds.keyId.startsWith("rzp_live_");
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
    razorpayMode: getRazorpayMode(),
    razorpayCheckoutAllowed: isRazorpayCheckoutAllowed(),
    razorpayPlanConfigured: Boolean(getRazorpayMonthlyPlanId()),
    showClientWhatsAppWallet: isClientWhatsAppWalletVisible(),
  };
}

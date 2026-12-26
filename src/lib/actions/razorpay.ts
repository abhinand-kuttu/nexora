"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  getRazorpayCredentials,
  getRazorpayMode,
  getRazorpayMonthlyPlanId,
  isRazorpayCheckoutAllowed,
  isRazorpayConfigured,
  type RazorpayMode,
} from "@/lib/billing/config";
import {
  DEFAULT_INSTALLATION_FEE_PAISE,
  DEFAULT_MONTHLY_SUBSCRIPTION_PAISE,
} from "@/lib/billing/pricing";
import {
  cancelRazorpaySubscription,
  createRazorpayOrder,
  createRazorpaySubscription,
  verifyRazorpayOrderSignature,
  verifyRazorpaySubscriptionSignature,
} from "@/lib/billing/razorpay";
import type { ActionResult } from "@/types/nexora";

function isMissingRazorpaySchemaError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    error.code === "PGRST204" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

function getRazorpayBlockedMessage(): string {
  if (!isRazorpayConfigured()) {
    return "Razorpay gateway credentials are incomplete. Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET.";
  }
  const mode = getRazorpayMode();
  const creds = getRazorpayCredentials();
  if (mode === "test" && !creds.keyId.startsWith("rzp_test_")) {
    return "Test mode requires an rzp_test_ key. Live keys are blocked unless RAZORPAY_MODE=live and PAYMENT_GATEWAY_LIVE_ENABLED=true.";
  }
  if (mode === "live") {
    return "Live Razorpay payments are currently blocked. Set PAYMENT_GATEWAY_LIVE_ENABLED=true and use an rzp_live_ key, or switch to RAZORPAY_MODE=test.";
  }
  return "Razorpay checkout is currently disabled.";
}

function revalidateBillingPaths() {
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/settings");
}

export interface CreatedInstallationOrderData {
  paymentRowId: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  mode: RazorpayMode;
  businessName: string;
  userEmail: string;
}

export interface CreatedMonthlySubscriptionData {
  paymentRowId: string;
  subscriptionId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
  mode: RazorpayMode;
  businessName: string;
  userEmail: string;
}

export interface VerifyRazorpayCheckoutSignatureInput {
  kind: "order" | "subscription";
  paymentId: string;
  signature: string;
  orderId?: string;
  subscriptionId?: string;
}

export interface VerifyRazorpayCheckoutSignatureResult {
  verified: boolean;
}

export async function createInstallationOrderAction(): Promise<
  ActionResult<CreatedInstallationOrderData>
> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can initiate installation payment.",
    };
  }

  if (!isRazorpayCheckoutAllowed()) {
    return {
      success: false,
      error: getRazorpayBlockedMessage(),
    };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();
  const creds = getRazorpayCredentials();
  const mode = getRazorpayMode();
  const openOrderCutoffIso = new Date(Date.now() - 20 * 60 * 1000).toISOString();

  const [subRes, existingInstPaymentRes, openCreatedOrderRes] = await Promise.all([
    supabase
      .from("business_subscriptions")
      .select("setup_fee_status")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("razorpay_payments")
      .select("id, status")
      .eq("business_id", businessId)
      .eq("purpose", "installation_fee")
      .in("status", ["paid", "authorized"])
      .limit(1),
    supabase
      .from("razorpay_payments")
      .select("id, gateway_order_id, amount_paise, currency, metadata")
      .eq("business_id", businessId)
      .eq("purpose", "installation_fee")
      .eq("status", "created")
      .not("gateway_order_id", "is", null)
      .gte("created_at", openOrderCutoffIso)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (
    isMissingRazorpaySchemaError(subRes.error) ||
    isMissingRazorpaySchemaError(existingInstPaymentRes.error)
  ) {
    return {
      success: false,
      error:
        "Razorpay checkout migration is not yet applied in Supabase. Run the Phase 5 Razorpay migration first.",
    };
  }

  const setupStatus = subRes.data?.setup_fee_status;
  const hasSettledInstallationPayment =
    (existingInstPaymentRes.data?.length ?? 0) > 0;

  if (
    setupStatus === "paid" ||
    setupStatus === "waived" ||
    hasSettledInstallationPayment
  ) {
    return {
      success: false,
      error:
        "One-time installation and onboarding fee (₹10,000) is charged only once per business and has already been paid or waived.",
    };
  }

  const openOrder = openCreatedOrderRes.data;
  const openOrderMode =
    openOrder?.metadata &&
    typeof openOrder.metadata === "object" &&
    !Array.isArray(openOrder.metadata)
      ? (openOrder.metadata as { mode?: unknown }).mode
      : undefined;

  if (
    openOrder?.gateway_order_id &&
    openOrder.amount_paise === DEFAULT_INSTALLATION_FEE_PAISE &&
    openOrder.currency === "INR" &&
    openOrderMode === mode
  ) {
    return {
      success: true,
      message:
        "Resuming your open installation checkout order. Status will update to paid automatically once the verified Razorpay webhook confirms payment.",
      data: {
        paymentRowId: openOrder.id,
        gatewayOrderId: openOrder.gateway_order_id,
        amountPaise: openOrder.amount_paise,
        currency: openOrder.currency,
        keyId: creds.keyId,
        mode,
        businessName: workspace.activeBusiness.name,
        userEmail: workspace.user.email,
      },
    };
  }

  const receipt = `nx_inst_${businessId.slice(0, 8)}_${Date.now()}`;

  let gatewayOrderId = "";
  try {
    const order = await createRazorpayOrder({
      keyId: creds.keyId,
      keySecret: creds.keySecret,
      amountPaise: DEFAULT_INSTALLATION_FEE_PAISE,
      currency: "INR",
      receipt,
      notes: {
        business_id: businessId,
        purpose: "installation_fee",
        requested_by: workspace.user.id,
      },
    });
    gatewayOrderId = order.id;
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to reach Razorpay Orders API. Please try again.",
    };
  }

  const { data: paymentRow, error: insertError } = await supabase
    .from("razorpay_payments")
    .insert({
      business_id: businessId,
      purpose: "installation_fee",
      gateway_order_id: gatewayOrderId,
      amount_paise: DEFAULT_INSTALLATION_FEE_PAISE,
      currency: "INR",
      status: "created",
      signature_verified: false,
      webhook_verified: false,
      requested_by: workspace.user.id,
      metadata: { receipt, mode },
    })
    .select("id, gateway_order_id, amount_paise, currency")
    .single();

  if (isMissingRazorpaySchemaError(insertError)) {
    return {
      success: false,
      error:
        "Razorpay checkout migration is not yet applied in Supabase. Run the Phase 5 Razorpay migration first.",
    };
  }

  if (insertError?.code === "23505") {
    return {
      success: false,
      error:
        "One-time installation and onboarding fee (₹10,000) is already authorized or paid for this business.",
    };
  }

  if (insertError || !paymentRow) {
    return {
      success: false,
      error:
        insertError?.message ??
        "Failed to record installation payment order in database.",
    };
  }

  revalidateBillingPaths();
  return {
    success: true,
    message:
      "Installation order created. Status will update to paid automatically once the verified Razorpay webhook confirms payment.",
    data: {
      paymentRowId: paymentRow.id,
      gatewayOrderId: paymentRow.gateway_order_id ?? gatewayOrderId,
      amountPaise: paymentRow.amount_paise,
      currency: paymentRow.currency,
      keyId: creds.keyId,
      mode,
      businessName: workspace.activeBusiness.name,
      userEmail: workspace.user.email,
    },
  };
}

export async function createMonthlySubscriptionAction(): Promise<
  ActionResult<CreatedMonthlySubscriptionData>
> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can start a monthly subscription.",
    };
  }

  if (!isRazorpayCheckoutAllowed()) {
    return {
      success: false,
      error: getRazorpayBlockedMessage(),
    };
  }

  const planId = getRazorpayMonthlyPlanId();
  if (!planId) {
    return {
      success: false,
      error:
        "Monthly subscription plan is not configured (RAZORPAY_MONTHLY_PLAN_ID is missing).",
    };
  }

  const businessId = workspace.activeBusiness.id;
  const creds = getRazorpayCredentials();
  const mode = getRazorpayMode();

  let subscriptionId = "";
  let shortUrl: string | undefined;
  try {
    const subscription = await createRazorpaySubscription({
      keyId: creds.keyId,
      keySecret: creds.keySecret,
      planId,
      totalCount: 120,
      customerNotify: 1,
      notes: {
        business_id: businessId,
        purpose: "monthly_subscription",
        requested_by: workspace.user.id,
      },
    });
    subscriptionId = subscription.id;
    shortUrl = subscription.short_url;
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to reach Razorpay Subscriptions API. Please try again.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: paymentRow, error: insertError } = await supabase
    .from("razorpay_payments")
    .insert({
      business_id: businessId,
      purpose: "monthly_subscription",
      gateway_subscription_id: subscriptionId,
      amount_paise: DEFAULT_MONTHLY_SUBSCRIPTION_PAISE,
      currency: "INR",
      status: "created",
      signature_verified: false,
      webhook_verified: false,
      requested_by: workspace.user.id,
      metadata: {
        plan_id: planId,
        mode,
        ...(shortUrl ? { short_url: shortUrl } : {}),
      },
    })
    .select("id, gateway_subscription_id, amount_paise, currency")
    .single();

  if (isMissingRazorpaySchemaError(insertError)) {
    return {
      success: false,
      error:
        "Razorpay checkout migration is not yet applied in Supabase. Run the Phase 5 Razorpay migration first.",
    };
  }

  if (insertError || !paymentRow) {
    return {
      success: false,
      error:
        insertError?.message ??
        "Failed to record monthly subscription in database.",
    };
  }

  revalidateBillingPaths();
  return {
    success: true,
    message:
      "Monthly subscription created. Activation will reflect automatically once the verified Razorpay webhook confirms authorization.",
    data: {
      paymentRowId: paymentRow.id,
      subscriptionId: paymentRow.gateway_subscription_id ?? subscriptionId,
      amountPaise: paymentRow.amount_paise,
      currency: paymentRow.currency,
      keyId: creds.keyId,
      mode,
      businessName: workspace.activeBusiness.name,
      userEmail: workspace.user.email,
    },
  };
}

/**
 * Server-side Checkout callback signature check ONLY.
 * SECURITY INVARIANT: NEVER mutates wallet balances, order status, or subscription status.
 * Authoritative state changes happen exclusively inside the verified payment-gateway-webhook Edge Function.
 */
export async function verifyRazorpayCheckoutSignatureAction(
  input: VerifyRazorpayCheckoutSignatureInput
): Promise<ActionResult<VerifyRazorpayCheckoutSignatureResult>> {
  await getWorkspaceContextOrRedirect();

  const creds = getRazorpayCredentials();
  if (!creds.keySecret) {
    return {
      success: false,
      error: "Razorpay key secret is not configured on the server.",
      data: { verified: false },
    };
  }

  const paymentId = (input.paymentId ?? "").trim();
  const signature = (input.signature ?? "").trim();
  if (!paymentId || !signature) {
    return {
      success: false,
      error: "Missing Razorpay payment ID or signature.",
      data: { verified: false },
    };
  }

  let verified = false;
  if (input.kind === "order") {
    const orderId = (input.orderId ?? "").trim();
    if (!orderId) {
      return {
        success: false,
        error: "Missing Razorpay order ID.",
        data: { verified: false },
      };
    }
    verified = verifyRazorpayOrderSignature({
      orderId,
      paymentId,
      signature,
      keySecret: creds.keySecret,
    });
  } else if (input.kind === "subscription") {
    const subscriptionId = (input.subscriptionId ?? "").trim();
    if (!subscriptionId) {
      return {
        success: false,
        error: "Missing Razorpay subscription ID.",
        data: { verified: false },
      };
    }
    verified = verifyRazorpaySubscriptionSignature({
      subscriptionId,
      paymentId,
      signature,
      keySecret: creds.keySecret,
    });
  } else {
    return {
      success: false,
      error: "Unsupported Razorpay verification kind.",
      data: { verified: false },
    };
  }

  if (!verified) {
    return {
      success: false,
      error: "Razorpay checkout signature verification failed.",
      data: { verified: false },
    };
  }

  return {
    success: true,
    message:
      "Checkout signature verified. Final payment confirmation and status updates will be applied automatically by the verified Razorpay webhook.",
    data: { verified: true },
  };
}

export interface CancelledMonthlySubscriptionData {
  subscriptionId: string;
  cancelAtCycleEnd: boolean;
  gatewayStatus?: string;
}

export async function cancelMonthlySubscriptionAction(
  cancelAtCycleEnd = true
): Promise<ActionResult<CancelledMonthlySubscriptionData>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can cancel a monthly subscription.",
    };
  }

  if (!isRazorpayCheckoutAllowed()) {
    return {
      success: false,
      error: getRazorpayBlockedMessage(),
    };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();
  const { data: subscriptionRow, error: fetchError } = await supabase
    .from("business_subscriptions")
    .select("razorpay_subscription_id")
    .eq("business_id", businessId)
    .maybeSingle();

  if (isMissingRazorpaySchemaError(fetchError)) {
    return {
      success: false,
      error:
        "Razorpay subscription migration is not yet applied in Supabase. Run the Phase 5 subscription migrations first.",
    };
  }

  if (fetchError) {
    return {
      success: false,
      error: fetchError.message,
    };
  }

  const subscriptionId = subscriptionRow?.razorpay_subscription_id?.trim() ?? "";
  if (!subscriptionId) {
    return {
      success: false,
      error: "No active Razorpay subscription ID is linked to this business.",
    };
  }

  const creds = getRazorpayCredentials();
  let gatewayStatus: string | undefined;
  try {
    const cancelled = await cancelRazorpaySubscription({
      keyId: creds.keyId,
      keySecret: creds.keySecret,
      subscriptionId,
      cancelAtCycleEnd,
    });
    gatewayStatus = cancelled.status;
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Unable to reach Razorpay Subscriptions API to cancel. Please try again.",
    };
  }

  revalidateBillingPaths();
  return {
    success: true,
    message: cancelAtCycleEnd
      ? "Cancellation scheduled for the end of the current billing cycle. Your subscription status will update to cancelled automatically when the verified Razorpay subscription.cancelled webhook arrives."
      : "Cancellation request sent to Razorpay. Your subscription status will update to cancelled automatically when the verified Razorpay subscription.cancelled webhook arrives.",
    data: {
      subscriptionId,
      cancelAtCycleEnd,
      gatewayStatus,
    },
  };
}

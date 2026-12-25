"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";
import { checkPlatformAdminAccess } from "@/lib/billing/admin";
import {
  isValidUuid,
  validatePricingRateCardInput,
  validateProviderInvoiceInput,
  validateRechargeReconciliationInput,
  validateWalletAdjustmentInput,
  validateWalletRefundInput,
} from "@/lib/validation";
import type {
  BusinessSubscriptionStatus,
  ProviderInvoiceStatus,
  SubscriptionSetupFeeStatus,
  WalletLedgerDirection,
  WhatsAppPricingCategory,
} from "@/types/database";
import type { ActionResult } from "@/types/nexora";

function revalidateAdminBillingPaths() {
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/admin/billing");
}

async function requirePlatformAdminContext(): Promise<
  | { ok: true; userId: string; email: string }
  | { ok: false; error: string }
> {
  const authInfo = await getAuthenticatedProfileOrNull();
  if (!authInfo) {
    return { ok: false, error: "Authentication required." };
  }

  const access = await checkPlatformAdminAccess(
    authInfo.user.id,
    authInfo.user.email
  );
  if (access.migrationPending) {
    return {
      ok: false,
      error:
        "Phase 5 billing tables are not yet applied in Supabase. Run the Phase 5 migration first.",
    };
  }
  if (!access.emailAuthorized || !access.dbAdminRowPresent || !access.isAuthorized) {
    return {
      ok: false,
      error:
        "Platform administrator access denied. Both NEXORA_PLATFORM_ADMIN_EMAILS allowlist and a public.platform_admins row are required.",
    };
  }

  return { ok: true, userId: authInfo.user.id, email: authInfo.user.email };
}

export async function reconcileRechargeOrderAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const orderId = String(formData.get("orderId") ?? "").trim();
  const note = String(formData.get("note") ?? "").trim();
  const gatewayPaymentId = String(formData.get("gatewayPaymentId") ?? "").trim();

  const fieldErrors = validateRechargeReconciliationInput({
    orderId,
    note,
    gatewayPaymentId,
  });
  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the reconciliation fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: order, error: orderError } = await supabase
    .from("whatsapp_recharge_orders")
    .select("id, gateway_payment_id, status")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) {
    return { success: false, error: orderError.message };
  }
  if (!order) {
    return { success: false, error: "Recharge order not found." };
  }

  const updatePayload: {
    reconciled_at: string;
    reconciled_by: string;
    reconciliation_note: string;
    gateway_payment_id?: string;
  } = {
    reconciled_at: new Date().toISOString(),
    reconciled_by: admin.userId,
    reconciliation_note: note,
  };

  if (gatewayPaymentId && !order.gateway_payment_id) {
    updatePayload.gateway_payment_id = gatewayPaymentId;
  }

  const { error: updateError } = await supabase
    .from("whatsapp_recharge_orders")
    .update(updatePayload)
    .eq("id", orderId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidateAdminBillingPaths();
  return {
    success: true,
    message:
      "Recharge order reconciliation note recorded. Wallet credits remain strictly gated by verified payment webhooks.",
  };
}

export async function issueWalletRefundAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const orderId = String(formData.get("orderId") ?? "").trim();
  const refundAmountInr = Number(String(formData.get("refundAmountInr") ?? "").trim());
  const reason = String(formData.get("reason") ?? "").trim();

  const fieldErrors = validateWalletRefundInput({
    orderId,
    refundAmountInr,
    reason,
  });
  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the refund details.",
      fieldErrors,
    };
  }

  const refundPaise = Math.round(refundAmountInr * 100);
  const supabase = await createServerSupabaseClient();

  const { data: order, error: orderError } = await supabase
    .from("whatsapp_recharge_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError) {
    return { success: false, error: orderError.message };
  }
  if (!order) {
    return { success: false, error: "Recharge order not found." };
  }
  if (order.status !== "paid" && order.status !== "refunded") {
    return {
      success: false,
      error: "Only paid recharge orders can be refunded.",
    };
  }

  const remainingRefundablePaise = order.wallet_credit_paise - order.refunded_paise;
  if (remainingRefundablePaise <= 0) {
    return {
      success: false,
      error: "This recharge order has already been fully refunded.",
    };
  }
  if (refundPaise > remainingRefundablePaise) {
    return {
      success: false,
      error: `Refund exceeds remaining refundable balance (${(remainingRefundablePaise / 100).toFixed(2)} INR).`,
    };
  }

  const paymentRef = order.gateway_payment_id ?? order.gateway_order_id;
  const nextRefundedPaise = order.refunded_paise + refundPaise;
  const idempotencyKey =
    order.refunded_paise === 0
      ? `refund:${order.id}:${paymentRef}`
      : `refund:${order.id}:${paymentRef}:${nextRefundedPaise}`;

  const { error: ledgerError } = await supabase
    .from("whatsapp_wallet_ledger")
    .insert({
      business_id: order.business_id,
      entry_type: "refund",
      direction: "debit",
      amount_paise: refundPaise,
      total_charge_paise: refundPaise,
      reference_type: "admin_refund",
      reference_id: order.id,
      idempotency_key: idempotencyKey,
      description: reason,
      created_by: admin.userId,
    });

  if (ledgerError) {
    return { success: false, error: ledgerError.message };
  }

  const nextStatus =
    nextRefundedPaise >= order.wallet_credit_paise ? "refunded" : "paid";
  const { data: updatedOrder, error: updateError } = await supabase
    .from("whatsapp_recharge_orders")
    .update({
      refunded_paise: nextRefundedPaise,
      status: nextStatus,
      reconciled_at: new Date().toISOString(),
      reconciled_by: admin.userId,
      reconciliation_note: reason,
    })
    .eq("id", order.id)
    .eq("refunded_paise", order.refunded_paise)
    .select("id")
    .maybeSingle();

  if (updateError) {
    return { success: false, error: updateError.message };
  }
  if (!updatedOrder) {
    return {
      success: false,
      error: "Concurrent refund update detected. Please refresh and try again.",
    };
  }

  revalidateAdminBillingPaths();
  return {
    success: true,
    message: "Immutable wallet refund entry recorded.",
  };
}

export async function createWalletAdjustmentAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const businessId = String(formData.get("businessId") ?? "").trim();
  const direction = String(formData.get("direction") ?? "").trim() as WalletLedgerDirection;
  const amountInr = Number(String(formData.get("amountInr") ?? "").trim());
  const reason = String(formData.get("reason") ?? "").trim();

  const fieldErrors = validateWalletAdjustmentInput({
    businessId,
    direction,
    amountInr,
    reason,
  });
  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the adjustment fields.",
      fieldErrors,
    };
  }

  const amountPaise = Math.round(amountInr * 100);
  const supabase = await createServerSupabaseClient();
  const idempotencyKey = `admin_adj:${businessId}:${crypto.randomUUID()}`;

  const { error: ledgerError } = await supabase
    .from("whatsapp_wallet_ledger")
    .insert({
      business_id: businessId,
      entry_type: "adjustment",
      direction,
      amount_paise: amountPaise,
      total_charge_paise: amountPaise,
      reference_type: "admin_adjustment",
      idempotency_key: idempotencyKey,
      description: reason,
      created_by: admin.userId,
    });

  if (ledgerError) {
    return { success: false, error: ledgerError.message };
  }

  revalidateAdminBillingPaths();
  return {
    success: true,
    message: `Immutable ${direction} adjustment appended to wallet ledger.`,
  };
}

export async function saveProviderInvoiceAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const invoiceId = String(formData.get("invoiceId") ?? "").trim();
  if (invoiceId && !isValidUuid(invoiceId)) {
    return { success: false, error: "Invalid provider invoice identifier." };
  }

  const invoiceNumber = String(formData.get("invoiceNumber") ?? "").trim();
  const providerName =
    String(formData.get("providerName") ?? "Meta / Solution Partner").trim() ||
    "Meta / Solution Partner";
  const billingPeriodStart = String(formData.get("billingPeriodStart") ?? "").trim();
  const billingPeriodEnd = String(formData.get("billingPeriodEnd") ?? "").trim();
  const providerTotalInr = Number(String(formData.get("providerTotalInr") ?? "0").trim());
  const nexoraMarginTotalInr = Number(
    String(formData.get("nexoraMarginTotalInr") ?? "0").trim()
  );
  const taxTotalInr = Number(String(formData.get("taxTotalInr") ?? "0").trim());
  const nexoraBilledTotalInr = Number(
    String(formData.get("nexoraBilledTotalInr") ?? "0").trim()
  );
  const status = (String(formData.get("status") ?? "draft").trim() ||
    "draft") as ProviderInvoiceStatus;
  const notes = String(formData.get("notes") ?? "").trim();

  const fieldErrors = validateProviderInvoiceInput({
    invoiceNumber,
    providerName,
    billingPeriodStart,
    billingPeriodEnd,
    providerTotalInr,
    nexoraMarginTotalInr,
    taxTotalInr,
    nexoraBilledTotalInr,
    status,
    notes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the provider invoice fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const payload = {
    invoice_number: invoiceNumber,
    provider_name: providerName,
    billing_period_start: billingPeriodStart,
    billing_period_end: billingPeriodEnd,
    currency: "INR",
    provider_total_paise: Math.round(providerTotalInr * 100),
    nexora_margin_total_paise: Math.round(nexoraMarginTotalInr * 100),
    tax_total_paise: Math.round(taxTotalInr * 100),
    nexora_billed_total_paise: Math.round(nexoraBilledTotalInr * 100),
    status,
    notes,
    recorded_by: admin.userId,
  };

  if (invoiceId) {
    const { error } = await supabase
      .from("whatsapp_provider_invoices")
      .update(payload)
      .eq("id", invoiceId);
    if (error) return { success: false, error: error.message };
  } else {
    const { error } = await supabase
      .from("whatsapp_provider_invoices")
      .insert(payload);
    if (error) return { success: false, error: error.message };
  }

  revalidateAdminBillingPaths();
  return {
    success: true,
    message: "Provider invoice saved.",
  };
}

export async function updatePricingRateCardAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const pricingCategory = String(
    formData.get("pricingCategory") ?? ""
  ).trim() as WhatsAppPricingCategory;
  const providerCostPaise = Number(
    String(formData.get("providerCostPaise") ?? "").trim()
  );
  const serviceMarginBps = Number(
    String(formData.get("serviceMarginBps") ?? "2000").trim()
  );
  const gstBps = Number(String(formData.get("gstBps") ?? "1800").trim());
  const draftRaw = String(formData.get("isDraftRateCard") ?? "true").trim();
  const isDraftRateCard = draftRaw === "true" || draftRaw === "on";

  const fieldErrors = validatePricingRateCardInput({
    pricingCategory,
    providerCostPaise,
    serviceMarginBps,
    gstBps,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the rate card values.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("whatsapp_pricing_configs")
    .update({
      provider_cost_paise: providerCostPaise,
      service_margin_bps: serviceMarginBps,
      gst_bps: gstBps,
      is_draft_rate_card: isDraftRateCard,
      effective_from: new Date().toISOString(),
    })
    .eq("pricing_category", pricingCategory);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidateAdminBillingPaths();
  return {
    success: true,
    message: `Updated ${pricingCategory} WhatsApp pricing rate card.`,
  };
}

const VALID_SUBSCRIPTION_STATUSES = new Set<BusinessSubscriptionStatus>([
  "trial",
  "pending",
  "active",
  "past_due",
  "paused",
  "cancelled",
  "expired",
]);

const VALID_SETUP_FEE_STATUSES = new Set<SubscriptionSetupFeeStatus>([
  "pending",
  "paid",
  "waived",
]);

export async function adminUpdateSubscriptionAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const admin = await requirePlatformAdminContext();
  if (!admin.ok) {
    return { success: false, error: admin.error };
  }

  const businessId = String(formData.get("businessId") ?? "").trim();
  const subscriptionStatusRaw = String(
    formData.get("subscriptionStatus") ?? ""
  ).trim();
  const setupFeeStatusRaw = String(formData.get("setupFeeStatus") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();

  const fieldErrors: Record<string, string[]> = {};
  if (!isValidUuid(businessId)) {
    fieldErrors.businessId = ["Valid business ID is required."];
  }
  if (
    !VALID_SUBSCRIPTION_STATUSES.has(
      subscriptionStatusRaw as BusinessSubscriptionStatus
    )
  ) {
    fieldErrors.subscriptionStatus = [
      "Subscription status must be one of trial, pending, active, past_due, paused, cancelled, or expired.",
    ];
  }
  if (
    !VALID_SETUP_FEE_STATUSES.has(
      setupFeeStatusRaw as SubscriptionSetupFeeStatus
    )
  ) {
    fieldErrors.setupFeeStatus = [
      "Setup fee status must be one of pending, paid, or waived.",
    ];
  }
  if (notes.length > 500) {
    fieldErrors.notes = ["Notes must be 500 characters or fewer."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      error: "Please correct the subscription fields.",
      fieldErrors,
    };
  }

  const subscriptionStatus =
    subscriptionStatusRaw as BusinessSubscriptionStatus;
  const setupFeeStatus = setupFeeStatusRaw as SubscriptionSetupFeeStatus;

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("business_subscriptions")
    .upsert(
      {
        business_id: businessId,
        subscription_status: subscriptionStatus,
        setup_fee_status: setupFeeStatus,
        notes,
      },
      { onConflict: "business_id" }
    );

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/admin/billing");
  revalidatePath("/dashboard/admin/subscriptions");

  return {
    success: true,
    message: "Business subscription updated.",
  };
}

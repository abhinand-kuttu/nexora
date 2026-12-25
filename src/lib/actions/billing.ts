"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  getRazorpayCredentials,
  isPaymentGatewayLiveEnabled,
  isRazorpayConfigured,
} from "@/lib/billing/config";
import {
  normalizeWhatsAppPhone,
  validateLowBalanceAlertsInput,
  validateRechargeAmountInput,
} from "@/lib/validation";
import type { ActionResult } from "@/types/nexora";

function isMissingPhase5TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

function revalidateBillingPaths() {
  revalidatePath("/dashboard/billing");
  revalidatePath("/dashboard/settings");
}

export interface CreatedRazorpayOrderData {
  orderId: string;
  gatewayOrderId: string;
  amountPaise: number;
  currency: string;
  keyId: string;
}

export async function updateLowBalanceAlertsAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can update billing alert settings.",
    };
  }

  const thresholdRaw = String(formData.get("lowBalanceThresholdInr") ?? "500").trim();
  const lowBalanceThresholdInr = Number(thresholdRaw);
  const enabledRaw = String(formData.get("lowBalanceAlertsEnabled") ?? "false").trim();
  const lowBalanceAlertsEnabled = enabledRaw === "true" || enabledRaw === "on";
  const alertEmail = String(formData.get("alertEmail") ?? "").trim();
  const rawWhatsapp = String(formData.get("alertWhatsappNumber") ?? "").trim();

  const fieldErrors = validateLowBalanceAlertsInput({
    lowBalanceThresholdInr,
    lowBalanceAlertsEnabled,
    alertEmail,
    alertWhatsappNumber: rawWhatsapp,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the highlighted alert settings.",
      fieldErrors,
    };
  }

  const normalizedWhatsapp = rawWhatsapp
    ? normalizeWhatsAppPhone(rawWhatsapp) ?? ""
    : "";
  const thresholdPaise = Math.round(lowBalanceThresholdInr * 100);
  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: existingWallet, error: lookupError } = await supabase
    .from("whatsapp_billing_wallets")
    .select("id")
    .eq("business_id", businessId)
    .maybeSingle();

  if (isMissingPhase5TableError(lookupError)) {
    return {
      success: false,
      error:
        "Phase 5 billing tables are not yet applied in Supabase. Run the Phase 5 migration first.",
    };
  }

  if (lookupError) {
    return { success: false, error: lookupError.message };
  }

  if (existingWallet) {
    const { error: updateError } = await supabase
      .from("whatsapp_billing_wallets")
      .update({
        low_balance_threshold_paise: thresholdPaise,
        low_balance_alerts_enabled: lowBalanceAlertsEnabled,
        alert_email: alertEmail,
        alert_whatsapp_number: normalizedWhatsapp,
      })
      .eq("business_id", businessId);

    if (updateError) {
      return { success: false, error: updateError.message };
    }
  } else {
    const { error: insertError } = await supabase
      .from("whatsapp_billing_wallets")
      .insert({
        business_id: businessId,
        available_balance_paise: 0,
        total_recharged_paise: 0,
        total_usage_deducted_paise: 0,
        total_refunded_paise: 0,
        live_billing_enabled: false,
        low_balance_threshold_paise: thresholdPaise,
        low_balance_alerts_enabled: lowBalanceAlertsEnabled,
        alert_email: alertEmail,
        alert_whatsapp_number: normalizedWhatsapp,
      });

    if (insertError) {
      return { success: false, error: insertError.message };
    }
  }

  revalidateBillingPaths();
  return {
    success: true,
    message: "Low-balance alert preferences saved.",
  };
}

export async function createRazorpayRechargeOrderAction(
  _prevState: ActionResult<CreatedRazorpayOrderData> | null,
  formData: FormData
): Promise<ActionResult<CreatedRazorpayOrderData>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can initiate wallet recharges.",
    };
  }

  if (!isPaymentGatewayLiveEnabled()) {
    return {
      success: false,
      error:
        "Online wallet recharges are currently disabled (PAYMENT_GATEWAY_LIVE_ENABLED is not set to true).",
    };
  }

  if (!isRazorpayConfigured()) {
    return {
      success: false,
      error:
        "Razorpay gateway credentials are incomplete. Configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET.",
    };
  }

  const amountRaw = String(formData.get("amountInr") ?? "").trim();
  const amountInr = Number(amountRaw);
  const fieldErrors = validateRechargeAmountInput({ amountInr });
  if (fieldErrors) {
    return {
      success: false,
      error: "Please enter a valid recharge amount between ₹100 and ₹1,00,000.",
      fieldErrors,
    };
  }

  const walletCreditPaise = Math.round(amountInr * 100);
  const gatewayTaxPaise = 0;
  const totalChargePaise = walletCreditPaise + gatewayTaxPaise;
  const businessId = workspace.activeBusiness.id;
  const creds = getRazorpayCredentials();
  const receipt = `nx_${businessId.slice(0, 8)}_${Date.now()}`;
  const authHeader = Buffer.from(`${creds.keyId}:${creds.keySecret}`).toString(
    "base64"
  );

  let gatewayOrderId = "";
  try {
    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        Authorization: `Basic ${authHeader}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: totalChargePaise,
        currency: "INR",
        receipt,
        notes: {
          business_id: businessId,
          requested_by: workspace.user.id,
        },
      }),
    });

    const json = (await response.json().catch(() => ({}))) as {
      id?: string;
      error?: { description?: string };
    };

    if (!response.ok || !json.id) {
      return {
        success: false,
        error:
          json.error?.description ??
          `Razorpay order creation failed with status ${response.status}.`,
      };
    }

    gatewayOrderId = json.id;
  } catch {
    return {
      success: false,
      error: "Unable to reach Razorpay Orders API. Please try again.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: orderRow, error: insertError } = await supabase
    .from("whatsapp_recharge_orders")
    .insert({
      business_id: businessId,
      gateway_provider: "razorpay",
      gateway_order_id: gatewayOrderId,
      currency: "INR",
      wallet_credit_paise: walletCreditPaise,
      gateway_tax_paise: gatewayTaxPaise,
      total_charge_paise: totalChargePaise,
      status: "created",
      requested_by: workspace.user.id,
      metadata: { receipt },
    })
    .select("id, gateway_order_id, total_charge_paise, currency")
    .single();

  if (isMissingPhase5TableError(insertError)) {
    return {
      success: false,
      error:
        "Phase 5 billing tables are not yet applied in Supabase. Run the Phase 5 migration first.",
    };
  }

  if (insertError || !orderRow) {
    return {
      success: false,
      error:
        insertError?.message ?? "Failed to record recharge order in database.",
    };
  }

  revalidateBillingPaths();
  return {
    success: true,
    message:
      "Recharge order created. Wallet balance will credit automatically once the verified Razorpay webhook confirms payment.",
    data: {
      orderId: orderRow.id,
      gatewayOrderId: orderRow.gateway_order_id,
      amountPaise: orderRow.total_charge_paise,
      currency: orderRow.currency,
      keyId: creds.keyId,
    },
  };
}

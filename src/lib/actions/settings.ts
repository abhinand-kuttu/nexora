"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidPhone,
  isValidTime24h,
  isValidUuid,
  validatePasswordStrength,
} from "@/lib/validation";
import type { CustomerNotificationChannel } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

function isSchemaColumnMismatchError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

export async function updateAccountProfileAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  const fieldErrors: Record<string, string[]> = {};
  if (fullName.length < 2 || fullName.length > 80) {
    fieldErrors.fullName = ["Full name must be between 2 and 80 characters."];
  }
  if (phone && !isValidPhone(phone)) {
    fieldErrors.phone = ["Please enter a valid phone number."];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      error: "Please fix the highlighted account fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Authentication required." };
  }

  const { error } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      phone,
    })
    .eq("id", user.id);

  if (error) {
    return { success: false, error: error.message };
  }

  await supabase.auth.updateUser({
    data: { full_name: fullName, phone },
  });

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/settings/account");

  return {
    success: true,
    message: "Account profile saved.",
  };
}

export async function updateAccountPasswordAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  const strengthError = validatePasswordStrength(newPassword);
  if (strengthError) {
    return {
      success: false,
      error: strengthError,
      fieldErrors: { newPassword: [strengthError] },
    };
  }

  if (newPassword !== confirmPassword) {
    return {
      success: false,
      error: "Passwords do not match.",
      fieldErrors: { confirmPassword: ["Passwords do not match."] },
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Authentication required." };
  }

  const { error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  return {
    success: true,
    message: "Password updated successfully.",
  };
}

export async function updateNotificationPreferencesAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const businessId = String(formData.get("businessId") ?? "").trim();
  if (!isValidUuid(businessId)) {
    return { success: false, error: "Invalid business ID." };
  }

  const emailBookingAlerts = formData.get("emailBookingAlerts") === "on";
  const emailPaymentAlerts = formData.get("emailPaymentAlerts") === "on";
  const emailDailySummary = formData.get("emailDailySummary") === "on";

  const whatsappRecipientNumber = String(
    formData.get("whatsappRecipientNumber") ?? ""
  ).trim();
  const whatsappReportTime = String(
    formData.get("whatsappReportTime") ?? "20:00"
  ).trim() || "20:00";
  const whatsappReportTimezone = String(
    formData.get("whatsappReportTimezone") ?? "UTC"
  ).trim();
  const whatsappIncludeRevenue = formData.get("whatsappIncludeRevenue") === "on";
  const whatsappIncludeBookings = formData.get("whatsappIncludeBookings") === "on";
  const whatsappIncludePendingPayments =
    formData.get("whatsappIncludePendingPayments") === "on";

  const hasChannelField = formData.has("customerNotificationChannel");
  const rawChannel = String(
    formData.get("customerNotificationChannel") ?? ""
  )
    .trim()
    .toLowerCase();
  const hasPostWashEnabledField =
    formData.has("postWashAlertEnabled") || hasChannelField;
  const rawPostWashEnabled = formData.get("postWashAlertEnabled");
  const postWashAlertEnabled =
    rawPostWashEnabled === "on" || rawPostWashEnabled === "true";

  const fieldErrors: Record<string, string[]> = {};
  if (whatsappRecipientNumber && !isValidPhone(whatsappRecipientNumber)) {
    fieldErrors.whatsappRecipientNumber = [
      "Enter a valid WhatsApp phone number (include country code, e.g. +1 555 0199).",
    ];
  }
  if (!isValidTime24h(whatsappReportTime)) {
    fieldErrors.whatsappReportTime = [
      "Select a valid 24-hour dispatch time (HH:MM).",
    ];
  }
  if (hasChannelField && rawChannel !== "whatsapp" && rawChannel !== "sms") {
    fieldErrors.customerNotificationChannel = [
      "Select either WhatsApp or SMS as your customer notification channel.",
    ];
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      error: "Please review the highlighted notification fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Authentication required." };
  }

  const { data: member } = await supabase
    .from("business_members")
    .select("role")
    .eq("business_id", businessId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return {
      success: false,
      error: "Only business owners or admins can modify notification preferences.",
    };
  }

  const basePayload = {
    business_id: businessId,
    email_booking_alerts: emailBookingAlerts,
    email_payment_alerts: emailPaymentAlerts,
    email_daily_summary: emailDailySummary,
    whatsapp_daily_report_enabled: false,
    whatsapp_recipient_number: whatsappRecipientNumber,
    whatsapp_report_time: whatsappReportTime,
    whatsapp_report_timezone: whatsappReportTimezone || "UTC",
    whatsapp_include_revenue: whatsappIncludeRevenue,
    whatsapp_include_bookings: whatsappIncludeBookings,
    whatsapp_include_pending_payments: whatsappIncludePendingPayments,
    whatsapp_integration_status: "coming_soon" as const,
    updated_by: user.id,
  };

  const extendedPayload = {
    ...basePayload,
    ...(hasChannelField
      ? {
          customer_notification_channel:
            rawChannel as CustomerNotificationChannel,
        }
      : {}),
    ...(hasPostWashEnabledField
      ? { post_wash_alert_enabled: postWashAlertEnabled }
      : {}),
  };

  let { error } = await supabase
    .from("notification_preferences")
    .upsert(extendedPayload, { onConflict: "business_id" });

  if (error && isSchemaColumnMismatchError(error)) {
    const fallback = await supabase
      .from("notification_preferences")
      .upsert(basePayload, { onConflict: "business_id" });
    error = fallback.error;
  }

  if (error) {
    return {
      success: false,
      error:
        error.code === "42501"
          ? "Only business owners or admins can modify notification preferences."
          : error.message,
    };
  }

  revalidatePath("/dashboard/settings/notifications");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/marketing");
  revalidatePath("/dashboard", "layout");

  return {
    success: true,
    message: "Notification preferences saved.",
  };
}

export async function updateCustomerNotificationChannelAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return { success: false, error: "Supabase is not configured." };
  }

  const workspace = await getWorkspaceContextOrRedirect();

  const businessId = String(formData.get("businessId") ?? "").trim();
  if (!isValidUuid(businessId) || businessId !== workspace.activeBusiness.id) {
    return {
      success: false,
      error: "Invalid or mismatched business workspace identifier.",
    };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error:
        "Only business owners or admins can change customer notification channel settings.",
    };
  }

  const rawChannel = String(
    formData.get("customerNotificationChannel") ?? formData.get("channel") ?? ""
  )
    .trim()
    .toLowerCase();

  if (rawChannel !== "whatsapp" && rawChannel !== "sms") {
    return {
      success: false,
      error:
        "Choose exactly one customer notification channel: WhatsApp or SMS.",
      fieldErrors: {
        customerNotificationChannel: [
          "Channel must be either 'whatsapp' or 'sms'.",
        ],
      },
    };
  }

  const channel: CustomerNotificationChannel = rawChannel;
  const rawEnabled = formData.get("postWashAlertEnabled");
  const postWashAlertEnabled =
    rawEnabled === "on" || rawEnabled === "true";

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        business_id: workspace.activeBusiness.id,
        customer_notification_channel: channel,
        post_wash_alert_enabled: postWashAlertEnabled,
        updated_by: workspace.user.id,
      },
      { onConflict: "business_id" }
    );

  if (error) {
    if (isSchemaColumnMismatchError(error)) {
      return {
        success: false,
        error:
          "Customer notification channel columns are not yet migrated. Apply the Phase 7 SQL migration first.",
      };
    }
    return {
      success: false,
      error:
        error.code === "42501"
          ? "Only business owners or admins can modify notification preferences."
          : error.message,
    };
  }

  if (channel === "sms") {
    const { error: pauseCampaignsError } = await supabase
      .from("marketing_campaigns")
      .update({
        automation_enabled: false,
        next_run_at: null,
      })
      .eq("business_id", workspace.activeBusiness.id)
      .eq("automation_enabled", true);

    if (
      pauseCampaignsError &&
      pauseCampaignsError.code !== "PGRST205" &&
      pauseCampaignsError.code !== "42P01" &&
      !isSchemaColumnMismatchError(pauseCampaignsError)
    ) {
      console.error(
        "Non-fatal error pausing WhatsApp marketing campaigns after SMS switch:",
        pauseCampaignsError.message
      );
    }
  }

  revalidatePath("/dashboard/settings/notifications");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/marketing");
  revalidatePath("/dashboard", "layout");

  return {
    success: true,
    message: `Customer notifications set to ${channel === "whatsapp" ? "WhatsApp" : "SMS"}${postWashAlertEnabled ? " (Post-wash alerts enabled)" : " (Post-wash alerts paused)"}.`,
  };
}

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  isValidPhone,
  isValidTime24h,
  isValidUuid,
  validatePasswordStrength,
} from "@/lib/validation";
import type { ActionResult } from "@/types/nexora";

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

  const whatsappDailyReportEnabled =
    formData.get("whatsappDailyReportEnabled") === "on";
  const whatsappRecipientNumber = String(
    formData.get("whatsappRecipientNumber") ?? ""
  ).trim();
  const whatsappReportTime = String(
    formData.get("whatsappReportTime") ?? "20:00"
  ).trim();
  const whatsappReportTimezone = String(
    formData.get("whatsappReportTimezone") ?? "UTC"
  ).trim();
  const whatsappIncludeRevenue = formData.get("whatsappIncludeRevenue") === "on";
  const whatsappIncludeBookings = formData.get("whatsappIncludeBookings") === "on";
  const whatsappIncludePendingPayments =
    formData.get("whatsappIncludePendingPayments") === "on";

  const fieldErrors: Record<string, string[]> = {};
  if (whatsappRecipientNumber && !isValidPhone(whatsappRecipientNumber)) {
    fieldErrors.whatsappRecipientNumber = [
      "Enter a valid WhatsApp phone number (include country code, e.g. +1 555 0199).",
    ];
  }
  if (whatsappDailyReportEnabled && !whatsappRecipientNumber) {
    fieldErrors.whatsappRecipientNumber = [
      "Provide a recipient WhatsApp number to save daily report schedule preferences.",
    ];
  }
  if (!isValidTime24h(whatsappReportTime)) {
    fieldErrors.whatsappReportTime = ["Select a valid 24-hour dispatch time (HH:MM)."];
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

  const { error } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        business_id: businessId,
        email_booking_alerts: emailBookingAlerts,
        email_payment_alerts: emailPaymentAlerts,
        email_daily_summary: emailDailySummary,
        whatsapp_daily_report_enabled: whatsappDailyReportEnabled,
        whatsapp_recipient_number: whatsappRecipientNumber,
        whatsapp_report_time: whatsappReportTime,
        whatsapp_report_timezone: whatsappReportTimezone || "UTC",
        whatsapp_include_revenue: whatsappIncludeRevenue,
        whatsapp_include_bookings: whatsappIncludeBookings,
        whatsapp_include_pending_payments: whatsappIncludePendingPayments,
        whatsapp_integration_status: "coming_soon",
        updated_by: user.id,
      },
      { onConflict: "business_id" }
    );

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

  return {
    success: true,
    message:
      "Notification preferences saved. WhatsApp delivery remains queued for Phase 2 provider activation.",
  };
}

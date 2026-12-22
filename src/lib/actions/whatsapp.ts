"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidUuid,
  normalizeWhatsAppPhone,
  validateWhatsAppSettingsInput,
} from "@/lib/validation";
import {
  computeNextRetryIso,
  getLocalClockInTimezone,
  getWeeklyDateRange,
} from "@/lib/whatsapp/report-format";
import {
  generateDailyWhatsAppReportForBusiness,
  generateWeeklyWhatsAppReportForBusiness,
} from "@/lib/whatsapp/report-service";
import {
  sendWhatsAppSandboxPing,
  sendWhatsAppTemplateReport,
  testWhatsAppCloudConnection,
  type WhatsAppSendResult,
} from "@/lib/whatsapp/cloud-api";
import type { Json } from "@/types/database";
import type {
  ActionResult,
  DailyWhatsAppReportData,
  WhatsAppConnectionTestData,
} from "@/types/nexora";

export async function saveWhatsAppSettingsAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  const businessId = String(formData.get("businessId") ?? "").trim();
  if (!isValidUuid(businessId) || businessId !== workspace.activeBusiness.id) {
    return {
      success: false,
      error: "Business workspace mismatch. Refresh and try again.",
    };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can configure WhatsApp reports.",
    };
  }

  const enabled = formData.get("enabled") === "on";
  const recipientNumberRaw = String(formData.get("recipientNumber") ?? "").trim();
  const deliveryDayOfWeek = Number(
    formData.get("deliveryDayOfWeek") ?? 0
  );
  const deliveryTime =
    String(formData.get("deliveryTime") ?? "21:00").trim() || "21:00";
  const timezone =
    String(formData.get("timezone") ?? "Asia/Kolkata").trim() || "Asia/Kolkata";
  const consentGranted = formData.get("consentGranted") === "on";

  const fieldErrors = validateWhatsAppSettingsInput({
    enabled,
    recipientNumber: recipientNumberRaw,
    deliveryDayOfWeek,
    deliveryTime,
    timezone,
    consentGranted,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted WhatsApp settings fields.",
      fieldErrors,
    };
  }

  const normalizedPhone = recipientNumberRaw
    ? (normalizeWhatsAppPhone(recipientNumberRaw) ?? recipientNumberRaw)
    : "";

  const supabase = await createServerSupabaseClient();
  const { data: existing } = await supabase
    .from("whatsapp_report_settings")
    .select("consent_granted, consent_granted_at, consent_granted_by")
    .eq("business_id", businessId)
    .maybeSingle();

  const nowIso = new Date().toISOString();
  const consentTimestamp = consentGranted
    ? (existing?.consent_granted && existing?.consent_granted_at
        ? existing.consent_granted_at
        : nowIso)
    : null;
  const consentUserId = consentGranted
    ? (existing?.consent_granted && existing?.consent_granted_by
        ? existing.consent_granted_by
        : workspace.user.id)
    : null;

  let { error } = await supabase.from("whatsapp_report_settings").upsert(
    {
      business_id: businessId,
      enabled,
      recipient_number: normalizedPhone,
      report_frequency: "weekly",
      delivery_day_of_week: deliveryDayOfWeek,
      delivery_time: deliveryTime,
      timezone,
      consent_granted: consentGranted,
      consent_granted_at: consentTimestamp,
      consent_granted_by: consentUserId,
      updated_by: workspace.user.id,
    },
    { onConflict: "business_id" }
  );

  if (
    error &&
    (error.code === "PGRST204" || error.message?.includes("schema cache"))
  ) {
    const fallback = await supabase.from("whatsapp_report_settings").upsert(
      {
        business_id: businessId,
        enabled,
        recipient_number: normalizedPhone,
        delivery_time: deliveryTime,
        timezone,
        consent_granted: consentGranted,
        consent_granted_at: consentTimestamp,
        consent_granted_by: consentUserId,
        updated_by: workspace.user.id,
      },
      { onConflict: "business_id" }
    );
    error = fallback.error;
  }

  if (error) {
    return {
      success: false,
      error:
        error.code === "42501"
          ? "Only business owners or admins can update WhatsApp settings."
          : error.message,
    };
  }

  revalidatePath("/dashboard/settings/whatsapp");
  revalidatePath("/dashboard/reports/history");

  const dayNames = [
    "Sundays",
    "Mondays",
    "Tuesdays",
    "Wednesdays",
    "Thursdays",
    "Fridays",
    "Saturdays",
  ];
  const dayLabel = dayNames[deliveryDayOfWeek] ?? "Sundays";

  return {
    success: true,
    message: enabled
      ? `Weekly WhatsApp owner reports scheduled for ${dayLabel} at ${deliveryTime} (${timezone}).`
      : "WhatsApp weekly report settings saved (automated delivery disabled).",
  };
}

export async function testWhatsAppConnectionAction(): Promise<
  ActionResult<WhatsAppConnectionTestData>
> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can test the WhatsApp connection.",
    };
  }

  const result = await testWhatsAppCloudConnection();
  return {
    success: result.success,
    message: result.message,
    error: result.error,
    data: result.data,
  };
}

async function executeLoggedDiagnosticSend({
  businessId,
  recipientOverride,
  keyPrefix,
  reportDate,
  initialPayload,
  successLabel,
  failureLabel,
  buildPayloadAndSend,
}: {
  businessId: string;
  recipientOverride?: string;
  keyPrefix: string;
  reportDate: (timezone: string) => string;
  initialPayload: Json;
  successLabel: string;
  failureLabel: string;
  buildPayloadAndSend: (
    normalizedPhone: string,
    timezone: string
  ) => Promise<{ payload: Json; result: WhatsAppSendResult }>;
}): Promise<ActionResult<{ logId: string; messageId?: string }>> {
  const supabase = await createServerSupabaseClient();
  const { data: settings, error: settingsError } = await supabase
    .from("whatsapp_report_settings")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (settingsError) {
    return { success: false, error: settingsError.message };
  }

  if (!settings || !settings.consent_granted) {
    return {
      success: false,
      error:
        "Save your WhatsApp settings with explicit owner consent enabled before sending a test message.",
    };
  }

  const candidateNumber = (recipientOverride || settings.recipient_number || "").trim();
  const normalizedPhone = normalizeWhatsAppPhone(candidateNumber);
  if (!normalizedPhone) {
    return {
      success: false,
      error:
        "Enter and save a valid recipient WhatsApp number with country code first.",
    };
  }

  const tz = settings.timezone || "Asia/Kolkata";
  const targetDate = reportDate(tz);
  const idempotencyKey = `${keyPrefix}:${businessId}:${Date.now()}:${crypto.randomUUID()}`;
  let { data: logRow, error: insertError } = await supabase
    .from("whatsapp_report_logs")
    .insert({
      business_id: businessId,
      report_period_start: getWeeklyDateRange(targetDate).periodStart,
      report_date: targetDate,
      scheduled_for: new Date().toISOString(),
      recipient_number: normalizedPhone,
      timezone: tz,
      delivery_time: settings.delivery_time,
      trigger_type: "test",
      status: "pending",
      idempotency_key: idempotencyKey,
      attempt_count: 1,
      max_attempts: 3,
      report_payload: initialPayload,
    })
    .select("id")
    .single();

  if (
    insertError &&
    (insertError.code === "PGRST204" || insertError.message?.includes("schema cache"))
  ) {
    const fallback = await supabase
      .from("whatsapp_report_logs")
      .insert({
        business_id: businessId,
        report_date: targetDate,
        scheduled_for: new Date().toISOString(),
        recipient_number: normalizedPhone,
        timezone: tz,
        delivery_time: settings.delivery_time,
        trigger_type: "test",
        status: "pending",
        idempotency_key: idempotencyKey,
        attempt_count: 1,
        max_attempts: 3,
        report_payload: initialPayload,
      })
      .select("id")
      .single();
    logRow = fallback.data;
    insertError = fallback.error;
  }

  if (insertError || !logRow) {
    return {
      success: false,
      error: insertError?.message ?? "Unable to create WhatsApp delivery log.",
    };
  }

  const { payload, result: sendRes } = await buildPayloadAndSend(normalizedPhone, tz);
  const nowIso = new Date().toISOString();
  const finalStatus = sendRes.ok ? "sent" : "failed";

  await Promise.all([
    supabase
      .from("whatsapp_report_logs")
      .update({
        status: finalStatus,
        attempt_count: sendRes.attempts,
        provider_message_id: sendRes.messageId ?? null,
        error_code: sendRes.ok ? null : (sendRes.errorCode ?? "DELIVERY_FAILED"),
        error_message: sendRes.ok ? null : (sendRes.errorMessage ?? failureLabel),
        next_retry_at:
          !sendRes.ok && sendRes.retryable
            ? computeNextRetryIso(sendRes.attempts)
            : null,
        report_payload: payload,
        sent_at: sendRes.ok ? nowIso : null,
      })
      .eq("id", logRow.id)
      .eq("business_id", businessId),
    supabase
      .from("whatsapp_report_settings")
      .update({
        last_delivery_status: finalStatus,
        last_delivery_at: nowIso,
        last_error: sendRes.ok ? null : (sendRes.errorMessage ?? failureLabel),
      })
      .eq("business_id", businessId),
  ]);

  revalidatePath("/dashboard/settings/whatsapp");
  revalidatePath("/dashboard/reports/history");

  if (!sendRes.ok) {
    return {
      success: false,
      error: sendRes.errorMessage ?? failureLabel,
      data: { logId: logRow.id },
    };
  }

  return {
    success: true,
    message: `${successLabel} (Message ID: ${sendRes.messageId}).`,
    data: { logId: logRow.id, messageId: sendRes.messageId },
  };
}

export async function sendTestWhatsAppReportAction(
  recipientOverride?: string
): Promise<ActionResult<{ logId: string; messageId?: string }>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can send a test WhatsApp report.",
    };
  }

  return executeLoggedDiagnosticSend({
    businessId: workspace.activeBusiness.id,
    recipientOverride,
    keyPrefix: "test",
    reportDate: (tz) => getLocalClockInTimezone(new Date(), tz).dateIso,
    initialPayload: { trigger: "test_report" },
    successLabel: "Test report confirmed by Meta WhatsApp Cloud API",
    failureLabel: "WhatsApp test report delivery failed.",
    buildPayloadAndSend: async (normalizedPhone, tz) => {
      const report = await generateWeeklyWhatsAppReportForBusiness({
        businessId: workspace.activeBusiness.id,
        businessName: workspace.activeBusiness.name,
        currency: workspace.activeBusiness.currency,
        timezone: tz,
      });
      const result = await sendWhatsAppTemplateReport({
        recipientNumber: normalizedPhone,
        report,
      });
      return { payload: report as unknown as Json, result };
    },
  });
}

export async function sendWhatsAppSandboxPingAction(
  recipientOverride?: string
): Promise<ActionResult<{ logId: string; messageId?: string }>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can send a WhatsApp sandbox ping.",
    };
  }

  const sandboxPayload: Json = {
    mode: "hello_world_sandbox_ping",
    template: "hello_world",
  };

  return executeLoggedDiagnosticSend({
    businessId: workspace.activeBusiness.id,
    recipientOverride,
    keyPrefix: "sandbox",
    reportDate: (tz) => getLocalClockInTimezone(new Date(), tz).dateIso,
    initialPayload: sandboxPayload,
    successLabel: "Sandbox ping (hello_world) delivered via Meta WhatsApp Cloud API",
    failureLabel: "WhatsApp sandbox ping failed.",
    buildPayloadAndSend: async (normalizedPhone) => ({
      payload: sandboxPayload,
      result: await sendWhatsAppSandboxPing(normalizedPhone),
    }),
  });
}

export async function retryWhatsAppReportLogAction(
  logId: string
): Promise<ActionResult<{ messageId?: string }>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (!isValidUuid(logId)) {
    return { success: false, error: "Invalid report log identifier." };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can retry failed report deliveries.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const [{ data: logRow, error: logError }, { data: settings }] =
    await Promise.all([
      supabase
        .from("whatsapp_report_logs")
        .select("*")
        .eq("id", logId)
        .eq("business_id", workspace.activeBusiness.id)
        .maybeSingle(),
      supabase
        .from("whatsapp_report_settings")
        .select("consent_granted")
        .eq("business_id", workspace.activeBusiness.id)
        .maybeSingle(),
    ]);

  if (logError || !logRow) {
    return {
      success: false,
      error: "Report delivery log not found in this business workspace.",
    };
  }

  if (logRow.status !== "failed") {
    return {
      success: false,
      error: "Only failed delivery attempts can be retried.",
    };
  }

  if (logRow.attempt_count >= logRow.max_attempts) {
    return {
      success: false,
      error: `Maximum retry attempts (${logRow.max_attempts}) already reached for this report.`,
    };
  }

  if (!settings?.consent_granted) {
    return {
      success: false,
      error:
        "Owner consent must be active in WhatsApp Settings before retrying delivery.",
    };
  }

  const isSandboxPing =
    typeof logRow.report_payload === "object" &&
    logRow.report_payload !== null &&
    !Array.isArray(logRow.report_payload) &&
    (logRow.report_payload as Record<string, unknown>).mode ===
      "hello_world_sandbox_ping";

  let updatedPayload: Json = logRow.report_payload;
  let sendRes: WhatsAppSendResult;

  if (isSandboxPing) {
    sendRes = await sendWhatsAppSandboxPing(logRow.recipient_number);
  } else {
    const payloadObj =
      typeof logRow.report_payload === "object" &&
      logRow.report_payload !== null &&
      !Array.isArray(logRow.report_payload)
        ? (logRow.report_payload as Record<string, unknown>)
        : {};
    const isWeekly =
      Boolean(logRow.report_period_start) ||
      payloadObj.frequency !== "daily";

    const report: DailyWhatsAppReportData = isWeekly
      ? await generateWeeklyWhatsAppReportForBusiness({
          businessId: workspace.activeBusiness.id,
          businessName: workspace.activeBusiness.name,
          currency: workspace.activeBusiness.currency,
          timezone: logRow.timezone,
          reportDate: logRow.report_date,
        })
      : await generateDailyWhatsAppReportForBusiness({
          businessId: workspace.activeBusiness.id,
          businessName: workspace.activeBusiness.name,
          currency: workspace.activeBusiness.currency,
          timezone: logRow.timezone,
          reportDate: logRow.report_date,
        });
    updatedPayload = report as unknown as Json;
    sendRes = await sendWhatsAppTemplateReport({
      recipientNumber: logRow.recipient_number,
      report,
      maxRetries: 1,
    });
  }

  const nextAttempts = logRow.attempt_count + 1;
  const nowIso = new Date().toISOString();
  const nextStatus = sendRes.ok ? "sent" : "failed";

  await Promise.all([
    supabase
      .from("whatsapp_report_logs")
      .update({
        status: nextStatus,
        attempt_count: nextAttempts,
        provider_message_id: sendRes.messageId ?? logRow.provider_message_id,
        error_code: sendRes.ok ? null : (sendRes.errorCode ?? "RETRY_FAILED"),
        error_message: sendRes.ok ? null : (sendRes.errorMessage ?? "Retry failed."),
        next_retry_at:
          !sendRes.ok && sendRes.retryable && nextAttempts < logRow.max_attempts
            ? computeNextRetryIso(nextAttempts)
            : null,
        report_payload: updatedPayload,
        sent_at: sendRes.ok ? nowIso : null,
      })
      .eq("id", logRow.id)
      .eq("business_id", workspace.activeBusiness.id),
    supabase
      .from("whatsapp_report_settings")
      .update({
        last_delivery_status: nextStatus,
        last_delivery_at: nowIso,
        last_error: sendRes.ok ? null : (sendRes.errorMessage ?? "Retry failed."),
      })
      .eq("business_id", workspace.activeBusiness.id),
  ]);

  revalidatePath("/dashboard/settings/whatsapp");
  revalidatePath("/dashboard/reports/history");

  if (!sendRes.ok) {
    return {
      success: false,
      error: sendRes.errorMessage ?? "Retry delivery failed.",
    };
  }

  return {
    success: true,
    message: `Report delivered via Meta WhatsApp Cloud API (Message ID: ${sendRes.messageId}).`,
    data: { messageId: sendRes.messageId },
  };
}

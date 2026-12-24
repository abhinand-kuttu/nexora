"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidUuid,
  normalizeWhatsAppPhone,
  validateWhatsAppSettingsInput,
} from "@/lib/validation";
import { encryptWhatsAppToken } from "@/lib/whatsapp/crypto";
import {
  discoverMetaWhatsAppAccounts,
  exchangeMetaOAuthCode,
  getMetaOAuthAppConfig,
  isValidMetaNumericId,
  isWhatsAppIntegrationPaused,
  resolveMatchedWhatsAppAccount,
  WHATSAPP_PAUSED_MESSAGE,
} from "@/lib/whatsapp/oauth";
import {
  computeNextRetryIso,
  getLocalClockInTimezone,
  getWeeklyDateRange,
} from "@/lib/whatsapp/report-format";
import {
  buildWhatsAppConnectionSummary,
  generateWeeklyWhatsAppReportForBusiness,
  getDecryptedWhatsAppCredentialsForBusiness,
  getWhatsAppConnectionSummaryForBusiness,
  isMissingPhase3TableError,
} from "@/lib/whatsapp/report-service";
import {
  sendWhatsAppSandboxPing,
  sendWhatsAppTemplateReport,
  testWhatsAppCloudConnection,
  type WhatsAppConnectionCredentials,
  type WhatsAppSendResult,
} from "@/lib/whatsapp/cloud-api";
import type { Json, WhatsAppConnectionRow } from "@/types/database";
import type {
  ActionResult,
  DailyWhatsAppReportData,
  WhatsAppConnectionSummary,
  WhatsAppConnectionTestData,
  WhatsAppDiscoveredWaba,
} from "@/types/nexora";

const TEMPLATE_NAME_REGEX = /^[a-z0-9_]{1,128}$/;
const TEMPLATE_LANGUAGE_REGEX = /^[a-z]{2,3}(_[A-Za-z0-9]{2,4})?$/;

const CONN_SUMMARY_LEGACY_COLUMNS =
  "id, business_id, status, connection_method, waba_id, waba_name, phone_number_id, display_phone_number, verified_name, quality_rating, template_name, template_language, available_accounts, encrypted_access_token, token_iv, token_auth_tag, token_expires_at, connected_at, disconnected_at, last_error";

const CONN_SUMMARY_COLUMNS =
  "id, business_id, status, connection_method, meta_business_id, meta_business_name, waba_id, waba_name, phone_number_id, display_phone_number, verified_name, quality_rating, template_name, template_language, available_accounts, encrypted_access_token, token_iv, token_auth_tag, token_expires_at, connected_at, disconnected_at, last_error";

function isSchemaColumnMismatchError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    (error.code !== "PGRST205" &&
      Boolean(error.message?.includes("schema cache")))
  );
}

export async function completeEmbeddedSignupAction(input: {
  code: string;
  wabaId?: string;
  phoneNumberId?: string;
  metaBusinessId?: string;
}): Promise<ActionResult<WhatsAppConnectionSummary>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can connect a WhatsApp Business Account.",
    };
  }

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
    };
  }

  const code = (input.code ?? "").trim();
  if (!code) {
    return {
      success: false,
      error: "Meta Embedded Signup authorization code is missing.",
    };
  }

  const hintWabaId = (input.wabaId ?? "").trim();
  const hintPhoneNumberId = (input.phoneNumberId ?? "").trim();
  const hintBusinessId = (input.metaBusinessId ?? "").trim();
  if (hintWabaId && !isValidMetaNumericId(hintWabaId)) {
    return {
      success: false,
      error:
        "Invalid WhatsApp Business Account ID returned by Meta Embedded Signup.",
    };
  }
  if (hintPhoneNumberId && !isValidMetaNumericId(hintPhoneNumberId)) {
    return {
      success: false,
      error:
        "Invalid WhatsApp phone number ID returned by Meta Embedded Signup.",
    };
  }
  if (hintBusinessId && !isValidMetaNumericId(hintBusinessId)) {
    return {
      success: false,
      error:
        "Invalid Meta Business Portfolio ID returned by Meta Embedded Signup.",
    };
  }

  const oauthCfg = getMetaOAuthAppConfig();
  if (!oauthCfg.configured || !oauthCfg.encryptionConfigured) {
    return {
      success: false,
      error:
        "Meta OAuth app or server token encryption key is not configured.",
    };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();
  const nowIso = new Date().toISOString();

  try {
    const tokenResult = await exchangeMetaOAuthCode({ code });
    const discovery = await discoverMetaWhatsAppAccounts(
      tokenResult.accessToken,
      {
        hintBusinessId: hintBusinessId || undefined,
        hintWabaId: hintWabaId || undefined,
        hintPhoneNumberId: hintPhoneNumberId || undefined,
      }
    );

    if (discovery.accounts.length === 0) {
      const noAccountMsg =
        "No WhatsApp Business phone numbers were found on the authorized Meta account.";
      const baseNoAccountPayload = {
        business_id: businessId,
        status: "error" as const,
        connection_method: "embedded_signup" as const,
        meta_user_id: discovery.metaUserId,
        waba_id: null,
        waba_name: null,
        phone_number_id: null,
        display_phone_number: null,
        verified_name: null,
        quality_rating: null,
        available_accounts: [] as Json,
        encrypted_access_token: null,
        token_iv: null,
        token_auth_tag: null,
        token_expires_at: null,
        connected_by: workspace.user.id,
        last_error: noAccountMsg,
      };
      const { error: noAccountErr } = await supabase
        .from("whatsapp_connections")
        .upsert(
          {
            ...baseNoAccountPayload,
            meta_business_id: hintBusinessId || null,
            meta_business_name: null,
          },
          { onConflict: "business_id" }
        );
      if (isSchemaColumnMismatchError(noAccountErr)) {
        await supabase
          .from("whatsapp_connections")
          .upsert(baseNoAccountPayload, { onConflict: "business_id" });
      }
      return { success: false, error: noAccountMsg };
    }

    const encrypted = encryptWhatsAppToken(tokenResult.accessToken);
    const matched = resolveMatchedWhatsAppAccount(
      discovery.accounts,
      hintWabaId || undefined,
      hintPhoneNumberId || undefined,
      hintBusinessId || undefined
    );

    const matchedMetaBusinessId =
      matched?.waba.metaBusinessId ?? (hintBusinessId || null);
    const matchedMetaBusinessName =
      matched?.waba.metaBusinessName ??
      (hintBusinessId
        ? (discovery.accounts.find((a) => a.metaBusinessId === hintBusinessId)
            ?.metaBusinessName ?? null)
        : null);

    const baseSavePayload = {
      business_id: businessId,
      status: matched
        ? ("connected" as const)
        : ("pending_selection" as const),
      connection_method: "embedded_signup" as const,
      meta_user_id: discovery.metaUserId,
      waba_id: matched ? matched.waba.wabaId : null,
      waba_name: matched ? matched.waba.wabaName : null,
      phone_number_id: matched ? matched.phone.phoneNumberId : null,
      display_phone_number: matched ? matched.phone.displayPhoneNumber : null,
      verified_name: matched ? matched.phone.verifiedName : null,
      quality_rating: matched ? matched.phone.qualityRating : null,
      available_accounts: discovery.accounts as unknown as Json,
      encrypted_access_token: encrypted.encryptedAccessToken,
      token_iv: encrypted.tokenIv,
      token_auth_tag: encrypted.tokenAuthTag,
      token_expires_at: tokenResult.tokenExpiresAt,
      connected_by: workspace.user.id,
      connected_at: matched ? nowIso : null,
      disconnected_at: null,
      last_error: null,
    };

    let { data: savedRow, error: upsertError }: {
      data: Partial<WhatsAppConnectionRow> | null;
      error: { code?: string; message?: string } | null;
    } = await supabase
      .from("whatsapp_connections")
      .upsert(
        {
          ...baseSavePayload,
          meta_business_id: matchedMetaBusinessId,
          meta_business_name: matchedMetaBusinessName,
        },
        { onConflict: "business_id" }
      )
      .select(CONN_SUMMARY_COLUMNS)
      .single();

    if (isSchemaColumnMismatchError(upsertError)) {
      const fallback = await supabase
        .from("whatsapp_connections")
        .upsert(baseSavePayload, { onConflict: "business_id" })
        .select(CONN_SUMMARY_LEGACY_COLUMNS)
        .single();
      savedRow = fallback.data;
      upsertError = fallback.error;
    }

    if (upsertError) {
      return {
        success: false,
        error: isMissingPhase3TableError(upsertError)
          ? "Multi-tenant WhatsApp connections migration is pending."
          : (upsertError.message ?? "Failed to save WhatsApp connection."),
      };
    }

    revalidatePath("/dashboard/settings/whatsapp");

    const summary = buildWhatsAppConnectionSummary(businessId, savedRow);
    return {
      success: true,
      message: matched
        ? `Connected WhatsApp Business number ${matched.phone.displayPhoneNumber}.`
        : "Meta authorization succeeded. Select your WhatsApp Business phone number to finish connecting.",
      data: summary,
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to complete Meta WhatsApp Embedded Signup.",
    };
  }
}

export async function selectWhatsAppAccountAction(input: {
  wabaId: string;
  phoneNumberId: string;
  templateName?: string;
  templateLanguage?: string;
}): Promise<ActionResult<WhatsAppConnectionSummary>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can select a WhatsApp Business number.",
    };
  }

  const wabaId = (input.wabaId ?? "").trim();
  const phoneNumberId = (input.phoneNumberId ?? "").trim();
  if (!wabaId || !phoneNumberId) {
    return {
      success: false,
      error: "Select both a WhatsApp Business Account (WABA) and phone number.",
    };
  }

  const cleanTemplateName = (input.templateName ?? "").trim();
  const cleanTemplateLanguage = (input.templateLanguage ?? "").trim();
  if (cleanTemplateName && !TEMPLATE_NAME_REGEX.test(cleanTemplateName)) {
    return {
      success: false,
      error:
        "Invalid WhatsApp template name. Use lowercase letters, numbers, and underscores only (1–128 characters).",
    };
  }
  if (
    cleanTemplateLanguage &&
    !TEMPLATE_LANGUAGE_REGEX.test(cleanTemplateLanguage)
  ) {
    return {
      success: false,
      error:
        "Invalid WhatsApp template language code (e.g. en, en_US, pt_BR).",
    };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: existing, error: fetchError } = await supabase
    .from("whatsapp_connections")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (fetchError) {
    return {
      success: false,
      error: isMissingPhase3TableError(fetchError)
        ? "Multi-tenant WhatsApp connections migration is pending."
        : fetchError.message,
    };
  }

  if (
    !existing ||
    !existing.encrypted_access_token ||
    !existing.token_iv ||
    !existing.token_auth_tag
  ) {
    return {
      success: false,
      error:
        "No active Meta authorization found for this business. Connect via Meta Embedded Signup or OAuth first.",
    };
  }

  const availableAccounts = Array.isArray(existing.available_accounts)
    ? (existing.available_accounts as unknown as WhatsAppDiscoveredWaba[])
    : [];

  const matchedWaba = availableAccounts.find((w) => w.wabaId === wabaId);
  const matchedPhone = matchedWaba?.phoneNumbers.find(
    (p) => p.phoneNumberId === phoneNumberId
  );

  if (!matchedWaba || !matchedPhone) {
    return {
      success: false,
      error:
        "Selected WhatsApp Business number was not authorized for this business.",
    };
  }

  const nowIso = new Date().toISOString();

  const baseSelectUpdate = {
    status: "connected" as const,
    waba_id: matchedWaba.wabaId,
    waba_name: matchedWaba.wabaName,
    phone_number_id: matchedPhone.phoneNumberId,
    display_phone_number: matchedPhone.displayPhoneNumber,
    verified_name: matchedPhone.verifiedName,
    quality_rating: matchedPhone.qualityRating,
    ...(cleanTemplateName ? { template_name: cleanTemplateName } : {}),
    ...(cleanTemplateLanguage
      ? { template_language: cleanTemplateLanguage }
      : {}),
    connected_by: workspace.user.id,
    connected_at: nowIso,
    disconnected_at: null,
    last_error: null,
  };

  let { data: updatedRow, error: updateError }: {
    data: Partial<WhatsAppConnectionRow> | null;
    error: { code?: string; message?: string } | null;
  } = await supabase
    .from("whatsapp_connections")
    .update({
      ...baseSelectUpdate,
      meta_business_id: matchedWaba.metaBusinessId ?? null,
      meta_business_name: matchedWaba.metaBusinessName ?? null,
    })
    .eq("business_id", businessId)
    .select(CONN_SUMMARY_COLUMNS)
    .single();

  if (isSchemaColumnMismatchError(updateError)) {
    const fallback = await supabase
      .from("whatsapp_connections")
      .update(baseSelectUpdate)
      .eq("business_id", businessId)
      .select(CONN_SUMMARY_LEGACY_COLUMNS)
      .single();
    updatedRow = fallback.data;
    updateError = fallback.error;
  }

  if (updateError || !updatedRow) {
    return {
      success: false,
      error: updateError?.message ?? "Unable to save WhatsApp account selection.",
    };
  }

  revalidatePath("/dashboard/settings/whatsapp");

  return {
    success: true,
    message: `Connected ${matchedPhone.displayPhoneNumber} (${matchedWaba.wabaName}).`,
    data: buildWhatsAppConnectionSummary(businessId, updatedRow),
  };
}

export async function disconnectWhatsAppConnectionAction(): Promise<
  ActionResult<WhatsAppConnectionSummary>
> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can disconnect WhatsApp.",
    };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();
  const nowIso = new Date().toISOString();

  const baseDisconnectPayload = {
    business_id: businessId,
    status: "disconnected" as const,
    connection_method: null,
    meta_user_id: null,
    waba_id: null,
    waba_name: null,
    phone_number_id: null,
    display_phone_number: null,
    verified_name: null,
    quality_rating: null,
    available_accounts: [] as Json,
    encrypted_access_token: null,
    token_iv: null,
    token_auth_tag: null,
    token_expires_at: null,
    disconnected_at: nowIso,
    last_error: null,
  };

  let { data: updatedConn, error: connErr }: {
    data: Partial<WhatsAppConnectionRow> | null;
    error: { code?: string; message?: string } | null;
  } = await supabase
    .from("whatsapp_connections")
    .upsert(
      {
        ...baseDisconnectPayload,
        meta_business_id: null,
        meta_business_name: null,
      },
      { onConflict: "business_id" }
    )
    .select(CONN_SUMMARY_COLUMNS)
    .single();

  if (isSchemaColumnMismatchError(connErr)) {
    const fallback = await supabase
      .from("whatsapp_connections")
      .upsert(baseDisconnectPayload, { onConflict: "business_id" })
      .select(CONN_SUMMARY_LEGACY_COLUMNS)
      .single();
    updatedConn = fallback.data;
    connErr = fallback.error;
  }

  if (connErr && !isMissingPhase3TableError(connErr)) {
    return {
      success: false,
      error: connErr.message ?? "Failed to disconnect WhatsApp connection.",
    };
  }

  // Disable automated schedule while preserving delivery day/time, recipient, and report history
  await supabase
    .from("whatsapp_report_settings")
    .update({
      enabled: false,
      updated_by: workspace.user.id,
    })
    .eq("business_id", businessId);

  revalidatePath("/dashboard/settings/whatsapp");
  revalidatePath("/dashboard/reports/history");

  return {
    success: true,
    message:
      "WhatsApp Business connection disconnected and encrypted token removed. Weekly schedule preferences and report history were preserved.",
    data: buildWhatsAppConnectionSummary(businessId, updatedConn ?? null),
  };
}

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

  if (enabled) {
    if (isWhatsAppIntegrationPaused()) {
      return {
        success: false,
        error: WHATSAPP_PAUSED_MESSAGE,
      };
    }

    const { connection, migrationPending } =
      await getWhatsAppConnectionSummaryForBusiness(businessId);
    if (migrationPending) {
      return {
        success: false,
        error:
          "Multi-tenant WhatsApp connections migration is pending. Apply the database migration before enabling automated delivery.",
      };
    }
    if (connection.status !== "connected") {
      return {
        success: false,
        error:
          "Connect your business's WhatsApp Business Account before enabling automated weekly reports.",
      };
    }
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

  if (isSchemaColumnMismatchError(error)) {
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

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
      data: {
        configured: false,
        paused: true,
      },
    };
  }

  const { credentials, reason } =
    await getDecryptedWhatsAppCredentialsForBusiness(
      workspace.activeBusiness.id
    );

  if (!credentials) {
    return {
      success: false,
      error:
        reason ??
        "Connect your business's WhatsApp Business Account before testing.",
      data: {
        configured: false,
        paused: false,
      },
    };
  }

  const result = await testWhatsAppCloudConnection(credentials);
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
    timezone: string,
    credentials: WhatsAppConnectionCredentials
  ) => Promise<{ payload: Json; result: WhatsAppSendResult }>;
}): Promise<ActionResult<{ logId: string; messageId?: string }>> {
  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
    };
  }

  const { credentials, reason } =
    await getDecryptedWhatsAppCredentialsForBusiness(businessId);

  if (!credentials) {
    return {
      success: false,
      error:
        reason ??
        "Connect your business's WhatsApp Business Account before sending messages.",
    };
  }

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
  const weeklyRange = getWeeklyDateRange(reportDate(tz));
  const targetDate = weeklyRange.periodEnd;
  const idempotencyKey = `${keyPrefix}:${businessId}:${Date.now()}:${crypto.randomUUID()}`;
  let { data: logRow, error: insertError } = await supabase
    .from("whatsapp_report_logs")
    .insert({
      business_id: businessId,
      report_period_start: weeklyRange.periodStart,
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
      waba_id: credentials.wabaId,
      phone_number_id: credentials.phoneNumberId,
      report_payload: initialPayload,
    })
    .select("id")
    .single();

  if (isSchemaColumnMismatchError(insertError)) {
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

  const { payload, result: sendRes } = await buildPayloadAndSend(
    normalizedPhone,
    tz,
    credentials
  );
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

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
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
    buildPayloadAndSend: async (normalizedPhone, tz, credentials) => {
      const report = await generateWeeklyWhatsAppReportForBusiness({
        businessId: workspace.activeBusiness.id,
        businessName: workspace.activeBusiness.name,
        currency: workspace.activeBusiness.currency,
        timezone: tz,
      });
      const result = await sendWhatsAppTemplateReport({
        credentials,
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

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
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
    buildPayloadAndSend: async (normalizedPhone, _tz, credentials) => ({
      payload: sandboxPayload,
      result: await sendWhatsAppSandboxPing({
        credentials,
        recipientNumber: normalizedPhone,
      }),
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

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
    };
  }

  const { credentials, reason } =
    await getDecryptedWhatsAppCredentialsForBusiness(
      workspace.activeBusiness.id
    );

  if (!credentials) {
    return {
      success: false,
      error:
        reason ??
        "Connect your business's WhatsApp Business Account before retrying delivery.",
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
    sendRes = await sendWhatsAppSandboxPing({
      credentials,
      recipientNumber: logRow.recipient_number,
    });
  } else {
    const report: DailyWhatsAppReportData =
      await generateWeeklyWhatsAppReportForBusiness({
        businessId: workspace.activeBusiness.id,
        businessName: workspace.activeBusiness.name,
        currency: workspace.activeBusiness.currency,
        timezone: logRow.timezone,
        reportDate: logRow.report_date,
      });
    updatedPayload = report as unknown as Json;
    sendRes = await sendWhatsAppTemplateReport({
      credentials,
      recipientNumber: logRow.recipient_number,
      report,
      maxRetries: 1,
    });
  }

  const nextAttempts = logRow.attempt_count + 1;
  const nowIso = new Date().toISOString();
  const nextStatus = sendRes.ok ? "sent" : "failed";

  let { error: logUpdateError } = await supabase
    .from("whatsapp_report_logs")
    .update({
      status: nextStatus,
      attempt_count: nextAttempts,
      provider_message_id: sendRes.messageId ?? logRow.provider_message_id,
      waba_id: credentials.wabaId,
      phone_number_id: credentials.phoneNumberId,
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
    .eq("business_id", workspace.activeBusiness.id);

  if (isSchemaColumnMismatchError(logUpdateError)) {
    const fallback = await supabase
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
      .eq("business_id", workspace.activeBusiness.id);
    logUpdateError = fallback.error;
  }

  await supabase
    .from("whatsapp_report_settings")
    .update({
      last_delivery_status: nextStatus,
      last_delivery_at: nowIso,
      last_error: sendRes.ok ? null : (sendRes.errorMessage ?? "Retry failed."),
    })
    .eq("business_id", workspace.activeBusiness.id);

  revalidatePath("/dashboard/settings/whatsapp");
  revalidatePath("/dashboard/reports/history");

  if (logUpdateError) {
    return {
      success: false,
      error: logUpdateError.message,
    };
  }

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

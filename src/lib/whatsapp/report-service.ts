import "server-only";

import { io } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { decryptWhatsAppToken } from "./crypto";
import {
  getMetaOAuthAppConfig,
  isWhatsAppIntegrationPaused,
} from "./oauth";
import {
  calculateDailyWhatsAppReport,
  calculateWeeklyWhatsAppReport,
  getLocalClockInTimezone,
} from "./report-format";
import type { WhatsAppConnectionCredentials } from "./cloud-api";
import type {
  Json,
  WhatsAppConnectionRow,
  WhatsAppReportLogRow,
  WhatsAppReportSettingsRow,
} from "@/types/database";
import type {
  DailyWhatsAppReportData,
  WhatsAppConnectionSummary,
  WhatsAppDiscoveredWaba,
} from "@/types/nexora";

export function isMissingPhase3TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    (error.code !== "PGRST204" &&
      error.code !== "42703" &&
      Boolean(error.message?.includes("schema cache")) &&
      !error.message?.includes("column"))
  );
}

function isMissingColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    (Boolean(error.message?.includes("schema cache")) &&
      Boolean(error.message?.includes("column")))
  );
}

const CONNECTION_SUMMARY_LEGACY_COLUMNS =
  "id, business_id, status, connection_method, waba_id, waba_name, phone_number_id, display_phone_number, verified_name, quality_rating, template_name, template_language, available_accounts, encrypted_access_token, token_iv, token_auth_tag, token_expires_at, connected_at, disconnected_at, last_error";

const CONNECTION_SUMMARY_COLUMNS =
  "id, business_id, status, connection_method, meta_business_id, meta_business_name, waba_id, waba_name, phone_number_id, display_phone_number, verified_name, quality_rating, template_name, template_language, available_accounts, encrypted_access_token, token_iv, token_auth_tag, token_expires_at, connected_at, disconnected_at, last_error";

function parseAvailableAccounts(raw: Json | undefined): WhatsAppDiscoveredWaba[] {
  if (!Array.isArray(raw)) return [];
  const parsed: WhatsAppDiscoveredWaba[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const wabaId = typeof obj.wabaId === "string" ? obj.wabaId : "";
    const wabaName = typeof obj.wabaName === "string" ? obj.wabaName : wabaId;
    if (!wabaId) continue;

    const metaBusinessId =
      typeof obj.metaBusinessId === "string" ? obj.metaBusinessId : null;
    const metaBusinessName =
      typeof obj.metaBusinessName === "string" ? obj.metaBusinessName : null;

    const rawPhones = Array.isArray(obj.phoneNumbers) ? obj.phoneNumbers : [];
    const phoneNumbers = rawPhones
      .filter(
        (p): p is Record<string, unknown> =>
          Boolean(p) && typeof p === "object" && !Array.isArray(p)
      )
      .map((p) => ({
        phoneNumberId:
          typeof p.phoneNumberId === "string" ? p.phoneNumberId : "",
        displayPhoneNumber:
          typeof p.displayPhoneNumber === "string" ? p.displayPhoneNumber : "",
        verifiedName:
          typeof p.verifiedName === "string" ? p.verifiedName : null,
        qualityRating:
          typeof p.qualityRating === "string" ? p.qualityRating : null,
      }))
      .filter((p) => Boolean(p.phoneNumberId));

    parsed.push({
      wabaId,
      wabaName,
      metaBusinessId,
      metaBusinessName,
      phoneNumbers,
    });
  }
  return parsed;
}

/**
 * Projects a whatsapp_connections row into a strictly non-secret DTO.
 * Never exposes encrypted_access_token, token_iv, or token_auth_tag.
 */
export function buildWhatsAppConnectionSummary(
  businessId: string,
  row: Partial<WhatsAppConnectionRow> | null
): WhatsAppConnectionSummary {
  const oauthCfg = getMetaOAuthAppConfig();
  const integrationPaused = isWhatsAppIntegrationPaused();
  const defaultTemplateName =
    (process.env.WHATSAPP_TEMPLATE_NAME ?? "").trim() ||
    "nexora_daily_business_report";
  const defaultTemplateLanguage =
    (process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? "").trim() || "en_US";

  return {
    businessId,
    status: row?.status ?? "disconnected",
    connectionMethod: row?.connection_method ?? null,
    metaBusinessId: row?.meta_business_id ?? null,
    metaBusinessName: row?.meta_business_name ?? null,
    wabaId: row?.waba_id ?? null,
    wabaName: row?.waba_name ?? null,
    phoneNumberId: row?.phone_number_id ?? null,
    displayPhoneNumber: row?.display_phone_number ?? null,
    verifiedName: row?.verified_name ?? null,
    qualityRating: row?.quality_rating ?? null,
    templateName: row?.template_name || defaultTemplateName,
    templateLanguage: row?.template_language || defaultTemplateLanguage,
    availableAccounts: parseAvailableAccounts(row?.available_accounts),
    tokenExpiresAt: row?.token_expires_at ?? null,
    connectedAt: row?.connected_at ?? null,
    disconnectedAt: row?.disconnected_at ?? null,
    lastError: row?.last_error ?? null,
    hasStoredToken: Boolean(
      row?.encrypted_access_token && row?.token_iv && row?.token_auth_tag
    ),
    integrationPaused,
    oauthConfigured: oauthCfg.configured && oauthCfg.encryptionConfigured,
    embeddedSignupConfigured: Boolean(oauthCfg.embeddedSignupConfigId),
  };
}

export async function getWhatsAppConnectionSummaryForBusiness(
  businessId: string
): Promise<{
  connection: WhatsAppConnectionSummary;
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  let { data, error }: { data: Partial<WhatsAppConnectionRow> | null; error: { code?: string; message?: string } | null } =
    await supabase
      .from("whatsapp_connections")
      .select(CONNECTION_SUMMARY_COLUMNS)
      .eq("business_id", businessId)
      .maybeSingle();

  if (isMissingColumnError(error)) {
    const fallback = await supabase
      .from("whatsapp_connections")
      .select(CONNECTION_SUMMARY_LEGACY_COLUMNS)
      .eq("business_id", businessId)
      .maybeSingle();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    if (isMissingPhase3TableError(error)) {
      return {
        connection: buildWhatsAppConnectionSummary(businessId, null),
        migrationPending: true,
      };
    }
    throw new Error(error.message);
  }

  return {
    connection: buildWhatsAppConnectionSummary(businessId, data ?? null),
    migrationPending: false,
  };
}

/**
 * Server-only helper that loads and decrypts the active business's own
 * Meta WhatsApp Cloud API credentials. Never falls back to any other tenant or global token.
 */
export async function getDecryptedWhatsAppCredentialsForBusiness(
  businessId: string
): Promise<{
  credentials: WhatsAppConnectionCredentials | null;
  migrationPending: boolean;
  reason?: string;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data: row, error } = await supabase
    .from("whatsapp_connections")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    if (isMissingPhase3TableError(error)) {
      return {
        credentials: null,
        migrationPending: true,
        reason:
          "Multi-tenant WhatsApp connections migration is pending. Apply the latest Supabase migration first.",
      };
    }
    throw new Error(error.message);
  }

  if (!row || row.status === "disconnected") {
    return {
      credentials: null,
      migrationPending: false,
      reason:
        "No WhatsApp Business Account is connected for this business. Connect via Meta Embedded Signup or OAuth first.",
    };
  }

  if (row.status === "pending_selection") {
    return {
      credentials: null,
      migrationPending: false,
      reason:
        "Select your WhatsApp Business Account and phone number to finish connecting.",
    };
  }

  if (
    row.status !== "connected" ||
    !row.waba_id ||
    !row.phone_number_id ||
    !row.encrypted_access_token ||
    !row.token_iv ||
    !row.token_auth_tag
  ) {
    return {
      credentials: null,
      migrationPending: false,
      reason:
        row.last_error ||
        "WhatsApp Business connection is incomplete. Reconnect your Meta WhatsApp Business Account.",
    };
  }

  if (row.token_expires_at) {
    const expiresAtMs = Date.parse(row.token_expires_at);
    if (Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now()) {
      return {
        credentials: null,
        migrationPending: false,
        reason:
          "Your Meta WhatsApp access token has expired. Reconnect your WhatsApp Business Account.",
      };
    }
  }

  try {
    const accessToken = decryptWhatsAppToken({
      encryptedAccessToken: row.encrypted_access_token,
      tokenIv: row.token_iv,
      tokenAuthTag: row.token_auth_tag,
    });

    return {
      credentials: {
        businessId,
        wabaId: row.waba_id,
        phoneNumberId: row.phone_number_id,
        accessToken,
        templateName:
          row.template_name ||
          (process.env.WHATSAPP_TEMPLATE_NAME ?? "").trim() ||
          "nexora_daily_business_report",
        templateLanguage:
          row.template_language ||
          (process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? "").trim() ||
          "en_US",
        apiVersion:
          (process.env.WHATSAPP_API_VERSION ?? "").trim() || "v21.0",
      },
      migrationPending: false,
    };
  } catch {
    return {
      credentials: null,
      migrationPending: false,
      reason:
        "Stored WhatsApp access token could not be decrypted. Verify WHATSAPP_TOKEN_ENCRYPTION_KEY or reconnect your WhatsApp Business Account.",
    };
  }
}

export async function getWhatsAppSettingsForBusiness(businessId: string): Promise<{
  settings: WhatsAppReportSettingsRow | null;
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("whatsapp_report_settings")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (error) {
    if (isMissingPhase3TableError(error)) {
      return { settings: null, migrationPending: true };
    }
    throw new Error(error.message);
  }

  return { settings: data ?? null, migrationPending: false };
}

export async function getWhatsAppReportLogsForBusiness(
  businessId: string,
  limit = 100
): Promise<{
  logs: WhatsAppReportLogRow[];
  migrationPending: boolean;
}> {
  await io();
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase
    .from("whatsapp_report_logs")
    .select("*")
    .eq("business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    if (isMissingPhase3TableError(error)) {
      return { logs: [], migrationPending: true };
    }
    throw new Error(error.message);
  }

  return { logs: data ?? [], migrationPending: false };
}

export async function generateWeeklyWhatsAppReportForBusiness({
  businessId,
  businessName,
  currency,
  timezone,
  reportDate,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate?: string;
}): Promise<DailyWhatsAppReportData> {
  return generateScopedWhatsAppReportForBusiness({
    businessId,
    businessName,
    currency,
    timezone,
    reportDate,
    weekly: true,
  });
}

export async function generateDailyWhatsAppReportForBusiness({
  businessId,
  businessName,
  currency,
  timezone,
  reportDate,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate?: string;
}): Promise<DailyWhatsAppReportData> {
  return generateScopedWhatsAppReportForBusiness({
    businessId,
    businessName,
    currency,
    timezone,
    reportDate,
    weekly: false,
  });
}

async function generateScopedWhatsAppReportForBusiness({
  businessId,
  businessName,
  currency,
  timezone,
  reportDate,
  weekly,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate?: string;
  weekly: boolean;
}): Promise<DailyWhatsAppReportData> {
  await io();
  const supabase = await createServerSupabaseClient();
  const targetTz = timezone || "Asia/Kolkata";
  const targetDate =
    reportDate ?? getLocalClockInTimezone(new Date(), targetTz).dateIso;

  const [bookingsRes, customersRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, booking_date, status, total_amount, amount_paid")
      .eq("business_id", businessId),
    supabase
      .from("customers")
      .select("id, created_at")
      .eq("business_id", businessId),
    supabase
      .from("payments")
      .select("id, amount, payment_method, payment_date")
      .eq("business_id", businessId),
  ]);

  if (bookingsRes.error) {
    throw new Error(`Failed to load bookings for report: ${bookingsRes.error.message}`);
  }
  if (customersRes.error) {
    throw new Error(`Failed to load customers for report: ${customersRes.error.message}`);
  }
  if (paymentsRes.error) {
    throw new Error(`Failed to load payments for report: ${paymentsRes.error.message}`);
  }

  const fn = weekly ? calculateWeeklyWhatsAppReport : calculateDailyWhatsAppReport;
  return fn({
    businessId,
    businessName,
    currency,
    timezone: targetTz,
    reportDate: targetDate,
    bookings: bookingsRes.data ?? [],
    customers: customersRes.data ?? [],
    payments: paymentsRes.data ?? [],
  });
}

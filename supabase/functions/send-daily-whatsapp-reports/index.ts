// ============================================================================
// NEXORA — PHASE 3: SCHEDULED MULTI-TENANT WHATSAPP REPORTS (EDGE FUNCTION)
// ============================================================================
// Triggered every minute by Supabase Cron (`* * * * *`).
// Responsibilities:
//   1. Honor WHATSAPP_INTEGRATION_PAUSED kill-switch (paused unless === "false").
//   2. Evaluate enabled businesses using each business's local IANA timezone
//      (DST-safe via Intl.DateTimeFormat).
//   3. Load ONLY each business's own `whatsapp_connections` row and decrypt its
//      AES-256-GCM access token with WebCrypto (zero cross-tenant/global fallback).
//   4. Enforce at most ONE scheduled report per business per local calendar day
//      via idempotency key & DB unique index.
//   5. Deliver via official Meta WhatsApp Business Cloud API with transient retry.
//   6. Process eligible automatic retries for previous transient failures.
// ============================================================================

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

type PaymentMethod = "cash" | "upi" | "card" | "other";

interface DailyReportPayload {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate: string;
  periodStart: string;
  frequency: "weekly" | "daily";
  totalBookings: number;
  completedBookings: number;
  newCustomers: number;
  totalRevenueCollected: number;
  totalOutstandingPayments: number;
  transactionCount: number;
  paymentMethodBreakdown: Record<PaymentMethod, number>;
}

interface TenantWhatsAppCredentials {
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  templateLanguage: string;
  apiVersion: string;
}

interface WhatsAppConnectionDbRow {
  business_id: string;
  status: string;
  waba_id: string | null;
  phone_number_id: string | null;
  template_name: string | null;
  template_language: string | null;
  encrypted_access_token: string | null;
  token_iv: string | null;
  token_auth_tag: string | null;
  token_expires_at: string | null;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatCurrency(amount: number, currency = "USD"): string {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

function formatShortDate(dateValue: string): string {
  const parsed = new Date(
    dateValue.length === 10 ? `${dateValue}T00:00:00` : dateValue
  );
  if (Number.isNaN(parsed.getTime())) return dateValue;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function toDateIsoInTimezone(isoTimestamp: string, timezone = "Asia/Kolkata"): string {
  try {
    const d = new Date(isoTimestamp);
    if (Number.isNaN(d.getTime())) return "";
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(d);
  } catch {
    return isoTimestamp.slice(0, 10);
  }
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function getLocalClockInTimezone(now: Date, timezone: string) {
  const safeTz = timezone || "Asia/Kolkata";
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: safeTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(now);
  const getPart = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  let hour = Number(getPart("hour"));
  if (hour === 24) hour = 0;
  const minute = Number(getPart("minute"));
  const dateIso = `${getPart("year")}-${getPart("month")}-${getPart("day")}`;
  const weekdayShort = getPart("weekday");
  const fallbackDay = new Date(`${dateIso}T12:00:00Z`).getUTCDay();

  return {
    dateIso,
    timeHHMM: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutesOfDay: hour * 60 + minute,
    dayOfWeek: WEEKDAY_INDEX[weekdayShort] ?? fallbackDay,
  };
}

function getWeeklyDateRange(referenceDateIso: string): {
  periodStart: string;
  periodEnd: string;
} {
  const refUtc = new Date(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(refUtc.getTime())) {
    return { periodStart: referenceDateIso, periodEnd: referenceDateIso };
  }
  const daysSinceSunday = refUtc.getUTCDay();
  const periodEndUtc = new Date(refUtc.getTime() - daysSinceSunday * 86_400_000);
  const periodStartUtc = new Date(periodEndUtc.getTime() - 6 * 86_400_000);
  return {
    periodStart: periodStartUtc.toISOString().slice(0, 10),
    periodEnd: periodEndUtc.toISOString().slice(0, 10),
  };
}

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function normalizePhoneDigits(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (!cleaned) return null;
  if (!cleaned.startsWith("+") && !cleaned.startsWith("00")) return null;
  const withPlus = cleaned.startsWith("00") ? `+${cleaned.slice(2)}` : cleaned;
  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) return null;
  return withPlus.slice(1);
}

function isRetryableMetaFailure(httpStatus: number, metaErrorCode?: string | number): boolean {
  if (httpStatus === 429 || httpStatus >= 500) return true;
  return ["1", "2", "4", "17", "130429", "131016"].includes(String(metaErrorCode ?? ""));
}

function computeNextRetryIso(attemptCount: number): string {
  const backoffMinutes = Math.min(30, 5 * Math.max(1, attemptCount));
  return new Date(Date.now() + backoffMinutes * 60_000).toISOString();
}

function timingSafeEqualStrings(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aBytes = encoder.encode(a);
  const bBytes = encoder.encode(b);
  const maxLen = Math.max(aBytes.length, bBytes.length);
  let diff = aBytes.length ^ bBytes.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
  }
  return diff === 0;
}

async function claimDueRetryLog(
  supabase: ReturnType<typeof createClient>,
  logId: string,
  businessId: string,
  currentAttemptCount: number
): Promise<boolean> {
  const { data, error } = await supabase
    .from("whatsapp_report_logs")
    .update({
      status: "pending",
      attempt_count: currentAttemptCount + 1,
      next_retry_at: null,
    })
    .eq("id", logId)
    .eq("business_id", businessId)
    .eq("status", "failed")
    .eq("attempt_count", currentAttemptCount)
    .not("next_retry_at", "is", null)
    .select("id")
    .maybeSingle();

  return !error && Boolean(data?.id);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function decryptTokenWebCrypto(
  encryptedAccessToken: string,
  tokenIv: string,
  tokenAuthTag: string,
  secret: string
): Promise<string> {
  const normalizedSecret = secret.trim();
  if (!normalizedSecret) {
    throw new Error("Missing WHATSAPP_TOKEN_ENCRYPTION_KEY.");
  }

  const keyDigest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedSecret)
  );
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyDigest,
    { name: "AES-GCM" },
    false,
    ["decrypt"]
  );

  const iv = base64ToBytes(tokenIv.trim());
  const ciphertext = base64ToBytes(encryptedAccessToken.trim());
  const authTag = base64ToBytes(tokenAuthTag.trim());

  if (iv.length !== 12 || authTag.length !== 16) {
    throw new Error("Invalid encrypted WhatsApp token metadata.");
  }

  const combined = new Uint8Array(ciphertext.length + authTag.length);
  combined.set(ciphertext, 0);
  combined.set(authTag, ciphertext.length);

  const decryptedBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, tagLength: 128 },
    cryptoKey,
    combined
  );
  const plaintext = new TextDecoder().decode(decryptedBuffer).trim();
  if (!plaintext) {
    throw new Error("Decrypted WhatsApp token is empty.");
  }
  return plaintext;
}

async function loadTenantCredentials(
  supabase: ReturnType<typeof createClient>,
  businessId: string,
  encryptionKey: string
): Promise<{ credentials: TenantWhatsAppCredentials | null; error?: string }> {
  const { data: conn, error } = await supabase
    .from("whatsapp_connections")
    .select(
      "business_id, status, waba_id, phone_number_id, template_name, template_language, encrypted_access_token, token_iv, token_auth_tag, token_expires_at"
    )
    .eq("business_id", businessId)
    .maybeSingle<WhatsAppConnectionDbRow>();

  if (error) {
    return { credentials: null, error: error.message };
  }

  if (
    !conn ||
    conn.status !== "connected" ||
    !conn.waba_id ||
    !conn.phone_number_id ||
    !conn.encrypted_access_token ||
    !conn.token_iv ||
    !conn.token_auth_tag
  ) {
    return {
      credentials: null,
      error: "Business does not have an active connected WhatsApp Business Account.",
    };
  }

  if (conn.token_expires_at) {
    const expMs = Date.parse(conn.token_expires_at);
    if (Number.isFinite(expMs) && expMs <= Date.now()) {
      return {
        credentials: null,
        error: "Business Meta WhatsApp access token has expired.",
      };
    }
  }

  try {
    const accessToken = await decryptTokenWebCrypto(
      conn.encrypted_access_token,
      conn.token_iv,
      conn.token_auth_tag,
      encryptionKey
    );

    const defaultTemplateName =
      (Deno.env.get("WHATSAPP_TEMPLATE_NAME") ?? "").trim() ||
      "nexora_daily_business_report";
    const defaultTemplateLanguage =
      (Deno.env.get("WHATSAPP_TEMPLATE_LANGUAGE") ?? "").trim() || "en_US";
    const apiVersion =
      (Deno.env.get("WHATSAPP_API_VERSION") ?? "").trim() || "v21.0";

    return {
      credentials: {
        wabaId: conn.waba_id,
        phoneNumberId: conn.phone_number_id,
        accessToken,
        templateName: conn.template_name?.trim() || defaultTemplateName,
        templateLanguage:
          conn.template_language?.trim() || defaultTemplateLanguage,
        apiVersion,
      },
    };
  } catch {
    return {
      credentials: null,
      error: "Failed to decrypt business WhatsApp access token.",
    };
  }
}

async function generateReportData(
  supabase: ReturnType<typeof createClient>,
  business: { id: string; name: string; currency: string },
  timezone: string,
  reportDate: string,
  periodStart: string,
  frequency: "weekly" | "daily"
): Promise<DailyReportPayload> {
  const inRange = (d: string) => Boolean(d) && d >= periodStart && d <= reportDate;
  const [bookingsRes, customersRes, paymentsRes] = await Promise.all([
    supabase
      .from("bookings")
      .select("id, booking_date, status, total_amount, amount_paid")
      .eq("business_id", business.id),
    supabase
      .from("customers")
      .select("id, created_at")
      .eq("business_id", business.id),
    supabase
      .from("payments")
      .select("id, amount, payment_method, payment_date")
      .eq("business_id", business.id),
  ]);

  if (bookingsRes.error) throw new Error(bookingsRes.error.message);
  if (customersRes.error) throw new Error(customersRes.error.message);
  if (paymentsRes.error) throw new Error(paymentsRes.error.message);

  let totalBookings = 0;
  let completedBookings = 0;
  let totalOutstandingPayments = 0;

  for (const b of bookingsRes.data ?? []) {
    if (b.status === "cancelled") continue;
    if (inRange(b.booking_date)) {
      totalBookings += 1;
      if (b.status === "completed") completedBookings += 1;
    }
    const rem = roundMoney(Math.max(0, Number(b.total_amount) - Number(b.amount_paid)));
    if (rem > 0) {
      totalOutstandingPayments = roundMoney(totalOutstandingPayments + rem);
    }
  }

  let newCustomers = 0;
  for (const c of customersRes.data ?? []) {
    if (inRange(toDateIsoInTimezone(c.created_at, timezone))) {
      newCustomers += 1;
    }
  }

  let totalRevenueCollected = 0;
  let transactionCount = 0;
  const breakdown: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    card: 0,
    other: 0,
  };

  for (const p of paymentsRes.data ?? []) {
    if (!inRange(toDateIsoInTimezone(p.payment_date, timezone))) continue;
    const amt = Number(p.amount) || 0;
    totalRevenueCollected = roundMoney(totalRevenueCollected + amt);
    transactionCount += 1;
    const method = (p.payment_method as PaymentMethod) || "other";
    breakdown[method] = roundMoney((breakdown[method] ?? 0) + amt);
  }

  return {
    businessId: business.id,
    businessName: business.name,
    currency: business.currency || "USD",
    timezone,
    reportDate,
    periodStart,
    frequency,
    totalBookings,
    completedBookings,
    newCustomers,
    totalRevenueCollected,
    totalOutstandingPayments,
    transactionCount,
    paymentMethodBreakdown: breakdown,
  };
}

async function sendMetaTemplateReport(
  recipientNumber: string,
  report: DailyReportPayload,
  credentials: TenantWhatsAppCredentials
): Promise<{
  ok: boolean;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  retryable: boolean;
}> {
  const digits = normalizePhoneDigits(recipientNumber);
  if (!digits) {
    return {
      ok: false,
      errorCode: "INVALID_PHONE",
      errorMessage: "Invalid WhatsApp recipient phone number.",
      retryable: false,
    };
  }

  if (!credentials.accessToken || !credentials.phoneNumberId) {
    return {
      ok: false,
      errorCode: "WHATSAPP_NOT_CONNECTED",
      errorMessage: "Business WhatsApp credentials are missing.",
      retryable: false,
    };
  }

  const breakdownText = [
    `Cash ${formatCurrency(report.paymentMethodBreakdown.cash, report.currency)}`,
    `UPI ${formatCurrency(report.paymentMethodBreakdown.upi, report.currency)}`,
    `Card ${formatCurrency(report.paymentMethodBreakdown.card, report.currency)}`,
    `Other ${formatCurrency(report.paymentMethodBreakdown.other, report.currency)}`,
  ].join(" | ");

  const periodLabel =
    report.periodStart && report.periodStart !== report.reportDate
      ? `${formatShortDate(report.periodStart)} – ${formatShortDate(report.reportDate)}`
      : formatShortDate(report.reportDate);

  const parameters = [
    report.businessName,
    periodLabel,
    String(report.totalBookings),
    String(report.completedBookings),
    String(report.newCustomers),
    formatCurrency(report.totalRevenueCollected, report.currency),
    formatCurrency(report.totalOutstandingPayments, report.currency),
    String(report.transactionCount),
    breakdownText,
  ].map((text) => ({ type: "text", text }));

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(
    credentials.apiVersion
  )}/${encodeURIComponent(credentials.phoneNumberId)}/messages`;

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: digits,
        type: "template",
        template: {
          name: credentials.templateName,
          language: { code: credentials.templateLanguage },
          components: [{ type: "body", parameters }],
        },
      }),
    });

    const json = await response.json().catch(() => ({}));
    const messageId = json?.messages?.[0]?.id as string | undefined;

    if (response.ok && messageId) {
      return { ok: true, messageId, retryable: false };
    }

    const code = String(
      json?.error?.error_subcode ?? json?.error?.code ?? `HTTP_${response.status}`
    );
    const message =
      json?.error?.message ?? `Meta Graph API error (HTTP ${response.status})`;
    return {
      ok: false,
      errorCode: code,
      errorMessage: message,
      retryable: isRetryableMetaFailure(response.status, json?.error?.code),
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: "NETWORK_ERROR",
      errorMessage: err instanceof Error ? err.message : "Network error",
      retryable: true,
    };
  }
}

Deno.serve(async (req: Request) => {
  if (Deno.env.get("ENABLE_WEEKLY_OWNER_REPORTS") !== "true") {
    return new Response(
      JSON.stringify({
        skipped: true,
        retired: true,
        reason:
          "Weekly owner WhatsApp reports have been replaced by downloadable Sales CSV reports and post-wash customer alerts.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  if (req.method !== "POST" && req.method !== "GET") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const serviceRoleKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  const cronSecret = (Deno.env.get("WHATSAPP_CRON_SECRET") ?? "").trim();

  const authHeader = (req.headers.get("authorization") ?? "").trim();
  const cronHeader = (req.headers.get("x-cron-secret") ?? "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const authorized =
    (Boolean(serviceRoleKey) &&
      timingSafeEqualStrings(bearerToken, serviceRoleKey)) ||
    (Boolean(cronSecret) && timingSafeEqualStrings(cronHeader, cronSecret));

  if (!authorized || !supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Platform-wide kill switch: paused unless explicitly set to "false"
  if (Deno.env.get("WHATSAPP_INTEGRATION_PAUSED") !== "false") {
    return new Response(
      JSON.stringify({
        ok: true,
        paused: true,
        message: "WhatsApp integration is currently paused.",
      }),
      {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const encryptionKey = (Deno.env.get("WHATSAPP_TOKEN_ENCRYPTION_KEY") ?? "").trim();
  if (!encryptionKey) {
    return new Response(
      JSON.stringify({ error: "Missing WHATSAPP_TOKEN_ENCRYPTION_KEY secret." }),
      {
        status: 500,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false },
  });

  const now = new Date();
  const summary = {
    checkedSettings: 0,
    dispatched: 0,
    skippedNotDue: 0,
    skippedDailyDisabled: 0,
    skippedNotConnected: 0,
    skippedAlreadySentToday: 0,
    retried: 0,
    failed: 0,
  };

  // 1. Evaluate due scheduled reports per business timezone & weekly schedule
  const { data: settingsRows, error: settingsErr } = await supabase
    .from("whatsapp_report_settings")
    .select(
      "id, business_id, enabled, recipient_number, report_frequency, delivery_day_of_week, delivery_time, timezone, consent_granted, businesses(id, name, currency, status)"
    )
    .eq("enabled", true)
    .eq("consent_granted", true);

  if (settingsErr) {
    return new Response(JSON.stringify({ error: settingsErr.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  for (const setting of settingsRows ?? []) {
    summary.checkedSettings += 1;
    const biz = Array.isArray(setting.businesses)
      ? setting.businesses[0]
      : setting.businesses;
    if (!biz || biz.status !== "active") continue;

    // Weekly-only enforcement: do not send daily reports
    if (setting.report_frequency === "daily") {
      summary.skippedDailyDisabled = (summary.skippedDailyDisabled ?? 0) + 1;
      continue;
    }

    const tz = setting.timezone || "Asia/Kolkata";
    const localClock = getLocalClockInTimezone(now, tz);
    const targetMinutes = parseTimeToMinutes(setting.delivery_time);
    const frequency = "weekly" as const;
    const targetDay =
      typeof setting.delivery_day_of_week === "number"
        ? setting.delivery_day_of_week
        : 0;

    if (
      targetMinutes === null ||
      localClock.minutesOfDay < targetMinutes ||
      localClock.dayOfWeek !== targetDay
    ) {
      summary.skippedNotDue += 1;
      continue;
    }

    // Load strictly this business's own WhatsApp connection & decrypted token
    const tenantCreds = await loadTenantCredentials(
      supabase,
      biz.id,
      encryptionKey
    );
    if (!tenantCreds.credentials) {
      summary.skippedNotConnected += 1;
      await supabase
        .from("whatsapp_report_settings")
        .update({
          last_error: tenantCreds.error ?? "WhatsApp Business Account not connected.",
        })
        .eq("business_id", biz.id);
      continue;
    }

    const { periodStart, periodEnd } = getWeeklyDateRange(localClock.dateIso);
    const idempotencyKey = `${frequency}:${biz.id}:${periodEnd}`;

    // Atomic idempotent claim: unique index prevents duplicate scheduled sends
    const { data: claimedLog, error: claimErr } = await supabase
      .from("whatsapp_report_logs")
      .insert({
        business_id: biz.id,
        report_period_start: periodStart,
        report_date: periodEnd,
        scheduled_for: now.toISOString(),
        recipient_number: setting.recipient_number,
        timezone: tz,
        delivery_time: setting.delivery_time,
        trigger_type: "scheduled",
        status: "pending",
        idempotency_key: idempotencyKey,
        attempt_count: 1,
        max_attempts: 3,
        waba_id: tenantCreds.credentials.wabaId,
        phone_number_id: tenantCreds.credentials.phoneNumberId,
      })
      .select("id")
      .single();

    if (claimErr) {
      if (claimErr.code === "23505") {
        summary.skippedAlreadySentToday += 1;
      } else {
        summary.failed += 1;
      }
      continue;
    }

    try {
      const report = await generateReportData(
        supabase,
        biz,
        tz,
        periodEnd,
        periodStart,
        frequency
      );
      const sendRes = await sendMetaTemplateReport(
        setting.recipient_number,
        report,
        tenantCreds.credentials
      );
      const finishedIso = new Date().toISOString();
      const status = sendRes.ok ? "sent" : "failed";

      await Promise.all([
        supabase
          .from("whatsapp_report_logs")
          .update({
            status,
            provider_message_id: sendRes.messageId ?? null,
            error_code: sendRes.ok ? null : (sendRes.errorCode ?? "DELIVERY_FAILED"),
            error_message: sendRes.ok ? null : (sendRes.errorMessage ?? "Delivery failed."),
            next_retry_at:
              !sendRes.ok && sendRes.retryable ? computeNextRetryIso(1) : null,
            report_payload: report,
            sent_at: sendRes.ok ? finishedIso : null,
          })
          .eq("id", claimedLog.id)
          .eq("business_id", biz.id),
        supabase
          .from("whatsapp_report_settings")
          .update({
            last_delivery_status: status,
            last_delivery_at: finishedIso,
            last_error: sendRes.ok ? null : (sendRes.errorMessage ?? "Delivery failed."),
          })
          .eq("business_id", biz.id),
      ]);

      if (sendRes.ok) {
        summary.dispatched += 1;
      } else {
        summary.failed += 1;
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Report generation error";
      await Promise.all([
        supabase
          .from("whatsapp_report_logs")
          .update({
            status: "failed",
            error_code: "REPORT_ERROR",
            error_message: errMsg,
            next_retry_at: computeNextRetryIso(1),
          })
          .eq("id", claimedLog.id)
          .eq("business_id", biz.id),
        supabase
          .from("whatsapp_report_settings")
          .update({
            last_delivery_status: "failed",
            last_delivery_at: new Date().toISOString(),
            last_error: errMsg,
          })
          .eq("business_id", biz.id),
      ]);
      summary.failed += 1;
    }
  }

  // 2. Process due retries for temporary failures (strictly per-tenant credentials)
  const { data: dueRetries } = await supabase
    .from("whatsapp_report_logs")
    .select(
      "id, business_id, idempotency_key, report_period_start, report_date, recipient_number, timezone, attempt_count, max_attempts, businesses(id, name, currency, status)"
    )
    .eq("status", "failed")
    .not("next_retry_at", "is", null)
    .lte("next_retry_at", now.toISOString())
    .limit(25);

  for (const log of dueRetries ?? []) {
    if (log.attempt_count >= log.max_attempts) continue;
    const biz = Array.isArray(log.businesses) ? log.businesses[0] : log.businesses;
    if (!biz || biz.status !== "active") continue;

    // Weekly-only enforcement: skip legacy daily-keyed retries rather than dispatching daily reports
    if (
      typeof log.idempotency_key === "string" &&
      log.idempotency_key.startsWith("daily:")
    ) {
      await supabase
        .from("whatsapp_report_logs")
        .update({ next_retry_at: null })
        .eq("id", log.id)
        .eq("business_id", biz.id);
      summary.skippedDailyDisabled = (summary.skippedDailyDisabled ?? 0) + 1;
      continue;
    }

    const { data: activeConsent } = await supabase
      .from("whatsapp_report_settings")
      .select("consent_granted")
      .eq("business_id", biz.id)
      .maybeSingle();

    if (!activeConsent?.consent_granted) {
      await supabase
        .from("whatsapp_report_logs")
        .update({ next_retry_at: null })
        .eq("id", log.id)
        .eq("business_id", biz.id);
      continue;
    }

    const tenantCreds = await loadTenantCredentials(
      supabase,
      biz.id,
      encryptionKey
    );
    if (!tenantCreds.credentials) {
      await supabase
        .from("whatsapp_report_logs")
        .update({
          next_retry_at: null,
          error_code: "WHATSAPP_NOT_CONNECTED",
          error_message:
            tenantCreds.error ?? "WhatsApp Business Account is not connected.",
        })
        .eq("id", log.id)
        .eq("business_id", biz.id);
      summary.failed += 1;
      continue;
    }

    const claimed = await claimDueRetryLog(
      supabase,
      log.id,
      biz.id,
      log.attempt_count
    );
    if (!claimed) {
      continue;
    }

    const nextAttempts = log.attempt_count + 1;
    try {
      const hasExplicitPeriod =
        Boolean(log.report_period_start) &&
        log.report_period_start !== log.report_date;
      const retryRange = getWeeklyDateRange(log.report_date);
      const retryPeriodStart = hasExplicitPeriod
        ? log.report_period_start
        : retryRange.periodStart;
      const retryEndDate = hasExplicitPeriod
        ? log.report_date
        : retryRange.periodEnd;
      const retryFrequency = "weekly" as const;
      const report = await generateReportData(
        supabase,
        biz,
        log.timezone || "Asia/Kolkata",
        retryEndDate,
        retryPeriodStart,
        retryFrequency
      );
      const sendRes = await sendMetaTemplateReport(
        log.recipient_number,
        report,
        tenantCreds.credentials
      );
      const finishedIso = new Date().toISOString();
      const status = sendRes.ok ? "sent" : "failed";

      await Promise.all([
        supabase
          .from("whatsapp_report_logs")
          .update({
            status,
            attempt_count: nextAttempts,
            provider_message_id: sendRes.messageId ?? null,
            waba_id: tenantCreds.credentials.wabaId,
            phone_number_id: tenantCreds.credentials.phoneNumberId,
            error_code: sendRes.ok ? null : (sendRes.errorCode ?? "RETRY_FAILED"),
            error_message: sendRes.ok ? null : (sendRes.errorMessage ?? "Retry failed."),
            next_retry_at:
              !sendRes.ok && sendRes.retryable && nextAttempts < log.max_attempts
                ? computeNextRetryIso(nextAttempts)
                : null,
            report_payload: report,
            sent_at: sendRes.ok ? finishedIso : null,
          })
          .eq("id", log.id)
          .eq("business_id", biz.id),
        supabase
          .from("whatsapp_report_settings")
          .update({
            last_delivery_status: status,
            last_delivery_at: finishedIso,
            last_error: sendRes.ok ? null : (sendRes.errorMessage ?? "Retry failed."),
          })
          .eq("business_id", biz.id),
      ]);

      if (sendRes.ok) summary.retried += 1;
      else summary.failed += 1;
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Retry processing error";
      await supabase
        .from("whatsapp_report_logs")
        .update({
          status: "failed",
          attempt_count: nextAttempts,
          error_code: "RETRY_ERROR",
          error_message: errMsg,
          next_retry_at:
            nextAttempts < log.max_attempts
              ? computeNextRetryIso(nextAttempts)
              : null,
        })
        .eq("id", log.id)
        .eq("business_id", biz.id);
      summary.failed += 1;
    }
  }

  return new Response(JSON.stringify({ ok: true, summary }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
});

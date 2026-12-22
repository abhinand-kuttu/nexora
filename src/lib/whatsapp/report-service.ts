import "server-only";

import { io } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  calculateDailyWhatsAppReport,
  calculateWeeklyWhatsAppReport,
  getLocalClockInTimezone,
} from "./report-format";
import type {
  WhatsAppReportLogRow,
  WhatsAppReportSettingsRow,
} from "@/types/database";
import type { DailyWhatsAppReportData } from "@/types/nexora";

export function isMissingPhase3TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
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

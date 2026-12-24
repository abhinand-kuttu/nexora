import { roundMoney } from "../analytics";
import { formatCurrency, formatShortDate, toDateIsoInTimezone } from "../format";
import type {
  BookingStatus,
  PaymentMethod,
  WhatsAppReportFrequency,
} from "../../types/database";
import type { DailyWhatsAppReportData } from "../../types/nexora";

export interface ReportBookingRecord {
  id: string;
  booking_date: string;
  status: BookingStatus;
  total_amount: number;
  amount_paid: number;
}

export interface ReportCustomerRecord {
  id: string;
  created_at: string;
}

export interface ReportPaymentRecord {
  id: string;
  amount: number;
  payment_method: PaymentMethod;
  payment_date: string;
}

export interface LocalClockParts {
  dateIso: string; // YYYY-MM-DD in target timezone
  timeHHMM: string; // HH:MM (24-hour) in target timezone
  minutesOfDay: number;
  dayOfWeek: number; // 0 = Sunday .. 6 = Saturday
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

/**
 * Resolves exact local calendar date, weekday, and 24-hour clock in an IANA timezone.
 * Using Intl.DateTimeFormat ensures daylight-saving shifts (DST) are handled automatically.
 */
export function getLocalClockInTimezone(
  now: Date,
  timezone: string
): LocalClockParts {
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
  const getPart = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const year = getPart("year");
  const month = getPart("month");
  const day = getPart("day");
  let hour = Number(getPart("hour"));
  if (hour === 24) hour = 0;
  const minute = Number(getPart("minute"));
  const weekdayShort = getPart("weekday");
  const dateIso = `${year}-${month}-${day}`;
  const fallbackDay = new Date(`${dateIso}T12:00:00Z`).getUTCDay();

  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");

  return {
    dateIso,
    timeHHMM: `${hh}:${mm}`,
    minutesOfDay: hour * 60 + minute,
    dayOfWeek: WEEKDAY_INDEX[weekdayShort] ?? fallbackDay,
  };
}

export function parseTimeToMinutes(timeHHMM: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeHHMM.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Returns the inclusive Monday–Sunday weekly reporting window [periodStart .. periodEnd].
 * - When `referenceDateIso` is Sunday (UTC day 0), returns the Monday–Sunday week ending on that Sunday.
 * - When `referenceDateIso` is Monday–Saturday (UTC days 1..6), returns the previous completed Monday–Sunday week.
 */
export function getWeeklyDateRange(referenceDateIso: string): {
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

/**
 * Determines whether a scheduled daily report is currently due in the business's local timezone.
 */
export function isDailyReportDueNow(
  now: Date,
  timezone: string,
  deliveryTimeHHMM: string
): { due: boolean; localClock: LocalClockParts } {
  const localClock = getLocalClockInTimezone(now, timezone);
  const targetMinutes = parseTimeToMinutes(deliveryTimeHHMM);
  if (targetMinutes === null) {
    return { due: false, localClock };
  }
  return {
    due: localClock.minutesOfDay >= targetMinutes,
    localClock,
  };
}

/**
 * Determines whether a scheduled weekly owner report is due on the configured day of week & local time.
 */
export function isWeeklyReportDueNow(
  now: Date,
  timezone: string,
  deliveryDayOfWeek: number,
  deliveryTimeHHMM: string
): { due: boolean; localClock: LocalClockParts } {
  const localClock = getLocalClockInTimezone(now, timezone);
  const targetMinutes = parseTimeToMinutes(deliveryTimeHHMM);
  if (targetMinutes === null) {
    return { due: false, localClock };
  }
  return {
    due:
      localClock.dayOfWeek === deliveryDayOfWeek &&
      localClock.minutesOfDay >= targetMinutes,
    localClock,
  };
}

export function buildScheduledReportIdempotencyKey(
  businessId: string,
  reportDateIso: string,
  frequency: WhatsAppReportFrequency = "daily"
): string {
  return `${frequency}:${businessId}:${reportDateIso}`;
}

export function calculateDailyWhatsAppReport({
  businessId,
  businessName,
  currency,
  timezone,
  reportDate,
  periodStart,
  frequency,
  bookings,
  customers,
  payments,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate: string;
  periodStart?: string;
  frequency?: WhatsAppReportFrequency;
  bookings: ReportBookingRecord[];
  customers: ReportCustomerRecord[];
  payments: ReportPaymentRecord[];
}): DailyWhatsAppReportData {
  const effectiveStart = periodStart ?? reportDate;
  const effectiveFrequency =
    frequency ?? (effectiveStart !== reportDate ? "weekly" : "daily");

  const inRange = (dateIso: string) =>
    Boolean(dateIso) && dateIso >= effectiveStart && dateIso <= reportDate;

  let totalBookings = 0;
  let completedBookings = 0;
  let totalOutstandingPayments = 0;

  for (const booking of bookings) {
    if (booking.status === "cancelled") {
      continue;
    }

    if (inRange(booking.booking_date)) {
      totalBookings += 1;
      if (booking.status === "completed") {
        completedBookings += 1;
      }
    }

    const total = Number(booking.total_amount) || 0;
    const paid = Number(booking.amount_paid) || 0;
    const remaining = roundMoney(Math.max(0, total - paid));
    if (remaining > 0) {
      totalOutstandingPayments = roundMoney(totalOutstandingPayments + remaining);
    }
  }

  let newCustomers = 0;
  for (const customer of customers) {
    if (inRange(toDateIsoInTimezone(customer.created_at, timezone))) {
      newCustomers += 1;
    }
  }

  // IMPORTANT: Revenue collected reflects ONLY successful payment transactions
  // recorded within [effectiveStart .. reportDate] in the business's timezone.
  let totalRevenueCollected = 0;
  let transactionCount = 0;
  const paymentMethodBreakdown: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    card: 0,
    other: 0,
  };

  for (const payment of payments) {
    if (!inRange(toDateIsoInTimezone(payment.payment_date, timezone))) {
      continue;
    }
    const amt = Number(payment.amount) || 0;
    totalRevenueCollected = roundMoney(totalRevenueCollected + amt);
    transactionCount += 1;
    paymentMethodBreakdown[payment.payment_method] = roundMoney(
      paymentMethodBreakdown[payment.payment_method] + amt
    );
  }

  return {
    businessId,
    businessName,
    currency,
    timezone,
    reportDate,
    periodStart: effectiveStart,
    frequency: effectiveFrequency,
    totalBookings,
    completedBookings,
    newCustomers,
    totalRevenueCollected,
    totalOutstandingPayments,
    transactionCount,
    paymentMethodBreakdown,
  };
}

export function calculateWeeklyWhatsAppReport(args: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate: string;
  bookings: ReportBookingRecord[];
  customers: ReportCustomerRecord[];
  payments: ReportPaymentRecord[];
}): DailyWhatsAppReportData {
  const { periodStart, periodEnd } = getWeeklyDateRange(args.reportDate);
  return calculateDailyWhatsAppReport({
    ...args,
    reportDate: periodEnd,
    periodStart,
    frequency: "weekly",
  });
}

export function formatPaymentBreakdownSummary(
  breakdown: Record<PaymentMethod, number>,
  currency: string
): string {
  return [
    `Cash ${formatCurrency(breakdown.cash, currency)}`,
    `UPI ${formatCurrency(breakdown.upi, currency)}`,
    `Card ${formatCurrency(breakdown.card, currency)}`,
    `Other ${formatCurrency(breakdown.other, currency)}`,
  ].join(" | ");
}

export function formatReportPeriodLabel(report: DailyWhatsAppReportData): string {
  if (report.periodStart && report.periodStart !== report.reportDate) {
    return `${formatShortDate(report.periodStart)} – ${formatShortDate(report.reportDate)}`;
  }
  return formatShortDate(report.reportDate);
}

/**
 * Returns the 9 positional template parameters expected by the approved
 * Meta WhatsApp template (e.g. `nexora_daily_business_report`).
 */
export function buildWhatsAppTemplateParameters(
  report: DailyWhatsAppReportData
): string[] {
  return [
    report.businessName,
    formatReportPeriodLabel(report),
    String(report.totalBookings),
    String(report.completedBookings),
    String(report.newCustomers),
    formatCurrency(report.totalRevenueCollected, report.currency),
    formatCurrency(report.totalOutstandingPayments, report.currency),
    String(report.transactionCount),
    formatPaymentBreakdownSummary(report.paymentMethodBreakdown, report.currency),
  ];
}

export function formatDailyReportPreviewMessage(
  report: DailyWhatsAppReportData
): string {
  const c = report.currency;
  const isWeekly =
    report.frequency === "weekly" ||
    (Boolean(report.periodStart) && report.periodStart !== report.reportDate);
  const heading = isWeekly
    ? `Nexora Weekly Owner Report — ${report.businessName}`
    : `Nexora Daily Business Report — ${report.businessName}`;
  const dateLine = isWeekly
    ? `Period (Mon–Sun): ${formatReportPeriodLabel(report)} (${report.timezone})`
    : `Date: ${formatShortDate(report.reportDate)} (${report.timezone})`;

  return [
    heading,
    dateLine,
    `Bookings: ${report.totalBookings} total | ${report.completedBookings} completed`,
    `New Customers: ${report.newCustomers}`,
    `Revenue Collected: ${formatCurrency(report.totalRevenueCollected, c)} (${report.transactionCount} txn)`,
    `Outstanding Payments: ${formatCurrency(report.totalOutstandingPayments, c)}`,
    `Payment Breakdown: ${formatPaymentBreakdownSummary(report.paymentMethodBreakdown, c)}`,
  ].join("\n");
}

export function isRetryableMetaFailure(
  httpStatus: number,
  metaErrorCode?: string | number
): boolean {
  if (httpStatus === 429 || httpStatus >= 500) {
    return true;
  }
  const codeStr = String(metaErrorCode ?? "");
  return ["1", "2", "4", "17", "130429", "131016"].includes(codeStr);
}

export function computeNextRetryIso(
  attemptCount: number,
  nowMs = Date.now()
): string {
  const backoffMinutes = Math.min(30, 5 * Math.max(1, attemptCount));
  return new Date(nowMs + backoffMinutes * 60_000).toISOString();
}

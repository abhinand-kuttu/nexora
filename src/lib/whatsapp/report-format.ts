import { roundMoney } from "../analytics";
import { formatCurrency, formatShortDate, toDateIsoInTimezone } from "../format";
import type { BookingStatus, PaymentMethod } from "../../types/database";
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
}

/**
 * Resolves exact local calendar date and 24-hour clock in an IANA timezone.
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

  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");

  return {
    dateIso: `${year}-${month}-${day}`,
    timeHHMM: `${hh}:${mm}`,
    minutesOfDay: hour * 60 + minute,
  };
}

export function parseTimeToMinutes(timeHHMM: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeHHMM.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Determines whether a scheduled daily report is currently due in the business's local timezone.
 * Allows same-day delivery at or after the configured delivery_time so transient cron delays
 * are still picked up cleanly without crossing into the next calendar day.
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

export function buildScheduledReportIdempotencyKey(
  businessId: string,
  reportDateIso: string
): string {
  return `daily:${businessId}:${reportDateIso}`;
}

export function calculateDailyWhatsAppReport({
  businessId,
  businessName,
  currency,
  timezone,
  reportDate,
  bookings,
  customers,
  payments,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  timezone: string;
  reportDate: string;
  bookings: ReportBookingRecord[];
  customers: ReportCustomerRecord[];
  payments: ReportPaymentRecord[];
}): DailyWhatsAppReportData {
  let totalBookings = 0;
  let completedBookings = 0;
  let totalOutstandingPayments = 0;

  for (const booking of bookings) {
    if (booking.status === "cancelled") {
      continue;
    }

    if (booking.booking_date === reportDate) {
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
    if (toDateIsoInTimezone(customer.created_at, timezone) === reportDate) {
      newCustomers += 1;
    }
  }

  // IMPORTANT: Revenue collected reflects ONLY successful payment transactions
  // recorded on `reportDate` in the business's timezone — never unpaid booking totals.
  let totalRevenueCollected = 0;
  let transactionCount = 0;
  const paymentMethodBreakdown: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    card: 0,
    other: 0,
  };

  for (const payment of payments) {
    if (toDateIsoInTimezone(payment.payment_date, timezone) !== reportDate) {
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
    totalBookings,
    completedBookings,
    newCustomers,
    totalRevenueCollected,
    totalOutstandingPayments,
    transactionCount,
    paymentMethodBreakdown,
  };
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

/**
 * Returns the 9 positional template parameters expected by the approved
 * Meta WhatsApp template (e.g. `nexora_daily_business_report`).
 */
export function buildWhatsAppTemplateParameters(
  report: DailyWhatsAppReportData
): string[] {
  return [
    report.businessName,
    formatShortDate(report.reportDate),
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
  return [
    `Nexora Daily Business Report — ${report.businessName}`,
    `Date: ${formatShortDate(report.reportDate)} (${report.timezone})`,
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

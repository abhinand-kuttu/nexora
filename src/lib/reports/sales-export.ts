import { formatTime12h } from "@/lib/format";
import type { BookingWithDetails, DashboardAnalytics } from "@/types/nexora";

const FORMULA_PREFIX_PATTERN = /^[=+\-@\t\r]/;
const PLAIN_NEGATIVE_NUMBER_PATTERN = /^-\d+(\.\d+)?$/;

export interface BuildSalesReportCsvParams {
  businessName: string;
  categoryName?: string | null;
  currency: string;
  timezone: string;
  todayIso: string;
  analytics: DashboardAnalytics;
  bookings: BookingWithDetails[];
}

/**
 * Sanitizes a single CSV cell value to prevent spreadsheet formula injection
 * and properly escape delimiters, quotes, and line breaks.
 */
export function sanitizeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value.toFixed(2) : "0.00";
  }

  let text = String(value);
  const trimmed = text.trim();

  if (
    (FORMULA_PREFIX_PATTERN.test(text) || FORMULA_PREFIX_PATTERN.test(trimmed)) &&
    !PLAIN_NEGATIVE_NUMBER_PATTERN.test(trimmed)
  ) {
    text = `'${text}`;
  }

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function csvRow(cells: (string | number | null | undefined)[]): string {
  return cells.map((cell) => sanitizeCsvCell(cell)).join(",");
}

/**
 * Builds a safe, deterministic CSV filename for the business sales report.
 */
export function getSalesReportFilename(
  businessSlugOrName: string,
  todayIso: string
): string {
  const slug =
    businessSlugOrName
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "nexora";
  const safeDate =
    todayIso.trim().replace(/[^0-9-]+/g, "") ||
    new Date().toISOString().slice(0, 10);

  return `nexora-sales-report-${slug}-${safeDate}.csv`;
}

/**
 * Generates a UTF-8 BOM-prefixed CSV sales and itemized bookings report.
 */
export function buildSalesReportCsv({
  businessName,
  categoryName,
  currency,
  timezone,
  todayIso,
  analytics,
  bookings,
}: BuildSalesReportCsvParams): string {
  const lines: string[] = [];

  lines.push(csvRow(["Nexora Sales & Financial Summary"]));
  lines.push(csvRow(["Metric", "Value"]));
  lines.push(csvRow(["Business", businessName]));
  lines.push(csvRow(["Category", categoryName || "—"]));
  lines.push(csvRow(["Currency", currency]));
  lines.push(csvRow(["Timezone", timezone]));
  lines.push(csvRow(["Report Date", todayIso]));
  lines.push(
    csvRow(["Today's Revenue Recorded", analytics.todaysRevenueRecorded])
  );
  lines.push(csvRow(["Today's Money Collected", analytics.todaysMoneyCollected]));
  lines.push(
    csvRow(["All-Time Revenue Recorded", analytics.totalRevenueRecordedAllTime])
  );
  lines.push(
    csvRow(["All-Time Money Collected", analytics.totalMoneyCollectedAllTime])
  );
  lines.push(
    csvRow(["Outstanding Receivables", analytics.outstandingBalanceTotal])
  );

  lines.push("");
  lines.push(csvRow(["Collections by Payment Method"]));
  lines.push(csvRow(["Payment Method", "Amount Collected"]));
  lines.push(csvRow(["Cash", analytics.paymentMethodBreakdown.cash ?? 0]));
  lines.push(csvRow(["UPI", analytics.paymentMethodBreakdown.upi ?? 0]));
  lines.push(csvRow(["Card", analytics.paymentMethodBreakdown.card ?? 0]));
  lines.push(csvRow(["Other", analytics.paymentMethodBreakdown.other ?? 0]));

  lines.push("");
  lines.push(csvRow(["Top Services by Revenue Recorded"]));
  lines.push(csvRow(["Service Name", "Bookings", "Revenue Recorded"]));
  for (const service of analytics.topServices) {
    lines.push(
      csvRow([
        service.serviceName,
        String(service.bookingCount),
        service.revenueRecorded,
      ])
    );
  }

  lines.push("");
  lines.push(csvRow(["Itemized Sales & Bookings"]));
  lines.push(
    csvRow([
      "Date",
      "Time",
      "Customer Name",
      "Phone",
      "Vehicle Number",
      "Vehicle Model",
      "Service",
      "Booking Status",
      "Payment Status",
      "Service Price",
      "Adjustment",
      "Total Amount",
      "Amount Paid",
      "Balance Due",
      "Notes",
    ])
  );

  for (const booking of bookings) {
    const totalAmount = Number(booking.total_amount);
    const amountPaid = Number(booking.amount_paid);
    const balanceDue =
      booking.status === "cancelled" ? 0 : Math.max(0, totalAmount - amountPaid);

    lines.push(
      csvRow([
        booking.booking_date,
        formatTime12h(booking.booking_time),
        booking.customer?.full_name ?? "",
        booking.customer?.phone ?? "",
        booking.customer?.vehicle_number ?? "",
        booking.customer?.vehicle_model ?? "",
        booking.service_name || booking.service?.name || "",
        booking.status,
        booking.payment_status,
        Number(booking.service_price),
        Number(booking.price_adjustment),
        totalAmount,
        amountPaid,
        balanceDue,
        booking.notes ?? "",
      ])
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

import { formatCurrency, toDateIsoInTimezone } from "./format";
import type {
  BookingRow,
  BookingStatus,
  PaymentMethod,
  PaymentRow,
} from "../types/database";
import type { DashboardAnalytics, RecentActivityEntry } from "../types/nexora";

export interface AnalyticsBookingInput
  extends Pick<
    BookingRow,
    | "id"
    | "service_name"
    | "total_amount"
    | "amount_paid"
    | "payment_status"
    | "booking_date"
    | "booking_time"
    | "status"
    | "created_at"
  > {
  customerName?: string;
}

export interface AnalyticsPaymentInput
  extends Pick<
    PaymentRow,
    "id" | "booking_id" | "amount" | "payment_method" | "payment_date" | "created_at"
  > {
  customerName?: string;
  serviceName?: string;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function calculateDashboardAnalytics({
  todayIso,
  timezone,
  currency,
  totalCustomers,
  bookings,
  payments,
}: {
  todayIso: string;
  timezone: string;
  currency: string;
  totalCustomers: number;
  bookings: AnalyticsBookingInput[];
  payments: AnalyticsPaymentInput[];
}): DashboardAnalytics {
  const todaysBookingsBreakdown: Record<BookingStatus, number> = {
    pending: 0,
    confirmed: 0,
    in_progress: 0,
    completed: 0,
    cancelled: 0,
  };

  let todaysBookingsCount = 0;
  let todaysRevenueRecorded = 0;
  let outstandingBalanceTotal = 0;
  let outstandingBookingsCount = 0;
  let totalRevenueRecordedAllTime = 0;

  const serviceAgg = new Map<
    string,
    { serviceName: string; bookingCount: number; revenueRecorded: number }
  >();

  for (const booking of bookings) {
    const isCancelled = booking.status === "cancelled";
    const total = Number(booking.total_amount) || 0;
    const paid = Number(booking.amount_paid) || 0;

    if (booking.booking_date === todayIso) {
      todaysBookingsBreakdown[booking.status] += 1;
      if (!isCancelled) {
        todaysBookingsCount += 1;
        todaysRevenueRecorded += total;
      }
    }

    if (!isCancelled) {
      totalRevenueRecordedAllTime += total;
      const remaining = roundMoney(Math.max(0, total - paid));
      if (remaining > 0) {
        outstandingBalanceTotal += remaining;
        outstandingBookingsCount += 1;
      }

      const existingSvc = serviceAgg.get(booking.service_name) ?? {
        serviceName: booking.service_name,
        bookingCount: 0,
        revenueRecorded: 0,
      };
      existingSvc.bookingCount += 1;
      existingSvc.revenueRecorded = roundMoney(existingSvc.revenueRecorded + total);
      serviceAgg.set(booking.service_name, existingSvc);
    }
  }

  let todaysMoneyCollected = 0;
  let totalMoneyCollectedAllTime = 0;
  const paymentMethodBreakdown: Record<PaymentMethod, number> = {
    cash: 0,
    upi: 0,
    card: 0,
    other: 0,
  };

  for (const payment of payments) {
    const amt = Number(payment.amount) || 0;
    totalMoneyCollectedAllTime += amt;
    paymentMethodBreakdown[payment.payment_method] = roundMoney(
      paymentMethodBreakdown[payment.payment_method] + amt
    );

    const paymentDay = toDateIsoInTimezone(payment.payment_date, timezone);
    if (paymentDay === todayIso) {
      todaysMoneyCollected += amt;
    }
  }

  const bookingActivities: RecentActivityEntry[] = bookings.slice(0, 8).map((b) => {
    const tone: RecentActivityEntry["tone"] =
      b.status === "completed"
        ? "success"
        : b.status === "in_progress" || b.status === "confirmed"
        ? "brand"
        : b.status === "cancelled"
        ? "danger"
        : "warning";

    return {
      id: `booking-${b.id}`,
      type: "booking",
      title: `${b.customerName ?? "Customer"} · ${b.service_name}`,
      subtitle: `Booking for ${b.booking_date} at ${b.booking_time.slice(0, 5)}`,
      amount: Number(b.total_amount) || 0,
      timestamp: b.created_at,
      statusLabel: b.status.replace("_", " "),
      tone,
      href: "/dashboard/bookings",
    };
  });

  const paymentActivities: RecentActivityEntry[] = payments.slice(0, 8).map((p) => ({
    id: `payment-${p.id}`,
    type: "payment",
    title: `Payment collected · ${p.customerName ?? p.serviceName ?? "Booking"}`,
    subtitle: `${p.payment_method.toUpperCase()} · ${formatCurrency(Number(p.amount) || 0, currency)}`,
    amount: Number(p.amount) || 0,
    timestamp: p.payment_date || p.created_at,
    statusLabel: p.payment_method.toUpperCase(),
    tone: "success",
    href: "/dashboard/payments",
  }));

  const recentActivity = [...bookingActivities, ...paymentActivities]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 10);

  const topServices = Array.from(serviceAgg.values())
    .sort((a, b) => b.revenueRecorded - a.revenueRecorded)
    .slice(0, 5);

  return {
    todayIso,
    totalCustomers,
    todaysBookingsCount,
    todaysBookingsBreakdown,
    todaysRevenueRecorded: roundMoney(todaysRevenueRecorded),
    todaysMoneyCollected: roundMoney(todaysMoneyCollected),
    outstandingBalanceTotal: roundMoney(outstandingBalanceTotal),
    outstandingBookingsCount,
    totalRevenueRecordedAllTime: roundMoney(totalRevenueRecordedAllTime),
    totalMoneyCollectedAllTime: roundMoney(totalMoneyCollectedAllTime),
    paymentMethodBreakdown,
    topServices,
    recentActivity,
  };
}

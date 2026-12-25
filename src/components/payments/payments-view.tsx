"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CreditCard,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import { deletePaymentAction } from "@/lib/actions/payments";
import { roundMoney } from "@/lib/analytics";
import {
  formatCurrency,
  formatShortDate,
  getTodayIsoInTimezone,
  toDateIsoInTimezone,
} from "@/lib/format";
import type {
  BusinessMemberRole,
  PaymentMethod,
  PaymentStatus,
} from "@/types/database";
import type { BookingWithDetails, PaymentWithDetails } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/modal";
import { AdjustPriceModal } from "@/components/bookings/adjust-price-modal";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";
import { RecordPaymentModal } from "./record-payment-modal";

const METHOD_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All Methods" },
  { value: "cash", label: "Cash" },
  { value: "upi", label: "UPI" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
];

const PAYMENT_STATUS_OPTIONS: { value: string; label: string }[] = [
  { value: "all", label: "All Statuses" },
  { value: "paid", label: "Paid" },
  { value: "partially_paid", label: "Partially Paid" },
  { value: "unpaid", label: "Unpaid" },
];

function methodBadge(method: PaymentMethod) {
  switch (method) {
    case "cash":
      return <Badge variant="success">Cash</Badge>;
    case "upi":
      return <Badge variant="brand">UPI</Badge>;
    case "card":
      return <Badge variant="demo">Card</Badge>;
    default:
      return <Badge variant="default">Other</Badge>;
  }
}

function paymentStatusBadge(status: PaymentStatus) {
  switch (status) {
    case "paid":
      return <Badge variant="success">Paid</Badge>;
    case "partially_paid":
      return <Badge variant="warning">Partially Paid</Badge>;
    default:
      return <Badge variant="danger">Unpaid</Badge>;
  }
}

export function PaymentsView({
  payments,
  bookings,
  timezone,
  currency,
  role,
  migrationPending,
}: {
  payments: PaymentWithDetails[];
  bookings: BookingWithDetails[];
  timezone: string;
  currency: string;
  role: BusinessMemberRole;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const todayIso = getTodayIsoInTimezone(timezone);
  const canDelete = role === "owner" || role === "admin";

  const [search, setSearch] = useState("");
  const [methodFilter, setMethodFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("");
  const [recordOpen, setRecordOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [adjustBooking, setAdjustBooking] = useState<BookingWithDetails | null>(null);
  const [deletingPayment, setDeletingPayment] =
    useState<PaymentWithDetails | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isDeleting, startTransition] = useTransition();

  const summary = useMemo(() => {
    let billed = 0;
    let collectedAll = 0;
    let outstanding = 0;
    let collectedToday = 0;

    for (const b of bookings) {
      if (b.status === "cancelled") continue;
      billed += Number(b.total_amount) || 0;
      outstanding += Math.max(0, Number(b.total_amount) - Number(b.amount_paid));
    }

    for (const p of payments) {
      const amt = Number(p.amount) || 0;
      collectedAll += amt;
      if (toDateIsoInTimezone(p.payment_date, timezone) === todayIso) {
        collectedToday += amt;
      }
    }

    return {
      billed: roundMoney(billed),
      collectedAll: roundMoney(collectedAll),
      outstanding: roundMoney(outstanding),
      collectedToday: roundMoney(collectedToday),
    };
  }, [bookings, payments, timezone, todayIso]);

  const openBalanceBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status !== "cancelled" &&
          roundMoney(b.total_amount - b.amount_paid) > 0
      ),
    [bookings]
  );

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter !== "all" && p.payment_method !== methodFilter) {
        return false;
      }
      if (
        statusFilter !== "all" &&
        p.booking?.payment_status !== statusFilter
      ) {
        return false;
      }
      if (
        dateFilter &&
        toDateIsoInTimezone(p.payment_date, timezone) !== dateFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        p.booking?.customer?.full_name ?? "",
        p.booking?.service_name ?? "",
        p.reference_number,
        p.notes,
        p.payment_method,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [payments, search, methodFilter, statusFilter, dateFilter, timezone]);

  const handleDeletePayment = () => {
    if (!deletingPayment) return;
    setDeleteError(null);
    startTransition(async () => {
      const res = await deletePaymentAction(deletingPayment.id);
      if (!res.success) {
        setDeleteError(res.error ?? "Unable to delete payment.");
        return;
      }
      setFeedback(res.message ?? "Payment removed.");
      setDeletingPayment(null);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Payments
            </h2>
            <Badge variant="brand">{payments.length} receipts</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Record full or partial payments, track balances, and audit payment
            history.
          </p>
        </div>

        <Button
          onClick={() => {
            setSelectedBookingId(null);
            setRecordOpen(true);
          }}
          disabled={migrationPending}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Record payment
        </Button>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {feedback && (
        <Alert variant="success" title="Payment ledger updated">
          {feedback}
        </Alert>
      )}

      {/* Financial Distinction Summary */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Revenue Recorded (Active Bookings)</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(summary.billed, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Money Collected (All Time)</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCurrency(summary.collectedAll, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Money Collected Today</p>
            <p className="mt-1 text-2xl font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {formatCurrency(summary.collectedToday, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding Balances</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {formatCurrency(summary.outstanding, currency)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Open Balances Section */}
      <Card className="overflow-hidden">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Open &amp; Partially Paid Bookings</CardTitle>
              <CardDescription>
                {openBalanceBookings.length} active booking(s) awaiting full or
                partial settlement.
              </CardDescription>
            </div>
          </div>
        </CardHeader>

        {openBalanceBookings.length === 0 ? (
          <CardContent>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              No unsettled balances right now. All non-cancelled bookings are paid
              in full.
            </p>
          </CardContent>
        ) : (
          <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
            {openBalanceBookings.map((b) => {
              const remaining = roundMoney(
                Math.max(0, b.total_amount - b.amount_paid)
              );
              return (
                <div
                  key={b.id}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 dark:text-white">
                        {b.customer?.full_name ?? "Customer"}
                      </span>
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        · {b.service_name}
                      </span>
                      {paymentStatusBadge(b.payment_status)}
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      {formatShortDate(b.booking_date)} · Total:{" "}
                      <span className="text-slate-900 dark:text-slate-200">
                        {formatCurrency(b.total_amount, currency)}
                      </span>{" "}
                      · Paid:{" "}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {formatCurrency(b.amount_paid, currency)}
                      </span>{" "}
                      · Remaining:{" "}
                      <span className="font-semibold text-amber-600 dark:text-amber-400">
                        {formatCurrency(remaining, currency)}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => {
                        setSelectedBookingId(b.id);
                        setRecordOpen(true);
                      }}
                      leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                    >
                      Collect
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setAdjustBooking(b)}
                      leftIcon={<SlidersHorizontal className="h-3.5 w-3.5" />}
                    >
                      Adjust
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Payment History Filter & Table */}
      <Card>
        <CardContent className="p-4 grid gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, service, reference #, or notes..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80 dark:focus:ring-blue-500/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:col-span-3">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter payments by date"
              className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
            />
            <button
              type="button"
              onClick={() =>
                setDateFilter((prev) => (prev === todayIso ? "" : todayIso))
              }
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                dateFilter === todayIso
                  ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-white"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#0C1324] dark:text-slate-300 dark:hover:text-white"
              }`}
            >
              Today
            </button>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter("")}
                className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-transparent dark:text-slate-400 dark:hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="lg:col-span-2">
            <select
              value={methodFilter}
              onChange={(e) => setMethodFilter(e.target.value)}
              aria-label="Filter by payment method"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
            >
              {METHOD_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by payment status"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
            >
              {PAYMENT_STATUS_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {filteredPayments.length === 0 ? (
        <EmptyState
          icon={<CreditCard className="h-6 w-6" />}
          title={
            search || methodFilter !== "all" || statusFilter !== "all" || dateFilter
              ? "No matching payments"
              : "No payments recorded yet"
          }
          description={
            search || methodFilter !== "all" || statusFilter !== "all" || dateFilter
              ? "Try clearing your search or filters."
              : "Record full or partial payments against bookings via Cash, UPI, Card, or Other."
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Payment Date</th>
                  <th className="px-5 py-3.5">Customer &amp; Booking</th>
                  <th className="px-5 py-3.5">Method</th>
                  <th className="px-5 py-3.5">Reference / Notes</th>
                  <th className="px-5 py-3.5">Payment Status</th>
                  <th className="px-5 py-3.5 text-right">Payment Amount</th>
                  {canDelete && <th className="px-5 py-3.5 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {filteredPayments.map((p) => {
                  const bookingRemaining = p.booking
                    ? roundMoney(
                        Math.max(
                          0,
                          p.booking.total_amount - p.booking.amount_paid
                        )
                      )
                    : 0;

                  return (
                    <tr
                      key={p.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                    >
                      <td className="px-5 py-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatShortDate(p.payment_date)}
                      </td>

                      <td className="px-5 py-4">
                        {p.booking?.customer ? (
                          <Link
                            href={`/dashboard/customers/${p.booking.customer.id}`}
                            className="font-medium text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                          >
                            {p.booking.customer.full_name}
                          </Link>
                        ) : (
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            Customer
                          </span>
                        )}
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {p.booking?.service_name ?? "Service"}
                        </p>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        {methodBadge(p.payment_method)}
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-400">
                        {p.reference_number && (
                          <span className="font-mono text-slate-800 dark:text-slate-300 block">
                            Ref: {p.reference_number}
                          </span>
                        )}
                        <span>{p.notes || (p.reference_number ? "" : "—")}</span>
                      </td>

                      <td className="px-5 py-4 text-xs tabular-nums">
                        {p.booking ? (
                          <div className="space-y-1">
                            {paymentStatusBadge(p.booking.payment_status)}
                            {bookingRemaining > 0 && (
                              <p className="text-amber-600 dark:text-amber-400">
                                Rem: {formatCurrency(bookingRemaining, currency)}
                              </p>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>

                      <td className="px-5 py-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatCurrency(p.amount, currency)}
                      </td>

                      {canDelete && (
                        <td className="px-5 py-4 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingPayment(p);
                            }}
                            aria-label="Delete payment entry"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <RecordPaymentModal
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        bookings={bookings}
        initialBookingId={selectedBookingId}
        currency={currency}
        timezone={timezone}
        onSaved={() => {
          setFeedback("Payment recorded and booking balance updated.");
          router.refresh();
        }}
      />

      <AdjustPriceModal
        open={Boolean(adjustBooking)}
        onClose={() => setAdjustBooking(null)}
        booking={adjustBooking}
        currency={currency}
        onSaved={() => {
          setFeedback("Booking price adjustment saved.");
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingPayment)}
        onClose={() => {
          setDeletingPayment(null);
          setDeleteError(null);
        }}
        onConfirm={handleDeletePayment}
        title="Delete Payment Entry"
        description={`Remove this ${formatCurrency(deletingPayment?.amount ?? 0, currency)} payment entry? The parent booking's amount paid and payment status will automatically recalculate.`}
        confirmLabel="Delete payment"
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}

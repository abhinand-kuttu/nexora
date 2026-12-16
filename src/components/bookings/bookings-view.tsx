"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CreditCard,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";
import { updateBookingStatusAction } from "@/lib/actions/bookings";
import { roundMoney } from "@/lib/analytics";
import {
  formatCurrency,
  formatShortDate,
  formatTime12h,
  getTodayIsoInTimezone,
} from "@/lib/format";
import type {
  BookingStatus,
  CustomerRow,
  PaymentStatus,
  ServiceRow,
} from "@/types/database";
import type { BookingWithDetails } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";
import { RecordPaymentModal } from "@/components/payments/record-payment-modal";
import { AdjustPriceModal } from "./adjust-price-modal";
import { BookingFormModal } from "./booking-form-modal";

const STATUS_OPTIONS: { value: BookingStatus; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "confirmed", label: "Confirmed" },
  { value: "in_progress", label: "In Progress" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
];

function paymentBadge(status: PaymentStatus) {
  switch (status) {
    case "paid":
      return <Badge variant="success">Paid</Badge>;
    case "partially_paid":
      return <Badge variant="warning">Partially Paid</Badge>;
    default:
      return <Badge variant="danger">Unpaid</Badge>;
  }
}

export function BookingsView({
  bookings,
  customers,
  services,
  timezone,
  currency,
  migrationPending,
}: {
  bookings: BookingWithDetails[];
  customers: CustomerRow[];
  services: ServiceRow[];
  timezone: string;
  currency: string;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const todayIso = getTodayIsoInTimezone(timezone);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFilter, setDateFilter] = useState<string>("");
  const [createOpen, setCreateOpen] = useState(false);
  const [payBookingId, setPayBookingId] = useState<string | null>(null);
  const [adjustBooking, setAdjustBooking] = useState<BookingWithDetails | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isUpdating, startTransition] = useTransition();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (dateFilter && b.booking_date !== dateFilter) return false;
      if (!q) return true;
      return [
        b.customer?.full_name ?? "",
        b.customer?.phone ?? "",
        b.customer?.vehicle_number ?? "",
        b.service_name,
        b.notes,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [bookings, search, statusFilter, dateFilter]);

  const handleStatusChange = (bookingId: string, nextStatus: BookingStatus) => {
    setActionError(null);
    startTransition(async () => {
      const res = await updateBookingStatusAction(bookingId, nextStatus);
      if (!res.success) {
        setActionError(res.error ?? "Could not update booking status.");
        return;
      }
      setFeedback(res.message ?? "Booking status updated.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              Bookings
            </h2>
            <Badge variant="brand">{bookings.length} total</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-400">
            Schedule customer visits, track service status, and manage payments.
          </p>
        </div>

        <Button
          onClick={() => setCreateOpen(true)}
          disabled={migrationPending}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          New booking
        </Button>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {feedback && (
        <Alert variant="success" title="Booking updated">
          {feedback}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" title="Update failed">
          {actionError}
        </Alert>
      )}

      {/* Search & Date/Status Filters */}
      <Card>
        <CardContent className="p-4 grid gap-3 lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, vehicle, service, or notes..."
              className="w-full rounded-xl border border-slate-700/70 bg-[#0B1222]/90 py-2.5 pl-10 pr-4 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500/80 focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by date"
              className="flex-1 rounded-xl border border-slate-700/70 bg-[#0B1222]/90 px-3 py-2 text-xs text-slate-100 focus:border-blue-500/80 focus:outline-none"
            />
            <button
              type="button"
              onClick={() =>
                setDateFilter((prev) => (prev === todayIso ? "" : todayIso))
              }
              className={`rounded-xl border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                dateFilter === todayIso
                  ? "border-blue-500/40 bg-blue-500/15 text-white"
                  : "border-slate-700/80 bg-[#0C1324] text-slate-300 hover:text-white"
              }`}
            >
              Today
            </button>
            {dateFilter && (
              <button
                type="button"
                onClick={() => setDateFilter("")}
                className="rounded-xl border border-slate-800 px-2.5 py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="w-full rounded-xl border border-slate-700/70 bg-[#0B1222]/90 px-3 py-2.5 text-xs text-slate-100 focus:border-blue-500/80 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {/* Bookings List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title={
            search || statusFilter !== "all" || dateFilter
              ? "No matching bookings"
              : "No bookings yet"
          }
          description={
            search || statusFilter !== "all" || dateFilter
              ? "Clear or adjust your date/status filters to see other bookings."
              : "Create your first booking by selecting an existing customer, service, date, and time."
          }
          action={
            !migrationPending && !search && statusFilter === "all" && !dateFilter ? (
              <Button
                onClick={() => setCreateOpen(true)}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Create your first booking
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800/80 bg-[#0A101E]/90 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Date &amp; Time</th>
                  <th className="px-5 py-3.5">Customer &amp; Service</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Amounts</th>
                  <th className="px-5 py-3.5">Payment</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((b) => {
                  const remaining = roundMoney(
                    Math.max(0, b.total_amount - b.amount_paid)
                  );
                  const canCollect = b.status !== "cancelled" && remaining > 0;

                  return (
                    <tr
                      key={b.id}
                      className="hover:bg-slate-800/25 transition-colors"
                    >
                      <td className="px-5 py-4 whitespace-nowrap">
                        <p className="font-medium text-white">
                          {formatShortDate(b.booking_date)}
                        </p>
                        <p className="text-xs text-slate-400 tabular-nums">
                          {formatTime12h(b.booking_time)}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <div className="space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            {b.customer ? (
                              <Link
                                href={`/dashboard/customers/${b.customer.id}`}
                                className="font-medium text-white hover:text-blue-400 transition-colors"
                              >
                                {b.customer.full_name}
                              </Link>
                            ) : (
                              <span className="font-medium text-slate-300">
                                Customer
                              </span>
                            )}
                            {b.customer?.vehicle_number && (
                              <span className="font-mono text-[11px] text-blue-300">
                                {b.customer.vehicle_number}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-300">{b.service_name}</p>
                          {b.notes && (
                            <p className="text-xs text-slate-500">{b.notes}</p>
                          )}
                          {b.price_adjustment !== 0 && (
                            <p className="text-[11px] text-indigo-300">
                              Adjustment:{" "}
                              {b.price_adjustment > 0 ? "+" : ""}
                              {formatCurrency(b.price_adjustment, currency)} (
                              {b.adjustment_reason})
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <select
                          value={b.status}
                          disabled={isUpdating}
                          onChange={(e) =>
                            handleStatusChange(
                              b.id,
                              e.target.value as BookingStatus
                            )
                          }
                          aria-label={`Status for ${b.service_name}`}
                          className="rounded-lg border border-slate-700/80 bg-[#0D1527] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-blue-500 focus:outline-none cursor-pointer"
                        >
                          {STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="px-5 py-4 text-xs tabular-nums whitespace-nowrap space-y-0.5">
                        <p className="text-sm font-semibold text-white">
                          {formatCurrency(b.total_amount, currency)}
                        </p>
                        <p className="text-emerald-400">
                          Paid: {formatCurrency(b.amount_paid, currency)}
                        </p>
                        {remaining > 0 && b.status !== "cancelled" && (
                          <p className="text-amber-400">
                            Due: {formatCurrency(remaining, currency)}
                          </p>
                        )}
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        {paymentBadge(b.payment_status)}
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {canCollect && (
                            <button
                              type="button"
                              onClick={() => setPayBookingId(b.id)}
                              className="inline-flex h-8 items-center gap-1 rounded-lg bg-blue-600/20 border border-blue-500/35 px-2.5 text-xs font-medium text-blue-200 hover:bg-blue-600/35 transition-colors cursor-pointer"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Pay
                            </button>
                          )}
                          {b.status !== "cancelled" && (
                            <button
                              type="button"
                              onClick={() => setAdjustBooking(b)}
                              title="Adjust booking price"
                              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-700/80 bg-[#121A2D] px-2.5 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Adjust
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <BookingFormModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        customers={customers}
        services={services}
        timezone={timezone}
        currency={currency}
        onSaved={() => {
          setFeedback("Booking created successfully.");
          router.refresh();
        }}
      />

      <RecordPaymentModal
        open={Boolean(payBookingId)}
        onClose={() => setPayBookingId(null)}
        bookings={bookings}
        initialBookingId={payBookingId}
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
    </div>
  );
}

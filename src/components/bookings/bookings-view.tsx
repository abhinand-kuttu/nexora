"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  Check,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  MessageSquareText,
  Play,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { updateBookingStatusAction } from "@/lib/actions/bookings";
import { roundMoney } from "@/lib/analytics";
import {
  formatCurrency,
  formatShortDate,
  formatTime12h,
  getTodayIsoInTimezone,
} from "@/lib/format";
import {
  buildPostWashAlertMessage,
  buildPostWashQuickActionUrl,
} from "@/lib/notifications/post-wash";
import type {
  BookingStatus,
  CustomerNotificationChannel,
  CustomerRow,
  PaymentStatus,
  ServiceRow,
} from "@/types/database";
import type {
  BookingWithDetails,
  PostWashNotificationPayload,
} from "@/types/nexora";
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
  businessName = "",
  notificationChannel = "whatsapp",
  postWashAlertEnabled = true,
  migrationPending,
  embedded = false,
  onNewBooking,
}: {
  bookings: BookingWithDetails[];
  customers: CustomerRow[];
  services: ServiceRow[];
  timezone: string;
  currency: string;
  businessName?: string;
  notificationChannel?: CustomerNotificationChannel;
  postWashAlertEnabled?: boolean;
  migrationPending: boolean;
  embedded?: boolean;
  onNewBooking?: () => void;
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
  const [postWashAlert, setPostWashAlert] =
    useState<PostWashNotificationPayload | null>(null);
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
      if (nextStatus === "completed" && res.data?.postWashNotification) {
        setPostWashAlert(res.data.postWashNotification);
      } else if (
        nextStatus !== "completed" &&
        postWashAlert?.bookingId === bookingId
      ) {
        setPostWashAlert(null);
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      {!embedded && (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2.5">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                Bookings
              </h2>
              <Badge variant="brand">{bookings.length} total</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Schedule customer visits, track service status, and manage payments.
            </p>
          </div>

          <Button
            onClick={() => (onNewBooking ? onNewBooking() : setCreateOpen(true))}
            disabled={migrationPending}
            leftIcon={<Plus className="h-4 w-4" />}
          >
            New booking
          </Button>
        </div>
      )}

      {!embedded && migrationPending && <Phase2MigrationNotice />}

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

      {postWashAlert && (
        <div
          role="status"
          className={`flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between ${
            postWashAlert.apiStatus === "sent"
              ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-emerald-100"
              : postWashAlert.quickActionUrl && postWashAlert.enabled
                ? postWashAlert.channel === "whatsapp"
                  ? "border-emerald-200 bg-emerald-50/90 text-emerald-950 dark:border-emerald-500/35 dark:bg-emerald-500/10 dark:text-emerald-100"
                  : "border-blue-200 bg-blue-50/90 text-blue-950 dark:border-sky-500/35 dark:bg-sky-500/10 dark:text-sky-100"
                : "border-amber-200 bg-amber-50/90 text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
          }`}
        >
          <div className="flex items-start gap-3 min-w-0">
            <span className="mt-0.5 shrink-0">
              {postWashAlert.apiStatus === "sent" ? (
                <CheckCircle2
                  className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
              ) : postWashAlert.channel === "whatsapp" ? (
                <MessageSquare
                  className="h-4 w-4 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
              ) : (
                <MessageSquareText
                  className="h-4 w-4 text-blue-700 dark:text-sky-400"
                  aria-hidden="true"
                />
              )}
            </span>
            <div className="space-y-0.5 min-w-0">
              {postWashAlert.apiStatus === "sent" ? (
                <>
                  <p className="text-sm font-semibold">
                    {postWashAlert.channel === "whatsapp"
                      ? "WhatsApp Alert Sent Automatically"
                      : "SMS Alert Sent Automatically"}{" "}
                    for {postWashAlert.customerName}
                  </p>
                  <p className="text-xs opacity-90">{postWashAlert.apiDetail}</p>
                </>
              ) : postWashAlert.quickActionUrl && postWashAlert.enabled ? (
                <>
                  <p className="text-sm font-semibold">
                    Wash marked Done — notify {postWashAlert.customerName}
                  </p>
                  <p className="text-xs opacity-90 line-clamp-2">
                    {postWashAlert.message}
                  </p>
                </>
              ) : !postWashAlert.recipientPhone ? (
                <>
                  <p className="text-sm font-semibold">
                    Wash marked Done — add a customer phone number to send
                    pickup alerts.
                  </p>
                  <p className="text-xs opacity-90">{postWashAlert.apiDetail}</p>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold">
                    Wash marked Done — pickup alerts are paused
                  </p>
                  <p className="text-xs opacity-90">{postWashAlert.apiDetail}</p>
                </>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {postWashAlert.apiStatus !== "sent" &&
              postWashAlert.quickActionUrl &&
              postWashAlert.enabled && (
                <a
                  href={postWashAlert.quickActionUrl}
                  target={
                    postWashAlert.channel === "whatsapp" ? "_blank" : undefined
                  }
                  rel="noopener noreferrer"
                  className={`inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold text-white shadow-sm transition-colors ${
                    postWashAlert.channel === "whatsapp"
                      ? "bg-emerald-600 hover:bg-emerald-500"
                      : "bg-blue-600 hover:bg-blue-500"
                  }`}
                >
                  {postWashAlert.channel === "whatsapp" ? (
                    <>
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      Send WhatsApp Alert
                    </>
                  ) : (
                    <>
                      <MessageSquareText
                        className="h-3.5 w-3.5"
                        aria-hidden="true"
                      />
                      Send SMS Alert
                    </>
                  )}
                </a>
              )}
            <button
              type="button"
              onClick={() => setPostWashAlert(null)}
              aria-label="Dismiss pickup alert notice"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-current/15 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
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
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80 dark:focus:ring-blue-500/40"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:col-span-4">
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label="Filter by date"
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

          <div className="lg:col-span-3">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
            >
              <option value="all" className="bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100">
                All Statuses
              </option>
              {STATUS_OPTIONS.map((opt) => (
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
                onClick={() => (onNewBooking ? onNewBooking() : setCreateOpen(true))}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Create your first booking
              </Button>
            ) : undefined
          }
        />
      ) : (
        (() => {
          const renderStatusSelect = (b: BookingWithDetails) => (
            <select
              value={b.status}
              disabled={isUpdating}
              onChange={(e) =>
                handleStatusChange(b.id, e.target.value as BookingStatus)
              }
              aria-label={`Status for ${b.service_name}`}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700/80 dark:bg-[#0D1527] dark:text-slate-100 dark:focus:border-blue-500 cursor-pointer"
            >
              {STATUS_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="bg-white text-slate-900 dark:bg-[#0B1120] dark:text-slate-100"
                >
                  {opt.label}
                </option>
              ))}
            </select>
          );

          const renderBookingActions = (
            b: BookingWithDetails,
            canCollect: boolean
          ) => {
            const showStart =
              b.status === "pending" || b.status === "confirmed";
            const showDone = b.status === "in_progress";
            const showPostWashPill =
              b.status === "completed" && postWashAlertEnabled;

            let postWashQuickUrl: string | null = null;
            if (showPostWashPill) {
              const remaining = roundMoney(
                Math.max(0, b.total_amount - b.amount_paid)
              );
              const alertMessage = buildPostWashAlertMessage({
                businessName: businessName || "Nexora",
                customerName: b.customer?.full_name,
                serviceName: b.service_name,
                vehicleNumber: b.customer?.vehicle_number,
                vehicleModel: b.customer?.vehicle_model,
                balanceDue: remaining,
                currency,
              });
              postWashQuickUrl = buildPostWashQuickActionUrl(
                notificationChannel,
                b.customer?.phone ?? "",
                alertMessage
              );
            }

            return (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {showStart && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleStatusChange(b.id, "in_progress")}
                    title="Mark service in progress"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500/25 transition-colors cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    Start
                  </button>
                )}
                {showDone && (
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleStatusChange(b.id, "completed")}
                    title="Mark service completed"
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition-colors cursor-pointer"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Done
                  </button>
                )}
                {showPostWashPill &&
                  (postWashQuickUrl ? (
                    notificationChannel === "whatsapp" ? (
                      <a
                        href={postWashQuickUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Send 1-tap WhatsApp pickup alert"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25 transition-colors"
                      >
                        <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                        WhatsApp
                      </a>
                    ) : (
                      <a
                        href={postWashQuickUrl}
                        rel="noopener noreferrer"
                        title="Send 1-tap SMS pickup alert"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-xs font-medium text-sky-800 hover:bg-sky-100 dark:border-sky-500/35 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500/25 transition-colors"
                      >
                        <MessageSquareText
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        SMS
                      </a>
                    )
                  ) : (
                    <button
                      type="button"
                      disabled
                      title="Add customer phone number to send alert"
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-2.5 text-xs font-medium text-slate-400 cursor-not-allowed dark:border-slate-800 dark:bg-slate-900 dark:text-slate-500"
                    >
                      {notificationChannel === "whatsapp" ? (
                        <>
                          <MessageSquare
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          WhatsApp
                        </>
                      ) : (
                        <>
                          <MessageSquareText
                            className="h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          SMS
                        </>
                      )}
                    </button>
                  ))}
                {canCollect && (
                  <button
                    type="button"
                    onClick={() => setPayBookingId(b.id)}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100 dark:bg-blue-600/20 dark:border-blue-500/35 dark:text-blue-200 dark:hover:bg-blue-600/35 transition-colors cursor-pointer"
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
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Adjust
                  </button>
                )}
              </div>
            );
          };

          return (
            <>
              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {filtered.map((b) => {
                  const remaining = roundMoney(
                    Math.max(0, b.total_amount - b.amount_paid)
                  );
                  const canCollect = b.status !== "cancelled" && remaining > 0;

                  return (
                    <Card key={b.id} className="overflow-hidden">
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 space-y-0.5">
                            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                              {formatShortDate(b.booking_date)} ·{" "}
                              {formatTime12h(b.booking_time)}
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              {b.customer ? (
                                <Link
                                  href={`/dashboard/customers/${b.customer.id}`}
                                  className="text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                                >
                                  {b.customer.full_name}
                                </Link>
                              ) : (
                                <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                                  Customer
                                </span>
                              )}
                              {b.customer?.vehicle_number && (
                                <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                                  {b.customer.vehicle_number}
                                </span>
                              )}
                            </div>
                            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {b.service_name}
                            </p>
                            {b.notes && (
                              <p className="text-xs text-slate-500 dark:text-slate-400">
                                {b.notes}
                              </p>
                            )}
                            {b.price_adjustment !== 0 && (
                              <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                                Adjustment:{" "}
                                {b.price_adjustment > 0 ? "+" : ""}
                                {formatCurrency(b.price_adjustment, currency)} (
                                {b.adjustment_reason})
                              </p>
                            )}
                          </div>
                          <div className="shrink-0">
                            {paymentBadge(b.payment_status)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs tabular-nums dark:border-slate-800/80 dark:bg-[#0A101E]/80">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            Total: {formatCurrency(b.total_amount, currency)}
                          </span>
                          <span className="text-emerald-600 dark:text-emerald-400">
                            Paid: {formatCurrency(b.amount_paid, currency)}
                          </span>
                          {remaining > 0 && b.status !== "cancelled" && (
                            <span className="text-amber-600 dark:text-amber-400">
                              Due: {formatCurrency(remaining, currency)}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800/80">
                          {renderStatusSelect(b)}
                          {renderBookingActions(b, canCollect)}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <Card className="hidden md:block overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3.5">Date &amp; Time</th>
                        <th className="px-4 py-3.5">Customer &amp; Service</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5">Amounts</th>
                        <th className="px-4 py-3.5">Payment</th>
                        <th className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                      {filtered.map((b) => {
                        const remaining = roundMoney(
                          Math.max(0, b.total_amount - b.amount_paid)
                        );
                        const canCollect =
                          b.status !== "cancelled" && remaining > 0;

                        return (
                          <tr
                            key={b.id}
                            className="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                          >
                            <td className="px-4 py-4 whitespace-nowrap">
                              <p className="font-medium text-slate-900 dark:text-white">
                                {formatShortDate(b.booking_date)}
                              </p>
                              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                                {formatTime12h(b.booking_time)}
                              </p>
                            </td>

                            <td className="px-4 py-4">
                              <div className="space-y-0.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  {b.customer ? (
                                    <Link
                                      href={`/dashboard/customers/${b.customer.id}`}
                                      className="font-medium text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                                    >
                                      {b.customer.full_name}
                                    </Link>
                                  ) : (
                                    <span className="font-medium text-slate-700 dark:text-slate-300">
                                      Customer
                                    </span>
                                  )}
                                  {b.customer?.vehicle_number && (
                                    <span className="font-mono text-[11px] text-blue-700 dark:text-blue-300">
                                      {b.customer.vehicle_number}
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300">
                                  {b.service_name}
                                </p>
                                {b.notes && (
                                  <p className="text-xs text-slate-500">{b.notes}</p>
                                )}
                                {b.price_adjustment !== 0 && (
                                  <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                                    Adjustment:{" "}
                                    {b.price_adjustment > 0 ? "+" : ""}
                                    {formatCurrency(b.price_adjustment, currency)}{" "}
                                    ({b.adjustment_reason})
                                  </p>
                                )}
                              </div>
                            </td>

                            <td className="px-4 py-4">
                              {renderStatusSelect(b)}
                            </td>

                            <td className="px-4 py-4 text-xs tabular-nums whitespace-nowrap space-y-0.5">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {formatCurrency(b.total_amount, currency)}
                              </p>
                              <p className="text-emerald-600 dark:text-emerald-400">
                                Paid: {formatCurrency(b.amount_paid, currency)}
                              </p>
                              {remaining > 0 && b.status !== "cancelled" && (
                                <p className="text-amber-600 dark:text-amber-400">
                                  Due: {formatCurrency(remaining, currency)}
                                </p>
                              )}
                            </td>

                            <td className="px-4 py-4 whitespace-nowrap">
                              {paymentBadge(b.payment_status)}
                            </td>

                            <td className="px-4 py-4 whitespace-nowrap">
                              {renderBookingActions(b, canCollect)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          );
        })()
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

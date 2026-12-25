"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CalendarClock,
  Car,
  CreditCard,
  Mail,
  Megaphone,
  Pencil,
  Phone,
  StickyNote,
  Trash2,
} from "lucide-react";
import { setCustomerMarketingConsentAction } from "@/lib/actions/customers";
import { deletePaymentAction } from "@/lib/actions/payments";
import { roundMoney } from "@/lib/analytics";
import {
  formatCurrency,
  formatDateTimeInTimezone,
  formatShortDate,
  formatTime12h,
} from "@/lib/format";
import type {
  BookingStatus,
  BusinessMemberRole,
  CustomerRow,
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
import { RecordPaymentModal } from "@/components/payments/record-payment-modal";
import { CustomerFormModal } from "./customer-form-modal";

function bookingStatusBadge(status: BookingStatus) {
  switch (status) {
    case "completed":
      return <Badge variant="success">Completed</Badge>;
    case "in_progress":
      return <Badge variant="brand">In Progress</Badge>;
    case "confirmed":
      return <Badge variant="brand">Confirmed</Badge>;
    case "cancelled":
      return <Badge variant="danger">Cancelled</Badge>;
    default:
      return <Badge variant="warning">Pending</Badge>;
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

export function CustomerProfileView({
  customer,
  bookings,
  payments,
  totalBilled,
  totalPaid,
  outstandingBalance,
  currency,
  timezone,
  role,
}: {
  customer: CustomerRow;
  bookings: BookingWithDetails[];
  payments: PaymentWithDetails[];
  totalBilled: number;
  totalPaid: number;
  outstandingBalance: number;
  currency: string;
  timezone: string;
  role: BusinessMemberRole;
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [selectedBookingId, setSelectedBookingId] = useState<string | null>(null);
  const [deletingPayment, setDeletingPayment] =
    useState<PaymentWithDetails | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isDeleting, startTransition] = useTransition();
  const [isTogglingConsent, startConsentTransition] = useTransition();

  const canDeletePayment = role === "owner" || role === "admin";
  const hasPayableBooking = bookings.some(
    (b) =>
      b.status !== "cancelled" &&
      roundMoney(b.total_amount - b.amount_paid) > 0
  );

  const handleToggleMarketingConsent = () => {
    setConsentError(null);
    setFeedback(null);
    startConsentTransition(async () => {
      const res = await setCustomerMarketingConsentAction(
        customer.id,
        !customer.marketing_opt_in
      );
      if (!res.success) {
        setConsentError(
          res.error ?? "Unable to update WhatsApp marketing consent."
        );
        return;
      }
      setFeedback(res.message ?? "Updated WhatsApp marketing consent.");
      router.refresh();
    });
  };

  const handleOpenRecordPayment = (bookingId?: string) => {
    setSelectedBookingId(bookingId ?? null);
    setPaymentModalOpen(true);
  };

  const handleDeletePayment = () => {
    if (!deletingPayment) return;
    setDeleteError(null);
    startTransition(async () => {
      const res = await deletePaymentAction(deletingPayment.id);
      if (!res.success) {
        setDeleteError(res.error ?? "Unable to remove payment.");
        return;
      }
      setFeedback(res.message ?? "Payment removed and balance updated.");
      setDeletingPayment(null);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href="/dashboard/customers"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Customers
          </Link>
          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {customer.full_name}
            </h2>
            {customer.vehicle_number && (
              <Badge variant="brand">
                <Car className="h-3 w-3" />
                {customer.vehicle_number}
              </Badge>
            )}
            {customer.marketing_unsubscribed_at ? (
              <Badge variant="danger">Unsubscribed</Badge>
            ) : customer.marketing_opt_in ? (
              <Badge variant="success">Marketing Opted In</Badge>
            ) : (
              <Badge variant="default">Not Opted In</Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            onClick={() => handleOpenRecordPayment()}
            leftIcon={<CreditCard className="h-4 w-4" />}
          >
            Record Payment
          </Button>
          <Button
            variant="secondary"
            onClick={() => setEditOpen(true)}
            leftIcon={<Pencil className="h-4 w-4" />}
          >
            Edit customer
          </Button>
          <Link
            href="/dashboard/bookings"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
          >
            <CalendarClock className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            New booking
          </Link>
        </div>
      </div>

      {consentError && (
        <Alert variant="error" title="Could not update marketing consent">
          {consentError}
        </Alert>
      )}

      {feedback && (
        <Alert variant="success" title="Account updated">
          {feedback}
        </Alert>
      )}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Service Amount</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(totalBilled, currency)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Across {bookings.filter((b) => b.status !== "cancelled").length} active
              booking(s)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Amount Paid</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCurrency(totalPaid, currency)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {payments.length} recorded payment(s)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Outstanding Balance</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {formatCurrency(outstandingBalance, currency)}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              {outstandingBalance > 0
                ? "Remaining balance awaiting payment"
                : "All active services settled"}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Customer & Vehicle Information Card */}
        <Card>
          <CardHeader>
            <CardTitle>Customer &amp; Vehicle Info</CardTitle>
            <CardDescription>Contact and vehicle details</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/70 pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Phone className="h-3.5 w-3.5" />
                Phone
              </span>
              <span className="font-mono text-slate-900 dark:text-slate-100">{customer.phone}</span>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/70 pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Mail className="h-3.5 w-3.5" />
                Email
              </span>
              <span className="text-slate-900 dark:text-slate-100">{customer.email || "—"}</span>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/70 pb-2.5">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <Car className="h-3.5 w-3.5" />
                Vehicle Number
              </span>
              <span className="font-mono text-slate-900 dark:text-slate-100">
                {customer.vehicle_number || "—"}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/70 pb-2.5">
              <span className="text-slate-500 dark:text-slate-400">Vehicle Model</span>
              <span className="text-slate-900 dark:text-slate-100">{customer.vehicle_model || "—"}</span>
            </div>

            <div className="space-y-1.5">
              <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                <StickyNote className="h-3.5 w-3.5" />
                Notes
              </span>
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700 dark:border-slate-800 dark:bg-[#0A1120] dark:text-slate-300 leading-relaxed">
                {customer.notes || "No special notes recorded."}
              </p>
            </div>

            <div className="space-y-2.5 border-t border-slate-200/80 dark:border-slate-800/70 pt-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-slate-500 dark:text-slate-400">
                  <Megaphone className="h-3.5 w-3.5" />
                  WhatsApp Marketing
                </span>
                {customer.marketing_unsubscribed_at ? (
                  <Badge variant="danger">Unsubscribed</Badge>
                ) : customer.marketing_opt_in ? (
                  <Badge variant="success">Opted In</Badge>
                ) : (
                  <Badge variant="default">Not Opted In</Badge>
                )}
              </div>

              <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0A1120] dark:text-slate-400">
                <div className="flex items-center justify-between gap-2">
                  <span>Opted In At</span>
                  <span className="text-slate-900 dark:text-slate-200">
                    {customer.marketing_opt_in_at
                      ? formatDateTimeInTimezone(
                          customer.marketing_opt_in_at,
                          timezone
                        )
                      : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>Unsubscribed At</span>
                  <span className="text-slate-900 dark:text-slate-200">
                    {customer.marketing_unsubscribed_at
                      ? formatDateTimeInTimezone(
                          customer.marketing_unsubscribed_at,
                          timezone
                        )
                      : "—"}
                  </span>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant={customer.marketing_opt_in ? "outline" : "secondary"}
                className="w-full"
                onClick={handleToggleMarketingConsent}
                isLoading={isTogglingConsent}
                loadingText="Updating consent..."
              >
                {customer.marketing_opt_in ? "Unsubscribe" : "Opt In"}
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Service & Booking History */}
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <div>
              <CardTitle>Service &amp; Booking History</CardTitle>
              <CardDescription>
                {bookings.length} recorded booking(s) for this customer
              </CardDescription>
            </div>
            {hasPayableBooking && (
              <Button
                size="sm"
                onClick={() => handleOpenRecordPayment()}
                leftIcon={<CreditCard className="h-3.5 w-3.5" />}
              >
                Record Payment
              </Button>
            )}
          </CardHeader>

          {bookings.length === 0 ? (
            <CardContent>
              <EmptyState
                icon={<CalendarClock className="h-6 w-6" />}
                title="No visits recorded yet"
                description="Create a booking for this customer to track service visits and payments."
              />
            </CardContent>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {bookings.map((b) => {
                const remaining = roundMoney(
                  Math.max(0, b.total_amount - b.amount_paid)
                );
                const canPayBooking = b.status !== "cancelled" && remaining > 0;

                return (
                  <div
                    key={b.id}
                    className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {b.service_name}
                        </p>
                        {bookingStatusBadge(b.status)}
                        {paymentStatusBadge(b.payment_status)}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-400">
                        {formatShortDate(b.booking_date)} at{" "}
                        {formatTime12h(b.booking_time)}
                        {b.notes ? ` · ${b.notes}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                      <div className="text-left sm:text-right text-xs tabular-nums space-y-0.5">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {formatCurrency(b.total_amount, currency)}
                        </p>
                        <p className="text-emerald-600 dark:text-emerald-400">
                          Paid: {formatCurrency(b.amount_paid, currency)}
                        </p>
                        {canPayBooking && (
                          <p className="text-amber-600 dark:text-amber-400">
                            Due: {formatCurrency(remaining, currency)}
                          </p>
                        )}
                      </div>

                      {canPayBooking && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleOpenRecordPayment(b.id)}
                          leftIcon={<CreditCard className="h-3.5 w-3.5" />}
                        >
                          Pay
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Customer Payment History */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <div>
            <CardTitle>Payment History</CardTitle>
            <CardDescription>
              All recorded transactions for {customer.full_name} across bookings.
            </CardDescription>
          </div>
          <Badge variant="brand">{payments.length} transaction(s)</Badge>
        </CardHeader>

        {payments.length === 0 ? (
          <CardContent>
            <EmptyState
              icon={<CreditCard className="h-6 w-6" />}
              title="No payments recorded yet"
              description={
                hasPayableBooking
                  ? "Use Record Payment above to log a full or partial payment for an open booking."
                  : "Payments recorded for this customer's bookings will appear here."
              }
              action={
                hasPayableBooking ? (
                  <Button
                    onClick={() => handleOpenRecordPayment()}
                    leftIcon={<CreditCard className="h-4 w-4" />}
                  >
                    Record Payment
                  </Button>
                ) : undefined
              }
            />
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-6 py-3.5">Payment Date</th>
                  <th className="px-6 py-3.5">Booking / Service</th>
                  <th className="px-6 py-3.5">Method</th>
                  <th className="px-6 py-3.5">Booking Status</th>
                  <th className="px-6 py-3.5">Notes / Reference</th>
                  <th className="px-6 py-3.5 text-right">Amount Paid</th>
                  {canDeletePayment && (
                    <th className="px-6 py-3.5 text-right">Action</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {payments.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                  >
                    <td className="px-6 py-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {formatShortDate(p.payment_date)}
                    </td>
                    <td className="px-6 py-4">
                      <p className="font-medium text-slate-900 dark:text-white">
                        {p.booking?.service_name ?? "Service"}
                      </p>
                      {p.booking && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {formatShortDate(p.booking.booking_date)} · Total{" "}
                          {formatCurrency(p.booking.total_amount, currency)}
                        </p>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {methodBadge(p.payment_method)}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      {p.booking ? paymentStatusBadge(p.booking.payment_status) : "—"}
                    </td>
                    <td className="px-6 py-4 text-xs text-slate-600 dark:text-slate-400">
                      {p.reference_number && (
                        <span className="font-mono text-slate-800 dark:text-slate-300 block">
                          Ref: {p.reference_number}
                        </span>
                      )}
                      <span>{p.notes || (p.reference_number ? "" : "—")}</span>
                    </td>
                    <td className="px-6 py-4 text-right font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatCurrency(p.amount, currency)}
                    </td>
                    {canDeletePayment && (
                      <td className="px-6 py-4 text-right">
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
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <CustomerFormModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        customer={customer}
        onSaved={() => {
          setFeedback("Customer details updated.");
          router.refresh();
        }}
      />

      <RecordPaymentModal
        open={paymentModalOpen}
        onClose={() => {
          setPaymentModalOpen(false);
          setSelectedBookingId(null);
        }}
        bookings={bookings}
        initialBookingId={selectedBookingId}
        currency={currency}
        timezone={timezone}
        onSaved={() => {
          setFeedback("Payment recorded and remaining balance updated.");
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
        description={`Remove this ${formatCurrency(deletingPayment?.amount ?? 0, currency)} payment entry? The booking's total paid and remaining balance will recalculate automatically.`}
        confirmLabel="Delete payment"
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}

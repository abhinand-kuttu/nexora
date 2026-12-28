"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { Calendar, CreditCard, Hash } from "lucide-react";
import { recordPaymentAction } from "@/lib/actions/payments";
import { roundMoney } from "@/lib/analytics";
import {
  formatCurrency,
  formatShortDate,
  getTodayIsoInTimezone,
} from "@/lib/format";
import type { PaymentMethod } from "@/types/database";
import type { ActionResult, BookingWithDetails } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CurrencyIcon } from "@/components/ui/currency-icon";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";

function generateSubmissionKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function RecordPaymentInner({
  payableBookings,
  initialBookingId,
  currency,
  timezone,
  onClose,
  onSaved,
}: {
  payableBookings: BookingWithDetails[];
  initialBookingId?: string | null;
  currency: string;
  timezone: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const preferredBookingId = useMemo(() => {
    if (
      initialBookingId &&
      payableBookings.some((b) => b.id === initialBookingId)
    ) {
      return initialBookingId;
    }
    return payableBookings[0]?.id ?? "";
  }, [initialBookingId, payableBookings]);

  const [selectedBookingId, setSelectedBookingId] =
    useState<string>(preferredBookingId);

  const activeBooking =
    payableBookings.find((b) => b.id === selectedBookingId) ??
    payableBookings[0];

  const remainingBalance = activeBooking
    ? roundMoney(Math.max(0, activeBooking.total_amount - activeBooking.amount_paid))
    : 0;

  const [amountInput, setAmountInput] = useState<string>(() =>
    remainingBalance > 0 ? String(remainingBalance) : ""
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [paymentDate, setPaymentDate] = useState<string>(() =>
    getTodayIsoInTimezone(timezone)
  );
  const [referenceNumber, setReferenceNumber] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    generateSubmissionKey
  );
  const [state, setState] = useState<ActionResult | null>(null);
  const [isPending, startTransition] = useTransition();
  const submittingRef = useRef(false);

  const handleBookingChange = (nextBookingId: string) => {
    setSelectedBookingId(nextBookingId);
    const nextBooking = payableBookings.find((b) => b.id === nextBookingId);
    const nextRemaining = nextBooking
      ? roundMoney(Math.max(0, nextBooking.total_amount - nextBooking.amount_paid))
      : 0;
    setAmountInput(nextRemaining > 0 ? String(nextRemaining) : "");
    setState(null);
    setIdempotencyKey(generateSubmissionKey());
  };

  const parsedAmount = Number(amountInput);
  const previewRemaining =
    Number.isFinite(parsedAmount) && parsedAmount > 0
      ? roundMoney(Math.max(0, remainingBalance - parsedAmount))
      : remainingBalance;

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || isPending || !activeBooking) {
      return;
    }

    submittingRef.current = true;
    setState(null);

    const formData = new FormData();
    formData.set("bookingId", activeBooking.id);
    formData.set("amount", amountInput.trim());
    formData.set("paymentMethod", paymentMethod);
    formData.set("paymentDate", paymentDate);
    formData.set("referenceNumber", referenceNumber);
    formData.set("notes", notes);
    formData.set("idempotencyKey", idempotencyKey);

    startTransition(async () => {
      try {
        const res = await recordPaymentAction(null, formData);
        if (res.success) {
          onSaved?.();
          onClose();
          return;
        }
        setState(res);
        // Generate a fresh key for the next user retry while preventing concurrent double-submits
        setIdempotencyKey(generateSubmissionKey());
      } catch (err) {
        setState({
          success: false,
          error:
            err instanceof Error
              ? err.message
              : "Unexpected error while recording payment. Please try again.",
        });
        setIdempotencyKey(generateSubmissionKey());
      } finally {
        submittingRef.current = false;
      }
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {state?.error && (
        <Alert variant="error" title="Could not record payment">
          {state.error}
        </Alert>
      )}

      <Select
        label="Select Booking / Service"
        name="bookingId"
        value={activeBooking?.id ?? ""}
        onChange={(e) => handleBookingChange(e.target.value)}
        required
        options={payableBookings.map((b) => {
          const due = roundMoney(Math.max(0, b.total_amount - b.amount_paid));
          return {
            value: b.id,
            label: `${b.customer?.full_name ?? "Customer"} · ${b.service_name} (${formatShortDate(b.booking_date)}) — Due ${formatCurrency(due, currency)}`,
          };
        })}
        error={state?.fieldErrors?.bookingId?.[0]}
      />

      {activeBooking && (
        <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-[#0A1120] p-3.5 text-xs tabular-nums">
          <div>
            <p className="text-slate-500 dark:text-slate-400">Total Booking</p>
            <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
              {formatCurrency(activeBooking.total_amount, currency)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Previously Paid</p>
            <p className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
              {formatCurrency(activeBooking.amount_paid, currency)}
            </p>
          </div>
          <div>
            <p className="text-slate-500 dark:text-slate-400">Remaining</p>
            <p className="mt-0.5 font-semibold text-amber-600 dark:text-amber-400">
              {formatCurrency(remainingBalance, currency)}
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={`New Payment Amount (${currency})`}
          name="amount"
          type="number"
          step="0.01"
          min="0.01"
          max={remainingBalance > 0 ? String(remainingBalance) : undefined}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          required
          leftIcon={<CurrencyIcon currency={currency} className="h-4 w-4" />}
          hint={`Max allowed: ${formatCurrency(remainingBalance, currency)}${
            Number.isFinite(parsedAmount) &&
            parsedAmount > 0 &&
            parsedAmount <= remainingBalance
              ? ` · After payment: ${formatCurrency(previewRemaining, currency)}`
              : ""
          }`}
          error={state?.fieldErrors?.amount?.[0]}
        />

        <Select
          label="Payment Method"
          name="paymentMethod"
          value={paymentMethod}
          onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
          required
          options={[
            { value: "cash", label: "Cash" },
            { value: "upi", label: "UPI" },
            { value: "card", label: "Card" },
            { value: "other", label: "Other" },
          ]}
          error={state?.fieldErrors?.paymentMethod?.[0]}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Payment Date"
          name="paymentDate"
          type="date"
          value={paymentDate}
          onChange={(e) => setPaymentDate(e.target.value)}
          required
          leftIcon={<Calendar className="h-4 w-4" />}
          error={state?.fieldErrors?.paymentDate?.[0]}
        />

        <Input
          label="Reference Number"
          name="referenceNumber"
          value={referenceNumber}
          onChange={(e) => setReferenceNumber(e.target.value)}
          placeholder="UPI ref / receipt # (optional)"
          leftIcon={<Hash className="h-4 w-4" />}
        />
      </div>

      <Textarea
        label="Notes (Optional)"
        name="notes"
        rows={2}
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
        placeholder="Partial deposit, counter settlement, etc."
        error={state?.fieldErrors?.notes?.[0]}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isPending} loadingText="Recording...">
          <CreditCard className="h-4 w-4" />
          Record payment
        </Button>
      </div>
    </form>
  );
}

export function RecordPaymentModal({
  open,
  onClose,
  bookings,
  initialBookingId,
  currency,
  timezone = "UTC",
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  bookings: BookingWithDetails[];
  initialBookingId?: string | null;
  currency: string;
  timezone?: string;
  onSaved?: () => void;
}) {
  const payableBookings = useMemo(
    () =>
      bookings.filter(
        (b) =>
          b.status !== "cancelled" &&
          roundMoney(b.total_amount - b.amount_paid) > 0
      ),
    [bookings]
  );

  const modalResetKey = `${initialBookingId ?? "default"}-${payableBookings
    .map((b) => `${b.id}:${b.total_amount}:${b.amount_paid}`)
    .join("|")}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Record Payment"
      description="Record a full or partial payment. Overpayments are blocked unless the booking price is explicitly adjusted first."
    >
      {open &&
        (payableBookings.length === 0 ? (
          <div className="space-y-4">
            <Alert variant="info" title="No open balances">
              All active bookings are already fully paid, or no active booking
              exists yet. Create a booking or adjust a booking price to record
              another payment.
            </Alert>
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <RecordPaymentInner
            key={modalResetKey}
            payableBookings={payableBookings}
            initialBookingId={initialBookingId}
            currency={currency}
            timezone={timezone}
            onClose={onClose}
            onSaved={onSaved}
          />
        ))}
    </Modal>
  );
}

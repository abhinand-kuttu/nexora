"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";
import { adjustBookingPriceAction } from "@/lib/actions/bookings";
import { formatCurrency } from "@/lib/format";
import type { BookingWithDetails } from "@/types/nexora";
import type { ActionResult } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CurrencyIcon } from "@/components/ui/currency-icon";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

function AdjustPriceInner({
  booking,
  currency,
  onClose,
  onSaved,
}: {
  booking: BookingWithDetails;
  currency: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [state, action, isPending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await adjustBookingPriceAction(prev, formData);
      if (res.success) {
        onSaved?.();
        onClose();
      }
      return res;
    },
    null
  );

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="bookingId" value={booking.id} />

      {state?.error && (
        <Alert variant="error" title="Adjustment rejected">
          {state.error}
        </Alert>
      )}

      <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-[#0A1120] p-3.5 text-xs tabular-nums">
        <div>
          <p className="text-slate-500 dark:text-slate-400">Base Service</p>
          <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">
            {formatCurrency(booking.service_price, currency)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">Current Total</p>
          <p className="mt-0.5 font-semibold text-blue-700 dark:text-blue-300">
            {formatCurrency(booking.total_amount, currency)}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">Already Paid</p>
          <p className="mt-0.5 font-semibold text-emerald-600 dark:text-emerald-400">
            {formatCurrency(booking.amount_paid, currency)}
          </p>
        </div>
      </div>

      <Input
        label={`Adjustment Amount (${currency})`}
        name="priceAdjustment"
        type="number"
        step="0.01"
        defaultValue={String(booking.price_adjustment)}
        required
        leftIcon={<CurrencyIcon currency={currency} className="h-4 w-4" />}
        hint="Use positive values for extra add-ons (e.g. 20) or negative for discounts (e.g. -10)."
        error={state?.fieldErrors?.priceAdjustment?.[0]}
      />

      <Textarea
        label="Adjustment Reason"
        name="adjustmentReason"
        rows={2}
        defaultValue={booking.adjustment_reason}
        placeholder="Added clay bar treatment / VIP discount"
        required
        error={state?.fieldErrors?.adjustmentReason?.[0]}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isPending} loadingText="Saving...">
          <Save className="h-4 w-4" />
          Apply adjustment
        </Button>
      </div>
    </form>
  );
}

export function AdjustPriceModal({
  open,
  onClose,
  booking,
  currency,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  booking: BookingWithDetails | null;
  currency: string;
  onSaved?: () => void;
}) {
  if (!booking) return null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Explicit Price Adjustment"
      description="Adjust the booking total (positive for add-ons, negative for discounts) with a recorded reason."
    >
      {open && (
        <AdjustPriceInner
          key={booking.id}
          booking={booking}
          currency={currency}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

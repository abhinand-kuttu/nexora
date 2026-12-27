"use client";

import { useActionState, useMemo, useState } from "react";
import { Calendar, Clock, Save } from "lucide-react";
import { createBookingAction } from "@/lib/actions/bookings";
import { formatCurrency, getTodayIsoInTimezone } from "@/lib/format";
import type { CustomerRow, ServiceRow } from "@/types/database";
import type { ActionResult } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";

function BookingFormInner({
  customers,
  activeServices,
  defaultCustomerId,
  timezone,
  currency,
  onClose,
  onSaved,
}: {
  customers: CustomerRow[];
  activeServices: ServiceRow[];
  defaultCustomerId?: string;
  timezone: string;
  currency: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const [selectedServiceId, setSelectedServiceId] = useState(
    activeServices[0]?.id ?? ""
  );

  const [state, action, isPending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await createBookingAction(prev, formData);
      if (res.success) {
        onSaved?.();
        onClose();
      }
      return res;
    },
    null
  );

  const selectedService = activeServices.find((s) => s.id === selectedServiceId);
  const defaultDate = getTodayIsoInTimezone(timezone);
  const initialCustomerId =
    defaultCustomerId && customers.some((c) => c.id === defaultCustomerId)
      ? defaultCustomerId
      : (customers[0]?.id ?? "");

  return (
    <form action={action} className="space-y-4">
      {state?.error && (
        <Alert variant="error" title="Could not create booking">
          {state.error}
        </Alert>
      )}

      <Select
        label="Customer"
        name="customerId"
        defaultValue={initialCustomerId}
        required
        options={customers.map((c) => ({
          value: c.id,
          label: `${c.full_name} (${c.phone}${c.vehicle_number ? ` · ${c.vehicle_number}` : ""})`,
        }))}
        error={state?.fieldErrors?.customerId?.[0]}
      />

      <Select
        label="Service"
        name="serviceId"
        value={selectedServiceId}
        onChange={(e) => setSelectedServiceId(e.target.value)}
        required
        options={activeServices.map((s) => ({
          value: s.id,
          label: `${s.name} — ${formatCurrency(s.price, currency)} (${s.duration_minutes}m)`,
        }))}
        error={state?.fieldErrors?.serviceId?.[0]}
      />

      {selectedService && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-[#0A1120] px-4 py-2.5 text-xs">
          <span className="text-slate-600 dark:text-slate-400">Booking Price Snapshot</span>
          <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(selectedService.price, currency)}
          </span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Appointment Date"
          name="bookingDate"
          type="date"
          defaultValue={defaultDate}
          required
          leftIcon={<Calendar className="h-4 w-4" />}
          error={state?.fieldErrors?.bookingDate?.[0]}
        />

        <Input
          label="Appointment Time"
          name="bookingTime"
          type="time"
          defaultValue="10:00"
          required
          leftIcon={<Clock className="h-4 w-4" />}
          error={state?.fieldErrors?.bookingTime?.[0]}
        />
      </div>

      <Select
        label="Initial Status"
        name="status"
        defaultValue="pending"
        options={[
          { value: "pending", label: "Pending" },
          { value: "confirmed", label: "Confirmed" },
          { value: "in_progress", label: "In Progress" },
          { value: "completed", label: "Completed" },
        ]}
      />

      <Textarea
        label="Booking Notes"
        name="notes"
        rows={2}
        placeholder="Bay preference, special wash instructions, pickup time..."
        error={state?.fieldErrors?.notes?.[0]}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isPending} loadingText="Creating...">
          <Save className="h-4 w-4" />
          Create booking
        </Button>
      </div>
    </form>
  );
}

export function BookingFormModal({
  open,
  onClose,
  customers,
  services,
  defaultCustomerId,
  timezone,
  currency,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customers: CustomerRow[];
  services: ServiceRow[];
  defaultCustomerId?: string;
  timezone: string;
  currency: string;
  onSaved?: () => void;
}) {
  const activeServices = useMemo(
    () => services.filter((s) => s.is_active),
    [services]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Create Booking"
      description="Schedule a service appointment for an existing customer."
    >
      {open &&
        (customers.length === 0 || activeServices.length === 0 ? (
          <div className="space-y-4">
            <Alert variant="warning" title="Setup needed before booking">
              {customers.length === 0
                ? "Add at least one customer before creating a booking."
                : "Add or activate at least one service before creating a booking."}
            </Alert>
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : (
          <BookingFormInner
            key={defaultCustomerId ?? "default"}
            customers={customers}
            activeServices={activeServices}
            defaultCustomerId={defaultCustomerId}
            timezone={timezone}
            currency={currency}
            onClose={onClose}
            onSaved={onSaved}
          />
        ))}
    </Modal>
  );
}

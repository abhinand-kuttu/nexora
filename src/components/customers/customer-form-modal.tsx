"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Calendar, Car, Clock, Mail, Phone, Save, Sparkles, User } from "lucide-react";
import { createBookingAction } from "@/lib/actions/bookings";
import {
  createCustomerAction,
  updateCustomerAction,
} from "@/lib/actions/customers";
import { formatCurrency, getTodayIsoInTimezone } from "@/lib/format";
import type { CustomerRow, PaymentMethod, ServiceRow } from "@/types/database";
import type { ActionResult } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CurrencyIcon } from "@/components/ui/currency-icon";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";

function marketingStatusBadge(customer: CustomerRow) {
  if (customer.marketing_unsubscribed_at) {
    return <Badge variant="danger">Unsubscribed</Badge>;
  }
  if (customer.marketing_opt_in) {
    return <Badge variant="success">Opted In</Badge>;
  }
  return <Badge variant="default">Not Opted In</Badge>;
}

function OptionalBookingPaymentBox({
  selectedService,
  currency,
  collectPaymentNow,
  onToggleCollect,
  paymentMethod,
  onPaymentMethodChange,
  paidAmount,
  onPaidAmountChange,
  paymentMethodError,
  paidAmountError,
}: {
  selectedService: ServiceRow;
  currency: string;
  collectPaymentNow: boolean;
  onToggleCollect: (checked: boolean) => void;
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  paidAmount: string;
  onPaidAmountChange: (value: string) => void;
  paymentMethodError?: string;
  paidAmountError?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white/90 p-3.5 space-y-3 dark:border-slate-800 dark:bg-[#080E1B]/90">
      <label className="flex items-start gap-3 cursor-pointer">
        <input
          type="checkbox"
          name="collectPaymentNow"
          checked={collectPaymentNow}
          onChange={(e) => onToggleCollect(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 dark:border-slate-600 dark:bg-[#0B1222] dark:text-blue-500 focus:ring-2 focus:ring-blue-500/40"
        />
        <span className="space-y-0.5">
          <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100">
            Payment Collected Now? (Optional)
          </span>
          <span className="block text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            Record full or partial cash, UPI, or card payment immediately with this booking.
          </span>
        </span>
      </label>

      {collectPaymentNow && (
        <div className="grid gap-3 pt-1 sm:grid-cols-2">
          <Select
            label="Payment Method"
            name="paymentMethod"
            value={paymentMethod}
            onChange={(e) => onPaymentMethodChange(e.target.value as PaymentMethod)}
            options={[
              { value: "cash", label: "Cash" },
              { value: "upi", label: "UPI" },
              { value: "card", label: "Card" },
              { value: "other", label: "Other" },
            ]}
            error={paymentMethodError}
          />

          <Input
            label="Amount"
            name="paidAmount"
            type="number"
            step="0.01"
            min="0.01"
            max={String(selectedService.price)}
            value={paidAmount}
            onChange={(e) => onPaidAmountChange(e.target.value)}
            required
            leftIcon={<CurrencyIcon currency={currency} />}
            error={paidAmountError}
          />
        </div>
      )}
    </div>
  );
}

function CustomerFormInner({
  customer,
  customers,
  defaultSelectedCustomerId,
  activeServices,
  timezone,
  currency,
  onClose,
  onSaved,
}: {
  customer?: CustomerRow | null;
  customers: CustomerRow[];
  defaultSelectedCustomerId?: string;
  activeServices: ServiceRow[];
  timezone: string;
  currency: string;
  onClose: () => void;
  onSaved?: (message?: string) => void;
}) {
  const isEditing = Boolean(customer);
  const initialSelectedCustomerId =
    !isEditing &&
    defaultSelectedCustomerId &&
    customers.some((c) => c.id === defaultSelectedCustomerId)
      ? defaultSelectedCustomerId
      : "";
  const initialServiceId = initialSelectedCustomerId
    ? (activeServices[0]?.id ?? "")
    : "";
  const initialService = activeServices.find((s) => s.id === initialServiceId);

  const [selectedExistingCustomerId, setSelectedExistingCustomerId] = useState(
    initialSelectedCustomerId
  );
  const [selectedServiceId, setSelectedServiceId] = useState(initialServiceId);
  const [collectPaymentNow, setCollectPaymentNow] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [paidAmount, setPaidAmount] = useState(
    initialService ? initialService.price.toFixed(2) : ""
  );
  const [hasEditedPaidAmount, setHasEditedPaidAmount] = useState(false);

  const existingCustomer = !isEditing
    ? customers.find((c) => c.id === selectedExistingCustomerId) ?? null
    : null;

  const [state, action, isPending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const actionFn = isEditing
        ? updateCustomerAction
        : existingCustomer
          ? createBookingAction
          : createCustomerAction;
      const res = await actionFn(prev, formData);
      if (res.success) {
        onSaved?.(res.message);
        onClose();
      }
      return res;
    },
    null
  );

  const selectedService = activeServices.find((s) => s.id === selectedServiceId);
  const defaultDate = getTodayIsoInTimezone(timezone);

  const handleServiceChange = (nextServiceId: string) => {
    setSelectedServiceId(nextServiceId);
    const nextService = activeServices.find((s) => s.id === nextServiceId);
    if (!nextService) {
      setCollectPaymentNow(false);
      setPaidAmount("");
      setHasEditedPaidAmount(false);
      return;
    }
    if (!hasEditedPaidAmount) {
      setPaidAmount(nextService.price.toFixed(2));
    }
  };

  const handleCustomerSelectorChange = (nextCustomerId: string) => {
    setSelectedExistingCustomerId(nextCustomerId);
    if (nextCustomerId !== "" && selectedServiceId === "") {
      const firstService = activeServices[0];
      setSelectedServiceId(firstService?.id ?? "");
      if (!hasEditedPaidAmount) {
        setPaidAmount(firstService ? firstService.price.toFixed(2) : "");
      }
    }
  };

  const handleToggleCollectPayment = (checked: boolean) => {
    setCollectPaymentNow(checked);
    if (checked && !hasEditedPaidAmount && selectedService) {
      setPaidAmount(selectedService.price.toFixed(2));
    }
  };

  const handlePaidAmountChange = (value: string) => {
    setHasEditedPaidAmount(true);
    setPaidAmount(value);
  };

  return (
    <form action={action} className="space-y-4">
      {customer && <input type="hidden" name="customerId" value={customer.id} />}

      {state?.error && (
        <Alert
          variant="error"
          title={
            existingCustomer
              ? "Could not create booking"
              : "Could not save customer"
          }
        >
          {state.error}
        </Alert>
      )}

      {!isEditing && customers.length > 0 && (
        <Select
          label="Customer"
          value={selectedExistingCustomerId}
          onChange={(e) => handleCustomerSelectorChange(e.target.value)}
          options={[
            {
              value: "",
              label: "+ Add New Customer (enter new details)",
            },
            ...customers.map((c) => ({
              value: c.id,
              label: `${c.full_name} (${c.phone}${c.vehicle_number ? ` · ${c.vehicle_number}` : ""})`,
            })),
          ]}
        />
      )}

      {!isEditing && existingCustomer ? (
        <>
          <input type="hidden" name="customerId" value={existingCustomer.id} />

          <div className="rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800/90 dark:bg-[#0B1222]/80 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  {existingCustomer.full_name}
                </span>
              </div>
              {marketingStatusBadge(existingCustomer)}
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Phone className="h-3.5 w-3.5" />
                {existingCustomer.phone}
              </span>
              {(existingCustomer.vehicle_number || existingCustomer.vehicle_model) && (
                <span className="inline-flex items-center gap-1.5">
                  <Car className="h-3.5 w-3.5" />
                  {[existingCustomer.vehicle_number, existingCustomer.vehicle_model]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              )}
            </div>

            {existingCustomer.notes && (
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {existingCustomer.notes}
              </p>
            )}
          </div>

          {activeServices.length > 0 ? (
            <>
              <Select
                label="Service"
                name="serviceId"
                value={selectedServiceId}
                onChange={(e) => handleServiceChange(e.target.value)}
                required
                options={activeServices.map((s) => ({
                  value: s.id,
                  label: `${s.name} — ${formatCurrency(s.price, currency)} (${s.duration_minutes}m)`,
                }))}
                error={state?.fieldErrors?.serviceId?.[0]}
              />

              {selectedService && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-[#0A1120] px-4 py-2.5 text-xs">
                  <span className="text-slate-600 dark:text-slate-400">
                    Booking Price Snapshot
                  </span>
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
                error={state?.fieldErrors?.status?.[0]}
              />

              <Textarea
                label="Booking Notes"
                name="notes"
                rows={2}
                placeholder="Bay preference, special wash instructions, pickup time..."
                error={state?.fieldErrors?.notes?.[0]}
              />

              {selectedService && (
                <OptionalBookingPaymentBox
                  selectedService={selectedService}
                  currency={currency}
                  collectPaymentNow={collectPaymentNow}
                  onToggleCollect={handleToggleCollectPayment}
                  paymentMethod={paymentMethod}
                  onPaymentMethodChange={setPaymentMethod}
                  paidAmount={paidAmount}
                  onPaidAmountChange={handlePaidAmountChange}
                  paymentMethodError={state?.fieldErrors?.paymentMethod?.[0]}
                  paidAmountError={state?.fieldErrors?.paidAmount?.[0]}
                />
              )}
            </>
          ) : (
            <Alert variant="warning" title="No active services available">
              No active services in catalog yet —{" "}
              <Link
                href="/dashboard/services"
                onClick={onClose}
                className="font-semibold underline underline-offset-2"
              >
                add services first
              </Link>{" "}
              before creating a booking.
            </Alert>
          )}
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Full Name"
              name="fullName"
              defaultValue={customer?.full_name ?? ""}
              placeholder="Rahul Nair"
              required
              leftIcon={<User className="h-4 w-4" />}
              error={state?.fieldErrors?.fullName?.[0]}
            />

            <Input
              label="Phone Number"
              name="phone"
              type="tel"
              defaultValue={customer?.phone ?? "+91 "}
              placeholder="+91 98765 43210"
              required
              leftIcon={<Phone className="h-4 w-4" />}
              hint="Indian +91 format (10-digit numbers automatically save with +91)."
              error={state?.fieldErrors?.phone?.[0]}
            />
          </div>

          <Input
            label="Email Address"
            name="email"
            type="email"
            defaultValue={customer?.email ?? ""}
            placeholder="customer@example.com (optional)"
            leftIcon={<Mail className="h-4 w-4" />}
            error={state?.fieldErrors?.email?.[0]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Vehicle Number"
              name="vehicleNumber"
              defaultValue={customer?.vehicle_number ?? ""}
              placeholder="KL 17 AB 1234"
              leftIcon={<Car className="h-4 w-4" />}
              error={state?.fieldErrors?.vehicleNumber?.[0]}
            />

            <Input
              label="Vehicle Model"
              name="vehicleModel"
              defaultValue={customer?.vehicle_model ?? ""}
              placeholder="2024 Hyundai Creta"
              error={state?.fieldErrors?.vehicleModel?.[0]}
            />
          </div>

          <Textarea
            label="Notes"
            name="notes"
            rows={2}
            defaultValue={customer?.notes ?? ""}
            placeholder="Foam wash preference, interior vacuum, ceramic care notes..."
            error={state?.fieldErrors?.notes?.[0]}
          />

          {!isEditing && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800/90 dark:bg-[#0B1222]/80 p-3.5 space-y-3.5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h3 className="text-xs font-semibold tracking-wide text-slate-900 dark:text-slate-100">
                  Service Taking (Optional Booking)
                </h3>
              </div>

              {activeServices.length > 0 ? (
                <>
                  <Select
                    label="Service"
                    name="serviceId"
                    value={selectedServiceId}
                    onChange={(e) => handleServiceChange(e.target.value)}
                    options={[
                      {
                        value: "",
                        label: "No booking right now (save profile only)",
                      },
                      ...activeServices.map((s) => ({
                        value: s.id,
                        label: `${s.name} — ${formatCurrency(s.price, currency)} (${s.duration_minutes}m)`,
                      })),
                    ]}
                    error={state?.fieldErrors?.serviceId?.[0]}
                  />

                  {selectedService && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between rounded-xl border border-blue-200/80 bg-blue-50/80 dark:border-blue-500/25 dark:bg-blue-500/10 px-3.5 py-2 text-xs">
                        <span className="font-medium text-blue-900 dark:text-blue-200">
                          Selected Service Total
                        </span>
                        <span className="font-semibold text-blue-950 dark:text-white tabular-nums">
                          {formatCurrency(selectedService.price, currency)}
                        </span>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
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
                        label="Booking Status"
                        name="bookingStatus"
                        defaultValue="pending"
                        options={[
                          { value: "pending", label: "Pending" },
                          { value: "confirmed", label: "Confirmed" },
                          { value: "in_progress", label: "In Progress" },
                          { value: "completed", label: "Completed" },
                        ]}
                        error={state?.fieldErrors?.bookingStatus?.[0]}
                      />

                      <Textarea
                        label="Booking Notes"
                        name="bookingNotes"
                        rows={2}
                        placeholder="Bay preference, special wash instructions, pickup time..."
                        error={state?.fieldErrors?.bookingNotes?.[0]}
                      />

                      <OptionalBookingPaymentBox
                        selectedService={selectedService}
                        currency={currency}
                        collectPaymentNow={collectPaymentNow}
                        onToggleCollect={handleToggleCollectPayment}
                        paymentMethod={paymentMethod}
                        onPaymentMethodChange={setPaymentMethod}
                        paidAmount={paidAmount}
                        onPaidAmountChange={handlePaidAmountChange}
                        paymentMethodError={state?.fieldErrors?.paymentMethod?.[0]}
                        paidAmountError={state?.fieldErrors?.paidAmount?.[0]}
                      />
                    </div>
                  )}
                </>
              ) : (
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  No active services in catalog yet —{" "}
                  <Link
                    href="/dashboard/services"
                    onClick={onClose}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    add services first
                  </Link>{" "}
                  or save customer profile only.
                </p>
              )}
            </div>
          )}

          <div className="rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800/90 dark:bg-[#0B1222]/80 p-3.5">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                name="marketingOptIn"
                defaultChecked={Boolean(customer?.marketing_opt_in)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 dark:border-slate-600 dark:bg-[#0B1222] dark:text-blue-500 focus:ring-2 focus:ring-blue-500/40"
              />
              <span className="space-y-1">
                <span className="block text-xs font-medium text-slate-900 dark:text-slate-200">
                  WhatsApp Marketing Opt-In
                </span>
                <span className="block text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Only opted-in customers can receive promotional offers (unsubscribed customers are excluded).
                </span>
              </span>
            </label>
            {state?.fieldErrors?.marketingOptIn?.[0] && (
              <p className="mt-2 text-xs text-rose-600 dark:text-rose-400" role="alert">
                {state.fieldErrors.marketingOptIn[0]}
              </p>
            )}
          </div>
        </>
      )}

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={Boolean(existingCustomer && activeServices.length === 0)}
          isLoading={isPending}
          loadingText={existingCustomer ? "Creating..." : "Saving..."}
        >
          <Save className="h-4 w-4" />
          {isEditing
            ? "Save changes"
            : existingCustomer
              ? "Create booking"
              : selectedServiceId
                ? "Add customer & booking"
                : "Add customer"}
        </Button>
      </div>
    </form>
  );
}

export function CustomerFormModal({
  open,
  onClose,
  customer,
  customers = [],
  defaultSelectedCustomerId,
  services = [],
  timezone = "Asia/Kolkata",
  currency = "INR",
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customer?: CustomerRow | null;
  customers?: CustomerRow[];
  defaultSelectedCustomerId?: string;
  services?: ServiceRow[];
  timezone?: string;
  currency?: string;
  onSaved?: (message?: string) => void;
}) {
  const isEditing = Boolean(customer);
  const activeServices = useMemo(
    () => services.filter((s) => s.is_active),
    [services]
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Customer" : "Add Customer & Booking"}
      description={
        isEditing
          ? "Update contact, vehicle, and notes for this customer."
          : "Add a new customer profile or select an existing customer to schedule a service booking."
      }
    >
      {open && (
        <CustomerFormInner
          key={customer?.id ?? (defaultSelectedCustomerId || "new")}
          customer={customer}
          customers={customers}
          defaultSelectedCustomerId={defaultSelectedCustomerId}
          activeServices={activeServices}
          timezone={timezone}
          currency={currency}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

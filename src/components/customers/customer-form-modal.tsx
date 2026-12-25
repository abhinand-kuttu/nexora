"use client";

import { useActionState } from "react";
import { Car, Mail, Phone, Save, User } from "lucide-react";
import {
  createCustomerAction,
  updateCustomerAction,
} from "@/lib/actions/customers";
import type { CustomerRow } from "@/types/database";
import type { ActionResult } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

function CustomerFormInner({
  customer,
  onClose,
  onSaved,
}: {
  customer?: CustomerRow | null;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const isEditing = Boolean(customer);
  const actionFn = isEditing ? updateCustomerAction : createCustomerAction;

  const [state, action, isPending] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await actionFn(prev, formData);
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
      {customer && <input type="hidden" name="customerId" value={customer.id} />}

      {state?.error && (
        <Alert variant="error" title="Could not save customer">
          {state.error}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Full Name"
          name="fullName"
          defaultValue={customer?.full_name ?? ""}
          placeholder="Marcus Vance"
          required
          leftIcon={<User className="h-4 w-4" />}
          error={state?.fieldErrors?.fullName?.[0]}
        />

        <Input
          label="Phone Number"
          name="phone"
          type="tel"
          defaultValue={customer?.phone ?? ""}
          placeholder="+1 555 234 5678"
          required
          leftIcon={<Phone className="h-4 w-4" />}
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
          placeholder="TX-8492-NV"
          leftIcon={<Car className="h-4 w-4" />}
          error={state?.fieldErrors?.vehicleNumber?.[0]}
        />

        <Input
          label="Vehicle Model"
          name="vehicleModel"
          defaultValue={customer?.vehicle_model ?? ""}
          placeholder="2024 Porsche Macan"
          error={state?.fieldErrors?.vehicleModel?.[0]}
        />
      </div>

      <Textarea
        label="Notes"
        name="notes"
        rows={3}
        defaultValue={customer?.notes ?? ""}
        placeholder="Ceramic coating maintenance, matte wrap care, fleet billing notes..."
        error={state?.fieldErrors?.notes?.[0]}
      />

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

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isPending} loadingText="Saving...">
          <Save className="h-4 w-4" />
          {isEditing ? "Save changes" : "Add customer"}
        </Button>
      </div>
    </form>
  );
}

export function CustomerFormModal({
  open,
  onClose,
  customer,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  customer?: CustomerRow | null;
  onSaved?: () => void;
}) {
  const isEditing = Boolean(customer);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Customer" : "Add Customer"}
      description={
        isEditing
          ? "Update contact, vehicle, and notes for this customer."
          : "Create a new customer profile scoped to your active business."
      }
    >
      {open && (
        <CustomerFormInner
          key={customer?.id ?? "new"}
          customer={customer}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

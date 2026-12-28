"use client";

import { useActionState } from "react";
import { Clock, Save, Sparkles } from "lucide-react";
import { createServiceAction, updateServiceAction } from "@/lib/actions/services";
import type { ServiceRow } from "@/types/database";
import type { ActionResult } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CurrencyIcon } from "@/components/ui/currency-icon";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";

function ServiceFormInner({
  service,
  currency,
  onClose,
  onSaved,
}: {
  service?: ServiceRow | null;
  currency: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const isEditing = Boolean(service);
  const actionFn = isEditing ? updateServiceAction : createServiceAction;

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
      {service && (
        <>
          <input type="hidden" name="serviceId" value={service.id} />
          <input
            type="hidden"
            name="isActive"
            value={service.is_active ? "true" : "false"}
          />
        </>
      )}

      {state?.error && (
        <Alert variant="error" title="Could not save service">
          {state.error}
        </Alert>
      )}

      <Input
        label="Service Name"
        name="name"
        defaultValue={service?.name ?? ""}
        placeholder="Signature Foam & Interior Detail"
        required
        leftIcon={<Sparkles className="h-4 w-4" />}
        error={state?.fieldErrors?.name?.[0]}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={`Price (${currency})`}
          name="price"
          type="number"
          step="0.01"
          min="0"
          defaultValue={service ? String(service.price) : ""}
          placeholder="499.00"
          required
          leftIcon={<CurrencyIcon currency={currency} className="h-4 w-4" />}
          error={state?.fieldErrors?.price?.[0]}
        />

        <Input
          label="Duration (minutes)"
          name="durationMinutes"
          type="number"
          min="5"
          max="1440"
          defaultValue={service ? String(service.duration_minutes) : "45"}
          required
          leftIcon={<Clock className="h-4 w-4" />}
          error={state?.fieldErrors?.durationMinutes?.[0]}
        />
      </div>

      <Textarea
        label="Description"
        name="description"
        rows={3}
        defaultValue={service?.description ?? ""}
        placeholder="Exterior snow foam wash, wheel decontamination, vacuum, and interior dressing..."
        error={state?.fieldErrors?.description?.[0]}
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Cancel
        </Button>
        <Button type="submit" isLoading={isPending} loadingText="Saving...">
          <Save className="h-4 w-4" />
          {isEditing ? "Save changes" : "Add service"}
        </Button>
      </div>
    </form>
  );
}

export function ServiceFormModal({
  open,
  onClose,
  service,
  currency,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  service?: ServiceRow | null;
  currency: string;
  onSaved?: () => void;
}) {
  const isEditing = Boolean(service);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? "Edit Service" : "Add Service"}
      description="Configure wash or detailing packages, pricing, and estimated duration."
    >
      {open && (
        <ServiceFormInner
          key={service?.id ?? "new"}
          service={service}
          currency={currency}
          onClose={onClose}
          onSaved={onSaved}
        />
      )}
    </Modal>
  );
}

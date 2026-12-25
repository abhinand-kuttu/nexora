"use client";

import { useActionState } from "react";
import { Building2, Car, Mail, Phone, Save, ShieldCheck, User } from "lucide-react";
import { updateBusinessProfileAction } from "@/lib/actions/business";
import { CURRENCY_OPTIONS, TIMEZONE_OPTIONS } from "@/lib/constants/options";
import type { BusinessMemberRole } from "@/types/database";
import type { BusinessWithCategory } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

export function BusinessProfileForm({
  business,
  role,
}: {
  business: BusinessWithCategory;
  role: BusinessMemberRole;
}) {
  const [state, action, isPending] = useActionState(
    updateBusinessProfileAction,
    null
  );

  const canEdit = role === "owner" || role === "admin";

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="businessId" value={business.id} />
      <input type="hidden" name="categoryId" value={business.category_id} />

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Business Profile</CardTitle>
              <CardDescription>
                Company identity, contact channels, and regional workspace
                defaults for this tenant.
              </CardDescription>
            </div>
            <Badge variant="brand">
              <Car className="h-3 w-3" />
              {business.category?.name ?? "Car Wash"}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {!canEdit && (
            <Alert variant="warning" title="Read-only permissions">
              Your workspace role is <strong className="capitalize">{role}</strong>.
              Only business owners or admins can update business profile fields.
            </Alert>
          )}

          {state?.error && (
            <Alert variant="error" title="Could not save business profile">
              {state.error}
            </Alert>
          )}
          {state?.success && state.message && (
            <Alert variant="success" title="Changes saved">
              {state.message}
            </Alert>
          )}

          {/* Read-only Tenant Identifiers */}
          <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/90 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-[#0A1120]/90">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Unique Business ID
              </p>
              <p className="mt-1 font-mono text-xs text-slate-800 dark:text-slate-200 break-all">
                {business.id}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Tenant Slug &amp; Category
              </p>
              <p className="mt-1 font-mono text-xs text-blue-700 dark:text-blue-300">
                {business.slug} · {business.category?.name ?? "Car Wash"}
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Business Name"
              name="name"
              defaultValue={business.name}
              disabled={!canEdit}
              required
              leftIcon={<Building2 className="h-4 w-4" />}
              error={state?.fieldErrors?.name?.[0]}
            />

            <Input
              label="Owner Name"
              name="ownerName"
              defaultValue={business.owner_name}
              disabled={!canEdit}
              required
              leftIcon={<User className="h-4 w-4" />}
              error={state?.fieldErrors?.ownerName?.[0]}
            />

            <Input
              label="Business Email"
              name="email"
              type="email"
              defaultValue={business.email}
              disabled={!canEdit}
              required
              leftIcon={<Mail className="h-4 w-4" />}
              error={state?.fieldErrors?.email?.[0]}
            />

            <Input
              label="Phone Number"
              name="phone"
              type="tel"
              defaultValue={business.phone}
              disabled={!canEdit}
              required
              leftIcon={<Phone className="h-4 w-4" />}
              error={state?.fieldErrors?.phone?.[0]}
            />
          </div>

          <Textarea
            label="Business Address"
            name="address"
            rows={3}
            defaultValue={business.address}
            disabled={!canEdit}
            required
            error={state?.fieldErrors?.address?.[0]}
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Timezone"
              name="timezone"
              defaultValue={business.timezone}
              disabled={!canEdit}
              options={TIMEZONE_OPTIONS.map((t) => ({
                value: t.value,
                label: t.label,
              }))}
            />

            <Select
              label="Currency"
              name="currency"
              defaultValue={business.currency}
              disabled={!canEdit}
              options={CURRENCY_OPTIONS.map((c) => ({
                value: c.value,
                label: c.label,
              }))}
            />
          </div>
        </CardContent>

        <CardFooter>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            Protected by PostgreSQL RLS
          </span>
          <Button
            type="submit"
            disabled={!canEdit}
            isLoading={isPending}
            loadingText="Saving..."
          >
            <Save className="h-4 w-4" />
            Save business profile
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

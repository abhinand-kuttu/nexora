"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Settings2, ShieldCheck } from "lucide-react";
import { adminUpdateSubscriptionAction } from "@/lib/actions/billing-admin";
import { formatInrFromPaise } from "@/lib/billing/pricing";
import { formatDateTimeInTimezone } from "@/lib/format";
import type {
  BusinessSubscriptionRow,
  BusinessSubscriptionStatus,
  SubscriptionSetupFeeStatus,
} from "@/types/database";
import type {
  ActionResult,
  PlatformBillingAdminData,
  PlatformBillingBusinessSummary,
} from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { AdminNav } from "./admin-nav";

function subscriptionStatusBadge(status: BusinessSubscriptionStatus) {
  const map: Record<
    BusinessSubscriptionStatus,
    { variant: BadgeVariant; label: string }
  > = {
    active: { variant: "success", label: "Active" },
    pending: { variant: "warning", label: "Pending" },
    trial: { variant: "brand", label: "Trial" },
    past_due: { variant: "danger", label: "Past Due" },
    paused: { variant: "warning", label: "Paused" },
    cancelled: { variant: "default", label: "Cancelled" },
    expired: { variant: "danger", label: "Expired" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function setupFeeStatusBadge(status: SubscriptionSetupFeeStatus) {
  const map: Record<
    SubscriptionSetupFeeStatus,
    { variant: BadgeVariant; label: string }
  > = {
    paid: { variant: "success", label: "Paid" },
    pending: { variant: "warning", label: "Pending" },
    waived: { variant: "brand", label: "Waived" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const SUBSCRIPTION_STATUS_OPTIONS: {
  value: BusinessSubscriptionStatus;
  label: string;
}[] = [
  { value: "active", label: "Active" },
  { value: "pending", label: "Pending" },
  { value: "trial", label: "Trial" },
  { value: "past_due", label: "Past Due" },
  { value: "paused", label: "Paused" },
  { value: "cancelled", label: "Cancelled" },
  { value: "expired", label: "Expired" },
];

const SETUP_FEE_STATUS_OPTIONS: {
  value: SubscriptionSetupFeeStatus;
  label: string;
}[] = [
  { value: "pending", label: "Pending" },
  { value: "paid", label: "Paid" },
  { value: "waived", label: "Waived" },
];

interface SelectedBusinessRow {
  business: PlatformBillingBusinessSummary;
  subscription: BusinessSubscriptionRow | null;
}

export function AdminSubscriptionsView({
  data,
  timezone,
}: {
  data: PlatformBillingAdminData;
  timezone: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<SelectedBusinessRow | null>(null);
  const [subscriptionStatus, setSubscriptionStatus] =
    useState<BusinessSubscriptionStatus>("pending");
  const [setupFeeStatus, setSetupFeeStatus] =
    useState<SubscriptionSetupFeeStatus>("pending");
  const [notes, setNotes] = useState<string>("");

  const subscriptionByBusinessMap = useMemo(
    () => new Map(data.subscriptions.map((s) => [s.business_id, s])),
    [data.subscriptions]
  );

  const kpis = useMemo(() => {
    let active = 0;
    let pending = 0;
    let pastDue = 0;
    let cancelled = 0;
    let expired = 0;
    let installationPaid = 0;

    for (const sub of data.subscriptions) {
      if (sub.subscription_status === "active") active += 1;
      if (sub.subscription_status === "pending") pending += 1;
      if (sub.subscription_status === "past_due") pastDue += 1;
      if (sub.subscription_status === "cancelled") cancelled += 1;
      if (sub.subscription_status === "expired") expired += 1;
      if (sub.setup_fee_status === "paid") installationPaid += 1;
    }

    return { active, pending, pastDue, cancelled, expired, installationPaid };
  }, [data.subscriptions]);

  const openManageModal = (row: SelectedBusinessRow) => {
    setSelected(row);
    setSubscriptionStatus(row.subscription?.subscription_status ?? "pending");
    setSetupFeeStatus(row.subscription?.setup_fee_status ?? "pending");
    setNotes(row.subscription?.notes ?? "");
  };

  const closeManageModal = () => {
    setSelected(null);
  };

  const [updateState, updateFormAction, isUpdating] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await adminUpdateSubscriptionAction(prev, formData);
      if (res.success) {
        router.refresh();
      }
      return res;
    },
    null
  );

  return (
    <div className="space-y-6 min-w-0">
      <AdminNav />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Subscription Management
            </h1>
            <Badge variant="brand">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Platform Admin
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Cross-tenant NEXORA PRO subscriptions, ₹10,000 installation fee
            statuses, billing periods, and Razorpay subscription IDs.
          </p>
        </div>
      </div>

      {data.migrationPending && (
        <Alert variant="warning" title="Phase 5 Database Migration Pending">
          Apply the Phase 5 billing &amp; subscription migrations in Supabase
          before updating tenant subscriptions.
        </Alert>
      )}

      {/* KPI Summary Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Active
          </span>
          <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
            {kpis.active}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Pending
          </span>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-300 tabular-nums">
            {kpis.pending}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Past Due
          </span>
          <p className="text-2xl font-semibold text-rose-600 dark:text-rose-300 tabular-nums">
            {kpis.pastDue}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Cancelled
          </span>
          <p className="text-2xl font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            {kpis.cancelled}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Expired
          </span>
          <p className="text-2xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
            {kpis.expired}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Installation Paid
          </span>
          <p className="text-2xl font-semibold text-blue-600 dark:text-blue-300 tabular-nums">
            {kpis.installationPaid}
          </p>
        </div>
      </div>

      {/* Cross-Tenant Subscriptions Table */}
      <Card>
        <CardHeader>
          <CardTitle>All Business Subscriptions</CardTitle>
          <CardDescription>
            Showing {data.businesses.length} business(es) across the platform.
            Click Manage to update subscription status, setup fee status, or
            admin notes.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {data.businesses.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title="No Businesses Found"
                description="Provisioned businesses and their NEXORA PRO subscriptions will appear here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/90 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-3 font-medium">Business</th>
                    <th className="px-3 py-3 font-medium">Plan &amp; Monthly</th>
                    <th className="px-3 py-3 font-medium">Installation</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-3 py-3 font-medium">Billing Period</th>
                    <th className="px-3 py-3 font-medium text-right">Failed</th>
                    <th className="px-3 py-3 font-medium">Razorpay Sub ID</th>
                    <th className="px-3 py-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                  {data.businesses.map((biz) => {
                    const sub = subscriptionByBusinessMap.get(biz.id) ?? null;
                    return (
                      <tr
                        key={biz.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-3 py-3 max-w-[180px]">
                          <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                            {biz.name}
                          </div>
                          <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                            {biz.email}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="font-medium text-slate-800 dark:text-slate-200">
                            {sub?.plan_name || "Nexora Pro"}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                            {formatInrFromPaise(sub?.monthly_fee_paise ?? 249_900)}
                            /mo
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <div className="flex flex-col items-start gap-1">
                            <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300">
                              {formatInrFromPaise(
                                sub?.setup_fee_paise ?? 1_000_000
                              )}
                            </span>
                            {sub ? (
                              setupFeeStatusBadge(sub.setup_fee_status)
                            ) : (
                              <Badge variant="default">Not Created</Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          {sub ? (
                            <div className="flex flex-col items-start gap-1">
                              {subscriptionStatusBadge(sub.subscription_status)}
                              {sub.cancel_at_period_end && (
                                <span className="text-[10px] text-amber-600 dark:text-amber-300">
                                  Cancels at period end
                                </span>
                              )}
                            </div>
                          ) : (
                            <Badge variant="default">Not Created</Badge>
                          )}
                        </td>
                        <td className="px-3 py-3 text-[11px] text-slate-700 dark:text-slate-300">
                          {sub?.current_period_start || sub?.current_period_end ? (
                            <div className="space-y-0.5">
                              <div className="whitespace-nowrap">
                                Start:{" "}
                                {sub.current_period_start
                                  ? formatDateTimeInTimezone(
                                      sub.current_period_start,
                                      timezone
                                    )
                                  : "—"}
                              </div>
                              <div className="whitespace-nowrap text-slate-500 dark:text-slate-400">
                                End:{" "}
                                {sub.current_period_end
                                  ? formatDateTimeInTimezone(
                                      sub.current_period_end,
                                      timezone
                                    )
                                  : "—"}
                              </div>
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums">
                          <span
                            className={
                              (sub?.failed_payment_count ?? 0) > 0
                                ? "font-semibold text-rose-600 dark:text-rose-300"
                                : "text-slate-500 dark:text-slate-400"
                            }
                          >
                            {sub?.failed_payment_count ?? 0}
                          </span>
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 max-w-[130px]">
                          {sub?.razorpay_subscription_id ? (
                            <span
                              className="block truncate"
                              title={sub.razorpay_subscription_id}
                            >
                              {sub.razorpay_subscription_id}
                            </span>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">
                              —
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              openManageModal({
                                business: biz,
                                subscription: sub,
                              })
                            }
                            disabled={data.migrationPending}
                          >
                            <Settings2
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                            Manage
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Manage Subscription Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={closeManageModal}
        title={
          selected
            ? `Manage Subscription — ${selected.business.name}`
            : "Manage Subscription"
        }
        description="Update tenant subscription status, installation fee status, and internal notes."
        maxWidth="max-w-lg"
      >
        {selected && (
          <form
            key={selected.business.id}
            action={updateFormAction}
            className="space-y-4"
          >
            <input
              type="hidden"
              name="businessId"
              value={selected.business.id}
            />

            {updateState?.error && (
              <Alert variant="error" title="Update Failed">
                {updateState.error}
              </Alert>
            )}
            {updateState?.success && (
              <Alert variant="success" title="Subscription Updated">
                {updateState.message}
              </Alert>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#090F1D]/80 dark:text-slate-300 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Business Email
                </span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {selected.business.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">
                  Razorpay Sub ID
                </span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {selected.subscription?.razorpay_subscription_id || "—"}
                </span>
              </div>
            </div>

            <Select
              name="subscriptionStatus"
              required
              label="Subscription Status"
              value={subscriptionStatus}
              onChange={(e) =>
                setSubscriptionStatus(
                  e.target.value as BusinessSubscriptionStatus
                )
              }
              error={updateState?.fieldErrors?.subscriptionStatus?.[0]}
              options={SUBSCRIPTION_STATUS_OPTIONS}
            />

            <Select
              name="setupFeeStatus"
              required
              label="Installation Fee Status (₹10,000)"
              value={setupFeeStatus}
              onChange={(e) =>
                setSetupFeeStatus(e.target.value as SubscriptionSetupFeeStatus)
              }
              error={updateState?.fieldErrors?.setupFeeStatus?.[0]}
              options={SETUP_FEE_STATUS_OPTIONS}
            />

            <Textarea
              name="notes"
              rows={3}
              label="Admin Notes"
              placeholder="Optional internal billing or onboarding notes..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              error={updateState?.fieldErrors?.notes?.[0]}
              hint="Up to 500 characters."
            />

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={closeManageModal}
                disabled={isUpdating}
              >
                Close
              </Button>
              <Button
                type="submit"
                isLoading={isUpdating}
                loadingText="Saving..."
                disabled={data.migrationPending || isUpdating}
              >
                Save Changes
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

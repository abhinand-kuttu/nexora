"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CalendarCheck,
  CheckCircle2,
  LifeBuoy,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { formatInrFromPaise } from "@/lib/billing/pricing";
import { formatShortDate } from "@/lib/format";
import type {
  BusinessSubscriptionStatus,
  SubscriptionSetupFeeStatus,
} from "@/types/database";
import type {
  AdminBusinessDirectoryEntry,
  AdminOperationsConsoleData,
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
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { AdminNav } from "./admin-nav";

function subscriptionStatusBadge(status: BusinessSubscriptionStatus | null) {
  if (!status) return <Badge variant="default">Not Created</Badge>;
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

function setupFeeStatusBadge(status: SubscriptionSetupFeeStatus | null) {
  if (!status) return <Badge variant="default">Setup: —</Badge>;
  const map: Record<
    SubscriptionSetupFeeStatus,
    { variant: BadgeVariant; label: string }
  > = {
    paid: { variant: "success", label: "Setup Paid" },
    pending: { variant: "warning", label: "Setup Pending" },
    waived: { variant: "brand", label: "Setup Waived" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

export function AdminBusinessesView({
  data,
}: {
  data: AdminOperationsConsoleData;
}) {
  const [businessSearch, setBusinessSearch] = useState("");
  const [inspectedBusiness, setInspectedBusiness] =
    useState<AdminBusinessDirectoryEntry | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");

  const kpis = useMemo(() => {
    const totalBusinesses = data.businesses.length;
    const totalCustomers = data.businesses.reduce(
      (sum, b) => sum + b.customerCount,
      0
    );
    const totalBookings = data.businesses.reduce(
      (sum, b) => sum + b.bookingCount,
      0
    );
    const openSupportTickets = data.supportRequests.filter(
      (r) => r.status === "open" || r.status === "in_progress"
    ).length;
    const activeProPlans = data.businesses.filter(
      (b) => b.subscriptionStatus === "active"
    ).length;

    return {
      totalBusinesses,
      totalCustomers,
      totalBookings,
      openSupportTickets,
      activeProPlans,
    };
  }, [data.businesses, data.supportRequests]);

  const filteredBusinesses = useMemo(() => {
    const q = businessSearch.trim().toLowerCase();
    if (!q) return data.businesses;
    return data.businesses.filter(
      (biz) =>
        biz.name.toLowerCase().includes(q) ||
        biz.ownerName.toLowerCase().includes(q) ||
        biz.email.toLowerCase().includes(q) ||
        biz.phone.toLowerCase().includes(q) ||
        biz.categoryName.toLowerCase().includes(q)
    );
  }, [businessSearch, data.businesses]);

  const inspectedCustomers = useMemo(() => {
    if (!inspectedBusiness) return [];
    const forBusiness = data.customers.filter(
      (c) => c.businessId === inspectedBusiness.id
    );
    const q = customerSearch.trim().toLowerCase();
    if (!q) return forBusiness;
    return forBusiness.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.vehicleNumber.toLowerCase().includes(q) ||
        (c.email ?? "").toLowerCase().includes(q)
    );
  }, [customerSearch, data.customers, inspectedBusiness]);

  const openCustomerInspector = (biz: AdminBusinessDirectoryEntry) => {
    setInspectedBusiness(biz);
    setCustomerSearch("");
  };

  const closeCustomerInspector = () => {
    setInspectedBusiness(null);
    setCustomerSearch("");
  };

  return (
    <div className="space-y-6 min-w-0">
      <AdminNav />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Platform Businesses &amp; Customers
            </h1>
            <Badge variant="brand">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Platform Admin
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Cross-tenant directory of onboarded businesses, customer counts,
            bookings, Nexora Pro plan statuses, and WhatsApp wallet balances.
          </p>
        </div>
      </div>

      {data.migrationPending && (
        <Alert variant="warning" title="Phase 6 Database Migration Pending">
          Apply{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-950 dark:bg-slate-900/80 dark:text-amber-200">
            supabase/migrations/20261225170000_phase6_support_requests.sql
          </code>{" "}
          in Supabase so cross-tenant business directory, customer inspector, and
          support ticket queries load live data.
        </Alert>
      )}

      {/* KPI Summary Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Businesses</span>
            <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {kpis.totalBusinesses}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Customers</span>
            <Users className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {kpis.totalCustomers}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Total Bookings</span>
            <CalendarCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {kpis.totalBookings}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Open Support Tickets</span>
            <LifeBuoy className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-300 tabular-nums">
            {kpis.openSupportTickets}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Active Pro Plans</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
            {kpis.activeProPlans}
          </p>
        </div>
      </div>

      {/* Businesses Directory Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Businesses Directory</CardTitle>
              <CardDescription>
                Showing {filteredBusinesses.length} of {data.businesses.length}{" "}
                registered business workspace(s).
              </CardDescription>
            </div>
            <div className="w-full sm:w-80">
              <Input
                type="search"
                aria-label="Search businesses"
                placeholder="Search name, owner, email, phone..."
                value={businessSearch}
                onChange={(e) => setBusinessSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                rightSlot={
                  businessSearch ? (
                    <button
                      type="button"
                      onClick={() => setBusinessSearch("")}
                      aria-label="Clear business search"
                      className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : undefined
                }
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredBusinesses.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Building2 className="h-5 w-5" />}
                title={
                  data.businesses.length === 0
                    ? "No Businesses Found"
                    : "No Matching Businesses"
                }
                description={
                  data.businesses.length === 0
                    ? "Onboarded tenant businesses will appear here once provisioned."
                    : "Try adjusting your search query to match another business name, owner, or email."
                }
                action={
                  businessSearch ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setBusinessSearch("")}
                    >
                      Clear Search
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-xs">
                <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/90 dark:text-slate-400">
                  <tr>
                    <th className="px-3.5 py-3 font-medium">Name</th>
                    <th className="px-3.5 py-3 font-medium">Owner</th>
                    <th className="px-3.5 py-3 font-medium">Category</th>
                    <th className="px-3.5 py-3 font-medium text-right">
                      Customers
                    </th>
                    <th className="px-3.5 py-3 font-medium text-right">
                      Bookings
                    </th>
                    <th className="px-3.5 py-3 font-medium">
                      Subscription &amp; Setup
                    </th>
                    <th className="px-3.5 py-3 font-medium text-right">
                      Wallet Balance
                    </th>
                    <th className="px-3.5 py-3 font-medium text-right">
                      Inspect
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                  {filteredBusinesses.map((biz) => (
                    <tr
                      key={biz.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {biz.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {biz.email || biz.phone || "—"}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-medium text-slate-700 dark:text-slate-200">
                          {biz.ownerName || "—"}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          Joined {formatShortDate(biz.createdAt)}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <Badge variant="default">
                          {biz.categoryName || "General"}
                        </Badge>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                        {biz.customerCount}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                        {biz.bookingCount}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {subscriptionStatusBadge(biz.subscriptionStatus)}
                          {setupFeeStatusBadge(biz.setupFeeStatus)}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Wallet
                            className="h-3 w-3 text-slate-400"
                            aria-hidden="true"
                          />
                          {formatInrFromPaise(biz.walletBalancePaise)}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => openCustomerInspector(biz)}
                        >
                          <Users className="h-3.5 w-3.5" aria-hidden="true" />
                          Inspect Customers
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Read-Only Customer Directory Modal */}
      <Modal
        open={Boolean(inspectedBusiness)}
        onClose={closeCustomerInspector}
        title={
          inspectedBusiness
            ? `Customer Directory — ${inspectedBusiness.name}`
            : "Customer Directory"
        }
        description={
          inspectedBusiness
            ? `Read-only customer records for ${inspectedBusiness.ownerName} (${inspectedBusiness.customerCount} total).`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {inspectedBusiness && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="w-full sm:max-w-sm">
                <Input
                  type="search"
                  aria-label="Search customers in business"
                  placeholder="Search name, phone, or vehicle..."
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  leftIcon={<Search className="h-4 w-4" />}
                  rightSlot={
                    customerSearch ? (
                      <button
                        type="button"
                        onClick={() => setCustomerSearch("")}
                        aria-label="Clear customer search"
                        className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    ) : undefined
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Badge variant="brand">
                  Showing {inspectedCustomers.length} customer(s)
                </Badge>
                <Badge variant="success">
                  Opted-In:{" "}
                  {inspectedCustomers.filter((c) => c.marketingOptIn).length}
                </Badge>
              </div>
            </div>

            {inspectedCustomers.length === 0 ? (
              <EmptyState
                icon={<Users className="h-5 w-5" />}
                title="No Customers Found"
                description={
                  customerSearch
                    ? "No customers in this business match your search filter."
                    : "This business has not added any customers yet."
                }
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-[#090F1D]/80 dark:text-slate-400">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Customer</th>
                      <th className="px-3.5 py-2.5 font-medium">Phone</th>
                      <th className="px-3.5 py-2.5 font-medium">Vehicle</th>
                      <th className="px-3.5 py-2.5 font-medium">
                        Marketing Opt-In
                      </th>
                      <th className="px-3.5 py-2.5 font-medium">Status</th>
                      <th className="px-3.5 py-2.5 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                    {inspectedCustomers.map((customer) => (
                      <tr
                        key={customer.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-3.5 py-2.5">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {customer.fullName}
                          </div>
                          {customer.email && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              {customer.email}
                            </div>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-700 dark:text-slate-300">
                          {customer.phone}
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-slate-700 dark:text-slate-300">
                          {customer.vehicleNumber || "—"}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {customer.marketingOptIn ? (
                            <Badge variant="success">Opted In</Badge>
                          ) : (
                            <Badge variant="default">No Opt-In</Badge>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5">
                          {customer.isActive ? (
                            <Badge variant="success">Active</Badge>
                          ) : (
                            <Badge variant="danger">Inactive</Badge>
                          )}
                        </td>
                        <td className="px-3.5 py-2.5 text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {formatShortDate(customer.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex justify-end pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={closeCustomerInspector}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

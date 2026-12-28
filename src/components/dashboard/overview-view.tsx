import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck,
  Car,
  ClockAlert,
  CreditCard,
  Plus,
  Settings,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { formatCurrency } from "@/lib/format";
import type { DashboardAnalytics, WorkspaceContext } from "@/types/nexora";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CurrencyIcon } from "@/components/ui/currency-icon";
import { EmptyState } from "@/components/ui/empty-state";
import { Phase2MigrationNotice } from "./phase2-migration-notice";

export function OverviewView({
  workspace,
  analytics,
  migrationPending,
}: {
  workspace: WorkspaceContext;
  analytics: DashboardAnalytics;
  migrationPending: boolean;
}) {
  const { activeBusiness, activeRole } = workspace;
  const currency = activeBusiness.currency;

  const {
    pending,
    confirmed,
    in_progress: inProgress,
    completed,
    cancelled,
  } = analytics.todaysBookingsBreakdown;

  const showQuickStart =
    analytics.totalCustomers === 0 ||
    (analytics.recentActivity.length === 0 &&
      analytics.totalRevenueRecordedAllTime === 0);

  const quickStartSteps = [
    {
      step: 1,
      title: "Add Services & Prices",
      description: "Set up wash packages, duration, and pricing for your shop.",
      href: "/dashboard/services",
      cta: "Open Services",
    },
    {
      step: 2,
      title: "Add Customer & Book Service",
      description: "Save vehicle details and schedule your first appointment.",
      href: "/dashboard/customers",
      cta: "Open Customers",
    },
    {
      step: 3,
      title: "Collect Cash / UPI Payment",
      description: "Record payments and track any pending customer balance.",
      href: "/dashboard/payments",
      cta: "Open Payments",
    },
  ] as const;

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {activeBusiness.name}
            </h2>
            <Badge variant="brand">
              <Car className="h-3 w-3" />
              {activeBusiness.category?.name ?? "Car Wash"}
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Welcome back,{" "}
            <span className="text-slate-900 dark:text-slate-200 font-medium">
              {workspace.profile.full_name || activeBusiness.owner_name}
            </span>
            . Operational summary for{" "}
            <span className="font-mono text-slate-800 dark:text-slate-300">
              {analytics.todayIso}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/dashboard/customers?tab=bookings"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-[#19243D] dark:hover:text-white transition-colors"
          >
            <Plus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            New Booking
          </Link>
          <Link
            href="/dashboard/payments"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-xs font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
          >
            <CreditCard className="h-3.5 w-3.5" />
            Record Payment
          </Link>
        </div>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {showQuickStart && (
        <Card className="border-blue-200/90 bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/50 dark:border-blue-500/30 dark:from-blue-950/30 dark:via-[#0B1222] dark:to-indigo-950/20">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                  <Sparkles className="h-4 w-4" />
                </span>
                <CardTitle className="text-base">Quick Start (3 Steps)</CardTitle>
              </div>
              <Badge variant="brand">Get started in minutes</Badge>
            </div>
            <CardDescription>
              Follow these 3 quick steps to start taking bookings and recording payments.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {quickStartSteps.map((item) => (
              <Link
                key={item.step}
                href={item.href}
                className="group flex flex-col justify-between gap-3 rounded-xl border border-slate-200/90 bg-white/90 p-4 hover:border-blue-300 hover:shadow-sm dark:border-slate-800 dark:bg-[#0E1629]/90 dark:hover:border-blue-500/50 transition-all"
              >
                <div className="space-y-1.5">
                  <span className="inline-flex h-6 items-center rounded-md bg-blue-50 px-2 text-[11px] font-semibold text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                    Step {item.step}
                  </span>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-300 transition-colors">
                    {item.title}
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400">
                  {item.cta}
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </span>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Live KPI Cards — Explicitly Distinguishing Revenue Recorded vs. Money Collected */}
      <section aria-label="Live business analytics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {/* 1. Total Customers */}
          <Card className="hover:border-slate-300 dark:hover:border-slate-600/80 transition-all">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Customers
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {analytics.totalCustomers}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34]">
                  <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </span>
              </div>
              <Link
                href="/dashboard/customers"
                className="inline-flex items-center gap-1 text-xs text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Manage directory
                <ArrowUpRight className="h-3 w-3" />
              </Link>
            </CardContent>
          </Card>

          {/* 2. Today's Bookings */}
          <Card className="hover:border-slate-300 dark:hover:border-slate-600/80 transition-all">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Today&apos;s Bookings
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {analytics.todaysBookingsCount}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34]">
                  <CalendarCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {pending + confirmed} upcoming · {inProgress} active · {completed} done
                {cancelled > 0 ? ` · ${cancelled} cancelled` : ""}
              </p>
            </CardContent>
          </Card>

          {/* 3. Today's Revenue Recorded (Billed) */}
          <Card className="hover:border-slate-300 dark:hover:border-slate-600/80 transition-all">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      Today&apos;s Revenue Recorded
                    </p>
                  </div>
                  <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(analytics.todaysRevenueRecorded, currency)}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34]">
                  <CurrencyIcon currency={currency} className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Total value billed on today&apos;s bookings
              </p>
            </CardContent>
          </Card>

          {/* 4. Money Actually Collected Today */}
          <Card className="hover:border-slate-300 dark:hover:border-slate-600/80 transition-all">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Money Collected Today
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(analytics.todaysMoneyCollected, currency)}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34]">
                  <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Actual cash, UPI &amp; card payments received today
              </p>
            </CardContent>
          </Card>

          {/* 5. Outstanding Balances */}
          <Card className="hover:border-slate-300 dark:hover:border-slate-600/80 transition-all">
            <CardContent className="p-5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Outstanding Balances
                  </p>
                  <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {formatCurrency(analytics.outstandingBalanceTotal, currency)}
                  </p>
                </div>
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 dark:border-slate-700/70 dark:bg-[#141D34]">
                  <ClockAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Across {analytics.outstandingBookingsCount} unpaid/partial booking(s)
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Revenue vs. Collected Summary + Recent Activity + Tenant Details */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Latest bookings and payments recorded in {activeBusiness.name}.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/reports"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300 shrink-0"
            >
              Full reports
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>

          {analytics.recentActivity.length === 0 ? (
            <CardContent>
              <EmptyState
                icon={<CalendarCheck className="h-6 w-6" />}
                title="No activity recorded yet"
                description="Add customers, configure services, and create bookings to populate live operational activity."
                action={
                  <div className="flex flex-wrap justify-center gap-2.5">
                    <Link
                      href="/dashboard/customers"
                      className="inline-flex h-9 items-center rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 transition-colors"
                    >
                      Add Customer
                    </Link>
                    <Link
                      href="/dashboard/services"
                      className="inline-flex h-9 items-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-xs font-medium text-white"
                    >
                      Add Service
                    </Link>
                  </div>
                }
              />
            </CardContent>
          ) : (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {analytics.recentActivity.map((entry) => (
                <Link
                  key={entry.id}
                  href={entry.href}
                  className="flex flex-col gap-2 px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {entry.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {entry.subtitle}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(entry.amount, currency)}
                    </span>
                    <Badge variant={entry.tone} className="capitalize">
                      {entry.statusLabel}
                    </Badge>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </Card>

        {/* Shop Summary */}
        <Card>
          <CardHeader>
            <CardTitle>Shop Summary</CardTitle>
            <CardDescription>
              All-time revenue, collections, and shop contact details.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 dark:border-slate-800 dark:bg-[#0A1120]/90 p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">All-Time Revenue Recorded</span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                  {formatCurrency(analytics.totalRevenueRecordedAllTime, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-600 dark:text-slate-400">All-Time Money Collected</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {formatCurrency(analytics.totalMoneyCollectedAllTime, currency)}
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-2">
                <span className="text-slate-600 dark:text-slate-400">Total Unsettled Balance</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                  {formatCurrency(analytics.outstandingBalanceTotal, currency)}
                </span>
              </div>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800/70 pb-2">
                <dt className="text-slate-500 dark:text-slate-400">Role</dt>
                <dd className="capitalize font-medium text-blue-700 dark:text-blue-300">
                  {activeRole}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-slate-500 dark:text-slate-400">Shop Phone</dt>
                <dd className="font-mono text-slate-800 dark:text-slate-200">
                  {activeBusiness.phone}
                </dd>
              </div>
            </dl>

            <Link
              href="/dashboard/settings"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-[#19243D] dark:hover:text-white transition-colors"
            >
              <Settings className="h-3.5 w-3.5" />
              Shop Settings
            </Link>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

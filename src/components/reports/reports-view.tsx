"use client";

import { useState } from "react";
import Link from "next/link";
import { BarChart3, Download, History, MessageSquare, Sparkles } from "lucide-react";
import { formatCurrency, getTodayIsoInTimezone } from "@/lib/format";
import {
  buildSalesReportCsv,
  getSalesReportFilename,
} from "@/lib/reports/sales-export";
import type { PaymentMethod } from "@/types/database";
import type {
  BookingWithDetails,
  DashboardAnalytics,
  WorkspaceContext,
} from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";

const PAYMENT_METHODS: { key: PaymentMethod; label: string }[] = [
  { key: "cash", label: "Cash" },
  { key: "upi", label: "UPI" },
  { key: "card", label: "Card" },
  { key: "other", label: "Other" },
];

export function ReportsView({
  workspace,
  analytics,
  bookings = [],
  migrationPending,
}: {
  workspace: WorkspaceContext;
  analytics: DashboardAnalytics;
  bookings?: BookingWithDetails[];
  migrationPending: boolean;
}) {
  const currency = workspace.activeBusiness.currency;
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);

  const handleDownloadSalesReport = () => {
    const todayIso = getTodayIsoInTimezone(workspace.activeBusiness.timezone);
    const csv = buildSalesReportCsv({
      businessName: workspace.activeBusiness.name,
      categoryName: workspace.activeBusiness.category?.name ?? null,
      currency,
      timezone: workspace.activeBusiness.timezone,
      todayIso,
      analytics,
      bookings,
    });
    const filename = getSalesReportFilename(
      workspace.activeBusiness.slug || workspace.activeBusiness.name,
      todayIso
    );

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloadNotice(`Downloaded ${filename}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Reports &amp; Financial Summary
            </h2>
            <Badge variant="brand">Live Ledger</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Clear breakdown between revenue recorded on bookings and cash/digital
            payments collected.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={handleDownloadSalesReport}
            disabled={migrationPending}
            leftIcon={<Download className="h-3.5 w-3.5" />}
          >
            Download Sales Report
          </Button>
          <Link
            href="/dashboard/reports/history"
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
          >
            <History className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            WhatsApp History
          </Link>
          <Link
            href="/dashboard/settings/whatsapp"
            className="inline-flex h-9 w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            WhatsApp Settings
          </Link>
        </div>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {downloadNotice && (
        <Alert variant="success" title="Sales report exported">
          {downloadNotice}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Today&apos;s Revenue Recorded
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(analytics.todaysRevenueRecorded, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Today&apos;s Money Collected
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {formatCurrency(analytics.todaysMoneyCollected, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              All-Time Revenue Recorded
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(analytics.totalRevenueRecordedAllTime, currency)}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Outstanding Receivables
            </p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {formatCurrency(analytics.outstandingBalanceTotal, currency)}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Collections by Payment Method */}
        <Card>
          <CardHeader>
            <CardTitle>Collections by Payment Method</CardTitle>
            <CardDescription>
              Actual money collected across Cash, UPI, Card, and Other.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {PAYMENT_METHODS.map((method) => {
              const amount = analytics.paymentMethodBreakdown[method.key] ?? 0;
              const pct =
                analytics.totalMoneyCollectedAllTime > 0
                  ? Math.round(
                      (amount / analytics.totalMoneyCollectedAllTime) * 100
                    )
                  : 0;

              return (
                <div key={method.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {method.label}
                    </span>
                    <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      {formatCurrency(amount, currency)} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800/90 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-500 dark:to-indigo-500 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Top Services */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Top Services by Revenue Recorded
            </CardTitle>
            <CardDescription>
              Active bookings aggregated per service package.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {analytics.topServices.length === 0 ? (
              <EmptyState
                icon={<BarChart3 className="h-6 w-6" />}
                title="No service revenue yet"
                description="Create bookings for your services to generate live service performance analytics."
              />
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
                {analytics.topServices.map((svc) => (
                  <div
                    key={svc.serviceName}
                    className="flex items-center justify-between py-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        {svc.serviceName}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {svc.bookingCount} booking(s)
                      </p>
                    </div>
                    <p className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(svc.revenueRecorded, currency)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

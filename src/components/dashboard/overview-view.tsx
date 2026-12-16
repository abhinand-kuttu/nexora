import Link from "next/link";
import {
  ArrowUpRight,
  Car,
  CheckCircle2,
  FlaskConical,
  MessageSquare,
  Plus,
  Settings,
  ShieldCheck,
} from "lucide-react";
import {
  DEMO_WASH_QUEUE,
  OVERVIEW_DEMO_METRICS,
} from "@/lib/constants/demo-data";
import type { DemoActivityItem, WorkspaceContext } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { KpiCard } from "./kpi-card";

function statusBadge(status: DemoActivityItem["status"]) {
  switch (status) {
    case "completed":
      return <Badge variant="success">Completed</Badge>;
    case "in_progress":
      return <Badge variant="brand">In Progress</Badge>;
    case "pending_payment":
      return <Badge variant="warning">Pending Payment</Badge>;
    case "scheduled":
      return <Badge variant="default">Scheduled</Badge>;
  }
}

export function OverviewView({ workspace }: { workspace: WorkspaceContext }) {
  const { activeBusiness, activeRole, notificationPreferences } = workspace;

  return (
    <div className="space-y-6">
      {/* Workspace Hero Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-tight text-white">
              {activeBusiness.name}
            </h2>
            <Badge variant="brand">
              <Car className="h-3 w-3" />
              {activeBusiness.category?.name ?? "Car Wash"}
            </Badge>
            <Badge variant="success">Active Tenant</Badge>
          </div>
          <p className="text-sm text-slate-400">
            Welcome back,{" "}
            <span className="text-slate-200 font-medium">
              {workspace.profile.full_name || activeBusiness.owner_name}
            </span>
            . Viewing workspace{" "}
            <code className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-xs text-blue-300">
              {activeBusiness.id}
            </code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/onboarding"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#121A2D] px-3.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:bg-[#19243D] transition-colors"
          >
            <Plus className="h-3.5 w-3.5 text-blue-400" />
            New Business
          </Link>
          <Link
            href="/dashboard/settings"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 text-xs font-medium text-white shadow-md shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
          >
            <Settings className="h-3.5 w-3.5" />
            Workspace Settings
          </Link>
        </div>
      </div>

      {/* Explicit Phase 1 Demo Data Banner */}
      <Alert variant="info" title="Phase 1 Foundation — Preview Metrics Use Demo Data">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span>
            Authentication, business registration, multi-tenant RLS, and settings
            are live on Supabase. Operational KPI figures below use clearly
            marked Car Wash demo data until Phase 2 modules ship.
          </span>
          <Badge variant="demo" className="shrink-0 w-fit">
            <FlaskConical className="h-3 w-3" />
            Demo Data Mode
          </Badge>
        </div>
      </Alert>

      {/* 4 Summary KPI Cards */}
      <section aria-label="Key business metrics">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {OVERVIEW_DEMO_METRICS.map((metric) => (
            <KpiCard key={metric.id} metric={metric} />
          ))}
        </div>
      </section>

      {/* Operational Demo Queue + Live Tenant Summary */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <CardTitle>Today&apos;s Wash Queue</CardTitle>
                <Badge variant="demo">Demo Preview</Badge>
              </div>
              <CardDescription>
                Sample Car Wash bay schedule previewing Phase 2 Bookings &amp;
                Payments integration.
              </CardDescription>
            </div>
            <Link
              href="/dashboard/bookings"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 shrink-0"
            >
              Bookings module
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>

          <div className="divide-y divide-slate-800/80">
            {DEMO_WASH_QUEUE.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-800/25 transition-colors"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11px] text-slate-400">
                      {item.id}
                    </span>
                    <span className="text-sm font-medium text-slate-100">
                      {item.customer}
                    </span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs text-slate-400">{item.bay}</span>
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    {item.vehicle} —{" "}
                    <span className="text-slate-300">{item.service}</span>
                  </p>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <div className="text-left sm:text-right">
                    <p className="text-sm font-semibold text-white tabular-nums">
                      {item.amount}
                    </p>
                    <p className="text-[11px] text-slate-500 tabular-nums">
                      {item.time}
                    </p>
                  </div>
                  {statusBadge(item.status)}
                </div>
              </div>
            ))}
          </div>
        </Card>

        {/* Live Authenticated Tenant Metadata Card */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Tenant Architecture</CardTitle>
              <Badge variant="success">
                <ShieldCheck className="h-3 w-3" />
                RLS Active
              </Badge>
            </div>
            <CardDescription>
              Verified multi-tenant profile stored in Supabase PostgreSQL.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-800/70 pb-2.5">
                <dt className="text-slate-400">Business ID</dt>
                <dd className="font-mono text-right text-slate-200 break-all">
                  {activeBusiness.id}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800/70 pb-2.5">
                <dt className="text-slate-400">Category</dt>
                <dd className="font-medium text-slate-100">
                  {activeBusiness.category?.name ?? "Car Wash"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800/70 pb-2.5">
                <dt className="text-slate-400">Access Role</dt>
                <dd className="capitalize font-medium text-blue-300">
                  {activeRole}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800/70 pb-2.5">
                <dt className="text-slate-400">Contact Email</dt>
                <dd className="text-slate-200 truncate">{activeBusiness.email}</dd>
              </div>
              <div className="flex items-center justify-between gap-3 border-b border-slate-800/70 pb-2.5">
                <dt className="text-slate-400">Phone</dt>
                <dd className="font-mono text-slate-200">
                  {activeBusiness.phone}
                </dd>
              </div>
              <div className="flex items-start justify-between gap-3">
                <dt className="text-slate-400 shrink-0">Address</dt>
                <dd className="text-right text-slate-200">
                  {activeBusiness.address}
                </dd>
              </div>
            </dl>

            <div className="rounded-xl border border-slate-800 bg-[#0A1120]/90 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-200">
                  <MessageSquare className="h-3.5 w-3.5 text-indigo-400" />
                  WhatsApp Daily Report
                </span>
                <Badge variant="default">
                  {notificationPreferences?.whatsapp_daily_report_enabled
                    ? "Queued (Phase 2)"
                    : "Not Enabled"}
                </Badge>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Schedule &amp; recipient preferences are stored per business_id.
                Configure delivery rules in{" "}
                <Link
                  href="/dashboard/settings/notifications"
                  className="text-blue-400 hover:text-blue-300 underline underline-offset-2"
                >
                  Notification Preferences
                </Link>
                .
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs text-emerald-400 pt-1">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Phase 1 foundation verified &amp; tenant isolated</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

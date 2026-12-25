"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  History,
  MessageSquare,
  RefreshCw,
  Search,
  Settings,
  XCircle,
} from "lucide-react";
import { retryWhatsAppReportLogAction } from "@/lib/actions/whatsapp";
import { formatDateTimeInTimezone, formatShortDate } from "@/lib/format";
import type {
  BusinessMemberRole,
  WhatsAppReportLogRow,
  WhatsAppReportLogStatus,
  WhatsAppReportTriggerType,
} from "@/types/database";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

function logStatusBadge(status: WhatsAppReportLogStatus) {
  switch (status) {
    case "sent":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          Sent
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="danger">
          <XCircle className="h-3 w-3" />
          Failed
        </Badge>
      );
    default:
      return (
        <Badge variant="warning">
          <Clock className="h-3 w-3" />
          Pending
        </Badge>
      );
  }
}

function triggerBadge(type: WhatsAppReportTriggerType) {
  switch (type) {
    case "scheduled":
      return <Badge variant="brand">Scheduled</Badge>;
    case "retry":
      return <Badge variant="demo">Retry</Badge>;
    default:
      return <Badge variant="default">Test</Badge>;
  }
}

export function ReportHistoryView({
  logs,
  role,
  migrationPending,
}: {
  logs: WhatsAppReportLogRow[];
  role: BusinessMemberRole;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const canRetry = role === "owner" || role === "admin";
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const counts = useMemo(() => {
    let sent = 0;
    let failed = 0;
    let pending = 0;
    for (const log of logs) {
      if (log.status === "sent") sent += 1;
      else if (log.status === "failed") failed += 1;
      else pending += 1;
    }
    return { total: logs.length, sent, failed, pending };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (statusFilter !== "all" && log.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        log.report_date,
        log.recipient_number,
        log.timezone,
        log.error_message ?? "",
        log.error_code ?? "",
        log.provider_message_id ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [logs, search, statusFilter]);

  const handleRetry = (logId: string) => {
    setFeedback(null);
    setRetryingId(logId);
    startTransition(async () => {
      const res = await retryWhatsAppReportLogAction(logId);
      setRetryingId(null);
      if (!res.success) {
        setFeedback({
          type: "error",
          text: res.error ?? "Retry failed.",
        });
      } else {
        setFeedback({
          type: "success",
          text: res.message ?? "Report delivered successfully.",
        });
      }
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <Link
            href="/dashboard/reports"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Reports
          </Link>
          <div className="flex items-center gap-2.5 pt-1">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              WhatsApp Report History
            </h2>
            <Badge variant="brand">{counts.total} deliveries</Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Audit daily WhatsApp deliveries, failure reasons, and retry eligible
            failures.
          </p>
        </div>

        <Link
          href="/dashboard/settings/whatsapp"
          className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
        >
          <Settings className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          WhatsApp Settings
        </Link>
      </div>

      {migrationPending && (
        <Alert variant="warning" title="Phase 3 migration pending">
          Apply{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            supabase/migrations/20261216220000_phase3_whatsapp_reports.sql
          </code>{" "}
          in Supabase to enable WhatsApp delivery history logging.
        </Alert>
      )}

      {feedback && (
        <Alert
          variant={feedback.type}
          title={
            feedback.type === "success"
              ? "Delivery succeeded"
              : "Retry delivery failed"
          }
        >
          {feedback.text}
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total Logged Reports
            </p>
            <p className="mt-1 text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
              {counts.total}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Delivered (Sent)
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {counts.sent}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Failed Deliveries
            </p>
            <p className="mt-1 text-2xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
              {counts.failed}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              In Progress / Pending
            </p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {counts.pending}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by recipient, date, or error message..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by delivery status"
          className="h-10 rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
        >
          <option value="all">All Statuses</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
          <option value="pending">Pending</option>
        </select>
      </div>

      {filteredLogs.length === 0 ? (
        <EmptyState
          icon={<History className="h-7 w-7" />}
          title={
            logs.length === 0
              ? "No WhatsApp reports logged yet"
              : "No matching report logs"
          }
          description={
            logs.length === 0
              ? "Enable daily WhatsApp reports or send a test report from Settings to see delivery tracking here."
              : "Try adjusting your search query or status filter."
          }
          action={
            logs.length === 0 ? (
              <Link
                href="/dashboard/settings/whatsapp"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50"
              >
                <MessageSquare className="h-4 w-4" />
                Configure WhatsApp Reports
              </Link>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Report Date</th>
                  <th className="px-5 py-3.5">Recipient</th>
                  <th className="px-5 py-3.5">Delivery Time</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Failure Reason / Provider Ref</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {filteredLogs.map((log) => {
                  const retryEligible =
                    canRetry &&
                    log.status === "failed" &&
                    log.attempt_count < log.max_attempts;
                  const isThisRetrying = isPending && retryingId === log.id;

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/25 transition-colors"
                    >
                      <td className="px-5 py-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-slate-900 dark:text-white">
                            {log.report_period_start &&
                            log.report_period_start !== log.report_date
                              ? `${formatShortDate(log.report_period_start)} – ${formatShortDate(log.report_date)}`
                              : formatShortDate(log.report_date)}
                          </span>
                          {triggerBadge(log.trigger_type)}
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500">
                          Attempt {log.attempt_count} of {log.max_attempts}
                        </p>
                      </td>

                      <td className="px-5 py-4 font-mono text-xs text-slate-700 dark:text-slate-200 whitespace-nowrap">
                        {log.recipient_number}
                      </td>

                      <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <span className="block font-medium text-slate-900 dark:text-slate-100">
                          {log.delivery_time} ({log.timezone})
                        </span>
                        <span className="text-[11px] text-slate-500">
                          {log.sent_at
                            ? `Sent ${formatDateTimeInTimezone(log.sent_at, log.timezone)}`
                            : `Logged ${formatDateTimeInTimezone(log.created_at, log.timezone)}`}
                        </span>
                      </td>

                      <td className="px-5 py-4 whitespace-nowrap">
                        {logStatusBadge(log.status)}
                      </td>

                      <td className="px-5 py-4 text-xs max-w-sm">
                        {log.status === "failed" ? (
                          <div className="space-y-0.5 text-rose-600 dark:text-rose-300">
                            {log.error_code && (
                              <span className="font-mono text-[11px] text-rose-700 dark:text-rose-400 block">
                                [{log.error_code}]
                              </span>
                            )}
                            <span className="leading-relaxed">
                              {log.error_message || "Delivery failed."}
                            </span>
                          </div>
                        ) : log.provider_message_id ? (
                          <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 break-all">
                            {log.provider_message_id}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">—</span>
                        )}
                      </td>

                      <td className="px-5 py-4 text-right whitespace-nowrap">
                        {retryEligible ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => handleRetry(log.id)}
                            isLoading={isThisRetrying}
                            loadingText="Retrying..."
                            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                          >
                            Retry
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400 dark:text-slate-500">
                            {log.status === "failed" &&
                            log.attempt_count >= log.max_attempts
                              ? "Max attempts"
                              : "—"}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Inbox,
  LifeBuoy,
  Mail,
  Phone,
  Search,
  Settings2,
  ShieldCheck,
  X,
} from "lucide-react";
import { adminUpdateSupportRequestAction } from "@/lib/actions/support";
import { formatDateTimeInTimezone } from "@/lib/format";
import type {
  SupportRequestRow,
  SupportRequestStatus,
  SupportTopic,
} from "@/types/database";
import type { ActionResult, AdminOperationsConsoleData } from "@/types/nexora";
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
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { AdminNav } from "./admin-nav";

function supportStatusBadge(status: SupportRequestStatus) {
  const map: Record<
    SupportRequestStatus,
    { variant: BadgeVariant; label: string }
  > = {
    open: { variant: "warning", label: "Open" },
    in_progress: { variant: "brand", label: "In Progress" },
    resolved: { variant: "success", label: "Resolved" },
    closed: { variant: "default", label: "Closed" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function supportTopicBadge(topic: SupportTopic) {
  const map: Record<SupportTopic, { variant: BadgeVariant; label: string }> = {
    general: { variant: "default", label: "General" },
    onboarding: { variant: "brand", label: "Onboarding" },
    billing: { variant: "warning", label: "Billing" },
    whatsapp: { variant: "success", label: "WhatsApp" },
    technical: { variant: "demo", label: "Technical" },
  };
  const cfg = map[topic];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

const STATUS_OPTIONS: { value: SupportRequestStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

const STATUS_FILTER_OPTIONS: { value: "all" | SupportRequestStatus; label: string }[] = [
  { value: "all", label: "All Statuses" },
  ...STATUS_OPTIONS,
];

const TOPIC_FILTER_OPTIONS: { value: "all" | SupportTopic; label: string }[] = [
  { value: "all", label: "All Topics" },
  { value: "general", label: "General" },
  { value: "onboarding", label: "Onboarding" },
  { value: "billing", label: "Billing" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "technical", label: "Technical" },
];

function ManageTicketForm({
  ticket,
  migrationPending,
  onClose,
  onUpdated,
}: {
  ticket: SupportRequestRow;
  migrationPending: boolean;
  onClose: () => void;
  onUpdated: () => void;
}) {
  const [status, setStatus] = useState<SupportRequestStatus>(ticket.status);
  const [adminNotes, setAdminNotes] = useState<string>(ticket.admin_notes ?? "");

  const [updateState, updateFormAction, isUpdating] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await adminUpdateSupportRequestAction(prev, formData);
      if (res.success) {
        onUpdated();
      }
      return res;
    },
    null
  );

  return (
    <form action={updateFormAction} className="space-y-4">
      <input type="hidden" name="requestId" value={ticket.id} />

      {updateState?.error && (
        <Alert variant="error" title="Update Failed">
          {updateState.error}
        </Alert>
      )}
      {updateState?.success && (
        <Alert variant="success" title="Ticket Updated">
          {updateState.message}
        </Alert>
      )}

      {/* Ticket Summary */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2.5 dark:border-slate-800 dark:bg-[#090F1D]/80">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="font-semibold text-sm text-slate-900 dark:text-white">
            {ticket.subject}
          </div>
          <div className="flex items-center gap-1.5">
            {supportTopicBadge(ticket.topic)}
            {supportStatusBadge(ticket.status)}
          </div>
        </div>

        <div className="grid gap-1.5 text-slate-600 dark:text-slate-300 sm:grid-cols-2">
          <div>
            <span className="text-slate-500 dark:text-slate-400">Requester:</span>{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {ticket.name}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Business:</span>{" "}
            <strong className="text-slate-900 dark:text-slate-100">
              {ticket.business_name || "—"}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Email:</span>{" "}
            <span className="font-mono">{ticket.email}</span>
          </div>
          <div>
            <span className="text-slate-500 dark:text-slate-400">Phone:</span>{" "}
            <span className="font-mono">{ticket.phone || "—"}</span>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
            Message
          </p>
          <p className="whitespace-pre-wrap leading-relaxed text-slate-700 dark:text-slate-200">
            {ticket.message}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-2 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            Submitted: {formatDateTimeInTimezone(ticket.created_at, "Asia/Kolkata")}
          </span>
          {ticket.resolved_at && (
            <span>
              Resolved: {formatDateTimeInTimezone(ticket.resolved_at, "Asia/Kolkata")}
            </span>
          )}
        </div>
      </div>

      <Select
        name="status"
        required
        label="Ticket Status"
        value={status}
        onChange={(e) => setStatus(e.target.value as SupportRequestStatus)}
        disabled={migrationPending}
        error={updateState?.fieldErrors?.status?.[0]}
        options={STATUS_OPTIONS}
      />

      <Textarea
        name="adminNotes"
        rows={4}
        label="Admin Resolution Notes"
        placeholder="Document internal triage steps, customer reply summary, or resolution details..."
        value={adminNotes}
        onChange={(e) => setAdminNotes(e.target.value)}
        disabled={migrationPending}
        error={updateState?.fieldErrors?.adminNotes?.[0]}
        hint="Up to 2,000 characters."
      />

      <div className="flex items-center justify-end gap-2.5 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isUpdating}
        >
          Close
        </Button>
        <Button
          type="submit"
          isLoading={isUpdating}
          loadingText="Saving..."
          disabled={migrationPending || isUpdating}
        >
          Save Ticket Update
        </Button>
      </div>
    </form>
  );
}

export function AdminSupportView({
  data,
}: {
  data: AdminOperationsConsoleData;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | SupportRequestStatus>("all");
  const [topicFilter, setTopicFilter] = useState<"all" | SupportTopic>("all");
  const [selectedTicket, setSelectedTicket] = useState<SupportRequestRow | null>(null);

  const kpis = useMemo(() => {
    let open = 0;
    let inProgress = 0;
    let resolved = 0;
    let closed = 0;

    for (const req of data.supportRequests) {
      if (req.status === "open") open += 1;
      else if (req.status === "in_progress") inProgress += 1;
      else if (req.status === "resolved") resolved += 1;
      else if (req.status === "closed") closed += 1;
    }

    return { open, inProgress, resolved, closed };
  }, [data.supportRequests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.supportRequests.filter((req) => {
      if (statusFilter !== "all" && req.status !== statusFilter) return false;
      if (topicFilter !== "all" && req.topic !== topicFilter) return false;
      if (!q) return true;
      return (
        req.subject.toLowerCase().includes(q) ||
        req.message.toLowerCase().includes(q) ||
        req.name.toLowerCase().includes(q) ||
        req.email.toLowerCase().includes(q) ||
        req.phone.toLowerCase().includes(q) ||
        req.business_name.toLowerCase().includes(q)
      );
    });
  }, [data.supportRequests, search, statusFilter, topicFilter]);

  return (
    <div className="space-y-6 min-w-0">
      <AdminNav />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Customer Support Inbox
            </h1>
            <Badge variant="brand">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Platform Admin
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Triage incoming onboarding, billing, WhatsApp, and technical support
            tickets submitted across Nexora workspaces and public pages.
          </p>
        </div>
      </div>

      {data.migrationPending && (
        <Alert variant="warning" title="Phase 6 Database Migration Pending">
          Apply{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-950 dark:bg-slate-900/80 dark:text-amber-200">
            supabase/migrations/20261225170000_phase6_support_requests.sql
          </code>{" "}
          in Supabase before managing support requests.
        </Alert>
      )}

      {/* KPI Summary Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Open</span>
            <Inbox className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-300 tabular-nums">
            {kpis.open}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>In Progress</span>
            <Clock className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-blue-600 dark:text-blue-300 tabular-nums">
            {kpis.inProgress}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Resolved</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
            {kpis.resolved}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-[#0B1120] space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Closed</span>
            <LifeBuoy className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          </div>
          <p className="text-2xl font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
            {kpis.closed}
          </p>
        </div>
      </div>

      {/* Tickets Inbox Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <CardTitle>Support Requests</CardTitle>
              <CardDescription>
                Showing {filteredRequests.length} of{" "}
                {data.supportRequests.length} support request(s).
              </CardDescription>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 lg:w-[600px]">
              <Input
                type="search"
                aria-label="Search support tickets"
                placeholder="Search subject, requester, email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                leftIcon={<Search className="h-4 w-4" />}
                rightSlot={
                  search ? (
                    <button
                      type="button"
                      onClick={() => setSearch("")}
                      aria-label="Clear ticket search"
                      className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : undefined
                }
              />
              <Select
                aria-label="Filter by ticket status"
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as "all" | SupportRequestStatus)
                }
                options={STATUS_FILTER_OPTIONS}
              />
              <Select
                aria-label="Filter by ticket topic"
                value={topicFilter}
                onChange={(e) =>
                  setTopicFilter(e.target.value as "all" | SupportTopic)
                }
                options={TOPIC_FILTER_OPTIONS}
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {filteredRequests.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<LifeBuoy className="h-5 w-5" />}
                title={
                  data.supportRequests.length === 0
                    ? "No Support Requests Yet"
                    : "No Matching Support Tickets"
                }
                description={
                  data.supportRequests.length === 0
                    ? "Incoming requests from /support and workspace help forms will appear here."
                    : "Try clearing or adjusting your status, topic, or search filters."
                }
                action={
                  search || statusFilter !== "all" || topicFilter !== "all" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSearch("");
                        setStatusFilter("all");
                        setTopicFilter("all");
                      }}
                    >
                      Reset Filters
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
                    <th className="px-3.5 py-3 font-medium">Requester</th>
                    <th className="px-3.5 py-3 font-medium">Topic</th>
                    <th className="px-3.5 py-3 font-medium">
                      Subject &amp; Message
                    </th>
                    <th className="px-3.5 py-3 font-medium">Submitted</th>
                    <th className="px-3.5 py-3 font-medium">Status</th>
                    <th className="px-3.5 py-3 font-medium text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                  {filteredRequests.map((req) => (
                    <tr
                      key={req.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td className="px-3.5 py-3 align-top">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {req.name}
                        </div>
                        {req.business_name && (
                          <div className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                            {req.business_name}
                          </div>
                        )}
                        <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                          <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate max-w-[180px]">{req.email}</span>
                        </div>
                        {req.phone && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                            <Phone className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span className="font-mono">{req.phone}</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 align-top">
                        {supportTopicBadge(req.topic)}
                      </td>
                      <td className="px-3.5 py-3 align-top max-w-[300px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {req.subject}
                        </div>
                        <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                          {req.message}
                        </p>
                      </td>
                      <td className="px-3.5 py-3 align-top whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {formatDateTimeInTimezone(req.created_at, "Asia/Kolkata")}
                      </td>
                      <td className="px-3.5 py-3 align-top">
                        {supportStatusBadge(req.status)}
                      </td>
                      <td className="px-3.5 py-3 align-top text-right whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setSelectedTicket(req)}
                          disabled={data.migrationPending}
                        >
                          <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Manage Ticket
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

      {/* Manage Ticket Modal */}
      <Modal
        open={Boolean(selectedTicket)}
        onClose={() => setSelectedTicket(null)}
        title={
          selectedTicket
            ? `Manage Ticket — ${selectedTicket.name}`
            : "Manage Ticket"
        }
        description="Update ticket workflow status and record internal resolution notes."
        maxWidth="max-w-xl"
      >
        {selectedTicket && (
          <ManageTicketForm
            key={selectedTicket.id}
            ticket={selectedTicket}
            migrationPending={data.migrationPending}
            onClose={() => setSelectedTicket(null)}
            onUpdated={() => {
              router.refresh();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

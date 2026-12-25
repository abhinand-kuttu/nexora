"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Globe,
  History,
  MessageSquare,
  Phone,
  PlugZap,
  Save,
  Send,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import {
  saveWhatsAppSettingsAction,
  sendTestWhatsAppReportAction,
  sendWhatsAppSandboxPingAction,
  testWhatsAppConnectionAction,
} from "@/lib/actions/whatsapp";
import { TIMEZONE_OPTIONS, WEEKDAY_OPTIONS } from "@/lib/constants/options";
import { formatDateTimeInTimezone } from "@/lib/format";
import { formatDailyReportPreviewMessage } from "@/lib/whatsapp/report-format";
import type {
  BusinessMemberRole,
  WhatsAppDeliveryStatus,
  WhatsAppReportSettingsRow,
} from "@/types/database";
import type {
  ActionResult,
  BusinessWithCategory,
  DailyWhatsAppReportData,
  WhatsAppConnectionSummary,
  WhatsAppConnectionTestData,
} from "@/types/nexora";
import {
  WhatsAppConnectionCard,
  type WhatsAppQueryFeedback,
} from "@/components/settings/whatsapp-connection-card";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

function deliveryStatusBadge(status: WhatsAppDeliveryStatus) {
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
    case "pending":
      return <Badge variant="warning">Pending</Badge>;
    default:
      return <Badge variant="default">Not sent yet</Badge>;
  }
}

export function WhatsAppSettingsForm({
  business,
  settings,
  connection,
  previewReport,
  role,
  migrationPending,
  queryFeedback,
}: {
  business: BusinessWithCategory;
  settings: WhatsAppReportSettingsRow | null;
  connection: WhatsAppConnectionSummary;
  previewReport: DailyWhatsAppReportData;
  role: BusinessMemberRole;
  migrationPending: boolean;
  queryFeedback?: WhatsAppQueryFeedback;
}) {
  const router = useRouter();
  const canEdit = role === "owner" || role === "admin";

  const [overrideConnection, setOverrideConnection] =
    useState<WhatsAppConnectionSummary | null>(null);
  const activeConnection =
    overrideConnection && overrideConnection.businessId === connection.businessId
      ? overrideConnection
      : connection;

  const [enabled, setEnabled] = useState(settings?.enabled ?? false);
  const [recipientNumber, setRecipientNumber] = useState(
    settings?.recipient_number || business.phone || ""
  );
  const [deliveryDayOfWeek, setDeliveryDayOfWeek] = useState<number>(
    settings?.delivery_day_of_week ?? 0
  );
  const [deliveryTime, setDeliveryTime] = useState(
    settings?.delivery_time ?? "21:00"
  );
  const [timezone, setTimezone] = useState(
    settings?.timezone ?? "Asia/Kolkata"
  );
  const [consentGranted, setConsentGranted] = useState(
    settings?.consent_granted ?? false
  );

  const [saveState, saveAction, isSaving] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await saveWhatsAppSettingsAction(prev, formData);
      if (res.success) {
        router.refresh();
      }
      return res;
    },
    null
  );

  const [connectionResult, setConnectionResult] =
    useState<ActionResult<WhatsAppConnectionTestData> | null>(null);
  const [testSendResult, setTestSendResult] = useState<ActionResult<{
    logId: string;
    messageId?: string;
  }> | null>(null);
  const [sandboxPingResult, setSandboxPingResult] = useState<ActionResult<{
    logId: string;
    messageId?: string;
  }> | null>(null);

  const [isTestingConnection, startConnectionTest] = useTransition();
  const [isSendingTest, startTestSend] = useTransition();
  const [isSendingSandbox, startSandboxPing] = useTransition();

  const handleTestConnection = () => {
    setConnectionResult(null);
    startConnectionTest(async () => {
      const res = await testWhatsAppConnectionAction();
      setConnectionResult(res);
    });
  };

  const handleSendTestReport = () => {
    setTestSendResult(null);
    startTestSend(async () => {
      const res = await sendTestWhatsAppReportAction(recipientNumber);
      setTestSendResult(res);
      router.refresh();
    });
  };

  const handleSendSandboxPing = () => {
    setSandboxPingResult(null);
    startSandboxPing(async () => {
      const res = await sendWhatsAppSandboxPingAction(recipientNumber);
      setSandboxPingResult(res);
      router.refresh();
    });
  };

  const lastStatus: WhatsAppDeliveryStatus =
    settings?.last_delivery_status ?? "never";

  const diagnosticsDisabledReason = !canEdit
    ? "Only business owners or admins can run WhatsApp diagnostics."
    : activeConnection.integrationPaused
      ? "WhatsApp integration is currently paused. Live Meta API checks and test deliveries are disabled."
      : migrationPending
        ? "Apply the Phase 3 WhatsApp database migrations before running diagnostics."
        : activeConnection.status !== "connected"
          ? "Connect your business's WhatsApp Business Account and select a phone number above before running diagnostics."
          : null;

  return (
    <div className="space-y-6">
      {migrationPending && (
        <Alert
          variant="warning"
          title="Phase 3 database migration pending"
        >
          Run{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            supabase/migrations/20261216220000_phase3_whatsapp_reports.sql
          </code>
          ,{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            20261216220500_phase3_whatsapp_cron.sql
          </code>
          , and{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            20261224113000_phase3_multi_tenant_whatsapp_connections.sql
          </code>{" "}
          in Supabase before saving automated WhatsApp settings.
        </Alert>
      )}

      {!canEdit && (
        <Alert variant="warning" title="Read-only permissions">
          Only business owners or admins can configure automated weekly
          WhatsApp reports for <strong>{business.name}</strong>.
        </Alert>
      )}

      <WhatsAppConnectionCard
        key={connection.businessId}
        businessName={business.name}
        role={role}
        connection={activeConnection}
        migrationPending={migrationPending}
        timezone={timezone}
        queryFeedback={queryFeedback}
        onConnectionChange={(updated) => {
          setOverrideConnection(updated);
          if (updated.status === "disconnected") {
            setEnabled(false);
          }
        }}
      />

      <div className="grid gap-6 lg:grid-cols-5">
        <form action={saveAction} className="lg:col-span-3 space-y-6">
          <input type="hidden" name="businessId" value={business.id} />

          {saveState?.error && (
            <Alert variant="error" title="Could not save WhatsApp settings">
              {saveState.error}
            </Alert>
          )}
          {saveState?.success && saveState.message && (
            <Alert variant="success" title="WhatsApp settings updated">
              {saveState.message}
            </Alert>
          )}

          <Card>
            <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 dark:bg-emerald-500/15 dark:border-emerald-500/25 dark:text-emerald-400">
                  <MessageSquare className="h-4 w-4" />
                </span>
                <div>
                  <CardTitle>Weekly WhatsApp Owner Report</CardTitle>
                  <CardDescription>
                    Automated weekly 7-day summary delivered to the owner via Meta
                    WhatsApp Business Cloud API
                  </CardDescription>
                </div>
              </div>
              <Badge variant={enabled ? "success" : "default"}>
                {enabled ? "Automation Active" : "Paused"}
              </Badge>
            </CardHeader>

            <CardContent className="space-y-5">
              <label
                className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 transition-colors dark:border-slate-800/80 dark:bg-[#0B1222]/85 ${
                  !canEdit || migrationPending
                    ? "opacity-60 cursor-not-allowed"
                    : "hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
                }`}
              >
                <div className="space-y-0.5">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Enable Weekly WhatsApp Reports
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Automatically deliver once per week (7-day owner summary) via
                    Supabase Cron even when your laptop or browser is closed.
                  </p>
                  {activeConnection.integrationPaused ? (
                    <p className="pt-1 text-[11px] text-amber-700 dark:text-amber-300">
                      Automated delivery cannot be enabled while WhatsApp
                      integration is paused.
                    </p>
                  ) : activeConnection.status !== "connected" ? (
                    <p className="pt-1 text-[11px] text-blue-700 dark:text-blue-300">
                      Connect a WhatsApp Business Account above before enabling
                      automated delivery.
                    </p>
                  ) : null}
                </div>
                <input
                  type="checkbox"
                  name="enabled"
                  checked={enabled}
                  onChange={(e) => setEnabled(e.target.checked)}
                  disabled={!canEdit || migrationPending}
                  className="mt-1 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 focus:ring-blue-500/40 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-500 cursor-pointer"
                />
              </label>

              <Input
                label="Owner's WhatsApp Number (E.164 with country code)"
                name="recipientNumber"
                type="tel"
                value={recipientNumber}
                onChange={(e) => setRecipientNumber(e.target.value)}
                disabled={!canEdit || migrationPending}
                placeholder="+91 98765 43210"
                leftIcon={<Phone className="h-4 w-4" />}
                hint="Include country code (e.g. +91 for India, +1 for US). Validated before dispatch."
                error={saveState?.fieldErrors?.recipientNumber?.[0]}
              />

              <Select
                label="Weekly Delivery Day"
                name="deliveryDayOfWeek"
                value={String(deliveryDayOfWeek)}
                onChange={(e) => setDeliveryDayOfWeek(Number(e.target.value))}
                disabled={!canEdit || migrationPending}
                options={WEEKDAY_OPTIONS.map((day) => ({
                  value: String(day.value),
                  label: `Every ${day.label}`,
                }))}
                hint="Covers the 7-day period ending on the selected delivery day (defaults to Sunday)."
                error={saveState?.fieldErrors?.deliveryDayOfWeek?.[0]}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Input
                    label="Delivery Time (24-hour local time)"
                    name="deliveryTime"
                    type="time"
                    value={deliveryTime}
                    onChange={(e) => setDeliveryTime(e.target.value)}
                    disabled={!canEdit || migrationPending}
                    leftIcon={<Clock className="h-4 w-4" />}
                    hint="Defaults to 9:00 PM (21:00)."
                    error={saveState?.fieldErrors?.deliveryTime?.[0]}
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { value: "20:00", label: "8:00 PM" },
                      { value: "21:00", label: "9:00 PM" },
                      { value: "22:00", label: "10:00 PM" },
                    ].map((preset) => (
                      <button
                        key={preset.value}
                        type="button"
                        disabled={!canEdit || migrationPending}
                        onClick={() => setDeliveryTime(preset.value)}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                          deliveryTime === preset.value
                            ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500/60 dark:bg-blue-500/20 dark:text-blue-200"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0A1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <Select
                  label="Report Timezone"
                  name="timezone"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  disabled={!canEdit || migrationPending}
                  options={TIMEZONE_OPTIONS.map((tz) => ({
                    value: tz.value,
                    label: tz.label,
                  }))}
                  hint="DST shifts are adjusted automatically."
                  error={saveState?.fieldErrors?.timezone?.[0]}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-2 dark:border-slate-800 dark:bg-[#091020]">
                <label
                  className={`flex items-start gap-3 ${
                    !canEdit || migrationPending
                      ? "opacity-60 cursor-not-allowed"
                      : "cursor-pointer"
                  }`}
                >
                  <input
                    type="checkbox"
                    name="consentGranted"
                    checked={consentGranted}
                    onChange={(e) => setConsentGranted(e.target.checked)}
                    disabled={!canEdit || migrationPending}
                    className="mt-1 h-4 w-4 rounded border-slate-300 bg-white text-emerald-600 focus:ring-emerald-500/40 dark:border-slate-600 dark:bg-slate-900 dark:text-emerald-500 cursor-pointer"
                  />
                  <div className="space-y-1 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Explicit Owner Consent Required
                    </span>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
                      I authorize Nexora to send automated weekly owner business
                      summary messages to the WhatsApp number above via Meta&apos;s
                      official WhatsApp Business Cloud API.
                    </p>
                    {settings?.consent_granted && settings.consent_granted_at && (
                      <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                        Consent recorded:{" "}
                        {formatDateTimeInTimezone(
                          settings.consent_granted_at,
                          timezone
                        )}
                      </p>
                    )}
                  </div>
                </label>
                {saveState?.fieldErrors?.consentGranted?.[0] && (
                  <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                    {saveState.fieldErrors.consentGranted[0]}
                  </p>
                )}
              </div>
            </CardContent>

            <CardFooter className="flex-wrap gap-3">
              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span>Last Delivery:</span>
                {deliveryStatusBadge(lastStatus)}
                {settings?.last_delivery_at && (
                  <span className="font-mono text-[11px] text-slate-500">
                    {formatDateTimeInTimezone(
                      settings.last_delivery_at,
                      timezone
                    )}
                  </span>
                )}
              </div>

              <Button
                type="submit"
                disabled={!canEdit || migrationPending}
                isLoading={isSaving}
                loadingText="Saving..."
              >
                <Save className="h-4 w-4" />
                Save WhatsApp Settings
              </Button>
            </CardFooter>
          </Card>

          {settings?.last_delivery_status === "failed" && settings.last_error && (
            <Alert variant="error" title="Last delivery failed">
              {settings.last_error}
            </Alert>
          )}
        </form>

        {/* Connection Testing & Live Report Preview */}
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Meta Cloud API Diagnostics</CardTitle>
              <CardDescription>
                Verify provider connectivity and send a live test report
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeConnection.integrationPaused ? (
                <Alert variant="warning" title="Diagnostics paused">
                  Live Meta API checks, test reports, and sandbox pings are
                  disabled while WhatsApp integration is paused.
                </Alert>
              ) : activeConnection.status !== "connected" ? (
                <Alert variant="info" title="WhatsApp Business not connected">
                  Connect your business&apos;s WhatsApp Business Account above
                  before testing connectivity or sending test reports.
                </Alert>
              ) : null}

              {connectionResult && (
                <Alert
                  variant={connectionResult.success ? "success" : "error"}
                  title={
                    connectionResult.success
                      ? "WhatsApp Connection Verified"
                      : "Connection Check Failed"
                  }
                >
                  {connectionResult.success
                    ? connectionResult.message
                    : connectionResult.error}
                </Alert>
              )}

              {testSendResult && (
                <Alert
                  variant={testSendResult.success ? "success" : "error"}
                  title={
                    testSendResult.success
                      ? "Test Report Sent"
                      : "Test Report Delivery Failed"
                  }
                >
                  {testSendResult.success
                    ? testSendResult.message
                    : testSendResult.error}
                </Alert>
              )}

              {sandboxPingResult && (
                <Alert
                  variant={sandboxPingResult.success ? "success" : "error"}
                  title={
                    sandboxPingResult.success
                      ? "Sandbox Ping Sent"
                      : "Sandbox Ping Failed"
                  }
                >
                  {sandboxPingResult.success
                    ? sandboxPingResult.message
                    : sandboxPingResult.error}
                </Alert>
              )}

              <div className="grid gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleTestConnection}
                  disabled={Boolean(diagnosticsDisabledReason)}
                  isLoading={isTestingConnection}
                  loadingText="Checking Meta API..."
                  title={diagnosticsDisabledReason ?? undefined}
                >
                  <PlugZap className="h-4 w-4" />
                  Test WhatsApp Connection
                </Button>

                <Button
                  type="button"
                  variant="primary"
                  onClick={handleSendTestReport}
                  disabled={Boolean(diagnosticsDisabledReason)}
                  isLoading={isSendingTest}
                  loadingText="Dispatching test report..."
                  title={diagnosticsDisabledReason ?? undefined}
                >
                  <Send className="h-4 w-4" />
                  Send Test Report
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendSandboxPing}
                  disabled={Boolean(diagnosticsDisabledReason)}
                  isLoading={isSendingSandbox}
                  loadingText="Sending hello_world ping..."
                  title={diagnosticsDisabledReason ?? undefined}
                >
                  <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Send Sandbox Ping (hello_world)
                </Button>

                <Link
                  href="/dashboard/reports/history"
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
                >
                  <History className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  View Report History
                </Link>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <CardTitle>Weekly Report Preview (Mon–Sun)</CardTitle>
                  <CardDescription>
                    Calculated directly from collected payments &amp; bookings
                  </CardDescription>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <Globe className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                  {previewReport.timezone}
                </span>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-slate-50 p-3.5 font-mono text-[11px] leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#080E1A] dark:text-slate-300">
                {formatDailyReportPreviewMessage(previewReport)}
              </pre>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

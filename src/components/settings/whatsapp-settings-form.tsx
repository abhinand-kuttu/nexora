"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  MessageSquare,
  MessageSquareText,
  PlugZap,
  Save,
  Smartphone,
} from "lucide-react";
import { updateCustomerNotificationChannelAction } from "@/lib/actions/settings";
import {
  sendWhatsAppSandboxPingAction,
  testWhatsAppConnectionAction,
} from "@/lib/actions/whatsapp";
import type { SmsProviderStatus } from "@/lib/notifications/sms";
import type {
  BusinessMemberRole,
  CustomerNotificationChannel,
  NotificationPreferencesRow,
} from "@/types/database";
import type {
  ActionResult,
  BusinessWithCategory,
  WhatsAppConnectionSummary,
  WhatsAppConnectionTestData,
} from "@/types/nexora";
import { CustomerChannelSelector } from "@/components/settings/customer-channel-selector";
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

export function WhatsAppSettingsForm({
  business,
  connection,
  notificationPreferences,
  smsStatus,
  role,
  migrationPending,
  queryFeedback,
}: {
  business: BusinessWithCategory;
  connection: WhatsAppConnectionSummary;
  notificationPreferences: NotificationPreferencesRow | null;
  smsStatus: SmsProviderStatus;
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

  const [channel, setChannel] = useState<CustomerNotificationChannel>(
    notificationPreferences?.customer_notification_channel === "sms"
      ? "sms"
      : "whatsapp"
  );
  const [autoAlertEnabled, setAutoAlertEnabled] = useState<boolean>(
    notificationPreferences?.post_wash_alert_enabled ?? true
  );

  const [saveState, saveAction, isSaving] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await updateCustomerNotificationChannelAction(prev, formData);
      if (res.success) {
        router.refresh();
      }
      return res;
    },
    null
  );

  const [connectionResult, setConnectionResult] =
    useState<ActionResult<WhatsAppConnectionTestData> | null>(null);
  const [sandboxPingResult, setSandboxPingResult] = useState<ActionResult<{
    logId: string;
    messageId?: string;
  }> | null>(null);

  const [isTestingConnection, startConnectionTest] = useTransition();
  const [isSendingSandbox, startSandboxPing] = useTransition();

  const handleTestConnection = () => {
    setConnectionResult(null);
    startConnectionTest(async () => {
      const res = await testWhatsAppConnectionAction();
      setConnectionResult(res);
    });
  };

  const handleSendSandboxPing = () => {
    setSandboxPingResult(null);
    startSandboxPing(async () => {
      const res = await sendWhatsAppSandboxPingAction(business.phone || undefined);
      setSandboxPingResult(res);
      router.refresh();
    });
  };

  const diagnosticsDisabledReason = !canEdit
    ? "Only business owners or admins can run WhatsApp diagnostics."
    : activeConnection.integrationPaused
      ? "WhatsApp integration is currently paused. Live Meta API checks and sandbox pings are disabled."
      : migrationPending
        ? "Apply the WhatsApp database migrations before running diagnostics."
        : activeConnection.status !== "connected"
          ? "Connect your business's WhatsApp Business Account and select a phone number below before running diagnostics."
          : null;

  const smsAutoActive = smsStatus.liveEnabled && smsStatus.configured;

  return (
    <div className="space-y-6">
      {!canEdit && (
        <Alert variant="warning" title="Read-only permissions">
          Only business owners or admins can update WhatsApp &amp; SMS pickup
          alert settings for <strong>{business.name}</strong>.
        </Alert>
      )}

      {/* Card 1: Single-Channel Customer Pickup Alert Selector */}
      <form action={saveAction} className="space-y-4">
        <input type="hidden" name="businessId" value={business.id} />

        {saveState?.error && (
          <Alert variant="error" title="Could not save alert settings">
            {saveState.error}
          </Alert>
        )}
        {saveState?.success && saveState.message && (
          <Alert variant="success" title="Alert settings saved">
            {saveState.message}
          </Alert>
        )}

        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>Post-Wash Customer Alerts</CardTitle>
              <CardDescription>
                Choose one notification channel (WhatsApp or SMS) for wash-ready
                pickup alerts sent to customers when a booking is marked Done.
              </CardDescription>
            </div>
            <Badge variant={autoAlertEnabled ? "success" : "default"}>
              {autoAlertEnabled
                ? channel === "whatsapp"
                  ? "WhatsApp Alerts On"
                  : "SMS Alerts On"
                : "Alerts Paused"}
            </Badge>
          </CardHeader>

          <CardContent className="space-y-4">
            <CustomerChannelSelector
              value={channel}
              onChange={setChannel}
              autoAlertEnabled={autoAlertEnabled}
              onAutoAlertChange={setAutoAlertEnabled}
              businessName={business.name}
              disabled={!canEdit}
            />

            <Alert variant="info" title="Smart Hybrid Delivery">
              1-Tap Send (₹0) works right away when you finish a wash. Once
              automatic sending is connected/verified below, Nexora sends alerts
              automatically.
            </Alert>
          </CardContent>

          <CardFooter className="flex-wrap gap-3">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Active workspace channel:{" "}
              <strong className="text-slate-800 dark:text-slate-200">
                {channel === "whatsapp" ? "WhatsApp" : "SMS"}
              </strong>
            </span>

            <Button
              type="submit"
              disabled={!canEdit}
              isLoading={isSaving}
              loadingText="Saving..."
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Save Alert Settings
            </Button>
          </CardFooter>
        </Card>
      </form>

      {/* Section 2: Strictly Conditional on Selected Channel */}
      {channel === "whatsapp" ? (
        <div className="space-y-6">
          {migrationPending && (
            <Alert variant="warning" title="WhatsApp database migration pending">
              Run{" "}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
                supabase/migrations/20261224113000_phase3_multi_tenant_whatsapp_connections.sql
              </code>{" "}
              in Supabase before connecting your Meta WhatsApp Business Account.
            </Alert>
          )}

          <WhatsAppConnectionCard
            key={connection.businessId}
            businessName={business.name}
            role={role}
            connection={activeConnection}
            migrationPending={migrationPending}
            timezone={business.timezone}
            queryFeedback={queryFeedback}
            onConnectionChange={(updated) => setOverrideConnection(updated)}
          />

          <Card>
            <CardHeader>
              <CardTitle>Meta Cloud API Diagnostics</CardTitle>
              <CardDescription>
                Verify provider connectivity and test your connected WhatsApp
                Business number
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {activeConnection.integrationPaused ? (
                <Alert variant="warning" title="Diagnostics paused">
                  Live Meta API checks and sandbox pings are disabled while
                  WhatsApp integration is paused.
                </Alert>
              ) : activeConnection.status !== "connected" ? (
                <Alert variant="info" title="WhatsApp Business not connected">
                  Connect your business&apos;s WhatsApp Business Account above
                  before testing connectivity or sending a sandbox ping.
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

              <div className="flex flex-wrap gap-2.5">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleTestConnection}
                  disabled={Boolean(diagnosticsDisabledReason)}
                  isLoading={isTestingConnection}
                  loadingText="Checking Meta API..."
                  title={diagnosticsDisabledReason ?? undefined}
                >
                  <PlugZap className="h-4 w-4" aria-hidden="true" />
                  Test WhatsApp Connection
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
                  <MessageSquare
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  Send Sandbox Ping (hello_world)
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-700 dark:border-sky-500/25 dark:bg-sky-500/15 dark:text-sky-300">
                <MessageSquareText className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <CardTitle>SMS Pickup Alerts</CardTitle>
                <CardDescription>
                  Send wash-ready pickup SMS alerts to customers from{" "}
                  <strong className="text-slate-900 dark:text-slate-200">
                    {business.name}
                  </strong>
                  .
                </CardDescription>
              </div>
            </div>
            <Badge variant={smsAutoActive ? "success" : "brand"}>
              {smsAutoActive ? "Automatic SMS Active" : "1-Tap SMS Ready"}
            </Badge>
          </CardHeader>

          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                  <Smartphone className="h-4 w-4" aria-hidden="true" />
                  Instant 1-Tap SMS (₹0)
                </span>
                <Badge variant="success">
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  Active Now
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-emerald-900/90 dark:text-emerald-100/85">
                Active now via your device Messages app. Marking a booking Done
                shows a 1-tap <strong>Send SMS Alert</strong> button pre-filled
                with your customer&apos;s vehicle and balance details.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-2 dark:border-slate-800 dark:bg-[#0B1222]/85">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <MessageSquareText
                    className="h-4 w-4 text-blue-600 dark:text-sky-400"
                    aria-hidden="true"
                  />
                  Automatic Background SMS
                </span>
                <Badge variant={smsAutoActive ? "success" : "default"}>
                  {smsAutoActive ? "Active" : "Optional Upgrade"}
                </Badge>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {smsAutoActive
                  ? `Active${smsStatus.provider ? ` via ${smsStatus.provider.toUpperCase()}` : ""} — pickup alerts dispatch automatically in the background when a wash finishes.`
                  : "Optional upgrade — activates once your SMS gateway (MSG91/Fast2SMS) & TRAI DLT sender ID are configured."}
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

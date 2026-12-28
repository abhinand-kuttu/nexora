"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  Bell,
  Clock,
  Mail,
  MessageSquare,
  Phone,
  Save,
  Sparkles,
} from "lucide-react";
import { updateNotificationPreferencesAction } from "@/lib/actions/settings";
import { TIMEZONE_OPTIONS } from "@/lib/constants/options";
import type {
  BusinessMemberRole,
  NotificationPreferencesRow,
} from "@/types/database";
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
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

function CheckboxToggle({
  name,
  label,
  description,
  defaultChecked,
  disabled,
  onChangeChecked,
}: {
  name: string;
  label: string;
  description: string;
  defaultChecked: boolean;
  disabled: boolean;
  onChangeChecked?: (checked: boolean) => void;
}) {
  return (
    <label
      className={`flex items-start justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/80 p-4 transition-colors dark:border-slate-800/80 dark:bg-[#0B1222]/85 ${
        disabled
          ? "opacity-60 cursor-not-allowed"
          : "hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer"
      }`}
    >
      <div className="space-y-0.5">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {label}
        </p>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {description}
        </p>
      </div>
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        disabled={disabled}
        onChange={(e) => onChangeChecked?.(e.target.checked)}
        className="mt-1 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 focus:ring-blue-500/40 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-500 cursor-pointer"
      />
    </label>
  );
}

export function NotificationSettingsForm({
  business,
  preferences,
  role,
}: {
  business: BusinessWithCategory;
  preferences: NotificationPreferencesRow | null;
  role: BusinessMemberRole;
}) {
  const [state, action, isPending] = useActionState(
    updateNotificationPreferencesAction,
    null
  );

  const canEdit = role === "owner" || role === "admin";
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    preferences?.whatsapp_daily_report_enabled ?? false
  );
  const [reportTime, setReportTime] = useState(
    preferences?.whatsapp_report_time ?? "20:00"
  );

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="businessId" value={business.id} />

      {!canEdit && (
        <Alert variant="warning" title="Read-only permissions">
          Only business owners or admins can update notification settings for{" "}
          <strong>{business.name}</strong>.
        </Alert>
      )}

      {state?.error && (
        <Alert variant="error" title="Could not save preferences">
          {state.error}
        </Alert>
      )}
      {state?.success && state.message && (
        <Alert variant="success" title="Notification preferences saved">
          {state.message}
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Standard Email Preferences */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  Email Notifications
                </CardTitle>
                <CardDescription>
                  Workspace alert preferences stored per business ID.
                </CardDescription>
              </div>
              <Badge variant="brand">Tenant Scoped</Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            <CheckboxToggle
              name="emailBookingAlerts"
              label="Booking Activity Alerts"
              description="Notify owners when new Car Wash reservations are created or modified."
              defaultChecked={preferences?.email_booking_alerts ?? true}
              disabled={!canEdit}
            />
            <CheckboxToggle
              name="emailPaymentAlerts"
              label="Payment & Invoice Alerts"
              description="Receive confirmation alerts for settled payments and overdue fleet tabs."
              defaultChecked={preferences?.email_payment_alerts ?? true}
              disabled={!canEdit}
            />
            <CheckboxToggle
              name="emailDailySummary"
              label="End-of-Day Email Digest"
              description="Send a daily closing revenue and bay utilization email summary."
              defaultChecked={preferences?.email_daily_summary ?? false}
              disabled={!canEdit}
            />
          </CardContent>
        </Card>

        {/* Future WhatsApp Daily Reports Structure */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  WhatsApp Daily Reports
                </CardTitle>
                <CardDescription>
                  Pre-configure automated evening owner reports for Phase 2
                  provider activation.
                </CardDescription>
              </div>
              <Link href="/dashboard/settings/whatsapp" className="shrink-0">
                <Badge
                  variant="success"
                  className="hover:opacity-90 transition-opacity"
                >
                  <Sparkles className="h-3 w-3" />
                  Weekly Reports Active
                </Badge>
              </Link>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <Alert variant="info" title="Live WhatsApp Automation Available">
              Automated Meta WhatsApp Cloud API delivery, owner consent, delivery
              time, timezone scheduling, and test sends are now managed in{" "}
              <Link
                href="/dashboard/settings/whatsapp"
                className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900 dark:text-blue-200 dark:hover:text-white"
              >
                Settings → WhatsApp Reports
              </Link>
              .
            </Alert>

            <CheckboxToggle
              name="whatsappDailyReportEnabled"
              label="Queue Daily WhatsApp Summary"
              description="Prepare daily end-of-shift executive digests once WhatsApp integration is activated."
              defaultChecked={preferences?.whatsapp_daily_report_enabled ?? false}
              disabled={!canEdit}
              onChangeChecked={setWhatsappEnabled}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                label="Recipient WhatsApp Number"
                name="whatsappRecipientNumber"
                type="tel"
                defaultValue={
                  preferences?.whatsapp_recipient_number || business.phone
                }
                disabled={!canEdit}
                placeholder="+91 98765 43210"
                leftIcon={<Phone className="h-4 w-4" />}
                hint="Include country code."
                error={state?.fieldErrors?.whatsappRecipientNumber?.[0]}
              />

              <Input
                label="Daily Dispatch Time (24h)"
                name="whatsappReportTime"
                type="time"
                value={reportTime}
                onChange={(e) => setReportTime(e.target.value)}
                disabled={!canEdit}
                leftIcon={<Clock className="h-4 w-4" />}
                error={state?.fieldErrors?.whatsappReportTime?.[0]}
              />
            </div>

            <Select
              label="Report Schedule Timezone"
              name="whatsappReportTimezone"
              defaultValue={
                preferences?.whatsapp_report_timezone ?? business.timezone
              }
              disabled={!canEdit}
              options={TIMEZONE_OPTIONS.map((tz) => ({
                value: tz.value,
                label: tz.label,
              }))}
            />

            <div className="space-y-2 pt-1">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Metrics Included in Future Daily Digest
              </p>
              <div className="grid gap-2 sm:grid-cols-3">
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs text-slate-700 cursor-pointer dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-300">
                  <input
                    type="checkbox"
                    name="whatsappIncludeRevenue"
                    defaultChecked={preferences?.whatsapp_include_revenue ?? true}
                    disabled={!canEdit}
                    className="rounded border-slate-300 bg-white text-blue-600 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-500"
                  />
                  Revenue
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs text-slate-700 cursor-pointer dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-300">
                  <input
                    type="checkbox"
                    name="whatsappIncludeBookings"
                    defaultChecked={preferences?.whatsapp_include_bookings ?? true}
                    disabled={!canEdit}
                    className="rounded border-slate-300 bg-white text-blue-600 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-500"
                  />
                  Bookings
                </label>
                <label className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/90 px-3 py-2 text-xs text-slate-700 cursor-pointer dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-300">
                  <input
                    type="checkbox"
                    name="whatsappIncludePendingPayments"
                    defaultChecked={
                      preferences?.whatsapp_include_pending_payments ?? true
                    }
                    disabled={!canEdit}
                    className="rounded border-slate-300 bg-white text-blue-600 dark:border-slate-600 dark:bg-slate-900 dark:text-blue-500"
                  />
                  Pending Tabs
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3.5 text-xs space-y-1.5 dark:border-slate-800 dark:bg-[#090F1D]">
              <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-300">
                  <Bell className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  Planned Digest Preview
                </span>
                <span className="font-mono text-[11px]">
                  {whatsappEnabled ? `Scheduled ${reportTime}` : "Disabled"}
                </span>
              </div>
              <p className="font-mono text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                [Nexora Daily Summary · {business.name}] Revenue, booking count,
                and unsettled balances formatted automatically at {reportTime}.
              </p>
            </div>
          </CardContent>

          <CardFooter>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Weekly Sunday 9 PM IST schedule is managed in{" "}
              <Link
                href="/dashboard/settings/whatsapp"
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Settings → WhatsApp Reports
              </Link>
            </span>
            <Button
              type="submit"
              disabled={!canEdit}
              isLoading={isPending}
              loadingText="Saving..."
            >
              <Save className="h-4 w-4" />
              Save preferences
            </Button>
          </CardFooter>
        </Card>
      </div>
    </form>
  );
}

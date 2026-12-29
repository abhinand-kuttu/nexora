"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { ArrowRight, Mail, MessageSquare, Save } from "lucide-react";
import { updateNotificationPreferencesAction } from "@/lib/actions/settings";
import type {
  BusinessMemberRole,
  CustomerNotificationChannel,
  NotificationPreferencesRow,
} from "@/types/database";
import type { BusinessWithCategory } from "@/types/nexora";
import { CustomerChannelSelector } from "@/components/settings/customer-channel-selector";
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
  const [channel, setChannel] = useState<CustomerNotificationChannel>(
    preferences?.customer_notification_channel === "sms" ? "sms" : "whatsapp"
  );
  const [autoAlertEnabled, setAutoAlertEnabled] = useState<boolean>(
    preferences?.post_wash_alert_enabled ?? true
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

        {/* Customer Wash-Ready Alerts */}
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  Customer Wash-Ready Alerts
                </CardTitle>
                <CardDescription>
                  Choose WhatsApp or SMS for customer pickup alerts when a wash
                  is completed.
                </CardDescription>
              </div>
              <Badge variant={autoAlertEnabled ? "success" : "default"}>
                {autoAlertEnabled
                  ? channel === "whatsapp"
                    ? "WhatsApp Active"
                    : "SMS Active"
                  : "Paused"}
              </Badge>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <CustomerChannelSelector
              compact
              value={channel}
              onChange={setChannel}
              autoAlertEnabled={autoAlertEnabled}
              onAutoAlertChange={setAutoAlertEnabled}
              businessName={business.name}
              disabled={!canEdit}
            />

            {state?.fieldErrors?.customerNotificationChannel?.[0] && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {state.fieldErrors.customerNotificationChannel[0]}
              </p>
            )}
          </CardContent>

          <CardFooter className="flex-wrap gap-3">
            <Link
              href="/dashboard/settings/whatsapp"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Configure WhatsApp / SMS connection
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Button
              type="submit"
              disabled={!canEdit}
              isLoading={isPending}
              loadingText="Saving..."
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              Save preferences
            </Button>
          </CardFooter>
        </Card>
      </div>
    </form>
  );
}

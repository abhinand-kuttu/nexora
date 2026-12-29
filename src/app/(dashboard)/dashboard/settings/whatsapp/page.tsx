import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { WhatsAppSettingsForm } from "@/components/settings/whatsapp-settings-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getSmsProviderStatus } from "@/lib/notifications/sms";
import { getWhatsAppConnectionSummaryForBusiness } from "@/lib/whatsapp/report-service";

export const metadata: Metadata = {
  title: "WhatsApp & SMS",
};

function firstQueryParam(
  value: string | string[] | undefined
): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function WhatsAppSettingsContent({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  await io();
  const [workspace, resolvedSearchParams] = await Promise.all([
    getWorkspaceContextOrRedirect(),
    searchParams,
  ]);

  const [{ connection, migrationPending }, smsStatus] = await Promise.all([
    getWhatsAppConnectionSummaryForBusiness(workspace.activeBusiness.id),
    Promise.resolve(getSmsProviderStatus()),
  ]);

  const queryFeedback = {
    waConnected: firstQueryParam(resolvedSearchParams.wa_connected) === "1",
    waStatus: firstQueryParam(resolvedSearchParams.wa_status),
    waError: firstQueryParam(resolvedSearchParams.wa_error),
  };

  return (
    <WhatsAppSettingsForm
      business={workspace.activeBusiness}
      connection={connection}
      notificationPreferences={workspace.notificationPreferences}
      smsStatus={smsStatus}
      role={workspace.activeRole}
      migrationPending={migrationPending}
      queryFeedback={queryFeedback}
    />
  );
}

export default function WhatsAppSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <WhatsAppSettingsContent searchParams={searchParams} />
    </Suspense>
  );
}

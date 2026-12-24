import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { WhatsAppSettingsForm } from "@/components/settings/whatsapp-settings-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  generateWeeklyWhatsAppReportForBusiness,
  getWhatsAppConnectionSummaryForBusiness,
  getWhatsAppSettingsForBusiness,
} from "@/lib/whatsapp/report-service";

export const metadata: Metadata = {
  title: "WhatsApp Reports Settings",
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

  const [
    { settings, migrationPending: settingsMigrationPending },
    { connection, migrationPending: connectionMigrationPending },
  ] = await Promise.all([
    getWhatsAppSettingsForBusiness(workspace.activeBusiness.id),
    getWhatsAppConnectionSummaryForBusiness(workspace.activeBusiness.id),
  ]);

  const migrationPending =
    settingsMigrationPending || connectionMigrationPending;
  const effectiveTimezone = settings?.timezone ?? "Asia/Kolkata";
  const previewReport = await generateWeeklyWhatsAppReportForBusiness({
    businessId: workspace.activeBusiness.id,
    businessName: workspace.activeBusiness.name,
    currency: workspace.activeBusiness.currency,
    timezone: effectiveTimezone,
  });

  const queryFeedback = {
    waConnected: firstQueryParam(resolvedSearchParams.wa_connected) === "1",
    waStatus: firstQueryParam(resolvedSearchParams.wa_status),
    waError: firstQueryParam(resolvedSearchParams.wa_error),
  };

  return (
    <WhatsAppSettingsForm
      business={workspace.activeBusiness}
      settings={settings}
      connection={connection}
      previewReport={previewReport}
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

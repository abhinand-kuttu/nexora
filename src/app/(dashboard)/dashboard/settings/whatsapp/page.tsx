import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { WhatsAppSettingsForm } from "@/components/settings/whatsapp-settings-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getWhatsAppProviderConfig } from "@/lib/whatsapp/cloud-api";
import {
  generateWeeklyWhatsAppReportForBusiness,
  getWhatsAppSettingsForBusiness,
} from "@/lib/whatsapp/report-service";

export const metadata: Metadata = {
  title: "WhatsApp Reports Settings",
};

async function WhatsAppSettingsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();

  const [{ settings, migrationPending }, providerCfg] = await Promise.all([
    getWhatsAppSettingsForBusiness(workspace.activeBusiness.id),
    Promise.resolve(getWhatsAppProviderConfig()),
  ]);

  const effectiveTimezone = settings?.timezone ?? "Asia/Kolkata";
  const previewReport = await generateWeeklyWhatsAppReportForBusiness({
    businessId: workspace.activeBusiness.id,
    businessName: workspace.activeBusiness.name,
    currency: workspace.activeBusiness.currency,
    timezone: effectiveTimezone,
  });

  return (
    <WhatsAppSettingsForm
      business={workspace.activeBusiness}
      settings={settings}
      previewReport={previewReport}
      role={workspace.activeRole}
      metaConfigured={providerCfg.configured}
      migrationPending={migrationPending}
    />
  );
}

export default function WhatsAppSettingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <WhatsAppSettingsContent />
    </Suspense>
  );
}

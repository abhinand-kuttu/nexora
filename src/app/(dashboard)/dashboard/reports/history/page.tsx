import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ReportHistoryView } from "@/components/reports/report-history-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getWhatsAppReportLogsForBusiness } from "@/lib/whatsapp/report-service";

export const metadata: Metadata = {
  title: "WhatsApp Report History",
};

async function ReportHistoryContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { logs, migrationPending } = await getWhatsAppReportLogsForBusiness(
    workspace.activeBusiness.id
  );

  return (
    <ReportHistoryView
      logs={logs}
      role={workspace.activeRole}
      migrationPending={migrationPending}
    />
  );
}

export default function ReportHistoryPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ReportHistoryContent />
    </Suspense>
  );
}

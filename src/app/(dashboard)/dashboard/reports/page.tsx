import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ReportsView } from "@/components/reports/reports-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessDashboardAnalytics } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Reports",
};

async function ReportsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { analytics, migrationPending } = await getBusinessDashboardAnalytics({
    businessId: workspace.activeBusiness.id,
    timezone: workspace.activeBusiness.timezone,
    currency: workspace.activeBusiness.currency,
  });

  return (
    <ReportsView
      workspace={workspace}
      analytics={analytics}
      migrationPending={migrationPending}
    />
  );
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ReportsContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { OverviewView } from "@/components/dashboard/overview-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessDashboardAnalytics } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Overview",
};

async function OverviewContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { analytics, migrationPending } = await getBusinessDashboardAnalytics({
    businessId: workspace.activeBusiness.id,
    timezone: workspace.activeBusiness.timezone,
    currency: workspace.activeBusiness.currency,
  });

  return (
    <OverviewView
      workspace={workspace}
      analytics={analytics}
      migrationPending={migrationPending}
    />
  );
}

export default function DashboardOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}

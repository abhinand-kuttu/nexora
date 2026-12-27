import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ReportsView } from "@/components/reports/reports-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import {
  getBusinessBookings,
  getBusinessDashboardAnalytics,
} from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Reports",
};

async function ReportsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const [analyticsRes, bookingsRes] = await Promise.all([
    getBusinessDashboardAnalytics({
      businessId: workspace.activeBusiness.id,
      timezone: workspace.activeBusiness.timezone,
      currency: workspace.activeBusiness.currency,
    }),
    getBusinessBookings(workspace.activeBusiness.id),
  ]);
  const migrationPending =
    analyticsRes.migrationPending || bookingsRes.migrationPending;

  return (
    <ReportsView
      workspace={workspace}
      analytics={analyticsRes.analytics}
      bookings={bookingsRes.bookings}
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

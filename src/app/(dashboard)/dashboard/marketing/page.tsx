import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { MarketingView } from "@/components/marketing/marketing-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getMarketingDashboardData } from "@/lib/data/marketing";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Customer Marketing",
};

async function MarketingContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const data = await getMarketingDashboardData(workspace.activeBusiness.id);

  return (
    <MarketingView
      data={data}
      role={workspace.activeRole}
      businessName={workspace.activeBusiness.name}
      timezone={workspace.activeBusiness.timezone}
    />
  );
}

export default function MarketingPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <MarketingContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { AdminAccessRestrictedCard } from "@/components/billing/admin-nav";
import { AdminSubscriptionsView } from "@/components/billing/admin-subscriptions-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getPlatformBillingAdminData } from "@/lib/data/billing";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Admin Subscriptions",
};

async function AdminSubscriptionsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const data = await getPlatformBillingAdminData(
    workspace.user.id,
    workspace.user.email
  );

  if (!data.authorized) {
    return (
      <AdminAccessRestrictedCard
        consoleName="Platform Subscription Management Console"
        requirementSummary="Cross-tenant subscription management requires"
        footerNote="No cross-tenant subscription data was loaded."
        migrationPending={data.migrationPending}
        migrationNotice="Phase 5 billing tables are not yet applied in Supabase. Run the Phase 5 migration first."
      />
    );
  }

  return (
    <AdminSubscriptionsView
      data={data}
      timezone={workspace.activeBusiness.timezone}
    />
  );
}

export default function AdminSubscriptionsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <AdminSubscriptionsContent />
    </Suspense>
  );
}

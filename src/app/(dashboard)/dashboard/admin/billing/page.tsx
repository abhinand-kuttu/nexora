import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { AdminAccessRestrictedCard } from "@/components/billing/admin-nav";
import { PlatformBillingAdminView } from "@/components/billing/platform-billing-admin-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getPlatformBillingAdminData } from "@/lib/data/billing";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getTodayIsoInTimezone } from "@/lib/format";

export const metadata: Metadata = {
  title: "Platform Billing Admin",
};

async function PlatformBillingAdminContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const data = await getPlatformBillingAdminData(
    workspace.user.id,
    workspace.user.email
  );

  if (!data.authorized) {
    return (
      <AdminAccessRestrictedCard
        consoleName="Platform Billing Administration Console"
        requirementSummary="Platform-wide WhatsApp billing reconciliation, refunds, wallet adjustments, and provider invoice controls require"
        footerNote="No cross-tenant billing data was loaded."
        migrationPending={data.migrationPending}
        migrationNotice="Phase 5 billing tables are not yet applied in Supabase. Run the Phase 5 migration first."
      />
    );
  }

  const defaultTodayIso = getTodayIsoInTimezone(
    workspace.activeBusiness.timezone
  );

  return (
    <PlatformBillingAdminView
      data={data}
      timezone={workspace.activeBusiness.timezone}
      defaultTodayIso={defaultTodayIso}
    />
  );
}

export default function PlatformBillingAdminPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <PlatformBillingAdminContent />
    </Suspense>
  );
}

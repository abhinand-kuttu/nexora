import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { AdminAccessRestrictedCard } from "@/components/billing/admin-nav";
import { AdminSupportView } from "@/components/billing/admin-support-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getAdminOperationsConsoleData } from "@/lib/data/admin";

export const metadata: Metadata = {
  title: "Admin Support Inbox",
};

async function AdminSupportContent() {
  await io();
  const data = await getAdminOperationsConsoleData();

  if (!data.authorized) {
    return (
      <AdminAccessRestrictedCard
        consoleName="Platform Customer Support Inbox"
        requirementSummary="Cross-tenant support ticket management requires"
        footerNote="No support ticket records were loaded."
        migrationPending={data.migrationPending}
      />
    );
  }

  return <AdminSupportView data={data} />;
}

export default function AdminSupportPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <AdminSupportContent />
    </Suspense>
  );
}

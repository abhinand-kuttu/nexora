import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { AdminBusinessesView } from "@/components/billing/admin-businesses-view";
import { AdminAccessRestrictedCard } from "@/components/billing/admin-nav";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getAdminOperationsConsoleData } from "@/lib/data/admin";

export const metadata: Metadata = {
  title: "Admin Overview · Businesses & Customers",
};

async function AdminBusinessesContent() {
  await io();
  const data = await getAdminOperationsConsoleData();

  if (!data.authorized) {
    return (
      <AdminAccessRestrictedCard
        consoleName="Platform Admin Businesses & Customers Console"
        requirementSummary="Cross-tenant business and customer directory inspection requires"
        footerNote="No cross-tenant business or customer data was loaded."
        migrationPending={data.migrationPending}
      />
    );
  }

  return <AdminBusinessesView data={data} />;
}

export default function AdminBusinessesPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <AdminBusinessesContent />
    </Suspense>
  );
}

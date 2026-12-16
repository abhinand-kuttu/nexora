import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { CustomersView } from "@/components/customers/customers-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessCustomers } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Customers",
};

async function CustomersContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { customers, migrationPending } = await getBusinessCustomers(
    workspace.activeBusiness.id
  );

  return (
    <CustomersView
      customers={customers}
      currency={workspace.activeBusiness.currency}
      role={workspace.activeRole}
      migrationPending={migrationPending}
    />
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <CustomersContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import { io } from "next/cache";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CustomerProfileView } from "@/components/customers/customer-profile-view";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getCustomerProfileDetail } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { isValidUuid } from "@/lib/validation";

export const metadata: Metadata = {
  title: "Customer Profile",
};

async function CustomerDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await io();
  const { id } = await params;
  if (!isValidUuid(id)) {
    notFound();
  }

  const workspace = await getWorkspaceContextOrRedirect();
  const detail = await getCustomerProfileDetail(workspace.activeBusiness.id, id);

  if (detail.migrationPending) {
    return <Phase2MigrationNotice />;
  }

  if (!detail.customer) {
    notFound();
  }

  return (
    <CustomerProfileView
      customer={detail.customer}
      bookings={detail.bookings}
      payments={detail.payments}
      totalBilled={detail.totalBilled}
      totalPaid={detail.totalPaid}
      outstandingBalance={detail.outstandingBalance}
      currency={workspace.activeBusiness.currency}
      timezone={workspace.activeBusiness.timezone}
      role={workspace.activeRole}
    />
  );
}

export default function CustomerProfilePage(props: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <CustomerDetailContent params={props.params} />
    </Suspense>
  );
}

import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { PaymentsView } from "@/components/payments/payments-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessPayments } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Payments",
};

async function PaymentsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { payments, bookings, migrationPending } = await getBusinessPayments(
    workspace.activeBusiness.id
  );

  return (
    <PaymentsView
      payments={payments}
      bookings={bookings}
      timezone={workspace.activeBusiness.timezone}
      currency={workspace.activeBusiness.currency}
      role={workspace.activeRole}
      migrationPending={migrationPending}
    />
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <PaymentsContent />
    </Suspense>
  );
}

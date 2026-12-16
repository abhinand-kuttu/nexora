import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { BookingsView } from "@/components/bookings/bookings-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessBookings } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Bookings",
};

async function BookingsContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { bookings, customers, services, migrationPending } =
    await getBusinessBookings(workspace.activeBusiness.id);

  return (
    <BookingsView
      bookings={bookings}
      customers={customers}
      services={services}
      timezone={workspace.activeBusiness.timezone}
      currency={workspace.activeBusiness.currency}
      migrationPending={migrationPending}
    />
  );
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <BookingsContent />
    </Suspense>
  );
}

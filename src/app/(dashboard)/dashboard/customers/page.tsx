import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { CustomersView } from "@/components/customers/customers-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import {
  getBusinessBookings,
  getBusinessCustomers,
} from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Customers & Bookings",
};

async function CustomersContent({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  await io();
  const [workspace, params] = await Promise.all([
    getWorkspaceContextOrRedirect(),
    searchParams ?? Promise.resolve(undefined),
  ]);

  const [customersResult, bookingsResult] = await Promise.all([
    getBusinessCustomers(workspace.activeBusiness.id),
    getBusinessBookings(workspace.activeBusiness.id),
  ]);

  const initialTab = params?.tab === "bookings" ? "bookings" : "customers";

  return (
    <CustomersView
      key={initialTab}
      customers={customersResult.customers}
      bookings={bookingsResult.bookings}
      services={bookingsResult.services}
      timezone={workspace.activeBusiness.timezone}
      currency={workspace.activeBusiness.currency}
      role={workspace.activeRole}
      migrationPending={
        customersResult.migrationPending || bookingsResult.migrationPending
      }
      initialTab={initialTab}
    />
  );
}

export default function CustomersPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <CustomersContent searchParams={searchParams} />
    </Suspense>
  );
}

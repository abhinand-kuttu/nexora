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
  const notificationChannel =
    workspace.notificationPreferences?.customer_notification_channel === "sms"
      ? "sms"
      : "whatsapp";
  const postWashAlertEnabled =
    workspace.notificationPreferences?.post_wash_alert_enabled ?? true;

  return (
    <CustomersView
      key={initialTab}
      customers={customersResult.customers}
      bookings={bookingsResult.bookings}
      services={bookingsResult.services}
      timezone={workspace.activeBusiness.timezone}
      currency={workspace.activeBusiness.currency}
      businessName={workspace.activeBusiness.name}
      notificationChannel={notificationChannel}
      postWashAlertEnabled={postWashAlertEnabled}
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

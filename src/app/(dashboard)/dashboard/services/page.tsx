import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ServicesView } from "@/components/services/services-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getBusinessServices } from "@/lib/data/phase2";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Services",
};

async function ServicesContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const { services, migrationPending } = await getBusinessServices(
    workspace.activeBusiness.id
  );

  return (
    <ServicesView
      services={services}
      currency={workspace.activeBusiness.currency}
      role={workspace.activeRole}
      migrationPending={migrationPending}
    />
  );
}

export default function ServicesPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ServicesContent />
    </Suspense>
  );
}

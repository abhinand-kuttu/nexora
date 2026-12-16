import { Suspense } from "react";
import type { Metadata } from "next";
import { ModulePlaceholderView } from "@/components/dashboard/module-placeholder-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Services",
};

async function ServicesContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <ModulePlaceholderView moduleKey="services" workspace={workspace} />;
}

export default function ServicesPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ServicesContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { ModulePlaceholderView } from "@/components/dashboard/module-placeholder-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Customers",
};

async function CustomersContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <ModulePlaceholderView moduleKey="customers" workspace={workspace} />;
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <CustomersContent />
    </Suspense>
  );
}

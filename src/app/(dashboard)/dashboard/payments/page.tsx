import { Suspense } from "react";
import type { Metadata } from "next";
import { ModulePlaceholderView } from "@/components/dashboard/module-placeholder-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Payments",
};

async function PaymentsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <ModulePlaceholderView moduleKey="payments" workspace={workspace} />;
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <PaymentsContent />
    </Suspense>
  );
}

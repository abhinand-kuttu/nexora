import { Suspense } from "react";
import type { Metadata } from "next";
import { ModulePlaceholderView } from "@/components/dashboard/module-placeholder-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Reports",
};

async function ReportsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <ModulePlaceholderView moduleKey="reports" workspace={workspace} />;
}

export default function ReportsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ReportsContent />
    </Suspense>
  );
}

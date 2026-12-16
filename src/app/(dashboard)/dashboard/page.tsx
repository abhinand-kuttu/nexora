import { Suspense } from "react";
import type { Metadata } from "next";
import { OverviewView } from "@/components/dashboard/overview-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Overview",
};

async function OverviewContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <OverviewView workspace={workspace} />;
}

export default function DashboardOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <CardSkeleton key={i} />
          ))}
        </div>
      }
    >
      <OverviewContent />
    </Suspense>
  );
}

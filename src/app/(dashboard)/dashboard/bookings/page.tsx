import { Suspense } from "react";
import type { Metadata } from "next";
import { ModulePlaceholderView } from "@/components/dashboard/module-placeholder-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Bookings",
};

async function BookingsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return <ModulePlaceholderView moduleKey="bookings" workspace={workspace} />;
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <BookingsContent />
    </Suspense>
  );
}

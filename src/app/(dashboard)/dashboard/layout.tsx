import { Suspense, type ReactNode } from "react";
import { io } from "next/cache";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DashboardShellSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

async function AuthenticatedDashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  return <DashboardShell workspace={workspace}>{children}</DashboardShell>;
}

export default function DashboardLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardShellSkeleton />}>
      <AuthenticatedDashboardLayout>{children}</AuthenticatedDashboardLayout>
    </Suspense>
  );
}

import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { WhatsAppBillingView } from "@/components/billing/whatsapp-billing-view";
import { CardSkeleton } from "@/components/ui/skeleton";
import { checkPlatformAdminAccess } from "@/lib/billing/admin";
import { getBusinessBillingDashboardData } from "@/lib/data/billing";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Subscription & Plan",
};

async function WhatsAppBillingContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const [data, adminAccess] = await Promise.all([
    getBusinessBillingDashboardData(workspace.activeBusiness.id),
    checkPlatformAdminAccess(workspace.user.id, workspace.user.email),
  ]);

  return (
    <WhatsAppBillingView
      data={data}
      role={workspace.activeRole}
      businessName={workspace.activeBusiness.name}
      timezone={workspace.activeBusiness.timezone}
      isPlatformAdmin={adminAccess.isAuthorized}
    />
  );
}

export default function WhatsAppBillingPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <WhatsAppBillingContent />
    </Suspense>
  );
}

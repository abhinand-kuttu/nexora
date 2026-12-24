import { Suspense } from "react";
import type { Metadata } from "next";
import { BusinessProfileForm } from "@/components/settings/business-profile-form";
import { WhatsAppConnectionCard } from "@/components/settings/whatsapp-connection-card";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getWhatsAppConnectionSummaryForBusiness } from "@/lib/whatsapp/report-service";

export const metadata: Metadata = {
  title: "Business Profile Settings",
};

async function BusinessSettingsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  const { connection, migrationPending } =
    await getWhatsAppConnectionSummaryForBusiness(workspace.activeBusiness.id);

  return (
    <div className="space-y-6">
      <BusinessProfileForm
        business={workspace.activeBusiness}
        role={workspace.activeRole}
      />
      <WhatsAppConnectionCard
        key={connection.businessId}
        businessName={workspace.activeBusiness.name}
        role={workspace.activeRole}
        connection={connection}
        migrationPending={migrationPending}
        timezone={workspace.activeBusiness.timezone}
        compact
      />
    </div>
  );
}

export default function BusinessSettingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <BusinessSettingsContent />
    </Suspense>
  );
}

import { Suspense } from "react";
import type { Metadata } from "next";
import { BusinessProfileForm } from "@/components/settings/business-profile-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Business Profile Settings",
};

async function BusinessSettingsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return (
    <BusinessProfileForm
      business={workspace.activeBusiness}
      role={workspace.activeRole}
    />
  );
}

export default function BusinessSettingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <BusinessSettingsContent />
    </Suspense>
  );
}

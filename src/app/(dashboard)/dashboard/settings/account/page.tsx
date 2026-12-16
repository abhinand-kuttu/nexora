import { Suspense } from "react";
import type { Metadata } from "next";
import { AccountSettingsForm } from "@/components/settings/account-settings-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Account Settings",
};

async function AccountSettingsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return (
    <AccountSettingsForm
      profile={workspace.profile}
      email={workspace.user.email}
      activeRole={workspace.activeRole}
    />
  );
}

export default function AccountSettingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <AccountSettingsContent />
    </Suspense>
  );
}

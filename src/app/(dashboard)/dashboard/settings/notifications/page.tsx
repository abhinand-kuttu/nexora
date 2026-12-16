import { Suspense } from "react";
import type { Metadata } from "next";
import { NotificationSettingsForm } from "@/components/settings/notification-settings-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Notification Preferences",
};

async function NotificationSettingsContent() {
  const workspace = await getWorkspaceContextOrRedirect();
  return (
    <NotificationSettingsForm
      business={workspace.activeBusiness}
      preferences={workspace.notificationPreferences}
      role={workspace.activeRole}
    />
  );
}

export default function NotificationSettingsPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <NotificationSettingsContent />
    </Suspense>
  );
}

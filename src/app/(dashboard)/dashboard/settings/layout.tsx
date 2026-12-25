import type { ReactNode } from "react";
import { SettingsNav } from "@/components/settings/settings-nav";

export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Workspace Settings
        </h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Manage your active business profile, personal owner credentials, and
          notification schedules.
        </p>
      </div>

      <SettingsNav />

      <div>{children}</div>
    </div>
  );
}

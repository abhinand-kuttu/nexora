"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, Building2, MessageSquare, UserCog } from "lucide-react";
import { SETTINGS_TABS } from "@/lib/constants/navigation";

function TabIcon({ id }: { id: string }) {
  switch (id) {
    case "business":
      return <Building2 className="h-4 w-4 shrink-0" />;
    case "account":
      return <UserCog className="h-4 w-4 shrink-0" />;
    case "notifications":
      return <Bell className="h-4 w-4 shrink-0" />;
    case "whatsapp":
      return <MessageSquare className="h-4 w-4 shrink-0" />;
    default:
      return null;
  }
}

export function SettingsNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Settings sections"
      className="flex flex-col sm:flex-row gap-2 border-b border-slate-200 dark:border-slate-800/80 pb-4"
    >
      {SETTINGS_TABS.map((tab) => {
        const isActive =
          tab.href === "/dashboard/settings"
            ? pathname === "/dashboard/settings"
            : pathname.startsWith(tab.href);

        return (
          <Link
            key={tab.id}
            href={tab.href}
            aria-current={isActive ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-medium transition-all duration-150 ${
              isActive
                ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-white dark:shadow-sm"
                : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800/80 dark:bg-[#0C1324] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
            }`}
          >
            <TabIcon id={tab.id} />
            <span>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

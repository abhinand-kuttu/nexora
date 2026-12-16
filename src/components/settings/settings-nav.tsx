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
      className="flex flex-col sm:flex-row gap-2 border-b border-slate-800/80 pb-4"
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
            className={`flex items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm font-medium transition-all duration-150 ${
              isActive
                ? "border-blue-500/40 bg-blue-500/15 text-white shadow-sm"
                : "border-slate-800/80 bg-[#0C1324] text-slate-400 hover:border-slate-700 hover:text-slate-200"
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

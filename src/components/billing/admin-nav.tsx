"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeft,
  Building2,
  LifeBuoy,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const ADMIN_TABS = [
  {
    id: "overview",
    label: "Overview",
    href: "/dashboard/admin/businesses",
    icon: Building2,
  },
  {
    id: "subscriptions",
    label: "Subscriptions",
    href: "/dashboard/admin/subscriptions",
    icon: SlidersHorizontal,
  },
  {
    id: "billing",
    label: "Billing",
    href: "/dashboard/admin/billing",
    icon: ShieldAlert,
  },
  {
    id: "support",
    label: "Support",
    href: "/dashboard/admin/support",
    icon: LifeBuoy,
  },
] as const;

export function AdminNav() {
  const pathname = usePathname();

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white/90 p-2 shadow-xs dark:border-slate-800/80 dark:bg-[#0B1120]/85">
      <nav
        aria-label="Platform Admin Console navigation"
        className="flex flex-wrap items-center gap-1.5"
      >
        {ADMIN_TABS.map((tab) => {
          const active =
            pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          const Icon = tab.icon;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/45 dark:bg-blue-500/15 dark:text-blue-200"
                  : "border-transparent bg-transparent text-slate-600 hover:border-slate-200 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-800 dark:hover:bg-slate-800/60 dark:hover:text-slate-100"
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 shrink-0 ${
                  active
                    ? "text-blue-600 dark:text-blue-300"
                    : "text-slate-400 dark:text-slate-500"
                }`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>

      <Link
        href="/dashboard/billing"
        className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#162038] dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-[#1d2a48]"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to Workspace Billing
      </Link>
    </div>
  );
}

export function AdminAccessRestrictedCard({
  consoleName,
  requirementSummary,
  footerNote,
  migrationPending = false,
  migrationNotice,
}: {
  consoleName: string;
  requirementSummary: string;
  footerNote: string;
  migrationPending?: boolean;
  migrationNotice?: string;
}) {
  return (
    <div className="mx-auto max-w-xl py-8">
      <Card className="border-rose-300/70 dark:border-rose-500/30">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400">
                <ShieldAlert className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <CardTitle>403 · Access Restricted</CardTitle>
                <CardDescription>{consoleName}</CardDescription>
              </div>
            </div>
            <Badge variant="danger">Unauthorized</Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
          <p className="leading-relaxed">
            {requirementSummary}{" "}
            <strong className="text-slate-900 dark:text-white">both</strong> of
            the following server-verified credentials:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-500 dark:text-slate-400">
            <li>
              A matching email address in the server{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                NEXORA_PLATFORM_ADMIN_EMAILS
              </code>{" "}
              allowlist.
            </li>
            <li>
              An active row for your user account in{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800 dark:bg-slate-900 dark:text-slate-200">
                public.platform_admins
              </code>
              .
            </li>
          </ul>
          {migrationPending && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {migrationNotice ??
                "Platform admin database tables are not yet applied in Supabase. Run the Phase 5 and Phase 6 migrations first."}
            </p>
          )}
        </CardContent>
        <CardFooter>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {footerNote}
          </span>
          <Link
            href="/dashboard/billing"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#162038] dark:text-slate-100 dark:hover:border-slate-500 dark:hover:bg-[#1d2a48]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Workspace Billing
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}

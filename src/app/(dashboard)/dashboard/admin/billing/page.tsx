import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import type { Metadata } from "next";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { PlatformBillingAdminView } from "@/components/billing/platform-billing-admin-view";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CardSkeleton } from "@/components/ui/skeleton";
import { getPlatformBillingAdminData } from "@/lib/data/billing";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { getTodayIsoInTimezone } from "@/lib/format";

export const metadata: Metadata = {
  title: "Platform Billing Admin",
};

async function PlatformBillingAdminContent() {
  await io();
  const workspace = await getWorkspaceContextOrRedirect();
  const data = await getPlatformBillingAdminData(
    workspace.user.id,
    workspace.user.email
  );

  if (!data.authorized) {
    return (
      <div className="mx-auto max-w-xl py-8">
        <Card className="border-rose-500/30">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <CardTitle>403 · Access Restricted</CardTitle>
                  <CardDescription>
                    Platform Billing Administration Console
                  </CardDescription>
                </div>
              </div>
              <Badge variant="danger">Unauthorized</Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-300">
            <p className="leading-relaxed">
              Platform-wide WhatsApp billing reconciliation, refunds, wallet
              adjustments, and provider invoice controls require{" "}
              <strong className="text-white">both</strong> of the following
              server-verified credentials:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs text-slate-400">
              <li>
                A matching email address in the server{" "}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200">
                  NEXORA_PLATFORM_ADMIN_EMAILS
                </code>{" "}
                allowlist.
              </li>
              <li>
                An active row for your user account in{" "}
                <code className="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200">
                  public.platform_admins
                </code>
                .
              </li>
            </ul>
            {data.migrationPending && (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                Phase 5 billing tables are not yet applied in Supabase. Run the
                Phase 5 migration first.
              </p>
            )}
          </CardContent>
          <CardFooter>
            <span className="text-xs text-slate-500">
              No cross-tenant billing data was loaded.
            </span>
            <Link
              href="/dashboard/billing"
              className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-700/80 bg-[#162038] px-3.5 text-xs font-medium text-slate-100 transition-colors hover:border-slate-500 hover:bg-[#1d2a48]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Back to WhatsApp Billing
            </Link>
          </CardFooter>
        </Card>
      </div>
    );
  }

  const defaultTodayIso = getTodayIsoInTimezone(
    workspace.activeBusiness.timezone
  );

  return (
    <PlatformBillingAdminView
      data={data}
      timezone={workspace.activeBusiness.timezone}
      defaultTodayIso={defaultTodayIso}
    />
  );
}

export default function PlatformBillingAdminPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <PlatformBillingAdminContent />
    </Suspense>
  );
}

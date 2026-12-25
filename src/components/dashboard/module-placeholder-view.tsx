import Link from "next/link";
import { ArrowLeft, Database, Layers, ShieldCheck } from "lucide-react";
import { PHASE2_MODULE_SPECS } from "@/lib/constants/demo-data";
import type { WorkspaceContext } from "@/types/nexora";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export function ModulePlaceholderView({
  moduleKey,
  workspace,
}: {
  moduleKey: keyof typeof PHASE2_MODULE_SPECS;
  workspace: WorkspaceContext;
}) {
  const spec = PHASE2_MODULE_SPECS[moduleKey];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              {spec.title}
            </h2>
            <Badge variant="brand">{spec.phaseBadge}</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{spec.subtitle}</p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex h-9 w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-[#19243D] dark:hover:text-white transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Overview
        </Link>
      </div>

      <EmptyState
        icon={<Layers className="h-6 w-6" />}
        badge={<Badge variant="demo">Phase 1 Foundation Ready</Badge>}
        title={`${spec.title} activates in Phase 2`}
        description={`Navigation, route protection, and tenant isolation for "${workspace.activeBusiness.name}" (${workspace.activeBusiness.category?.name ?? "Car Wash"}) are ready. All Phase 2 tables created here will enforce business_id = ${workspace.activeBusiness.id.slice(0, 8)}… via RLS.`}
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white hover:from-blue-500 hover:to-indigo-500"
            >
              View Overview Demo Metrics
            </Link>
            <Link
              href="/dashboard/settings"
              className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
            >
              Configure Workspace Settings
            </Link>
          </div>
        }
      />

      <div className="grid gap-4 md:grid-cols-3">
        {spec.capabilities.map((cap) => (
          <Card key={cap.title}>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">{cap.title}</CardTitle>
            </CardHeader>
            <CardContent className="pt-4">
              <CardDescription className="mt-0 text-xs leading-relaxed">
                {cap.description}
              </CardDescription>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-700/70 dark:bg-[#141D34] dark:text-blue-400">
              <Database className="h-4 w-4" />
            </span>
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                Prepared Tenant-Scoped Schema Targets
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Planned PostgreSQL tables scoped by{" "}
                <code className="font-mono text-slate-800 dark:text-slate-300">business_id</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {spec.plannedEntities.map((table) => (
              <span
                key={table}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 dark:border-slate-700/80 dark:bg-[#0B1222] dark:text-slate-300"
              >
                <ShieldCheck className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                {table}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

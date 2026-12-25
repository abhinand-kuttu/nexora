"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Check, ChevronsUpDown, Loader2, Plus } from "lucide-react";
import { switchBusinessAction } from "@/lib/actions/business";
import type { BusinessWithCategory, MembershipWithBusiness } from "@/types/nexora";

export function BusinessSwitcher({
  activeBusiness,
  memberships,
  collapsed = false,
}: {
  activeBusiness: BusinessWithCategory;
  memberships: MembershipWithBusiness[];
  collapsed?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleSelect = (businessId: string) => {
    setOpen(false);
    if (businessId === activeBusiness.id) return;
    setError(null);

    startTransition(async () => {
      const result = await switchBusinessAction(businessId);
      if (!result.success) {
        setError(result.error ?? "Failed to switch workspace.");
        return;
      }
      router.refresh();
    });
  };

  if (collapsed) {
    return (
      <div className="flex justify-center">
        <Link
          href="/onboarding"
          title={`${activeBusiness.name} (${activeBusiness.category?.name ?? "Business"})`}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 hover:border-blue-400 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-blue-400 dark:hover:border-blue-500/60 transition-colors"
        >
          <Building2 className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        disabled={isPending}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2.5 rounded-xl border border-slate-200 bg-slate-50/90 px-3 py-2.5 text-left transition-all duration-150 hover:border-slate-300 dark:border-slate-800 dark:bg-[#11192E]/90 dark:hover:border-slate-600 focus:outline-none focus:ring-2 focus:ring-blue-500/40 cursor-pointer"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 border border-blue-200 dark:bg-blue-500/15 dark:text-blue-400 dark:border-blue-400/20">
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Building2 className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
              {activeBusiness.name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {activeBusiness.category?.name ?? "Service Business"}
            </p>
          </div>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </button>

      {error && (
        <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl shadow-slate-900/10 dark:border-slate-700/80 dark:bg-[#0D1527] dark:shadow-2xl dark:shadow-black/70">
            <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              Your Workspaces ({memberships.length})
            </p>
            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {memberships.map((m) => {
                const isSelected = m.business_id === activeBusiness.id;
                return (
                  <button
                    key={m.business_id}
                    type="button"
                    onClick={() => handleSelect(m.business_id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-blue-50 text-blue-950 dark:bg-blue-500/15 dark:text-white"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.business.name}</p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        {m.business.category?.name ?? "Business"} · {m.role}
                      </p>
                    </div>
                    {isSelected && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 border-t border-slate-200 dark:border-slate-800 pt-1.5">
              <Link
                href="/onboarding"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                Add new business
              </Link>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

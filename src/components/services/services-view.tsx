"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Clock,
  Pencil,
  Plus,
  Power,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteServiceAction,
  toggleServiceActiveAction,
} from "@/lib/actions/services";
import { formatCurrency } from "@/lib/format";
import type { BusinessMemberRole, ServiceRow } from "@/types/database";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/modal";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";
import { ServiceFormModal } from "./service-form-modal";

type StatusFilter = "all" | "active" | "inactive";

export function ServicesView({
  services,
  currency,
  role,
  migrationPending,
}: {
  services: ServiceRow[];
  currency: string;
  role: BusinessMemberRole;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceRow | null>(null);
  const [deletingService, setDeletingService] = useState<ServiceRow | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isMutating, startTransition] = useTransition();

  const canDelete = role === "owner" || role === "admin";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((svc) => {
      if (statusFilter === "active" && !svc.is_active) return false;
      if (statusFilter === "inactive" && svc.is_active) return false;
      if (!q) return true;
      return `${svc.name} ${svc.description}`.toLowerCase().includes(q);
    });
  }, [services, search, statusFilter]);

  const handleToggleActive = (svc: ServiceRow) => {
    setActionError(null);
    startTransition(async () => {
      const res = await toggleServiceActiveAction(svc.id, !svc.is_active);
      if (!res.success) {
        setActionError(res.error ?? "Failed to update service status.");
        return;
      }
      setFeedback(res.message ?? "Service status updated.");
      router.refresh();
    });
  };

  const handleDeleteConfirm = () => {
    if (!deletingService) return;
    setDeleteError(null);
    startTransition(async () => {
      const res = await deleteServiceAction(deletingService.id);
      if (!res.success) {
        setDeleteError(res.error ?? "Unable to delete service.");
        return;
      }
      setFeedback(res.message ?? "Service deleted.");
      setDeletingService(null);
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Services
            </h2>
            <Badge variant="brand">
              {services.filter((s) => s.is_active).length} active
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configure service packages, descriptions, durations, and pricing.
          </p>
        </div>

        <Button
          onClick={() => {
            setEditingService(null);
            setModalOpen(true);
          }}
          disabled={migrationPending}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Add service
        </Button>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {feedback && (
        <Alert variant="success" title="Service catalog updated">
          {feedback}
        </Alert>
      )}
      {actionError && (
        <Alert variant="error" title="Action failed">
          {actionError}
        </Alert>
      )}

      {/* Search & Status Filters */}
      <Card>
        <CardContent className="p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search services by name or description..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80 dark:focus:ring-blue-500/40"
            />
          </div>

          <div className="flex items-center gap-1.5">
            {(["all", "active", "inactive"] as StatusFilter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize transition-colors cursor-pointer ${
                  statusFilter === tab
                    ? "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/15 dark:text-white"
                    : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0C1324] dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Services Grid */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title={search || statusFilter !== "all" ? "No matching services" : "No services yet"}
          description={
            search || statusFilter !== "all"
              ? "Try clearing your search or status filter."
              : "Create your first Car Wash or service package to make it selectable during bookings."
          }
          action={
            !migrationPending && !search && statusFilter === "all" ? (
              <Button
                onClick={() => {
                  setEditingService(null);
                  setModalOpen(true);
                }}
                leftIcon={<Plus className="h-4 w-4" />}
              >
                Add your first service
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((svc) => (
            <Card
              key={svc.id}
              className={`flex flex-col justify-between transition-opacity ${
                svc.is_active ? "" : "opacity-70"
              }`}
            >
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                        {svc.name}
                      </h3>
                      <Badge variant={svc.is_active ? "success" : "default"}>
                        {svc.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                    <p className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400">
                      <Clock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                      {svc.duration_minutes} mins
                    </p>
                  </div>

                  <p className="text-lg font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                    {formatCurrency(svc.price, currency)}
                  </p>
                </div>

                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 min-h-[36px]">
                  {svc.description || "No description provided."}
                </p>

                <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-3">
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => handleToggleActive(svc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <Power className="h-3.5 w-3.5" />
                    {svc.is_active ? "Deactivate" : "Activate"}
                  </button>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingService(svc);
                        setModalOpen(true);
                      }}
                      aria-label={`Edit ${svc.name}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeletingService(svc);
                        }}
                        aria-label={`Delete ${svc.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ServiceFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        service={editingService}
        currency={currency}
        onSaved={() => {
          setFeedback(
            editingService ? "Service updated successfully." : "Service added successfully."
          );
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingService)}
        onClose={() => {
          setDeletingService(null);
          setDeleteError(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Service"
        description={`Delete "${deletingService?.name ?? "this service"}"? If bookings reference this service, deletion will be blocked so historical records stay intact—you can deactivate it instead.`}
        confirmLabel="Delete service"
        isLoading={isMutating}
        error={deleteError}
      />
    </div>
  );
}

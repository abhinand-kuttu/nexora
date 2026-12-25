"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Car,
  Eye,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import {
  deleteCustomerAction,
  setCustomerMarketingConsentAction,
} from "@/lib/actions/customers";
import { formatCurrency, formatShortDate } from "@/lib/format";
import type { BusinessMemberRole, CustomerRow } from "@/types/database";
import type { CustomerWithStats } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/modal";
import { CustomerFormModal } from "./customer-form-modal";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";

function customerMarketingBadge(customer: CustomerWithStats) {
  if (customer.marketing_unsubscribed_at) {
    return <Badge variant="danger">Unsubscribed</Badge>;
  }
  if (customer.marketing_opt_in) {
    return <Badge variant="success">Opted In</Badge>;
  }
  return <Badge variant="default">Not Opted In</Badge>;
}

export function CustomersView({
  customers,
  currency,
  role,
  migrationPending,
}: {
  customers: CustomerWithStats[];
  currency: string;
  role: BusinessMemberRole;
  migrationPending: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(null);
  const [deletingCustomer, setDeletingCustomer] =
    useState<CustomerWithStats | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [togglingConsentId, setTogglingConsentId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [isTogglingConsent, startConsentTransition] = useTransition();

  const canDelete = role === "owner" || role === "admin";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter((c) =>
      [
        c.full_name,
        c.phone,
        c.email ?? "",
        c.vehicle_number,
        c.vehicle_model,
        c.notes,
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [customers, search]);

  const handleOpenAdd = () => {
    setEditingCustomer(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (customer: CustomerWithStats) => {
    setEditingCustomer(customer);
    setModalOpen(true);
  };

  const handleDeleteConfirm = () => {
    if (!deletingCustomer) return;
    setDeleteError(null);
    startDeleteTransition(async () => {
      const result = await deleteCustomerAction(deletingCustomer.id);
      if (!result.success) {
        setDeleteError(result.error ?? "Failed to delete customer.");
        return;
      }
      setFeedback(result.message ?? "Customer deleted.");
      setDeletingCustomer(null);
      router.refresh();
    });
  };

  const handleToggleConsent = (customer: CustomerWithStats) => {
    setConsentError(null);
    setFeedback(null);
    setTogglingConsentId(customer.id);
    startConsentTransition(async () => {
      const result = await setCustomerMarketingConsentAction(
        customer.id,
        !customer.marketing_opt_in
      );
      setTogglingConsentId(null);
      if (!result.success) {
        setConsentError(result.error ?? "Failed to update WhatsApp marketing consent.");
        return;
      }
      setFeedback(result.message ?? "Updated WhatsApp marketing consent.");
      router.refresh();
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Customers
            </h2>
            <Badge variant="brand">{customers.length} total</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage customer profiles, vehicle details, and visit history.
          </p>
        </div>

        <Button
          onClick={handleOpenAdd}
          disabled={migrationPending}
          leftIcon={<Plus className="h-4 w-4" />}
        >
          Add customer
        </Button>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {consentError && (
        <Alert variant="error" title="Could not update marketing consent">
          {consentError}
        </Alert>
      )}

      {feedback && (
        <Alert variant="success" title="Customer updated">
          {feedback}
        </Alert>
      )}

      {/* Search Bar */}
      <Card>
        <CardContent className="p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer name, phone, email, vehicle plate, or model..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80 dark:focus:ring-blue-500/40"
            />
          </div>
        </CardContent>
      </Card>

      {/* Customer List */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={search ? "No matching customers" : "No customers yet"}
          description={
            search
              ? "Try adjusting your search query or add a new customer."
              : "Add your first customer with their phone and vehicle details to start booking services."
          }
          action={
            !migrationPending && !search ? (
              <Button onClick={handleOpenAdd} leftIcon={<Plus className="h-4 w-4" />}>
                Add your first customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Vehicle</th>
                  <th className="px-5 py-3.5">Visits</th>
                  <th className="px-5 py-3.5">Collected</th>
                  <th className="px-5 py-3.5">Last Visit</th>
                  <th className="px-5 py-3.5">WhatsApp Marketing</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {filtered.map((customer) => (
                  <tr
                    key={customer.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                  >
                    <td className="px-5 py-4">
                      <Link
                        href={`/dashboard/customers/${customer.id}`}
                        className="font-medium text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                      >
                        {customer.full_name}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="h-3 w-3" />
                          {customer.phone}
                        </span>
                        {customer.email && (
                          <span className="truncate text-slate-500">
                            · {customer.email}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      {customer.vehicle_number || customer.vehicle_model ? (
                        <div className="space-y-0.5">
                          {customer.vehicle_number && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-blue-700 dark:border-slate-700/80 dark:bg-[#0D1527] dark:text-blue-300">
                              <Car className="h-3 w-3" />
                              {customer.vehicle_number}
                            </span>
                          )}
                          {customer.vehicle_model && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {customer.vehicle_model}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>

                    <td className="px-5 py-4 tabular-nums">
                      <Badge variant={customer.bookingCount > 0 ? "brand" : "default"}>
                        {customer.bookingCount} visits
                      </Badge>
                    </td>

                    <td className="px-5 py-4 font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                      {formatCurrency(customer.totalSpent, currency)}
                    </td>

                    <td className="px-5 py-4 text-xs text-slate-600 dark:text-slate-400">
                      {customer.lastVisitDate
                        ? formatShortDate(customer.lastVisitDate)
                        : "Never"}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        {customerMarketingBadge(customer)}
                        <Button
                          type="button"
                          size="sm"
                          variant={customer.marketing_opt_in ? "outline" : "secondary"}
                          onClick={() => handleToggleConsent(customer)}
                          disabled={migrationPending || isTogglingConsent}
                          isLoading={
                            isTogglingConsent && togglingConsentId === customer.id
                          }
                          loadingText="Saving..."
                        >
                          {customer.marketing_opt_in ? "Unsubscribe" : "Opt In"}
                        </Button>
                      </div>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          href={`/dashboard/customers/${customer.id}`}
                          title="View profile & visit history"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-700 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-blue-500/50 dark:hover:text-white transition-colors"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Profile
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(customer)}
                          title="Edit customer"
                          aria-label={`Edit ${customer.full_name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white transition-colors cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingCustomer(customer);
                            }}
                            title="Delete customer"
                            aria-label={`Delete ${customer.full_name}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-400 dark:hover:border-rose-500/50 dark:hover:bg-rose-500/10 dark:hover:text-rose-300 transition-colors cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <CustomerFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        customer={editingCustomer}
        onSaved={() => {
          setFeedback(
            editingCustomer ? "Customer updated successfully." : "Customer added successfully."
          );
          router.refresh();
        }}
      />

      <ConfirmDialog
        open={Boolean(deletingCustomer)}
        onClose={() => {
          setDeletingCustomer(null);
          setDeleteError(null);
        }}
        onConfirm={handleDeleteConfirm}
        title="Delete Customer"
        description={
          deletingCustomer && deletingCustomer.bookingCount > 0
            ? `${deletingCustomer.full_name} has ${deletingCustomer.bookingCount} recorded booking(s). Deleting customers with booking history is blocked to safeguard your financial and visit records.`
            : `Are you sure you want to permanently delete ${deletingCustomer?.full_name ?? "this customer"}? This action cannot be undone.`
        }
        confirmLabel="Delete customer"
        isLoading={isDeleting}
        error={deleteError}
      />
    </div>
  );
}

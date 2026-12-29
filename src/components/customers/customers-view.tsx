"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarClock,
  CalendarPlus,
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
import type {
  BusinessMemberRole,
  CustomerNotificationChannel,
  CustomerRow,
  ServiceRow,
} from "@/types/database";
import type { BookingWithDetails, CustomerWithStats } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ConfirmDialog } from "@/components/ui/modal";
import { Phase2MigrationNotice } from "@/components/dashboard/phase2-migration-notice";
import { BookingsView } from "@/components/bookings/bookings-view";
import { CustomerFormModal } from "./customer-form-modal";

type UnifiedTab = "customers" | "bookings";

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
  bookings = [],
  services = [],
  timezone = "Asia/Kolkata",
  currency,
  businessName = "",
  notificationChannel = "whatsapp",
  postWashAlertEnabled = true,
  role,
  migrationPending,
  initialTab = "customers",
}: {
  customers: CustomerWithStats[];
  bookings?: BookingWithDetails[];
  services?: ServiceRow[];
  timezone?: string;
  currency: string;
  businessName?: string;
  notificationChannel?: CustomerNotificationChannel;
  postWashAlertEnabled?: boolean;
  role: BusinessMemberRole;
  migrationPending: boolean;
  initialTab?: UnifiedTab;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<UnifiedTab>(initialTab);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<CustomerRow | null>(null);
  const [preselectedCustomerId, setPreselectedCustomerId] = useState<string>("");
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
        c.servicesTaken.join(" "),
      ]
        .join(" ")
        .toLowerCase()
        .includes(q)
    );
  }, [customers, search]);

  const handleOpenEdit = (customer: CustomerWithStats) => {
    setEditingCustomer(customer);
    setPreselectedCustomerId("");
    setModalOpen(true);
  };

  const handleOpenNewBooking = (customerId?: string) => {
    setEditingCustomer(null);
    setPreselectedCustomerId(customerId ?? "");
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
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Customers &amp; Bookings
            </h2>
            <Badge variant="brand">{customers.length} customers</Badge>
            <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
              ·
            </span>
            <Badge variant="default">{bookings.length} bookings</Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage customer profiles, services taken, and appointment bookings.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            onClick={() => handleOpenNewBooking()}
            disabled={migrationPending}
            leftIcon={<CalendarPlus className="h-4 w-4" />}
          >
            New booking
          </Button>
        </div>
      </div>

      {/* Segmented Tab Bar */}
      <div
        role="tablist"
        aria-label="Customers and bookings views"
        className="inline-flex w-full sm:w-auto items-center gap-1 rounded-xl border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-800 dark:bg-[#0B1222]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "customers"}
          onClick={() => setActiveTab("customers")}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeTab === "customers"
              ? "bg-white text-slate-900 shadow-sm dark:bg-[#141E33] dark:text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Customers ({customers.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "bookings"}
          onClick={() => setActiveTab("bookings")}
          className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-all cursor-pointer ${
            activeTab === "bookings"
              ? "bg-white text-slate-900 shadow-sm dark:bg-[#141E33] dark:text-white"
              : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
          }`}
        >
          <CalendarClock className="h-3.5 w-3.5" />
          Bookings ({bookings.length})
        </button>
      </div>

      {migrationPending && <Phase2MigrationNotice />}

      {consentError && (
        <Alert variant="error" title="Could not update marketing consent">
          {consentError}
        </Alert>
      )}

      {feedback && (
        <Alert variant="success" title="Success">
          {feedback}
        </Alert>
      )}

      {activeTab === "customers" ? (
        <>
          {/* Search Bar */}
          <Card>
            <CardContent className="p-4">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by customer name, phone, email, vehicle plate, model, or service..."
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
                  : "Add your first customer with their phone, vehicle details, and optional service booking."
              }
              action={
                !migrationPending && !search ? (
                  <Button
                    onClick={() => handleOpenNewBooking()}
                    leftIcon={<CalendarPlus className="h-4 w-4" />}
                  >
                    Add your first customer
                  </Button>
                ) : undefined
              }
            />
          ) : (
            (() => {
              const renderServicesBadges = (customer: CustomerWithStats) => {
                if (customer.servicesTaken.length === 0) {
                  return (
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      —
                    </span>
                  );
                }
                const visibleServices = customer.servicesTaken.slice(0, 2);
                const remainingServices =
                  customer.servicesTaken.length - visibleServices.length;

                return (
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    title={customer.servicesTaken.join(", ")}
                  >
                    {visibleServices.map((serviceName) => (
                      <span
                        key={serviceName}
                        className="inline-flex items-center rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-medium leading-snug whitespace-normal text-blue-800 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300"
                      >
                        {serviceName}
                      </span>
                    ))}
                    {remainingServices > 0 && (
                      <span className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium leading-snug whitespace-normal text-slate-700 dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-300">
                        +{remainingServices} more
                      </span>
                    )}
                  </div>
                );
              };

              const renderConsentControls = (
                customer: CustomerWithStats,
                layout: "stack" | "row"
              ) => (
                <div
                  className={
                    layout === "stack"
                      ? "flex flex-col items-start gap-1.5"
                      : "flex flex-wrap items-center gap-2"
                  }
                >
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
              );

              const renderActionButtons = (customer: CustomerWithStats) => (
                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenNewBooking(customer.id)}
                    disabled={migrationPending}
                    title={`Book service for ${customer.full_name}`}
                    className="inline-flex h-8 items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:bg-blue-100 disabled:opacity-50 dark:border-blue-500/35 dark:bg-blue-600/20 dark:text-blue-200 dark:hover:bg-blue-600/35 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Book
                  </button>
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
              );

              return (
                <>
                  {/* Mobile Cards */}
                  <div className="md:hidden space-y-3">
                    {filtered.map((customer) => (
                      <Card key={customer.id} className="overflow-hidden">
                        <CardContent className="p-4 space-y-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <Link
                                href={`/dashboard/customers/${customer.id}`}
                                className="text-sm font-semibold text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                              >
                                {customer.full_name}
                              </Link>
                              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                                <span className="inline-flex items-center gap-1 font-mono">
                                  <Phone className="h-3 w-3" />
                                  {customer.phone}
                                </span>
                                {customer.email && (
                                  <span className="truncate text-slate-500">
                                    {customer.email}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="text-right shrink-0 tabular-nums">
                              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                                {formatCurrency(customer.totalSpent, currency)}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {customer.bookingCount} visits · Last:{" "}
                                {customer.lastVisitDate
                                  ? formatShortDate(customer.lastVisitDate)
                                  : "Never"}
                              </p>
                            </div>
                          </div>

                          {(customer.vehicle_number || customer.vehicle_model) && (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              {customer.vehicle_number && (
                                <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-blue-700 dark:border-slate-700/80 dark:bg-[#0D1527] dark:text-blue-300">
                                  <Car className="h-3 w-3" />
                                  {customer.vehicle_number}
                                </span>
                              )}
                              {customer.vehicle_model && (
                                <span className="text-slate-600 dark:text-slate-400">
                                  {customer.vehicle_model}
                                </span>
                              )}
                            </div>
                          )}

                          {customer.servicesTaken.length > 0 && (
                            <div className="space-y-1">
                              <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                Services Taken
                              </p>
                              {renderServicesBadges(customer)}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 pt-3 dark:border-slate-800/80">
                            {renderConsentControls(customer, "row")}
                            {renderActionButtons(customer)}
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <Card className="hidden md:block overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                          <tr>
                            <th className="px-3.5 py-3.5">Customer</th>
                            <th className="px-3.5 py-3.5">Vehicle</th>
                            <th className="px-3.5 py-3.5">Services Taken</th>
                            <th className="px-3.5 py-3.5">Visits &amp; Paid</th>
                            <th className="px-3.5 py-3.5">WhatsApp</th>
                            <th className="px-3.5 py-3.5 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                          {filtered.map((customer) => (
                            <tr
                              key={customer.id}
                              className="hover:bg-slate-50/80 dark:hover:bg-slate-800/25 transition-colors"
                            >
                              <td className="px-3.5 py-3.5">
                                <Link
                                  href={`/dashboard/customers/${customer.id}`}
                                  className="font-medium text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                                >
                                  {customer.full_name}
                                </Link>
                                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                                  <span className="inline-flex items-center gap-1 font-mono whitespace-nowrap">
                                    <Phone className="h-3 w-3" />
                                    {customer.phone}
                                  </span>
                                  {customer.email && (
                                    <span className="truncate max-w-[160px] text-slate-500">
                                      · {customer.email}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-3.5 py-3.5">
                                {customer.vehicle_number || customer.vehicle_model ? (
                                  <div className="space-y-0.5">
                                    {customer.vehicle_number && (
                                      <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-xs text-blue-700 dark:border-slate-700/80 dark:bg-[#0D1527] dark:text-blue-300 whitespace-nowrap">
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
                                  <span className="text-xs text-slate-400 dark:text-slate-500">
                                    —
                                  </span>
                                )}
                              </td>

                              <td className="px-3.5 py-3.5 max-w-[190px]">
                                {renderServicesBadges(customer)}
                              </td>

                              <td className="px-3.5 py-3.5 tabular-nums whitespace-nowrap">
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {customer.bookingCount} visits ·{" "}
                                    {formatCurrency(customer.totalSpent, currency)}
                                  </p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                    Last:{" "}
                                    {customer.lastVisitDate
                                      ? formatShortDate(customer.lastVisitDate)
                                      : "Never"}
                                  </p>
                                </div>
                              </td>

                              <td className="px-3.5 py-3.5">
                                {renderConsentControls(customer, "stack")}
                              </td>

                              <td className="px-3.5 py-3.5 whitespace-nowrap">
                                {renderActionButtons(customer)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                </>
              );
            })()
          )}
        </>
      ) : (
        <BookingsView
          embedded
          bookings={bookings}
          customers={customers}
          services={services}
          timezone={timezone}
          currency={currency}
          businessName={businessName}
          notificationChannel={notificationChannel}
          postWashAlertEnabled={postWashAlertEnabled}
          migrationPending={migrationPending}
          onNewBooking={() => handleOpenNewBooking()}
        />
      )}

      <CustomerFormModal
        open={modalOpen}
        onClose={() => {
          setModalOpen(false);
          setPreselectedCustomerId("");
        }}
        customer={editingCustomer}
        customers={customers}
        defaultSelectedCustomerId={preselectedCustomerId}
        services={services}
        timezone={timezone}
        currency={currency}
        onSaved={(message) => {
          setFeedback(
            message ??
              (editingCustomer
                ? "Customer updated successfully."
                : "Customer added successfully.")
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

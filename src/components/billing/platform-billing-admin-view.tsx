"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  CreditCard,
  FileSpreadsheet,
  IndianRupee,
  Receipt,
  RefreshCw,
  RotateCcw,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import {
  createWalletAdjustmentAction,
  issueWalletRefundAction,
  reconcileRechargeOrderAction,
  saveProviderInvoiceAction,
  updatePricingRateCardAction,
} from "@/lib/actions/billing-admin";
import {
  calculateUsagePriceBreakdown,
  formatInrFromPaise,
} from "@/lib/billing/pricing";
import { formatDateTimeInTimezone, formatShortDate } from "@/lib/format";
import type {
  BusinessSubscriptionStatus,
  ProviderInvoiceStatus,
  RazorpayPaymentPurpose,
  RazorpayPaymentStatus,
  RechargeOrderStatus,
  WalletLedgerDirection,
  WalletLedgerEntryType,
  WhatsAppPricingCategory,
  WhatsAppPricingConfigRow,
  WhatsAppProviderInvoiceRow,
} from "@/types/database";
import type { ActionResult, PlatformBillingAdminData } from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { AdminNav } from "./admin-nav";

type AdminSectionTab =
  | "reconciliation"
  | "refunds"
  | "adjustments"
  | "invoices_rates"
  | "razorpay_payments";

function razorpayPurposeBadge(purpose: RazorpayPaymentPurpose) {
  const map: Record<
    RazorpayPaymentPurpose,
    { variant: BadgeVariant; label: string }
  > = {
    installation_fee: { variant: "brand", label: "Installation Fee" },
    monthly_subscription: {
      variant: "demo",
      label: "Monthly Subscription",
    },
    whatsapp_recharge: { variant: "default", label: "WhatsApp Recharge" },
  };
  const cfg = map[purpose];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function razorpayPaymentStatusBadge(status: RazorpayPaymentStatus) {
  const map: Record<
    RazorpayPaymentStatus,
    { variant: BadgeVariant; label: string }
  > = {
    created: { variant: "default", label: "Created" },
    authorized: { variant: "warning", label: "Authorized" },
    paid: { variant: "success", label: "Paid" },
    failed: { variant: "danger", label: "Failed" },
    refunded: { variant: "brand", label: "Refunded" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function rechargeStatusBadge(status: RechargeOrderStatus) {
  const map: Record<
    RechargeOrderStatus,
    { variant: BadgeVariant; label: string }
  > = {
    created: { variant: "default", label: "Created" },
    pending_verification: {
      variant: "warning",
      label: "Pending Verification",
    },
    paid: { variant: "success", label: "Paid" },
    failed: { variant: "danger", label: "Failed" },
    refunded: { variant: "brand", label: "Refunded" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function subscriptionStatusBadge(status: BusinessSubscriptionStatus) {
  const map: Record<
    BusinessSubscriptionStatus,
    { variant: BadgeVariant; label: string }
  > = {
    active: { variant: "success", label: "Active" },
    pending: { variant: "warning", label: "Pending" },
    trial: { variant: "brand", label: "Trial" },
    past_due: { variant: "danger", label: "Past Due" },
    paused: { variant: "warning", label: "Paused" },
    cancelled: { variant: "default", label: "Cancelled" },
    expired: { variant: "danger", label: "Expired" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function ledgerEntryTypeBadge(entryType: WalletLedgerEntryType) {
  const map: Record<
    WalletLedgerEntryType,
    { variant: BadgeVariant; label: string }
  > = {
    top_up: { variant: "success", label: "Top-Up" },
    usage_deduction: { variant: "brand", label: "Usage" },
    adjustment: { variant: "warning", label: "Adjustment" },
    refund: { variant: "danger", label: "Refund" },
  };
  const cfg = map[entryType];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function invoiceStatusBadge(status: ProviderInvoiceStatus) {
  const map: Record<
    ProviderInvoiceStatus,
    { variant: BadgeVariant; label: string }
  > = {
    draft: { variant: "default", label: "Draft" },
    reconciled: { variant: "brand", label: "Reconciled" },
    paid: { variant: "success", label: "Paid" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function formatCategoryLabel(category: WhatsAppPricingCategory): string {
  switch (category) {
    case "marketing":
      return "Marketing";
    case "utility":
      return "Utility";
    case "authentication":
      return "Authentication";
    case "service":
      return "Service";
  }
}

export function PlatformBillingAdminView({
  data,
  timezone,
  defaultTodayIso,
}: {
  data: PlatformBillingAdminData;
  timezone: string;
  defaultTodayIso: string;
}) {
  const router = useRouter();
  const [activeTab, setActiveTab] =
    useState<AdminSectionTab>("reconciliation");

  const businessMap = useMemo(
    () => new Map(data.businesses.map((b) => [b.id, b])),
    [data.businesses]
  );
  const walletByBusinessMap = useMemo(
    () => new Map(data.wallets.map((w) => [w.business_id, w])),
    [data.wallets]
  );
  const subscriptionByBusinessMap = useMemo(
    () => new Map(data.subscriptions.map((s) => [s.business_id, s])),
    [data.subscriptions]
  );

  const platformTotals = useMemo(() => {
    let totalBalancePaise = 0;
    let totalRechargedPaise = 0;
    let totalUsageDeductedPaise = 0;
    for (const w of data.wallets) {
      totalBalancePaise += w.available_balance_paise;
      totalRechargedPaise += w.total_recharged_paise;
      totalUsageDeductedPaise += w.total_usage_deducted_paise;
    }
    return {
      totalBalancePaise,
      totalRechargedPaise,
      totalUsageDeductedPaise,
    };
  }, [data.wallets]);

  // 1. Recharge Reconciliation state
  const [reconcileOrderId, setReconcileOrderId] = useState<string>(
    data.rechargeOrders[0]?.id ?? ""
  );
  const [reconcilePaymentId, setReconcilePaymentId] = useState<string>("");
  const [reconcileNote, setReconcileNote] = useState<string>("");

  const [reconcileState, reconcileAction, isReconciling] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await reconcileRechargeOrderAction(prev, formData);
      if (res.success) {
        setReconcileNote("");
        setReconcilePaymentId("");
        router.refresh();
      }
      return res;
    },
    null
  );

  // 2. Issue Refund state
  const refundableOrders = useMemo(
    () =>
      data.rechargeOrders.filter(
        (o) =>
          (o.status === "paid" || o.status === "refunded") &&
          o.wallet_credit_paise - o.refunded_paise > 0
      ),
    [data.rechargeOrders]
  );

  const [refundOrderId, setRefundOrderId] = useState<string>(
    refundableOrders[0]?.id ?? ""
  );
  const [refundAmountInr, setRefundAmountInr] = useState<string>(
    refundableOrders[0]
      ? (
          (refundableOrders[0].wallet_credit_paise -
            refundableOrders[0].refunded_paise) /
          100
        ).toFixed(2)
      : ""
  );
  const [refundReason, setRefundReason] = useState<string>("");

  const [refundState, refundAction, isRefunding] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await issueWalletRefundAction(prev, formData);
      if (res.success) {
        setRefundReason("");
        router.refresh();
      }
      return res;
    },
    null
  );

  // 3. Wallet Adjustment state
  const [adjBusinessId, setAdjBusinessId] = useState<string>(
    data.businesses[0]?.id ?? ""
  );
  const [adjDirection, setAdjDirection] =
    useState<WalletLedgerDirection>("credit");
  const [adjAmountInr, setAdjAmountInr] = useState<string>("");
  const [adjReason, setAdjReason] = useState<string>("");

  const [adjState, adjAction, isAdjusting] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await createWalletAdjustmentAction(prev, formData);
      if (res.success) {
        setAdjAmountInr("");
        setAdjReason("");
        router.refresh();
      }
      return res;
    },
    null
  );

  // 4A. Provider Invoice state
  const [editingInvoiceId, setEditingInvoiceId] = useState<string>("");
  const [invoiceNumber, setInvoiceNumber] = useState<string>("");
  const [providerName, setProviderName] = useState<string>(
    "Meta / Solution Partner"
  );
  const [billingPeriodStart, setBillingPeriodStart] =
    useState<string>(defaultTodayIso);
  const [billingPeriodEnd, setBillingPeriodEnd] =
    useState<string>(defaultTodayIso);
  const [providerTotalInr, setProviderTotalInr] = useState<string>("0");
  const [nexoraMarginTotalInr, setNexoraMarginTotalInr] = useState<string>("0");
  const [taxTotalInr, setTaxTotalInr] = useState<string>("0");
  const [nexoraBilledTotalInr, setNexoraBilledTotalInr] = useState<string>("0");
  const [invoiceStatus, setInvoiceStatus] =
    useState<ProviderInvoiceStatus>("draft");
  const [invoiceNotes, setInvoiceNotes] = useState<string>("");

  const loadInvoiceForEdit = (inv: WhatsAppProviderInvoiceRow) => {
    setEditingInvoiceId(inv.id);
    setInvoiceNumber(inv.invoice_number);
    setProviderName(inv.provider_name);
    setBillingPeriodStart(inv.billing_period_start);
    setBillingPeriodEnd(inv.billing_period_end);
    setProviderTotalInr((inv.provider_total_paise / 100).toFixed(2));
    setNexoraMarginTotalInr((inv.nexora_margin_total_paise / 100).toFixed(2));
    setTaxTotalInr((inv.tax_total_paise / 100).toFixed(2));
    setNexoraBilledTotalInr((inv.nexora_billed_total_paise / 100).toFixed(2));
    setInvoiceStatus(inv.status);
    setInvoiceNotes(inv.notes ?? "");
  };

  const resetInvoiceForm = () => {
    setEditingInvoiceId("");
    setInvoiceNumber("");
    setProviderName("Meta / Solution Partner");
    setBillingPeriodStart(defaultTodayIso);
    setBillingPeriodEnd(defaultTodayIso);
    setProviderTotalInr("0");
    setNexoraMarginTotalInr("0");
    setTaxTotalInr("0");
    setNexoraBilledTotalInr("0");
    setInvoiceStatus("draft");
    setInvoiceNotes("");
  };

  const [invoiceState, invoiceAction, isSavingInvoice] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await saveProviderInvoiceAction(prev, formData);
      if (res.success) {
        resetInvoiceForm();
        router.refresh();
      }
      return res;
    },
    null
  );

  // 4B. Rate Card Updater state
  const firstRate = data.pricingConfigs[0];
  const [rateCategory, setRateCategory] = useState<WhatsAppPricingCategory>(
    firstRate?.pricing_category ?? "marketing"
  );
  const [providerCostPaise, setProviderCostPaise] = useState<string>(
    String(firstRate?.provider_cost_paise ?? 80)
  );
  const [serviceMarginBps, setServiceMarginBps] = useState<string>(
    String(firstRate?.service_margin_bps ?? 2000)
  );
  const [gstBps, setGstBps] = useState<string>(
    String(firstRate?.gst_bps ?? 1800)
  );
  const [isDraftRateCard, setIsDraftRateCard] = useState<boolean>(
    firstRate?.is_draft_rate_card ?? true
  );

  const loadRateCardIntoForm = (cfg: WhatsAppPricingConfigRow) => {
    setRateCategory(cfg.pricing_category);
    setProviderCostPaise(String(cfg.provider_cost_paise));
    setServiceMarginBps(String(cfg.service_margin_bps));
    setGstBps(String(cfg.gst_bps));
    setIsDraftRateCard(cfg.is_draft_rate_card);
  };

  const ratePreview = useMemo(
    () =>
      calculateUsagePriceBreakdown({
        providerCostPaise: Number(providerCostPaise) || 0,
        serviceMarginBps: Number(serviceMarginBps) || 0,
        gstBps: Number(gstBps) || 0,
      }),
    [providerCostPaise, serviceMarginBps, gstBps]
  );

  const [rateState, rateAction, isSavingRate] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await updatePricingRateCardAction(prev, formData);
      if (res.success) {
        router.refresh();
      }
      return res;
    },
    null
  );

  return (
    <div className="space-y-6 min-w-0">
      <AdminNav />

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              Platform Billing Admin Console
            </h1>
            <Badge variant="brand">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Verified Platform Admin
            </Badge>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Cross-tenant WhatsApp recharge reconciliation, immutable wallet
            refunds &amp; adjustments, provider invoices, and global rate card
            controls.
          </p>
        </div>
      </div>

      {data.migrationPending && (
        <Alert variant="warning" title="Phase 5 Database Migration Pending">
          Apply{" "}
          <code className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-950 dark:bg-slate-900/80 dark:text-amber-200">
            supabase/migrations/20261225120000_phase5_whatsapp_recharge_billing.sql
          </code>{" "}
          before running billing admin mutations.
        </Alert>
      )}

      {/* Safety Status Badges & Platform Overview KPIs */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Platform Safety Flags &amp; Overview</CardTitle>
              <CardDescription>
                Server-enforced kill switches and aggregated wallet balances
                across {data.businesses.length} business(es).
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  data.platformStatus.whatsappBillingLiveEnabled
                    ? "success"
                    : "warning"
                }
              >
                WHATSAPP_BILLING_LIVE_ENABLED:{" "}
                {data.platformStatus.whatsappBillingLiveEnabled ? "ON" : "OFF"}
              </Badge>
              <Badge
                variant={
                  data.platformStatus.paymentGatewayLiveEnabled
                    ? "success"
                    : "warning"
                }
              >
                PAYMENT_GATEWAY_LIVE_ENABLED:{" "}
                {data.platformStatus.paymentGatewayLiveEnabled ? "ON" : "OFF"}
              </Badge>
              <Badge
                variant={
                  data.platformStatus.razorpayConfigured ? "brand" : "default"
                }
              >
                Razorpay Configured:{" "}
                {data.platformStatus.razorpayConfigured ? "Yes" : "No"}
              </Badge>
              <Badge
                variant={
                  data.platformStatus.razorpayMode === "live"
                    ? "success"
                    : "brand"
                }
              >
                Razorpay Mode:{" "}
                {data.platformStatus.razorpayMode === "live" ? "LIVE" : "TEST"}
              </Badge>
              <Badge
                variant={
                  data.platformStatus.razorpayPlanConfigured
                    ? "success"
                    : "warning"
                }
              >
                Monthly Plan Configured:{" "}
                {data.platformStatus.razorpayPlanConfigured ? "Yes" : "No"}
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-1 dark:border-slate-800 dark:bg-[#090F1D]/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Active Businesses
              </span>
              <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {data.businesses.length}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-1 dark:border-slate-800 dark:bg-[#090F1D]/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Total Wallet Balances
              </span>
              <p className="text-2xl font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
                {formatInrFromPaise(platformTotals.totalBalancePaise)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-1 dark:border-slate-800 dark:bg-[#090F1D]/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Total Recharged
              </span>
              <p className="text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatInrFromPaise(platformTotals.totalRechargedPaise)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 space-y-1 dark:border-slate-800 dark:bg-[#090F1D]/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Total Provider Usage Deducted
              </span>
              <p className="text-2xl font-semibold text-blue-600 dark:text-blue-300 tabular-nums">
                {formatInrFromPaise(platformTotals.totalUsageDeductedPaise)}
              </p>
            </div>
          </div>

          {data.businesses.length === 0 ? (
            <EmptyState
              icon={<Building2 className="h-5 w-5" />}
              title="No Businesses Found"
              description="Workspace businesses and their WhatsApp billing wallets will appear here once provisioned."
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800/80">
              <table className="w-full min-w-[740px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/90 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-3 font-medium">Business</th>
                    <th className="px-4 py-3 font-medium">Subscription</th>
                    <th className="px-4 py-3 font-medium text-right">
                      Available Balance
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      Recharged
                    </th>
                    <th className="px-4 py-3 font-medium text-right">
                      Actual Usage
                    </th>
                    <th className="px-4 py-3 font-medium">Wallet Billing</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                  {data.businesses.map((biz) => {
                    const wallet = walletByBusinessMap.get(biz.id);
                    const sub = subscriptionByBusinessMap.get(biz.id);
                    return (
                      <tr
                        key={biz.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {biz.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {biz.email}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          {sub ? (
                            subscriptionStatusBadge(sub.subscription_status)
                          ) : (
                            <Badge variant="default">Not Created</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {formatInrFromPaise(
                            wallet?.available_balance_paise ?? 0
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                          {formatInrFromPaise(
                            wallet?.total_recharged_paise ?? 0
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                          {formatInrFromPaise(
                            wallet?.total_usage_deducted_paise ?? 0
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {wallet?.live_billing_enabled ? (
                            <Badge variant="success">Live Enabled</Badge>
                          ) : (
                            <Badge variant="warning">Disabled</Badge>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 5 Focused Admin Tabs */}
      <div
        role="tablist"
        aria-label="Platform billing admin operations"
        className="flex flex-wrap gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "reconciliation"}
          onClick={() => setActiveTab("reconciliation")}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === "reconciliation"
              ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          }`}
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          1. Recharge Reconciliation ({data.rechargeOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "refunds"}
          onClick={() => setActiveTab("refunds")}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === "refunds"
              ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          2. Issue Refund ({refundableOrders.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "adjustments"}
          onClick={() => setActiveTab("adjustments")}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === "adjustments"
              ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          }`}
        >
          <Scale className="h-3.5 w-3.5" aria-hidden="true" />
          3. Usage / Ledger Adjustment
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "invoices_rates"}
          onClick={() => setActiveTab("invoices_rates")}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === "invoices_rates"
              ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          }`}
        >
          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          4. Provider Invoices &amp; Rate Card
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "razorpay_payments"}
          onClick={() => setActiveTab("razorpay_payments")}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
            activeTab === "razorpay_payments"
              ? "border-blue-300 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
              : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0B1120] dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
          }`}
        >
          <CreditCard className="h-3.5 w-3.5" aria-hidden="true" />
          5. Razorpay Payments ({data.razorpayPayments.length})
        </button>
      </div>

      {/* Tab 1: Recharge Reconciliation */}
      {activeTab === "reconciliation" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RefreshCw
                  className="h-4 w-4 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                Reconcile Recharge Order
              </CardTitle>
              <CardDescription>
                Record an audit reconciliation note or missing gateway payment
                ID. Wallet credits remain gated by verified webhooks.
              </CardDescription>
            </CardHeader>
            <form action={reconcileAction}>
              <CardContent className="space-y-4">
                {reconcileState?.error && (
                  <Alert variant="error" title="Reconciliation Failed">
                    {reconcileState.error}
                  </Alert>
                )}
                {reconcileState?.success && (
                  <Alert variant="success" title="Reconciliation Recorded">
                    {reconcileState.message}
                  </Alert>
                )}

                <Select
                  name="orderId"
                  required
                  label="Recharge Order"
                  value={reconcileOrderId}
                  onChange={(e) => setReconcileOrderId(e.target.value)}
                  disabled={
                    data.rechargeOrders.length === 0 || data.migrationPending
                  }
                  error={reconcileState?.fieldErrors?.orderId?.[0]}
                  options={
                    data.rechargeOrders.length === 0
                      ? [{ value: "", label: "No recharge orders available" }]
                      : data.rechargeOrders.map((o) => {
                          const bizName =
                            businessMap.get(o.business_id)?.name ??
                            o.business_id.slice(0, 8);
                          return {
                            value: o.id,
                            label: `${bizName} · ${o.gateway_order_id} (${formatInrFromPaise(o.wallet_credit_paise)} · ${o.status})`,
                          };
                        })
                  }
                />

                <Input
                  name="gatewayPaymentId"
                  label="Gateway Payment ID (Optional)"
                  placeholder="pay_..."
                  value={reconcilePaymentId}
                  onChange={(e) => setReconcilePaymentId(e.target.value)}
                  disabled={data.migrationPending}
                  error={reconcileState?.fieldErrors?.gatewayPaymentId?.[0]}
                  hint="Recorded only if the order does not already have a payment ID."
                />

                <Textarea
                  name="note"
                  required
                  rows={3}
                  label="Reconciliation Note"
                  placeholder="Verified against Razorpay settlement batch #..."
                  value={reconcileNote}
                  onChange={(e) => setReconcileNote(e.target.value)}
                  disabled={data.migrationPending}
                  error={reconcileState?.fieldErrors?.note?.[0]}
                  hint="5 to 500 characters."
                />
              </CardContent>
              <CardFooter>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Auditable admin action
                </span>
                <Button
                  type="submit"
                  disabled={
                    !reconcileOrderId || data.migrationPending || isReconciling
                  }
                  isLoading={isReconciling}
                  loadingText="Recording..."
                >
                  Save Reconciliation
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="lg:col-span-7 min-w-0">
            <CardHeader>
              <CardTitle>Recent Recharge Orders Across Businesses</CardTitle>
              <CardDescription>
                Select any order to load it into the reconciliation form.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {data.rechargeOrders.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<CreditCard className="h-5 w-5" />}
                    title="No Recharge Orders"
                    description="Recharge orders across tenant workspaces will appear here once initiated."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[680px] text-left text-xs">
                    <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Business</th>
                        <th className="px-4 py-3 font-medium">Order / Payment</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Amount
                        </th>
                        <th className="px-4 py-3 font-medium">Status</th>
                        <th className="px-4 py-3 font-medium">Reconciled</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                      {data.rechargeOrders.map((order) => {
                        const biz = businessMap.get(order.business_id);
                        return (
                          <tr
                            key={order.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {biz?.name ?? order.business_id.slice(0, 8)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDateTimeInTimezone(
                                  order.created_at,
                                  timezone
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 font-mono">
                              <div className="text-slate-800 dark:text-slate-200">
                                {order.gateway_order_id}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {order.gateway_payment_id ?? "No payment ID"}
                              </div>
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                              {formatInrFromPaise(order.wallet_credit_paise)}
                            </td>
                            <td className="px-4 py-3">
                              {rechargeStatusBadge(order.status)}
                            </td>
                            <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-[180px]">
                              {order.reconciled_at ? (
                                <div className="space-y-0.5">
                                  <div className="text-slate-700 dark:text-slate-300">
                                    {formatDateTimeInTimezone(
                                      order.reconciled_at,
                                      timezone
                                    )}
                                  </div>
                                  {order.reconciliation_note && (
                                    <div className="truncate text-[11px]">
                                      {order.reconciliation_note}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setReconcileOrderId(order.id);
                                  setReconcilePaymentId(
                                    order.gateway_payment_id ?? ""
                                  );
                                  setReconcileNote(
                                    order.reconciliation_note ?? ""
                                  );
                                }}
                              >
                                Select
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 2: Issue Refund */}
      {activeTab === "refunds" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <RotateCcw
                  className="h-4 w-4 text-rose-600 dark:text-rose-400"
                  aria-hidden="true"
                />
                Issue Immutable Wallet Refund
              </CardTitle>
              <CardDescription>
                Debits the business wallet via an immutable{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                  refund
                </code>{" "}
                ledger entry for a settled paid recharge order.
              </CardDescription>
            </CardHeader>
            <form action={refundAction}>
              <CardContent className="space-y-4">
                {refundState?.error && (
                  <Alert variant="error" title="Refund Failed">
                    {refundState.error}
                  </Alert>
                )}
                {refundState?.success && (
                  <Alert variant="success" title="Refund Recorded">
                    {refundState.message}
                  </Alert>
                )}

                <Select
                  name="orderId"
                  required
                  label="Paid Recharge Order"
                  value={refundOrderId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setRefundOrderId(nextId);
                    const target = refundableOrders.find(
                      (o) => o.id === nextId
                    );
                    if (target) {
                      setRefundAmountInr(
                        (
                          (target.wallet_credit_paise - target.refunded_paise) /
                          100
                        ).toFixed(2)
                      );
                    }
                  }}
                  disabled={
                    refundableOrders.length === 0 || data.migrationPending
                  }
                  error={refundState?.fieldErrors?.orderId?.[0]}
                  options={
                    refundableOrders.length === 0
                      ? [
                          {
                            value: "",
                            label: "No paid refundable orders available",
                          },
                        ]
                      : refundableOrders.map((o) => {
                          const bizName =
                            businessMap.get(o.business_id)?.name ??
                            o.business_id.slice(0, 8);
                          const remaining =
                            o.wallet_credit_paise - o.refunded_paise;
                          return {
                            value: o.id,
                            label: `${bizName} · ${o.gateway_order_id} (Refundable: ${formatInrFromPaise(remaining)})`,
                          };
                        })
                  }
                />

                <Input
                  name="refundAmountInr"
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={100000}
                  required
                  label="Refund Amount (INR)"
                  placeholder="500.00"
                  value={refundAmountInr}
                  onChange={(e) => setRefundAmountInr(e.target.value)}
                  leftIcon={<IndianRupee className="h-4 w-4" />}
                  disabled={
                    refundableOrders.length === 0 || data.migrationPending
                  }
                  error={refundState?.fieldErrors?.refundAmountInr?.[0]}
                />

                <Textarea
                  name="reason"
                  required
                  rows={3}
                  label="Refund Reason"
                  placeholder="Duplicate payment refunded via Razorpay dashboard..."
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  disabled={
                    refundableOrders.length === 0 || data.migrationPending
                  }
                  error={refundState?.fieldErrors?.reason?.[0]}
                  hint="5 to 300 characters. Permanently recorded on the ledger."
                />
              </CardContent>
              <CardFooter>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Creates an immutable debit entry
                </span>
                <Button
                  type="submit"
                  variant="danger"
                  disabled={
                    refundableOrders.length === 0 ||
                    !refundOrderId ||
                    data.migrationPending ||
                    isRefunding
                  }
                  isLoading={isRefunding}
                  loadingText="Recording Refund..."
                >
                  Issue Wallet Refund
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="lg:col-span-7 min-w-0">
            <CardHeader>
              <CardTitle>Refundable Paid Orders</CardTitle>
              <CardDescription>
                Only orders with status{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                  paid
                </code>{" "}
                and remaining refundable balance are eligible.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {refundableOrders.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<RotateCcw className="h-5 w-5" />}
                    title="No Refundable Paid Orders"
                    description="Paid recharge orders with remaining refundable wallet credit will appear here."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Business</th>
                        <th className="px-4 py-3 font-medium">Gateway Order</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Credited
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Refunded
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Remaining
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                      {refundableOrders.map((order) => {
                        const remainingPaise =
                          order.wallet_credit_paise - order.refunded_paise;
                        const biz = businessMap.get(order.business_id);
                        return (
                          <tr
                            key={order.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                              {biz?.name ?? order.business_id.slice(0, 8)}
                            </td>
                            <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300">
                              {order.gateway_order_id}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {formatInrFromPaise(order.wallet_credit_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-rose-600 dark:text-rose-300">
                              {formatInrFromPaise(order.refunded_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                              {formatInrFromPaise(remainingPaise)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setRefundOrderId(order.id);
                                  setRefundAmountInr(
                                    (remainingPaise / 100).toFixed(2)
                                  );
                                }}
                              >
                                Select
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 3: Usage / Ledger Adjustment */}
      {activeTab === "adjustments" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <Card className="lg:col-span-5 min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Scale
                  className="h-4 w-4 text-amber-600 dark:text-amber-400"
                  aria-hidden="true"
                />
                Append Wallet Ledger Adjustment
              </CardTitle>
              <CardDescription>
                Appends an immutable{" "}
                <code className="rounded bg-slate-100 px-1 py-0.5 text-slate-800 dark:bg-slate-800/80 dark:text-slate-300">
                  adjustment
                </code>{" "}
                credit or debit entry to a business&apos;s wallet ledger.
              </CardDescription>
            </CardHeader>
            <form action={adjAction}>
              <CardContent className="space-y-4">
                {adjState?.error && (
                  <Alert variant="error" title="Adjustment Failed">
                    {adjState.error}
                  </Alert>
                )}
                {adjState?.success && (
                  <Alert variant="success" title="Adjustment Appended">
                    {adjState.message}
                  </Alert>
                )}

                <Select
                  name="businessId"
                  required
                  label="Target Business"
                  value={adjBusinessId}
                  onChange={(e) => setAdjBusinessId(e.target.value)}
                  disabled={
                    data.businesses.length === 0 || data.migrationPending
                  }
                  error={adjState?.fieldErrors?.businessId?.[0]}
                  options={
                    data.businesses.length === 0
                      ? [{ value: "", label: "No businesses available" }]
                      : data.businesses.map((b) => ({
                          value: b.id,
                          label: `${b.name} (${formatInrFromPaise(walletByBusinessMap.get(b.id)?.available_balance_paise ?? 0)})`,
                        }))
                  }
                />

                <Select
                  name="direction"
                  required
                  label="Direction"
                  value={adjDirection}
                  onChange={(e) =>
                    setAdjDirection(e.target.value as WalletLedgerDirection)
                  }
                  disabled={data.migrationPending}
                  error={adjState?.fieldErrors?.direction?.[0]}
                  options={[
                    { value: "credit", label: "Credit (+) — Add funds" },
                    { value: "debit", label: "Debit (-) — Deduct funds" },
                  ]}
                />

                <Input
                  name="amountInr"
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={100000}
                  required
                  label="Amount (INR)"
                  placeholder="250.00"
                  value={adjAmountInr}
                  onChange={(e) => setAdjAmountInr(e.target.value)}
                  leftIcon={<IndianRupee className="h-4 w-4" />}
                  disabled={data.migrationPending}
                  error={adjState?.fieldErrors?.amountInr?.[0]}
                  hint="Greater than ₹0 and at most ₹1,00,000."
                />

                <Textarea
                  name="reason"
                  required
                  rows={3}
                  label="Description / Reason"
                  placeholder="Promotional onboarding credit or manual Meta invoice correction..."
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  disabled={data.migrationPending}
                  error={adjState?.fieldErrors?.reason?.[0]}
                  hint="5 to 300 characters."
                />
              </CardContent>
              <CardFooter>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Append-only ledger write
                </span>
                <Button
                  type="submit"
                  disabled={
                    !adjBusinessId || data.migrationPending || isAdjusting
                  }
                  isLoading={isAdjusting}
                  loadingText="Appending..."
                >
                  Append Ledger Entry
                </Button>
              </CardFooter>
            </form>
          </Card>

          <Card className="lg:col-span-7 min-w-0">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Recent Global Wallet Ledger</CardTitle>
                  <CardDescription>
                    Most recent append-only ledger entries across all
                    businesses.
                  </CardDescription>
                </div>
                <Badge variant="brand">Immutable Audit Log</Badge>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {data.ledgerEntries.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<Wallet className="h-5 w-5" />}
                    title="No Ledger Entries Yet"
                    description="Adjustments, refunds, top-ups, and usage deductions across businesses will appear here."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[700px] text-left text-xs">
                    <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                      <tr>
                        <th className="px-4 py-3 font-medium">Business</th>
                        <th className="px-4 py-3 font-medium">Type</th>
                        <th className="px-4 py-3 font-medium text-right">
                          Amount
                        </th>
                        <th className="px-4 py-3 font-medium text-right">
                          Balance After
                        </th>
                        <th className="px-4 py-3 font-medium">Description</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                      {data.ledgerEntries.map((entry) => {
                        const biz = businessMap.get(entry.business_id);
                        return (
                          <tr
                            key={entry.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {biz?.name ?? entry.business_id.slice(0, 8)}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatDateTimeInTimezone(
                                  entry.created_at,
                                  timezone
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {ledgerEntryTypeBadge(entry.entry_type)}
                            </td>
                            <td
                              className={`px-4 py-3 text-right font-mono font-semibold ${
                                entry.direction === "credit"
                                  ? "text-emerald-600 dark:text-emerald-300"
                                  : "text-rose-600 dark:text-rose-300"
                              }`}
                            >
                              {entry.direction === "credit" ? "+" : "-"}
                              {formatInrFromPaise(entry.amount_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-900 dark:text-white">
                              {formatInrFromPaise(entry.balance_after_paise)}
                            </td>
                            <td className="px-4 py-3 text-slate-700 dark:text-slate-300 max-w-[240px]">
                              {entry.description || "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Tab 4: Provider Invoices & Rate Card */}
      {activeTab === "invoices_rates" && (
        <div className="space-y-6">
          {/* Provider Invoices */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5 min-w-0">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Receipt
                        className="h-4 w-4 text-blue-600 dark:text-blue-400"
                        aria-hidden="true"
                      />
                      {editingInvoiceId
                        ? "Edit Provider Invoice"
                        : "Record Provider Invoice"}
                    </CardTitle>
                    <CardDescription>
                      Track Meta / Solution Partner wholesale bills vs. Nexora
                      margin and GST.
                    </CardDescription>
                  </div>
                  {editingInvoiceId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={resetInvoiceForm}
                    >
                      New Invoice
                    </Button>
                  )}
                </div>
              </CardHeader>

              <form action={invoiceAction}>
                <CardContent className="space-y-4">
                  {invoiceState?.error && (
                    <Alert variant="error" title="Could Not Save Invoice">
                      {invoiceState.error}
                    </Alert>
                  )}
                  {invoiceState?.success && (
                    <Alert variant="success" title="Invoice Saved">
                      {invoiceState.message}
                    </Alert>
                  )}

                  {editingInvoiceId && (
                    <input
                      type="hidden"
                      name="invoiceId"
                      value={editingInvoiceId}
                    />
                  )}

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      name="invoiceNumber"
                      required
                      label="Invoice Number"
                      placeholder="META-2026-12"
                      value={invoiceNumber}
                      onChange={(e) => setInvoiceNumber(e.target.value)}
                      disabled={data.migrationPending}
                      error={invoiceState?.fieldErrors?.invoiceNumber?.[0]}
                    />
                    <Input
                      name="providerName"
                      required
                      label="Provider Name"
                      value={providerName}
                      onChange={(e) => setProviderName(e.target.value)}
                      disabled={data.migrationPending}
                      error={invoiceState?.fieldErrors?.providerName?.[0]}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      name="billingPeriodStart"
                      type="date"
                      required
                      label="Period Start"
                      value={billingPeriodStart}
                      onChange={(e) => setBillingPeriodStart(e.target.value)}
                      disabled={data.migrationPending}
                      error={
                        invoiceState?.fieldErrors?.billingPeriodStart?.[0]
                      }
                    />
                    <Input
                      name="billingPeriodEnd"
                      type="date"
                      required
                      label="Period End"
                      value={billingPeriodEnd}
                      onChange={(e) => setBillingPeriodEnd(e.target.value)}
                      disabled={data.migrationPending}
                      error={invoiceState?.fieldErrors?.billingPeriodEnd?.[0]}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      name="providerTotalInr"
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      label="Provider Total (INR)"
                      value={providerTotalInr}
                      onChange={(e) => setProviderTotalInr(e.target.value)}
                      disabled={data.migrationPending}
                      error={invoiceState?.fieldErrors?.providerTotalInr?.[0]}
                    />
                    <Input
                      name="nexoraMarginTotalInr"
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      label="Nexora Margin (INR)"
                      value={nexoraMarginTotalInr}
                      onChange={(e) => setNexoraMarginTotalInr(e.target.value)}
                      disabled={data.migrationPending}
                      error={
                        invoiceState?.fieldErrors?.nexoraMarginTotalInr?.[0]
                      }
                    />
                    <Input
                      name="taxTotalInr"
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      label="Tax / GST Total (INR)"
                      value={taxTotalInr}
                      onChange={(e) => setTaxTotalInr(e.target.value)}
                      disabled={data.migrationPending}
                      error={invoiceState?.fieldErrors?.taxTotalInr?.[0]}
                    />
                    <Input
                      name="nexoraBilledTotalInr"
                      type="number"
                      step="0.01"
                      min={0}
                      required
                      label="Billed Total (INR)"
                      value={nexoraBilledTotalInr}
                      onChange={(e) => setNexoraBilledTotalInr(e.target.value)}
                      disabled={data.migrationPending}
                      error={
                        invoiceState?.fieldErrors?.nexoraBilledTotalInr?.[0]
                      }
                    />
                  </div>

                  <Select
                    name="status"
                    required
                    label="Invoice Status"
                    value={invoiceStatus}
                    onChange={(e) =>
                      setInvoiceStatus(e.target.value as ProviderInvoiceStatus)
                    }
                    disabled={data.migrationPending}
                    error={invoiceState?.fieldErrors?.status?.[0]}
                    options={[
                      { value: "draft", label: "Draft" },
                      { value: "reconciled", label: "Reconciled" },
                      { value: "paid", label: "Paid" },
                    ]}
                  />

                  <Textarea
                    name="notes"
                    rows={2}
                    label="Notes (Optional)"
                    value={invoiceNotes}
                    onChange={(e) => setInvoiceNotes(e.target.value)}
                    disabled={data.migrationPending}
                    error={invoiceState?.fieldErrors?.notes?.[0]}
                  />
                </CardContent>

                <CardFooter>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    {editingInvoiceId
                      ? "Updating existing invoice"
                      : "Creates new invoice record"}
                  </span>
                  <Button
                    type="submit"
                    disabled={data.migrationPending || isSavingInvoice}
                    isLoading={isSavingInvoice}
                    loadingText="Saving..."
                  >
                    {editingInvoiceId ? "Update Invoice" : "Save Invoice"}
                  </Button>
                </CardFooter>
              </form>
            </Card>

            <Card className="lg:col-span-7 min-w-0">
              <CardHeader>
                <CardTitle>Recorded Provider Invoices</CardTitle>
                <CardDescription>
                  Click Edit to update totals or mark an invoice as reconciled /
                  paid.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {data.providerInvoices.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={<Receipt className="h-5 w-5" />}
                      title="No Provider Invoices Recorded"
                      description="Wholesale Meta or Solution Partner invoices will appear here once recorded."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[700px] text-left text-xs">
                      <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Invoice #</th>
                          <th className="px-4 py-3 font-medium">Period</th>
                          <th className="px-4 py-3 font-medium text-right">
                            Provider
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            Margin
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            Tax
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            Billed
                          </th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium text-right">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                        {data.providerInvoices.map((inv) => (
                          <tr
                            key={inv.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                          >
                            <td className="px-4 py-3">
                              <div className="font-mono font-medium text-slate-900 dark:text-slate-100">
                                {inv.invoice_number}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                {inv.provider_name}
                              </div>
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                              {formatShortDate(inv.billing_period_start)} –{" "}
                              {formatShortDate(inv.billing_period_end)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {formatInrFromPaise(inv.provider_total_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {formatInrFromPaise(inv.nexora_margin_total_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                              {formatInrFromPaise(inv.tax_total_paise)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                              {formatInrFromPaise(inv.nexora_billed_total_paise)}
                            </td>
                            <td className="px-4 py-3">
                              {invoiceStatusBadge(inv.status)}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => loadInvoiceForEdit(inv)}
                              >
                                Edit
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Global Rate Card Updater */}
          <div className="grid gap-6 lg:grid-cols-12">
            <Card className="lg:col-span-5 min-w-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal
                    className="h-4 w-4 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                  Update Per-Category Rate Card
                </CardTitle>
                <CardDescription>
                  Update global Meta provider cost (paise), Nexora margin (bps),
                  and GST (bps).
                </CardDescription>
              </CardHeader>

              <form action={rateAction}>
                <CardContent className="space-y-4">
                  {rateState?.error && (
                    <Alert variant="error" title="Could Not Update Rate Card">
                      {rateState.error}
                    </Alert>
                  )}
                  {rateState?.success && (
                    <Alert variant="success" title="Rate Card Updated">
                      {rateState.message}
                    </Alert>
                  )}

                  <Select
                    name="pricingCategory"
                    required
                    label="WhatsApp Pricing Category"
                    value={rateCategory}
                    onChange={(e) => {
                      const nextCat = e.target.value as WhatsAppPricingCategory;
                      setRateCategory(nextCat);
                      const match = data.pricingConfigs.find(
                        (c) => c.pricing_category === nextCat
                      );
                      if (match) {
                        loadRateCardIntoForm(match);
                      }
                    }}
                    disabled={data.migrationPending}
                    error={rateState?.fieldErrors?.pricingCategory?.[0]}
                    options={[
                      { value: "marketing", label: "Marketing" },
                      { value: "utility", label: "Utility" },
                      { value: "authentication", label: "Authentication" },
                      { value: "service", label: "Service" },
                    ]}
                  />

                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      name="providerCostPaise"
                      type="number"
                      step="1"
                      min={0}
                      max={100000}
                      required
                      label="Provider Cost (paise)"
                      value={providerCostPaise}
                      onChange={(e) => setProviderCostPaise(e.target.value)}
                      disabled={data.migrationPending}
                      error={rateState?.fieldErrors?.providerCostPaise?.[0]}
                      hint="e.g. 80 = ₹0.80"
                    />
                    <Input
                      name="serviceMarginBps"
                      type="number"
                      step="1"
                      min={0}
                      max={10000}
                      required
                      label="Margin (bps)"
                      value={serviceMarginBps}
                      onChange={(e) => setServiceMarginBps(e.target.value)}
                      disabled={data.migrationPending}
                      error={rateState?.fieldErrors?.serviceMarginBps?.[0]}
                      hint="2000 = 20.00%"
                    />
                    <Input
                      name="gstBps"
                      type="number"
                      step="1"
                      min={0}
                      max={5000}
                      required
                      label="GST (bps)"
                      value={gstBps}
                      onChange={(e) => setGstBps(e.target.value)}
                      disabled={data.migrationPending}
                      error={rateState?.fieldErrors?.gstBps?.[0]}
                      hint="1800 = 18.00%"
                    />
                  </div>

                  <input
                    type="hidden"
                    name="isDraftRateCard"
                    value={isDraftRateCard ? "true" : "false"}
                  />

                  <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3 cursor-pointer dark:border-slate-800 dark:bg-[#090F1D]/70">
                    <input
                      type="checkbox"
                      checked={isDraftRateCard}
                      onChange={(e) => setIsDraftRateCard(e.target.checked)}
                      disabled={data.migrationPending}
                      className="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 focus:ring-blue-500/50 dark:border-slate-600 dark:bg-[#0B1222]"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                        Mark as Draft Reference Rate Card
                      </span>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Uncheck only after finalizing official Meta / Solution
                        Partner pricing.
                      </span>
                    </div>
                  </label>

                  <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 text-xs space-y-1.5 dark:border-slate-800 dark:bg-[#090F1D]/80">
                    <div className="font-medium text-slate-900 dark:text-slate-200">
                      Live Charge Preview ({formatCategoryLabel(rateCategory)})
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-slate-500 dark:text-slate-400">
                      <span>
                        Meta:{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {formatInrFromPaise(ratePreview.providerCostPaise)}
                        </strong>
                      </span>
                      <span>
                        Margin:{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {formatInrFromPaise(ratePreview.serviceMarginPaise)}
                        </strong>
                      </span>
                      <span>
                        GST:{" "}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {formatInrFromPaise(ratePreview.taxPaise)}
                        </strong>
                      </span>
                      <span>
                        Final:{" "}
                        <strong className="text-slate-950 dark:text-white">
                          {formatInrFromPaise(ratePreview.finalChargePaise)}
                        </strong>
                      </span>
                    </div>
                  </div>
                </CardContent>

                <CardFooter>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Applies to future calculations
                  </span>
                  <Button
                    type="submit"
                    disabled={data.migrationPending || isSavingRate}
                    isLoading={isSavingRate}
                    loadingText="Updating..."
                  >
                    Update Rate Card
                  </Button>
                </CardFooter>
              </form>
            </Card>

            <Card className="lg:col-span-7 min-w-0">
              <CardHeader>
                <CardTitle>Current Global Rate Card Configuration</CardTitle>
                <CardDescription>
                  Click Load to inspect or modify a category&apos;s pricing
                  parameters.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {data.pricingConfigs.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      icon={<FileSpreadsheet className="h-5 w-5" />}
                      title="No Rate Card Rows Found"
                      description="Run the Phase 5 migration to seed default WhatsApp category rate cards."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Category</th>
                          <th className="px-4 py-3 font-medium text-right">
                            Meta Cost
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            Margin
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            GST
                          </th>
                          <th className="px-4 py-3 font-medium text-right">
                            Final Charge
                          </th>
                          <th className="px-4 py-3 font-medium">Status</th>
                          <th className="px-4 py-3 font-medium text-right">
                            Action
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                        {data.pricingConfigs.map((cfg) => {
                          const b = calculateUsagePriceBreakdown({
                            providerCostPaise: cfg.provider_cost_paise,
                            serviceMarginBps: cfg.service_margin_bps,
                            gstBps: cfg.gst_bps,
                          });
                          return (
                            <tr
                              key={cfg.id}
                              className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                            >
                              <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
                                {formatCategoryLabel(cfg.pricing_category)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                                {formatInrFromPaise(b.providerCostPaise)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                                {(cfg.service_margin_bps / 100).toFixed(2)}%
                              </td>
                              <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-300">
                                {(cfg.gst_bps / 100).toFixed(2)}%
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white">
                                {formatInrFromPaise(b.finalChargePaise)}
                              </td>
                              <td className="px-4 py-3">
                                {cfg.is_draft_rate_card ? (
                                  <Badge variant="warning">Draft</Badge>
                                ) : (
                                  <Badge variant="success">Active</Badge>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => loadRateCardIntoForm(cfg)}
                                >
                                  Load
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Tab 5: Cross-Tenant Razorpay Payments */}
      {activeTab === "razorpay_payments" && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard
                    className="h-4 w-4 text-blue-600 dark:text-blue-400"
                    aria-hidden="true"
                  />
                  Razorpay Payments ({data.razorpayPayments.length})
                </CardTitle>
                <CardDescription>
                  Cross-tenant audit log for Installation Fees (₹10,000),
                  Monthly Subscriptions (₹2,499/mo), and WhatsApp Recharges.
                </CardDescription>
              </div>
              <Badge
                variant={
                  data.platformStatus.razorpayMode === "live"
                    ? "success"
                    : "brand"
                }
              >
                Mode:{" "}
                {data.platformStatus.razorpayMode === "live" ? "LIVE" : "TEST"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {data.razorpayPayments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<CreditCard className="h-5 w-5" />}
                  title="No Razorpay Payments Yet"
                  description="Installation fees, monthly subscriptions, and WhatsApp wallet recharge orders will appear here once initiated."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-y border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-3 font-medium">Business</th>
                      <th className="px-3 py-3 font-medium">Purpose</th>
                      <th className="px-3 py-3 font-medium">
                        Order / Subscription ID
                      </th>
                      <th className="px-3 py-3 font-medium">Payment ID</th>
                      <th className="px-3 py-3 font-medium text-right">
                        Amount
                      </th>
                      <th className="px-3 py-3 font-medium">Verification</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 font-medium">Created</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                    {data.razorpayPayments.map((payment) => {
                      const biz = businessMap.get(payment.business_id);
                      const orderOrSubId =
                        payment.gateway_order_id ??
                        payment.gateway_subscription_id ??
                        "—";
                      return (
                        <tr
                          key={payment.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="px-3 py-3 max-w-[170px]">
                            <div className="truncate font-medium text-slate-900 dark:text-slate-100">
                              {biz?.name ?? payment.business_id.slice(0, 8)}
                            </div>
                            {biz?.email && (
                              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                {biz.email}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {razorpayPurposeBadge(payment.purpose)}
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-slate-800 dark:text-slate-200 max-w-[140px]">
                            <span className="block truncate" title={orderOrSubId}>
                              {orderOrSubId}
                            </span>
                          </td>
                          <td className="px-3 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 max-w-[130px]">
                            <span
                              className="block truncate"
                              title={payment.gateway_payment_id ?? undefined}
                            >
                              {payment.gateway_payment_id ?? "—"}
                            </span>
                          </td>
                          <td className="px-3 py-3 text-right font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            {formatInrFromPaise(payment.amount_paise)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {payment.webhook_verified ? (
                              <Badge variant="success">Webhook Verified</Badge>
                            ) : (
                              <Badge variant="warning">Awaiting Webhook</Badge>
                            )}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap">
                            {razorpayPaymentStatusBadge(payment.status)}
                          </td>
                          <td className="px-3 py-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                            {formatDateTimeInTimezone(
                              payment.created_at,
                              timezone
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

import "server-only";

import { io } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { checkPlatformAdminAccess } from "@/lib/billing/admin";
import { getBillingPlatformStatus } from "@/lib/billing/config";
import {
  computeEstimatedPendingUsage,
  computeEstimatedRemainingBalancePaise,
} from "@/lib/billing/pricing";
import type {
  BusinessSubscriptionRow,
  RazorpayPaymentRow,
  WhatsAppBillingWalletRow,
  WhatsAppPricingConfigRow,
  WhatsAppProviderInvoiceRow,
  WhatsAppProviderUsageEventRow,
  WhatsAppRechargeOrderRow,
  WhatsAppWalletLedgerRow,
} from "@/types/database";
import type {
  BusinessBillingDashboardData,
  PlatformBillingAdminData,
  PlatformBillingBusinessSummary,
} from "@/types/nexora";

function isMissingPhase5TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    error.code === "PGRST204" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

export async function getBusinessBillingDashboardData(
  businessId: string
): Promise<BusinessBillingDashboardData> {
  await io();
  const supabase = await createServerSupabaseClient();
  const platformStatus = getBillingPlatformStatus();

  const [
    subscriptionRes,
    walletRes,
    pricingRes,
    ordersRes,
    razorpayPaymentsRes,
    ledgerRes,
    usageRes,
    allBilledUsageIdsRes,
    marketingLogsRes,
    reportLogsRes,
  ] = await Promise.all([
    supabase
      .from("business_subscriptions")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("whatsapp_billing_wallets")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("whatsapp_pricing_configs")
      .select("*")
      .order("pricing_category", { ascending: true }),
    supabase
      .from("whatsapp_recharge_orders")
      .select("*")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("razorpay_payments")
      .select("*")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("whatsapp_wallet_ledger")
      .select("*")
      .eq("business_id", businessId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("whatsapp_provider_usage_events")
      .select("*")
      .eq("business_id", businessId)
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase
      .from("whatsapp_provider_usage_events")
      .select("provider_message_id")
      .eq("business_id", businessId),
    supabase
      .from("marketing_message_logs")
      .select("provider_message_id")
      .eq("business_id", businessId)
      .in("status", ["sent", "delivered"])
      .not("provider_message_id", "is", null),
    supabase
      .from("whatsapp_report_logs")
      .select("provider_message_id")
      .eq("business_id", businessId)
      .eq("status", "sent")
      .not("provider_message_id", "is", null),
  ]);

  if (
    isMissingPhase5TableError(subscriptionRes.error) ||
    isMissingPhase5TableError(walletRes.error) ||
    isMissingPhase5TableError(pricingRes.error) ||
    isMissingPhase5TableError(ordersRes.error) ||
    isMissingPhase5TableError(ledgerRes.error) ||
    isMissingPhase5TableError(usageRes.error)
  ) {
    const emptyEstimated = computeEstimatedPendingUsage({}, []);
    return {
      businessId,
      subscription: null,
      wallet: null,
      pricingConfigs: [],
      rechargeOrders: [],
      razorpayPayments: [],
      ledgerEntries: [],
      usageEvents: [],
      estimatedPendingUsage: emptyEstimated,
      estimatedRemainingBalancePaise: 0,
      platformStatus,
      migrationPending: true,
    };
  }

  if (subscriptionRes.error) throw new Error(subscriptionRes.error.message);
  if (walletRes.error) throw new Error(walletRes.error.message);
  if (pricingRes.error) throw new Error(pricingRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  if (ledgerRes.error) throw new Error(ledgerRes.error.message);
  if (usageRes.error) throw new Error(usageRes.error.message);
  if (
    razorpayPaymentsRes.error &&
    !isMissingPhase5TableError(razorpayPaymentsRes.error)
  ) {
    throw new Error(razorpayPaymentsRes.error.message);
  }

  const pricingConfigs: WhatsAppPricingConfigRow[] = pricingRes.data ?? [];
  const wallet: WhatsAppBillingWalletRow | null = walletRes.data ?? null;

  const billedMessageIds = new Set(
    (allBilledUsageIdsRes.data ?? [])
      .map((row) => row.provider_message_id)
      .filter(Boolean)
  );

  let unbilledMarketingCount = 0;
  if (!marketingLogsRes.error) {
    const seenMarketing = new Set<string>();
    for (const row of marketingLogsRes.data ?? []) {
      const msgId = (row.provider_message_id ?? "").trim();
      if (!msgId || billedMessageIds.has(msgId) || seenMarketing.has(msgId)) {
        continue;
      }
      seenMarketing.add(msgId);
      unbilledMarketingCount += 1;
    }
  }

  let unbilledUtilityCount = 0;
  if (!reportLogsRes.error) {
    const seenReport = new Set<string>();
    for (const row of reportLogsRes.data ?? []) {
      const msgId = (row.provider_message_id ?? "").trim();
      if (!msgId || billedMessageIds.has(msgId) || seenReport.has(msgId)) {
        continue;
      }
      seenReport.add(msgId);
      unbilledUtilityCount += 1;
    }
  }

  const estimatedPendingUsage = computeEstimatedPendingUsage(
    {
      marketing: unbilledMarketingCount,
      utility: unbilledUtilityCount,
    },
    pricingConfigs
  );

  const availableBalancePaise = wallet?.available_balance_paise ?? 0;
  const estimatedRemainingBalancePaise = computeEstimatedRemainingBalancePaise(
    availableBalancePaise,
    estimatedPendingUsage.totalEstimatedPaise
  );

  return {
    businessId,
    subscription: (subscriptionRes.data as BusinessSubscriptionRow | null) ?? null,
    wallet,
    pricingConfigs,
    rechargeOrders: (ordersRes.data as WhatsAppRechargeOrderRow[] | null) ?? [],
    razorpayPayments: razorpayPaymentsRes.error
      ? []
      : (razorpayPaymentsRes.data as RazorpayPaymentRow[] | null) ?? [],
    ledgerEntries: (ledgerRes.data as WhatsAppWalletLedgerRow[] | null) ?? [],
    usageEvents: (usageRes.data as WhatsAppProviderUsageEventRow[] | null) ?? [],
    estimatedPendingUsage,
    estimatedRemainingBalancePaise,
    platformStatus,
    migrationPending: false,
  };
}

export async function getPlatformBillingAdminData(
  userId: string,
  email: string | null | undefined
): Promise<PlatformBillingAdminData> {
  await io();
  const platformStatus = getBillingPlatformStatus();
  const access = await checkPlatformAdminAccess(userId, email);

  if (!access.isAuthorized) {
    return {
      authorized: false,
      access,
      platformStatus,
      migrationPending: access.migrationPending,
      businesses: [],
      subscriptions: [],
      wallets: [],
      pricingConfigs: [],
      rechargeOrders: [],
      razorpayPayments: [],
      ledgerEntries: [],
      usageEvents: [],
      providerInvoices: [],
    };
  }

  const supabase = await createServerSupabaseClient();
  const [
    businessesRes,
    subscriptionsRes,
    walletsRes,
    pricingRes,
    ordersRes,
    razorpayPaymentsRes,
    ledgerRes,
    usageRes,
    invoicesRes,
  ] = await Promise.all([
    supabase
      .from("businesses")
      .select("id, name, email, currency")
      .order("name", { ascending: true }),
    supabase
      .from("business_subscriptions")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("whatsapp_billing_wallets")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("whatsapp_pricing_configs")
      .select("*")
      .order("pricing_category", { ascending: true }),
    supabase
      .from("whatsapp_recharge_orders")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("razorpay_payments")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("whatsapp_wallet_ledger")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("whatsapp_provider_usage_events")
      .select("*")
      .order("occurred_at", { ascending: false })
      .limit(100),
    supabase
      .from("whatsapp_provider_invoices")
      .select("*")
      .order("billing_period_end", { ascending: false })
      .limit(100),
  ]);

  if (
    isMissingPhase5TableError(subscriptionsRes.error) ||
    isMissingPhase5TableError(walletsRes.error) ||
    isMissingPhase5TableError(pricingRes.error) ||
    isMissingPhase5TableError(ordersRes.error) ||
    isMissingPhase5TableError(ledgerRes.error) ||
    isMissingPhase5TableError(usageRes.error) ||
    isMissingPhase5TableError(invoicesRes.error)
  ) {
    return {
      authorized: true,
      access,
      platformStatus,
      migrationPending: true,
      businesses: [],
      subscriptions: [],
      wallets: [],
      pricingConfigs: [],
      rechargeOrders: [],
      razorpayPayments: [],
      ledgerEntries: [],
      usageEvents: [],
      providerInvoices: [],
    };
  }

  if (businessesRes.error) throw new Error(businessesRes.error.message);
  if (subscriptionsRes.error) throw new Error(subscriptionsRes.error.message);
  if (walletsRes.error) throw new Error(walletsRes.error.message);
  if (pricingRes.error) throw new Error(pricingRes.error.message);
  if (ordersRes.error) throw new Error(ordersRes.error.message);
  if (ledgerRes.error) throw new Error(ledgerRes.error.message);
  if (usageRes.error) throw new Error(usageRes.error.message);
  if (invoicesRes.error) throw new Error(invoicesRes.error.message);
  if (
    razorpayPaymentsRes.error &&
    !isMissingPhase5TableError(razorpayPaymentsRes.error)
  ) {
    throw new Error(razorpayPaymentsRes.error.message);
  }

  return {
    authorized: true,
    access,
    platformStatus,
    migrationPending: false,
    businesses:
      (businessesRes.data as PlatformBillingBusinessSummary[] | null) ?? [],
    subscriptions:
      (subscriptionsRes.data as BusinessSubscriptionRow[] | null) ?? [],
    wallets: (walletsRes.data as WhatsAppBillingWalletRow[] | null) ?? [],
    pricingConfigs:
      (pricingRes.data as WhatsAppPricingConfigRow[] | null) ?? [],
    rechargeOrders:
      (ordersRes.data as WhatsAppRechargeOrderRow[] | null) ?? [],
    razorpayPayments: razorpayPaymentsRes.error
      ? []
      : (razorpayPaymentsRes.data as RazorpayPaymentRow[] | null) ?? [],
    ledgerEntries: (ledgerRes.data as WhatsAppWalletLedgerRow[] | null) ?? [],
    usageEvents:
      (usageRes.data as WhatsAppProviderUsageEventRow[] | null) ?? [],
    providerInvoices:
      (invoicesRes.data as WhatsAppProviderInvoiceRow[] | null) ?? [],
  };
}

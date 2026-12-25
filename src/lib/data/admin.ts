import "server-only";

import { io } from "next/cache";
import { checkPlatformAdminAccess } from "@/lib/billing/admin";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isValidUuid } from "@/lib/validation";
import type {
  BusinessSubscriptionRow,
  SupportRequestRow,
  WhatsAppBillingWalletRow,
} from "@/types/database";
import type {
  AdminBusinessDirectoryEntry,
  AdminCustomerDirectoryEntry,
  AdminOperationsConsoleData,
  PlatformAdminAccessStatus,
} from "@/types/nexora";

function isMissingPhase6ObjectError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "PGRST202" ||
    error.code === "42P01" ||
    error.code === "42883" ||
    error.code === "PGRST204" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("schema cache")) ||
    Boolean(error.message?.includes("Could not find the function"))
  );
}

const UNAUTHENTICATED_ACCESS: PlatformAdminAccessStatus = {
  isAuthorized: false,
  emailAuthorized: false,
  dbAdminRowPresent: false,
  migrationPending: false,
  normalizedEmail: "",
};

/**
 * Loads cross-tenant businesses, customers, support requests, subscriptions,
 * and wallet summaries for the Nexora Platform Admin Console.
 * Enforces dual-factor admin verification before querying any cross-tenant data.
 */
export async function getAdminOperationsConsoleData(options?: {
  businessId?: string | null;
}): Promise<AdminOperationsConsoleData> {
  await io();

  const authInfo = await getAuthenticatedProfileOrNull();
  if (!authInfo) {
    return {
      authorized: false,
      access: UNAUTHENTICATED_ACCESS,
      migrationPending: false,
      businesses: [],
      customers: [],
      supportRequests: [],
      subscriptions: [],
      wallets: [],
    };
  }

  const access = await checkPlatformAdminAccess(
    authInfo.user.id,
    authInfo.user.email
  );

  if (!access.isAuthorized) {
    return {
      authorized: false,
      access,
      migrationPending: access.migrationPending,
      businesses: [],
      customers: [],
      supportRequests: [],
      subscriptions: [],
      wallets: [],
    };
  }

  const requestedBusinessId = (options?.businessId ?? "").trim();
  const filterBusinessId =
    requestedBusinessId && isValidUuid(requestedBusinessId)
      ? requestedBusinessId
      : null;

  const supabase = await createServerSupabaseClient();

  const [
    directoryRes,
    customersRes,
    supportRes,
    subscriptionsRes,
    walletsRes,
  ] = await Promise.all([
    supabase.rpc("get_platform_admin_business_directory"),
    supabase.rpc("get_platform_admin_customers", {
      p_business_id: filterBusinessId,
    }),
    supabase
      .from("support_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase
      .from("business_subscriptions")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase
      .from("whatsapp_billing_wallets")
      .select("*")
      .order("updated_at", { ascending: false }),
  ]);

  if (
    isMissingPhase6ObjectError(directoryRes.error) ||
    isMissingPhase6ObjectError(customersRes.error) ||
    isMissingPhase6ObjectError(supportRes.error) ||
    isMissingPhase6ObjectError(subscriptionsRes.error) ||
    isMissingPhase6ObjectError(walletsRes.error)
  ) {
    return {
      authorized: true,
      access,
      migrationPending: true,
      businesses: [],
      customers: [],
      supportRequests: [],
      subscriptions: [],
      wallets: [],
    };
  }

  if (directoryRes.error) throw new Error(directoryRes.error.message);
  if (customersRes.error) throw new Error(customersRes.error.message);
  if (supportRes.error) throw new Error(supportRes.error.message);
  if (subscriptionsRes.error) throw new Error(subscriptionsRes.error.message);
  if (walletsRes.error) throw new Error(walletsRes.error.message);

  const subscriptions =
    (subscriptionsRes.data as BusinessSubscriptionRow[] | null) ?? [];
  const wallets = (walletsRes.data as WhatsAppBillingWalletRow[] | null) ?? [];
  const supportRequests =
    (supportRes.data as SupportRequestRow[] | null) ?? [];

  const subscriptionMap = new Map<string, BusinessSubscriptionRow>(
    subscriptions.map((sub) => [sub.business_id, sub])
  );
  const walletMap = new Map<string, WhatsAppBillingWalletRow>(
    wallets.map((wallet) => [wallet.business_id, wallet])
  );

  const businesses: AdminBusinessDirectoryEntry[] = (
    directoryRes.data ?? []
  ).map((row) => {
    const subscription = subscriptionMap.get(row.id);
    const wallet = walletMap.get(row.id);
    return {
      id: row.id,
      name: row.name,
      ownerName: row.owner_name,
      email: row.email,
      phone: row.phone,
      categoryName: row.category_name,
      timezone: row.timezone,
      currency: row.currency,
      createdAt: row.created_at,
      customerCount: Number(row.customer_count ?? 0),
      bookingCount: Number(row.booking_count ?? 0),
      subscriptionStatus: subscription?.subscription_status ?? null,
      setupFeeStatus: subscription?.setup_fee_status ?? null,
      walletBalancePaise: wallet?.available_balance_paise ?? 0,
    };
  });

  const customers: AdminCustomerDirectoryEntry[] = (
    customersRes.data ?? []
  ).map((row) => ({
    id: row.id,
    businessId: row.business_id,
    businessName: row.business_name,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    vehicleNumber: row.vehicle_number,
    marketingOptIn: Boolean(row.marketing_opt_in),
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  }));

  return {
    authorized: true,
    access,
    migrationPending: false,
    businesses,
    customers,
    supportRequests,
    subscriptions,
    wallets,
  };
}

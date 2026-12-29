import "server-only";

import { io } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isWhatsAppIntegrationPaused } from "@/lib/whatsapp/oauth";
import { getWhatsAppConnectionSummaryForBusiness } from "@/lib/whatsapp/report-service";
import { isCustomerEligibleForMarketing } from "@/lib/whatsapp/marketing";
import type {
  CustomerNotificationChannel,
  MarketingCampaignRow,
  MarketingMessageLogRow,
} from "@/types/database";
import type {
  MarketingCustomerSummary,
  MarketingDashboardData,
  MarketingLogWithDetails,
} from "@/types/nexora";

function isMissingPhase4MarketingError(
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

export async function getMarketingDashboardData(
  businessId: string
): Promise<MarketingDashboardData> {
  await io();
  const supabase = await createServerSupabaseClient();
  const integrationPaused = isWhatsAppIntegrationPaused();

  const [connectionResult, campaignsRes, logsRes, customersRes, prefsRes] =
    await Promise.all([
      getWhatsAppConnectionSummaryForBusiness(businessId),
      supabase
        .from("marketing_campaigns")
        .select("*")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false }),
      supabase
        .from("marketing_message_logs")
        .select("*")
        .eq("business_id", businessId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("customers")
        .select(
          "id, full_name, phone, is_active, marketing_opt_in, marketing_opt_in_at, marketing_unsubscribed_at"
        )
        .eq("business_id", businessId)
        .order("full_name", { ascending: true }),
      supabase
        .from("notification_preferences")
        .select("*")
        .eq("business_id", businessId)
        .maybeSingle(),
    ]);

  const notificationChannel: CustomerNotificationChannel =
    prefsRes.data?.customer_notification_channel === "sms" ? "sms" : "whatsapp";

  if (
    isMissingPhase4MarketingError(campaignsRes.error) ||
    isMissingPhase4MarketingError(logsRes.error) ||
    isMissingPhase4MarketingError(customersRes.error)
  ) {
    return {
      campaigns: [],
      logs: [],
      customers: [],
      connection: connectionResult.connection,
      summary: {
        eligibleCount: 0,
        unsubscribedCount: 0,
        sentCount: 0,
        deliveredCount: 0,
        failedCount: 0,
      },
      notificationChannel,
      migrationPending: true,
      integrationPaused,
    };
  }

  if (campaignsRes.error) {
    throw new Error(campaignsRes.error.message);
  }
  if (logsRes.error) {
    throw new Error(logsRes.error.message);
  }
  if (customersRes.error) {
    throw new Error(customersRes.error.message);
  }

  const campaigns: MarketingCampaignRow[] = campaignsRes.data ?? [];
  const rawLogs: MarketingMessageLogRow[] = logsRes.data ?? [];
  const customers: MarketingCustomerSummary[] = (customersRes.data ?? []).map(
    (row) => ({
      id: row.id,
      full_name: row.full_name,
      phone: row.phone,
      is_active: row.is_active,
      marketing_opt_in: Boolean(row.marketing_opt_in),
      marketing_opt_in_at: row.marketing_opt_in_at ?? null,
      marketing_unsubscribed_at: row.marketing_unsubscribed_at ?? null,
    })
  );

  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const campaignMap = new Map(campaigns.map((c) => [c.id, c]));

  const logs: MarketingLogWithDetails[] = rawLogs.map((log) => {
    const customer = customerMap.get(log.customer_id);
    const campaign = campaignMap.get(log.campaign_id);
    return {
      ...log,
      customerName: customer?.full_name ?? null,
      customerPhone: customer?.phone ?? log.recipient_phone,
      campaignTitle: campaign?.title ?? null,
    };
  });

  let eligibleCount = 0;
  let unsubscribedCount = 0;
  for (const customer of customers) {
    if (customer.marketing_unsubscribed_at) {
      unsubscribedCount += 1;
    }
    if (isCustomerEligibleForMarketing(customer).eligible) {
      eligibleCount += 1;
    }
  }

  let sentCount = 0;
  let deliveredCount = 0;
  let failedCount = 0;
  for (const log of rawLogs) {
    if (log.status === "sent") {
      sentCount += 1;
    } else if (log.status === "delivered") {
      sentCount += 1;
      deliveredCount += 1;
    } else if (log.status === "failed") {
      failedCount += 1;
    }
  }

  return {
    campaigns,
    logs,
    customers,
    connection: connectionResult.connection,
    summary: {
      eligibleCount,
      unsubscribedCount,
      sentCount,
      deliveredCount,
      failedCount,
    },
    notificationChannel,
    migrationPending: connectionResult.migrationPending,
    integrationPaused,
  };
}

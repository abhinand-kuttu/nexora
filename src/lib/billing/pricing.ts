import type {
  WhatsAppPricingCategory,
  WhatsAppPricingConfigRow,
} from "../../types/database";
import type {
  EstimatedCategoryUsage,
  EstimatedPendingUsageSummary,
  UsagePriceBreakdown,
} from "../../types/nexora";

export const DEFAULT_INSTALLATION_FEE_PAISE = 1_000_000; // ₹10,000.00
export const DEFAULT_MONTHLY_SUBSCRIPTION_PAISE = 249_900; // ₹2,499.00
export const DEFAULT_SERVICE_MARGIN_BPS = 2000; // 20.00%
export const DEFAULT_GST_BPS = 1800; // 18.00%
export const DEFAULT_LOW_BALANCE_THRESHOLD_PAISE = 50_000; // ₹500.00
export const MIN_RECHARGE_PAISE = 10_000; // ₹100.00
export const MAX_RECHARGE_PAISE = 10_000_000; // ₹1,00,000.00

/**
 * Single source of truth for NEXORA PRO commercial prices & descriptions
 * shared verbatim across the public Pricing page and the Billing Dashboard.
 */
export const NEXORA_PRO_PRICING_COPY = {
  planName: "NEXORA PRO",
  monthlyPriceLabel: "₹2,499/month",
  monthlyDescription:
    "Recurring monthly platform subscription covering all Nexora business-management features. Cancel anytime.",
  installationTitle: "One-time installation and onboarding fee: ₹10,000.",
  installationDescription:
    "Charged only once per business during initial setup and onboarding—never on monthly renewals.",
  whatsappTitle:
    "WhatsApp API usage: Separate prepaid recharge, managed by Nexora through its approved billing arrangement.",
  whatsappDescription:
    "WhatsApp API usage is not included in the ₹2,499/month subscription and is deducted only from your prepaid wallet with transparent Meta cost, Nexora service margin, and GST.",
  preCheckoutDisclosure:
    "All three charges remain separate before checkout: ₹2,499/month NEXORA PRO subscription, ₹10,000 one-time installation and onboarding fee (charged only once per business), and separate prepaid WhatsApp API recharge.",
} as const;

export const WHATSAPP_PRICING_CATEGORIES: WhatsAppPricingCategory[] = [
  "marketing",
  "utility",
  "authentication",
  "service",
];

const INR_FORMATTER = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Computes deterministic integer-paise breakdown from provider cost, service margin (bps), and GST (bps).
 */
export function calculateUsagePriceBreakdown(params: {
  providerCostPaise: number;
  serviceMarginBps: number;
  gstBps: number;
}): UsagePriceBreakdown {
  const providerCostPaise = Math.max(0, Math.round(params.providerCostPaise));
  const serviceMarginBps = Math.max(0, Math.round(params.serviceMarginBps));
  const gstBps = Math.max(0, Math.round(params.gstBps));

  const serviceMarginPaise = Math.round(
    (providerCostPaise * serviceMarginBps) / 10000
  );
  const subtotalPaise = providerCostPaise + serviceMarginPaise;
  const taxPaise = Math.round((subtotalPaise * gstBps) / 10000);
  const finalChargePaise = subtotalPaise + taxPaise;

  return {
    providerCostPaise,
    serviceMarginPaise,
    subtotalPaise,
    taxPaise,
    finalChargePaise,
  };
}

/**
 * Formats integer paise into en-IN INR currency string (e.g., ₹1,234.50).
 */
export function formatInrFromPaise(paise: number): string {
  const safePaise = Number.isFinite(paise) ? Math.round(paise) : 0;
  return INR_FORMATTER.format(safePaise / 100);
}

/**
 * Computes read-only estimated pending usage for unbilled sent logs.
 * Display-only helper: NEVER deducts from wallet balance.
 */
export function computeEstimatedPendingUsage(
  unbilledLogsCountByCategory: Partial<Record<WhatsAppPricingCategory, number>>,
  rateCard: Array<
    Pick<
      WhatsAppPricingConfigRow,
      "pricing_category" | "provider_cost_paise" | "service_margin_bps" | "gst_bps"
    >
  >
): EstimatedPendingUsageSummary {
  const rateMap = new Map(rateCard.map((r) => [r.pricing_category, r]));

  const byCategory = {} as Record<WhatsAppPricingCategory, EstimatedCategoryUsage>;
  let totalEstimatedPaise = 0;
  let totalUnbilledMessages = 0;

  for (const category of WHATSAPP_PRICING_CATEGORIES) {
    const rawCount = unbilledLogsCountByCategory[category] ?? 0;
    const count = Number.isFinite(rawCount) && rawCount > 0 ? Math.floor(rawCount) : 0;
    const rate = rateMap.get(category);
    const unitChargePaise = rate
      ? calculateUsagePriceBreakdown({
          providerCostPaise: rate.provider_cost_paise,
          serviceMarginBps: rate.service_margin_bps,
          gstBps: rate.gst_bps,
        }).finalChargePaise
      : 0;
    const estimatedChargePaise = count * unitChargePaise;

    byCategory[category] = {
      count,
      unitChargePaise,
      estimatedChargePaise,
    };
    totalEstimatedPaise += estimatedChargePaise;
    totalUnbilledMessages += count;
  }

  return {
    totalEstimatedPaise,
    totalUnbilledMessages,
    byCategory,
  };
}

/**
 * Computes estimated remaining balance after read-only pending usage, floored at 0.
 */
export function computeEstimatedRemainingBalancePaise(
  availableBalancePaise: number,
  estimatedPendingPaise: number
): number {
  const available = Number.isFinite(availableBalancePaise)
    ? Math.max(0, Math.round(availableBalancePaise))
    : 0;
  const estimated = Number.isFinite(estimatedPendingPaise)
    ? Math.max(0, Math.round(estimatedPendingPaise))
    : 0;
  return Math.max(0, available - estimated);
}

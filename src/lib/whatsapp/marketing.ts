import { normalizeWhatsAppPhone } from "../validation";

export const DEFAULT_MARKETING_FREQUENCY_DAYS = 14;
export const MAX_MARKETING_BATCH_PER_RUN = 25;
export const MARKETING_OPTOUT_FOOTER = "Reply STOP to opt out";

export interface MarketingEligibleCustomerLike {
  is_active?: boolean;
  marketing_opt_in?: boolean;
  marketing_unsubscribed_at?: string | null;
  phone: string;
}

export interface MarketingEligibilityResult {
  eligible: boolean;
  e164Phone: string | null;
  reason?: string;
}

export function isCustomerEligibleForMarketing(
  customer: MarketingEligibleCustomerLike
): MarketingEligibilityResult {
  if (customer.is_active === false) {
    return {
      eligible: false,
      e164Phone: null,
      reason: "Customer record is inactive.",
    };
  }

  if (!customer.marketing_opt_in) {
    return {
      eligible: false,
      e164Phone: null,
      reason: "Customer has not opted in to WhatsApp marketing.",
    };
  }

  if (Boolean(customer.marketing_unsubscribed_at)) {
    return {
      eligible: false,
      e164Phone: null,
      reason: "Customer has unsubscribed from WhatsApp marketing.",
    };
  }

  const e164Phone = normalizeWhatsAppPhone(customer.phone ?? "");
  if (!e164Phone) {
    return {
      eligible: false,
      e164Phone: null,
      reason:
        "Customer phone number must be a valid international E.164 WhatsApp number.",
    };
  }

  return {
    eligible: true,
    e164Phone,
  };
}

export function isWithinMarketingCooldown(
  lastSentOrPendingIso: string | null,
  frequencyDays: number = DEFAULT_MARKETING_FREQUENCY_DAYS,
  now: Date = new Date()
): boolean {
  if (!lastSentOrPendingIso) return false;
  const lastMs = Date.parse(lastSentOrPendingIso);
  if (!Number.isFinite(lastMs)) return false;

  const safeDays = Math.max(
    1,
    Math.floor(
      Number.isFinite(frequencyDays) && frequencyDays > 0
        ? frequencyDays
        : DEFAULT_MARKETING_FREQUENCY_DAYS
    )
  );
  const cooldownMs = safeDays * 86_400_000;
  return now.getTime() - lastMs < cooldownMs;
}

export function computeMarketingCycleKey(
  referenceDate: Date = new Date(),
  frequencyDays: number = DEFAULT_MARKETING_FREQUENCY_DAYS
): string {
  const safeDays = Math.max(
    1,
    Math.floor(
      Number.isFinite(frequencyDays) && frequencyDays > 0
        ? frequencyDays
        : DEFAULT_MARKETING_FREQUENCY_DAYS
    )
  );
  const epochDay = Math.floor(referenceDate.getTime() / 86_400_000);
  const cycleIndex = Math.floor(epochDay / safeDays);
  const cycleStartIso = new Date(cycleIndex * safeDays * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return `${safeDays}d-${cycleStartIso}`;
}

export function buildMarketingIdempotencyKey(
  campaignId: string,
  customerId: string,
  cycleKey: string
): string {
  return `mkt:${campaignId}:${customerId}:${cycleKey}`;
}

export interface MarketingMessageCopyInput {
  businessName: string;
  offerLabel?: string;
  promoCode?: string;
  promoMessage: string;
}

export function buildMarketingPreviewMessage({
  businessName,
  offerLabel,
  promoCode,
  promoMessage,
}: MarketingMessageCopyInput): string {
  const cleanBusiness = businessName.trim() || "Nexora Business";
  const cleanOffer = (offerLabel ?? "").trim();
  const cleanCode = (promoCode ?? "").trim();
  const cleanMessage = promoMessage.trim();

  const lines: string[] = [
    cleanOffer ? `${cleanBusiness} — ${cleanOffer}` : cleanBusiness,
    cleanMessage,
  ];

  if (cleanCode) {
    lines.push(`Promo Code: ${cleanCode}`);
  }

  lines.push(MARKETING_OPTOUT_FOOTER);
  return lines.join("\n\n");
}

/**
 * Returns the 4 positional body parameters expected by the approved
 * Meta MARKETING template (e.g. `nexora_customer_promo`):
 *   [businessName, offerSummary, promoMessage, "Reply STOP to opt out"]
 */
export function buildMarketingTemplateParameters({
  businessName,
  offerLabel,
  promoCode,
  promoMessage,
}: MarketingMessageCopyInput): string[] {
  const cleanBusiness = businessName.trim() || "Nexora Business";
  const cleanOffer = (offerLabel ?? "").trim();
  const cleanCode = (promoCode ?? "").trim();
  const cleanMessage = promoMessage.trim() || "Special offer available now.";

  let offerSummary = "Special Customer Offer";
  if (cleanOffer && cleanCode) {
    offerSummary = `${cleanOffer} (Code: ${cleanCode})`;
  } else if (cleanOffer) {
    offerSummary = cleanOffer;
  } else if (cleanCode) {
    offerSummary = `Use Code: ${cleanCode}`;
  }

  return [cleanBusiness, offerSummary, cleanMessage, MARKETING_OPTOUT_FOOTER];
}

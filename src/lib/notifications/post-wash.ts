import { formatCurrency } from "@/lib/format";
import { normalizeWhatsAppPhone } from "@/lib/validation";
import type { CustomerNotificationChannel } from "@/types/database";

export type { CustomerNotificationChannel };

/**
 * Normalizes a customer phone number to strict E.164 format.
 * Supports international E.164 (`+...` / `00...`) and bare 10-digit Indian
 * mobile numbers starting with [6-9] (normalized to `+91<10digits>`).
 */
export function normalizeCustomerAlertPhone(rawPhone: string): string | null {
  const trimmed = rawPhone.trim();
  if (!trimmed) return null;

  const direct = normalizeWhatsAppPhone(trimmed);
  if (direct) return direct;

  const compact = trimmed.replace(/[\s().-]/g, "");
  if (!compact || compact.startsWith("+") || compact.startsWith("00")) {
    return null;
  }

  if (/^[6-9]\d{9}$/.test(compact)) {
    return normalizeWhatsAppPhone(`+91${compact}`);
  }

  return null;
}

export interface PostWashAlertMessageInput {
  businessName: string;
  customerName?: string | null;
  serviceName?: string | null;
  vehicleNumber?: string | null;
  vehicleModel?: string | null;
  balanceDue?: number | null;
  currency?: string | null;
}

function cleanSnippet(value: string | null | undefined, maxLen: number): string {
  const collapsed = (value ?? "").replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  return collapsed.length > maxLen ? `${collapsed.slice(0, maxLen - 1)}…` : collapsed;
}

/**
 * Builds a concise, customer-friendly post-wash pickup notification message
 * kept under ~300 characters so it fits within 2 SMS segments or 1 WhatsApp message.
 */
export function buildPostWashAlertMessage(
  input: PostWashAlertMessageInput
): string {
  const customerName = cleanSnippet(input.customerName, 40) || "there";
  const businessName = cleanSnippet(input.businessName, 50) || "Nexora";
  const serviceName = cleanSnippet(input.serviceName, 50);
  const vehicleModel = cleanSnippet(input.vehicleModel, 40);
  const vehicleNumber = cleanSnippet(input.vehicleNumber, 24);

  let vehiclePhrase = "your vehicle";
  if (vehicleModel && vehicleNumber) {
    vehiclePhrase = `your ${vehicleModel} (${vehicleNumber})`;
  } else if (vehicleModel) {
    vehiclePhrase = `your ${vehicleModel}`;
  } else if (vehicleNumber) {
    vehiclePhrase = `your vehicle (${vehicleNumber})`;
  }

  const servicePhrase = serviceName
    ? `after ${serviceName} at ${businessName}`
    : `at ${businessName}`;

  const roundedBalance =
    typeof input.balanceDue === "number" && Number.isFinite(input.balanceDue)
      ? Math.round((input.balanceDue + Number.EPSILON) * 100) / 100
      : 0;

  const balanceSentence =
    roundedBalance > 0
      ? ` Balance due: ${formatCurrency(roundedBalance, input.currency || "INR")}.`
      : "";

  const message = `Hi ${customerName}, ${vehiclePhrase} is ready ${servicePhrase}.${balanceSentence} Thank you for visiting!`;
  if (message.length <= 300) {
    return message;
  }

  return `${message.slice(0, 297)}...`;
}

/**
 * Builds a strictly validated `https://wa.me/<digits>?text=...` quick-send link.
 * Returns null if the phone number cannot be normalized to valid E.164.
 */
export function buildWhatsAppQuickSendUrl(
  rawPhone: string,
  message: string
): string | null {
  const e164 = normalizeCustomerAlertPhone(rawPhone);
  if (!e164) return null;

  const digits = e164.slice(1);
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;

  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

/**
 * Builds a strictly validated `sms:<e164>?body=...` quick-send link.
 * Returns null if the phone number cannot be normalized to valid E.164.
 */
export function buildSmsQuickSendUrl(
  rawPhone: string,
  message: string
): string | null {
  const e164 = normalizeCustomerAlertPhone(rawPhone);
  if (!e164) return null;

  return `sms:${e164}?body=${encodeURIComponent(message)}`;
}

/**
 * Single-channel quick-action builder: returns ONLY the link matching the
 * workspace's selected channel (`wa.me` for WhatsApp, `sms:` for SMS).
 */
export function buildPostWashQuickActionUrl(
  channel: CustomerNotificationChannel,
  rawPhone: string,
  message: string
): string | null {
  if (channel === "sms") {
    return buildSmsQuickSendUrl(rawPhone, message);
  }
  if (channel === "whatsapp") {
    return buildWhatsAppQuickSendUrl(rawPhone, message);
  }
  return null;
}

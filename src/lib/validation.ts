import type {
  BookingStatus,
  MarketingTargetMode,
  PaymentMethod,
  ProviderInvoiceStatus,
  SupportRequestStatus,
  SupportTopic,
  WalletLedgerDirection,
  WhatsAppPricingCategory,
} from "../types/database";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[+\d][\d\s().-]{5,24}$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME_24H_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const VALID_BOOKING_STATUSES: BookingStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
];

const VALID_PAYMENT_METHODS: PaymentMethod[] = ["cash", "upi", "card", "other"];

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

/**
 * Normalizes 10-digit, 0-prefixed, or 91-prefixed Indian phone numbers into
 * compact `+91XXXXXXXXXX` format while leaving international (`+1`, `+44`, etc.),
 * short local, and incomplete inputs intact for validation.
 */
export function normalizeIndianPhoneInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const digitsOnly = trimmed.replace(/\D/g, "");

  if (!trimmed.startsWith("+")) {
    if (/^\d{10}$/.test(digitsOnly)) {
      return `+91${digitsOnly}`;
    }
    if (/^0\d{10}$/.test(digitsOnly)) {
      return `+91${digitsOnly.slice(1)}`;
    }
    if (/^91\d{10}$/.test(digitsOnly)) {
      return `+91${digitsOnly.slice(2)}`;
    }
    return trimmed;
  }

  if (trimmed.startsWith("+91") && /^91\d{10}$/.test(digitsOnly)) {
    return `+91${digitsOnly.slice(2)}`;
  }

  return trimmed;
}

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export function isValidTime24h(value: string): boolean {
  return TIME_24H_REGEX.test(value.trim());
}

export function isValidIsoDate(value: string): boolean {
  if (!DATE_ISO_REGEX.test(value.trim())) return false;
  const parsed = new Date(`${value.trim()}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime());
}

export function sanitizeRedirectPath(
  candidate: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return fallback;
  }
  return trimmed;
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) {
    return "Password must be at least 8 characters long.";
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "Password must include at least one letter and one number.";
  }
  return null;
}

export interface BusinessRegistrationInput {
  name: string;
  ownerName: string;
  email: string;
  phone: string;
  categoryId: string;
  address: string;
  timezone: string;
  currency: string;
}

export function validateBusinessInput(
  input: BusinessRegistrationInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (input.name.trim().length < 2 || input.name.trim().length > 100) {
    errors.name = ["Business name must be between 2 and 100 characters."];
  }
  if (input.ownerName.trim().length < 2 || input.ownerName.trim().length > 80) {
    errors.ownerName = ["Owner name must be between 2 and 80 characters."];
  }
  if (!isValidEmail(input.email)) {
    errors.email = ["Please enter a valid business email address."];
  }
  if (!isValidPhone(input.phone)) {
    errors.phone = ["Please enter a valid phone number (at least 6 digits)."];
  }
  if (!isValidUuid(input.categoryId)) {
    errors.categoryId = ["Please select a valid business category."];
  }
  if (input.address.trim().length < 5 || input.address.trim().length > 240) {
    errors.address = ["Business address must be between 5 and 240 characters."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export interface CustomerInput {
  fullName: string;
  phone: string;
  email?: string;
  vehicleNumber?: string;
  vehicleModel?: string;
  notes?: string;
  marketingOptIn?: boolean;
}

export function validateCustomerInput(
  input: CustomerInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 100) {
    errors.fullName = ["Customer full name must be between 2 and 100 characters."];
  }
  if (!isValidPhone(input.phone)) {
    errors.phone = ["Please enter a valid phone number (at least 6 digits)."];
  }
  const email = (input.email ?? "").trim();
  if (email && !isValidEmail(email)) {
    errors.email = ["Please enter a valid email address or leave blank."];
  }
  if ((input.vehicleNumber ?? "").trim().length > 32) {
    errors.vehicleNumber = ["Vehicle number must be 32 characters or fewer."];
  }
  if ((input.vehicleModel ?? "").trim().length > 80) {
    errors.vehicleModel = ["Vehicle model must be 80 characters or fewer."];
  }
  if ((input.notes ?? "").trim().length > 500) {
    errors.notes = ["Notes must be 500 characters or fewer."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export interface ServiceInput {
  name: string;
  description?: string;
  price: number;
  durationMinutes?: number;
}

export function validateServiceInput(
  input: ServiceInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (input.name.trim().length < 2 || input.name.trim().length > 100) {
    errors.name = ["Service name must be between 2 and 100 characters."];
  }
  if ((input.description ?? "").trim().length > 500) {
    errors.description = ["Description must be 500 characters or fewer."];
  }
  if (Number.isNaN(input.price) || input.price < 0 || input.price > 1000000) {
    errors.price = ["Enter a valid non-negative service price."];
  }
  const duration = input.durationMinutes ?? 30;
  if (!Number.isInteger(duration) || duration < 5 || duration > 1440) {
    errors.durationMinutes = ["Duration must be between 5 and 1440 minutes."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export interface BookingInput {
  customerId: string;
  serviceId: string;
  bookingDate: string;
  bookingTime: string;
  status?: BookingStatus;
  notes?: string;
}

export function validateBookingInput(
  input: BookingInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (!isValidUuid(input.customerId)) {
    errors.customerId = ["Select a valid customer."];
  }
  if (!isValidUuid(input.serviceId)) {
    errors.serviceId = ["Select a valid service."];
  }
  if (!isValidIsoDate(input.bookingDate)) {
    errors.bookingDate = ["Select a valid appointment date."];
  }
  if (!isValidTime24h(input.bookingTime)) {
    errors.bookingTime = ["Select a valid appointment time (HH:MM)."];
  }
  if (input.status && !VALID_BOOKING_STATUSES.includes(input.status)) {
    errors.status = ["Select a valid booking status."];
  }
  if ((input.notes ?? "").trim().length > 500) {
    errors.notes = ["Notes must be 500 characters or fewer."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export interface PaymentInput {
  bookingId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  remainingBalance: number;
  paymentDate?: string;
  notes?: string;
}

export function validatePaymentInput(
  input: PaymentInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (!isValidUuid(input.bookingId)) {
    errors.bookingId = ["Select a valid booking."];
  }
  if (Number.isNaN(input.amount) || input.amount <= 0) {
    errors.amount = ["Payment amount must be greater than zero."];
  } else if (input.amount > Number((input.remainingBalance + 0.0001).toFixed(4))) {
    errors.amount = [
      `Payment (${input.amount.toFixed(2)}) cannot exceed remaining balance (${input.remainingBalance.toFixed(2)}). Use an explicit price adjustment first.`,
    ];
  }
  if (!VALID_PAYMENT_METHODS.includes(input.paymentMethod)) {
    errors.paymentMethod = ["Select a valid payment method (Cash, UPI, Card, or Other)."];
  }
  if (input.paymentDate && !isValidIsoDate(input.paymentDate)) {
    errors.paymentDate = ["Select a valid payment date."];
  }
  if ((input.notes ?? "").trim().length > 300) {
    errors.notes = ["Notes must be 300 characters or fewer."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateBookingAdjustmentInput(input: {
  servicePrice: number;
  priceAdjustment: number;
  adjustmentReason: string;
  amountPaid: number;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (Number.isNaN(input.priceAdjustment)) {
    errors.priceAdjustment = ["Enter a valid numeric adjustment amount."];
  } else {
    const newTotal = Number((input.servicePrice + input.priceAdjustment).toFixed(2));
    if (newTotal < 0) {
      errors.priceAdjustment = ["Adjusted booking total cannot be negative."];
    } else if (newTotal < input.amountPaid) {
      errors.priceAdjustment = [
        `Adjusted total (${newTotal.toFixed(2)}) cannot be lower than amount already paid (${input.amountPaid.toFixed(2)}).`,
      ];
    }
  }

  if (
    input.priceAdjustment !== 0 &&
    input.adjustmentReason.trim().length < 3
  ) {
    errors.adjustmentReason = [
      "Provide an explicit reason (at least 3 characters) for the price adjustment.",
    ];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

/**
 * Normalizes a WhatsApp number to E.164 format (+ followed by 8 to 15 digits).
 * Returns null if the input does not represent a valid international phone number.
 */
export function normalizeWhatsAppPhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s()-]/g, "");
  if (!cleaned) return null;
  if (!cleaned.startsWith("+") && !cleaned.startsWith("00")) {
    return null;
  }
  const withPlus = cleaned.startsWith("00")
    ? `+${cleaned.slice(2)}`
    : cleaned;

  if (!/^\+[1-9]\d{7,14}$/.test(withPlus)) {
    return null;
  }
  return withPlus;
}

export function isValidWhatsAppPhone(raw: string): boolean {
  return normalizeWhatsAppPhone(raw) !== null;
}

export function isValidTimezone(timezone: string): boolean {
  const trimmed = timezone.trim();
  if (!trimmed) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}

export interface WhatsAppSettingsInput {
  enabled: boolean;
  recipientNumber: string;
  deliveryDayOfWeek?: number;
  deliveryTime: string;
  timezone: string;
  consentGranted: boolean;
}

export function validateWhatsAppSettingsInput(
  input: WhatsAppSettingsInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  const trimmedPhone = input.recipientNumber.trim();
  const normalized = trimmedPhone ? normalizeWhatsAppPhone(trimmedPhone) : null;

  if (trimmedPhone && !normalized) {
    errors.recipientNumber = [
      "Enter a valid WhatsApp number with country code (e.g. +91 98765 43210 or +1 555 234 5678).",
    ];
  }

  if (input.enabled && !trimmedPhone) {
    errors.recipientNumber = [
      "Owner WhatsApp number is required when weekly reports are enabled.",
    ];
  }

  if (
    input.deliveryDayOfWeek !== undefined &&
    (!Number.isInteger(input.deliveryDayOfWeek) ||
      input.deliveryDayOfWeek < 0 ||
      input.deliveryDayOfWeek > 6)
  ) {
    errors.deliveryDayOfWeek = ["Select a valid delivery day (Sunday–Saturday)."];
  }

  if (!isValidTime24h(input.deliveryTime)) {
    errors.deliveryTime = ["Select a valid 24-hour delivery time (HH:MM)."];
  }

  if (!isValidTimezone(input.timezone)) {
    errors.timezone = ["Select a valid IANA timezone (e.g. Asia/Kolkata)."];
  }

  if (input.enabled && !input.consentGranted) {
    errors.consentGranted = [
      "Explicit owner consent is required before enabling automated WhatsApp weekly reports.",
    ];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

const MARKETING_TEMPLATE_NAME_REGEX = /^[a-z0-9_]{1,128}$/;
const MARKETING_TEMPLATE_LANGUAGE_REGEX = /^[a-z]{2,3}(_[A-Za-z0-9]{2,4})?$/;
const VALID_MARKETING_TARGET_MODES: MarketingTargetMode[] = [
  "selected",
  "all_opted_in",
];

export interface MarketingCampaignInput {
  title: string;
  promoMessage: string;
  offerLabel?: string;
  promoCode?: string;
  templateName?: string;
  templateLanguage?: string;
  frequencyDays: number;
  targetMode: MarketingTargetMode;
  selectedCustomerIds?: string[];
  scheduledFor?: string | null;
}

export function validateMarketingCampaignInput(
  input: MarketingCampaignInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  const title = input.title.trim();
  if (title.length < 2 || title.length > 120) {
    errors.title = ["Campaign title must be between 2 and 120 characters."];
  }

  const promoMessage = input.promoMessage.trim();
  if (promoMessage.length < 5 || promoMessage.length > 500) {
    errors.promoMessage = [
      "Promotional message must be between 5 and 500 characters.",
    ];
  }

  if ((input.offerLabel ?? "").trim().length > 80) {
    errors.offerLabel = ["Offer label must be 80 characters or fewer."];
  }

  if ((input.promoCode ?? "").trim().length > 40) {
    errors.promoCode = ["Promo code must be 40 characters or fewer."];
  }

  const templateName = (input.templateName ?? "nexora_customer_promo").trim();
  if (!MARKETING_TEMPLATE_NAME_REGEX.test(templateName)) {
    errors.templateName = [
      "Meta template name must use lowercase letters, numbers, and underscores only (max 128 chars).",
    ];
  }

  const templateLanguage = (input.templateLanguage ?? "en_US").trim();
  if (!MARKETING_TEMPLATE_LANGUAGE_REGEX.test(templateLanguage)) {
    errors.templateLanguage = [
      "Enter a valid Meta template language code (e.g. en_US, en, hi_IN).",
    ];
  }

  if (
    !Number.isInteger(input.frequencyDays) ||
    input.frequencyDays < 7 ||
    input.frequencyDays > 90
  ) {
    errors.frequencyDays = [
      "Send cadence must be a whole number between 7 and 90 days.",
    ];
  }

  if (!VALID_MARKETING_TARGET_MODES.includes(input.targetMode)) {
    errors.targetMode = ["Select a valid audience target mode."];
  }

  const selectedIds = input.selectedCustomerIds ?? [];
  if (selectedIds.some((id) => !isValidUuid(id))) {
    errors.selectedCustomerIds = [
      "One or more selected customer identifiers are invalid.",
    ];
  } else if (input.targetMode === "selected" && selectedIds.length === 0) {
    errors.selectedCustomerIds = [
      "Select at least one opted-in customer or switch target mode to All Opted-In.",
    ];
  }

  const scheduledFor = (input.scheduledFor ?? "").trim();
  if (scheduledFor && Number.isNaN(Date.parse(scheduledFor))) {
    errors.scheduledFor = ["Enter a valid scheduled date and time."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

const VALID_PRICING_CATEGORIES: WhatsAppPricingCategory[] = [
  "marketing",
  "utility",
  "authentication",
  "service",
];
const VALID_LEDGER_DIRECTIONS: WalletLedgerDirection[] = ["credit", "debit"];
const VALID_INVOICE_STATUSES: ProviderInvoiceStatus[] = [
  "draft",
  "reconciled",
  "paid",
];

export interface LowBalanceAlertsInput {
  lowBalanceThresholdInr: number;
  lowBalanceAlertsEnabled: boolean;
  alertEmail?: string;
  alertWhatsappNumber?: string;
}

export function validateLowBalanceAlertsInput(
  input: LowBalanceAlertsInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (
    !Number.isFinite(input.lowBalanceThresholdInr) ||
    input.lowBalanceThresholdInr < 0 ||
    input.lowBalanceThresholdInr > 1_000_000
  ) {
    errors.lowBalanceThresholdInr = [
      "Low-balance threshold must be between ₹0 and ₹10,00,000.",
    ];
  }

  const alertEmail = (input.alertEmail ?? "").trim();
  if (alertEmail && !isValidEmail(alertEmail)) {
    errors.alertEmail = ["Enter a valid alert email address or leave blank."];
  }

  const alertPhone = (input.alertWhatsappNumber ?? "").trim();
  if (alertPhone && !isValidWhatsAppPhone(alertPhone)) {
    errors.alertWhatsappNumber = [
      "Enter a valid WhatsApp number with country code (e.g. +91 98765 43210).",
    ];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateRechargeAmountInput(input: {
  amountInr: number;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (
    !Number.isFinite(input.amountInr) ||
    input.amountInr < 100 ||
    input.amountInr > 100_000
  ) {
    errors.amountInr = [
      "Recharge amount must be between ₹100.00 and ₹1,00,000.00.",
    ];
  } else {
    const roundedPaise = Math.round(input.amountInr * 100);
    if (Math.abs(roundedPaise - input.amountInr * 100) > 0.001) {
      errors.amountInr = ["Enter an INR amount with at most 2 decimal places."];
    }
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateRechargeReconciliationInput(input: {
  orderId: string;
  note: string;
  gatewayPaymentId?: string;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!isValidUuid(input.orderId)) {
    errors.orderId = ["Invalid recharge order identifier."];
  }
  if (input.note.trim().length < 5 || input.note.trim().length > 500) {
    errors.note = [
      "Reconciliation note must be between 5 and 500 characters.",
    ];
  }
  const paymentId = (input.gatewayPaymentId ?? "").trim();
  if (paymentId && !/^[A-Za-z0-9_-]{6,80}$/.test(paymentId)) {
    errors.gatewayPaymentId = [
      "Gateway payment ID must be 6–80 alphanumeric, underscore, or hyphen characters.",
    ];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateWalletRefundInput(input: {
  orderId: string;
  refundAmountInr: number;
  reason: string;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!isValidUuid(input.orderId)) {
    errors.orderId = ["Invalid recharge order identifier."];
  }
  if (
    !Number.isFinite(input.refundAmountInr) ||
    input.refundAmountInr < 0.01 ||
    input.refundAmountInr > 100_000
  ) {
    errors.refundAmountInr = [
      "Refund amount must be between ₹0.01 and ₹1,00,000.",
    ];
  } else if (
    Math.abs(input.refundAmountInr * 100 - Math.round(input.refundAmountInr * 100)) >=
    1e-6
  ) {
    errors.refundAmountInr = [
      "Refund amount must have at most 2 decimal places.",
    ];
  }
  if (input.reason.trim().length < 5 || input.reason.trim().length > 300) {
    errors.reason = ["Refund reason must be between 5 and 300 characters."];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateWalletAdjustmentInput(input: {
  businessId: string;
  direction: WalletLedgerDirection;
  amountInr: number;
  reason: string;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!isValidUuid(input.businessId)) {
    errors.businessId = ["Select a valid business."];
  }
  if (!VALID_LEDGER_DIRECTIONS.includes(input.direction)) {
    errors.direction = ["Adjustment direction must be credit or debit."];
  }
  if (
    !Number.isFinite(input.amountInr) ||
    input.amountInr < 0.01 ||
    input.amountInr > 100_000
  ) {
    errors.amountInr = [
      "Adjustment amount must be between ₹0.01 and ₹1,00,000.",
    ];
  } else if (
    Math.abs(input.amountInr * 100 - Math.round(input.amountInr * 100)) >= 1e-6
  ) {
    errors.amountInr = [
      "Adjustment amount must have at most 2 decimal places.",
    ];
  }
  if (input.reason.trim().length < 5 || input.reason.trim().length > 300) {
    errors.reason = [
      "Adjustment reason must be between 5 and 300 characters.",
    ];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validateProviderInvoiceInput(input: {
  invoiceNumber: string;
  providerName: string;
  billingPeriodStart: string;
  billingPeriodEnd: string;
  providerTotalInr: number;
  nexoraMarginTotalInr: number;
  taxTotalInr: number;
  nexoraBilledTotalInr: number;
  status: ProviderInvoiceStatus;
  notes?: string;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (
    input.invoiceNumber.trim().length < 2 ||
    input.invoiceNumber.trim().length > 80
  ) {
    errors.invoiceNumber = [
      "Invoice number must be between 2 and 80 characters.",
    ];
  }
  if (
    input.providerName.trim().length < 2 ||
    input.providerName.trim().length > 100
  ) {
    errors.providerName = [
      "Provider name must be between 2 and 100 characters.",
    ];
  }
  if (!isValidIsoDate(input.billingPeriodStart)) {
    errors.billingPeriodStart = ["Enter a valid billing period start date."];
  }
  if (!isValidIsoDate(input.billingPeriodEnd)) {
    errors.billingPeriodEnd = ["Enter a valid billing period end date."];
  } else if (
    isValidIsoDate(input.billingPeriodStart) &&
    input.billingPeriodEnd < input.billingPeriodStart
  ) {
    errors.billingPeriodEnd = [
      "Billing period end date must be on or after start date.",
    ];
  }
  if (
    !Number.isFinite(input.providerTotalInr) ||
    input.providerTotalInr < 0
  ) {
    errors.providerTotalInr = ["Provider total cannot be negative."];
  }
  if (
    !Number.isFinite(input.nexoraMarginTotalInr) ||
    input.nexoraMarginTotalInr < 0
  ) {
    errors.nexoraMarginTotalInr = ["Nexora margin total cannot be negative."];
  }
  if (!Number.isFinite(input.taxTotalInr) || input.taxTotalInr < 0) {
    errors.taxTotalInr = ["Tax total cannot be negative."];
  }
  if (
    !Number.isFinite(input.nexoraBilledTotalInr) ||
    input.nexoraBilledTotalInr < 0
  ) {
    errors.nexoraBilledTotalInr = ["Nexora billed total cannot be negative."];
  }
  if (!VALID_INVOICE_STATUSES.includes(input.status)) {
    errors.status = ["Select a valid invoice status (draft, reconciled, paid)."];
  }
  if ((input.notes ?? "").trim().length > 500) {
    errors.notes = ["Notes must be 500 characters or fewer."];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

export function validatePricingRateCardInput(input: {
  pricingCategory: WhatsAppPricingCategory;
  providerCostPaise: number;
  serviceMarginBps: number;
  gstBps: number;
}): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};
  if (!VALID_PRICING_CATEGORIES.includes(input.pricingCategory)) {
    errors.pricingCategory = ["Select a valid WhatsApp pricing category."];
  }
  if (
    !Number.isInteger(input.providerCostPaise) ||
    input.providerCostPaise < 0 ||
    input.providerCostPaise > 100_000
  ) {
    errors.providerCostPaise = [
      "Provider cost must be a whole number of paise between 0 and 1,00,000.",
    ];
  }
  if (
    !Number.isInteger(input.serviceMarginBps) ||
    input.serviceMarginBps < 0 ||
    input.serviceMarginBps > 10_000
  ) {
    errors.serviceMarginBps = [
      "Service margin must be between 0 and 10000 bps (0%–100%).",
    ];
  }
  if (
    !Number.isInteger(input.gstBps) ||
    input.gstBps < 0 ||
    input.gstBps > 5_000
  ) {
    errors.gstBps = ["GST must be between 0 and 5000 bps (0%–50%)."];
  }
  return Object.keys(errors).length > 0 ? errors : null;
}

const VALID_SUPPORT_TOPICS: SupportTopic[] = [
  "general",
  "onboarding",
  "billing",
  "whatsapp",
  "technical",
];

const VALID_SUPPORT_STATUSES: SupportRequestStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "closed",
];

export interface SupportRequestInput {
  name: string;
  email: string;
  phone?: string;
  businessName?: string;
  topic: SupportTopic;
  subject: string;
  message: string;
}

export function validateSupportRequestInput(
  input: SupportRequestInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) {
    errors.name = ["Name must be between 2 and 100 characters."];
  }

  const email = input.email.trim();
  if (email.length < 5 || email.length > 160 || !isValidEmail(email)) {
    errors.email = ["Please enter a valid email address (5–160 characters)."];
  }

  const phone = (input.phone ?? "").trim();
  if (phone && (phone.length > 32 || !isValidPhone(phone))) {
    errors.phone = [
      "Please enter a valid phone number (up to 32 characters) or leave blank.",
    ];
  }

  const businessName = (input.businessName ?? "").trim();
  if (businessName.length > 120) {
    errors.businessName = ["Business name must be 120 characters or fewer."];
  }

  if (!VALID_SUPPORT_TOPICS.includes(input.topic)) {
    errors.topic = [
      "Select a valid support topic (General, Onboarding, Billing, WhatsApp, or Technical).",
    ];
  }

  const subject = input.subject.trim();
  if (subject.length < 3 || subject.length > 160) {
    errors.subject = ["Subject must be between 3 and 160 characters."];
  }

  const message = input.message.trim();
  if (message.length < 10 || message.length > 2000) {
    errors.message = ["Message must be between 10 and 2000 characters."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

export interface AdminSupportUpdateInput {
  requestId: string;
  status: SupportRequestStatus;
  adminNotes?: string;
}

export function validateAdminSupportUpdateInput(
  input: AdminSupportUpdateInput
): Record<string, string[]> | null {
  const errors: Record<string, string[]> = {};

  if (!isValidUuid(input.requestId)) {
    errors.requestId = ["Invalid support request identifier."];
  }

  if (!VALID_SUPPORT_STATUSES.includes(input.status)) {
    errors.status = [
      "Status must be one of open, in_progress, resolved, or closed.",
    ];
  }

  const adminNotes = (input.adminNotes ?? "").trim();
  if (adminNotes.length > 2000) {
    errors.adminNotes = ["Admin notes must be 2000 characters or fewer."];
  }

  return Object.keys(errors).length > 0 ? errors : null;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { roundMoney } from "@/lib/analytics";
import { getTodayIsoInTimezone } from "@/lib/format";
import { validatePaymentInput } from "@/lib/validation";
import type { Database, PaymentMethod } from "@/types/database";

const DUMMY_BOOKING_ID = "00000000-0000-4000-8000-000000000001";

export interface ParsedInitialPaymentInput {
  collectNow: boolean;
  paymentMethod: PaymentMethod;
  rawPaidAmount: string;
}

export interface ValidatedInitialPaymentResult {
  fieldErrors: Record<string, string[]> | null;
  amount: number;
  paymentTimestamp: string;
}

export interface InsertInitialBookingPaymentParams {
  businessId: string;
  bookingId: string;
  customerId: string;
  amount: number;
  paymentMethod: PaymentMethod;
  paymentTimestamp: string;
  userId: string;
}

/**
 * Parses optional instant-payment fields submitted alongside a booking or customer+booking form.
 */
export function parseOptionalInitialPaymentInput(
  formData: FormData
): ParsedInitialPaymentInput {
  const rawCollect = String(formData.get("collectPaymentNow") ?? "")
    .trim()
    .toLowerCase();
  const collectNow =
    rawCollect === "on" || rawCollect === "true" || rawCollect === "1";

  const rawMethod = String(formData.get("paymentMethod") ?? "").trim();
  const paymentMethod = (rawMethod || "cash") as PaymentMethod;
  const rawPaidAmount = String(formData.get("paidAmount") ?? "");

  return {
    collectNow,
    paymentMethod,
    rawPaidAmount,
  };
}

/**
 * Validates optional instant-payment input against the server-fetched service price
 * before any customer or booking rows are written.
 */
export function validateInitialPaymentBeforeCreate(params: {
  collectNow: boolean;
  servicePrice: number;
  paymentMethod: PaymentMethod;
  rawPaidAmount: string;
  timezone: string;
  bookingDate: string;
}): ValidatedInitialPaymentResult {
  if (!params.collectNow) {
    return {
      fieldErrors: null,
      amount: 0,
      paymentTimestamp: "",
    };
  }

  const normalizedPrice = roundMoney(Number(params.servicePrice));
  const trimmedAmount = params.rawPaidAmount.trim();
  const parsedAmount =
    trimmedAmount === "" ? normalizedPrice : Number(trimmedAmount);
  const amount = Number.isFinite(parsedAmount) ? roundMoney(parsedAmount) : NaN;

  const rawErrors = validatePaymentInput({
    bookingId: DUMMY_BOOKING_ID,
    amount,
    paymentMethod: params.paymentMethod,
    remainingBalance: normalizedPrice,
  });

  if (rawErrors) {
    const fieldErrors: Record<string, string[]> = {};
    if (rawErrors.amount) {
      fieldErrors.paidAmount = rawErrors.amount;
    }
    if (rawErrors.paymentMethod) {
      fieldErrors.paymentMethod = rawErrors.paymentMethod;
    }

    if (Object.keys(fieldErrors).length > 0) {
      return {
        fieldErrors,
        amount: 0,
        paymentTimestamp: "",
      };
    }
  }

  const todayIso = getTodayIsoInTimezone(params.timezone);
  const paymentTimestamp =
    !params.bookingDate || params.bookingDate === todayIso
      ? new Date().toISOString()
      : `${params.bookingDate}T12:00:00.000Z`;

  return {
    fieldErrors: null,
    amount,
    paymentTimestamp,
  };
}

/**
 * Inserts the initial payment recorded during booking creation, with a graceful
 * PGRST204/schema-cache fallback matching `recordPaymentAction`.
 */
export async function insertInitialBookingPayment(
  supabase: SupabaseClient<Database>,
  params: InsertInitialBookingPaymentParams
) {
  const roundedAmount = roundMoney(params.amount);

  let { error } = await supabase.from("payments").insert({
    business_id: params.businessId,
    booking_id: params.bookingId,
    customer_id: params.customerId,
    amount: roundedAmount,
    payment_method: params.paymentMethod,
    payment_date: params.paymentTimestamp,
    notes: "Collected during booking",
    idempotency_key: null,
    recorded_by: params.userId,
  });

  // Graceful fallback if 20261216210000_payment_idempotency.sql has not been applied yet
  if (
    error &&
    (error.code === "PGRST204" || error.message?.includes("schema cache"))
  ) {
    const fallback = await supabase.from("payments").insert({
      business_id: params.businessId,
      booking_id: params.bookingId,
      amount: roundedAmount,
      payment_method: params.paymentMethod,
      payment_date: params.paymentTimestamp,
      notes: "Collected during booking",
      recorded_by: params.userId,
    });
    error = fallback.error;
  }

  return { error };
}

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { roundMoney } from "@/lib/analytics";
import { getTodayIsoInTimezone } from "@/lib/format";
import { isValidUuid, validatePaymentInput } from "@/lib/validation";
import type { PaymentMethod } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

const recentIdempotencyKeys = new Set<string>();

function resolvePaymentTimestamp(
  paymentDate: string,
  timezone: string
): string {
  const todayIso = getTodayIsoInTimezone(timezone);
  if (!paymentDate || paymentDate === todayIso) {
    return new Date().toISOString();
  }
  return `${paymentDate}T12:00:00.000Z`;
}

export async function recordPaymentAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  const bookingId = String(formData.get("bookingId") ?? "").trim();
  const rawAmount = Number(formData.get("amount") ?? NaN);
  const amount = Number.isFinite(rawAmount) ? roundMoney(rawAmount) : NaN;
  const paymentMethod = String(formData.get("paymentMethod") ?? "cash").trim() as PaymentMethod;
  const paymentDate = String(formData.get("paymentDate") ?? "").trim();
  const referenceNumber = String(formData.get("referenceNumber") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();

  if (!isValidUuid(bookingId)) {
    return { success: false, error: "Select a valid booking." };
  }

  const scopedKey = idempotencyKey
    ? `${workspace.activeBusiness.id}:${idempotencyKey}`
    : "";
  if (scopedKey && recentIdempotencyKeys.has(scopedKey)) {
    return {
      success: false,
      error: "Duplicate payment submission prevented. Please verify the payment history.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: booking, error: bookingError } = await supabase
    .from("bookings")
    .select("id, customer_id, total_amount, amount_paid, status")
    .eq("id", bookingId)
    .eq("business_id", workspace.activeBusiness.id)
    .maybeSingle();

  if (bookingError || !booking) {
    return { success: false, error: "Booking not found in this business workspace." };
  }

  if (booking.status === "cancelled") {
    return {
      success: false,
      error: "Cannot record payment for a cancelled booking.",
    };
  }

  const remainingBalance = roundMoney(
    Math.max(0, Number(booking.total_amount) - Number(booking.amount_paid))
  );

  const fieldErrors = validatePaymentInput({
    bookingId,
    amount,
    paymentMethod,
    remainingBalance,
    paymentDate: paymentDate || undefined,
    notes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: fieldErrors.amount?.[0] ?? "Please review the payment details.",
      fieldErrors,
    };
  }

  if (scopedKey) {
    recentIdempotencyKeys.add(scopedKey);
    if (recentIdempotencyKeys.size > 500) {
      const firstKey = recentIdempotencyKeys.values().next().value;
      if (firstKey) recentIdempotencyKeys.delete(firstKey);
    }
  }

  const paymentTimestamp = resolvePaymentTimestamp(
    paymentDate,
    workspace.activeBusiness.timezone
  );

  let { error } = await supabase.from("payments").insert({
    business_id: workspace.activeBusiness.id,
    booking_id: booking.id,
    customer_id: booking.customer_id,
    amount: roundMoney(amount),
    payment_method: paymentMethod,
    payment_date: paymentTimestamp,
    reference_number: referenceNumber,
    notes,
    idempotency_key: idempotencyKey || null,
    recorded_by: workspace.user.id,
  });

  // Graceful fallback if 20261216210000_payment_idempotency.sql has not been applied yet
  if (
    error &&
    (error.code === "PGRST204" || error.message?.includes("schema cache"))
  ) {
    const fallback = await supabase.from("payments").insert({
      business_id: workspace.activeBusiness.id,
      booking_id: booking.id,
      amount: roundMoney(amount),
      payment_method: paymentMethod,
      payment_date: paymentTimestamp,
      reference_number: referenceNumber,
      notes,
      recorded_by: workspace.user.id,
    });
    error = fallback.error;
  }

  if (error) {
    if (error.code === "23505" && idempotencyKey) {
      return {
        success: false,
        error: "Duplicate payment submission prevented. This transaction was already recorded.",
      };
    }
    if (scopedKey) {
      recentIdempotencyKeys.delete(scopedKey);
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${booking.customer_id}`);
  revalidatePath("/dashboard/customers", "layout");

  return { success: true, message: "Payment recorded and balance updated." };
}

export async function deletePaymentAction(
  paymentId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  if (!isValidUuid(paymentId)) {
    return { success: false, error: "Invalid payment identifier." };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can delete payment entries.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const { data: targetPayment } = await supabase
    .from("payments")
    .select("id, customer_id")
    .eq("id", paymentId)
    .eq("business_id", workspace.activeBusiness.id)
    .maybeSingle();

  const { error } = await supabase
    .from("payments")
    .delete()
    .eq("id", paymentId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/customers");
  if (targetPayment?.customer_id) {
    revalidatePath(`/dashboard/customers/${targetPayment.customer_id}`);
  }
  revalidatePath("/dashboard/customers", "layout");
  return { success: true, message: "Payment entry removed and booking balance recalculated." };
}

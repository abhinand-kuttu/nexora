"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidUuid,
  validateBookingAdjustmentInput,
  validateBookingInput,
} from "@/lib/validation";
import {
  insertInitialBookingPayment,
  parseOptionalInitialPaymentInput,
  validateInitialPaymentBeforeCreate,
} from "./booking-payment-helper";
import type { BookingStatus } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

const ALLOWED_STATUSES: BookingStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
];

function revalidateBookingRelatedPaths(customerId?: string) {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/marketing");
  if (customerId) {
    revalidatePath(`/dashboard/customers/${customerId}`);
  }
}

export async function createBookingAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  const customerId = String(formData.get("customerId") ?? "").trim();
  const serviceId = String(formData.get("serviceId") ?? "").trim();
  const bookingDate = String(formData.get("bookingDate") ?? "").trim();
  const bookingTime = String(formData.get("bookingTime") ?? "").trim();
  const status = (String(formData.get("status") ?? "pending").trim() ||
    "pending") as BookingStatus;
  const notes = String(formData.get("notes") ?? "").trim();
  const paymentInput = parseOptionalInitialPaymentInput(formData);

  const fieldErrors = validateBookingInput({
    customerId,
    serviceId,
    bookingDate,
    bookingTime,
    status,
    notes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted booking fields.",
      fieldErrors,
    };
  }

  if (status === "cancelled" && paymentInput.collectNow) {
    return {
      success: false,
      error: "Cannot collect payment for a cancelled booking.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const businessId = workspace.activeBusiness.id;

  const [{ data: customer }, { data: service }] = await Promise.all([
    supabase
      .from("customers")
      .select("id")
      .eq("id", customerId)
      .eq("business_id", businessId)
      .maybeSingle(),
    supabase
      .from("services")
      .select("id, name, price, is_active")
      .eq("id", serviceId)
      .eq("business_id", businessId)
      .maybeSingle(),
  ]);

  if (!customer) {
    return {
      success: false,
      error: "Selected customer does not belong to this business workspace.",
    };
  }

  if (!service) {
    return {
      success: false,
      error: "Selected service does not belong to this business workspace.",
    };
  }

  if (!service.is_active) {
    return {
      success: false,
      error: "Selected service is inactive. Activate it or pick an active service.",
    };
  }

  const initialPayment = validateInitialPaymentBeforeCreate({
    collectNow: paymentInput.collectNow,
    servicePrice: Number(service.price),
    paymentMethod: paymentInput.paymentMethod,
    rawPaidAmount: paymentInput.rawPaidAmount,
    timezone: workspace.activeBusiness.timezone,
    bookingDate,
  });

  if (initialPayment.fieldErrors) {
    return {
      success: false,
      error:
        initialPayment.fieldErrors.paidAmount?.[0] ??
        initialPayment.fieldErrors.paymentMethod?.[0] ??
        "Please review the payment details.",
      fieldErrors: initialPayment.fieldErrors,
    };
  }

  const { data: insertedBooking, error } = await supabase
    .from("bookings")
    .insert({
      business_id: businessId,
      customer_id: customer.id,
      service_id: service.id,
      service_name: service.name,
      service_price: service.price,
      price_adjustment: 0,
      adjustment_reason: "",
      total_amount: service.price,
      booking_date: bookingDate,
      booking_time: bookingTime,
      status,
      notes,
      created_by: workspace.user.id,
    })
    .select("id")
    .single();

  if (error || !insertedBooking) {
    return { success: false, error: error?.message ?? "Failed to create booking." };
  }

  if (paymentInput.collectNow) {
    const { error: paymentError } = await insertInitialBookingPayment(supabase, {
      businessId,
      bookingId: insertedBooking.id,
      customerId: customer.id,
      amount: initialPayment.amount,
      paymentMethod: paymentInput.paymentMethod,
      paymentTimestamp: initialPayment.paymentTimestamp,
      userId: workspace.user.id,
    });

    revalidateBookingRelatedPaths(customer.id);

    if (paymentError) {
      return {
        success: false,
        error: `Booking was saved, but the payment could not be recorded (${paymentError.message}). Please record the payment from the Payments tab.`,
      };
    }

    return {
      success: true,
      message: "Booking created and payment recorded.",
    };
  }

  revalidateBookingRelatedPaths(customer.id);
  return { success: true, message: "Booking created successfully." };
}

export async function updateBookingStatusAction(
  bookingId: string,
  status: BookingStatus
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (!isValidUuid(bookingId)) {
    return { success: false, error: "Invalid booking identifier." };
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    return { success: false, error: "Invalid booking status." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", bookingId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/customers", "layout");
  return { success: true, message: `Booking status updated to ${status.replace("_", " ")}.` };
}

export async function adjustBookingPriceAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  const bookingId = String(formData.get("bookingId") ?? "").trim();
  const priceAdjustment = Number(formData.get("priceAdjustment") ?? NaN);
  const adjustmentReason = String(formData.get("adjustmentReason") ?? "").trim();

  if (!isValidUuid(bookingId)) {
    return { success: false, error: "Invalid booking identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: booking, error: fetchError } = await supabase
    .from("bookings")
    .select("id, service_price, amount_paid, status")
    .eq("id", bookingId)
    .eq("business_id", workspace.activeBusiness.id)
    .maybeSingle();

  if (fetchError || !booking) {
    return { success: false, error: "Booking not found in this business workspace." };
  }

  if (booking.status === "cancelled") {
    return {
      success: false,
      error: "Cannot adjust price on a cancelled booking.",
    };
  }

  const fieldErrors = validateBookingAdjustmentInput({
    servicePrice: Number(booking.service_price),
    priceAdjustment,
    adjustmentReason,
    amountPaid: Number(booking.amount_paid),
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted adjustment fields.",
      fieldErrors,
    };
  }

  const { error } = await supabase
    .from("bookings")
    .update({
      price_adjustment: Number(priceAdjustment.toFixed(2)),
      adjustment_reason: adjustmentReason,
    })
    .eq("id", bookingId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/customers", "layout");
  return { success: true, message: "Booking price adjustment saved." };
}

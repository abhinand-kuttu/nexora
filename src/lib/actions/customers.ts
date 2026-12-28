"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidUuid,
  normalizeIndianPhoneInput,
  validateBookingInput,
  validateCustomerInput,
} from "@/lib/validation";
import {
  insertInitialBookingPayment,
  parseOptionalInitialPaymentInput,
  validateInitialPaymentBeforeCreate,
} from "./booking-payment-helper";
import type { BookingStatus } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

const INITIAL_BOOKING_STATUSES: BookingStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
];

function isMissingMarketingColumnError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST204" ||
    error.code === "42703" ||
    (Boolean(error.message?.includes("schema cache")) &&
      Boolean(error.message?.includes("column")))
  );
}

function parseMarketingOptInCheckbox(formData: FormData): boolean {
  const value = formData.get("marketingOptIn");
  return value === "on" || value === "true";
}

export async function createCustomerAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = normalizeIndianPhoneInput(String(formData.get("phone") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const vehicleNumber = String(formData.get("vehicleNumber") ?? "").trim().toUpperCase();
  const vehicleModel = String(formData.get("vehicleModel") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const marketingOptIn = parseMarketingOptInCheckbox(formData);

  const serviceId = String(formData.get("serviceId") ?? "").trim();
  const bookingDate = String(formData.get("bookingDate") ?? "").trim();
  const bookingTime = String(formData.get("bookingTime") ?? "").trim();
  const bookingStatus = (String(formData.get("bookingStatus") ?? "pending").trim() ||
    "pending") as BookingStatus;
  const bookingNotes = String(formData.get("bookingNotes") ?? "").trim();
  const paymentInput = parseOptionalInitialPaymentInput(formData);

  const customerErrors = validateCustomerInput({
    fullName,
    phone,
    email,
    vehicleNumber,
    vehicleModel,
    notes,
    marketingOptIn,
  });

  const fieldErrors: Record<string, string[]> = {
    ...(customerErrors ?? {}),
  };

  if (serviceId !== "") {
    const rawBookingErrors = validateBookingInput({
      customerId: "00000000-0000-4000-8000-000000000000",
      serviceId,
      bookingDate,
      bookingTime,
      status: bookingStatus,
      notes: bookingNotes,
    });
    if (rawBookingErrors?.serviceId) {
      fieldErrors.serviceId = rawBookingErrors.serviceId;
    }
    if (rawBookingErrors?.bookingDate) {
      fieldErrors.bookingDate = rawBookingErrors.bookingDate;
    }
    if (rawBookingErrors?.bookingTime) {
      fieldErrors.bookingTime = rawBookingErrors.bookingTime;
    }
    if (!INITIAL_BOOKING_STATUSES.includes(bookingStatus)) {
      fieldErrors.bookingStatus = ["Select a valid initial booking status."];
    }
    if (rawBookingErrors?.notes) {
      fieldErrors.bookingNotes = ["Booking notes must be 500 characters or fewer."];
    }
  }

  if (Object.keys(fieldErrors).length > 0) {
    return {
      success: false,
      error: customerErrors
        ? "Please fix the highlighted customer fields."
        : "Please fix the highlighted booking fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const businessId = workspace.activeBusiness.id;

  let selectedService: {
    id: string;
    name: string;
    price: number;
    is_active: boolean;
  } | null = null;
  let initialPayment = {
    fieldErrors: null as Record<string, string[]> | null,
    amount: 0,
    paymentTimestamp: "",
  };

  if (serviceId !== "") {
    const { data: service, error: serviceError } = await supabase
      .from("services")
      .select("id, name, price, is_active")
      .eq("id", serviceId)
      .eq("business_id", businessId)
      .maybeSingle();

    if (serviceError) {
      return { success: false, error: serviceError.message };
    }

    if (!service) {
      return {
        success: false,
        error: "Selected service does not belong to this business workspace.",
        fieldErrors: {
          serviceId: ["Selected service does not belong to this business workspace."],
        },
      };
    }

    if (!service.is_active) {
      return {
        success: false,
        error: "Selected service is inactive. Activate it or pick an active service.",
        fieldErrors: {
          serviceId: ["Selected service is inactive. Activate it or pick an active service."],
        },
      };
    }

    initialPayment = validateInitialPaymentBeforeCreate({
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

    selectedService = service;
  }

  const nowIso = new Date().toISOString();
  const baseInsert = {
    business_id: businessId,
    full_name: fullName,
    phone,
    email: email || null,
    vehicle_number: vehicleNumber,
    vehicle_model: vehicleModel,
    notes,
    category_fields: {
      category_slug: workspace.activeBusiness.category?.slug ?? "car_wash",
      vehicle_number: vehicleNumber,
      vehicle_model: vehicleModel,
    },
    created_by: workspace.user.id,
  };

  let { data: insertedCustomer, error } = await supabase
    .from("customers")
    .insert({
      ...baseInsert,
      marketing_opt_in: marketingOptIn,
      marketing_opt_in_at: marketingOptIn ? nowIso : null,
      marketing_unsubscribed_at: null,
    })
    .select("id")
    .single();

  if (isMissingMarketingColumnError(error)) {
    const fallback = await supabase
      .from("customers")
      .insert(baseInsert)
      .select("id")
      .single();
    insertedCustomer = fallback.data;
    error = fallback.error;
  }

  if (error || !insertedCustomer) {
    return {
      success: false,
      error: error?.message ?? "Failed to create customer record.",
    };
  }

  if (selectedService) {
    const { data: insertedBooking, error: bookingInsertError } = await supabase.from("bookings").insert({
      business_id: businessId,
      customer_id: insertedCustomer.id,
      service_id: selectedService.id,
      service_name: selectedService.name,
      service_price: selectedService.price,
      price_adjustment: 0,
      adjustment_reason: "",
      total_amount: selectedService.price,
      booking_date: bookingDate,
      booking_time: bookingTime,
      status: bookingStatus,
      notes: bookingNotes,
      created_by: workspace.user.id,
    }).select("id").single();

    if (bookingInsertError) {
      const { data: deletedCustomer, error: rollbackError } = await supabase
        .from("customers")
        .delete()
        .eq("id", insertedCustomer.id)
        .eq("business_id", businessId)
        .select("id")
        .maybeSingle();

      if (rollbackError || !deletedCustomer) {
        revalidatePath("/dashboard");
        revalidatePath("/dashboard/customers");
        revalidatePath("/dashboard/marketing");
        return {
          success: false,
          error: `Saved customer ${fullName}, but the booking could not be created (${bookingInsertError.message}). Please book the service directly on their row.`,
        };
      }

      return { success: false, error: bookingInsertError.message };
    }

    if (!insertedBooking) {
      revalidatePath("/dashboard");
      revalidatePath("/dashboard/customers");
      revalidatePath("/dashboard/marketing");
      return {
        success: false,
        error: `Saved customer ${fullName}, but the booking ID was not returned. Please verify their booking on their row.`,
      };
    }

    if (paymentInput.collectNow) {
      const { error: paymentError } = await insertInitialBookingPayment(supabase, {
        businessId,
        bookingId: insertedBooking.id,
        customerId: insertedCustomer.id,
        amount: initialPayment.amount,
        paymentMethod: paymentInput.paymentMethod,
        paymentTimestamp: initialPayment.paymentTimestamp,
        userId: workspace.user.id,
      });

      revalidatePath("/dashboard");
      revalidatePath("/dashboard/customers");
      revalidatePath("/dashboard/bookings");
      revalidatePath("/dashboard/payments");
      revalidatePath("/dashboard/reports");
      revalidatePath("/dashboard/marketing");

      if (paymentError) {
        return {
          success: false,
          error: `Added customer ${fullName} and booked ${selectedService.name}, but the payment could not be recorded (${paymentError.message}). Please record the payment from the Payments tab.`,
        };
      }

      return {
        success: true,
        message: `Added customer ${fullName}, booked ${selectedService.name}, and recorded payment.`,
      };
    }

    revalidatePath("/dashboard");
    revalidatePath("/dashboard/customers");
    revalidatePath("/dashboard/bookings");
    revalidatePath("/dashboard/payments");
    revalidatePath("/dashboard/reports");
    revalidatePath("/dashboard/marketing");
    return {
      success: true,
      message: `Added customer ${fullName} with booking for ${selectedService.name}.`,
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/marketing");
  return { success: true, message: `Added customer ${fullName}.` };
}

export async function updateCustomerAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  const customerId = String(formData.get("customerId") ?? "").trim();

  if (!isValidUuid(customerId)) {
    return { success: false, error: "Invalid customer identifier." };
  }

  const fullName = String(formData.get("fullName") ?? "").trim();
  const phone = normalizeIndianPhoneInput(String(formData.get("phone") ?? ""));
  const email = String(formData.get("email") ?? "").trim();
  const vehicleNumber = String(formData.get("vehicleNumber") ?? "").trim().toUpperCase();
  const vehicleModel = String(formData.get("vehicleModel") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const marketingOptIn = parseMarketingOptInCheckbox(formData);

  const fieldErrors = validateCustomerInput({
    fullName,
    phone,
    email,
    vehicleNumber,
    vehicleModel,
    notes,
    marketingOptIn,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted customer fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const baseUpdate = {
    full_name: fullName,
    phone,
    email: email || null,
    vehicle_number: vehicleNumber,
    vehicle_model: vehicleModel,
    notes,
    category_fields: {
      category_slug: workspace.activeBusiness.category?.slug ?? "car_wash",
      vehicle_number: vehicleNumber,
      vehicle_model: vehicleModel,
    },
  };

  const { data: existing, error: existingError } = await supabase
    .from("customers")
    .select("marketing_opt_in, marketing_opt_in_at, marketing_unsubscribed_at")
    .eq("id", customerId)
    .eq("business_id", workspace.activeBusiness.id)
    .maybeSingle();

  let error: { code?: string; message: string } | null = null;

  if (isMissingMarketingColumnError(existingError)) {
    const fallback = await supabase
      .from("customers")
      .update(baseUpdate)
      .eq("id", customerId)
      .eq("business_id", workspace.activeBusiness.id);
    error = fallback.error;
  } else {
    if (
      marketingOptIn &&
      existing?.marketing_unsubscribed_at &&
      workspace.activeRole !== "owner" &&
      workspace.activeRole !== "admin"
    ) {
      return {
        success: false,
        error:
          "Only business owners or admins can re-opt in a customer who previously unsubscribed.",
      };
    }

    const nowIso = new Date().toISOString();
    const marketingUpdate = marketingOptIn
      ? {
          marketing_opt_in: true,
          marketing_opt_in_at:
            existing?.marketing_opt_in && existing.marketing_opt_in_at
              ? existing.marketing_opt_in_at
              : nowIso,
          marketing_unsubscribed_at: null,
        }
      : {
          marketing_opt_in: false,
          marketing_opt_in_at: existing?.marketing_opt_in_at ?? null,
          marketing_unsubscribed_at: existing?.marketing_opt_in
            ? nowIso
            : (existing?.marketing_unsubscribed_at ?? null),
        };

    const res = await supabase
      .from("customers")
      .update({
        ...baseUpdate,
        ...marketingUpdate,
      })
      .eq("id", customerId)
      .eq("business_id", workspace.activeBusiness.id);
    error = res.error;

    if (isMissingMarketingColumnError(error)) {
      const fallback = await supabase
        .from("customers")
        .update(baseUpdate)
        .eq("id", customerId)
        .eq("business_id", workspace.activeBusiness.id);
      error = fallback.error;
    }
  }

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  revalidatePath("/dashboard/marketing");
  return { success: true, message: "Customer details updated." };
}

export async function setCustomerMarketingConsentAction(
  customerId: string,
  optIn: boolean
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (!isValidUuid(customerId)) {
    return { success: false, error: "Invalid customer identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { data: existing, error: loadError } = await supabase
    .from("customers")
    .select(
      "id, full_name, marketing_opt_in, marketing_opt_in_at, marketing_unsubscribed_at"
    )
    .eq("id", customerId)
    .eq("business_id", workspace.activeBusiness.id)
    .maybeSingle();

  if (isMissingMarketingColumnError(loadError)) {
    return {
      success: false,
      error:
        "Phase 4 marketing consent columns are not applied yet. Run the latest Supabase migration first.",
    };
  }

  if (loadError) {
    return { success: false, error: loadError.message };
  }

  if (!existing) {
    return {
      success: false,
      error: "Customer record was not found in this business workspace.",
    };
  }

  if (
    optIn &&
    existing.marketing_unsubscribed_at &&
    workspace.activeRole !== "owner" &&
    workspace.activeRole !== "admin"
  ) {
    return {
      success: false,
      error:
        "Only business owners or admins can re-opt in a customer who previously unsubscribed.",
    };
  }

  const nowIso = new Date().toISOString();
  const updatePayload = optIn
    ? {
        marketing_opt_in: true,
        marketing_opt_in_at:
          existing.marketing_opt_in && existing.marketing_opt_in_at
            ? existing.marketing_opt_in_at
            : nowIso,
        marketing_unsubscribed_at: null,
      }
    : {
        marketing_opt_in: false,
        marketing_opt_in_at: existing.marketing_opt_in_at ?? null,
        marketing_unsubscribed_at: nowIso,
      };

  const { error: updateError } = await supabase
    .from("customers")
    .update(updatePayload)
    .eq("id", customerId)
    .eq("business_id", workspace.activeBusiness.id);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  revalidatePath("/dashboard/marketing");

  return {
    success: true,
    message: optIn
      ? `${existing.full_name} opted in to WhatsApp marketing.`
      : `${existing.full_name} opted out of WhatsApp marketing.`,
  };
}

export async function deleteCustomerAction(
  customerId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  if (!isValidUuid(customerId)) {
    return { success: false, error: "Invalid customer identifier." };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can delete customer records.",
    };
  }

  const supabase = await createServerSupabaseClient();

  // Safeguard: block deletion when customer has booking history
  const { count } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("business_id", workspace.activeBusiness.id)
    .eq("customer_id", customerId);

  if ((count ?? 0) > 0) {
    return {
      success: false,
      error: `Cannot delete this customer because they have ${count} recorded booking(s). Historical bookings and payment ledgers must be preserved.`,
    };
  }

  const { error } = await supabase
    .from("customers")
    .delete()
    .eq("id", customerId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return {
      success: false,
      error:
        error.code === "23503"
          ? "Cannot delete customer because linked bookings exist."
          : error.message,
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  return { success: true, message: "Customer removed." };
}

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
import {
  buildPostWashAlertMessage,
  buildPostWashQuickActionUrl,
  normalizeCustomerAlertPhone,
} from "@/lib/notifications/post-wash";
import { sendCustomerSmsNotification } from "@/lib/notifications/sms";
import {
  isWhatsAppIntegrationPaused,
  WHATSAPP_PAUSED_MESSAGE,
} from "@/lib/whatsapp/oauth";
import { getDecryptedWhatsAppCredentialsForBusiness } from "@/lib/whatsapp/report-service";
import { sendWhatsAppPostWashNotification } from "@/lib/whatsapp/cloud-api";
import type {
  BookingStatus,
  CustomerNotificationChannel,
} from "@/types/database";
import type {
  ActionResult,
  PostWashNotificationPayload,
} from "@/types/nexora";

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

function isMissingPostWashLogSchemaError(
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

export async function updateBookingStatusAction(
  bookingId: string,
  status: BookingStatus
): Promise<ActionResult<{ postWashNotification?: PostWashNotificationPayload }>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (!isValidUuid(bookingId)) {
    return { success: false, error: "Invalid booking identifier." };
  }
  if (!ALLOWED_STATUSES.includes(status)) {
    return { success: false, error: "Invalid booking status." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();
  const { data: updatedBooking, error } = await supabase
    .from("bookings")
    .update({ status })
    .eq("id", bookingId)
    .eq("business_id", businessId)
    .select("id")
    .maybeSingle();

  if (error) {
    return { success: false, error: error.message };
  }

  if (!updatedBooking) {
    return {
      success: false,
      error: "Booking not found in this business workspace.",
    };
  }

  let postWashNotification: PostWashNotificationPayload | undefined;

  if (status === "completed") {
    try {
      const [{ data: bookingRow }, { data: prefsRow }] = await Promise.all([
        supabase
          .from("bookings")
          .select(
            "id, customer_id, service_name, total_amount, amount_paid, customers(full_name, phone, vehicle_number, vehicle_model)"
          )
          .eq("id", bookingId)
          .eq("business_id", businessId)
          .maybeSingle(),
        supabase
          .from("notification_preferences")
          .select("*")
          .eq("business_id", businessId)
          .maybeSingle(),
      ]);

      const channel: CustomerNotificationChannel =
        prefsRow?.customer_notification_channel === "sms" ? "sms" : "whatsapp";
      const enabled = prefsRow?.post_wash_alert_enabled ?? true;

      const joinedCustomer = bookingRow?.customers
        ? Array.isArray(bookingRow.customers)
          ? bookingRow.customers[0]
          : bookingRow.customers
        : null;

      const customerName = joinedCustomer?.full_name?.trim() || "Customer";
      const rawPhone = joinedCustomer?.phone ?? "";
      const recipientPhone = normalizeCustomerAlertPhone(rawPhone);
      const balanceDue = Math.max(
        0,
        Number(bookingRow?.total_amount ?? 0) -
          Number(bookingRow?.amount_paid ?? 0)
      );

      const message = buildPostWashAlertMessage({
        businessName: workspace.activeBusiness.name,
        customerName: joinedCustomer?.full_name,
        serviceName: bookingRow?.service_name,
        vehicleNumber: joinedCustomer?.vehicle_number,
        vehicleModel: joinedCustomer?.vehicle_model,
        balanceDue,
        currency: workspace.activeBusiness.currency,
      });

      const quickActionUrl = recipientPhone
        ? buildPostWashQuickActionUrl(channel, recipientPhone, message)
        : null;

      let apiStatus: PostWashNotificationPayload["apiStatus"] = "skipped";
      let apiDetail = "";

      if (!enabled) {
        apiStatus = "disabled";
        apiDetail =
          "Post-wash alerts are paused in Notification Settings. Use the quick action link to notify manually if needed.";
      } else if (!recipientPhone) {
        apiStatus = "skipped";
        apiDetail =
          "Customer phone number is missing or invalid for WhatsApp/SMS delivery.";
      } else if (channel === "whatsapp") {
        let logMode: "api" | "quick_link" | "skipped" = "skipped";
        let logStatus: "sent" | "failed" | "skipped" = "skipped";
        let providerMessageId: string | null = null;
        let errorMessage: string | null = null;

        if (isWhatsAppIntegrationPaused()) {
          apiStatus = "skipped";
          apiDetail = WHATSAPP_PAUSED_MESSAGE;
          logMode = "quick_link";
          logStatus = "skipped";
          errorMessage = WHATSAPP_PAUSED_MESSAGE;
        } else {
          const { credentials, reason, migrationPending } =
            await getDecryptedWhatsAppCredentialsForBusiness(businessId);

          if (!credentials) {
            apiStatus = "skipped";
            apiDetail =
              reason ??
              (migrationPending
                ? "WhatsApp connection migration is pending. Use 1-tap WhatsApp send."
                : "WhatsApp Business Account is not connected. Use 1-tap WhatsApp send.");
            logMode = "quick_link";
            logStatus = "skipped";
            errorMessage = apiDetail;
          } else {
            const vehicleLabel =
              [joinedCustomer?.vehicle_model, joinedCustomer?.vehicle_number]
                .map((v) => (v ?? "").trim())
                .filter(Boolean)
                .join(" ") || null;

            const waRes = await sendWhatsAppPostWashNotification({
              credentials,
              recipientNumber: recipientPhone,
              customerName: joinedCustomer?.full_name,
              businessName: workspace.activeBusiness.name,
              serviceName: bookingRow?.service_name,
              vehicleLabel,
            });

            logMode = "api";
            if (waRes.ok) {
              apiStatus = "sent";
              apiDetail =
                "Post-wash WhatsApp alert sent automatically via Meta Cloud API.";
              logStatus = "sent";
              providerMessageId = waRes.messageId ?? null;
            } else {
              apiStatus = "failed";
              apiDetail =
                waRes.errorMessage ??
                "WhatsApp API delivery failed. Use 1-tap WhatsApp send.";
              logStatus = "failed";
              errorMessage = apiDetail;
            }
          }
        }

        const { error: logErr } = await supabase
          .from("customer_notification_logs")
          .insert({
            business_id: businessId,
            booking_id: bookingId,
            customer_id: bookingRow?.customer_id ?? null,
            channel: "whatsapp",
            delivery_mode: logMode,
            recipient_phone: recipientPhone,
            message_body: message,
            status: logStatus,
            provider: "meta_whatsapp",
            provider_message_id: providerMessageId,
            error_message: errorMessage,
          });

        if (logErr && !isMissingPostWashLogSchemaError(logErr)) {
          console.error(
            "Failed to record WhatsApp post-wash notification log:",
            logErr.message
          );
        }
      } else {
        const smsRes = await sendCustomerSmsNotification({
          phone: recipientPhone,
          message,
        });

        let logMode: "api" | "quick_link" | "skipped" = "api";
        let logStatus: "sent" | "failed" | "skipped" = "skipped";
        let errorMessage: string | null = null;

        if (smsRes.ok) {
          apiStatus = "sent";
          apiDetail = "Post-wash SMS sent automatically via SMS gateway.";
          logStatus = "sent";
        } else if (smsRes.skipped) {
          apiStatus = "skipped";
          apiDetail =
            smsRes.error ??
            "Automated SMS gateway is disabled or not configured. Use 1-tap SMS send.";
          logMode = "quick_link";
          logStatus = "skipped";
          errorMessage = apiDetail;
        } else {
          apiStatus = "failed";
          apiDetail =
            smsRes.error ??
            "SMS gateway delivery failed. Use 1-tap SMS send.";
          logStatus = "failed";
          errorMessage = apiDetail;
        }

        const { error: logErr } = await supabase
          .from("customer_notification_logs")
          .insert({
            business_id: businessId,
            booking_id: bookingId,
            customer_id: bookingRow?.customer_id ?? null,
            channel: "sms",
            delivery_mode: logMode,
            recipient_phone: recipientPhone,
            message_body: message,
            status: logStatus,
            provider: smsRes.provider ?? null,
            provider_message_id: smsRes.messageId ?? null,
            error_message: errorMessage,
          });

        if (logErr && !isMissingPostWashLogSchemaError(logErr)) {
          console.error(
            "Failed to record SMS post-wash notification log:",
            logErr.message
          );
        }
      }

      postWashNotification = {
        bookingId,
        channel,
        enabled,
        customerName,
        recipientPhone,
        message,
        quickActionUrl,
        apiStatus,
        apiDetail,
      };
    } catch (notifyErr) {
      console.error(
        "Non-fatal post-wash notification error:",
        notifyErr instanceof Error ? notifyErr.message : notifyErr
      );
    }
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  revalidatePath("/dashboard/payments");
  revalidatePath("/dashboard/reports");
  revalidatePath("/dashboard/customers", "layout");
  return {
    success: true,
    message: `Booking status updated to ${status.replace("_", " ")}.`,
    ...(postWashNotification ? { data: { postWashNotification } } : {}),
  };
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

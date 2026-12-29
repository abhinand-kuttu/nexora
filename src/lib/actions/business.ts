"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isValidUuid, validateBusinessInput } from "@/lib/validation";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/data/workspace";
import type { CustomerNotificationChannel } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

export async function registerBusinessAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Supabase is not configured. Check your .env.local credentials.",
    };
  }

  const input = {
    name: String(formData.get("name") ?? "").trim(),
    ownerName: String(formData.get("ownerName") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    phone: String(formData.get("phone") ?? "").trim(),
    categoryId: String(formData.get("categoryId") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    timezone:
      String(formData.get("timezone") ?? "Asia/Kolkata").trim() || "Asia/Kolkata",
    currency: String(formData.get("currency") ?? "INR").trim() || "INR",
  };

  const rawChannel = String(formData.get("customerNotificationChannel") ?? "whatsapp")
    .trim()
    .toLowerCase();
  const customerNotificationChannel: CustomerNotificationChannel =
    rawChannel === "sms" ? "sms" : "whatsapp";

  const fieldErrors = validateBusinessInput(input);
  if (fieldErrors) {
    return {
      success: false,
      error: "Please review the highlighted business registration fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return {
      success: false,
      error: "Your session expired. Please sign in again to register your business.",
    };
  }

  const { data: business, error } = await supabase.rpc(
    "create_business_with_owner",
    {
      p_name: input.name,
      p_owner_name: input.ownerName,
      p_email: input.email,
      p_phone: input.phone,
      p_category_id: input.categoryId,
      p_address: input.address,
      p_timezone: input.timezone,
      p_currency: input.currency,
    }
  );

  if (error || !business) {
    return {
      success: false,
      error:
        error?.message ??
        "Unable to register business. Ensure the Supabase migration has been applied.",
    };
  }

  const { error: prefsError } = await supabase
    .from("notification_preferences")
    .upsert(
      {
        business_id: business.id,
        customer_notification_channel: customerNotificationChannel,
        post_wash_alert_enabled: true,
        whatsapp_recipient_number: input.phone,
        whatsapp_report_timezone: input.timezone,
        updated_by: user.id,
      },
      { onConflict: "business_id" }
    );

  if (
    prefsError &&
    prefsError.code !== "PGRST204" &&
    prefsError.code !== "42703" &&
    !prefsError.message?.includes("schema cache")
  ) {
    console.error(
      "Non-fatal notification_preferences upsert error during business registration:",
      prefsError.message
    );
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, business.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });

  revalidatePath("/dashboard", "layout");
  redirect("/dashboard");
}

export async function switchBusinessAction(
  businessId: string
): Promise<ActionResult> {
  if (!isSupabaseConfigured() || !isValidUuid(businessId)) {
    return {
      success: false,
      error: "Invalid business workspace identifier.",
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      success: false,
      error: "Authentication required.",
    };
  }

  // Verify membership through RLS before switching active workspace cookie
  const { data: membership, error } = await supabase
    .from("business_members")
    .select("business_id")
    .eq("business_id", businessId)
    .eq("user_id", user.id)
    .eq("status", "active")
    .maybeSingle();

  if (error || !membership) {
    return {
      success: false,
      error: "You do not have active access to that business workspace.",
    };
  }

  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_BUSINESS_COOKIE, businessId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
  });

  await supabase
    .from("profiles")
    .update({ default_business_id: businessId })
    .eq("id", user.id);

  revalidatePath("/dashboard", "layout");
  return { success: true };
}

export async function updateBusinessProfileAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Supabase is not configured.",
    };
  }

  const businessId = String(formData.get("businessId") ?? "").trim();
  const input = {
    name: String(formData.get("name") ?? "").trim(),
    ownerName: String(formData.get("ownerName") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    phone: String(formData.get("phone") ?? "").trim(),
    categoryId: String(formData.get("categoryId") ?? "").trim(),
    address: String(formData.get("address") ?? "").trim(),
    timezone:
      String(formData.get("timezone") ?? "Asia/Kolkata").trim() || "Asia/Kolkata",
    currency: String(formData.get("currency") ?? "INR").trim() || "INR",
  };

  if (!isValidUuid(businessId)) {
    return { success: false, error: "Invalid business ID." };
  }

  const fieldErrors = validateBusinessInput(input);
  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted business profile fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { success: false, error: "Authentication required." };
  }

  const { error } = await supabase
    .from("businesses")
    .update({
      name: input.name,
      owner_name: input.ownerName,
      email: input.email,
      phone: input.phone,
      address: input.address,
      timezone: input.timezone,
      currency: input.currency,
    })
    .eq("id", businessId);

  if (error) {
    return {
      success: false,
      error:
        error.code === "42501"
          ? "Only business owners or admins can update the business profile."
          : error.message,
    };
  }

  revalidatePath("/dashboard", "layout");
  revalidatePath("/dashboard/settings");

  return {
    success: true,
    message: "Business profile updated successfully.",
  };
}

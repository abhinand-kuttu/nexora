"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { isValidUuid, validateCustomerInput } from "@/lib/validation";
import type { ActionResult } from "@/types/nexora";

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
  const phone = String(formData.get("phone") ?? "").trim();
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
  const nowIso = new Date().toISOString();
  const baseInsert = {
    business_id: workspace.activeBusiness.id,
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

  let { error } = await supabase.from("customers").insert({
    ...baseInsert,
    marketing_opt_in: marketingOptIn,
    marketing_opt_in_at: marketingOptIn ? nowIso : null,
    marketing_unsubscribed_at: null,
  });

  if (isMissingMarketingColumnError(error)) {
    const fallback = await supabase.from("customers").insert(baseInsert);
    error = fallback.error;
  }

  if (error) {
    return { success: false, error: error.message };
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
  const phone = String(formData.get("phone") ?? "").trim();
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

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { isValidUuid, validateCustomerInput } from "@/lib/validation";
import type { ActionResult } from "@/types/nexora";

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

  const fieldErrors = validateCustomerInput({
    fullName,
    phone,
    email,
    vehicleNumber,
    vehicleModel,
    notes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted customer fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("customers").insert({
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
  });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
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

  const fieldErrors = validateCustomerInput({
    fullName,
    phone,
    email,
    vehicleNumber,
    vehicleModel,
    notes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted customer fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("customers")
    .update({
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
    })
    .eq("id", customerId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/customers");
  revalidatePath(`/dashboard/customers/${customerId}`);
  return { success: true, message: "Customer details updated." };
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

"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import { isValidUuid, validateServiceInput } from "@/lib/validation";
import type { ActionResult } from "@/types/nexora";

export async function createServiceAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const price = Number(formData.get("price") ?? NaN);
  const durationMinutes = Number(formData.get("durationMinutes") ?? 30);

  const fieldErrors = validateServiceInput({
    name,
    description,
    price,
    durationMinutes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted service fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("services").insert({
    business_id: workspace.activeBusiness.id,
    name,
    description,
    price: Number(price.toFixed(2)),
    duration_minutes: durationMinutes,
    is_active: true,
    category_fields: {
      category_slug: workspace.activeBusiness.category?.slug ?? "car_wash",
    },
    created_by: workspace.user.id,
  });

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  return { success: true, message: `Added service "${name}".` };
}

export async function updateServiceAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  const serviceId = String(formData.get("serviceId") ?? "").trim();

  if (!isValidUuid(serviceId)) {
    return { success: false, error: "Invalid service identifier." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim();
  const price = Number(formData.get("price") ?? NaN);
  const durationMinutes = Number(formData.get("durationMinutes") ?? 30);
  const isActive = formData.get("isActive") !== "false";

  const fieldErrors = validateServiceInput({
    name,
    description,
    price,
    durationMinutes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted service fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("services")
    .update({
      name,
      description,
      price: Number(price.toFixed(2)),
      duration_minutes: durationMinutes,
      is_active: isActive,
    })
    .eq("id", serviceId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  return { success: true, message: `Updated service "${name}".` };
}

export async function toggleServiceActiveAction(
  serviceId: string,
  nextActive: boolean
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  if (!isValidUuid(serviceId)) {
    return { success: false, error: "Invalid service identifier." };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase
    .from("services")
    .update({ is_active: nextActive })
    .eq("id", serviceId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  return {
    success: true,
    message: nextActive ? "Service activated." : "Service deactivated.",
  };
}

export async function deleteServiceAction(
  serviceId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();
  if (!isValidUuid(serviceId)) {
    return { success: false, error: "Invalid service identifier." };
  }

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can delete services.",
    };
  }

  const supabase = await createServerSupabaseClient();

  const { count } = await supabase
    .from("bookings")
    .select("id", { count: "exact", head: true })
    .eq("business_id", workspace.activeBusiness.id)
    .eq("service_id", serviceId);

  if ((count ?? 0) > 0) {
    return {
      success: false,
      error: `This service is linked to ${count} booking(s). Deactivate the service instead to preserve booking history.`,
    };
  }

  const { error } = await supabase
    .from("services")
    .delete()
    .eq("id", serviceId)
    .eq("business_id", workspace.activeBusiness.id);

  if (error) {
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/services");
  revalidatePath("/dashboard/customers");
  revalidatePath("/dashboard/bookings");
  return { success: true, message: "Service deleted." };
}

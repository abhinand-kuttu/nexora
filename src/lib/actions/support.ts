"use server";

import { revalidatePath } from "next/cache";
import { checkPlatformAdminAccess } from "@/lib/billing/admin";
import {
  getActiveBusinessCookie,
  getAuthenticatedProfileOrNull,
  getUserMemberships,
} from "@/lib/data/workspace";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  isValidUuid,
  validateAdminSupportUpdateInput,
  validateSupportRequestInput,
} from "@/lib/validation";
import type { SupportRequestStatus, SupportTopic } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

function isMissingPhase6SupportError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

/**
 * Public & authenticated support intake Server Action.
 * Never chains `.select()` on insert so `anon` submissions succeed without SELECT RLS.
 */
export async function submitSupportRequestAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Support intake is unavailable because Supabase is not configured.",
    };
  }

  const name = String(formData.get("name") ?? "").trim();
  const email = String(formData.get("email") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const businessName = String(formData.get("businessName") ?? "").trim();
  const topic = String(formData.get("topic") ?? "general").trim() as SupportTopic;
  const subject = String(formData.get("subject") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  const requestedBusinessId = String(formData.get("businessId") ?? "").trim();

  const fieldErrors = validateSupportRequestInput({
    name,
    email,
    phone,
    businessName,
    topic,
    subject,
    message,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the highlighted support form fields.",
      fieldErrors,
    };
  }

  let submittedBy: string | null = null;
  let businessId: string | null = null;
  let resolvedBusinessName = businessName;

  const authInfo = await getAuthenticatedProfileOrNull();
  if (authInfo) {
    submittedBy = authInfo.user.id;
    const memberships = await getUserMemberships(authInfo.user.id);
    if (memberships.length > 0) {
      const cookieBusinessId = await getActiveBusinessCookie();
      const preferredId =
        requestedBusinessId && isValidUuid(requestedBusinessId)
          ? requestedBusinessId
          : cookieBusinessId ?? authInfo.profile.default_business_id;

      const matchedMembership =
        (preferredId
          ? memberships.find((m) => m.business_id === preferredId)
          : undefined) ?? memberships[0];

      if (matchedMembership) {
        businessId = matchedMembership.business_id;
        if (!resolvedBusinessName) {
          resolvedBusinessName = matchedMembership.business.name.slice(0, 120);
        }
      }
    }
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("support_requests").insert({
    business_id: businessId,
    submitted_by: submittedBy,
    name,
    email,
    phone,
    business_name: resolvedBusinessName,
    topic,
    subject,
    message,
    status: "open",
  });

  if (error) {
    if (isMissingPhase6SupportError(error)) {
      return {
        success: false,
        error:
          "Support intake table is not yet initialized in Supabase. Please apply the Phase 6 migration.",
      };
    }
    return { success: false, error: error.message };
  }

  revalidatePath("/dashboard/admin/support");
  return {
    success: true,
    message:
      "Thank you for reaching out. Your support request has been logged and our team will reply shortly.",
  };
}

/**
 * Platform-admin-only Server Action to triage and resolve support requests.
 */
export async function adminUpdateSupportRequestAction(
  _prevState: ActionResult | null,
  formData: FormData
): Promise<ActionResult> {
  if (!isSupabaseConfigured()) {
    return {
      success: false,
      error: "Supabase is not configured.",
    };
  }

  const authInfo = await getAuthenticatedProfileOrNull();
  if (!authInfo) {
    return { success: false, error: "Authentication required." };
  }

  const access = await checkPlatformAdminAccess(
    authInfo.user.id,
    authInfo.user.email
  );
  if (access.migrationPending) {
    return {
      success: false,
      error:
        "Platform admin tables are not yet applied in Supabase. Run the Phase 5 and Phase 6 migrations first.",
    };
  }
  if (!access.emailAuthorized || !access.dbAdminRowPresent || !access.isAuthorized) {
    return {
      success: false,
      error:
        "Platform administrator access denied. Both NEXORA_PLATFORM_ADMIN_EMAILS allowlist and a public.platform_admins row are required.",
    };
  }

  const requestId = String(formData.get("requestId") ?? "").trim();
  const status = String(formData.get("status") ?? "").trim() as SupportRequestStatus;
  const adminNotes = String(formData.get("adminNotes") ?? "").trim();

  const fieldErrors = validateAdminSupportUpdateInput({
    requestId,
    status,
    adminNotes,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please correct the support update fields.",
      fieldErrors,
    };
  }

  const isResolved = status === "resolved" || status === "closed";
  const supabase = await createServerSupabaseClient();

  const { data: updated, error } = await supabase
    .from("support_requests")
    .update({
      status,
      admin_notes: adminNotes,
      resolved_at: isResolved ? new Date().toISOString() : null,
      resolved_by: isResolved ? authInfo.user.id : null,
    })
    .eq("id", requestId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (isMissingPhase6SupportError(error)) {
      return {
        success: false,
        error:
          "Phase 6 support_requests table is not yet applied in Supabase.",
      };
    }
    return { success: false, error: error.message };
  }

  if (!updated) {
    return { success: false, error: "Support request not found." };
  }

  revalidatePath("/dashboard/admin/support");
  return {
    success: true,
    message: `Support request updated to ${status.replace("_", " ")}.`,
  };
}

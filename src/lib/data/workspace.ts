import "server-only";

import { cache } from "react";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { isValidUuid } from "@/lib/validation";
import type {
  BusinessCategoryRow,
  BusinessMemberRole,
  NotificationPreferencesRow,
  ProfileRow,
} from "@/types/database";
import type {
  BusinessWithCategory,
  MembershipWithBusiness,
  WorkspaceContext,
} from "@/types/nexora";

export const ACTIVE_BUSINESS_COOKIE = "nexora_active_business";

export async function getActiveBusinessCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  const value = cookieStore.get(ACTIVE_BUSINESS_COOKIE)?.value;
  if (!value || !isValidUuid(value)) {
    return null;
  }
  return value;
}

export async function getBusinessCategories(): Promise<BusinessCategoryRow[]> {
  if (!isSupabaseConfigured()) {
    return [];
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("business_categories")
    .select("*")
    .in("status", ["active", "coming_soon"])
    .order("sort_order", { ascending: true });

  if (error) {
    console.error("Failed to fetch business categories:", error.message);
    return [];
  }

  return data ?? [];
}

export const getAuthenticatedProfileOrNull = cache(async (): Promise<{
  user: { id: string; email: string };
  profile: ProfileRow;
} | null> => {
  await io();
  if (!isSupabaseConfigured()) {
    return null;
  }

  const supabase = await createServerSupabaseClient();
  let user = null;
  try {
    const {
      data: { user: fetchedUser },
      error: authError,
    } = await supabase.auth.getUser();
    if (authError || !fetchedUser) {
      return null;
    }
    user = fetchedUser;
  } catch {
    return null;
  }

  const { data: existingProfile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    console.error("Error fetching user profile:", profileError.message);
  }

  if (existingProfile) {
    return {
      user: { id: user.id, email: user.email ?? existingProfile.email },
      profile: existingProfile,
    };
  }

  const metaName =
    typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name.trim()
      : "";
  const metaPhone =
    typeof user.user_metadata?.phone === "string"
      ? user.user_metadata.phone.trim()
      : "";

  const { data: createdProfile, error: upsertError } = await supabase
    .from("profiles")
    .upsert(
      {
        id: user.id,
        email: user.email ?? "",
        full_name: metaName,
        phone: metaPhone,
      },
      { onConflict: "id" }
    )
    .select("*")
    .single();

  if (upsertError || !createdProfile) {
    return {
      user: { id: user.id, email: user.email ?? "" },
      profile: {
        id: user.id,
        full_name: metaName,
        email: user.email ?? "",
        phone: metaPhone,
        avatar_url: null,
        default_business_id: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    };
  }

  return {
    user: { id: user.id, email: user.email ?? createdProfile.email },
    profile: createdProfile,
  };
});

export const getUserMemberships = cache(async (
  userId: string
): Promise<MembershipWithBusiness[]> => {
  if (!isSupabaseConfigured()) {
    return [];
  }

  const supabase = await createServerSupabaseClient();
  const { data: memberRows, error: memberError } = await supabase
    .from("business_members")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("joined_at", { ascending: true });

  if (memberError || !memberRows || memberRows.length === 0) {
    if (memberError) {
      console.error("Failed to fetch memberships:", memberError.message);
    }
    return [];
  }

  const businessIds = memberRows.map((m) => m.business_id);
  const { data: businessRows, error: businessError } = await supabase
    .from("businesses")
    .select("*")
    .in("id", businessIds)
    .eq("status", "active");

  if (businessError || !businessRows) {
    if (businessError) {
      console.error("Failed to fetch businesses:", businessError.message);
    }
    return [];
  }

  const categoryIds = Array.from(new Set(businessRows.map((b) => b.category_id)));
  const { data: categoryRows } = await supabase
    .from("business_categories")
    .select("*")
    .in("id", categoryIds);

  const categoryMap = new Map<string, BusinessCategoryRow>(
    (categoryRows ?? []).map((cat) => [cat.id, cat])
  );
  const businessMap = new Map<string, BusinessWithCategory>(
    businessRows.map((biz) => [
      biz.id,
      {
        ...biz,
        category: categoryMap.get(biz.category_id) ?? null,
      },
    ])
  );

  const memberships: MembershipWithBusiness[] = [];
  for (const member of memberRows) {
    const business = businessMap.get(member.business_id);
    if (business) {
      memberships.push({
        ...member,
        business,
      });
    }
  }

  return memberships;
});

export const getWorkspaceContextOrRedirect = cache(async (): Promise<WorkspaceContext> => {
  await io();
  if (!isSupabaseConfigured()) {
    redirect("/login?error=supabase_not_configured");
  }

  const authInfo = await getAuthenticatedProfileOrNull();
  if (!authInfo) {
    redirect("/login");
  }

  const memberships = await getUserMemberships(authInfo.user.id);
  if (memberships.length === 0) {
    redirect("/onboarding");
  }

  const cookieBusinessId = await getActiveBusinessCookie();
  const preferredId = cookieBusinessId ?? authInfo.profile.default_business_id;

  const activeMembership =
    memberships.find((m) => m.business_id === preferredId) ?? memberships[0];

  const supabase = await createServerSupabaseClient();
  const { data: prefs } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("business_id", activeMembership.business_id)
    .maybeSingle();

  const rawPrefs = prefs as NotificationPreferencesRow | null;
  const normalizedPrefs: NotificationPreferencesRow | null = rawPrefs
    ? {
        ...rawPrefs,
        customer_notification_channel:
          rawPrefs.customer_notification_channel === "sms" ? "sms" : "whatsapp",
        post_wash_alert_enabled: rawPrefs.post_wash_alert_enabled ?? true,
      }
    : null;

  return {
    user: authInfo.user,
    profile: authInfo.profile,
    memberships,
    activeMembership,
    activeBusiness: activeMembership.business,
    activeRole: activeMembership.role as BusinessMemberRole,
    notificationPreferences: normalizedPrefs,
  };
});

export async function getOnboardingPageData(): Promise<{
  user: { id: string; email: string };
  profile: ProfileRow;
  categories: BusinessCategoryRow[];
  existingBusinessCount: number;
}> {
  if (!isSupabaseConfigured()) {
    redirect("/login?error=supabase_not_configured");
  }

  const authInfo = await getAuthenticatedProfileOrNull();
  if (!authInfo) {
    redirect("/login?next=/onboarding");
  }

  const [categories, memberships] = await Promise.all([
    getBusinessCategories(),
    getUserMemberships(authInfo.user.id),
  ]);

  return {
    user: authInfo.user,
    profile: authInfo.profile,
    categories,
    existingBusinessCount: memberships.length,
  };
}

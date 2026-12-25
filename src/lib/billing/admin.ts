import "server-only";

import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { PlatformAdminAccessStatus } from "@/types/nexora";

function isMissingPhase5TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

export function parsePlatformAdminEmails(): string[] {
  const raw = process.env.NEXORA_PLATFORM_ADMIN_EMAILS ?? "";
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    )
  );
}

export function isEmailAuthorizedPlatformAdmin(
  email: string | null | undefined
): boolean {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!normalized) return false;
  const allowlist = parsePlatformAdminEmails();
  return allowlist.includes(normalized);
}

/**
 * Verifies BOTH env allowlist membership (`NEXORA_PLATFORM_ADMIN_EMAILS`)
 * AND presence of the user's row in `public.platform_admins` (via RLS-scoped query).
 */
export const checkPlatformAdminAccess = cache(async (
  userId: string,
  email: string | null | undefined
): Promise<PlatformAdminAccessStatus> => {
  const normalizedEmail = (email ?? "").trim().toLowerCase();
  const emailAuthorized = isEmailAuthorizedPlatformAdmin(normalizedEmail);

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("platform_admins")
    .select("user_id, email")
    .eq("user_id", userId)
    .maybeSingle();

  if (isMissingPhase5TableError(error)) {
    return {
      isAuthorized: false,
      emailAuthorized,
      dbAdminRowPresent: false,
      migrationPending: true,
      normalizedEmail,
    };
  }

  const dbAdminRowPresent = Boolean(!error && data?.user_id === userId);

  return {
    isAuthorized: emailAuthorized && dbAdminRowPresent,
    emailAuthorized,
    dbAdminRowPresent,
    migrationPending: false,
    normalizedEmail,
  };
});

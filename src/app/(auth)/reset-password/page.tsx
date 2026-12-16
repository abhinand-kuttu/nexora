import { Suspense } from "react";
import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Reset Password",
};

async function ResetPasswordContent() {
  const sessionInfo = await getAuthenticatedProfileOrNull();
  return (
    <>
      <SupabaseConfigBanner />
      <ResetPasswordForm hasSession={Boolean(sessionInfo)} />
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <ResetPasswordContent />
    </Suspense>
  );
}

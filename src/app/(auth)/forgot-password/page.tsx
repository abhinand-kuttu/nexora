import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";

export const metadata: Metadata = {
  title: "Forgot Password",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <SupabaseConfigBanner />
      <ForgotPasswordForm />
    </>
  );
}

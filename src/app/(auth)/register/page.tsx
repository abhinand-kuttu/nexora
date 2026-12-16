import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";

export const metadata: Metadata = {
  title: "Register Owner Account",
};

export default function RegisterPage() {
  return (
    <>
      <SupabaseConfigBanner />
      <RegisterForm />
    </>
  );
}

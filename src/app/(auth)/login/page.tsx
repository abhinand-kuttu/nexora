import { Suspense } from "react";
import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";
import { CardSkeleton } from "@/components/ui/skeleton";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";

export const metadata: Metadata = {
  title: "Sign In",
};

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const params = await searchParams;
  return (
    <>
      <SupabaseConfigBanner />
      <LoginForm nextPath={params.next} urlError={params.error} />
    </>
  );
}

export default function LoginPage(props: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <LoginContent searchParams={props.searchParams} />
    </Suspense>
  );
}

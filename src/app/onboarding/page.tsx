import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LogOut, ShieldCheck } from "lucide-react";
import { signOutAction } from "@/lib/actions/auth";
import { getOnboardingPageData } from "@/lib/data/workspace";
import { BusinessOnboardingForm } from "@/components/onboarding/business-onboarding-form";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CardSkeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = {
  title: "Business Onboarding",
};

async function OnboardingContent() {
  const { user, profile, categories, existingBusinessCount } =
    await getOnboardingPageData();

  return (
    <div className="min-h-screen bg-[#060913] nexora-grid-bg">
      <header className="border-b border-slate-800/80 bg-[#0B1120]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-6">
          <NexoraLogo href={existingBusinessCount > 0 ? "/dashboard" : "/onboarding"} />

          <div className="flex items-center gap-3">
            {existingBusinessCount > 0 && (
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700/80 bg-[#121A2D] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#19243D] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to Dashboard
              </Link>
            )}
            <form action={signOutAction}>
              <Button variant="ghost" size="sm" type="submit">
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-6 py-10 space-y-6 animate-fade-up">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Badge variant="brand" className="mb-2">
              <ShieldCheck className="h-3 w-3" />
              {existingBusinessCount > 0
                ? "Add Another Business Workspace"
                : "Step 2 of 2 — Business Onboarding"}
            </Badge>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Set up your Nexora business tenant
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Signed in as{" "}
              <span className="font-mono text-slate-200">{user.email}</span>
            </p>
          </div>
        </div>

        <BusinessOnboardingForm
          categories={categories}
          defaultOwnerName={profile.full_name}
          defaultEmail={profile.email || user.email}
          defaultPhone={profile.phone}
        />
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060913] flex items-center justify-center p-6">
          <div className="w-full max-w-2xl">
            <CardSkeleton />
          </div>
        </div>
      }
    >
      <OnboardingContent />
    </Suspense>
  );
}

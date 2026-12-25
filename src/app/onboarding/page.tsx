import { Suspense } from "react";
import { io } from "next/cache";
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
import { ThemeToggle } from "@/components/ui/theme-toggle";

export const metadata: Metadata = {
  title: "Business Onboarding",
};

async function OnboardingContent() {
  await io();
  const { user, profile, categories, existingBusinessCount } =
    await getOnboardingPageData();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Badge variant="brand">
            <ShieldCheck className="h-3 w-3" />
            {existingBusinessCount > 0
              ? "Add Another Business Workspace"
              : "Step 2 of 2 — Business Onboarding"}
          </Badge>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Signed in as{" "}
            <span className="font-mono text-slate-900 dark:text-slate-200">
              {user.email}
            </span>
          </p>
        </div>

        {existingBusinessCount > 0 && (
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:bg-[#19243D] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Dashboard
          </Link>
        )}
      </div>

      <BusinessOnboardingForm
        categories={categories}
        defaultOwnerName={profile.full_name}
        defaultEmail={profile.email || user.email}
        defaultPhone={profile.phone}
      />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <div className="min-h-screen bg-[var(--background)] nexora-grid-bg">
      <header className="border-b border-slate-200/80 bg-white/85 dark:border-slate-800/80 dark:bg-[#0B1120]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
          <NexoraLogo href="/dashboard" />
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <form action={signOutAction}>
              <Button variant="ghost" size="sm" type="submit">
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </Button>
            </form>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-6 animate-fade-up">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Set up your Nexora business tenant
        </h1>

        <Suspense fallback={<CardSkeleton />}>
          <OnboardingContent />
        </Suspense>
      </main>
    </div>
  );
}

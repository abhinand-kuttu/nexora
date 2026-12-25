import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import type { Metadata } from "next";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  HeadphonesIcon,
  Info,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wrench,
} from "lucide-react";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";

export const metadata: Metadata = {
  title: "Pricing — NEXORA PRO",
  description:
    "Simple, transparent SaaS pricing for NEXORA PRO. ₹2,499/month platform subscription, ₹10,000 one-time installation fee, and separate prepaid WhatsApp API usage wallet.",
};

const INCLUDED_FEATURES = [
  "Customers & vehicle history management",
  "Services catalog & pricing engine",
  "Bookings & daily workflow scheduling",
  "Full & partial payments tracking (Cash, UPI, Card)",
  "Analytics & real-time revenue reports",
  "Weekly Sunday 9 PM Owner WhatsApp Reports",
  "14-Day Marketing Automation campaigns",
  "Multi-Tenant PostgreSQL RLS data isolation",
  "Dedicated platform support & onboarding",
];

const SUPPORT_HIGHLIGHTS = [
  {
    icon: Wrench,
    title: "Guided Setup Assistance",
    description:
      "Hands-on workspace onboarding, business profile setup, service catalog configuration, and team access setup.",
  },
  {
    icon: MessageSquareText,
    title: "WhatsApp Template Guidance",
    description:
      "Help drafting and submitting Meta-compliant utility and marketing templates for your business.",
  },
  {
    icon: Clock,
    title: "Email & WhatsApp Support Hours",
    description:
      "Monday to Saturday, 10:00 AM – 7:00 PM IST via priority email and WhatsApp business support.",
  },
  {
    icon: ShieldCheck,
    title: "Cancel Anytime",
    description:
      "No long-term lock-in contracts. Cancel your monthly subscription anytime right from your billing dashboard.",
  },
];

async function HeaderSessionCta() {
  await io();
  const session = await getAuthenticatedProfileOrNull();

  if (session) {
    return (
      <Link
        href="/dashboard"
        className="inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-xs font-medium text-white shadow-lg shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
      >
        Open Dashboard
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <Link
        href="/login"
        className="inline-flex h-9 items-center rounded-xl border border-slate-700/80 bg-[#11182C] px-4 text-xs font-medium text-slate-200 hover:border-slate-500 transition-colors"
      >
        Sign in
      </Link>
      <Link
        href="/register?next=/dashboard/billing"
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-xs font-medium text-white shadow-lg shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
      >
        Get Started
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

async function SubscribeCtaButton() {
  await io();
  const session = await getAuthenticatedProfileOrNull();
  const href = session
    ? "/dashboard/billing"
    : "/register?next=/dashboard/billing";

  return (
    <Link
      href={href}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 text-sm font-semibold text-white shadow-xl shadow-blue-950/50 transition-all hover:from-blue-500 hover:to-indigo-500"
    >
      Subscribe Now
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

export default function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#060913] nexora-grid-bg">
      <header className="border-b border-slate-800/80 bg-[#080D1B]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <div className="shrink-0">
            <NexoraLogo />
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="hidden sm:inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-medium text-slate-300 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Home
            </Link>
            <Suspense
              fallback={
                <div className="h-9 w-36 animate-pulse rounded-xl bg-slate-800/70" />
              }
            >
              <HeaderSessionCta />
            </Suspense>
          </div>
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-5xl px-6 py-14 sm:py-20 space-y-12">
        {/* Hero */}
        <section className="mx-auto max-w-2xl text-center space-y-4">
          <Badge variant="brand">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Simple, Transparent Pricing
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.12]">
            One complete plan for your service business.
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-400">
            Everything you need to run daily operations, track payments, isolate
            tenant data, and automate customer follow-ups — with zero hidden
            bundles.
          </p>
        </section>

        {/* Single Plan Card: NEXORA PRO */}
        <section className="mx-auto max-w-3xl space-y-5">
          <div className="nexora-panel rounded-2xl border border-blue-500/35 p-6 sm:p-8 shadow-2xl shadow-blue-950/30 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800/80 pb-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-white">
                    NEXORA PRO
                  </h2>
                  <Badge variant="success">Recommended Plan</Badge>
                </div>
                <p className="text-xs sm:text-sm text-slate-400 max-w-md">
                  Full-access multi-tenant operations platform for Car Wash and
                  modern service businesses.
                </p>
              </div>

              <div className="text-left sm:text-right">
                <div className="flex items-baseline gap-1.5 sm:justify-end">
                  <span className="text-4xl sm:text-5xl font-semibold tracking-tight text-white">
                    ₹2,499
                  </span>
                  <span className="text-sm font-medium text-slate-400">
                    / month
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Recurring platform subscription · Cancel anytime
                </p>
              </div>
            </div>

            {/* Included Features */}
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Everything Included in NEXORA PRO
              </h3>
              <ul className="grid gap-3 sm:grid-cols-2 text-sm text-slate-200">
                {INCLUDED_FEATURES.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm leading-snug">
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Primary CTA */}
            <div className="pt-2 space-y-3">
              <Suspense
                fallback={
                  <div className="h-12 w-full animate-pulse rounded-xl bg-slate-800/70" />
                }
              >
                <SubscribeCtaButton />
              </Suspense>
              <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-400">
                <Info className="h-3.5 w-3.5 shrink-0 text-blue-400" aria-hidden="true" />
                Razorpay Test Mode active initially · Live charges are currently
                disabled.
              </p>
            </div>
          </div>

          {/* Separate Commercial Callout Boxes */}
          <div className="grid gap-4 md:grid-cols-2">
            {/* Callout Box 1: One-time Installation & Onboarding Fee */}
            <div className="nexora-panel rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-5 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-500/15 text-amber-300">
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-amber-300/90">
                    One-Time Setup
                  </p>
                  <h3 className="text-sm font-semibold text-white">
                    One-time Installation &amp; Onboarding Fee: ₹10,000
                  </h3>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Paid once during initial business onboarding for setup,
                configuration, and staff walkthrough. Kept strictly separate
                from your ₹2,499/month recurring subscription.
              </p>
            </div>

            {/* Callout Box 2: WhatsApp API Usage & Recharge */}
            <div className="nexora-panel rounded-2xl border border-blue-500/25 bg-blue-500/[0.04] p-5 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-400/25 bg-blue-500/15 text-blue-300">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-blue-300/90">
                    Billed Separately
                  </p>
                  <h3 className="text-sm font-semibold text-white">
                    WhatsApp API Usage &amp; Recharge: Billed Separately
                  </h3>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Prepaid wallet with transparent Meta cost + Nexora margin + GST
                breakdown. WhatsApp API messaging usage is{" "}
                <strong className="text-slate-200">NOT</strong> included in the
                ₹2,499/mo subscription.
              </p>
            </div>
          </div>
        </section>

        {/* Support & Onboarding Details Card */}
        <section className="mx-auto max-w-3xl">
          <div className="nexora-panel rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="flex items-center gap-3 border-b border-slate-800/80 pb-4">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-400/20 bg-emerald-500/15 text-emerald-300">
                <HeadphonesIcon className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-base font-semibold text-white">
                  Support &amp; Onboarding Details
                </h2>
                <p className="text-xs text-slate-400">
                  Dedicated assistance to get your team live quickly and
                  confidently.
                </p>
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              {SUPPORT_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-[#0B1120] text-blue-300">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <h3 className="text-sm font-medium text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-400">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}

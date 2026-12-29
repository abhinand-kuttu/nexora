import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import type { Metadata } from "next";
import {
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
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { Badge } from "@/components/ui/badge";
import { NEXORA_PRO_PRICING_COPY } from "@/lib/billing/pricing";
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
  "Downloadable CSV Sales Reports & analytics",
  "Post-Wash Customer Alerts (WhatsApp or SMS)",
  "14-Day opt-in Marketing Automation campaigns",
  "Multi-Tenant PostgreSQL RLS data isolation",
  "Dedicated platform support & onboarding",
];

const SUPPORT_HIGHLIGHTS = [
  {
    icon: Wrench,
    title: "Guided Setup Assistance",
    description:
      "Hands-on workspace onboarding, business profile setup, service catalog configuration, and team access walkthrough.",
  },
  {
    icon: MessageSquareText,
    title: "WhatsApp Template Guidance",
    description:
      "Assistance drafting and preparing Meta-compliant utility and marketing templates for your business.",
  },
  {
    icon: Clock,
    title: "Support Hours (IST)",
    description:
      "Monday to Saturday, 10:00 AM – 7:00 PM IST via our dedicated support intake and priority email.",
  },
  {
    icon: ShieldCheck,
    title: "Cancel Anytime",
    description:
      "No long-term lock-in contracts. Cancel your monthly subscription anytime right from your billing dashboard.",
  },
];

async function SubscribeCtaButton() {
  await io();
  const session = await getAuthenticatedProfileOrNull();
  const href = session
    ? "/dashboard/billing"
    : "/register?next=/dashboard/billing";

  return (
    <Link
      href={href}
      className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 dark:shadow-xl dark:shadow-blue-950/50 transition-all hover:from-blue-500 hover:to-indigo-500"
    >
      {session ? "Go to Billing Dashboard" : "Subscribe Now"}
      <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

export default function PricingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader
        activePath="/pricing"
        registerHref="/register?next=/dashboard/billing"
      />

      <main className="flex-1 mx-auto w-full max-w-5xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-12 sm:space-y-16">
        {/* Hero */}
        <section className="mx-auto max-w-2xl text-center space-y-4">
          <Badge variant="brand">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Simple, Transparent Pricing
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            One complete plan for your service business.
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Everything you need to run daily operations, track payments, isolate
            tenant data, and automate customer follow-ups—with zero hidden
            bundles.
          </p>
        </section>

        {/* Single Plan Card: NEXORA PRO */}
        <section className="mx-auto max-w-3xl space-y-5">
          <div className="nexora-panel rounded-2xl border border-blue-500/35 p-6 sm:p-8 shadow-xl shadow-blue-600/10 dark:shadow-2xl dark:shadow-blue-950/30 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80 pb-6">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
                    {NEXORA_PRO_PRICING_COPY.planName}
                  </h2>
                  <Badge variant="success">Recommended Plan</Badge>
                </div>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 max-w-md">
                  {NEXORA_PRO_PRICING_COPY.monthlyDescription}
                </p>
              </div>

              <div className="text-left sm:text-right">
                <div className="flex items-baseline gap-1.5 sm:justify-end">
                  <span className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
                    {NEXORA_PRO_PRICING_COPY.monthlyPriceLabel}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Recurring platform subscription · Cancel anytime
                </p>
              </div>
            </div>

            {/* Included Features */}
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Everything Included in NEXORA PRO
              </h3>
              <ul className="grid gap-3 sm:grid-cols-2 text-sm text-slate-700 dark:text-slate-200">
                {INCLUDED_FEATURES.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5">
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-xs sm:text-sm leading-snug">
                      {feature}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Transparent Pre-Checkout Breakdown of All 3 Charges */}
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 p-4 space-y-2.5 dark:border-slate-800 dark:bg-[#090F1D]/80">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Pre-Checkout Charge Transparency
              </p>
              <div className="grid gap-2 text-xs text-slate-700 dark:text-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{NEXORA_PRO_PRICING_COPY.planName}</span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">
                    {NEXORA_PRO_PRICING_COPY.monthlyPriceLabel}
                  </strong>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>One-time installation and onboarding fee</span>
                  <strong className="text-slate-900 dark:text-white tabular-nums">
                    ₹10,000 (once per business)
                  </strong>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>WhatsApp API usage</span>
                  <strong className="text-slate-900 dark:text-white">
                    Separate prepaid recharge
                  </strong>
                </div>
              </div>
              <p className="pt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.preCheckoutDisclosure}
              </p>
            </div>

            {/* Primary CTA */}
            <div className="pt-2 space-y-3">
              <Suspense
                fallback={
                  <div className="h-12 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                }
              >
                <SubscribeCtaButton />
              </Suspense>
              <p className="flex items-start sm:items-center justify-center gap-1.5 text-center text-xs text-slate-600 dark:text-slate-400">
                <Info
                  className="mt-0.5 sm:mt-0 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                <span>
                  Billing runs in Razorpay Test Mode initially; live Razorpay
                  charges and live WhatsApp API billing remain disabled until
                  approved and configured.
                </span>
              </p>
            </div>
          </div>

          {/* Separate Commercial Callout Boxes */}
          <div
            id="setup-and-wallet"
            className="scroll-mt-24 grid gap-4 md:grid-cols-2"
          >
            {/* Callout Box 1: One-time Installation & Onboarding Fee */}
            <div className="nexora-panel rounded-2xl border border-amber-300/70 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-500/[0.04] p-5 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-300">
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-amber-700 dark:text-amber-300/90">
                    One-Time Setup
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {NEXORA_PRO_PRICING_COPY.installationTitle}
                  </h3>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.installationDescription}
              </p>
            </div>

            {/* Callout Box 2: WhatsApp API Usage & Recharge */}
            <div className="nexora-panel rounded-2xl border border-blue-200 bg-blue-50/70 dark:border-blue-500/25 dark:bg-blue-500/[0.04] p-5 space-y-2.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-100 text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-blue-700 dark:text-blue-300/90">
                    Billed Separately
                  </p>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {NEXORA_PRO_PRICING_COPY.whatsappTitle}
                  </h3>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.whatsappDescription}
              </p>
            </div>
          </div>
        </section>

        {/* Support & Onboarding Details Card */}
        <section className="mx-auto max-w-3xl">
          <div className="nexora-panel rounded-2xl p-6 sm:p-7 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <HeadphonesIcon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Support &amp; Onboarding Details
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Dedicated assistance to get your team live quickly and
                    confidently.
                  </p>
                </div>
              </div>

              <Link
                href="/contact?topic=billing"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-200 dark:hover:border-slate-500 transition-colors"
              >
                Ask a Billing Question
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              {SUPPORT_HIGHLIGHTS.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.title} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-800 dark:bg-[#0B1120] dark:text-blue-300">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <h3 className="text-sm font-medium text-slate-900 dark:text-white">
                        {item.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Embedded FAQ */}
        <section className="mx-auto max-w-3xl space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Pricing &amp; Billing FAQ
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Still have questions?{" "}
              <Link
                href="/contact"
                className="font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Contact our support team
              </Link>
              .
            </p>
          </div>
          <FaqAccordion />
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

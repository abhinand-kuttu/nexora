import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Info,
  Megaphone,
  MessageSquareText,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";
import { FaqAccordion } from "@/components/marketing/faq-accordion";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { Badge } from "@/components/ui/badge";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";

export const metadata: Metadata = {
  title: "Nexora — Multi-Tenant Operations Platform for Service Businesses",
  description:
    "Manage customers, vehicle profiles, bookings, partial/full payments, weekly Sunday 9 PM owner WhatsApp reports, and 14-day opt-in retention automation with PostgreSQL RLS isolation.",
};

const SAAS_FEATURES = [
  {
    icon: Users,
    title: "Customers & Vehicle Profiles",
    description:
      "Maintain structured customer contacts, vehicle numbers and models, service history, and explicit marketing opt-in preferences per tenant.",
  },
  {
    icon: CalendarClock,
    title: "Bookings & Workflow Status",
    description:
      "Schedule appointments from your service catalog and track every job cleanly across Scheduled, In Progress, Completed, and Cancelled states.",
  },
  {
    icon: CreditCard,
    title: "Partial/Full Payments & Balances",
    description:
      "Record Cash, UPI, and Card payments against each booking with automatic paid, partial, and pending balance reconciliation.",
  },
  {
    icon: MessageSquareText,
    title: "Weekly Sunday 9 PM Owner Reports",
    description:
      "Receive automated Sunday 9:00 PM executive summaries of bookings, revenue collected, and outstanding dues—with a customizable schedule.",
  },
  {
    icon: Megaphone,
    title: "14-Day Opt-In Retention Automation",
    description:
      "Re-engage returning customers with consent-gated 14-day promotional follow-ups, eligible audience filtering, and per-message logs.",
  },
  {
    icon: ShieldCheck,
    title: "Multi-Tenant PostgreSQL RLS + Prepaid Wallet",
    description:
      "Every business record is isolated by business_id Row Level Security, paired with a separate prepaid WhatsApp API usage wallet.",
  },
];

const HOW_IT_WORKS_STEPS = [
  {
    step: "01",
    title: "Create Owner Account & Onboard Workspace",
    description:
      "Register your owner credentials and complete guided tenant setup to receive an isolated business_id workspace.",
  },
  {
    step: "02",
    title: "Configure Catalog, Bookings & Payments",
    description:
      "Add your Car Wash & Detailing services, create customer and vehicle records, schedule bookings, and track partial or full payments.",
  },
  {
    step: "03",
    title: "Connect Customer-Owned Meta WhatsApp & Weekly Schedule",
    description:
      "Link your business's Meta WhatsApp Business Account when ready and customize your Sunday 9 PM owner report cadence.",
  },
  {
    step: "04",
    title: "Track Prepaid Usage & Scale Safely",
    description:
      "Keep your ₹2,499/mo platform subscription separate from prepaid WhatsApp API recharges, and expand to multiple locations cleanly.",
  },
];

const PREVIEW_OPERATIONS = [
  {
    label: "Exterior Foam Wash + Interior Vacuum",
    meta: "Bay 02 · Scheduled → In Progress",
    amount: "₹1,200",
    status: "Partial Paid",
  },
  {
    label: "Ceramic Coating Maintenance",
    meta: "Bay 01 · Completed",
    amount: "₹3,500",
    status: "Paid",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader activePath="/" />

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-20 sm:space-y-24">
        <SupabaseConfigBanner />

        {/* 1. Hero Section */}
        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <Badge variant="brand">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              NEXORA PRO · Multi-Tenant Service Operations
            </Badge>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
              The multi-tenant command center for modern service businesses.
            </h1>

            <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
              Built for Car Wash &amp; Detailing teams and expanding service
              verticals. Manage customer vehicles, bookings, partial or full
              payments, weekly Sunday 9 PM owner reports, and consent-gated
              retention—isolated per tenant with PostgreSQL Row Level Security.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 dark:shadow-xl dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
              >
                <Building2 className="h-4 w-4" aria-hidden="true" />
                Get Started
              </Link>
              <Link
                href="/pricing"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-medium text-slate-800 hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#10182C] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-[#17223E] transition-colors"
              >
                View Pricing
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center px-3 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
              >
                Sign in
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                ₹2,499/mo NEXORA PRO
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                Strict business_id RLS isolation
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2
                  className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                Prepaid WhatsApp wallet kept separate
              </span>
            </div>
          </div>

          {/* Realistic UI Preview Card (Explicitly Labeled as Interface Preview) */}
          <div className="lg:col-span-5">
            <div className="nexora-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                    Interface Preview · Sample Layout
                  </p>
                  <p className="mt-1 text-base font-semibold text-slate-900 dark:text-white">
                    Multi-Tenant Workspace
                  </p>
                </div>
                <Badge variant="default">Illustrative UI</Badge>
              </div>

              {/* Operations Preview */}
              <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 dark:border-slate-800/80 dark:bg-[#0B1222]/85 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <span>Multi-Tenant Operations</span>
                  <span className="text-slate-600 dark:text-slate-300">
                    Car Wash &amp; Detailing
                  </span>
                </div>
                <div className="space-y-2">
                  {PREVIEW_OPERATIONS.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#0E1629] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-slate-900 dark:text-slate-100">
                          {item.label}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.meta}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                          {item.amount}
                        </p>
                        <p className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          {item.status}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Weekly Report + Prepaid Wallet Split */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 dark:border-slate-800/80 dark:bg-[#0B1222]/85 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    <MessageSquareText
                      className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400"
                      aria-hidden="true"
                    />
                    Weekly Sunday 9 PM
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    Owner WhatsApp digest of weekly bookings, collected
                    totals, and outstanding dues. Schedule customizable in
                    settings.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 dark:border-slate-800/80 dark:bg-[#0B1222]/85 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                    <Wallet
                      className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400"
                      aria-hidden="true"
                    />
                    Prepaid WhatsApp Wallet
                  </div>
                  <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                    Billed separately from subscription. Transparent Meta rate +
                    margin + GST per message.
                  </p>
                </div>
              </div>

              <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <Info
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                Sample interface preview shown for illustration. Live Razorpay
                and Meta Cloud API features activate only after setup &amp;
                verification.
              </p>
            </div>
          </div>
        </section>

        {/* 2. Features & Benefits */}
        <section id="features" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-3">
            <Badge variant="brand">Platform Capabilities</Badge>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Everything your operations team needs in one tenant-isolated
              workspace.
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Built cleanly from the database up so daily counter workflows,
              payment balances, and owner reporting stay accurate without
              spreadsheets.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SAAS_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="nexora-panel rounded-2xl p-6 space-y-3.5 transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-400/20 dark:bg-blue-500/15 dark:text-blue-400">
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                  </span>
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                    {feature.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. How Nexora Works */}
        <section id="how-it-works" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-3">
            <Badge variant="default">Onboarding &amp; Workflow</Badge>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              How Nexora works from day one.
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              A straightforward four-step path from creating your owner account
              to running daily operations and compliant WhatsApp messaging.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS_STEPS.map((item) => (
              <div
                key={item.step}
                className="nexora-panel rounded-2xl p-5 space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <span className="inline-flex h-8 items-center rounded-lg border border-blue-200 bg-blue-50 px-2.5 font-mono text-xs font-semibold text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300">
                    Step {item.step}
                  </span>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 4. NEXORA PRO Pricing Preview */}
        <section className="space-y-6">
          <div className="nexora-panel rounded-2xl border border-blue-500/30 p-6 sm:p-8 lg:p-10 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 border-b border-slate-200/80 dark:border-slate-800/80 pb-6">
              <div className="space-y-2 max-w-xl">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="success">Single Transparent Plan</Badge>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Cancel anytime
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
                  NEXORA PRO
                </h2>
                <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Full multi-tenant platform access for your service business,
                  with clear separation between your software subscription,
                  one-time onboarding, and prepaid WhatsApp usage.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-4">
                <div className="lg:text-right">
                  <div className="flex items-baseline gap-1.5 lg:justify-end">
                    <span className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
                      ₹2,499
                    </span>
                    <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
                      / month
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Recurring platform subscription
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/register?next=/dashboard/billing"
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 text-xs sm:text-sm font-semibold text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
                  >
                    Get Started
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                  <Link
                    href="/pricing"
                    className="inline-flex h-10 items-center rounded-xl border border-slate-300 bg-white px-4 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-200 dark:hover:border-slate-500 transition-colors"
                  >
                    Full Pricing Details
                  </Link>
                </div>
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-amber-300/60 bg-amber-50/70 dark:border-amber-500/25 dark:bg-amber-500/[0.05] p-4 flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-300 bg-amber-100 text-amber-700 dark:border-amber-400/25 dark:bg-amber-500/15 dark:text-amber-300">
                  <Wrench className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    ₹10,000 One-Time Installation &amp; Onboarding
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Paid once for guided workspace setup, service catalog
                    configuration, and staff walkthrough—separate from your
                    monthly subscription.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-blue-200 bg-blue-50/70 dark:border-blue-500/25 dark:bg-blue-500/[0.05] p-4 flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-100 text-blue-700 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-300">
                  <Wallet className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white">
                    Prepaid WhatsApp API Recharge (Billed Separately)
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    WhatsApp API usage is not bundled in ₹2,499/mo. Top up a
                    prepaid wallet with transparent Meta cost + margin + GST
                    pricing.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 5. FAQ Section */}
        <section id="faq" className="scroll-mt-24 space-y-8">
          <div className="max-w-2xl space-y-3">
            <Badge variant="default">Frequently Asked Questions</Badge>
            <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Clear answers before you onboard.
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Details on NEXORA PRO pricing, the ₹10,000 one-time onboarding
              fee, prepaid WhatsApp billing, weekly owner reports, and data
              isolation.
            </p>
          </div>

          <FaqAccordion />
        </section>

        {/* 6. Contact & Support Banner */}
        <section className="nexora-panel rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Have questions about onboarding or WhatsApp setup?
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Reach our support team Monday through Saturday, 10:00 AM – 7:00 PM
              IST for guided onboarding, billing questions, or technical help.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              href="/contact"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-5 text-sm font-semibold text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
            >
              Contact Support
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/pricing"
              className="inline-flex h-11 items-center rounded-xl border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-200 dark:hover:border-slate-500 transition-colors"
            >
              Review Pricing
            </Link>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

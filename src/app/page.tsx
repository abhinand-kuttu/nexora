import { Suspense } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  Car,
  CheckCircle2,
  Database,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";

const FOUNDATION_PILLARS = [
  {
    icon: Lock,
    title: "Supabase SSR Auth",
    description:
      "Business owner registration, login, logout, password recovery, and protected dashboard routes.",
  },
  {
    icon: Database,
    title: "Multi-Tenant PostgreSQL",
    description:
      "Strict business_id scoping across profiles, businesses, business_members, and notification preferences.",
  },
  {
    icon: ShieldCheck,
    title: "Row Level Security",
    description:
      "Security-definer helper policies prevent cross-tenant leaks and never expose service-role keys.",
  },
  {
    icon: Car,
    title: "Extensible Category Engine",
    description:
      "Launches with Car Wash operations while supporting future service verticals from the database.",
  },
];

async function HeaderSessionCta() {
  const session = await getAuthenticatedProfileOrNull();

  if (session) {
    return (
      <div className="flex items-center gap-3">
        <span className="hidden sm:inline text-xs text-slate-400">
          Signed in as <span className="text-slate-200">{session.user.email}</span>
        </span>
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-xs font-medium text-white shadow-lg shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
        >
          Open Dashboard
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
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
        href="/register"
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-xs font-medium text-white shadow-lg shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
      >
        Get Started
        <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default function HomePage() {
  return (
    <div className="min-h-screen flex flex-col bg-[#060913] nexora-grid-bg">
      <header className="border-b border-slate-800/80 bg-[#080D1B]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <NexoraLogo />
          <div className="flex items-center gap-3">
            <Link
              href="/pricing"
              className="inline-flex h-9 items-center rounded-xl px-3 text-xs font-medium text-slate-300 hover:bg-slate-800/60 hover:text-white transition-colors"
            >
              Pricing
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

      <main className="flex-1 mx-auto w-full max-w-6xl px-6 py-14 sm:py-20 space-y-12">
        <SupabaseConfigBanner />

        <section className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6 animate-fade-up">
            <Badge variant="brand">
              <Sparkles className="h-3 w-3" />
              Nexora Phase 1 Foundation
            </Badge>

            <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-[1.12]">
              Multi-tenant operations platform for modern service businesses.
            </h1>

            <p className="text-base leading-relaxed text-slate-400 max-w-2xl">
              Onboard your business in minutes, isolate every tenant with
              PostgreSQL Row Level Security, and manage daily Car Wash
              operations from a responsive dark-navy command center.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-6 text-sm font-medium text-white shadow-xl shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all"
              >
                <Building2 className="h-4 w-4" />
                Register Your Business
              </Link>
              <Link
                href="/login"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-700/80 bg-[#10182C] px-6 text-sm font-medium text-slate-200 hover:border-slate-500 hover:bg-[#17223E] transition-colors"
              >
                Sign in to Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="nexora-panel rounded-2xl p-6 space-y-5">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-4">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    Active Vertical Demo
                  </p>
                  <p className="mt-1 text-lg font-semibold text-white">
                    Car Wash Operations
                  </p>
                </div>
                <Badge variant="success">Phase 1 Ready</Badge>
              </div>

              <ul className="space-y-3 text-xs text-slate-300">
                {[
                  "Owner account registration & email recovery",
                  "Guided 6-field business onboarding wizard",
                  "Multi-business tenant switcher & RBAC roles",
                  "Protected Overview, Customers, Services, Bookings, Payments, Reports & Settings",
                  "WhatsApp daily report preference schema prepared",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FOUNDATION_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="nexora-panel rounded-2xl p-5 space-y-3"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-blue-400/20 bg-blue-500/15 text-blue-400">
                  <Icon className="h-4 w-4" />
                </span>
                <h2 className="text-sm font-semibold text-white">
                  {pillar.title}
                </h2>
                <p className="text-xs leading-relaxed text-slate-400">
                  {pillar.description}
                </p>
              </div>
            );
          })}
        </section>
      </main>
    </div>
  );
}

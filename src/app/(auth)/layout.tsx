import type { ReactNode } from "react";
import { ShieldCheck, Layers, Sparkles, Lock } from "lucide-react";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/ui/theme-toggle";

const HIGHLIGHTS = [
  {
    icon: ShieldCheck,
    title: "Tenant-Isolated Security",
    description:
      "Every business record is isolated by business_id with PostgreSQL Row Level Security.",
  },
  {
    icon: Layers,
    title: "Extensible Business Verticals",
    description:
      "Starts with Car Wash operations and scales seamlessly across service industries.",
  },
  {
    icon: Lock,
    title: "Role-Based Access Control",
    description:
      "Dedicated owner, admin, and staff memberships per business workspace.",
  },
];

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[var(--background)] nexora-grid-bg">
      {/* Left Brand Showcase */}
      <aside className="hidden lg:flex lg:col-span-5 xl:col-span-5 flex-col justify-between border-r border-slate-200/80 bg-white/90 dark:border-slate-800/80 dark:bg-[#080D1A]/90 p-10 xl:p-14 relative overflow-hidden">
        <div
          className="pointer-events-none absolute -top-32 -left-24 h-96 w-96 rounded-full bg-blue-500/10 dark:bg-blue-600/15 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-32 right-0 h-80 w-80 rounded-full bg-indigo-500/10 dark:bg-indigo-600/10 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 space-y-10">
          <NexoraLogo />

          <div className="space-y-4">
            <Badge variant="brand">
              <Sparkles className="h-3 w-3" />
              Multi-Tenant SaaS Platform
            </Badge>
            <h1 className="text-3xl xl:text-4xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.18]">
              Operate every service location from one calm command center.
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-md">
              Built for modern service businesses starting with Car Wash
              operations—backed by real Supabase authentication, business
              onboarding, and strict multi-tenant data isolation.
            </p>
          </div>

          <div className="space-y-4 pt-2">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-slate-200/90 bg-slate-50/90 dark:border-slate-800/80 dark:bg-[#0E1629]/75 p-4"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-200 dark:bg-blue-500/12 dark:text-blue-400 dark:border-blue-400/20">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {item.title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between border-t border-slate-200/80 dark:border-slate-800/70 pt-6 text-xs text-slate-500">
          <span>Nexora Cloud Architecture</span>
          <span className="font-mono text-slate-600 dark:text-slate-400">
            RLS · Multi-Tenant
          </span>
        </div>
      </aside>

      {/* Right Auth Panel */}
      <main className="relative lg:col-span-7 xl:col-span-7 flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="absolute right-5 top-5 sm:right-8 sm:top-8 z-10">
          <ThemeToggle />
        </div>
        <div className="w-full max-w-md space-y-6 animate-fade-up pt-10 lg:pt-0">
          <div className="flex justify-center lg:hidden">
            <NexoraLogo />
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

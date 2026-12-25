import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { ArrowRight, Menu, X } from "lucide-react";
import { NexoraLogo } from "@/components/ui/brand-logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { getAuthenticatedProfileOrNull } from "@/lib/data/workspace";

const PUBLIC_NAV_LINKS = [
  { label: "Features", href: "/#features", match: "" },
  { label: "How It Works", href: "/#how-it-works", match: "" },
  { label: "Pricing", href: "/pricing", match: "/pricing" },
  { label: "FAQ", href: "/#faq", match: "" },
  { label: "Contact", href: "/contact", match: "/contact" },
] as const;

async function HeaderSessionCta({
  registerHref = "/register",
}: {
  registerHref?: string;
}) {
  await io();
  const session = await getAuthenticatedProfileOrNull();

  if (session) {
    return (
      <div className="flex items-center gap-2.5">
        <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400">
          <span className="max-w-[160px] truncate inline-block align-bottom font-medium text-slate-700 dark:text-slate-200">
            {session.user.email}
          </span>
        </span>
        <Link
          href="/dashboard"
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3 sm:px-4 text-xs font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all whitespace-nowrap"
        >
          <span className="sm:hidden">Dashboard</span>
          <span className="hidden sm:inline">Open Dashboard</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Link
        href="/login"
        className="hidden sm:inline-flex h-9 items-center rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-medium text-slate-700 hover:border-slate-400 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:bg-[#172038] transition-colors whitespace-nowrap"
      >
        Sign in
      </Link>
      <Link
        href={registerHref}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3 sm:px-4 text-xs font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 transition-all whitespace-nowrap"
      >
        Get Started
        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
      </Link>
    </div>
  );
}

async function MobileMenuAuthLinks({
  registerHref = "/register",
}: {
  registerHref?: string;
}) {
  await io();
  const session = await getAuthenticatedProfileOrNull();

  if (session) {
    return (
      <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2">
        <p className="px-2 text-[11px] text-slate-500 dark:text-slate-400 truncate">
          Signed in as{" "}
          <span className="font-medium text-slate-800 dark:text-slate-200">
            {session.user.email}
          </span>
        </p>
        <Link
          href="/dashboard"
          className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50"
        >
          Open Dashboard
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/80 dark:border-slate-800/80">
      <Link
        href="/login"
        className="flex h-11 items-center justify-center rounded-xl border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-200"
      >
        Sign in
      </Link>
      <Link
        href={registerHref}
        className="flex h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50"
      >
        Get Started
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </div>
  );
}

export function PublicHeader({
  activePath = "/",
  registerHref = "/register",
}: {
  activePath?: "/" | "/pricing" | "/contact";
  registerHref?: string;
}) {
  return (
    <header className="sticky top-0 z-50 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#080D1B]/85">
      <div className="relative mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3.5 sm:gap-3 sm:px-6">
        <div className="shrink-0">
          <NexoraLogo />
        </div>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-1"
        >
          {PUBLIC_NAV_LINKS.map((item) => {
            const isActive = item.match !== "" && activePath === item.match;
            return (
              <Link
                key={item.label}
                href={item.href}
                className={`inline-flex h-9 items-center rounded-xl px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <ThemeToggle />

          <Suspense
            fallback={
              <div className="h-9 w-24 sm:w-40 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
            }
          >
            <HeaderSessionCta registerHref={registerHref} />
          </Suspense>

          <details className="md:hidden group">
            <summary
              aria-label="Toggle navigation menu"
              className="list-none inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-[#0E1528] dark:text-slate-300 dark:shadow-none dark:hover:bg-[#162038] dark:hover:text-white [&::-webkit-details-marker]:hidden"
            >
              <Menu className="h-4 w-4 group-open:hidden" aria-hidden="true" />
              <X className="hidden h-4 w-4 group-open:block" aria-hidden="true" />
            </summary>

            <div className="absolute left-0 right-0 top-16 z-50 border-b border-slate-200 bg-white/95 px-4 py-4 shadow-xl backdrop-blur-md dark:border-slate-800 dark:bg-[#080D1B]/95">
              <nav aria-label="Mobile navigation" className="space-y-1.5">
                {PUBLIC_NAV_LINKS.map((item) => {
                  const isActive =
                    item.match !== "" && activePath === item.match;
                  return (
                    <Link
                      key={item.label}
                      href={item.href}
                      className={`flex h-11 items-center rounded-xl px-3 text-sm font-medium transition-colors ${
                        isActive
                          ? "bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"
                          : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-200 dark:hover:bg-slate-800/60 dark:hover:text-white"
                      }`}
                    >
                      {item.label}
                    </Link>
                  );
                })}
                <Suspense
                  fallback={
                    <div className="h-11 w-full animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                  }
                >
                  <MobileMenuAuthLinks registerHref={registerHref} />
                </Suspense>
              </nav>
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}

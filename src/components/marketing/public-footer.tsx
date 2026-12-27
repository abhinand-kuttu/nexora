import Link from "next/link";
import { NexoraLogo } from "@/components/ui/brand-logo";

const PRODUCT_LINKS = [
  { label: "Features", href: "/#features" },
  { label: "How It Works", href: "/#how-it-works" },
  { label: "Pricing", href: "/pricing" },
  { label: "FAQ", href: "/#faq" },
];

const PLATFORM_LINKS = [
  { label: "Sign in", href: "/login" },
  { label: "Get Started", href: "/register" },
  { label: "Business Onboarding", href: "/onboarding" },
  { label: "Open Dashboard", href: "/dashboard" },
];

const SUPPORT_LINKS = [
  { label: "Contact & Support", href: "/contact" },
  { label: "Onboarding Assistance", href: "/contact?topic=onboarding" },
  { label: "Billing & Setup Info", href: "/pricing#setup-and-wallet" },
  { label: "WhatsApp Setup Help", href: "/contact?topic=whatsapp" },
];

const LEGAL_LINKS = [
  { label: "Privacy Policy", href: "/privacy" },
  { label: "Terms & Conditions", href: "/terms" },
  { label: "Cancellation & Refund Policy", href: "/refund-policy" },
];

export function PublicFooter() {
  return (
    <footer className="border-t border-slate-200/80 bg-white/80 dark:border-slate-800/80 dark:bg-[#080D1B]/85 backdrop-blur-sm">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 py-12 space-y-10">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-4 space-y-4">
            <NexoraLogo />
            <p className="max-w-sm text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Multi-tenant operations, payments, automated weekly owner
              summaries, and opt-in customer retention built for modern service
              businesses—starting with Car Wash &amp; Detailing.
            </p>
            <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-medium text-slate-700 dark:border-slate-800 dark:bg-[#0E1528] dark:text-slate-300">
              ₹2,499/mo · ₹10,000 one-time setup · WhatsApp usage billed
              separately
            </div>
          </div>

          <div className="md:col-span-8 grid grid-cols-2 gap-8 sm:grid-cols-4">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
                Product
              </h3>
              <ul className="space-y-2.5 text-xs">
                {PRODUCT_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
                Platform
              </h3>
              <ul className="space-y-2.5 text-xs">
                {PLATFORM_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
                Support
              </h3>
              <ul className="space-y-2.5 text-xs">
                {SUPPORT_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
                <li className="pt-1 text-[11px] text-slate-500 dark:text-slate-500">
                  Hours: Mon–Sat, 10:00 AM – 7:00 PM IST
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-900 dark:text-slate-200">
                Legal
              </h3>
              <ul className="space-y-2.5 text-xs">
                {LEGAL_LINKS.map((link) => (
                  <li key={link.label}>
                    <Link
                      href={link.href}
                      className="text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6 text-xs text-slate-500 dark:text-slate-400">
          <p>© 2026 Nexora. All rights reserved.</p>
          <p className="text-[11px]">
            Multi-tenant PostgreSQL RLS isolation · Customer-owned Meta
            WhatsApp architecture
          </p>
        </div>
      </div>
    </footer>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Lock, ShieldCheck } from "lucide-react";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { Badge } from "@/components/ui/badge";
import { getPublicCompanyProfile } from "@/lib/legal/company";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Nexora collects, isolates by business_id with PostgreSQL RLS, secures, and processes account, customer, WhatsApp, and Razorpay billing data.",
};

export default function PrivacyPolicyPage() {
  const company = getPublicCompanyProfile();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-10">
        {/* Hero */}
        <section className="space-y-4">
          <Badge variant="brand">
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            Legal &amp; Compliance
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            Privacy Policy
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <span>
              Entity:{" "}
              <strong className="font-semibold text-slate-900 dark:text-white">
                {company.legalName}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>Effective / Last Updated: {company.lastUpdated}</span>
          </div>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
            This Privacy Policy explains how {company.brandName} collects,
            uses, isolates, and protects information when business owners,
            staff members, and visitors use our multi-tenant SaaS operations
            platform and public website.
          </p>
        </section>

        {/* Policy Content */}
        <article className="nexora-panel rounded-2xl p-6 sm:p-8 space-y-8 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-3">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              1. Information We Collect
            </h2>
            <p>
              We collect only the information reasonably necessary to provision
              your workspace, operate daily service-business workflows, process
              subscription and wallet payments, and deliver technical support:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Business Owner &amp; Staff Account Details:
                </strong>{" "}
                Full name, email address, phone number, role assignments, and
                encrypted authentication credentials managed through Supabase
                Auth.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Business Profile &amp; Configuration:
                </strong>{" "}
                Business name, service catalog items, pricing structures,
                WhatsApp configuration status, and billing preferences.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Customer, Booking &amp; Payment Records:
                </strong>{" "}
                Customer names, phone numbers, vehicle details, booking
                schedules, service notes, and payment status entries recorded by
                your team inside your tenant workspace.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Support &amp; Inquiry Submissions:
                </strong>{" "}
                Contact details, business name, topic, and message contents
                submitted via our{" "}
                <Link
                  href="/contact"
                  className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Contact &amp; Support
                </Link>{" "}
                form.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              2. Multi-Tenant Isolation (<code className="text-xs sm:text-sm font-mono">business_id</code> &amp; PostgreSQL RLS)
            </h2>
            <p>
              {company.brandName} operates a strict multi-tenant architecture.
              All operational records—including customers, vehicles, bookings,
              services, invoices/payments, WhatsApp usage logs, and wallet
              ledgers—are scoped to a unique{" "}
              <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 rounded">
                business_id
              </code>{" "}
              and protected at the database layer using Supabase PostgreSQL
              Row-Level Security (RLS). Authenticated users can only access data
              belonging to workspaces for which they hold an active membership.
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              3. WhatsApp Messaging &amp; <code className="text-xs sm:text-sm font-mono">STOP</code> Opt-Out Preferences
            </h2>
            <p>
              {company.brandName} supports automated weekly owner summaries
              (delivered to configured business owners) and opt-in customer
              retention messaging (such as 14-day follow-up campaigns) over
              WhatsApp Business APIs:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                Businesses must collect valid customer consent before enabling
                marketing or retention messages.
              </li>
              <li>
                End-customers can opt out at any time by replying{" "}
                <strong className="text-slate-900 dark:text-white">STOP</strong>{" "}
                to a WhatsApp message or requesting removal through the service
                business. Once opted out, automated marketing dispatches to that
                number are suppressed.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              4. Payment Processing by Razorpay (PCI-DSS Compliant)
            </h2>
            <div className="rounded-xl border border-blue-200/80 bg-blue-50/70 p-4 dark:border-blue-500/25 dark:bg-blue-500/[0.05] flex items-start gap-3">
              <Lock
                className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                All online platform payments—including the ₹2,499/month
                subscription, ₹10,000 one-time installation &amp; onboarding fee,
                and prepaid WhatsApp API wallet recharges—are processed securely
                by <strong className="text-slate-900 dark:text-white">Razorpay</strong>{" "}
                in accordance with PCI-DSS standards. {company.brandName} never
                stores raw credit/debit card numbers, CVVs, or UPI PIN/login
                credentials on its servers and never exposes secret payment keys
                or private tokens in frontend code.
              </p>
            </div>
            <p>
              We retain only non-sensitive transaction metadata (such as
              Razorpay order/payment IDs, payment status, timestamps, and INR
              amounts) for billing verification, tax compliance, and refund
              reconciliation.
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              5. Cookies &amp; Session Authentication
            </h2>
            <p>
              We use essential HTTP cookies and local browser storage strictly
              for session authentication, preserving your active{" "}
              <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 rounded">
                business_id
              </code>{" "}
              workspace selection, security protections, and display preferences
              (such as dark/light theme). We do not sell personal data or deploy
              third-party behavioral advertising cookies.
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              6. Data Retention, Security &amp; Deletion Requests
            </h2>
            <p>
              We retain workspace and billing records for as long as your
              account remains active or as required by applicable Indian tax,
              accounting, and regulatory obligations. All data in transit is
              encrypted over HTTPS/TLS.
            </p>
            <p>
              To request access, correction, export, or deletion of personal
              data associated with your account, please submit a request via our{" "}
              <Link
                href="/contact"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Contact &amp; Support page
              </Link>
              {company.supportEmail ? (
                <>
                  {" "}
                  or email{" "}
                  <a
                    href={`mailto:${company.supportEmail}`}
                    className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    {company.supportEmail}
                  </a>
                </>
              ) : null}
              . Verified deletion requests are processed promptly, subject to
              statutory record-keeping requirements.
            </p>
          </section>
        </article>

        {/* Compliance Contact & Related Links */}
        <section className="nexora-panel rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Privacy &amp; Compliance Contact
            </h2>
            <p>
              Legal Entity:{" "}
              <strong className="text-slate-900 dark:text-white">
                {company.legalName}
              </strong>{" "}
              · Support Hours: {company.supportHours}
            </p>
            {company.supportEmail || company.supportPhone || company.businessAddress ? (
              <div className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-xs">
                {company.supportEmail ? (
                  <span>
                    Email:{" "}
                    <a
                      href={`mailto:${company.supportEmail}`}
                      className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400"
                    >
                      {company.supportEmail}
                    </a>
                  </span>
                ) : null}
                {company.supportPhone ? (
                  <span>
                    Phone:{" "}
                    <a
                      href={`tel:${company.supportPhone}`}
                      className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400"
                    >
                      {company.supportPhone}
                    </a>
                  </span>
                ) : null}
                {company.businessAddress ? (
                  <span>Address: {company.businessAddress}</span>
                ) : null}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <Link
                href="/terms"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Terms &amp; Conditions
              </Link>
              <Link
                href="/refund-policy"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Cancellation &amp; Refund Policy
              </Link>
            </div>
          </div>

          <Link
            href="/contact"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700/80 dark:bg-[#11182C] dark:text-slate-100 dark:hover:border-slate-500 transition-colors"
          >
            Contact Support
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, FileText } from "lucide-react";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { Badge } from "@/components/ui/badge";
import { NEXORA_PRO_PRICING_COPY } from "@/lib/billing/pricing";
import { getPublicCompanyProfile } from "@/lib/legal/company";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "Terms and Conditions governing use of the Nexora multi-tenant SaaS platform, NEXORA PRO subscription, ₹10,000 one-time onboarding fee, prepaid WhatsApp wallet, and Indian governing law.",
};

export default function TermsPage() {
  const company = getPublicCompanyProfile();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-10">
        {/* Hero */}
        <section className="space-y-4">
          <Badge variant="brand">
            <FileText className="h-3 w-3" aria-hidden="true" />
            Legal &amp; Compliance
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            Terms &amp; Conditions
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
            By creating an account, completing onboarding, or subscribing to{" "}
            {NEXORA_PRO_PRICING_COPY.planName} on {company.brandName}, you
            agree to these Terms &amp; Conditions on behalf of yourself and the
            business entity you represent.
          </p>
        </section>

        {/* Terms Content */}
        <article className="nexora-panel rounded-2xl p-6 sm:p-8 space-y-8 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-3">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              1. Eligibility &amp; Business Owner Account Responsibility
            </h2>
            <p>
              To register and operate a {company.brandName} workspace, you must
              be at least 18 years of age and legally authorized to bind the
              business entity using the platform. Business owners are
              responsible for:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                Providing accurate business, billing, and contact details during
                registration and onboarding.
              </li>
              <li>
                Maintaining the confidentiality of login credentials and
                managing staff access roles within their workspace.
              </li>
              <li>
                All activities, customer records, booking entries, and messages
                initiated by authorized users under their business workspace.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              2. NEXORA PRO Service Scope &amp; Transparent INR Pricing
            </h2>
            <p>
              {company.brandName} provides a multi-tenant operations SaaS
              platform for service businesses (starting with Car Wash &amp;
              Detailing), covering customer and vehicle records, service catalog
              management, booking scheduling, payment tracking, revenue
              analytics, automated Sunday 9 PM weekly owner summaries, and
              14-day opt-in retention automation.
            </p>
            <div className="rounded-xl border border-slate-200/90 bg-slate-50/90 p-4 space-y-2.5 dark:border-slate-800 dark:bg-[#090F1D]/80 text-xs sm:text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{NEXORA_PRO_PRICING_COPY.planName} Platform Subscription</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  {NEXORA_PRO_PRICING_COPY.monthlyPriceLabel}
                </strong>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>One-time installation &amp; onboarding fee</span>
                <strong className="text-slate-900 dark:text-white tabular-nums">
                  ₹10,000 (once per business)
                </strong>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>WhatsApp API usage wallet</span>
                <strong className="text-slate-900 dark:text-white">
                  Separate prepaid recharge
                </strong>
              </div>
              <p className="pt-1 text-xs text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.preCheckoutDisclosure}
              </p>
            </div>
            <p>
              Payments are processed in Indian Rupees (INR) via Razorpay. Where
              Razorpay Test Mode or sandbox configurations are active prior to
              live commercial activation, simulated test transactions do not
              incur live bank debits.
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              3. Acceptable Use &amp; Meta WhatsApp Opt-In Rules
            </h2>
            <p>
              You agree to use {company.brandName} solely for lawful business
              operations and in compliance with Meta&apos;s WhatsApp Business
              Messaging Policy and applicable Indian laws:
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                You must obtain documented customer opt-in consent before
                sending promotional, reminder, or 14-day retention messages on
                WhatsApp.
              </li>
              <li>
                You must honor customer opt-out requests (including{" "}
                <strong className="text-slate-900 dark:text-white">STOP</strong>{" "}
                replies) immediately and never attempt to circumvent opt-out
                filters.
              </li>
              <li>
                You must not send unsolicited spam, unlawful, fraudulent, or
                infringing content, nor attempt to probe, scrape, or bypass
                multi-tenant{" "}
                <code className="font-mono text-xs bg-slate-100 dark:bg-slate-800/80 px-1.5 py-0.5 rounded">
                  business_id
                </code>{" "}
                isolation controls.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              4. Multi-Tenant Data Ownership
            </h2>
            <p>
              Your business retains full ownership and responsibility for all
              customer, vehicle, booking, service, and payment data you enter
              into your tenant workspace. {company.brandName} retains all
              intellectual property rights in the software platform, UI,
              workflows, and underlying architecture. We process your workspace
              data solely to provide and support the service, as described in
              our{" "}
              <Link
                href="/privacy"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Privacy Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              5. Cancellations &amp; Refunds
            </h2>
            <p>
              Subscription cancellations, eligibility for refunds on the ₹10,000
              one-time installation &amp; onboarding fee, prepaid WhatsApp
              wallet balance rules, and the 5–7 business day refund timeline are
              governed by our{" "}
              <Link
                href="/refund-policy"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Cancellation &amp; Refund Policy
              </Link>
              .
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              6. Limitation of Liability
            </h2>
            <p>
              To the maximum extent permitted by applicable law,{" "}
              {company.brandName} is provided on an &quot;as available&quot;
              basis and shall not be liable for any indirect, incidental,
              special, or consequential damages, loss of revenue, or third-party
              service interruptions (including Meta WhatsApp API, telecom
              carriers, or payment gateway downtime). Our total aggregate
              liability for any claim arising from or relating to the platform
              shall not exceed the total subscription fees actually paid by your
              business during the three (3) months immediately preceding the
              event giving rise to the claim.
            </p>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              7. Governing Law &amp; Dispute Resolution
            </h2>
            <p>
              These Terms &amp; Conditions are governed by and construed in
              accordance with the laws of{" "}
              <strong className="text-slate-900 dark:text-white">India</strong>,
              without regard to conflict-of-law principles. Any disputes arising
              under or in connection with these Terms shall be subject to the
              exclusive jurisdiction of the competent courts in India.
            </p>
          </section>
        </article>

        {/* Compliance Contact & Related Links */}
        <section className="nexora-panel rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Questions About These Terms?
            </h2>
            <p>
              Legal Entity:{" "}
              <strong className="text-slate-900 dark:text-white">
                {company.legalName}
              </strong>{" "}
              · Support Hours: {company.supportHours}
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
              <Link
                href="/privacy"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Privacy Policy
              </Link>
              <Link
                href="/refund-policy"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Cancellation &amp; Refund Policy
              </Link>
              <Link
                href="/pricing"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                NEXORA PRO Pricing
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

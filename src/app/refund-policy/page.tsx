import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, Clock, RotateCcw } from "lucide-react";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { Badge } from "@/components/ui/badge";
import { NEXORA_PRO_PRICING_COPY } from "@/lib/billing/pricing";
import { getPublicCompanyProfile } from "@/lib/legal/company";

export const metadata: Metadata = {
  title: "Cancellation & Refund Policy",
  description:
    "Cancellation and refund terms for the ₹2,499/month NEXORA PRO subscription, ₹10,000 one-time installation & onboarding fee, prepaid WhatsApp API recharge wallet, and 5–7 business day refund processing timeline.",
};

export default function RefundPolicyPage() {
  const company = getPublicCompanyProfile();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader />

      <main className="flex-1 mx-auto w-full max-w-4xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-10">
        {/* Hero */}
        <section className="space-y-4">
          <Badge variant="brand">
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Billing &amp; Compliance
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            Cancellation &amp; Refund Policy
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
            {company.brandName} keeps all three {NEXORA_PRO_PRICING_COPY.planName}{" "}
            charges transparent and separate. This policy explains how
            cancellations and refunds apply to each billing component.
          </p>
        </section>

        {/* Summary Highlight */}
        <section className="nexora-panel rounded-2xl border border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/[0.04] p-5 sm:p-6 flex items-start gap-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-100 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
            <Clock className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
              Refund Processing Timeline: 5–7 Business Days
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
              All approved refunds are processed back to the original payment
              method within{" "}
              <strong className="text-slate-900 dark:text-white">
                5–7 business days
              </strong>{" "}
              from approval, subject to your bank or card issuer&apos;s
              settlement schedule.
            </p>
          </div>
        </section>

        {/* Policy Details */}
        <article className="nexora-panel rounded-2xl p-6 sm:p-8 space-y-8 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
          <section className="space-y-3">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              1. Monthly Platform Subscription ({NEXORA_PRO_PRICING_COPY.monthlyPriceLabel})
            </h2>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Cancel Anytime:
                </strong>{" "}
                You may cancel your {NEXORA_PRO_PRICING_COPY.planName} monthly
                subscription at any time before your next billing cycle from
                your Billing Dashboard or by contacting support. Cancelling
                immediately stops future recurring renewals.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Access Through Period End:
                </strong>{" "}
                When you cancel mid-cycle, your workspace remains active and
                accessible until the end of the already-billed monthly period.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  No Partial-Month Proration:
                </strong>{" "}
                Already-billed monthly subscription periods are not prorated or
                refunded for unused days, except where approved for a verified
                billing error or duplicate debit.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              2. One-Time Installation &amp; Onboarding Fee (₹10,000)
            </h2>
            <p>
              The ₹10,000 installation and onboarding fee is charged only once
              per business to cover guided workspace setup, service catalog
              configuration, and onboarding walkthroughs.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-slate-900 dark:text-white">
                  When Refundable:
                </strong>{" "}
                Eligible for a full refund only if requested{" "}
                <strong className="text-slate-900 dark:text-white">
                  before
                </strong>{" "}
                onboarding configuration begins, or in the case of a verified
                duplicate payment or failed provisioning attributable to{" "}
                {company.brandName}.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  When Non-Refundable:
                </strong>{" "}
                Once workspace installation or onboarding configuration work has
                started, the ₹10,000 one-time installation &amp; onboarding fee
                is non-refundable.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              3. Prepaid WhatsApp API Recharge Wallet
            </h2>
            <p>
              WhatsApp API usage is billed separately through a prepaid wallet
              with transparent Meta provider cost, {company.brandName} service
              margin, and applicable GST.
            </p>
            <ul className="list-disc pl-5 space-y-2">
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Deducted Usage Is Non-Refundable:
                </strong>{" "}
                Charges already deducted for sent or delivered WhatsApp API
                messages cannot be refunded.
              </li>
              <li>
                <strong className="text-slate-900 dark:text-white">
                  Unused Wallet Balance &amp; Duplicate Debits:
                </strong>{" "}
                Refunds for verified unused prepaid wallet balances (excluding
                consumed Meta/API charges and non-recoverable payment gateway
                fees, if applicable) or verified duplicate recharge debits can
                be requested via our{" "}
                <Link
                  href="/contact?topic=billing"
                  className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Contact &amp; Support
                </Link>{" "}
                page.
              </li>
            </ul>
          </section>

          <section className="space-y-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
              4. Refund Processing Timeline &amp; How to Request
            </h2>
            <p>
              To request a cancellation review or refund, submit a billing
              request via our{" "}
              <Link
                href="/contact?topic=billing"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Contact &amp; Support page
              </Link>{" "}
              (select the <strong className="text-slate-900 dark:text-white">Billing</strong>{" "}
              topic)
              {company.supportEmail ? (
                <>
                  {" "}
                  or write to{" "}
                  <a
                    href={`mailto:${company.supportEmail}`}
                    className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                  >
                    {company.supportEmail}
                  </a>
                </>
              ) : null}{" "}
              with your registered email, business name, and Razorpay payment or
              order ID.
            </p>
            <p>
              Once verified and approved, refunds are initiated back to your{" "}
              <strong className="text-slate-900 dark:text-white">
                original payment method within 5–7 business days
              </strong>
              . Actual credit reflection depends on your bank, UPI app, or card
              issuer&apos;s settlement cycle.
            </p>
          </section>
        </article>

        {/* Compliance Contact & Related Links */}
        <section className="nexora-panel rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Need Billing or Refund Assistance?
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
                href="/terms"
                className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Terms &amp; Conditions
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
            href="/contact?topic=billing"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-xs font-semibold text-white shadow-md shadow-blue-600/20 hover:from-blue-500 hover:to-indigo-500 transition-all"
          >
            Request Billing Support
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

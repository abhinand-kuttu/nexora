import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import type { Metadata } from "next";
import {
  Building2,
  Clock,
  CreditCard,
  HeadphonesIcon,
  MessageSquareText,
  Wrench,
} from "lucide-react";
import { PublicFooter } from "@/components/marketing/public-footer";
import { PublicHeader } from "@/components/marketing/public-header";
import { ContactSupportForm } from "@/components/support/contact-support-form";
import { Badge } from "@/components/ui/badge";
import { SupabaseConfigBanner } from "@/components/ui/supabase-config-banner";
import {
  getActiveBusinessCookie,
  getAuthenticatedProfileOrNull,
  getUserMemberships,
} from "@/lib/data/workspace";
import { getPublicCompanyProfile } from "@/lib/legal/company";
import type { SupportTopic } from "@/types/database";

export const metadata: Metadata = {
  title: "Contact & Support",
  description:
    "Reach the Nexora team for onboarding walkthroughs, NEXORA PRO billing, Meta WhatsApp setup guidance, or technical support.",
};

const VALID_TOPICS: SupportTopic[] = [
  "general",
  "onboarding",
  "billing",
  "whatsapp",
  "technical",
];

const GUIDANCE_CARDS = [
  {
    icon: Wrench,
    title: "Guided Onboarding",
    description:
      "Need help configuring your Car Wash service catalog, staff roles, or ₹10,000 one-time installation walkthrough? Choose the Onboarding topic.",
  },
  {
    icon: CreditCard,
    title: "Billing & Prepaid Wallet",
    description:
      "Questions about the ₹2,499/month NEXORA PRO plan, Razorpay Test Mode, or separating your WhatsApp recharge wallet? Choose Billing.",
  },
  {
    icon: MessageSquareText,
    title: "WhatsApp & Technical Help",
    description:
      "Preparing Meta Business / WABA templates, Sunday 9 PM weekly owner reports, or troubleshooting a workspace issue? We're here to help.",
  },
];

async function ContactFormSection({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  await io();
  const [params, authInfo] = await Promise.all([
    searchParams,
    getAuthenticatedProfileOrNull(),
  ]);

  const rawTopic = (params.topic ?? "").trim() as SupportTopic;
  const defaultTopic: SupportTopic = VALID_TOPICS.includes(rawTopic)
    ? rawTopic
    : "general";

  let defaultName = "";
  let defaultEmail = "";
  let defaultPhone = "";
  let defaultBusinessName = "";
  let defaultBusinessId = "";

  if (authInfo) {
    defaultName = authInfo.profile.full_name ?? "";
    defaultEmail = authInfo.profile.email || authInfo.user.email || "";
    defaultPhone = authInfo.profile.phone ?? "";

    const [memberships, cookieBusinessId] = await Promise.all([
      getUserMemberships(authInfo.user.id),
      getActiveBusinessCookie(),
    ]);
    if (memberships.length > 0) {
      const preferredId =
        cookieBusinessId ?? authInfo.profile.default_business_id;
      const activeMembership =
        (preferredId
          ? memberships.find((m) => m.business_id === preferredId)
          : undefined) ?? memberships[0];

      if (activeMembership) {
        defaultBusinessId = activeMembership.business_id;
        defaultBusinessName = activeMembership.business.name;
      }
    }
  }

  return (
    <ContactSupportForm
      defaultName={defaultName}
      defaultEmail={defaultEmail}
      defaultPhone={defaultPhone}
      defaultBusinessName={defaultBusinessName}
      defaultBusinessId={defaultBusinessId}
      defaultTopic={defaultTopic}
    />
  );
}

export default function ContactPage(props: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const company = getPublicCompanyProfile();

  return (
    <div className="min-h-screen flex flex-col bg-[var(--background)] nexora-grid-bg">
      <PublicHeader activePath="/contact" />

      <main className="flex-1 mx-auto w-full max-w-6xl px-4 sm:px-6 py-12 sm:py-16 lg:py-20 space-y-12">
        <SupabaseConfigBanner />

        <section className="max-w-2xl space-y-4">
          <Badge variant="brand">
            <HeadphonesIcon className="h-3 w-3" aria-hidden="true" />
            Contact &amp; Support
          </Badge>
          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-white leading-[1.12]">
            Talk with the Nexora onboarding &amp; support team.
          </h1>
          <p className="text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-400">
            Whether you are evaluating NEXORA PRO for your service business or
            configuring your active tenant workspace, send us a message below
            and our team will respond during business hours.
          </p>
        </section>

        <section className="grid gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Guidance & Hours Column */}
          <div className="lg:col-span-5 space-y-4">
            <div className="nexora-panel rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-300">
                  <Clock className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    Support Hours
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {company.supportHours}
                  </h2>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Every submission is logged directly to our support console so
                our onboarding, billing, and engineering team can follow up with
                full context.
              </p>
            </div>

            <div className="nexora-panel rounded-2xl p-5 sm:p-6 space-y-3.5">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-400/25 dark:bg-blue-500/15 dark:text-blue-400">
                  <Building2 className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-300">
                    Business &amp; Compliance Details
                  </p>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    {company.legalName}
                  </h2>
                </div>
              </div>

              <dl className="space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <dt className="font-medium text-slate-700 dark:text-slate-300">
                    Support Hours
                  </dt>
                  <dd>{company.supportHours}</dd>
                </div>
                {company.supportEmail ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <dt className="font-medium text-slate-700 dark:text-slate-300">
                      Support Email
                    </dt>
                    <dd>
                      <a
                        href={`mailto:${company.supportEmail}`}
                        className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                      >
                        {company.supportEmail}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {company.supportPhone ? (
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <dt className="font-medium text-slate-700 dark:text-slate-300">
                      Support Phone
                    </dt>
                    <dd>
                      <a
                        href={`tel:${company.supportPhone}`}
                        className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                      >
                        {company.supportPhone}
                      </a>
                    </dd>
                  </div>
                ) : null}
                {company.businessAddress ? (
                  <div className="space-y-0.5 pt-0.5">
                    <dt className="font-medium text-slate-700 dark:text-slate-300">
                      Business Address
                    </dt>
                    <dd className="leading-relaxed">
                      {company.businessAddress}
                    </dd>
                  </div>
                ) : null}
              </dl>

              {!company.supportEmail &&
              !company.supportPhone &&
              !company.businessAddress ? (
                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Use the support form on this page for onboarding, billing,
                  refund, or compliance inquiries.
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200/80 dark:border-slate-800/80 pt-3 text-xs">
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
                  href="/refund-policy"
                  className="font-medium text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
                >
                  Cancellation &amp; Refund Policy
                </Link>
              </div>
            </div>

            {GUIDANCE_CARDS.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="nexora-panel rounded-2xl p-5 flex items-start gap-3.5"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-400/20 dark:bg-blue-500/15 dark:text-blue-400">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>
              );
            })}

            <div className="rounded-2xl border border-slate-200/80 bg-white/70 dark:border-slate-800/80 dark:bg-[#0B1120]/70 p-4 text-xs text-slate-600 dark:text-slate-400">
              Looking for plan breakdown details first?{" "}
              <Link
                href="/pricing"
                className="font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                Review NEXORA PRO pricing
              </Link>{" "}
              or{" "}
              <Link
                href="/#faq"
                className="font-semibold text-blue-600 hover:text-blue-500 dark:text-blue-400 dark:hover:text-blue-300"
              >
                read the FAQ
              </Link>
              .
            </div>
          </div>

          {/* Right Form Column */}
          <div className="lg:col-span-7">
            <Suspense
              fallback={
                <div className="nexora-panel h-[620px] rounded-2xl p-6 space-y-5 animate-pulse">
                  <div className="h-6 w-48 rounded-lg bg-slate-200 dark:bg-slate-800/70" />
                  <div className="h-4 w-72 rounded-lg bg-slate-200 dark:bg-slate-800/60" />
                  <div className="grid gap-4 sm:grid-cols-2 pt-2">
                    <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                    <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                  </div>
                  <div className="h-11 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                  <div className="h-36 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                  <div className="h-11 w-44 rounded-xl bg-slate-200 dark:bg-slate-800/70" />
                </div>
              }
            >
              <ContactFormSection searchParams={props.searchParams} />
            </Suspense>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

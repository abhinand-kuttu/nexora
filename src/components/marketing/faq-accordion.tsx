"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

const DEFAULT_FAQ_ITEMS: FaqItem[] = [
  {
    id: "nexora-pro-pricing",
    question: "What does the ₹2,499/month NEXORA PRO subscription include?",
    answer:
      "NEXORA PRO includes full access to your isolated business workspace: customer and vehicle history, service catalog management, daily booking workflows, full and partial payment tracking (Cash, UPI, Card), real-time revenue analytics, weekly Sunday 9 PM owner reports, 14-day opt-in marketing automation, and multi-tenant PostgreSQL Row Level Security. You can cancel anytime from your billing dashboard.",
  },
  {
    id: "installation-fee",
    question:
      "Why is there a separate ₹10,000 one-time installation & onboarding fee?",
    answer:
      "The ₹10,000 one-time installation fee covers guided tenant provisioning, service catalog configuration, staff onboarding walkthroughs, and Meta WhatsApp template readiness guidance. It is charged only once during initial onboarding and is kept strictly separate from your ₹2,499/month recurring subscription.",
  },
  {
    id: "whatsapp-wallet-separation",
    question:
      "Is WhatsApp API messaging included in the ₹2,499/month subscription?",
    answer:
      "No. WhatsApp API messaging usage is billed separately through a dedicated prepaid WhatsApp wallet with a transparent breakdown of Meta provider cost, Nexora service margin, and GST. Keeping usage separate ensures you only pay for the messages your business actually sends.",
  },
  {
    id: "weekly-owner-reports",
    question: "How do the weekly Sunday 9 PM owner WhatsApp reports work?",
    answer:
      "By default, Nexora compiles a weekly summary of your bookings, completed jobs, collected revenue, outstanding balances, and payment method split every Sunday at 9:00 PM in your business timezone. Owners can review report history inside the dashboard and adjust their preferred schedule and delivery settings anytime.",
  },
  {
    id: "retention-automation",
    question:
      "How does the 14-day customer retention automation handle consent?",
    answer:
      "Nexora's 14-day promotional follow-up workflow is strictly consent-gated. Only active customers who have explicitly opted into marketing messages and have not unsubscribed are eligible to receive campaign messages, with full per-message delivery logging.",
  },
  {
    id: "multi-tenant-isolation",
    question:
      "How is my business data isolated from other businesses on Nexora?",
    answer:
      "Every business receives a dedicated tenant UUID and strict PostgreSQL Row Level Security (RLS) policies scoped by business_id across customers, vehicles, services, bookings, payments, reports, and WhatsApp credentials. One tenant can never read or mutate another tenant's data.",
  },
  {
    id: "razorpay-meta-status",
    question:
      "Are live Razorpay payments and Meta WhatsApp Cloud API active immediately?",
    answer:
      "Billing starts in Razorpay Test Mode, and live Razorpay charges as well as live WhatsApp Cloud API billing remain disabled until your workspace onboarding, Meta Business/WABA connection, approved templates, and payment gateway settings are explicitly verified and enabled.",
  },
];

export function FaqAccordion({
  items = DEFAULT_FAQ_ITEMS,
}: {
  items?: FaqItem[];
}) {
  const [openId, setOpenId] = useState<string | null>(items[0]?.id ?? null);

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const isOpen = openId === item.id;
        const panelId = `faq-panel-${item.id}`;
        const buttonId = `faq-button-${item.id}`;

        return (
          <div
            key={item.id}
            className={`nexora-panel rounded-2xl transition-colors duration-200 ${
              isOpen
                ? "border-blue-500/40 dark:border-blue-500/40"
                : "hover:border-slate-300 dark:hover:border-slate-700"
            }`}
          >
            <button
              id={buttonId}
              type="button"
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={() => setOpenId(isOpen ? null : item.id)}
              className="flex w-full items-center justify-between gap-4 px-5 py-4 sm:px-6 sm:py-5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 rounded-2xl"
            >
              <span className="text-sm sm:text-[15px] font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {item.question}
              </span>
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                  isOpen
                    ? "border-blue-200 bg-blue-50 text-blue-600 dark:border-blue-500/30 dark:bg-blue-500/15 dark:text-blue-400"
                    : "border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-400"
                }`}
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </span>
            </button>

            <div
              id={panelId}
              role="region"
              aria-labelledby={buttonId}
              className={`grid transition-[grid-template-rows] duration-200 ease-out ${
                isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
              }`}
            >
              <div className="overflow-hidden">
                <p className="px-5 pb-5 sm:px-6 sm:pb-6 pt-0 text-xs sm:text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.answer}
                </p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

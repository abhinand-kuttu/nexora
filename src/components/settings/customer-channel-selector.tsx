"use client";

import { useId } from "react";
import { Check, MessageSquare, MessageSquareText } from "lucide-react";
import {
  buildPostWashAlertMessage,
  type CustomerNotificationChannel,
} from "@/lib/notifications/post-wash";

export interface CustomerChannelSelectorProps {
  value: CustomerNotificationChannel;
  onChange: (ch: CustomerNotificationChannel) => void;
  autoAlertEnabled: boolean;
  onAutoAlertChange: (v: boolean) => void;
  businessName: string;
  disabled?: boolean;
  showAutoAlertToggle?: boolean;
  showPreview?: boolean;
  compact?: boolean;
}

const CHANNEL_CARDS: Array<{
  id: CustomerNotificationChannel;
  title: string;
  subtitle: string;
  detail: string;
}> = [
  {
    id: "whatsapp",
    title: "WhatsApp",
    subtitle: "Customer pickup alerts via WhatsApp",
    detail: "Free ₹0 1-tap send now, or automatic via connected Meta WABA.",
  },
  {
    id: "sms",
    title: "SMS",
    subtitle: "Universal text alerts on any phone",
    detail: "Free ₹0 1-tap Messages app now, or automatic via DLT SMS gateway.",
  },
];

export function CustomerChannelSelector({
  value,
  onChange,
  autoAlertEnabled,
  onAutoAlertChange,
  businessName,
  disabled = false,
  showAutoAlertToggle = true,
  showPreview = true,
  compact = false,
}: CustomerChannelSelectorProps) {
  const legendId = useId();
  const switchId = useId();

  const sampleMessage = buildPostWashAlertMessage({
    businessName: businessName.trim() || "Sparkle Auto Wash",
    customerName: "Rahul",
    serviceName: "Exterior Foam Wash",
    vehicleNumber: "KL 17 AB 1234",
    vehicleModel: "Hyundai Creta",
    balanceDue: 499,
    currency: "INR",
  });

  const isWhatsApp = value === "whatsapp";

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <fieldset
        role="radiogroup"
        aria-labelledby={legendId}
        disabled={disabled}
        className="space-y-2.5 border-0 p-0 m-0"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <legend
            id={legendId}
            className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-200"
          >
            Customer Pickup Alert Channel{" "}
            <span className="font-normal text-slate-500 dark:text-slate-400">
              (choose one)
            </span>
          </legend>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Single active channel per workspace
          </span>
        </div>

        <div className={`grid gap-3 ${compact ? "sm:grid-cols-2" : "sm:grid-cols-2"}`}>
          {CHANNEL_CARDS.map((option) => {
            const isSelected = value === option.id;
            const isWaOption = option.id === "whatsapp";

            const selectedCardClass = isWaOption
              ? "border-emerald-600 bg-emerald-50 text-emerald-950 ring-1 ring-emerald-500/30 dark:border-emerald-500/80 dark:bg-emerald-500/15 dark:text-emerald-50 dark:ring-emerald-500/35"
              : "border-blue-600 bg-blue-50 text-blue-950 ring-1 ring-blue-500/30 dark:border-sky-500/80 dark:bg-sky-500/15 dark:text-sky-50 dark:ring-sky-500/35";

            const unselectedCardClass =
              "border-slate-200 bg-white text-slate-800 hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-[#0B1222]/85 dark:text-slate-200 dark:hover:border-slate-700";

            const iconBoxClass = isSelected
              ? isWaOption
                ? "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                : "border-blue-300 bg-blue-100 text-blue-800 dark:border-sky-400/30 dark:bg-sky-500/20 dark:text-sky-200"
              : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-400";

            const activePillClass = isWaOption
              ? "border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/25 dark:text-emerald-200"
              : "border-blue-300 bg-blue-100 text-blue-800 dark:border-sky-400/35 dark:bg-sky-500/25 dark:text-sky-200";

            return (
              <label
                key={option.id}
                className={`relative block rounded-xl transition-all ${
                  disabled ? "cursor-not-allowed opacity-65" : "cursor-pointer"
                }`}
              >
                <input
                  type="radio"
                  name="customerNotificationChannel"
                  value={option.id}
                  checked={isSelected}
                  onChange={() => onChange(option.id)}
                  disabled={disabled}
                  className="sr-only peer"
                />
                <div
                  className={`flex h-full flex-col justify-between gap-2 rounded-xl border ${
                    compact ? "p-3" : "p-4"
                  } transition-all peer-focus-visible:ring-2 peer-focus-visible:ring-blue-600 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-white dark:peer-focus-visible:ring-offset-[#060913] ${
                    isSelected ? selectedCardClass : unselectedCardClass
                  }`}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${iconBoxClass}`}
                      >
                        {isWaOption ? (
                          <MessageSquare className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold leading-tight">
                          {option.title}
                        </p>
                        <p
                          className={`text-[11px] leading-snug ${
                            isSelected
                              ? isWaOption
                                ? "text-emerald-800 dark:text-emerald-200"
                                : "text-blue-800 dark:text-sky-200"
                              : "text-slate-600 dark:text-slate-400"
                          }`}
                        >
                          {option.subtitle}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex h-5 shrink-0 items-center gap-1 rounded-full border px-2 text-[10px] font-semibold ${
                        isSelected
                          ? activePillClass
                          : "border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400"
                      }`}
                    >
                      {isSelected && <Check className="h-3 w-3" aria-hidden="true" />}
                      {isSelected ? "Selected" : "Select"}
                    </span>
                  </div>

                  {!compact && (
                    <p
                      className={`text-xs leading-relaxed ${
                        isSelected
                          ? isWaOption
                            ? "text-emerald-900 dark:text-emerald-100/90"
                            : "text-blue-900 dark:text-sky-100/90"
                          : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {option.detail}
                    </p>
                  )}
                </div>
              </label>
            );
          })}
        </div>
      </fieldset>

      <input
        type="hidden"
        name="postWashAlertEnabled"
        value={autoAlertEnabled ? "true" : "false"}
      />

      {showAutoAlertToggle && (
        <div
          className={`flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50/85 ${
            compact ? "px-3.5 py-2.5" : "px-4 py-3.5"
          } dark:border-slate-800/80 dark:bg-[#0B1222]/85`}
        >
          <label
            htmlFor={switchId}
            className={`space-y-0.5 ${
              disabled ? "cursor-not-allowed opacity-65" : "cursor-pointer"
            }`}
          >
            <span className="block text-sm font-medium text-slate-900 dark:text-slate-100">
              Auto-alert when wash finishes
            </span>
            <span className="block text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Trigger your chosen {isWhatsApp ? "WhatsApp" : "SMS"} pickup alert
              as soon as a booking is marked Done.
            </span>
          </label>

          <button
            id={switchId}
            type="button"
            role="switch"
            aria-checked={autoAlertEnabled}
            disabled={disabled}
            onClick={() => onAutoAlertChange(!autoAlertEnabled)}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-[#060913] ${
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            } ${
              autoAlertEnabled
                ? isWhatsApp
                  ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500"
                  : "border-blue-600 bg-blue-600 dark:border-sky-500 dark:bg-sky-500"
                : "border-slate-300 bg-slate-300 dark:border-slate-700 dark:bg-slate-700"
            }`}
          >
            <span className="sr-only">Auto-alert when wash finishes</span>
            <span
              aria-hidden="true"
              className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full bg-white shadow-xs transition-transform ${
                autoAlertEnabled ? "translate-x-5.5" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>
      )}

      {showPreview && (
        <div
          className={`rounded-xl border ${
            isWhatsApp
              ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/25 dark:bg-emerald-500/[0.06]"
              : "border-blue-200 bg-blue-50/70 dark:border-sky-500/25 dark:bg-sky-500/[0.06]"
          } ${compact ? "p-3" : "p-3.5"} space-y-2`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                isWhatsApp
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/20 dark:text-emerald-200"
                  : "border-blue-300 bg-blue-50 text-blue-800 dark:border-sky-400/30 dark:bg-sky-500/20 dark:text-sky-200"
              }`}
            >
              {isWhatsApp ? (
                <MessageSquare className="h-3 w-3" aria-hidden="true" />
              ) : (
                <MessageSquareText className="h-3 w-3" aria-hidden="true" />
              )}
              {isWhatsApp ? "WhatsApp Preview" : "SMS Preview"}
            </span>
            <span className="text-[11px] text-slate-600 dark:text-slate-400">
              Sample wash-ready pickup alert
            </span>
          </div>

          <p className="rounded-lg border border-slate-200/80 bg-white px-3 py-2.5 text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#080E1A] dark:text-slate-200">
            {sampleMessage}
          </p>
        </div>
      )}
    </div>
  );
}

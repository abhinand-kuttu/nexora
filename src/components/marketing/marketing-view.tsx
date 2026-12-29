"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CalendarClock,
  CheckCircle2,
  Clock,
  Megaphone,
  MessageSquare,
  Pause,
  Pencil,
  Phone,
  Play,
  PlugZap,
  RotateCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  XCircle,
} from "lucide-react";
import { setCustomerMarketingConsentAction } from "@/lib/actions/customers";
import {
  approveMarketingCampaignAction,
  deleteMarketingCampaignAction,
  pauseMarketingCampaignAction,
  saveMarketingCampaignAction,
  sendApprovedMarketingCampaignNowAction,
  toggleMarketingAutomationAction,
} from "@/lib/actions/marketing";
import { formatDateTimeInTimezone } from "@/lib/format";
import {
  buildMarketingPreviewMessage,
  DEFAULT_MARKETING_FREQUENCY_DAYS,
  isCustomerEligibleForMarketing,
  MARKETING_OPTOUT_FOOTER,
} from "@/lib/whatsapp/marketing";
import type {
  BusinessMemberRole,
  MarketingApprovalStatus,
  MarketingCampaignRow,
  MarketingDeliveryStatus,
  MarketingTargetMode,
} from "@/types/database";
import type {
  ActionResult,
  MarketingCustomerSummary,
  MarketingDashboardData,
} from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/modal";

const FREQUENCY_PRESETS = [14, 21, 30] as const;

function toDateTimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function toIsoFromDateTimeLocal(localValue: string): string {
  const trimmed = localValue.trim();
  if (!trimmed) return "";
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString();
}

function approvalBadge(status: MarketingApprovalStatus) {
  switch (status) {
    case "approved":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          Approved
        </Badge>
      );
    case "paused":
      return (
        <Badge variant="warning">
          <Pause className="h-3 w-3" />
          Paused
        </Badge>
      );
    default:
      return <Badge variant="default">Draft</Badge>;
  }
}

function deliveryStatusBadge(status: MarketingDeliveryStatus) {
  switch (status) {
    case "delivered":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          Delivered
        </Badge>
      );
    case "sent":
      return (
        <Badge variant="brand">
          <Send className="h-3 w-3" />
          Sent
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="danger">
          <XCircle className="h-3 w-3" />
          Failed
        </Badge>
      );
    case "skipped":
      return (
        <Badge variant="default">
          <Ban className="h-3 w-3" />
          Skipped
        </Badge>
      );
    default:
      return (
        <Badge variant="warning">
          <Clock className="h-3 w-3" />
          Pending
        </Badge>
      );
  }
}

function customerConsentBadge(customer: MarketingCustomerSummary) {
  if (customer.marketing_unsubscribed_at) {
    return <Badge variant="danger">Unsubscribed</Badge>;
  }
  if (customer.marketing_opt_in) {
    return <Badge variant="success">Opted In</Badge>;
  }
  return <Badge variant="default">Not Opted In</Badge>;
}

export function MarketingView({
  data,
  role,
  businessName,
  timezone,
}: {
  data: MarketingDashboardData;
  role: BusinessMemberRole;
  businessName: string;
  timezone: string;
}) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";
  const isSmsMode = data.notificationChannel === "sms";
  const isWabaConnected = data.connection.status === "connected";
  const connectedSenderLabel =
    data.connection.displayPhoneNumber ||
    data.connection.verifiedName ||
    data.connection.wabaName ||
    "Connected WABA";

  // Builder form state
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [offerLabel, setOfferLabel] = useState("");
  const [promoCode, setPromoCode] = useState("");
  const [templateName, setTemplateName] = useState("nexora_customer_promo");
  const [templateLanguage, setTemplateLanguage] = useState("en_US");
  const [promoMessage, setPromoMessage] = useState("");
  const [targetMode, setTargetMode] = useState<MarketingTargetMode>("selected");
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<string[]>([]);
  const [frequencyDays, setFrequencyDays] = useState<number>(
    DEFAULT_MARKETING_FREQUENCY_DAYS
  );
  const [scheduledForLocal, setScheduledForLocal] = useState("");

  // Operational feedback & confirmations
  const [actionFeedback, setActionFeedback] = useState<{
    type: "success" | "error";
    title: string;
    message: string;
  } | null>(null);
  const [pendingCampaignId, setPendingCampaignId] = useState<string | null>(null);
  const [isCampaignPending, startCampaignTransition] = useTransition();

  const [sendConfirmCampaign, setSendConfirmCampaign] =
    useState<MarketingCampaignRow | null>(null);
  const [sendConfirmError, setSendConfirmError] = useState<string | null>(null);
  const [isSendingNow, startSendNowTransition] = useTransition();

  const [deleteConfirmCampaign, setDeleteConfirmCampaign] =
    useState<MarketingCampaignRow | null>(null);
  const [deleteConfirmError, setDeleteConfirmError] = useState<string | null>(
    null
  );
  const [isDeleting, startDeleteTransition] = useTransition();

  // Customer consent & delivery log filters
  const [customerSearch, setCustomerSearch] = useState("");
  const [togglingConsentId, setTogglingConsentId] = useState<string | null>(null);
  const [isTogglingConsent, startConsentTransition] = useTransition();
  const [logSearch, setLogSearch] = useState("");
  const [logStatusFilter, setLogStatusFilter] = useState<string>("all");

  const resetBuilder = () => {
    setEditingCampaignId(null);
    setTitle("");
    setOfferLabel("");
    setPromoCode("");
    setTemplateName("nexora_customer_promo");
    setTemplateLanguage("en_US");
    setPromoMessage("");
    setTargetMode("selected");
    setSelectedCustomerIds([]);
    setFrequencyDays(DEFAULT_MARKETING_FREQUENCY_DAYS);
    setScheduledForLocal("");
  };

  const handleEditCampaign = (campaign: MarketingCampaignRow) => {
    setEditingCampaignId(campaign.id);
    setTitle(campaign.title);
    setOfferLabel(campaign.offer_label ?? "");
    setPromoCode(campaign.promo_code ?? "");
    setTemplateName(campaign.template_name || "nexora_customer_promo");
    setTemplateLanguage(campaign.template_language || "en_US");
    setPromoMessage(campaign.promo_message);
    setTargetMode(campaign.target_mode);
    setSelectedCustomerIds(campaign.selected_customer_ids ?? []);
    setFrequencyDays(campaign.frequency_days || DEFAULT_MARKETING_FREQUENCY_DAYS);
    setScheduledForLocal(toDateTimeLocalValue(campaign.scheduled_for));

    if (typeof window !== "undefined") {
      document
        .getElementById("campaign-builder")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const [saveState, saveAction, isSaving] = useActionState(
    async (
      prev: ActionResult<{ campaignId: string }> | null,
      formData: FormData
    ) => {
      setActionFeedback(null);
      const res = await saveMarketingCampaignAction(prev, formData);
      if (res.success) {
        resetBuilder();
        router.refresh();
      }
      return res;
    },
    null
  );

  // Audience eligibility breakdown
  const { eligibleCustomers, excludedCount } = useMemo(() => {
    const eligible: Array<
      MarketingCustomerSummary & { e164Phone: string }
    > = [];
    let excluded = 0;

    for (const customer of data.customers) {
      const check = isCustomerEligibleForMarketing(customer);
      if (check.eligible && check.e164Phone) {
        eligible.push({ ...customer, e164Phone: check.e164Phone });
      } else {
        excluded += 1;
      }
    }

    return { eligibleCustomers: eligible, excludedCount: excluded };
  }, [data.customers]);

  const eligibleCustomerIdSet = useMemo(
    () => new Set(eligibleCustomers.map((c) => c.id)),
    [eligibleCustomers]
  );

  const toggleSelectedCustomer = (customerId: string) => {
    setSelectedCustomerIds((prev) =>
      prev.includes(customerId)
        ? prev.filter((id) => id !== customerId)
        : [...prev, customerId]
    );
  };

  const previewText = useMemo(
    () =>
      buildMarketingPreviewMessage({
        businessName,
        offerLabel,
        promoCode,
        promoMessage:
          promoMessage.trim() ||
          "We miss seeing your ride! Book a detailing or full wash session this week and claim your returning customer reward.",
      }),
    [businessName, offerLabel, promoCode, promoMessage]
  );

  const scheduledForIso = useMemo(
    () => toIsoFromDateTimeLocal(scheduledForLocal),
    [scheduledForLocal]
  );

  const countEligibleRecipientsForCampaign = (
    campaign: MarketingCampaignRow
  ): number => {
    if (campaign.target_mode === "all_opted_in") {
      return eligibleCustomers.length;
    }
    const selectedSet = new Set(campaign.selected_customer_ids ?? []);
    return eligibleCustomers.filter((c) => selectedSet.has(c.id)).length;
  };

  const handleApproveCampaign = (campaignId: string) => {
    setActionFeedback(null);
    setPendingCampaignId(campaignId);
    startCampaignTransition(async () => {
      const res = await approveMarketingCampaignAction(campaignId);
      setPendingCampaignId(null);
      setActionFeedback({
        type: res.success ? "success" : "error",
        title: res.success ? "Campaign approved" : "Approval failed",
        message:
          res.message ?? res.error ?? "Unable to approve marketing campaign.",
      });
      if (res.success) router.refresh();
    });
  };

  const handlePauseCampaign = (campaignId: string) => {
    setActionFeedback(null);
    setPendingCampaignId(campaignId);
    startCampaignTransition(async () => {
      const res = await pauseMarketingCampaignAction(campaignId);
      setPendingCampaignId(null);
      setActionFeedback({
        type: res.success ? "success" : "error",
        title: res.success ? "Campaign paused" : "Could not pause campaign",
        message:
          res.message ?? res.error ?? "Unable to pause marketing campaign.",
      });
      if (res.success) router.refresh();
    });
  };

  const handleToggleAutomation = (
    campaign: MarketingCampaignRow,
    enabled: boolean
  ) => {
    setActionFeedback(null);
    setPendingCampaignId(campaign.id);
    startCampaignTransition(async () => {
      const res = await toggleMarketingAutomationAction(campaign.id, enabled);
      setPendingCampaignId(null);
      setActionFeedback({
        type: res.success ? "success" : "error",
        title: res.success
          ? enabled
            ? "Automation enabled"
            : "Automation disabled"
          : "Automation update failed",
        message:
          res.message ?? res.error ?? "Unable to update campaign automation.",
      });
      if (res.success) router.refresh();
    });
  };

  const handleConfirmSendNow = () => {
    if (!sendConfirmCampaign) return;
    setSendConfirmError(null);
    setActionFeedback(null);
    const campaign = sendConfirmCampaign;

    startSendNowTransition(async () => {
      const res = await sendApprovedMarketingCampaignNowAction(campaign.id);
      if (!res.success) {
        setSendConfirmError(
          res.error ?? "Failed to dispatch marketing messages."
        );
        return;
      }
      setSendConfirmCampaign(null);
      setActionFeedback({
        type: "success",
        title: "Marketing dispatch completed",
        message:
          res.message ??
          `Dispatched "${campaign.title}" to opted-in customers.`,
      });
      router.refresh();
    });
  };

  const handleConfirmDelete = () => {
    if (!deleteConfirmCampaign) return;
    setDeleteConfirmError(null);
    setActionFeedback(null);
    const campaign = deleteConfirmCampaign;

    startDeleteTransition(async () => {
      const res = await deleteMarketingCampaignAction(campaign.id);
      if (!res.success) {
        setDeleteConfirmError(
          res.error ?? "Unable to delete marketing campaign."
        );
        return;
      }
      if (editingCampaignId === campaign.id) {
        resetBuilder();
      }
      setDeleteConfirmCampaign(null);
      setActionFeedback({
        type: "success",
        title: "Campaign deleted",
        message: res.message ?? `Deleted "${campaign.title}".`,
      });
      router.refresh();
    });
  };

  const handleToggleConsent = (customer: MarketingCustomerSummary) => {
    setActionFeedback(null);
    setTogglingConsentId(customer.id);
    startConsentTransition(async () => {
      const res = await setCustomerMarketingConsentAction(
        customer.id,
        !customer.marketing_opt_in
      );
      setTogglingConsentId(null);
      setActionFeedback({
        type: res.success ? "success" : "error",
        title: res.success
          ? "Marketing consent updated"
          : "Consent update failed",
        message:
          res.message ??
          res.error ??
          "Unable to update customer marketing consent.",
      });
      if (res.success) router.refresh();
    });
  };

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return data.customers;
    return data.customers.filter((c) =>
      [c.full_name, c.phone].join(" ").toLowerCase().includes(q)
    );
  }, [data.customers, customerSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return data.logs.filter((log) => {
      if (logStatusFilter !== "all" && log.status !== logStatusFilter) {
        return false;
      }
      if (!q) return true;
      return [
        log.customerName ?? "",
        log.customerPhone ?? log.recipient_phone,
        log.campaignTitle ?? "",
        log.error_message ?? "",
        log.error_code ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [data.logs, logSearch, logStatusFilter]);

  return (
    <div className="space-y-6">
      {/* Header & WABA Connection Banner */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white">
              Customer Marketing
            </h2>
            {isWabaConnected ? (
              <Badge variant="success">
                <PlugZap className="h-3 w-3" />
                {connectedSenderLabel}
              </Badge>
            ) : (
              <Badge variant="warning">WhatsApp Not Connected</Badge>
            )}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Re-engage opted-in customers with approved WhatsApp discount offers
            every 14 days from{" "}
            <strong className="text-slate-900 dark:text-slate-200">
              {businessName}
            </strong>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isWabaConnected ? (
            <Link
              href="/dashboard/settings/whatsapp"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 text-sm font-medium text-white shadow-md shadow-blue-600/20 dark:shadow-lg dark:shadow-blue-950/50 hover:from-blue-500 hover:to-indigo-500 border border-blue-500/20 dark:border-blue-400/20 transition-all"
            >
              <PlugZap className="h-4 w-4" />
              Connect WhatsApp
            </Link>
          ) : (
            <Link
              href="/dashboard/settings/whatsapp"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#121A2D] dark:text-slate-200 dark:hover:border-slate-500 dark:hover:text-white transition-colors"
            >
              <PlugZap className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              WhatsApp Settings
            </Link>
          )}
        </div>
      </div>

      {data.migrationPending && (
        <Alert variant="warning" title="Phase 4 database migration pending">
          Apply{" "}
          <code className="break-all rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            supabase/migrations/20261224220000_phase4_customer_marketing.sql
          </code>{" "}
          and{" "}
          <code className="break-all rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900 dark:text-amber-200">
            supabase/migrations/20261224220500_phase4_marketing_cron.sql
          </code>{" "}
          in Supabase before creating or sending marketing campaigns.
        </Alert>
      )}

      {data.integrationPaused && (
        <Alert variant="warning" title="WhatsApp integration paused">
          Live Meta Cloud API deliveries are currently paused in this
          environment. You can still draft and approve campaigns, while Send Now
          is disabled until WhatsApp delivery is resumed.
        </Alert>
      )}

      {isSmsMode && (
        <Alert variant="info" title="Workspace Channel Set to SMS">
          14-day WhatsApp promotions are available when the workspace channel is
          switched to WhatsApp in{" "}
          <Link
            href="/dashboard/settings/whatsapp"
            className="font-semibold text-blue-700 underline underline-offset-2 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
          >
            Settings → WhatsApp &amp; SMS
          </Link>
          .
        </Alert>
      )}

      {!isWabaConnected && !data.migrationPending && !isSmsMode && (
        <Alert variant="info" title="Connect WhatsApp Business Account first">
          Automated customer marketing sends directly from your business&apos;s
          own connected WABA using an approved Meta MARKETING template (
          <code className="rounded bg-blue-100 px-1.5 py-0.5 text-[11px] font-mono text-blue-950 dark:bg-slate-900 dark:text-blue-200">
            nexora_customer_promo
          </code>{" "}
          or your custom approved template name).{" "}
          <Link
            href="/dashboard/settings/whatsapp"
            className="font-semibold text-blue-700 underline hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-200"
          >
            Connect WhatsApp
          </Link>{" "}
          to unlock automated and manual campaign dispatch.
        </Alert>
      )}

      {!canManage && (
        <Alert variant="warning" title="Read-only permissions">
          Only business owners or admins can create, approve, automate, or send
          marketing campaigns for <strong>{businessName}</strong>.
        </Alert>
      )}

      {actionFeedback && (
        <Alert
          variant={actionFeedback.type}
          title={actionFeedback.title}
        >
          {actionFeedback.message}
        </Alert>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-5">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Eligible Opted-In
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {data.summary.eligibleCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Valid WhatsApp numbers
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unsubscribed
            </p>
            <p className="mt-1 text-2xl font-semibold text-rose-600 dark:text-rose-400 tabular-nums">
              {data.summary.unsubscribedCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Excluded automatically
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Sent</p>
            <p className="mt-1 text-2xl font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
              {data.summary.sentCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Dispatched via Meta API
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Delivered
            </p>
            <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
              {data.summary.deliveredCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Confirmed receipts
            </p>
          </CardContent>
        </Card>

        <Card className="col-span-2 sm:col-span-1">
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs text-slate-500 dark:text-slate-400">Failed</p>
            <p className="mt-1 text-2xl font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
              {data.summary.failedCount}
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Check error log below
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Campaign Builder (Left) + Live WhatsApp Preview (Right) */}
      <div id="campaign-builder" className="grid min-w-0 gap-6 lg:grid-cols-5">
        <form action={saveAction} className="min-w-0 lg:col-span-3">
          {editingCampaignId && (
            <input type="hidden" name="campaignId" value={editingCampaignId} />
          )}
          <input type="hidden" name="scheduledFor" value={scheduledForIso} />

          <Card className="min-w-0 overflow-hidden">
            <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Megaphone className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  {editingCampaignId
                    ? "Edit Marketing Campaign"
                    : "Create Marketing Campaign"}
                </CardTitle>
                <CardDescription>
                  Draft your offer and audience. Campaigns stay in Draft until
                  explicitly approved.
                </CardDescription>
              </div>
              {editingCampaignId && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={resetBuilder}
                  leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
                >
                  Cancel Edit
                </Button>
              )}
            </CardHeader>

            <CardContent className="space-y-4">
              {saveState?.error && (
                <Alert variant="error" title="Could not save campaign">
                  {saveState.error}
                </Alert>
              )}
              {saveState?.success && saveState.message && (
                <Alert variant="success" title="Campaign saved">
                  {saveState.message}
                </Alert>
              )}

              <Input
                label="Campaign Title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="14-Day Returning Customer Full Wash Offer"
                required
                maxLength={120}
                disabled={!canManage || data.migrationPending}
                error={saveState?.fieldErrors?.title?.[0]}
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Discount / Offer Label"
                  name="offerLabel"
                  value={offerLabel}
                  onChange={(e) => setOfferLabel(e.target.value)}
                  placeholder="20% OFF Full Wash"
                  maxLength={80}
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.offerLabel?.[0]}
                />

                <Input
                  label="Promo Code (Optional)"
                  name="promoCode"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                  placeholder="WASH20"
                  maxLength={40}
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.promoCode?.[0]}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Meta MARKETING Template Name"
                  name="templateName"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  placeholder="nexora_customer_promo"
                  required
                  hint="Approved template in your connected WABA"
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.templateName?.[0]}
                />

                <Input
                  label="Template Language"
                  name="templateLanguage"
                  value={templateLanguage}
                  onChange={(e) => setTemplateLanguage(e.target.value)}
                  placeholder="en_US"
                  required
                  hint="Meta locale code (e.g. en_US, en, hi_IN)"
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.templateLanguage?.[0]}
                />
              </div>

              <div className="space-y-1.5">
                <Textarea
                  label="Promotional Message"
                  name="promoMessage"
                  rows={4}
                  value={promoMessage}
                  onChange={(e) => setPromoMessage(e.target.value)}
                  placeholder="Bring your vehicle back this week for an express foam wash and interior refresh with priority bay access."
                  required
                  maxLength={500}
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.promoMessage?.[0]}
                />
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                  <span>
                    Included automatically with your business name &amp; opt-out
                    footer.
                  </span>
                  <span className="tabular-nums">
                    {promoMessage.length}/500
                  </span>
                </div>
              </div>

              {/* Target Audience Toggle */}
              <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/90 p-4 dark:border-slate-800/90 dark:bg-[#0A1120]">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-slate-200">
                      Target Audience
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Only eligible opted-in customers with valid E.164 numbers
                      can be targeted.
                    </p>
                  </div>
                  <Badge variant="brand">
                    {eligibleCustomers.length} eligible
                  </Badge>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                      targetMode === "selected"
                        ? "border-blue-500 bg-blue-50 text-blue-800 shadow-xs dark:border-blue-500/70 dark:bg-blue-500/10 dark:text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetMode"
                      value="selected"
                      checked={targetMode === "selected"}
                      onChange={() => setTargetMode("selected")}
                      disabled={!canManage || data.migrationPending}
                      className="text-blue-600 focus:ring-blue-500/40"
                    />
                    <span className="font-medium">Selected Opted-In Customers</span>
                  </label>

                  <label
                    className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                      targetMode === "all_opted_in"
                        ? "border-blue-500 bg-blue-50 text-blue-800 shadow-xs dark:border-blue-500/70 dark:bg-blue-500/10 dark:text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-800 dark:bg-[#0B1222] dark:text-slate-300 dark:hover:border-slate-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="targetMode"
                      value="all_opted_in"
                      checked={targetMode === "all_opted_in"}
                      onChange={() => setTargetMode("all_opted_in")}
                      disabled={!canManage || data.migrationPending}
                      className="text-blue-600 focus:ring-blue-500/40"
                    />
                    <span className="font-medium">
                      All Opted-In ({eligibleCustomers.length})
                    </span>
                  </label>
                </div>

                {targetMode === "selected" && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 dark:text-slate-400">
                        Selected:{" "}
                        <strong className="text-slate-900 dark:text-slate-200">
                          {
                            selectedCustomerIds.filter((id) =>
                              eligibleCustomerIdSet.has(id)
                            ).length
                          }
                        </strong>{" "}
                        customer(s)
                      </span>
                      {eligibleCustomers.length > 0 && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedCustomerIds(
                                eligibleCustomers.map((c) => c.id)
                              )
                            }
                            disabled={!canManage || data.migrationPending}
                            className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer disabled:opacity-50"
                          >
                            Select all eligible
                          </button>
                          <span className="text-slate-300 dark:text-slate-600">·</span>
                          <button
                            type="button"
                            onClick={() => setSelectedCustomerIds([])}
                            disabled={!canManage || data.migrationPending}
                            className="text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200 cursor-pointer disabled:opacity-50"
                          >
                            Clear
                          </button>
                        </div>
                      )}
                    </div>

                    {eligibleCustomers.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-slate-300 bg-white/80 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#0B1222]/70 dark:text-slate-400">
                        No eligible opted-in customers yet. Opt in customers
                        with valid international E.164 WhatsApp numbers (e.g.{" "}
                        <code className="font-mono">+15551234567</code>) below
                        or on the Customers page.
                      </p>
                    ) : (
                      <div className="max-h-56 divide-y divide-slate-200/80 overflow-y-auto rounded-xl border border-slate-200 bg-white dark:divide-slate-800/70 dark:border-slate-800 dark:bg-[#0B1222]/90">
                        {eligibleCustomers.map((customer) => {
                          const checked = selectedCustomerIds.includes(
                            customer.id
                          );
                          return (
                            <label
                              key={customer.id}
                              className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                            >
                              <div className="flex min-w-0 items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  name="selectedCustomerIds"
                                  value={customer.id}
                                  checked={checked}
                                  onChange={() =>
                                    toggleSelectedCustomer(customer.id)
                                  }
                                  disabled={!canManage || data.migrationPending}
                                  className="h-4 w-4 shrink-0 rounded border-slate-300 bg-white text-blue-600 focus:ring-blue-500/40 dark:border-slate-600 dark:bg-[#0B1222]"
                                />
                                <div className="min-w-0">
                                  <p className="truncate font-medium text-slate-900 dark:text-slate-100">
                                    {customer.full_name}
                                  </p>
                                  <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                                    {customer.phone}
                                  </p>
                                </div>
                              </div>
                              <Badge variant="success" className="shrink-0">
                                Opted In
                              </Badge>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {saveState?.fieldErrors?.selectedCustomerIds?.[0] && (
                      <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                        {saveState.fieldErrors.selectedCustomerIds[0]}
                      </p>
                    )}
                  </div>
                )}

                {excludedCount > 0 && (
                  <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    <strong className="text-slate-700 dark:text-slate-300">
                      {excludedCount}
                    </strong>{" "}
                    customer(s) are excluded because they have not opted in,
                    unsubscribed, are inactive, or lack a valid international
                    E.164 WhatsApp number.
                  </p>
                )}
              </div>

              {/* Frequency & Schedule */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Input
                    label="Send Frequency (Days)"
                    name="frequencyDays"
                    type="number"
                    min={7}
                    max={90}
                    value={frequencyDays}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setFrequencyDays(Number.isFinite(val) ? val : 14);
                    }}
                    required
                    hint="Cooldown window per customer (7–90 days)"
                    disabled={!canManage || data.migrationPending}
                    error={saveState?.fieldErrors?.frequencyDays?.[0]}
                  />
                  <div className="flex flex-wrap items-center gap-1.5">
                    {FREQUENCY_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setFrequencyDays(preset)}
                        disabled={!canManage || data.migrationPending}
                        className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-50 ${
                          frequencyDays === preset
                            ? "border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-500/70 dark:bg-blue-500/15 dark:text-blue-200"
                            : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700/80 dark:bg-[#0B1222] dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
                        }`}
                      >
                        {preset} days
                      </button>
                    ))}
                  </div>
                </div>

                <Input
                  label="Start / Schedule Date & Time (Optional)"
                  type="datetime-local"
                  value={scheduledForLocal}
                  onChange={(e) => setScheduledForLocal(e.target.value)}
                  hint={`Optional start window (defaults to immediate once enabled)`}
                  className="min-w-0"
                  disabled={!canManage || data.migrationPending}
                  error={saveState?.fieldErrors?.scheduledFor?.[0]}
                />
              </div>
            </CardContent>

            <CardFooter className="flex-wrap">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Editing copy or template on an approved campaign resets status
                to Draft for re-approval.
              </p>
              <Button
                type="submit"
                disabled={!canManage || data.migrationPending}
                isLoading={isSaving}
                loadingText="Saving campaign..."
                leftIcon={<Save className="h-4 w-4" />}
              >
                {editingCampaignId ? "Save Campaign Changes" : "Save Draft Campaign"}
              </Button>
            </CardFooter>
          </Card>
        </form>

        {/* Right Column: Live WhatsApp Preview & Policy Notice */}
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                Live WhatsApp Preview
              </CardTitle>
              <CardDescription>
                Preview of the approved Meta MARKETING template delivered to
                customers.
              </CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-800 dark:bg-[#070D19]">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2.5 text-xs">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-white">
                        {data.connection.verifiedName || businessName}
                      </p>
                      <p className="truncate font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {data.connection.displayPhoneNumber ||
                          "Your connected WABA number"}
                      </p>
                    </div>
                  </div>
                  <Badge variant="default" className="max-w-full break-all font-mono">
                    {templateName || "nexora_customer_promo"}
                  </Badge>
                </div>

                <div className="rounded-2xl rounded-tl-sm border border-emerald-200 bg-emerald-50/90 p-3.5 text-xs leading-relaxed text-slate-900 shadow-xs dark:border-emerald-500/20 dark:bg-[#0F2422]/85 dark:text-slate-100 dark:shadow-inner">
                  <p className="whitespace-pre-wrap break-words">{previewText}</p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span>Language: {templateLanguage || "en_US"}</span>
                  <span>Footer: {MARKETING_OPTOUT_FOOTER}</span>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/90 p-4 text-xs dark:border-slate-800/90 dark:bg-[#0A1120]">
                <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-200">
                  <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  WhatsApp Marketing Policy Guardrails
                </div>
                <ul className="space-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 list-disc pl-4">
                  <li>
                    Uses your business&apos;s own connected WABA &amp; approved
                    Meta MARKETING template (
                    <code className="font-mono text-slate-800 dark:text-slate-300">
                      {templateName || "nexora_customer_promo"}
                    </code>
                    ).
                  </li>
                  <li>
                    Messages are only sent to customers who explicitly opted in
                    and have not unsubscribed.
                  </li>
                  <li>
                    Enforces a strict {frequencyDays || 14}-day cooldown per
                    customer so customers are never spammed.
                  </li>
                  <li>
                    Every campaign requires explicit owner/admin approval before
                    Send Now or 14-day automation can run.
                  </li>
                </ul>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Saved Campaigns & Approval / Automation Controls */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Saved Campaigns</CardTitle>
            <CardDescription>
              Approve drafted messages, toggle recurring {DEFAULT_MARKETING_FREQUENCY_DAYS}
              -day automation, or trigger an immediate send.
            </CardDescription>
          </div>
          <Badge variant="brand">{data.campaigns.length} campaign(s)</Badge>
        </CardHeader>

        <CardContent>
          {data.campaigns.length === 0 ? (
            <EmptyState
              icon={<Megaphone className="h-6 w-6" />}
              title="No marketing campaigns yet"
              description="Create your first promotional campaign above, preview the WhatsApp message, and approve it when ready."
            />
          ) : (
            <div className="space-y-4">
              {data.campaigns.map((campaign) => {
                const isThisPending =
                  isCampaignPending && pendingCampaignId === campaign.id;
                const isApproved = campaign.approval_status === "approved";
                const canDeleteCampaign =
                  canManage &&
                  !isApproved &&
                  !campaign.automation_enabled &&
                  !data.migrationPending;
                const canSendNow =
                  canManage &&
                  isApproved &&
                  !isSmsMode &&
                  isWabaConnected &&
                  !data.integrationPaused &&
                  !data.migrationPending;
                const recipientCount =
                  countEligibleRecipientsForCampaign(campaign);

                return (
                  <div
                    key={campaign.id}
                    className="rounded-2xl border border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4 dark:border-slate-800/90 dark:bg-[#0A1120]"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="space-y-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-slate-900 dark:text-white break-words">
                            {campaign.title}
                          </h3>
                          {approvalBadge(campaign.approval_status)}
                          <Badge
                            variant={
                              campaign.automation_enabled ? "brand" : "default"
                            }
                          >
                            {campaign.automation_enabled
                              ? `${campaign.frequency_days}-Day Automation On`
                              : "Automation Off"}
                          </Badge>
                          <Badge variant="default">
                            Every {campaign.frequency_days} days
                          </Badge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          {campaign.offer_label && (
                            <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 font-medium text-blue-700 dark:border-blue-500/25 dark:bg-blue-500/10 dark:text-blue-300">
                              {campaign.offer_label}
                            </span>
                          )}
                          {campaign.promo_code && (
                            <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                              Code: {campaign.promo_code}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3.5 w-3.5" />
                            {campaign.target_mode === "all_opted_in"
                              ? `All Opted-In (${recipientCount} eligible)`
                              : `${campaign.selected_customer_ids.length} selected (${recipientCount} eligible)`}
                          </span>
                          <span className="font-mono text-[11px] text-slate-500">
                            {campaign.template_name} ({campaign.template_language})
                          </span>
                        </div>

                        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 break-words">
                          {campaign.promo_message}
                        </p>
                      </div>

                      <div className="shrink-0 space-y-1 text-left lg:text-right text-[11px] text-slate-500 dark:text-slate-400">
                        <p className="inline-flex items-center gap-1 lg:justify-end">
                          <CalendarClock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                          <span>
                            Next Run:{" "}
                            <strong className="text-slate-800 dark:text-slate-200">
                              {campaign.next_run_at
                                ? formatDateTimeInTimezone(
                                    campaign.next_run_at,
                                    timezone
                                  )
                                : "—"}
                            </strong>
                          </span>
                        </p>
                        <p>
                          Last Run:{" "}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {campaign.last_run_at
                              ? formatDateTimeInTimezone(
                                  campaign.last_run_at,
                                  timezone
                                )
                              : "Never"}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => handleEditCampaign(campaign)}
                        disabled={!canManage || data.migrationPending}
                        leftIcon={<Pencil className="h-3.5 w-3.5" />}
                      >
                        Edit
                      </Button>

                      {!isApproved ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => handleApproveCampaign(campaign.id)}
                          disabled={!canManage || isThisPending || data.migrationPending}
                          isLoading={isThisPending}
                          loadingText="Approving..."
                          leftIcon={<CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
                        >
                          Approve Message
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handlePauseCampaign(campaign.id)}
                          disabled={!canManage || isThisPending || data.migrationPending}
                          isLoading={isThisPending}
                          loadingText="Pausing..."
                          leftIcon={<Pause className="h-3.5 w-3.5" />}
                        >
                          Pause
                        </Button>
                      )}

                      <Button
                        type="button"
                        size="sm"
                        variant={
                          campaign.automation_enabled ? "outline" : "secondary"
                        }
                        onClick={() =>
                          handleToggleAutomation(
                            campaign,
                            !campaign.automation_enabled
                          )
                        }
                        disabled={
                          !canManage ||
                          isThisPending ||
                          data.migrationPending ||
                          (!campaign.automation_enabled &&
                            (!isApproved || !isWabaConnected))
                        }
                        title={
                          !isApproved
                            ? "Approve message before enabling automation"
                            : !isWabaConnected
                              ? "Connect WhatsApp before enabling automation"
                              : undefined
                        }
                        leftIcon={
                          campaign.automation_enabled ? (
                            <Pause className="h-3.5 w-3.5" />
                          ) : (
                            <Play className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                          )
                        }
                      >
                        {campaign.automation_enabled
                          ? `Disable ${campaign.frequency_days}-Day Automation`
                          : `Enable ${campaign.frequency_days}-Day Automation`}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        onClick={() => {
                          setSendConfirmError(null);
                          setSendConfirmCampaign(campaign);
                        }}
                        disabled={!canSendNow || isThisPending}
                        title={
                          isSmsMode
                            ? "Switch workspace channel to WhatsApp in Settings → WhatsApp & SMS to send campaigns"
                            : !isApproved
                              ? "Approve campaign first"
                              : !isWabaConnected
                                ? "Connect WhatsApp Business Account first"
                                : data.integrationPaused
                                  ? "WhatsApp integration is paused"
                                  : undefined
                        }
                        leftIcon={<Send className="h-3.5 w-3.5" />}
                      >
                        Send Now
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setDeleteConfirmError(null);
                          setDeleteConfirmCampaign(campaign);
                        }}
                        disabled={!canDeleteCampaign || isThisPending}
                        title={
                          isApproved || campaign.automation_enabled
                            ? "Pause campaign before deleting"
                            : "Delete campaign"
                        }
                        className="text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:text-rose-300 dark:hover:bg-rose-500/10 dark:hover:text-rose-200"
                        leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Customer Opt-In & Unsubscribe List */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Customer Opt-In &amp; Unsubscribe List</CardTitle>
            <CardDescription>
              Manage WhatsApp promotional consent per customer. Unsubscribed
              customers are strictly excluded.
            </CardDescription>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Search customer or phone..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80"
            />
          </div>
        </CardHeader>

        {filteredCustomers.length === 0 ? (
          <CardContent>
            <EmptyState
              icon={<Users className="h-6 w-6" />}
              title={
                customerSearch
                  ? "No matching customers"
                  : "No customers in workspace"
              }
              description={
                customerSearch
                  ? "Try clearing or changing your search query."
                  : "Add customers on the Customers page to manage marketing opt-in status."
              }
            />
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Phone</th>
                  <th className="px-5 py-3.5">Marketing Status</th>
                  <th className="px-5 py-3.5">Delivery Readiness</th>
                  <th className="px-5 py-3.5 text-right">Consent Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {filteredCustomers.map((customer) => {
                  const check = isCustomerEligibleForMarketing(customer);
                  const isRowLoading =
                    isTogglingConsent && togglingConsentId === customer.id;

                  return (
                    <tr
                      key={customer.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/25 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <Link
                          href={`/dashboard/customers/${customer.id}`}
                          className="font-medium text-slate-900 hover:text-blue-600 dark:text-white dark:hover:text-blue-400 transition-colors"
                        >
                          {customer.full_name}
                        </Link>
                      </td>
                      <td className="px-5 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Phone className="h-3 w-3 text-slate-400 dark:text-slate-500" />
                          {customer.phone}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 whitespace-nowrap">
                        {customerConsentBadge(customer)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400">
                        {check.eligible ? (
                          <span className="text-emerald-700 dark:text-emerald-300">
                            Ready ({check.e164Phone})
                          </span>
                        ) : (
                          <span>{check.reason}</span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <Button
                          type="button"
                          size="sm"
                          variant={
                            customer.marketing_opt_in ? "outline" : "secondary"
                          }
                          onClick={() => handleToggleConsent(customer)}
                          disabled={
                            data.migrationPending ||
                            isTogglingConsent ||
                            (!canManage && Boolean(customer.marketing_unsubscribed_at))
                          }
                          isLoading={isRowLoading}
                          loadingText="Saving..."
                        >
                          {customer.marketing_opt_in ? "Unsubscribe" : "Opt In"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Delivery History Logs */}
      <Card className="overflow-hidden">
        <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle>Delivery History</CardTitle>
            <CardDescription>
              Audit sent, delivered, failed, and skipped marketing messages
              across campaigns.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <select
              value={logStatusFilter}
              onChange={(e) => setLogStatusFilter(e.target.value)}
              aria-label="Filter delivery logs by status"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:focus:border-blue-500/80"
            >
              <option value="all">All statuses</option>
              <option value="pending">Pending</option>
              <option value="sent">Sent</option>
              <option value="delivered">Delivered</option>
              <option value="failed">Failed</option>
              <option value="skipped">Skipped</option>
            </select>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={logSearch}
                onChange={(e) => setLogSearch(e.target.value)}
                placeholder="Search customer, campaign, error..."
                className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500/35 dark:border-slate-700/70 dark:bg-[#0B1222]/90 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-blue-500/80"
              />
            </div>
          </div>
        </CardHeader>

        {filteredLogs.length === 0 ? (
          <CardContent>
            <EmptyState
              icon={<MessageSquare className="h-6 w-6" />}
              title={
                logSearch || logStatusFilter !== "all"
                  ? "No matching delivery logs"
                  : "No marketing messages sent yet"
              }
              description={
                logSearch || logStatusFilter !== "all"
                  ? "Try clearing your status filter or search query."
                  : "Once an approved campaign runs or is sent manually, delivery records will appear here."
              }
            />
          </CardContent>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#0A101E]/90 dark:text-slate-400">
                <tr>
                  <th className="px-5 py-3.5">Customer</th>
                  <th className="px-5 py-3.5">Phone</th>
                  <th className="px-5 py-3.5">Campaign</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Sent At</th>
                  <th className="px-5 py-3.5">Error</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                {filteredLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="hover:bg-slate-50 dark:hover:bg-slate-800/25 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-medium text-slate-900 dark:text-white whitespace-nowrap">
                      {log.customerName ?? "Customer"}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {log.customerPhone ?? log.recipient_phone}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-700 dark:text-slate-200">
                      {log.campaignTitle ?? "Campaign"}
                    </td>
                    <td className="px-5 py-3.5 whitespace-nowrap">
                      {deliveryStatusBadge(log.status)}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDateTimeInTimezone(
                        log.sent_at ?? log.created_at,
                        timezone
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-rose-600 dark:text-rose-300 max-w-xs break-words">
                      {log.error_message || log.error_code ? (
                        <span>
                          {log.error_code ? `[${log.error_code}] ` : ""}
                          {log.error_message ?? "Delivery failed"}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Send Now Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(sendConfirmCampaign)}
        onClose={() => {
          setSendConfirmCampaign(null);
          setSendConfirmError(null);
        }}
        onConfirm={handleConfirmSendNow}
        variant="primary"
        title="Confirm WhatsApp Marketing Dispatch"
        description={
          sendConfirmCampaign
            ? `Send "${sendConfirmCampaign.title}" now from ${connectedSenderLabel} to up to ${countEligibleRecipientsForCampaign(
                sendConfirmCampaign
              )} eligible opted-in customer(s)? Customers already messaged within the ${sendConfirmCampaign.frequency_days}-day cooldown window or who unsubscribed will be skipped automatically.`
            : ""
        }
        confirmLabel="Send Campaign Now"
        isLoading={isSendingNow}
        error={sendConfirmError}
      />

      {/* Delete Campaign Confirmation Modal */}
      <ConfirmDialog
        open={Boolean(deleteConfirmCampaign)}
        onClose={() => {
          setDeleteConfirmCampaign(null);
          setDeleteConfirmError(null);
        }}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title="Delete Marketing Campaign"
        description={`Are you sure you want to delete "${deleteConfirmCampaign?.title ?? "this campaign"}"? This action cannot be undone.`}
        confirmLabel="Delete campaign"
        isLoading={isDeleting}
        error={deleteConfirmError}
      />
    </div>
  );
}

"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Clock,
  CreditCard,
  FileSpreadsheet,
  History,
  IndianRupee,
  Lock,
  Receipt,
  ShieldAlert,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  createRazorpayRechargeOrderAction,
  updateLowBalanceAlertsAction,
  type CreatedRazorpayOrderData,
} from "@/lib/actions/billing";
import {
  cancelMonthlySubscriptionAction,
  createInstallationOrderAction,
  createMonthlySubscriptionAction,
  verifyRazorpayCheckoutSignatureAction,
} from "@/lib/actions/razorpay";
import { openRazorpayStandardCheckout } from "@/components/billing/razorpay-checkout";
import {
  calculateUsagePriceBreakdown,
  DEFAULT_INSTALLATION_FEE_PAISE,
  DEFAULT_LOW_BALANCE_THRESHOLD_PAISE,
  DEFAULT_MONTHLY_SUBSCRIPTION_PAISE,
  formatInrFromPaise,
  MAX_RECHARGE_PAISE,
  MIN_RECHARGE_PAISE,
  NEXORA_PRO_PRICING_COPY,
} from "@/lib/billing/pricing";
import { formatDateTimeInTimezone } from "@/lib/format";
import type {
  BusinessMemberRole,
  BusinessSubscriptionStatus,
  RazorpayPaymentPurpose,
  RazorpayPaymentRow,
  RazorpayPaymentStatus,
  RechargeOrderStatus,
  SubscriptionSetupFeeStatus,
  WalletLedgerEntryType,
  WhatsAppPricingCategory,
} from "@/types/database";
import type {
  ActionResult,
  BillingPlatformStatus,
  BusinessBillingDashboardData,
} from "@/types/nexora";
import { Alert } from "@/components/ui/alert";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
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
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/modal";

const RECHARGE_PRESETS_INR = [500, 1000, 2500, 5000] as const;

type BillingHistoryTab = "recharges" | "usage" | "ledger";

function formatCategoryLabel(category: WhatsAppPricingCategory): string {
  switch (category) {
    case "marketing":
      return "Marketing";
    case "utility":
      return "Utility";
    case "authentication":
      return "Authentication";
    case "service":
      return "Service";
  }
}

function subscriptionStatusBadge(status: BusinessSubscriptionStatus) {
  switch (status) {
    case "active":
      return <Badge variant="success">Subscription Active</Badge>;
    case "pending":
      return <Badge variant="warning">Pending Activation</Badge>;
    case "trial":
      return <Badge variant="brand">Trial Plan</Badge>;
    case "past_due":
      return <Badge variant="danger">Past Due</Badge>;
    case "paused":
      return <Badge variant="warning">Paused</Badge>;
    case "cancelled":
      return <Badge variant="default">Cancelled</Badge>;
    case "expired":
      return <Badge variant="danger">Expired</Badge>;
  }
}

function setupFeeBadge(status: SubscriptionSetupFeeStatus) {
  switch (status) {
    case "paid":
      return <Badge variant="success">Setup Paid</Badge>;
    case "waived":
      return <Badge variant="brand">Setup Waived</Badge>;
    case "pending":
      return <Badge variant="warning">Setup Pending</Badge>;
  }
}

function rechargeStatusBadge(status: RechargeOrderStatus) {
  const map: Record<
    RechargeOrderStatus,
    { variant: BadgeVariant; label: string }
  > = {
    created: { variant: "default", label: "Created" },
    pending_verification: {
      variant: "warning",
      label: "Pending Verification",
    },
    paid: { variant: "success", label: "Paid" },
    failed: { variant: "danger", label: "Failed" },
    refunded: { variant: "brand", label: "Refunded" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function ledgerEntryTypeBadge(entryType: WalletLedgerEntryType) {
  const map: Record<
    WalletLedgerEntryType,
    { variant: BadgeVariant; label: string }
  > = {
    top_up: { variant: "success", label: "Top-Up" },
    usage_deduction: { variant: "brand", label: "Usage Deduction" },
    adjustment: { variant: "warning", label: "Adjustment" },
    refund: { variant: "danger", label: "Refund" },
  };
  const cfg = map[entryType];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

function razorpayPurposeBadge(purpose: RazorpayPaymentPurpose) {
  const map: Record<
    RazorpayPaymentPurpose,
    { variant: BadgeVariant; label: string }
  > = {
    installation_fee: { variant: "brand", label: "Installation Fee" },
    monthly_subscription: {
      variant: "demo",
      label: "Monthly Subscription",
    },
    whatsapp_recharge: { variant: "default", label: "WhatsApp Recharge" },
  };
  const cfg = map[purpose];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function razorpayPaymentStatusBadge(status: RazorpayPaymentStatus) {
  const map: Record<
    RazorpayPaymentStatus,
    { variant: BadgeVariant; label: string }
  > = {
    created: { variant: "default", label: "Created" },
    authorized: { variant: "warning", label: "Authorized" },
    paid: { variant: "success", label: "Paid" },
    failed: { variant: "danger", label: "Failed" },
    refunded: { variant: "brand", label: "Refunded" },
  };
  const cfg = map[status];
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}

function renderRazorpayModeBadge(platformStatus: BillingPlatformStatus) {
  if (!platformStatus.razorpayConfigured) {
    return (
      <Badge variant="warning">
        <Lock className="h-3 w-3" aria-hidden="true" />
        Razorpay Keys Required
      </Badge>
    );
  }
  if (
    platformStatus.razorpayMode === "test" &&
    platformStatus.razorpayCheckoutAllowed
  ) {
    return <Badge variant="brand">Razorpay Test Mode</Badge>;
  }
  if (
    platformStatus.razorpayMode === "live" &&
    platformStatus.paymentGatewayLiveEnabled &&
    platformStatus.razorpayCheckoutAllowed
  ) {
    return <Badge variant="success">Razorpay Live</Badge>;
  }
  return (
    <Badge variant="warning">
      <Lock className="h-3 w-3" aria-hidden="true" />
      Gateway Disabled
    </Badge>
  );
}

function getRazorpayBlockedReason(
  platformStatus: BillingPlatformStatus
): string | null {
  if (platformStatus.razorpayCheckoutAllowed) {
    return null;
  }
  if (!platformStatus.razorpayConfigured) {
    const missing =
      platformStatus.missingRazorpayVars.length > 0
        ? ` (${platformStatus.missingRazorpayVars.join(", ")})`
        : "";
    return platformStatus.razorpayMode === "test"
      ? `Razorpay Test keys (rzp_test_...) are not configured yet${missing}.`
      : `Razorpay credentials are incomplete${missing}.`;
  }
  if (platformStatus.razorpayMode === "test") {
    return "Test mode requires an rzp_test_ key. Live keys are blocked until PAYMENT_GATEWAY_LIVE_ENABLED=true.";
  }
  return "Live Razorpay payments are disabled until approval (PAYMENT_GATEWAY_LIVE_ENABLED is not enabled).";
}

interface CheckoutNotice {
  variant: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
}

function RazorpayPaymentsTable({
  payments,
  timezone,
  bordered = false,
}: {
  payments: RazorpayPaymentRow[];
  timezone: string;
  bordered?: boolean;
}) {
  return (
    <div
      className={
        bordered
          ? "overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-transparent"
          : "overflow-x-auto"
      }
    >
      <table className="w-full min-w-[700px] text-left text-xs">
        <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/80 dark:text-slate-400">
          <tr>
            <th className="px-4 py-2.5 font-medium">Purpose</th>
            <th className="px-4 py-2.5 font-medium">
              Order / Subscription ID
            </th>
            <th className="px-4 py-2.5 font-medium">Payment ID</th>
            <th className="px-4 py-2.5 font-medium text-right">Amount</th>
            <th className="px-4 py-2.5 font-medium">Verification</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            <th className="px-4 py-2.5 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
          {payments.map((payment) => (
            <tr
              key={payment.id}
              className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
            >
              <td className="px-4 py-2.5">
                {razorpayPurposeBadge(payment.purpose)}
              </td>
              <td className="px-4 py-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {payment.gateway_order_id ??
                  payment.gateway_subscription_id ??
                  "—"}
              </td>
              <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {payment.gateway_payment_id ?? "—"}
              </td>
              <td className="px-4 py-2.5 text-right font-mono font-medium text-slate-900 dark:text-white">
                {formatInrFromPaise(payment.amount_paise)}
              </td>
              <td className="px-4 py-2.5">
                {payment.webhook_verified ? (
                  <Badge variant="success">Webhook Verified</Badge>
                ) : (
                  <Badge variant="warning">Awaiting Webhook</Badge>
                )}
              </td>
              <td className="px-4 py-2.5">
                {razorpayPaymentStatusBadge(payment.status)}
              </td>
              <td className="px-4 py-2.5 whitespace-nowrap text-slate-500 dark:text-slate-400">
                {formatDateTimeInTimezone(payment.created_at, timezone)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WhatsAppBillingView({
  data,
  role,
  businessName,
  timezone,
  isPlatformAdmin,
}: {
  data: BusinessBillingDashboardData;
  role: BusinessMemberRole;
  businessName: string;
  timezone: string;
  isPlatformAdmin: boolean;
}) {
  const router = useRouter();
  const canManage = role === "owner" || role === "admin";
  const showWalletSection = Boolean(
    data.platformStatus.showClientWhatsAppWallet
  );
  const wallet = data.wallet;
  const availableBalancePaise = wallet?.available_balance_paise ?? 0;

  const isLiveBillingDisabled =
    !data.platformStatus.whatsappBillingLiveEnabled ||
    !wallet?.live_billing_enabled;

  const isLowBalance = Boolean(
    wallet &&
      wallet.low_balance_alerts_enabled &&
      wallet.available_balance_paise <= wallet.low_balance_threshold_paise
  );

  // Recharge form state
  const [amountInrInput, setAmountInrInput] = useState<string>("1000");

  const parsedAmountInr = Number(amountInrInput.trim());
  const minInr = MIN_RECHARGE_PAISE / 100;
  const maxInr = MAX_RECHARGE_PAISE / 100;

  const clientAmountError = useMemo(() => {
    if (!amountInrInput.trim()) {
      return "Enter a recharge amount between ₹100 and ₹1,00,000.";
    }
    if (
      !Number.isFinite(parsedAmountInr) ||
      parsedAmountInr < minInr ||
      parsedAmountInr > maxInr
    ) {
      return "Recharge amount must be between ₹100.00 and ₹1,00,000.00.";
    }
    const roundedPaise = Math.round(parsedAmountInr * 100);
    if (Math.abs(roundedPaise - parsedAmountInr * 100) > 0.001) {
      return "Enter an INR amount with at most 2 decimal places.";
    }
    return null;
  }, [amountInrInput, parsedAmountInr, minInr, maxInr]);

  const previewCreditPaise = clientAmountError
    ? 0
    : Math.round(parsedAmountInr * 100);

  const [planNotice, setPlanNotice] = useState<CheckoutNotice | null>(null);
  const [isPayingInstallation, setIsPayingInstallation] = useState(false);
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [isCancelDialogOpen, setIsCancelDialogOpen] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [rechargeNotice, setRechargeNotice] = useState<CheckoutNotice | null>(
    null
  );

  const [rechargeState, rechargeFormAction, isCreatingOrder] = useActionState(
    async (
      prev: ActionResult<CreatedRazorpayOrderData> | null,
      formData: FormData
    ) => {
      setRechargeNotice(null);
      const res = await createRazorpayRechargeOrderAction(prev, formData);
      if (res.success && res.data) {
        const orderData = res.data;
        const launched = await openRazorpayStandardCheckout({
          keyId: orderData.keyId,
          name: "Nexora",
          description: `WhatsApp Wallet Recharge (${formatInrFromPaise(orderData.amountPaise)})`,
          orderId: orderData.gatewayOrderId,
          amountPaise: orderData.amountPaise,
          currency: orderData.currency,
          notes: {
            business_name: businessName,
            purpose: "whatsapp_recharge",
          },
          onSuccess: async (checkoutResponse) => {
            const verification = await verifyRazorpayCheckoutSignatureAction({
              kind: "order",
              paymentId: checkoutResponse.razorpay_payment_id,
              orderId:
                checkoutResponse.razorpay_order_id ?? orderData.gatewayOrderId,
              signature: checkoutResponse.razorpay_signature,
            });
            if (verification.success) {
              setRechargeNotice({
                variant: "success",
                title: "Recharge Payment Verified",
                message:
                  "Signature verified. Wallet balance credits automatically once the verified Razorpay webhook confirms settlement.",
              });
            } else {
              setRechargeNotice({
                variant: "error",
                title: "Signature Verification Failed",
                message:
                  verification.error ??
                  "Unable to verify Razorpay payment signature.",
              });
            }
            router.refresh();
          },
          onDismiss: () => {
            setRechargeNotice({
              variant: "info",
              title: "Checkout Closed",
              message:
                "Razorpay Checkout was closed before completion. No wallet balance has been credited.",
            });
          },
          onError: (message) => {
            setRechargeNotice({
              variant: "error",
              title: "Payment Failed",
              message,
            });
          },
        });
        if (!launched.opened && launched.error) {
          setRechargeNotice({
            variant: "error",
            title: "Unable to Open Checkout",
            message: launched.error,
          });
        }
        router.refresh();
      }
      return res;
    },
    null
  );

  const handleInstallationCheckout = async () => {
    setPlanNotice(null);
    setIsPayingInstallation(true);
    try {
      const res = await createInstallationOrderAction();
      if (!res.success || !res.data) {
        setPlanNotice({
          variant: "error",
          title: "Installation Order Failed",
          message:
            res.error ?? "Unable to create Razorpay installation fee order.",
        });
        return;
      }
      const orderData = res.data;
      const launched = await openRazorpayStandardCheckout({
        keyId: orderData.keyId,
        name: "Nexora",
        description: `One-time Installation Fee (${formatInrFromPaise(orderData.amountPaise)})`,
        orderId: orderData.gatewayOrderId,
        amountPaise: orderData.amountPaise,
        currency: orderData.currency,
        prefill: {
          name: orderData.businessName,
          email: orderData.userEmail,
        },
        notes: {
          business_name: orderData.businessName,
          purpose: "installation_fee",
        },
        onSuccess: async (checkoutResponse) => {
          const verification = await verifyRazorpayCheckoutSignatureAction({
            kind: "order",
            paymentId: checkoutResponse.razorpay_payment_id,
            orderId:
              checkoutResponse.razorpay_order_id ?? orderData.gatewayOrderId,
            signature: checkoutResponse.razorpay_signature,
          });
          if (verification.success) {
            setPlanNotice({
              variant: "success",
              title: "Installation Payment Verified",
              message:
                "Signature verified. Setup fee status updates automatically once the verified Razorpay webhook settles.",
            });
          } else {
            setPlanNotice({
              variant: "error",
              title: "Signature Verification Failed",
              message:
                verification.error ??
                "Unable to verify installation payment signature.",
            });
          }
          router.refresh();
        },
        onDismiss: () => {
          setPlanNotice({
            variant: "info",
            title: "Checkout Closed",
            message:
              "Installation fee checkout was closed before payment completed.",
          });
        },
        onError: (message) => {
          setPlanNotice({
            variant: "error",
            title: "Installation Payment Failed",
            message,
          });
        },
      });
      if (!launched.opened && launched.error) {
        setPlanNotice({
          variant: "error",
          title: "Unable to Open Checkout",
          message: launched.error,
        });
      }
      router.refresh();
    } finally {
      setIsPayingInstallation(false);
    }
  };

  const handleSubscriptionCheckout = async () => {
    setPlanNotice(null);
    setIsSubscribing(true);
    try {
      const res = await createMonthlySubscriptionAction();
      if (!res.success || !res.data) {
        setPlanNotice({
          variant: "error",
          title: "Subscription Creation Failed",
          message:
            res.error ?? "Unable to create Razorpay monthly subscription.",
        });
        return;
      }
      const subData = res.data;
      const launched = await openRazorpayStandardCheckout({
        keyId: subData.keyId,
        name: "Nexora",
        description: `Monthly Nexora Subscription (${formatInrFromPaise(subData.amountPaise)}/mo)`,
        subscriptionId: subData.subscriptionId,
        currency: subData.currency,
        prefill: {
          name: subData.businessName,
          email: subData.userEmail,
        },
        notes: {
          business_name: subData.businessName,
          purpose: "monthly_subscription",
        },
        onSuccess: async (checkoutResponse) => {
          const verification = await verifyRazorpayCheckoutSignatureAction({
            kind: "subscription",
            paymentId: checkoutResponse.razorpay_payment_id,
            subscriptionId:
              checkoutResponse.razorpay_subscription_id ??
              subData.subscriptionId,
            signature: checkoutResponse.razorpay_signature,
          });
          if (verification.success) {
            setPlanNotice({
              variant: "success",
              title: "Subscription Authorization Verified",
              message:
                "Subscription authorization verified. Active status updates automatically once the verified Razorpay webhook confirms.",
            });
          } else {
            setPlanNotice({
              variant: "error",
              title: "Signature Verification Failed",
              message:
                verification.error ??
                "Unable to verify subscription authorization signature.",
            });
          }
          router.refresh();
        },
        onDismiss: () => {
          setPlanNotice({
            variant: "info",
            title: "Checkout Closed",
            message:
              "Subscription authorization checkout was closed before completion.",
          });
        },
        onError: (message) => {
          setPlanNotice({
            variant: "error",
            title: "Subscription Authorization Failed",
            message,
          });
        },
      });
      if (!launched.opened && launched.error) {
        setPlanNotice({
          variant: "error",
          title: "Unable to Open Checkout",
          message: launched.error,
        });
      }
      router.refresh();
    } finally {
      setIsSubscribing(false);
    }
  };

  const handleConfirmCancelSubscription = async () => {
    setCancelError(null);
    setPlanNotice(null);
    setIsCancelling(true);
    try {
      const res = await cancelMonthlySubscriptionAction(true);
      if (!res.success) {
        setCancelError(
          res.error ?? "Unable to cancel monthly subscription."
        );
        return;
      }
      setIsCancelDialogOpen(false);
      setPlanNotice({
        variant: "success",
        title: "Subscription Cancellation Requested",
        message:
          res.message ??
          "Cancellation scheduled for the end of the current billing cycle.",
      });
      router.refresh();
    } finally {
      setIsCancelling(false);
    }
  };

  // Low-balance alert settings state
  const defaultThresholdInr = wallet
    ? String(Math.round(wallet.low_balance_threshold_paise / 100))
    : String(Math.round(DEFAULT_LOW_BALANCE_THRESHOLD_PAISE / 100));

  const [lowBalanceThresholdInr, setLowBalanceThresholdInr] =
    useState<string>(defaultThresholdInr);
  const [lowBalanceAlertsEnabled, setLowBalanceAlertsEnabled] =
    useState<boolean>(wallet?.low_balance_alerts_enabled ?? true);
  const [alertEmail, setAlertEmail] = useState<string>(
    wallet?.alert_email ?? ""
  );
  const [alertWhatsappNumber, setAlertWhatsappNumber] = useState<string>(
    wallet?.alert_whatsapp_number ?? ""
  );

  const [alertsState, alertsFormAction, isSavingAlerts] = useActionState(
    async (prev: ActionResult | null, formData: FormData) => {
      const res = await updateLowBalanceAlertsAction(prev, formData);
      if (res.success) {
        router.refresh();
      }
      return res;
    },
    null
  );

  // Bottom history tabs
  const [activeTab, setActiveTab] = useState<BillingHistoryTab>("recharges");

  const subscriptionPayments = useMemo(
    () =>
      data.razorpayPayments.filter(
        (payment) => payment.purpose !== "whatsapp_recharge"
      ),
    [data.razorpayPayments]
  );

  const hasVisibleAlerts =
    data.migrationPending ||
    (showWalletSection &&
      (isLiveBillingDisabled || (isLowBalance && Boolean(wallet))));

  const razorpayBlockedReason = getRazorpayBlockedReason(data.platformStatus);

  const rechargeDisabledReason = !canManage
    ? "Only business owners or admins can initiate wallet recharges."
    : data.migrationPending
      ? "Run the Phase 5 database migration first."
      : razorpayBlockedReason;

  const isRechargeSubmitDisabled =
    Boolean(rechargeDisabledReason) ||
    Boolean(clientAmountError) ||
    isCreatingOrder;

  const hasSettledInstallationPayment = data.razorpayPayments.some(
    (p) =>
      p.purpose === "installation_fee" &&
      (p.status === "paid" || p.status === "authorized")
  );
  const isSetupFeePaidOrWaived =
    data.subscription?.setup_fee_status === "paid" ||
    data.subscription?.setup_fee_status === "waived" ||
    hasSettledInstallationPayment;
  const isSubscriptionActive =
    data.subscription?.subscription_status === "active";

  const canCancelSubscription = Boolean(
    canManage &&
      !data.migrationPending &&
      data.subscription?.razorpay_subscription_id &&
      (data.subscription.subscription_status === "active" ||
        data.subscription.subscription_status === "past_due")
  );

  const isInstallationButtonDisabled =
    isSetupFeePaidOrWaived ||
    !canManage ||
    data.migrationPending ||
    !data.platformStatus.razorpayCheckoutAllowed ||
    isPayingInstallation ||
    isSubscribing;

  const isSubscribeButtonDisabled =
    isSubscriptionActive ||
    !canManage ||
    data.migrationPending ||
    !data.platformStatus.razorpayCheckoutAllowed ||
    !data.platformStatus.razorpayPlanConfigured ||
    isSubscribing ||
    isPayingInstallation;

  const setupFeePaise =
    data.subscription?.setup_fee_paise ?? DEFAULT_INSTALLATION_FEE_PAISE;
  const monthlyFeePaise =
    data.subscription?.monthly_fee_paise ?? DEFAULT_MONTHLY_SUBSCRIPTION_PAISE;

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-white sm:text-2xl">
              {showWalletSection
                ? "WhatsApp Billing & Prepaid Wallet"
                : "Nexora Pro Plan"}
            </h1>
            {showWalletSection &&
              (data.platformStatus.whatsappBillingLiveEnabled &&
              wallet?.live_billing_enabled ? (
                <Badge variant="success">Live Billing Enabled</Badge>
              ) : (
                <Badge variant="warning">Live Billing Disabled</Badge>
              ))}
            {renderRazorpayModeBadge(data.platformStatus)}
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {showWalletSection ? (
              <>
                Prepaid WhatsApp API recharge wallet, transparent per-message
                rate card, and immutable audit ledger for{" "}
                <span className="font-medium text-slate-900 dark:text-slate-200">
                  {businessName}
                </span>
                .
              </>
            ) : (
              <>
                Simple monthly plan, one-time setup, and payment history for{" "}
                <span className="font-medium text-slate-900 dark:text-slate-200">
                  {businessName}
                </span>
                .
              </>
            )}
          </p>
        </div>

        {isPlatformAdmin && (
          <Link
            href="/dashboard/admin/billing"
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 text-xs font-medium text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100 hover:text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:border-blue-400/50 dark:hover:bg-blue-500/20 dark:hover:text-blue-200"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            Platform Admin Console
          </Link>
        )}
      </div>

      {/* Explicit Status & Kill-Switch Alerts */}
      {hasVisibleAlerts && (
        <div className="space-y-3">
          {data.migrationPending && (
            <Alert
              variant="warning"
              title="Phase 5 Database Migration Pending"
            >
              Apply{" "}
              <code className="break-all rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-mono text-amber-950 dark:bg-slate-900/80 dark:text-amber-200">
                supabase/migrations/20261225120000_phase5_whatsapp_recharge_billing.sql
              </code>{" "}
              in Supabase before modifying low-balance alert settings or
              initiating recharge orders.
            </Alert>
          )}

          {showWalletSection && isLiveBillingDisabled && (
            <Alert
              variant="warning"
              title="Live WhatsApp Billing &amp; Provider Deductions Disabled"
            >
              Live WhatsApp usage billing and automated wallet deductions are
              currently disabled pending Meta Business Verification and an
              approved Solution Partner / Multi-Partner Solution (MPS)
              arrangement. Nexora does not yet hold a Meta credit line and will
              never deduct estimated usage as actual charges.
            </Alert>
          )}

          {showWalletSection && isLowBalance && wallet && (
            <Alert
              variant="error"
              title="Low Wallet Balance Alert"
            >
              Your available WhatsApp wallet balance (
              <strong className="text-rose-950 dark:text-white">
                {formatInrFromPaise(wallet.available_balance_paise)}
              </strong>
              ) is at or below your configured alert threshold (
              <strong className="text-rose-950 dark:text-white">
                {formatInrFromPaise(wallet.low_balance_threshold_paise)}
              </strong>
              ). Recharge once live payments are enabled to prevent campaign
              interruptions.
            </Alert>
          )}
        </div>
      )}

      {/* Commercial Pricing Summary Strip — Identical to Public Pricing Page */}
      <Card className="border-slate-200/90 dark:border-slate-800/80">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Receipt className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                  {NEXORA_PRO_PRICING_COPY.planName}
                </h2>
                <span className="text-sm sm:text-base font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
                  {monthlyFeePaise === 249_900
                    ? NEXORA_PRO_PRICING_COPY.monthlyPriceLabel
                    : `${formatInrFromPaise(monthlyFeePaise)}/month`}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.monthlyDescription}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data.subscription ? (
                <>
                  {subscriptionStatusBadge(
                    data.subscription.subscription_status
                  )}
                  {setupFeeBadge(
                    hasSettledInstallationPayment &&
                      data.subscription.setup_fee_status === "pending"
                      ? "paid"
                      : data.subscription.setup_fee_status
                  )}
                </>
              ) : (
                <Badge variant="default">Standard Commercial Plan</Badge>
              )}
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-amber-300/70 bg-amber-50/70 p-3.5 space-y-1 dark:border-amber-500/25 dark:bg-amber-500/[0.04]">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {setupFeePaise === 1_000_000
                  ? NEXORA_PRO_PRICING_COPY.installationTitle
                  : `One-time installation and onboarding fee: ${formatInrFromPaise(setupFeePaise)}.`}
              </p>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.installationDescription}
              </p>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-1 dark:border-blue-500/25 dark:bg-blue-500/[0.04]">
              <p className="text-xs font-semibold text-slate-900 dark:text-white">
                {NEXORA_PRO_PRICING_COPY.whatsappTitle}
              </p>
              <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {NEXORA_PRO_PRICING_COPY.whatsappDescription}
              </p>
            </div>
          </div>

          {planNotice && (
            <Alert variant={planNotice.variant} title={planNotice.title}>
              {planNotice.message}
            </Alert>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-slate-800/80 pt-3.5">
            <div className="space-y-1 max-w-xl">
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                {NEXORA_PRO_PRICING_COPY.preCheckoutDisclosure}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {!canManage
                  ? "Only business owners or admins can initiate installation or subscription payments."
                  : razorpayBlockedReason
                    ? razorpayBlockedReason
                    : !data.platformStatus.razorpayPlanConfigured
                      ? "Monthly subscription plan ID (RAZORPAY_MONTHLY_PLAN_ID) is not configured yet."
                      : "Pay one-time setup or authorize recurring monthly billing via Razorpay Standard Checkout."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                size="sm"
                variant={isSetupFeePaidOrWaived ? "secondary" : "primary"}
                disabled={isInstallationButtonDisabled}
                isLoading={isPayingInstallation}
                loadingText="Opening Checkout..."
                onClick={handleInstallationCheckout}
              >
                {data.subscription?.setup_fee_status === "paid" ||
                hasSettledInstallationPayment
                  ? "Installation Paid"
                  : data.subscription?.setup_fee_status === "waived"
                    ? "Installation Waived"
                    : "Pay Installation Fee (₹10,000)"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={isSubscriptionActive ? "secondary" : "outline"}
                disabled={isSubscribeButtonDisabled}
                isLoading={isSubscribing}
                loadingText="Opening Checkout..."
                onClick={handleSubscriptionCheckout}
              >
                {isSubscriptionActive
                  ? "Subscription Active"
                  : "Subscribe (₹2,499/mo)"}
              </Button>
              {canCancelSubscription && (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={isCancelling || isPayingInstallation || isSubscribing}
                  onClick={() => {
                    setCancelError(null);
                    setIsCancelDialogOpen(true);
                  }}
                >
                  Cancel Subscription
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={isCancelDialogOpen}
        onClose={() => {
          if (!isCancelling) setIsCancelDialogOpen(false);
        }}
        onConfirm={handleConfirmCancelSubscription}
        title="Cancel Monthly Subscription?"
        description="Your NEXORA PRO monthly subscription (₹2,499/mo) will be scheduled to cancel at the end of the current billing cycle. Your subscription status will update to cancelled automatically once the verified Razorpay webhook confirms."
        confirmLabel="Confirm Cancellation"
        variant="danger"
        isLoading={isCancelling}
        error={cancelError}
      />

      {showWalletSection ? (
        <>
          {/* KPI Cards (5 compact cards) */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Card>
          <CardContent className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Available Balance
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                <Wallet className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatInrFromPaise(availableBalancePaise)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Verified wallet credits minus actual deductions
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Estimated Pending Usage
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
                <Clock className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatInrFromPaise(
                data.estimatedPendingUsage.totalEstimatedPaise
              )}
            </p>
            <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
              {data.estimatedPendingUsage.totalUnbilledMessages} unbilled
              message(s) · Not deducted from wallet
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Estimated Remaining Balance
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
                <IndianRupee className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatInrFromPaise(data.estimatedRemainingBalancePaise)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Read-only projection (floored at ₹0.00)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Actual Billed Usage
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatInrFromPaise(wallet?.total_usage_deducted_paise ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Provider-verified webhook deductions only
            </p>
          </CardContent>
        </Card>

        <Card className="sm:col-span-2 lg:col-span-1">
          <CardContent className="p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Total Recharged
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-cyan-50 text-cyan-600 dark:bg-cyan-500/15 dark:text-cyan-400">
                <ArrowDownLeft className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>
            <p className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatInrFromPaise(wallet?.total_recharged_paise ?? 0)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Credited via verified Razorpay webhooks
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Main Two-Column Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Column: Recharge Wallet + Transparent Pricing Rate Card */}
        <div className="space-y-6 lg:col-span-7 min-w-0">
          {/* Recharge Wallet Card */}
          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CreditCard className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                    Recharge WhatsApp Wallet
                  </CardTitle>
                  <CardDescription>
                    Prepay WhatsApp conversation credits in INR (₹100 –
                    ₹1,00,000).
                  </CardDescription>
                </div>
                {renderRazorpayModeBadge(data.platformStatus)}
              </div>
            </CardHeader>

            <form action={rechargeFormAction}>
              <CardContent className="space-y-5">
                {rechargeNotice && (
                  <Alert
                    variant={rechargeNotice.variant}
                    title={rechargeNotice.title}
                  >
                    {rechargeNotice.message}
                  </Alert>
                )}

                {rechargeState?.error && (
                  <Alert variant="error" title="Unable to Create Order">
                    {rechargeState.error}
                  </Alert>
                )}

                {rechargeState?.success && rechargeState.data && (
                  <Alert variant="success" title="Recharge Order Created">
                    <div className="space-y-1.5">
                      <p>{rechargeState.message}</p>
                      <div className="mt-2 rounded-lg border border-emerald-200 bg-white/90 p-3 text-xs text-slate-700 dark:border-emerald-500/30 dark:bg-[#090F1D]/70 dark:text-slate-200 space-y-1">
                        <div>
                          Gateway Order ID:{" "}
                          <code className="font-mono text-emerald-700 dark:text-emerald-300">
                            {rechargeState.data.gatewayOrderId}
                          </code>
                        </div>
                        <div>
                          Internal Order ID:{" "}
                          <code className="font-mono text-slate-700 dark:text-slate-300">
                            {rechargeState.data.orderId}
                          </code>
                        </div>
                        <div>
                          Amount:{" "}
                          <strong className="text-slate-900 dark:text-white">
                            {formatInrFromPaise(rechargeState.data.amountPaise)}
                          </strong>{" "}
                          ({rechargeState.data.currency})
                        </div>
                      </div>
                    </div>
                  </Alert>
                )}

                {/* Preset Chips */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium tracking-wide text-slate-700 dark:text-slate-300">
                    Quick Amount Presets
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {RECHARGE_PRESETS_INR.map((preset) => {
                      const isSelected = Number(amountInrInput) === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmountInrInput(String(preset))}
                          className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                            isSelected
                              ? "border-blue-500 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/70 dark:bg-blue-500/20 dark:text-blue-200"
                              : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700/70 dark:bg-[#0B1222]/80 dark:text-slate-300 dark:hover:border-slate-500 dark:hover:text-white"
                          }`}
                        >
                          ₹{preset.toLocaleString("en-IN")}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Custom Input */}
                <Input
                  name="amountInr"
                  type="number"
                  min={minInr}
                  max={maxInr}
                  step="1"
                  required
                  label="Custom Recharge Amount (INR)"
                  value={amountInrInput}
                  onChange={(e) => setAmountInrInput(e.target.value)}
                  leftIcon={<IndianRupee className="h-4 w-4" />}
                  error={
                    rechargeState?.fieldErrors?.amountInr?.[0] ??
                    clientAmountError ??
                    undefined
                  }
                  hint="Minimum ₹100.00 · Maximum ₹1,00,000.00"
                />

                {/* Transparent Checkout Summary */}
                <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-2.5 text-xs dark:border-slate-800 dark:bg-[#090F1D]/80">
                  <div className="flex items-center justify-between text-slate-600 dark:text-slate-300">
                    <span>Wallet Credit Amount</span>
                    <span className="font-semibold text-slate-900 dark:text-white tabular-nums">
                      {formatInrFromPaise(previewCreditPaise)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span>Gateway Convenience / Tax</span>
                    <span className="tabular-nums">₹0.00</span>
                  </div>
                  <div className="border-t border-slate-200/80 dark:border-slate-800/80 pt-2.5 flex items-center justify-between text-sm font-semibold text-slate-900 dark:text-white">
                    <span>Order Total</span>
                    <span className="tabular-nums">
                      {formatInrFromPaise(previewCreditPaise)}
                    </span>
                  </div>
                  <p className="pt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    Razorpay checkout rule: wallet balance credits{" "}
                    <strong className="text-slate-800 dark:text-slate-200">only</strong> after a
                    verified server-side Razorpay webhook confirms payment
                    settlement.
                  </p>
                </div>

                {razorpayBlockedReason && (
                  <p className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-500/25 dark:bg-amber-500/10 dark:text-amber-200">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                    {razorpayBlockedReason}
                  </p>
                )}
              </CardContent>

              <CardFooter className="flex-wrap">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {razorpayBlockedReason
                    ? data.platformStatus.razorpayMode === "test"
                      ? "Configure Razorpay Test keys (rzp_test_...) to enable checkout."
                      : "Configure Razorpay keys & enable gateway to activate."
                    : rechargeDisabledReason ??
                      (data.platformStatus.razorpayMode === "test"
                        ? "Opens Razorpay Standard Checkout in Test Mode."
                        : "Creates an auditable INR recharge order via Razorpay.")}
                </span>
                <Button
                  type="submit"
                  disabled={isRechargeSubmitDisabled}
                  isLoading={isCreatingOrder}
                  loadingText="Opening Checkout..."
                >
                  Proceed to Razorpay
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>

        {/* Right Column: Configurable Low-Balance Alerts */}
        <div className="lg:col-span-5 min-w-0">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BellRing className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Low-Balance Alert Preferences
              </CardTitle>
              <CardDescription>
                Configure your threshold and notification contacts when prepaid
                credits run low.
              </CardDescription>
            </CardHeader>

            <form action={alertsFormAction}>
              <CardContent className="space-y-4">
                {!canManage && (
                  <Alert variant="info" title="View-Only Access">
                    Only workspace owners or admins can update low-balance alert
                    preferences.
                  </Alert>
                )}

                {alertsState?.error && (
                  <Alert variant="error" title="Could Not Save Alerts">
                    {alertsState.error}
                  </Alert>
                )}

                {alertsState?.success && (
                  <Alert variant="success" title="Saved">
                    {alertsState.message}
                  </Alert>
                )}

                <input
                  type="hidden"
                  name="lowBalanceAlertsEnabled"
                  value={lowBalanceAlertsEnabled ? "true" : "false"}
                />

                <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/80 p-3.5 cursor-pointer dark:border-slate-800 dark:bg-[#090F1D]/70">
                  <input
                    type="checkbox"
                    checked={lowBalanceAlertsEnabled}
                    onChange={(e) =>
                      setLowBalanceAlertsEnabled(e.target.checked)
                    }
                    disabled={!canManage || data.migrationPending}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 bg-white text-blue-600 focus:ring-blue-500/50 dark:border-slate-600 dark:bg-[#0B1222] disabled:cursor-not-allowed"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-xs font-medium text-slate-900 dark:text-slate-100">
                      Enable Low-Balance Alerts
                    </span>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      Highlight low balance warnings when available wallet
                      funds drop to or below your threshold.
                    </span>
                  </div>
                </label>

                <Input
                  name="lowBalanceThresholdInr"
                  type="number"
                  min={0}
                  max={1000000}
                  step="1"
                  required
                  label="Low-Balance Threshold (INR)"
                  value={lowBalanceThresholdInr}
                  onChange={(e) => setLowBalanceThresholdInr(e.target.value)}
                  leftIcon={<IndianRupee className="h-4 w-4" />}
                  disabled={!canManage || data.migrationPending}
                  error={
                    alertsState?.fieldErrors?.lowBalanceThresholdInr?.[0]
                  }
                  hint="Default ₹500. Range: ₹0 – ₹10,00,000."
                />

                <Input
                  name="alertEmail"
                  type="email"
                  label="Alert Email Address"
                  placeholder="billing@yourbusiness.com"
                  value={alertEmail}
                  onChange={(e) => setAlertEmail(e.target.value)}
                  disabled={!canManage || data.migrationPending}
                  error={alertsState?.fieldErrors?.alertEmail?.[0]}
                  hint="Optional email address for low-balance notifications."
                />

                <Input
                  name="alertWhatsappNumber"
                  type="tel"
                  label="Alert WhatsApp Number"
                  placeholder="+91 98765 43210"
                  value={alertWhatsappNumber}
                  onChange={(e) => setAlertWhatsappNumber(e.target.value)}
                  disabled={!canManage || data.migrationPending}
                  error={alertsState?.fieldErrors?.alertWhatsappNumber?.[0]}
                  hint="Optional WhatsApp number with country code (e.g. +91 98765 43210)."
                />
              </CardContent>

              <CardFooter className="flex-wrap">
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {wallet?.last_low_balance_alert_at
                    ? `Last alert: ${formatDateTimeInTimezone(wallet.last_low_balance_alert_at, timezone)}`
                    : "No low-balance alert triggered yet."}
                </span>
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={!canManage || data.migrationPending}
                  isLoading={isSavingAlerts}
                  loadingText="Saving..."
                >
                  Save Alert Settings
                </Button>
              </CardFooter>
            </form>
          </Card>
        </div>
      </div>

      {/* Full-Width Transparent Rate Card Breakdown */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet
                  className="h-4 w-4 text-blue-600 dark:text-blue-400"
                  aria-hidden="true"
                />
                Transparent Per-Message Rate Card
              </CardTitle>
              <CardDescription>
                Meta / provider cost, Nexora margin, and GST shown separately —
                never bundled silently.
              </CardDescription>
            </div>
            {data.pricingConfigs.some((c) => c.is_draft_rate_card) && (
              <Badge variant="warning">Draft Reference Rate Card</Badge>
            )}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {data.pricingConfigs.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<FileSpreadsheet className="h-5 w-5" />}
                title="Rate Card Unavailable"
                description="Pricing categories will appear once the Phase 5 billing migration is applied."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3.5 font-medium">Category</th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      Meta / Provider Cost
                    </th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      Nexora Margin (%)
                    </th>
                    <th className="px-4 py-3.5 font-medium text-right">
                      Applicable GST (%)
                    </th>
                    <th className="px-5 py-3.5 font-medium text-right">
                      Final Customer Charge
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                  {data.pricingConfigs.map((cfg) => {
                    const breakdown = calculateUsagePriceBreakdown({
                      providerCostPaise: cfg.provider_cost_paise,
                      serviceMarginBps: cfg.service_margin_bps,
                      gstBps: cfg.gst_bps,
                    });
                    return (
                      <tr
                        key={cfg.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-5 py-3.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-slate-900 dark:text-slate-100">
                              {formatCategoryLabel(cfg.pricing_category)}
                            </span>
                            {cfg.is_draft_rate_card ? (
                              <Badge variant="warning">
                                Draft Reference Rate Card
                              </Badge>
                            ) : (
                              <Badge variant="success">Active</Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-700 dark:text-slate-200">
                          {formatInrFromPaise(breakdown.providerCostPaise)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          <div>{formatBpsPercent(cfg.service_margin_bps)}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            +{formatInrFromPaise(breakdown.serviceMarginPaise)}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          <div>{formatBpsPercent(cfg.gst_bps)}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            +{formatInrFromPaise(breakdown.taxPaise)}
                          </div>
                        </td>
                        <td className="px-5 py-3.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {formatInrFromPaise(breakdown.finalChargePaise)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Bottom Section: Tabbed History Tables */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                Wallet Activity &amp; Audit History
              </CardTitle>
              <CardDescription>
                Verified recharge orders, Meta provider usage events, and
                append-only wallet ledger entries.
              </CardDescription>
            </div>

            {activeTab === "ledger" && (
              <Badge variant="brand">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Append-Only · Immutable Audit Trail
              </Badge>
            )}
          </div>

          <div
            role="tablist"
            aria-label="WhatsApp billing history sections"
            className="mt-4 flex flex-wrap gap-2"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "recharges"}
              onClick={() => setActiveTab("recharges")}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "recharges"
                  ? "border-blue-500 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
                  : "border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#090F1D]/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
              }`}
            >
              Recharge History ({data.rechargeOrders.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "usage"}
              onClick={() => setActiveTab("usage")}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "usage"
                  ? "border-blue-500 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
                  : "border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#090F1D]/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
              }`}
            >
              Actual Usage History ({data.usageEvents.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "ledger"}
              onClick={() => setActiveTab("ledger")}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === "ledger"
                  ? "border-blue-500 bg-blue-50 text-blue-700 shadow-xs dark:border-blue-500/60 dark:bg-blue-500/15 dark:text-blue-200"
                  : "border-slate-200 bg-slate-50/80 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-800 dark:bg-[#090F1D]/70 dark:text-slate-400 dark:hover:border-slate-700 dark:hover:text-slate-200"
              }`}
            >
              Immutable Transaction Ledger ({data.ledgerEntries.length})
            </button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {activeTab === "recharges" && (
            <div className="divide-y divide-slate-200/80 dark:divide-slate-800/80">
              {data.rechargeOrders.length === 0 ? (
                <div className="p-6">
                  <EmptyState
                    icon={<CreditCard className="h-5 w-5" />}
                    title="No Recharge Orders Yet"
                    description="Wallet top-up orders initiated via Razorpay will appear here with webhook verification and reconciliation timestamps."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                      <tr>
                        <th className="px-5 py-3.5 font-medium">Date</th>
                        <th className="px-4 py-3.5 font-medium">
                          Gateway Order ID
                        </th>
                        <th className="px-4 py-3.5 font-medium">Payment ID</th>
                        <th className="px-4 py-3.5 font-medium text-right">
                          Amount
                        </th>
                        <th className="px-4 py-3.5 font-medium">Status</th>
                        <th className="px-5 py-3.5 font-medium">
                          Verified / Reconciled
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                      {data.rechargeOrders.map((order) => (
                        <tr
                          key={order.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                        >
                          <td className="px-5 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                            {formatDateTimeInTimezone(order.created_at, timezone)}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-800 dark:text-slate-200">
                            {order.gateway_order_id}
                          </td>
                          <td className="px-4 py-3.5 font-mono text-slate-500 dark:text-slate-400">
                            {order.gateway_payment_id ?? "—"}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {formatInrFromPaise(order.wallet_credit_paise)}
                            </div>
                            {order.refunded_paise > 0 && (
                              <div className="text-[11px] text-rose-600 dark:text-rose-300">
                                Refunded:{" "}
                                {formatInrFromPaise(order.refunded_paise)}
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3.5">
                            {rechargeStatusBadge(order.status)}
                          </td>
                          <td className="px-5 py-3.5 text-slate-500 dark:text-slate-400 space-y-0.5">
                            <div>
                              {order.verified_at
                                ? `Verified: ${formatDateTimeInTimezone(order.verified_at, timezone)}`
                                : "Unverified"}
                            </div>
                            {order.reconciled_at && (
                              <div className="text-[11px] text-slate-500">
                                Reconciled:{" "}
                                {formatDateTimeInTimezone(
                                  order.reconciled_at,
                                  timezone
                                )}
                              </div>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {data.razorpayPayments.length > 0 && (
                <div className="p-4 sm:p-5 space-y-3 bg-slate-50/60 dark:bg-[#090F1D]/40">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold tracking-wide text-slate-800 dark:text-slate-200">
                      All Razorpay Payment Attempts ({data.razorpayPayments.length})
                    </h3>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Includes Installation Fee, Monthly Subscription, and WhatsApp Recharges
                    </span>
                  </div>
                  <RazorpayPaymentsTable
                    payments={data.razorpayPayments}
                    timezone={timezone}
                    bordered
                  />
                </div>
              )}
            </div>
          )}

          {activeTab === "usage" &&
            (data.usageEvents.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<FileSpreadsheet className="h-5 w-5" />}
                  title="No Provider Usage Recorded Yet"
                  description="Nexora never invents usage or deducts unbilled estimates from your wallet. Actual Meta-billed message charges appear here only after verified provider webhook events."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5 font-medium">Date</th>
                      <th className="px-4 py-3.5 font-medium">Category</th>
                      <th className="px-4 py-3.5 font-medium">Message ID</th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        Meta Cost
                      </th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        Nexora Margin
                      </th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        GST / Tax
                      </th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        Final Charge
                      </th>
                      <th className="px-4 py-3.5 font-medium">Billable</th>
                      <th className="px-5 py-3.5 font-medium">Source</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                    {data.usageEvents.map((event) => (
                      <tr
                        key={event.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {formatDateTimeInTimezone(
                            event.occurred_at,
                            timezone
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge variant="default">
                            {formatCategoryLabel(event.pricing_category)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-600 dark:text-slate-300 max-w-[180px] truncate">
                          {event.provider_message_id}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatInrFromPaise(event.provider_cost_paise)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatInrFromPaise(event.service_margin_paise)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-300">
                          {formatInrFromPaise(event.tax_paise)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {formatInrFromPaise(event.final_charge_paise)}
                        </td>
                        <td className="px-4 py-3.5">
                          {event.billable ? (
                            <Badge variant="success">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              Billable
                            </Badge>
                          ) : (
                            <Badge variant="default">
                              <XCircle className="h-3 w-3" aria-hidden="true" />
                              Non-Billable
                            </Badge>
                          )}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {event.source}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}

          {activeTab === "ledger" &&
            (data.ledgerEntries.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<ShieldCheck className="h-5 w-5" />}
                  badge={
                    <Badge variant="brand">
                      Append-Only · Immutable Audit Trail
                    </Badge>
                  }
                  title="Immutable Ledger Is Empty"
                  description="Every confirmed recharge top-up, verified usage deduction, refund, and admin adjustment is permanently recorded here in chronological order."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[920px] text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50/90 text-[11px] uppercase tracking-wider text-slate-500 dark:border-slate-800/80 dark:bg-[#090F1D]/70 dark:text-slate-400">
                    <tr>
                      <th className="px-5 py-3.5 font-medium">Date</th>
                      <th className="px-4 py-3.5 font-medium">Type</th>
                      <th className="px-4 py-3.5 font-medium">Direction</th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        Amount
                      </th>
                      <th className="px-4 py-3.5 font-medium">
                        Cost Breakdown
                      </th>
                      <th className="px-4 py-3.5 font-medium text-right">
                        Balance After
                      </th>
                      <th className="px-4 py-3.5 font-medium">Description</th>
                      <th className="px-5 py-3.5 font-medium">
                        Idempotency Key
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800/70">
                    {data.ledgerEntries.map((entry) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors"
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {formatDateTimeInTimezone(entry.created_at, timezone)}
                        </td>
                        <td className="px-4 py-3.5">
                          {ledgerEntryTypeBadge(entry.entry_type)}
                        </td>
                        <td className="px-4 py-3.5">
                          {entry.direction === "credit" ? (
                            <Badge variant="success">Credit (+)</Badge>
                          ) : (
                            <Badge variant="danger">Debit (-)</Badge>
                          )}
                        </td>
                        <td
                          className={`px-4 py-3.5 text-right font-mono font-semibold ${
                            entry.direction === "credit"
                              ? "text-emerald-600 dark:text-emerald-300"
                              : "text-rose-600 dark:text-rose-300"
                          }`}
                        >
                          {entry.direction === "credit" ? "+" : "-"}
                          {formatInrFromPaise(entry.amount_paise)}
                        </td>
                        <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          Meta {formatInrFromPaise(entry.provider_cost_paise)} ·
                          Margin{" "}
                          {formatInrFromPaise(entry.service_margin_paise)} · GST{" "}
                          {formatInrFromPaise(entry.tax_paise)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-semibold text-slate-900 dark:text-white">
                          {formatInrFromPaise(entry.balance_after_paise)}
                        </td>
                        <td className="px-4 py-3.5 text-slate-600 dark:text-slate-300 max-w-[220px]">
                          {entry.description || "—"}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 max-w-[180px] truncate">
                          {entry.idempotency_key}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
        </CardContent>
      </Card>
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History
                className="h-4 w-4 text-blue-600 dark:text-blue-400"
                aria-hidden="true"
              />
              Subscription &amp; Setup Payment History
            </CardTitle>
            <CardDescription>
              One-time setup and monthly Nexora Pro subscription payments
              processed via Razorpay.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {subscriptionPayments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<Receipt className="h-5 w-5" />}
                  title="No Payments Yet"
                  description="No setup or subscription payments recorded yet."
                />
              </div>
            ) : (
              <RazorpayPaymentsTable
                payments={subscriptionPayments}
                timezone={timezone}
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

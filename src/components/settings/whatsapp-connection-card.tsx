"use client";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  ExternalLink,
  ListChecks,
  MessageSquare,
  PauseCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unplug,
  XCircle,
} from "lucide-react";
import {
  completeEmbeddedSignupAction,
  disconnectWhatsAppConnectionAction,
  selectWhatsAppAccountAction,
} from "@/lib/actions/whatsapp";
import { formatDateTimeInTimezone } from "@/lib/format";
import type {
  BusinessMemberRole,
  WhatsAppConnectionStatus,
} from "@/types/database";
import type {
  ActionResult,
  WhatsAppConnectionSummary,
  WhatsAppDiscoveredWaba,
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
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";

interface MetaFbLoginResponse {
  status?: string;
  authResponse?: {
    code?: string;
    accessToken?: string;
  };
}

interface MetaFbSdk {
  init: (config: {
    appId: string;
    autoLogAppEvents?: boolean;
    xfbml?: boolean;
    version: string;
  }) => void;
  login: (
    callback: (response: MetaFbLoginResponse) => void,
    options: Record<string, unknown>
  ) => void;
}

declare global {
  interface Window {
    FB?: MetaFbSdk;
    fbAsyncInit?: () => void;
  }
}

export interface WhatsAppQueryFeedback {
  waConnected?: boolean;
  waStatus?: string;
  waError?: string;
}

export interface WhatsAppConnectionCardProps {
  businessName: string;
  role: BusinessMemberRole;
  connection: WhatsAppConnectionSummary;
  migrationPending: boolean;
  timezone?: string;
  compact?: boolean;
  queryFeedback?: WhatsAppQueryFeedback;
  onConnectionChange?: (updated: WhatsAppConnectionSummary) => void;
}

const META_SDK_SCRIPT_ID = "nexora-meta-fb-sdk";
const META_SDK_VERSION = "v21.0";
const META_ALLOWED_ORIGINS = new Set([
  "https://www.facebook.com",
  "https://web.facebook.com",
]);

function connectionStatusBadge(status: WhatsAppConnectionStatus) {
  switch (status) {
    case "connected":
      return (
        <Badge variant="success">
          <CheckCircle2 className="h-3 w-3" />
          Connected
        </Badge>
      );
    case "pending_selection":
      return (
        <Badge variant="warning">
          <ListChecks className="h-3 w-3" />
          Select Account &amp; Number
        </Badge>
      );
    case "error":
      return (
        <Badge variant="danger">
          <XCircle className="h-3 w-3" />
          Connection Error
        </Badge>
      );
    default:
      return (
        <Badge variant="default">
          <Unplug className="h-3 w-3" />
          Disconnected
        </Badge>
      );
  }
}

function qualityBadgeVariant(
  quality: string | null
): "success" | "warning" | "danger" | "default" {
  const normalized = (quality ?? "").toUpperCase();
  if (normalized === "GREEN") return "success";
  if (normalized === "YELLOW") return "warning";
  if (normalized === "RED") return "danger";
  return "default";
}

function loadMetaFacebookSdk(appId: string): Promise<MetaFbSdk> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Meta Embedded Signup is only available in the browser.")
    );
  }

  if (window.FB) {
    window.FB.init({
      appId,
      autoLogAppEvents: false,
      xfbml: false,
      version: META_SDK_VERSION,
    });
    return Promise.resolve(window.FB);
  }

  return new Promise<MetaFbSdk>((resolve, reject) => {
    let settled = false;
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error("Timed out loading Meta Facebook SDK."));
    }, 10_000);

    window.fbAsyncInit = () => {
      if (settled) return;
      if (!window.FB) {
        settled = true;
        window.clearTimeout(timeoutId);
        reject(new Error("Meta Facebook SDK initialized without FB global."));
        return;
      }
      window.FB.init({
        appId,
        autoLogAppEvents: false,
        xfbml: false,
        version: META_SDK_VERSION,
      });
      settled = true;
      window.clearTimeout(timeoutId);
      resolve(window.FB);
    };

    const existingScript = document.getElementById(META_SDK_SCRIPT_ID);
    if (existingScript) {
      existingScript.addEventListener(
        "error",
        () => {
          if (settled) return;
          settled = true;
          window.clearTimeout(timeoutId);
          reject(new Error("Failed to load Meta Facebook SDK script."));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.id = META_SDK_SCRIPT_ID;
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      reject(new Error("Blocked or failed to load Meta Facebook SDK script."));
    };
    document.body.appendChild(script);
  });
}

function parseEmbeddedSignupMessage(
  rawData: unknown
): {
  wabaId?: string;
  phoneNumberId?: string;
  metaBusinessId?: string;
  event?: string;
} | null {
  let payload: unknown = rawData;
  if (typeof rawData === "string") {
    try {
      payload = JSON.parse(rawData);
    } catch {
      return null;
    }
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return null;
  }

  const record = payload as Record<string, unknown>;
  if (record.type !== "WA_EMBEDDED_SIGNUP") {
    return null;
  }

  const data =
    record.data && typeof record.data === "object" && !Array.isArray(record.data)
      ? (record.data as Record<string, unknown>)
      : {};

  return {
    event: typeof record.event === "string" ? record.event : undefined,
    wabaId: typeof data.waba_id === "string" ? data.waba_id : undefined,
    phoneNumberId:
      typeof data.phone_number_id === "string"
        ? data.phone_number_id
        : undefined,
    metaBusinessId:
      typeof data.business_id === "string" ? data.business_id : undefined,
  };
}

function getInitialSelection(
  connection: WhatsAppConnectionSummary
): { wabaId: string; phoneNumberId: string } {
  const accounts = connection.availableAccounts;
  if (accounts.length === 0) {
    return { wabaId: "", phoneNumberId: "" };
  }

  const matchedWaba =
    accounts.find((a) => a.wabaId === connection.wabaId) ?? accounts[0];
  const matchedPhone =
    matchedWaba.phoneNumbers.find(
      (p) => p.phoneNumberId === connection.phoneNumberId
    ) ?? matchedWaba.phoneNumbers[0];

  return {
    wabaId: matchedWaba.wabaId,
    phoneNumberId: matchedPhone?.phoneNumberId ?? "",
  };
}

export function WhatsAppConnectionCard({
  businessName,
  role,
  connection,
  migrationPending,
  timezone = "UTC",
  compact = false,
  queryFeedback,
  onConnectionChange,
}: WhatsAppConnectionCardProps) {
  const router = useRouter();
  const canEdit = role === "owner" || role === "admin";

  const [overrideConnection, setOverrideConnection] =
    useState<WhatsAppConnectionSummary | null>(null);

  const activeConnection = useMemo(() => {
    if (
      overrideConnection &&
      overrideConnection.businessId === connection.businessId
    ) {
      return overrideConnection;
    }
    return connection;
  }, [overrideConnection, connection]);

  const initialSelection = getInitialSelection(activeConnection);
  const [selectedWabaId, setSelectedWabaId] = useState<string>(
    initialSelection.wabaId
  );
  const [selectedPhoneId, setSelectedPhoneId] = useState<string>(
    initialSelection.phoneNumberId
  );
  const [templateName, setTemplateName] = useState<string>(
    activeConnection.templateName
  );
  const [templateLanguage, setTemplateLanguage] = useState<string>(
    activeConnection.templateLanguage
  );
  const [showPickerWhenConnected, setShowPickerWhenConnected] = useState(false);

  const [actionFeedback, setActionFeedback] =
    useState<ActionResult<WhatsAppConnectionSummary> | null>(null);
  const [isLaunchingConnect, setIsLaunchingConnect] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [disconnectError, setDisconnectError] = useState<string | null>(null);

  const [isSelectingAccount, startSelectAccount] = useTransition();
  const [isDisconnecting, startDisconnect] = useTransition();
  const [isCompletingSignup, startCompleteSignup] = useTransition();

  const capturedSignupHintRef = useRef<{
    wabaId?: string;
    phoneNumberId?: string;
    metaBusinessId?: string;
  }>({});

  const publicMetaAppId = (process.env.NEXT_PUBLIC_META_APP_ID ?? "").trim();
  const publicEmbeddedConfigId = (
    process.env.NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID ?? ""
  ).trim();

  const canUseEmbeddedSignup =
    activeConnection.embeddedSignupConfigured &&
    Boolean(publicMetaAppId) &&
    Boolean(publicEmbeddedConfigId);

  const connectBlockedReason = !canEdit
    ? "Only business owners or admins can connect or manage WhatsApp."
    : activeConnection.integrationPaused
      ? "WhatsApp integration is currently paused. Live Meta OAuth and sending are disabled."
      : migrationPending
        ? "Apply the multi-tenant WhatsApp database migration before connecting."
        : !activeConnection.oauthConfigured
          ? "Meta OAuth app credentials are not configured on the server."
          : null;

  const applyUpdatedConnection = useCallback(
    (updated: WhatsAppConnectionSummary) => {
      setOverrideConnection(updated);
      const next = getInitialSelection(updated);
      setSelectedWabaId(next.wabaId);
      setSelectedPhoneId(next.phoneNumberId);
      setTemplateName(updated.templateName);
      setTemplateLanguage(updated.templateLanguage);
      setShowPickerWhenConnected(false);
      onConnectionChange?.(updated);
      router.refresh();
    },
    [onConnectionChange, router]
  );

  const redirectToOAuthStart = useCallback(() => {
    const oauthStartUrl = new URL(
      "/api/whatsapp/oauth/start",
      window.location.origin
    ).toString();
    window.location.assign(oauthStartUrl);
  }, []);

  const handleConnectClick = async () => {
    if (connectBlockedReason) return;
    setActionFeedback(null);

    if (!canUseEmbeddedSignup) {
      redirectToOAuthStart();
      return;
    }

    setIsLaunchingConnect(true);
    capturedSignupHintRef.current = {};

    const handleMessage = (event: MessageEvent) => {
      if (!META_ALLOWED_ORIGINS.has(event.origin)) return;
      const parsed = parseEmbeddedSignupMessage(event.data);
      if (!parsed) return;
      if (parsed.wabaId || parsed.phoneNumberId || parsed.metaBusinessId) {
        capturedSignupHintRef.current = {
          wabaId: parsed.wabaId ?? capturedSignupHintRef.current.wabaId,
          phoneNumberId:
            parsed.phoneNumberId ??
            capturedSignupHintRef.current.phoneNumberId,
          metaBusinessId:
            parsed.metaBusinessId ??
            capturedSignupHintRef.current.metaBusinessId,
        };
      }
    };

    window.addEventListener("message", handleMessage);

    try {
      const fb = await loadMetaFacebookSdk(publicMetaAppId);
      fb.login(
        (response) => {
          window.removeEventListener("message", handleMessage);
          setIsLaunchingConnect(false);

          const code = response.authResponse?.code?.trim();
          if (!code) {
            setActionFeedback({
              success: false,
              error:
                "Meta Embedded Signup was cancelled before completing authorization.",
            });
            return;
          }

          const hints = capturedSignupHintRef.current;
          startCompleteSignup(async () => {
            const res = await completeEmbeddedSignupAction({
              code,
              wabaId: hints.wabaId,
              phoneNumberId: hints.phoneNumberId,
              metaBusinessId: hints.metaBusinessId,
            });
            setActionFeedback(res);
            if (res.success && res.data) {
              applyUpdatedConnection(res.data);
            }
          });
        },
        {
          config_id: publicEmbeddedConfigId,
          response_type: "code",
          override_default_response_type: true,
          extras: {
            setup: {},
            featureType: "",
            sessionInfoVersion: "3",
          },
        }
      );
    } catch {
      window.removeEventListener("message", handleMessage);
      setIsLaunchingConnect(false);
      redirectToOAuthStart();
    }
  };

  const selectedWaba: WhatsAppDiscoveredWaba | undefined = useMemo(() => {
    const accounts = activeConnection.availableAccounts;
    return (
      accounts.find((a) => a.wabaId === selectedWabaId) ?? accounts[0]
    );
  }, [activeConnection.availableAccounts, selectedWabaId]);

  const availablePhones = useMemo(
    () => selectedWaba?.phoneNumbers ?? [],
    [selectedWaba]
  );

  const effectivePhoneId = useMemo(() => {
    if (availablePhones.some((p) => p.phoneNumberId === selectedPhoneId)) {
      return selectedPhoneId;
    }
    return availablePhones[0]?.phoneNumberId ?? "";
  }, [availablePhones, selectedPhoneId]);

  const handleWabaChange = (nextWabaId: string) => {
    setSelectedWabaId(nextWabaId);
    const nextWaba = activeConnection.availableAccounts.find(
      (a) => a.wabaId === nextWabaId
    );
    setSelectedPhoneId(nextWaba?.phoneNumbers[0]?.phoneNumberId ?? "");
  };

  const handleSelectAccountSubmit = () => {
    if (!canEdit || !selectedWaba || !effectivePhoneId) return;
    setActionFeedback(null);
    startSelectAccount(async () => {
      const res = await selectWhatsAppAccountAction({
        wabaId: selectedWaba.wabaId,
        phoneNumberId: effectivePhoneId,
        templateName: templateName.trim() || undefined,
        templateLanguage: templateLanguage.trim() || undefined,
      });
      setActionFeedback(res);
      if (res.success && res.data) {
        applyUpdatedConnection(res.data);
      }
    });
  };

  const handleDisconnectConfirm = () => {
    if (!canEdit) return;
    setDisconnectError(null);
    setActionFeedback(null);
    startDisconnect(async () => {
      const res = await disconnectWhatsAppConnectionAction();
      if (!res.success) {
        setDisconnectError(res.error ?? "Unable to disconnect WhatsApp.");
        return;
      }
      setDisconnectOpen(false);
      setActionFeedback(res);
      if (res.data) {
        applyUpdatedConnection(res.data);
      } else {
        router.refresh();
      }
    });
  };

  const showPicker =
    activeConnection.availableAccounts.length > 0 &&
    (activeConnection.status === "pending_selection" ||
      showPickerWhenConnected);

  const isConnected = activeConnection.status === "connected";
  const connectPending = isLaunchingConnect || isCompletingSignup;

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/25 dark:bg-emerald-500/15 dark:text-emerald-400">
            <MessageSquare className="h-5 w-5" />
          </span>
          <div>
            <CardTitle>Automatic WhatsApp Sending</CardTitle>
            <CardDescription>
              Connect{" "}
              <strong className="text-slate-900 dark:text-slate-200">
                {businessName}
              </strong>
              &apos;s own Meta Business Portfolio, WhatsApp Business Account
              (WABA), and phone number for automatic customer pickup alerts &amp;
              promos.
            </CardDescription>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connectionStatusBadge(activeConnection.status)}
          {activeConnection.integrationPaused && (
            <Badge variant="warning">
              <PauseCircle className="h-3 w-3" />
              Integration Paused
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {queryFeedback?.waError && (
          <Alert variant="error" title="WhatsApp connection error">
            {queryFeedback.waError}
          </Alert>
        )}

        {queryFeedback?.waConnected && (
          <Alert variant="success" title="WhatsApp Business connected">
            Your Meta WhatsApp Business Account is now connected for{" "}
            <strong>{businessName}</strong>.
          </Alert>
        )}

        {queryFeedback?.waStatus === "pending_selection" &&
          activeConnection.status === "pending_selection" && (
            <Alert variant="info" title="Choose your WhatsApp Business number">
              Meta authorization succeeded. Select your WhatsApp Business
              Account (WABA) and phone number below to complete setup.
            </Alert>
          )}

        {actionFeedback?.error && (
          <Alert variant="error" title="WhatsApp connection update failed">
            {actionFeedback.error}
          </Alert>
        )}

        {actionFeedback?.success && actionFeedback.message && (
          <Alert variant="success" title="WhatsApp connection updated">
            {actionFeedback.message}
          </Alert>
        )}

        {activeConnection.status === "error" && activeConnection.lastError && (
          <Alert variant="error" title="Last connection error">
            {activeConnection.lastError}
          </Alert>
        )}

        {activeConnection.integrationPaused && (
          <Alert variant="warning" title="WhatsApp integration is paused">
            Live Meta OAuth connections, Embedded Signup, and automatic WhatsApp
            deliveries are currently paused. Existing connection state and
            customer alert channel preferences remain safely preserved.
          </Alert>
        )}

        {!canEdit && (
          <Alert variant="warning" title="Owner or admin role required">
            Your workspace role is{" "}
            <strong className="capitalize">{role}</strong>. Only business
            owners or admins can connect, switch, or disconnect WhatsApp for{" "}
            <strong>{businessName}</strong>.
          </Alert>
        )}

        {!activeConnection.integrationPaused &&
          !activeConnection.oauthConfigured && (
            <Alert
              variant="info"
              title="Meta OAuth app credentials not configured"
            >
              Configure{" "}
              <code className="rounded bg-blue-100 px-1 py-0.5 font-mono text-[11px] text-blue-950 dark:bg-slate-900 dark:text-blue-200">
                NEXT_PUBLIC_META_APP_ID
              </code>
              ,{" "}
              <code className="rounded bg-blue-100 px-1 py-0.5 font-mono text-[11px] text-blue-950 dark:bg-slate-900 dark:text-blue-200">
                META_APP_SECRET
              </code>
              , and{" "}
              <code className="rounded bg-blue-100 px-1 py-0.5 font-mono text-[11px] text-blue-950 dark:bg-slate-900 dark:text-blue-200">
                WHATSAPP_TOKEN_ENCRYPTION_KEY
              </code>{" "}
              on the server to enable Meta WhatsApp sign-in.
            </Alert>
          )}

        {/* Connected WABA & Phone Details */}
        {isConnected && (
          <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-4 space-y-3 dark:border-slate-800 dark:bg-[#0A1120]/90">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>Active Business WhatsApp Channel</span>
              </div>
              {activeConnection.qualityRating && (
                <Badge
                  variant={qualityBadgeVariant(activeConnection.qualityRating)}
                >
                  Quality: {activeConnection.qualityRating}
                </Badge>
              )}
            </div>

            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Meta Business Portfolio
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                  {activeConnection.metaBusinessName ||
                    "Meta Business Portfolio"}
                </dd>
                <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  ID: {activeConnection.metaBusinessId ?? "—"}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  WhatsApp Business Account
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                  {activeConnection.wabaName || "WhatsApp Business Account"}
                </dd>
                <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  ID: {activeConnection.wabaId ?? "—"}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Display Phone Number
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                  {activeConnection.displayPhoneNumber ?? "—"}
                </dd>
                <dd className="font-mono text-[11px] text-slate-500 dark:text-slate-400 break-all">
                  Phone ID: {activeConnection.phoneNumberId ?? "—"}
                </dd>
              </div>

              <div className="min-w-0">
                <dt className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  Verified Business Name
                </dt>
                <dd className="mt-0.5 text-sm font-medium text-slate-900 dark:text-slate-100 break-words">
                  {activeConnection.verifiedName || "—"}
                </dd>
                <dd className="text-[11px] text-slate-500 dark:text-slate-400">
                  Connected:{" "}
                  {formatDateTimeInTimezone(
                    activeConnection.connectedAt,
                    timezone
                  )}
                </dd>
              </div>
            </dl>

            {!compact && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-200/80 dark:border-slate-800/80 pt-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Template:{" "}
                  <code className="font-mono text-slate-800 dark:text-slate-200">
                    {activeConnection.templateName}
                  </code>
                </span>
                <span>
                  Language:{" "}
                  <code className="font-mono text-slate-800 dark:text-slate-200">
                    {activeConnection.templateLanguage}
                  </code>
                </span>
                {activeConnection.connectionMethod && (
                  <span className="capitalize">
                    Method:{" "}
                    {activeConnection.connectionMethod.replace("_", " ")}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {/* WABA & Phone Number Picker */}
        {showPicker && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-4 dark:border-blue-500/30 dark:bg-[#091326]/95">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                  {activeConnection.status === "pending_selection"
                    ? "Select WhatsApp Business Account & Phone Number"
                    : "Switch Authorized Account or Phone Number"}
                </h4>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                  Choose which authorized WABA and phone number{" "}
                  <strong className="text-slate-900 dark:text-slate-200">
                    {businessName}
                  </strong>{" "}
                  should use for customer pickup alerts &amp; promos.
                </p>
              </div>
              {isConnected && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPickerWhenConnected(false)}
                >
                  Cancel
                </Button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="WhatsApp Business Account (WABA)"
                name="selectedWabaId"
                value={selectedWaba?.wabaId ?? ""}
                onChange={(e) => handleWabaChange(e.target.value)}
                disabled={!canEdit || isSelectingAccount}
                options={activeConnection.availableAccounts.map((waba) => {
                  const portfolioInfo = waba.metaBusinessName
                    ? ` · ${waba.metaBusinessName}`
                    : waba.metaBusinessId
                      ? ` · Portfolio ${waba.metaBusinessId}`
                      : "";
                  return {
                    value: waba.wabaId,
                    label: `${waba.wabaName} (${waba.wabaId})${portfolioInfo}`,
                  };
                })}
              />

              <Select
                label="WhatsApp Phone Number"
                name="selectedPhoneNumberId"
                value={effectivePhoneId}
                onChange={(e) => setSelectedPhoneId(e.target.value)}
                disabled={
                  !canEdit || isSelectingAccount || availablePhones.length === 0
                }
                options={availablePhones.map((phone) => ({
                  value: phone.phoneNumberId,
                  label: phone.verifiedName
                    ? `${phone.displayPhoneNumber} — ${phone.verifiedName}`
                    : `${phone.displayPhoneNumber} (${phone.phoneNumberId})`,
                }))}
              />
            </div>

            {!compact && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Approved Meta Template Name (optional)"
                  name="templateName"
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  disabled={!canEdit || isSelectingAccount}
                  placeholder="nexora_wash_ready_alert"
                  leftIcon={<Building2 className="h-4 w-4" />}
                  hint="Defaults to the workspace's approved customer alert template."
                />
                <Input
                  label="Template Language Code (optional)"
                  name="templateLanguage"
                  value={templateLanguage}
                  onChange={(e) => setTemplateLanguage(e.target.value)}
                  disabled={!canEdit || isSelectingAccount}
                  placeholder="en_US"
                  leftIcon={<Phone className="h-4 w-4" />}
                  hint="e.g. en_US or en."
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                type="button"
                variant="primary"
                onClick={handleSelectAccountSubmit}
                disabled={!canEdit || !selectedWaba || !effectivePhoneId}
                isLoading={isSelectingAccount}
                loadingText="Connecting number..."
              >
                <CheckCircle2 className="h-4 w-4" />
                Connect Selected Number
              </Button>
            </div>
          </div>
        )}

        {/* Primary Connect / Reconnect / Disconnect Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant={isConnected ? "secondary" : "primary"}
            onClick={handleConnectClick}
            disabled={Boolean(connectBlockedReason) || connectPending}
            isLoading={connectPending}
            loadingText="Connecting Meta..."
            title={
              connectBlockedReason ??
              (canUseEmbeddedSignup
                ? "Launch Meta Embedded Signup for WhatsApp Business"
                : "Connect via Meta OAuth")
            }
          >
            {isConnected ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
            {isConnected ? "Reconnect WhatsApp" : "Connect WhatsApp"}
          </Button>

          {isConnected &&
            activeConnection.availableAccounts.length > 0 &&
            !showPicker && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowPickerWhenConnected(true)}
                disabled={!canEdit}
              >
                <ListChecks className="h-4 w-4" />
                Change Account / Number
              </Button>
            )}

          {(isConnected ||
            activeConnection.status === "pending_selection" ||
            activeConnection.hasStoredToken) && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setDisconnectError(null);
                setDisconnectOpen(true);
              }}
              disabled={!canEdit || isDisconnecting}
              className="border-rose-300 text-rose-700 hover:border-rose-400 hover:bg-rose-50 hover:text-rose-800 dark:border-rose-500/35 dark:text-rose-300 dark:hover:border-rose-400/60 dark:hover:bg-rose-500/10 dark:hover:text-rose-200"
            >
              <Unplug className="h-4 w-4" />
              Disconnect
            </Button>
          )}

          {canUseEmbeddedSignup &&
            !connectBlockedReason &&
            !isConnected && (
              <a
                href="/api/whatsapp/oauth/start"
                className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-800 dark:bg-transparent dark:text-slate-300 dark:hover:border-slate-700 dark:hover:text-white transition-colors"
              >
                Use OAuth Redirect
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
        </div>

        {connectBlockedReason && (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {connectBlockedReason}
          </p>
        )}
      </CardContent>

      <CardFooter className="flex-wrap gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Per-business encrypted token storage · Zero cross-tenant sharing
        </span>

        {compact && (
          <Link
            href="/dashboard/settings/whatsapp"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
          >
            <span>Channel Settings &amp; Diagnostics</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        )}
      </CardFooter>

      <ConfirmDialog
        open={disconnectOpen}
        onClose={() => {
          if (!isDisconnecting) setDisconnectOpen(false);
        }}
        onConfirm={handleDisconnectConfirm}
        title="Disconnect WhatsApp Business?"
        description={`Disconnecting removes ${businessName}'s encrypted Meta WhatsApp token and pauses automatic WhatsApp alerts & promos. Free ₹0 1-tap pickup alerts remain available.`}
        confirmLabel="Disconnect WhatsApp"
        variant="danger"
        isLoading={isDisconnecting}
        error={disconnectError}
      />
    </Card>
  );
}

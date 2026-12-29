import "server-only";

import { normalizeCustomerAlertPhone } from "@/lib/notifications/post-wash";
import { normalizeWhatsAppPhone } from "@/lib/validation";
import {
  getMetaOAuthAppConfig,
  isWhatsAppIntegrationPaused,
  WHATSAPP_PAUSED_MESSAGE,
} from "./oauth";
import {
  buildWhatsAppTemplateParameters,
  isRetryableMetaFailure,
} from "./report-format";
import type {
  DailyWhatsAppReportData,
  WhatsAppConnectionTestData,
} from "@/types/nexora";

export interface WhatsAppConnectionCredentials {
  businessId: string;
  wabaId: string;
  phoneNumberId: string;
  accessToken: string;
  templateName: string;
  templateLanguage: string;
  apiVersion?: string;
}

export interface WhatsAppProviderConfig {
  configured: boolean;
  paused: boolean;
  missingVars: string[];
  templateName: string;
  templateLanguage: string;
  apiVersion: string;
}

export interface WhatsAppSendResult {
  ok: boolean;
  messageId?: string;
  errorCode?: string;
  errorMessage?: string;
  retryable: boolean;
  attempts: number;
}

/**
 * Returns non-secret platform defaults & Meta OAuth app readiness.
 * Never exposes or falls back to any shared tenant access token or phone ID.
 */
export function getWhatsAppProviderConfig(): WhatsAppProviderConfig {
  const oauthCfg = getMetaOAuthAppConfig();
  const paused = isWhatsAppIntegrationPaused();
  const templateName =
    (process.env.WHATSAPP_TEMPLATE_NAME ?? "").trim() ||
    "nexora_daily_business_report";
  const templateLanguage =
    (process.env.WHATSAPP_TEMPLATE_LANGUAGE ?? "").trim() || "en_US";

  const missingVars = [...oauthCfg.missingVars];
  if (!oauthCfg.encryptionConfigured) {
    missingVars.push("WHATSAPP_TOKEN_ENCRYPTION_KEY");
  }

  return {
    configured: oauthCfg.configured && oauthCfg.encryptionConfigured,
    paused,
    missingVars,
    templateName,
    templateLanguage,
    apiVersion: oauthCfg.apiVersion,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function toMetaRecipientDigits(rawPhone: string): string | null {
  const e164 = normalizeWhatsAppPhone(rawPhone);
  if (!e164) return null;
  return e164.slice(1);
}

export async function testWhatsAppCloudConnection(
  credentials: WhatsAppConnectionCredentials | null
): Promise<{
  success: boolean;
  message?: string;
  error?: string;
  data: WhatsAppConnectionTestData;
}> {
  const defaults = getWhatsAppProviderConfig();
  const effectiveTemplateName =
    credentials?.templateName || defaults.templateName;

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
      data: {
        configured: false,
        paused: true,
        wabaId: credentials?.wabaId,
        phoneNumberId: credentials?.phoneNumberId,
        templateName: effectiveTemplateName,
      },
    };
  }

  if (
    !credentials ||
    !credentials.accessToken.trim() ||
    !credentials.phoneNumberId.trim() ||
    !credentials.wabaId.trim()
  ) {
    return {
      success: false,
      error:
        "This business has not connected a WhatsApp Business Account yet. Connect via Meta Embedded Signup or OAuth first.",
      data: {
        configured: false,
        paused: false,
        templateName: effectiveTemplateName,
      },
    };
  }

  const apiVersion =
    credentials.apiVersion?.trim() || defaults.apiVersion || "v21.0";
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(
    apiVersion
  )}/${encodeURIComponent(
    credentials.phoneNumberId
  )}?fields=display_phone_number,verified_name,quality_rating,health_status`;

  try {
    const response = await fetch(endpoint, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${credentials.accessToken}`,
      },
      cache: "no-store",
    });

    const json = (await response.json().catch(() => ({}))) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      health_status?: {
        can_send_message?: string;
        entities?: Array<{
          entity_type?: string;
          can_send_message?: string;
          errors?: Array<{
            error_code?: number;
            error_description?: string;
          }>;
        }>;
      };
      error?: { code?: number; message?: string };
    };

    if (!response.ok) {
      return {
        success: false,
        error:
          json.error?.message ||
          `Meta Graph API rejected connection check (HTTP ${response.status}).`,
        data: {
          configured: true,
          paused: false,
          wabaId: credentials.wabaId,
          phoneNumberId: credentials.phoneNumberId,
          templateName: effectiveTemplateName,
        },
      };
    }

    if (json.health_status?.can_send_message === "BLOCKED") {
      const blockingReasons = (json.health_status.entities ?? [])
        .filter((e) => e.can_send_message === "BLOCKED")
        .flatMap((e) =>
          (e.errors ?? []).map((err) =>
            err.error_code
              ? `[#${err.error_code}] ${err.error_description ?? "Blocked"}`
              : (err.error_description ?? "Blocked")
          )
        );

      return {
        success: false,
        error: `Token works for ${json.display_phone_number ?? credentials.phoneNumberId}, but Meta has BLOCKED outbound messaging on this account: ${
          blockingReasons.join(" | ") || "Business account locked / incomplete."
        }`,
        data: {
          configured: true,
          paused: false,
          wabaId: credentials.wabaId,
          phoneNumberId: credentials.phoneNumberId,
          displayPhoneNumber: json.display_phone_number,
          verifiedName: json.verified_name,
          qualityRating: json.quality_rating,
          templateName: effectiveTemplateName,
        },
      };
    }

    return {
      success: true,
      message: `Connected to Meta WhatsApp Business number ${json.display_phone_number ?? credentials.phoneNumberId}.`,
      data: {
        configured: true,
        paused: false,
        wabaId: credentials.wabaId,
        phoneNumberId: credentials.phoneNumberId,
        displayPhoneNumber: json.display_phone_number,
        verifiedName: json.verified_name,
        qualityRating: json.quality_rating,
        templateName: effectiveTemplateName,
      },
    };
  } catch (err) {
    return {
      success: false,
      error:
        err instanceof Error
          ? `Network error contacting Meta Graph API: ${err.message}`
          : "Network error contacting Meta Graph API.",
      data: {
        configured: true,
        paused: false,
        wabaId: credentials.wabaId,
        phoneNumberId: credentials.phoneNumberId,
        templateName: effectiveTemplateName,
      },
    };
  }
}

async function dispatchMetaTemplate({
  credentials,
  recipientNumber,
  templateName,
  templateLanguage,
  bodyParameters,
  maxRetries = 2,
}: {
  credentials: WhatsAppConnectionCredentials | null;
  recipientNumber: string;
  templateName: string;
  templateLanguage: string;
  bodyParameters: string[];
  maxRetries?: number;
}): Promise<WhatsAppSendResult> {
  if (isWhatsAppIntegrationPaused()) {
    return {
      ok: false,
      errorCode: "WHATSAPP_PAUSED",
      errorMessage: WHATSAPP_PAUSED_MESSAGE,
      retryable: false,
      attempts: 1,
    };
  }

  const recipientDigits = toMetaRecipientDigits(recipientNumber);
  if (!recipientDigits) {
    return {
      ok: false,
      errorCode: "INVALID_PHONE",
      errorMessage:
        "Recipient WhatsApp number is invalid. Provide a valid E.164 phone number with country code.",
      retryable: false,
      attempts: 1,
    };
  }

  if (
    !credentials ||
    !credentials.accessToken.trim() ||
    !credentials.phoneNumberId.trim() ||
    !credentials.wabaId.trim()
  ) {
    return {
      ok: false,
      errorCode: "WHATSAPP_NOT_CONNECTED",
      errorMessage:
        "This business has not connected a WhatsApp Business Account yet. Connect your business WhatsApp account first.",
      retryable: false,
      attempts: 1,
    };
  }

  const defaults = getWhatsAppProviderConfig();
  const apiVersion =
    credentials.apiVersion?.trim() || defaults.apiVersion || "v21.0";
  const endpoint = `https://graph.facebook.com/${encodeURIComponent(
    apiVersion
  )}/${encodeURIComponent(credentials.phoneNumberId)}/messages`;

  const templatePayload: Record<string, unknown> = {
    name: templateName,
    language: { code: templateLanguage },
  };
  if (bodyParameters.length > 0) {
    templatePayload.components = [
      {
        type: "body",
        parameters: bodyParameters.map((text) => ({ type: "text", text })),
      },
    ];
  }

  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: recipientDigits,
    type: "template",
    template: templatePayload,
  };

  let attempt = 0;
  let lastErrorCode = "UNKNOWN";
  let lastErrorMessage = "Failed to send WhatsApp message.";
  let retryable = false;

  while (attempt <= maxRetries) {
    attempt += 1;
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      });

      const json = (await response.json().catch(() => ({}))) as {
        messages?: Array<{ id?: string }>;
        error?: {
          code?: number;
          error_subcode?: number;
          message?: string;
        };
      };

      const messageId = json.messages?.[0]?.id;
      if (response.ok && messageId) {
        return {
          ok: true,
          messageId,
          retryable: false,
          attempts: attempt,
        };
      }

      lastErrorCode = String(
        json.error?.error_subcode ?? json.error?.code ?? `HTTP_${response.status}`
      );
      const rawMetaMessage =
        json.error?.message ||
        `Meta WhatsApp API returned HTTP ${response.status} without a message ID.`;
      lastErrorMessage =
        lastErrorCode === "132001" || json.error?.code === 132001
          ? `Meta error (#132001): Template "${templateName}" (${templateLanguage}) is not approved yet in Meta WhatsApp Manager (currently Pending review or awaiting Meta Business Verification).`
          : rawMetaMessage;
      retryable = isRetryableMetaFailure(response.status, json.error?.code);

      if (!retryable || attempt > maxRetries) {
        return {
          ok: false,
          errorCode: lastErrorCode,
          errorMessage: lastErrorMessage,
          retryable,
          attempts: attempt,
        };
      }
    } catch (err) {
      lastErrorCode = "NETWORK_ERROR";
      lastErrorMessage =
        err instanceof Error
          ? err.message
          : "Transient network error calling Meta WhatsApp Cloud API.";
      retryable = true;

      if (attempt > maxRetries) {
        return {
          ok: false,
          errorCode: lastErrorCode,
          errorMessage: lastErrorMessage,
          retryable: true,
          attempts: attempt,
        };
      }
    }

    await sleep(250 * attempt);
  }

  return {
    ok: false,
    errorCode: lastErrorCode,
    errorMessage: lastErrorMessage,
    retryable,
    attempts: attempt,
  };
}

export async function sendWhatsAppTemplateReport({
  credentials,
  recipientNumber,
  report,
  maxRetries = 2,
}: {
  credentials: WhatsAppConnectionCredentials | null;
  recipientNumber: string;
  report: DailyWhatsAppReportData;
  maxRetries?: number;
}): Promise<WhatsAppSendResult> {
  const defaults = getWhatsAppProviderConfig();
  return dispatchMetaTemplate({
    credentials,
    recipientNumber,
    templateName: credentials?.templateName || defaults.templateName,
    templateLanguage: credentials?.templateLanguage || defaults.templateLanguage,
    bodyParameters: buildWhatsAppTemplateParameters(report),
    maxRetries,
  });
}

export async function sendWhatsAppSandboxPing({
  credentials,
  recipientNumber,
}: {
  credentials: WhatsAppConnectionCredentials | null;
  recipientNumber: string;
}): Promise<WhatsAppSendResult> {
  return dispatchMetaTemplate({
    credentials,
    recipientNumber,
    templateName: "hello_world",
    templateLanguage: "en_US",
    bodyParameters: [],
    maxRetries: 1,
  });
}

export async function sendWhatsAppMarketingTemplate({
  credentials,
  recipientNumber,
  templateName,
  templateLanguage,
  bodyParameters,
  maxRetries = 2,
}: {
  credentials: WhatsAppConnectionCredentials | null;
  recipientNumber: string;
  templateName?: string;
  templateLanguage?: string;
  bodyParameters: string[];
  maxRetries?: number;
}): Promise<WhatsAppSendResult> {
  const effectiveTemplateName =
    (templateName ?? "").trim() || "nexora_customer_promo";
  const effectiveTemplateLanguage =
    (templateLanguage ?? "").trim() || "en_US";

  return dispatchMetaTemplate({
    credentials,
    recipientNumber,
    templateName: effectiveTemplateName,
    templateLanguage: effectiveTemplateLanguage,
    bodyParameters,
    maxRetries,
  });
}

export async function sendWhatsAppPostWashNotification({
  credentials,
  recipientNumber,
  customerName,
  businessName,
  serviceName,
  vehicleLabel,
  templateNameOverride,
}: {
  credentials: WhatsAppConnectionCredentials | null;
  recipientNumber: string;
  customerName?: string | null;
  businessName: string;
  serviceName?: string | null;
  vehicleLabel?: string | null;
  templateNameOverride?: string;
}): Promise<WhatsAppSendResult> {
  const defaults = getWhatsAppProviderConfig();
  const templateName =
    (templateNameOverride ?? "").trim() ||
    (process.env.WHATSAPP_POST_WASH_TEMPLATE_NAME ?? "").trim() ||
    "nexora_wash_completed_utility";
  const templateLanguage =
    credentials?.templateLanguage || defaults.templateLanguage || "en_US";

  const normalizedRecipient =
    normalizeCustomerAlertPhone(recipientNumber) ?? recipientNumber;

  const bodyParameters = [
    customerName?.trim() || "Customer",
    vehicleLabel?.trim() || "your vehicle",
    serviceName?.trim() || "wash service",
    businessName.trim() || "Nexora",
  ];

  return dispatchMetaTemplate({
    credentials,
    recipientNumber: normalizedRecipient,
    templateName,
    templateLanguage,
    bodyParameters,
    maxRetries: 1,
  });
}

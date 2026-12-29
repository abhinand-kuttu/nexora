import "server-only";

import { normalizeCustomerAlertPhone } from "./post-wash";

export type SupportedSmsProvider = "msg91" | "fast2sms";

export interface SmsProviderStatus {
  liveEnabled: boolean;
  configured: boolean;
  provider: string | null;
}

export interface SmsSendResult {
  ok: boolean;
  skipped?: boolean;
  provider?: string;
  messageId?: string;
  error?: string;
}

function readSmsEnvConfig(): {
  liveEnabled: boolean;
  provider: SupportedSmsProvider | null;
  apiKey: string;
  senderId: string;
  dltTemplateId: string;
} {
  const liveEnabled = process.env.SMS_LIVE_ENABLED === "true";
  const rawProvider = (process.env.SMS_PROVIDER ?? "").trim().toLowerCase();
  const provider: SupportedSmsProvider | null =
    rawProvider === "msg91" || rawProvider === "fast2sms" ? rawProvider : null;

  return {
    liveEnabled,
    provider,
    apiKey: (process.env.SMS_API_KEY ?? "").trim(),
    senderId: (process.env.SMS_SENDER_ID ?? "").trim(),
    dltTemplateId: (process.env.SMS_DLT_TEMPLATE_ID ?? "").trim(),
  };
}

/**
 * Returns non-secret SMS gateway readiness status.
 * Never exposes API keys, sender IDs, or DLT template IDs.
 */
export function getSmsProviderStatus(): SmsProviderStatus {
  const cfg = readSmsEnvConfig();
  const configured = Boolean(
    cfg.provider && cfg.apiKey && cfg.senderId && cfg.dltTemplateId
  );

  return {
    liveEnabled: cfg.liveEnabled,
    configured,
    provider: cfg.provider,
  };
}

/**
 * Sends a single customer notification SMS via MSG91 or Fast2SMS DLT API.
 * Fails closed whenever SMS_LIVE_ENABLED !== "true" or provider credentials are absent.
 */
export async function sendCustomerSmsNotification({
  phone,
  message,
}: {
  phone: string;
  message: string;
}): Promise<SmsSendResult> {
  const cfg = readSmsEnvConfig();
  const configured = Boolean(
    cfg.provider && cfg.apiKey && cfg.senderId && cfg.dltTemplateId
  );

  if (!cfg.liveEnabled || !configured || !cfg.provider) {
    return {
      ok: false,
      skipped: true,
      ...(cfg.provider ? { provider: cfg.provider } : {}),
      error:
        "Automated SMS gateway is disabled or not configured. Use 1-tap SMS send.",
    };
  }

  const e164 = normalizeCustomerAlertPhone(phone);
  if (!e164) {
    return {
      ok: false,
      provider: cfg.provider,
      error: "Customer phone number is invalid for SMS delivery.",
    };
  }

  try {
    if (cfg.provider === "msg91") {
      const response = await fetch("https://control.msg91.com/api/v5/flow/", {
        method: "POST",
        headers: {
          authkey: cfg.apiKey,
          "Content-Type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          template_id: cfg.dltTemplateId,
          sender: cfg.senderId,
          short_url: "0",
          recipients: [
            {
              mobiles: e164.slice(1),
              message,
            },
          ],
        }),
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });

      const json = (await response.json().catch(() => ({}))) as {
        type?: string;
        message?: string;
        request_id?: string;
      };

      if (response.ok && (json.type === "success" || Boolean(json.request_id))) {
        return {
          ok: true,
          provider: "msg91",
          messageId: json.request_id ?? undefined,
        };
      }

      return {
        ok: false,
        provider: "msg91",
        error:
          json.message ||
          `MSG91 SMS gateway rejected request (HTTP ${response.status}).`,
      };
    }

    // Fast2SMS DLT route expects 10-digit Indian mobile numbers without country code when +91
    const recipientDigits = e164.startsWith("+91") ? e164.slice(3) : e164.slice(1);
    const response = await fetch("https://www.fast2sms.com/dev/bulkV2", {
      method: "POST",
      headers: {
        authorization: cfg.apiKey,
        "Content-Type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        route: "dlt",
        sender_id: cfg.senderId,
        message: cfg.dltTemplateId,
        variables_values: message,
        flash: 0,
        numbers: recipientDigits,
      }),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });

    const json = (await response.json().catch(() => ({}))) as {
      return?: boolean;
      request_id?: string;
      message?: string | string[];
    };

    if (response.ok && json.return === true) {
      return {
        ok: true,
        provider: "fast2sms",
        messageId: json.request_id ?? undefined,
      };
    }

    const rawMsg = Array.isArray(json.message)
      ? json.message.join(" ")
      : json.message;

    return {
      ok: false,
      provider: "fast2sms",
      error:
        rawMsg ||
        `Fast2SMS gateway rejected request (HTTP ${response.status}).`,
    };
  } catch (err) {
    return {
      ok: false,
      provider: cfg.provider,
      error:
        err instanceof Error
          ? `SMS gateway request failed: ${err.message}`
          : "SMS gateway request failed.",
    };
  }
}

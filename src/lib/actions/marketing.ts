"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getWorkspaceContextOrRedirect } from "@/lib/data/workspace";
import {
  isValidUuid,
  validateMarketingCampaignInput,
} from "@/lib/validation";
import {
  isWhatsAppIntegrationPaused,
  WHATSAPP_PAUSED_MESSAGE,
} from "@/lib/whatsapp/oauth";
import {
  getDecryptedWhatsAppCredentialsForBusiness,
  getWhatsAppConnectionSummaryForBusiness,
} from "@/lib/whatsapp/report-service";
import { sendWhatsAppMarketingTemplate } from "@/lib/whatsapp/cloud-api";
import {
  buildMarketingIdempotencyKey,
  buildMarketingPreviewMessage,
  buildMarketingTemplateParameters,
  computeMarketingCycleKey,
  DEFAULT_MARKETING_FREQUENCY_DAYS,
  isCustomerEligibleForMarketing,
  isWithinMarketingCooldown,
  MAX_MARKETING_BATCH_PER_RUN,
} from "@/lib/whatsapp/marketing";
import type { MarketingTargetMode } from "@/types/database";
import type { ActionResult } from "@/types/nexora";

function isMissingPhase4TableError(
  error: { code?: string; message?: string } | null
): boolean {
  if (!error) return false;
  return (
    error.code === "PGRST205" ||
    error.code === "42P01" ||
    error.code === "PGRST204" ||
    error.code === "42703" ||
    Boolean(error.message?.includes("schema cache"))
  );
}

function parseSelectedCustomerIds(formData: FormData): string[] {
  const rawValues = formData.getAll("selectedCustomerIds");
  const collected: string[] = [];

  for (const raw of rawValues) {
    const str = String(raw ?? "").trim();
    if (!str) continue;

    if (str.startsWith("[")) {
      try {
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const val = String(item ?? "").trim();
            if (val) collected.push(val);
          }
          continue;
        }
      } catch {
        // Fall through to comma-split
      }
    }

    for (const part of str.split(",")) {
      const val = part.trim();
      if (val) collected.push(val);
    }
  }

  return Array.from(new Set(collected));
}

function revalidateMarketingPaths(businessId?: string) {
  void businessId;
  revalidatePath("/dashboard/marketing");
  revalidatePath("/dashboard/customers");
}

export async function saveMarketingCampaignAction(
  _prevState: ActionResult<{ campaignId: string }> | null,
  formData: FormData
): Promise<ActionResult<{ campaignId: string }>> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can create or edit marketing campaigns.",
    };
  }

  const businessId = workspace.activeBusiness.id;
  const campaignIdRaw = String(formData.get("campaignId") ?? "").trim();
  const isEditing = Boolean(campaignIdRaw);

  if (isEditing && !isValidUuid(campaignIdRaw)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const title = String(formData.get("title") ?? "").trim();
  const promoMessage = String(formData.get("promoMessage") ?? "").trim();
  const offerLabel = String(formData.get("offerLabel") ?? "").trim();
  const promoCode = String(formData.get("promoCode") ?? "").trim();
  const templateName =
    String(formData.get("templateName") ?? "nexora_customer_promo").trim() ||
    "nexora_customer_promo";
  const templateLanguage =
    String(formData.get("templateLanguage") ?? "en_US").trim() || "en_US";
  const frequencyRaw = String(
    formData.get("frequencyDays") ?? DEFAULT_MARKETING_FREQUENCY_DAYS
  ).trim();
  const frequencyDays = Number(frequencyRaw);
  const targetMode = (String(formData.get("targetMode") ?? "selected").trim() ||
    "selected") as MarketingTargetMode;
  const selectedCustomerIds = parseSelectedCustomerIds(formData);
  const scheduledForRaw = String(formData.get("scheduledFor") ?? "").trim();

  const fieldErrors = validateMarketingCampaignInput({
    title,
    promoMessage,
    offerLabel,
    promoCode,
    templateName,
    templateLanguage,
    frequencyDays,
    targetMode,
    selectedCustomerIds,
    scheduledFor: scheduledForRaw || null,
  });

  if (fieldErrors) {
    return {
      success: false,
      error: "Please fix the highlighted marketing campaign fields.",
      fieldErrors,
    };
  }

  const supabase = await createServerSupabaseClient();

  let scopedCustomerIds: string[] = [];
  if (targetMode === "selected") {
    const { data: matchingCustomers, error: custErr } = await supabase
      .from("customers")
      .select("id")
      .eq("business_id", businessId)
      .in("id", selectedCustomerIds);

    if (custErr) {
      return {
        success: false,
        error: isMissingPhase4TableError(custErr)
          ? "Phase 4 marketing schema migration is pending. Apply the latest database migration first."
          : custErr.message,
      };
    }

    const validIds = new Set((matchingCustomers ?? []).map((c) => c.id));
    scopedCustomerIds = selectedCustomerIds.filter((id) => validIds.has(id));
    if (scopedCustomerIds.length !== selectedCustomerIds.length) {
      return {
        success: false,
        error:
          "One or more selected customers do not belong to the active business workspace.",
      };
    }
  }

  const scheduledForIso = scheduledForRaw
    ? new Date(scheduledForRaw).toISOString()
    : null;

  if (!isEditing) {
    const { data: inserted, error: insertError } = await supabase
      .from("marketing_campaigns")
      .insert({
        business_id: businessId,
        title,
        template_name: templateName,
        template_language: templateLanguage,
        promo_message: promoMessage,
        offer_label: offerLabel,
        promo_code: promoCode,
        frequency_days: frequencyDays,
        target_mode: targetMode,
        selected_customer_ids: scopedCustomerIds,
        approval_status: "draft",
        automation_enabled: false,
        scheduled_for: scheduledForIso,
        next_run_at: scheduledForIso,
        created_by: workspace.user.id,
      })
      .select("id")
      .single();

    if (insertError || !inserted) {
      return {
        success: false,
        error: isMissingPhase4TableError(insertError)
          ? "Phase 4 marketing tables are not created yet. Apply the latest Supabase migration first."
          : (insertError?.message ?? "Unable to save marketing campaign."),
      };
    }

    revalidateMarketingPaths(businessId);
    return {
      success: true,
      message: `Saved draft campaign "${title}". Approve it before sending or automating.`,
      data: { campaignId: inserted.id },
    };
  }

  const { data: existing, error: loadError } = await supabase
    .from("marketing_campaigns")
    .select("*")
    .eq("id", campaignIdRaw)
    .eq("business_id", businessId)
    .maybeSingle();

  if (loadError) {
    return {
      success: false,
      error: isMissingPhase4TableError(loadError)
        ? "Phase 4 marketing tables are not created yet. Apply the latest Supabase migration first."
        : loadError.message,
    };
  }

  if (!existing) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  const prevSelectedSet = new Set(existing.selected_customer_ids ?? []);
  const audienceExpandedOrChanged =
    (existing.target_mode !== "all_opted_in" && targetMode === "all_opted_in") ||
    scopedCustomerIds.some((id) => !prevSelectedSet.has(id)) ||
    frequencyDays < existing.frequency_days;

  const contentChanged =
    existing.title !== title ||
    existing.promo_message !== promoMessage ||
    existing.offer_label !== offerLabel ||
    existing.promo_code !== promoCode ||
    existing.template_name !== templateName ||
    existing.template_language !== templateLanguage ||
    audienceExpandedOrChanged;

  const shouldResetApproval =
    existing.approval_status === "approved" && contentChanged;

  const updatePayload = {
    title,
    template_name: templateName,
    template_language: templateLanguage,
    promo_message: promoMessage,
    offer_label: offerLabel,
    promo_code: promoCode,
    frequency_days: frequencyDays,
    target_mode: targetMode,
    selected_customer_ids: scopedCustomerIds,
    scheduled_for: scheduledForIso,
    ...(shouldResetApproval
      ? {
          approval_status: "draft" as const,
          automation_enabled: false,
          approved_by: null,
          approved_at: null,
          next_run_at: scheduledForIso,
        }
      : {
          next_run_at: existing.automation_enabled
            ? (scheduledForIso ?? existing.next_run_at)
            : scheduledForIso,
        }),
  };

  const { error: updateError } = await supabase
    .from("marketing_campaigns")
    .update(updatePayload)
    .eq("id", campaignIdRaw)
    .eq("business_id", businessId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidateMarketingPaths(businessId);
  return {
    success: true,
    message: shouldResetApproval
      ? `Updated "${title}". Because campaign copy or template changed, approval was reset to Draft.`
      : `Updated marketing campaign "${title}".`,
    data: { campaignId: campaignIdRaw },
  };
}

export async function approveMarketingCampaignAction(
  campaignId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can approve marketing campaigns.",
    };
  }

  if (!isValidUuid(campaignId)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: existing, error: loadError } = await supabase
    .from("marketing_campaigns")
    .select("id, title")
    .eq("id", campaignId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (loadError) {
    return {
      success: false,
      error: isMissingPhase4TableError(loadError)
        ? "Phase 4 marketing tables are not created yet."
        : loadError.message,
    };
  }

  if (!existing) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  const { error: updateError } = await supabase
    .from("marketing_campaigns")
    .update({
      approval_status: "approved",
      approved_by: workspace.user.id,
      approved_at: new Date().toISOString(),
    })
    .eq("id", campaignId)
    .eq("business_id", businessId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidateMarketingPaths(businessId);
  return {
    success: true,
    message: `Approved campaign "${existing.title}" for customer delivery.`,
  };
}

export async function pauseMarketingCampaignAction(
  campaignId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can pause marketing campaigns.",
    };
  }

  if (!isValidUuid(campaignId)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: existing, error: loadError } = await supabase
    .from("marketing_campaigns")
    .select("id, title")
    .eq("id", campaignId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (loadError) {
    return { success: false, error: loadError.message };
  }
  if (!existing) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  const { error: updateError } = await supabase
    .from("marketing_campaigns")
    .update({
      approval_status: "paused",
      automation_enabled: false,
      next_run_at: null,
    })
    .eq("id", campaignId)
    .eq("business_id", businessId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidateMarketingPaths(businessId);
  return {
    success: true,
    message: `Paused campaign "${existing.title}".`,
  };
}

export async function toggleMarketingAutomationAction(
  campaignId: string,
  enabled: boolean
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can change campaign automation.",
    };
  }

  if (!isValidUuid(campaignId)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: campaign, error: loadError } = await supabase
    .from("marketing_campaigns")
    .select("id, title, approval_status, scheduled_for")
    .eq("id", campaignId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (loadError) {
    return {
      success: false,
      error: isMissingPhase4TableError(loadError)
        ? "Phase 4 marketing tables are not created yet."
        : loadError.message,
    };
  }

  if (!campaign) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  if (enabled) {
    const { data: prefs } = await supabase
      .from("notification_preferences")
      .select("*")
      .eq("business_id", businessId)
      .maybeSingle();

    if (prefs?.customer_notification_channel === "sms") {
      return {
        success: false,
        error:
          "Your workspace notification channel is set to SMS. Switch to WhatsApp in Settings to enable 14-day WhatsApp promotions.",
      };
    }

    if (campaign.approval_status !== "approved") {
      return {
        success: false,
        error: "Approve this campaign before enabling automated sending.",
      };
    }

    const { connection, migrationPending } =
      await getWhatsAppConnectionSummaryForBusiness(businessId);
    if (migrationPending) {
      return {
        success: false,
        error:
          "WhatsApp connection schema migration is pending. Apply migrations before enabling automation.",
      };
    }
    if (connection.status !== "connected") {
      return {
        success: false,
        error:
          "Connect your business's WhatsApp Business Account before enabling campaign automation.",
      };
    }
  }

  const nowIso = new Date().toISOString();
  const scheduledMs = campaign.scheduled_for
    ? Date.parse(campaign.scheduled_for)
    : Number.NaN;
  const nextRunAt = enabled
    ? Number.isFinite(scheduledMs) && scheduledMs > Date.now()
      ? campaign.scheduled_for
      : nowIso
    : null;

  const { error: updateError } = await supabase
    .from("marketing_campaigns")
    .update({
      automation_enabled: enabled,
      next_run_at: nextRunAt,
    })
    .eq("id", campaignId)
    .eq("business_id", businessId);

  if (updateError) {
    return { success: false, error: updateError.message };
  }

  revalidateMarketingPaths(businessId);
  return {
    success: true,
    message: enabled
      ? `Enabled automated sending for "${campaign.title}".`
      : `Disabled automated sending for "${campaign.title}".`,
  };
}

export async function deleteMarketingCampaignAction(
  campaignId: string
): Promise<ActionResult> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can delete marketing campaigns.",
    };
  }

  if (!isValidUuid(campaignId)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: campaign, error: loadError } = await supabase
    .from("marketing_campaigns")
    .select("id, title, approval_status, automation_enabled")
    .eq("id", campaignId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (loadError) {
    return { success: false, error: loadError.message };
  }

  if (!campaign) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  if (
    campaign.approval_status === "approved" ||
    campaign.automation_enabled
  ) {
    return {
      success: false,
      error:
        "Only draft or paused campaigns can be deleted. Pause the campaign first.",
    };
  }

  const { error: deleteError } = await supabase
    .from("marketing_campaigns")
    .delete()
    .eq("id", campaignId)
    .eq("business_id", businessId);

  if (deleteError) {
    return { success: false, error: deleteError.message };
  }

  revalidateMarketingPaths(businessId);
  return {
    success: true,
    message: `Deleted campaign "${campaign.title}".`,
  };
}

export async function sendApprovedMarketingCampaignNowAction(
  campaignId: string
): Promise<
  ActionResult<{
    sentCount: number;
    failedCount: number;
    skippedCount: number;
  }>
> {
  const workspace = await getWorkspaceContextOrRedirect();

  if (workspace.activeRole !== "owner" && workspace.activeRole !== "admin") {
    return {
      success: false,
      error: "Only business owners or admins can dispatch marketing campaigns.",
    };
  }

  if (!isValidUuid(campaignId)) {
    return { success: false, error: "Invalid marketing campaign identifier." };
  }

  const businessId = workspace.activeBusiness.id;
  const supabase = await createServerSupabaseClient();

  const { data: prefsRow } = await supabase
    .from("notification_preferences")
    .select("*")
    .eq("business_id", businessId)
    .maybeSingle();

  if (prefsRow?.customer_notification_channel === "sms") {
    return {
      success: false,
      error:
        "WhatsApp marketing campaigns are unavailable while this business's customer notification channel is set to SMS. Switch your notification channel to WhatsApp in Settings to send Meta WhatsApp campaigns.",
    };
  }

  if (isWhatsAppIntegrationPaused()) {
    return {
      success: false,
      error: WHATSAPP_PAUSED_MESSAGE,
    };
  }

  const { credentials, reason, migrationPending } =
    await getDecryptedWhatsAppCredentialsForBusiness(businessId);

  if (migrationPending) {
    return {
      success: false,
      error:
        "WhatsApp connections migration is pending. Apply database migrations first.",
    };
  }

  if (!credentials) {
    return {
      success: false,
      error:
        reason ??
        "Connect your business's WhatsApp Business Account before sending marketing messages.",
    };
  }

  const { data: campaign, error: campaignError } = await supabase
    .from("marketing_campaigns")
    .select("*")
    .eq("id", campaignId)
    .eq("business_id", businessId)
    .maybeSingle();

  if (campaignError) {
    return {
      success: false,
      error: isMissingPhase4TableError(campaignError)
        ? "Phase 4 marketing tables are not created yet."
        : campaignError.message,
    };
  }

  if (!campaign) {
    return {
      success: false,
      error: "Marketing campaign was not found in this business workspace.",
    };
  }

  if (campaign.approval_status !== "approved") {
    return {
      success: false,
      error:
        "This campaign is not approved yet. Approve the campaign before sending.",
    };
  }

  const { data: customerRows, error: customersError } = await supabase
    .from("customers")
    .select(
      "id, full_name, phone, is_active, marketing_opt_in, marketing_opt_in_at, marketing_unsubscribed_at"
    )
    .eq("business_id", businessId);

  if (customersError) {
    return { success: false, error: customersError.message };
  }

  const selectedSet = new Set(campaign.selected_customer_ids ?? []);
  const targetCustomers = (customerRows ?? []).filter((c) =>
    campaign.target_mode === "selected" ? selectedSet.has(c.id) : true
  );

  const eligibleCandidates: Array<{
    id: string;
    fullName: string;
    e164Phone: string;
  }> = [];
  let skippedCount = 0;

  for (const customer of targetCustomers) {
    const check = isCustomerEligibleForMarketing(customer);
    if (!check.eligible || !check.e164Phone) {
      skippedCount += 1;
      continue;
    }
    eligibleCandidates.push({
      id: customer.id,
      fullName: customer.full_name,
      e164Phone: check.e164Phone,
    });
  }

  if (eligibleCandidates.length === 0) {
    return {
      success: false,
      error:
        "No eligible opted-in customers with valid E.164 WhatsApp numbers matched this campaign audience.",
    };
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const frequencyDays =
    campaign.frequency_days || DEFAULT_MARKETING_FREQUENCY_DAYS;
  const cutoffIso = new Date(
    now.getTime() - frequencyDays * 86_400_000
  ).toISOString();

  const { data: recentLogs, error: logsError } = await supabase
    .from("marketing_message_logs")
    .select("customer_id, status, sent_at, created_at")
    .eq("business_id", businessId)
    .in("status", ["pending", "sent", "delivered"])
    .gte("created_at", cutoffIso);

  if (logsError) {
    return { success: false, error: logsError.message };
  }

  const latestByCustomer = new Map<string, string>();
  for (const row of recentLogs ?? []) {
    const ts = row.sent_at ?? row.created_at;
    const prev = latestByCustomer.get(row.customer_id);
    if (!prev || ts > prev) {
      latestByCustomer.set(row.customer_id, ts);
    }
  }

  const readyToSend: typeof eligibleCandidates = [];
  for (const candidate of eligibleCandidates) {
    const lastIso = latestByCustomer.get(candidate.id) ?? null;
    if (isWithinMarketingCooldown(lastIso, frequencyDays, now)) {
      skippedCount += 1;
      continue;
    }
    readyToSend.push(candidate);
  }

  if (readyToSend.length === 0) {
    return {
      success: true,
      message: `All ${eligibleCandidates.length} eligible customer(s) were already messaged within the ${frequencyDays}-day cooldown window.`,
      data: { sentCount: 0, failedCount: 0, skippedCount },
    };
  }

  const batch = readyToSend.slice(0, MAX_MARKETING_BATCH_PER_RUN);
  if (readyToSend.length > batch.length) {
    skippedCount += readyToSend.length - batch.length;
  }

  const cycleKey = computeMarketingCycleKey(now, frequencyDays);
  const copyInput = {
    businessName: workspace.activeBusiness.name,
    offerLabel: campaign.offer_label,
    promoCode: campaign.promo_code,
    promoMessage: campaign.promo_message,
  };
  const renderedPreview = buildMarketingPreviewMessage(copyInput);
  const bodyParameters = buildMarketingTemplateParameters(copyInput);

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of batch) {
    const idempotencyKey = buildMarketingIdempotencyKey(
      campaign.id,
      recipient.id,
      cycleKey
    );

    const { data: claimedLog, error: claimError } = await supabase
      .from("marketing_message_logs")
      .insert({
        business_id: businessId,
        campaign_id: campaign.id,
        customer_id: recipient.id,
        recipient_phone: recipient.e164Phone,
        cycle_key: cycleKey,
        idempotency_key: idempotencyKey,
        waba_id: credentials.wabaId,
        phone_number_id: credentials.phoneNumberId,
        status: "pending",
        rendered_preview: renderedPreview,
      })
      .select("id")
      .single();

    if (claimError) {
      if (claimError.code === "23505") {
        skippedCount += 1;
      } else {
        failedCount += 1;
      }
      continue;
    }

    const sendRes = await sendWhatsAppMarketingTemplate({
      credentials,
      recipientNumber: recipient.e164Phone,
      templateName: campaign.template_name,
      templateLanguage: campaign.template_language,
      bodyParameters,
    });

    const finishedIso = new Date().toISOString();
    await supabase
      .from("marketing_message_logs")
      .update({
        status: sendRes.ok ? "sent" : "failed",
        provider_message_id: sendRes.messageId ?? null,
        error_code: sendRes.ok ? null : (sendRes.errorCode ?? "DELIVERY_FAILED"),
        error_message: sendRes.ok
          ? null
          : (sendRes.errorMessage ?? "WhatsApp marketing delivery failed."),
        sent_at: sendRes.ok ? finishedIso : null,
      })
      .eq("id", claimedLog.id)
      .eq("business_id", businessId);

    if (sendRes.ok) {
      sentCount += 1;
    } else {
      failedCount += 1;
    }
  }

  const nextRunIso = new Date(
    now.getTime() + frequencyDays * 86_400_000
  ).toISOString();

  await supabase
    .from("marketing_campaigns")
    .update({
      last_run_at: nowIso,
      ...(campaign.automation_enabled ? { next_run_at: nextRunIso } : {}),
    })
    .eq("id", campaign.id)
    .eq("business_id", businessId);

  revalidateMarketingPaths(businessId);

  return {
    success: sentCount > 0 || failedCount === 0,
    message: `Campaign "${campaign.title}" run complete: ${sentCount} sent, ${skippedCount} skipped, ${failedCount} failed.`,
    ...(sentCount === 0 && failedCount > 0
      ? {
          error: `All ${failedCount} attempted message(s) failed to send via Meta WhatsApp Cloud API. Check delivery logs for details.`,
        }
      : {}),
    data: { sentCount, failedCount, skippedCount },
  };
}

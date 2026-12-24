import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { validateMarketingCampaignInput } from "../src/lib/validation";
import {
  buildMarketingIdempotencyKey,
  buildMarketingPreviewMessage,
  buildMarketingTemplateParameters,
  computeMarketingCycleKey,
  DEFAULT_MARKETING_FREQUENCY_DAYS,
  isCustomerEligibleForMarketing,
  isWithinMarketingCooldown,
  MARKETING_OPTOUT_FOOTER,
  MAX_MARKETING_BATCH_PER_RUN,
} from "../src/lib/whatsapp/marketing";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

function walkFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe("Phase 4 Customer Eligibility & Opt-Out Enforcement", () => {
  it("rejects customers whose marketing_opt_in is false or omitted", () => {
    const optedOut = isCustomerEligibleForMarketing({
      is_active: true,
      marketing_opt_in: false,
      marketing_unsubscribed_at: null,
      phone: "+919876543210",
    });
    assert.equal(optedOut.eligible, false);
    assert.equal(optedOut.e164Phone, null);

    const defaulted = isCustomerEligibleForMarketing({
      phone: "+919876543210",
    });
    assert.equal(defaulted.eligible, false);
    assert.equal(defaulted.e164Phone, null);
  });

  it("rejects customers with marketing_unsubscribed_at set even if marketing_opt_in is true", () => {
    const unsubscribed = isCustomerEligibleForMarketing({
      is_active: true,
      marketing_opt_in: true,
      marketing_unsubscribed_at: "2026-12-20T10:15:00.000Z",
      phone: "+919876543210",
    });
    assert.equal(unsubscribed.eligible, false);
    assert.equal(unsubscribed.e164Phone, null);
    assert.match(unsubscribed.reason ?? "", /unsubscribed/i);
  });

  it("rejects inactive customers even when opted in with a valid E.164 phone", () => {
    const inactive = isCustomerEligibleForMarketing({
      is_active: false,
      marketing_opt_in: true,
      marketing_unsubscribed_at: null,
      phone: "+919876543210",
    });
    assert.equal(inactive.eligible, false);
    assert.equal(inactive.e164Phone, null);
    assert.match(inactive.reason ?? "", /inactive/i);
  });

  it("rejects invalid or prefixless phone numbers and accepts valid active opted-in E.164 customers", () => {
    for (const badPhone of ["9876543210", "12345", "", "not-a-phone", "+0123456789"]) {
      const res = isCustomerEligibleForMarketing({
        is_active: true,
        marketing_opt_in: true,
        marketing_unsubscribed_at: null,
        phone: badPhone,
      });
      assert.equal(res.eligible, false, `Expected phone '${badPhone}' to be rejected`);
      assert.equal(res.e164Phone, null);
    }

    const validFormatted = isCustomerEligibleForMarketing({
      is_active: true,
      marketing_opt_in: true,
      marketing_unsubscribed_at: null,
      phone: "+91 98765 43210",
    });
    assert.equal(validFormatted.eligible, true);
    assert.equal(validFormatted.e164Phone, "+919876543210");

    const valid00Prefix = isCustomerEligibleForMarketing({
      is_active: true,
      marketing_opt_in: true,
      marketing_unsubscribed_at: null,
      phone: "001 (555) 234-5678",
    });
    assert.equal(valid00Prefix.eligible, true);
    assert.equal(valid00Prefix.e164Phone, "+15552345678");
  });
});

describe("Phase 4 14-Day Cooldown & Duplicate Message Prevention", () => {
  it("enforces default 14-day frequency and 25-recipient batch cap", () => {
    assert.equal(DEFAULT_MARKETING_FREQUENCY_DAYS, 14);
    assert.equal(MAX_MARKETING_BATCH_PER_RUN, 25);
  });

  it("blocks sends less than 14 days ago (e.g. 13d 23h) and allows sends >= 14 days ago", () => {
    const now = new Date("2026-12-24T12:00:00.000Z");

    assert.equal(isWithinMarketingCooldown(null, 14, now), false);
    assert.equal(isWithinMarketingCooldown("invalid-date", 14, now), false);

    // 13 days and 23 hours ago -> still within 14-day cooldown
    const thirteenDays23HoursAgo = new Date(
      now.getTime() - (13 * 86_400_000 + 23 * 3_600_000)
    ).toISOString();
    assert.equal(
      isWithinMarketingCooldown(thirteenDays23HoursAgo, DEFAULT_MARKETING_FREQUENCY_DAYS, now),
      true
    );

    // Exactly 14 days ago -> cooldown elapsed, allowed
    const exactly14DaysAgo = new Date(now.getTime() - 14 * 86_400_000).toISOString();
    assert.equal(
      isWithinMarketingCooldown(exactly14DaysAgo, DEFAULT_MARKETING_FREQUENCY_DAYS, now),
      false
    );

    // 15 days ago -> allowed
    const fifteenDaysAgo = new Date(now.getTime() - 15 * 86_400_000).toISOString();
    assert.equal(
      isWithinMarketingCooldown(fifteenDaysAgo, DEFAULT_MARKETING_FREQUENCY_DAYS, now),
      false
    );

    // Custom 30-day cadence blocks 20 days ago
    const twentyDaysAgo = new Date(now.getTime() - 20 * 86_400_000).toISOString();
    assert.equal(isWithinMarketingCooldown(twentyDaysAgo, 30, now), true);
  });

  it("generates deterministic cycle keys and idempotency keys scoped by campaign & customer", () => {
    const campaignA = "11111111-1111-4111-8111-111111111111";
    const campaignB = "22222222-2222-4222-8222-222222222222";
    const customer1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const customer2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

    const t1 = new Date("2026-12-24T09:00:00.000Z");
    const t2SameDay = new Date("2026-12-24T22:30:00.000Z");
    const tNextCycle = new Date(t1.getTime() + 14 * 86_400_000);

    const cycle1 = computeMarketingCycleKey(t1, 14);
    const cycle2 = computeMarketingCycleKey(t2SameDay, 14);
    const cycleNext = computeMarketingCycleKey(tNextCycle, 14);

    assert.match(cycle1, /^14d-\d{4}-\d{2}-\d{2}$/);
    assert.equal(cycle1, cycle2);
    assert.notEqual(cycle1, cycleNext);

    const keyA1 = buildMarketingIdempotencyKey(campaignA, customer1, cycle1);
    assert.equal(keyA1, `mkt:${campaignA}:${customer1}:${cycle1}`);
    assert.equal(
      keyA1,
      buildMarketingIdempotencyKey(campaignA, customer1, cycle2)
    );

    assert.notEqual(
      keyA1,
      buildMarketingIdempotencyKey(campaignB, customer1, cycle1)
    );
    assert.notEqual(
      keyA1,
      buildMarketingIdempotencyKey(campaignA, customer2, cycle1)
    );
    assert.notEqual(
      keyA1,
      buildMarketingIdempotencyKey(campaignA, customer1, cycleNext)
    );
  });
});

describe("Phase 4 Campaign Validation, Preview & Meta Template Payload", () => {
  const validCustomerId = "11111111-1111-4111-8111-111111111111";

  it("validates title, promoMessage, frequencyDays bounds (7..90), selected customer UUIDs, and scheduledFor", () => {
    assert.equal(
      validateMarketingCampaignInput({
        title: "Winter Foam Wash Offer",
        promoMessage: "Get 20% off your next full exterior and interior detailing.",
        offerLabel: "20% Off Detailing",
        promoCode: "WINTER20",
        templateName: "nexora_customer_promo",
        templateLanguage: "en_US",
        frequencyDays: 14,
        targetMode: "selected",
        selectedCustomerIds: [validCustomerId],
        scheduledFor: "2026-12-26T10:00:00.000Z",
      }),
      null
    );

    const badTitleShort = validateMarketingCampaignInput({
      title: "A",
      promoMessage: "Valid promo message body.",
      frequencyDays: 14,
      targetMode: "all_opted_in",
    });
    assert.ok(badTitleShort?.title);

    const badTitleLong = validateMarketingCampaignInput({
      title: "X".repeat(121),
      promoMessage: "Valid promo message body.",
      frequencyDays: 14,
      targetMode: "all_opted_in",
    });
    assert.ok(badTitleLong?.title);

    const badMsgShort = validateMarketingCampaignInput({
      title: "Valid Title",
      promoMessage: "Hi",
      frequencyDays: 14,
      targetMode: "all_opted_in",
    });
    assert.ok(badMsgShort?.promoMessage);

    const badMsgLong = validateMarketingCampaignInput({
      title: "Valid Title",
      promoMessage: "M".repeat(501),
      frequencyDays: 14,
      targetMode: "all_opted_in",
    });
    assert.ok(badMsgLong?.promoMessage);

    for (const badFreq of [6, 91, 14.5, NaN]) {
      const freqErr = validateMarketingCampaignInput({
        title: "Valid Title",
        promoMessage: "Valid promo message body.",
        frequencyDays: badFreq,
        targetMode: "all_opted_in",
      });
      assert.ok(
        freqErr?.frequencyDays,
        `Expected frequencyDays=${badFreq} to fail validation`
      );
    }

    for (const okFreq of [7, 14, 90]) {
      assert.equal(
        validateMarketingCampaignInput({
          title: "Valid Title",
          promoMessage: "Valid promo message body.",
          frequencyDays: okFreq,
          targetMode: "all_opted_in",
        }),
        null
      );
    }

    const emptySelected = validateMarketingCampaignInput({
      title: "Valid Title",
      promoMessage: "Valid promo message body.",
      frequencyDays: 14,
      targetMode: "selected",
      selectedCustomerIds: [],
    });
    assert.ok(emptySelected?.selectedCustomerIds);

    const badUuidSelected = validateMarketingCampaignInput({
      title: "Valid Title",
      promoMessage: "Valid promo message body.",
      frequencyDays: 14,
      targetMode: "selected",
      selectedCustomerIds: ["not-a-uuid"],
    });
    assert.ok(badUuidSelected?.selectedCustomerIds);

    const badSchedule = validateMarketingCampaignInput({
      title: "Valid Title",
      promoMessage: "Valid promo message body.",
      frequencyDays: 14,
      targetMode: "all_opted_in",
      scheduledFor: "not-a-timestamp",
    });
    assert.ok(badSchedule?.scheduledFor);
  });

  it("builds preview text and 4-parameter Meta template array with business name, offer/code, message, and STOP opt-out footer", () => {
    const preview = buildMarketingPreviewMessage({
      businessName: "Sparkle Auto Spa",
      offerLabel: "20% Off Full Wash",
      promoCode: "SPARK20",
      promoMessage: "Book your weekend wash slot before Sunday!",
    });

    assert.ok(preview.includes("Sparkle Auto Spa — 20% Off Full Wash"));
    assert.ok(preview.includes("Book your weekend wash slot before Sunday!"));
    assert.ok(preview.includes("Promo Code: SPARK20"));
    assert.ok(preview.includes(MARKETING_OPTOUT_FOOTER));
    assert.ok(preview.endsWith("Reply STOP to opt out"));

    const paramsBoth = buildMarketingTemplateParameters({
      businessName: "Sparkle Auto Spa",
      offerLabel: "20% Off Full Wash",
      promoCode: "SPARK20",
      promoMessage: "Book your weekend wash slot before Sunday!",
    });
    assert.deepEqual(paramsBoth, [
      "Sparkle Auto Spa",
      "20% Off Full Wash (Code: SPARK20)",
      "Book your weekend wash slot before Sunday!",
      "Reply STOP to opt out",
    ]);

    const paramsOfferOnly = buildMarketingTemplateParameters({
      businessName: "Sparkle Auto Spa",
      offerLabel: "Free Wax Upgrade",
      promoMessage: "Visit us this week.",
    });
    assert.deepEqual(paramsOfferOnly, [
      "Sparkle Auto Spa",
      "Free Wax Upgrade",
      "Visit us this week.",
      "Reply STOP to opt out",
    ]);

    const paramsCodeOnly = buildMarketingTemplateParameters({
      businessName: "Sparkle Auto Spa",
      promoCode: "VIP15",
      promoMessage: "Exclusive loyalty discount.",
    });
    assert.deepEqual(paramsCodeOnly, [
      "Sparkle Auto Spa",
      "Use Code: VIP15",
      "Exclusive loyalty discount.",
      "Reply STOP to opt out",
    ]);

    const paramsMinimal = buildMarketingTemplateParameters({
      businessName: "Sparkle Auto Spa",
      promoMessage: "Come back soon!",
    });
    assert.equal(paramsMinimal.length, 4);
    assert.deepEqual(paramsMinimal, [
      "Sparkle Auto Spa",
      "Special Customer Offer",
      "Come back soon!",
      "Reply STOP to opt out",
    ]);
  });
});

describe("Phase 4 SQL RLS, Composite FKs, Cron & Security Static Audits", () => {
  it("enforces opt-in default false, composite tenant FKs, idempotency index, and RLS in 20261224220000_phase4_customer_marketing.sql", () => {
    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261224220000_phase4_customer_marketing.sql"
      ),
      "utf8"
    );

    assert.ok(sql.includes("ALTER TABLE public.customers"));
    assert.ok(
      sql.includes("ADD COLUMN IF NOT EXISTS marketing_opt_in boolean NOT NULL DEFAULT false")
    );
    assert.ok(
      sql.includes("ADD COLUMN IF NOT EXISTS marketing_unsubscribed_at timestamptz")
    );

    assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.marketing_campaigns"));
    assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.marketing_message_logs"));
    assert.ok(
      sql.includes("CONSTRAINT fk_marketing_logs_campaign_tenant") &&
        sql.includes("FOREIGN KEY (business_id, campaign_id)") &&
        sql.includes("REFERENCES public.marketing_campaigns(business_id, id)")
    );
    assert.ok(
      sql.includes("CONSTRAINT fk_marketing_logs_customer_tenant") &&
        sql.includes("FOREIGN KEY (business_id, customer_id)") &&
        sql.includes("REFERENCES public.customers(business_id, id)")
    );
    assert.ok(
      sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS uq_marketing_logs_business_idempotency") &&
        sql.includes("ON public.marketing_message_logs (business_id, idempotency_key)")
    );

    assert.ok(
      sql.includes("ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;")
    );
    assert.ok(
      sql.includes("ALTER TABLE public.marketing_message_logs ENABLE ROW LEVEL SECURITY;")
    );
    assert.ok(sql.includes("public.is_business_member(business_id)"));
    assert.ok(
      sql.includes("public.has_business_role(business_id, ARRAY['owner', 'admin'])")
    );
    for (const op of ["FOR SELECT", "FOR INSERT", "FOR UPDATE", "FOR DELETE"]) {
      assert.ok(sql.includes(op), `Missing RLS policy operation ${op}`);
    }
  });

  it("schedules nexora-whatsapp-marketing cron without altering nexora-whatsapp-daily-reports", () => {
    const cronSql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261224220500_phase4_marketing_cron.sql"
      ),
      "utf8"
    );

    assert.ok(cronSql.includes("'nexora-whatsapp-marketing'"));
    assert.ok(cronSql.includes("'*/15 * * * *'"));
    assert.ok(cronSql.includes("/functions/v1/send-marketing-campaigns"));
    assert.equal(cronSql.includes("send-daily-whatsapp-reports"), false);
    assert.equal(
      cronSql.includes("WHERE jobname = 'nexora-whatsapp-daily-reports'"),
      false
    );
    assert.equal(
      cronSql.includes("cron.schedule(\n      'nexora-whatsapp-daily-reports'"),
      false
    );
  });

  it("enforces paused kill-switch, per-tenant whatsapp_connections, eligibility, cooldown, batch cap, and zero shared tokens in send-marketing-campaigns", () => {
    const edgeFn = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "send-marketing-campaigns",
        "index.ts"
      ),
      "utf8"
    );

    assert.ok(
      edgeFn.includes('Deno.env.get("WHATSAPP_INTEGRATION_PAUSED") !== "false"')
    );
    assert.ok(edgeFn.includes('.from("whatsapp_connections")'));
    assert.ok(edgeFn.includes('.eq("business_id", businessId)'));
    assert.ok(edgeFn.includes('.eq("marketing_opt_in", true)'));
    assert.ok(edgeFn.includes('.is("marketing_unsubscribed_at", null)'));
    assert.ok(edgeFn.includes("normalizeWhatsAppPhone"));
    assert.ok(edgeFn.includes("isWithinCooldown"));
    assert.ok(edgeFn.includes("MAX_BATCH_PER_RUN = 25"));
    assert.ok(edgeFn.includes(".slice(0, MAX_BATCH_PER_RUN)"));
    assert.equal(edgeFn.includes("WHATSAPP_ACCESS_TOKEN"), false);
    assert.equal(edgeFn.includes("WHATSAPP_PHONE_NUMBER_ID"), false);
  });

  it("enforces X-Hub-Signature-256 HMAC verification and tenant-scoped STOP opt-out in whatsapp-marketing-webhook", () => {
    const webhookFn = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "whatsapp-marketing-webhook",
        "index.ts"
      ),
      "utf8"
    );

    assert.ok(webhookFn.includes("verifyMetaWebhookSignature"));
    assert.ok(webhookFn.includes('req.headers.get("x-hub-signature-256")'));
    assert.ok(webhookFn.includes('Deno.env.get("META_APP_SECRET")'));
    assert.ok(webhookFn.includes("status: 401"));
    assert.ok(webhookFn.includes("OPT_OUT_KEYWORDS"));
    assert.ok(webhookFn.includes('"STOP"'));
    assert.ok(webhookFn.includes('.from("whatsapp_connections")'));
    assert.ok(webhookFn.includes('.eq("phone_number_id", phoneNumberId)'));
    assert.ok(webhookFn.includes("marketing_opt_in: false"));
    assert.ok(webhookFn.includes("marketing_unsubscribed_at:"));
    assert.ok(webhookFn.includes('.eq("business_id", businessId)'));
    assert.equal(webhookFn.includes("WHATSAPP_ACCESS_TOKEN"), false);
    assert.equal(webhookFn.includes("WHATSAPP_PHONE_NUMBER_ID"), false);
  });

  it("keeps marketing UI and src/ free of SUPABASE_SERVICE_ROLE_KEY and secret tokens", () => {
    const marketingView = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "components",
        "marketing",
        "marketing-view.tsx"
      ),
      "utf8"
    );
    assert.match(marketingView, /^["']use client["'];?/m);
    for (const forbidden of [
      "SUPABASE_SERVICE_ROLE_KEY",
      "WHATSAPP_CRON_SECRET",
      "META_APP_SECRET",
      "WHATSAPP_TOKEN_ENCRYPTION_KEY",
      "WHATSAPP_ACCESS_TOKEN",
      "WHATSAPP_PHONE_NUMBER_ID",
      "encrypted_access_token",
      "token_auth_tag",
      "token_iv",
    ]) {
      assert.equal(
        marketingView.includes(forbidden),
        false,
        `marketing-view.tsx must never reference ${forbidden}`
      );
    }

    const srcFiles = walkFiles(path.join(PROJECT_ROOT, "src"));
    assert.ok(srcFiles.length > 0);
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        content.includes("SUPABASE_SERVICE_ROLE_KEY"),
        false,
        `SUPABASE_SERVICE_ROLE_KEY must never appear in ${file}`
      );
      assert.equal(
        content.includes("WHATSAPP_CRON_SECRET"),
        false,
        `WHATSAPP_CRON_SECRET must never appear in ${file}`
      );
      assert.equal(
        content.includes("NEXT_PUBLIC_META_APP_SECRET"),
        false,
        `NEXT_PUBLIC_META_APP_SECRET must never appear in ${file}`
      );
    }
  });
});

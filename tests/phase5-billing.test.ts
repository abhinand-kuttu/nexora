import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {
  calculateUsagePriceBreakdown,
  computeEstimatedPendingUsage,
  computeEstimatedRemainingBalancePaise,
  DEFAULT_GST_BPS,
  DEFAULT_INSTALLATION_FEE_PAISE,
  DEFAULT_MONTHLY_SUBSCRIPTION_PAISE,
  DEFAULT_SERVICE_MARGIN_BPS,
  formatInrFromPaise,
  MAX_RECHARGE_PAISE,
  MIN_RECHARGE_PAISE,
} from "../src/lib/billing/pricing";
import {
  validateLowBalanceAlertsInput,
  validatePricingRateCardInput,
  validateProviderInvoiceInput,
  validateRechargeAmountInput,
  validateWalletAdjustmentInput,
  validateWalletRefundInput,
} from "../src/lib/validation";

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

interface BillingConfigModule {
  isClientWhatsAppWalletVisible: () => boolean;
  getBillingPlatformStatus: () => {
    showClientWhatsAppWallet: boolean;
    whatsappBillingLiveEnabled: boolean;
  };
}

/**
 * Loads `src/lib/billing/config.ts` for offline unit testing with `server-only` shimmed.
 */
function loadBillingConfigModule(): BillingConfigModule {
  const configPath = path.join(PROJECT_ROOT, "src", "lib", "billing", "config.ts");
  const source = fs.readFileSync(configPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    fileName: configPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleRecord: { exports: Record<string, unknown> } = { exports: {} };
  const nativeRequire = createRequire(configPath);
  const localRequire = (specifier: string): unknown => {
    if (specifier === "server-only") {
      return {};
    }
    return nativeRequire(specifier);
  };

  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
    { filename: configPath }
  ) as (
    exports: Record<string, unknown>,
    require: (id: string) => unknown,
    module: { exports: Record<string, unknown> },
    filename: string,
    dirname: string
  ) => void;

  fn(
    moduleRecord.exports,
    localRequire,
    moduleRecord,
    configPath,
    path.dirname(configPath)
  );
  return moduleRecord.exports as unknown as BillingConfigModule;
}

describe("Phase 5 Pricing & Cost Breakdown", () => {
  it("defines expected default installation fee, monthly subscription, margin bps, and GST bps", () => {
    assert.equal(DEFAULT_INSTALLATION_FEE_PAISE, 1_000_000);
    assert.equal(DEFAULT_MONTHLY_SUBSCRIPTION_PAISE, 249_900);
    assert.equal(DEFAULT_SERVICE_MARGIN_BPS, 2000);
    assert.equal(DEFAULT_GST_BPS, 1800);
    assert.equal(MIN_RECHARGE_PAISE, 10_000);
    assert.equal(MAX_RECHARGE_PAISE, 10_000_000);
  });

  it("computes exact integer-paise separation for 78p marketing cost with 20% margin and 18% GST", () => {
    const breakdown = calculateUsagePriceBreakdown({
      providerCostPaise: 78,
      serviceMarginBps: DEFAULT_SERVICE_MARGIN_BPS,
      gstBps: DEFAULT_GST_BPS,
    });

    assert.deepEqual(breakdown, {
      providerCostPaise: 78,
      serviceMarginPaise: 16,
      subtotalPaise: 94,
      taxPaise: 17,
      finalChargePaise: 111,
    });

    // Also verify utility/auth 12p and service 0p reference rate cards
    const utility = calculateUsagePriceBreakdown({
      providerCostPaise: 12,
      serviceMarginBps: DEFAULT_SERVICE_MARGIN_BPS,
      gstBps: DEFAULT_GST_BPS,
    });
    assert.deepEqual(utility, {
      providerCostPaise: 12,
      serviceMarginPaise: 2,
      subtotalPaise: 14,
      taxPaise: 3,
      finalChargePaise: 17,
    });

    const serviceZero = calculateUsagePriceBreakdown({
      providerCostPaise: 0,
      serviceMarginBps: DEFAULT_SERVICE_MARGIN_BPS,
      gstBps: DEFAULT_GST_BPS,
    });
    assert.deepEqual(serviceZero, {
      providerCostPaise: 0,
      serviceMarginPaise: 0,
      subtotalPaise: 0,
      taxPaise: 0,
      finalChargePaise: 0,
    });
  });

  it("formats paise as INR currency strings using en-IN formatting", () => {
    assert.equal(formatInrFromPaise(1_000_000), "₹10,000.00");
    assert.equal(formatInrFromPaise(249_900), "₹2,499.00");
    assert.equal(formatInrFromPaise(111), "₹1.11");
    assert.equal(formatInrFromPaise(0), "₹0.00");
    assert.equal(formatInrFromPaise(Number.NaN), "₹0.00");
  });

  it("computes read-only estimated pending usage and clamps remaining balance at >= 0", () => {
    const rateCard = [
      {
        pricing_category: "marketing" as const,
        provider_cost_paise: 78,
        service_margin_bps: 2000,
        gst_bps: 1800,
      },
      {
        pricing_category: "utility" as const,
        provider_cost_paise: 12,
        service_margin_bps: 2000,
        gst_bps: 1800,
      },
    ];

    const summary = computeEstimatedPendingUsage(
      { marketing: 10, utility: 5, service: 3 },
      rateCard
    );

    assert.equal(summary.totalUnbilledMessages, 18);
    assert.equal(summary.byCategory.marketing.unitChargePaise, 111);
    assert.equal(summary.byCategory.marketing.estimatedChargePaise, 1110);
    assert.equal(summary.byCategory.utility.unitChargePaise, 17);
    assert.equal(summary.byCategory.utility.estimatedChargePaise, 85);
    assert.equal(summary.byCategory.service.unitChargePaise, 0);
    assert.equal(summary.byCategory.service.estimatedChargePaise, 0);
    assert.equal(summary.totalEstimatedPaise, 1195);

    assert.equal(computeEstimatedRemainingBalancePaise(5000, 1195), 3805);
    assert.equal(computeEstimatedRemainingBalancePaise(1000, 1195), 0);
    assert.equal(computeEstimatedRemainingBalancePaise(-500, 100), 0);
  });
});

describe("Phase 5 Billing & Admin Validation", () => {
  const validUuid = "11111111-1111-4111-8111-111111111111";

  it("validates recharge amounts strictly within ₹100–₹1,00,000 and max 2 decimals", () => {
    assert.equal(validateRechargeAmountInput({ amountInr: 100 }), null);
    assert.equal(validateRechargeAmountInput({ amountInr: 1000.5 }), null);
    assert.equal(validateRechargeAmountInput({ amountInr: 100_000 }), null);

    assert.ok(validateRechargeAmountInput({ amountInr: 99.99 })?.amountInr);
    assert.ok(validateRechargeAmountInput({ amountInr: 100_000.01 })?.amountInr);
    assert.ok(validateRechargeAmountInput({ amountInr: 500.123 })?.amountInr);
    assert.ok(validateRechargeAmountInput({ amountInr: Number.NaN })?.amountInr);
  });

  it("validates low-balance alert threshold (>= 0), email, and E.164 WhatsApp number", () => {
    assert.equal(
      validateLowBalanceAlertsInput({
        lowBalanceThresholdInr: 0,
        lowBalanceAlertsEnabled: true,
        alertEmail: "owner@nexora.in",
        alertWhatsappNumber: "+91 98765 43210",
      }),
      null
    );

    assert.equal(
      validateLowBalanceAlertsInput({
        lowBalanceThresholdInr: 500,
        lowBalanceAlertsEnabled: false,
        alertEmail: "",
        alertWhatsappNumber: "",
      }),
      null
    );

    const invalid = validateLowBalanceAlertsInput({
      lowBalanceThresholdInr: -1,
      lowBalanceAlertsEnabled: true,
      alertEmail: "bad-email",
      alertWhatsappNumber: "9876543210",
    });
    assert.ok(invalid?.lowBalanceThresholdInr);
    assert.ok(invalid?.alertEmail);
    assert.ok(invalid?.alertWhatsappNumber);
  });

  it("validates wallet refund and manual adjustment inputs (positive amount, mandatory reason >= 5 chars)", () => {
    assert.equal(
      validateWalletRefundInput({
        orderId: validUuid,
        refundAmountInr: 250,
        reason: "Customer requested duplicate top-up refund.",
      }),
      null
    );

    const badRefund = validateWalletRefundInput({
      orderId: "not-a-uuid",
      refundAmountInr: 0,
      reason: "test",
    });
    assert.ok(badRefund?.orderId);
    assert.ok(badRefund?.refundAmountInr);
    assert.ok(badRefund?.reason);

    assert.equal(
      validateWalletAdjustmentInput({
        businessId: validUuid,
        direction: "credit",
        amountInr: 500,
        reason: "Promotional onboarding credit for pilot tenant.",
      }),
      null
    );

    const badAdj = validateWalletAdjustmentInput({
      businessId: "invalid",
      direction: "credit",
      amountInr: -10,
      reason: "1234",
    });
    assert.ok(badAdj?.businessId);
    assert.ok(badAdj?.amountInr);
    assert.ok(badAdj?.reason);
  });

  it("validates provider invoice reconciliation and pricing rate card inputs", () => {
    assert.equal(
      validateProviderInvoiceInput({
        invoiceNumber: "INV-2026-001",
        providerName: "Meta / Solution Partner",
        billingPeriodStart: "2026-12-01",
        billingPeriodEnd: "2026-12-31",
        providerTotalInr: 1000,
        nexoraMarginTotalInr: 200,
        taxTotalInr: 216,
        nexoraBilledTotalInr: 1416,
        status: "reconciled",
        notes: "December reconciliation verified.",
      }),
      null
    );

    const badInvoice = validateProviderInvoiceInput({
      invoiceNumber: "A",
      providerName: "M",
      billingPeriodStart: "2026-12-31",
      billingPeriodEnd: "2026-12-01",
      providerTotalInr: -1,
      nexoraMarginTotalInr: -1,
      taxTotalInr: -1,
      nexoraBilledTotalInr: -1,
      status: "reconciled",
    });
    assert.ok(badInvoice?.invoiceNumber);
    assert.ok(badInvoice?.providerName);
    assert.ok(badInvoice?.billingPeriodEnd);
    assert.ok(badInvoice?.providerTotalInr);
    assert.ok(badInvoice?.nexoraMarginTotalInr);
    assert.ok(badInvoice?.taxTotalInr);
    assert.ok(badInvoice?.nexoraBilledTotalInr);

    assert.equal(
      validatePricingRateCardInput({
        pricingCategory: "marketing",
        providerCostPaise: 78,
        serviceMarginBps: 2000,
        gstBps: 1800,
      }),
      null
    );

    const badRate = validatePricingRateCardInput({
      pricingCategory: "marketing",
      providerCostPaise: 78.5,
      serviceMarginBps: 10001,
      gstBps: 5001,
    });
    assert.ok(badRate?.providerCostPaise);
    assert.ok(badRate?.serviceMarginBps);
    assert.ok(badRate?.gstBps);
  });
});

describe("Phase 5 Database Schema, Immutability, RLS & Webhook Security Audits", () => {
  it("enforces RLS on all 8 Phase 5 tables, immutable ledger trigger, owner wallet guard, and safe defaults", () => {
    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261225120000_phase5_whatsapp_recharge_billing.sql"
      ),
      "utf8"
    );

    const phase5Tables = [
      "platform_admins",
      "business_subscriptions",
      "whatsapp_pricing_configs",
      "whatsapp_billing_wallets",
      "whatsapp_recharge_orders",
      "whatsapp_wallet_ledger",
      "whatsapp_provider_usage_events",
      "whatsapp_provider_invoices",
    ];

    for (const table of phase5Tables) {
      assert.ok(
        sql.includes(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`),
        `Missing ENABLE ROW LEVEL SECURITY on ${table}`
      );
    }

    // Immutability trigger on whatsapp_wallet_ledger
    assert.ok(sql.includes("trg_whatsapp_wallet_ledger_immutable"));
    assert.ok(sql.includes("BEFORE UPDATE OR DELETE ON public.whatsapp_wallet_ledger"));
    assert.ok(sql.includes("prevent_whatsapp_wallet_ledger_mutation()"));

    // Owner wallet update guard preventing direct client balance / live flag tampering
    assert.ok(sql.includes("guard_wallet_owner_update()"));
    assert.ok(sql.includes("trg_wallet_01_guard_owner_update"));
    assert.ok(sql.includes("BEFORE UPDATE ON public.whatsapp_billing_wallets"));
    assert.ok(sql.includes("NEW.available_balance_paise IS DISTINCT FROM OLD.available_balance_paise"));
    assert.ok(sql.includes("NEW.live_billing_enabled IS DISTINCT FROM OLD.live_billing_enabled"));

    // Safe defaults: live billing off, draft rate cards on
    assert.ok(sql.includes("live_billing_enabled boolean NOT NULL DEFAULT false"));
    assert.ok(sql.includes("is_draft_rate_card boolean NOT NULL DEFAULT true"));
  });

  it("enforces Razorpay webhook verify_jwt=false, HMAC-SHA256 401 fail-closed verification, and PAYMENT_GATEWAY_LIVE_ENABLED guard", () => {
    const configToml = fs.readFileSync(
      path.join(PROJECT_ROOT, "supabase", "config.toml"),
      "utf8"
    );
    assert.match(
      configToml,
      /\[functions\.payment-gateway-webhook\]\s*\r?\nverify_jwt\s*=\s*false/
    );

    const paymentWebhook = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "payment-gateway-webhook",
        "index.ts"
      ),
      "utf8"
    );

    assert.ok(paymentWebhook.includes('req.headers.get("x-razorpay-signature")'));
    assert.ok(paymentWebhook.includes('Deno.env.get("RAZORPAY_WEBHOOK_SECRET")'));
    assert.ok(paymentWebhook.includes("verifyRazorpaySignature"));
    assert.ok(paymentWebhook.includes('{ name: "HMAC", hash: "SHA-256" }'));
    assert.ok(paymentWebhook.includes("status: 401"));
    assert.ok(
      paymentWebhook.includes('Deno.env.get("PAYMENT_GATEWAY_LIVE_ENABLED") === "true"') ||
        paymentWebhook.includes('Deno.env.get("PAYMENT_GATEWAY_LIVE_ENABLED") !== "true"')
    );
    assert.match(paymentWebhook, /Deno\.env\.get\("RAZORPAY_MODE"\).*=== "test"/);
    assert.match(paymentWebhook, /\.rpc\(\s*"apply_verified_razorpay_topup"/);
    assert.match(paymentWebhook, /\.rpc\(\s*"apply_verified_razorpay_refund"/);
    assert.match(paymentWebhook, /\.rpc\(\s*"apply_verified_razorpay_installation_payment"/);
    assert.match(paymentWebhook, /\.rpc\(\s*"apply_verified_razorpay_subscription_event"/);

    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261225120000_phase5_whatsapp_recharge_billing.sql"
      ),
      "utf8"
    );
    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_topup"));
    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_refund"));
    assert.ok(sql.includes("GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_topup"));

    const billingActions = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "billing.ts"),
      "utf8"
    );
    assert.ok(billingActions.includes("createRazorpayRechargeOrderAction"));
    assert.ok(billingActions.includes("isRazorpayCheckoutAllowed()"));
    assert.equal(
      billingActions.includes('.from("whatsapp_wallet_ledger")'),
      false,
      "billing.ts server actions must never insert into whatsapp_wallet_ledger directly"
    );

    const razorpayActions = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "razorpay.ts"),
      "utf8"
    );
    assert.ok(razorpayActions.includes("createInstallationOrderAction"));
    assert.ok(razorpayActions.includes("createMonthlySubscriptionAction"));
    assert.ok(razorpayActions.includes("verifyRazorpayCheckoutSignatureAction"));
    assert.equal(
      razorpayActions.includes('.from("whatsapp_wallet_ledger")'),
      false,
      "razorpay.ts must never credit whatsapp_wallet_ledger from client callbacks"
    );
    assert.equal(
      /\.from\("business_subscriptions"\)\s*\.(?:insert|update|upsert|delete)\(/.test(
        razorpayActions
      ),
      false,
      "razorpay.ts must never mutate business_subscriptions from client callbacks"
    );
  });

  it("preserves STOP opt-out and strictly gates usage_deduction in whatsapp-marketing-webhook", () => {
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

    assert.ok(webhookFn.includes("OPT_OUT_KEYWORDS"));
    assert.ok(webhookFn.includes('"STOP"'));
    assert.ok(webhookFn.includes("marketing_opt_in: false"));
    assert.ok(webhookFn.includes("statusEvent.pricing.billable === true"));
    assert.ok(
      webhookFn.includes('Deno.env.get("WHATSAPP_BILLING_LIVE_ENABLED") === "true"')
    );
    assert.ok(webhookFn.includes("walletRow?.live_billing_enabled === true"));
    assert.ok(webhookFn.includes('entry_type: "usage_deduction"'));
  });

  it("never exposes SUPABASE_SERVICE_ROLE_KEY, RAZORPAY_KEY_SECRET, or RAZORPAY_WEBHOOK_SECRET in billing client UI or src/", () => {
    const billingClientFiles = walkFiles(
      path.join(PROJECT_ROOT, "src", "components", "billing")
    );
    assert.ok(billingClientFiles.length >= 2);

    for (const file of billingClientFiles) {
      const content = fs.readFileSync(file, "utf8");
      assert.match(content, /^["']use client["'];?/m);
      for (const forbidden of [
        "SUPABASE_SERVICE_ROLE_KEY",
        "RAZORPAY_KEY_SECRET",
        "RAZORPAY_WEBHOOK_SECRET",
        "NEXT_PUBLIC_RAZORPAY_KEY_SECRET",
      ]) {
        assert.equal(
          content.includes(forbidden),
          false,
          `${file} must never reference ${forbidden}`
        );
      }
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
    }
  });

  it("keeps NEXORA PRO pricing copy identical across pricing page & billing dashboard and guards one-time installation fee", () => {
    const pricingLib = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "billing", "pricing.ts"),
      "utf8"
    );
    const pricingPage = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "app", "pricing", "page.tsx"),
      "utf8"
    );
    const billingView = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "components",
        "billing",
        "whatsapp-billing-view.tsx"
      ),
      "utf8"
    );
    const razorpayActions = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "razorpay.ts"),
      "utf8"
    );

    assert.ok(pricingLib.includes('planName: "NEXORA PRO"'));
    assert.ok(pricingLib.includes('monthlyPriceLabel: "₹2,499/month"'));
    assert.ok(
      pricingLib.includes(
        'installationTitle: "One-time installation and onboarding fee: ₹10,000."'
      )
    );
    assert.ok(
      pricingLib.includes(
        "WhatsApp API usage: Separate prepaid recharge, managed by Nexora through its approved billing arrangement."
      )
    );

    assert.ok(pricingPage.includes("NEXORA_PRO_PRICING_COPY"));
    assert.ok(billingView.includes("NEXORA_PRO_PRICING_COPY"));
    assert.ok(
      razorpayActions.includes('setupStatus === "paid"') &&
        razorpayActions.includes('setupStatus === "waived"') &&
        razorpayActions.includes("hasSettledInstallationPayment")
    );
  });
});

describe("Phase 5 Client WhatsApp Wallet Visibility & Simplified Plan View", () => {
  it("defaults isClientWhatsAppWalletVisible() and showClientWhatsAppWallet to false unless both env flags are 'true'", () => {
    const billingConfig = loadBillingConfigModule();
    const prevShowWallet = process.env.SHOW_CLIENT_WHATSAPP_WALLET;
    const prevBillingLive = process.env.WHATSAPP_BILLING_LIVE_ENABLED;

    try {
      delete process.env.SHOW_CLIENT_WHATSAPP_WALLET;
      delete process.env.WHATSAPP_BILLING_LIVE_ENABLED;
      assert.equal(billingConfig.isClientWhatsAppWalletVisible(), false);
      assert.equal(
        billingConfig.getBillingPlatformStatus().showClientWhatsAppWallet,
        false
      );

      process.env.SHOW_CLIENT_WHATSAPP_WALLET = "true";
      process.env.WHATSAPP_BILLING_LIVE_ENABLED = "false";
      assert.equal(billingConfig.isClientWhatsAppWalletVisible(), false);
      assert.equal(
        billingConfig.getBillingPlatformStatus().showClientWhatsAppWallet,
        false
      );

      delete process.env.SHOW_CLIENT_WHATSAPP_WALLET;
      process.env.WHATSAPP_BILLING_LIVE_ENABLED = "true";
      assert.equal(billingConfig.isClientWhatsAppWalletVisible(), false);
      assert.equal(
        billingConfig.getBillingPlatformStatus().showClientWhatsAppWallet,
        false
      );

      process.env.SHOW_CLIENT_WHATSAPP_WALLET = "true";
      process.env.WHATSAPP_BILLING_LIVE_ENABLED = "true";
      assert.equal(billingConfig.isClientWhatsAppWalletVisible(), true);
      assert.equal(
        billingConfig.getBillingPlatformStatus().showClientWhatsAppWallet,
        true
      );
    } finally {
      if (prevShowWallet === undefined) {
        delete process.env.SHOW_CLIENT_WHATSAPP_WALLET;
      } else {
        process.env.SHOW_CLIENT_WHATSAPP_WALLET = prevShowWallet;
      }
      if (prevBillingLive === undefined) {
        delete process.env.WHATSAPP_BILLING_LIVE_ENABLED;
      } else {
        process.env.WHATSAPP_BILLING_LIVE_ENABLED = prevBillingLive;
      }
    }
  });

  it("gates wallet, rate-card, and ledger UI behind showWalletSection while rendering simple Subscription & Plan mode", () => {
    const billingView = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "components",
        "billing",
        "whatsapp-billing-view.tsx"
      ),
      "utf8"
    );
    const billingPage = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "app",
        "(dashboard)",
        "dashboard",
        "billing",
        "page.tsx"
      ),
      "utf8"
    );
    const navigation = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "constants", "navigation.ts"),
      "utf8"
    );

    assert.match(
      billingView,
      /const showWalletSection = Boolean\(\s*data\.platformStatus\.showClientWhatsAppWallet\s*\)/
    );
    assert.ok(billingView.includes("NEXORA_PRO_PRICING_COPY"));
    assert.ok(billingView.includes('"Nexora Pro Plan"'));
    assert.ok(billingView.includes("Subscription &amp; Setup Payment History"));

    // Wallet KPI, rate card, and ledger sections must sit inside the showWalletSection branch
    const branchStart = billingView.indexOf("{showWalletSection ? (");
    const simpleModeMarker = billingView.indexOf(
      "Subscription &amp; Setup Payment History"
    );
    assert.ok(branchStart > -1 && simpleModeMarker > branchStart);

    const walletSectionSlice = billingView.slice(branchStart, simpleModeMarker);
    assert.ok(walletSectionSlice.includes("Available Balance"));
    assert.ok(walletSectionSlice.includes("Transparent Per-Message Rate Card"));
    assert.ok(walletSectionSlice.includes("Immutable Transaction Ledger"));

    // Navigation & page metadata preserve simplified Subscription & Plan labelling
    assert.ok(billingPage.includes('title: "Subscription & Plan"'));
    assert.ok(navigation.includes('label: "Subscription"'));
  });
});

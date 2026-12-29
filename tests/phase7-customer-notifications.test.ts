import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { NEXORA_PRO_PRICING_COPY } from "../src/lib/billing/pricing";
import type { CustomerNotificationChannel } from "../src/types/database";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

interface PostWashModule {
  normalizeCustomerAlertPhone: (rawPhone: string) => string | null;
  buildPostWashAlertMessage: (input: {
    businessName: string;
    customerName?: string | null;
    serviceName?: string | null;
    vehicleNumber?: string | null;
    vehicleModel?: string | null;
    balanceDue?: number | null;
    currency?: string | null;
  }) => string;
  buildWhatsAppQuickSendUrl: (
    rawPhone: string,
    message: string
  ) => string | null;
  buildSmsQuickSendUrl: (rawPhone: string, message: string) => string | null;
  buildPostWashQuickActionUrl: (
    channel: CustomerNotificationChannel,
    rawPhone: string,
    message: string
  ) => string | null;
}

interface SmsModule {
  getSmsProviderStatus: () => {
    liveEnabled: boolean;
    configured: boolean;
    provider: string | null;
  };
  sendCustomerSmsNotification: (params: {
    phone: string;
    message: string;
  }) => Promise<{
    ok: boolean;
    skipped?: boolean;
    provider?: string;
    messageId?: string;
    error?: string;
  }>;
}

/**
 * Loads TypeScript modules from `src/` (including `@/` path aliases and `server-only`
 * modules) for offline unit testing without modifying `tsconfig.test.json`.
 */
function loadServerTsModule<T>(relativePathFromRoot: string): T {
  const cache = new Map<string, Record<string, unknown>>();

  const loadFile = (absPath: string): Record<string, unknown> => {
    const normalized = path.normalize(absPath);
    const cached = cache.get(normalized);
    if (cached) return cached;

    const source = fs.readFileSync(normalized, "utf8");
    const transpiled = ts.transpileModule(source, {
      fileName: normalized,
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    });

    const moduleRecord: { exports: Record<string, unknown> } = { exports: {} };
    cache.set(normalized, moduleRecord.exports);

    const nativeRequire = createRequire(normalized);
    const localRequire = (specifier: string): unknown => {
      if (specifier === "server-only") {
        return {};
      }
      if (specifier.startsWith("@/")) {
        const target = path.join(PROJECT_ROOT, "src", specifier.slice(2));
        if (fs.existsSync(`${target}.ts`)) return loadFile(`${target}.ts`);
        if (fs.existsSync(`${target}.tsx`)) return loadFile(`${target}.tsx`);
        if (fs.existsSync(path.join(target, "index.ts"))) {
          return loadFile(path.join(target, "index.ts"));
        }
      }
      if (specifier.startsWith("./") || specifier.startsWith("../")) {
        const target = path.resolve(path.dirname(normalized), specifier);
        if (fs.existsSync(`${target}.ts`)) return loadFile(`${target}.ts`);
        if (fs.existsSync(`${target}.tsx`)) return loadFile(`${target}.tsx`);
        if (fs.existsSync(path.join(target, "index.ts"))) {
          return loadFile(path.join(target, "index.ts"));
        }
      }
      return nativeRequire(specifier);
    };

    const fn = vm.runInThisContext(
      `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
      { filename: normalized }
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
      normalized,
      path.dirname(normalized)
    );
    cache.set(normalized, moduleRecord.exports);
    return moduleRecord.exports;
  };

  return loadFile(path.join(PROJECT_ROOT, relativePathFromRoot)) as T;
}

const postWashMod = loadServerTsModule<PostWashModule>(
  "src/lib/notifications/post-wash.ts"
);
const smsMod = loadServerTsModule<SmsModule>("src/lib/notifications/sms.ts");

describe("Phase 7 Post-Wash Phone Normalization", () => {
  it("normalizes bare 10-digit Indian [6-9]\\d{9} numbers to +91...", () => {
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("9876543210"),
      "+919876543210"
    );
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("6123456789"),
      "+916123456789"
    );
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone(" 98765 43210 "),
      "+919876543210"
    );
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("(789) 012-3456"),
      "+917890123456"
    );
  });

  it("preserves valid international E.164 and 00-prefixed numbers", () => {
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("+91 98765 43210"),
      "+919876543210"
    );
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("+1 (555) 234-5678"),
      "+15552345678"
    );
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("0044 7700 900123"),
      "+447700900123"
    );
  });

  it("rejects invalid strings, leading-zero numbers, non-[6-9] 10-digit numbers, and javascript: URIs", () => {
    assert.equal(postWashMod.normalizeCustomerAlertPhone(""), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("   "), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("09876543210"), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("0123456789"), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("5876543210"), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("+0123456789"), null);
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("javascript:alert(1)"),
      null
    );
    assert.equal(postWashMod.normalizeCustomerAlertPhone("12345"), null);
    assert.equal(postWashMod.normalizeCustomerAlertPhone("not-a-phone"), null);
    assert.equal(
      postWashMod.normalizeCustomerAlertPhone("+919876543210123456"),
      null
    );
  });
});

describe("Phase 7 Post-Wash Alert Message Builder", () => {
  it("includes customer name, vehicle model/plate, service name, business name, and balance due when > 0", () => {
    const message = postWashMod.buildPostWashAlertMessage({
      businessName: "Sparkle Auto Spa",
      customerName: "Rahul Sharma",
      serviceName: "Exterior Foam Wash",
      vehicleModel: "Hyundai Creta",
      vehicleNumber: "KL 17 AB 1234",
      balanceDue: 499,
      currency: "INR",
    });

    assert.ok(message.includes("Rahul Sharma"));
    assert.ok(message.includes("Hyundai Creta (KL 17 AB 1234)"));
    assert.ok(message.includes("Exterior Foam Wash"));
    assert.ok(message.includes("Sparkle Auto Spa"));
    assert.ok(message.includes("Balance due:"));
    assert.ok(message.includes("499.00"));
    assert.ok(message.length <= 300);
  });

  it("omits balance due when balance is 0, negative, null, or NaN", () => {
    for (const balanceDue of [0, -50, null, undefined, Number.NaN]) {
      const msg = postWashMod.buildPostWashAlertMessage({
        businessName: "Sparkle Auto Spa",
        customerName: "Aarav",
        serviceName: "Full Detailing",
        vehicleNumber: "MH12AB9999",
        balanceDue,
        currency: "INR",
      });
      assert.equal(msg.includes("Balance due:"), false);
      assert.ok(msg.includes("your vehicle (MH12AB9999)"));
      assert.ok(msg.length <= 300);
    }
  });

  it("caps message length at <= 300 characters even with very long inputs", () => {
    const message = postWashMod.buildPostWashAlertMessage({
      businessName: "Super Long Luxury Automotive Spa & Detailing Center Pvt Ltd",
      customerName: "Alexandar Bartholomew Christopher Montgomery",
      serviceName:
        "Ultimate Ceramic Coating + Interior Deep Steam Sanitization + Engine Bay Detailing",
      vehicleModel: "Mercedes-Benz AMG G63 Brabus Edition",
      vehicleNumber: "KA-01-MM-9999-SPECIAL",
      balanceDue: 12999.99,
      currency: "INR",
    });

    assert.ok(message.length <= 300);
    assert.ok(message.length > 0);
  });
});

describe("Phase 7 Single-Channel Quick-Send URLs", () => {
  it("builds strict https://wa.me/<digits>?text=... URLs and rejects invalid phones", () => {
    const url = postWashMod.buildWhatsAppQuickSendUrl(
      "9876543210",
      "Your car is ready!"
    );
    assert.equal(
      url,
      "https://wa.me/919876543210?text=Your%20car%20is%20ready!"
    );

    assert.equal(
      postWashMod.buildWhatsAppQuickSendUrl("javascript:alert(1)", "Hi"),
      null
    );
    assert.equal(
      postWashMod.buildWhatsAppQuickSendUrl("0987654321", "Hi"),
      null
    );
    assert.equal(postWashMod.buildWhatsAppQuickSendUrl("", "Hi"), null);
  });

  it("builds strict sms:+...?body=... URLs and rejects invalid phones", () => {
    const url = postWashMod.buildSmsQuickSendUrl(
      "+91 98765 43210",
      "Pickup ready & paid"
    );
    assert.equal(
      url,
      "sms:+919876543210?body=Pickup%20ready%20%26%20paid"
    );

    assert.equal(
      postWashMod.buildSmsQuickSendUrl("javascript:alert(1)", "Hi"),
      null
    );
    assert.equal(postWashMod.buildSmsQuickSendUrl("5123456789", "Hi"), null);
  });

  it("routes buildPostWashQuickActionUrl strictly according to single selected channel", () => {
    const waUrl = postWashMod.buildPostWashQuickActionUrl(
      "whatsapp",
      "9876543210",
      "Ready"
    );
    assert.equal(waUrl, "https://wa.me/919876543210?text=Ready");

    const smsUrl = postWashMod.buildPostWashQuickActionUrl(
      "sms",
      "9876543210",
      "Ready"
    );
    assert.equal(smsUrl, "sms:+919876543210?body=Ready");

    assert.equal(
      postWashMod.buildPostWashQuickActionUrl(
        "email" as unknown as CustomerNotificationChannel,
        "9876543210",
        "Ready"
      ),
      null
    );
    assert.equal(
      postWashMod.buildPostWashQuickActionUrl(
        "whatsapp",
        "javascript:alert(1)",
        "Ready"
      ),
      null
    );
    assert.equal(
      postWashMod.buildPostWashQuickActionUrl(
        "sms",
        "javascript:alert(1)",
        "Ready"
      ),
      null
    );
  });
});

describe("Phase 7 SMS Gateway Fail-Closed Behavior", () => {
  const SMS_ENV_KEYS = [
    "SMS_LIVE_ENABLED",
    "SMS_PROVIDER",
    "SMS_API_KEY",
    "SMS_SENDER_ID",
    "SMS_DLT_TEMPLATE_ID",
  ] as const;

  let savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    savedEnv = {};
    for (const key of SMS_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of SMS_ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
  });

  it("fails closed when SMS_LIVE_ENABLED !== 'true' even if provider env vars exist", async () => {
    process.env.SMS_LIVE_ENABLED = "false";
    process.env.SMS_PROVIDER = "msg91";
    process.env.SMS_API_KEY = "secret-api-key";
    process.env.SMS_SENDER_ID = "NEXORA";
    process.env.SMS_DLT_TEMPLATE_ID = "1207160000000000000";

    const status = smsMod.getSmsProviderStatus();
    assert.deepEqual(status, {
      liveEnabled: false,
      configured: true,
      provider: "msg91",
    });
    assert.equal(JSON.stringify(status).includes("secret-api-key"), false);
    assert.equal(JSON.stringify(status).includes("1207160000000000000"), false);

    const res = await smsMod.sendCustomerSmsNotification({
      phone: "9876543210",
      message: "Your vehicle is ready for pickup.",
    });
    assert.equal(res.ok, false);
    assert.equal(res.skipped, true);
  });

  it("fails closed when SMS_LIVE_ENABLED === 'true' but provider credentials are missing or unsupported", async () => {
    process.env.SMS_LIVE_ENABLED = "true";
    process.env.SMS_PROVIDER = "fast2sms";
    process.env.SMS_API_KEY = "key-only";
    // Missing SMS_SENDER_ID and SMS_DLT_TEMPLATE_ID

    const missingStatus = smsMod.getSmsProviderStatus();
    assert.deepEqual(missingStatus, {
      liveEnabled: true,
      configured: false,
      provider: "fast2sms",
    });

    const missingRes = await smsMod.sendCustomerSmsNotification({
      phone: "+919876543210",
      message: "Your vehicle is ready.",
    });
    assert.equal(missingRes.ok, false);
    assert.equal(missingRes.skipped, true);

    // Unsupported provider name must also fail closed
    process.env.SMS_PROVIDER = "unknown_provider";
    process.env.SMS_SENDER_ID = "NEXORA";
    process.env.SMS_DLT_TEMPLATE_ID = "1207160000000000001";

    const unsupportedStatus = smsMod.getSmsProviderStatus();
    assert.deepEqual(unsupportedStatus, {
      liveEnabled: true,
      configured: false,
      provider: null,
    });

    const unsupportedRes = await smsMod.sendCustomerSmsNotification({
      phone: "+919876543210",
      message: "Your vehicle is ready.",
    });
    assert.equal(unsupportedRes.ok, false);
    assert.equal(unsupportedRes.skipped, true);
  });

  it("rejects invalid customer phone numbers before calling any external SMS API", async () => {
    process.env.SMS_LIVE_ENABLED = "true";
    process.env.SMS_PROVIDER = "msg91";
    process.env.SMS_API_KEY = "secret-api-key";
    process.env.SMS_SENDER_ID = "NEXORA";
    process.env.SMS_DLT_TEMPLATE_ID = "1207160000000000000";

    const res = await smsMod.sendCustomerSmsNotification({
      phone: "javascript:alert(1)",
      message: "Your vehicle is ready.",
    });
    assert.equal(res.ok, false);
    assert.equal(res.skipped, undefined);
    assert.equal(res.provider, "msg91");
  });
});

describe("Phase 7 Static, Migration & Pricing Integrity Assertions", () => {
  it("verifies Phase 7 SQL migration schema, RLS policies, and legacy weekly report disablement", () => {
    const migrationPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261229230000_phase7_single_channel_post_wash_alerts.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    assert.ok(sql.includes("customer_notification_channel"));
    assert.ok(sql.includes("CHECK (customer_notification_channel IN ('whatsapp', 'sms'))"));
    assert.ok(sql.includes("post_wash_alert_enabled"));
    assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS public.customer_notification_logs"));
    assert.ok(
      sql.includes("ALTER TABLE public.customer_notification_logs ENABLE ROW LEVEL SECURITY;")
    );
    assert.ok(sql.includes("FROM public.business_members bm"));
    assert.ok(sql.includes("customer_notification_logs_select_member"));
    assert.ok(sql.includes("customer_notification_logs_insert_member"));
    assert.ok(sql.includes("UPDATE public.whatsapp_report_settings"));
    assert.ok(sql.includes("SET enabled = false"));
  });

  it("verifies send-daily-whatsapp-reports edge function retires cleanly unless ENABLE_WEEKLY_OWNER_REPORTS === 'true'", () => {
    const edgeFnPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "functions",
      "send-daily-whatsapp-reports",
      "index.ts"
    );
    const src = fs.readFileSync(edgeFnPath, "utf8");

    assert.ok(
      src.includes('Deno.env.get("ENABLE_WEEKLY_OWNER_REPORTS") !== "true"')
    );
    assert.ok(src.includes("retired: true"));
    assert.ok(src.includes("skipped: true"));
  });

  it("verifies BookingsView, ReportsView, WhatsAppSettingsForm, and marketing action enforce single-channel lock & retire weekly owner reports", () => {
    const bookingsViewSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "components", "bookings", "bookings-view.tsx"),
      "utf8"
    );
    assert.ok(bookingsViewSrc.includes("notificationChannel"));
    assert.ok(bookingsViewSrc.includes("buildPostWashQuickActionUrl"));
    assert.ok(bookingsViewSrc.includes("Send WhatsApp Alert"));
    assert.ok(bookingsViewSrc.includes("Send SMS Alert"));

    const reportsViewSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "components", "reports", "reports-view.tsx"),
      "utf8"
    );
    assert.ok(reportsViewSrc.includes("Download Sales Report"));
    assert.ok(reportsViewSrc.includes("buildSalesReportCsv"));
    assert.equal(reportsViewSrc.includes("WhatsApp Report"), false);
    assert.equal(reportsViewSrc.includes("Weekly"), false);
    assert.equal(reportsViewSrc.includes("whatsapp_report"), false);

    const waSettingsSrc = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "components",
        "settings",
        "whatsapp-settings-form.tsx"
      ),
      "utf8"
    );
    assert.ok(waSettingsSrc.includes("CustomerChannelSelector"));
    assert.ok(
      waSettingsSrc.includes("updateCustomerNotificationChannelAction")
    );
    assert.ok(waSettingsSrc.includes('channel === "whatsapp" ?'));
    assert.equal(waSettingsSrc.includes("deliveryDayOfWeek"), false);
    assert.equal(waSettingsSrc.includes("consentGranted"), false);
    assert.equal(waSettingsSrc.includes("Weekly Report"), false);

    const marketingActionSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "marketing.ts"),
      "utf8"
    );
    assert.ok(
      marketingActionSrc.includes(
        'prefsRow?.customer_notification_channel === "sms"'
      )
    );
  });

  it("preserves public pricing (NEXORA_PRO_PRICING_COPY, ₹2,499/month, ₹10,000 one-time setup) on /pricing", () => {
    assert.equal(NEXORA_PRO_PRICING_COPY.planName, "NEXORA PRO");
    assert.equal(NEXORA_PRO_PRICING_COPY.monthlyPriceLabel, "₹2,499/month");
    assert.ok(NEXORA_PRO_PRICING_COPY.installationTitle.includes("₹10,000"));
    assert.ok(
      NEXORA_PRO_PRICING_COPY.preCheckoutDisclosure.includes("₹2,499/month")
    );
    assert.ok(
      NEXORA_PRO_PRICING_COPY.preCheckoutDisclosure.includes("₹10,000")
    );

    const pricingPageSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "app", "pricing", "page.tsx"),
      "utf8"
    );
    assert.ok(pricingPageSrc.includes("NEXORA_PRO_PRICING_COPY.planName"));
    assert.ok(
      pricingPageSrc.includes("NEXORA_PRO_PRICING_COPY.monthlyPriceLabel")
    );
    assert.ok(
      pricingPageSrc.includes("NEXORA_PRO_PRICING_COPY.installationTitle")
    );
    assert.ok(pricingPageSrc.includes("₹10,000"));
  });

  it("replaces Promotions (/dashboard/marketing) with WhatsApp & SMS (/dashboard/settings/whatsapp) in sidebar navigation and excludes it from Settings active state", () => {
    const navMod = loadServerTsModule<{
      DASHBOARD_NAV_ITEMS: Array<{
        id: string;
        label: string;
        href: string;
        icon: string;
        section: string;
      }>;
    }>("src/lib/constants/navigation.ts");

    const whatsappNavItem = navMod.DASHBOARD_NAV_ITEMS.find(
      (item) => item.label === "WhatsApp & SMS"
    );
    assert.ok(whatsappNavItem);
    assert.equal(whatsappNavItem.href, "/dashboard/settings/whatsapp");
    assert.equal(whatsappNavItem.icon, "message-square");

    assert.equal(
      navMod.DASHBOARD_NAV_ITEMS.some((item) => item.label === "Promotions"),
      false
    );
    assert.equal(
      navMod.DASHBOARD_NAV_ITEMS.some(
        (item) => item.href === "/dashboard/marketing"
      ),
      false
    );

    const dashboardShellSrc = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "src",
        "components",
        "dashboard",
        "dashboard-shell.tsx"
      ),
      "utf8"
    );
    assert.match(
      dashboardShellSrc,
      /function isWhatsAppSettingsRoute\(pathname: string\): boolean[\s\S]*?pathname === "\/dashboard\/settings\/whatsapp"[\s\S]*?pathname\.startsWith\("\/dashboard\/settings\/whatsapp\/"\)/
    );
    assert.match(
      dashboardShellSrc,
      /if \(href === "\/dashboard\/settings" && isWhatsAppSettingsRoute\(pathname\)\) \{\s*return false;\s*\}/
    );
  });
});

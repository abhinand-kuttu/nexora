import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {
  isValidTimezone,
  normalizeWhatsAppPhone,
  validateWhatsAppSettingsInput,
} from "../src/lib/validation";
import {
  buildScheduledReportIdempotencyKey,
  buildWhatsAppTemplateParameters,
  calculateDailyWhatsAppReport,
  calculateWeeklyWhatsAppReport,
  computeNextRetryIso,
  getLocalClockInTimezone,
  getWeeklyDateRange,
  isDailyReportDueNow,
  isRetryableMetaFailure,
  isWeeklyReportDueNow,
} from "../src/lib/whatsapp/report-format";
import type {
  WhatsAppDiscoveredPhoneNumber,
  WhatsAppDiscoveredWaba,
} from "../src/types/nexora";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

interface WhatsAppCryptoModule {
  encryptWhatsAppTokenWithSecret: (
    plainToken: string,
    secret: string
  ) => {
    encryptedAccessToken: string;
    tokenIv: string;
    tokenAuthTag: string;
  };
  decryptWhatsAppTokenWithSecret: (
    payload: {
      encryptedAccessToken: string;
      tokenIv: string;
      tokenAuthTag: string;
    },
    secret: string
  ) => string;
}

interface WhatsAppOAuthStatePayload {
  nonce: string;
  businessId: string;
  userId: string;
  issuedAt: number;
}

interface WhatsAppOAuthModule {
  isWhatsAppIntegrationPaused: () => boolean;
  createSignedOAuthStateWithSecret: (
    params: {
      businessId: string;
      userId: string;
      nonce?: string;
      issuedAt?: number;
    },
    secret: string
  ) => { state: string; payload: WhatsAppOAuthStatePayload };
  verifySignedOAuthStateWithSecret: (
    state: string,
    secret: string,
    expected: {
      businessId: string;
      userId: string;
      nonce?: string;
      nowMs?: number;
      maxAgeMs?: number;
    }
  ) => WhatsAppOAuthStatePayload | null;
  resolveMatchedWhatsAppAccount: (
    accounts: WhatsAppDiscoveredWaba[],
    hintWabaId?: string,
    hintPhoneNumberId?: string,
    hintBusinessId?: string
  ) => {
    waba: WhatsAppDiscoveredWaba;
    phone: WhatsAppDiscoveredPhoneNumber;
  } | null;
}

/**
 * Loads server-only TypeScript modules from `src/` for offline unit testing
 * without modifying `tsconfig.test.json` or bypassing Next.js `server-only` in app builds.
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

describe("Phase 3 WhatsApp Settings & Consent Validation", () => {
  it("normalizes E.164 WhatsApp numbers and rejects malformed or prefixless numbers", () => {
    assert.equal(normalizeWhatsAppPhone("+91 98765 43210"), "+919876543210");
    assert.equal(normalizeWhatsAppPhone("001 (555) 234-5678"), "+15552345678");
    assert.equal(normalizeWhatsAppPhone("6282311313"), null);
    assert.equal(normalizeWhatsAppPhone("12345"), null);
    assert.equal(normalizeWhatsAppPhone("not-a-phone"), null);
  });

  it("enforces explicit owner consent and valid schedule fields before enabling", () => {
    // Missing consent when enabled must fail
    const missingConsent = validateWhatsAppSettingsInput({
      enabled: true,
      recipientNumber: "+919876543210",
      deliveryTime: "21:00",
      timezone: "Asia/Kolkata",
      consentGranted: false,
    });
    assert.ok(missingConsent?.consentGranted);

    // Invalid timezone must fail
    assert.equal(isValidTimezone("Mars/Olympus"), false);
    const badTz = validateWhatsAppSettingsInput({
      enabled: true,
      recipientNumber: "+919876543210",
      deliveryTime: "21:00",
      timezone: "Invalid/Zone",
      consentGranted: true,
    });
    assert.ok(badTz?.timezone);

    // Valid default 9:00 PM Asia/Kolkata configuration passes
    assert.equal(
      validateWhatsAppSettingsInput({
        enabled: true,
        recipientNumber: "+91 98765 43210",
        deliveryTime: "21:00",
        timezone: "Asia/Kolkata",
        consentGranted: true,
      }),
      null
    );
  });
});

describe("Phase 3 Timezone, DST & Schedule Evaluation", () => {
  it("evaluates due delivery times in Asia/Kolkata and handles changing delivery times", () => {
    // 2026-12-16T15:29:00Z = 20:59 IST (+05:30) -> NOT due for 21:00
    const before9pm = new Date("2026-12-16T15:29:00.000Z");
    const checkBefore = isDailyReportDueNow(before9pm, "Asia/Kolkata", "21:00");
    assert.equal(checkBefore.localClock.dateIso, "2026-12-16");
    assert.equal(checkBefore.localClock.timeHHMM, "20:59");
    assert.equal(checkBefore.due, false);

    // Changing delivery time to 20:45 makes 20:59 IST due
    assert.equal(
      isDailyReportDueNow(before9pm, "Asia/Kolkata", "20:45").due,
      true
    );

    // 2026-12-16T15:30:00Z = 21:00 IST (+05:30) -> DUE for 21:00
    const at9pm = new Date("2026-12-16T15:30:00.000Z");
    const checkAt = isDailyReportDueNow(at9pm, "Asia/Kolkata", "21:00");
    assert.equal(checkAt.localClock.timeHHMM, "21:00");
    assert.equal(checkAt.due, true);
  });

  it("handles Daylight Saving Time transitions automatically (America/New_York)", () => {
    // Winter (EST, UTC-5): 2026-01-15T20:00 EST == 2026-01-16T01:00:00Z
    const winterClock = getLocalClockInTimezone(
      new Date("2026-01-16T01:00:00.000Z"),
      "America/New_York"
    );
    assert.equal(winterClock.dateIso, "2026-01-15");
    assert.equal(winterClock.timeHHMM, "20:00");

    // Summer (EDT, UTC-4): 2026-07-15T20:00 EDT == 2026-07-16T00:00:00Z
    const summerClock = getLocalClockInTimezone(
      new Date("2026-07-16T00:00:00.000Z"),
      "America/New_York"
    );
    assert.equal(summerClock.dateIso, "2026-07-15");
    assert.equal(summerClock.timeHHMM, "20:00");

    assert.equal(
      isDailyReportDueNow(
        new Date("2026-07-16T01:00:00.000Z"),
        "America/New_York",
        "21:00"
      ).due,
      true
    );
  });

  it("generates deterministic one-per-day idempotency keys per business & local date", () => {
    const bizA = "11111111-1111-4111-8111-111111111111";
    const bizB = "22222222-2222-4222-8222-222222222222";
    assert.equal(
      buildScheduledReportIdempotencyKey(bizA, "2026-12-16"),
      "daily:11111111-1111-4111-8111-111111111111:2026-12-16"
    );
    assert.notEqual(
      buildScheduledReportIdempotencyKey(bizA, "2026-12-16"),
      buildScheduledReportIdempotencyKey(bizB, "2026-12-16")
    );
    assert.notEqual(
      buildScheduledReportIdempotencyKey(bizA, "2026-12-16"),
      buildScheduledReportIdempotencyKey(bizA, "2026-12-17")
    );
  });

  it("evaluates weekly delivery day & time in Asia/Kolkata without triggering on other days", () => {
    // 2026-12-20 is a Sunday. 2026-12-20T15:30:00Z = 21:00 IST on Sunday (dayOfWeek = 0)
    const sunday9pmIst = new Date("2026-12-20T15:30:00.000Z");
    const dueSunday = isWeeklyReportDueNow(sunday9pmIst, "Asia/Kolkata", 0, "21:00");
    assert.equal(dueSunday.localClock.dayOfWeek, 0);
    assert.equal(dueSunday.due, true);

    // Must NOT trigger for Monday (1) on Sunday night
    assert.equal(
      isWeeklyReportDueNow(sunday9pmIst, "Asia/Kolkata", 1, "21:00").due,
      false
    );
  });
});

describe("Phase 3 Daily Report Calculation & Template Payload", () => {
  it("computes revenue ONLY from actual payments collected on the report date", () => {
    const report = calculateDailyWhatsAppReport({
      businessId: "11111111-1111-4111-8111-111111111111",
      businessName: "Apex Auto Spa",
      currency: "INR",
      timezone: "Asia/Kolkata",
      reportDate: "2026-12-16",
      bookings: [
        // Active booking today ($1000), $400 paid today -> $600 outstanding
        {
          id: "b1",
          booking_date: "2026-12-16",
          status: "completed",
          total_amount: 1000,
          amount_paid: 400,
        },
        // Unpaid booking today ($800) -> $0 revenue collected, $800 outstanding
        {
          id: "b2",
          booking_date: "2026-12-16",
          status: "confirmed",
          total_amount: 800,
          amount_paid: 0,
        },
        // Cancelled booking today ($500) -> excluded from totals & outstanding
        {
          id: "b3",
          booking_date: "2026-12-16",
          status: "cancelled",
          total_amount: 500,
          amount_paid: 0,
        },
        // Previous day booking partially paid ($600 total, $450 paid) -> $150 outstanding
        {
          id: "b4",
          booking_date: "2026-12-15",
          status: "completed",
          total_amount: 600,
          amount_paid: 450,
        },
      ],
      customers: [
        // 2026-12-16T18:20:00Z = 2026-12-16T23:50:00+05:30 (Dec 16 in IST!)
        { id: "c1", created_at: "2026-12-16T18:20:00.000Z" },
        // 2026-12-16T19:00:00Z = 2026-12-17T00:30:00+05:30 (Dec 17 in IST -> excluded!)
        { id: "c2", created_at: "2026-12-16T19:00:00.000Z" },
      ],
      payments: [
        // Dec 16 IST collection: 400 UPI
        {
          id: "p1",
          amount: 400,
          payment_method: "upi",
          payment_date: "2026-12-16T14:00:00.000Z",
        },
        // Dec 16 IST collection from yesterday's booking b4: 150 Cash
        {
          id: "p2",
          amount: 150,
          payment_method: "cash",
          payment_date: "2026-12-16T16:00:00.000Z",
        },
        // Dec 15 IST collection: 300 Card -> excluded from Dec 16 revenue collected
        {
          id: "p3",
          amount: 300,
          payment_method: "card",
          payment_date: "2026-12-15T10:00:00.000Z",
        },
      ],
    });

    assert.equal(report.totalBookings, 2);
    assert.equal(report.completedBookings, 1);
    assert.equal(report.newCustomers, 1);
    assert.equal(report.totalRevenueCollected, 550);
    assert.equal(report.totalOutstandingPayments, 1550);
    assert.equal(report.transactionCount, 2);
    assert.equal(report.paymentMethodBreakdown.upi, 400);
    assert.equal(report.paymentMethodBreakdown.cash, 150);
    assert.equal(report.paymentMethodBreakdown.card, 0);

    const templateParams = buildWhatsAppTemplateParameters(report);
    assert.equal(templateParams.length, 9);
    assert.equal(templateParams[0], "Apex Auto Spa");
  });

  it("classifies temporary vs permanent Meta Cloud API failures and computes retry backoff", () => {
    // Temporary rate limit or server failures are eligible for retry
    assert.equal(isRetryableMetaFailure(429), true);
    assert.equal(isRetryableMetaFailure(503), true);
    assert.equal(isRetryableMetaFailure(400, 130429), true);

    // Invalid auth token / invalid template / bad recipient are non-retryable
    assert.equal(isRetryableMetaFailure(401, 190), false);
    assert.equal(isRetryableMetaFailure(400, 132000), false);

    // Retry backoff advances cleanly (5m for attempt 1, capped at 30m)
    const baseMs = Date.parse("2026-12-16T15:30:00.000Z");
    assert.equal(
      computeNextRetryIso(1, baseMs),
      "2026-12-16T15:35:00.000Z"
    );
    assert.equal(
      computeNextRetryIso(10, baseMs),
      "2026-12-16T16:00:00.000Z"
    );
  });

  it("aggregates Monday–Sunday weekly bookings, customers, and collected payments strictly within the Mon–Sun window", () => {
    // Sunday 2026-12-20 spans Monday 2026-12-14 .. Sunday 2026-12-20 inclusive
    const weekly = calculateWeeklyWhatsAppReport({
      businessId: "11111111-1111-4111-8111-111111111111",
      businessName: "Apex Auto Spa",
      currency: "INR",
      timezone: "Asia/Kolkata",
      reportDate: "2026-12-20",
      bookings: [
        {
          id: "w1",
          booking_date: "2026-12-14", // Monday start -> included
          status: "completed",
          total_amount: 1000,
          amount_paid: 1000,
        },
        {
          id: "w2",
          booking_date: "2026-12-20", // Sunday end -> included
          status: "confirmed",
          total_amount: 500,
          amount_paid: 200,
        },
        {
          id: "old",
          booking_date: "2026-12-13", // Prior Sunday -> excluded from Mon–Sun bookings
          status: "completed",
          total_amount: 800,
          amount_paid: 500,
        },
      ],
      customers: [
        { id: "c1", created_at: "2026-12-18T10:00:00.000Z" },
        { id: "c-old", created_at: "2026-12-13T10:00:00.000Z" },
      ],
      payments: [
        {
          id: "p1",
          amount: 1000,
          payment_method: "upi",
          payment_date: "2026-12-14T12:00:00.000Z",
        },
        {
          id: "p2",
          amount: 200,
          payment_method: "cash",
          payment_date: "2026-12-20T11:00:00.000Z",
        },
        {
          id: "p-old",
          amount: 500,
          payment_method: "card",
          payment_date: "2026-12-13T10:00:00.000Z",
        },
      ],
    });

    assert.equal(weekly.periodStart, "2026-12-14");
    assert.equal(weekly.reportDate, "2026-12-20");
    assert.equal(weekly.frequency, "weekly");
    assert.equal(weekly.totalBookings, 2);
    assert.equal(weekly.completedBookings, 1);
    assert.equal(weekly.newCustomers, 1);
    assert.equal(weekly.totalRevenueCollected, 1200);
    assert.equal(weekly.totalOutstandingPayments, 600);
    assert.equal(weekly.transactionCount, 2);
    assert.equal(weekly.paymentMethodBreakdown.upi, 1000);
    assert.equal(weekly.paymentMethodBreakdown.cash, 200);
    assert.equal(weekly.paymentMethodBreakdown.card, 0);

    // Mid-week call (e.g. Tuesday 2026-12-22) must snap to previous Mon–Sun (2026-12-14 .. 2026-12-20)
    // and exclude partial current-week Mon/Tue payments & bookings
    const midWeekWeekly = calculateWeeklyWhatsAppReport({
      businessId: "11111111-1111-4111-8111-111111111111",
      businessName: "Apex Auto Spa",
      currency: "INR",
      timezone: "Asia/Kolkata",
      reportDate: "2026-12-22",
      bookings: [
        {
          id: "w1",
          booking_date: "2026-12-14",
          status: "completed",
          total_amount: 1000,
          amount_paid: 1000,
        },
        {
          id: "next-week-tue",
          booking_date: "2026-12-22",
          status: "completed",
          total_amount: 900,
          amount_paid: 900,
        },
      ],
      customers: [
        { id: "c1", created_at: "2026-12-20T12:00:00.000Z" },
        { id: "c-next", created_at: "2026-12-22T12:00:00.000Z" },
      ],
      payments: [
        {
          id: "p1",
          amount: 1000,
          payment_method: "upi",
          payment_date: "2026-12-14T12:00:00.000Z",
        },
        {
          id: "p-next",
          amount: 900,
          payment_method: "cash",
          payment_date: "2026-12-22T12:00:00.000Z",
        },
      ],
    });
    assert.equal(midWeekWeekly.periodStart, "2026-12-14");
    assert.equal(midWeekWeekly.reportDate, "2026-12-20");
    assert.equal(midWeekWeekly.totalBookings, 1);
    assert.equal(midWeekWeekly.newCustomers, 1);
    assert.equal(midWeekWeekly.totalRevenueCollected, 1000);
  });
});

describe("Phase 3 SQL RLS, Cron & Security Audit", () => {
  it("enforces RLS, consent constraint, daily uniqueness, and keeps Meta tokens out of client code", () => {
    const schemaPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261216220000_phase3_whatsapp_reports.sql"
    );
    const schemaSql = fs.readFileSync(schemaPath, "utf8");

    assert.ok(
      schemaSql.includes(
        "ALTER TABLE public.whatsapp_report_settings ENABLE ROW LEVEL SECURITY;"
      )
    );
    assert.ok(
      schemaSql.includes(
        "ALTER TABLE public.whatsapp_report_logs ENABLE ROW LEVEL SECURITY;"
      )
    );
    assert.ok(schemaSql.includes("chk_whatsapp_enabled_requires_consent_and_number"));
    assert.ok(schemaSql.includes("uq_whatsapp_report_logs_idempotency"));
    assert.ok(schemaSql.includes("uq_whatsapp_daily_report_scheduled_once"));
    assert.ok(schemaSql.includes("has_business_role(business_id, ARRAY['owner', 'admin'])"));

    const cronPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261216220500_phase3_whatsapp_cron.sql"
    );
    const cronSql = fs.readFileSync(cronPath, "utf8");
    assert.ok(cronSql.includes("pg_cron"));
    assert.ok(cronSql.includes("cron.schedule"));
    assert.ok(cronSql.includes("* * * * *"));

    const weeklyPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261222163500_phase3_weekly_reports.sql"
    );
    const weeklySql = fs.readFileSync(weeklyPath, "utf8");
    assert.ok(weeklySql.includes("delivery_day_of_week"));
    assert.ok(weeklySql.includes("report_frequency"));
    assert.ok(weeklySql.includes("report_period_start"));

    // Verify no WhatsApp token is ever referenced in client components or NEXT_PUBLIC_
    const files = walkFiles(path.join(PROJECT_ROOT, "src"));
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        content.includes("NEXT_PUBLIC_WHATSAPP"),
        false,
        `Forbidden public WhatsApp env var in ${file}`
      );
      if (file.includes(`${path.sep}components${path.sep}`)) {
        assert.equal(
          content.includes("process.env.WHATSAPP_"),
          false,
          `Server WhatsApp env vars must never be read in UI components (${file})`
        );
      }
    }
  });
});

describe("Phase 3 Multi-Tenant AES-256-GCM Token Encryption", () => {
  const cryptoMod = loadServerTsModule<WhatsAppCryptoModule>(
    "src/lib/whatsapp/crypto.ts"
  );

  it("encrypts and decrypts tenant Meta access tokens cleanly in round-trip", () => {
    const plainToken = "EAAGm0PX4ZCpsBA_sample_tenant_token_987654321";
    const secret = "nexora-test-encryption-secret-32chars-minimum";

    const first = cryptoMod.encryptWhatsAppTokenWithSecret(plainToken, secret);
    const second = cryptoMod.encryptWhatsAppTokenWithSecret(plainToken, secret);

    assert.ok(first.encryptedAccessToken.length > 0);
    assert.notEqual(first.encryptedAccessToken, plainToken);
    assert.equal(Buffer.from(first.tokenIv, "base64").length, 12);
    assert.equal(Buffer.from(first.tokenAuthTag, "base64").length, 16);

    // Random IV ensures identical plaintext produces distinct ciphertexts
    assert.notEqual(first.tokenIv, second.tokenIv);
    assert.notEqual(first.encryptedAccessToken, second.encryptedAccessToken);

    const decrypted = cryptoMod.decryptWhatsAppTokenWithSecret(first, secret);
    assert.equal(decrypted, plainToken);
  });

  it("rejects decryption with a different key, tampered auth tag, or tampered ciphertext", () => {
    const plainToken = "EAAGm0PX4ZCpsBA_tenant_secret_token_abc";
    const secretA = "tenant-key-alpha-secret";
    const secretB = "tenant-key-beta-secret";

    const encrypted = cryptoMod.encryptWhatsAppTokenWithSecret(
      plainToken,
      secretA
    );

    // Wrong key
    assert.throws(() =>
      cryptoMod.decryptWhatsAppTokenWithSecret(encrypted, secretB)
    );

    // Tampered auth tag (flip first byte)
    const tagBuf = Buffer.from(encrypted.tokenAuthTag, "base64");
    tagBuf[0] ^= 0xff;
    assert.throws(() =>
      cryptoMod.decryptWhatsAppTokenWithSecret(
        { ...encrypted, tokenAuthTag: tagBuf.toString("base64") },
        secretA
      )
    );

    // Tampered ciphertext (flip first byte)
    const cipherBuf = Buffer.from(encrypted.encryptedAccessToken, "base64");
    cipherBuf[0] ^= 0xff;
    assert.throws(() =>
      cryptoMod.decryptWhatsAppTokenWithSecret(
        { ...encrypted, encryptedAccessToken: cipherBuf.toString("base64") },
        secretA
      )
    );

    // Tampered IV (flip first byte)
    const ivBuf = Buffer.from(encrypted.tokenIv, "base64");
    ivBuf[0] ^= 0xff;
    assert.throws(() =>
      cryptoMod.decryptWhatsAppTokenWithSecret(
        { ...encrypted, tokenIv: ivBuf.toString("base64") },
        secretA
      )
    );

    // Empty token / empty secret / incomplete payload
    assert.throws(() =>
      cryptoMod.encryptWhatsAppTokenWithSecret("   ", secretA)
    );
    assert.throws(() =>
      cryptoMod.encryptWhatsAppTokenWithSecret(plainToken, "   ")
    );
    assert.throws(() =>
      cryptoMod.decryptWhatsAppTokenWithSecret(
        { ...encrypted, tokenAuthTag: "" },
        secretA
      )
    );
  });
});

describe("Phase 3 Multi-Tenant OAuth CSRF State Signing & Verification", () => {
  const oauthMod = loadServerTsModule<WhatsAppOAuthModule>(
    "src/lib/whatsapp/oauth.ts"
  );
  const bizA = "11111111-1111-4111-8111-111111111111";
  const bizB = "22222222-2222-4222-8222-222222222222";
  const userA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const userB = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  const secret = "meta-app-secret-for-hmac-signing";

  it("accepts matching { nonce, businessId, userId } within the TTL window", () => {
    const issuedAt = 1_760_000_000_000;
    const nonce = "0123456789abcdef0123456789abcdef";

    const { state, payload } = oauthMod.createSignedOAuthStateWithSecret(
      { businessId: bizA, userId: userA, nonce, issuedAt },
      secret
    );

    assert.equal(payload.businessId, bizA);
    assert.equal(payload.userId, userA);
    assert.equal(payload.nonce, nonce);
    assert.equal(payload.issuedAt, issuedAt);

    const verified = oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
      businessId: bizA,
      userId: userA,
      nonce,
      nowMs: issuedAt + 60_000,
    });

    assert.deepEqual(verified, {
      nonce,
      businessId: bizA,
      userId: userA,
      issuedAt,
    });
  });

  it("rejects cross-tenant businessId, wrong userId, wrong nonce, tampered signature, and expired timestamp", () => {
    const issuedAt = 1_760_000_000_000;
    const nonce = "fedcba9876543210fedcba9876543210";

    const { state } = oauthMod.createSignedOAuthStateWithSecret(
      { businessId: bizA, userId: userA, nonce, issuedAt },
      secret
    );

    // Cross-tenant businessId mismatch
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
        businessId: bizB,
        userId: userA,
        nonce,
        nowMs: issuedAt + 1_000,
      }),
      null
    );

    // Wrong userId
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
        businessId: bizA,
        userId: userB,
        nonce,
        nowMs: issuedAt + 1_000,
      }),
      null
    );

    // Wrong cookie nonce
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
        businessId: bizA,
        userId: userA,
        nonce: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        nowMs: issuedAt + 1_000,
      }),
      null
    );

    // Tampered signature
    const [encodedPayload, sig] = state.split(".");
    const tamperedSig = `${sig.slice(0, -1)}${sig.endsWith("A") ? "B" : "A"}`;
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(
        `${encodedPayload}.${tamperedSig}`,
        secret,
        {
          businessId: bizA,
          userId: userA,
          nonce,
          nowMs: issuedAt + 1_000,
        }
      ),
      null
    );

    // Tampered payload with original signature
    const forgedPayload = Buffer.from(
      JSON.stringify({ nonce, businessId: bizB, userId: userA, issuedAt }),
      "utf8"
    ).toString("base64url");
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(
        `${forgedPayload}.${sig}`,
        secret,
        {
          businessId: bizB,
          userId: userA,
          nonce,
          nowMs: issuedAt + 1_000,
        }
      ),
      null
    );

    // Wrong signing secret
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, "different-secret", {
        businessId: bizA,
        userId: userA,
        nonce,
        nowMs: issuedAt + 1_000,
      }),
      null
    );

    // Expired timestamp (default 10 minute TTL exceeded)
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
        businessId: bizA,
        userId: userA,
        nonce,
        nowMs: issuedAt + 10 * 60 * 1000 + 1,
      }),
      null
    );

    // Future clock skew > 60s
    assert.equal(
      oauthMod.verifySignedOAuthStateWithSecret(state, secret, {
        businessId: bizA,
        userId: userA,
        nonce,
        nowMs: issuedAt - 61_000,
      }),
      null
    );
  });
});

describe("Phase 3 Multi-Tenant WABA & Phone Asset Matching", () => {
  const oauthMod = loadServerTsModule<WhatsAppOAuthModule>(
    "src/lib/whatsapp/oauth.ts"
  );

  const singleAccount: WhatsAppDiscoveredWaba[] = [
    {
      wabaId: "waba-alpha",
      wabaName: "Alpha Detailers",
      phoneNumbers: [
        {
          phoneNumberId: "phone-alpha-1",
          displayPhoneNumber: "+1 555 100 0001",
          verifiedName: "Alpha Detailers",
          qualityRating: "GREEN",
        },
      ],
    },
  ];

  const multiAccounts: WhatsAppDiscoveredWaba[] = [
    {
      wabaId: "waba-alpha",
      wabaName: "Alpha Detailers",
      phoneNumbers: [
        {
          phoneNumberId: "phone-alpha-1",
          displayPhoneNumber: "+1 555 100 0001",
          verifiedName: "Alpha Main",
          qualityRating: "GREEN",
        },
        {
          phoneNumberId: "phone-alpha-2",
          displayPhoneNumber: "+1 555 100 0002",
          verifiedName: "Alpha Branch",
          qualityRating: "GREEN",
        },
      ],
    },
    {
      wabaId: "waba-beta",
      wabaName: "Beta Car Wash",
      phoneNumbers: [
        {
          phoneNumberId: "phone-beta-1",
          displayPhoneNumber: "+1 555 200 0001",
          verifiedName: "Beta Wash",
          qualityRating: "YELLOW",
        },
      ],
    },
  ];

  it("selects exact matching WABA + phone number when hints match discovered assets", () => {
    const matched = oauthMod.resolveMatchedWhatsAppAccount(
      multiAccounts,
      "waba-alpha",
      "phone-alpha-2"
    );
    assert.ok(matched);
    assert.equal(matched.waba.wabaId, "waba-alpha");
    assert.equal(matched.phone.phoneNumberId, "phone-alpha-2");
  });

  it("auto-selects when exactly one WABA and one phone number are authorized", () => {
    const matched = oauthMod.resolveMatchedWhatsAppAccount(singleAccount);
    assert.ok(matched);
    assert.equal(matched.waba.wabaId, "waba-alpha");
    assert.equal(matched.phone.phoneNumberId, "phone-alpha-1");
  });

  it("returns null (pending_selection) when multiple accounts/numbers exist without hints", () => {
    assert.equal(oauthMod.resolveMatchedWhatsAppAccount(multiAccounts), null);
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount([multiAccounts[0]]),
      null
    );
    assert.equal(oauthMod.resolveMatchedWhatsAppAccount([]), null);
  });

  it("never selects unauthorized foreign WABA or phone IDs", () => {
    // Foreign IDs against multiple authorized accounts must remain pending_selection (null)
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount(
        multiAccounts,
        "foreign-waba-999",
        "foreign-phone-999"
      ),
      null
    );

    // Crossed WABA and phone number from different WABAs must not match
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount(
        multiAccounts,
        "waba-alpha",
        "phone-beta-1"
      ),
      null
    );

    // Foreign IDs against empty discovered accounts must return null
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount(
        [],
        "foreign-waba-999",
        "foreign-phone-999"
      ),
      null
    );

    // Even when a single authorized account exists, foreign IDs can never be selected
    const singleFallback = oauthMod.resolveMatchedWhatsAppAccount(
      singleAccount,
      "foreign-waba-999",
      "foreign-phone-999"
    );
    if (singleFallback !== null) {
      assert.notEqual(singleFallback.waba.wabaId, "foreign-waba-999");
      assert.notEqual(singleFallback.phone.phoneNumberId, "foreign-phone-999");
      assert.equal(singleFallback.waba.wabaId, "waba-alpha");
      assert.equal(singleFallback.phone.phoneNumberId, "phone-alpha-1");
    }
  });

  it("scopes matching via hintBusinessId to the matching Meta Business Portfolio and returns null when unmatched or ambiguous", () => {
    const portfolioAccounts: WhatsAppDiscoveredWaba[] = [
      {
        ...multiAccounts[0],
        metaBusinessId: "biz-portfolio-alpha",
        metaBusinessName: "Alpha Group",
      },
      {
        ...multiAccounts[1],
        metaBusinessId: "biz-portfolio-beta",
        metaBusinessName: "Beta Group",
      },
    ];

    // Matches the single WABA + phone belonging to the hinted Meta Business Portfolio
    const matchedBeta = oauthMod.resolveMatchedWhatsAppAccount(
      portfolioAccounts,
      undefined,
      undefined,
      "biz-portfolio-beta"
    );
    assert.ok(matchedBeta);
    assert.equal(matchedBeta.waba.wabaId, "waba-beta");
    assert.equal(matchedBeta.waba.metaBusinessId, "biz-portfolio-beta");
    assert.equal(matchedBeta.phone.phoneNumberId, "phone-beta-1");

    // Returns null when the matched portfolio has multiple phone numbers (pending_selection)
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount(
        portfolioAccounts,
        undefined,
        undefined,
        "biz-portfolio-alpha"
      ),
      null
    );

    // Returns null when hintBusinessId does not match any discovered portfolio among multiple accounts
    assert.equal(
      oauthMod.resolveMatchedWhatsAppAccount(
        portfolioAccounts,
        undefined,
        undefined,
        "biz-portfolio-unknown"
      ),
      null
    );
  });
});

describe("Phase 3 Paused Integration Guard & Multi-Tenant Security Audit", () => {
  const oauthMod = loadServerTsModule<WhatsAppOAuthModule>(
    "src/lib/whatsapp/oauth.ts"
  );

  it("keeps WhatsApp integration paused by default unless WHATSAPP_INTEGRATION_PAUSED is explicitly 'false'", () => {
    const prev = process.env.WHATSAPP_INTEGRATION_PAUSED;
    try {
      delete process.env.WHATSAPP_INTEGRATION_PAUSED;
      assert.equal(oauthMod.isWhatsAppIntegrationPaused(), true);

      process.env.WHATSAPP_INTEGRATION_PAUSED = "true";
      assert.equal(oauthMod.isWhatsAppIntegrationPaused(), true);

      process.env.WHATSAPP_INTEGRATION_PAUSED = "";
      assert.equal(oauthMod.isWhatsAppIntegrationPaused(), true);

      process.env.WHATSAPP_INTEGRATION_PAUSED = "FALSE";
      assert.equal(oauthMod.isWhatsAppIntegrationPaused(), true);

      process.env.WHATSAPP_INTEGRATION_PAUSED = "false";
      assert.equal(oauthMod.isWhatsAppIntegrationPaused(), false);
    } finally {
      if (prev === undefined) {
        delete process.env.WHATSAPP_INTEGRATION_PAUSED;
      } else {
        process.env.WHATSAPP_INTEGRATION_PAUSED = prev;
      }
    }
  });

  it("enforces RLS, owner/admin policies, and connected asset/token constraints in multi-tenant migration", () => {
    const migrationPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261224113000_phase3_multi_tenant_whatsapp_connections.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    assert.ok(
      sql.includes(
        "ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;"
      )
    );
    assert.ok(
      sql.includes(
        "business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE"
      )
    );
    assert.ok(
      sql.includes(
        "public.has_business_role(business_id, ARRAY['owner', 'admin'])"
      )
    );
    for (const op of ["FOR SELECT", "FOR INSERT", "FOR UPDATE", "FOR DELETE"]) {
      assert.ok(sql.includes(op), `Missing RLS policy operation ${op}`);
    }
    assert.ok(sql.includes("chk_whatsapp_connected_requires_credentials"));
    assert.ok(sql.includes("length(trim(coalesce(waba_id, ''))) > 0"));
    assert.ok(
      sql.includes("length(trim(coalesce(phone_number_id, ''))) > 0")
    );
    assert.ok(
      sql.includes("length(trim(coalesce(encrypted_access_token, ''))) > 0")
    );
    assert.ok(sql.includes("length(trim(coalesce(token_iv, ''))) > 0"));
    assert.ok(sql.includes("length(trim(coalesce(token_auth_tag, ''))) > 0"));
  });

  it("prevents secret/token leaks into src/ or Client Components and blocks shared-token fallback", () => {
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
        content.includes("NEXT_PUBLIC_META_APP_SECRET"),
        false,
        `NEXT_PUBLIC_META_APP_SECRET must never appear in ${file}`
      );

      const isClientComponent = /^["']use client["'];?/m.test(content);
      if (isClientComponent) {
        assert.equal(
          content.includes("process.env.META_APP_SECRET"),
          false,
          `Client component must never read META_APP_SECRET (${file})`
        );
        assert.equal(
          content.includes("process.env.WHATSAPP_TOKEN_ENCRYPTION_KEY"),
          false,
          `Client component must never read WHATSAPP_TOKEN_ENCRYPTION_KEY (${file})`
        );
        for (const secretCol of [
          "encrypted_access_token",
          "token_auth_tag",
          "token_iv",
        ]) {
          assert.equal(
            content.includes(secretCol),
            false,
            `Encrypted token field '${secretCol}' must never appear in Client Component (${file})`
          );
        }
      }
    }

    const cloudApiContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "whatsapp", "cloud-api.ts"),
      "utf8"
    );
    assert.ok(cloudApiContent.includes("isWhatsAppIntegrationPaused()"));
    assert.equal(cloudApiContent.includes("WHATSAPP_ACCESS_TOKEN"), false);
    assert.equal(cloudApiContent.includes("WHATSAPP_PHONE_NUMBER_ID"), false);

    const edgeFnContent = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "send-daily-whatsapp-reports",
        "index.ts"
      ),
      "utf8"
    );
    assert.ok(
      edgeFnContent.includes(
        'Deno.env.get("WHATSAPP_INTEGRATION_PAUSED") !== "false"'
      )
    );
    assert.ok(edgeFnContent.includes('.from("whatsapp_connections")'));
    assert.ok(edgeFnContent.includes('.eq("business_id", businessId)'));
    assert.equal(edgeFnContent.includes("WHATSAPP_ACCESS_TOKEN"), false);
    assert.equal(edgeFnContent.includes("WHATSAPP_PHONE_NUMBER_ID"), false);
  });
});

describe("Phase 3 Meta Business Portfolio & Weekly-Only Enforcement", () => {
  it("adds meta_business_id and meta_business_name columns and converts daily report_frequency rows to weekly in migration", () => {
    const migrationPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261224193500_phase3_meta_business_portfolio_weekly_only.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    assert.ok(sql.includes("ALTER TABLE public.whatsapp_connections"));
    assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS meta_business_id text"));
    assert.ok(sql.includes("ADD COLUMN IF NOT EXISTS meta_business_name text"));
    assert.ok(sql.includes("UPDATE public.whatsapp_report_settings"));
    assert.ok(sql.includes("SET report_frequency = 'weekly'"));
    assert.ok(sql.includes("WHERE report_frequency = 'daily'"));
  });

  it("enforces weekly-only reports in server actions and skips daily schedules and daily logs in the Edge Function", () => {
    const actionsContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "whatsapp.ts"),
      "utf8"
    );
    assert.equal(
      actionsContent.includes("generateDailyWhatsAppReportForBusiness"),
      false,
      "whatsapp.ts must not invoke generateDailyWhatsAppReportForBusiness"
    );
    assert.ok(
      actionsContent.includes("generateWeeklyWhatsAppReportForBusiness")
    );
    assert.ok(actionsContent.includes('report_frequency: "weekly"'));

    const edgeFnContent = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "send-daily-whatsapp-reports",
        "index.ts"
      ),
      "utf8"
    );
    assert.ok(edgeFnContent.includes('setting.report_frequency === "daily"'));
    assert.ok(edgeFnContent.includes('log.idempotency_key.startsWith("daily:")'));
    assert.ok(edgeFnContent.includes("summary.skippedDailyDisabled"));
    assert.ok(edgeFnContent.includes('const frequency = "weekly" as const;'));
    assert.ok(edgeFnContent.includes('const retryFrequency = "weekly" as const;'));
    assert.ok(edgeFnContent.includes("function getWeeklyDateRange("));
  });

  it("computes previous completed Monday–Sunday period on all weekdays", () => {
    // Sun 2026-12-20 -> Mon 2026-12-14 .. Sun 2026-12-20
    assert.deepEqual(getWeeklyDateRange("2026-12-20"), {
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
    });
    // Mon 2026-12-21 -> previous Mon–Sun (2026-12-14 .. 2026-12-20)
    assert.deepEqual(getWeeklyDateRange("2026-12-21"), {
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
    });
    // Thu 2026-12-24 -> previous Mon–Sun (2026-12-14 .. 2026-12-20)
    assert.deepEqual(getWeeklyDateRange("2026-12-24"), {
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
    });
    // Sat 2026-12-26 -> previous Mon–Sun (2026-12-14 .. 2026-12-20)
    assert.deepEqual(getWeeklyDateRange("2026-12-26"), {
      periodStart: "2026-12-14",
      periodEnd: "2026-12-20",
    });
    // Next Sun 2026-12-27 -> Mon 2026-12-21 .. Sun 2026-12-27
    assert.deepEqual(getWeeklyDateRange("2026-12-27"), {
      periodStart: "2026-12-21",
      periodEnd: "2026-12-27",
    });
  });
});

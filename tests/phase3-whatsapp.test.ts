import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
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
  isDailyReportDueNow,
  isRetryableMetaFailure,
  isWeeklyReportDueNow,
} from "../src/lib/whatsapp/report-format";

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

  it("aggregates 7-day weekly bookings, customers, and collected payments only within the week window", () => {
    // Week window ending 2026-12-22 spans 2026-12-16 .. 2026-12-22 inclusive
    const weekly = calculateWeeklyWhatsAppReport({
      businessId: "11111111-1111-4111-8111-111111111111",
      businessName: "Apex Auto Spa",
      currency: "INR",
      timezone: "Asia/Kolkata",
      reportDate: "2026-12-22",
      bookings: [
        {
          id: "w1",
          booking_date: "2026-12-16", // Start of week -> included
          status: "completed",
          total_amount: 1000,
          amount_paid: 1000,
        },
        {
          id: "w2",
          booking_date: "2026-12-22", // End of week -> included
          status: "confirmed",
          total_amount: 500,
          amount_paid: 200,
        },
        {
          id: "old",
          booking_date: "2026-12-15", // Prior week -> excluded from weekly bookings
          status: "completed",
          total_amount: 800,
          amount_paid: 500,
        },
      ],
      customers: [
        { id: "c1", created_at: "2026-12-18T10:00:00.000Z" },
        { id: "c-old", created_at: "2026-12-14T10:00:00.000Z" },
      ],
      payments: [
        {
          id: "p1",
          amount: 1000,
          payment_method: "upi",
          payment_date: "2026-12-16T12:00:00.000Z",
        },
        {
          id: "p2",
          amount: 200,
          payment_method: "cash",
          payment_date: "2026-12-22T11:00:00.000Z",
        },
        {
          id: "p-old",
          amount: 500,
          payment_method: "card",
          payment_date: "2026-12-15T10:00:00.000Z",
        },
      ],
    });

    assert.equal(weekly.periodStart, "2026-12-16");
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

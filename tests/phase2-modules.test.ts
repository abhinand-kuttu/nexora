import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
import {
  calculateDashboardAnalytics,
  roundMoney,
} from "../src/lib/analytics";
import * as formatLib from "../src/lib/format";
import {
  isValidPhone,
  normalizeIndianPhoneInput,
  validateBookingAdjustmentInput,
  validateBookingInput,
  validateCustomerInput,
  validatePaymentInput,
  validateServiceInput,
} from "../src/lib/validation";
import type { PaymentMethod } from "../src/types/database";
import type {
  BookingWithDetails,
  DashboardAnalytics,
  NavItem,
} from "../src/types/nexora";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

describe("Phase 2 Module Validation (Customers, Services, Bookings, Payments)", () => {
  it("validates customer creation and editing payloads", () => {
    assert.equal(
      validateCustomerInput({
        fullName: "Marcus Vance",
        phone: "+1 555 234 5678",
        email: "marcus@example.com",
        vehicleNumber: "TX-8492-NV",
        vehicleModel: "2024 Porsche Macan",
        notes: "Ceramic coating care",
      }),
      null
    );

    assert.equal(
      validateCustomerInput({
        fullName: "Elena Rostova",
        phone: "555-0192",
        email: "",
      }),
      null
    );

    const invalid = validateCustomerInput({
      fullName: "A",
      phone: "12",
      email: "bad-email",
    });
    assert.ok(invalid?.fullName);
    assert.ok(invalid?.phone);
    assert.ok(invalid?.email);
  });

  it("validates service creation and pricing", () => {
    assert.equal(
      validateServiceInput({
        name: "Express Foam Wash",
        description: "Touchless exterior wash and dry",
        price: 35,
        durationMinutes: 30,
      }),
      null
    );

    const invalid = validateServiceInput({
      name: "X",
      price: -10,
      durationMinutes: 2,
    });
    assert.ok(invalid?.name);
    assert.ok(invalid?.price);
    assert.ok(invalid?.durationMinutes);
  });

  it("validates booking creation fields", () => {
    assert.equal(
      validateBookingInput({
        customerId: "550e8400-e29b-41d4-a716-446655440000",
        serviceId: "550e8400-e29b-41d4-a716-446655440001",
        bookingDate: "2026-12-16",
        bookingTime: "14:30",
        status: "confirmed",
        notes: "Bay 1",
      }),
      null
    );

    const invalid = validateBookingInput({
      customerId: "bad",
      serviceId: "bad",
      bookingDate: "16-12-2026",
      bookingTime: "25:90",
    });
    assert.ok(invalid?.customerId);
    assert.ok(invalid?.serviceId);
    assert.ok(invalid?.bookingDate);
    assert.ok(invalid?.bookingTime);
  });

  it("supports partial & full payments while blocking overpayment without explicit adjustment", () => {
    const bookingId = "550e8400-e29b-41d4-a716-446655440010";

    // Partial payment of $40 against $100 remaining balance with explicit payment date
    assert.equal(
      validatePaymentInput({
        bookingId,
        amount: 40,
        paymentMethod: "upi",
        remainingBalance: 100,
        paymentDate: "2026-12-16",
      }),
      null
    );

    // Invalid payment date must be rejected
    const badDate = validatePaymentInput({
      bookingId,
      amount: 40,
      paymentMethod: "upi",
      remainingBalance: 100,
      paymentDate: "16/12/2026",
    });
    assert.ok(badDate?.paymentDate);

    // Remaining $60 settles full balance
    assert.equal(
      validatePaymentInput({
        bookingId,
        amount: 60,
        paymentMethod: "card",
        remainingBalance: 60,
        paymentDate: "2026-12-16",
      }),
      null
    );

    // Sequential two-partial-payments tracking against a $150 booking
    const totalBookingAmount = 150;
    const partial1 = 50;
    const afterPartial1Remaining = roundMoney(totalBookingAmount - partial1);
    assert.equal(afterPartial1Remaining, 100);
    assert.equal(
      validatePaymentInput({
        bookingId,
        amount: partial1,
        paymentMethod: "cash",
        remainingBalance: totalBookingAmount,
        paymentDate: "2026-12-16",
      }),
      null
    );

    const partial2 = 40;
    const totalPaidAfter2 = roundMoney(partial1 + partial2);
    const afterPartial2Remaining = roundMoney(totalBookingAmount - totalPaidAfter2);
    assert.equal(totalPaidAfter2, 90);
    assert.equal(afterPartial2Remaining, 60);
    assert.equal(
      validatePaymentInput({
        bookingId,
        amount: partial2,
        paymentMethod: "upi",
        remainingBalance: afterPartial1Remaining,
        paymentDate: "2026-12-16",
      }),
      null
    );

    // Overpayment of $65 when only $60 remains must be rejected
    const overpay = validatePaymentInput({
      bookingId,
      amount: 65,
      paymentMethod: "cash",
      remainingBalance: 60,
    });
    assert.ok(overpay?.amount);

    // Explicit price adjustment requires reason and cannot go below amount_paid
    const missingReason = validateBookingAdjustmentInput({
      servicePrice: 100,
      priceAdjustment: 25,
      adjustmentReason: "",
      amountPaid: 40,
    });
    assert.ok(missingReason?.adjustmentReason);

    const belowPaid = validateBookingAdjustmentInput({
      servicePrice: 100,
      priceAdjustment: -70,
      adjustmentReason: "Discount",
      amountPaid: 40,
    });
    assert.ok(belowPaid?.priceAdjustment);

    assert.equal(
      validateBookingAdjustmentInput({
        servicePrice: 100,
        priceAdjustment: 25,
        adjustmentReason: "Added engine bay steam clean",
        amountPaid: 40,
      }),
      null
    );
  });
});

describe("Phase 2 Dashboard Analytics Calculations", () => {
  it("distinguishes today's revenue recorded from actual money collected and computes balances", () => {
    const analytics = calculateDashboardAnalytics({
      todayIso: "2026-12-16",
      timezone: "UTC",
      currency: "USD",
      totalCustomers: 3,
      bookings: [
        // Today's booking #1: $100 billed, $40 collected today ($60 remaining)
        {
          id: "b1",
          service_name: "Ceramic Foam Wash",
          total_amount: 100,
          amount_paid: 40,
          payment_status: "partially_paid",
          booking_date: "2026-12-16",
          booking_time: "10:00:00",
          status: "in_progress",
          created_at: "2026-12-16T09:00:00Z",
          customerName: "Marcus Vance",
        },
        // Today's booking #2: $50 billed, $0 collected ($50 remaining)
        {
          id: "b2",
          service_name: "Express Wash",
          total_amount: 50,
          amount_paid: 0,
          payment_status: "unpaid",
          booking_date: "2026-12-16",
          booking_time: "11:30:00",
          status: "pending",
          created_at: "2026-12-16T09:30:00Z",
          customerName: "Elena Rostova",
        },
        // Today's cancelled booking: must NOT count toward active count, revenue recorded, or outstanding
        {
          id: "b3",
          service_name: "Full Detail",
          total_amount: 200,
          amount_paid: 0,
          payment_status: "unpaid",
          booking_date: "2026-12-16",
          booking_time: "15:00:00",
          status: "cancelled",
          created_at: "2026-12-16T08:00:00Z",
          customerName: "Cancelled Client",
        },
        // Yesterday's booking: $80 billed yesterday, $80 paid ($55 yesterday + $25 collected today)
        {
          id: "b4",
          service_name: "Interior Deep Clean",
          total_amount: 80,
          amount_paid: 80,
          payment_status: "paid",
          booking_date: "2026-12-15",
          booking_time: "16:00:00",
          status: "completed",
          created_at: "2026-12-15T15:00:00Z",
          customerName: "Devon Brooks",
        },
      ],
      payments: [
        {
          id: "p1",
          booking_id: "b1",
          amount: 40,
          payment_method: "upi",
          payment_date: "2026-12-16T10:15:00Z",
          created_at: "2026-12-16T10:15:00Z",
          customerName: "Marcus Vance",
          serviceName: "Ceramic Foam Wash",
        },
        {
          id: "p2",
          booking_id: "b4",
          amount: 25,
          payment_method: "cash",
          payment_date: "2026-12-16T12:00:00Z",
          created_at: "2026-12-16T12:00:00Z",
          customerName: "Devon Brooks",
          serviceName: "Interior Deep Clean",
        },
        {
          id: "p3",
          booking_id: "b4",
          amount: 55,
          payment_method: "card",
          payment_date: "2026-12-15T16:30:00Z",
          created_at: "2026-12-15T16:30:00Z",
          customerName: "Devon Brooks",
          serviceName: "Interior Deep Clean",
        },
      ],
    });

    assert.equal(analytics.totalCustomers, 3);
    assert.equal(analytics.todaysBookingsCount, 2);
    assert.equal(analytics.todaysBookingsBreakdown.cancelled, 1);
    assert.equal(analytics.todaysRevenueRecorded, 150);
    assert.equal(analytics.todaysMoneyCollected, 65);
    assert.equal(analytics.outstandingBalanceTotal, 110);
    assert.equal(analytics.outstandingBookingsCount, 2);
    assert.equal(analytics.totalRevenueRecordedAllTime, 230);
    assert.equal(analytics.totalMoneyCollectedAllTime, 120);
    assert.equal(analytics.paymentMethodBreakdown.upi, 40);
    assert.equal(analytics.paymentMethodBreakdown.cash, 25);
    assert.equal(analytics.paymentMethodBreakdown.card, 55);
    assert.equal(analytics.recentActivity.length, 7);
  });
});

describe("Phase 2 SQL Migration & Tenant Isolation Audit", () => {
  it("enables RLS, composite tenant foreign keys, and overpayment triggers", () => {
    const sqlPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261216203000_phase2_core_modules.sql"
    );
    const sql = fs.readFileSync(sqlPath, "utf8");

    for (const table of [
      "public.customers",
      "public.services",
      "public.bookings",
      "public.payments",
    ]) {
      assert.ok(
        sql.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`),
        `Missing RLS enablement for ${table}`
      );
    }

    assert.ok(sql.includes("fk_bookings_customer_tenant"));
    assert.ok(sql.includes("fk_bookings_service_tenant"));
    assert.ok(sql.includes("fk_payments_booking_tenant"));
    assert.ok(sql.includes("validate_payment_against_booking"));
    assert.ok(sql.includes("sync_booking_payment_totals"));
    assert.ok(sql.includes("enforce_booking_financials"));

    const idempotencySqlPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261216210000_payment_idempotency.sql"
    );
    const idempotencySql = fs.readFileSync(idempotencySqlPath, "utf8");
    assert.ok(idempotencySql.includes("fk_payments_customer_tenant"));
    assert.ok(idempotencySql.includes("uq_payments_business_idempotency"));
    assert.ok(idempotencySql.includes("idempotency_key"));
  });
});

function loadDashboardNavItems(): NavItem[] {
  const navPath = path.join(
    PROJECT_ROOT,
    "src",
    "lib",
    "constants",
    "navigation.ts"
  );
  const source = fs.readFileSync(navPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj: { exports: { DASHBOARD_NAV_ITEMS?: NavItem[] } } = {
    exports: {},
  };
  const context = vm.createContext({
    exports: moduleObj.exports,
    module: moduleObj,
  });
  vm.runInContext(transpiled.outputText, context);
  return moduleObj.exports.DASHBOARD_NAV_ITEMS ?? [];
}

describe("Phase 2 Unified Customers & Bookings Regression Tests", () => {
  it("consolidates Customers & Bookings into /dashboard/customers without a separate /dashboard/bookings nav entry", () => {
    const navItems = loadDashboardNavItems();
    const customersItem = navItems.find(
      (item) => item.href === "/dashboard/customers"
    );

    assert.ok(customersItem, "Expected /dashboard/customers in DASHBOARD_NAV_ITEMS");
    assert.equal(customersItem.id, "customers");
    assert.equal(customersItem.label, "Customers & Bookings");
    assert.equal(
      navItems.some(
        (item) => item.href === "/dashboard/bookings" || item.id === "bookings"
      ),
      false,
      "DASHBOARD_NAV_ITEMS must not contain a separate /dashboard/bookings sidebar entry"
    );
  });

  it("redirects /dashboard/bookings to /dashboard/customers?tab=bookings", () => {
    const bookingsPagePath = path.join(
      PROJECT_ROOT,
      "src",
      "app",
      "(dashboard)",
      "dashboard",
      "bookings",
      "page.tsx"
    );
    const bookingsPageSrc = fs.readFileSync(bookingsPagePath, "utf8");

    assert.match(
      bookingsPageSrc,
      /import\s*\{\s*redirect\s*\}\s*from\s*["']next\/navigation["']/
    );
    assert.ok(
      bookingsPageSrc.includes('redirect("/dashboard/customers?tab=bookings")'),
      "BookingsPage must redirect cleanly to /dashboard/customers?tab=bookings"
    );
  });

  it("enforces active-service and business_id tenant validation before inserting customer+booking rows", () => {
    const customersActionPath = path.join(
      PROJECT_ROOT,
      "src",
      "lib",
      "actions",
      "customers.ts"
    );
    const actionSrc = fs.readFileSync(customersActionPath, "utf8");

    // Validates booking fields when serviceId is provided
    assert.match(actionSrc, /if\s*\(serviceId !== ""\)\s*\{[\s\S]*?validateBookingInput\(/);
    assert.ok(actionSrc.includes("INITIAL_BOOKING_STATUSES.includes(bookingStatus)"));

    // Tenant-scoped active service lookup before inserting customer or booking
    assert.match(
      actionSrc,
      /\.from\("services"\)[\s\S]*?\.select\("id, name, price, is_active"\)[\s\S]*?\.eq\("id",\s*serviceId\)[\s\S]*?\.eq\("business_id",\s*businessId\)[\s\S]*?\.maybeSingle\(\)/
    );
    assert.ok(actionSrc.includes("if (!service)"));
    assert.ok(actionSrc.includes("if (!service.is_active)"));

    const serviceLookupIdx = actionSrc.indexOf('.from("services")');
    const customerInsertIdx = actionSrc.indexOf('.from("customers")');
    const bookingInsertIdx = actionSrc.indexOf('.from("bookings").insert(');
    assert.ok(serviceLookupIdx > -1 && customerInsertIdx > serviceLookupIdx);
    assert.ok(bookingInsertIdx > customerInsertIdx);

    // Enforces tenant-scoped booking insert & rolls back customer if booking insert fails
    assert.match(
      actionSrc,
      /\.from\("bookings"\)\.insert\(\{[\s\S]*?business_id:\s*businessId,[\s\S]*?customer_id:\s*insertedCustomer\.id,[\s\S]*?service_id:\s*selectedService\.id,/
    );
    assert.match(
      actionSrc,
      /if\s*\(bookingInsertError\)\s*\{[\s\S]*?\.from\("customers"\)[\s\S]*?\.delete\(\)[\s\S]*?\.eq\("id",\s*insertedCustomer\.id\)[\s\S]*?\.eq\("business_id",\s*businessId\)/
    );
  });

  it("exposes serviceId, bookingDate, bookingTime, and bookingStatus inputs when adding a customer", () => {
    const modalPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "customers",
      "customer-form-modal.tsx"
    );
    const modalSrc = fs.readFileSync(modalPath, "utf8");

    assert.ok(
      modalSrc.includes("{!isEditing && ("),
      "Single-step booking inputs must be exposed when adding a new customer"
    );
    for (const fieldName of [
      "serviceId",
      "bookingDate",
      "bookingTime",
      "bookingStatus",
    ]) {
      assert.ok(
        modalSrc.includes(`name="${fieldName}"`),
        `customer-form-modal.tsx must expose name="${fieldName}"`
      );
    }

    const viewPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "customers",
      "customers-view.tsx"
    );
    const viewSrc = fs.readFileSync(viewPath, "utf8");
    assert.ok(viewSrc.includes("Customers &amp; Bookings"));
    assert.ok(viewSrc.includes('role="tab"'));
    assert.ok(viewSrc.includes("<BookingsView"));
    assert.match(viewSrc, /<CustomerFormModal[\s\S]*?services=\{services\}/);
  });

  it("normalizes Indian +91 phone inputs while preserving explicit international and short numbers", () => {
    assert.equal(normalizeIndianPhoneInput("9876543210"), "+919876543210");
    assert.equal(normalizeIndianPhoneInput("5246123654"), "+915246123654");
    assert.equal(normalizeIndianPhoneInput("09876543210"), "+919876543210");
    assert.equal(normalizeIndianPhoneInput("919876543210"), "+919876543210");
    assert.equal(normalizeIndianPhoneInput("+91 98765 43210"), "+919876543210");

    assert.equal(normalizeIndianPhoneInput("+1 555 234 5678"), "+1 555 234 5678");
    assert.equal(normalizeIndianPhoneInput("+44 20 7946 0958"), "+44 20 7946 0958");
    assert.equal(normalizeIndianPhoneInput("555-0192"), "555-0192");

    const untouchedPrefill = normalizeIndianPhoneInput("+91 ");
    assert.equal(untouchedPrefill, "+91");
    assert.equal(isValidPhone(untouchedPrefill), false);
  });

  it("normalizes Indian phone inputs in both createCustomerAction and updateCustomerAction", () => {
    const customersActionPath = path.join(
      PROJECT_ROOT,
      "src",
      "lib",
      "actions",
      "customers.ts"
    );
    const actionSrc = fs.readFileSync(customersActionPath, "utf8");

    assert.match(
      actionSrc,
      /export async function createCustomerAction[\s\S]*?normalizeIndianPhoneInput\(String\(formData\.get\("phone"\)\s*\?\?\s*""\)\)/
    );
    assert.match(
      actionSrc,
      /export async function updateCustomerAction[\s\S]*?normalizeIndianPhoneInput\(String\(formData\.get\("phone"\)\s*\?\?\s*""\)\)/
    );
  });

  it("renders unified Add Customer & Booking modal with existing customer booking selection and +91 default phone", () => {
    const modalPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "customers",
      "customer-form-modal.tsx"
    );
    const modalSrc = fs.readFileSync(modalPath, "utf8");

    assert.ok(
      modalSrc.includes('title={isEditing ? "Edit Customer" : "Add Customer & Booking"}'),
      "Modal title must reflect unified Add Customer & Booking flow"
    );
    assert.ok(
      modalSrc.includes('import { createBookingAction } from "@/lib/actions/bookings";'),
      "CustomerFormModal must import createBookingAction for existing customer bookings"
    );
    assert.match(
      modalSrc,
      /existingCustomer\s*\?\s*createBookingAction\s*:\s*createCustomerAction/
    );
    assert.ok(
      modalSrc.includes('"+ Add New Customer (enter new details)"'),
      "Modal must expose existing customer selector with Add New Customer option"
    );
    assert.ok(
      modalSrc.includes('defaultValue={customer?.phone ?? "+91 "}'),
      "Customer phone input must default to +91 "
    );
    assert.ok(
      modalSrc.includes('placeholder="+91 98765 43210"'),
      "Customer phone input must display Indian +91 placeholder"
    );
  });
});

interface SalesExportModule {
  sanitizeCsvCell: (value: string | number | null | undefined) => string;
  getSalesReportFilename: (
    businessSlugOrName: string,
    todayIso: string
  ) => string;
  buildSalesReportCsv: (params: {
    businessName: string;
    categoryName?: string | null;
    currency: string;
    timezone: string;
    todayIso: string;
    analytics: DashboardAnalytics;
    bookings: BookingWithDetails[];
  }) => string;
}

function loadSalesExportModule(): SalesExportModule {
  const exportPath = path.join(
    PROJECT_ROOT,
    "src",
    "lib",
    "reports",
    "sales-export.ts"
  );
  const source = fs.readFileSync(exportPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj: { exports: Partial<SalesExportModule> } = {
    exports: {},
  };
  const context = vm.createContext({
    exports: moduleObj.exports,
    module: moduleObj,
    require: (specifier: string) => {
      if (specifier === "@/lib/format") {
        return formatLib;
      }
      throw new Error(`Unexpected module import in sales-export test: ${specifier}`);
    },
  });
  vm.runInContext(transpiled.outputText, context);

  const { sanitizeCsvCell, getSalesReportFilename, buildSalesReportCsv } =
    moduleObj.exports;
  assert.ok(sanitizeCsvCell, "Expected sanitizeCsvCell export");
  assert.ok(getSalesReportFilename, "Expected getSalesReportFilename export");
  assert.ok(buildSalesReportCsv, "Expected buildSalesReportCsv export");

  return {
    sanitizeCsvCell,
    getSalesReportFilename,
    buildSalesReportCsv,
  };
}

describe("Phase 2 Sales Report CSV Export & Unified Header Regression Tests", () => {
  it("sanitizes CSV delimiters, formats numbers, preserves plain negatives, and neutralizes formula injection", () => {
    const { sanitizeCsvCell } = loadSalesExportModule();

    // Null/undefined and numbers
    assert.equal(sanitizeCsvCell(null), "");
    assert.equal(sanitizeCsvCell(undefined), "");
    assert.equal(sanitizeCsvCell(150), "150.00");
    assert.equal(sanitizeCsvCell(42.5), "42.50");
    assert.equal(sanitizeCsvCell(-50), "-50.00");
    assert.equal(sanitizeCsvCell(Number.NaN), "0.00");

    // Commas, quotes, and newlines
    assert.equal(sanitizeCsvCell("Wash, Wax"), '"Wash, Wax"');
    assert.equal(sanitizeCsvCell('Say "Hi"'), '"Say ""Hi"""');
    assert.equal(sanitizeCsvCell("Line 1\nLine 2"), '"Line 1\nLine 2"');

    // Plain negative numeric strings stay unprefixed
    assert.equal(sanitizeCsvCell("-50.00"), "-50.00");
    assert.equal(sanitizeCsvCell("-12"), "-12");

    // Formula injection vectors are neutralized with a leading apostrophe
    assert.equal(sanitizeCsvCell("=CMD()"), "'=CMD()");
    assert.equal(sanitizeCsvCell("+SUM(A1)"), "'+SUM(A1)");
    assert.equal(sanitizeCsvCell("-abc"), "'-abc");
    assert.equal(sanitizeCsvCell("@SUM"), "'@SUM");
    assert.equal(sanitizeCsvCell("\t=1+1"), "'\t=1+1");
    assert.equal(sanitizeCsvCell("\r=1+1"), '"\'\r=1+1"');
  });

  it("generates a clean slugified sales report CSV filename", () => {
    const { getSalesReportFilename } = loadSalesExportModule();

    assert.equal(
      getSalesReportFilename("Apex Auto Detailing & Spa!", "2026-12-27"),
      "nexora-sales-report-apex-auto-detailing-spa-2026-12-27.csv"
    );
    assert.equal(
      getSalesReportFilename("   ---   ", "2026-12-27"),
      "nexora-sales-report-nexora-2026-12-27.csv"
    );
  });

  it("builds a UTF-8 BOM sales report CSV with summary sections and itemized bookings", () => {
    const { buildSalesReportCsv } = loadSalesExportModule();

    const analytics: DashboardAnalytics = {
      todayIso: "2026-12-27",
      totalCustomers: 2,
      todaysBookingsCount: 2,
      todaysBookingsBreakdown: {
        pending: 0,
        confirmed: 1,
        in_progress: 0,
        completed: 1,
        cancelled: 0,
      },
      todaysRevenueRecorded: 2500,
      todaysMoneyCollected: 1500,
      outstandingBalanceTotal: 1000,
      outstandingBookingsCount: 1,
      totalRevenueRecordedAllTime: 2500,
      totalMoneyCollectedAllTime: 1500,
      paymentMethodBreakdown: {
        cash: 500,
        upi: 1000,
        card: 0,
        other: 0,
      },
      topServices: [
        {
          serviceName: "Ceramic Foam Wash",
          bookingCount: 1,
          revenueRecorded: 1500,
        },
        {
          serviceName: "Interior Deep Clean",
          bookingCount: 1,
          revenueRecorded: 1000,
        },
      ],
      recentActivity: [],
    };

    const bookings: BookingWithDetails[] = [
      {
        id: "b-1",
        business_id: "biz-1",
        customer_id: "cust-1",
        service_id: "svc-1",
        service_name: "Ceramic Foam Wash",
        service_price: 1600,
        price_adjustment: -100,
        adjustment_reason: "Loyalty discount",
        total_amount: 1500,
        amount_paid: 500,
        payment_status: "partially_paid",
        booking_date: "2026-12-27",
        booking_time: "14:30:00",
        status: "confirmed",
        notes: "Bay 2, Priority",
        created_by: null,
        created_at: "2026-12-27T09:00:00Z",
        updated_at: "2026-12-27T09:00:00Z",
        customer: {
          id: "cust-1",
          full_name: "Aarav Sharma",
          phone: "+919876543210",
          vehicle_number: "MH-12-AB-1234",
          vehicle_model: "Hyundai Creta",
        },
        service: {
          id: "svc-1",
          name: "Ceramic Foam Wash",
          duration_minutes: 60,
          is_active: true,
        },
        payments: [],
      },
      {
        id: "b-2",
        business_id: "biz-1",
        customer_id: "cust-2",
        service_id: "svc-2",
        service_name: "Interior Deep Clean",
        service_price: 1000,
        price_adjustment: 0,
        adjustment_reason: "",
        total_amount: 1000,
        amount_paid: 0,
        payment_status: "unpaid",
        booking_date: "2026-12-27",
        booking_time: "16:00:00",
        status: "cancelled",
        notes: "=HYPERLINK(\"http://evil\")",
        created_by: null,
        created_at: "2026-12-27T10:00:00Z",
        updated_at: "2026-12-27T10:00:00Z",
        customer: {
          id: "cust-2",
          full_name: "Priya Nair",
          phone: "+919811122233",
          vehicle_number: "KA-01-XY-9876",
          vehicle_model: "Honda City",
        },
        service: {
          id: "svc-2",
          name: "Interior Deep Clean",
          duration_minutes: 45,
          is_active: true,
        },
        payments: [],
      },
    ];

    const csv = buildSalesReportCsv({
      businessName: "Apex Detailing",
      categoryName: "Car Wash & Detailing",
      currency: "INR",
      timezone: "Asia/Kolkata",
      todayIso: "2026-12-27",
      analytics,
      bookings,
    });

    assert.ok(csv.startsWith("\uFEFF"), "CSV must start with UTF-8 BOM");
    assert.ok(csv.includes("Nexora Sales & Financial Summary"));
    assert.ok(csv.includes("Collections by Payment Method"));
    assert.ok(csv.includes("Cash,500.00"));
    assert.ok(csv.includes("UPI,1000.00"));
    assert.ok(csv.includes("Top Services by Revenue Recorded"));
    assert.ok(csv.includes("Ceramic Foam Wash,1,1500.00"));
    assert.ok(csv.includes("Itemized Sales & Bookings"));
    assert.ok(
      csv.includes(
        '2026-12-27,2:30 PM,Aarav Sharma,\'+919876543210,MH-12-AB-1234,Hyundai Creta,Ceramic Foam Wash,confirmed,partially_paid,1600.00,-100.00,1500.00,500.00,1000.00,"Bay 2, Priority"'
      )
    );
    // Cancelled bookings must have 0.00 balance due and neutralized formula notes
    assert.ok(
      csv.includes(
        '2026-12-27,4:00 PM,Priya Nair,\'+919811122233,KA-01-XY-9876,Honda City,Interior Deep Clean,cancelled,unpaid,1000.00,0.00,1000.00,0.00,0.00,"\'=HYPERLINK(""http://evil"")"'
      )
    );
  });

  it("renders one unified New booking header button in customers-view and Download Sales Report in reports-view", () => {
    const customersViewPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "customers",
      "customers-view.tsx"
    );
    const customersViewSrc = fs.readFileSync(customersViewPath, "utf8");

    assert.ok(
      customersViewSrc.includes("New booking"),
      "CustomersView must render the unified New booking header button"
    );
    assert.equal(
      customersViewSrc.includes("Add customer"),
      false,
      "CustomersView must not render a redundant Add customer top-bar button"
    );

    const reportsViewPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "reports",
      "reports-view.tsx"
    );
    const reportsViewSrc = fs.readFileSync(reportsViewPath, "utf8");

    assert.ok(
      reportsViewSrc.includes("Download Sales Report"),
      "ReportsView must expose the Download Sales Report button"
    );
    assert.ok(
      reportsViewSrc.includes("buildSalesReportCsv") &&
        reportsViewSrc.includes("getSalesReportFilename"),
      "ReportsView must wire buildSalesReportCsv and getSalesReportFilename"
    );
  });
});

interface BookingPaymentHelperModule {
  parseOptionalInitialPaymentInput: (formData: FormData) => {
    collectNow: boolean;
    paymentMethod: PaymentMethod;
    rawPaidAmount: string;
  };
  validateInitialPaymentBeforeCreate: (params: {
    collectNow: boolean;
    servicePrice: number;
    paymentMethod: PaymentMethod;
    rawPaidAmount: string;
    timezone: string;
    bookingDate: string;
  }) => {
    fieldErrors: Record<string, string[]> | null;
    amount: number;
    paymentTimestamp: string;
  };
}

function loadBookingPaymentHelperModule(): BookingPaymentHelperModule {
  const helperPath = path.join(
    PROJECT_ROOT,
    "src",
    "lib",
    "actions",
    "booking-payment-helper.ts"
  );
  const source = fs.readFileSync(helperPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj: { exports: Partial<BookingPaymentHelperModule> } = {
    exports: {},
  };
  const context = vm.createContext({
    exports: moduleObj.exports,
    module: moduleObj,
    require: (specifier: string) => {
      if (specifier === "@/lib/analytics") {
        return { roundMoney };
      }
      if (specifier === "@/lib/format") {
        return formatLib;
      }
      if (specifier === "@/lib/validation") {
        return { validatePaymentInput };
      }
      throw new Error(
        `Unexpected module import in booking-payment-helper test: ${specifier}`
      );
    },
  });
  vm.runInContext(transpiled.outputText, context);

  const {
    parseOptionalInitialPaymentInput,
    validateInitialPaymentBeforeCreate,
  } = moduleObj.exports;
  assert.ok(
    parseOptionalInitialPaymentInput,
    "Expected parseOptionalInitialPaymentInput export"
  );
  assert.ok(
    validateInitialPaymentBeforeCreate,
    "Expected validateInitialPaymentBeforeCreate export"
  );

  return {
    parseOptionalInitialPaymentInput,
    validateInitialPaymentBeforeCreate,
  };
}

describe("Phase 2 Shop-Owner UX Simplification & Instant Payment Helper Regression Tests", () => {
  it("parses optional instant-payment FormData fields and defaults paymentMethod to cash", () => {
    const { parseOptionalInitialPaymentInput } =
      loadBookingPaymentHelperModule();

    const emptyForm = new FormData();
    const emptyParsed = parseOptionalInitialPaymentInput(emptyForm);
    assert.equal(emptyParsed.collectNow, false);
    assert.equal(emptyParsed.paymentMethod, "cash");
    assert.equal(emptyParsed.rawPaidAmount, "");

    for (const flagValue of ["on", "true", "1"]) {
      const form = new FormData();
      form.set("collectPaymentNow", flagValue);
      form.set("paymentMethod", "upi");
      form.set("paidAmount", "499.50");
      const parsed = parseOptionalInitialPaymentInput(form);
      assert.equal(parsed.collectNow, true);
      assert.equal(parsed.paymentMethod, "upi");
      assert.equal(parsed.rawPaidAmount, "499.50");
    }
  });

  it("validates instant-payment defaults, partial payments, and error conditions", () => {
    const { validateInitialPaymentBeforeCreate } =
      loadBookingPaymentHelperModule();

    // Skips validation and returns zero when collectNow is false
    const skipped = validateInitialPaymentBeforeCreate({
      collectNow: false,
      servicePrice: 750,
      paymentMethod: "cash",
      rawPaidAmount: "",
      timezone: "Asia/Kolkata",
      bookingDate: "2026-12-28",
    });
    assert.equal(skipped.fieldErrors, null);
    assert.equal(skipped.amount, 0);
    assert.equal(skipped.paymentTimestamp, "");

    // Defaults paidAmount to servicePrice when collectNow is true and paidAmount is blank
    const defaulted = validateInitialPaymentBeforeCreate({
      collectNow: true,
      servicePrice: 799.5,
      paymentMethod: "upi",
      rawPaidAmount: "   ",
      timezone: "Asia/Kolkata",
      bookingDate: "2026-12-28",
    });
    assert.equal(defaulted.fieldErrors, null);
    assert.equal(defaulted.amount, 799.5);
    assert.ok(defaulted.paymentTimestamp.length > 0);

    // Supports valid partial payments (> 0 and <= servicePrice)
    const partial = validateInitialPaymentBeforeCreate({
      collectNow: true,
      servicePrice: 1000,
      paymentMethod: "card",
      rawPaidAmount: "350.25",
      timezone: "Asia/Kolkata",
      bookingDate: "2026-12-28",
    });
    assert.equal(partial.fieldErrors, null);
    assert.equal(partial.amount, 350.25);
    assert.ok(partial.paymentTimestamp.length > 0);

    // Rejects amounts exceeding servicePrice with fieldErrors.paidAmount
    const overpaid = validateInitialPaymentBeforeCreate({
      collectNow: true,
      servicePrice: 500,
      paymentMethod: "cash",
      rawPaidAmount: "550",
      timezone: "Asia/Kolkata",
      bookingDate: "2026-12-28",
    });
    assert.ok(overpaid.fieldErrors?.paidAmount?.length);
    assert.equal(overpaid.amount, 0);

    // Rejects zero, negative, or non-numeric amounts with fieldErrors.paidAmount
    for (const invalidAmount of ["0", "-25", "abc"]) {
      const invalid = validateInitialPaymentBeforeCreate({
        collectNow: true,
        servicePrice: 500,
        paymentMethod: "cash",
        rawPaidAmount: invalidAmount,
        timezone: "Asia/Kolkata",
        bookingDate: "2026-12-28",
      });
      assert.ok(
        invalid.fieldErrors?.paidAmount?.length,
        `Expected fieldErrors.paidAmount for amount "${invalidAmount}"`
      );
      assert.equal(invalid.amount, 0);
    }

    // Rejects invalid payment methods with fieldErrors.paymentMethod
    const badMethod = validateInitialPaymentBeforeCreate({
      collectNow: true,
      servicePrice: 500,
      paymentMethod: "crypto" as PaymentMethod,
      rawPaidAmount: "500",
      timezone: "Asia/Kolkata",
      bookingDate: "2026-12-28",
    });
    assert.ok(badMethod.fieldErrors?.paymentMethod?.length);
    assert.equal(badMethod.amount, 0);
  });

  it("wires instant-payment validation and insertInitialBookingPayment in bookings and customers actions", () => {
    const bookingsActionPath = path.join(
      PROJECT_ROOT,
      "src",
      "lib",
      "actions",
      "bookings.ts"
    );
    const bookingsSrc = fs.readFileSync(bookingsActionPath, "utf8");
    assert.match(
      bookingsSrc,
      /validateInitialPaymentBeforeCreate\(\{[\s\S]*?servicePrice:\s*Number\(service\.price\)/
    );
    assert.ok(
      bookingsSrc.includes("insertInitialBookingPayment(supabase,"),
      "createBookingAction must invoke insertInitialBookingPayment"
    );

    const customersActionPath = path.join(
      PROJECT_ROOT,
      "src",
      "lib",
      "actions",
      "customers.ts"
    );
    const customersSrc = fs.readFileSync(customersActionPath, "utf8");
    assert.match(
      customersSrc,
      /validateInitialPaymentBeforeCreate\(\{[\s\S]*?servicePrice:\s*Number\(service\.price\)/
    );
    assert.ok(
      customersSrc.includes("insertInitialBookingPayment(supabase,"),
      "createCustomerAction must invoke insertInitialBookingPayment"
    );
  });

  it("defaults onboarding timezone to Asia/Kolkata and currency to INR in action and form", () => {
    const businessActionPath = path.join(
      PROJECT_ROOT,
      "src",
      "lib",
      "actions",
      "business.ts"
    );
    const businessSrc = fs.readFileSync(businessActionPath, "utf8");
    assert.ok(
      businessSrc.includes('formData.get("timezone") ?? "Asia/Kolkata"'),
      "registerBusinessAction must default timezone to Asia/Kolkata"
    );
    assert.ok(
      businessSrc.includes('formData.get("currency") ?? "INR"'),
      "registerBusinessAction must default currency to INR"
    );

    const onboardingFormPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "onboarding",
      "business-onboarding-form.tsx"
    );
    const onboardingFormSrc = fs.readFileSync(onboardingFormPath, "utf8");
    assert.match(
      onboardingFormSrc,
      /name="timezone"[\s\S]*?defaultValue="Asia\/Kolkata"/
    );
    assert.match(
      onboardingFormSrc,
      /name="currency"[\s\S]*?defaultValue="INR"/
    );
  });

  it("organizes DASHBOARD_NAV_ITEMS into daily and growth sections covering all 8 routes", () => {
    const navItems = loadDashboardNavItems();
    assert.equal(navItems.length, 8);

    const dailyItems = navItems.filter((item) => item.section === "daily");
    const growthItems = navItems.filter((item) => item.section === "growth");

    assert.equal(dailyItems.length, 5);
    assert.equal(growthItems.length, 3);
    assert.deepEqual(
      Array.from(dailyItems, (item) => item.href),
      [
        "/dashboard",
        "/dashboard/customers",
        "/dashboard/services",
        "/dashboard/payments",
        "/dashboard/reports",
      ]
    );
    assert.deepEqual(
      Array.from(growthItems, (item) => item.href),
      [
        "/dashboard/settings/whatsapp",
        "/dashboard/billing",
        "/dashboard/settings",
      ]
    );
  });

  it("exposes collectPaymentNow, paymentMethod, and paidAmount inputs in customer-form-modal", () => {
    const modalPath = path.join(
      PROJECT_ROOT,
      "src",
      "components",
      "customers",
      "customer-form-modal.tsx"
    );
    const modalSrc = fs.readFileSync(modalPath, "utf8");

    for (const fieldName of ["collectPaymentNow", "paymentMethod", "paidAmount"]) {
      assert.ok(
        modalSrc.includes(`name="${fieldName}"`),
        `customer-form-modal.tsx must expose name="${fieldName}"`
      );
    }
  });
});

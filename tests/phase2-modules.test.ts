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
import {
  isValidPhone,
  normalizeIndianPhoneInput,
  validateBookingAdjustmentInput,
  validateBookingInput,
  validateCustomerInput,
  validatePaymentInput,
  validateServiceInput,
} from "../src/lib/validation";
import type { NavItem } from "../src/types/nexora";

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

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import {
  validateAdminSupportUpdateInput,
  validateSupportRequestInput,
} from "../src/lib/validation";
import type { SupportRequestStatus, SupportTopic } from "../src/types/database";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

describe("Phase 6 Support & Admin Validation", () => {
  const validUuid = "11111111-1111-4111-8111-111111111111";

  it("accepts valid public and business support tickets across all supported topics", () => {
    const topics: SupportTopic[] = [
      "general",
      "onboarding",
      "billing",
      "whatsapp",
      "technical",
    ];

    for (const topic of topics) {
      // Public ticket (no phone / businessName)
      assert.equal(
        validateSupportRequestInput({
          name: "Aarav Mehta",
          email: "aarav@example.com",
          topic,
          subject: `Public inquiry about ${topic}`,
          message:
            "Hello Nexora team, we would like to schedule a quick demo of your platform.",
        }),
        null,
        `Expected public ticket with topic "${topic}" to pass validation`
      );

      // Authenticated / business ticket (with phone & businessName)
      assert.equal(
        validateSupportRequestInput({
          name: "Priya Nair",
          email: "priya@apexdetailing.in",
          phone: "+91 98765 43210",
          businessName: "Apex Detailing Studio",
          topic,
          subject: `Business ticket for ${topic}`,
          message:
            "We need assistance configuring our workspace settings and live alerts.",
        }),
        null,
        `Expected business ticket with topic "${topic}" to pass validation`
      );
    }
  });

  it("rejects short names/subjects/messages, invalid emails, and invalid topics", () => {
    const invalidInput = validateSupportRequestInput({
      name: "A",
      email: "not-an-email",
      phone: "abc",
      businessName: "B".repeat(121),
      topic: "unknown_topic" as SupportTopic,
      subject: "Hi",
      message: "Too short",
    });

    assert.ok(invalidInput);
    assert.ok(invalidInput.name);
    assert.ok(invalidInput.email);
    assert.ok(invalidInput.phone);
    assert.ok(invalidInput.businessName);
    assert.ok(invalidInput.topic);
    assert.ok(invalidInput.subject);
    assert.ok(invalidInput.message);
  });

  it("accepts valid admin support updates across open, in_progress, resolved, and closed statuses", () => {
    const statuses: SupportRequestStatus[] = [
      "open",
      "in_progress",
      "resolved",
      "closed",
    ];

    for (const status of statuses) {
      assert.equal(
        validateAdminSupportUpdateInput({
          requestId: validUuid,
          status,
          adminNotes: `Ticket transitioned to ${status} after verification.`,
        }),
        null,
        `Expected status "${status}" with valid UUID and notes to pass`
      );
    }

    // Optional / empty adminNotes should also pass
    assert.equal(
      validateAdminSupportUpdateInput({
        requestId: validUuid,
        status: "open",
        adminNotes: "",
      }),
      null
    );
  });

  it("rejects invalid UUID, invalid status, and overly long admin notes", () => {
    const invalidUpdate = validateAdminSupportUpdateInput({
      requestId: "not-a-valid-uuid",
      status: "archived" as SupportRequestStatus,
      adminNotes: "N".repeat(2001),
    });

    assert.ok(invalidUpdate);
    assert.ok(invalidUpdate.requestId);
    assert.ok(invalidUpdate.status);
    assert.ok(invalidUpdate.adminNotes);
  });
});

describe("Phase 6 Static SQL & RLS Security Audit", () => {
  it("enforces RLS, public/member insert guards, platform-admin update policy, and admin-gated RPCs", () => {
    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261225170000_phase6_support_requests.sql"
      ),
      "utf8"
    );

    // 1. RLS enabled on public.support_requests
    assert.ok(
      sql.includes(
        "ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;"
      ),
      "Missing ENABLE ROW LEVEL SECURITY on public.support_requests"
    );

    // 2. support_requests_insert_public_or_member enforces status = 'open' and is_business_member(business_id) when non-null
    const insertPolicyMatch = sql.match(
      /CREATE POLICY "support_requests_insert_public_or_member"[\s\S]*?;/
    );
    assert.ok(
      insertPolicyMatch,
      "Missing support_requests_insert_public_or_member policy"
    );
    const insertPolicySql = insertPolicyMatch[0];
    assert.match(insertPolicySql, /status\s*=\s*'open'/);
    assert.match(
      insertPolicySql,
      /business_id IS NULL OR public\.is_business_member\(business_id\)/
    );

    // 3. support_requests_update_platform_admin requires public.is_platform_admin()
    const updatePolicyMatch = sql.match(
      /CREATE POLICY "support_requests_update_platform_admin"[\s\S]*?;/
    );
    assert.ok(
      updatePolicyMatch,
      "Missing support_requests_update_platform_admin policy"
    );
    const updatePolicySql = updatePolicyMatch[0];
    assert.match(updatePolicySql, /USING\s*\(\s*public\.is_platform_admin\(\)\s*\)/);
    assert.match(
      updatePolicySql,
      /WITH CHECK\s*\(\s*public\.is_platform_admin\(\)\s*\)/
    );

    // 4. Both admin directory RPCs enforce IF NOT public.is_platform_admin() THEN RAISE EXCEPTION
    const businessDirFnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION public\.get_platform_admin_business_directory\(\)[\s\S]*?\$\$;/
    );
    assert.ok(
      businessDirFnMatch,
      "Missing get_platform_admin_business_directory function"
    );
    assert.match(
      businessDirFnMatch[0],
      /IF NOT public\.is_platform_admin\(\) THEN\s+RAISE EXCEPTION/
    );

    const customersFnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION public\.get_platform_admin_customers\([\s\S]*?\$\$;/
    );
    assert.ok(
      customersFnMatch,
      "Missing get_platform_admin_customers function"
    );
    assert.match(
      customersFnMatch[0],
      /IF NOT public\.is_platform_admin\(\) THEN\s+RAISE EXCEPTION/
    );
  });
});

describe("Phase 6 Static App & SEO Audit", () => {
  it("disallows private routes (/dashboard/ and /onboarding) in src/app/robots.ts", () => {
    const robotsContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "app", "robots.ts"),
      "utf8"
    );

    assert.ok(robotsContent.includes('"/dashboard/"'));
    assert.ok(robotsContent.includes('"/onboarding"'));
  });

  it("includes public marketing routes (/, /pricing, /contact) and never includes /dashboard in src/app/sitemap.ts", () => {
    const sitemapContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "app", "sitemap.ts"),
      "utf8"
    );

    assert.ok(sitemapContent.includes("url: BASE_URL"));
    assert.ok(sitemapContent.includes("`${BASE_URL}/pricing`"));
    assert.ok(sitemapContent.includes("`${BASE_URL}/contact`"));
    assert.equal(
      sitemapContent.includes("/dashboard"),
      false,
      "sitemap.ts must never include /dashboard routes"
    );
  });

  it("never references SUPABASE_SERVICE_ROLE_KEY in src/lib/data/admin.ts or src/lib/actions/support.ts", () => {
    const targets = [
      path.join(PROJECT_ROOT, "src", "lib", "data", "admin.ts"),
      path.join(PROJECT_ROOT, "src", "lib", "actions", "support.ts"),
    ];

    for (const filePath of targets) {
      const content = fs.readFileSync(filePath, "utf8");
      assert.equal(
        content.includes("SUPABASE_SERVICE_ROLE_KEY"),
        false,
        `${filePath} must never reference SUPABASE_SERVICE_ROLE_KEY`
      );
    }
  });
});

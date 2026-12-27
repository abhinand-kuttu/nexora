import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import vm from "node:vm";
import ts from "typescript";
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

  it("exposes Razorpay KYC compliance pages (/privacy, /terms, /refund-policy) with PublicHeader, PublicFooter, and no service-role references", () => {
    const legalPages = [
      path.join(PROJECT_ROOT, "src", "app", "privacy", "page.tsx"),
      path.join(PROJECT_ROOT, "src", "app", "terms", "page.tsx"),
      path.join(PROJECT_ROOT, "src", "app", "refund-policy", "page.tsx"),
    ];

    for (const filePath of legalPages) {
      assert.equal(fs.existsSync(filePath), true, `Missing legal page: ${filePath}`);
      const content = fs.readFileSync(filePath, "utf8");
      assert.ok(
        content.includes("PublicHeader"),
        `${filePath} must import and render PublicHeader`
      );
      assert.ok(
        content.includes("PublicFooter"),
        `${filePath} must import and render PublicFooter`
      );
      assert.equal(
        content.includes("SUPABASE_SERVICE_ROLE_KEY"),
        false,
        `${filePath} must never reference SUPABASE_SERVICE_ROLE_KEY`
      );
    }
  });

  it("links to /privacy, /terms, and /refund-policy from PublicFooter and includes them in sitemap.ts without /dashboard", () => {
    const footerContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "components", "marketing", "public-footer.tsx"),
      "utf8"
    );
    const sitemapContent = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "app", "sitemap.ts"),
      "utf8"
    );

    for (const route of ["/privacy", "/terms", "/refund-policy"]) {
      assert.ok(
        footerContent.includes(`"${route}"`),
        `public-footer.tsx must link to ${route}`
      );
      assert.ok(
        sitemapContent.includes(`\`\${BASE_URL}${route}\``),
        `sitemap.ts must include ${route}`
      );
    }

    assert.equal(
      sitemapContent.includes("/dashboard"),
      false,
      "sitemap.ts must never include /dashboard routes"
    );
  });

  it("reads only non-secret NEXT_PUBLIC_* env vars in src/lib/legal/company.ts", () => {
    const companyPath = path.join(PROJECT_ROOT, "src", "lib", "legal", "company.ts");
    const content = fs.readFileSync(companyPath, "utf8");

    assert.equal(
      content.includes("process.env["),
      false,
      "company.ts must not use bracket-indexed process.env access"
    );

    const envMatches = [...content.matchAll(/process\.env\.([A-Za-z0-9_]+)/g)];
    assert.ok(
      envMatches.length > 0,
      "company.ts should read optional NEXT_PUBLIC_* company metadata"
    );

    for (const [, envName] of envMatches) {
      assert.ok(
        envName.startsWith("NEXT_PUBLIC_"),
        `company.ts must only read NEXT_PUBLIC_* variables (found ${envName})`
      );
    }

    for (const secretKey of [
      "SUPABASE_SERVICE_ROLE_KEY",
      "RAZORPAY_KEY_SECRET",
      "WHATSAPP_ACCESS_TOKEN",
    ]) {
      assert.equal(
        content.includes(secretKey),
        false,
        `company.ts must never reference ${secretKey}`
      );
    }
  });
});

interface NextHeaderEntry {
  key: string;
  value: string;
}

interface NextHeaderRule {
  source: string;
  headers: NextHeaderEntry[];
}

function loadNextConfigFromSource(): {
  headers?: () => Promise<NextHeaderRule[]>;
} {
  const nextConfigPath = path.join(PROJECT_ROOT, "next.config.ts");
  const source = fs.readFileSync(nextConfigPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });

  const moduleObj: { exports: { default?: unknown } } = { exports: {} };
  const context = vm.createContext({
    exports: moduleObj.exports,
    module: moduleObj,
  });
  vm.runInContext(transpiled.outputText, context);
  return (moduleObj.exports.default ?? moduleObj.exports) as {
    headers?: () => Promise<NextHeaderRule[]>;
  };
}

describe("Phase 6 Security Hardening Audits", () => {
  it("defines next.config.ts headers() with required browser security headers across /:path*", async () => {
    const config = loadNextConfigFromSource();
    assert.equal(
      typeof config.headers,
      "function",
      "next.config.ts must define an async headers() function"
    );

    const rules = await config.headers!();
    assert.ok(Array.isArray(rules) && rules.length > 0);

    const catchAllRule = rules.find((rule) => rule.source === "/:path*");
    assert.ok(
      catchAllRule,
      'next.config.ts headers() must apply security headers to "/:path*"'
    );

    const headerMap = new Map(
      catchAllRule.headers.map((entry) => [entry.key, entry.value])
    );

    assert.equal(headerMap.get("X-Content-Type-Options"), "nosniff");
    assert.equal(headerMap.get("X-Frame-Options"), "DENY");
    assert.ok(
      headerMap.get("Referrer-Policy")?.trim(),
      "Referrer-Policy header must be set"
    );
    assert.ok(
      headerMap.get("Permissions-Policy")?.trim(),
      "Permissions-Policy header must be set"
    );
    assert.equal(
      headerMap.get("Cross-Origin-Opener-Policy"),
      "same-origin-allow-popups"
    );
  });

  it("audits 20261226170000_phase6_security_hardening.sql for RLS, partial indexes, and idempotent RPC locks", () => {
    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261226170000_phase6_security_hardening.sql"
      ),
      "utf8"
    );

    // 1. razorpay_payments_insert_owner_created_only enforces verified_webhook_event_id IS NULL
    const insertPolicyMatch = sql.match(
      /CREATE POLICY "razorpay_payments_insert_owner_created_only"[\s\S]*?;/
    );
    assert.ok(
      insertPolicyMatch,
      "Missing razorpay_payments_insert_owner_created_only policy"
    );
    const insertPolicySql = insertPolicyMatch[0];
    assert.match(insertPolicySql, /status\s*=\s*'created'/);
    assert.match(insertPolicySql, /signature_verified\s*=\s*false/);
    assert.match(insertPolicySql, /webhook_verified\s*=\s*false/);
    assert.match(insertPolicySql, /verified_webhook_event_id\s+IS\s+NULL/);
    assert.match(insertPolicySql, /verified_at\s+IS\s+NULL/);
    assert.match(insertPolicySql, /gateway_payment_id\s+IS\s+NULL/);

    // 2. Partial unique index for one installation per business & partial connected WhatsApp index
    assert.match(
      sql,
      /CREATE UNIQUE INDEX IF NOT EXISTS uq_razorpay_payments_one_installation_per_business[\s\S]*?ON public\.razorpay_payments\s*\(business_id\)[\s\S]*?WHERE purpose = 'installation_fee' AND status IN \('authorized', 'paid'\);/
    );
    assert.match(
      sql,
      /CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_connected_phone[\s\S]*?ON public\.whatsapp_connections\s*\(phone_number_id\)[\s\S]*?WHERE status = 'connected';/
    );

    // 3. public.razorpay_webhook_events RLS & platform admin SELECT policy
    assert.ok(
      sql.includes(
        "ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;"
      ),
      "Missing ENABLE ROW LEVEL SECURITY on public.razorpay_webhook_events"
    );
    const webhookPolicyMatch = sql.match(
      /CREATE POLICY "razorpay_webhook_events_select_platform_admin"[\s\S]*?;/
    );
    assert.ok(
      webhookPolicyMatch,
      "Missing razorpay_webhook_events_select_platform_admin policy"
    );
    assert.match(
      webhookPolicyMatch[0],
      /FOR SELECT TO authenticated\s+USING\s*\(\s*public\.is_platform_admin\(\)\s*\)/
    );

    // 4. apply_verified_razorpay_installation_payment locks business_subscriptions & rejects settled fees
    const installFnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION public\.apply_verified_razorpay_installation_payment\([\s\S]*?\$\$;/
    );
    assert.ok(
      installFnMatch,
      "Missing apply_verified_razorpay_installation_payment function"
    );
    const installFnSql = installFnMatch[0];
    assert.match(
      installFnSql,
      /SELECT \* INTO v_subscription\s+FROM public\.business_subscriptions\s+WHERE business_id = v_payment\.business_id\s+FOR UPDATE;/
    );
    assert.match(
      installFnSql,
      /v_subscription\.setup_fee_status IN \('paid', 'waived'\)/
    );
    assert.ok(installFnSql.includes("'installation_already_settled'"));

    // 5. apply_verified_razorpay_subscription_event deduplication, strict paid events, & failed_payment_count guard
    const subFnMatch = sql.match(
      /CREATE OR REPLACE FUNCTION public\.apply_verified_razorpay_subscription_event\([\s\S]*?\$\$;/
    );
    assert.ok(
      subFnMatch,
      "Missing apply_verified_razorpay_subscription_event function"
    );
    const subFnSql = subFnMatch[0];
    assert.match(
      subFnSql,
      /COALESCE\(v_subscription\.last_webhook_event_id,\s*''\)\s*=\s*v_clean_webhook_event_id/
    );
    assert.ok(subFnSql.includes("'duplicate_event', true"));
    assert.match(
      subFnSql,
      /v_is_paid_event\s*:=\s*v_clean_event IN \('subscription\.activated',\s*'subscription\.charged'\);/
    );
    assert.match(subFnSql, /IF v_is_paid_event[\s\S]*?INSERT INTO public\.razorpay_payments/);
    assert.match(
      subFnSql,
      /WHEN v_clean_event IN \('subscription\.pending',\s*'subscription\.halted'\)\s+AND COALESCE\(last_webhook_event_id,\s*''\)\s*<>\s*COALESCE\(v_clean_webhook_event_id,\s*''\)\s+THEN failed_payment_count \+ 1/
    );
  });

  it("audits payment-gateway-webhook for event idempotency, payment.authorized skip, subscription payment.failed, HMAC 401, and mode guards", () => {
    const webhookSrc = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "payment-gateway-webhook",
        "index.ts"
      ),
      "utf8"
    );

    // HMAC-SHA256 verification failing closed with 401
    assert.ok(webhookSrc.includes('hash: "SHA-256"'));
    assert.match(
      webhookSrc,
      /if \(!signatureValid\)\s*\{[\s\S]*?status:\s*401/
    );

    // Mode guards: PAYMENT_GATEWAY_LIVE_ENABLED === "true" and RAZORPAY_MODE === "test"
    assert.ok(
      webhookSrc.includes('Deno.env.get("PAYMENT_GATEWAY_LIVE_ENABLED") === "true"')
    );
    assert.match(
      webhookSrc,
      /Deno\.env\.get\("RAZORPAY_MODE"\)[\s\S]*?\.toLowerCase\(\)\s*===\s*"test"/
    );
    assert.ok(webhookSrc.includes('"payment_gateway_not_live"'));

    // razorpay_webhook_events idempotency tracking
    assert.ok(webhookSrc.includes('.from("razorpay_webhook_events")'));
    assert.ok(webhookSrc.includes('eventInsertError.code === "23505"'));
    assert.ok(webhookSrc.includes('status: "processing"'));
    assert.ok(webhookSrc.includes('status: "processed"'));

    // payment.authorized skip without crediting or activating
    assert.ok(webhookSrc.includes('eventName === "payment.authorized"'));
    assert.ok(webhookSrc.includes('"authorization_only_not_captured"'));

    // Subscription payment.failed handling
    assert.ok(webhookSrc.includes('eventName === "payment.failed"'));
    assert.match(
      webhookSrc,
      /subscriptionId \|\| notesPurpose === "monthly_subscription"/
    );
    assert.ok(webhookSrc.includes('purpose: "monthly_subscription"'));
  });

  it("audits whatsapp-marketing-webhook for msg.context?.id and tenant-scoped marketing_message_logs STOP opt-out resolution", () => {
    const waWebhookSrc = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "functions",
        "whatsapp-marketing-webhook",
        "index.ts"
      ),
      "utf8"
    );

    // Uses msg.context?.id for reply attribution
    assert.ok(waWebhookSrc.includes("msg.context?.id"));
    assert.match(
      waWebhookSrc,
      /from\("marketing_message_logs"\)[\s\S]*?\.eq\("provider_message_id",\s*contextMessageId\)[\s\S]*?\.eq\("phone_number_id",\s*phoneNumberId\)/
    );

    // Scoped fallback via connected business count or recent marketing_message_logs for phone_number_id
    assert.ok(waWebhookSrc.includes("connectedBusinessIds.length === 1"));
    assert.match(
      waWebhookSrc,
      /from\("marketing_message_logs"\)[\s\S]*?\.eq\("phone_number_id",\s*phoneNumberId\)/
    );

    // Never unsubscribes blindly without a resolved businessId; all customer updates are tenant-scoped
    assert.ok(waWebhookSrc.includes("if (!businessId) continue;"));
    assert.ok(waWebhookSrc.includes('.eq("business_id", matchedBusinessId)'));
    assert.ok(waWebhookSrc.includes('.eq("business_id", businessId)'));
  });

  it("audits src/lib/actions/razorpay.ts for 23505 concurrent installation handling and Test Mode / live-disabled guards", () => {
    const razorpayActionSrc = fs.readFileSync(
      path.join(PROJECT_ROOT, "src", "lib", "actions", "razorpay.ts"),
      "utf8"
    );

    // Concurrent installation fee conflict handling (23505)
    assert.ok(razorpayActionSrc.includes('insertError?.code === "23505"'));
    assert.ok(
      razorpayActionSrc.includes(
        "One-time installation and onboarding fee (₹10,000) is already authorized or paid for this business."
      )
    );

    // Preserves Test Mode & blocked live payment guards + signature-only verification invariant
    assert.ok(razorpayActionSrc.includes("isRazorpayCheckoutAllowed()"));
    assert.ok(razorpayActionSrc.includes("getRazorpayBlockedMessage()"));
    assert.ok(razorpayActionSrc.includes("RAZORPAY_MODE=test"));
    assert.ok(razorpayActionSrc.includes("PAYMENT_GATEWAY_LIVE_ENABLED=true"));
    assert.ok(
      razorpayActionSrc.includes(
        "NEVER mutates wallet balances, order status, or subscription status"
      )
    );
  });

  it("restricts only backend-only SECURITY DEFINER RPCs to service_role without revoking frontend/RLS helpers", () => {
    const sql = fs.readFileSync(
      path.join(
        PROJECT_ROOT,
        "supabase",
        "migrations",
        "20261226203000_revoke_anon_auth_backend_rpcs.sql"
      ),
      "utf8"
    );

    const backendOnlyFns = [
      "apply_verified_razorpay_installation_payment",
      "apply_verified_razorpay_topup",
      "apply_verified_razorpay_refund",
      "apply_verified_razorpay_subscription_event",
      "invoke_daily_whatsapp_reports",
      "invoke_whatsapp_marketing_campaigns",
    ];

    for (const fnName of backendOnlyFns) {
      assert.match(
        sql,
        new RegExp(
          `REVOKE ALL ON FUNCTION public\\.${fnName}\\([\\s\\S]*?\\) FROM PUBLIC, anon, authenticated;`,
          "m"
        ),
        `${fnName} must revoke PUBLIC, anon, authenticated`
      );
      assert.match(
        sql,
        new RegExp(
          `GRANT EXECUTE ON FUNCTION public\\.${fnName}\\([\\s\\S]*?\\) TO service_role;`,
          "m"
        ),
        `${fnName} must grant EXECUTE to service_role`
      );
    }

    const frontendAndRlsFns = [
      "create_business_with_owner",
      "get_platform_admin_business_directory",
      "get_platform_admin_customers",
      "is_business_member",
      "has_business_role",
      "is_platform_admin",
    ];

    const sqlWithoutComments = sql.replace(/--.*$/gm, "");

    for (const fnName of frontendAndRlsFns) {
      assert.equal(
        new RegExp(`REVOKE\\b[^;]*?public\\.${fnName}\\b`, "i").test(
          sqlWithoutComments
        ),
        false,
        `Must NEVER revoke permissions from frontend/RLS function ${fnName}`
      );
    }
  });
});

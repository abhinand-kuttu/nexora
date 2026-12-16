import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseConfigStatus } from "../src/lib/supabase/env";
import {
  isValidEmail,
  isValidPhone,
  isValidTime24h,
  isValidUuid,
  sanitizeRedirectPath,
  validateBusinessInput,
  validatePasswordStrength,
} from "../src/lib/validation";
import type { Database } from "../src/types/database";

const PROJECT_ROOT = path.resolve(__dirname, "..", "..");

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function loadEnvLocalIfPresent(): Record<string, string> {
  const envPath = path.join(PROJECT_ROOT, ".env.local");
  const parsed: Record<string, string> = {};
  if (!fs.existsSync(envPath)) {
    return parsed;
  }
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    parsed[key] = rawValue.replace(/^["']|["']$/g, "");
  }
  return parsed;
}

describe("Validation & Open-Redirect Security", () => {
  it("validates emails, phones, UUIDs, and 24-hour times", () => {
    assert.equal(isValidEmail("owner@sparklewash.com"), true);
    assert.equal(isValidEmail("not-an-email"), false);

    assert.equal(isValidPhone("+1 555 234 5678"), true);
    assert.equal(isValidPhone("123"), false);

    assert.equal(
      isValidUuid("550e8400-e29b-41d4-a716-446655440000"),
      true
    );
    assert.equal(isValidUuid("not-a-uuid"), false);

    assert.equal(isValidTime24h("20:00"), true);
    assert.equal(isValidTime24h("25:99"), false);
  });

  it("enforces strong passwords", () => {
    assert.notEqual(validatePasswordStrength("short1"), null);
    assert.notEqual(validatePasswordStrength("onlyletters"), null);
    assert.notEqual(validatePasswordStrength("12345678"), null);
    assert.equal(validatePasswordStrength("Nexora2026"), null);
  });

  it("blocks open-redirect targets and keeps valid internal paths", () => {
    assert.equal(sanitizeRedirectPath("/dashboard/settings"), "/dashboard/settings");
    assert.equal(sanitizeRedirectPath("//evil.com"), "/dashboard");
    assert.equal(sanitizeRedirectPath("https://evil.com"), "/dashboard");
    assert.equal(sanitizeRedirectPath("/\\evil.com"), "/dashboard");
    assert.equal(sanitizeRedirectPath(undefined), "/dashboard");
  });

  it("validates full business onboarding payloads", () => {
    const valid = validateBusinessInput({
      name: "Sparkle Auto Spa",
      ownerName: "Alex Morgan",
      email: "alex@sparkle.com",
      phone: "+1 555 019 9988",
      categoryId: "550e8400-e29b-41d4-a716-446655440000",
      address: "480 Bayshore Blvd, Austin, TX",
      timezone: "America/Chicago",
      currency: "USD",
    });
    assert.equal(valid, null);

    const invalid = validateBusinessInput({
      name: "A",
      ownerName: "",
      email: "bad",
      phone: "1",
      categoryId: "bad-id",
      address: "123",
      timezone: "UTC",
      currency: "USD",
    });
    assert.ok(invalid?.name);
    assert.ok(invalid?.ownerName);
    assert.ok(invalid?.email);
    assert.ok(invalid?.phone);
    assert.ok(invalid?.categoryId);
    assert.ok(invalid?.address);
  });
});

describe("Supabase Env Guardrails & Static Security Audit", () => {
  it("rejects missing or placeholder Supabase credentials", () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    try {
      delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      assert.equal(getSupabaseConfigStatus().configured, false);

      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://your-project-ref.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "your-supabase-anon-key";
      assert.equal(getSupabaseConfigStatus().configured, false);

      process.env.NEXT_PUBLIC_SUPABASE_URL = "https://demo-nexora.supabase.co";
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.demo";
      assert.equal(getSupabaseConfigStatus().configured, true);
    } finally {
      if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
      else process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;

      if (prevKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });

  it("never references SUPABASE_SERVICE_ROLE_KEY inside src/", () => {
    const srcFiles = collectSourceFiles(path.join(PROJECT_ROOT, "src"));
    assert.ok(srcFiles.length > 0);
    for (const filePath of srcFiles) {
      const contents = fs.readFileSync(filePath, "utf8");
      assert.equal(
        contents.includes("SUPABASE_SERVICE_ROLE_KEY"),
        false,
        `Security violation: SUPABASE_SERVICE_ROLE_KEY referenced in ${filePath}`
      );
    }
  });

  it("enforces RLS and multi-tenant primitives in SQL migration", () => {
    const migrationPath = path.join(
      PROJECT_ROOT,
      "supabase",
      "migrations",
      "20261216180000_phase1_foundation.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    for (const table of [
      "public.business_categories",
      "public.profiles",
      "public.businesses",
      "public.business_members",
      "public.notification_preferences",
    ]) {
      assert.ok(
        sql.includes(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY;`),
        `Missing RLS enablement for ${table}`
      );
    }

    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.is_business_member"));
    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.has_business_role"));
    assert.ok(sql.includes("CREATE OR REPLACE FUNCTION public.create_business_with_owner"));
    assert.ok(sql.includes("'car_wash'"));
    assert.ok(sql.includes("'Car Wash'"));
  });
});

const localEnv = loadEnvLocalIfPresent();
const liveUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? localEnv.NEXT_PUBLIC_SUPABASE_URL;
const liveAnon =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? localEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const liveService =
  process.env.SUPABASE_SERVICE_ROLE_KEY ?? localEnv.SUPABASE_SERVICE_ROLE_KEY;

const hasLiveTestEnv =
  Boolean(liveUrl && liveAnon && liveService) &&
  !liveUrl!.includes("your-project-ref.supabase.co");

describe("Live Supabase Auth, Business Onboarding & Multi-Tenant RLS", {
  skip: hasLiveTestEnv
    ? false
    : "Skipped live DB tests: configure .env.local with NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, and SUPABASE_SERVICE_ROLE_KEY to execute.",
}, () => {
  it("isolates businesses and notification_preferences across owners via RLS", async () => {
    const admin = createClient<Database>(liveUrl!, liveService!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const emailA = `owner-a-${suffix}@example.com`;
    const emailB = `owner-b-${suffix}@example.com`;
    const password = "NexoraTest2026!";

    let userAId: string | undefined;
    let userBId: string | undefined;

    try {
      const resA = await admin.auth.admin.createUser({
        email: emailA,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Owner Alpha" },
      });
      assert.equal(resA.error, null);
      userAId = resA.data.user.id;

      const resB = await admin.auth.admin.createUser({
        email: emailB,
        password,
        email_confirm: true,
        user_metadata: { full_name: "Owner Beta" },
      });
      assert.equal(resB.error, null);
      userBId = resB.data.user.id;

      const clientA = createClient<Database>(liveUrl!, liveAnon!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const clientB = createClient<Database>(liveUrl!, liveAnon!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const loginA = await clientA.auth.signInWithPassword({ email: emailA, password });
      assert.equal(loginA.error, null);

      const loginB = await clientB.auth.signInWithPassword({ email: emailB, password });
      assert.equal(loginB.error, null);

      const { data: cat } = await clientA
        .from("business_categories")
        .select("id")
        .eq("slug", "car_wash")
        .single();
      assert.ok(cat?.id);

      const bizA = await clientA.rpc("create_business_with_owner", {
        p_name: `Alpha Wash ${suffix}`,
        p_owner_name: "Owner Alpha",
        p_email: emailA,
        p_phone: "+1 555 111 2222",
        p_category_id: cat.id,
        p_address: "100 Alpha St",
      });
      assert.equal(bizA.error, null);
      assert.ok(bizA.data?.id);

      const bizB = await clientB.rpc("create_business_with_owner", {
        p_name: `Beta Wash ${suffix}`,
        p_owner_name: "Owner Beta",
        p_email: emailB,
        p_phone: "+1 555 333 4444",
        p_category_id: cat.id,
        p_address: "200 Beta St",
      });
      assert.equal(bizB.error, null);
      assert.ok(bizB.data?.id);

      // Owner A cannot see Owner B's business or notification preferences
      const crossSelectBiz = await clientA
        .from("businesses")
        .select("*")
        .eq("id", bizB.data.id);
      assert.equal(crossSelectBiz.data?.length ?? 0, 0);

      const crossSelectPrefs = await clientA
        .from("notification_preferences")
        .select("*")
        .eq("business_id", bizB.data.id);
      assert.equal(crossSelectPrefs.data?.length ?? 0, 0);

      // Owner A can update their own business
      const ownUpdate = await clientA
        .from("businesses")
        .update({ phone: "+1 555 999 0000" })
        .eq("id", bizA.data.id)
        .select("phone")
        .single();
      assert.equal(ownUpdate.error, null);
      assert.equal(ownUpdate.data?.phone, "+1 555 999 0000");

      // Unauthenticated anon client cannot read tenant tables
      const anonClient = createClient<Database>(liveUrl!, liveAnon!, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const anonBiz = await anonClient.from("businesses").select("id");
      assert.equal(anonBiz.data?.length ?? 0, 0);
    } finally {
      if (userAId) await admin.auth.admin.deleteUser(userAId);
      if (userBId) await admin.auth.admin.deleteUser(userBId);
    }
  });
});

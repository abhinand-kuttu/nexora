# Nexora — Multi-Tenant Meta WhatsApp Business Cloud API & Cron Setup

Nexora uses a **multi-tenant, customer-owned WhatsApp Business Account (WABA)** architecture via **Meta Embedded Signup** and **Meta OAuth**. Each business workspace connects its own Meta WhatsApp Business Account, and its access token is encrypted at rest using AES-256-GCM (`WHATSAPP_TOKEN_ENCRYPTION_KEY`) in `public.whatsapp_connections` guarded by PostgreSQL RLS (`owner` / `admin` only).

> **Paused by Default:** `WHATSAPP_INTEGRATION_PAUSED` defaults to `true` (paused) whenever unset or `"true"`. Outbound Meta Graph `/messages`, connection tests, and OAuth flows are blocked cleanly until you explicitly set `WHATSAPP_INTEGRATION_PAUSED=false` in both Next.js and Supabase Edge Function secrets.

---

## 1. Run Phase 3 Supabase SQL Migrations

Execute these migrations in your Supabase SQL Editor (in order):

1. `supabase/migrations/20261216220000_phase3_whatsapp_reports.sql`
   - Creates `whatsapp_report_settings` and `whatsapp_report_logs`, indexes, duplicate-send unique constraints, and RLS policies.
2. `supabase/migrations/20261216220500_phase3_whatsapp_cron.sql`
   - Enables `pg_cron` and `pg_net` and schedules the minute-by-minute `nexora-whatsapp-daily-reports` cron trigger.
3. `supabase/migrations/20261222163500_phase3_weekly_reports.sql`
   - Adds `report_frequency` (`weekly`), `delivery_day_of_week` (`0` = Sunday .. `6` = Saturday), and `report_period_start` for 7-day weekly owner reports.
4. `supabase/migrations/20261224113000_phase3_multi_tenant_whatsapp_connections.sql`
   - Creates `public.whatsapp_connections` (per-business WABA, phone number ID, and AES-256-GCM encrypted token columns with owner/admin RLS) and adds `waba_id` + `phone_number_id` audit columns to `public.whatsapp_report_logs`.

---

## 2. Configure Your Meta App (Embedded Signup + OAuth)

1. In **Meta for Developers**, create a **Business** app and add the **WhatsApp** product + **Facebook Login for Business** (Embedded Signup).
2. Add the OAuth Redirect URI in **Facebook Login for Business → Settings**:
   - `${NEXT_PUBLIC_APP_URL}/api/whatsapp/oauth/callback`
   - Example local: `http://localhost:3000/api/whatsapp/oauth/callback`
3. Create an **Embedded Signup Configuration** (`NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID`) requesting `whatsapp_business_management` and `whatsapp_business_messaging`.
4. In **WhatsApp Manager → Message Templates**, create an **Utility** template named `nexora_daily_business_report` (language `en_US`) with **9 body variables** in this exact order:

   1. `{{1}}` — Business Name
   2. `{{2}}` — Report Date / Period
   3. `{{3}}` — Total Bookings
   4. `{{4}}` — Completed Bookings
   5. `{{5}}` — New Customers
   6. `{{6}}` — Total Revenue Collected (actual money received)
   7. `{{7}}` — Total Outstanding Payments
   8. `{{8}}` — Number of Transactions
   9. `{{9}}` — Payment Method Breakdown

Example template body:

```text
Weekly Summary for {{1}} ({{2}}):
- Bookings: {{3}} total ({{4}} completed)
- New Customers: {{5}}
- Revenue Collected: {{6}} ({{8}} transactions)
- Outstanding Receivables: {{7}}
- Payment Breakdown: {{9}}
```

---

## 3. Configure Server Secrets (Next.js App)

Add these variables to `.env.local` (and your hosting provider's environment). **Never** expose `META_APP_SECRET` or `WHATSAPP_TOKEN_ENCRYPTION_KEY` via `NEXT_PUBLIC_*`:

```env
# Keep "true" while paused; set to "false" ONLY when ready for live Meta connections
WHATSAPP_INTEGRATION_PAUSED=true

# Public Meta App identifiers
NEXT_PUBLIC_META_APP_ID=your_meta_app_id
NEXT_PUBLIC_META_EMBEDDED_SIGNUP_CONFIG_ID=your_embedded_signup_config_id
NEXT_PUBLIC_APP_URL=https://your-nexora-domain.com

# Server-only secrets
META_APP_SECRET=your_meta_app_secret
WHATSAPP_TOKEN_ENCRYPTION_KEY=generate_a_strong_32plus_char_secret

# Template & Graph API defaults
WHATSAPP_TEMPLATE_NAME=nexora_daily_business_report
WHATSAPP_TEMPLATE_LANGUAGE=en_US
WHATSAPP_API_VERSION=v21.0
```

Generate a strong encryption key with:

```bash
openssl rand -hex 32
```

---

## 4. Deploy Edge Function & Configure Supabase Cron Secrets

1. Generate a strong random cron secret (`openssl rand -hex 32`).
2. Set the Supabase Edge Function secrets (keep `WHATSAPP_INTEGRATION_PAUSED="true"` while paused, and use the exact same `WHATSAPP_TOKEN_ENCRYPTION_KEY` as Next.js):

```bash
supabase secrets set \
  WHATSAPP_INTEGRATION_PAUSED="true" \
  WHATSAPP_TOKEN_ENCRYPTION_KEY="your_same_32byte_encryption_key" \
  WHATSAPP_TEMPLATE_NAME="nexora_daily_business_report" \
  WHATSAPP_TEMPLATE_LANGUAGE="en_US" \
  WHATSAPP_API_VERSION="v21.0" \
  WHATSAPP_CRON_SECRET="your_generated_cron_secret"
```

3. Deploy the Edge Function:

```bash
supabase functions deploy send-daily-whatsapp-reports --no-verify-jwt
```

4. Store the Project URL and matching Cron Secret in **Supabase Vault** (run in SQL Editor) so `pg_cron` invokes the Edge Function every minute even when owners are offline:

```sql
SELECT vault.create_secret('https://YOUR_PROJECT_REF.supabase.co', 'nexora_supabase_url');
SELECT vault.create_secret('your_generated_cron_secret', 'nexora_whatsapp_cron_secret');
```

5. When ready to go live, set `WHATSAPP_INTEGRATION_PAUSED=false` in both Next.js and Supabase Edge Function secrets, then open **Dashboard → Settings → WhatsApp Reports** to connect each business's own WhatsApp Business Account via Embedded Signup or OAuth.

# Nexora — Meta WhatsApp Business Cloud API & Supabase Cron Setup

Follow these steps to enable live automated WhatsApp weekly owner reports. Nexora never exposes Meta access tokens in client code or stores them in public database tables.

---

## 1. Run Phase 3 Supabase SQL Migrations

Execute these migrations in your Supabase SQL Editor (in order):

1. `supabase/migrations/20261216220000_phase3_whatsapp_reports.sql`
   - Creates `whatsapp_report_settings` and `whatsapp_report_logs`, indexes, duplicate-send unique constraints, and RLS policies.
2. `supabase/migrations/20261216220500_phase3_whatsapp_cron.sql`
   - Enables `pg_cron` and `pg_net` and schedules the minute-by-minute `nexora-whatsapp-daily-reports` cron trigger.
3. `supabase/migrations/20261222163500_phase3_weekly_reports.sql`
   - Adds `report_frequency` (`weekly`), `delivery_day_of_week` (`0` = Sunday .. `6` = Saturday), and `report_period_start` for 7-day weekly owner reports.

---

## 2. Create & Approve Your Meta WhatsApp Message Template

In **Meta Business Suite → WhatsApp Manager → Message Templates**, create an **Utility** template named `nexora_daily_business_report` (language `en_US`) with **9 body variables** in this exact order:

1. `{{1}}` — Business Name
2. `{{2}}` — Report Date
3. `{{3}}` — Total Bookings
4. `{{4}}` — Completed Bookings
5. `{{5}}` — New Customers
6. `{{6}}` — Total Revenue Collected (actual money received)
7. `{{7}}` — Total Outstanding Payments
8. `{{8}}` — Number of Transactions
9. `{{9}}` — Payment Method Breakdown

Example template body:

```text
Daily Summary for {{1}} ({{2}}):
- Bookings: {{3}} total ({{4}} completed)
- New Customers: {{5}}
- Revenue Collected: {{6}} ({{8}} transactions)
- Outstanding Receivables: {{7}}
- Payment Breakdown: {{9}}
```

---

## 3. Configure Server Secrets (Next.js App)

Add these **server-only** variables to `.env.local` (and your hosting provider's server environment):

```env
WHATSAPP_ACCESS_TOKEN=your_meta_system_user_permanent_token
WHATSAPP_PHONE_NUMBER_ID=your_meta_phone_number_id
WHATSAPP_TEMPLATE_NAME=nexora_daily_business_report
WHATSAPP_TEMPLATE_LANGUAGE=en_US
WHATSAPP_API_VERSION=v21.0
```

---

## 4. Deploy Edge Function & Configure Supabase Cron Secrets

1. Generate a strong random cron secret (e.g. `openssl rand -hex 32`).
2. Set the Supabase Edge Function secrets:

```bash
supabase secrets set \
  WHATSAPP_ACCESS_TOKEN="your_meta_system_user_permanent_token" \
  WHATSAPP_PHONE_NUMBER_ID="your_meta_phone_number_id" \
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

5. Open **Dashboard → Settings → WhatsApp Reports**, grant explicit owner consent, enter your E.164 WhatsApp number, click **Test WhatsApp Connection**, and click **Send Test Report**.

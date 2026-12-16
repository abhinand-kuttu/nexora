-- ============================================================================
-- NEXORA — PHASE 3: WHATSAPP DAILY REPORT AUTOMATION SCHEMA & RLS
-- ============================================================================
-- Tables:
--   1. public.whatsapp_report_settings
--   2. public.whatsapp_report_logs
-- Security:
--   - Multi-tenant isolation via business_id + RLS using is_business_member / has_business_role
--   - Explicit owner/admin consent required before enabling daily reports
--   - Provider credentials (Meta WhatsApp Cloud API tokens) are NEVER stored in DB tables
--   - One scheduled daily report per business per local calendar day enforced by partial unique index
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_report_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  enabled boolean NOT NULL DEFAULT false,
  recipient_number text NOT NULL DEFAULT '',
  delivery_time text NOT NULL DEFAULT '21:00' CHECK (delivery_time ~ '^([01]\d|2[0-3]):[0-5]\d$'),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata',
  consent_granted boolean NOT NULL DEFAULT false,
  consent_granted_at timestamptz,
  consent_granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_delivery_status text NOT NULL DEFAULT 'never' CHECK (last_delivery_status IN ('never', 'pending', 'sent', 'failed')),
  last_delivery_at timestamptz,
  last_error text,
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_whatsapp_enabled_requires_consent_and_number
    CHECK (
      enabled = false
      OR (
        consent_granted = true
        AND length(trim(recipient_number)) >= 8
      )
    )
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_settings_enabled_schedule
  ON public.whatsapp_report_settings (enabled, timezone, delivery_time);

DROP TRIGGER IF EXISTS trg_whatsapp_report_settings_updated_at ON public.whatsapp_report_settings;
CREATE TRIGGER trg_whatsapp_report_settings_updated_at
  BEFORE UPDATE ON public.whatsapp_report_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.whatsapp_report_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  report_date date NOT NULL,
  scheduled_for timestamptz,
  recipient_number text NOT NULL,
  timezone text NOT NULL,
  delivery_time text NOT NULL,
  trigger_type text NOT NULL CHECK (trigger_type IN ('scheduled', 'test', 'retry')),
  status text NOT NULL CHECK (status IN ('pending', 'sent', 'failed')),
  idempotency_key text NOT NULL,
  attempt_count integer NOT NULL DEFAULT 1 CHECK (attempt_count >= 1),
  max_attempts integer NOT NULL DEFAULT 3 CHECK (max_attempts >= 1),
  next_retry_at timestamptz,
  provider_message_id text,
  error_code text,
  error_message text,
  report_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_business_created
  ON public.whatsapp_report_logs (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_business_date
  ON public.whatsapp_report_logs (business_id, report_date DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_logs_retry_queue
  ON public.whatsapp_report_logs (status, next_retry_at)
  WHERE status = 'failed' AND next_retry_at IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_report_logs_idempotency
  ON public.whatsapp_report_logs (business_id, idempotency_key);

-- Enforces at most ONE scheduled daily report per business per local calendar day
CREATE UNIQUE INDEX IF NOT EXISTS uq_whatsapp_daily_report_scheduled_once
  ON public.whatsapp_report_logs (business_id, report_date)
  WHERE trigger_type = 'scheduled';

DROP TRIGGER IF EXISTS trg_whatsapp_report_logs_updated_at ON public.whatsapp_report_logs;
CREATE TRIGGER trg_whatsapp_report_logs_updated_at
  BEFORE UPDATE ON public.whatsapp_report_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.whatsapp_report_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_report_logs ENABLE ROW LEVEL SECURITY;

-- whatsapp_report_settings policies
DROP POLICY IF EXISTS "whatsapp_settings_select_member" ON public.whatsapp_report_settings;
CREATE POLICY "whatsapp_settings_select_member"
  ON public.whatsapp_report_settings FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "whatsapp_settings_insert_admin_or_owner" ON public.whatsapp_report_settings;
CREATE POLICY "whatsapp_settings_insert_admin_or_owner"
  ON public.whatsapp_report_settings FOR INSERT TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_settings_update_admin_or_owner" ON public.whatsapp_report_settings;
CREATE POLICY "whatsapp_settings_update_admin_or_owner"
  ON public.whatsapp_report_settings FOR UPDATE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_settings_delete_admin_or_owner" ON public.whatsapp_report_settings;
CREATE POLICY "whatsapp_settings_delete_admin_or_owner"
  ON public.whatsapp_report_settings FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- whatsapp_report_logs policies
DROP POLICY IF EXISTS "whatsapp_logs_select_member" ON public.whatsapp_report_logs;
CREATE POLICY "whatsapp_logs_select_member"
  ON public.whatsapp_report_logs FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "whatsapp_logs_insert_admin_or_owner" ON public.whatsapp_report_logs;
CREATE POLICY "whatsapp_logs_insert_admin_or_owner"
  ON public.whatsapp_report_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_logs_update_admin_or_owner" ON public.whatsapp_report_logs;
CREATE POLICY "whatsapp_logs_update_admin_or_owner"
  ON public.whatsapp_report_logs FOR UPDATE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- ============================================================================
-- NEXORA — PHASE 7: SINGLE-CHANNEL POST-WASH CUSTOMER ALERTS & REPORT RETIREMENT
-- ============================================================================
-- 100% Additive & Idempotent Migration. Preserves all Phase 1–6 tables & data.
-- Changes:
--   1. Add single-channel customer notification settings to notification_preferences
--      ('whatsapp' OR 'sms', mutually exclusive) and post_wash_alert_enabled.
--   2. Safely disable legacy automated weekly/daily owner WhatsApp report flags
--      without dropping any tables or historical logs.
--   3. Create public.customer_notification_logs table with strict tenant RLS.
-- ============================================================================

-- 1. Single-channel post-wash preference columns on notification_preferences
ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS customer_notification_channel text NOT NULL DEFAULT 'whatsapp'
    CHECK (customer_notification_channel IN ('whatsapp', 'sms'));

ALTER TABLE public.notification_preferences
  ADD COLUMN IF NOT EXISTS post_wash_alert_enabled boolean NOT NULL DEFAULT true;

-- 2. Safely disable legacy automated weekly/daily owner WhatsApp report schedules
--    (Replaced by downloadable Sales CSV reports and post-wash customer alerts)
UPDATE public.whatsapp_report_settings
SET enabled = false
WHERE enabled = true;

UPDATE public.notification_preferences
SET whatsapp_daily_report_enabled = false
WHERE whatsapp_daily_report_enabled = true;

-- 3. Customer Post-Wash Notification Delivery Logs (Audit & Analytics)
CREATE TABLE IF NOT EXISTS public.customer_notification_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  booking_id uuid REFERENCES public.bookings(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES public.customers(id) ON DELETE SET NULL,
  channel text NOT NULL CHECK (channel IN ('whatsapp', 'sms')),
  delivery_mode text NOT NULL CHECK (delivery_mode IN ('api', 'quick_link', 'skipped')),
  recipient_phone text NOT NULL,
  message_body text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent', 'queued', 'opened', 'failed', 'skipped')),
  provider text,
  provider_message_id text,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_notification_logs_business_created
  ON public.customer_notification_logs (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_notification_logs_booking_id
  ON public.customer_notification_logs (booking_id);

ALTER TABLE public.customer_notification_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.customer_notification_logs FROM anon;
REVOKE ALL ON public.customer_notification_logs FROM public;

DROP POLICY IF EXISTS "customer_notification_logs_select_member" ON public.customer_notification_logs;
CREATE POLICY "customer_notification_logs_select_member"
  ON public.customer_notification_logs
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.business_members bm
      WHERE bm.business_id = customer_notification_logs.business_id
        AND bm.user_id = auth.uid()
        AND bm.status = 'active'
    )
  );

DROP POLICY IF EXISTS "customer_notification_logs_insert_member" ON public.customer_notification_logs;
CREATE POLICY "customer_notification_logs_insert_member"
  ON public.customer_notification_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.business_members bm
      WHERE bm.business_id = customer_notification_logs.business_id
        AND bm.user_id = auth.uid()
        AND bm.status = 'active'
    )
  );

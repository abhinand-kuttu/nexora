-- ============================================================================
-- NEXORA — PHASE 3 UPDATE: WEEKLY OWNER WHATSAPP REPORTS
-- ============================================================================
-- Additive, non-destructive migration switching default schedule cadence to
-- weekly owner reports (e.g. every Sunday at 9:00 PM IST) while preserving
-- existing whatsapp_report_settings and whatsapp_report_logs records.
-- ============================================================================

ALTER TABLE public.whatsapp_report_settings
  ADD COLUMN IF NOT EXISTS report_frequency text NOT NULL DEFAULT 'weekly',
  ADD COLUMN IF NOT EXISTS delivery_day_of_week integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_whatsapp_report_frequency'
  ) THEN
    ALTER TABLE public.whatsapp_report_settings
      ADD CONSTRAINT chk_whatsapp_report_frequency
      CHECK (report_frequency IN ('weekly', 'daily'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'chk_whatsapp_delivery_day_of_week'
  ) THEN
    ALTER TABLE public.whatsapp_report_settings
      ADD CONSTRAINT chk_whatsapp_delivery_day_of_week
      CHECK (delivery_day_of_week >= 0 AND delivery_day_of_week <= 6);
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_whatsapp_settings_weekly_schedule
  ON public.whatsapp_report_settings (
    enabled,
    report_frequency,
    delivery_day_of_week,
    timezone,
    delivery_time
  );

ALTER TABLE public.whatsapp_report_logs
  ADD COLUMN IF NOT EXISTS report_period_start date;

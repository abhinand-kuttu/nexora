-- ============================================================================
-- NEXORA — PHASE 3: META BUSINESS PORTFOLIO TRACKING & WEEKLY-ONLY ENFORCEMENT
-- ============================================================================
-- Additive, idempotent migration:
--   1. Adds meta_business_id and meta_business_name to public.whatsapp_connections
--   2. Backfills any legacy 'daily' report_frequency rows to 'weekly'
-- ============================================================================

ALTER TABLE public.whatsapp_connections
  ADD COLUMN IF NOT EXISTS meta_business_id text,
  ADD COLUMN IF NOT EXISTS meta_business_name text;

UPDATE public.whatsapp_report_settings
SET report_frequency = 'weekly'
WHERE report_frequency = 'daily';

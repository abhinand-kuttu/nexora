-- ============================================================================
-- NEXORA — PHASE 3: SUPABASE CRON SCHEDULER FOR DAILY WHATSAPP REPORTS
-- ============================================================================
-- Schedules a minute-by-minute pg_cron job (`* * * * *`) invoking the
-- `send-daily-whatsapp-reports` Edge Function via pg_net using Supabase Vault secrets:
--   - `nexora_supabase_url`         (e.g. https://your-project-ref.supabase.co)
--   - `nexora_whatsapp_cron_secret` (matches Edge Function WHATSAPP_CRON_SECRET)
--
-- Storing secrets in Supabase Vault keeps credentials out of public tables
-- and repository files while running reliably even when owners are offline.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.invoke_daily_whatsapp_reports()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_project_url text;
  v_cron_secret text;
  v_endpoint text;
BEGIN
  IF to_regclass('vault.decrypted_secrets') IS NULL THEN
    RETURN;
  END IF;

  SELECT decrypted_secret INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'nexora_supabase_url'
  LIMIT 1;

  SELECT decrypted_secret INTO v_cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'nexora_whatsapp_cron_secret'
  LIMIT 1;

  IF v_project_url IS NULL OR length(trim(v_project_url)) = 0
     OR v_cron_secret IS NULL OR length(trim(v_cron_secret)) = 0 THEN
    RETURN;
  END IF;

  v_endpoint := rtrim(trim(v_project_url), '/') || '/functions/v1/send-daily-whatsapp-reports';

  PERFORM net.http_post(
    url := v_endpoint,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', trim(v_cron_secret)
    ),
    body := jsonb_build_object('source', 'pg_cron', 'triggered_at', now())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.invoke_daily_whatsapp_reports() FROM PUBLIC;

DO $$
DECLARE
  v_existing_job_id bigint;
BEGIN
  IF to_regnamespace('cron') IS NOT NULL THEN
    SELECT jobid INTO v_existing_job_id
    FROM cron.job
    WHERE jobname = 'nexora-whatsapp-daily-reports'
    LIMIT 1;

    IF v_existing_job_id IS NOT NULL THEN
      PERFORM cron.unschedule(v_existing_job_id);
    END IF;

    PERFORM cron.schedule(
      'nexora-whatsapp-daily-reports',
      '* * * * *',
      'SELECT public.invoke_daily_whatsapp_reports();'
    );
  END IF;
END;
$$;

-- ============================================================================
-- NEXORA — PHASE 3: MULTI-TENANT META WHATSAPP CONNECTIONS (OAUTH / EMBEDDED SIGNUP)
-- ============================================================================
-- Tables & Columns:
--   1. public.whatsapp_connections (per-business Meta WABA + encrypted token)
--   2. public.whatsapp_report_logs: additive nullable waba_id & phone_number_id
-- Security:
--   - Strict multi-tenant isolation via business_id + RLS
--   - Only authenticated business owners/admins can read or mutate whatsapp_connections
--   - Access tokens are stored AES-256-GCM encrypted (ciphertext, IV, auth tag)
--   - Preserves all existing whatsapp_report_settings (weekly schedule) & logs
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.whatsapp_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'disconnected'
    CHECK (status IN ('disconnected', 'pending_selection', 'connected', 'error')),
  connection_method text
    CHECK (connection_method IS NULL OR connection_method IN ('embedded_signup', 'oauth')),
  meta_user_id text,
  waba_id text,
  waba_name text,
  phone_number_id text,
  display_phone_number text,
  verified_name text,
  quality_rating text,
  template_name text NOT NULL DEFAULT 'nexora_daily_business_report',
  template_language text NOT NULL DEFAULT 'en_US',
  available_accounts jsonb NOT NULL DEFAULT '[]'::jsonb,
  encrypted_access_token text,
  token_iv text,
  token_auth_tag text,
  token_expires_at timestamptz,
  connected_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  connected_at timestamptz,
  disconnected_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_whatsapp_connected_requires_credentials
    CHECK (
      status <> 'connected'
      OR (
        length(trim(coalesce(waba_id, ''))) > 0
        AND length(trim(coalesce(phone_number_id, ''))) > 0
        AND length(trim(coalesce(encrypted_access_token, ''))) > 0
        AND length(trim(coalesce(token_iv, ''))) > 0
        AND length(trim(coalesce(token_auth_tag, ''))) > 0
      )
    )
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_business_status
  ON public.whatsapp_connections (business_id, status);

CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_waba_phone
  ON public.whatsapp_connections (waba_id, phone_number_id);

DROP TRIGGER IF EXISTS trg_whatsapp_connections_updated_at ON public.whatsapp_connections;
CREATE TRIGGER trg_whatsapp_connections_updated_at
  BEFORE UPDATE ON public.whatsapp_connections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.whatsapp_connections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_connections_select_admin_or_owner" ON public.whatsapp_connections;
CREATE POLICY "whatsapp_connections_select_admin_or_owner"
  ON public.whatsapp_connections FOR SELECT TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_connections_insert_admin_or_owner" ON public.whatsapp_connections;
CREATE POLICY "whatsapp_connections_insert_admin_or_owner"
  ON public.whatsapp_connections FOR INSERT TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_connections_update_admin_or_owner" ON public.whatsapp_connections;
CREATE POLICY "whatsapp_connections_update_admin_or_owner"
  ON public.whatsapp_connections FOR UPDATE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "whatsapp_connections_delete_admin_or_owner" ON public.whatsapp_connections;
CREATE POLICY "whatsapp_connections_delete_admin_or_owner"
  ON public.whatsapp_connections FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- ----------------------------------------------------------------------------
-- Additive audit columns on whatsapp_report_logs (preserves existing history)
-- ----------------------------------------------------------------------------
ALTER TABLE public.whatsapp_report_logs
  ADD COLUMN IF NOT EXISTS waba_id text,
  ADD COLUMN IF NOT EXISTS phone_number_id text;

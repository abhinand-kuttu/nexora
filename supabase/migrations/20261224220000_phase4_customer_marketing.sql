-- ============================================================================
-- NEXORA — PHASE 4: CUSTOMER RETENTION & WHATSAPP MARKETING SCHEMA & RLS
-- ============================================================================
-- Tables & Columns:
--   1. public.customers: additive marketing opt-in & unsubscribe columns + index
--   2. public.marketing_campaigns (per-business approved promotional campaigns)
--   3. public.marketing_message_logs (idempotent customer send/delivery audit log)
-- Security:
--   - Strict multi-tenant isolation via business_id + composite tenant FKs
--   - RLS: SELECT for active business members; INSERT/UPDATE/DELETE for owner/admin
--   - Customer opt-in defaults to false (explicit consent required)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Customers — Additive Marketing Consent Columns
-- ----------------------------------------------------------------------------
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS marketing_opt_in boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_opt_in_at timestamptz,
  ADD COLUMN IF NOT EXISTS marketing_unsubscribed_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_customers_business_marketing
  ON public.customers (business_id, is_active, marketing_opt_in, marketing_unsubscribed_at);

-- ----------------------------------------------------------------------------
-- 2. Marketing Campaigns
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 2 AND 120),
  template_name text NOT NULL DEFAULT 'nexora_customer_promo',
  template_language text NOT NULL DEFAULT 'en_US',
  promo_message text NOT NULL CHECK (length(trim(promo_message)) BETWEEN 5 AND 500),
  offer_label text NOT NULL DEFAULT '' CHECK (length(offer_label) <= 80),
  promo_code text NOT NULL DEFAULT '' CHECK (length(promo_code) <= 40),
  frequency_days integer NOT NULL DEFAULT 14 CHECK (frequency_days BETWEEN 7 AND 90),
  target_mode text NOT NULL DEFAULT 'selected'
    CHECK (target_mode IN ('selected', 'all_opted_in')),
  selected_customer_ids uuid[] NOT NULL DEFAULT '{}',
  approval_status text NOT NULL DEFAULT 'draft'
    CHECK (approval_status IN ('draft', 'approved', 'paused')),
  approved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at timestamptz,
  automation_enabled boolean NOT NULL DEFAULT false,
  scheduled_for timestamptz,
  next_run_at timestamptz,
  last_run_at timestamptz,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_marketing_campaigns_business_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_business_created
  ON public.marketing_campaigns (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_due
  ON public.marketing_campaigns (automation_enabled, approval_status, next_run_at)
  WHERE automation_enabled = true AND approval_status = 'approved';

DROP TRIGGER IF EXISTS trg_marketing_campaigns_updated_at ON public.marketing_campaigns;
CREATE TRIGGER trg_marketing_campaigns_updated_at
  BEFORE UPDATE ON public.marketing_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Marketing Message Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketing_message_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  campaign_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  recipient_phone text NOT NULL,
  cycle_key text NOT NULL,
  idempotency_key text NOT NULL,
  waba_id text,
  phone_number_id text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'sent', 'delivered', 'failed', 'skipped')),
  provider_message_id text,
  error_code text,
  error_message text,
  rendered_preview text NOT NULL DEFAULT '',
  sent_at timestamptz,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_marketing_logs_campaign_tenant
    FOREIGN KEY (business_id, campaign_id)
    REFERENCES public.marketing_campaigns(business_id, id)
    ON DELETE CASCADE,
  CONSTRAINT fk_marketing_logs_customer_tenant
    FOREIGN KEY (business_id, customer_id)
    REFERENCES public.customers(business_id, id)
    ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_marketing_logs_business_idempotency
  ON public.marketing_message_logs (business_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_marketing_logs_business_created
  ON public.marketing_message_logs (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_logs_business_campaign
  ON public.marketing_message_logs (business_id, campaign_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_logs_business_customer
  ON public.marketing_message_logs (business_id, customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_marketing_logs_provider_message_id
  ON public.marketing_message_logs (provider_message_id)
  WHERE provider_message_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_marketing_message_logs_updated_at ON public.marketing_message_logs;
CREATE TRIGGER trg_marketing_message_logs_updated_at
  BEFORE UPDATE ON public.marketing_message_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS)
-- ----------------------------------------------------------------------------
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_message_logs ENABLE ROW LEVEL SECURITY;

-- marketing_campaigns policies
DROP POLICY IF EXISTS "marketing_campaigns_select_member" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_select_member"
  ON public.marketing_campaigns FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "marketing_campaigns_insert_admin_or_owner" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_insert_admin_or_owner"
  ON public.marketing_campaigns FOR INSERT TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "marketing_campaigns_update_admin_or_owner" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_update_admin_or_owner"
  ON public.marketing_campaigns FOR UPDATE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "marketing_campaigns_delete_admin_or_owner" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_delete_admin_or_owner"
  ON public.marketing_campaigns FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- marketing_message_logs policies
DROP POLICY IF EXISTS "marketing_logs_select_member" ON public.marketing_message_logs;
CREATE POLICY "marketing_logs_select_member"
  ON public.marketing_message_logs FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "marketing_logs_insert_admin_or_owner" ON public.marketing_message_logs;
CREATE POLICY "marketing_logs_insert_admin_or_owner"
  ON public.marketing_message_logs FOR INSERT TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "marketing_logs_update_admin_or_owner" ON public.marketing_message_logs;
CREATE POLICY "marketing_logs_update_admin_or_owner"
  ON public.marketing_message_logs FOR UPDATE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "marketing_logs_delete_admin_or_owner" ON public.marketing_message_logs;
CREATE POLICY "marketing_logs_delete_admin_or_owner"
  ON public.marketing_message_logs FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

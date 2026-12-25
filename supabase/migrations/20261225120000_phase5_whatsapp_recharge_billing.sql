-- ============================================================================
-- NEXORA — PHASE 5: WHATSAPP RECHARGE BILLING, IMMUTABLE LEDGER & ADMIN SCHEMA
-- ============================================================================
-- 100% Additive Migration. Preserves all Phase 1–4 tables & policies.
-- Tables:
--   1. public.platform_admins             (strict platform super-admin registry)
--   2. public.business_subscriptions      (setup fee + monthly SaaS billing)
--   3. public.whatsapp_pricing_configs    (draft/active INR rate cards + margin + GST)
--   4. public.whatsapp_billing_wallets    (per-tenant balance & low-balance alerts)
--   5. public.whatsapp_recharge_orders    (Razorpay / manual top-up order tracking)
--   6. public.whatsapp_wallet_ledger      (immutable append-only financial ledger)
--   7. public.whatsapp_provider_usage_events (actual Meta webhook/analytics usage)
--   8. public.whatsapp_provider_invoices  (platform provider invoice reconciliation)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Platform Admins (No client INSERT/UPDATE/DELETE policies)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  granted_by text NOT NULL DEFAULT 'sql_migration',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.platform_admins pa
    WHERE pa.user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

ALTER TABLE public.platform_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_admins_select_self" ON public.platform_admins;
CREATE POLICY "platform_admins_select_self"
  ON public.platform_admins FOR SELECT TO authenticated
  USING (user_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 2. Business Subscriptions (Setup Fee + Monthly Subscription Metadata)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  setup_fee_paise bigint NOT NULL DEFAULT 1000000 CHECK (setup_fee_paise >= 0),
  setup_fee_status text NOT NULL DEFAULT 'pending'
    CHECK (setup_fee_status IN ('pending', 'paid', 'waived')),
  monthly_fee_paise bigint NOT NULL DEFAULT 249900 CHECK (monthly_fee_paise >= 0),
  subscription_status text NOT NULL DEFAULT 'trial'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'paused')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_subscriptions_status
  ON public.business_subscriptions (subscription_status);

DROP TRIGGER IF EXISTS trg_business_subscriptions_updated_at ON public.business_subscriptions;
CREATE TRIGGER trg_business_subscriptions_updated_at
  BEFORE UPDATE ON public.business_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.business_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "business_subscriptions_select_member_or_admin" ON public.business_subscriptions;
CREATE POLICY "business_subscriptions_select_member_or_admin"
  ON public.business_subscriptions FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "business_subscriptions_insert_platform_admin" ON public.business_subscriptions;
CREATE POLICY "business_subscriptions_insert_platform_admin"
  ON public.business_subscriptions FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "business_subscriptions_update_platform_admin" ON public.business_subscriptions;
CREATE POLICY "business_subscriptions_update_platform_admin"
  ON public.business_subscriptions FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 3. WhatsApp Pricing Configs (Draft INR Reference Rate Card)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_pricing_configs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_category text NOT NULL UNIQUE
    CHECK (pricing_category IN ('marketing', 'utility', 'authentication', 'service')),
  provider_cost_paise bigint NOT NULL CHECK (provider_cost_paise >= 0),
  service_margin_bps integer NOT NULL DEFAULT 2000
    CHECK (service_margin_bps BETWEEN 0 AND 10000),
  gst_bps integer NOT NULL DEFAULT 1800
    CHECK (gst_bps BETWEEN 0 AND 5000),
  currency text NOT NULL DEFAULT 'INR',
  is_draft_rate_card boolean NOT NULL DEFAULT true,
  effective_from timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_whatsapp_pricing_configs_updated_at ON public.whatsapp_pricing_configs;
CREATE TRIGGER trg_whatsapp_pricing_configs_updated_at
  BEFORE UPDATE ON public.whatsapp_pricing_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.whatsapp_pricing_configs (
  pricing_category,
  provider_cost_paise,
  service_margin_bps,
  gst_bps,
  currency,
  is_draft_rate_card
)
VALUES
  ('marketing', 78, 2000, 1800, 'INR', true),
  ('utility', 12, 2000, 1800, 'INR', true),
  ('authentication', 12, 2000, 1800, 'INR', true),
  ('service', 0, 2000, 1800, 'INR', true)
ON CONFLICT (pricing_category) DO NOTHING;

ALTER TABLE public.whatsapp_pricing_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_pricing_configs_select_authenticated" ON public.whatsapp_pricing_configs;
CREATE POLICY "whatsapp_pricing_configs_select_authenticated"
  ON public.whatsapp_pricing_configs FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "whatsapp_pricing_configs_insert_platform_admin" ON public.whatsapp_pricing_configs;
CREATE POLICY "whatsapp_pricing_configs_insert_platform_admin"
  ON public.whatsapp_pricing_configs FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_pricing_configs_update_platform_admin" ON public.whatsapp_pricing_configs;
CREATE POLICY "whatsapp_pricing_configs_update_platform_admin"
  ON public.whatsapp_pricing_configs FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 4. WhatsApp Billing Wallets (Per-Tenant Balance & Low-Balance Alerts)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_billing_wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  currency text NOT NULL DEFAULT 'INR',
  available_balance_paise bigint NOT NULL DEFAULT 0 CHECK (available_balance_paise >= 0),
  total_recharged_paise bigint NOT NULL DEFAULT 0 CHECK (total_recharged_paise >= 0),
  total_usage_deducted_paise bigint NOT NULL DEFAULT 0 CHECK (total_usage_deducted_paise >= 0),
  total_refunded_paise bigint NOT NULL DEFAULT 0 CHECK (total_refunded_paise >= 0),
  low_balance_threshold_paise bigint NOT NULL DEFAULT 50000
    CHECK (low_balance_threshold_paise >= 0 AND low_balance_threshold_paise <= 100000000),
  low_balance_alerts_enabled boolean NOT NULL DEFAULT true,
  alert_email text NOT NULL DEFAULT '',
  alert_whatsapp_number text NOT NULL DEFAULT '',
  last_low_balance_alert_at timestamptz,
  live_billing_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION public.guard_wallet_owner_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_setting('nexora.ledger_balance_sync', true) = 'on'
     OR auth.role() = 'service_role'
     OR current_user IN ('postgres', 'supabase_admin')
     OR public.is_platform_admin()
  THEN
    RETURN NEW;
  END IF;

  IF NEW.available_balance_paise IS DISTINCT FROM OLD.available_balance_paise
     OR NEW.total_recharged_paise IS DISTINCT FROM OLD.total_recharged_paise
     OR NEW.total_usage_deducted_paise IS DISTINCT FROM OLD.total_usage_deducted_paise
     OR NEW.total_refunded_paise IS DISTINCT FROM OLD.total_refunded_paise
     OR NEW.live_billing_enabled IS DISTINCT FROM OLD.live_billing_enabled
     OR NEW.business_id IS DISTINCT FROM OLD.business_id
     OR NEW.currency IS DISTINCT FROM OLD.currency
  THEN
    RAISE EXCEPTION 'Wallet balances and live billing flags can only be updated via verified ledger entries or platform administrators.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_wallet_01_guard_owner_update ON public.whatsapp_billing_wallets;
CREATE TRIGGER trg_wallet_01_guard_owner_update
  BEFORE UPDATE ON public.whatsapp_billing_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_wallet_owner_update();

DROP TRIGGER IF EXISTS trg_wallet_02_updated_at ON public.whatsapp_billing_wallets;
CREATE TRIGGER trg_wallet_02_updated_at
  BEFORE UPDATE ON public.whatsapp_billing_wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.whatsapp_billing_wallets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_billing_wallets_select_member_or_admin" ON public.whatsapp_billing_wallets;
CREATE POLICY "whatsapp_billing_wallets_select_member_or_admin"
  ON public.whatsapp_billing_wallets FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_billing_wallets_insert_owner_zero_or_admin" ON public.whatsapp_billing_wallets;
CREATE POLICY "whatsapp_billing_wallets_insert_owner_zero_or_admin"
  ON public.whatsapp_billing_wallets FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_admin()
    OR (
      public.has_business_role(business_id, ARRAY['owner', 'admin'])
      AND available_balance_paise = 0
      AND total_recharged_paise = 0
      AND total_usage_deducted_paise = 0
      AND total_refunded_paise = 0
      AND live_billing_enabled = false
    )
  );

DROP POLICY IF EXISTS "whatsapp_billing_wallets_update_owner_or_admin" ON public.whatsapp_billing_wallets;
CREATE POLICY "whatsapp_billing_wallets_update_owner_or_admin"
  ON public.whatsapp_billing_wallets FOR UPDATE TO authenticated
  USING (
    public.is_platform_admin()
    OR public.has_business_role(business_id, ARRAY['owner', 'admin'])
  )
  WITH CHECK (
    public.is_platform_admin()
    OR public.has_business_role(business_id, ARRAY['owner', 'admin'])
  );

-- ----------------------------------------------------------------------------
-- 5. WhatsApp Recharge Orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_recharge_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  gateway_provider text NOT NULL DEFAULT 'razorpay'
    CHECK (gateway_provider IN ('razorpay', 'manual_reconciliation')),
  gateway_order_id text NOT NULL UNIQUE,
  gateway_payment_id text UNIQUE,
  currency text NOT NULL DEFAULT 'INR',
  wallet_credit_paise bigint NOT NULL
    CHECK (wallet_credit_paise >= 10000 AND wallet_credit_paise <= 10000000),
  gateway_tax_paise bigint NOT NULL DEFAULT 0 CHECK (gateway_tax_paise >= 0),
  total_charge_paise bigint NOT NULL CHECK (total_charge_paise >= wallet_credit_paise),
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'pending_verification', 'paid', 'failed', 'refunded')),
  verified_webhook_event_id text,
  verified_at timestamptz,
  refunded_paise bigint NOT NULL DEFAULT 0
    CHECK (refunded_paise >= 0 AND refunded_paise <= wallet_credit_paise),
  reconciled_at timestamptz,
  reconciled_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reconciliation_note text NOT NULL DEFAULT '',
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_recharge_orders_business_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_recharge_orders_business_created
  ON public.whatsapp_recharge_orders (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_recharge_orders_status_created
  ON public.whatsapp_recharge_orders (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_whatsapp_recharge_orders_updated_at ON public.whatsapp_recharge_orders;
CREATE TRIGGER trg_whatsapp_recharge_orders_updated_at
  BEFORE UPDATE ON public.whatsapp_recharge_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.whatsapp_recharge_orders ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_recharge_orders_select_member_or_admin" ON public.whatsapp_recharge_orders;
CREATE POLICY "whatsapp_recharge_orders_select_member_or_admin"
  ON public.whatsapp_recharge_orders FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_recharge_orders_insert_owner_created_only" ON public.whatsapp_recharge_orders;
CREATE POLICY "whatsapp_recharge_orders_insert_owner_created_only"
  ON public.whatsapp_recharge_orders FOR INSERT TO authenticated
  WITH CHECK (
    public.has_business_role(business_id, ARRAY['owner', 'admin'])
    AND gateway_provider = 'razorpay'
    AND status = 'created'
    AND refunded_paise = 0
    AND verified_at IS NULL
    AND verified_webhook_event_id IS NULL
    AND gateway_payment_id IS NULL
    AND reconciled_at IS NULL
    AND reconciled_by IS NULL
    AND (requested_by IS NULL OR requested_by = auth.uid())
  );

DROP POLICY IF EXISTS "whatsapp_recharge_orders_update_platform_admin" ON public.whatsapp_recharge_orders;
CREATE POLICY "whatsapp_recharge_orders_update_platform_admin"
  ON public.whatsapp_recharge_orders FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 6. WhatsApp Wallet Ledger (IMMUTABLE APPEND-ONLY LEDGER)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_wallet_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  entry_type text NOT NULL
    CHECK (entry_type IN ('top_up', 'usage_deduction', 'adjustment', 'refund')),
  direction text NOT NULL CHECK (direction IN ('credit', 'debit')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  balance_after_paise bigint NOT NULL CHECK (balance_after_paise >= 0),
  provider_cost_paise bigint NOT NULL DEFAULT 0 CHECK (provider_cost_paise >= 0),
  service_margin_paise bigint NOT NULL DEFAULT 0 CHECK (service_margin_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_charge_paise bigint NOT NULL DEFAULT 0 CHECK (total_charge_paise >= 0),
  reference_type text NOT NULL DEFAULT '',
  reference_id uuid,
  idempotency_key text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_whatsapp_wallet_ledger_business_idempotency UNIQUE (business_id, idempotency_key),
  CONSTRAINT uq_wallet_ledger_business_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_wallet_ledger_business_created
  ON public.whatsapp_wallet_ledger (business_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.prevent_whatsapp_wallet_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'whatsapp_wallet_ledger is immutable; append an offsetting adjustment or refund entry instead.';
END;
$$;

DROP TRIGGER IF EXISTS trg_whatsapp_wallet_ledger_immutable ON public.whatsapp_wallet_ledger;
CREATE TRIGGER trg_whatsapp_wallet_ledger_immutable
  BEFORE UPDATE OR DELETE ON public.whatsapp_wallet_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_whatsapp_wallet_ledger_mutation();

CREATE OR REPLACE FUNCTION public.apply_whatsapp_wallet_ledger_entry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_wallet public.whatsapp_billing_wallets;
  v_next_balance bigint;
BEGIN
  INSERT INTO public.whatsapp_billing_wallets (business_id)
  VALUES (NEW.business_id)
  ON CONFLICT (business_id) DO NOTHING;

  SELECT * INTO v_wallet
  FROM public.whatsapp_billing_wallets
  WHERE business_id = NEW.business_id
  FOR UPDATE;

  IF NEW.direction = 'credit' THEN
    v_next_balance := v_wallet.available_balance_paise + NEW.amount_paise;
  ELSE
    v_next_balance := v_wallet.available_balance_paise - NEW.amount_paise;
    IF v_next_balance < 0 THEN
      RAISE EXCEPTION 'Insufficient wallet balance for debit entry (available: % paise, requested: % paise).',
        v_wallet.available_balance_paise, NEW.amount_paise;
    END IF;
  END IF;

  NEW.balance_after_paise := v_next_balance;

  PERFORM set_config('nexora.ledger_balance_sync', 'on', true);

  UPDATE public.whatsapp_billing_wallets
  SET
    available_balance_paise = v_next_balance,
    total_recharged_paise = total_recharged_paise + CASE
      WHEN NEW.entry_type = 'top_up' AND NEW.direction = 'credit' THEN NEW.amount_paise
      ELSE 0
    END,
    total_usage_deducted_paise = total_usage_deducted_paise + CASE
      WHEN NEW.entry_type = 'usage_deduction' AND NEW.direction = 'debit' THEN NEW.amount_paise
      ELSE 0
    END,
    total_refunded_paise = total_refunded_paise + CASE
      WHEN NEW.entry_type = 'refund' AND NEW.direction = 'debit' THEN NEW.amount_paise
      ELSE 0
    END,
    last_low_balance_alert_at = CASE
      WHEN low_balance_alerts_enabled
        AND v_next_balance <= low_balance_threshold_paise
        AND NEW.direction = 'debit'
      THEN COALESCE(last_low_balance_alert_at, now())
      WHEN v_next_balance > low_balance_threshold_paise THEN NULL
      ELSE last_low_balance_alert_at
    END
  WHERE id = v_wallet.id;

  PERFORM set_config('nexora.ledger_balance_sync', '', true);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_whatsapp_wallet_ledger_apply ON public.whatsapp_wallet_ledger;
CREATE TRIGGER trg_whatsapp_wallet_ledger_apply
  BEFORE INSERT ON public.whatsapp_wallet_ledger
  FOR EACH ROW
  EXECUTE FUNCTION public.apply_whatsapp_wallet_ledger_entry();

ALTER TABLE public.whatsapp_wallet_ledger ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_wallet_ledger_select_member_or_admin" ON public.whatsapp_wallet_ledger;
CREATE POLICY "whatsapp_wallet_ledger_select_member_or_admin"
  ON public.whatsapp_wallet_ledger FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_wallet_ledger_insert_platform_admin" ON public.whatsapp_wallet_ledger;
CREATE POLICY "whatsapp_wallet_ledger_insert_platform_admin"
  ON public.whatsapp_wallet_ledger FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 7. WhatsApp Provider Usage Events (ACTUAL PROVIDER USAGE ONLY)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_provider_usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  waba_id text NOT NULL DEFAULT '',
  phone_number_id text NOT NULL DEFAULT '',
  provider_message_id text NOT NULL,
  conversation_id text,
  pricing_category text NOT NULL
    CHECK (pricing_category IN ('marketing', 'utility', 'authentication', 'service')),
  billable boolean NOT NULL DEFAULT false,
  pricing_model text NOT NULL DEFAULT 'CBP',
  provider_cost_paise bigint NOT NULL DEFAULT 0 CHECK (provider_cost_paise >= 0),
  service_margin_paise bigint NOT NULL DEFAULT 0 CHECK (service_margin_paise >= 0),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  final_charge_paise bigint NOT NULL DEFAULT 0 CHECK (final_charge_paise >= 0),
  source text NOT NULL DEFAULT 'meta_webhook'
    CHECK (source IN ('meta_webhook', 'meta_pricing_analytics', 'admin_reconciliation')),
  idempotency_key text NOT NULL UNIQUE,
  ledger_entry_id uuid,
  raw_pricing_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_provider_usage_ledger_tenant
    FOREIGN KEY (business_id, ledger_entry_id)
    REFERENCES public.whatsapp_wallet_ledger(business_id, id)
    ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_provider_usage_business_occurred
  ON public.whatsapp_provider_usage_events (business_id, occurred_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_provider_usage_message_id
  ON public.whatsapp_provider_usage_events (provider_message_id);

ALTER TABLE public.whatsapp_provider_usage_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_provider_usage_select_member_or_admin" ON public.whatsapp_provider_usage_events;
CREATE POLICY "whatsapp_provider_usage_select_member_or_admin"
  ON public.whatsapp_provider_usage_events FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_provider_usage_insert_platform_admin" ON public.whatsapp_provider_usage_events;
CREATE POLICY "whatsapp_provider_usage_insert_platform_admin"
  ON public.whatsapp_provider_usage_events FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "whatsapp_provider_usage_update_platform_admin" ON public.whatsapp_provider_usage_events;
CREATE POLICY "whatsapp_provider_usage_update_platform_admin"
  ON public.whatsapp_provider_usage_events FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 8. WhatsApp Provider Invoices (Platform Admin Reconciliation Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.whatsapp_provider_invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number text NOT NULL UNIQUE,
  provider_name text NOT NULL DEFAULT 'Meta / Solution Partner',
  billing_period_start date NOT NULL,
  billing_period_end date NOT NULL,
  currency text NOT NULL DEFAULT 'INR',
  provider_total_paise bigint NOT NULL CHECK (provider_total_paise >= 0),
  nexora_margin_total_paise bigint NOT NULL DEFAULT 0 CHECK (nexora_margin_total_paise >= 0),
  tax_total_paise bigint NOT NULL DEFAULT 0 CHECK (tax_total_paise >= 0),
  nexora_billed_total_paise bigint NOT NULL CHECK (nexora_billed_total_paise >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'reconciled', 'paid')),
  notes text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_whatsapp_provider_invoices_updated_at ON public.whatsapp_provider_invoices;
CREATE TRIGGER trg_whatsapp_provider_invoices_updated_at
  BEFORE UPDATE ON public.whatsapp_provider_invoices
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.whatsapp_provider_invoices ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "whatsapp_provider_invoices_admin_all" ON public.whatsapp_provider_invoices;
CREATE POLICY "whatsapp_provider_invoices_admin_all"
  ON public.whatsapp_provider_invoices FOR ALL TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 9. Atomic Razorpay Webhook Settlement RPCs (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_topup(
  p_gateway_order_id text,
  p_payment_id text,
  p_paid_amount_paise bigint,
  p_paid_currency text,
  p_webhook_event_id text,
  p_verified_at timestamptz DEFAULT now()
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.whatsapp_recharge_orders;
  v_ledger_id uuid;
BEGIN
  SELECT * INTO v_order
  FROM public.whatsapp_recharge_orders
  WHERE gateway_order_id = p_gateway_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  IF upper(trim(v_order.currency)) <> upper(trim(COALESCE(p_paid_currency, '')))
     OR v_order.total_charge_paise <> p_paid_amount_paise
  THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'amount_or_currency_mismatch',
      'order_id', v_order.id
    );
  END IF;

  IF v_order.status IN ('paid', 'refunded')
     AND (v_order.gateway_payment_id IS NULL OR v_order.gateway_payment_id = p_payment_id)
  THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'order_id', v_order.id
    );
  END IF;

  IF v_order.status NOT IN ('created', 'pending_verification')
     OR (v_order.gateway_payment_id IS NOT NULL AND v_order.gateway_payment_id <> p_payment_id)
  THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_order_state',
      'order_id', v_order.id,
      'status', v_order.status
    );
  END IF;

  INSERT INTO public.whatsapp_wallet_ledger (
    business_id,
    entry_type,
    direction,
    amount_paise,
    tax_paise,
    total_charge_paise,
    reference_type,
    reference_id,
    idempotency_key,
    description
  )
  VALUES (
    v_order.business_id,
    'top_up',
    'credit',
    v_order.wallet_credit_paise,
    v_order.gateway_tax_paise,
    v_order.total_charge_paise,
    'recharge_order',
    v_order.id,
    'rzp_topup_order:' || v_order.id::text,
    'Razorpay wallet recharge (' || p_gateway_order_id || ')'
  )
  ON CONFLICT (business_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_ledger_id;

  UPDATE public.whatsapp_recharge_orders
  SET
    status = 'paid',
    gateway_payment_id = p_payment_id,
    verified_webhook_event_id = p_webhook_event_id,
    verified_at = COALESCE(verified_at, p_verified_at)
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', (v_ledger_id IS NULL),
    'order_id', v_order.id,
    'ledger_entry_id', v_ledger_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_refund(
  p_gateway_payment_id text,
  p_refund_id text,
  p_refund_amount_paise bigint,
  p_refund_currency text,
  p_webhook_event_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order public.whatsapp_recharge_orders;
  v_ledger_id uuid;
  v_next_refunded bigint;
BEGIN
  SELECT * INTO v_order
  FROM public.whatsapp_recharge_orders
  WHERE gateway_payment_id = p_gateway_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  IF upper(trim(v_order.currency)) <> upper(trim(COALESCE(p_refund_currency, ''))) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'currency_mismatch',
      'order_id', v_order.id
    );
  END IF;

  IF v_order.status NOT IN ('paid', 'refunded') THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_order_state',
      'order_id', v_order.id,
      'status', v_order.status
    );
  END IF;

  IF p_refund_amount_paise IS NULL
     OR p_refund_amount_paise <= 0
     OR (v_order.refunded_paise + p_refund_amount_paise) > v_order.wallet_credit_paise
  THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_refund_amount',
      'order_id', v_order.id
    );
  END IF;

  INSERT INTO public.whatsapp_wallet_ledger (
    business_id,
    entry_type,
    direction,
    amount_paise,
    total_charge_paise,
    reference_type,
    reference_id,
    idempotency_key,
    description
  )
  VALUES (
    v_order.business_id,
    'refund',
    'debit',
    p_refund_amount_paise,
    p_refund_amount_paise,
    'recharge_order',
    v_order.id,
    'rzp_refund:' || p_refund_id,
    'Razorpay refund processed (' || p_refund_id || ')'
  )
  ON CONFLICT (business_id, idempotency_key) DO NOTHING
  RETURNING id INTO v_ledger_id;

  IF v_ledger_id IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'order_id', v_order.id
    );
  END IF;

  v_next_refunded := v_order.refunded_paise + p_refund_amount_paise;

  UPDATE public.whatsapp_recharge_orders
  SET
    refunded_paise = v_next_refunded,
    status = CASE
      WHEN v_next_refunded >= wallet_credit_paise THEN 'refunded'
      ELSE status
    END,
    reconciliation_note = CASE
      WHEN reconciliation_note = '' THEN 'Webhook refund: ' || COALESCE(p_webhook_event_id, p_refund_id)
      ELSE reconciliation_note
    END
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'order_id', v_order.id,
    'ledger_entry_id', v_ledger_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_topup(text, text, bigint, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_topup(text, text, bigint, text, text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_refund(text, text, bigint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_refund(text, text, bigint, text, text) TO service_role;

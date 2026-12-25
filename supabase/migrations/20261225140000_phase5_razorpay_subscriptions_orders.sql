-- ============================================================================
-- NEXORA — PHASE 5: RAZORPAY STANDARD CHECKOUT, SUBSCRIPTIONS & ORDERS
-- ============================================================================
-- 100% Additive & Idempotent Migration. Preserves all Phase 1–5 tables & RLS.
-- Changes:
--   1. Extend public.business_subscriptions with Razorpay subscription columns
--   2. Create public.razorpay_payments with strict tenant RLS
--   3. Add service_role-only atomic webhook RPCs:
--      - public.apply_verified_razorpay_installation_payment(...)
--      - public.apply_verified_razorpay_subscription_event(...)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend Business Subscriptions with Razorpay Metadata
-- ----------------------------------------------------------------------------
ALTER TABLE public.business_subscriptions
  ADD COLUMN IF NOT EXISTS razorpay_plan_id text,
  ADD COLUMN IF NOT EXISTS razorpay_subscription_id text,
  ADD COLUMN IF NOT EXISTS razorpay_customer_id text,
  ADD COLUMN IF NOT EXISTS razorpay_short_url text,
  ADD COLUMN IF NOT EXISTS authorization_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS last_webhook_event_id text,
  ADD COLUMN IF NOT EXISTS last_payment_id text,
  ADD COLUMN IF NOT EXISTS last_payment_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'uq_business_subscriptions_razorpay_subscription_id'
      AND conrelid = 'public.business_subscriptions'::regclass
  ) THEN
    ALTER TABLE public.business_subscriptions
      ADD CONSTRAINT uq_business_subscriptions_razorpay_subscription_id
      UNIQUE (razorpay_subscription_id);
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_business_subscriptions_authorization_status'
      AND conrelid = 'public.business_subscriptions'::regclass
  ) THEN
    ALTER TABLE public.business_subscriptions
      ADD CONSTRAINT chk_business_subscriptions_authorization_status
      CHECK (
        authorization_status IN (
          'pending',
          'authorized',
          'active',
          'halted',
          'cancelled',
          'completed'
        )
      );
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Create Razorpay Payments Tracking Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.razorpay_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  purpose text NOT NULL
    CHECK (purpose IN ('installation_fee', 'monthly_subscription', 'whatsapp_recharge')),
  gateway_order_id text UNIQUE,
  gateway_subscription_id text,
  gateway_payment_id text UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  currency text NOT NULL DEFAULT 'INR',
  status text NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'authorized', 'paid', 'failed', 'refunded')),
  signature_verified boolean NOT NULL DEFAULT false,
  webhook_verified boolean NOT NULL DEFAULT false,
  verified_webhook_event_id text,
  verified_at timestamptz,
  recharge_order_id uuid REFERENCES public.whatsapp_recharge_orders(id) ON DELETE SET NULL,
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_razorpay_payments_business_created
  ON public.razorpay_payments (business_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_razorpay_payments_purpose_status
  ON public.razorpay_payments (purpose, status);

CREATE INDEX IF NOT EXISTS idx_razorpay_payments_gateway_subscription_id
  ON public.razorpay_payments (gateway_subscription_id);

DROP TRIGGER IF EXISTS trg_razorpay_payments_updated_at ON public.razorpay_payments;
CREATE TRIGGER trg_razorpay_payments_updated_at
  BEFORE UPDATE ON public.razorpay_payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.razorpay_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "razorpay_payments_select_member_or_admin" ON public.razorpay_payments;
CREATE POLICY "razorpay_payments_select_member_or_admin"
  ON public.razorpay_payments FOR SELECT TO authenticated
  USING (public.is_business_member(business_id) OR public.is_platform_admin());

DROP POLICY IF EXISTS "razorpay_payments_insert_owner_created_only" ON public.razorpay_payments;
CREATE POLICY "razorpay_payments_insert_owner_created_only"
  ON public.razorpay_payments FOR INSERT TO authenticated
  WITH CHECK (
    public.has_business_role(business_id, ARRAY['owner', 'admin'])
    AND status = 'created'
    AND signature_verified = false
    AND webhook_verified = false
    AND verified_at IS NULL
    AND gateway_payment_id IS NULL
    AND (requested_by IS NULL OR requested_by = auth.uid())
  );

DROP POLICY IF EXISTS "razorpay_payments_update_platform_admin" ON public.razorpay_payments;
CREATE POLICY "razorpay_payments_update_platform_admin"
  ON public.razorpay_payments FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 3. Atomic Verified Installation Payment RPC (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_installation_payment(
  p_business_id uuid,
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
  v_payment public.razorpay_payments;
  v_verified_at timestamptz := COALESCE(p_verified_at, now());
BEGIN
  SELECT * INTO v_payment
  FROM public.razorpay_payments
  WHERE gateway_order_id = p_gateway_order_id
    AND purpose = 'installation_fee'
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'payment_not_found');
  END IF;

  IF p_business_id IS NOT NULL AND v_payment.business_id <> p_business_id THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'business_id_mismatch',
      'payment_row_id', v_payment.id
    );
  END IF;

  IF upper(trim(v_payment.currency)) <> upper(trim(COALESCE(p_paid_currency, '')))
     OR v_payment.amount_paise <> p_paid_amount_paise
  THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'amount_or_currency_mismatch',
      'payment_row_id', v_payment.id
    );
  END IF;

  IF v_payment.status IN ('paid', 'refunded')
     AND (v_payment.gateway_payment_id IS NULL OR v_payment.gateway_payment_id = p_payment_id)
  THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate', true,
      'payment_row_id', v_payment.id,
      'business_id', v_payment.business_id
    );
  END IF;

  IF v_payment.status NOT IN ('created', 'authorized', 'failed')
     OR (v_payment.gateway_payment_id IS NOT NULL AND v_payment.gateway_payment_id <> p_payment_id)
  THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'invalid_payment_state',
      'payment_row_id', v_payment.id,
      'status', v_payment.status
    );
  END IF;

  UPDATE public.razorpay_payments
  SET
    status = 'paid',
    gateway_payment_id = p_payment_id,
    webhook_verified = true,
    verified_webhook_event_id = p_webhook_event_id,
    verified_at = COALESCE(verified_at, v_verified_at)
  WHERE id = v_payment.id;

  INSERT INTO public.business_subscriptions (
    business_id,
    setup_fee_status,
    last_webhook_event_id,
    last_payment_id,
    last_payment_at
  )
  VALUES (
    v_payment.business_id,
    'paid',
    p_webhook_event_id,
    p_payment_id,
    v_verified_at
  )
  ON CONFLICT (business_id) DO UPDATE SET
    setup_fee_status = 'paid',
    last_webhook_event_id = EXCLUDED.last_webhook_event_id,
    last_payment_id = EXCLUDED.last_payment_id,
    last_payment_at = EXCLUDED.last_payment_at;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'payment_row_id', v_payment.id,
    'business_id', v_payment.business_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Atomic Verified Subscription Lifecycle RPC (service_role ONLY)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.apply_verified_razorpay_subscription_event(
  p_event_name text,
  p_business_id uuid,
  p_subscription_id text,
  p_plan_id text,
  p_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_period_start timestamptz,
  p_period_end timestamptz,
  p_webhook_event_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_business_id uuid := p_business_id;
  v_subscription public.business_subscriptions;
  v_payment_row_id uuid;
  v_clean_event text := lower(trim(COALESCE(p_event_name, '')));
  v_clean_payment_id text := NULLIF(trim(COALESCE(p_payment_id, '')), '');
  v_clean_plan_id text := NULLIF(trim(COALESCE(p_plan_id, '')), '');
  v_clean_currency text := COALESCE(NULLIF(upper(trim(COALESCE(p_currency, ''))), ''), 'INR');
  v_now timestamptz := now();
BEGIN
  IF v_business_id IS NULL AND p_subscription_id IS NOT NULL AND trim(p_subscription_id) <> '' THEN
    SELECT business_id INTO v_business_id
    FROM public.business_subscriptions
    WHERE razorpay_subscription_id = trim(p_subscription_id)
    LIMIT 1;
  END IF;

  IF v_business_id IS NULL AND p_subscription_id IS NOT NULL AND trim(p_subscription_id) <> '' THEN
    SELECT business_id INTO v_business_id
    FROM public.razorpay_payments
    WHERE gateway_subscription_id = trim(p_subscription_id)
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_business_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'business_not_found');
  END IF;

  INSERT INTO public.business_subscriptions (
    business_id,
    razorpay_subscription_id,
    razorpay_plan_id,
    last_webhook_event_id
  )
  VALUES (
    v_business_id,
    NULLIF(trim(COALESCE(p_subscription_id, '')), ''),
    v_clean_plan_id,
    p_webhook_event_id
  )
  ON CONFLICT (business_id) DO NOTHING;

  SELECT * INTO v_subscription
  FROM public.business_subscriptions
  WHERE business_id = v_business_id
  FOR UPDATE;

  UPDATE public.business_subscriptions
  SET
    razorpay_subscription_id = COALESCE(
      NULLIF(trim(COALESCE(p_subscription_id, '')), ''),
      razorpay_subscription_id
    ),
    razorpay_plan_id = COALESCE(v_clean_plan_id, razorpay_plan_id),
    last_webhook_event_id = COALESCE(p_webhook_event_id, last_webhook_event_id),
    authorization_status = CASE v_clean_event
      WHEN 'subscription.authenticated' THEN 'authorized'
      WHEN 'subscription.activated' THEN 'active'
      WHEN 'subscription.charged' THEN 'active'
      WHEN 'subscription.halted' THEN 'halted'
      WHEN 'subscription.cancelled' THEN 'cancelled'
      WHEN 'subscription.completed' THEN 'completed'
      ELSE authorization_status
    END,
    subscription_status = CASE v_clean_event
      WHEN 'subscription.activated' THEN 'active'
      WHEN 'subscription.charged' THEN 'active'
      WHEN 'subscription.pending' THEN 'past_due'
      WHEN 'subscription.halted' THEN 'past_due'
      WHEN 'subscription.cancelled' THEN 'paused'
      WHEN 'subscription.completed' THEN 'paused'
      ELSE subscription_status
    END,
    current_period_start = CASE
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged')
        AND p_period_start IS NOT NULL
      THEN p_period_start
      ELSE current_period_start
    END,
    current_period_end = CASE
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged')
        AND p_period_end IS NOT NULL
      THEN p_period_end
      ELSE current_period_end
    END,
    last_payment_id = COALESCE(v_clean_payment_id, last_payment_id),
    last_payment_at = CASE
      WHEN v_clean_payment_id IS NOT NULL THEN v_now
      ELSE last_payment_at
    END
  WHERE id = v_subscription.id;

  IF v_clean_payment_id IS NOT NULL AND p_amount_paise IS NOT NULL AND p_amount_paise > 0 THEN
    INSERT INTO public.razorpay_payments (
      business_id,
      purpose,
      gateway_subscription_id,
      gateway_payment_id,
      amount_paise,
      currency,
      status,
      webhook_verified,
      verified_webhook_event_id,
      verified_at,
      metadata
    )
    VALUES (
      v_business_id,
      'monthly_subscription',
      NULLIF(trim(COALESCE(p_subscription_id, '')), ''),
      v_clean_payment_id,
      p_amount_paise,
      v_clean_currency,
      'paid',
      true,
      p_webhook_event_id,
      v_now,
      jsonb_build_object(
        'event', v_clean_event,
        'plan_id', v_clean_plan_id
      )
    )
    ON CONFLICT (gateway_payment_id) DO NOTHING
    RETURNING id INTO v_payment_row_id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'business_id', v_business_id,
    'event', v_clean_event,
    'subscription_id', NULLIF(trim(COALESCE(p_subscription_id, '')), ''),
    'payment_row_id', v_payment_row_id,
    'duplicate_payment', (v_clean_payment_id IS NOT NULL AND v_payment_row_id IS NULL)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_installation_payment(uuid, text, text, bigint, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_installation_payment(uuid, text, text, bigint, text, text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) TO service_role;

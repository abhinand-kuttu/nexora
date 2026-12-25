-- ============================================================================
-- NEXORA — PHASE 5: NEXORA PRO SINGLE-PLAN SUBSCRIPTION LIFECYCLE
-- ============================================================================
-- 100% Additive & Idempotent Migration. Preserves all Phase 1–5 tables & RLS.
-- Changes:
--   1. Extend public.business_subscriptions with Nexora Pro plan & lifecycle columns
--   2. Expand subscription_status CHECK constraint to support full lifecycle:
--      trial | pending | active | past_due | paused | cancelled | expired
--   3. Replace public.apply_verified_razorpay_subscription_event(...) with the
--      exact same parameter signature to handle full lifecycle transitions
--      (authenticated, activated, charged, pending, halted, cancelled, completed)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Extend Business Subscriptions for Nexora Pro Lifecycle
-- ----------------------------------------------------------------------------
ALTER TABLE public.business_subscriptions
  ADD COLUMN IF NOT EXISTS plan_code text NOT NULL DEFAULT 'nexora_pro',
  ADD COLUMN IF NOT EXISTS plan_name text NOT NULL DEFAULT 'Nexora Pro',
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancel_at_period_end boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS failed_payment_count integer NOT NULL DEFAULT 0 CHECK (failed_payment_count >= 0),
  ADD COLUMN IF NOT EXISTS last_failed_payment_at timestamptz,
  ADD COLUMN IF NOT EXISTS expired_at timestamptz;

-- Safely replace any existing CHECK constraint on subscription_status
DO $$
DECLARE
  v_constraint_name text;
BEGIN
  FOR v_constraint_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.business_subscriptions'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%subscription_status%'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.business_subscriptions DROP CONSTRAINT IF EXISTS %I',
      v_constraint_name
    );
  END LOOP;

  ALTER TABLE public.business_subscriptions
    ADD CONSTRAINT chk_business_subscriptions_status
    CHECK (
      subscription_status IN (
        'trial',
        'pending',
        'active',
        'past_due',
        'paused',
        'cancelled',
        'expired'
      )
    );
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Atomic Verified Subscription Lifecycle RPC (service_role ONLY)
--    Exact same signature as 20261225140000 for zero-change webhook compatibility.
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
    subscription_status = CASE
      WHEN v_clean_event = 'subscription.authenticated' THEN
        CASE WHEN subscription_status = 'active' THEN 'active' ELSE 'pending' END
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged') THEN 'active'
      WHEN v_clean_event IN ('subscription.pending', 'subscription.halted') THEN 'past_due'
      WHEN v_clean_event = 'subscription.cancelled' THEN 'cancelled'
      WHEN v_clean_event = 'subscription.completed' THEN 'expired'
      ELSE subscription_status
    END,
    failed_payment_count = CASE
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged') THEN 0
      WHEN v_clean_event IN ('subscription.pending', 'subscription.halted') THEN failed_payment_count + 1
      ELSE failed_payment_count
    END,
    last_failed_payment_at = CASE
      WHEN v_clean_event IN ('subscription.pending', 'subscription.halted') THEN v_now
      ELSE last_failed_payment_at
    END,
    cancelled_at = CASE
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged') THEN NULL
      WHEN v_clean_event = 'subscription.cancelled' THEN COALESCE(cancelled_at, v_now)
      ELSE cancelled_at
    END,
    expired_at = CASE
      WHEN v_clean_event IN ('subscription.activated', 'subscription.charged') THEN NULL
      WHEN v_clean_event = 'subscription.completed' THEN COALESCE(expired_at, v_now)
      ELSE expired_at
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

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) TO service_role;

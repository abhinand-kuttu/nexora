-- ============================================================================
-- NEXORA — PHASE 6: SECURITY & IDEMPOTENCY HARDENING
-- ============================================================================
-- 100% Additive & Idempotent Migration. Preserves all Phase 1–6 data & RLS.
-- Changes:
--   1. Harden razorpay_payments_insert_owner_created_only RLS policy (L-2)
--   2. Add partial lookup index on whatsapp_connections(phone_number_id) WHERE status = 'connected' (L-3)
--   3. Add partial unique index enforcing max 1 authorized/paid installation payment per business (M-1)
--   4. Harden apply_verified_razorpay_installation_payment(...) with FOR UPDATE lock & settled check (M-1)
--   5. Create public.razorpay_webhook_events table with strict platform-admin-only RLS
--   6. Harden apply_verified_razorpay_subscription_event(...) with event deduplication,
--      idempotent failed_payment_count, strict 'paid' filtering, and placeholder reconciliation (M-2)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Harden razorpay_payments INSERT RLS policy (L-2)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "razorpay_payments_insert_owner_created_only" ON public.razorpay_payments;
CREATE POLICY "razorpay_payments_insert_owner_created_only"
  ON public.razorpay_payments FOR INSERT TO authenticated
  WITH CHECK (
    public.has_business_role(business_id, ARRAY['owner', 'admin'])
    AND status = 'created'
    AND signature_verified = false
    AND webhook_verified = false
    AND verified_webhook_event_id IS NULL
    AND verified_at IS NULL
    AND gateway_payment_id IS NULL
    AND (requested_by IS NULL OR requested_by = auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 2. Partial lookup index for connected WhatsApp numbers (L-3)
--    Preserves idx_whatsapp_connections_waba_phone & multi-tenant sandbox testing.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_whatsapp_connections_connected_phone
  ON public.whatsapp_connections (phone_number_id)
  WHERE status = 'connected';

-- ----------------------------------------------------------------------------
-- 3. One-time installation payment uniqueness guard (M-1)
--    Allows retrying abandoned 'created' popups while preventing >1 settled row.
-- ----------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS uq_razorpay_payments_one_installation_per_business
  ON public.razorpay_payments (business_id)
  WHERE purpose = 'installation_fee' AND status IN ('authorized', 'paid');

-- ----------------------------------------------------------------------------
-- 4. Hardened Installation Payment RPC (service_role ONLY, exact signature)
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
  v_subscription public.business_subscriptions;
  v_other_paid_exists boolean := false;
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

  INSERT INTO public.business_subscriptions (business_id)
  VALUES (v_payment.business_id)
  ON CONFLICT (business_id) DO NOTHING;

  SELECT * INTO v_subscription
  FROM public.business_subscriptions
  WHERE business_id = v_payment.business_id
  FOR UPDATE;

  SELECT EXISTS (
    SELECT 1
    FROM public.razorpay_payments
    WHERE id <> v_payment.id
      AND business_id = v_payment.business_id
      AND purpose = 'installation_fee'
      AND status = 'paid'
  ) INTO v_other_paid_exists;

  IF v_subscription.setup_fee_status IN ('paid', 'waived') OR v_other_paid_exists THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'installation_already_settled',
      'payment_row_id', v_payment.id,
      'business_id', v_payment.business_id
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

  UPDATE public.business_subscriptions
  SET
    setup_fee_status = 'paid',
    last_webhook_event_id = p_webhook_event_id,
    last_payment_id = p_payment_id,
    last_payment_at = v_verified_at
  WHERE id = v_subscription.id;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate', false,
    'payment_row_id', v_payment.id,
    'business_id', v_payment.business_id
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Razorpay Webhook Event Idempotency Table
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.razorpay_webhook_events (
  event_id text PRIMARY KEY,
  event_name text NOT NULL,
  status text NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'processed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.razorpay_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.razorpay_webhook_events TO authenticated;

DROP POLICY IF EXISTS "razorpay_webhook_events_select_platform_admin" ON public.razorpay_webhook_events;
CREATE POLICY "razorpay_webhook_events_select_platform_admin"
  ON public.razorpay_webhook_events FOR SELECT TO authenticated
  USING (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 6. Hardened Subscription Lifecycle RPC (service_role ONLY, exact signature)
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
  v_existing_payment_row_id uuid;
  v_clean_event text := lower(trim(COALESCE(p_event_name, '')));
  v_clean_subscription_id text := NULLIF(trim(COALESCE(p_subscription_id, '')), '');
  v_clean_payment_id text := NULLIF(trim(COALESCE(p_payment_id, '')), '');
  v_clean_plan_id text := NULLIF(trim(COALESCE(p_plan_id, '')), '');
  v_clean_currency text := COALESCE(NULLIF(upper(trim(COALESCE(p_currency, ''))), ''), 'INR');
  v_clean_webhook_event_id text := NULLIF(trim(COALESCE(p_webhook_event_id, '')), '');
  v_is_paid_event boolean := false;
  v_now timestamptz := now();
BEGIN
  IF v_business_id IS NULL AND v_clean_subscription_id IS NOT NULL THEN
    SELECT business_id INTO v_business_id
    FROM public.business_subscriptions
    WHERE razorpay_subscription_id = v_clean_subscription_id
    LIMIT 1;
  END IF;

  IF v_business_id IS NULL AND v_clean_subscription_id IS NOT NULL THEN
    SELECT business_id INTO v_business_id
    FROM public.razorpay_payments
    WHERE gateway_subscription_id = v_clean_subscription_id
    ORDER BY created_at DESC
    LIMIT 1;
  END IF;

  IF v_business_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'business_not_found');
  END IF;

  -- Do NOT set last_webhook_event_id on initial insert so first event is never misclassified as duplicate
  INSERT INTO public.business_subscriptions (
    business_id,
    razorpay_subscription_id,
    razorpay_plan_id
  )
  VALUES (
    v_business_id,
    v_clean_subscription_id,
    v_clean_plan_id
  )
  ON CONFLICT (business_id) DO NOTHING;

  SELECT * INTO v_subscription
  FROM public.business_subscriptions
  WHERE business_id = v_business_id
  FOR UPDATE;

  IF v_clean_webhook_event_id IS NOT NULL
     AND COALESCE(v_subscription.last_webhook_event_id, '') = v_clean_webhook_event_id
  THEN
    RETURN jsonb_build_object(
      'ok', true,
      'duplicate_event', true,
      'business_id', v_business_id,
      'event', v_clean_event,
      'subscription_id', v_clean_subscription_id
    );
  END IF;

  v_is_paid_event := v_clean_event IN ('subscription.activated', 'subscription.charged');

  UPDATE public.business_subscriptions
  SET
    razorpay_subscription_id = COALESCE(v_clean_subscription_id, razorpay_subscription_id),
    razorpay_plan_id = COALESCE(v_clean_plan_id, razorpay_plan_id),
    last_webhook_event_id = COALESCE(v_clean_webhook_event_id, last_webhook_event_id),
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
      WHEN v_clean_event IN ('subscription.pending', 'subscription.halted')
        AND COALESCE(last_webhook_event_id, '') <> COALESCE(v_clean_webhook_event_id, '')
      THEN failed_payment_count + 1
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
      WHEN v_is_paid_event AND p_period_start IS NOT NULL THEN p_period_start
      ELSE current_period_start
    END,
    current_period_end = CASE
      WHEN v_is_paid_event AND p_period_end IS NOT NULL THEN p_period_end
      ELSE current_period_end
    END,
    last_payment_id = CASE
      WHEN v_is_paid_event AND v_clean_payment_id IS NOT NULL THEN v_clean_payment_id
      ELSE last_payment_id
    END,
    last_payment_at = CASE
      WHEN v_is_paid_event AND v_clean_payment_id IS NOT NULL THEN v_now
      ELSE last_payment_at
    END
  WHERE id = v_subscription.id;

  IF v_is_paid_event
     AND v_clean_payment_id IS NOT NULL
     AND p_amount_paise IS NOT NULL
     AND p_amount_paise > 0
  THEN
    SELECT id INTO v_existing_payment_row_id
    FROM public.razorpay_payments
    WHERE gateway_payment_id = v_clean_payment_id
    LIMIT 1;

    IF v_existing_payment_row_id IS NULL THEN
      IF v_clean_subscription_id IS NOT NULL THEN
        UPDATE public.razorpay_payments
        SET
          gateway_payment_id = v_clean_payment_id,
          amount_paise = p_amount_paise,
          currency = v_clean_currency,
          status = 'paid',
          webhook_verified = true,
          verified_webhook_event_id = v_clean_webhook_event_id,
          verified_at = v_now,
          metadata = COALESCE(metadata, '{}'::jsonb) || jsonb_build_object(
            'event', v_clean_event,
            'plan_id', v_clean_plan_id
          )
        WHERE id = (
          SELECT id
          FROM public.razorpay_payments
          WHERE business_id = v_business_id
            AND purpose = 'monthly_subscription'
            AND gateway_subscription_id = v_clean_subscription_id
            AND status = 'created'
            AND gateway_payment_id IS NULL
          ORDER BY created_at DESC
          LIMIT 1
          FOR UPDATE
        )
        RETURNING id INTO v_payment_row_id;
      END IF;

      IF v_payment_row_id IS NULL THEN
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
          v_clean_subscription_id,
          v_clean_payment_id,
          p_amount_paise,
          v_clean_currency,
          'paid',
          true,
          v_clean_webhook_event_id,
          v_now,
          jsonb_build_object(
            'event', v_clean_event,
            'plan_id', v_clean_plan_id
          )
        )
        ON CONFLICT (gateway_payment_id) DO NOTHING
        RETURNING id INTO v_payment_row_id;
      END IF;
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'duplicate_event', false,
    'business_id', v_business_id,
    'event', v_clean_event,
    'subscription_id', v_clean_subscription_id,
    'payment_row_id', v_payment_row_id,
    'duplicate_payment', (
      v_is_paid_event
      AND v_clean_payment_id IS NOT NULL
      AND p_amount_paise IS NOT NULL
      AND p_amount_paise > 0
      AND v_payment_row_id IS NULL
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_installation_payment(uuid, text, text, bigint, text, text, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_installation_payment(uuid, text, text, bigint, text, text, timestamptz) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_subscription_event(text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text) TO service_role;

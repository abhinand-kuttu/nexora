-- ============================================================================
-- NEXORA: CUSTOMER & PAYMENT INTEGRATION ENHANCEMENT
-- ============================================================================
-- 1. Adds customer_id directly to public.payments (backfilled & enforced via FK/trigger)
-- 2. Adds idempotency_key to public.payments to prevent duplicate submissions
-- ============================================================================

ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS customer_id uuid,
  ADD COLUMN IF NOT EXISTS idempotency_key text;

-- Backfill customer_id from linked bookings for any existing payment rows
UPDATE public.payments p
SET customer_id = b.customer_id
FROM public.bookings b
WHERE p.booking_id = b.id
  AND p.business_id = b.business_id
  AND p.customer_id IS NULL;

-- Enforce tenant-scoped composite FK from payments to customers when customer_id is present
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'fk_payments_customer_tenant'
  ) THEN
    ALTER TABLE public.payments
      ADD CONSTRAINT fk_payments_customer_tenant
      FOREIGN KEY (business_id, customer_id)
      REFERENCES public.customers(business_id, id)
      ON DELETE RESTRICT;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_payments_customer_id
  ON public.payments (business_id, customer_id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payments_business_idempotency
  ON public.payments (business_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Update payment validation trigger to also synchronize and verify customer_id
CREATE OR REPLACE FUNCTION public.validate_payment_against_booking()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking public.bookings;
  v_other_paid numeric(12, 2);
  v_projected_paid numeric(12, 2);
BEGIN
  SELECT * INTO v_booking
  FROM public.bookings
  WHERE id = NEW.booking_id
    AND business_id = NEW.business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target booking does not exist in this business workspace.';
  END IF;

  IF v_booking.status = 'cancelled' THEN
    RAISE EXCEPTION 'Cannot record payment for a cancelled booking.';
  END IF;

  -- Bind customer_id directly to the booking's customer within the same business
  IF NEW.customer_id IS NULL THEN
    NEW.customer_id := v_booking.customer_id;
  ELSIF NEW.customer_id <> v_booking.customer_id THEN
    RAISE EXCEPTION 'Payment customer does not match the target booking customer.';
  END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_other_paid
  FROM public.payments
  WHERE booking_id = NEW.booking_id
    AND business_id = NEW.business_id
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  v_projected_paid := round(v_other_paid + NEW.amount, 2);

  IF v_projected_paid > v_booking.total_amount THEN
    RAISE EXCEPTION 'Payment total (%) exceeds booking total (%). Use the explicit booking price adjustment workflow first.',
      v_projected_paid, v_booking.total_amount;
  END IF;

  RETURN NEW;
END;
$$;

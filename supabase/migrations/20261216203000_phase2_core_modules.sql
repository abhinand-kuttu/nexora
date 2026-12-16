-- ============================================================================
-- NEXORA PHASE 2: CORE BUSINESS MANAGEMENT MIGRATION
-- ============================================================================
-- Tables:
--   1. public.customers  (multi-tenant customer directory + extensible category_fields)
--   2. public.services   (service catalog, pricing, active/inactive status)
--   3. public.bookings   (appointments, status workflow, explicit price adjustments)
--   4. public.payments   (partial/multiple payments, overpayment guard, booking sync)
-- Security:
--   - UUID primary keys + strict business_id scoping
--   - Composite tenant foreign keys preventing cross-business links at DB level
--   - PostgreSQL Row Level Security (RLS) on all 4 tables
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Customers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  full_name text NOT NULL CHECK (length(trim(full_name)) >= 2),
  phone text NOT NULL CHECK (length(trim(phone)) >= 5),
  email text,
  vehicle_number text NOT NULL DEFAULT '',
  vehicle_model text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  category_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_customers_business_id_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_customers_business_id
  ON public.customers (business_id);
CREATE INDEX IF NOT EXISTS idx_customers_business_name
  ON public.customers (business_id, full_name);
CREATE INDEX IF NOT EXISTS idx_customers_business_phone
  ON public.customers (business_id, phone);
CREATE INDEX IF NOT EXISTS idx_customers_business_vehicle
  ON public.customers (business_id, vehicle_number);

DROP TRIGGER IF EXISTS trg_customers_updated_at ON public.customers;
CREATE TRIGGER trg_customers_updated_at
  BEFORE UPDATE ON public.customers
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Services
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(trim(name)) >= 2),
  description text NOT NULL DEFAULT '',
  price numeric(12, 2) NOT NULL CHECK (price >= 0),
  duration_minutes integer NOT NULL DEFAULT 30 CHECK (duration_minutes > 0 AND duration_minutes <= 1440),
  is_active boolean NOT NULL DEFAULT true,
  category_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_services_business_id_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_services_business_id
  ON public.services (business_id);
CREATE INDEX IF NOT EXISTS idx_services_business_active
  ON public.services (business_id, is_active);

DROP TRIGGER IF EXISTS trg_services_updated_at ON public.services;
CREATE TRIGGER trg_services_updated_at
  BEFORE UPDATE ON public.services
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. Bookings
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL,
  service_id uuid NOT NULL,
  service_name text NOT NULL CHECK (length(trim(service_name)) >= 2),
  service_price numeric(12, 2) NOT NULL CHECK (service_price >= 0),
  price_adjustment numeric(12, 2) NOT NULL DEFAULT 0,
  adjustment_reason text NOT NULL DEFAULT '',
  total_amount numeric(12, 2) NOT NULL CHECK (total_amount >= 0),
  amount_paid numeric(12, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  payment_status text NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('paid', 'partially_paid', 'unpaid')),
  booking_date date NOT NULL,
  booking_time time NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')),
  notes text NOT NULL DEFAULT '',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_bookings_customer_tenant
    FOREIGN KEY (business_id, customer_id)
    REFERENCES public.customers(business_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT fk_bookings_service_tenant
    FOREIGN KEY (business_id, service_id)
    REFERENCES public.services(business_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT uq_bookings_business_id_id UNIQUE (business_id, id)
);

CREATE INDEX IF NOT EXISTS idx_bookings_business_date
  ON public.bookings (business_id, booking_date DESC, booking_time ASC);
CREATE INDEX IF NOT EXISTS idx_bookings_business_status
  ON public.bookings (business_id, status);
CREATE INDEX IF NOT EXISTS idx_bookings_customer_id
  ON public.bookings (business_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_service_id
  ON public.bookings (business_id, service_id);

DROP TRIGGER IF EXISTS trg_bookings_updated_at ON public.bookings;
CREATE TRIGGER trg_bookings_updated_at
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Maintain total_amount, explicit price adjustments, and payment_status integrity
CREATE OR REPLACE FUNCTION public.enforce_booking_financials()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_computed_total numeric(12, 2);
BEGIN
  v_computed_total := round(COALESCE(NEW.service_price, 0) + COALESCE(NEW.price_adjustment, 0), 2);

  IF v_computed_total < 0 THEN
    RAISE EXCEPTION 'Adjusted booking total amount cannot be negative.';
  END IF;

  IF COALESCE(NEW.price_adjustment, 0) <> 0
     AND length(trim(COALESCE(NEW.adjustment_reason, ''))) < 3 THEN
    RAISE EXCEPTION 'An explicit adjustment reason (at least 3 characters) is required when adjusting the booking amount.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.total_amount := v_computed_total;
    NEW.amount_paid := 0;
    NEW.payment_status := CASE WHEN v_computed_total = 0 THEN 'paid' ELSE 'unpaid' END;
    RETURN NEW;
  END IF;

  -- On UPDATE, prevent direct tampering with amount_paid outside payment sync trigger
  IF pg_trigger_depth() = 0 THEN
    NEW.amount_paid := OLD.amount_paid;
  END IF;

  NEW.total_amount := v_computed_total;

  IF NEW.total_amount < NEW.amount_paid THEN
    RAISE EXCEPTION 'Adjusted booking total (%) cannot be less than amount already paid (%).',
      NEW.total_amount, NEW.amount_paid;
  END IF;

  IF NEW.total_amount = 0 OR NEW.amount_paid >= NEW.total_amount THEN
    NEW.payment_status := 'paid';
  ELSIF NEW.amount_paid > 0 THEN
    NEW.payment_status := 'partially_paid';
  ELSE
    NEW.payment_status := 'unpaid';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_enforce_financials ON public.bookings;
CREATE TRIGGER trg_bookings_enforce_financials
  BEFORE INSERT OR UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_booking_financials();

-- ----------------------------------------------------------------------------
-- 4. Payments
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  booking_id uuid NOT NULL,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  payment_method text NOT NULL CHECK (payment_method IN ('cash', 'upi', 'card', 'other')),
  payment_date timestamptz NOT NULL DEFAULT now(),
  reference_number text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_payments_booking_tenant
    FOREIGN KEY (business_id, booking_id)
    REFERENCES public.bookings(business_id, id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_payments_business_id
  ON public.payments (business_id);
CREATE INDEX IF NOT EXISTS idx_payments_booking_id
  ON public.payments (business_id, booking_id);
CREATE INDEX IF NOT EXISTS idx_payments_business_date
  ON public.payments (business_id, payment_date DESC);

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Prevent overpayment beyond booking total_amount unless booking total is explicitly adjusted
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

DROP TRIGGER IF EXISTS trg_payments_validate_before ON public.payments;
CREATE TRIGGER trg_payments_validate_before
  BEFORE INSERT OR UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_payment_against_booking();

-- Keep bookings.amount_paid and bookings.payment_status synchronized with payments
CREATE OR REPLACE FUNCTION public.sync_booking_payment_totals()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking_id uuid;
  v_business_id uuid;
  v_total_paid numeric(12, 2);
BEGIN
  v_booking_id := COALESCE(NEW.booking_id, OLD.booking_id);
  v_business_id := COALESCE(NEW.business_id, OLD.business_id);

  SELECT COALESCE(SUM(amount), 0) INTO v_total_paid
  FROM public.payments
  WHERE booking_id = v_booking_id
    AND business_id = v_business_id;

  UPDATE public.bookings
  SET amount_paid = round(v_total_paid, 2)
  WHERE id = v_booking_id
    AND business_id = v_business_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_sync_booking_after ON public.payments;
CREATE TRIGGER trg_payments_sync_booking_after
  AFTER INSERT OR UPDATE OR DELETE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_booking_payment_totals();

-- ----------------------------------------------------------------------------
-- 5. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

-- customers
DROP POLICY IF EXISTS "customers_select_member" ON public.customers;
CREATE POLICY "customers_select_member"
  ON public.customers FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "customers_insert_member" ON public.customers;
CREATE POLICY "customers_insert_member"
  ON public.customers FOR INSERT TO authenticated
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "customers_update_member" ON public.customers;
CREATE POLICY "customers_update_member"
  ON public.customers FOR UPDATE TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "customers_delete_admin_or_owner" ON public.customers;
CREATE POLICY "customers_delete_admin_or_owner"
  ON public.customers FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- services
DROP POLICY IF EXISTS "services_select_member" ON public.services;
CREATE POLICY "services_select_member"
  ON public.services FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "services_insert_member" ON public.services;
CREATE POLICY "services_insert_member"
  ON public.services FOR INSERT TO authenticated
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "services_update_member" ON public.services;
CREATE POLICY "services_update_member"
  ON public.services FOR UPDATE TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "services_delete_admin_or_owner" ON public.services;
CREATE POLICY "services_delete_admin_or_owner"
  ON public.services FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- bookings
DROP POLICY IF EXISTS "bookings_select_member" ON public.bookings;
CREATE POLICY "bookings_select_member"
  ON public.bookings FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "bookings_insert_member" ON public.bookings;
CREATE POLICY "bookings_insert_member"
  ON public.bookings FOR INSERT TO authenticated
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "bookings_update_member" ON public.bookings;
CREATE POLICY "bookings_update_member"
  ON public.bookings FOR UPDATE TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "bookings_delete_admin_or_owner" ON public.bookings;
CREATE POLICY "bookings_delete_admin_or_owner"
  ON public.bookings FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

-- payments
DROP POLICY IF EXISTS "payments_select_member" ON public.payments;
CREATE POLICY "payments_select_member"
  ON public.payments FOR SELECT TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "payments_insert_member" ON public.payments;
CREATE POLICY "payments_insert_member"
  ON public.payments FOR INSERT TO authenticated
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "payments_update_member" ON public.payments;
CREATE POLICY "payments_update_member"
  ON public.payments FOR UPDATE TO authenticated
  USING (public.is_business_member(business_id))
  WITH CHECK (public.is_business_member(business_id));

DROP POLICY IF EXISTS "payments_delete_admin_or_owner" ON public.payments;
CREATE POLICY "payments_delete_admin_or_owner"
  ON public.payments FOR DELETE TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']));

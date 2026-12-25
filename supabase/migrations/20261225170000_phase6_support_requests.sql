-- ============================================================================
-- NEXORA — PHASE 6: PUBLIC SUPPORT INTAKE & PLATFORM ADMIN CONSOLE SCHEMA
-- ============================================================================
-- 100% Additive & Idempotent Migration. Preserves all Phase 1–5 tables & RLS.
-- Does NOT modify existing tenant RLS policies on customers or bookings.
-- Changes:
--   1. Create public.support_requests table, indexes, updated_at trigger, & RLS
--   2. Add businesses_select_platform_admin policy on public.businesses
--   3. Create SECURITY DEFINER platform-admin-gated directory RPCs:
--      - public.get_platform_admin_business_directory()
--      - public.get_platform_admin_customers(p_business_id uuid DEFAULT NULL)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Support Requests Table (Public Contact + Authenticated Business Intake)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.support_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid REFERENCES public.businesses(id) ON DELETE SET NULL,
  submitted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 100),
  email text NOT NULL CHECK (char_length(btrim(email)) BETWEEN 5 AND 160),
  phone text NOT NULL DEFAULT '' CHECK (char_length(phone) <= 32),
  business_name text NOT NULL DEFAULT '' CHECK (char_length(business_name) <= 120),
  topic text NOT NULL DEFAULT 'general'
    CHECK (topic IN ('general', 'onboarding', 'billing', 'whatsapp', 'technical')),
  subject text NOT NULL CHECK (char_length(btrim(subject)) BETWEEN 3 AND 160),
  message text NOT NULL CHECK (char_length(btrim(message)) BETWEEN 10 AND 2000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  admin_notes text NOT NULL DEFAULT '',
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_requests_status_created_at
  ON public.support_requests (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_support_requests_business_created_at
  ON public.support_requests (business_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_support_requests_updated_at ON public.support_requests;
CREATE TRIGGER trg_support_requests_updated_at
  BEFORE UPDATE ON public.support_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.support_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.support_requests FROM PUBLIC, anon, authenticated;
GRANT INSERT ON public.support_requests TO anon, authenticated;
GRANT SELECT, UPDATE ON public.support_requests TO authenticated;

DROP POLICY IF EXISTS "support_requests_insert_public_or_member" ON public.support_requests;
CREATE POLICY "support_requests_insert_public_or_member"
  ON public.support_requests
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    (business_id IS NULL OR public.is_business_member(business_id))
    AND (submitted_by IS NULL OR submitted_by = auth.uid())
    AND status = 'open'
    AND admin_notes = ''
    AND resolved_at IS NULL
    AND resolved_by IS NULL
  );

DROP POLICY IF EXISTS "support_requests_select_owner_or_admin" ON public.support_requests;
CREATE POLICY "support_requests_select_owner_or_admin"
  ON public.support_requests
  FOR SELECT
  TO authenticated
  USING (
    submitted_by = auth.uid()
    OR (business_id IS NOT NULL AND public.is_business_member(business_id))
    OR public.is_platform_admin()
  );

DROP POLICY IF EXISTS "support_requests_update_platform_admin" ON public.support_requests;
CREATE POLICY "support_requests_update_platform_admin"
  ON public.support_requests
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 2. Platform Admin Read Policy on Businesses (Additive)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "businesses_select_platform_admin" ON public.businesses;
CREATE POLICY "businesses_select_platform_admin"
  ON public.businesses
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin());

-- ----------------------------------------------------------------------------
-- 3. Platform Admin Directory RPCs (SECURITY DEFINER, strictly admin-gated)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_platform_admin_business_directory()
RETURNS TABLE (
  id uuid,
  name text,
  owner_name text,
  email text,
  phone text,
  category_name text,
  timezone text,
  currency text,
  created_at timestamptz,
  customer_count bigint,
  booking_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin access required';
  END IF;

  RETURN QUERY
  SELECT
    b.id,
    b.name,
    b.owner_name,
    b.email,
    b.phone,
    COALESCE(bc.name, 'Uncategorized') AS category_name,
    b.timezone,
    b.currency,
    b.created_at,
    COALESCE(c.cnt, 0)::bigint AS customer_count,
    COALESCE(bk.cnt, 0)::bigint AS booking_count
  FROM public.businesses b
  LEFT JOIN public.business_categories bc
    ON bc.id = b.category_id
  LEFT JOIN (
    SELECT cust.business_id, count(*)::bigint AS cnt
    FROM public.customers cust
    GROUP BY cust.business_id
  ) c
    ON c.business_id = b.id
  LEFT JOIN (
    SELECT book.business_id, count(*)::bigint AS cnt
    FROM public.bookings book
    GROUP BY book.business_id
  ) bk
    ON bk.business_id = b.id
  ORDER BY b.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_admin_business_directory() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_business_directory() TO authenticated;

CREATE OR REPLACE FUNCTION public.get_platform_admin_customers(
  p_business_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  business_id uuid,
  business_name text,
  full_name text,
  phone text,
  email text,
  vehicle_number text,
  marketing_opt_in boolean,
  is_active boolean,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin access required';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.business_id,
    b.name AS business_name,
    c.full_name,
    c.phone,
    c.email,
    c.vehicle_number,
    COALESCE(c.marketing_opt_in, false) AS marketing_opt_in,
    c.is_active,
    c.created_at
  FROM public.customers c
  JOIN public.businesses b
    ON b.id = c.business_id
  WHERE (p_business_id IS NULL OR c.business_id = p_business_id)
  ORDER BY c.created_at DESC
  LIMIT 200;
END;
$$;

REVOKE ALL ON FUNCTION public.get_platform_admin_customers(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_platform_admin_customers(uuid) TO authenticated;

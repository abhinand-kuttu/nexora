-- ============================================================================
-- NEXORA PHASE 1: MULTI-TENANT FOUNDATION MIGRATION
-- ============================================================================
-- Tables:
--   1. public.business_categories   (extensible industry catalog, Car Wash active)
--   2. public.profiles              (user profiles synced from auth.users)
--   3. public.businesses            (tenant records with unique UUIDs)
--   4. public.business_members      (RBAC membership linking users <-> businesses)
--   5. public.notification_preferences (per-business notification & future WhatsApp settings)
-- Security:
--   - Strict Row Level Security (RLS) on every table
--   - SECURITY DEFINER membership helpers to avoid recursive policy evaluation
--   - Atomic onboarding RPC (create_business_with_owner)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Shared Trigger Function: updated_at timestamp maintenance
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Extensible Business Categories
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  icon_key text NOT NULL DEFAULT 'briefcase',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'coming_soon', 'archived')),
  sort_order integer NOT NULL DEFAULT 0,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_business_categories_updated_at
  BEFORE UPDATE ON public.business_categories
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Seed Car Wash as active demo category + extensible upcoming categories
INSERT INTO public.business_categories (slug, name, description, icon_key, status, sort_order, metadata)
VALUES
  (
    'car_wash',
    'Car Wash',
    'Full-service car wash, express bays, detailing packages, and fleet care.',
    'car',
    'active',
    1,
    '{"demo_enabled": true, "terminology": {"booking": "Wash Booking", "service": "Wash Package"}}'::jsonb
  ),
  (
    'auto_detailing',
    'Auto Detailing & Ceramic',
    'Paint correction, ceramic coating, and interior restoration studios.',
    'sparkles',
    'coming_soon',
    2,
    '{"demo_enabled": false}'::jsonb
  ),
  (
    'salon_spa',
    'Salon & Wellness',
    'Hair studios, barber shops, and appointment-based grooming spas.',
    'scissors',
    'coming_soon',
    3,
    '{"demo_enabled": false}'::jsonb
  ),
  (
    'laundry_care',
    'Laundry & Dry Cleaning',
    'Garment care, express pickup/delivery, and order tracking.',
    'shirt',
    'coming_soon',
    4,
    '{"demo_enabled": false}'::jsonb
  )
ON CONFLICT (slug) DO UPDATE
SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  icon_key = EXCLUDED.icon_key,
  status = EXCLUDED.status,
  sort_order = EXCLUDED.sort_order,
  metadata = EXCLUDED.metadata;

-- ----------------------------------------------------------------------------
-- 3. User Profiles (1:1 with auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL,
  phone text NOT NULL DEFAULT '',
  avatar_url text,
  default_business_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (email);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Businesses (Multi-tenant Core Entity)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  owner_name text NOT NULL,
  email text NOT NULL,
  phone text NOT NULL,
  category_id uuid NOT NULL REFERENCES public.business_categories(id) ON DELETE RESTRICT,
  address text NOT NULL,
  timezone text NOT NULL DEFAULT 'UTC',
  currency text NOT NULL DEFAULT 'USD',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_businesses_owner_id ON public.businesses (owner_id);
CREATE INDEX IF NOT EXISTS idx_businesses_category_id ON public.businesses (category_id);

CREATE TRIGGER trg_businesses_updated_at
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- Link profiles.default_business_id -> businesses.id safely
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'fk_profiles_default_business'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT fk_profiles_default_business
      FOREIGN KEY (default_business_id)
      REFERENCES public.businesses(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Business Members (Multi-tenant Membership & RBAC)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.business_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'admin', 'staff')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'invited', 'disabled')),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  joined_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_business_members_business_user UNIQUE (business_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_business_members_user_id ON public.business_members (user_id);
CREATE INDEX IF NOT EXISTS idx_business_members_business_id ON public.business_members (business_id);

CREATE TRIGGER trg_business_members_updated_at
  BEFORE UPDATE ON public.business_members
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. Notification Preferences (Tenant-scoped + Future WhatsApp Daily Reports)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  email_booking_alerts boolean NOT NULL DEFAULT true,
  email_payment_alerts boolean NOT NULL DEFAULT true,
  email_daily_summary boolean NOT NULL DEFAULT false,
  -- Future Phase: WhatsApp Daily Report Structure (no live provider integration in Phase 1)
  whatsapp_daily_report_enabled boolean NOT NULL DEFAULT false,
  whatsapp_recipient_number text NOT NULL DEFAULT '',
  whatsapp_report_time text NOT NULL DEFAULT '20:00',
  whatsapp_report_timezone text NOT NULL DEFAULT 'UTC',
  whatsapp_include_revenue boolean NOT NULL DEFAULT true,
  whatsapp_include_bookings boolean NOT NULL DEFAULT true,
  whatsapp_include_pending_payments boolean NOT NULL DEFAULT true,
  whatsapp_integration_status text NOT NULL DEFAULT 'coming_soon'
    CHECK (whatsapp_integration_status IN ('coming_soon', 'pending_verification', 'connected', 'disabled')),
  updated_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notification_preferences_business_id
  ON public.notification_preferences (business_id);

CREATE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON public.notification_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. Automatic Profile Creation on Auth Signup
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), ''),
    COALESCE(NEW.email, ''),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'phone'), ''), '')
  )
  ON CONFLICT (id) DO UPDATE
  SET
    email = EXCLUDED.email,
    full_name = CASE
      WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name
      ELSE public.profiles.full_name
    END;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 8. Security-Definer RLS Helper Functions (Prevent Infinite Recursion)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_business_member(target_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = target_business_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_business_role(
  target_business_id uuid,
  allowed_roles text[]
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.business_members bm
    WHERE bm.business_id = target_business_id
      AND bm.user_id = auth.uid()
      AND bm.status = 'active'
      AND bm.role = ANY(allowed_roles)
  );
$$;

REVOKE ALL ON FUNCTION public.is_business_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_business_member(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.has_business_role(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_business_role(uuid, text[]) TO authenticated;

-- ----------------------------------------------------------------------------
-- 9. Atomic Business Onboarding RPC (Authenticated User Creates Business + Owner Membership)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_business_with_owner(
  p_name text,
  p_owner_name text,
  p_email text,
  p_phone text,
  p_category_id uuid,
  p_address text,
  p_timezone text DEFAULT 'UTC',
  p_currency text DEFAULT 'USD'
)
RETURNS public.businesses
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid;
  v_user_email text;
  v_clean_name text;
  v_clean_owner_name text;
  v_clean_email text;
  v_clean_phone text;
  v_clean_address text;
  v_base_slug text;
  v_slug text;
  v_category_status text;
  v_business public.businesses;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required to register a business.';
  END IF;

  v_clean_name := trim(COALESCE(p_name, ''));
  v_clean_owner_name := trim(COALESCE(p_owner_name, ''));
  v_clean_email := lower(trim(COALESCE(p_email, '')));
  v_clean_phone := trim(COALESCE(p_phone, ''));
  v_clean_address := trim(COALESCE(p_address, ''));

  IF length(v_clean_name) < 2 THEN
    RAISE EXCEPTION 'Business name must be at least 2 characters.';
  END IF;
  IF length(v_clean_owner_name) < 2 THEN
    RAISE EXCEPTION 'Owner name must be at least 2 characters.';
  END IF;
  IF v_clean_email = '' OR position('@' IN v_clean_email) = 0 THEN
    RAISE EXCEPTION 'A valid business email address is required.';
  END IF;
  IF length(v_clean_phone) < 5 THEN
    RAISE EXCEPTION 'A valid phone number is required.';
  END IF;
  IF length(v_clean_address) < 5 THEN
    RAISE EXCEPTION 'Business address must be at least 5 characters.';
  END IF;

  SELECT status INTO v_category_status
  FROM public.business_categories
  WHERE id = p_category_id;

  IF v_category_status IS NULL THEN
    RAISE EXCEPTION 'Selected business category does not exist.';
  END IF;
  IF v_category_status <> 'active' THEN
    RAISE EXCEPTION 'Selected business category is not yet enabled.';
  END IF;

  -- Ensure profile exists for the authenticated user
  SELECT email INTO v_user_email FROM auth.users WHERE id = v_user_id;

  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (v_user_id, v_clean_owner_name, COALESCE(v_user_email, v_clean_email), v_clean_phone)
  ON CONFLICT (id) DO UPDATE
  SET
    full_name = CASE WHEN public.profiles.full_name = '' THEN EXCLUDED.full_name ELSE public.profiles.full_name END,
    phone = CASE WHEN public.profiles.phone = '' THEN EXCLUDED.phone ELSE public.profiles.phone END;

  -- Generate unique URL-safe slug
  v_base_slug := regexp_replace(lower(v_clean_name), '[^a-z0-9]+', '-', 'g');
  v_base_slug := trim(BOTH '-' FROM v_base_slug);
  IF v_base_slug = '' THEN
    v_base_slug := 'business';
  END IF;
  v_slug := v_base_slug || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);

  INSERT INTO public.businesses (
    slug,
    name,
    owner_id,
    owner_name,
    email,
    phone,
    category_id,
    address,
    timezone,
    currency
  )
  VALUES (
    v_slug,
    v_clean_name,
    v_user_id,
    v_clean_owner_name,
    v_clean_email,
    v_clean_phone,
    p_category_id,
    v_clean_address,
    COALESCE(NULLIF(trim(p_timezone), ''), 'UTC'),
    COALESCE(NULLIF(trim(p_currency), ''), 'USD')
  )
  RETURNING * INTO v_business;

  INSERT INTO public.business_members (business_id, user_id, role, status, invited_by)
  VALUES (v_business.id, v_user_id, 'owner', 'active', v_user_id);

  INSERT INTO public.notification_preferences (
    business_id,
    whatsapp_recipient_number,
    whatsapp_report_timezone,
    updated_by
  )
  VALUES (
    v_business.id,
    v_clean_phone,
    COALESCE(NULLIF(trim(p_timezone), ''), 'UTC'),
    v_user_id
  );

  UPDATE public.profiles
  SET default_business_id = v_business.id
  WHERE id = v_user_id;

  RETURN v_business;
END;
$$;

REVOKE ALL ON FUNCTION public.create_business_with_owner(text, text, text, text, uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_business_with_owner(text, text, text, text, uuid, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 10. Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
ALTER TABLE public.business_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.businesses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_preferences ENABLE ROW LEVEL SECURITY;

-- business_categories: Public read for active/coming_soon catalog entries; no client writes
DROP POLICY IF EXISTS "business_categories_read" ON public.business_categories;
CREATE POLICY "business_categories_read"
  ON public.business_categories
  FOR SELECT
  TO anon, authenticated
  USING (status IN ('active', 'coming_soon'));

-- profiles: Users can view their own profile or active coworkers in the same business
DROP POLICY IF EXISTS "profiles_select_own_or_coworker" ON public.profiles;
CREATE POLICY "profiles_select_own_or_coworker"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.business_members bm_self
      JOIN public.business_members bm_other
        ON bm_self.business_id = bm_other.business_id
      WHERE bm_self.user_id = auth.uid()
        AND bm_self.status = 'active'
        AND bm_other.user_id = profiles.id
        AND bm_other.status = 'active'
    )
  );

DROP POLICY IF EXISTS "profiles_insert_own" ON public.profiles;
CREATE POLICY "profiles_insert_own"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "profiles_update_own" ON public.profiles;
CREATE POLICY "profiles_update_own"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND (
      default_business_id IS NULL
      OR public.is_business_member(default_business_id)
    )
  );

-- businesses: Only active members can view; only owners/admins can update; only owners can delete
DROP POLICY IF EXISTS "businesses_select_member" ON public.businesses;
CREATE POLICY "businesses_select_member"
  ON public.businesses
  FOR SELECT
  TO authenticated
  USING (public.is_business_member(id));

DROP POLICY IF EXISTS "businesses_update_admin_or_owner" ON public.businesses;
CREATE POLICY "businesses_update_admin_or_owner"
  ON public.businesses
  FOR UPDATE
  TO authenticated
  USING (public.has_business_role(id, ARRAY['owner', 'admin']))
  WITH CHECK (
    public.has_business_role(id, ARRAY['owner'])
    OR (
      public.has_business_role(id, ARRAY['admin'])
      AND owner_id <> auth.uid()
    )
  );

DROP POLICY IF EXISTS "businesses_delete_owner" ON public.businesses;
CREATE POLICY "businesses_delete_owner"
  ON public.businesses
  FOR DELETE
  TO authenticated
  USING (public.has_business_role(id, ARRAY['owner']));

-- Guard against accidental or unauthorized owner_id reassignment on update
CREATE OR REPLACE FUNCTION public.prevent_unauthorized_owner_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    IF auth.uid() IS NOT NULL AND NOT public.has_business_role(OLD.id, ARRAY['owner']) THEN
      RAISE EXCEPTION 'Only the business owner can transfer ownership.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_businesses_protect_owner ON public.businesses;
CREATE TRIGGER trg_businesses_protect_owner
  BEFORE UPDATE ON public.businesses
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_unauthorized_owner_change();

-- business_members: Members can read team members in their own business; owners manage all, admins only staff
DROP POLICY IF EXISTS "business_members_select_member" ON public.business_members;
CREATE POLICY "business_members_select_member"
  ON public.business_members
  FOR SELECT
  TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "business_members_insert_admin_or_owner" ON public.business_members;
CREATE POLICY "business_members_insert_admin_or_owner"
  ON public.business_members
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_business_role(business_id, ARRAY['owner'])
    OR (
      public.has_business_role(business_id, ARRAY['admin'])
      AND role = 'staff'
    )
  );

DROP POLICY IF EXISTS "business_members_update_admin_or_owner" ON public.business_members;
CREATE POLICY "business_members_update_admin_or_owner"
  ON public.business_members
  FOR UPDATE
  TO authenticated
  USING (
    public.has_business_role(business_id, ARRAY['owner'])
    OR (
      public.has_business_role(business_id, ARRAY['admin'])
      AND role = 'staff'
    )
  )
  WITH CHECK (
    public.has_business_role(business_id, ARRAY['owner'])
    OR (
      public.has_business_role(business_id, ARRAY['admin'])
      AND role = 'staff'
    )
  );

DROP POLICY IF EXISTS "business_members_delete_owner_or_self" ON public.business_members;
CREATE POLICY "business_members_delete_owner_or_self"
  ON public.business_members
  FOR DELETE
  TO authenticated
  USING (
    public.has_business_role(business_id, ARRAY['owner'])
    OR user_id = auth.uid()
  );

-- notification_preferences: Scoped strictly by business_id
DROP POLICY IF EXISTS "notification_preferences_select_member" ON public.notification_preferences;
CREATE POLICY "notification_preferences_select_member"
  ON public.notification_preferences
  FOR SELECT
  TO authenticated
  USING (public.is_business_member(business_id));

DROP POLICY IF EXISTS "notification_preferences_insert_admin_or_owner" ON public.notification_preferences;
CREATE POLICY "notification_preferences_insert_admin_or_owner"
  ON public.notification_preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

DROP POLICY IF EXISTS "notification_preferences_update_admin_or_owner" ON public.notification_preferences;
CREATE POLICY "notification_preferences_update_admin_or_owner"
  ON public.notification_preferences
  FOR UPDATE
  TO authenticated
  USING (public.has_business_role(business_id, ARRAY['owner', 'admin']))
  WITH CHECK (public.has_business_role(business_id, ARRAY['owner', 'admin']));

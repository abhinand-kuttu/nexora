-- ============================================================================
-- NEXORA — PHASE 6: RESTRICT BACKEND-ONLY SECURITY DEFINER RPCS TO SERVICE_ROLE
-- ============================================================================
-- 100% Additive & Idempotent Permission Hardening.
-- Why:
--   In Supabase PostgreSQL, `REVOKE ALL ON FUNCTION ... FROM PUBLIC` does not
--   remove explicit schema default `EXECUTE` grants held by `anon` and
--   `authenticated`. Because these 6 functions are SECURITY DEFINER and used
--   strictly by backend Edge Functions (`service_role`) or pg_cron (`postgres`),
--   `PUBLIC`, `anon`, and `authenticated` must be explicitly revoked.
--
-- Intentionally UNTOUCHED (required by authenticated users / RLS / triggers):
--   - public.create_business_with_owner(...)
--   - public.get_platform_admin_business_directory()
--   - public.get_platform_admin_customers(uuid)
--   - public.is_business_member(uuid)
--   - public.has_business_role(uuid, text[])
--   - public.is_platform_admin()
--   - Trigger functions: handle_new_user, guard_wallet_owner_update,
--     apply_whatsapp_wallet_ledger_entry, validate_payment_against_booking,
--     sync_booking_payment_totals
-- ============================================================================

-- 1. Razorpay payment & billing webhook RPCs (called only by payment-gateway-webhook via service_role)
REVOKE ALL ON FUNCTION public.apply_verified_razorpay_installation_payment(
  uuid, text, text, bigint, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_installation_payment(
  uuid, text, text, bigint, text, text, timestamptz
) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_topup(
  text, text, bigint, text, text, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_topup(
  text, text, bigint, text, text, timestamptz
) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_refund(
  text, text, bigint, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_refund(
  text, text, bigint, text, text
) TO service_role;

REVOKE ALL ON FUNCTION public.apply_verified_razorpay_subscription_event(
  text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_verified_razorpay_subscription_event(
  text, uuid, text, text, text, bigint, text, timestamptz, timestamptz, text
) TO service_role;

-- 2. pg_cron pg_net Edge Function invokers (called only by pg_cron as postgres; never via PostgREST)
REVOKE ALL ON FUNCTION public.invoke_daily_whatsapp_reports() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_daily_whatsapp_reports() TO service_role;

REVOKE ALL ON FUNCTION public.invoke_whatsapp_marketing_campaigns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_whatsapp_marketing_campaigns() TO service_role;

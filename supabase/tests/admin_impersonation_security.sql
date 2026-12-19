-- Run against a local Supabase database after applying migrations:
--   supabase test db
-- These checks exercise the database verifier's fail-closed boundary. Full
-- signed-token/RLS integration still requires the project's imported test key.
BEGIN;
SET LOCAL ROLE authenticated;

DO $test$
DECLARE
  valid boolean;
  current_epoch bigint := pg_catalog.date_part('epoch', pg_catalog.now())::bigint;
  position_codes text[] := ARRAY[
    'founder_ceo', 'coo', 'head_bd_visa', 'head_admissions_hr',
    'admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok',
    'bd_executive', 'marketing_social_lead', 'comms_coordinator',
    'front_desk', 'software_engineer'
  ];
  code text;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('v', 'm')
      AND pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT')
      AND (c.relkind = 'm' OR NOT COALESCE('security_invoker=true' = ANY(c.reloptions), false))
  ) THEN
    RAISE EXCEPTION 'An exposed view bypasses delegated invoker RLS.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', '{"role":"authenticated"}', true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Ordinary authenticated requests must remain unaffected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', '{"role":"authenticated","sub":"22222222-2222-4222-8222-222222222222"}', true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Normal employee requests must remain unaffected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object(
    'role', 'authenticated',
    'actor_id', '11111111-1111-4111-8111-111111111111',
    'sub', '22222222-2222-4222-8222-222222222222',
    'session_id', '33333333-3333-4333-8333-333333333333',
    'delegation_id', '44444444-4444-4444-8444-444444444444',
    'exp', current_epoch + 60
  )::text, true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'A delegated JWT without a live database session must be rejected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object(
    'role', 'service_role',
    'actor_id', '11111111-1111-4111-8111-111111111111',
    'sub', '22222222-2222-4222-8222-222222222222',
    'session_id', '33333333-3333-4333-8333-333333333333',
    'delegation_id', '44444444-4444-4444-8444-444444444444',
    'exp', current_epoch + 60
  )::text, true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'A non-authenticated delegated role must be rejected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object(
    'role', 'authenticated',
    'actor_id', '11111111-1111-4111-8111-111111111111',
    'sub', '22222222-2222-4222-8222-222222222222',
    'session_id', '33333333-3333-4333-8333-333333333333',
    'delegation_id', '44444444-4444-4444-8444-444444444444',
    'exp', current_epoch - 1
  )::text, true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'An expired delegated token must be rejected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object(
    'role', 'authenticated',
    'actor_id', 'not-a-uuid',
    'sub', '22222222-2222-4222-8222-222222222222',
    'session_id', '33333333-3333-4333-8333-333333333333',
    'delegation_id', '44444444-4444-4444-8444-444444444444',
    'exp', current_epoch + 60
  )::text, true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Malformed identity claims must be rejected.';
  END IF;

  PERFORM pg_catalog.set_config('request.jwt.claims', pg_catalog.jsonb_build_object(
    'role', 'authenticated', 'actor_id', '11111111-1111-4111-8111-111111111111',
    'sub', '22222222-2222-4222-8222-222222222222',
    'session_id', '33333333-3333-4333-8333-333333333333',
    'delegation_id', '44444444-4444-4444-8444-444444444444', 'exp', current_epoch + 60
  )::text, true);
  SELECT public.delegation_request_is_valid() INTO valid;
  IF valid IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Unknown or revoked delegation records must be rejected.';
  END IF;

  IF pg_catalog.cardinality(position_codes) <> 12 OR NOT ('founder_ceo' = ANY(position_codes)) THEN
    RAISE EXCEPTION 'The test role matrix must include all 12 portal positions.';
  END IF;
  FOREACH code IN ARRAY position_codes LOOP
    IF public.is_delegation_position_eligible('staff', code) IS DISTINCT FROM (code <> 'founder_ceo') THEN
      RAISE EXCEPTION 'Unexpected staff delegation eligibility for position %.', code;
    END IF;
    IF public.is_delegation_position_eligible('admin', code) OR public.is_delegation_position_eligible('student', code) THEN
      RAISE EXCEPTION 'Privileged/non-employee account was accepted for position %.', code;
    END IF;
  END LOOP;
  IF public.is_delegation_position_eligible('hr_manager', 'software_engineer') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Eligible HR position access must be preserved.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy p
    WHERE p.polrelid = 'storage.objects'::regclass
      AND p.polname = 'delegation_active_session_guard' AND p.polpermissive = false
  ) THEN
    RAISE EXCEPTION 'Storage must have a restrictive delegated-session policy.';
  END IF;
  IF pg_catalog.to_regclass('realtime.messages') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_policy p
    WHERE p.polrelid = 'realtime.messages'::regclass
      AND p.polname = 'delegation_active_session_guard' AND p.polpermissive = false
  ) THEN
    RAISE EXCEPTION 'Realtime messages must have a restrictive delegated-session policy.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc p
    WHERE p.oid = 'public.record_delegated_external_action(text,text,jsonb)'::regprocedure
      AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Delegated external action auditing RPC must be executable by authenticated requests.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::pg_catalog.regtype
      AND l.lanname = 'plpgsql'
      AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND p.proname NOT IN ('delegation_request_is_valid', 'require_valid_delegation_request')
      AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid), 'PERFORM public.require_valid_delegation_request();') = 0
  ) THEN
    RAISE EXCEPTION 'An exposed SECURITY DEFINER RPC is missing the reviewed delegated-session guard.';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc p
    JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_language l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::pg_catalog.regtype
      AND l.lanname <> 'plpgsql'
      AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid), 'delegation_request_is_valid') = 0
  ) THEN
    RAISE EXCEPTION 'An exposed SQL SECURITY DEFINER helper is missing the reviewed delegated-session guard.';
  END IF;
END;
$test$;

ROLLBACK;

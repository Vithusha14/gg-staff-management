-- Fix start_admin_impersonation.
-- 42702: RETURNS TABLE names session_id, subject_id, and expires_at are also
-- PL/pgSQL variables, so unqualified column references are ambiguous.
-- 42883: pg_catalog.trim(text) does not exist; use btrim.
-- Safe to run after 20261218170000_admin_employee_impersonation.sql.
-- Do not re-run the original impersonation migration. Re-run this file if an
-- earlier copy of it was already applied.

BEGIN;

CREATE OR REPLACE FUNCTION public.start_admin_impersonation(_subject_id uuid)
RETURNS TABLE(session_id uuid, subject_id uuid, subject_name text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
#variable_conflict use_column
DECLARE
  actor uuid := auth.uid();
  actor_session uuid := NULLIF(pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid;
  employee public.profiles%ROWTYPE;
  created_session public.admin_impersonation_sessions%ROWTYPE;
BEGIN
  PERFORM public.require_valid_delegation_request();
  IF actor IS NULL OR actor_session IS NULL OR NOT public.has_app_role(ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active Admin session is required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles AS p
    JOIN auth.sessions AS s ON s.user_id = p.id
    JOIN auth.users AS u ON u.id = p.id
    WHERE p.id = actor AND p.role = 'admin' AND p.employment_status = 'active'
      AND s.id = actor_session
      AND (u.banned_until IS NULL OR u.banned_until <= pg_catalog.now())
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The Admin session is no longer active.';
  END IF;

  SELECT p.* INTO employee
  FROM public.profiles AS p
  JOIN auth.users AS u ON u.id = p.id
  WHERE p.id = _subject_id
    AND public.is_delegation_position_eligible(p.role, p.position_code)
    AND p.employment_status = 'active'
    AND u.banned_until IS NULL
    AND COALESCE(u.raw_app_meta_data ->> 'require_password_change', 'false') <> 'true';

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'This account is not eligible for impersonation.';
  END IF;

  PERFORM 1 FROM public.profiles WHERE id = actor FOR UPDATE;
  WITH expired AS (
    UPDATE public.admin_impersonation_sessions AS s
    SET ended_at = pg_catalog.now(), revoked_at = pg_catalog.now()
    WHERE s.actor_id = actor
      AND s.ended_at IS NULL
      AND s.revoked_at IS NULL
      AND s.expires_at <= pg_catalog.now()
    RETURNING s.actor_id, s.subject_id, s.id
  )
  INSERT INTO public.admin_impersonation_audit(actor_id, subject_id, session_id, event)
  SELECT expired.actor_id, expired.subject_id, expired.id, 'expired' FROM expired;

  IF EXISTS (
    SELECT 1 FROM public.admin_impersonation_sessions AS s
    WHERE s.actor_id = actor AND s.ended_at IS NULL AND s.revoked_at IS NULL
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '55000', MESSAGE = 'End the existing impersonation session first.';
  END IF;

  INSERT INTO public.admin_impersonation_sessions (
    actor_id, actor_session_id, subject_id, expires_at
  ) VALUES (
    actor, actor_session, employee.id, pg_catalog.now() + interval '30 minutes'
  ) RETURNING * INTO created_session;

  INSERT INTO public.admin_impersonation_audit(actor_id, subject_id, session_id, event)
  VALUES (actor, employee.id, created_session.id, 'started');

  RETURN QUERY SELECT
    created_session.id,
    employee.id,
    pg_catalog.btrim(pg_catalog.concat_ws(' ', employee.first_name, employee.last_name)),
    created_session.expires_at;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_admin_impersonation_session(_id uuid)
RETURNS TABLE(session_id uuid, subject_id uuid, subject_name text, expires_at timestamptz)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
#variable_conflict use_column
DECLARE
  actor uuid := auth.uid();
  actor_session uuid := NULLIF(pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid;
BEGIN
  PERFORM public.require_valid_delegation_request();
  IF actor IS NULL OR actor_session IS NULL OR NOT public.has_app_role(ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'An active Admin session is required.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.sessions AS s
    WHERE s.id = actor_session AND s.user_id = actor
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The Admin session is no longer active.';
  END IF;
  RETURN QUERY
  SELECT s.id, s.subject_id,
         pg_catalog.btrim(pg_catalog.concat_ws(' ', p.first_name, p.last_name)), s.expires_at
  FROM public.admin_impersonation_sessions AS s
  JOIN public.profiles AS p ON p.id = s.subject_id
  WHERE s.id = _id
    AND s.actor_id = actor
    AND s.actor_session_id = actor_session
    AND s.ended_at IS NULL
    AND s.revoked_at IS NULL
    AND s.expires_at > pg_catalog.now()
    AND public.delegation_request_is_valid();
END;
$function$;

REVOKE ALL ON FUNCTION public.start_admin_impersonation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_admin_impersonation_session(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_admin_impersonation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_impersonation_session(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;

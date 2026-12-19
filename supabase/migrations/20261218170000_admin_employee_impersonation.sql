BEGIN;

-- A delegated JWT is verified by Supabase/PostgREST using the dedicated imported
-- asymmetric key. Its sub is the employee and its actor_id is the Admin. These
-- database rows make delegation independently revocable and constrain the
-- claims before RLS allows a request.
CREATE TABLE public.admin_impersonation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_session_id uuid NOT NULL,
  subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  revoked_at timestamptz,
  CHECK (actor_id <> subject_id),
  CHECK (expires_at > started_at),
  CHECK (ended_at IS NULL OR ended_at >= started_at)
);

CREATE UNIQUE INDEX admin_impersonation_one_open_session_per_actor
  ON public.admin_impersonation_sessions(actor_id)
  WHERE ended_at IS NULL AND revoked_at IS NULL;
CREATE INDEX admin_impersonation_subject_active_idx
  ON public.admin_impersonation_sessions(subject_id, expires_at DESC);

ALTER TABLE public.admin_impersonation_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_impersonation_sessions FROM PUBLIC, anon, authenticated;

CREATE TABLE public.admin_impersonation_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  session_id uuid NOT NULL REFERENCES public.admin_impersonation_sessions(id) ON DELETE RESTRICT,
  event text NOT NULL CHECK (event IN ('started', 'ended', 'expired', 'revoked')),
  occurred_at timestamptz NOT NULL DEFAULT now(),
  details jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE public.admin_impersonation_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_impersonation_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_impersonation_audit TO authenticated;
CREATE POLICY admin_impersonation_audit_admin_select
  ON public.admin_impersonation_audit FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS subject_id uuid REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS delegation_id uuid REFERENCES public.admin_impersonation_sessions(id) ON DELETE RESTRICT;

CREATE TABLE public.delegated_action_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  delegation_id uuid NOT NULL REFERENCES public.admin_impersonation_sessions(id) ON DELETE RESTRICT,
  entity_type text NOT NULL,
  entity_key_hash text,
  action text NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  changed_fields text[] NOT NULL DEFAULT ARRAY[]::text[],
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX delegated_action_audit_session_time_idx
  ON public.delegated_action_audit(delegation_id, occurred_at DESC);
CREATE INDEX delegated_action_audit_actor_time_idx
  ON public.delegated_action_audit(actor_id, occurred_at DESC);
ALTER TABLE public.delegated_action_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delegated_action_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.delegated_action_audit TO authenticated;
CREATE POLICY delegated_action_audit_admin_select
  ON public.delegated_action_audit FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE TABLE public.delegated_external_action_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  delegation_id uuid NOT NULL REFERENCES public.admin_impersonation_sessions(id) ON DELETE RESTRICT,
  integration text NOT NULL,
  action text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb
);
ALTER TABLE public.delegated_external_action_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delegated_external_action_audit FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.delegated_external_action_audit TO authenticated;
CREATE POLICY delegated_external_action_audit_admin_select
  ON public.delegated_external_action_audit FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE OR REPLACE FUNCTION public.delegation_request_is_valid()
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  claims jsonb;
  delegation text;
  actor text;
  subject text;
  actor_session text;
BEGIN
  claims := COALESCE(
    NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb,
    '{}'::jsonb
  );

  delegation := claims ->> 'delegation_id';
  actor := claims ->> 'actor_id';
  subject := claims ->> 'sub';
  actor_session := claims ->> 'session_id';

  -- Ordinary employee and Admin JWTs have no delegation markers and continue
  -- through their existing RLS policies unchanged.
  IF delegation IS NULL AND actor IS NULL THEN
    RETURN true;
  END IF;

  IF delegation IS NULL OR actor IS NULL OR subject IS NULL OR actor_session IS NULL
     OR claims ->> 'role' IS DISTINCT FROM 'authenticated'
     OR claims ->> 'exp' IS NULL
     OR (claims ->> 'exp')::bigint <= pg_catalog.date_part('epoch', pg_catalog.now())::bigint THEN
    RETURN false;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.admin_impersonation_sessions AS s
    JOIN public.profiles AS admin_profile
      ON admin_profile.id = s.actor_id
    JOIN public.profiles AS employee_profile
      ON employee_profile.id = s.subject_id
    JOIN auth.sessions AS auth_session
      ON auth_session.id = s.actor_session_id
     AND auth_session.user_id = s.actor_id
    JOIN auth.users AS employee_auth
      ON employee_auth.id = s.subject_id
    JOIN auth.users AS admin_auth
      ON admin_auth.id = s.actor_id
    WHERE s.id = delegation::uuid
      AND s.actor_id = actor::uuid
      AND s.subject_id = subject::uuid
      AND s.actor_session_id = actor_session::uuid
      AND s.ended_at IS NULL
      AND s.revoked_at IS NULL
      AND s.expires_at > pg_catalog.now()
      AND admin_profile.role = 'admin'
      AND admin_profile.employment_status = 'active'
      AND (admin_auth.banned_until IS NULL OR admin_auth.banned_until <= pg_catalog.now())
      AND employee_profile.role IN ('staff', 'hr_manager')
      AND employee_profile.employment_status = 'active'
      AND employee_profile.position_code IS DISTINCT FROM 'founder_ceo'
      AND (employee_auth.banned_until IS NULL OR employee_auth.banned_until <= pg_catalog.now())
      AND COALESCE(employee_auth.raw_app_meta_data ->> 'require_password_change', 'false') <> 'true'
  );
EXCEPTION
  WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN false;
END;
$function$;

REVOKE ALL ON FUNCTION public.delegation_request_is_valid() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delegation_request_is_valid() TO authenticated;

CREATE OR REPLACE FUNCTION public.require_valid_delegation_request()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.delegation_request_is_valid() THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Delegated session is expired or revoked.';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.require_valid_delegation_request() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.require_valid_delegation_request() TO authenticated;

CREATE OR REPLACE FUNCTION public.is_delegation_position_eligible(_role text, _position_code text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
  SELECT _role IN ('staff', 'hr_manager') AND _position_code IN (
    'coo', 'head_bd_visa', 'head_admissions_hr', 'admissions_executive',
    'student_counsellor', 'jr_counsellor_tiktok', 'bd_executive',
    'marketing_social_lead', 'comms_coordinator', 'front_desk', 'software_engineer'
  );
$function$;
REVOKE ALL ON FUNCTION public.is_delegation_position_eligible(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_delegation_position_eligible(text, text) TO authenticated;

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

  -- Serialize starts per Admin and close stale rows before enforcing the
  -- one-open-session invariant.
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

CREATE OR REPLACE FUNCTION public.end_admin_impersonation(_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  actor uuid := auth.uid();
  actor_session uuid := NULLIF(pg_catalog.current_setting('request.jwt.claims', true)::jsonb ->> 'session_id', '')::uuid;
  affected public.admin_impersonation_sessions%ROWTYPE;
BEGIN
  IF actor IS NULL OR actor_session IS NULL OR NOT public.has_app_role(ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The original Admin session is required to end impersonation.';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM auth.sessions AS s
    WHERE s.id = actor_session AND s.user_id = actor
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'The original Admin session is no longer active.';
  END IF;
  UPDATE public.admin_impersonation_sessions AS s
  SET ended_at = pg_catalog.now(), revoked_at = pg_catalog.now()
  WHERE s.id = _id AND s.actor_id = actor AND s.actor_session_id = actor_session
    AND s.ended_at IS NULL AND s.revoked_at IS NULL
  RETURNING * INTO affected;
  IF NOT FOUND THEN
    RETURN EXISTS (
      SELECT 1 FROM public.admin_impersonation_sessions AS s
      WHERE s.id = _id AND s.actor_id = actor AND s.actor_session_id = actor_session
    );
  END IF;
  INSERT INTO public.admin_impersonation_audit(actor_id, subject_id, session_id, event)
  VALUES (affected.actor_id, affected.subject_id, affected.id, 'ended');
  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.start_admin_impersonation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_admin_impersonation_session(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.end_admin_impersonation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_admin_impersonation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_impersonation_session(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.end_admin_impersonation(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.record_delegated_external_action(
  _integration text,
  _action text,
  _metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  claims jsonb := COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
BEGIN
  PERFORM public.require_valid_delegation_request();
  IF claims ->> 'delegation_id' IS NULL OR claims ->> 'actor_id' IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'A delegated request is required.';
  END IF;
  IF _integration NOT IN ('gmail', 'google_oauth', 'whatsapp') OR length(_action) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'Invalid external action.';
  END IF;
  INSERT INTO public.delegated_external_action_audit(actor_id, subject_id, delegation_id, integration, action, metadata)
  VALUES (
    (claims ->> 'actor_id')::uuid,
    auth.uid(),
    (claims ->> 'delegation_id')::uuid,
    _integration,
    _action,
    COALESCE(_metadata, '{}'::jsonb)
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.record_delegated_external_action(text, text, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_delegated_external_action(text, text, jsonb) TO authenticated;

-- A restrictive policy is an AND gate over the existing employee policies.
-- If claims show delegation, every REST/RPC table access is checked against the
-- live server-side session. Ordinary Admin and employee JWTs are unchanged.
DO $block$
DECLARE
  table_row record;
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('v', 'm')
      AND pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT')
      AND (
        c.relkind = 'm'
        OR NOT COALESCE('security_invoker=true' = ANY(c.reloptions), false)
      )
  ) THEN
    RAISE EXCEPTION 'Impersonation migration stopped: an exposed public view/materialized view does not enforce invoker RLS.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND NOT c.relrowsecurity
      AND (
        pg_catalog.has_table_privilege('anon', c.oid, 'SELECT') OR
        pg_catalog.has_table_privilege('anon', c.oid, 'INSERT') OR
        pg_catalog.has_table_privilege('anon', c.oid, 'UPDATE') OR
        pg_catalog.has_table_privilege('anon', c.oid, 'DELETE') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'SELECT') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'INSERT') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'UPDATE') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'DELETE')
      )
  ) THEN
    RAISE EXCEPTION 'Impersonation migration stopped: an exposed public table does not have RLS enabled.';
  END IF;

  FOR table_row IN
    SELECT c.oid, n.nspname, c.relname
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p') AND c.relrowsecurity
  LOOP
    EXECUTE pg_catalog.format(
      'CREATE POLICY delegation_active_session_guard ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.delegation_request_is_valid())) WITH CHECK ((SELECT public.delegation_request_is_valid()))',
      table_row.nspname, table_row.relname
    );
  END LOOP;
END;
$block$;

DO $block$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'storage' AND c.relname = 'objects' AND c.relrowsecurity
  ) THEN
    RAISE EXCEPTION 'Impersonation migration stopped: storage.objects does not have RLS enabled.';
  END IF;
  EXECUTE 'CREATE POLICY delegation_active_session_guard ON storage.objects AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.delegation_request_is_valid())) WITH CHECK ((SELECT public.delegation_request_is_valid()))';
END;
$block$;

-- Realtime checks channel authorization at join and when a new JWT arrives.
-- The short access-token lifetime bounds the cache window for an open socket.
DO $block$
BEGIN
  IF pg_catalog.to_regclass('realtime.messages') IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_class AS c
      WHERE c.oid = 'realtime.messages'::regclass AND c.relrowsecurity
    ) THEN
      RAISE EXCEPTION 'Impersonation migration stopped: realtime.messages exists but RLS is disabled.';
    END IF;
    EXECUTE 'CREATE POLICY delegation_active_session_guard ON realtime.messages AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.delegation_request_is_valid())) WITH CHECK ((SELECT public.delegation_request_is_valid()))';
  END IF;
END;
$block$;

CREATE OR REPLACE FUNCTION public.write_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row jsonb;
  v_fields jsonb;
  v_entity_id uuid;
  v_claims jsonb;
  v_actor uuid;
  v_subject uuid;
  v_delegation uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN v_row := pg_catalog.to_jsonb(OLD);
  ELSE v_row := pg_catalog.to_jsonb(NEW);
  END IF;
  v_entity_id := NULLIF(v_row ->> 'id', '')::uuid;

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(pg_catalog.jsonb_agg(n.key ORDER BY n.key), '[]'::jsonb)
    INTO v_fields
    FROM pg_catalog.jsonb_each(pg_catalog.to_jsonb(NEW)) AS n(key, value)
    JOIN pg_catalog.jsonb_each(pg_catalog.to_jsonb(OLD)) AS o(key, value) USING (key)
    WHERE n.value IS DISTINCT FROM o.value;
  ELSE
    SELECT COALESCE(pg_catalog.jsonb_agg(fields.key ORDER BY fields.key), '[]'::jsonb)
    INTO v_fields FROM pg_catalog.jsonb_each(v_row) AS fields(key, value);
  END IF;

  v_claims := COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  IF v_claims ? 'delegation_id' OR v_claims ? 'actor_id' THEN
    PERFORM public.require_valid_delegation_request();
    v_actor := NULLIF(v_claims ->> 'actor_id', '')::uuid;
    v_subject := auth.uid();
    v_delegation := NULLIF(v_claims ->> 'delegation_id', '')::uuid;
  ELSE
    v_actor := auth.uid();
  END IF;

  INSERT INTO public.audit_logs (actor_id, subject_id, delegation_id, action, entity_type, entity_id, metadata)
  VALUES (
    v_actor,
    v_subject,
    v_delegation,
    pg_catalog.lower(TG_OP),
    TG_TABLE_NAME,
    v_entity_id,
    pg_catalog.jsonb_build_object('changed_fields', v_fields)
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.write_delegated_action_audit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  claims jsonb;
  row_json jsonb;
  old_json jsonb;
  changed text[] := ARRAY[]::text[];
  primary_key jsonb;
  key_hash text;
BEGIN
  claims := COALESCE(NULLIF(pg_catalog.current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb);
  IF claims ->> 'delegation_id' IS NULL AND claims ->> 'actor_id' IS NULL THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; ELSE RETURN NEW; END IF;
  END IF;
  PERFORM public.require_valid_delegation_request();

  IF TG_OP = 'DELETE' THEN row_json := pg_catalog.to_jsonb(OLD);
  ELSE row_json := pg_catalog.to_jsonb(NEW);
  END IF;
  IF TG_OP = 'UPDATE' THEN
    old_json := pg_catalog.to_jsonb(OLD);
    SELECT COALESCE(pg_catalog.array_agg(fields.key ORDER BY fields.key), ARRAY[]::text[])
    INTO changed
    FROM pg_catalog.jsonb_object_keys(row_json) AS fields(key)
    WHERE row_json -> fields.key IS DISTINCT FROM old_json -> fields.key;
  ELSIF TG_OP = 'INSERT' THEN
    SELECT COALESCE(pg_catalog.array_agg(fields.key ORDER BY fields.key), ARRAY[]::text[])
    INTO changed FROM pg_catalog.jsonb_object_keys(row_json) AS fields(key);
  END IF;

  SELECT pg_catalog.jsonb_object_agg(a.attname, row_json -> a.attname)
  INTO primary_key
  FROM pg_catalog.pg_index AS i
  CROSS JOIN LATERAL pg_catalog.unnest(i.indkey) AS key_column(attnum)
  JOIN pg_catalog.pg_attribute AS a ON a.attrelid = i.indrelid AND a.attnum = key_column.attnum
  WHERE i.indrelid = TG_RELID AND i.indisprimary;
  key_hash := CASE WHEN primary_key IS NULL THEN NULL ELSE pg_catalog.md5(primary_key::text) END;

  INSERT INTO public.delegated_action_audit (
    actor_id, subject_id, delegation_id, entity_type, entity_key_hash, action, changed_fields
  ) VALUES (
    (claims ->> 'actor_id')::uuid,
    auth.uid(),
    (claims ->> 'delegation_id')::uuid,
    TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,
    key_hash,
    pg_catalog.lower(TG_OP),
    changed
  );

  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.write_delegated_action_audit() FROM PUBLIC, anon, authenticated;

-- SQL SECURITY DEFINER helpers cannot receive the automatic PL/pgSQL guard.
-- These reviewed helpers are used by RLS and must fail closed for an expired
-- or revoked delegated JWT. Ordinary Admin and employee JWTs are unchanged.
CREATE OR REPLACE FUNCTION public.has_app_role(_allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = ANY (_allowed_roles)
        AND p.employment_status IN ('active', 'on_leave')
    );
$function$;

CREATE OR REPLACE FUNCTION public.has_position(_codes text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.employment_status IN ('active', 'on_leave')
        AND (p.role = 'admin' OR p.position_code = ANY (_codes))
    );
$function$;

CREATE OR REPLACE FUNCTION public.profile_is_assigned_counsellor(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.student_user_id = (SELECT auth.uid())
        AND l.assigned_to = p_profile_id
    );
$function$;

CREATE OR REPLACE FUNCTION public.profile_is_linked_student(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.student_user_id = p_profile_id
        AND (
          public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
          OR l.assigned_to = (SELECT auth.uid())
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_active_staff_profile(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = p_profile_id
        AND p.role = 'staff'
        AND p.employment_status IN ('active', 'on_leave')
    );
$function$;

CREATE OR REPLACE FUNCTION public.is_own_student_lead(p_lead_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.delegation_request_is_valid()
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = p_lead_id
        AND l.student_user_id = (SELECT auth.uid())
    );
$function$;

REVOKE ALL ON FUNCTION public.has_app_role(text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.has_position(text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.profile_is_assigned_counsellor(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.profile_is_linked_student(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_staff_profile(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_own_student_lead(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_app_role(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_position(text[]) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.profile_is_assigned_counsellor(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.profile_is_linked_student(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_staff_profile(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_student_lead(uuid) TO authenticated;

DO $block$
BEGIN
  IF pg_catalog.to_regprocedure('public.get_assigned_university_admission_summaries()') IS NOT NULL THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.get_assigned_university_admission_summaries()
      RETURNS TABLE (
        admission_id uuid,
        application_number text,
        student_name text,
        program text
      )
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = ''
      AS $function$
        SELECT DISTINCT admission.id, admission.application_number, admission.student_name, admission.program
        FROM public.admissions AS admission
        JOIN public.university_followups AS followup
          ON followup.admission_id = admission.id
        WHERE public.delegation_request_is_valid()
          AND (
            public.has_app_role(ARRAY['hr_manager']::text[])
            OR (
              public.has_app_role(ARRAY['staff']::text[])
              AND followup.assigned_to = (SELECT auth.uid())
            )
          );
      $function$;
    $fn$;
    EXECUTE 'REVOKE ALL ON FUNCTION public.get_assigned_university_admission_summaries() FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.get_assigned_university_admission_summaries() TO authenticated';
  END IF;
END;
$block$;

-- GG Connect helpers are SQL SECURITY DEFINER functions used by chat RLS.
-- Keep their existing access rules and deny an expired or revoked delegated session.
DO $block$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_can_read' AND p.pronargs = 1
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.chat_can_read(target uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $function$
        SELECT public.delegation_request_is_valid()
          AND public.has_app_role(array['admin', 'hr_manager', 'staff'])
          AND EXISTS (
            SELECT 1 FROM public.chat_channels c
            WHERE c.id = target AND c.archived_at IS NULL
          )
          AND (
            public.has_app_role(array['admin'])
            OR EXISTS (
              SELECT 1 FROM public.chat_channel_members m
              WHERE m.channel_id = target AND m.user_id = auth.uid()
            )
            OR EXISTS (
              SELECT 1 FROM public.chat_channels c
              WHERE c.id = target
                AND c.kind = 'channel'
                AND c.visibility IN ('public', 'announcement')
            )
          );
      $function$;
    $fn$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_can_post' AND p.pronargs = 1
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.chat_can_post(target uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $function$
        SELECT public.delegation_request_is_valid()
          AND public.chat_can_read(target)
          AND (
            public.has_app_role(array['admin'])
            OR (
              EXISTS (
                SELECT 1 FROM public.chat_channels c
                WHERE c.id = target AND c.kind = 'channel' AND c.visibility = 'announcement'
              )
              AND EXISTS (
                SELECT 1 FROM public.chat_channel_members m
                WHERE m.channel_id = target AND m.user_id = auth.uid() AND m.member_role = 'admin'
              )
            )
            OR (
              NOT EXISTS (
                SELECT 1 FROM public.chat_channels c
                WHERE c.id = target AND c.kind = 'channel' AND c.visibility = 'announcement'
              )
              AND (
                EXISTS (
                  SELECT 1 FROM public.chat_channel_members m
                  WHERE m.channel_id = target AND m.user_id = auth.uid()
                )
                OR EXISTS (
                  SELECT 1 FROM public.chat_channels c
                  WHERE c.id = target AND c.kind = 'channel' AND c.visibility = 'public'
                )
              )
            )
          );
      $function$;
    $fn$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_on_team' AND p.pronargs = 1
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.chat_on_team(target uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $function$
        SELECT public.delegation_request_is_valid()
          AND (
            public.has_app_role(array['admin'])
            OR EXISTS (
              SELECT 1 FROM public.chat_team_members m
              WHERE m.team_id = target AND m.user_id = auth.uid()
            )
          );
      $function$;
    $fn$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_in_call' AND p.pronargs = 1
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.chat_in_call(target uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $function$
        SELECT public.delegation_request_is_valid()
          AND EXISTS (
            SELECT 1 FROM public.chat_call_participants p
            WHERE p.call_id = target AND p.user_id = auth.uid()
          );
      $function$;
    $fn$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_person_matches' AND p.pronargs = 2
  ) THEN
    EXECUTE $fn$
      CREATE OR REPLACE FUNCTION public.chat_person_matches(channel_slug text, person uuid)
      RETURNS boolean
      LANGUAGE sql
      STABLE
      SECURITY DEFINER
      SET search_path = public
      AS $function$
        SELECT public.delegation_request_is_valid()
          AND EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = person
              AND p.role IN ('admin', 'hr_manager', 'staff')
              AND p.employment_status IN ('active', 'on_leave')
              AND (
                channel_slug IN ('general', 'announcements')
                OR (
                  channel_slug = 'management'
                  AND (p.role = 'admin' OR p.position_code IN ('founder_ceo', 'coo', 'head_bd_visa', 'head_admissions_hr'))
                )
                OR (
                  channel_slug = 'admissions'
                  AND (
                    p.position_code IN ('head_admissions_hr', 'admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok')
                    OR coalesce(p.department, '') ILIKE '%admission%'
                  )
                )
                OR (
                  channel_slug = 'bd-visa'
                  AND (
                    p.position_code IN ('head_bd_visa', 'bd_executive')
                    OR coalesce(p.department, '') ILIKE '%bd%'
                    OR coalesce(p.department, '') ILIKE '%visa%'
                  )
                )
                OR (
                  channel_slug = 'marketing'
                  AND (
                    p.position_code IN ('marketing_social_lead', 'jr_counsellor_tiktok')
                    OR coalesce(p.department, '') ILIKE '%market%'
                  )
                )
                OR (
                  channel_slug = 'engineering'
                  AND (
                    p.position_code = 'software_engineer'
                    OR coalesce(p.department, '') ILIKE '%engineer%'
                  )
                )
                OR (
                  channel_slug = 'hr-admin'
                  AND (
                    p.role = 'hr_manager'
                    OR p.position_code IN ('head_admissions_hr', 'comms_coordinator', 'front_desk')
                    OR coalesce(p.department, '') ILIKE '%hr%'
                    OR coalesce(p.department, '') ILIKE '%admin%'
                    OR coalesce(p.department, '') ILIKE '%operation%'
                  )
                )
              )
          );
      $function$;
    $fn$;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_can_read' AND p.pronargs = 1
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.chat_can_read(uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.chat_can_read(uuid) TO authenticated';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_can_post' AND p.pronargs = 1
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.chat_can_post(uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.chat_can_post(uuid) TO authenticated';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_on_team' AND p.pronargs = 1
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.chat_on_team(uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.chat_on_team(uuid) TO authenticated';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_in_call' AND p.pronargs = 1
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.chat_in_call(uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.chat_in_call(uuid) TO authenticated';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'chat_person_matches' AND p.pronargs = 2
  ) THEN
    EXECUTE 'REVOKE ALL ON FUNCTION public.chat_person_matches(text, uuid) FROM PUBLIC, anon';
    EXECUTE 'GRANT EXECUTE ON FUNCTION public.chat_person_matches(text, uuid) TO authenticated';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('chat_can_read', 'chat_can_post', 'chat_on_team', 'chat_in_call', 'chat_person_matches')
      AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid), 'delegation_request_is_valid') = 0
  ) THEN
    RAISE EXCEPTION 'Impersonation migration stopped: GG Connect helpers were not updated with the delegation guard.';
  END IF;
END;
$block$;

-- Restrictive table policies cannot constrain SECURITY DEFINER RPCs. Guard
-- exposed public PL/pgSQL routines, but fail rather than silently leave an
-- exposed SQL SECURITY DEFINER routine outside the guard set.
DO $block$
DECLARE
  function_row record;
  definition text;
  guarded_definition text;
  blocked text;
BEGIN
  SELECT pg_catalog.string_agg(p.oid::regprocedure::text, ', ' ORDER BY p.oid::regprocedure::text)
  INTO blocked
  FROM pg_catalog.pg_proc AS p
  JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
  JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang
  WHERE n.nspname = 'public'
    AND p.prosecdef
    AND p.prokind = 'f'
    AND p.prorettype <> 'trigger'::pg_catalog.regtype
    AND l.lanname <> 'plpgsql'
    AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(p.oid), 'delegation_request_is_valid') = 0;

  IF blocked IS NOT NULL THEN
    RAISE EXCEPTION 'Impersonation migration stopped: an exposed non-PL/pgSQL SECURITY DEFINER function needs an explicit reviewed delegation guard: %', blocked;
  END IF;

  FOR function_row IN
    SELECT p.oid
    FROM pg_catalog.pg_proc AS p
    JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
    JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND p.prokind = 'f'
      AND p.prorettype <> 'trigger'::pg_catalog.regtype
      AND l.lanname = 'plpgsql'
      AND pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE')
      AND p.proname NOT IN ('delegation_request_is_valid', 'require_valid_delegation_request')
  LOOP
    definition := pg_catalog.pg_get_functiondef(function_row.oid);
    IF pg_catalog.strpos(definition, 'PERFORM public.require_valid_delegation_request();') = 0 THEN
      guarded_definition := pg_catalog.regexp_replace(
        definition,
        E'(\\nBEGIN\\s*)',
        E'\\1' || pg_catalog.chr(10) || '  PERFORM public.require_valid_delegation_request();' || pg_catalog.chr(10),
        'i'
      );
      IF guarded_definition = definition THEN
        RAISE EXCEPTION 'Impersonation migration stopped: could not add a delegation guard to SECURITY DEFINER function %.', function_row.oid::regprocedure;
      END IF;
      EXECUTE guarded_definition;
    END IF;
  END LOOP;
END;
$block$;

-- Every row-level mutation made with a delegated token gets a distinct,
-- content-minimised audit event. Existing generic audit triggers remain intact.
DO $block$
DECLARE
  table_row record;
BEGIN
  FOR table_row IN
    SELECT c.oid, c.relname
    FROM pg_catalog.pg_class AS c
    JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relkind IN ('r', 'p')
      AND c.relrowsecurity
      AND c.relname NOT IN ('audit_logs', 'admin_impersonation_sessions', 'admin_impersonation_audit', 'delegated_action_audit', 'delegated_external_action_audit')
      AND (
        pg_catalog.has_table_privilege('authenticated', c.oid, 'INSERT') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'UPDATE') OR
        pg_catalog.has_table_privilege('authenticated', c.oid, 'DELETE')
      )
  LOOP
    EXECUTE pg_catalog.format(
      'CREATE TRIGGER delegated_action_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_delegated_action_audit()',
      table_row.relname
    );
  END LOOP;
END;
$block$;

DO $block$
BEGIN
  IF pg_catalog.to_regclass('storage.objects') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger
    WHERE tgrelid = 'storage.objects'::regclass
      AND tgname = 'delegated_action_audit'
      AND NOT tgisinternal
  ) THEN
    EXECUTE 'CREATE TRIGGER delegated_action_audit AFTER INSERT OR UPDATE OR DELETE ON storage.objects FOR EACH ROW EXECUTE FUNCTION public.write_delegated_action_audit()';
  END IF;
END;
$block$;

NOTIFY pgrst, 'reload schema';
COMMIT;

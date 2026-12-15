-- Staff username login + first-time password change support.
-- Auth identity emails stay server-side only (service_role). Work email remains optional/updatable.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username text;

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username))
  WHERE username IS NOT NULL;

COMMENT ON COLUMN public.profiles.username IS
  'Case-insensitive unique login username. Separate from work_email and auth identity email.';

-- Internal Auth email mapping — never grant SELECT to authenticated/anon
CREATE TABLE IF NOT EXISTS public.staff_auth_identities (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  auth_email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- LIKE avoids backslash-escaping pitfalls in Postgres string literals
  CONSTRAINT staff_auth_identities_email_format
    CHECK (auth_email LIKE 'staff.%@auth.gg.internal')
);

CREATE UNIQUE INDEX IF NOT EXISTS staff_auth_identities_auth_email_lower_uidx
  ON public.staff_auth_identities (lower(auth_email));

ALTER TABLE public.staff_auth_identities ENABLE ROW LEVEL SECURITY;

-- No policies for authenticated/anon → only service_role bypasses RLS
REVOKE ALL ON TABLE public.staff_auth_identities FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.staff_auth_identities TO service_role;

-- Account lifecycle audit (separate from generic audit_logs action CHECK)
CREATE TABLE IF NOT EXISTS public.staff_account_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  subject_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  event_type text NOT NULL
    CHECK (event_type IN (
      'account_created',
      'password_reset',
      'position_changed',
      'account_deactivated',
      'account_activated',
      'work_email_updated',
      'username_assigned',
      'first_password_changed'
    )),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_account_events_subject_idx
  ON public.staff_account_events (subject_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS staff_account_events_actor_idx
  ON public.staff_account_events (actor_id, created_at DESC);

ALTER TABLE public.staff_account_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_account_events_select_admin ON public.staff_account_events;
CREATE POLICY staff_account_events_select_admin
  ON public.staff_account_events FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']));

DROP POLICY IF EXISTS staff_account_events_insert_admin ON public.staff_account_events;
CREATE POLICY staff_account_events_insert_admin
  ON public.staff_account_events FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']));

GRANT SELECT, INSERT ON public.staff_account_events TO authenticated;
GRANT ALL ON public.staff_account_events TO service_role;

-- Secure lookup: resolve username → auth email for login (SECURITY DEFINER, service-only data)
CREATE OR REPLACE FUNCTION public.resolve_staff_auth_email(p_username text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_normalized text;
BEGIN
  v_normalized := lower(trim(p_username));
  IF v_normalized IS NULL OR v_normalized = '' OR position('@' in v_normalized) > 0 THEN
    RETURN NULL;
  END IF;

  SELECT i.auth_email
  INTO v_email
  FROM public.staff_auth_identities i
  INNER JOIN public.profiles p ON p.id = i.user_id
  WHERE lower(p.username) = v_normalized
    AND p.role IN ('staff', 'hr_manager', 'admin')
    AND p.employment_status IN ('active', 'on_leave')
  LIMIT 1;

  RETURN v_email;
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_staff_auth_email(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_staff_auth_email(text) TO service_role;

-- Admin-controlled employee passwords and password-change requests.
-- Passwords stay in Supabase Auth. This table stores request history only.

CREATE TABLE IF NOT EXISTS public.password_change_requests (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reason text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  handled_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  requested_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  handled_at timestamptz,
  completed_at timestamptz,
  CONSTRAINT password_change_requests_reason_length
    CHECK (reason IS NULL OR pg_catalog.char_length(reason) <= 500)
);

CREATE UNIQUE INDEX IF NOT EXISTS password_change_requests_one_pending_uidx
  ON public.password_change_requests (employee_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS password_change_requests_requested_at_idx
  ON public.password_change_requests (requested_at DESC);

COMMENT ON TABLE public.password_change_requests IS
  'Employee password-change requests. Never store old or new passwords here.';

ALTER TABLE public.password_change_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.password_change_requests FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.password_change_requests TO authenticated;
GRANT UPDATE (status, handled_by, handled_at, completed_at) ON TABLE public.password_change_requests TO authenticated;
GRANT ALL ON TABLE public.password_change_requests TO service_role;

DROP POLICY IF EXISTS password_change_requests_select_own ON public.password_change_requests;
CREATE POLICY password_change_requests_select_own
  ON public.password_change_requests FOR SELECT TO authenticated
  USING (
    employee_id = (SELECT auth.uid())
    AND public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
  );

DROP POLICY IF EXISTS password_change_requests_select_admin ON public.password_change_requests;
CREATE POLICY password_change_requests_select_admin
  ON public.password_change_requests FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

DROP POLICY IF EXISTS password_change_requests_insert_own ON public.password_change_requests;
CREATE POLICY password_change_requests_insert_own
  ON public.password_change_requests FOR INSERT TO authenticated
  WITH CHECK (
    employee_id = (SELECT auth.uid())
    AND status = 'pending'
    AND handled_by IS NULL
    AND handled_at IS NULL
    AND completed_at IS NULL
    AND public.has_app_role(ARRAY['staff', 'hr_manager']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = (SELECT auth.uid())
        AND p.role IN ('staff', 'hr_manager')
        AND p.employment_status = 'active'
    )
  );

DROP POLICY IF EXISTS password_change_requests_update_admin ON public.password_change_requests;
CREATE POLICY password_change_requests_update_admin
  ON public.password_change_requests FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND status IN ('pending', 'approved', 'rejected')
  );

CREATE OR REPLACE FUNCTION public.password_change_request_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.reason := NULLIF(pg_catalog.btrim(COALESCE(NEW.reason, '')), '');
    NEW.status := 'pending';
    NEW.handled_by := NULL;
    NEW.handled_at := NULL;
    NEW.completed_at := NULL;
    NEW.requested_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  IF NEW.employee_id IS DISTINCT FROM OLD.employee_id
    OR NEW.reason IS DISTINCT FROM OLD.reason
    OR NEW.requested_at IS DISTINCT FROM OLD.requested_at THEN
    RAISE EXCEPTION 'Password request history cannot be rewritten.';
  END IF;

  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'Only a pending password request can be updated.';
  END IF;

  IF NEW.status = 'rejected' THEN
    NEW.completed_at := NULL;
  ELSIF NEW.status = 'approved' THEN
    IF NEW.completed_at IS NULL THEN
      RAISE EXCEPTION 'An approved password request must record when the password was updated.';
    END IF;
  ELSE
    RAISE EXCEPTION 'A pending password request can only be approved or rejected.';
  END IF;

  NEW.handled_by := COALESCE(NEW.handled_by, auth.uid());
  NEW.handled_at := COALESCE(NEW.handled_at, pg_catalog.now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS password_change_request_guard ON public.password_change_requests;
CREATE TRIGGER password_change_request_guard
  BEFORE INSERT OR UPDATE ON public.password_change_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.password_change_request_guard();

CREATE OR REPLACE FUNCTION public.notify_password_change_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  employee_name text;
BEGIN
  SELECT COALESCE(
    NULLIF(pg_catalog.btrim(concat_ws(' ', p.first_name, p.last_name)), ''),
    p.username,
    'An employee'
  )
  INTO employee_name
  FROM public.profiles AS p
  WHERE p.id = NEW.employee_id;

  INSERT INTO public.notifications (user_id, created_by, notification_type, title, body)
  SELECT
    admin_profile.id,
    NEW.employee_id,
    'password_change_request',
    'Password change request',
    employee_name || ' requested a password change.'
  FROM public.profiles AS admin_profile
  WHERE admin_profile.role = 'admin'
    AND admin_profile.employment_status = 'active';

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS notify_password_change_request ON public.password_change_requests;
CREATE TRIGGER notify_password_change_request
  AFTER INSERT ON public.password_change_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_password_change_request();

REVOKE ALL ON FUNCTION public.password_change_request_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_password_change_request() FROM PUBLIC, anon, authenticated;

-- Employees cannot change their own Auth password. Admin updates use the service role.
CREATE OR REPLACE FUNCTION public.block_employee_password_self_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  employee_role text;
  jwt_role text;
BEGIN
  IF NEW.encrypted_password IS NOT DISTINCT FROM OLD.encrypted_password THEN
    RETURN NEW;
  END IF;

  SELECT p.role
  INTO employee_role
  FROM public.profiles AS p
  WHERE p.id = NEW.id;

  IF employee_role IS NULL OR employee_role NOT IN ('staff', 'hr_manager') THEN
    RETURN NEW;
  END IF;

  jwt_role := COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF((NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), ''),
    ''
  );

  IF jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- Auth maintenance and sign-in rehash do not carry an end-user session.
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Employee passwords can only be changed by an Admin.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER IF EXISTS block_employee_password_self_update ON auth.users;
CREATE TRIGGER block_employee_password_self_update
  BEFORE UPDATE OF encrypted_password ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.block_employee_password_self_update();

REVOKE ALL ON FUNCTION public.block_employee_password_self_update() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

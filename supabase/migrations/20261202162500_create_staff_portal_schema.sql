BEGIN;

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users (id) ON DELETE RESTRICT,
  role text NOT NULL DEFAULT 'staff'
    CHECK (role IN ('staff', 'hr_manager', 'admin')),
  first_name text,
  last_name text,
  work_email text,
  phone text,
  avatar_path text,
  department text,
  job_title text,
  employment_status text NOT NULL DEFAULT 'active'
    CHECK (employment_status IN ('active', 'on_leave', 'inactive', 'terminated')),
  hired_on date,
  manager_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT profiles_manager_not_self CHECK (manager_id IS NULL OR manager_id <> id)
);

CREATE UNIQUE INDEX profiles_work_email_lower_uidx
  ON public.profiles (pg_catalog.lower(work_email))
  WHERE work_email IS NOT NULL;

CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  student_name text NOT NULL,
  student_email text,
  student_phone text,
  course_interest text,
  source text,
  status text NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'contacted', 'qualified', 'unqualified', 'converted')),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.lead_followups (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  interaction_type text NOT NULL DEFAULT 'note'
    CHECK (interaction_type IN ('call', 'email', 'meeting', 'message', 'note')),
  notes text NOT NULL,
  outcome text,
  next_followup_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.tasks (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  title text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'todo'
    CHECK (status IN ('todo', 'in_progress', 'blocked', 'completed', 'cancelled')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  progress_percent smallint NOT NULL DEFAULT 0
    CHECK (progress_percent BETWEEN 0 AND 100),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  due_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT tasks_completion_timestamp
    CHECK ((status = 'completed') = (completed_at IS NOT NULL))
);

CREATE TABLE public.attendance (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  work_date date NOT NULL
    DEFAULT ((pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date),
  check_in_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  check_out_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT attendance_check_out_after_check_in
    CHECK (check_out_at IS NULL OR check_out_at >= check_in_at),
  CONSTRAINT attendance_one_record_per_employee_day UNIQUE (employee_id, work_date)
);

COMMENT ON COLUMN public.attendance.work_date IS
  'Colombo-local calendar date; check-in and check-out instants are stored as timestamptz.';

CREATE TABLE public.leave_requests (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  leave_type text NOT NULL
    CHECK (leave_type IN ('annual', 'sick', 'personal', 'maternity', 'paternity', 'other')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending_hr'
    CHECK (status IN ('pending_hr', 'pending_admin', 'approved', 'rejected', 'cancelled')),
  hr_recommendation text
    CHECK (hr_recommendation IS NULL OR hr_recommendation IN ('approve', 'reject')),
  hr_reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  hr_reviewed_at timestamptz,
  hr_review_note text,
  admin_decision text
    CHECK (admin_decision IS NULL OR admin_decision IN ('approved', 'rejected')),
  admin_decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  admin_decided_at timestamptz,
  admin_decision_note text,
  cancelled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT leave_request_valid_date_range CHECK (end_date >= start_date),
  CONSTRAINT leave_request_workflow_fields CHECK (
    (
      status = 'pending_hr'
      AND hr_recommendation IS NULL
      AND hr_reviewed_by IS NULL
      AND hr_reviewed_at IS NULL
      AND hr_review_note IS NULL
      AND admin_decision IS NULL
      AND admin_decided_by IS NULL
      AND admin_decided_at IS NULL
      AND admin_decision_note IS NULL
      AND cancelled_at IS NULL
    )
    OR (
      status = 'pending_admin'
      AND hr_recommendation IS NOT NULL
      AND hr_reviewed_by IS NOT NULL
      AND hr_reviewed_at IS NOT NULL
      AND admin_decision IS NULL
      AND admin_decided_by IS NULL
      AND admin_decided_at IS NULL
      AND admin_decision_note IS NULL
      AND cancelled_at IS NULL
    )
    OR (
      status IN ('approved', 'rejected')
      AND hr_recommendation IS NOT NULL
      AND hr_reviewed_by IS NOT NULL
      AND hr_reviewed_at IS NOT NULL
      AND admin_decision = status
      AND admin_decided_by IS NOT NULL
      AND admin_decided_at IS NOT NULL
      AND cancelled_at IS NULL
    )
    OR (
      status = 'cancelled'
      AND hr_recommendation IS NULL
      AND hr_reviewed_by IS NULL
      AND hr_reviewed_at IS NULL
      AND admin_decision IS NULL
      AND admin_decided_by IS NULL
      AND admin_decided_at IS NULL
      AND admin_decision_note IS NULL
      AND cancelled_at IS NOT NULL
    )
  )
);

CREATE TABLE public.petty_cash (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  amount numeric(12, 2) NOT NULL CHECK (amount > 0),
  currency text NOT NULL DEFAULT 'LKR' CHECK (currency ~ '^[A-Z]{3}$'),
  description text NOT NULL,
  receipt_path text,
  receipt_file_name text,
  receipt_mime_type text,
  receipt_file_size_bytes bigint,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT petty_cash_receipt_is_relative_path CHECK (
    receipt_path IS NULL
    OR receipt_path !~ '(^/|(^|/)\.\.(/|$)|://)'
  ),
  CONSTRAINT petty_cash_receipt_metadata CHECK (
    (
      receipt_path IS NULL
      AND receipt_file_name IS NULL
      AND receipt_mime_type IS NULL
      AND receipt_file_size_bytes IS NULL
    )
    OR (
      receipt_path = employee_id::text || '/' || id::text || '/' || id::text
      AND receipt_file_name IS NOT NULL
      AND pg_catalog.char_length(receipt_file_name) BETWEEN 1 AND 255
      AND receipt_mime_type IS NOT NULL
      AND receipt_mime_type IN (
        'application/pdf', 'image/jpeg', 'image/png', 'image/webp'
      )
      AND receipt_file_size_bytes IS NOT NULL
      AND receipt_file_size_bytes BETWEEN 1 AND 10485760
    )
  ),
  CONSTRAINT petty_cash_review_fields CHECK (
    (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (
      status IN ('approved', 'rejected')
      AND reviewed_by IS NOT NULL
      AND reviewed_at IS NOT NULL
    )
  )
);

CREATE TABLE public.employee_followups (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  category text NOT NULL DEFAULT 'performance'
    CHECK (category IN ('performance', 'attendance', 'conduct', 'support', 'other')),
  discussion_notes text NOT NULL,
  action_items text,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  followup_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  reminder_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.daily_work_reports (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  report_date date NOT NULL
    DEFAULT ((pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date),
  work_summary text NOT NULL,
  completed_work text,
  blockers text,
  next_day_plan text,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT daily_work_report_review_fields CHECK (
    (reviewed_by IS NULL AND reviewed_at IS NULL)
    OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CONSTRAINT daily_work_report_one_per_employee_day UNIQUE (employee_id, report_date),
  CONSTRAINT daily_work_report_id_employee_key UNIQUE (id, employee_id)
);

COMMENT ON COLUMN public.daily_work_reports.report_date IS
  'Colombo-local reporting date; all instants are stored as timestamptz.';

CREATE TABLE public.employee_documents (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  uploaded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  document_type text NOT NULL,
  original_file_name text NOT NULL
    CHECK (pg_catalog.char_length(original_file_name) BETWEEN 1 AND 255),
  mime_type text NOT NULL
    CHECK (mime_type IN (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'image/webp'
    )),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes BETWEEN 1 AND 20971520),
  storage_path text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT employee_documents_path_matches_record CHECK (
    storage_path = employee_id::text || '/' || id::text || '/' || id::text
  )
);

CREATE TABLE public.work_report_attachments (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL,
  report_id uuid NOT NULL,
  uploaded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  original_file_name text NOT NULL
    CHECK (pg_catalog.char_length(original_file_name) BETWEEN 1 AND 255),
  mime_type text NOT NULL
    CHECK (mime_type IN (
      'application/pdf', 'image/jpeg', 'image/png', 'image/webp'
    )),
  file_size_bytes bigint NOT NULL CHECK (file_size_bytes BETWEEN 1 AND 10485760),
  storage_path text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT work_report_attachments_report_owner_fk
    FOREIGN KEY (report_id, employee_id)
    REFERENCES public.daily_work_reports (id, employee_id)
    ON DELETE RESTRICT,
  CONSTRAINT work_report_attachments_path_matches_record CHECK (
    storage_path = employee_id::text || '/' || report_id::text || '/' || id::text
  )
);

CREATE TABLE public.notifications (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  notification_type text NOT NULL DEFAULT 'general',
  title text NOT NULL,
  body text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.audit_logs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  action text NOT NULL CHECK (action IN ('insert', 'update', 'delete')),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.admissions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  application_number text NOT NULL UNIQUE,
  lead_id uuid REFERENCES public.leads (id) ON DELETE RESTRICT,
  student_name text NOT NULL,
  student_email text,
  student_phone text,
  program text NOT NULL,
  status text NOT NULL DEFAULT 'applied'
    CHECK (status IN (
      'applied', 'documents_pending', 'under_review', 'accepted',
      'rejected', 'enrolled', 'withdrawn'
    )),
  managed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE TABLE public.counselling_records (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid REFERENCES public.leads (id) ON DELETE RESTRICT,
  admission_id uuid REFERENCES public.admissions (id) ON DELETE RESTRICT,
  counsellor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  session_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  duration_minutes smallint CHECK (duration_minutes BETWEEN 1 AND 1440),
  summary text NOT NULL,
  outcome text,
  private_notes text,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT counselling_one_student_reference CHECK (
    (lead_id IS NOT NULL) <> (admission_id IS NOT NULL)
  )
);

CREATE INDEX leads_created_by_idx ON public.leads (created_by);
CREATE INDEX leads_assigned_to_status_idx ON public.leads (assigned_to, status);
CREATE INDEX leads_status_created_at_idx ON public.leads (status, created_at DESC);
CREATE INDEX lead_followups_lead_created_at_idx
  ON public.lead_followups (lead_id, created_at DESC);
CREATE INDEX lead_followups_author_created_at_idx
  ON public.lead_followups (author_id, created_at DESC);
CREATE INDEX tasks_assigned_status_due_idx
  ON public.tasks (assigned_to, status, due_at);
CREATE INDEX tasks_creator_status_idx ON public.tasks (created_by, status);
CREATE INDEX attendance_employee_work_date_idx
  ON public.attendance (employee_id, work_date DESC);
CREATE INDEX leave_requests_employee_status_idx
  ON public.leave_requests (employee_id, status, start_date);
CREATE INDEX leave_requests_status_created_at_idx
  ON public.leave_requests (status, created_at DESC);
CREATE INDEX petty_cash_employee_status_idx
  ON public.petty_cash (employee_id, status, created_at DESC);
CREATE INDEX employee_followups_employee_followup_at_idx
  ON public.employee_followups (employee_id, followup_at DESC);
CREATE INDEX employee_followups_reminder_at_idx
  ON public.employee_followups (reminder_at)
  WHERE reminder_at IS NOT NULL;
CREATE INDEX daily_work_reports_employee_date_idx
  ON public.daily_work_reports (employee_id, report_date DESC);
CREATE INDEX employee_documents_employee_created_at_idx
  ON public.employee_documents (employee_id, created_at DESC);
CREATE INDEX employee_documents_uploaded_by_idx
  ON public.employee_documents (uploaded_by, created_at DESC);
CREATE INDEX work_report_attachments_employee_report_idx
  ON public.work_report_attachments (employee_id, report_id, created_at DESC);
CREATE INDEX work_report_attachments_uploaded_by_idx
  ON public.work_report_attachments (uploaded_by, created_at DESC);
CREATE INDEX notifications_user_created_at_idx
  ON public.notifications (user_id, created_at DESC);
CREATE INDEX audit_logs_created_at_idx ON public.audit_logs (created_at DESC);
CREATE INDEX audit_logs_entity_idx
  ON public.audit_logs (entity_type, entity_id, created_at DESC);
CREATE INDEX admissions_status_created_at_idx
  ON public.admissions (status, created_at DESC);
CREATE INDEX admissions_lead_id_idx ON public.admissions (lead_id);
CREATE INDEX counselling_lead_session_idx
  ON public.counselling_records (lead_id, session_at DESC)
  WHERE lead_id IS NOT NULL;
CREATE INDEX counselling_admission_session_idx
  ON public.counselling_records (admission_id, session_at DESC)
  WHERE admission_id IS NOT NULL;

CREATE FUNCTION public.has_app_role(_allowed_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = (SELECT auth.uid())
      AND p.role = ANY (_allowed_roles)
      AND p.employment_status IN ('active', 'on_leave')
  );
$function$;

REVOKE ALL ON FUNCTION public.has_app_role(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_app_role(text[]) TO authenticated;

CREATE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.set_created_timestamps()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.created_at := pg_catalog.now();
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.guard_profile_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
    AND (
      OLD.id = (SELECT auth.uid())
      OR (
        NOT public.has_app_role(ARRAY['admin']::text[])
        AND SESSION_USER NOT IN ('postgres', 'supabase_admin')
      )
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin or trusted database operator may change another user role.';
  END IF;

  IF OLD.id = (SELECT auth.uid())
    AND (
      (pg_catalog.to_jsonb(NEW) - ARRAY[
        'first_name', 'last_name', 'phone', 'avatar_path', 'updated_at'
      ]::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY[
        'first_name', 'last_name', 'phone', 'avatar_path', 'updated_at'
      ]::text[])
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Users may update only their own name, phone, and avatar.';
  END IF;

  RETURN NEW;
END;
$function$;

COMMENT ON FUNCTION public.guard_profile_update() IS
  'New profiles always receive the staff role. After the first trusted account signs up, bootstrap the first admin by running UPDATE public.profiles SET role = ''admin'' WHERE id = ''<auth.users.id>''::uuid as postgres or supabase_admin. Never grant roles through client-controlled signup metadata.';

CREATE FUNCTION public.force_new_profile_staff_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  NEW.role := 'staff';
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.create_staff_portal_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  INSERT INTO public.profiles (id, role, first_name, last_name)
  VALUES (
    NEW.id,
    'staff',
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'first_name'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'last_name'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER zzzz_profiles_force_new_role_to_staff
  BEFORE INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.force_new_profile_staff_role();

CREATE TRIGGER staff_portal_create_profile_after_signup
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_staff_portal_profile();

CREATE FUNCTION public.guard_lead_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    AND (
      NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change lead ownership or assignment.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.guard_lead_followup_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    AND (
      NEW.lead_id IS DISTINCT FROM OLD.lead_id
      OR NEW.author_id IS DISTINCT FROM OLD.author_id
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change follow-up ownership.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.guard_task_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    AND (
      NEW.created_by IS DISTINCT FROM OLD.created_by
      OR NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change task ownership or assignment.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.derive_task_completion()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.status = 'completed' THEN
    NEW.progress_percent := 100;
    NEW.completed_at := COALESCE(NEW.completed_at, pg_catalog.now());
  ELSE
    NEW.completed_at := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.prepare_attendance_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['staff']::text[])
    AND NEW.employee_id = (SELECT auth.uid())
  THEN
    NEW.work_date := (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date;
    NEW.check_in_at := pg_catalog.now();
    NEW.check_out_at := NULL;
    NEW.created_at := pg_catalog.now();
    NEW.updated_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'Only staff may check in for themselves.';
END;
$function$;

CREATE FUNCTION public.guard_attendance_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['staff']::text[])
    AND OLD.employee_id = (SELECT auth.uid())
  THEN
    IF (
      (pg_catalog.to_jsonb(NEW) - ARRAY['check_out_at', 'updated_at']::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY['check_out_at', 'updated_at']::text[])
    )
      OR (
        OLD.check_out_at IS NOT NULL
        AND NEW.check_out_at IS DISTINCT FROM OLD.check_out_at
      )
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'Staff may check out once but may not rewrite attendance records.';
    END IF;

    IF OLD.check_out_at IS NULL AND NEW.check_out_at IS NOT NULL THEN
      NEW.check_out_at := pg_catalog.now();
    END IF;

    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'Not authorized to update this attendance record.';
END;
$function$;

CREATE FUNCTION public.guard_leave_request_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['staff']::text[])
    AND OLD.employee_id = (SELECT auth.uid())
  THEN
    IF OLD.status <> 'pending_hr'
      OR NEW.status <> 'cancelled'
      OR (
        (pg_catalog.to_jsonb(NEW) - ARRAY['status', 'cancelled_at', 'updated_at']::text[])
        IS DISTINCT FROM
        (pg_catalog.to_jsonb(OLD) - ARRAY['status', 'cancelled_at', 'updated_at']::text[])
      )
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'A staff member may only cancel their own unreviewed leave request.';
    END IF;

    NEW.cancelled_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['hr_manager']::text[]) THEN
    IF OLD.status <> 'pending_hr'
      OR NEW.hr_recommendation IS NULL
      OR (
        (pg_catalog.to_jsonb(NEW) - ARRAY[
          'status', 'hr_recommendation', 'hr_reviewed_by', 'hr_reviewed_at',
          'hr_review_note', 'updated_at'
        ]::text[])
        IS DISTINCT FROM
        (pg_catalog.to_jsonb(OLD) - ARRAY[
          'status', 'hr_recommendation', 'hr_reviewed_by', 'hr_reviewed_at',
          'hr_review_note', 'updated_at'
        ]::text[])
      )
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'HR may review only pending leave requests.';
    END IF;

    NEW.hr_reviewed_by := (SELECT auth.uid());
    NEW.hr_reviewed_at := pg_catalog.now();
    NEW.status := 'pending_admin';
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    IF OLD.status <> 'pending_admin'
      OR NEW.admin_decision NOT IN ('approved', 'rejected')
      OR (
        (pg_catalog.to_jsonb(NEW) - ARRAY[
          'status', 'admin_decision', 'admin_decided_by', 'admin_decided_at',
          'admin_decision_note', 'updated_at'
        ]::text[])
        IS DISTINCT FROM
        (pg_catalog.to_jsonb(OLD) - ARRAY[
          'status', 'admin_decision', 'admin_decided_by', 'admin_decided_at',
          'admin_decision_note', 'updated_at'
        ]::text[])
      )
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'Admins may decide only HR-reviewed leave requests.';
    END IF;

    NEW.admin_decided_by := (SELECT auth.uid());
    NEW.admin_decided_at := pg_catalog.now();
    NEW.status := NEW.admin_decision;
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'Not authorized to update this leave request.';
END;
$function$;

CREATE FUNCTION public.guard_petty_cash_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    OR OLD.status <> 'pending'
    OR NEW.status NOT IN ('approved', 'rejected')
    OR (
      (pg_catalog.to_jsonb(NEW) - ARRAY[
        'status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'
      ]::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY[
        'status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'
      ]::text[])
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may approve or reject a pending petty-cash request.';
  END IF;

  NEW.reviewed_by := (SELECT auth.uid());
  NEW.reviewed_at := pg_catalog.now();
  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.guard_employee_followup_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    AND (
      NEW.employee_id IS DISTINCT FROM OLD.employee_id
      OR NEW.author_id IS DISTINCT FROM OLD.author_id
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change employee follow-up ownership.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.guard_daily_work_report_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF public.has_app_role(ARRAY['admin']::text[]) THEN
    RETURN NEW;
  END IF;

  IF public.has_app_role(ARRAY['hr_manager']::text[])
    AND OLD.employee_id <> (SELECT auth.uid())
    AND OLD.reviewed_by IS NULL
    AND (
      (pg_catalog.to_jsonb(NEW) - ARRAY[
        'reviewed_by', 'reviewed_at', 'review_notes', 'updated_at'
      ]::text[])
      IS NOT DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY[
        'reviewed_by', 'reviewed_at', 'review_notes', 'updated_at'
      ]::text[])
    )
  THEN
    NEW.reviewed_by := (SELECT auth.uid());
    NEW.reviewed_at := pg_catalog.now();
    RETURN NEW;
  END IF;

  RAISE EXCEPTION USING
    ERRCODE = '42501',
    MESSAGE = 'HR may review each other employee report once; report content is immutable after submission.';
END;
$function$;

CREATE FUNCTION public.guard_notification_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[])
    AND OLD.user_id = (SELECT auth.uid())
    AND (
      (pg_catalog.to_jsonb(NEW) - ARRAY['read_at', 'updated_at']::text[])
      IS DISTINCT FROM
      (pg_catalog.to_jsonb(OLD) - ARRAY['read_at', 'updated_at']::text[])
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Users may update only their own notification read state.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE FUNCTION public.write_audit_log()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row jsonb;
  v_fields jsonb;
  v_entity_id uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_row := pg_catalog.to_jsonb(OLD);
  ELSE
    v_row := pg_catalog.to_jsonb(NEW);
  END IF;

  v_entity_id := (v_row ->> 'id')::uuid;

  IF TG_OP = 'UPDATE' THEN
    SELECT COALESCE(
      pg_catalog.jsonb_agg(n.key ORDER BY n.key),
      '[]'::jsonb
    )
    INTO v_fields
    FROM pg_catalog.jsonb_each(pg_catalog.to_jsonb(NEW)) AS n(key, value)
    JOIN pg_catalog.jsonb_each(pg_catalog.to_jsonb(OLD)) AS o(key, value)
      USING (key)
    WHERE n.value IS DISTINCT FROM o.value;
  ELSE
    SELECT COALESCE(
      pg_catalog.jsonb_agg(fields.key ORDER BY fields.key),
      '[]'::jsonb
    )
    INTO v_fields
    FROM pg_catalog.jsonb_each(v_row) AS fields(key, value);
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, metadata)
  VALUES (
    (SELECT auth.uid()),
    pg_catalog.lower(TG_OP),
    TG_TABLE_NAME,
    v_entity_id,
    pg_catalog.jsonb_build_object('changed_fields', v_fields)
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_staff_portal_profile() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_created_timestamps() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_profile_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.force_new_profile_staff_role() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_lead_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_lead_followup_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_task_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.derive_task_completion() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.prepare_attendance_insert() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_attendance_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_leave_request_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_petty_cash_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_employee_followup_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_daily_work_report_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_notification_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.write_audit_log() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER a_profiles_guard_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_update();
CREATE TRIGGER z_profiles_set_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_profiles_set_created_timestamps
  BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_leads_guard_update
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.guard_lead_update();
CREATE TRIGGER z_leads_set_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_leads_set_created_timestamps
  BEFORE INSERT ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_lead_followups_guard_update
  BEFORE UPDATE ON public.lead_followups
  FOR EACH ROW EXECUTE FUNCTION public.guard_lead_followup_update();
CREATE TRIGGER z_lead_followups_set_updated_at
  BEFORE UPDATE ON public.lead_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_lead_followups_set_created_timestamps
  BEFORE INSERT ON public.lead_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_tasks_guard_update
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_update();
CREATE TRIGGER b_tasks_derive_completion
  BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.derive_task_completion();
CREATE TRIGGER z_tasks_set_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_tasks_set_created_timestamps
  BEFORE INSERT ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_attendance_guard_update
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_update();
CREATE TRIGGER a_attendance_prepare_insert
  BEFORE INSERT ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.prepare_attendance_insert();
CREATE TRIGGER z_attendance_set_updated_at
  BEFORE UPDATE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_attendance_set_created_timestamps
  BEFORE INSERT ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_leave_requests_guard_update
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_leave_request_update();
CREATE TRIGGER z_leave_requests_set_updated_at
  BEFORE UPDATE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_leave_requests_set_created_timestamps
  BEFORE INSERT ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_petty_cash_guard_update
  BEFORE UPDATE ON public.petty_cash
  FOR EACH ROW EXECUTE FUNCTION public.guard_petty_cash_update();
CREATE TRIGGER z_petty_cash_set_updated_at
  BEFORE UPDATE ON public.petty_cash
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_petty_cash_set_created_timestamps
  BEFORE INSERT ON public.petty_cash
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_employee_followups_guard_update
  BEFORE UPDATE ON public.employee_followups
  FOR EACH ROW EXECUTE FUNCTION public.guard_employee_followup_update();
CREATE TRIGGER z_employee_followups_set_updated_at
  BEFORE UPDATE ON public.employee_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_employee_followups_set_created_timestamps
  BEFORE INSERT ON public.employee_followups
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_daily_work_reports_guard_update
  BEFORE UPDATE ON public.daily_work_reports
  FOR EACH ROW EXECUTE FUNCTION public.guard_daily_work_report_update();
CREATE TRIGGER z_daily_work_reports_set_updated_at
  BEFORE UPDATE ON public.daily_work_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_daily_work_reports_set_created_timestamps
  BEFORE INSERT ON public.daily_work_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER z_employee_documents_set_updated_at
  BEFORE UPDATE ON public.employee_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_employee_documents_set_created_timestamps
  BEFORE INSERT ON public.employee_documents
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER z_work_report_attachments_set_updated_at
  BEFORE UPDATE ON public.work_report_attachments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_work_report_attachments_set_created_timestamps
  BEFORE INSERT ON public.work_report_attachments
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER a_notifications_guard_update
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.guard_notification_update();
CREATE TRIGGER z_notifications_set_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_notifications_set_created_timestamps
  BEFORE INSERT ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER z_admissions_set_updated_at
  BEFORE UPDATE ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_admissions_set_created_timestamps
  BEFORE INSERT ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();
CREATE TRIGGER z_counselling_records_set_updated_at
  BEFORE UPDATE ON public.counselling_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER z_counselling_records_set_created_timestamps
  BEFORE INSERT ON public.counselling_records
  FOR EACH ROW EXECUTE FUNCTION public.set_created_timestamps();

CREATE TRIGGER audit_profiles
  AFTER INSERT OR UPDATE OR DELETE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_leads
  AFTER INSERT OR UPDATE OR DELETE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_lead_followups
  AFTER INSERT OR UPDATE OR DELETE ON public.lead_followups
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_tasks
  AFTER INSERT OR UPDATE OR DELETE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_attendance
  AFTER INSERT OR UPDATE OR DELETE ON public.attendance
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_leave_requests
  AFTER INSERT OR UPDATE OR DELETE ON public.leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_petty_cash
  AFTER INSERT OR UPDATE OR DELETE ON public.petty_cash
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_employee_followups
  AFTER INSERT OR UPDATE OR DELETE ON public.employee_followups
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_daily_work_reports
  AFTER INSERT OR UPDATE OR DELETE ON public.daily_work_reports
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_employee_documents
  AFTER INSERT OR UPDATE OR DELETE ON public.employee_documents
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_work_report_attachments
  AFTER INSERT OR UPDATE OR DELETE ON public.work_report_attachments
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_notifications
  AFTER INSERT OR UPDATE OR DELETE ON public.notifications
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_admissions
  AFTER INSERT OR UPDATE OR DELETE ON public.admissions
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER audit_counselling_records
  AFTER INSERT OR UPDATE OR DELETE ON public.counselling_records
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.petty_cash ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_followups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_work_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_report_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.counselling_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE
  public.profiles,
  public.leads,
  public.lead_followups,
  public.tasks,
  public.attendance,
  public.leave_requests,
  public.petty_cash,
  public.employee_followups,
  public.daily_work_reports,
  public.employee_documents,
  public.work_report_attachments,
  public.notifications,
  public.audit_logs,
  public.admissions,
  public.counselling_records
FROM PUBLIC, anon, authenticated;

GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE
  public.leads,
  public.lead_followups,
  public.tasks,
  public.attendance,
  public.leave_requests,
  public.petty_cash,
  public.employee_followups,
  public.daily_work_reports,
  public.notifications,
  public.admissions,
  public.counselling_records
TO authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE
  public.employee_documents,
  public.work_report_attachments
TO authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

CREATE POLICY profiles_select_self
  ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));
CREATE POLICY profiles_select_hr
  ON public.profiles FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND role <> 'admin'
  );
CREATE POLICY profiles_select_admin
  ON public.profiles FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY profiles_update_self
  ON public.profiles FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()))
  WITH CHECK (id = (SELECT auth.uid()));
CREATE POLICY profiles_update_hr
  ON public.profiles FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND role <> 'admin'
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND role <> 'admin'
  );
CREATE POLICY profiles_update_admin
  ON public.profiles FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY leads_select_staff
  ON public.leads FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  );
CREATE POLICY leads_select_admin
  ON public.leads FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY leads_insert_staff
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND created_by = (SELECT auth.uid())
    AND (assigned_to IS NULL OR assigned_to = (SELECT auth.uid()))
  );
CREATE POLICY leads_insert_admin
  ON public.leads FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY leads_update_staff
  ON public.leads FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  );
CREATE POLICY leads_update_admin
  ON public.leads FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY lead_followups_select_staff
  ON public.lead_followups FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND (
          l.created_by = (SELECT auth.uid())
          OR l.assigned_to = (SELECT auth.uid())
        )
    )
  );
CREATE POLICY lead_followups_select_admin
  ON public.lead_followups FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY lead_followups_insert_staff
  ON public.lead_followups FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND (
          l.created_by = (SELECT auth.uid())
          OR l.assigned_to = (SELECT auth.uid())
        )
    )
  );
CREATE POLICY lead_followups_insert_admin
  ON public.lead_followups FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY lead_followups_update_staff
  ON public.lead_followups FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND (
          l.created_by = (SELECT auth.uid())
          OR l.assigned_to = (SELECT auth.uid())
        )
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.leads AS l
      WHERE l.id = lead_followups.lead_id
        AND (
          l.created_by = (SELECT auth.uid())
          OR l.assigned_to = (SELECT auth.uid())
        )
    )
  );
CREATE POLICY lead_followups_update_admin
  ON public.lead_followups FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY tasks_select_staff
  ON public.tasks FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  );
CREATE POLICY tasks_select_hr
  ON public.tasks FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND (
      EXISTS (
        SELECT 1 FROM public.profiles AS p
        WHERE p.id = tasks.created_by AND p.role <> 'admin'
      )
      OR EXISTS (
        SELECT 1 FROM public.profiles AS p
        WHERE p.id = tasks.assigned_to AND p.role <> 'admin'
      )
    )
  );
CREATE POLICY tasks_select_admin
  ON public.tasks FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY tasks_insert_staff
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND created_by = (SELECT auth.uid())
    AND (assigned_to IS NULL OR assigned_to = (SELECT auth.uid()))
  );
CREATE POLICY tasks_insert_admin
  ON public.tasks FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY tasks_update_staff
  ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
    )
  );
CREATE POLICY tasks_update_admin
  ON public.tasks FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY attendance_select_self
  ON public.attendance FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY attendance_select_hr
  ON public.attendance FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = attendance.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY attendance_select_admin
  ON public.attendance FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY attendance_insert_self
  ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND check_out_at IS NULL
  );
CREATE POLICY attendance_insert_admin
  ON public.attendance FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY attendance_update_self
  ON public.attendance FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY attendance_update_admin
  ON public.attendance FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY leave_requests_select_self
  ON public.leave_requests FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY leave_requests_select_hr
  ON public.leave_requests FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE POLICY leave_requests_select_admin
  ON public.leave_requests FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY leave_requests_insert_self
  ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND status = 'pending_hr'
  );
CREATE POLICY leave_requests_insert_admin
  ON public.leave_requests FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY leave_requests_update_self_cancel
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND status = 'pending_hr'
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND status = 'cancelled'
  );
CREATE POLICY leave_requests_update_hr_review
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND status = 'pending_hr'
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND status = 'pending_admin'
  );
CREATE POLICY leave_requests_update_admin_decision
  ON public.leave_requests FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
    AND status = 'pending_admin'
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND status IN ('approved', 'rejected')
  );

CREATE POLICY petty_cash_select_self
  ON public.petty_cash FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY petty_cash_select_admin
  ON public.petty_cash FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY petty_cash_insert_self
  ON public.petty_cash FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND status = 'pending'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND review_note IS NULL
    AND (
      receipt_path IS NULL
      OR (
        pg_catalog.split_part(receipt_path, '/', 1) = (SELECT auth.uid())::text
        AND pg_catalog.split_part(receipt_path, '/', 2) = id::text
      )
    )
  );
CREATE POLICY petty_cash_insert_admin
  ON public.petty_cash FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY petty_cash_update_admin
  ON public.petty_cash FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
    AND status = 'pending'
  )
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY employee_followups_select_hr
  ON public.employee_followups FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_followups.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY employee_followups_select_admin
  ON public.employee_followups FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY employee_followups_insert_hr
  ON public.employee_followups FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND author_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_followups.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY employee_followups_insert_admin
  ON public.employee_followups FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY employee_followups_update_hr
  ON public.employee_followups FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_followups.employee_id AND p.role <> 'admin'
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_followups.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY employee_followups_update_admin
  ON public.employee_followups FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY daily_work_reports_select_self
  ON public.daily_work_reports FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY daily_work_reports_select_hr
  ON public.daily_work_reports FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = daily_work_reports.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY daily_work_reports_select_admin
  ON public.daily_work_reports FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY daily_work_reports_insert_self
  ON public.daily_work_reports FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND review_notes IS NULL
  );
CREATE POLICY daily_work_reports_insert_admin
  ON public.daily_work_reports FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY daily_work_reports_update_hr_review
  ON public.daily_work_reports FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND employee_id <> (SELECT auth.uid())
    AND reviewed_by IS NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = daily_work_reports.employee_id AND p.role <> 'admin'
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND employee_id <> (SELECT auth.uid())
    AND reviewed_by = (SELECT auth.uid())
    AND reviewed_at IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = daily_work_reports.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY daily_work_reports_update_admin
  ON public.daily_work_reports FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY employee_documents_select_self
  ON public.employee_documents FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY employee_documents_select_hr
  ON public.employee_documents FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_documents.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY employee_documents_select_admin
  ON public.employee_documents FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY employee_documents_insert_self
  ON public.employee_documents FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND uploaded_by = (SELECT auth.uid())
  );
CREATE POLICY employee_documents_insert_hr
  ON public.employee_documents FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.profiles AS p
      WHERE p.id = employee_documents.employee_id AND p.role <> 'admin'
    )
  );
CREATE POLICY employee_documents_insert_admin
  ON public.employee_documents FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY employee_documents_delete_admin
  ON public.employee_documents FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY work_report_attachments_select_self
  ON public.work_report_attachments FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
  );
CREATE POLICY work_report_attachments_select_hr
  ON public.work_report_attachments FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.daily_work_reports AS r
      WHERE r.id = work_report_attachments.report_id
        AND r.employee_id = work_report_attachments.employee_id
    )
  );
CREATE POLICY work_report_attachments_select_admin
  ON public.work_report_attachments FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY work_report_attachments_insert_self
  ON public.work_report_attachments FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.daily_work_reports AS r
      WHERE r.id = work_report_attachments.report_id
        AND r.employee_id = (SELECT auth.uid())
    )
  );
CREATE POLICY work_report_attachments_insert_hr
  ON public.work_report_attachments FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND uploaded_by = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.daily_work_reports AS r
      WHERE r.id = work_report_attachments.report_id
        AND r.employee_id = work_report_attachments.employee_id
    )
  );
CREATE POLICY work_report_attachments_insert_admin
  ON public.work_report_attachments FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY work_report_attachments_delete_admin
  ON public.work_report_attachments FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY notifications_select_self
  ON public.notifications FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND user_id = (SELECT auth.uid())
  );
CREATE POLICY notifications_select_admin
  ON public.notifications FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY notifications_insert_admin
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY notifications_update_self
  ON public.notifications FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND user_id = (SELECT auth.uid())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND user_id = (SELECT auth.uid())
  );
CREATE POLICY notifications_update_admin
  ON public.notifications FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY audit_logs_select_admin
  ON public.audit_logs FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY admissions_select_admin
  ON public.admissions FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY admissions_insert_admin
  ON public.admissions FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY admissions_update_admin
  ON public.admissions FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

CREATE POLICY counselling_records_select_admin
  ON public.counselling_records FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY counselling_records_insert_admin
  ON public.counselling_records FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY counselling_records_update_admin
  ON public.counselling_records FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin']::text[]));

INSERT INTO storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
VALUES (
  'petty-cash-receipts',
  'petty-cash-receipts',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
), (
  'employee-documents',
  'employee-documents',
  false,
  20971520,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
), (
  'work-report-attachments',
  'work-report-attachments',
  false,
  10485760,
  ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY petty_cash_receipts_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'petty-cash-receipts'
    AND (
      public.has_app_role(ARRAY['admin']::text[])
      OR EXISTS (
        SELECT 1
        FROM public.petty_cash AS pc
        WHERE pc.receipt_path = storage.objects.name
      )
    )
  );
CREATE POLICY petty_cash_receipts_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'petty-cash-receipts'
    AND EXISTS (
      SELECT 1
      FROM public.petty_cash AS pc
      WHERE pc.receipt_path = storage.objects.name
    )
  );
CREATE POLICY petty_cash_receipts_update_admin
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'petty-cash-receipts'
    AND public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    bucket_id = 'petty-cash-receipts'
    AND public.has_app_role(ARRAY['admin']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.petty_cash AS pc
      WHERE pc.receipt_path = storage.objects.name
    )
  );
CREATE POLICY petty_cash_receipts_delete_admin
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'petty-cash-receipts'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

CREATE POLICY employee_documents_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND (
      public.has_app_role(ARRAY['admin']::text[])
      OR EXISTS (
        SELECT 1
        FROM public.employee_documents AS d
        WHERE d.storage_path = storage.objects.name
      )
    )
  );
CREATE POLICY employee_documents_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'employee-documents'
    AND EXISTS (
      SELECT 1
      FROM public.employee_documents AS d
      WHERE d.storage_path = storage.objects.name
    )
  );
CREATE POLICY employee_documents_storage_delete_admin
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'employee-documents'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

CREATE POLICY work_report_attachments_storage_select
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'work-report-attachments'
    AND (
      public.has_app_role(ARRAY['admin']::text[])
      OR EXISTS (
        SELECT 1
        FROM public.work_report_attachments AS a
        WHERE a.storage_path = storage.objects.name
      )
    )
  );
CREATE POLICY work_report_attachments_storage_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'work-report-attachments'
    AND EXISTS (
      SELECT 1
      FROM public.work_report_attachments AS a
      WHERE a.storage_path = storage.objects.name
    )
  );
CREATE POLICY work_report_attachments_storage_delete_admin
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'work-report-attachments'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

CREATE POLICY staff_portal_storage_select_guard
  ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
    OR (
      bucket_id = 'petty-cash-receipts'
      AND (
        public.has_app_role(ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1 FROM public.petty_cash AS pc
          WHERE pc.receipt_path = storage.objects.name
        )
      )
    )
    OR (
      bucket_id = 'employee-documents'
      AND (
        public.has_app_role(ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1 FROM public.employee_documents AS d
          WHERE d.storage_path = storage.objects.name
        )
      )
    )
    OR (
      bucket_id = 'work-report-attachments'
      AND (
        public.has_app_role(ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1 FROM public.work_report_attachments AS a
          WHERE a.storage_path = storage.objects.name
        )
      )
    )
  );
CREATE POLICY staff_portal_storage_insert_guard
  ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
    OR (
      bucket_id = 'petty-cash-receipts'
      AND EXISTS (
        SELECT 1 FROM public.petty_cash AS pc
        WHERE pc.receipt_path = storage.objects.name
      )
    )
    OR (
      bucket_id = 'employee-documents'
      AND EXISTS (
        SELECT 1 FROM public.employee_documents AS d
        WHERE d.storage_path = storage.objects.name
      )
    )
    OR (
      bucket_id = 'work-report-attachments'
      AND EXISTS (
        SELECT 1 FROM public.work_report_attachments AS a
        WHERE a.storage_path = storage.objects.name
      )
    )
  );
CREATE POLICY staff_portal_storage_update_guard
  ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
    OR (
      bucket_id = 'petty-cash-receipts'
      AND public.has_app_role(ARRAY['admin']::text[])
      AND EXISTS (
        SELECT 1 FROM public.petty_cash AS pc
        WHERE pc.receipt_path = storage.objects.name
      )
    )
  )
  WITH CHECK (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
    OR (
      bucket_id = 'petty-cash-receipts'
      AND public.has_app_role(ARRAY['admin']::text[])
      AND EXISTS (
        SELECT 1 FROM public.petty_cash AS pc
        WHERE pc.receipt_path = storage.objects.name
      )
    )
  );
CREATE POLICY staff_portal_storage_delete_guard
  ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
    OR (
      bucket_id = 'petty-cash-receipts'
      AND public.has_app_role(ARRAY['admin']::text[])
    )
    OR (
      bucket_id = 'employee-documents'
      AND public.has_app_role(ARRAY['admin']::text[])
    )
    OR (
      bucket_id = 'work-report-attachments'
      AND public.has_app_role(ARRAY['admin']::text[])
    )
  );
CREATE POLICY staff_portal_storage_anon_select_guard
  ON storage.objects AS RESTRICTIVE FOR SELECT TO anon
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
  );
CREATE POLICY staff_portal_storage_anon_insert_guard
  ON storage.objects AS RESTRICTIVE FOR INSERT TO anon
  WITH CHECK (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
  );
CREATE POLICY staff_portal_storage_anon_update_guard
  ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
  )
  WITH CHECK (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
  );
CREATE POLICY staff_portal_storage_anon_delete_guard
  ON storage.objects AS RESTRICTIVE FOR DELETE TO anon
  USING (
    bucket_id NOT IN (
      'petty-cash-receipts', 'employee-documents', 'work-report-attachments'
    )
  );

COMMIT;

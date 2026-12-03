-- PROPOSAL ONLY: outside supabase/migrations; do not apply without approval.
-- Adds storage for requested workflows that are not represented in the applied schema.
-- All new tables are RLS protected. Admin access to interviews/training is read-only.
BEGIN;

ALTER TABLE public.admissions
  ADD COLUMN university_name text,
  ADD COLUMN campus text,
  ADD COLUMN intake text,
  ADD COLUMN offer_received_at timestamptz,
  ADD COLUMN cas_requested_at timestamptz,
  ADD COLUMN cas_issued_at timestamptz,
  ADD COLUMN coe_issued_at timestamptz,
  ADD COLUMN visa_stage text
    CHECK (visa_stage IS NULL OR visa_stage IN (
      'not_started', 'documents_pending', 'submitted',
      'decision_pending', 'approved', 'refused'
    )),
  ADD COLUMN handed_over_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN handed_over_at timestamptz;

ALTER TABLE public.leads
  ADD COLUMN temperature text
    CHECK (temperature IS NULL OR temperature IN ('hot', 'warm', 'cold')),
  ADD COLUMN lead_category text
    CHECK (lead_category IS NULL OR lead_category IN ('organic', 'inorganic')),
  ADD COLUMN is_active boolean NOT NULL DEFAULT true;
CREATE INDEX leads_category_temperature_active_idx
  ON public.leads (lead_category, temperature, is_active);

CREATE TABLE public.admission_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  admission_id uuid NOT NULL REFERENCES public.admissions (id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  event_type text NOT NULL CHECK (event_type IN (
    'application_updated', 'offer_received', 'cas_requested',
    'cas_issued', 'coe_issued', 'visa_stage_updated', 'handed_over', 'note'
  )),
  notes text CHECK (notes IS NULL OR pg_catalog.length(notes) <= 10000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX admission_events_parent_created_idx
  ON public.admission_events (admission_id, created_at DESC);
ALTER TABLE public.admission_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admission_events FROM PUBLIC, anon;
GRANT SELECT, INSERT ON public.admission_events TO authenticated;
CREATE POLICY admission_events_select_admin
  ON public.admission_events FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin']::text[]));
CREATE POLICY admission_events_insert_admin
  ON public.admission_events FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
    AND actor_id = (SELECT auth.uid())
  );
CREATE TRIGGER admission_events_audit
  AFTER INSERT ON public.admission_events
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

CREATE TABLE public.course_catalog (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  country text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(country)) BETWEEN 1 AND 100),
  university text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(university)) BETWEEN 1 AND 200),
  campus text,
  program text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(program)) BETWEEN 1 AND 200),
  study_level text,
  duration text,
  intake text,
  tuition_amount numeric(12, 2) CHECK (tuition_amount IS NULL OR tuition_amount >= 0),
  currency text CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  ielts_requirement numeric(3, 1) CHECK (ielts_requirement IS NULL OR ielts_requirement BETWEEN 0 AND 9),
  entry_requirements text,
  application_deadline date,
  scholarship text,
  application_fee numeric(12, 2) CHECK (application_fee IS NULL OR application_fee >= 0),
  description text,
  modules text,
  career_outcomes text,
  source_url text,
  verified_at date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX course_catalog_country_university_idx
  ON public.course_catalog (country, university, program);
CREATE INDEX course_catalog_active_intake_idx
  ON public.course_catalog (is_active, intake);
ALTER TABLE public.course_catalog ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.course_catalog FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.course_catalog TO authenticated;
CREATE POLICY course_catalog_select
  ON public.course_catalog FOR SELECT TO authenticated
  USING (
    (is_active AND public.has_app_role(ARRAY['staff']::text[]))
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );
CREATE POLICY course_catalog_insert_admin_hr
  ON public.course_catalog FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY course_catalog_update_admin_hr
  ON public.course_catalog FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE TRIGGER course_catalog_set_updated_at
  BEFORE UPDATE ON public.course_catalog
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER course_catalog_audit
  AFTER INSERT OR UPDATE ON public.course_catalog
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

CREATE TABLE public.lead_flags (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  reason text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(reason)) BETWEEN 1 AND 2000),
  is_active boolean NOT NULL DEFAULT true,
  flagged_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  flagged_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  cleared_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  cleared_at timestamptz,
  CONSTRAINT lead_flags_clear_pair CHECK (
    (is_active AND cleared_by IS NULL AND cleared_at IS NULL)
    OR (NOT is_active AND cleared_by IS NOT NULL AND cleared_at IS NOT NULL)
  )
);
CREATE INDEX lead_flags_active_created_idx
  ON public.lead_flags (is_active, flagged_at DESC);
CREATE INDEX lead_flags_lead_active_idx
  ON public.lead_flags (lead_id, is_active);

CREATE TABLE public.lead_flag_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  flag_id uuid NOT NULL REFERENCES public.lead_flags (id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  event_type text NOT NULL CHECK (event_type IN ('flagged', 'updated', 'cleared')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX lead_flag_events_parent_created_idx
  ON public.lead_flag_events (flag_id, created_at DESC);
ALTER TABLE public.lead_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_flag_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_flags, public.lead_flag_events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.lead_flags TO authenticated;
GRANT SELECT ON public.lead_flag_events TO authenticated;
CREATE POLICY lead_flags_select_admin_hr
  ON public.lead_flags FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_flags_select_assigned_staff
  ON public.lead_flags FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND EXISTS (
      SELECT 1 FROM public.leads AS lead
      WHERE lead.id = lead_id AND lead.assigned_to = (SELECT auth.uid())
    )
  );
CREATE POLICY lead_flags_insert_admin_hr
  ON public.lead_flags FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND flagged_by = (SELECT auth.uid())
  );
CREATE POLICY lead_flags_update_admin_hr
  ON public.lead_flags FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_flag_events_select_admin_hr
  ON public.lead_flag_events FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_flag_events_select_assigned_staff
  ON public.lead_flag_events FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND EXISTS (
      SELECT 1 FROM public.leads AS lead
      WHERE lead.id = lead_id AND lead.assigned_to = (SELECT auth.uid())
    )
  );

CREATE FUNCTION public.record_lead_flag_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'flagged', NEW.reason);
  ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT NEW.is_active THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'cleared', NEW.reason);
  ELSIF NEW.reason IS DISTINCT FROM OLD.reason THEN
    INSERT INTO public.lead_flag_events (flag_id, lead_id, actor_id, event_type, reason)
    VALUES (NEW.id, NEW.lead_id, (SELECT auth.uid()), 'updated', NEW.reason);
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_lead_flag_event() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.prepare_lead_flag_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.flagged_by := (SELECT auth.uid());
    NEW.flagged_at := pg_catalog.now();
    NEW.is_active := true;
    NEW.cleared_by := NULL;
    NEW.cleared_at := NULL;
  ELSE
    IF NEW.id IS DISTINCT FROM OLD.id
      OR NEW.lead_id IS DISTINCT FROM OLD.lead_id
      OR NEW.flagged_by IS DISTINCT FROM OLD.flagged_by
      OR NEW.flagged_at IS DISTINCT FROM OLD.flagged_at
      OR NOT OLD.is_active
    THEN
      RAISE EXCEPTION USING
        ERRCODE = '42501',
        MESSAGE = 'Lead flag identity is immutable; cleared flags cannot be reactivated.';
    END IF;
    IF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      NEW.cleared_by := (SELECT auth.uid());
      NEW.cleared_at := pg_catalog.now();
    ELSE
      NEW.cleared_by := OLD.cleared_by;
      NEW.cleared_at := OLD.cleared_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.prepare_lead_flag_write() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lead_flags_prepare_write
  BEFORE INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.prepare_lead_flag_write();
CREATE TRIGGER lead_flags_record_history
  AFTER INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.record_lead_flag_event();
CREATE TRIGGER lead_flags_audit
  AFTER INSERT OR UPDATE ON public.lead_flags
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER lead_flag_events_audit
  AFTER INSERT ON public.lead_flag_events
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

CREATE TABLE public.lead_distribution_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  auto_enabled boolean NOT NULL DEFAULT false,
  max_open_leads integer NOT NULL DEFAULT 25 CHECK (max_open_leads BETWEEN 1 AND 1000),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
INSERT INTO public.lead_distribution_settings (singleton, auto_enabled)
VALUES (true, false);

CREATE TABLE public.lead_distribution_eligible_staff (
  staff_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE RESTRICT,
  enabled_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE FUNCTION public.validate_lead_distribution_staff()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = NEW.staff_id
      AND profile.role = 'staff'
      AND profile.employment_status IN ('active', 'on_leave')
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Only active or on-leave Staff can be eligible for lead distribution.';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.validate_lead_distribution_staff() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lead_distribution_eligible_staff_check
  BEFORE INSERT OR UPDATE ON public.lead_distribution_eligible_staff
  FOR EACH ROW EXECUTE FUNCTION public.validate_lead_distribution_staff();

CREATE TABLE public.lead_assignment_history (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  previous_assignee uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  new_assignee uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  changed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX lead_assignment_history_lead_changed_idx
  ON public.lead_assignment_history (lead_id, changed_at DESC);

ALTER TABLE public.lead_distribution_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_distribution_eligible_staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lead_assignment_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.lead_distribution_settings, public.lead_distribution_eligible_staff,
  public.lead_assignment_history FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.lead_distribution_settings,
  public.lead_distribution_eligible_staff TO authenticated;
GRANT DELETE ON public.lead_distribution_eligible_staff TO authenticated;
GRANT SELECT ON public.lead_assignment_history TO authenticated;
CREATE POLICY lead_distribution_settings_admin_hr
  ON public.lead_distribution_settings FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_distribution_eligible_select_admin_hr
  ON public.lead_distribution_eligible_staff FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_distribution_eligible_insert_admin_hr
  ON public.lead_distribution_eligible_staff FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND enabled_by = (SELECT auth.uid())
  );
CREATE POLICY lead_distribution_eligible_delete_admin_hr
  ON public.lead_distribution_eligible_staff FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE POLICY lead_assignment_history_admin_hr
  ON public.lead_assignment_history FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']::text[]));
CREATE FUNCTION public.record_lead_assignment_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to THEN
    INSERT INTO public.lead_assignment_history (
      lead_id, previous_assignee, new_assignee, changed_by
    ) VALUES (
      NEW.id, OLD.assigned_to, NEW.assigned_to, (SELECT auth.uid())
    );
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.record_lead_assignment_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER leads_record_assignment_change
  AFTER UPDATE OF assigned_to ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.record_lead_assignment_change();

CREATE TABLE public.mock_interviews (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  interviewer_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  scheduled_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  scheduled_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  confidence_score smallint CHECK (confidence_score BETWEEN 1 AND 10),
  language_score smallint CHECK (language_score BETWEEN 1 AND 10),
  content_score smallint CHECK (content_score BETWEEN 1 AND 10),
  feedback text CHECK (feedback IS NULL OR pg_catalog.length(feedback) <= 10000),
  outcome text CHECK (outcome IS NULL OR outcome IN (
    'pending', 'passed', 'needs_follow_up', 'not_suitable'
  )),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX mock_interviews_lead_scheduled_idx
  ON public.mock_interviews (lead_id, scheduled_at DESC);
CREATE INDEX mock_interviews_interviewer_scheduled_idx
  ON public.mock_interviews (interviewer_id, scheduled_at);
ALTER TABLE public.mock_interviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mock_interviews FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.mock_interviews TO authenticated;
CREATE POLICY mock_interviews_select
  ON public.mock_interviews FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND interviewer_id = (SELECT auth.uid())
    )
  );
CREATE POLICY mock_interviews_insert_hr
  ON public.mock_interviews FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND scheduled_by = (SELECT auth.uid())
  );
CREATE POLICY mock_interviews_update_hr
  ON public.mock_interviews FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE FUNCTION public.validate_mock_interview_interviewer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.interviewer_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.profiles AS interviewer
    WHERE interviewer.id = NEW.interviewer_id
      AND interviewer.role = 'staff'
      AND interviewer.employment_status IN ('active', 'on_leave')
  ) THEN
    RAISE EXCEPTION USING
      ERRCODE = '23514',
      MESSAGE = 'Only active or on-leave Staff can be assigned as interviewers.';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.validate_mock_interview_interviewer() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER mock_interviews_validate_interviewer
  BEFORE INSERT OR UPDATE OF interviewer_id ON public.mock_interviews
  FOR EACH ROW EXECUTE FUNCTION public.validate_mock_interview_interviewer();
CREATE TRIGGER mock_interviews_set_updated_at
  BEFORE UPDATE ON public.mock_interviews
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER mock_interviews_audit
  AFTER INSERT OR UPDATE ON public.mock_interviews
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

CREATE TABLE public.language_training_sessions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  trainer_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  scheduled_at timestamptz NOT NULL,
  duration_minutes smallint CHECK (duration_minutes BETWEEN 1 AND 1440),
  topic text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(topic)) BETWEEN 1 AND 500),
  notes text CHECK (notes IS NULL OR pg_catalog.length(notes) <= 10000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE TABLE public.language_training_participants (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.language_training_sessions (id) ON DELETE RESTRICT,
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE RESTRICT,
  attendance text NOT NULL DEFAULT 'registered'
    CHECK (attendance IN ('registered', 'present', 'absent', 'completed')),
  assessment_score numeric(5, 2) CHECK (assessment_score BETWEEN 0 AND 100),
  progress_note text CHECK (progress_note IS NULL OR pg_catalog.length(progress_note) <= 5000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  UNIQUE (session_id, lead_id)
);
CREATE INDEX language_training_sessions_scheduled_idx
  ON public.language_training_sessions (scheduled_at DESC);
CREATE INDEX language_training_participants_lead_idx
  ON public.language_training_participants (lead_id, session_id);
ALTER TABLE public.language_training_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.language_training_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.language_training_sessions,
  public.language_training_participants FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.language_training_sessions,
  public.language_training_participants TO authenticated;
CREATE POLICY language_training_sessions_select
  ON public.language_training_sessions FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND EXISTS (
        SELECT 1
        FROM public.language_training_participants AS participant
        JOIN public.leads AS lead ON lead.id = participant.lead_id
        WHERE participant.session_id = id
          AND lead.assigned_to = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY language_training_sessions_insert_hr
  ON public.language_training_sessions FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE POLICY language_training_sessions_update_hr
  ON public.language_training_sessions FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE POLICY language_training_participants_select
  ON public.language_training_participants FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      public.has_app_role(ARRAY['staff']::text[])
      AND EXISTS (
        SELECT 1 FROM public.leads AS lead
        WHERE lead.id = lead_id AND lead.assigned_to = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY language_training_participants_insert_hr
  ON public.language_training_participants FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE POLICY language_training_participants_update_hr
  ON public.language_training_participants FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['hr_manager']::text[]))
  WITH CHECK (public.has_app_role(ARRAY['hr_manager']::text[]));
CREATE TRIGGER language_training_sessions_set_updated_at
  BEFORE UPDATE ON public.language_training_sessions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER language_training_sessions_audit
  AFTER INSERT OR UPDATE ON public.language_training_sessions
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();
CREATE TRIGGER language_training_participants_set_updated_at
  BEFORE UPDATE ON public.language_training_participants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER language_training_participants_audit
  AFTER INSERT OR UPDATE ON public.language_training_participants
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

CREATE TABLE public.staff_daily_plan_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  plan_date date NOT NULL DEFAULT ((pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date),
  title text NOT NULL CHECK (pg_catalog.length(pg_catalog.btrim(title)) BETWEEN 1 AND 500),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'completed')),
  task_id uuid REFERENCES public.tasks (id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 1000),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX staff_daily_plan_employee_date_idx
  ON public.staff_daily_plan_items (employee_id, plan_date, sort_order);
ALTER TABLE public.staff_daily_plan_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_daily_plan_items FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_daily_plan_items TO authenticated;
CREATE POLICY staff_daily_plan_select
  ON public.staff_daily_plan_items FOR SELECT TO authenticated
  USING (
    employee_id = (SELECT auth.uid())
    OR (
      public.has_app_role(ARRAY['hr_manager']::text[])
      AND EXISTS (
        SELECT 1 FROM public.profiles AS employee
        WHERE employee.id = employee_id AND employee.role = 'staff'
      )
    )
    OR public.has_app_role(ARRAY['admin']::text[])
  );
CREATE POLICY staff_daily_plan_insert_self
  ON public.staff_daily_plan_items FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND (
      task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks AS task
        WHERE task.id = task_id AND task.assigned_to = (SELECT auth.uid())
      )
    )
    AND (
      lead_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.leads AS lead
        WHERE lead.id = lead_id AND lead.assigned_to = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY staff_daily_plan_update_self
  ON public.staff_daily_plan_items FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['staff']::text[]) AND employee_id = (SELECT auth.uid()))
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND employee_id = (SELECT auth.uid())
    AND (
      task_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.tasks AS task
        WHERE task.id = task_id AND task.assigned_to = (SELECT auth.uid())
      )
    )
    AND (
      lead_id IS NULL
      OR EXISTS (
        SELECT 1 FROM public.leads AS lead
        WHERE lead.id = lead_id AND lead.assigned_to = (SELECT auth.uid())
      )
    )
  );
CREATE POLICY staff_daily_plan_delete_self
  ON public.staff_daily_plan_items FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['staff']::text[]) AND employee_id = (SELECT auth.uid()));
CREATE TRIGGER staff_daily_plan_set_updated_at
  BEFORE UPDATE ON public.staff_daily_plan_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER staff_daily_plan_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.staff_daily_plan_items
  FOR EACH ROW EXECUTE FUNCTION public.write_audit_log();

COMMIT;

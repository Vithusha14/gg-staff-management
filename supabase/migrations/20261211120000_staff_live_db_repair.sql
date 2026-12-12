-- Comprehensive staff live-DB repair (safe to re-run)
-- Fixes: grants, lead profile columns/RPCs, task delete, presence, comms/docs

-- ========== GRANTS (fixes permission denied) ==========
DO $$ BEGIN
  IF to_regclass('public.staff_presence') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_presence TO authenticated';
    EXECUTE 'GRANT ALL ON public.staff_presence TO service_role';
  END IF;
END $$;

DO $$ BEGIN
  IF to_regclass('public.comm_channels') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channels TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channel_members TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_messages TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_mail_accounts TO authenticated';
    EXECUTE 'GRANT ALL ON public.comm_channels TO service_role';
    EXECUTE 'GRANT ALL ON public.comm_channel_members TO service_role';
    EXECUTE 'GRANT ALL ON public.comm_messages TO service_role';
    EXECUTE 'GRANT ALL ON public.comm_mail_accounts TO service_role';
  END IF;
END $$;

DO $$ BEGIN
  IF to_regclass('public.document_checklists') IS NOT NULL THEN
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklists TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklist_items TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_agreements TO authenticated';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_interviews TO authenticated';
    EXECUTE 'GRANT ALL ON public.document_checklists TO service_role';
    EXECUTE 'GRANT ALL ON public.document_checklist_items TO service_role';
    EXECUTE 'GRANT ALL ON public.document_agreements TO service_role';
    EXECUTE 'GRANT ALL ON public.document_interviews TO service_role';
  END IF;
END $$;

-- Core tables often missing explicit grants after restore
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tasks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_followups TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leave_requests TO authenticated;
GRANT SELECT, UPDATE ON public.notifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.attendance TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.staff_daily_attendance TO authenticated;
GRANT SELECT ON public.company_events TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;

GRANT ALL ON public.tasks TO service_role;
GRANT ALL ON public.leads TO service_role;
GRANT ALL ON public.lead_followups TO service_role;
GRANT ALL ON public.leave_requests TO service_role;
GRANT ALL ON public.notifications TO service_role;
GRANT ALL ON public.attendance TO service_role;
GRANT ALL ON public.staff_daily_attendance TO service_role;
GRANT ALL ON public.company_events TO service_role;
GRANT ALL ON public.profiles TO service_role;

-- ========== STAFF PRESENCE (create if missing) ==========
CREATE TABLE IF NOT EXISTS public.staff_presence (
  user_id uuid PRIMARY KEY REFERENCES public.profiles (id) ON DELETE CASCADE,
  work_status text NOT NULL DEFAULT 'available'
    CHECK (work_status IN (
      'available', 'busy', 'in_meeting', 'remote', 'at_vfs',
      'field_visit', 'lunch', 'prayer', 'break', 'checked_out'
    )),
  branch text NOT NULL DEFAULT 'Colombo',
  note text,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);
CREATE INDEX IF NOT EXISTS staff_presence_status_idx ON public.staff_presence (work_status);
ALTER TABLE public.staff_presence ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_presence TO authenticated;
GRANT ALL ON public.staff_presence TO service_role;

DROP POLICY IF EXISTS staff_presence_select ON public.staff_presence;
CREATE POLICY staff_presence_select ON public.staff_presence FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

DROP POLICY IF EXISTS staff_presence_upsert_own ON public.staff_presence;
CREATE POLICY staff_presence_upsert_own ON public.staff_presence FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    user_id = auth.uid()
    OR public.has_app_role(ARRAY['admin']::text[])
  );

-- ========== LEAD PROFILE COLUMNS + RPCs ==========
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS destination text,
  ADD COLUMN IF NOT EXISTS study_level text,
  ADD COLUMN IF NOT EXISTS english_test text,
  ADD COLUMN IF NOT EXISTS university text,
  ADD COLUMN IF NOT EXISTS intake text,
  ADD COLUMN IF NOT EXISTS budget text,
  ADD COLUMN IF NOT EXISTS score smallint,
  ADD COLUMN IF NOT EXISTS next_action text,
  ADD COLUMN IF NOT EXISTS pipeline_stage text,
  ADD COLUMN IF NOT EXISTS is_flagged boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS flag_reason text,
  ADD COLUMN IF NOT EXISTS flagged_by uuid,
  ADD COLUMN IF NOT EXISTS flagged_at timestamptz;

UPDATE public.leads
SET pipeline_stage = COALESCE(NULLIF(pipeline_stage, ''), 'new_enquiry')
WHERE pipeline_stage IS NULL OR pipeline_stage = '';

ALTER TABLE public.leads
  ALTER COLUMN pipeline_stage SET DEFAULT 'new_enquiry';

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_pipeline_stage_check
    CHECK (pipeline_stage IN ('new_enquiry','contacted','applied','offer_received','cas_stage','visa_stage','enrolled'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE public.leads
    ADD CONSTRAINT leads_score_check CHECK (score IS NULL OR (score BETWEEN 0 AND 100));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.staff_update_lead(
  p_lead_id uuid,
  p_phone text,
  p_email text,
  p_destination text,
  p_course text,
  p_study_level text,
  p_english_test text,
  p_source text,
  p_university text,
  p_intake text,
  p_budget text,
  p_score integer,
  p_pipeline_stage text,
  p_next_action text,
  p_notes text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;

  UPDATE public.leads SET
    student_phone = NULLIF(trim(p_phone), ''),
    student_email = NULLIF(lower(trim(p_email)), ''),
    destination = NULLIF(trim(p_destination), ''),
    course_interest = NULLIF(trim(p_course), ''),
    study_level = NULLIF(trim(p_study_level), ''),
    english_test = NULLIF(trim(p_english_test), ''),
    source = NULLIF(trim(p_source), ''),
    university = NULLIF(trim(p_university), ''),
    intake = NULLIF(trim(p_intake), ''),
    budget = NULLIF(trim(p_budget), ''),
    score = CASE WHEN p_score IS NULL THEN NULL ELSE LEAST(GREATEST(p_score, 0), 100) END,
    pipeline_stage = COALESCE(NULLIF(trim(p_pipeline_stage), ''), pipeline_stage, 'new_enquiry'),
    next_action = NULLIF(trim(p_next_action), ''),
    notes = NULLIF(trim(p_notes), ''),
    updated_at = now()
  WHERE id = p_lead_id AND assigned_to = auth.uid()
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'This lead is not assigned to you' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_flag_lead(
  p_lead_id uuid,
  p_reason text,
  p_flag boolean
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
  v_role text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();

  IF p_flag THEN
    UPDATE public.leads SET
      is_flagged = true,
      flag_reason = NULLIF(trim(p_reason), ''),
      flagged_by = auth.uid(),
      flagged_at = now()
    WHERE id = p_lead_id
      AND (assigned_to = auth.uid() OR v_role IN ('admin','hr_manager'))
    RETURNING id INTO v_id;
  ELSE
    IF v_role NOT IN ('admin','hr_manager') THEN
      RAISE EXCEPTION 'Only Admin or HR can clear a flag' USING ERRCODE = '42501';
    END IF;
    UPDATE public.leads SET
      is_flagged = false, flag_reason = NULL, flagged_by = NULL, flagged_at = NULL
    WHERE id = p_lead_id
    RETURNING id INTO v_id;
  END IF;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'Lead not available' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;

-- Staff may release their own assignment via SECURITY DEFINER (bypass assignment trigger)
CREATE OR REPLACE FUNCTION public.staff_release_lead(p_lead_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not signed in' USING ERRCODE = '42501';
  END IF;

  UPDATE public.leads
  SET assigned_to = NULL, updated_at = now()
  WHERE id = p_lead_id AND assigned_to = auth.uid()
  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION 'This lead is not assigned to you' USING ERRCODE = '42501';
  END IF;
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.staff_update_lead(uuid,text,text,text,text,text,text,text,text,text,text,integer,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_update_lead(uuid,text,text,text,text,text,text,text,text,text,text,integer,text,text,text) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_flag_lead(uuid,text,boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_flag_lead(uuid,text,boolean) TO authenticated;
REVOKE ALL ON FUNCTION public.staff_release_lead(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_release_lead(uuid) TO authenticated;

-- ========== TASK DELETE ==========
DROP POLICY IF EXISTS tasks_delete_assigned ON public.tasks;
CREATE POLICY tasks_delete_assigned ON public.tasks
  FOR DELETE TO authenticated
  USING (
    assigned_to = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

CREATE OR REPLACE FUNCTION public.delete_my_task(p_task_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer := 0;
BEGIN
  DELETE FROM public.tasks
  WHERE id = p_task_id
    AND assigned_to = auth.uid();
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_my_task(uuid) TO authenticated;

-- ========== DOCUMENTS: tighten staff to assigned leads ==========
DROP POLICY IF EXISTS document_checklists_access ON public.document_checklists;
CREATE POLICY document_checklists_access ON public.document_checklists FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  );

DROP POLICY IF EXISTS document_items_access ON public.document_checklist_items;
CREATE POLICY document_items_access ON public.document_checklist_items FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.document_checklists c 
      JOIN public.leads l ON l.id = c.lead_id
      WHERE c.id = checklist_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.document_checklists c
      JOIN public.leads l ON l.id = c.lead_id
      WHERE c.id = checklist_id AND l.assigned_to = auth.uid()
    )
  );

DROP POLICY IF EXISTS document_agreements_access ON public.document_agreements;
CREATE POLICY document_agreements_access ON public.document_agreements FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  );

DROP POLICY IF EXISTS document_interviews_access ON public.document_interviews;
CREATE POLICY document_interviews_access ON public.document_interviews FOR ALL TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR advisor_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR advisor_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
    )
  );

NOTIFY pgrst, 'reload schema';

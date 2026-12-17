-- Final position portal completion.
--  1. has_position(): server-side position authorization for RLS (system roles unchanged).
--  2. Replace "any staff" policies on position portal tables with position-scoped policies.
--  3. Engineering workspace upgrade (projects, members, repositories, branch/commit refs,
--     bug fields, attachments bucket, workflow stages, doc types).
--  4. Admissions: application payments ledger, SOP drafts, interview preparation.
--  5. Shared Training module (common to all staff).
--  6. Username immutability guard (only service role may change a login username).
--  7. Audit triggers for the new / sensitive tables.
-- Idempotent: safe to re-run.

-- ---------------------------------------------------------------------------
-- 1. has_position()
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.has_position(_codes text[])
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
      AND p.employment_status IN ('active', 'on_leave')
      AND (p.role = 'admin' OR p.position_code = ANY (_codes))
  );
$function$;

REVOKE ALL ON FUNCTION public.has_position(text[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.has_position(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_position(text[]) TO service_role;

-- ---------------------------------------------------------------------------
-- 3a. Engineering schema upgrade (before policies so new tables are covered)
-- ---------------------------------------------------------------------------
ALTER TABLE public.eng_projects
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS objective text,
  ADD COLUMN IF NOT EXISTS requirements text,
  ADD COLUMN IF NOT EXISTS start_date date,
  ADD COLUMN IF NOT EXISTS expected_end_date date,
  ADD COLUMN IF NOT EXISTS progress_percent smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'planning',
  ADD COLUMN IF NOT EXISTS owner_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

ALTER TABLE public.eng_projects DROP CONSTRAINT IF EXISTS eng_projects_priority_check;
ALTER TABLE public.eng_projects ADD CONSTRAINT eng_projects_priority_check
  CHECK (priority IN ('low', 'normal', 'high', 'urgent'));
ALTER TABLE public.eng_projects DROP CONSTRAINT IF EXISTS eng_projects_progress_check;
ALTER TABLE public.eng_projects ADD CONSTRAINT eng_projects_progress_check
  CHECK (progress_percent BETWEEN 0 AND 100);
ALTER TABLE public.eng_projects DROP CONSTRAINT IF EXISTS eng_projects_stage_check;
ALTER TABLE public.eng_projects ADD CONSTRAINT eng_projects_stage_check
  CHECK (workflow_stage IN (
    'planning', 'development', 'code_review', 'testing', 'staging', 'production', 'maintenance'
  ));

ALTER TABLE public.eng_issues
  ADD COLUMN IF NOT EXISTS severity text,
  ADD COLUMN IF NOT EXISTS steps_to_reproduce text,
  ADD COLUMN IF NOT EXISTS expected_behavior text,
  ADD COLUMN IF NOT EXISTS actual_behavior text,
  ADD COLUMN IF NOT EXISTS environment text,
  ADD COLUMN IF NOT EXISTS branch_name text,
  ADD COLUMN IF NOT EXISTS commit_url text,
  ADD COLUMN IF NOT EXISTS due_date date,
  ADD COLUMN IF NOT EXISTS resolved_at timestamptz,
  ADD COLUMN IF NOT EXISTS workflow_stage text NOT NULL DEFAULT 'backlog';

ALTER TABLE public.eng_issues DROP CONSTRAINT IF EXISTS eng_issues_severity_check;
ALTER TABLE public.eng_issues ADD CONSTRAINT eng_issues_severity_check
  CHECK (severity IS NULL OR severity IN ('low', 'medium', 'high', 'critical'));
ALTER TABLE public.eng_issues DROP CONSTRAINT IF EXISTS eng_issues_stage_check;
ALTER TABLE public.eng_issues ADD CONSTRAINT eng_issues_stage_check
  CHECK (workflow_stage IN (
    'backlog', 'in_development', 'code_review', 'testing', 'staging', 'released'
  ));

ALTER TABLE public.eng_docs
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL;
ALTER TABLE public.eng_docs DROP CONSTRAINT IF EXISTS eng_docs_category_check;
ALTER TABLE public.eng_docs ADD CONSTRAINT eng_docs_category_check
  CHECK (category IN (
    'guide', 'runbook', 'architecture', 'api', 'changelog', 'other',
    'setup', 'database', 'deployment', 'bug_fix', 'release_notes', 'troubleshooting', 'requirements'
  ));

CREATE TABLE IF NOT EXISTS public.eng_project_members (
  project_id uuid NOT NULL REFERENCES public.eng_projects (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  member_role text NOT NULL DEFAULT 'developer',
  added_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, profile_id)
);

CREATE TABLE IF NOT EXISTS public.eng_repositories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL,
  name text NOT NULL,
  provider text NOT NULL DEFAULT 'github'
    CHECK (provider IN ('github', 'gitlab', 'bitbucket', 'azure_devops', 'other')),
  repo_url text NOT NULL,
  default_branch text NOT NULL DEFAULT 'main',
  docs_url text,
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_repo_refs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  repository_id uuid NOT NULL REFERENCES public.eng_repositories (id) ON DELETE CASCADE,
  ref_type text NOT NULL DEFAULT 'branch' CHECK (ref_type IN ('branch', 'commit', 'tag')),
  ref_name text NOT NULL,
  ref_url text,
  issue_id uuid REFERENCES public.eng_issues (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'merged', 'stale', 'closed')),
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_issue_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES public.eng_issues (id) ON DELETE CASCADE,
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL,
  mime_type text,
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  uploaded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS eng_issues_stage_idx ON public.eng_issues (workflow_stage);
CREATE INDEX IF NOT EXISTS eng_issue_attachments_issue_idx ON public.eng_issue_attachments (issue_id);
CREATE INDEX IF NOT EXISTS eng_repo_refs_repo_idx ON public.eng_repo_refs (repository_id);
CREATE INDEX IF NOT EXISTS eng_repositories_project_idx ON public.eng_repositories (project_id);

-- Private bucket for bug screenshots / logs (never public).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'eng-attachments',
  'eng-attachments',
  false,
  10485760,
  ARRAY[
    'image/png', 'image/jpeg', 'image/webp', 'image/gif',
    'application/pdf', 'text/plain', 'application/json', 'text/csv', 'application/zip'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS eng_attachments_storage_select ON storage.objects;
CREATE POLICY eng_attachments_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'eng-attachments' AND public.has_position(ARRAY['software_engineer']));

DROP POLICY IF EXISTS eng_attachments_storage_insert ON storage.objects;
CREATE POLICY eng_attachments_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'eng-attachments' AND public.has_position(ARRAY['software_engineer']));

DROP POLICY IF EXISTS eng_attachments_storage_delete ON storage.objects;
CREATE POLICY eng_attachments_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'eng-attachments' AND public.has_position(ARRAY['software_engineer']));

-- ---------------------------------------------------------------------------
-- 4. Admissions additions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.application_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid REFERENCES public.student_applications (id) ON DELETE CASCADE,
  student_name text NOT NULL,
  payment_type text NOT NULL DEFAULT 'application_fee'
    CHECK (payment_type IN (
      'application_fee', 'tuition_deposit', 'tuition_balance', 'visa_fee',
      'accommodation', 'service_fee', 'other'
    )),
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'LKR',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'received', 'overdue', 'refunded')),
  due_date date,
  paid_at timestamptz,
  reference text,
  notes text,
  recorded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sop_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.student_applications (id) ON DELETE SET NULL,
  target_university text,
  course_name text,
  sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'in_review', 'approved', 'sent')),
  reviewer_notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.interview_preps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_name text NOT NULL,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.student_applications (id) ON DELETE SET NULL,
  university_name text,
  interview_at timestamptz,
  platform text,
  checklist jsonb NOT NULL DEFAULT '{}'::jsonb,
  mock_done boolean NOT NULL DEFAULT false,
  outcome text NOT NULL DEFAULT 'pending'
    CHECK (outcome IN ('pending', 'passed', 'failed', 'rescheduled', 'not_required')),
  notes text,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS application_payments_app_idx ON public.application_payments (application_id);
CREATE INDEX IF NOT EXISTS application_payments_status_idx ON public.application_payments (status);
CREATE INDEX IF NOT EXISTS sop_drafts_status_idx ON public.sop_drafts (status);
CREATE INDEX IF NOT EXISTS interview_preps_at_idx ON public.interview_preps (interview_at);

-- ---------------------------------------------------------------------------
-- 5. Shared Training module
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.training_modules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  category text NOT NULL DEFAULT 'onboarding'
    CHECK (category IN ('onboarding', 'compliance', 'product', 'skills', 'safety', 'other')),
  content_url text,
  duration_minutes integer CHECK (duration_minutes IS NULL OR duration_minutes > 0),
  is_mandatory boolean NOT NULL DEFAULT false,
  -- Empty array = every employee; otherwise only the listed position codes.
  audience_positions text[] NOT NULL DEFAULT ARRAY[]::text[],
  due_date date,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.training_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id uuid NOT NULL REFERENCES public.training_modules (id) ON DELETE CASCADE,
  profile_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'not_started'
    CHECK (status IN ('not_started', 'in_progress', 'completed')),
  completed_at timestamptz,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (module_id, profile_id)
);

CREATE INDEX IF NOT EXISTS training_progress_profile_idx ON public.training_progress (profile_id);

-- ---------------------------------------------------------------------------
-- updated_at triggers (set_updated_at() already exists)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'eng_repositories', 'application_payments', 'sop_drafts', 'interview_preps',
    'training_modules', 'training_progress'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS z_%s_set_updated_at ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER z_%s_set_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at()',
      t, t
    );
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 2. Position-scoped RLS for portal tables
--    Columns: table, select positions, write (insert/update) positions, delete positions.
--    Admin always passes through has_position().
-- ---------------------------------------------------------------------------
ALTER TABLE public.eng_project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_repositories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_repo_refs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_issue_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sop_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interview_preps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.training_progress ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  cfg record;
  suffix text;
BEGIN
  FOR cfg IN
    SELECT * FROM (VALUES
      ('eng_projects',            ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_issues',              ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_pull_requests',       ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_deployments',         ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_releases',            ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_docs',                ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_health_checks',       ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_project_members',     ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_repositories',        ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_repo_refs',           ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('eng_issue_attachments',   ARRAY['software_engineer'], ARRAY['software_engineer'], ARRAY['software_engineer']),
      ('bd_partners',             ARRAY['head_bd_visa','bd_executive','coo'], ARRAY['head_bd_visa','bd_executive'], ARRAY['head_bd_visa']),
      ('bd_partner_communications', ARRAY['head_bd_visa','bd_executive','coo'], ARRAY['head_bd_visa','bd_executive'], ARRAY['head_bd_visa']),
      ('bd_cp_status',            ARRAY['head_bd_visa','bd_executive','coo'], ARRAY['head_bd_visa','bd_executive'], ARRAY['head_bd_visa']),
      ('visa_cases',              ARRAY['head_bd_visa','bd_executive','coo','head_admissions_hr','admissions_executive'], ARRAY['head_bd_visa','bd_executive'], ARRAY['head_bd_visa']),
      ('marketing_content',       ARRAY['marketing_social_lead','jr_counsellor_tiktok','coo'], ARRAY['marketing_social_lead','jr_counsellor_tiktok','coo'], ARRAY['marketing_social_lead','coo']),
      ('marketing_campaigns',     ARRAY['marketing_social_lead','coo'], ARRAY['marketing_social_lead','coo'], ARRAY['marketing_social_lead','coo']),
      ('office_visitors',         ARRAY['front_desk','comms_coordinator','coo','head_admissions_hr'], ARRAY['front_desk','comms_coordinator','coo'], ARRAY['coo','head_admissions_hr']),
      ('office_appointments',     ARRAY['front_desk','comms_coordinator','coo','head_admissions_hr','student_counsellor','jr_counsellor_tiktok','admissions_executive'], ARRAY['front_desk','comms_coordinator','head_admissions_hr','student_counsellor','jr_counsellor_tiktok'], ARRAY['front_desk','comms_coordinator','head_admissions_hr']),
      ('partner_meetings',        ARRAY['head_bd_visa','bd_executive','coo','head_admissions_hr'], ARRAY['head_bd_visa','bd_executive'], ARRAY['head_bd_visa']),
      ('application_payments',    ARRAY['admissions_executive','head_admissions_hr','coo'], ARRAY['admissions_executive','head_admissions_hr','coo'], ARRAY['head_admissions_hr','coo']),
      ('sop_drafts',              ARRAY['admissions_executive','head_admissions_hr','student_counsellor','jr_counsellor_tiktok'], ARRAY['admissions_executive','head_admissions_hr','student_counsellor','jr_counsellor_tiktok'], ARRAY['admissions_executive','head_admissions_hr'])
    ) AS v(tbl, sel, wr, del)
  LOOP
    FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete', 'write']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', cfg.tbl || '_' || suffix, cfg.tbl);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_position(%L::text[]))',
      cfg.tbl || '_select', cfg.tbl, cfg.sel
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_position(%L::text[]))',
      cfg.tbl || '_insert', cfg.tbl, cfg.wr
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_position(%L::text[])) WITH CHECK (public.has_position(%L::text[]))',
      cfg.tbl || '_update', cfg.tbl, cfg.wr, cfg.wr
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_position(%L::text[]))',
      cfg.tbl || '_delete', cfg.tbl, cfg.del
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', cfg.tbl);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', cfg.tbl);
  END LOOP;
END $$;

-- BD daily logs & expenses: BD Executives see/edit only their own rows; Head BD & Visa / COO see all.
DO $$
DECLARE
  t text;
  suffix text;
BEGIN
  FOREACH t IN ARRAY ARRAY['bd_daily_logs', 'bd_expenses']
  LOOP
    FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete', 'write']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_' || suffix, t);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_position(ARRAY[''head_bd_visa'',''coo'']) OR (public.has_position(ARRAY[''bd_executive'']) AND author_id = (SELECT auth.uid())))',
      t || '_select', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_position(ARRAY[''head_bd_visa'',''bd_executive'',''coo'']) AND author_id = (SELECT auth.uid()))',
      t || '_insert', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', t);
  END LOOP;
END $$;

-- bd_daily_logs: head can update any; executive their own.
CREATE POLICY bd_daily_logs_update ON public.bd_daily_logs FOR UPDATE TO authenticated
  USING (
    public.has_position(ARRAY['head_bd_visa'])
    OR (public.has_position(ARRAY['bd_executive']) AND author_id = (SELECT auth.uid()))
  )
  WITH CHECK (
    public.has_position(ARRAY['head_bd_visa'])
    OR (public.has_position(ARRAY['bd_executive']) AND author_id = (SELECT auth.uid()))
  );
CREATE POLICY bd_daily_logs_delete ON public.bd_daily_logs FOR DELETE TO authenticated
  USING (public.has_position(ARRAY['head_bd_visa']));

-- bd_expenses: executives may edit only their own PENDING claims; Head BD & Visa / COO review (approve/reject/paid).
CREATE POLICY bd_expenses_update ON public.bd_expenses FOR UPDATE TO authenticated
  USING (
    public.has_position(ARRAY['head_bd_visa', 'coo'])
    OR (
      public.has_position(ARRAY['bd_executive'])
      AND author_id = (SELECT auth.uid())
      AND status = 'pending'
    )
  )
  WITH CHECK (
    public.has_position(ARRAY['head_bd_visa', 'coo'])
    OR (
      public.has_position(ARRAY['bd_executive'])
      AND author_id = (SELECT auth.uid())
      AND status = 'pending'
    )
  );
CREATE POLICY bd_expenses_delete ON public.bd_expenses FOR DELETE TO authenticated
  USING (public.has_position(ARRAY['head_bd_visa']));

-- Document registry: Communications Coordinator cannot read strictly confidential entries.
DO $$
DECLARE
  suffix text;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete', 'write']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.company_document_registry', 'company_document_registry_' || suffix);
  END LOOP;
END $$;

CREATE POLICY company_document_registry_select ON public.company_document_registry
  FOR SELECT TO authenticated
  USING (
    public.has_position(ARRAY['head_admissions_hr', 'coo'])
    OR (
      public.has_position(ARRAY['comms_coordinator'])
      AND confidentiality <> 'strictly_confidential'
    )
  );
CREATE POLICY company_document_registry_insert ON public.company_document_registry
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_position(ARRAY['head_admissions_hr', 'coo'])
    OR (
      public.has_position(ARRAY['comms_coordinator'])
      AND confidentiality <> 'strictly_confidential'
    )
  );
CREATE POLICY company_document_registry_update ON public.company_document_registry
  FOR UPDATE TO authenticated
  USING (
    public.has_position(ARRAY['head_admissions_hr', 'coo'])
    OR (
      public.has_position(ARRAY['comms_coordinator'])
      AND confidentiality <> 'strictly_confidential'
    )
  )
  WITH CHECK (
    public.has_position(ARRAY['head_admissions_hr', 'coo'])
    OR (
      public.has_position(ARRAY['comms_coordinator'])
      AND confidentiality <> 'strictly_confidential'
    )
  );
CREATE POLICY company_document_registry_delete ON public.company_document_registry
  FOR DELETE TO authenticated
  USING (public.has_position(ARRAY['head_admissions_hr', 'coo']));

-- Interview preparation: counsellors only see rows they created; admissions leadership sees all.
DO $$
DECLARE
  suffix text;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.interview_preps', 'interview_preps_' || suffix);
  END LOOP;
END $$;

CREATE POLICY interview_preps_select ON public.interview_preps FOR SELECT TO authenticated
  USING (
    public.has_position(ARRAY['head_admissions_hr', 'admissions_executive', 'coo'])
    OR (
      public.has_position(ARRAY['student_counsellor', 'jr_counsellor_tiktok'])
      AND created_by = (SELECT auth.uid())
    )
  );
CREATE POLICY interview_preps_insert ON public.interview_preps FOR INSERT TO authenticated
  WITH CHECK (
    public.has_position(ARRAY['head_admissions_hr', 'admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok'])
    AND created_by = (SELECT auth.uid())
  );
CREATE POLICY interview_preps_update ON public.interview_preps FOR UPDATE TO authenticated
  USING (
    public.has_position(ARRAY['head_admissions_hr', 'admissions_executive'])
    OR (
      public.has_position(ARRAY['student_counsellor', 'jr_counsellor_tiktok'])
      AND created_by = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.has_position(ARRAY['head_admissions_hr', 'admissions_executive'])
    OR (
      public.has_position(ARRAY['student_counsellor', 'jr_counsellor_tiktok'])
      AND created_by = (SELECT auth.uid())
    )
  );
CREATE POLICY interview_preps_delete ON public.interview_preps FOR DELETE TO authenticated
  USING (
    public.has_position(ARRAY['head_admissions_hr'])
    OR created_by = (SELECT auth.uid())
  );
GRANT SELECT, INSERT, UPDATE, DELETE ON public.interview_preps TO authenticated;
GRANT ALL ON public.interview_preps TO service_role;

-- student_applications / master data: reads stay broad (counsellors, students own rows); writes are position-scoped.
DO $$
DECLARE
  t text;
  suffix text;
BEGIN
  FOREACH t IN ARRAY ARRAY['universities', 'university_aliases', 'application_portals', 'courses']
  LOOP
    FOREACH suffix IN ARRAY ARRAY['write', 'insert', 'update', 'delete']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_' || suffix, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_position(ARRAY[''head_admissions_hr'',''coo'']))',
      t || '_insert', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_position(ARRAY[''head_admissions_hr'',''coo''])) WITH CHECK (public.has_position(ARRAY[''head_admissions_hr'',''coo'']))',
      t || '_update', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_position(ARRAY[''head_admissions_hr'',''coo'']))',
      t || '_delete', t
    );
  END LOOP;
END $$;

DROP POLICY IF EXISTS student_applications_write ON public.student_applications;
DROP POLICY IF EXISTS student_applications_insert ON public.student_applications;
DROP POLICY IF EXISTS student_applications_update ON public.student_applications;
DROP POLICY IF EXISTS student_applications_delete ON public.student_applications;
CREATE POLICY student_applications_insert ON public.student_applications
  FOR INSERT TO authenticated
  WITH CHECK (public.has_position(ARRAY['admissions_executive', 'head_admissions_hr', 'coo']));
CREATE POLICY student_applications_update ON public.student_applications
  FOR UPDATE TO authenticated
  USING (public.has_position(ARRAY['admissions_executive', 'head_admissions_hr', 'coo']))
  WITH CHECK (public.has_position(ARRAY['admissions_executive', 'head_admissions_hr', 'coo']));
CREATE POLICY student_applications_delete ON public.student_applications
  FOR DELETE TO authenticated
  USING (public.has_position(ARRAY['head_admissions_hr']));

-- Finance: visible to COO (read) and Admin only. Writes stay Admin-only.
DO $$
DECLARE
  t text;
  suffix text;
BEGIN
  FOREACH t IN ARRAY ARRAY['commission_entries', 'finance_revenue_entries']
  LOOP
    FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete', 'write']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_' || suffix, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_position(ARRAY[''coo'']))',
      t || '_select', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_app_role(ARRAY[''admin'']))',
      t || '_insert', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_app_role(ARRAY[''admin''])) WITH CHECK (public.has_app_role(ARRAY[''admin'']))',
      t || '_update', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_app_role(ARRAY[''admin'']))',
      t || '_delete', t
    );
  END LOOP;
END $$;

-- CEO approvals: admin reviews; leadership positions submit and read their own requests.
DROP POLICY IF EXISTS ceo_approval_requests_select ON public.ceo_approval_requests;
DROP POLICY IF EXISTS ceo_approval_requests_write ON public.ceo_approval_requests;
DROP POLICY IF EXISTS ceo_approval_requests_insert ON public.ceo_approval_requests;
DROP POLICY IF EXISTS ceo_approval_requests_update ON public.ceo_approval_requests;
DROP POLICY IF EXISTS ceo_approval_requests_delete ON public.ceo_approval_requests;
CREATE POLICY ceo_approval_requests_select ON public.ceo_approval_requests
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin'])
    OR requested_by = (SELECT auth.uid())
  );
CREATE POLICY ceo_approval_requests_insert ON public.ceo_approval_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin'])
    OR (
      public.has_position(ARRAY['coo', 'head_bd_visa', 'head_admissions_hr'])
      AND requested_by = (SELECT auth.uid())
      AND status = 'pending'
    )
  );
CREATE POLICY ceo_approval_requests_update ON public.ceo_approval_requests
  FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin']))
  WITH CHECK (public.has_app_role(ARRAY['admin']));
CREATE POLICY ceo_approval_requests_delete ON public.ceo_approval_requests
  FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin']));

-- Training: everyone active reads modules; HR / Admin manage; each person owns their progress.
DO $$
DECLARE
  suffix text;
BEGIN
  FOREACH suffix IN ARRAY ARRAY['select', 'insert', 'update', 'delete']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.training_modules', 'training_modules_' || suffix);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.training_progress', 'training_progress_' || suffix);
  END LOOP;
END $$;

CREATE POLICY training_modules_select ON public.training_modules FOR SELECT TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']));
CREATE POLICY training_modules_insert ON public.training_modules FOR INSERT TO authenticated
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']));
CREATE POLICY training_modules_update ON public.training_modules FOR UPDATE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']))
  WITH CHECK (public.has_app_role(ARRAY['admin', 'hr_manager']));
CREATE POLICY training_modules_delete ON public.training_modules FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']));

CREATE POLICY training_progress_select ON public.training_progress FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager'])
    OR profile_id = (SELECT auth.uid())
  );
CREATE POLICY training_progress_insert ON public.training_progress FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff'])
    AND profile_id = (SELECT auth.uid())
  );
CREATE POLICY training_progress_update ON public.training_progress FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager'])
    OR profile_id = (SELECT auth.uid())
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager'])
    OR profile_id = (SELECT auth.uid())
  );
CREATE POLICY training_progress_delete ON public.training_progress FOR DELETE TO authenticated
  USING (public.has_app_role(ARRAY['admin', 'hr_manager']));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.training_modules TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.training_progress TO authenticated;
GRANT ALL ON public.training_modules TO service_role;
GRANT ALL ON public.training_progress TO service_role;

-- ---------------------------------------------------------------------------
-- 5b. Permission matrix: common.training for every position
-- ---------------------------------------------------------------------------
INSERT INTO public.position_permissions
  (position_code, module_key, can_view, can_create, can_edit, can_delete, can_approve, can_export, can_manage)
SELECT p.code, 'common.training', true,
  p.default_system_role IN ('admin', 'hr_manager'),
  p.default_system_role IN ('admin', 'hr_manager'),
  p.default_system_role = 'admin',
  p.default_system_role IN ('admin', 'hr_manager'),
  p.default_system_role IN ('admin', 'hr_manager'),
  p.default_system_role = 'admin'
FROM public.company_positions p
ON CONFLICT (position_code, module_key) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 6. Username immutability: only the service role / trusted DB operator may change a login username.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_profile_username_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.username IS DISTINCT FROM OLD.username
     AND OLD.username IS NOT NULL
     AND COALESCE((SELECT auth.role()), '') <> 'service_role'
     AND SESSION_USER NOT IN ('postgres', 'supabase_admin')
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Login usernames can only be changed by a trusted server process.';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_profile_username_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS a_profiles_guard_username ON public.profiles;
CREATE TRIGGER a_profiles_guard_username
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_username_change();

-- ---------------------------------------------------------------------------
-- 7. Audit triggers (write_audit_log() already exists)
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'student_applications', 'application_payments', 'sop_drafts',
    'commission_entries', 'finance_revenue_entries', 'ceo_approval_requests',
    'eng_projects', 'eng_issues', 'bd_expenses', 'visa_cases', 'training_modules'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS audit_%s ON public.%I', t, t);
    EXECUTE format(
      'CREATE TRIGGER audit_%s AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.write_audit_log()',
      t, t
    );
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

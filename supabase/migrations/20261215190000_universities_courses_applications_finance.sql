-- Phase 5: Universities, courses, application portals, student applications, finance/commission.
-- Course Finder CSV remains as fallback; DB is the master when populated.

CREATE TABLE IF NOT EXISTS public.universities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  short_code text,
  country text,
  city text,
  campuses text,
  institution_type text,
  ranking text,
  website text,
  logo_url text,
  direct_partner boolean NOT NULL DEFAULT false,
  partner_contact text,
  ielts_waiver_policy text,
  moi_acceptance text,
  english_test_requirements text,
  available_intakes text,
  application_deadlines text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'closed')),
  -- Management-only commission fields
  commission_rate numeric(8, 4),
  commission_terms text,
  payment_terms text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS universities_name_unique_ci
  ON public.universities (lower(name));

CREATE TABLE IF NOT EXISTS public.university_aliases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities (id) ON DELETE CASCADE,
  alias text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (university_id, alias)
);

CREATE UNIQUE INDEX IF NOT EXISTS university_aliases_alias_ci
  ON public.university_aliases (lower(alias));

CREATE TABLE IF NOT EXISTS public.application_portals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  portal_code text NOT NULL UNIQUE,
  full_name text NOT NULL,
  login_url text,
  contact text,
  commission_share numeric(8, 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid NOT NULL REFERENCES public.universities (id) ON DELETE CASCADE,
  programme_key text,
  course_name text NOT NULL,
  level text NOT NULL DEFAULT 'UG'
    CHECK (level IN (
      'Foundation', 'Year1', 'Year2', 'Top-up', 'UG', 'PG', 'MBA', 'Masters', 'PhD', 'Other'
    )),
  subject_area text,
  duration text,
  study_mode text,
  campus text,
  intakes text,
  tuition_fee numeric(12, 2),
  currency text NOT NULL DEFAULT 'GBP',
  deposit numeric(12, 2),
  scholarship text,
  academic_entry_requirements text,
  english_requirements text,
  work_experience_requirements text,
  gap_year_requirements text,
  intake_status text NOT NULL DEFAULT 'open'
    CHECK (intake_status IN ('open', 'closed')),
  application_portal_id uuid REFERENCES public.application_portals (id) ON DELETE SET NULL,
  website text,
  ranking text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS courses_university_idx ON public.courses (university_id);
CREATE INDEX IF NOT EXISTS courses_name_idx ON public.courses (lower(course_name));

-- Full application status workflow (multi-application per student/lead)
CREATE TABLE IF NOT EXISTS public.student_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_number text NOT NULL UNIQUE,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  student_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  student_name text NOT NULL,
  university_id uuid REFERENCES public.universities (id) ON DELETE SET NULL,
  course_id uuid REFERENCES public.courses (id) ON DELETE SET NULL,
  portal_id uuid REFERENCES public.application_portals (id) ON DELETE SET NULL,
  university_name text,
  course_name text,
  intake text,
  submission_date date,
  assigned_executive uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  application_status text NOT NULL DEFAULT 'draft'
    CHECK (application_status IN (
      'draft',
      'application_sent',
      'pending_docs',
      'conditional_offer',
      'unconditional_offer',
      'deposit_paid',
      'cas_issued',
      'visa_applied',
      'visa_granted',
      'visa_refused',
      'enrolled',
      'rejected',
      'not_meeting_entry',
      'not_eligible_ielts_waiver',
      'programme_closed',
      'withdrawn',
      'deferred'
    )),
  offer_type text,
  notes text,
  fee_paid boolean NOT NULL DEFAULT false,
  deposit_paid boolean NOT NULL DEFAULT false,
  cas_issued boolean NOT NULL DEFAULT false,
  visa_status text,
  document_checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_applications_status_idx
  ON public.student_applications (application_status);
CREATE INDEX IF NOT EXISTS student_applications_lead_idx
  ON public.student_applications (lead_id);

CREATE TABLE IF NOT EXISTS public.commission_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid REFERENCES public.student_applications (id) ON DELETE SET NULL,
  university_id uuid REFERENCES public.universities (id) ON DELETE SET NULL,
  portal_id uuid REFERENCES public.application_portals (id) ON DELETE SET NULL,
  student_name text,
  expected_amount numeric(12, 2) NOT NULL DEFAULT 0,
  received_amount numeric(12, 2) NOT NULL DEFAULT 0,
  currency text NOT NULL DEFAULT 'LKR',
  status text NOT NULL DEFAULT 'expected'
    CHECK (status IN ('expected', 'invoiced', 'received', 'disputed', 'written_off')),
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.finance_revenue_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_date date NOT NULL DEFAULT ((timezone('Asia/Colombo', now()))::date),
  category text NOT NULL DEFAULT 'other',
  description text,
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'LKR',
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ceo_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type text NOT NULL
    CHECK (request_type IN ('discount', 'refund', 'expense', 'other')),
  title text NOT NULL,
  amount numeric(12, 2),
  currency text NOT NULL DEFAULT 'LKR',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  notes text,
  requested_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.partner_meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university_id uuid REFERENCES public.universities (id) ON DELETE SET NULL,
  partner_name text NOT NULL,
  meeting_at timestamptz NOT NULL,
  topic text,
  outcome text,
  next_action text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- RLS
ALTER TABLE public.universities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.university_aliases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.application_portals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.finance_revenue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ceo_approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_meetings ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'universities', 'university_aliases', 'application_portals', 'courses',
    'student_applications', 'partner_meetings'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'', ''student'']))',
      t || '_select', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_write', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff''])) WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'']))',
      t || '_write', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;

  -- Finance / commission: Management can read; Admin/HR write (app keeps commission edit Admin-only)
  FOREACH t IN ARRAY ARRAY[
    'commission_entries', 'finance_revenue_entries'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_write', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update', t);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'']))',
      t || '_select', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))',
      t || '_insert', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager''])) WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))',
      t || '_update', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))',
      t || '_delete', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;

  EXECUTE 'DROP POLICY IF EXISTS ceo_approval_requests_select ON public.ceo_approval_requests';
  EXECUTE 'CREATE POLICY ceo_approval_requests_select ON public.ceo_approval_requests FOR SELECT TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))';
  EXECUTE 'DROP POLICY IF EXISTS ceo_approval_requests_write ON public.ceo_approval_requests';
  EXECUTE 'CREATE POLICY ceo_approval_requests_write ON public.ceo_approval_requests FOR ALL TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager''])) WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))';
  EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceo_approval_requests TO authenticated';
END $$;

-- Students: only own applications
DROP POLICY IF EXISTS student_applications_student_select ON public.student_applications;
CREATE POLICY student_applications_student_select
  ON public.student_applications FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff'])
    OR student_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = student_applications.lead_id
        AND l.student_user_id = auth.uid()
    )
  );

INSERT INTO public.application_portals (portal_code, full_name, login_url)
VALUES
  ('DIRECT', 'Direct to university', NULL),
  ('UCAS', 'UCAS', 'https://www.ucas.com'),
  ('APPLYBOARD', 'ApplyBoard', 'https://www.applyboard.com'),
  ('GEEBEE', 'GeeBee Education', NULL),
  ('EDWISE', 'Edwise', NULL),
  ('OTHER', 'Other portal', NULL)
ON CONFLICT (portal_code) DO NOTHING;

-- BD & Visa portal foundations (Phase 2). System roles unchanged.

CREATE TABLE IF NOT EXISTS public.bd_partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  partner_type text NOT NULL DEFAULT 'agent'
    CHECK (partner_type IN ('agent', 'university', 'sub_agent', 'other')),
  country text,
  city text,
  contact_name text,
  contact_email text,
  contact_phone text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'paused', 'closed')),
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bd_partner_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid NOT NULL REFERENCES public.bd_partners (id) ON DELETE CASCADE,
  author_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  topic text NOT NULL,
  outcome text,
  action_item text,
  next_followup_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.visa_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  student_name text NOT NULL,
  country text,
  cas_visa_stage text NOT NULL DEFAULT 'cas_pending'
    CHECK (cas_visa_stage IN (
      'cas_pending', 'cas_issued', 'visa_applied', 'visa_granted',
      'visa_refused', 'withdrawn', 'enrolled'
    )),
  remarks text,
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bd_daily_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  log_date date NOT NULL DEFAULT ((timezone('Asia/Colombo', now()))::date),
  activity_summary text NOT NULL,
  partners_contacted integer NOT NULL DEFAULT 0,
  leads_generated integer NOT NULL DEFAULT 0,
  field_visits integer NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (author_id, log_date)
);

CREATE TABLE IF NOT EXISTS public.bd_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  expense_date date NOT NULL DEFAULT ((timezone('Asia/Colombo', now()))::date),
  category text NOT NULL DEFAULT 'other',
  amount numeric(12, 2) NOT NULL CHECK (amount >= 0),
  currency text NOT NULL DEFAULT 'LKR',
  description text,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'paid')),
  commission_related boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bd_cp_status (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id uuid REFERENCES public.bd_partners (id) ON DELETE SET NULL,
  student_name text,
  cp_status text NOT NULL DEFAULT 'open',
  remarks text,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.bd_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bd_partner_communications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visa_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bd_daily_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bd_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bd_cp_status ENABLE ROW LEVEL SECURITY;

-- Management + staff can work BD tables; admin full access.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'bd_partners',
    'bd_partner_communications',
    'visa_cases',
    'bd_daily_logs',
    'bd_expenses',
    'bd_cp_status'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'']))',
      t || '_select', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_insert', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'']))',
      t || '_insert', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_update', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff''])) WITH CHECK (public.has_app_role(ARRAY[''admin'', ''hr_manager'', ''staff'']))',
      t || '_update', t
    );
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', t || '_delete', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''hr_manager'']))',
      t || '_delete', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS visa_cases_stage_idx ON public.visa_cases (cas_visa_stage);
CREATE INDEX IF NOT EXISTS bd_partners_status_idx ON public.bd_partners (status);
CREATE INDEX IF NOT EXISTS bd_logs_date_idx ON public.bd_daily_logs (log_date DESC);

-- Phase 3 operational portals: marketing, visitors, appointments, document registry.

CREATE TABLE IF NOT EXISTS public.marketing_content (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  format text NOT NULL DEFAULT 'post'
    CHECK (format IN ('post', 'video', 'reel', 'graphic', 'story', 'other')),
  platform text NOT NULL DEFAULT 'instagram'
    CHECK (platform IN ('instagram', 'tiktok', 'facebook', 'linkedin', 'whatsapp', 'youtube', 'other')),
  status text NOT NULL DEFAULT 'idea'
    CHECK (status IN ('idea', 'in_production', 'review', 'scheduled', 'published', 'archived')),
  link text,
  performance_notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  action_summary text,
  spend numeric(12, 2) NOT NULL DEFAULT 0 CHECK (spend >= 0),
  currency text NOT NULL DEFAULT 'LKR',
  result_summary text,
  leads_count integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('planned', 'active', 'paused', 'completed')),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.office_visitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_name text NOT NULL,
  category text NOT NULL DEFAULT 'student'
    CHECK (category IN ('student', 'parent', 'partner', 'vendor', 'other')),
  purpose text,
  phone text,
  time_in timestamptz NOT NULL DEFAULT now(),
  time_out timestamptz,
  hosted_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  lead_id uuid REFERENCES public.leads (id) ON DELETE SET NULL,
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.office_appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_name text NOT NULL,
  category text NOT NULL DEFAULT 'student'
    CHECK (category IN ('student', 'parent', 'partner', 'vendor', 'other')),
  scheduled_at timestamptz NOT NULL,
  duration_minutes integer NOT NULL DEFAULT 30,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'checked_in', 'completed', 'cancelled', 'no_show')),
  assigned_to uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  notes text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.company_document_registry (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  confidentiality text NOT NULL DEFAULT 'restricted'
    CHECK (confidentiality IN ('public', 'restricted', 'strictly_confidential')),
  description text,
  owner_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  access_count integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_content ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.office_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_document_registry ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'marketing_content',
    'marketing_campaigns',
    'office_visitors',
    'office_appointments',
    'company_document_registry'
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

CREATE INDEX IF NOT EXISTS marketing_content_status_idx ON public.marketing_content (status);
CREATE INDEX IF NOT EXISTS office_visitors_time_in_idx ON public.office_visitors (time_in DESC);
CREATE INDEX IF NOT EXISTS office_appointments_scheduled_idx ON public.office_appointments (scheduled_at);

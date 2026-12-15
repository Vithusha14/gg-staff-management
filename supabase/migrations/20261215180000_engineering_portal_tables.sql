-- Phase 4: Software Engineer portal. No secrets/credentials stored.

CREATE TABLE IF NOT EXISTS public.eng_projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('planned', 'active', 'paused', 'completed', 'archived')),
  github_repo_url text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL,
  title text NOT NULL,
  issue_type text NOT NULL DEFAULT 'task'
    CHECK (issue_type IN ('bug', 'feature', 'task', 'chore', 'incident')),
  priority text NOT NULL DEFAULT 'normal'
    CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'in_review', 'blocked', 'done', 'cancelled')),
  description text,
  github_issue_url text,
  assignee_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_pull_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL,
  title text NOT NULL,
  pr_url text,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('draft', 'open', 'in_review', 'approved', 'merged', 'closed')),
  review_notes text,
  author_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_deployments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL,
  environment text NOT NULL DEFAULT 'production'
    CHECK (environment IN ('development', 'staging', 'production')),
  version_label text,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'in_progress', 'success', 'failed', 'rolled_back')),
  notes text,
  deployed_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  deployed_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid REFERENCES public.eng_projects (id) ON DELETE SET NULL,
  version text NOT NULL,
  changelog text,
  released_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_docs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  category text NOT NULL DEFAULT 'guide'
    CHECK (category IN ('guide', 'runbook', 'architecture', 'api', 'changelog', 'other')),
  body text NOT NULL DEFAULT '',
  link text,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.eng_health_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_name text NOT NULL,
  status text NOT NULL DEFAULT 'healthy'
    CHECK (status IN ('healthy', 'degraded', 'down', 'unknown')),
  notes text,
  checked_at timestamptz NOT NULL DEFAULT now(),
  checked_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL
);

ALTER TABLE public.eng_projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_pull_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_deployments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_docs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.eng_health_checks ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'eng_projects',
    'eng_issues',
    'eng_pull_requests',
    'eng_deployments',
    'eng_releases',
    'eng_docs',
    'eng_health_checks'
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
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated USING (public.has_app_role(ARRAY[''admin'', ''staff'']))',
      t || '_delete', t
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS eng_issues_status_idx ON public.eng_issues (status);
CREATE INDEX IF NOT EXISTS eng_deployments_env_idx ON public.eng_deployments (environment, deployed_at DESC);
CREATE INDEX IF NOT EXISTS eng_health_checked_idx ON public.eng_health_checks (checked_at DESC);

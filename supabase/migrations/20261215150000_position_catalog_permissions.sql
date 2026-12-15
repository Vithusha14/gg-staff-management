-- Position catalog + permission matrix (system roles unchanged).
-- Founder & CEO continues on Admin portal; positions drive nav/modules for others.

CREATE TABLE IF NOT EXISTS public.company_positions (
  code text PRIMARY KEY,
  name text NOT NULL,
  department text NOT NULL,
  reports_to_code text REFERENCES public.company_positions (code) ON DELETE SET NULL,
  default_system_role text NOT NULL
    CHECK (default_system_role IN ('admin', 'hr_manager', 'staff')),
  description text,
  sort_order integer NOT NULL DEFAULT 100,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.company_positions
  (code, name, department, reports_to_code, default_system_role, description, sort_order)
VALUES
  ('founder_ceo', 'Founder & CEO', 'Executive', NULL, 'admin',
   'Uses existing Admin Portal with full Super Admin access.', 1),
  ('coo', 'Chief Operating Officer (COO)', 'Executive', 'founder_ceo', 'hr_manager',
   'Day-to-day operations, staff and marketing oversight.', 2),
  ('head_bd_visa', 'Head of BD & Visa', 'BD & Visa', 'founder_ceo', 'hr_manager',
   'Business development, partners, visa processing.', 3),
  ('head_admissions_hr', 'Head of Admissions / HR', 'Admissions / Admin-HR', 'founder_ceo', 'hr_manager',
   'Admissions oversight and HR management.', 4),
  ('admissions_executive', 'Admissions Executive / Senior Admin Executive', 'Admissions', 'head_admissions_hr', 'staff',
   'University applications, offers and document tracking.', 5),
  ('student_counsellor', 'Student Counsellor', 'Admissions', 'head_admissions_hr', 'staff',
   'Student counselling, shortlisting and follow-ups.', 6),
  ('jr_counsellor_tiktok', 'Jr. Counsellor & TikTok Specialist', 'Admissions & Marketing', 'head_admissions_hr', 'staff',
   'Junior counselling plus short-form content.', 7),
  ('bd_executive', 'BD Executive', 'BD & Visa', 'head_bd_visa', 'staff',
   'Partner/student lead generation and field visits.', 8),
  ('marketing_social_lead', 'Marketing / Graphic Designer & Social Lead', 'Marketing', 'coo', 'staff',
   'Content production, campaigns and social leads.', 9),
  ('comms_coordinator', 'Communications & Executive Coordinator', 'Admin/HR', 'head_admissions_hr', 'staff',
   'Email governance, coordination and document control.', 10),
  ('front_desk', 'Front Desk / Receptionist', 'Operations', 'head_admissions_hr', 'staff',
   'Visitors, appointments and walk-in registration.', 11),
  ('software_engineer', 'Software Engineer', 'Engineering / IT', 'founder_ceo', 'staff',
   'CRM development, bugs, deployments and documentation.', 12)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  department = EXCLUDED.department,
  reports_to_code = EXCLUDED.reports_to_code,
  default_system_role = EXCLUDED.default_system_role,
  description = EXCLUDED.description,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

CREATE TABLE IF NOT EXISTS public.position_permissions (
  position_code text NOT NULL REFERENCES public.company_positions (code) ON DELETE CASCADE,
  module_key text NOT NULL,
  can_view boolean NOT NULL DEFAULT false,
  can_create boolean NOT NULL DEFAULT false,
  can_edit boolean NOT NULL DEFAULT false,
  can_delete boolean NOT NULL DEFAULT false,
  can_approve boolean NOT NULL DEFAULT false,
  can_export boolean NOT NULL DEFAULT false,
  can_manage boolean NOT NULL DEFAULT false,
  PRIMARY KEY (position_code, module_key)
);

-- Common + management module seeds (Admin / founder_ceo gets full manage via app role; matrix still seeded).
INSERT INTO public.position_permissions
  (position_code, module_key, can_view, can_create, can_edit, can_delete, can_approve, can_export, can_manage)
SELECT p.code, m.module_key,
  true,
  CASE WHEN p.default_system_role IN ('admin', 'hr_manager') OR m.module_key LIKE 'common.%' THEN true ELSE false END,
  CASE WHEN p.default_system_role IN ('admin', 'hr_manager') OR m.module_key LIKE 'common.%' THEN true ELSE false END,
  CASE WHEN p.default_system_role = 'admin' THEN true ELSE false END,
  CASE WHEN p.default_system_role IN ('admin', 'hr_manager') THEN true ELSE false END,
  CASE WHEN p.default_system_role IN ('admin', 'hr_manager') THEN true ELSE false END,
  CASE WHEN p.code = 'founder_ceo' OR p.default_system_role = 'admin' THEN true ELSE false END
FROM public.company_positions p
CROSS JOIN (
  VALUES
    ('common.attendance'),
    ('common.tasks'),
    ('common.eod'),
    ('common.leave'),
    ('common.comms'),
    ('common.documents'),
    ('common.notifications'),
    ('common.profile'),
    ('common.followups'),
    ('leads.centre'),
    ('leads.course_finder'),
    ('admin.dashboard'),
    ('admin.users'),
    ('admin.positions'),
    ('admin.approvals'),
    ('admin.finance'),
    ('admin.payroll'),
    ('admin.commission'),
    ('admin.audit'),
    ('coo.operations'),
    ('bd.visa'),
    ('bd.partners'),
    ('admissions.applications'),
    ('hr.employees'),
    ('marketing.content'),
    ('front_desk.visitors'),
    ('engineering.workspace')
) AS m(module_key)
ON CONFLICT (position_code, module_key) DO NOTHING;

-- Position-specific elevates
UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true, can_approve = true, can_export = true
WHERE position_code = 'coo'
  AND module_key IN (
    'coo.operations', 'hr.employees', 'common.attendance', 'admin.approvals',
    'admin.payroll', 'admin.commission', 'admin.finance', 'marketing.content'
  );

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true, can_export = true
WHERE position_code = 'head_bd_visa'
  AND module_key IN ('bd.visa', 'bd.partners', 'admin.commission', 'leads.centre', 'common.followups');

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true, can_approve = true, can_export = true
WHERE position_code = 'head_admissions_hr'
  AND module_key IN (
    'admissions.applications', 'hr.employees', 'common.attendance', 'common.leave',
    'admin.approvals', 'leads.centre', 'common.documents'
  );

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true
WHERE position_code IN ('admissions_executive', 'student_counsellor', 'jr_counsellor_tiktok')
  AND module_key IN ('admissions.applications', 'leads.centre', 'leads.course_finder', 'common.followups');

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true
WHERE position_code = 'jr_counsellor_tiktok' AND module_key = 'marketing.content';

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true
WHERE position_code = 'bd_executive'
  AND module_key IN ('bd.partners', 'bd.visa', 'leads.centre', 'common.followups');

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true, can_export = true
WHERE position_code = 'marketing_social_lead' AND module_key = 'marketing.content';

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true
WHERE position_code = 'comms_coordinator'
  AND module_key IN ('common.comms', 'common.documents', 'coo.operations');

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true
WHERE position_code = 'front_desk'
  AND module_key IN ('front_desk.visitors', 'leads.centre');

UPDATE public.position_permissions SET
  can_view = true, can_create = true, can_edit = true, can_manage = true
WHERE position_code = 'software_engineer' AND module_key = 'engineering.workspace';

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS position_code text
    REFERENCES public.company_positions (code) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS profiles_position_code_idx
  ON public.profiles (position_code);

-- CEO-only notes on student/lead files (separate from general internal notes).
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS ceo_notes text;

COMMENT ON COLUMN public.leads.ceo_notes IS
  'Founder & CEO private notes on student/lead files. Admin-only in application layer.';

ALTER TABLE public.company_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.position_permissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS company_positions_select_authenticated ON public.company_positions;
CREATE POLICY company_positions_select_authenticated
  ON public.company_positions FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS company_positions_admin_write ON public.company_positions;
CREATE POLICY company_positions_admin_write
  ON public.company_positions FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']))
  WITH CHECK (public.has_app_role(ARRAY['admin']));

DROP POLICY IF EXISTS position_permissions_select_authenticated ON public.position_permissions;
CREATE POLICY position_permissions_select_authenticated
  ON public.position_permissions FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS position_permissions_admin_write ON public.position_permissions;
CREATE POLICY position_permissions_admin_write
  ON public.position_permissions FOR ALL TO authenticated
  USING (public.has_app_role(ARRAY['admin']))
  WITH CHECK (public.has_app_role(ARRAY['admin']));

GRANT SELECT ON public.company_positions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_positions TO authenticated;
GRANT SELECT ON public.position_permissions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.position_permissions TO authenticated;

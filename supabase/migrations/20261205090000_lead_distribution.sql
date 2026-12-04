BEGIN;

-- =========================================================
-- 1. DISTRIBUTION SETTINGS
-- =========================================================

CREATE TABLE IF NOT EXISTS public.lead_distribution_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),

  auto_enabled boolean NOT NULL DEFAULT false,

  assignment_method text NOT NULL DEFAULT 'round_robin'
    CHECK (assignment_method IN ('round_robin', 'fewest_open')),

  max_open_leads integer NOT NULL DEFAULT 25
    CHECK (max_open_leads BETWEEN 1 AND 1000),

  quiet_enabled boolean NOT NULL DEFAULT false,

  quiet_after_hours integer NOT NULL DEFAULT 48
    CHECK (quiet_after_hours BETWEEN 1 AND 720),

  quiet_max_reassignments integer NOT NULL DEFAULT 2
    CHECK (quiet_max_reassignments BETWEEN 0 AND 20),

  quiet_schedule_ready boolean NOT NULL DEFAULT false,

  last_assigned_staff_id uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  updated_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.lead_distribution_settings
  ADD COLUMN IF NOT EXISTS auto_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS assignment_method text NOT NULL DEFAULT 'round_robin',
  ADD COLUMN IF NOT EXISTS max_open_leads integer NOT NULL DEFAULT 25,
  ADD COLUMN IF NOT EXISTS quiet_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS quiet_after_hours integer NOT NULL DEFAULT 48,
  ADD COLUMN IF NOT EXISTS quiet_max_reassignments integer NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS quiet_schedule_ready boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_assigned_staff_id uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT pg_catalog.now();

INSERT INTO public.lead_distribution_settings (singleton)
VALUES (true)
ON CONFLICT (singleton) DO NOTHING;


-- =========================================================
-- 2. DISTRIBUTION STAFF POOL
-- =========================================================

CREATE TABLE IF NOT EXISTS public.lead_distribution_pool (
  staff_id uuid PRIMARY KEY
    REFERENCES public.profiles (id) ON DELETE RESTRICT,

  enabled boolean NOT NULL DEFAULT true,

  max_open_leads integer
    CHECK (max_open_leads BETWEEN 1 AND 1000),

  courses text[] NOT NULL DEFAULT '{}',

  sources text[] NOT NULL DEFAULT '{}',

  updated_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

-- Import an older eligible-staff list only when its expected
-- columns are actually available.
DO $block$
BEGIN
  IF pg_catalog.to_regclass(
    'public.lead_distribution_eligible_staff'
  ) IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'lead_distribution_eligible_staff'
      AND column_name = 'staff_id'
  )
  AND EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'lead_distribution_eligible_staff'
      AND column_name = 'enabled_by'
  )
  THEN
    EXECUTE '
      INSERT INTO public.lead_distribution_pool (
        staff_id,
        enabled,
        updated_by
      )
      SELECT
        staff_id,
        true,
        enabled_by
      FROM public.lead_distribution_eligible_staff
      ON CONFLICT (staff_id) DO NOTHING
    ';
  END IF;
END;
$block$;


-- =========================================================
-- 3. DISTRIBUTION RULES
-- =========================================================

CREATE TABLE IF NOT EXISTS public.lead_distribution_rules (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),

  name text NOT NULL
    CHECK (
      pg_catalog.length(pg_catalog.btrim(name))
      BETWEEN 1 AND 100
    ),

  sort_order integer NOT NULL DEFAULT 0,

  enabled boolean NOT NULL DEFAULT true,

  match_source text,

  match_course text,

  target_staff_ids uuid[] NOT NULL DEFAULT '{}',

  created_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);


-- =========================================================
-- 4. ASSIGNMENT HISTORY
-- =========================================================

CREATE TABLE IF NOT EXISTS public.lead_assignment_history (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),

  lead_id uuid NOT NULL
    REFERENCES public.leads (id) ON DELETE RESTRICT,

  previous_assignee uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  new_assignee uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  changed_by uuid
    REFERENCES public.profiles (id) ON DELETE SET NULL,

  changed_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

ALTER TABLE public.lead_assignment_history
  ADD COLUMN IF NOT EXISTS assignment_type text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS rule_id uuid
    REFERENCES public.lead_distribution_rules (id) ON DELETE SET NULL;


-- =========================================================
-- 5. INDEXES
-- =========================================================

CREATE INDEX IF NOT EXISTS lead_assignment_history_lead_changed_idx
  ON public.lead_assignment_history (lead_id, changed_at DESC);

CREATE INDEX IF NOT EXISTS lead_assignment_history_type_changed_idx
  ON public.lead_assignment_history (assignment_type, changed_at DESC);

CREATE INDEX IF NOT EXISTS lead_distribution_rules_enabled_order_idx
  ON public.lead_distribution_rules (enabled, sort_order, id);

CREATE INDEX IF NOT EXISTS lead_distribution_pool_enabled_idx
  ON public.lead_distribution_pool (enabled, staff_id);

CREATE INDEX IF NOT EXISTS leads_unassigned_open_created_idx
  ON public.leads (created_at, id)
  WHERE assigned_to IS NULL
    AND status IN ('new', 'contacted', 'qualified');


-- =========================================================
-- 6. REMOVE HR LEAD MANAGEMENT ACCESS
-- =========================================================

DROP POLICY IF EXISTS leads_select_hr
  ON public.leads;

DROP POLICY IF EXISTS leads_insert_hr
  ON public.leads;

DROP POLICY IF EXISTS leads_update_hr
  ON public.leads;

DROP POLICY IF EXISTS lead_followups_select_hr
  ON public.lead_followups;


-- =========================================================
-- 7. DISTRIBUTION COUNTS
-- =========================================================

CREATE OR REPLACE FUNCTION public.get_lead_distribution_counts()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NOT public.has_app_role(ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Admin access is required.';
  END IF;

  RETURN (
    SELECT pg_catalog.jsonb_build_object(
      'total_open',
      (
        SELECT pg_catalog.count(*)
        FROM public.leads
        WHERE status IN ('new', 'contacted', 'qualified')
      ),

      'unassigned_open',
      (
        SELECT pg_catalog.count(*)
        FROM public.leads
        WHERE assigned_to IS NULL
          AND status IN ('new', 'contacted', 'qualified')
      ),

      'staff',
      COALESCE(
        (
          SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'staff_id', profile.id,
              'open_leads',
              (
                SELECT pg_catalog.count(*)
                FROM public.leads AS assigned_lead
                WHERE assigned_lead.assigned_to = profile.id
                  AND assigned_lead.status IN (
                    'new',
                    'contacted',
                    'qualified'
                  )
              )
            )
          )
          FROM public.profiles AS profile
          WHERE profile.role = 'staff'
            AND profile.employment_status = 'active'
        ),
        '[]'::jsonb
      )
    )
  );
END;
$function$;

REVOKE ALL
ON FUNCTION public.get_lead_distribution_counts()
FROM PUBLIC, anon;

GRANT EXECUTE
ON FUNCTION public.get_lead_distribution_counts()
TO authenticated;


-- =========================================================
-- 8. ROW LEVEL SECURITY
-- =========================================================

ALTER TABLE public.lead_distribution_settings
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.lead_distribution_pool
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.lead_distribution_rules
  ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.lead_assignment_history
  ENABLE ROW LEVEL SECURITY;


REVOKE ALL ON
  public.lead_distribution_settings,
  public.lead_distribution_pool,
  public.lead_distribution_rules,
  public.lead_assignment_history
FROM PUBLIC, anon;


GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.lead_distribution_settings,
  public.lead_distribution_pool,
  public.lead_distribution_rules
TO authenticated;

GRANT SELECT ON
  public.lead_assignment_history
TO authenticated;


-- Settings: Admin only

DROP POLICY IF EXISTS lead_distribution_settings_admin
  ON public.lead_distribution_settings;

CREATE POLICY lead_distribution_settings_admin
  ON public.lead_distribution_settings
  FOR ALL
  TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
  );


-- Staff pool: Admin only

DROP POLICY IF EXISTS lead_distribution_pool_admin
  ON public.lead_distribution_pool;

CREATE POLICY lead_distribution_pool_admin
  ON public.lead_distribution_pool
  FOR ALL
  TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
  );


-- Rules: Admin only

DROP POLICY IF EXISTS lead_distribution_rules_admin
  ON public.lead_distribution_rules;

CREATE POLICY lead_distribution_rules_admin
  ON public.lead_distribution_rules
  FOR ALL
  TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin']::text[])
  );


-- Assignment history: Admin only

DROP POLICY IF EXISTS lead_assignment_history_admin_hr
  ON public.lead_assignment_history;

DROP POLICY IF EXISTS lead_assignment_history_admin
  ON public.lead_assignment_history;

CREATE POLICY lead_assignment_history_admin
  ON public.lead_assignment_history
  FOR SELECT
  TO authenticated
  USING (
    public.has_app_role(ARRAY['admin']::text[])
  );


-- =========================================================
-- 9. ASSIGNMENT HISTORY TRIGGER FUNCTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.record_lead_assignment_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  assignment_type text;
  assignment_reason text;
  assignment_rule_id uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.assigned_to IS NULL THEN
      RETURN NEW;
    END IF;
  ELSIF NEW.assigned_to IS NOT DISTINCT FROM OLD.assigned_to THEN
    RETURN NEW;
  END IF;

  assignment_type := COALESCE(
    NULLIF(
      current_setting('app.lead_distribution_type', true),
      ''
    ),
    'manual'
  );

  assignment_reason := NULLIF(
    current_setting('app.lead_distribution_reason', true),
    ''
  );

  assignment_rule_id := NULLIF(
    current_setting('app.lead_distribution_rule_id', true),
    ''
  )::uuid;

  INSERT INTO public.lead_assignment_history (
    lead_id,
    previous_assignee,
    new_assignee,
    changed_by,
    assignment_type,
    reason,
    rule_id
  )
  VALUES (
    NEW.id,
    OLD.assigned_to,
    NEW.assigned_to,
    auth.uid(),
    assignment_type,
    assignment_reason,
    assignment_rule_id
  );

  RETURN NEW;
END;
$function$;

REVOKE ALL
ON FUNCTION public.record_lead_assignment_change()
FROM PUBLIC, anon, authenticated;


DROP TRIGGER IF EXISTS leads_record_assignment_insert
  ON public.leads;
DROP TRIGGER IF EXISTS leads_record_assignment_change
  ON public.leads;

CREATE TRIGGER leads_record_assignment_insert
  AFTER INSERT
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.record_lead_assignment_change();

CREATE TRIGGER leads_record_assignment_change
  AFTER UPDATE OF assigned_to
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.record_lead_assignment_change();


-- =========================================================
-- 10. SECURE LEAD UPDATE GUARD
-- =========================================================

CREATE OR REPLACE FUNCTION public.guard_lead_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  internal_distribution boolean := COALESCE(
    current_setting('app.lead_distribution_type', true)
      IN ('automatic', 'quiet'),
    false
  );
BEGIN

  -- Only Admin can change lead creator/ownership.

  IF NEW.created_by IS DISTINCT FROM OLD.created_by
    AND NOT public.has_app_role(ARRAY['admin']::text[])
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change lead ownership.';
  END IF;


  -- Manual assignment/reassignment is Admin only.
  -- Automatic and quiet assignment are allowed internally.

  IF NEW.assigned_to IS DISTINCT FROM OLD.assigned_to
    AND NOT public.has_app_role(ARRAY['admin']::text[])
    AND NOT internal_distribution
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Only an admin may change lead assignment.';
  END IF;


  -- Staff can update only status and updated_at.

  IF public.has_app_role(ARRAY['staff']::text[])
    AND NOT internal_distribution
    AND (
      (
        pg_catalog.to_jsonb(NEW)
        - ARRAY['status', 'updated_at']::text[]
      )
      IS DISTINCT FROM
      (
        pg_catalog.to_jsonb(OLD)
        - ARRAY['status', 'updated_at']::text[]
      )
    )
  THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Staff may update only the status of an assigned lead.';
  END IF;

  RETURN NEW;
END;
$function$;


-- =========================================================
-- 11. INTERNAL DISTRIBUTION ENGINE
-- =========================================================

CREATE OR REPLACE FUNCTION public.distribute_leads_internal(
  _lead_ids uuid[] DEFAULT NULL,
  _dry_run boolean DEFAULT false,
  _quiet_only boolean DEFAULT false
)
RETURNS TABLE (
  lead_id uuid,
  student_name text,
  assigned_to uuid,
  assignee_name text,
  rule_name text,
  outcome text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  config public.lead_distribution_settings%ROWTYPE;
  lead_row record;
  matched_rule public.lead_distribution_rules%ROWTYPE;
  picked record;
  assignment_reason text;

  simulated_additions uuid[] := '{}';
  simulated_removals uuid[] := '{}';

BEGIN

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('lead-distribution', 0)
  );

  SELECT *
  INTO config
  FROM public.lead_distribution_settings
  WHERE singleton = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Lead distribution settings are not initialized.';
  END IF;


  FOR lead_row IN

    SELECT
      lead.id,
      lead.student_name,
      lead.course_interest,
      lead.source,
      lead.status,
      lead.assigned_to,
      lead.created_at

    FROM public.leads AS lead

    WHERE lead.status IN ('new', 'contacted', 'qualified')

      AND (
        _lead_ids IS NULL
        OR lead.id = ANY(_lead_ids)
      )

      AND (
        (
          NOT _quiet_only
          AND lead.assigned_to IS NULL
        )

        OR

        (
          _quiet_only
          AND lead.assigned_to IS NOT NULL
          AND config.quiet_enabled

          AND COALESCE(
            (
              SELECT pg_catalog.max(history.changed_at)
              FROM public.lead_assignment_history AS history
              WHERE history.lead_id = lead.id
                AND history.new_assignee = lead.assigned_to
            ),
            lead.created_at
          ) <= pg_catalog.now()
            - pg_catalog.make_interval(
                hours => config.quiet_after_hours
              )

          AND NOT EXISTS (
            SELECT 1
            FROM public.lead_followups AS followup
            WHERE followup.lead_id = lead.id
              AND followup.created_at > COALESCE(
                (
                  SELECT pg_catalog.max(history.changed_at)
                  FROM public.lead_assignment_history AS history
                  WHERE history.lead_id = lead.id
                    AND history.new_assignee = lead.assigned_to
                ),
                lead.created_at
              )
          )

          AND (
            SELECT pg_catalog.count(*)
            FROM public.lead_assignment_history AS quiet_history
            WHERE quiet_history.lead_id = lead.id
              AND quiet_history.assignment_type = 'quiet'
              AND quiet_history.changed_at >
                pg_catalog.now() - interval '90 days'
          ) < config.quiet_max_reassignments
        )
      )

    ORDER BY lead.created_at, lead.id
    LIMIT 500

  LOOP

    matched_rule := NULL;
    picked := NULL;


    -- Find the first matching source/course rule.

    SELECT rule.*
    INTO matched_rule
    FROM public.lead_distribution_rules AS rule

    WHERE rule.enabled

      AND (
        rule.match_source IS NULL
        OR COALESCE(lead_row.source, '')
          ILIKE '%' || rule.match_source || '%'
      )

      AND (
        rule.match_course IS NULL
        OR COALESCE(lead_row.course_interest, '')
          ILIKE '%' || rule.match_course || '%'
      )

    ORDER BY rule.sort_order, rule.id
    LIMIT 1;


    assignment_reason := CASE
      WHEN _quiet_only
        THEN 'Quiet lead reassignment'
      WHEN matched_rule.id IS NOT NULL
        THEN 'Matched distribution rule'
      ELSE 'Default pool distribution'
    END;


    -- Select an active, eligible Staff member.

    SELECT
      pool.staff_id,
      profile.first_name,
      profile.last_name,
      profile.work_email

    INTO picked

    FROM public.lead_distribution_pool AS pool

    JOIN public.profiles AS profile
      ON profile.id = pool.staff_id

    WHERE pool.enabled

      AND profile.role = 'staff'

      AND profile.employment_status = 'active'

      AND (
        matched_rule.id IS NULL
        OR pool.staff_id = ANY(matched_rule.target_staff_ids)
      )

      AND (
        NOT _quiet_only
        OR pool.staff_id <> lead_row.assigned_to
      )

      -- Course specialization.

      AND (
        pg_catalog.cardinality(pool.courses) = 0

        OR EXISTS (
          SELECT 1
          FROM pg_catalog.unnest(pool.courses) AS item(value)
          WHERE pg_catalog.lower(pg_catalog.btrim(item.value))
            = pg_catalog.lower(
                COALESCE(lead_row.course_interest, '')
              )
        )
      )

      -- Source specialization.

      AND (
        pg_catalog.cardinality(pool.sources) = 0

        OR EXISTS (
          SELECT 1
          FROM pg_catalog.unnest(pool.sources) AS item(value)
          WHERE pg_catalog.lower(pg_catalog.btrim(item.value))
            = pg_catalog.lower(
                COALESCE(lead_row.source, '')
              )
        )
      )

      -- Exclude Staff with approved leave today.

      AND NOT EXISTS (
        SELECT 1
        FROM public.leave_requests AS leave
        WHERE leave.employee_id = profile.id
          AND leave.status = 'approved'
          AND leave.start_date <=
            (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date
          AND leave.end_date >=
            (pg_catalog.now() AT TIME ZONE 'Asia/Colombo')::date
      )

      -- Capacity calculation.

      AND (
        SELECT pg_catalog.count(*)
        FROM public.leads AS open_lead
        WHERE open_lead.assigned_to = pool.staff_id
          AND open_lead.status IN ('new', 'contacted', 'qualified')
      )

      + CASE
          WHEN _dry_run THEN
            COALESCE(
              pg_catalog.cardinality(
                pg_catalog.array_positions(
                  simulated_additions,
                  pool.staff_id
                )
              ),
              0
            )
            -
            COALESCE(
              pg_catalog.cardinality(
                pg_catalog.array_positions(
                  simulated_removals,
                  pool.staff_id
                )
              ),
              0
            )
          ELSE 0
        END

      < COALESCE(
          pool.max_open_leads,
          config.max_open_leads
        )

    ORDER BY

      -- Fewest open leads strategy.

      CASE
        WHEN config.assignment_method = 'fewest_open'
        THEN (
          SELECT pg_catalog.count(*)
          FROM public.leads AS open_lead
          WHERE open_lead.assigned_to = pool.staff_id
            AND open_lead.status IN (
              'new',
              'contacted',
              'qualified'
            )
        )

        - CASE
            WHEN _dry_run THEN
              COALESCE(
                pg_catalog.cardinality(
                  pg_catalog.array_positions(
                    simulated_removals,
                    pool.staff_id
                  )
                ),
                0
              )
            ELSE 0
          END

        + CASE
            WHEN _dry_run THEN
              COALESCE(
                pg_catalog.cardinality(
                  pg_catalog.array_positions(
                    simulated_additions,
                    pool.staff_id
                  )
                ),
                0
              )
            ELSE 0
          END
      END NULLS LAST,

      -- Round-robin ordering.

      CASE
        WHEN config.assignment_method = 'round_robin'
          AND config.last_assigned_staff_id IS NOT NULL
        THEN pool.staff_id <= config.last_assigned_staff_id
        ELSE false
      END,

      profile.first_name NULLS LAST,
      profile.last_name NULLS LAST,
      pool.staff_id

    LIMIT 1;


    -- No eligible counselor.

    IF picked.staff_id IS NULL THEN

      lead_id := lead_row.id;
      student_name := lead_row.student_name;
      assigned_to := NULL;
      assignee_name := NULL;
      rule_name := matched_rule.name;

      outcome := 'No eligible counselor is available for this lead.';

      RETURN NEXT;
      CONTINUE;

    END IF;


    -- Perform actual assignment.

    IF NOT _dry_run THEN

      PERFORM pg_catalog.set_config(
        'app.lead_distribution_type',
        CASE
          WHEN _quiet_only THEN 'quiet'
          ELSE 'automatic'
        END,
        true
      );

      PERFORM pg_catalog.set_config(
        'app.lead_distribution_reason',
        assignment_reason,
        true
      );

      PERFORM pg_catalog.set_config(
        'app.lead_distribution_rule_id',
        COALESCE(matched_rule.id::text, ''),
        true
      );


      UPDATE public.leads AS lead

      SET
        assigned_to = picked.staff_id,
        updated_at = pg_catalog.now()

      WHERE lead.id = lead_row.id

        AND (
          (
            NOT _quiet_only
            AND lead.assigned_to IS NULL
          )
          OR
          (
            _quiet_only
            AND lead.assigned_to = lead_row.assigned_to
          )
        );


      IF NOT FOUND THEN
        CONTINUE;
      END IF;


      UPDATE public.lead_distribution_settings

      SET
        last_assigned_staff_id = picked.staff_id,
        updated_at = pg_catalog.now()

      WHERE singleton = true;


      SELECT *
      INTO config
      FROM public.lead_distribution_settings
      WHERE singleton = true;


    ELSE

      -- Dry-run simulation only.

      simulated_additions :=
        pg_catalog.array_append(
          simulated_additions,
          picked.staff_id
        );

      IF _quiet_only THEN
        simulated_removals :=
          pg_catalog.array_append(
            simulated_removals,
            lead_row.assigned_to
          );
      END IF;

      config.last_assigned_staff_id := picked.staff_id;

    END IF;


    lead_id := lead_row.id;
    student_name := lead_row.student_name;
    assigned_to := picked.staff_id;

    assignee_name := COALESCE(
      NULLIF(
        pg_catalog.btrim(
          pg_catalog.concat_ws(
            ' ',
            picked.first_name,
            picked.last_name
          )
        ),
        ''
      ),
      picked.work_email,
      'Staff member'
    );

    rule_name := matched_rule.name;

    outcome := CASE
      WHEN _dry_run THEN 'Ready to assign'
      ELSE 'Assigned'
    END;

    RETURN NEXT;

  END LOOP;

END;
$function$;


REVOKE ALL
ON FUNCTION public.distribute_leads_internal(uuid[], boolean, boolean)
FROM PUBLIC, anon, authenticated;


-- =========================================================
-- 12. ADMIN-ONLY DISTRIBUTION FUNCTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.distribute_leads(
  _lead_ids uuid[] DEFAULT NULL,
  _dry_run boolean DEFAULT false,
  _quiet_only boolean DEFAULT false
)
RETURNS TABLE (
  lead_id uuid,
  student_name text,
  assigned_to uuid,
  assignee_name text,
  rule_name text,
  outcome text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN

  IF NOT public.has_app_role(ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION USING
      ERRCODE = '42501',
      MESSAGE = 'Admin access is required.';
  END IF;


  IF _quiet_only
    AND NOT EXISTS (
      SELECT 1
      FROM public.lead_distribution_settings
      WHERE singleton = true
        AND quiet_enabled = true
    )
  THEN
    RAISE EXCEPTION 'Quiet lead reassignment is disabled.';
  END IF;


  RETURN QUERY
  SELECT *
  FROM public.distribute_leads_internal(
    _lead_ids,
    _dry_run,
    _quiet_only
  );

END;
$function$;


REVOKE ALL
ON FUNCTION public.distribute_leads(uuid[], boolean, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.distribute_leads(uuid[], boolean, boolean)
TO authenticated;


-- =========================================================
-- 13. SCHEDULED QUIET DISTRIBUTION
-- =========================================================

CREATE OR REPLACE FUNCTION public.run_scheduled_quiet_lead_distribution()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN

  IF EXISTS (
    SELECT 1
    FROM public.lead_distribution_settings
    WHERE singleton = true
      AND auto_enabled = true
      AND quiet_enabled = true
  )
  THEN

    PERFORM 1
    FROM public.distribute_leads_internal(
      NULL,
      false,
      true
    );

  END IF;

END;
$function$;


REVOKE ALL
ON FUNCTION public.run_scheduled_quiet_lead_distribution()
FROM PUBLIC, anon, authenticated;


-- =========================================================
-- 14. AUTOMATIC DISTRIBUTION FOR NEW LEADS
-- =========================================================

CREATE OR REPLACE FUNCTION public.auto_distribute_new_lead()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN

  IF NEW.assigned_to IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.lead_distribution_settings
      WHERE singleton = true
        AND auto_enabled = true
    )
  THEN

    PERFORM 1
    FROM public.distribute_leads_internal(
      ARRAY[NEW.id],
      false,
      false
    );

  END IF;

  RETURN NEW;

END;
$function$;


REVOKE ALL
ON FUNCTION public.auto_distribute_new_lead()
FROM PUBLIC, anon, authenticated;


DROP TRIGGER IF EXISTS leads_auto_distribute_new
  ON public.leads;

CREATE TRIGGER leads_auto_distribute_new
  AFTER INSERT
  ON public.leads
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_distribute_new_lead();


-- =========================================================
-- 15. OPTIONAL PG_CRON SCHEDULER
-- =========================================================

DO $block$
BEGIN

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_available_extensions
    WHERE name = 'pg_cron'
  )
  THEN

    BEGIN

      CREATE EXTENSION IF NOT EXISTS pg_cron;

    EXCEPTION
      WHEN insufficient_privilege
        OR feature_not_supported
        OR undefined_file
        OR object_not_in_prerequisite_state
      THEN

        RAISE NOTICE
          'pg_cron could not be installed. Configure the quiet-lead schedule after enabling pg_cron.';

    END;

  END IF;


  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_extension
    WHERE extname = 'pg_cron'
  )
  AND pg_catalog.to_regnamespace('cron') IS NOT NULL
  THEN

    BEGIN

      EXECUTE
        'SELECT cron.unschedule(jobid)
         FROM cron.job
         WHERE jobname = $1'
      USING 'gg-quiet-lead-reassignment';


      EXECUTE
        'SELECT cron.schedule($1, $2, $3)'
      USING
        'gg-quiet-lead-reassignment',
        '0 * * * *',
        'SELECT public.run_scheduled_quiet_lead_distribution()';


      UPDATE public.lead_distribution_settings
      SET quiet_schedule_ready = true
      WHERE singleton = true;


    EXCEPTION
      WHEN insufficient_privilege
        OR undefined_table
        OR undefined_function
        OR invalid_schema_name
        OR object_not_in_prerequisite_state
      THEN

        UPDATE public.lead_distribution_settings
        SET quiet_schedule_ready = false
        WHERE singleton = true;

        RAISE NOTICE
          'pg_cron is installed but the quiet-lead schedule could not be configured.';

    END;

  END IF;

END;
$block$;


COMMIT;

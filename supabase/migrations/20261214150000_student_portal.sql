-- Student Portal: role, lead link, messaging, RLS

BEGIN;

-- 1) Allow student on profiles.role
-- Postgres stores IN (...) checks as (= ANY (ARRAY[...])), so drop by name first.
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;

DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.profiles'::regclass
      AND con.contype = 'c'
      AND (
        pg_get_constraintdef(con.oid) ILIKE '%role IN%'
        OR pg_get_constraintdef(con.oid) ILIKE '%role = ANY%'
        OR pg_get_constraintdef(con.oid) ILIKE '%(role = ANY%'
      )
  LOOP
    EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('staff', 'hr_manager', 'admin', 'student'));

-- 2) Profile create helpers: allow student when metadata/portal_role says so
CREATE OR REPLACE FUNCTION public.force_new_profile_staff_role()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
  IF NEW.role IS DISTINCT FROM 'student' THEN
    NEW.role := 'staff';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_staff_portal_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_role text;
BEGIN
  v_role := CASE
    WHEN COALESCE(NEW.raw_user_meta_data ->> 'portal_role', '') = 'student'
      THEN 'student'
    ELSE 'staff'
  END;

  INSERT INTO public.profiles (id, role, first_name, last_name, employment_status)
  VALUES (
    NEW.id,
    v_role,
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'first_name'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'last_name'), ''),
    'active'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$function$;

-- 3) Link student auth user to existing lead
ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS student_user_id uuid REFERENCES public.profiles (id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS leads_student_user_id_uidx
  ON public.leads (student_user_id)
  WHERE student_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS leads_student_user_id_idx
  ON public.leads (student_user_id)
  WHERE student_user_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.is_own_student_lead(p_lead_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.leads l
    WHERE l.id = p_lead_id
      AND l.student_user_id = auth.uid()
  );
$$;

REVOKE ALL ON FUNCTION public.is_own_student_lead(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_own_student_lead(uuid) TO authenticated;

-- 4) Student messages (student <-> assigned counsellor)
CREATE TABLE IF NOT EXISTS public.student_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS student_messages_lead_created_idx
  ON public.student_messages (lead_id, created_at DESC);

ALTER TABLE public.student_messages ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT ON public.student_messages TO authenticated;
GRANT ALL ON public.student_messages TO service_role;

DROP POLICY IF EXISTS student_messages_select ON public.student_messages;
CREATE POLICY student_messages_select ON public.student_messages
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id
        AND (
          l.student_user_id = auth.uid()
          OR l.assigned_to = auth.uid()
        )
    )
  );

DROP POLICY IF EXISTS student_messages_insert ON public.student_messages;
CREATE POLICY student_messages_insert ON public.student_messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND (
      public.is_own_student_lead(lead_id)
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id
          AND l.assigned_to = auth.uid()
          AND public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
      )
      OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    )
  );

-- 5) Leads: student can SELECT own linked lead (read-only)
DROP POLICY IF EXISTS leads_select_student ON public.leads;
CREATE POLICY leads_select_student ON public.leads
  FOR SELECT TO authenticated
  USING (student_user_id = auth.uid());

-- 6) Admissions: student SELECT own
DROP POLICY IF EXISTS admissions_select_student ON public.admissions;
CREATE POLICY admissions_select_student ON public.admissions
  FOR SELECT TO authenticated
  USING (
    lead_id IS NOT NULL
    AND public.is_own_student_lead(lead_id)
  );

-- 7) Lead followups: student SELECT meeting/note on own lead; INSERT request notes
DROP POLICY IF EXISTS lead_followups_select_student ON public.lead_followups;
CREATE POLICY lead_followups_select_student ON public.lead_followups
  FOR SELECT TO authenticated
  USING (public.is_own_student_lead(lead_id));

DROP POLICY IF EXISTS lead_followups_insert_student ON public.lead_followups;
CREATE POLICY lead_followups_insert_student ON public.lead_followups
  FOR INSERT TO authenticated
  WITH CHECK (
    author_id = auth.uid()
    AND public.is_own_student_lead(lead_id)
    AND interaction_type IN ('note', 'message')
  );

-- 8) Lead attachments + storage for linked student
DROP POLICY IF EXISTS lead_attachments_select ON public.lead_attachments;
CREATE POLICY lead_attachments_select ON public.lead_attachments
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id
        AND (
          l.assigned_to = auth.uid()
          OR l.student_user_id = auth.uid()
        )
    )
  );

DROP POLICY IF EXISTS lead_attachments_insert ON public.lead_attachments;
CREATE POLICY lead_attachments_insert ON public.lead_attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND (
      public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id
          AND (
            l.assigned_to = auth.uid()
            OR l.student_user_id = auth.uid()
          )
      )
    )
  );

DROP POLICY IF EXISTS lead_attachments_delete ON public.lead_attachments;
CREATE POLICY lead_attachments_delete ON public.lead_attachments
  FOR DELETE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      uploaded_by = auth.uid()
      AND EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id
          AND (
            l.assigned_to = auth.uid()
            OR l.student_user_id = auth.uid()
          )
      )
    )
  );

DROP POLICY IF EXISTS lead_attachments_storage_select ON storage.objects;
CREATE POLICY lead_attachments_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'lead-attachments'
    AND (
      public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id::text = (storage.foldername(name))[1]
          AND (
            l.assigned_to = auth.uid()
            OR l.student_user_id = auth.uid()
          )
      )
    )
  );

DROP POLICY IF EXISTS lead_attachments_storage_insert ON storage.objects;
CREATE POLICY lead_attachments_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'lead-attachments'
    AND (
      public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id::text = (storage.foldername(name))[1]
          AND (
            l.assigned_to = auth.uid()
            OR l.student_user_id = auth.uid()
          )
      )
    )
  );

DROP POLICY IF EXISTS lead_attachments_storage_delete ON storage.objects;
CREATE POLICY lead_attachments_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'lead-attachments'
    AND (
      public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
      OR EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id::text = (storage.foldername(name))[1]
          AND (
            l.assigned_to = auth.uid()
            OR l.student_user_id = auth.uid()
          )
      )
    )
  );

-- 9) Programme shortlist for students
DROP POLICY IF EXISTS programme_shortlist_insert ON public.programme_shortlist;
CREATE POLICY programme_shortlist_insert ON public.programme_shortlist
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['admin', 'hr_manager', 'staff', 'student']::text[])
  );

-- 9b) Student can read assigned counsellor profile (limited fields via RLS)
DROP POLICY IF EXISTS profiles_select_student_counsellor ON public.profiles;
CREATE POLICY profiles_select_student_counsellor ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['student']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.leads l
      WHERE l.student_user_id = auth.uid()
        AND l.assigned_to = profiles.id
    )
  );

-- Staff/Admin/HR can see linked student profile for messaging context
DROP POLICY IF EXISTS profiles_select_linked_student ON public.profiles;
CREATE POLICY profiles_select_linked_student ON public.profiles
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.leads l
      WHERE l.student_user_id = profiles.id
        AND (
          public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
          OR l.assigned_to = auth.uid()
        )
    )
  );

-- 10) Notifications: students can read/update own; staff can notify linked students
DROP POLICY IF EXISTS notifications_select_self ON public.notifications;
CREATE POLICY notifications_select_self ON public.notifications
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['staff', 'hr_manager', 'admin', 'student']::text[])
  );

DROP POLICY IF EXISTS notifications_update_self ON public.notifications;
CREATE POLICY notifications_update_self ON public.notifications
  FOR UPDATE TO authenticated
  USING (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['staff', 'hr_manager', 'admin', 'student']::text[])
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.has_app_role(ARRAY['staff', 'hr_manager', 'admin', 'student']::text[])
  );

DROP POLICY IF EXISTS notifications_insert_student_portal ON public.notifications;
CREATE POLICY notifications_insert_student_portal ON public.notifications
  FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager', 'staff']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = notifications.user_id
        AND p.role = 'student'
    )
  );

NOTIFY pgrst, 'reload schema';

COMMIT;

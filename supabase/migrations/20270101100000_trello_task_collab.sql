-- Trello-style task collaboration for every staff portal:
-- members, comments, checklist, attachments, directory, and notifications.
-- Run this in the Supabase SQL editor. Do not weaken existing RLS.

BEGIN;

CREATE TABLE IF NOT EXISTS public.task_members (
  task_id uuid NOT NULL REFERENCES public.tasks (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  added_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.task_comments (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks (id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  edited_at timestamptz,
  CONSTRAINT task_comments_body_len CHECK (pg_catalog.char_length(pg_catalog.btrim(body)) BETWEEN 1 AND 4000)
);

CREATE TABLE IF NOT EXISTS public.task_checklist_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks (id) ON DELETE CASCADE,
  title text NOT NULL,
  done boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  CONSTRAINT task_checklist_title_len CHECK (pg_catalog.char_length(pg_catalog.btrim(title)) BETWEEN 1 AND 240)
);

CREATE TABLE IF NOT EXISTS public.task_attachments (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.tasks (id) ON DELETE CASCADE,
  file_name text NOT NULL,
  file_path text NOT NULL,
  file_mime text,
  file_size integer,
  uploaded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

CREATE INDEX IF NOT EXISTS task_members_user_idx ON public.task_members (user_id);
CREATE INDEX IF NOT EXISTS task_comments_task_idx ON public.task_comments (task_id, created_at);
CREATE INDEX IF NOT EXISTS task_checklist_task_idx ON public.task_checklist_items (task_id, sort_order);
CREATE INDEX IF NOT EXISTS task_attachments_task_idx ON public.task_attachments (task_id, created_at);

CREATE OR REPLACE FUNCTION public.is_task_participant(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.tasks AS t
    WHERE t.id = p_task_id
      AND (
        t.created_by = (SELECT auth.uid())
        OR t.assigned_to = (SELECT auth.uid())
        OR EXISTS (
          SELECT 1
          FROM public.task_members AS m
          WHERE m.task_id = t.id
            AND m.user_id = (SELECT auth.uid())
        )
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.can_view_task_collab(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT public.is_task_participant(p_task_id)
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[]);
$function$;

CREATE OR REPLACE FUNCTION public.is_assignable_staff(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = p_user_id
      AND p.role IN ('staff', 'hr_manager', 'admin')
      AND p.employment_status IN ('active', 'on_leave')
  );
$function$;

CREATE OR REPLACE FUNCTION public.list_task_staff_directory()
RETURNS TABLE (
  id uuid,
  full_name text,
  job_title text,
  department text,
  role text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT
    p.id,
    pg_catalog.btrim(pg_catalog.concat_ws(' ', p.first_name, p.last_name)),
    p.job_title,
    p.department,
    p.role
  FROM public.profiles AS p
  WHERE public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND p.role IN ('staff', 'hr_manager', 'admin')
    AND p.employment_status IN ('active', 'on_leave')
  ORDER BY 2, p.id;
$function$;

CREATE OR REPLACE FUNCTION public.notify_task_event(
  p_user_id uuid,
  p_task_id uuid,
  p_type text,
  p_title text,
  p_body text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'Authentication required.';
  END IF;

  IF NOT public.can_view_task_collab(p_task_id) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'You cannot notify people on this task.';
  END IF;

  IF p_user_id IS NULL OR p_user_id = v_actor THEN
    RETURN NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles AS p
    WHERE p.id = p_user_id
      AND p.role IN ('staff', 'hr_manager', 'admin')
      AND p.employment_status IN ('active', 'on_leave')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = '42501', MESSAGE = 'That person cannot receive this task notice.';
  END IF;

  IF COALESCE(NULLIF(pg_catalog.btrim(p_type), ''), 'task_update') LIKE 'task_mention%' THEN
    INSERT INTO public.task_members (task_id, user_id, added_by)
    VALUES (p_task_id, p_user_id, v_actor)
    ON CONFLICT (task_id, user_id) DO NOTHING;
  END IF;

  INSERT INTO public.notifications (user_id, created_by, notification_type, title, body)
  VALUES (
    p_user_id,
    v_actor,
    CASE
      WHEN COALESCE(NULLIF(pg_catalog.btrim(p_type), ''), 'task_update') LIKE 'task_%'
        AND pg_catalog.strpos(COALESCE(NULLIF(pg_catalog.btrim(p_type), ''), 'task_update'), ':') = 0
      THEN pg_catalog.btrim(p_type) || ':' || p_task_id::text
      ELSE COALESCE(NULLIF(pg_catalog.btrim(p_type), ''), 'task_update')
    END,
    pg_catalog.left(COALESCE(p_title, 'Task update'), 160),
    pg_catalog.left(COALESCE(p_body, ''), 2000)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.is_task_participant(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_view_task_collab(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_assignable_staff(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_task_staff_directory() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.notify_task_event(uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_task_participant(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_view_task_collab(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_assignable_staff(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_task_staff_directory() TO authenticated;
GRANT EXECUTE ON FUNCTION public.notify_task_event(uuid, uuid, text, text, text) TO authenticated;

GRANT SELECT, INSERT, DELETE ON public.task_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_comments TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.task_checklist_items TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.task_attachments TO authenticated;
GRANT ALL ON public.task_members TO service_role;
GRANT ALL ON public.task_comments TO service_role;
GRANT ALL ON public.task_checklist_items TO service_role;
GRANT ALL ON public.task_attachments TO service_role;

ALTER TABLE public.task_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_checklist_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tasks_select_staff ON public.tasks;
CREATE POLICY tasks_select_staff
  ON public.tasks FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND (
      created_by = (SELECT auth.uid())
      OR assigned_to = (SELECT auth.uid())
      OR EXISTS (
        SELECT 1 FROM public.task_members AS m
        WHERE m.task_id = tasks.id
          AND m.user_id = (SELECT auth.uid())
      )
    )
  );

DROP POLICY IF EXISTS tasks_update_staff ON public.tasks;
CREATE POLICY tasks_update_staff
  ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['staff']::text[])
    AND public.is_task_participant(id)
  )
  WITH CHECK (
    public.has_app_role(ARRAY['staff']::text[])
    AND public.is_task_participant(id)
  );

DROP POLICY IF EXISTS tasks_update_hr_self ON public.tasks;
CREATE POLICY tasks_update_hr_self
  ON public.tasks FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND public.is_task_participant(id)
  )
  WITH CHECK (
    public.has_app_role(ARRAY['hr_manager']::text[])
    AND public.is_task_participant(id)
  );

DROP POLICY IF EXISTS task_members_select ON public.task_members;
CREATE POLICY task_members_select ON public.task_members
  FOR SELECT TO authenticated
  USING (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_members_insert ON public.task_members;
CREATE POLICY task_members_insert ON public.task_members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_view_task_collab(task_id)
    AND added_by = (SELECT auth.uid())
    AND public.is_assignable_staff(user_id)
  );

DROP POLICY IF EXISTS task_members_delete ON public.task_members;
CREATE POLICY task_members_delete ON public.task_members
  FOR DELETE TO authenticated
  USING (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_comments_select ON public.task_comments;
CREATE POLICY task_comments_select ON public.task_comments
  FOR SELECT TO authenticated
  USING (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_comments_insert ON public.task_comments;
CREATE POLICY task_comments_insert ON public.task_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_view_task_collab(task_id)
    AND author_id = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS task_comments_update ON public.task_comments;
CREATE POLICY task_comments_update ON public.task_comments
  FOR UPDATE TO authenticated
  USING (author_id = (SELECT auth.uid()) AND public.can_view_task_collab(task_id))
  WITH CHECK (author_id = (SELECT auth.uid()) AND public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_comments_delete ON public.task_comments;
CREATE POLICY task_comments_delete ON public.task_comments
  FOR DELETE TO authenticated
  USING (author_id = (SELECT auth.uid()) AND public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_checklist_select ON public.task_checklist_items;
CREATE POLICY task_checklist_select ON public.task_checklist_items
  FOR SELECT TO authenticated
  USING (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_checklist_write ON public.task_checklist_items;
CREATE POLICY task_checklist_write ON public.task_checklist_items
  FOR ALL TO authenticated
  USING (public.can_view_task_collab(task_id))
  WITH CHECK (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_attachments_select ON public.task_attachments;
CREATE POLICY task_attachments_select ON public.task_attachments
  FOR SELECT TO authenticated
  USING (public.can_view_task_collab(task_id));

DROP POLICY IF EXISTS task_attachments_insert ON public.task_attachments;
CREATE POLICY task_attachments_insert ON public.task_attachments
  FOR INSERT TO authenticated
  WITH CHECK (
    public.can_view_task_collab(task_id)
    AND uploaded_by = (SELECT auth.uid())
  );

DROP POLICY IF EXISTS task_attachments_delete ON public.task_attachments;
CREATE POLICY task_attachments_delete ON public.task_attachments
  FOR DELETE TO authenticated
  USING (public.can_view_task_collab(task_id));

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'task-attachments',
  'task-attachments',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS task_attachments_storage_select ON storage.objects;
CREATE POLICY task_attachments_storage_select ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND public.can_view_task_collab(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS task_attachments_storage_insert ON storage.objects;
CREATE POLICY task_attachments_storage_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'task-attachments'
    AND public.can_view_task_collab(((storage.foldername(name))[1])::uuid)
  );

DROP POLICY IF EXISTS task_attachments_storage_delete ON storage.objects;
CREATE POLICY task_attachments_storage_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'task-attachments'
    AND public.can_view_task_collab(((storage.foldername(name))[1])::uuid)
  );

COMMIT;

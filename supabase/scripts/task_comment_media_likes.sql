-- Comment files, likes, Instagram-style @usernames, and faster collaboration reads.

BEGIN;

ALTER TABLE public.task_comments
  DROP CONSTRAINT IF EXISTS task_comments_body_len;

ALTER TABLE public.task_comments
  ADD CONSTRAINT task_comments_body_len
  CHECK (pg_catalog.char_length(body) <= 4000);

ALTER TABLE public.task_attachments
  ADD COLUMN IF NOT EXISTS comment_id uuid REFERENCES public.task_comments (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS task_attachments_comment_idx
  ON public.task_attachments (comment_id)
  WHERE comment_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.task_comment_likes (
  comment_id uuid NOT NULL REFERENCES public.task_comments (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  PRIMARY KEY (comment_id, user_id)
);

CREATE INDEX IF NOT EXISTS task_comment_likes_user_idx
  ON public.task_comment_likes (user_id);

ALTER TABLE public.task_comment_likes ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, DELETE ON public.task_comment_likes TO authenticated;
GRANT ALL ON public.task_comment_likes TO service_role;

DROP POLICY IF EXISTS task_comment_likes_select ON public.task_comment_likes;
CREATE POLICY task_comment_likes_select ON public.task_comment_likes
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.task_comments AS c
      WHERE c.id = comment_id
        AND public.can_view_task_collab(c.task_id)
    )
  );

DROP POLICY IF EXISTS task_comment_likes_insert ON public.task_comment_likes;
CREATE POLICY task_comment_likes_insert ON public.task_comment_likes
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = (SELECT auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.task_comments AS c
      WHERE c.id = comment_id
        AND public.can_view_task_collab(c.task_id)
    )
  );

DROP POLICY IF EXISTS task_comment_likes_delete ON public.task_comment_likes;
CREATE POLICY task_comment_likes_delete ON public.task_comment_likes
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

DROP FUNCTION IF EXISTS public.list_task_staff_directory();
CREATE FUNCTION public.list_task_staff_directory()
RETURNS TABLE (
  id uuid,
  full_name text,
  username text,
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
    COALESCE(
      NULLIF(pg_catalog.btrim(p.username), ''),
      pg_catalog.lower(pg_catalog.regexp_replace(pg_catalog.concat_ws('', p.first_name, p.last_name), '[^a-zA-Z0-9._-]', '', 'g'))
    ),
    p.job_title,
    p.department,
    p.role
  FROM public.profiles AS p
  WHERE public.has_app_role(ARRAY['staff', 'hr_manager', 'admin']::text[])
    AND p.role IN ('staff', 'hr_manager', 'admin')
    AND p.employment_status IN ('active', 'on_leave')
  ORDER BY 2, p.id;
$function$;

REVOKE ALL ON FUNCTION public.list_task_staff_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_task_staff_directory() TO authenticated;

UPDATE storage.buckets
SET allowed_mime_types = ARRAY[
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'video/mp4',
  'video/webm',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
]::text[]
WHERE id = 'task-attachments';

COMMIT;

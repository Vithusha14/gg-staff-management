-- Store the task id on task notifications and add mentioned people to the card.
-- Run this in the Supabase SQL editor.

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
  v_type text := COALESCE(NULLIF(pg_catalog.btrim(p_type), ''), 'task_update');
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

  IF v_type = 'task_mention' OR v_type LIKE 'task_mention:%' THEN
    INSERT INTO public.task_members (task_id, user_id, added_by)
    VALUES (p_task_id, p_user_id, v_actor)
    ON CONFLICT (task_id, user_id) DO NOTHING;
  END IF;

  INSERT INTO public.notifications (user_id, created_by, notification_type, title, body)
  VALUES (
    p_user_id,
    v_actor,
    CASE
      WHEN v_type LIKE 'task_%' AND pg_catalog.strpos(v_type, ':') = 0
      THEN v_type || ':' || p_task_id::text
      ELSE v_type
    END,
    pg_catalog.left(COALESCE(p_title, 'Task update'), 160),
    pg_catalog.left(COALESCE(p_body, ''), 2000)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.notify_task_event(uuid, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notify_task_event(uuid, uuid, text, text, text) TO authenticated;

-- Put people who were already @mentioned onto the task, so the card can open for them.
INSERT INTO public.task_members (task_id, user_id, added_by)
SELECT DISTINCT c.task_id, p.id, c.author_id
FROM public.task_comments AS c
JOIN public.profiles AS p
  ON p.role IN ('staff', 'hr_manager', 'admin')
 AND p.employment_status IN ('active', 'on_leave')
 AND p.username IS NOT NULL
 AND pg_catalog.btrim(p.username) <> ''
 AND c.body ~* ('@' || pg_catalog.replace(pg_catalog.btrim(p.username), '.', '\.') || '([^a-zA-Z0-9._-]|$)')
WHERE c.author_id <> p.id
ON CONFLICT (task_id, user_id) DO NOTHING;

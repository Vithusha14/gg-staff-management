BEGIN;

-- Staff can already SELECT their own employee_followups (20261212130000).
-- Allow HR/Admin to insert portal notifications for staff (not only service role).
DROP POLICY IF EXISTS notifications_insert_hr_manager ON public.notifications;
CREATE POLICY notifications_insert_hr_manager
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS p
      WHERE p.id = notifications.user_id
        AND p.role = 'staff'
    )
  );

COMMIT;

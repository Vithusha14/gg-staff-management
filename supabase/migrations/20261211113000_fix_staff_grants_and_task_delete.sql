-- Fix permission denied on staff_presence / comms / documents
-- and allow staff to delete their own tasks.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_presence TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channels TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_channel_members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comm_mail_accounts TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklists TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_checklist_items TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_agreements TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_interviews TO authenticated;

DROP POLICY IF EXISTS tasks_delete_assigned ON public.tasks;
CREATE POLICY tasks_delete_assigned ON public.tasks
  FOR DELETE TO authenticated
  USING (
    assigned_to = auth.uid()
    OR public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

CREATE OR REPLACE FUNCTION public.delete_my_task(p_task_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  removed integer := 0;
BEGIN
  DELETE FROM public.tasks
  WHERE id = p_task_id
    AND assigned_to = auth.uid();
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

GRANT EXECUTE ON FUNCTION public.delete_my_task(uuid) TO authenticated;

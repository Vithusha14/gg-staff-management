-- Create Lead: category field + attachment replace (UPDATE) policy

ALTER TABLE public.leads
  ADD COLUMN IF NOT EXISTS lead_category text
    CHECK (lead_category IS NULL OR lead_category IN ('organic', 'inorganic'));

CREATE INDEX IF NOT EXISTS leads_lead_category_idx
  ON public.leads (lead_category)
  WHERE lead_category IS NOT NULL;

DROP POLICY IF EXISTS lead_attachments_update ON public.lead_attachments;
CREATE POLICY lead_attachments_update ON public.lead_attachments
  FOR UPDATE TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id AND l.assigned_to = auth.uid()
      )
    )
  )
  WITH CHECK (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR (
      EXISTS (
        SELECT 1 FROM public.leads l
        WHERE l.id = lead_id AND l.assigned_to = auth.uid()
      )
    )
  );

GRANT UPDATE ON public.lead_attachments TO authenticated;

NOTIFY pgrst, 'reload schema';

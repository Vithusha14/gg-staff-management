-- Lead Centre Documents / Payments file attachments (Staff, HR, Admin)

CREATE TABLE IF NOT EXISTS public.lead_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads (id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('documents', 'payments')),
  title text NOT NULL,
  notes text,
  outcome text,
  file_path text NOT NULL,
  file_name text NOT NULL,
  file_mime text,
  file_size integer,
  uploaded_by uuid REFERENCES public.profiles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS lead_attachments_lead_id_idx
  ON public.lead_attachments (lead_id, category, created_at DESC);

ALTER TABLE public.lead_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS lead_attachments_select ON public.lead_attachments;
CREATE POLICY lead_attachments_select ON public.lead_attachments
  FOR SELECT TO authenticated
  USING (
    public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
    OR EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = lead_id AND l.assigned_to = auth.uid()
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
        WHERE l.id = lead_id AND l.assigned_to = auth.uid()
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
        WHERE l.id = lead_id AND l.assigned_to = auth.uid()
      )
    )
  );

GRANT SELECT, INSERT, DELETE ON public.lead_attachments TO authenticated;
GRANT ALL ON public.lead_attachments TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'lead-attachments',
  'lead-attachments',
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
          AND l.assigned_to = auth.uid()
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
          AND l.assigned_to = auth.uid()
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
          AND l.assigned_to = auth.uid()
      )
    )
  );

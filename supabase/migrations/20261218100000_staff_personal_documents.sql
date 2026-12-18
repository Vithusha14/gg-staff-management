-- Private employment documents for each staff member (NIC, offer letter, and similar).
-- Files live in a private bucket. Only the owner can read or change their rows.

CREATE TABLE IF NOT EXISTS public.staff_personal_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE CASCADE,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'other'
    CHECK (category IN ('nic', 'offer_letter', 'passport', 'contract', 'certificate', 'bank', 'other')),
  notes text,
  file_name text NOT NULL,
  storage_path text NOT NULL,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS staff_personal_documents_owner_idx
  ON public.staff_personal_documents (owner_id, updated_at DESC);

ALTER TABLE public.staff_personal_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS staff_personal_documents_own ON public.staff_personal_documents;
CREATE POLICY staff_personal_documents_own
  ON public.staff_personal_documents
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_personal_documents TO authenticated;
GRANT ALL ON public.staff_personal_documents TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'staff-personal-documents',
  'staff-personal-documents',
  false,
  10485760,
  ARRAY[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS staff_personal_documents_storage_own ON storage.objects;
CREATE POLICY staff_personal_documents_storage_own
  ON storage.objects
  FOR ALL
  TO authenticated
  USING (
    bucket_id = 'staff-personal-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'staff-personal-documents'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

NOTIFY pgrst, 'reload schema';

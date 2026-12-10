-- Add event image support (safe if base tables already exist).

ALTER TABLE public.company_events ADD COLUMN IF NOT EXISTS image_path text;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'company-event-images',
  'company-event-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS company_event_images_select ON storage.objects;
DROP POLICY IF EXISTS company_event_images_select_authenticated ON storage.objects;
DROP POLICY IF EXISTS company_event_images_select_anon ON storage.objects;
CREATE POLICY company_event_images_select_authenticated ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'company-event-images');
CREATE POLICY company_event_images_select_anon ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'company-event-images');

DROP POLICY IF EXISTS company_event_images_insert_admin ON storage.objects;
CREATE POLICY company_event_images_insert_admin ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS company_event_images_update_admin ON storage.objects;
CREATE POLICY company_event_images_update_admin ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  )
  WITH CHECK (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

DROP POLICY IF EXISTS company_event_images_delete_admin ON storage.objects;
CREATE POLICY company_event_images_delete_admin ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'company-event-images'
    AND public.has_app_role(ARRAY['admin']::text[])
  );

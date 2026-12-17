-- Optional home/office address on profiles, plus a public bucket for profile photos.
-- Photos are stored at {user_id}/avatar.jpg. The current password is never stored or shown.

BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS address text;

COMMENT ON COLUMN public.profiles.address IS
  'Optional contact address shown to Admin and HR on the staff profile.';

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'profile-photos',
  'profile-photos',
  true,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
)
ON CONFLICT (id) DO UPDATE
SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS profile_photos_read ON storage.objects;
CREATE POLICY profile_photos_read
  ON storage.objects FOR SELECT
  TO public
  USING (bucket_id = 'profile-photos');

DROP POLICY IF EXISTS profile_photos_insert_own ON storage.objects;
CREATE POLICY profile_photos_insert_own
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS profile_photos_update_own ON storage.objects;
CREATE POLICY profile_photos_update_own
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  )
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

DROP POLICY IF EXISTS profile_photos_admin_write ON storage.objects;
CREATE POLICY profile_photos_admin_write
  ON storage.objects FOR ALL
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  )
  WITH CHECK (
    bucket_id = 'profile-photos'
    AND public.has_app_role(ARRAY['admin', 'hr_manager']::text[])
  );

COMMIT;

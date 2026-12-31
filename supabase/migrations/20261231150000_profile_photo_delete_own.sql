-- Allow signed-in users to delete their own profile photo files.
-- Admin and HR already have FOR ALL on this bucket.

BEGIN;

DROP POLICY IF EXISTS profile_photos_delete_own ON storage.objects;
CREATE POLICY profile_photos_delete_own
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'profile-photos'
    AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
  );

COMMIT;

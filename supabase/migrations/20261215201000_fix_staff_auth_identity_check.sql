-- Fix CHECK on staff_auth_identities if the earlier regex-escaped constraint was applied.
-- Safe to run even if the table was created with the corrected LIKE check.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'staff_auth_identities'
  ) THEN
    ALTER TABLE public.staff_auth_identities
      DROP CONSTRAINT IF EXISTS staff_auth_identities_email_format;

    ALTER TABLE public.staff_auth_identities
      ADD CONSTRAINT staff_auth_identities_email_format
      CHECK (auth_email LIKE 'staff.%@auth.gg.internal');
  END IF;
END $$;

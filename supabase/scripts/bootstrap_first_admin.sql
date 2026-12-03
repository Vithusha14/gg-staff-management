-- Manual one-time bootstrap. Run only in Supabase SQL Editor as postgres or
-- supabase_admin after creating the intended Auth user in the Dashboard.
-- Confirm the configured UUID matches that user's Auth UUID before running.
-- This file is outside supabase/migrations and is never applied automatically.

DO $bootstrap_first_admin$
DECLARE
  v_expected_user_id CONSTANT uuid :=
    'ae19e47f-fa88-49b9-89ab-a62d0b3f2dc3'::uuid;
  v_expected_email CONSTANT text := 'vithusha014@gmail.com';
  v_auth_email text;
  v_profile_role text;
  v_updated_rows integer;
BEGIN
  IF v_expected_user_id::text = (
    pg_catalog.repeat('0', 8) || '-' ||
    pg_catalog.repeat('0', 4) || '-' ||
    pg_catalog.repeat('0', 4) || '-' ||
    pg_catalog.repeat('0', 4) || '-' ||
    pg_catalog.repeat('0', 12)
  ) THEN
    RAISE EXCEPTION
      'Replace the sentinel UUID with the confirmed Auth user UUID before running this script.';
  END IF;

  LOCK TABLE public.profiles IN EXCLUSIVE MODE;

  IF EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'admin'
  ) THEN
    RAISE EXCEPTION
      'An admin profile already exists; this first-admin bootstrap is no longer applicable.';
  END IF;

  SELECT u.email
  INTO v_auth_email
  FROM auth.users AS u
  WHERE u.id = v_expected_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'No Auth user exists with the configured UUID.';
  END IF;

  IF v_auth_email IS DISTINCT FROM v_expected_email THEN
    RAISE EXCEPTION
      'The Auth user UUID does not match the intended Admin email.';
  END IF;

  SELECT p.role
  INTO v_profile_role
  FROM public.profiles AS p
  WHERE p.id = v_expected_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'The Auth user has no profile; verify the profile-creation trigger and migration before proceeding.';
  END IF;

  IF v_profile_role IS DISTINCT FROM 'staff' THEN
    RAISE EXCEPTION
      'Expected the new profile to have the staff role; found role "%".',
      v_profile_role;
  END IF;

  UPDATE public.profiles
  SET role = 'admin'
  WHERE id = v_expected_user_id
    AND role = 'staff';

  GET DIAGNOSTICS v_updated_rows = ROW_COUNT;

  IF v_updated_rows <> 1 THEN
    RAISE EXCEPTION
      'Expected to promote exactly one staff profile; updated % rows.',
      v_updated_rows;
  END IF;

  RAISE NOTICE
    'Promoted the verified first Admin Auth user. Run the verification query below.';
END;
$bootstrap_first_admin$;

-- Verification only: confirm this is the same Auth UUID configured above.
-- Expected result: exactly one row, with the intended email and role = admin.
SELECT u.id, u.email, p.role
FROM auth.users AS u
JOIN public.profiles AS p ON p.id = u.id
WHERE u.id = 'ae19e47f-fa88-49b9-89ab-a62d0b3f2dc3'::uuid
  AND u.email = 'vithusha014@gmail.com';

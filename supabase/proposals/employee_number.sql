-- PROPOSAL ONLY: outside supabase/migrations; do not apply without approval.
-- Adds a nullable employee identifier without changing existing profile records.
BEGIN;

ALTER TABLE public.profiles
  ADD COLUMN employee_number text;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_employee_number_valid
  CHECK (
    employee_number IS NULL
    OR (
      pg_catalog.length(pg_catalog.btrim(employee_number)) BETWEEN 1 AND 64
      AND employee_number = pg_catalog.btrim(employee_number)
    )
  );

CREATE UNIQUE INDEX profiles_employee_number_lower_uidx
  ON public.profiles (pg_catalog.lower(employee_number))
  WHERE employee_number IS NOT NULL;

COMMENT ON COLUMN public.profiles.employee_number IS
  'Optional organization-assigned employee identifier; unique without case sensitivity.';

COMMIT;

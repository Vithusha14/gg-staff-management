BEGIN;

-- The server-side staff and HR account actions use the Supabase service role
-- to check duplicate work emails, update profile details, and clean up a newly
-- created Auth user if profile completion fails. Bypass-RLS alone does not
-- grant table privileges, so give service_role only the operations those
-- actions require on profiles.
GRANT SELECT, UPDATE, DELETE ON TABLE public.profiles TO service_role;

COMMIT;

-- universities was granted only to authenticated, so the service-role client
-- could not store logo_url. Staff sessions can still write through RLS.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.universities TO service_role;

NOTIFY pgrst, 'reload schema';

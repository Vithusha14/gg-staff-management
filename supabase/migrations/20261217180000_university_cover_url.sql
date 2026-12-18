-- Campus photo for Course Finder partner cards. Empty string means checked, none found.
ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS cover_url text;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.universities TO service_role;

NOTIFY pgrst, 'reload schema';

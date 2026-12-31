-- Course Finder campus photos. Empty string means checked and no photo was found.
ALTER TABLE public.universities
  ADD COLUMN IF NOT EXISTS cover_url text;

NOTIFY pgrst, 'reload schema';

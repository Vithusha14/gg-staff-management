-- Unified GG Connect, phase 5: close the legacy Team chat tables.
-- Data is kept. comm_mail_accounts and comm_email_* stay available for the Email tab.

begin;

do $$
declare
  legacy text;
  pol record;
begin
  foreach legacy in array array['comm_channels', 'comm_channel_members', 'comm_messages'] loop
    if to_regclass(format('public.%I', legacy)) is null then
      continue;
    end if;
    execute format('alter table public.%I enable row level security', legacy);
    for pol in
      select p.polname
      from pg_catalog.pg_policy p
      where p.polrelid = to_regclass(format('public.%I', legacy))
        and p.polpermissive
    loop
      execute format('drop policy %I on public.%I', pol.polname, legacy);
    end loop;
    execute format('revoke all on table public.%I from public, anon, authenticated', legacy);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;

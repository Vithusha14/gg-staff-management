-- Let each user clear their own notifications from the inbox.
-- Run this in the Supabase SQL editor. Safe to run more than once.

begin;

alter table public.notifications
  add column if not exists cleared_at timestamptz;

create index if not exists notifications_user_cleared_created_idx
  on public.notifications (user_id, cleared_at, created_at desc);

create or replace function public.guard_notification_update()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if not public.has_app_role(array['admin']::text[])
    and old.user_id = (select auth.uid())
    and (
      (pg_catalog.to_jsonb(new) - array['read_at', 'cleared_at', 'updated_at']::text[])
      is distinct from
      (pg_catalog.to_jsonb(old) - array['read_at', 'cleared_at', 'updated_at']::text[])
    )
  then
    raise exception using
      errcode = '42501',
      message = 'Users may update only their own notification read or clear state.';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_notification_update() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;

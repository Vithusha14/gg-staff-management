-- Fix: chat_notify used parameter names title and body, which clash with notifications.title and notifications.body.
-- Run this in the Supabase SQL editor. The original GG Connect migration is already updated for new installs.
-- Postgres cannot rename an existing argument with CREATE OR REPLACE, so the old function is dropped first.

drop function if exists public.chat_notify(uuid, text, text, text);

create function public.chat_notify(recipient uuid, kind text, notice_title text, notice_body text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if recipient is null or recipient = auth.uid() then
    return;
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = recipient
      and p.role in ('admin', 'hr_manager', 'staff')
      and p.employment_status in ('active', 'on_leave')
  ) then
    return;
  end if;
  if exists (
    select 1 from public.notifications n
    where n.user_id = recipient
      and n.notification_type = kind
      and n.title = notice_title
      and n.read_at is null
      and n.created_at > now() - interval '2 minutes'
  ) then
    return;
  end if;
  insert into public.notifications (user_id, created_by, notification_type, title, body)
  values (recipient, auth.uid(), kind, left(notice_title, 140), left(notice_body, 500));
end;
$$;

revoke all on function public.chat_notify(uuid, text, text, text) from public, anon, authenticated;

notify pgrst, 'reload schema';

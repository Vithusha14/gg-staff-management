export const ADMIN_CALENDAR_KINDS = ["task", "work", "meeting"] as const;
export type AdminCalendarKind = (typeof ADMIN_CALENDAR_KINDS)[number];

export type AdminCalendarItem = {
  id: string;
  kind: AdminCalendarKind;
  title: string;
  notes: string | null;
  work_date: string;
  start_time: string | null;
  remind_at: string;
  status: "open" | "done";
  completed_at: string | null;
};

export const ADMIN_CALENDAR_SETUP_SQL = `-- Admin personal calendar: tasks, work, and meetings with date/time reminders.
-- Run this in the Supabase SQL editor. Safe to run more than once.

begin;

create table if not exists public.admin_calendar_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'task'
    check (kind in ('task', 'work', 'meeting')),
  title text not null
    check (char_length(btrim(title)) between 1 and 160),
  notes text
    check (notes is null or char_length(notes) <= 4000),
  work_date date not null,
  start_time time,
  remind_at timestamptz not null,
  status text not null default 'open'
    check (status in ('open', 'done')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint admin_calendar_items_done_pair check (
    (status = 'open' and completed_at is null)
    or (status = 'done' and completed_at is not null)
  )
);

create index if not exists admin_calendar_items_owner_date_idx
  on public.admin_calendar_items (owner_id, work_date, start_time);

create index if not exists admin_calendar_items_owner_remind_idx
  on public.admin_calendar_items (owner_id, remind_at)
  where status = 'open';

alter table public.admin_calendar_items enable row level security;

revoke all on public.admin_calendar_items from public, anon;
grant select, insert, update, delete on public.admin_calendar_items to authenticated;
grant all on public.admin_calendar_items to service_role;

drop policy if exists admin_calendar_items_own on public.admin_calendar_items;
create policy admin_calendar_items_own
  on public.admin_calendar_items
  for all
  to authenticated
  using (
    owner_id = (select auth.uid())
    and public.has_app_role(array['admin']::text[])
  )
  with check (
    owner_id = (select auth.uid())
    and public.has_app_role(array['admin']::text[])
  );

drop policy if exists delegation_active_session_guard on public.admin_calendar_items;
create policy delegation_active_session_guard
  on public.admin_calendar_items
  as restrictive
  for all
  to authenticated
  using ((select public.delegation_request_is_valid()))
  with check ((select public.delegation_request_is_valid()));

create or replace function public.set_admin_calendar_items_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_admin_calendar_items_updated_at() from public, anon, authenticated;

drop trigger if exists admin_calendar_items_set_updated_at on public.admin_calendar_items;
create trigger admin_calendar_items_set_updated_at
  before update on public.admin_calendar_items
  for each row
  execute function public.set_admin_calendar_items_updated_at();

alter table public.reminder_dispatches
  drop constraint if exists reminder_dispatches_kind_check;

alter table public.reminder_dispatches
  add constraint reminder_dispatches_kind_check
  check (kind in ('company_event', 'lead_followup', 'admin_calendar'));

notify pgrst, 'reload schema';

commit;
`;

export function normalizeStartTime(value: string | null | undefined) {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function colomboDateTimeIso(date: string, time: string | null) {
  const clock = time && /^\d{2}:\d{2}$/.test(time) ? time : "09:00";
  return new Date(`${date}T${clock}:00+05:30`).toISOString();
}

export function formatAdminCalendarTime(value: string | null) {
  const time = normalizeStartTime(value);
  if (!time) return "All day";
  const [hour, minute] = time.split(":").map(Number);
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

export function adminCalendarKindLabel(kind: AdminCalendarKind) {
  if (kind === "meeting") return "Meeting";
  if (kind === "work") return "Work";
  return "Task";
}

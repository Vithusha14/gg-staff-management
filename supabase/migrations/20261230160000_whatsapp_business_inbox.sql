-- Multi-number WhatsApp Business inbox.
-- Tokens are stored encrypted and are never readable by portal users.
-- Existing WhatsApp Click-to-Chat and Email tables are unchanged.
-- Run this in the Supabase SQL editor. Do not apply from the app.

begin;

create table if not exists public.comm_whatsapp_accounts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.profiles (id) on delete cascade,
  waba_id text not null,
  phone_number_id text not null,
  display_phone_number text,
  verified_name text,
  business_id text,
  onboarding_type text not null default 'coexistence'
    check (onboarding_type in ('coexistence', 'cloud_api', 'test')),
  status text not null default 'connected'
    check (status in ('pending', 'connected', 'error', 'disconnected')),
  quality_rating text,
  last_error text,
  connected_at timestamptz,
  last_webhook_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (staff_id),
  unique (phone_number_id),
  unique (waba_id, phone_number_id)
);

create table if not exists public.comm_whatsapp_account_secrets (
  account_id uuid primary key references public.comm_whatsapp_accounts (id) on delete cascade,
  access_token_encrypted text not null,
  token_expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.comm_whatsapp_sync_jobs (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.comm_whatsapp_accounts (id) on delete cascade,
  sync_type text not null check (sync_type in ('contacts', 'history')),
  status text not null default 'pending'
    check (status in ('pending', 'requested', 'in_progress', 'completed', 'declined', 'failed')),
  request_id text,
  progress integer not null default 0 check (progress >= 0 and progress <= 100),
  phase integer,
  chunk_order integer,
  last_error text,
  requested_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, sync_type)
);

create table if not exists public.comm_whatsapp_contacts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.comm_whatsapp_accounts (id) on delete cascade,
  customer_key text not null,
  phone text,
  bsuid text,
  display_name text,
  lead_id uuid references public.leads (id) on delete set null,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (account_id, customer_key)
);

create table if not exists public.comm_whatsapp_conversations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.comm_whatsapp_accounts (id) on delete cascade,
  staff_id uuid not null references public.profiles (id) on delete cascade,
  contact_id uuid references public.comm_whatsapp_contacts (id) on delete set null,
  customer_key text not null,
  customer_phone text,
  customer_name text,
  last_message_preview text,
  last_message_at timestamptz,
  last_inbound_at timestamptz,
  unread_count integer not null default 0 check (unread_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (account_id, customer_key)
);

create table if not exists public.comm_whatsapp_messages (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.comm_whatsapp_accounts (id) on delete cascade,
  conversation_id uuid not null references public.comm_whatsapp_conversations (id) on delete cascade,
  staff_id uuid not null references public.profiles (id) on delete cascade,
  wa_message_id text,
  direction text not null check (direction in ('inbound', 'outbound')),
  source text not null default 'cloud_api'
    check (source in ('cloud_api', 'mobile_app', 'history', 'portal')),
  message_type text not null default 'text',
  body_text text,
  media_id text,
  media_mime text,
  media_filename text,
  media_caption text,
  media_status text not null default 'none'
    check (media_status in ('none', 'pending', 'stored', 'unavailable', 'failed')),
  media_path text,
  status text not null default 'received'
    check (status in ('queued', 'sending', 'sent', 'delivered', 'read', 'failed', 'received')),
  error_code text,
  error_message text,
  wa_timestamp timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists comm_whatsapp_messages_wa_id_uidx
  on public.comm_whatsapp_messages (account_id, wa_message_id)
  where wa_message_id is not null;

create index if not exists comm_whatsapp_conversations_staff_idx
  on public.comm_whatsapp_conversations (staff_id, last_message_at desc nulls last);
create index if not exists comm_whatsapp_conversations_account_idx
  on public.comm_whatsapp_conversations (account_id, last_message_at desc nulls last);
create index if not exists comm_whatsapp_messages_conversation_idx
  on public.comm_whatsapp_messages (conversation_id, wa_timestamp);
create index if not exists comm_whatsapp_contacts_phone_idx
  on public.comm_whatsapp_contacts (phone);

create table if not exists public.comm_whatsapp_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_key text not null unique,
  field text,
  phone_number_id text,
  waba_id text,
  payload jsonb not null,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'failed')),
  error_message text,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create table if not exists public.comm_whatsapp_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  account_id uuid references public.comm_whatsapp_accounts (id) on delete set null,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.comm_whatsapp_accounts enable row level security;
alter table public.comm_whatsapp_account_secrets enable row level security;
alter table public.comm_whatsapp_sync_jobs enable row level security;
alter table public.comm_whatsapp_contacts enable row level security;
alter table public.comm_whatsapp_conversations enable row level security;
alter table public.comm_whatsapp_messages enable row level security;
alter table public.comm_whatsapp_webhook_events enable row level security;
alter table public.comm_whatsapp_audit enable row level security;

create or replace function public.whatsapp_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.employment_status = 'active'
  );
$$;

create or replace function public.whatsapp_can_access_account(_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.comm_whatsapp_accounts a
    where a.id = _account_id
      and (a.staff_id = auth.uid() or public.whatsapp_is_admin())
  );
$$;

revoke all on function public.whatsapp_is_admin() from public;
revoke all on function public.whatsapp_can_access_account(uuid) from public;
grant execute on function public.whatsapp_is_admin() to authenticated;
grant execute on function public.whatsapp_can_access_account(uuid) to authenticated;

drop policy if exists comm_whatsapp_accounts_select on public.comm_whatsapp_accounts;
create policy comm_whatsapp_accounts_select
  on public.comm_whatsapp_accounts for select to authenticated
  using (staff_id = auth.uid() or public.whatsapp_is_admin());

drop policy if exists comm_whatsapp_sync_select on public.comm_whatsapp_sync_jobs;
create policy comm_whatsapp_sync_select
  on public.comm_whatsapp_sync_jobs for select to authenticated
  using (public.whatsapp_can_access_account(account_id));

drop policy if exists comm_whatsapp_contacts_select on public.comm_whatsapp_contacts;
create policy comm_whatsapp_contacts_select
  on public.comm_whatsapp_contacts for select to authenticated
  using (public.whatsapp_can_access_account(account_id));

drop policy if exists comm_whatsapp_conversations_select on public.comm_whatsapp_conversations;
create policy comm_whatsapp_conversations_select
  on public.comm_whatsapp_conversations for select to authenticated
  using (staff_id = auth.uid() or public.whatsapp_is_admin());

drop policy if exists comm_whatsapp_messages_select on public.comm_whatsapp_messages;
create policy comm_whatsapp_messages_select
  on public.comm_whatsapp_messages for select to authenticated
  using (staff_id = auth.uid() or public.whatsapp_is_admin());

drop policy if exists comm_whatsapp_audit_select on public.comm_whatsapp_audit;
create policy comm_whatsapp_audit_select
  on public.comm_whatsapp_audit for select to authenticated
  using (public.whatsapp_is_admin());

do $$
begin
  if to_regprocedure('public.delegation_request_is_valid()') is not null then
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_accounts';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_accounts as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_sync_jobs';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_sync_jobs as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_contacts';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_contacts as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_conversations';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_conversations as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_messages';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_messages as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
    execute 'drop policy if exists delegation_active_session_guard on public.comm_whatsapp_audit';
    execute 'create policy delegation_active_session_guard on public.comm_whatsapp_audit as restrictive for all to authenticated using ((select public.delegation_request_is_valid())) with check ((select public.delegation_request_is_valid()))';
  end if;
end $$;

revoke all on public.comm_whatsapp_accounts from public, anon, authenticated;
revoke all on public.comm_whatsapp_account_secrets from public, anon, authenticated;
revoke all on public.comm_whatsapp_sync_jobs from public, anon, authenticated;
revoke all on public.comm_whatsapp_contacts from public, anon, authenticated;
revoke all on public.comm_whatsapp_conversations from public, anon, authenticated;
revoke all on public.comm_whatsapp_messages from public, anon, authenticated;
revoke all on public.comm_whatsapp_webhook_events from public, anon, authenticated;
revoke all on public.comm_whatsapp_audit from public, anon, authenticated;

grant select (
  id, staff_id, waba_id, phone_number_id, display_phone_number, verified_name, business_id,
  onboarding_type, status, quality_rating, last_error, connected_at, last_webhook_at, created_at, updated_at
) on public.comm_whatsapp_accounts to authenticated;
grant select on public.comm_whatsapp_sync_jobs to authenticated;
grant select on public.comm_whatsapp_contacts to authenticated;
grant select on public.comm_whatsapp_conversations to authenticated;
grant select on public.comm_whatsapp_messages to authenticated;
grant select on public.comm_whatsapp_audit to authenticated;

grant all on public.comm_whatsapp_accounts to service_role;
grant all on public.comm_whatsapp_account_secrets to service_role;
grant all on public.comm_whatsapp_sync_jobs to service_role;
grant all on public.comm_whatsapp_contacts to service_role;
grant all on public.comm_whatsapp_conversations to service_role;
grant all on public.comm_whatsapp_messages to service_role;
grant all on public.comm_whatsapp_webhook_events to service_role;
grant all on public.comm_whatsapp_audit to service_role;

insert into storage.buckets (id, name, public, file_size_limit)
values ('comm-whatsapp-media', 'comm-whatsapp-media', false, 16777216)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;

alter table public.comm_whatsapp_conversations replica identity full;
alter table public.comm_whatsapp_messages replica identity full;
alter table public.comm_whatsapp_accounts replica identity full;
alter table public.comm_whatsapp_sync_jobs replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comm_whatsapp_conversations'
    ) then
      alter publication supabase_realtime add table public.comm_whatsapp_conversations;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comm_whatsapp_messages'
    ) then
      alter publication supabase_realtime add table public.comm_whatsapp_messages;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comm_whatsapp_accounts'
    ) then
      alter publication supabase_realtime add table public.comm_whatsapp_accounts;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'comm_whatsapp_sync_jobs'
    ) then
      alter publication supabase_realtime add table public.comm_whatsapp_sync_jobs;
    end if;
  end if;
end $$;

notify pgrst, 'reload schema';

commit;

-- HR policy acknowledgements (moved from src/app paste script)

create table if not exists public.hr_policy_acknowledgements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  policy_code text not null,
  policy_version text not null,
  acknowledged_at timestamptz not null default now(),
  unique (user_id, policy_code, policy_version)
);

alter table public.hr_policy_acknowledgements enable row level security;

drop policy if exists "own acknowledgements: read" on public.hr_policy_acknowledgements;
create policy "own acknowledgements: read"
  on public.hr_policy_acknowledgements
  for select
  using (auth.uid() = user_id);

drop policy if exists "own acknowledgements: insert" on public.hr_policy_acknowledgements;
create policy "own acknowledgements: insert"
  on public.hr_policy_acknowledgements
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "hr reads all acknowledgements" on public.hr_policy_acknowledgements;
create policy "hr reads all acknowledgements"
  on public.hr_policy_acknowledgements
  for select
  using (
    exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role in ('hr_manager', 'admin')
    )
  );

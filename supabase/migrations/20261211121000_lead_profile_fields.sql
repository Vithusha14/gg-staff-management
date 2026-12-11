alter table public.leads
  add column if not exists destination text,
  add column if not exists study_level text,
  add column if not exists english_test text,
  add column if not exists university text,
  add column if not exists intake text,
  add column if not exists budget text,
  add column if not exists score smallint check (score between 0 and 100),
  add column if not exists next_action text,
  add column if not exists pipeline_stage text not null default 'new_enquiry'
    check (pipeline_stage in ('new_enquiry','contacted','applied','offer_received','cas_stage','visa_stage','enrolled')),
  add column if not exists is_flagged boolean not null default false,
  add column if not exists flag_reason text,
  add column if not exists flagged_by uuid,
  add column if not exists flagged_at timestamptz;

create or replace function public.staff_update_lead(
  p_lead_id uuid,
  p_phone text,
  p_email text,
  p_destination text,
  p_course text,
  p_study_level text,
  p_english_test text,
  p_source text,
  p_university text,
  p_intake text,
  p_budget text,
  p_score integer,
  p_pipeline_stage text,
  p_next_action text,
  p_notes text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;

  update public.leads set
    student_phone = nullif(trim(p_phone), ''),
    student_email = nullif(lower(trim(p_email)), ''),
    destination = nullif(trim(p_destination), ''),
    course_interest = nullif(trim(p_course), ''),
    study_level = nullif(trim(p_study_level), ''),
    english_test = nullif(trim(p_english_test), ''),
    source = nullif(trim(p_source), ''),
    university = nullif(trim(p_university), ''),
    intake = nullif(trim(p_intake), ''),
    budget = nullif(trim(p_budget), ''),
    score = case when p_score is null then null else least(greatest(p_score, 0), 100) end,
    pipeline_stage = p_pipeline_stage,
    next_action = nullif(trim(p_next_action), ''),
    notes = nullif(trim(p_notes), ''),
    updated_at = now()
  where id = p_lead_id and assigned_to = auth.uid()
  returning id into v_id;

  if v_id is null then
    raise exception 'This lead is not assigned to you' using errcode = '42501';
  end if;
  return v_id;
end;
$$;

create or replace function public.staff_flag_lead(
  p_lead_id uuid,
  p_reason text,
  p_flag boolean
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select role into v_role from public.profiles where id = auth.uid();

  if p_flag then
    update public.leads set
      is_flagged = true,
      flag_reason = nullif(trim(p_reason), ''),
      flagged_by = auth.uid(),
      flagged_at = now()
    where id = p_lead_id
      and (assigned_to = auth.uid() or v_role in ('admin','hr_manager'))
    returning id into v_id;
  else
    if v_role not in ('admin','hr_manager') then
      raise exception 'Only Admin or HR can clear a flag' using errcode = '42501';
    end if;
    update public.leads set
      is_flagged = false, flag_reason = null, flagged_by = null, flagged_at = null
    where id = p_lead_id
    returning id into v_id;
  end if;

  if v_id is null then
    raise exception 'Lead not available' using errcode = '42501';
  end if;
  return v_id;
end;
$$;

revoke all on function public.staff_update_lead(uuid,text,text,text,text,text,text,text,text,text,text,integer,text,text,text) from public, anon;
grant execute on function public.staff_update_lead(uuid,text,text,text,text,text,text,text,text,text,text,integer,text,text,text) to authenticated;
revoke all on function public.staff_flag_lead(uuid,text,boolean) from public, anon;
grant execute on function public.staff_flag_lead(uuid,text,boolean) to authenticated;

notify pgrst, 'reload schema';
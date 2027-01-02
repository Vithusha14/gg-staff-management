-- Admin-only delete for one lead or one staff account.
-- Run this once in the Supabase SQL editor.
-- The portal calls these functions. Staff and HR cannot execute a successful delete.
-- Uploaded files in Storage stay. The SQL editor cannot remove those files.

create or replace function public.gg_admin_require_admin()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid := auth.uid();
  actor_role text;
begin
  if actor is null then
    raise exception 'Sign in as an admin to delete this record.';
  end if;

  select role into actor_role
  from public.profiles
  where id = actor;

  if actor_role is distinct from 'admin' then
    raise exception 'Only an admin can delete this record.';
  end if;

  return actor;
end;
$$;

create or replace function public.gg_purge_row(
  p_table regclass,
  p_id uuid,
  p_reassign uuid,
  p_depth integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  fk record;
  child_id uuid;
  owner_columns text[] := array[
    'employee_id',
    'user_id',
    'owner_id',
    'staff_id',
    'profile_id',
    'subject_id',
    'subject_user_id'
  ];
  child_pk text;
  target_pk text;
begin
  if p_id is null or p_table is null then
    return;
  end if;

  select att.attname into target_pk
  from pg_index idx
  join pg_attribute att
    on att.attrelid = idx.indrelid
   and att.attnum = idx.indkey[0]
  where idx.indrelid = p_table
    and idx.indisprimary
    and idx.indnkeyatts = 1;

  if target_pk is null then
    raise exception 'Delete cannot continue because % has no single-column key.', p_table;
  end if;

  if p_depth > 14 then
    raise exception 'Delete stopped because related records are nested too deeply.';
  end if;

  if to_regclass('pg_temp.gg_purge_seen') is null then
    create temporary table gg_purge_seen (
      table_name text not null,
      row_id uuid not null,
      primary key (table_name, row_id)
    ) on commit drop;
  end if;

  if exists (
    select 1
    from pg_temp.gg_purge_seen
    where table_name = p_table::text
      and row_id = p_id
  ) then
    return;
  end if;

  insert into pg_temp.gg_purge_seen (table_name, row_id)
  values (p_table::text, p_id);

  for fk in
    select
      con.conrelid as child_table,
      att.attname as child_column,
      att.attnotnull as child_not_null,
      con.confdeltype as delete_rule
    from pg_constraint con
    join pg_attribute att
      on att.attrelid = con.conrelid
     and att.attnum = con.conkey[1]
    where con.contype = 'f'
      and con.confrelid = p_table
      and array_length(con.conkey, 1) = 1
      and array_length(con.confkey, 1) = 1
      and con.confkey[1] = (
        select pa.attnum
        from pg_attribute pa
        where pa.attrelid = p_table
          and pa.attname = target_pk
          and not pa.attisdropped
      )
  loop
    if fk.delete_rule = 'n' then
      execute format(
        'update %s set %I = null where %I = $1',
        fk.child_table::regclass,
        fk.child_column,
        fk.child_column
      )
      using p_id;
      continue;
    end if;

    if fk.delete_rule = 'd' then
      execute format(
        'update %s set %I = default where %I = $1',
        fk.child_table::regclass,
        fk.child_column,
        fk.child_column
      )
      using p_id;
      continue;
    end if;

    -- Composite keys, such as chat_channel_members (channel_id, user_id),
    -- are deleted by the foreign-key column. They are not purged as if the
    -- first key column were a row id.
    child_pk := null;
    select att.attname into child_pk
    from pg_index idx
    join pg_attribute att
      on att.attrelid = idx.indrelid
     and att.attnum = idx.indkey[0]
    where idx.indrelid = fk.child_table
      and idx.indisprimary
      and idx.indnkeyatts = 1
      and att.atttypid = 'uuid'::regtype;

    if p_reassign is not null
       and fk.child_not_null
       and not (fk.child_column = any (owner_columns))
       and fk.child_table <> 'public.profiles'::regclass then
      execute format(
        'update %s set %I = $1 where %I = $2',
        fk.child_table::regclass,
        fk.child_column,
        fk.child_column
      )
      using p_reassign, p_id;
      continue;
    end if;

    if not fk.child_not_null and p_reassign is not null and fk.delete_rule <> 'c' then
      execute format(
        'update %s set %I = null where %I = $1',
        fk.child_table::regclass,
        fk.child_column,
        fk.child_column
      )
      using p_id;
      continue;
    end if;

    if child_pk is null then
      execute format(
        'delete from %s where %I = $1',
        fk.child_table::regclass,
        fk.child_column
      )
      using p_id;
      continue;
    end if;

    for child_id in execute format(
      'select %I from %s where %I = $1',
      child_pk,
      fk.child_table::regclass,
      fk.child_column
    )
    using p_id
    loop
      perform public.gg_purge_row(fk.child_table::regclass, child_id, p_reassign, p_depth + 1);
    end loop;
  end loop;

  execute format('delete from %s where %I = $1', p_table, target_pk) using p_id;
end;
$$;

create or replace function public.admin_delete_lead(p_lead_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid;
  lead_name text;
  student_id uuid;
  student_role text;
begin
  actor := public.gg_admin_require_admin();

  if p_lead_id is null then
    raise exception 'Invalid lead.';
  end if;

  select student_name, student_user_id
    into lead_name, student_id
  from public.leads
  where id = p_lead_id;

  if lead_name is null and not exists (select 1 from public.leads where id = p_lead_id) then
    raise exception 'Lead not found.';
  end if;

  perform public.gg_purge_row('public.leads'::regclass, p_lead_id, null, 0);

  if student_id is not null then
    select role into student_role
    from public.profiles
    where id = student_id;

    if student_role = 'student' then
      perform public.gg_purge_row('public.profiles'::regclass, student_id, actor, 0);
      delete from auth.users where id = student_id;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'name', coalesce(nullif(btrim(lead_name), ''), 'Lead')
  );
end;
$$;

create or replace function public.admin_delete_staff(p_staff_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  actor uuid;
  staff_role text;
  staff_name text;
begin
  actor := public.gg_admin_require_admin();

  if p_staff_id is null then
    raise exception 'Invalid staff account.';
  end if;

  if p_staff_id = actor then
    raise exception 'You cannot delete your own admin account.';
  end if;

  select
    role,
    nullif(btrim(concat_ws(' ', first_name, last_name)), '')
    into staff_role, staff_name
  from public.profiles
  where id = p_staff_id;

  if staff_role is null then
    raise exception 'Staff account not found.';
  end if;

  if staff_role not in ('staff', 'hr_manager') then
    raise exception 'Only staff and HR accounts can be deleted.';
  end if;

  perform public.gg_purge_row('public.profiles'::regclass, p_staff_id, actor, 0);
  delete from auth.users where id = p_staff_id;

  return jsonb_build_object(
    'ok', true,
    'name', coalesce(staff_name, 'Staff member')
  );
end;
$$;

revoke all on function public.gg_admin_require_admin() from public, anon, authenticated;
revoke all on function public.gg_purge_row(regclass, uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.admin_delete_lead(uuid) from public, anon;
revoke all on function public.admin_delete_staff(uuid) from public, anon;

grant execute on function public.admin_delete_lead(uuid) to authenticated;
grant execute on function public.admin_delete_staff(uuid) to authenticated;

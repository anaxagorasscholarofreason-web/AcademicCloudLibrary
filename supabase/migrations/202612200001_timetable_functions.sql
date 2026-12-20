-- Requires 202612190002_user_timetables.sql

-- 1) Create the user's timetable once, seeding starter classes in the same transaction.
create or replace function public.ensure_timetable(p_starter jsonb default '[]'::jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_timetable uuid;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_starter) is distinct from 'array' then
    raise exception 'p_starter must be a JSON array' using errcode = '22023';
  end if;

  insert into public.timetables (user_id)
  values (v_user)
  on conflict (user_id) do nothing
  returning id into v_timetable;

  if v_timetable is not null then
    insert into public.timetable_sessions
      (timetable_id, user_id, title, professor, day, date, start_time, end_time, module, type, room, module_id)
    select v_timetable, v_user,
           t.item->>'title', t.item->>'professor', t.item->>'day', coalesce(t.item->>'date', ''),
           t.item->>'start_time', t.item->>'end_time', t.item->>'module', t.item->>'type',
           coalesce(t.item->>'room', ''), t.item->>'module_id'
    from jsonb_array_elements(p_starter) as t(item);
    return v_timetable;
  end if;

  select id into v_timetable from public.timetables where user_id = v_user;
  return v_timetable;
end;
$$;

-- 2) Replace all of the user's sessions atomically, with a stale-save guard.
create or replace function public.save_timetable(p_sessions jsonb, p_expected_updated_at text default null)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_timetable uuid;
  v_current timestamptz;
  v_new timestamptz;
begin
  if v_user is null then
    raise exception 'Not authenticated' using errcode = '28000';
  end if;
  if jsonb_typeof(p_sessions) is distinct from 'array' then
    raise exception 'p_sessions must be a JSON array' using errcode = '22023';
  end if;

  insert into public.timetables (user_id) values (v_user) on conflict (user_id) do nothing;
  select id, updated_at into v_timetable, v_current
    from public.timetables where user_id = v_user for update;

  if p_expected_updated_at is not null and v_current <> p_expected_updated_at::timestamptz then
    raise exception 'timetable_changed_elsewhere' using errcode = '40001';
  end if;

  delete from public.timetable_sessions where timetable_id = v_timetable;

  insert into public.timetable_sessions
    (timetable_id, user_id, title, professor, day, date, start_time, end_time, module, type, room, module_id)
  select v_timetable, v_user,
         t.item->>'title', t.item->>'professor', t.item->>'day', coalesce(t.item->>'date', ''),
         t.item->>'start_time', t.item->>'end_time', t.item->>'module', t.item->>'type',
         coalesce(t.item->>'room', ''), t.item->>'module_id'
  from jsonb_array_elements(p_sessions) as t(item);

  update public.timetables set updated_at = clock_timestamp() where id = v_timetable
  returning updated_at into v_new;
  return v_new::text;
end;
$$;

revoke all on function public.ensure_timetable(jsonb) from public, anon;
revoke all on function public.save_timetable(jsonb, text) from public, anon;
grant execute on function public.ensure_timetable(jsonb) to authenticated;
grant execute on function public.save_timetable(jsonb, text) to authenticated;

create table if not exists public.timetables (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timetables_id_user_id_unique unique (id, user_id)
);

create table if not exists public.timetable_sessions (
  id uuid primary key default gen_random_uuid(),
  timetable_id uuid not null references public.timetables(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text,
  professor text,
  day text not null,
  date text not null default '',
  start_time text not null,
  end_time text not null,
  module text not null,
  type text not null,
  room text not null default '',
  module_id text not null,
  created_at timestamptz not null default now(),
  constraint timetable_sessions_owner_matches foreign key (timetable_id, user_id) references public.timetables(id, user_id) on delete cascade,
  constraint timetable_session_day_valid check (day in ('MON','TUE','WED','THU','FRI','SAT','SUN')),
  constraint timetable_session_time_valid check (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and start_time < end_time)
);

create index if not exists timetable_sessions_timetable_day on public.timetable_sessions(timetable_id, day, start_time);
alter table public.timetables enable row level security;
alter table public.timetable_sessions enable row level security;

drop policy if exists "Users manage own timetable" on public.timetables;
create policy "Users manage own timetable" on public.timetables for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Users manage own timetable sessions" on public.timetable_sessions;
create policy "Users manage own timetable sessions" on public.timetable_sessions for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on public.timetables to authenticated;
grant select, insert, update, delete on public.timetable_sessions to authenticated;

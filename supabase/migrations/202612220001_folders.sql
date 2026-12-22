create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  module_id text not null,
  section text not null,
  number integer not null check (number >= 2),
  label text not null check (char_length(label) between 1 and 120),
  folder_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, folder_id),
  unique (user_id, module_id, section, number)
);
create index if not exists folders_owner_module_section_idx on public.folders(user_id, module_id, section);
alter table public.folders enable row level security;
drop policy if exists "Users read own folders" on public.folders;
create policy "Users read own folders" on public.folders for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users create own folders" on public.folders;
create policy "Users create own folders" on public.folders for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Users rename own folders" on public.folders;
create policy "Users rename own folders" on public.folders for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.folders from anon, authenticated;
grant select on public.folders to authenticated;
grant insert (user_id, module_id, section, number, label, folder_id) on public.folders to authenticated;
grant update (label) on public.folders to authenticated;
grant select, insert, update, delete on public.folders to service_role;
grant select on public.timetable_sessions to service_role;

create or replace function public.validate_saved_folder()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  slug text;
begin
  slug := regexp_replace(lower(new.section), '[^a-z0-9]+', '-', 'g');
  if new.folder_id <> new.module_id || '-' || slug || '-' || lpad(new.number::text, 2, '0') or not exists (
    select 1 from public.timetable_sessions s
    where s.user_id = new.user_id and s.module_id = new.module_id
      and (case when s.type in ('Lecture', 'Cours') then 'Lectures' when s.type = 'Project' then 'Projects' else s.type end) = new.section
  ) then
    raise exception 'Folder does not belong to your timetable.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists folders_validate_timetable on public.folders;
create trigger folders_validate_timetable before insert or update of user_id, module_id, section, number, folder_id on public.folders
for each row execute function public.validate_saved_folder();

create or replace function public.validate_document_folder()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  expected_section text;
  expected_folder text;
begin
  expected_section := new.section;
  expected_folder := new.module_id || '-' || regexp_replace(lower(expected_section), '[^a-z0-9]+', '-', 'g') || '-01';
  if not exists (
    select 1 from public.timetable_sessions s
    where s.user_id = new.user_id and s.module_id = new.module_id
      and (case when s.type in ('Lecture', 'Cours') then 'Lectures' when s.type = 'Project' then 'Projects' else s.type end) = expected_section
  ) or (new.folder_id <> expected_folder and not exists (
    select 1 from public.folders f where f.user_id = new.user_id and f.module_id = new.module_id
      and f.section = expected_section and f.folder_id = new.folder_id
  )) then
    raise exception 'Document folder does not belong to your timetable.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists documents_validate_folder on public.documents;
create trigger documents_validate_folder before insert or update of user_id, module_id, section, folder_id on public.documents
for each row execute function public.validate_document_folder();

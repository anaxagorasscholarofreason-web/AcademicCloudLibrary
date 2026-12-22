-- Documents belong to the module, section and generated folder derived from the owner's confirmed timetable.
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  module_id text not null,
  section text not null,
  folder_id text not null,
  name text not null check (char_length(name) between 1 and 180),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  r2_key text not null unique,
  status text not null default 'pending' check (status in ('pending', 'ready')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists documents_user_id_idx on public.documents(user_id);
create index if not exists documents_folder_idx on public.documents(user_id, folder_id);
alter table public.documents enable row level security;

drop policy if exists "Users read own documents" on public.documents;
create policy "Users read own documents" on public.documents for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users update own documents" on public.documents;
create policy "Users update own documents" on public.documents for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.documents from anon, authenticated;
grant select on public.documents to authenticated;
grant update (name, module_id, section, folder_id) on public.documents to authenticated;

create or replace function public.validate_document_folder()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  expected_section text;
  expected_folder text;
begin
  expected_section := case when new.section = 'Lectures' then 'Lectures' else new.section end;
  expected_folder := new.module_id || '-' || regexp_replace(lower(expected_section), '[^a-z0-9]+', '-', 'g') || '-01';
  if new.folder_id <> expected_folder or not exists (
    select 1 from public.timetable_sessions s
    where s.user_id = new.user_id and s.module_id = new.module_id
      and (case when s.type in ('Lecture', 'Cours') then 'Lectures' when s.type = 'Project' then 'Projects' else s.type end) = expected_section
  ) then
    raise exception 'Document folder does not belong to your timetable.' using errcode = '23514';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists documents_validate_folder on public.documents;
create trigger documents_validate_folder before insert or update of user_id, module_id, section, folder_id on public.documents
for each row execute function public.validate_document_folder();

create or replace function public.touch_document_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists documents_touch_updated_at on public.documents;
create trigger documents_touch_updated_at before update on public.documents
for each row execute function public.touch_document_updated_at();

-- Stale pending upload query for later cleanup:
-- select id, r2_key from public.documents where status = 'pending' and created_at < now() - interval '24 hours';

grant select, insert, update, delete on table public.documents to service_role;
grant select on table public.timetable_sessions to service_role;

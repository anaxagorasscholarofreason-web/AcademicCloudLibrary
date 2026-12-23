alter table public.documents
  add column if not exists part text not null default 'series';

update public.documents set part = 'series' where part is null;
alter table public.documents alter column part set default 'series';
alter table public.documents alter column part set not null;

alter table public.documents drop constraint if exists documents_part_check;
alter table public.documents add constraint documents_part_check check (part in ('series', 'solution'));

grant update (part) on public.documents to authenticated;

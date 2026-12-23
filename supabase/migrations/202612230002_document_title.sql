alter table public.documents add column if not exists title text;
alter table public.documents drop constraint if exists documents_title_length_check;
alter table public.documents add constraint documents_title_length_check check (title is null or char_length(title) between 1 and 180);
grant update (title) on public.documents to authenticated;

update public.documents
set title = name
where title is null
  and name <> split_part(r2_key, '/', 4);

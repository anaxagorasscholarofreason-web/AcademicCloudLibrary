alter table public.profiles
  add column if not exists username text unique,
  add column if not exists bio text,
  add column if not exists banner_url text,
  add column if not exists socials jsonb not null default '{}'::jsonb;

alter table public.profiles drop constraint if exists profiles_username_format;
alter table public.profiles add constraint profiles_username_format
  check (username is null or username ~ '^[a-z0-9_]{3,20}$');
alter table public.profiles drop constraint if exists profiles_bio_length;
alter table public.profiles add constraint profiles_bio_length
  check (bio is null or char_length(bio) <= 300);

update public.profiles p
set banner_url = u.raw_user_meta_data->>'banner_url'
from auth.users u
where p.id = u.id and p.banner_url is null;

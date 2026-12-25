-- True when the signed-in user has a password (Google-only users do not).
-- Returns only a boolean for the caller's own account.
create or replace function public.has_password()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select encrypted_password <> '' from auth.users where id = auth.uid()), false)
$$;

revoke all on function public.has_password() from public, anon;
grant execute on function public.has_password() to authenticated;

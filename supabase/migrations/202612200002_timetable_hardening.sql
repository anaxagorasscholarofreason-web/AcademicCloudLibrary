-- Requires 202612190002_user_timetables.sql
-- Remove default privileges that the timetable feature does not need.

revoke all on table public.timetables from anon;
revoke all on table public.timetable_sessions from anon;

revoke truncate, references, trigger on table public.timetables from authenticated;
revoke truncate, references, trigger on table public.timetable_sessions from authenticated;

-- Watch log: a fourth rating, "okay". Existing ratings stay as they are.
-- Safe to run more than once.

begin;

alter table public.watch_entries drop constraint if exists watch_entries_rating_check;
alter table public.watch_entries
  add constraint watch_entries_rating_check check (rating in ('loved', 'liked', 'okay', 'disliked'));

commit;

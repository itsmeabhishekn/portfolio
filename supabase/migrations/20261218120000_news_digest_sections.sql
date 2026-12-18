-- Tech news: sections (your field, AI, Talk of the day), the AI radar
-- (new models, leaderboards, trending models, crypto prices) and the list of
-- stories Gemini left out, with its reasons. Safe to run more than once.

begin;

alter table public.news_digests
  -- New models, leaderboards, trending open models and prices. Numbers from public APIs.
  add column if not exists radar jsonb,
  -- [{ "title", "source", "url", "verdict", "reason" }]: what was left out, and why.
  add column if not exists rejected jsonb not null default '[]'::jsonb;

alter table public.news_items
  add column if not exists section text not null default 'field';

alter table public.news_items drop constraint if exists news_items_section_check;
alter table public.news_items
  add constraint news_items_section_check check (section in ('field', 'ai', 'talk'));

-- Talk of the day adds Gaming, Crypto and Gadgets.
alter table public.news_items drop constraint if exists news_items_tag_check;
alter table public.news_items
  add constraint news_items_tag_check
  check (tag in ('Release', 'AI', 'Security', 'Career', 'Industry', 'Engineering', 'Gaming', 'Crypto', 'Gadgets'));

-- The earlier version took five arguments; the worker now sends seven.
drop function if exists public.news_save_digest(date, text, text, jsonb, jsonb);

create or replace function public.news_save_digest(
  p_day date,
  p_tldr text,
  p_ai_model text,
  p_sources jsonb,
  p_radar jsonb,
  p_rejected jsonb,
  p_items jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  saved integer;
begin
  insert into public.news_digests (day, tldr, ai_model, sources, radar, rejected, item_count, updated_at)
  values (
    p_day, p_tldr, p_ai_model, coalesce(p_sources, '[]'::jsonb), p_radar,
    coalesce(p_rejected, '[]'::jsonb), jsonb_array_length(p_items), now()
  )
  on conflict (day) do update
    set tldr = excluded.tldr,
        ai_model = excluded.ai_model,
        sources = excluded.sources,
        radar = excluded.radar,
        rejected = excluded.rejected,
        item_count = excluded.item_count,
        updated_at = now();

  delete from public.news_items where day = p_day;

  insert into public.news_items (
    day, rank, section, title, url, source, published_at, excerpt, summary, why_it_matters,
    interview_angle, tag, terms, score, points, comments, comments_url
  )
  select
    p_day,
    (item ->> 'rank')::smallint,
    coalesce(item ->> 'section', 'field'),
    item ->> 'title',
    item ->> 'url',
    item ->> 'source',
    (item ->> 'published_at')::timestamptz,
    coalesce(item ->> 'excerpt', ''),
    coalesce(item ->> 'summary', ''),
    coalesce(item ->> 'why_it_matters', ''),
    coalesce(item ->> 'interview_angle', ''),
    item ->> 'tag',
    coalesce(item -> 'terms', '[]'::jsonb),
    coalesce((item ->> 'score')::real, 0),
    (item ->> 'points')::integer,
    (item ->> 'comments')::integer,
    item ->> 'comments_url'
  from jsonb_array_elements(p_items) as item;

  get diagnostics saved = row_count;
  return saved;
end;
$$;

revoke all on function public.news_save_digest(date, text, text, jsonb, jsonb, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.news_save_digest(date, text, text, jsonb, jsonb, jsonb, jsonb) to service_role;

commit;

-- Check: should list radar and rejected.
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'news_digests' and column_name in ('radar', 'rejected');

-- Undo, one line:  drop function if exists public.ng_reveal_many(text[]);
--
-- Handover for project nqvloooqjaxdhyasmlvr. Paste the whole file into the Supabase SQL editor,
-- or run it with a connection that can create functions. It creates one function and grants it to
-- signed-in callers. It changes no table and no row.
--
-- Why: ng_reveal(p_item) answers one item. A fifty-question interview collection therefore made
-- fifty POSTs, each with its own OPTIONS preflight, all inside one 8ms window - measured on
-- pages.dev 2026-12-10 at 390x844 DPR 2, entry index-DmvEdBEQ.js: a hundred round trips draining
-- for two and a half seconds and a 2,050ms main-thread task, on a page whose explanations were
-- already in the served HTML. This is the one call that replaces them.
--
-- Permission model: security invoker, so it runs as the caller and can only do what the caller can
-- already do. It wraps public.ng_reveal rather than reading the key table, so nothing about that
-- table is exposed and any policy ng_reveal applies still applies. Signed-out callers get nothing.
--
-- Verified after applying: signed in as the canary, one call for fifty ids returns fifty rows with
-- c, w and j populated; signed out, the same call returns nothing.

create or replace function public.ng_reveal_many(p_items text[])
returns table (item text, c int, w text, j text)
language sql
stable
security invoker
as $$
  select i as item,
         (x.r->>'c')::int as c,
         x.r->>'w' as w,
         x.r->>'j' as j
  from unnest(p_items) as i
  cross join lateral (select public.ng_reveal(i) as r) x
  where x.r is not null;
$$;

revoke all on function public.ng_reveal_many(text[]) from public, anon;
grant execute on function public.ng_reveal_many(text[]) to authenticated;

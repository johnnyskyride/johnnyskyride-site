-- Mini-game Top 10s (one per game: Bunny Skyride, Donkey Dash, ...). Public can read each game's top 10 only;
-- writes only via submit_game_score(), and only for signed-in members.
-- Updated 2026-12-07: only signed-in members can save, always under their own member profile name (migration game_scores_members_only).
-- Updated 2026-12-09: per-game boards. New column game (default 'bunny-skyride'; old rows backfilled to it), score cap
-- raised to 99999 at the table level with per-game caps in the function, top 10 per game, and
-- submit_game_score(p_score, p_game default 'bunny-skyride') with a whitelist of games (migration game_scores_per_game).
create table public.game_scores (
  id bigint generated always as identity primary key,
  name text not null check (char_length(name) between 1 and 16),
  score integer not null check (score between 1 and 99999),    -- per-game caps live in submit_game_score
  created_at timestamptz not null default now(),
  user_id uuid references auth.users(id) on delete set null,   -- the member who saved it (null for rows from before 2026-12-07 that could not be matched)
  game text not null default 'bunny-skyride' constraint game_scores_game_check check (game ~ '^[a-z0-9-]{1,32}$')   -- e.g. 'bunny-skyride', 'donkey-dash'
);
create index game_scores_rank_idx on public.game_scores (game, score desc, created_at asc, id asc);
create index game_scores_name_time_idx on public.game_scores (lower(name), created_at desc);
create index game_scores_user_time_idx on public.game_scores (user_id, created_at desc);

alter table public.game_scores enable row level security;

-- Ids of the current top 10 of every game (SECURITY DEFINER so the policy does not recurse into itself).
create function public.game_scores_top_ids()
returns setof bigint
language sql stable security definer set search_path = ''
as $$
  select id from (
    select id, row_number() over (partition by game order by score desc, created_at asc, id asc) as rn
    from public.game_scores
  ) s where rn <= 10
$$;
revoke all on function public.game_scores_top_ids() from public;
grant execute on function public.game_scores_top_ids() to anon, authenticated;

create policy "public reads top 10" on public.game_scores
  for select to anon, authenticated
  using (id in (select public.game_scores_top_ids()));

-- user_id is not readable through the API.
revoke all on public.game_scores from anon, authenticated;
grant select (id, name, score, created_at, game) on public.game_scores to anon, authenticated;

-- Save a score for the signed-in member. The name comes from their profile, never from the client.
-- Calls without p_game (older pages) count as Bunny Skyride.
create function public.submit_game_score(p_score integer, p_game text default 'bunny-skyride')
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid;
  nm text;
  norm text;
  bad text;
  rid bigint;
  maxs integer;
begin
  uid := auth.uid();
  if uid is null then
    raise exception 'sign_in_required' using errcode = 'P0001';
  end if;
  -- valid games and their highest allowed score (add a line here for each new game)
  maxs := case coalesce(p_game, '')
    when 'bunny-skyride' then 500
    when 'donkey-dash' then 99999
    else null end;
  if maxs is null then
    raise exception 'invalid_game' using errcode = 'P0001';
  end if;
  if p_score is null or p_score < 1 or p_score > maxs then
    raise exception 'invalid_score' using errcode = 'P0001';
  end if;

  -- the name always comes from the signed-in member's own profile (the owner has no members row)
  if public.is_owner() then
    nm := '×ＭΛＮ×ｂΞｉｎｇ×';
  else
    select coalesce(nullif(btrim(m.name), ''), m.handle) into nm
    from public.members m
    where public.jwt_email() <> '' and lower(m.email) = public.jwt_email()
    order by m.created_at asc nulls last
    limit 1;
  end if;

  -- strip control, zero-width and bidi characters; collapse whitespace; trim; clip to 16 characters
  nm := regexp_replace(coalesce(nm, ''), '[[:cntrl:]\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', '', 'g');
  nm := btrim(regexp_replace(nm, '\s+', ' ', 'g'));
  nm := btrim(left(nm, 16));
  if char_length(nm) < 1 then
    raise exception 'profile_required' using errcode = 'P0001';
  end if;

  -- basic profanity filter: lowercase, undo common look-alikes, keep letters only
  norm := regexp_replace(translate(lower(nm), '013457@$!', 'oieastasi'), '[^a-z]', '', 'g');
  foreach bad in array array['fuck','shit','cunt','nigger','nigga','faggot','bitch','whore','slut','rapist','nazi','retard'] loop
    if position(bad in norm) > 0 then
      raise exception 'name_not_allowed' using errcode = 'P0001';
    end if;
  end loop;

  -- rate limits: 3 per member per minute, 30 in total per minute (across all games)
  perform pg_advisory_xact_lock(hashtext('game_scores_submit'));
  if (select count(*) from public.game_scores where user_id = uid and created_at > now() - interval '1 minute') >= 3
     or (select count(*) from public.game_scores where created_at > now() - interval '1 minute') >= 30 then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  insert into public.game_scores (name, score, user_id, game) values (nm, p_score, uid, p_game) returning id into rid;
  return jsonb_build_object('id', rid, 'name', nm, 'score', p_score, 'game', p_game);
end $$;
revoke all on function public.submit_game_score(integer, text) from public, anon;
grant execute on function public.submit_game_score(integer, text) to authenticated;

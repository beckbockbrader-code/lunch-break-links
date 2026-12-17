-- Lunch Break Links database.
-- Paste all of this into Supabase: SQL Editor > New query > Run. Safe to run again.

-- Players. `player` is a secret id kept in each browser; `tag` is its public id.
create table if not exists public.players (
  player uuid primary key,
  tag uuid not null unique,
  created_at timestamptz not null default now()
);

-- One checked round per player per day. `shots` is the replay.
create table if not exists public.scores (
  id bigint generated always as identity primary key,
  day date not null,
  player uuid not null references public.players (player),
  tag uuid not null,
  name text not null check (char_length(name) between 1 and 16),
  total int not null check (total between 9 and 90),
  par int not null,
  holes int[] not null check (array_length(holes, 1) = 9),
  shots jsonb not null,
  created_at timestamptz not null default now(),
  unique (day, player)
);
create index if not exists scores_day_total on public.scores (day, total, created_at);

create table if not exists public.leagues (
  code text primary key check (code ~ '^[A-Z2-9]{6}$'),
  name text not null check (char_length(name) between 1 and 32),
  owner uuid not null references public.players (player),
  created_at timestamptz not null default now()
);
create table if not exists public.league_members (
  code text not null references public.leagues (code) on delete cascade,
  tag uuid not null references public.players (tag),
  joined_at timestamptz not null default now(),
  primary key (code, tag)
);
create index if not exists league_members_tag on public.league_members (tag);

-- Rounds posted per network per day, to slow down anyone flooding the board.
create table if not exists public.submit_log (
  ip_hash text not null,
  day date not null,
  n int not null default 0,
  primary key (ip_hash, day)
);

-- Lock everything down; the API only reaches what is granted below.
alter table public.players enable row level security;
alter table public.scores enable row level security;
alter table public.leagues enable row level security;
alter table public.league_members enable row level security;
alter table public.submit_log enable row level security;
revoke all on public.players, public.scores, public.leagues, public.league_members, public.submit_log from anon, authenticated;

-- Anyone can read the scoreboard, but not the secret player id or the replays.
drop policy if exists "anyone can read scores" on public.scores;
create policy "anyone can read scores" on public.scores for select using (true);
grant select (id, day, tag, name, total, par, holes, created_at) on public.scores to anon, authenticated;

/* ---------- helpers ---------- */
create or replace function public._player_tag(p_player uuid, p_tag uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  insert into players (player, tag) values (p_player, p_tag) on conflict (player) do nothing;
  select tag into v from players where player = p_player;
  return v;
end $$;

create or replace function public._clean_name(p text, maxlen int) returns text
language plpgsql immutable as $$
declare v text := btrim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', '', 'g'), '\s+', ' ', 'g'));
begin
  if char_length(v) < 1 or char_length(v) > maxlen then raise exception 'Names need 1 to % characters', maxlen; end if;
  return v;
end $$;

/* ---------- posting a round (only the submit-round server function may call this) ---------- */
create or replace function public.record_round(
  p_day date, p_player uuid, p_tag uuid, p_name text, p_holes int[], p_par int, p_shots jsonb, p_ip_hash text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'utc')::date;
  v_tag uuid; v_n int; v_total int; v_rank int;
begin
  -- Courses change at each player's local midnight, so allow one day either side of UTC.
  if p_day < today - 1 or p_day > today + 1 then raise exception 'That course is not open right now'; end if;
  p_name := _clean_name(p_name, 16);
  insert into submit_log (ip_hash, day, n) values (p_ip_hash, p_day, 1)
    on conflict (ip_hash, day) do update set n = submit_log.n + 1 returning n into v_n;
  if v_n > 80 then raise exception 'Too many rounds from this network today'; end if;
  v_tag := _player_tag(p_player, p_tag);
  select sum(h) into v_total from unnest(p_holes) h;
  insert into scores (day, player, tag, name, total, par, holes, shots)
    values (p_day, p_player, v_tag, p_name, v_total, p_par, p_holes, p_shots)
    on conflict (day, player) do nothing;   -- first round of the day counts
  select total into v_total from scores where day = p_day and player = p_player;
  select count(*) + 1 into v_rank from scores where day = p_day and total < v_total;
  return json_build_object('total', v_total, 'rank', v_rank, 'tag', v_tag);
end $$;

/* ---------- replays: open once you have posted that day's round, or after the day is over ---------- */
create or replace function public.get_replay(p_player uuid, p_day date, p_tag uuid) returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if p_day >= (now() at time zone 'utc')::date - 1
     and not exists (select 1 from scores where day = p_day and player = p_player) then
    return null;
  end if;
  return (select json_build_object('name', name, 'total', total, 'par', par, 'shots', shots)
          from scores where day = p_day and tag = p_tag);
end $$;

/* ---------- leagues ---------- */
create or replace function public.create_league(p_player uuid, p_tag uuid, p_name text) returns json
language plpgsql security definer set search_path = public as $$
declare v_tag uuid; v_code text; v_name text := _clean_name(p_name, 32);
begin
  v_tag := _player_tag(p_player, p_tag);
  if (select count(*) from leagues where owner = p_player) >= 10 then raise exception 'You can make up to 10 leagues'; end if;
  loop
    select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
      into v_code from generate_series(1, 6);
    insert into leagues (code, name, owner) values (v_code, v_name, p_player) on conflict do nothing;
    exit when found;
  end loop;
  insert into league_members (code, tag) values (v_code, v_tag);
  return json_build_object('code', v_code, 'name', v_name);
end $$;

create or replace function public.join_league(p_player uuid, p_tag uuid, p_code text) returns json
language plpgsql security definer set search_path = public as $$
declare v_tag uuid; v_name text;
begin
  select name into v_name from leagues where code = upper(btrim(p_code));
  if v_name is null then raise exception 'No league has that code'; end if;
  v_tag := _player_tag(p_player, p_tag);
  if (select count(*) from league_members where tag = v_tag) >= 30 then raise exception 'You can be in up to 30 leagues'; end if;
  insert into league_members (code, tag) values (upper(btrim(p_code)), v_tag) on conflict do nothing;
  return json_build_object('code', upper(btrim(p_code)), 'name', v_name);
end $$;

create or replace function public.leave_league(p_player uuid, p_code text) returns void
language sql security definer set search_path = public as $$
  delete from league_members where code = upper(btrim(p_code))
    and tag = (select tag from players where player = p_player);
$$;

create or replace function public.league_info(p_code text) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('code', l.code, 'name', l.name,
    'members', (select count(*) from league_members m where m.code = l.code))
  from leagues l where l.code = upper(btrim(p_code));
$$;

create or replace function public.league_board(p_code text, p_day date)
returns table (name text, total int, par int, tag uuid)
language sql stable security definer set search_path = public as $$
  select s.name, s.total, s.par, s.tag
  from scores s join league_members m on m.tag = s.tag and m.code = upper(btrim(p_code))
  where s.day = p_day
  order by s.total, s.created_at
  limit 200;
$$;

/* ---------- who may call what ---------- */
revoke all on function public._player_tag(uuid, uuid) from public, anon, authenticated;
revoke all on function public.record_round(date, uuid, uuid, text, int[], int, jsonb, text) from public, anon, authenticated;
grant execute on function public.record_round(date, uuid, uuid, text, int[], int, jsonb, text) to service_role;
revoke all on function public.get_replay(uuid, date, uuid) from public;
revoke all on function public.create_league(uuid, uuid, text) from public;
revoke all on function public.join_league(uuid, uuid, text) from public;
revoke all on function public.leave_league(uuid, text) from public;
revoke all on function public.league_info(text) from public;
revoke all on function public.league_board(text, date) from public;
grant execute on function public.get_replay(uuid, date, uuid) to anon, authenticated;
grant execute on function public.create_league(uuid, uuid, text) to anon, authenticated;
grant execute on function public.join_league(uuid, uuid, text) to anon, authenticated;
grant execute on function public.leave_league(uuid, text) to anon, authenticated;
grant execute on function public.league_info(text) to anon, authenticated;
grant execute on function public.league_board(text, date) to anon, authenticated;

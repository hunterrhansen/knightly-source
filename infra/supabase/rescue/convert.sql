-- Turns the old Knightly schema (restored in public) into knightly_data.records.
-- Old integer game IDs become "source:source_id"; empty columns are left out.
begin;
create function pg_temp.tidy(j jsonb, variadic drop_keys text[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(j)
  where value <> 'null' and key <> all (drop_keys)
$$;
create temp table game_keys on commit drop as
  select g.id, g.user_id, u.clerk_id as owner_id, g.source || ':' || g.source_id as game
  from public.games g join public.users u on u.id = g.user_id;
create unique index on game_keys (id);

insert into knightly_data.records (owner_id, kind, id, updated_at, data)
select k.owner_id, 'game', k.game, coalesce(a.analyzed_at, g.imported_at)::timestamptz,
  pg_temp.tidy(to_jsonb(g), 'id', 'user_id')
  || jsonb_build_object('moves', coalesce((
       select jsonb_agg(pg_temp.tidy(to_jsonb(m), 'game_id', 'user_id') order by m.ply)
       from public.moves m where m.game_id = g.id), '[]'))
  || coalesce((select jsonb_build_object('lines', jsonb_agg(
       pg_temp.tidy(to_jsonb(l), 'game_id', 'user_id') order by l.ply, l.depth))
       from public.engine_lines l where l.game_id = g.id having count(*) > 0), '{}')
  || case when a.game_id is null then '{}'
       else jsonb_build_object('analysis', pg_temp.tidy(to_jsonb(a), 'game_id', 'user_id')) end
from public.games g join game_keys k on k.id = g.id
left join public.game_analysis a on a.game_id = g.id;

insert into knightly_data.records (owner_id, kind, id, updated_at, data)
select k.owner_id, 'mistake_card', k.game || '/' || c.ply,
  greatest(c.added_at::timestamptz, c.last_reviewed_at::timestamptz,
           c.suspended_at::timestamptz, c.mastered_at::timestamptz),
  pg_temp.tidy(to_jsonb(c), 'game_id', 'user_id', 'fsrs')
    || jsonb_build_object('game', k.game)
    || case when c.fsrs is null then '{}' else jsonb_build_object('fsrs', c.fsrs::jsonb) end
from public.cards c join game_keys k on k.id = c.game_id
union all
select k.owner_id, 'threat_card', k.game || '/' || c.ply,
  greatest(c.added_at::timestamptz, (
    select max(r.reviewed_at::timestamptz) from public.threat_reviews r
    where r.game_id = c.game_id and r.ply = c.ply)),
  pg_temp.tidy(to_jsonb(c), 'game_id', 'user_id', 'fsrs')
    || jsonb_build_object('game', k.game)
    || case when c.fsrs is null then '{}' else jsonb_build_object('fsrs', c.fsrs::jsonb) end
from public.threat_cards c join game_keys k on k.id = c.game_id
union all
select k.owner_id, 'card_review', 'legacy:card_review:' || r.id, r.reviewed_at::timestamptz,
  pg_temp.tidy(to_jsonb(r), 'id', 'game_id', 'user_id') || jsonb_build_object('game', k.game)
from public.card_reviews r join game_keys k on k.id = r.game_id
union all
select k.owner_id, 'threat_review', 'legacy:threat_review:' || r.id, r.reviewed_at::timestamptz,
  pg_temp.tidy(to_jsonb(r), 'id', 'game_id', 'user_id') || jsonb_build_object('game', k.game)
from public.threat_reviews r join game_keys k on k.id = r.game_id
union all
select k.owner_id, 'unannounced_answer', 'legacy:unannounced_answer:' || r.id, r.answered_at::timestamptz,
  pg_temp.tidy(to_jsonb(r), 'id', 'game_id', 'user_id') || jsonb_build_object('game', k.game)
from public.unannounced_answers r join game_keys k on k.id = r.game_id
union all
select k.owner_id, 'game_review', 'legacy:game_review:' || k.game, r.reviewed_at::timestamptz,
  pg_temp.tidy(to_jsonb(r), 'game_id', 'user_id') || jsonb_build_object('game', k.game)
from public.game_reviews r join game_keys k on k.id = r.game_id
union all
select u.clerk_id, 'puzzle_attempt', 'legacy:puzzle_attempt:' || p.id, p.attempted_at::timestamptz,
  pg_temp.tidy(to_jsonb(p), 'id', 'user_id', 'family_game_id')
    || case when k.game is null then '{}' else jsonb_build_object('family_game', k.game) end
from public.puzzle_attempts p join public.users u on u.id = p.user_id
left join game_keys k on k.id = p.family_game_id and k.user_id = p.user_id
union all
select u.clerk_id, 'day', d.day, d.updated_at::timestamptz, pg_temp.tidy(to_jsonb(d), 'user_id', 'updated_at')
from public.daily_activity d join public.users u on u.id = d.user_id
union all
select u.clerk_id, 'setting', s.key, s.updated_at::timestamptz, pg_temp.tidy(to_jsonb(s), 'user_id', 'updated_at')
from public.settings s join public.users u on u.id = s.user_id
union all
select u.clerk_id, 'account', a.source || ':' || a.handle, a.added_at::timestamptz, pg_temp.tidy(to_jsonb(a), 'user_id')
from public.accounts a join public.users u on u.id = a.user_id
union all
select u.clerk_id, 'player', p.source || ':' || p.handle, p.fetched_at::timestamptz, pg_temp.tidy(to_jsonb(p), 'user_id')
from public.players p join public.users u on u.id = p.user_id
union all
-- The old table kept no time for feedback; the epoch lets any later edit win.
select u.clerk_id, 'puzzle_feedback', f.puzzle_id, 'epoch', jsonb_build_object('value', f.value)
from public.puzzle_feedback f join public.users u on u.id = f.user_id
union all
select u.clerk_id, 'rating_snapshot', 'legacy:rating_snapshot:' || s.id, s.taken_at::timestamptz,
  pg_temp.tidy(to_jsonb(s), 'id', 'user_id')
from public.snapshots s join public.users u on u.id = s.user_id;
commit;

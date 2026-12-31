-- Rebuilds every old row from the records and compares it with the original, both ways.
create temp view r as
  select u.id as user_id, x.kind, x.id, x.data, x.updated_at, split_part(x.id, ':', 3) as legacy_id,
    g.id as game_id
  from knightly_data.records x join public.users u on u.clerk_id = x.owner_id
  left join public.games g on g.user_id = u.id and g.source || ':' || g.source_id =
    case x.kind when 'game' then x.id else coalesce(x.data->>'game', x.data->>'family_game') end;
create temp table result (name text, original bigint, differences bigint);
create function pg_temp.compare(name text, original text, rebuilt text) returns void language plpgsql as $$
declare total bigint; wrong bigint;
begin
  execute format('select count(*) from (%s) a', original) into total;
  execute format('select count(*) from ((%1$s except all %2$s) union all (%2$s except all %1$s)) d',
    '(' || original || ')', '(' || rebuilt || ')') into wrong;
  insert into result values (name, total, wrong);
end $$;
-- jsonb_populate_record casts each value back to the old column's own type.
create function pg_temp.back(tab text, kind text, ids text) returns text language sql as $$
  select format('select to_jsonb(jsonb_populate_record(null::public.%I, r.data || %s)) from r where r.kind = %L', tab, ids, kind)
$$;
do $$
declare
  t record;
  g text := 'jsonb_build_object(''user_id'', user_id, ''game_id'', game_id)';
  u text := 'jsonb_build_object(''user_id'', user_id)';
  own text := 'jsonb_build_object(''user_id'', user_id, ''id'', legacy_id::int)';
  gown text := 'jsonb_build_object(''user_id'', user_id, ''game_id'', game_id, ''id'', legacy_id::int)';
  -- These three times are stored only as the record's updated_at.
  iso text := '''updated_at'', to_char(updated_at at time zone ''UTC'', ''YYYY-MM-DD"T"HH24:MI:SS"Z"'')';
begin
  for t in select * from (values
    ('card_reviews', 'card_review', gown), ('threat_reviews', 'threat_review', gown),
    ('unannounced_answers', 'unannounced_answer', gown), ('game_reviews', 'game_review', g),
    ('accounts', 'account', u), ('players', 'player', u), ('snapshots', 'rating_snapshot', own),
    ('puzzle_attempts', 'puzzle_attempt',
      'jsonb_build_object(''user_id'', user_id, ''id'', legacy_id::int, ''family_game_id'', game_id)'),
    ('puzzle_feedback', 'puzzle_feedback', 'jsonb_build_object(''user_id'', user_id, ''puzzle_id'', id)'),
    ('settings', 'setting', 'jsonb_build_object(''user_id'', user_id, ' || iso || ')'),
    ('daily_activity', 'day', 'jsonb_build_object(''user_id'', user_id, ' || iso || ')'),
    ('games', 'game', 'jsonb_build_object(''user_id'', user_id, ''id'', game_id)')
  ) v(tab, kind, ids) loop
    perform pg_temp.compare(t.tab, format('select to_jsonb(o) from public.%I o', t.tab), pg_temp.back(t.tab, t.kind, t.ids));
  end loop;
  -- Schedules are compared as JSON values; the old column held them as text.
  for t in select * from (values ('cards', 'mistake_card'), ('threat_cards', 'threat_card')) v(tab, kind) loop
    perform pg_temp.compare(t.tab,
      format('select to_jsonb(o) || jsonb_build_object(''fsrs'', o.fsrs::jsonb) from public.%I o', t.tab),
      format('select q || jsonb_build_object(''fsrs'', (q->>''fsrs'')::jsonb) from (%s) z(q)', pg_temp.back(t.tab, t.kind, g)));
  end loop;
  perform pg_temp.compare('game_analysis', 'select to_jsonb(o) from public.game_analysis o',
    format('select to_jsonb(jsonb_populate_record(null::public.game_analysis, r.data->''analysis'' || %s)) from r where kind = ''game'' and data ? ''analysis''', g));
  for t in select * from (values ('moves', 'moves'), ('engine_lines', 'lines')) v(tab, part) loop
    perform pg_temp.compare(t.tab, format('select to_jsonb(o) from public.%I o', t.tab),
      format('select to_jsonb(jsonb_populate_record(null::public.%I, m || %s)) from r, jsonb_array_elements(r.data->%L) m where kind = ''game''', t.tab, g, t.part));
  end loop;
end $$;
select * from result order by name;
select kind, count(*), pg_size_pretty(sum(octet_length(data::text))) as json, max(octet_length(data::text)) as largest
from knightly_data.records group by kind order by kind;
do $$ begin
  if (select count(*) from result) <> 17 or exists (select from result where differences > 0) then
    raise exception 'Converted records do not match the original data';
  end if;
end $$;

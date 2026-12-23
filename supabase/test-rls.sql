-- Prüft die Zugriffsrechte lokal (leeres PostgreSQL, NICHT im echten Projekt ausführen).
-- psql -v ON_ERROR_STOP=1 -f supabase/test-rls.sql
create role anon; create role authenticated;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth to authenticated, anon;
create publication supabase_realtime;
\ir schema.sql
create function public.login(n int, anonym boolean) returns void language sql as $$
  select set_config('request.jwt', json_build_object('sub', '00000000-0000-0000-0000-00000000000' || n, 'is_anonymous', anonym)::text, false) $$;
grant execute on function public.login to authenticated;
create function public.expect(ok boolean, what text) returns void language plpgsql as $$
  begin if ok is not true then raise exception 'FEHLER: %', what; end if; raise notice 'ok: %', what; end $$;
create function public.fails(q text) returns boolean language plpgsql as $$
  begin execute q; return false; exception when others then return true; end $$;
grant execute on function public.expect, public.fails to authenticated;
insert into auth.users select ('00000000-0000-0000-0000-00000000000' || n)::uuid from generate_series(1, 4) n;

set role authenticated;
select login(2, true);
select expect(fails($$select create_group('Fremd')$$), 'anonymer Nutzer kann keine Gruppe gründen');
select login(1, false);
select create_group('Leichtathletik');
reset role;
\ir 02-mehrere-trainer.sql
set role authenticated;
select expect((select count(*) from coaches) = 1 and coach_group() is not null, 'bestehender Trainer bleibt nach der Ergänzung Trainer');
select expect((select count(*) from exercises) = 17, 'Startübungen angelegt');
select add_athlete('A'); select add_athlete('B');
select id as a from athletes where name = 'A' \gset
select id as b from athletes where name = 'B' \gset
select code as ca from athlete_codes where athlete_id = :'a' \gset
select code as cb from athlete_codes where athlete_id = :'b' \gset
select expect(length(:'ca') = 10 and :'ca' <> :'cb', 'Codes sind 10 Zeichen und verschieden');
select save_plan('{"id":"10000000-0000-0000-0000-000000000001","title":"Plan 1","days":[1,4],"active":true,"items":[]}',
  json_build_array(json_build_object('athleteId', :'a', 'weights', '{"x":[60]}'::json), json_build_object('athleteId', :'b', 'weights', '{"x":[40]}'::json))::jsonb);
select save_plan('{"id":"10000000-0000-0000-0000-000000000002","title":"Nur B","days":[],"active":true,"items":[]}',
  json_build_array(json_build_object('athleteId', :'b'))::jsonb);
select save_plan('{"id":"10000000-0000-0000-0000-000000000003","title":"Reha","days":[],"active":true,"items":[],"starts":"2026-11-01","ends":"2027-02-28","exclusive":true}',
  json_build_array(json_build_object('athleteId', :'b', 'ends', '2027-01-15'))::jsonb);
select expect((select starts = '2026-11-01' and ends = '2027-02-28' and exclusive from plans where title = 'Reha'), 'Zeitraum am Plan gespeichert');
select expect((select starts is null and ends = '2027-01-15' from assignments where plan_id = '10000000-0000-0000-0000-000000000003'), 'eigener Zeitraum gespeichert');
select expect(fails($$select save_plan('{"id":"10000000-0000-0000-0000-000000000004","title":"x","days":[],"active":true,"items":[],"starts":"2026-12-01","ends":"2026-11-01"}', '[]')$$), 'Ende vor Beginn abgelehnt');
select login(4, false);
select expect(fails($$select create_group('Zweite')$$), 'Fremder kann keine zweite Gruppe gründen');
select expect((select count(*) from athletes) + (select count(*) from plans) + (select count(*) from exercises) + (select count(*) from groups) = 0, 'Fremder sieht nichts');
select login(2, true);
select expect(fails($$select claim_athlete('FALSCH')$$), 'falscher Code abgelehnt');
select claim_athlete(lower(:'ca'));
select login(3, true);
select claim_athlete(:'cb');
insert into sessions(id, athlete_id, plan_title, started_at, entries) values (gen_random_uuid(), :'b', 'Plan 1', now(), '[]');
select login(2, true);
select expect((select count(*) from athletes) = 1, 'A sieht nur sich selbst');
select expect((select count(*) from athlete_codes) = 0, 'A sieht keine Codes');
select expect((select count(*) from plans) = 1, 'A sieht nur zugeteilte Pläne');
select expect((select weights from assignments) = '{"x":[60]}', 'A sieht nur eigene Gewichte');
select expect((select count(*) from sessions) = 0, 'A sieht keine Trainings von B');
select expect(fails(format($$insert into sessions(id, athlete_id, plan_title, started_at, entries) values (gen_random_uuid(), %L, 'x', now(), '[]')$$, :'b')), 'A kann nicht für B eintragen');
select expect(fails($$select add_athlete('C')$$), 'A kann keine Athleten anlegen');
select expect(fails(format('select reset_code(%L)', :'b')), 'A kann keinen Code zurücksetzen');
select expect(fails($$select save_plan('{"id":"10000000-0000-0000-0000-000000000009","title":"x","days":[],"active":true,"items":[]}', '[]')$$), 'A kann keinen Plan anlegen');
select expect(fails(format($$update athletes set user_id = auth.uid() where id = %L$$, :'b')), 'A kann B nicht übernehmen');
insert into sessions(id, athlete_id, plan_title, started_at, entries) values ('20000000-0000-0000-0000-000000000001', :'a', 'Plan 1', now(), '[]');
insert into sessions(id, athlete_id, plan_title, started_at, entries) values ('20000000-0000-0000-0000-000000000001', :'a', 'Plan 1', now(), '[]')
  on conflict (id) do update set finished_at = now();
select login(1, false);
select expect((select count(*) from sessions) = 2, 'Trainer sieht alle Trainings');
select expect((select count(*) from sessions where finished_at is not null) = 1, 'Athlet kann sein Training fortschreiben');
update sessions set note = 'x';
select expect((select count(*) from sessions where note = 'x') = 0, 'Trainer kann Ergebnisse nicht ändern');
select reset_code(:'a');
select login(2, true);
select expect((select count(*) from athletes) + (select count(*) from sessions) = 0, 'nach Code-Wechsel ist das alte Gerät getrennt');
select login(1, false);
delete from athletes where id = :'a';
select expect((select count(*) from sessions) = 1, 'Löschen entfernt auch die Trainings');

-- Zweiter Trainer
select invite_coach() as inv \gset
select login(2, true);
select expect(fails(format('select join_as_coach(%L, %L)', :'inv', 'X')), 'anonymes Konto kann nicht Trainer werden');
select login(3, true);
select expect(fails('select invite_coach()'), 'Athlet kann keinen Trainer einladen');
select expect((select count(*) from coaches) = 0 and fails('select * from coach_invites'), 'Athlet sieht weder Trainerliste noch Einladungen');
select login(4, false);
select expect(fails($$select join_as_coach('FALSCH', 'X')$$), 'falscher Trainer-Code abgelehnt');
select expect(fails($$insert into coaches(user_id, group_id) select auth.uid(), gen_random_uuid()$$), 'niemand kann sich selbst zum Trainer machen');
select join_as_coach(lower(:'inv'), 'Zweiter');
select expect((select count(*) from athletes) = 1 and (select count(*) from sessions) = 1 and (select count(*) from coaches) = 2 and (select count(*) from groups) = 1, 'zweiter Trainer sieht Athleten, Trainings und Trainer');
select add_athlete('C');
select id as c from athletes where name = 'C' \gset
select expect((select count(*) from athlete_codes) = 2, 'zweiter Trainer legt Athleten an und sieht Codes');
select save_plan('{"id":"10000000-0000-0000-0000-000000000005","title":"Von Zwei","days":[],"active":true,"items":[]}', json_build_array(json_build_object('athleteId', :'c'))::jsonb);
select expect((select count(*) from assignments where athlete_id = :'c') = 1, 'zweiter Trainer teilt Pläne zu');
update coaches set name = 'Gekapert' where name <> 'Zweiter';
select expect((select count(*) from coaches where name = 'Gekapert') = 0, 'Trainer kann nur sich selbst umbenennen');
select expect(fails(format('select remove_coach(%L)', '00000000-0000-0000-0000-000000000001')), 'zweiter Trainer kann den ersten nicht entfernen');
select login(1, false);
select expect((select count(*) from plans where title = 'Von Zwei') = 1, 'erster Trainer sieht Pläne vom zweiten');
select remove_coach('00000000-0000-0000-0000-000000000004');
select login(4, false);
select expect((select count(*) from athletes) + (select count(*) from sessions) + (select count(*) from groups) = 0, 'entfernter Trainer sieht nichts mehr');
select expect(fails(format('select join_as_coach(%L, %L)', :'inv', 'X')), 'Trainer-Code gilt nur einmal');
reset role;

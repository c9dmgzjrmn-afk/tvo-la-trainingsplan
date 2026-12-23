-- Prüft die Zugriffsrechte lokal (leeres PostgreSQL, NICHT im echten Projekt ausführen).
-- psql -v ON_ERROR_STOP=1 -f supabase/test-rls.sql
create role anon; create role authenticated; create role service_role;
-- Ersatz für pg_net und pg_cron
create schema net; create schema cron;
create table net.calls (url text, body jsonb);
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns bigint language sql as $$ insert into net.calls values (url, body); select 1::bigint $$;
create function cron.schedule(a text, b text, c text) returns bigint language sql as $$ select 1::bigint $$;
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

-- Trainingsgruppen, Bilder, Erinnerungen (zweimal einspielen muss gehen)
\ir 03-gruppen-bilder-erinnerung.sql
\ir 03-gruppen-bilder-erinnerung.sql
select expect((select count(*) from net.calls) = 2 and (select count(*) from push_config) = 1, 'Schlüssel werden angefordert');
grant execute on function public.expect, public.fails, public.login to service_role;
set role authenticated;
select login(1, false);
select add_athlete('D');
select id as d from athletes where name = 'D' \gset
select code as cd from athlete_codes where athlete_id = :'d' \gset
select code as cc from athlete_codes where athlete_id = :'c' \gset
\set t1 30000000-0000-0000-0000-000000000001
\set t2 30000000-0000-0000-0000-000000000002
\set gp 10000000-0000-0000-0000-000000000006
select save_team(:'t1', 'Mädels', array[:'c']::uuid[]);
select save_team(:'t2', 'Jungs', '{}');
select save_plan(jsonb_build_object('id', :'gp', 'title', 'Gruppenplan', 'days', '[1,2,3,4,5,6,7]'::jsonb, 'active', true, 'items', '[]'::jsonb, 'teams', jsonb_build_array(:'t1', :'t2')),
  jsonb_build_array(jsonb_build_object('athleteId', :'c', 'weights', '{"x":[30]}'::jsonb)));
select save_team(:'t1', 'Mädels', array[:'c', :'d']::uuid[]);
select expect((select count(*) from assignments where plan_id = :'gp') = 2 and (select weights from assignments where plan_id = :'gp' and athlete_id = :'c') = '{"x":[30]}', 'neues Mitglied erhält den Gruppenplan, eigene Gewichte bleiben');
select save_team(:'t2', 'Jungs', array[:'d']::uuid[]);
select save_team(:'t1', 'Mädels', array[:'c']::uuid[]);
select expect((select count(*) from assignments where plan_id = :'gp') = 2, 'Plan bleibt, wenn eine andere Gruppe ihn mitbringt');
select save_team(:'t2', 'Jungs', '{}');
select expect((select count(*) from assignments where plan_id = :'gp') = 1, 'wer die Gruppe verlässt, verliert ihren Plan');
select save_team(:'t2', 'Jungs', array[:'d']::uuid[]);
select id as ex from exercises limit 1 \gset
insert into exercise_images(exercise_id, data) values (:'ex', 'data:image/webp;base64,AAAA');
select expect(fails(format($$insert into exercise_images(exercise_id, data) values (%L, 'javascript:x')$$, :'ex')), 'nur Bilder erlaubt');
select expect(fails('select * from push_config') and fails('select * from push_subs') and fails($$select claim_reminders('x')$$) and fails('select run_reminders()'), 'Trainer kommt nicht an Schlüssel und Geräte');
select login(4, false);
select expect((select count(*) from teams) + (select count(*) from team_members) + (select count(*) from exercise_images) = 0, 'Fremder sieht keine Gruppen und Bilder');
select expect(fails($$select set_reminder('https://fcm.googleapis.com/fcm/send/x', 'p', 'a', '07:00', false)$$), 'Fremder kann keine Erinnerung anlegen');
select login(2, true);
select claim_athlete(:'cc');
select expect((select count(*) from teams) + (select count(*) from team_members) = 0 and (select count(*) from exercise_images) = 1, 'Athlet sieht Bilder, aber keine Gruppen');
select expect(fails(format($$insert into exercise_images(exercise_id, data) values (%L, 'data:image/png;base64,A')$$, :'ex')) and fails($$select save_team(gen_random_uuid(), 'x', '{}')$$), 'Athlet ändert weder Bilder noch Gruppen');
select expect(fails($$select set_reminder('https://intern.example/x', 'p', 'a', '07:00', false)$$), 'nur echte Push-Dienste erlaubt');
select set_reminder('https://fcm.googleapis.com/fcm/send/c', 'p', 'a', '07:00', false);
select expect(my_reminder('https://fcm.googleapis.com/fcm/send/c') = '{"time":"07:00","dayBefore":false}', 'Erinnerung gespeichert');
select login(3, true);
select claim_athlete(:'cd');
select set_reminder('https://web.push.apple.com/d', 'p', 'a', '19:00', true);
select expect(my_reminder('https://fcm.googleapis.com/fcm/send/c') is null, 'fremde Erinnerung nicht lesbar');
reset role;
update push_subs set sent = null;
-- 4.1.2027 ist ein Montag, Winterzeit: 7 Uhr in Berlin = 6 Uhr UTC. 5.7.2027: 7 Uhr = 5 Uhr UTC.
create function public.n(t timestamptz) returns text language sql as $$ select coalesce(string_agg(right(endpoint, 1) || ' ' || title || ': ' || body, '|' order by endpoint), '') from due_reminders(t) $$;
select expect(n('2027-01-04 05:59Z') = '' and n('2027-01-04 06:00Z') = 'c Heute ist Krafttraining: Gruppenplan', 'pünktlich im Winter');
select expect(n('2027-07-05 04:59Z') = '' and n('2027-07-05 05:00Z') like 'c Heute%' and n('2027-07-05 07:00Z') = '', 'pünktlich im Sommer, nicht zu spät');
select expect(n('2027-01-04 18:00Z') = 'd Morgen ist Krafttraining: Gruppenplan', 'am Vorabend');
update plans set days = '{2}' where id = :'gp';
select expect(n('2027-01-04 06:00Z') = '' and n('2027-01-04 18:00Z') like 'd Morgen%' and n('2027-01-05 06:00Z') like 'c Heute%', 'nur an Trainingstagen');
update plans set ends = '2027-01-04' where id = :'gp';
select expect(n('2027-01-04 18:00Z') = '' and n('2027-01-05 06:00Z') = '', 'nicht nach dem Ende des Plans');
update plans set ends = null where id = :'gp';
insert into plans(id, group_id, title, days, exclusive) select '10000000-0000-0000-0000-000000000007', group_id, 'Reha C', '{3}', true from plans where id = :'gp';
insert into assignments(plan_id, athlete_id) values ('10000000-0000-0000-0000-000000000007', :'c');
select expect(n('2027-01-05 06:00Z') = '' and n('2027-01-06 06:00Z') like '%Reha C', 'ersetzender Plan gilt auch für die Erinnerung');
insert into sessions(id, athlete_id, plan_title, started_at, entries) values (gen_random_uuid(), :'c', 'x', '2027-01-06 05:30Z', '[]');
select expect(n('2027-01-06 06:00Z') = '', 'keine Erinnerung, wenn schon trainiert wurde');
set role authenticated; select login(1, false);
select save_plan(jsonb_build_object('id', '10000000-0000-0000-0000-000000000008', 'title', 'Daheim', 'days', '[]'::jsonb, 'active', true, 'items', '[]'::jsonb, 'home', true), '[]');
select expect((select home from plans where title = 'Daheim') and not (select home from plans where title = 'Gruppenplan'), 'Workout für zuhause gekennzeichnet');
reset role;
-- Versand
select secret as sec from push_config \gset
set role service_role;
select expect(fails($$select claim_reminders('falsch')$$), 'ohne Geheimnis kein Versand');
select expect(claim_reminders(:'sec') ->> 'needKey' = 'true', 'Schlüssel fehlt noch');
select store_push_keys(:'sec', 'PUB', '{"d":"x"}');
select store_push_keys(:'sec', 'NEU', '{"d":"y"}');
set role authenticated;
select login(3, true);
select expect(push_key() = 'PUB', 'Schlüssel wird nur einmal gesetzt');
select test_reminder();
select expect(fails('select test_reminder()'), 'Testmitteilung nicht beliebig oft');
set role service_role;
select expect((select count(*) from jsonb_array_elements(claim_reminders(:'sec') -> 'due') x where x ->> 'title' like '%funktionieren') = 1, 'Testmitteilung nur an das eigene Handy');
select expect((select count(*) from jsonb_array_elements(claim_reminders(:'sec') -> 'due') x where (x ->> 'test')::boolean) = 0, 'Testmitteilung nur einmal');
select forget_push(:'sec', array['https://web.push.apple.com/d']);
reset role;
select expect((select count(*) from push_subs) = 1 and (select count(*) from net.calls) = 3, 'abgemeldete Geräte werden vergessen');

-- Monatswertung (zweimal einspielen muss gehen)
\ir 04-monatssieger.sql
\ir 04-monatssieger.sql
delete from sessions; delete from push_subs;
create function public.tr(a uuid, t timestamptz, fertig boolean default true, satz text default 'true') returns void language sql as $$
  insert into sessions(id, athlete_id, plan_title, started_at, finished_at, entries) values (gen_random_uuid(), a, 'x', t, case when fertig then t end, ('[{"sets":[{"done":' || satz || '}]}]')::jsonb) $$;
select tr(:'c', '2026-12-31 23:30Z'); -- in Berlin schon Januar
select tr(:'c', '2027-01-05 16:00Z'), tr(:'c', '2027-01-05 18:00Z'), tr(:'c', '2027-01-06 16:00Z', false), tr(:'c', '2027-01-07 16:00Z', true, 'false');
select tr(:'d', '2027-01-08 16:00Z');
set role authenticated;
select login(1, false);
select expect((select string_agg(place || ' ' || name || ' ' || days, ',' order by place, name) from month_ranking('2027-01-15')) = '1 C 2,2 D 1,3 B 0', 'zählt Trainingstage, nur beendete mit erledigtem Satz, Berliner Zeit');
select expect((select count(*) from month_ranking('2026-12-01') where days > 0) = 0, 'Vormonat bleibt getrennt');
select set_reminder('https://fcm.googleapis.com/fcm/send/t', 'p', 'a', null, false);
select login(4, false);
select expect((select count(*) from month_ranking('2027-01-01')) = 0 and fails($$select * from month_counts(gen_random_uuid(), '2027-01-01')$$), 'Fremder sieht keine Wertung');
select login(2, true); select claim_athlete(:'cc'); select set_reminder('https://fcm.googleapis.com/fcm/send/c', 'p', 'a', '07:00', false);
select login(3, true); select claim_athlete(:'cd'); select set_reminder('https://web.push.apple.com/d', 'p', 'a', null, false);
select expect((select string_agg(name || me, ',' order by place) from month_ranking('2027-01-01')) = 'Cfalse,Dtrue,Bfalse' and (select count(*) from athletes) = 1, 'Athlet sieht die ganze Wertung, sonst weiter nur sich selbst');
reset role;
create function public.w(t timestamptz) returns text language sql as $$ select coalesce(string_agg(right(endpoint, 1) || ' ' || title || ' ' || body, '|' order by right(endpoint, 1)), '') from due_news(t) $$;
select expect(w('2027-02-01 07:59Z') = '' and w('2027-02-01 20:00Z') = '' and w('2027-01-31 12:00Z') not like '%Januar%', 'Sieger nur am Monatsersten ab 9 Uhr');
select expect(w('2027-02-01 08:00Z') = 'c Monatssieg im Januar Du warst am häufigsten trainieren: 2 Trainings. Glückwunsch!|d Monatssieg im Januar C war am häufigsten trainieren: 2 Trainings. Glückwunsch!|t Monatssieg im Januar C war am häufigsten trainieren: 2 Trainings. Glückwunsch!', 'Sieger geht an alle, auch an Trainer');
select tr(:'d', '2027-01-09 16:00Z');
select expect(w('2027-02-01 08:00Z') like '%C und D waren am häufigsten trainieren: je 2 Trainings%', 'Gleichstand nennt alle');
select expect(w('2027-04-01 08:00Z') = '', 'ohne Training kein Sieger');
update push_subs set news_sent = '2027-02-01';
select expect(w('2027-02-01 08:05Z') = '', 'Sieger wird nur einmal gemeldet');
set role authenticated; select login(1, false); select test_reminder();
set role service_role;
select expect((select count(*) from jsonb_array_elements(claim_reminders(:'sec') -> 'due') x where x ->> 'endpoint' like '%/t') = 1, 'Testmitteilung auch für Trainer');
reset role;

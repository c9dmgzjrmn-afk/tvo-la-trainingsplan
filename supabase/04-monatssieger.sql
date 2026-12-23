-- Ergänzung: Monatswertung (wer war am häufigsten trainieren) und Mitteilung am Monatsersten.
-- Nach 03-gruppen-bilder-erinnerung.sql im Supabase SQL Editor ausführen. Vorhandene Daten bleiben, mehrfaches Ausführen schadet nicht.
-- Die Edge Function "erinnerung" bleibt unverändert.
do $$ begin
  if to_regclass('public.push_subs') is null then raise exception 'Bitte zuerst die vorige Ergänzung (Gruppen, Bilder, Erinnerungen) ausführen.'; end if;
end $$;
begin;

-- Ohne Uhrzeit: keine Erinnerung ans Training, nur der Monatssieger
alter table public.push_subs alter column at drop not null;
alter table public.push_subs add column if not exists news_sent date;  -- Monat, in dem zuletzt ein Sieger gemeldet wurde

-- Gezählt werden Trainingstage: beendete Trainings mit mindestens einem erledigten Satz, höchstens eins pro Tag
create or replace function public.month_counts(p_group uuid, p_month date)
returns table (athlete_id uuid, user_id uuid, name text, days int, place int)
language sql stable security definer set search_path = public as $$
  with c as (
    select a.id, a.user_id, a.name, count(distinct (s.started_at at time zone 'Europe/Berlin')::date)::int as days
    from athletes a left join sessions s on s.athlete_id = a.id and s.finished_at is not null
      and s.started_at >= date_trunc('month', p_month::timestamp) at time zone 'Europe/Berlin'
      and s.started_at < (date_trunc('month', p_month::timestamp) + interval '1 month') at time zone 'Europe/Berlin'
      and jsonb_path_exists(s.entries, '$[*].sets[*] ? (@.done == true)')
    where a.group_id = p_group group by a.id
  )
  select id, user_id, name, days, rank() over (order by days desc)::int from c
$$;

-- Trainer sehen alle. Athleten sehen nur die ersten drei Plätze und sich selbst, keine Gewichte oder Ergebnisse.
create or replace function public.month_ranking(p_month date) returns table (place int, name text, days int, me boolean)
language sql stable security definer set search_path = public as $$
  select c.place, c.name, c.days, coalesce(c.user_id = auth.uid(), false) from month_counts(coalesce(coach_group(), my_group()), p_month) c
  where coach_group() is not null or (c.place <= 3 and c.days > 0) or c.user_id = auth.uid()
  order by c.place, c.name
$$;

-- Am Monatsersten ab 9 Uhr an alle, die Mitteilungen eingeschaltet haben. Dazu Testmitteilungen für Trainer.
create or replace function public.due_news(p_now timestamptz default now())
returns table (endpoint text, p256dh text, auth text, title text, body text, test boolean)
language sql stable security definer set search_path = public as $$
  with z as (select p_now at time zone 'Europe/Berlin' as jetzt),
  m as (select jetzt, date_trunc('month', jetzt)::date as monat, (date_trunc('month', jetzt) - interval '1 month')::date as vormonat from z),
  s as (
    select b.*, coalesce(c.group_id, a.group_id) as gid from push_subs b
    left join coaches c on c.user_id = b.user_id left join athletes a on a.user_id = b.user_id
  ), w as (
    select g.id as gid, max(c.days) as days, count(*) as n, array_agg(c.user_id) as users,
      regexp_replace(string_agg(c.name, ', ' order by c.name), ', ([^,]*)$', ' und \1') as namen
    from groups g, m, lateral month_counts(g.id, m.vormonat) c where c.place = 1 and c.days > 0 group by g.id
  ), t as (
    select (array['Januar','Februar','März','April','Mai','Juni','Juli','August','September','Oktober','November','Dezember'])[extract(month from vormonat)::int] as name from m
  )
  select s.endpoint, s.p256dh, s.auth, 'Monatssieg im ' || t.name,
    case when s.user_id = any (w.users) and w.n = 1 then 'Du warst am häufigsten trainieren' when w.n = 1 then w.namen || ' war am häufigsten trainieren' else w.namen || ' waren am häufigsten trainieren' end
      || ': ' || case when w.n > 1 then 'je ' else '' end || w.days || case when w.days = 1 then ' Training.' else ' Trainings.' end || ' Glückwunsch!', false
  from s join w using (gid), m, t
  where m.jetzt >= m.monat + time '09:00' and m.jetzt < m.monat + time '21:00' and s.news_sent is distinct from m.monat
  union all
  select s.endpoint, s.p256dh, s.auth, 'Mitteilungen funktionieren', 'So meldet sich die App bei dir.', true from s
  where s.test_open and not exists (select 1 from athletes a where a.user_id = s.user_id)
$$;

create or replace function public.set_reminder(p_endpoint text, p_p256dh text, p_auth text, p_at time, p_day_before boolean) returns void
language plpgsql security definer set search_path = public as $$
declare jetzt timestamp := now() at time zone 'Europe/Berlin'; monat date := date_trunc('month', jetzt)::date;
begin
  if my_athlete() is null and coach_group() is null then raise exception 'Nur für Mitglieder der Gruppe'; end if;
  delete from push_subs where endpoint = p_endpoint;
  if (select count(*) from push_subs where user_id = auth.uid()) >= 5 then delete from push_subs where user_id = auth.uid(); end if;
  -- Was heute schon vorbei ist, kommt erst beim nächsten Mal
  insert into push_subs(endpoint, user_id, p256dh, auth, at, day_before, sent, news_sent)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_at, p_day_before, case when jetzt::time >= p_at then jetzt::date end, case when jetzt >= monat + time '09:00' then monat end);
end $$;

create or replace function public.claim_reminders(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config; r jsonb; n jsonb; jetzt timestamp := now() at time zone 'Europe/Berlin';
begin
  select * into c from push_config;
  if c.secret is distinct from p_secret then raise exception 'Kein Zugriff'; end if;
  if c.public_key is null then return jsonb_build_object('needKey', true); end if;
  perform pg_advisory_xact_lock(4712);
  select coalesce(jsonb_agg(d), '[]') into r from due_reminders() d;
  select coalesce(jsonb_agg(d), '[]') into n from due_news() d;
  update push_subs set sent = jetzt::date where endpoint in (select x ->> 'endpoint' from jsonb_array_elements(r) x where not (x ->> 'test')::boolean);
  update push_subs set news_sent = date_trunc('month', jetzt)::date where endpoint in (select x ->> 'endpoint' from jsonb_array_elements(n) x where not (x ->> 'test')::boolean);
  update push_subs set test_open = false where test_open;
  return jsonb_build_object('publicKey', c.public_key, 'privateKey', c.private_key, 'due', r || n);
end $$;

create or replace function public.run_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  select * into c from push_config;
  if c.public_key is null or exists (select 1 from due_reminders()) or exists (select 1 from due_news()) then
    perform net.http_post(url := c.url, headers := '{"Content-Type": "application/json"}'::jsonb, body := jsonb_build_object('secret', c.secret), timeout_milliseconds := 20000);
  end if;
end $$;

revoke execute on function public.month_counts, public.month_ranking, public.due_news from public, anon, authenticated;
grant execute on function public.month_ranking to authenticated;

commit;
select 'Monatswertung ist eingerichtet' as "Ergebnis";

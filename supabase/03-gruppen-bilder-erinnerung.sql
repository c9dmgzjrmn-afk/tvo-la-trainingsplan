-- Ergänzung: Trainingsgruppen, Bilder bei Übungen, Erinnerung am Trainingstag.
-- Nach schema.sql und 02-mehrere-trainer.sql im Supabase SQL Editor ausführen. Vorhandene Daten bleiben, mehrfaches Ausführen schadet nicht.
-- Für die Erinnerungen muss außerdem die Edge Function "erinnerung" angelegt sein (supabase/functions/erinnerung/index.ts).
begin;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then create extension if not exists pg_cron; end if;
end $$;

-- ---------- Trainingsgruppen ----------
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create table if not exists public.team_members (
  team_id uuid not null references public.teams(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  primary key (team_id, athlete_id)
);
-- Für welche Gruppen ein Plan gedacht ist. Wer neu in die Gruppe kommt, erhält ihn automatisch.
alter table public.plans add column if not exists teams uuid[] not null default '{}';
-- Alternative für zuhause: steht in der App in einem eigenen Bereich
alter table public.plans add column if not exists home boolean not null default false;

alter table public.teams enable row level security;
alter table public.team_members enable row level security;
drop policy if exists "teams coach" on public.teams;
create policy "teams coach" on public.teams for all to authenticated
  using (group_id = public.coach_group()) with check (group_id = public.coach_group());
drop policy if exists "team members coach" on public.team_members;
create policy "team members coach" on public.team_members for all to authenticated
  using (public.coaches_athlete(athlete_id))
  with check (public.coaches_athlete(athlete_id) and exists (select 1 from public.teams t where t.id = team_id and t.group_id = public.coach_group()));

create or replace function public.save_team(p_id uuid, p_name text, p_members uuid[]) returns void
language plpgsql security invoker set search_path = public as $$
declare fresh uuid[]; gone uuid[];
begin
  if coach_group() is null then raise exception 'Nur für Trainer'; end if;
  insert into teams(id, group_id, name) values (p_id, coach_group(), p_name) on conflict (id) do update set name = excluded.name;
  select coalesce(array_agg(m), '{}') into fresh from unnest(p_members) m where m not in (select athlete_id from team_members where team_id = p_id);
  select coalesce(array_agg(athlete_id), '{}') into gone from team_members where team_id = p_id and athlete_id <> all (p_members);
  delete from team_members where team_id = p_id and athlete_id = any (gone);
  insert into team_members(team_id, athlete_id) select p_id, m from unnest(fresh) m;
  insert into assignments(plan_id, athlete_id) select p.id, m from plans p, unnest(fresh) m where p_id = any (p.teams) on conflict do nothing;
  -- Wer rausgeht, verliert die Pläne der Gruppe, außer eine andere Gruppe bringt sie mit
  delete from assignments a using plans p where p.id = a.plan_id and p_id = any (p.teams) and a.athlete_id = any (gone)
    and not exists (select 1 from team_members t where t.athlete_id = a.athlete_id and t.team_id = any (p.teams));
end $$;

create or replace function public.delete_team(p_id uuid) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if coach_group() is null then raise exception 'Nur für Trainer'; end if;
  update plans set teams = array_remove(teams, p_id) where p_id = any (teams);
  delete from teams where id = p_id;
end $$;

create or replace function public.save_plan(p_plan jsonb, p_assignments jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare p uuid := (p_plan ->> 'id')::uuid;
begin
  if coach_group() is null then raise exception 'Nur für den Trainer'; end if;
  insert into plans(id, group_id, title, note, days, active, starts, ends, exclusive, items, teams, home)
  values (p, coach_group(), p_plan ->> 'title', coalesce(p_plan ->> 'note', ''),
    array(select jsonb_array_elements_text(p_plan -> 'days')::int), (p_plan ->> 'active')::boolean,
    (p_plan ->> 'starts')::date, (p_plan ->> 'ends')::date, coalesce((p_plan ->> 'exclusive')::boolean, false), p_plan -> 'items',
    array(select jsonb_array_elements_text(coalesce(p_plan -> 'teams', '[]'))::uuid), coalesce((p_plan ->> 'home')::boolean, false))
  on conflict (id) do update set title = excluded.title, note = excluded.note, days = excluded.days,
    active = excluded.active, starts = excluded.starts, ends = excluded.ends, exclusive = excluded.exclusive, items = excluded.items, teams = excluded.teams, home = excluded.home;
  delete from assignments where plan_id = p;
  insert into assignments(plan_id, athlete_id, weights, starts, ends)
    select p, (x ->> 'athleteId')::uuid, coalesce(x -> 'weights', '{}'), (x ->> 'starts')::date, (x ->> 'ends')::date
    from jsonb_array_elements(p_assignments) x;
end $$;

-- ---------- Bilder ----------
-- Als Text gespeichert und nur für die eigene Gruppe lesbar. Ein Bild wird nie geändert, nur ersetzt.
create table if not exists public.exercise_images (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  pos int not null default 0,
  data text not null check (data like 'data:image/%' and char_length(data) <= 400000)
);
create index if not exists exercise_images_exercise on public.exercise_images (exercise_id);
alter table public.exercise_images enable row level security;
drop policy if exists "images coach" on public.exercise_images;
create policy "images coach" on public.exercise_images for all to authenticated
  using (exists (select 1 from public.exercises e where e.id = exercise_id and e.group_id = public.coach_group()))
  with check (exists (select 1 from public.exercises e where e.id = exercise_id and e.group_id = public.coach_group()));
drop policy if exists "images read" on public.exercise_images;
create policy "images read" on public.exercise_images for select to authenticated
  using (exists (select 1 from public.exercises e where e.id = exercise_id and e.group_id = public.my_group()));

-- ---------- Erinnerungen ----------
-- Schlüssel und Geheimnis entstehen automatisch und sind von außen nicht lesbar
create table if not exists public.push_config (
  id boolean primary key default true check (id),
  url text not null,
  secret text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  public_key text,
  private_key jsonb
);
insert into public.push_config(url) values ('https://svvxkncqvqhpjtgahwex.supabase.co/functions/v1/erinnerung') on conflict do nothing;

create table if not exists public.push_subs (
  endpoint text primary key check (char_length(endpoint) < 1000
    and endpoint ~ '^https://([a-z0-9-]+\.)+(googleapis\.com|google\.com|push\.apple\.com|services\.mozilla\.com|notify\.windows\.com)/'),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null check (char_length(p256dh) < 200),
  auth text not null check (char_length(auth) < 100),
  at time not null,
  day_before boolean not null default false,
  sent date,          -- an diesem Tag schon verschickt
  test_at timestamptz,
  test_open boolean not null default false
);
alter table public.push_config enable row level security;  -- beide ohne Regel: nur über die Funktionen erreichbar
alter table public.push_subs enable row level security;

create or replace function public.push_key() returns text
language sql stable security definer set search_path = public as $$ select public_key from push_config $$;

create or replace function public.my_reminder(p_endpoint text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('time', to_char(at, 'HH24:MI'), 'dayBefore', day_before) from push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;

create or replace function public.set_reminder(p_endpoint text, p_p256dh text, p_auth text, p_at time, p_day_before boolean) returns void
language plpgsql security definer set search_path = public as $$
declare jetzt timestamp := now() at time zone 'Europe/Berlin';
begin
  if my_athlete() is null then raise exception 'Nur für Athleten'; end if;
  delete from push_subs where endpoint = p_endpoint;
  if (select count(*) from push_subs where user_id = auth.uid()) >= 5 then delete from push_subs where user_id = auth.uid(); end if;
  -- Ist die Uhrzeit heute schon vorbei, geht es erst beim nächsten Mal los
  insert into push_subs(endpoint, user_id, p256dh, auth, at, day_before, sent)
    values (p_endpoint, auth.uid(), p_p256dh, p_auth, p_at, p_day_before, case when jetzt::time >= p_at then jetzt::date end);
end $$;

create or replace function public.drop_reminder(p_endpoint text) returns void
language sql volatile security definer set search_path = public as $$ delete from push_subs where endpoint = p_endpoint and user_id = auth.uid() $$;

-- Wer ist jetzt dran? Gleiche Regeln wie in der App: Zeitraum, Trainingstage, ersetzende Pläne.
create or replace function public.due_reminders(p_now timestamptz default now())
returns table (endpoint text, p256dh text, auth text, title text, body text, test boolean)
language sql stable security definer set search_path = public as $$
  with s as (
    select b.*, a.id as athlete, z.jetzt, z.jetzt::date + case when b.day_before then 1 else 0 end as tag
    from push_subs b join athletes a on a.user_id = b.user_id, lateral (select p_now at time zone 'Europe/Berlin' as jetzt) z
  ), p as (
    select s.endpoint, pl.title, pl.days, pl.created_at, s.tag, pl.exclusive, bool_or(pl.exclusive) over (partition by s.endpoint) as ersetzt
    from s join assignments x on x.athlete_id = s.athlete join plans pl on pl.id = x.plan_id
    where pl.active and coalesce(x.starts, pl.starts, '-infinity') <= s.tag and coalesce(x.ends, pl.ends, 'infinity') >= s.tag
  ), d as (
    select p.endpoint, string_agg(p.title, ' und ' order by p.created_at) as plaene from p
    where (p.exclusive or not p.ersetzt) and extract(isodow from p.tag)::int = any (p.days) group by p.endpoint
  )
  select s.endpoint, s.p256dh, s.auth, case when s.day_before then 'Morgen ist Krafttraining' else 'Heute ist Krafttraining' end, d.plaene, false
  from s join d using (endpoint)
  where s.jetzt >= s.jetzt::date + s.at and s.jetzt < s.jetzt::date + s.at + interval '2 hours' and s.sent is distinct from s.jetzt::date
    and (s.day_before or not exists (select 1 from sessions t where t.athlete_id = s.athlete and (t.started_at at time zone 'Europe/Berlin')::date = s.tag))
  union all
  select s.endpoint, s.p256dh, s.auth, 'Erinnerungen funktionieren', 'So meldet sich die App an deinen Trainingstagen.', true from s where s.test_open
$$;

-- Von der Edge Function aufgerufen: gibt die fälligen Erinnerungen heraus und merkt sie als verschickt
create or replace function public.claim_reminders(p_secret text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c push_config; r jsonb;
begin
  select * into c from push_config;
  if c.secret is distinct from p_secret then raise exception 'Kein Zugriff'; end if;
  if c.public_key is null then return jsonb_build_object('needKey', true); end if;
  perform pg_advisory_xact_lock(4712);
  select coalesce(jsonb_agg(d), '[]') into r from due_reminders() d;
  update push_subs set sent = (now() at time zone 'Europe/Berlin')::date where endpoint in (select x ->> 'endpoint' from jsonb_array_elements(r) x where not (x ->> 'test')::boolean);
  update push_subs set test_open = false where test_open;
  return jsonb_build_object('publicKey', c.public_key, 'privateKey', c.private_key, 'due', r);
end $$;

create or replace function public.store_push_keys(p_secret text, p_public text, p_private jsonb) returns void
language sql volatile security definer set search_path = public as $$
  update push_config set public_key = p_public, private_key = p_private where secret = p_secret and public_key is null
$$;
create or replace function public.forget_push(p_secret text, p_endpoints text[]) returns void
language sql volatile security definer set search_path = public as $$
  delete from push_subs where endpoint = any (p_endpoints) and exists (select 1 from push_config where secret = p_secret)
$$;

-- Läuft alle fünf Minuten und ruft die Edge Function nur auf, wenn es etwas zu tun gibt
create or replace function public.run_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare c push_config;
begin
  select * into c from push_config;
  if c.public_key is null or exists (select 1 from due_reminders()) then
    perform net.http_post(url := c.url, headers := '{"Content-Type": "application/json"}'::jsonb, body := jsonb_build_object('secret', c.secret), timeout_milliseconds := 20000);
  end if;
end $$;

create or replace function public.test_reminder() returns void
language plpgsql security definer set search_path = public as $$
begin
  update push_subs set test_open = true, test_at = now() where user_id = auth.uid() and (test_at is null or test_at < now() - interval '30 seconds');
  if not found then raise exception 'Bitte warte kurz und versuche es dann noch einmal.'; end if;
  perform run_reminders();
end $$;

-- ---------- Rechte ----------
revoke all on public.teams, public.team_members, public.exercise_images, public.push_config, public.push_subs from anon, authenticated;
grant select, insert, update, delete on public.teams, public.team_members, public.exercise_images to authenticated;
revoke execute on function public.save_team, public.delete_team, public.push_key, public.my_reminder, public.set_reminder, public.drop_reminder,
  public.due_reminders, public.claim_reminders, public.store_push_keys, public.forget_push, public.run_reminders, public.test_reminder from public, anon, authenticated;
grant execute on function public.save_team, public.delete_team, public.push_key, public.my_reminder, public.set_reminder, public.drop_reminder, public.test_reminder to authenticated;
grant execute on function public.claim_reminders, public.store_push_keys, public.forget_push to service_role;

commit;

select cron.schedule('trainings-erinnerung', '*/5 * * * *', 'select public.run_reminders()');
select public.run_reminders();  -- erzeugt beim ersten Mal die Schlüssel

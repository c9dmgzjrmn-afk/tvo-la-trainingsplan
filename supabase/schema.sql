-- Kraftraum: Datenbank-Schema für Supabase
-- Einmal komplett im Supabase SQL Editor eines NEUEN Projekts ausführen.
--
-- Grundregeln der Zugriffsrechte:
--   * Der Trainer sieht und verwaltet alles in seiner Gruppe.
--   * Athleten sehen nur sich selbst: eigene Zuteilungen, eigene Trainings.
--   * Athleten brauchen keine E-Mail-Adresse, nur den Code vom Trainer.

create extension if not exists pgcrypto;

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  coach_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.athletes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  user_id uuid unique references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Zugangscodes liegen getrennt, damit nur der Trainer sie lesen kann
create table public.athlete_codes (
  athlete_id uuid primary key references public.athletes(id) on delete cascade,
  code text not null unique
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  category text not null,
  unit text not null default 'kg' check (unit in ('kg', 'bw', 'sec')),
  bar numeric check (bar in (10, 15, 20)),  -- nur Merker: gesetzt = Übung mit Stange, ihr Gewicht steht im Infotext ("Stange: 7,5 kg")
  cues text not null default '' check (char_length(cues) <= 2000),  -- Hinweise zur Ausführung
  videos text[] not null default '{}' check (cardinality(videos) <= 5),  -- Links zu Videos
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 60),
  note text not null default '' check (char_length(note) <= 1000),
  days int[] not null default '{}',
  active boolean not null default true,
  starts date,
  ends date,
  exclusive boolean not null default false,  -- ersetzt in seinem Zeitraum die anderen Pläne
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 60000),
  created_at timestamptz not null default now(),
  check (ends >= starts)
);

-- Wer bekommt welchen Plan, mit eigenen Gewichten je Übung
create table public.assignments (
  plan_id uuid not null references public.plans(id) on delete cascade,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  weights jsonb not null default '{}',
  starts date,  -- eigener Zeitraum, leer = wie im Plan
  ends date,
  check (ends >= starts),
  primary key (plan_id, athlete_id)
);

-- Durchgeführte Trainings. SOLL wird mitkopiert, damit spätere
-- Planänderungen die Vergangenheit nicht verfälschen.
create table public.sessions (
  id uuid primary key,
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  plan_id uuid,  -- bewusst ohne Fremdschlüssel: Offline-Training bleibt gültig, auch wenn der Plan gelöscht wurde
  plan_title text not null check (char_length(plan_title) <= 60),
  started_at timestamptz not null,
  finished_at timestamptz,
  rpe int check (rpe between 1 and 10),
  note text not null default '' check (char_length(note) <= 1000),
  entries jsonb not null check (jsonb_typeof(entries) = 'array' and pg_column_size(entries) < 100000)
);

create index on public.athletes (group_id);
create index on public.exercises (group_id);
create index on public.plans (group_id);
create index on public.assignments (athlete_id);
create index on public.sessions (athlete_id, started_at desc);

-- Hilfsfunktionen (security definer, damit sich die Regeln nicht gegenseitig aufrufen)
create function public.coach_group() returns uuid
language sql stable security definer set search_path = public as $$
  select id from groups where coach_id = auth.uid() limit 1
$$;

create function public.my_athlete() returns uuid
language sql stable security definer set search_path = public as $$
  select id from athletes where user_id = auth.uid()
$$;

create function public.my_group() returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from athletes where user_id = auth.uid()
$$;

create function public.coaches_athlete(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes t join groups g on g.id = t.group_id where t.id = a and g.coach_id = auth.uid())
$$;

create function public.coaches_plan(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plans t join groups g on g.id = t.group_id where t.id = p and g.coach_id = auth.uid())
$$;

create function public.has_plan(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from assignments s join athletes a on a.id = s.athlete_id where s.plan_id = p and a.user_id = auth.uid())
$$;

create function public.new_code() returns text
language sql volatile set search_path = public, extensions as $$
  -- 10 Zeichen ohne verwechselbare (0/O, 1/I/L), kryptografisch zufällig
  select string_agg(substr('23456789ABCDEFGHJKMNPQRSTUVWXYZ2', (get_byte(b, i) & 31) + 1, 1), '')
  from (select gen_random_bytes(10) as b) r, generate_series(0, 9) i
$$;

alter table public.groups enable row level security;
alter table public.athletes enable row level security;
alter table public.athlete_codes enable row level security;
alter table public.exercises enable row level security;
alter table public.plans enable row level security;
alter table public.assignments enable row level security;
alter table public.sessions enable row level security;

create policy "group read" on public.groups for select to authenticated
  using (coach_id = auth.uid() or id = public.my_group());
create policy "group rename" on public.groups for update to authenticated
  using (coach_id = auth.uid()) with check (coach_id = auth.uid());

create policy "athletes read" on public.athletes for select to authenticated
  using (group_id = public.coach_group() or user_id = auth.uid());
create policy "athletes rename" on public.athletes for update to authenticated
  using (group_id = public.coach_group()) with check (group_id = public.coach_group());
create policy "athletes delete" on public.athletes for delete to authenticated
  using (group_id = public.coach_group());

create policy "codes read" on public.athlete_codes for select to authenticated
  using (public.coaches_athlete(athlete_id));

create policy "exercises coach" on public.exercises for all to authenticated
  using (group_id = public.coach_group()) with check (group_id = public.coach_group());
create policy "exercises read" on public.exercises for select to authenticated
  using (group_id = public.my_group());

create policy "plans coach" on public.plans for all to authenticated
  using (group_id = public.coach_group()) with check (group_id = public.coach_group());
create policy "plans read assigned" on public.plans for select to authenticated
  using (active and public.has_plan(id));

create policy "assignments coach" on public.assignments for all to authenticated
  using (public.coaches_plan(plan_id))
  with check (public.coaches_plan(plan_id) and public.coaches_athlete(athlete_id));
create policy "assignments read own" on public.assignments for select to authenticated
  using (athlete_id = public.my_athlete());

create policy "sessions own" on public.sessions for all to authenticated
  using (athlete_id = public.my_athlete()) with check (athlete_id = public.my_athlete());
create policy "sessions coach read" on public.sessions for select to authenticated
  using (public.coaches_athlete(athlete_id));
create policy "sessions coach delete" on public.sessions for delete to authenticated
  using (public.coaches_athlete(athlete_id));

-- Gruppe gründen. Es gibt genau eine Gruppe je Datenbank: Sobald der Trainer
-- sie angelegt hat, kann kein Fremder mehr eine eigene Gruppe eröffnen.
create function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Nur mit Trainer-Konto möglich';
  end if;
  perform pg_advisory_xact_lock(4711);
  if exists (select 1 from groups) then raise exception 'Es gibt schon eine Gruppe in dieser App'; end if;
  insert into groups(name, coach_id) values (p_name, auth.uid()) returning id into g;
  insert into exercises(group_id, name, category, unit, bar) values
    (g, 'Kniebeuge', 'Beine', 'kg', 20), (g, 'Frontkniebeuge', 'Beine', 'kg', 20),
    (g, 'Bulgarische Kniebeuge', 'Beine', 'kg', null), (g, 'Wadenheben', 'Beine', 'kg', null),
    (g, 'Kreuzheben', 'Hüfte und Rücken', 'kg', 20), (g, 'Rumänisches Kreuzheben', 'Hüfte und Rücken', 'kg', 20),
    (g, 'Hip Thrust', 'Hüfte und Rücken', 'kg', 20), (g, 'Nordic Curls', 'Hüfte und Rücken', 'bw', null),
    (g, 'Bankdrücken', 'Oberkörper', 'kg', 20), (g, 'Schulterdrücken', 'Oberkörper', 'kg', 20),
    (g, 'Langhantelrudern', 'Oberkörper', 'kg', 20), (g, 'Klimmzüge', 'Oberkörper', 'bw', null),
    (g, 'Umsetzen', 'Schnellkraft', 'kg', 20), (g, 'Reißen', 'Schnellkraft', 'kg', 20),
    (g, 'Kastensprünge', 'Schnellkraft', 'bw', null),
    (g, 'Unterarmstütz', 'Rumpf', 'sec', null), (g, 'Seitstütz', 'Rumpf', 'sec', null);
  return g;
end $$;

create function public.add_athlete(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if coach_group() is null then raise exception 'Nur für den Trainer'; end if;
  insert into athletes(group_id, name) values (coach_group(), p_name) returning id into a;
  insert into athlete_codes(athlete_id, code) values (a, new_code());
  return a;
end $$;

-- Neuer Code: der alte gilt nicht mehr, das verbundene Gerät wird getrennt
create function public.reset_code(p_athlete uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not coaches_athlete(p_athlete) then raise exception 'Nur für den Trainer'; end if;
  update athlete_codes set code = new_code() where athlete_id = p_athlete;
  update athletes set user_id = null where id = p_athlete;
end $$;

-- Athlet meldet sich mit Code an. Ein neues Gerät ersetzt das alte.
create function public.claim_athlete(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare a uuid;
begin
  if auth.uid() is null then raise exception 'Nicht angemeldet'; end if;
  if coach_group() is not null then raise exception 'Das ist ein Trainer-Konto'; end if;
  select athlete_id into a from athlete_codes where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'));
  if a is null then raise exception 'Code nicht gefunden'; end if;
  update athletes set user_id = null where user_id = auth.uid() and id <> a;
  update athletes set user_id = auth.uid() where id = a;
  return a;
end $$;

-- Plan samt Zuteilungen in einem Schritt speichern
create function public.save_plan(p_plan jsonb, p_assignments jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare p uuid := (p_plan ->> 'id')::uuid;
begin
  if coach_group() is null then raise exception 'Nur für den Trainer'; end if;
  insert into plans(id, group_id, title, note, days, active, starts, ends, exclusive, items)
  values (p, coach_group(), p_plan ->> 'title', coalesce(p_plan ->> 'note', ''),
    array(select jsonb_array_elements_text(p_plan -> 'days')::int), (p_plan ->> 'active')::boolean,
    (p_plan ->> 'starts')::date, (p_plan ->> 'ends')::date, coalesce((p_plan ->> 'exclusive')::boolean, false), p_plan -> 'items')
  on conflict (id) do update set title = excluded.title, note = excluded.note, days = excluded.days,
    active = excluded.active, starts = excluded.starts, ends = excluded.ends, exclusive = excluded.exclusive, items = excluded.items;
  delete from assignments where plan_id = p;
  insert into assignments(plan_id, athlete_id, weights, starts, ends)
    select p, (x ->> 'athleteId')::uuid, coalesce(x -> 'weights', '{}'), (x ->> 'starts')::date, (x ->> 'ends')::date
    from jsonb_array_elements(p_assignments) x;
end $$;

-- Tabellenrechte (die Zeilen-Regeln oben schränken weiter ein)
revoke all on all tables in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant usage on schema public to authenticated;
grant select on public.groups, public.athletes, public.athlete_codes to authenticated;
grant update (name) on public.groups to authenticated;
grant update (name) on public.athletes to authenticated;
grant delete on public.athletes to authenticated;
grant select, insert, update, delete on public.exercises, public.plans, public.assignments, public.sessions to authenticated;
grant execute on function public.coach_group, public.my_athlete, public.my_group, public.coaches_athlete, public.coaches_plan,
  public.has_plan, public.create_group, public.add_athlete, public.reset_code, public.claim_athlete, public.save_plan to authenticated;

-- Live-Aktualisierung
alter publication supabase_realtime add table public.sessions, public.plans, public.assignments;

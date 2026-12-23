-- Ergänzung: mehrere Trainer in einer Gruppe.
-- Nach schema.sql einmal im Supabase SQL Editor ausführen. Vorhandene Daten bleiben unverändert.
-- Alle Trainer sehen und bearbeiten dieselben Athleten und Pläne.
begin;

create table public.coaches (
  user_id uuid primary key references auth.users(id) on delete cascade,
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null default 'Trainer' check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create index on public.coaches (group_id);
insert into public.coaches (user_id, group_id) select coach_id, id from public.groups;

-- Einladungen für Trainer: einmal gültig, höchstens 7 Tage
create table public.coach_invites (
  group_id uuid primary key references public.groups(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null default now() + interval '7 days'
);

alter table public.coaches enable row level security;
alter table public.coach_invites enable row level security;  -- ohne Regel: nur über die Funktionen unten erreichbar

create or replace function public.coach_group() returns uuid
language sql stable security definer set search_path = public as $$
  select group_id from coaches where user_id = auth.uid()
$$;
create or replace function public.coaches_athlete(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from athletes t join coaches c on c.group_id = t.group_id where t.id = a and c.user_id = auth.uid())
$$;
create or replace function public.coaches_plan(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plans t join coaches c on c.group_id = t.group_id where t.id = p and c.user_id = auth.uid())
$$;

alter policy "group read" on public.groups using (id = public.coach_group() or id = public.my_group());
alter policy "group rename" on public.groups using (id = public.coach_group()) with check (id = public.coach_group());
create policy "coaches read" on public.coaches for select to authenticated using (group_id = public.coach_group());
create policy "coaches rename self" on public.coaches for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Wer eine Gruppe gründet, ist automatisch ihr erster Trainer
create function public.add_founder() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into coaches(user_id, group_id) values (new.coach_id, new.id);
  return new;
end $$;
create trigger add_founder after insert on public.groups for each row execute function public.add_founder();

create function public.invite_coach() returns text
language plpgsql security definer set search_path = public as $$
declare c text := new_code();
begin
  if coach_group() is null then raise exception 'Nur für Trainer'; end if;
  insert into coach_invites(group_id, code) values (coach_group(), c)
    on conflict (group_id) do update set code = excluded.code, expires_at = excluded.expires_at;
  return c;
end $$;

create function public.join_as_coach(p_code text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Nur mit Trainer-Konto möglich';
  end if;
  if coach_group() is not null then raise exception 'Du bist schon Trainer'; end if;
  delete from coach_invites where code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')) and expires_at > now()
    returning group_id into g;
  if g is null then raise exception 'Trainer-Code ungültig oder abgelaufen'; end if;
  insert into coaches(user_id, group_id, name) values (auth.uid(), g, p_name);
end $$;

-- Nur wer die Gruppe gegründet hat, kann anderen Trainern den Zugang entziehen
create function public.remove_coach(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from groups where id = coach_group() and coach_id = auth.uid()) then
    raise exception 'Das kann nur, wer die Gruppe gegründet hat';
  end if;
  if p_user = auth.uid() then raise exception 'Du kannst dich nicht selbst entfernen'; end if;
  delete from coaches where user_id = p_user and group_id = coach_group();
  delete from coach_invites where group_id = coach_group();
end $$;

revoke all on public.coaches, public.coach_invites from anon, authenticated;
grant select, update (name) on public.coaches to authenticated;
revoke execute on function public.add_founder, public.invite_coach, public.join_as_coach, public.remove_coach from public, anon, authenticated;
grant execute on function public.invite_coach, public.join_as_coach, public.remove_coach to authenticated;

commit;

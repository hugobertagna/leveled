-- Performances (courses, charges, répétitions), une ligne par essai.
create table public.perfs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind ~ '^[a-z0-9_]{2,20}$'),
  day date not null,
  value numeric not null check (value > 0 and value < 1000000),
  reps smallint check (reps between 1 and 100),
  created_at timestamptz not null default now()
);
create index perfs_user_idx on public.perfs (user_id, day);
alter table public.perfs enable row level security;
create policy perfs_own on public.perfs for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.perfs from anon;

-- Journal des points de stats. Chaque stat part de 500 ; key évite de compter deux fois le même fait.
create table public.stat_events (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  key text not null check (length(key) between 1 and 80),
  day date not null,
  stat text not null check (stat in ('f', 'e', 'a', 'v', 'r')),
  delta smallint not null check (delta between -50 and 50),
  label text not null check (length(label) <= 120),
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);
create index stat_events_day_idx on public.stat_events (user_id, day);
alter table public.stat_events enable row level security;
create policy stat_events_own on public.stat_events for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.stat_events from anon;

-- Santé jour par jour, écrite par la fonction serveur ; l'application peut seulement lire.
create table public.health_days (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  steps integer,
  bpm_avg numeric,
  bpm_rest numeric,
  sleep_min integer,
  primary key (user_id, day)
);
alter table public.health_days enable row level security;
create policy health_days_read on public.health_days for select to authenticated using ((select auth.uid()) = user_id);
revoke all on public.health_days from anon, authenticated;
grant select on public.health_days to authenticated;

-- scored_to : dernier jour déjà jugé (séances manquées, jours inactifs).
alter table public.profiles
  add column step_goal integer not null default 7000 check (step_goal between 1000 and 50000),
  add column scored_to date;

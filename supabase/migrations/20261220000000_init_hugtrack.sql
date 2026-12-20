-- Schéma HugTrack (déjà appliqué au projet Supabase « hugtrack »).
create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  prenom text,
  goal_kg numeric(5,1) check (goal_kg is null or goal_kg between 20 and 400),
  rest_dur integer not null default 90 check (rest_dur between 10 and 900),
  program jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table public.weights (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  kg numeric(5,1) not null check (kg between 20 and 400),
  created_at timestamptz not null default now(),
  primary key (user_id, day)
);

create table public.workouts (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  done boolean not null default false,
  duration_s integer check (duration_s is null or duration_s >= 0),
  sets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, day)
);

alter table public.profiles enable row level security;
alter table public.weights enable row level security;
alter table public.workouts enable row level security;

-- Chaque compte ne lit et n'écrit que ses propres lignes.
create policy "profiles_own" on public.profiles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "weights_own" on public.weights for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "workouts_own" on public.workouts for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.profiles, public.weights, public.workouts from anon;
grant select, insert, update, delete on public.profiles, public.weights, public.workouts to authenticated;

-- Une ligne par série réellement faite : sert à l'affichage de la séance et aux graphiques de progression.
create table public.set_logs (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day date not null,
  exercise text not null check (char_length(exercise) between 1 and 80),
  set_no smallint not null check (set_no between 1 and 30),
  kg numeric(6,2) not null default 0 check (kg between 0 and 1000),
  reps smallint not null check (reps between 0 and 1000),
  created_at timestamptz not null default now(),
  primary key (user_id, day, exercise, set_no)
);
create index set_logs_by_exercise on public.set_logs (user_id, exercise, day);
alter table public.set_logs enable row level security;
create policy "set_logs_own" on public.set_logs for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.set_logs from anon;
grant select, insert, update, delete on public.set_logs to authenticated;

-- Résumé par exercice (respecte les règles d'accès de la table).
create view public.exercise_stats with (security_invoker = true) as
  select user_id, exercise, count(*)::int as sets, max(day) as last_day
  from public.set_logs group by user_id, exercise;
revoke all on public.exercise_stats from anon;
grant select on public.exercise_stats to authenticated;

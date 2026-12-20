-- Ajoute à la vue la charge de la première séance et la meilleure charge : sert au calcul des points de rang.
create or replace view public.exercise_stats with (security_invoker = true) as
  select s.user_id, s.exercise, count(*)::int as sets, max(s.day) as last_day,
         max(s.kg) as max_kg,
         max(s.kg) filter (where s.day = f.first_day) as first_kg,
         count(distinct s.day)::int as days
  from public.set_logs s
  join (select user_id, exercise, min(day) as first_day from public.set_logs group by user_id, exercise) f
    on f.user_id = s.user_id and f.exercise = s.exercise
  group by s.user_id, s.exercise;
revoke all on public.exercise_stats from anon;
grant select on public.exercise_stats to authenticated;

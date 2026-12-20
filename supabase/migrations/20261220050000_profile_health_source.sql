-- Source de santé choisie dans la rubrique Santé (google, withings, oura, garmin, polar, whoop, apple, samsung).
alter table public.profiles add column if not exists health_source text;

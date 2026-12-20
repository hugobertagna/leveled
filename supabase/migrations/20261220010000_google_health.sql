-- Jeton Google de chaque compte : lisible uniquement par la fonction serveur (aucune règle d'accès côté application).
create table public.health_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  refresh_token text not null,
  scopes text,
  linked_at timestamptz not null default now()
);
alter table public.health_links enable row level security;
revoke all on public.health_links from anon, authenticated;

-- Dernières données Google Health lues : l'application ne peut que les lire, pour son propre compte.
create table public.health_cache (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  synced_at timestamptz not null default now()
);
alter table public.health_cache enable row level security;
create policy "health_cache_read_own" on public.health_cache for select to authenticated
  using ((select auth.uid()) = user_id);
revoke all on public.health_cache from anon, authenticated;
grant select on public.health_cache to authenticated;

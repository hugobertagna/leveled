-- Clé personnelle du widget iPhone : seule son empreinte est gardée, lisible uniquement par la fonction serveur.
create table public.widget_tokens (
  user_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table public.widget_tokens enable row level security;
revoke all on public.widget_tokens from anon, authenticated;

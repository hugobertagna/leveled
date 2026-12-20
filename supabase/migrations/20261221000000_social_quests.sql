-- Identifiant public, photo, réglages de partage, résumé partagé, amis et quêtes du jour.
alter table public.profiles
  add column username text,
  add column avatar text,
  add column share jsonb not null default '{"rang":true,"seances":true,"poids":false,"sante":false}',
  add column card jsonb not null default '{}';
alter table public.profiles
  add constraint profiles_username_fmt check (username ~ '^[a-z0-9_.]{3,20}$'),
  add constraint profiles_avatar_ok check (avatar is null or (length(avatar) < 80000 and avatar like 'data:image/jpeg;base64,%')),
  add constraint profiles_card_len check (length(card::text) < 4000),
  add constraint profiles_share_len check (length(share::text) < 300);
create unique index profiles_username_key on public.profiles (username);

-- Amis : aucune lecture directe, tout passe par les fonctions ci-dessous.
create table public.friendships (
  requester uuid not null references auth.users on delete cascade,
  addressee uuid not null references auth.users on delete cascade,
  accepted boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);
create index friendships_addressee_idx on public.friendships (addressee);
alter table public.friendships enable row level security;
revoke all on public.friendships from anon, authenticated;

create function public.friend_request(handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid()); other uuid; n int;
begin
  if me is null then raise exception 'unauthorized'; end if;
  select p.user_id into other from public.profiles p where p.username = lower(trim(leading '@' from trim(handle)));
  if other is null then return 'introuvable'; end if;
  if other = me then return 'soi'; end if;
  if exists (select 1 from public.friendships f where f.requester = other and f.addressee = me) then
    update public.friendships f set accepted = true where f.requester = other and f.addressee = me;
    return 'amis';
  end if;
  if (select count(*) from public.friendships f where f.requester = me and not f.accepted) >= 30 then return 'limite'; end if;
  insert into public.friendships (requester, addressee) values (me, other) on conflict do nothing;
  get diagnostics n = row_count;
  return case when n = 1 then 'envoyee' else 'deja' end;
end $$;

-- accept = true : accepter une demande reçue. accept = false : refuser, annuler ou retirer.
create function public.friend_set(other uuid, accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare me uuid := (select auth.uid());
begin
  if me is null then raise exception 'unauthorized'; end if;
  if accept then update public.friendships f set accepted = true where f.requester = other and f.addressee = me;
  else delete from public.friendships f where (f.requester = me and f.addressee = other) or (f.requester = other and f.addressee = me);
  end if;
end $$;

-- Un ami accepté ne voit que les parties du résumé que l'autre a choisi de partager.
create function public.friends_list() returns table (friend_id uuid, username text, prenom text, avatar text, etat text, card jsonb)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.username,
    case when f.accepted or f.addressee = (select auth.uid()) then p.prenom end,
    case when f.accepted or f.addressee = (select auth.uid()) then p.avatar end,
    case when f.accepted then 'ami' when f.requester = (select auth.uid()) then 'envoyee' else 'recue' end,
    case when f.accepted then coalesce((select jsonb_object_agg(e.key, e.value) from jsonb_each(p.card) e where p.share -> e.key = 'true'::jsonb), '{}'::jsonb) else '{}'::jsonb end
  from public.friendships f
  join public.profiles p on p.user_id = case when f.requester = (select auth.uid()) then f.addressee else f.requester end
  where (select auth.uid()) in (f.requester, f.addressee)
$$;
revoke all on function public.friend_request(text), public.friend_set(uuid, boolean), public.friends_list() from public, anon;
grant execute on function public.friend_request(text), public.friend_set(uuid, boolean), public.friends_list() to authenticated;

-- Quêtes du jour : les objectifs cochés, avec les points gagnés au moment où ils l'ont été.
create table public.quests (
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  tasks jsonb not null default '[]' check (length(tasks::text) < 1000),
  primary key (user_id, day)
);
alter table public.quests enable row level security;
create policy quests_own on public.quests for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.quests from anon;

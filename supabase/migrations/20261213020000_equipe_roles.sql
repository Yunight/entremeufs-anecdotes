-- L'équipe : un nom d'affichage et un rôle par membre.
--   admin   : tout, y compris ajouter, retirer et changer le rôle des membres ;
--   editeur : tout sur les anecdotes (lire, trier, annoter, supprimer, exporter), pas l'équipe.
-- Chaque membre est rattaché à son compte : changer d'adresse e-mail ne fait pas perdre l'accès.

create type public.role as enum ('admin', 'editeur');

alter table public.equipe
  add column user_id uuid references auth.users (id) on delete cascade,
  add column nom text,
  add column role public.role not null default 'editeur';

-- Les membres déjà inscrits deviennent admins : au lancement, c'est la créatrice du projet.
update public.equipe e set user_id = u.id from auth.users u where lower(u.email) = e.email;
update public.equipe set role = 'admin', nom = split_part(email, '@', 1);
-- Une adresse sans compte ne pouvait de toute façon pas se connecter ; on l'ajoutera par l'écran Équipe.
delete from public.equipe where user_id is null;

alter table public.equipe drop constraint equipe_pkey;
alter table public.equipe alter column user_id set not null, alter column nom set not null;
alter table public.equipe add primary key (user_id);
alter table public.equipe add constraint equipe_email_unique unique (email);
alter table public.equipe
  add constraint equipe_nom_check check (char_length(btrim(nom)) between 1 and 60);

-- Membre : compte à l'adresse confirmée, non bloqué, présent dans `equipe`.
create or replace function prive.est_equipe() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.equipe e
    join auth.users u on u.id = e.user_id
    where e.user_id = auth.uid()
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until < now())
  );
$$;

create function prive.est_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select prive.est_equipe())
    and exists (select 1 from public.equipe where user_id = auth.uid() and role = 'admin');
$$;
revoke all on function prive.est_admin() from public, anon;
grant execute on function prive.est_admin() to authenticated;

-- Pour l'API (clé secrète seulement) : le rôle d'un compte, aux mêmes conditions que les règles.
create function public.role_de(compte uuid) returns public.role
language sql stable security definer set search_path = '' as $$
  select e.role
  from public.equipe e
  join auth.users u on u.id = e.user_id
  where e.user_id = compte
    and u.email_confirmed_at is not null
    and (u.banned_until is null or u.banned_until < now());
$$;
-- Pour l'API : le compte qui porte déjà cette adresse (quelqu'un qui en avait un avant).
create function public.compte_de(adresse text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where lower(email) = lower(btrim(adresse));
$$;
revoke all on function public.role_de(uuid), public.compte_de(text) from public, anon, authenticated;
grant execute on function public.role_de(uuid), public.compte_de(text) to service_role;

-- Droits : l'équipe voit l'équipe (pour les noms) ; chacun change son nom, l'admin aussi les rôles.
-- Ajouter ou retirer quelqu'un passe par l'API, qui crée ou supprime aussi son compte.
drop policy "chacun se voit" on public.equipe;
create policy "l'équipe se voit" on public.equipe
  for select to authenticated using ((select prive.est_equipe()));
create policy "soi-même ou l'admin modifie" on public.equipe
  for update to authenticated
  using ((select prive.est_admin()) or (user_id = (select auth.uid()) and (select prive.est_equipe())))
  with check ((select prive.est_admin()) or (user_id = (select auth.uid()) and (select prive.est_equipe())));
grant update (nom, role) on public.equipe to authenticated;
grant select, insert, update, delete on public.equipe to service_role;

-- Garde-fous, quel que soit le chemin : seule une admin change un rôle, et il reste toujours une admin.
-- `security invoker` : `current_user` est le rôle de la personne connectée (authenticated).
create function prive.garder_equipe() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.role is distinct from old.role
    and current_user = 'authenticated' and not (select prive.est_admin()) then
    raise exception 'Seule une admin change les rôles' using errcode = 'PT403';
  end if;
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
    and not exists (select 1 from public.equipe where role = 'admin' and user_id <> old.user_id) then
    raise exception 'Il faut garder au moins une admin' using errcode = 'PT409';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger equipe_garde before update or delete on public.equipe
  for each row execute function prive.garder_equipe();

-- Quand quelqu'un confirme sa nouvelle adresse, la liste de l'équipe suit.
create function prive.suivre_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.equipe set email = lower(new.email) where user_id = new.id;
  return new;
end;
$$;
create trigger equipe_suit_email after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function prive.suivre_email();

-- « Modifiée par » : le nom d'affichage du moment, plutôt que l'adresse e-mail.
create or replace function public.noter_modification() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifie_le := now();
  new.modifie_par := coalesce(
    (select nom from public.equipe where user_id = auth.uid()),
    auth.jwt() ->> 'email'
  );
  return new;
end;
$$;

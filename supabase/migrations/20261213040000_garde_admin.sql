-- Corrige aussi le retrait d'un membre par l'API : le déclencheur appelait est_admin(), interdite
-- à la clé secrète, et le retrait échouait.
--
-- « Il reste toujours une admin » : seulement une admin qui peut vraiment agir (adresse confirmée,
-- compte non bloqué), comme est_admin(). Une admin bloquée ne compte plus pour la garde.
-- `security definer` : la personne connectée ne lit pas auth.users, cette fonction si.
create function prive.autre_admin_valide(sauf uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.equipe e
    join auth.users u on u.id = e.user_id
    where e.role = 'admin'
      and e.user_id <> sauf
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until < now())
  );
$$;
revoke all on function prive.autre_admin_valide(uuid) from public, anon;
-- L'API (clé secrète) retire des membres : le déclencheur appelle alors cette fonction pour elle.
grant usage on schema prive to service_role;
grant execute on function prive.autre_admin_valide(uuid) to authenticated, service_role;

create or replace function prive.garder_equipe() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  -- Deux « if » : est_admin() ne doit être appelée que pour une personne connectée, l'API
  -- (service_role) n'y a pas droit.
  if tg_op = 'UPDATE' and new.role is distinct from old.role and current_user = 'authenticated' then
    if not (select prive.est_admin()) then
      raise exception 'Seule une admin change les rôles' using errcode = 'PT403';
    end if;
  end if;
  if old.role = 'admin' and (tg_op = 'DELETE' or new.role <> 'admin')
    and not (select prive.autre_admin_valide(old.user_id)) then
    raise exception 'Il faut garder au moins une admin' using errcode = 'PT409';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

-- Fonctions de déclencheur : personne n'a à les appeler (PostgreSQL les ouvre à tous par défaut).
revoke all on function prive.garder_equipe(), prive.suivre_email() from public, anon, authenticated;

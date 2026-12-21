-- Le calendrier des lundis : le podcast sort chaque lundi, et l'équipe prévoit plusieurs semaines
-- d'avance quelles anecdotes passeront à l'antenne, et dans quel ordre.
--
-- * Une anecdote est prévue pour un seul lundi (`lundi`), à une place dans l'épisode (`rang`).
-- * Le lundi de la sortie (heure de Paris), celles qui sont prévues passent « lues à l'antenne »
--   (`publier_lundis`, appelée par les coulisses à l'ouverture).
-- * Chaque lundi a ses réglages facultatifs (`lundis`) : un titre, le temps de lecture visé, ou
--   « pas d'anecdotes ce lundi ».

alter table public.anecdotes
  add column lundi date check (extract(isodow from lundi) = 1),
  add column rang smallint check (rang between 1 and 1000),
  -- Le nombre de mots, pour additionner les durées à voix haute sans charger les textes.
  add column mots integer generated always as (
    coalesce(array_length(
      regexp_split_to_array(regexp_replace(texte, '^\s+|\s+$', '', 'g'), '\s+'), 1), 0)
  ) stored;

create index anecdotes_lundi on public.anecdotes (lundi, rang) where lundi is not null;

grant update (lundi, rang) on public.anecdotes to authenticated;

-- Le calendrier reste cohérent quel que soit le chemin (coulisses, SQL à la main) :
--   * prévue pour un lundi, une anecdote est retenue ;
--   * remise en « nouvelle » ou écartée, elle n'est plus prévue ;
--   * lue à l'antenne puis remise en « retenue » sans autre lundi (coupée au montage, par
--     exemple), elle retourne dans la réserve.
create function prive.garder_calendrier() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.lundi is not null and new.lundi is distinct from old.lundi
    and new.statut in ('nouvelle', 'ecartee') then
    new.statut := 'retenue';
  elsif new.statut is distinct from old.statut and new.statut in ('nouvelle', 'ecartee') then
    new.lundi := null;
  elsif old.statut = 'lue' and new.statut = 'retenue' and new.lundi is not distinct from old.lundi
    and new.lundi <= (now() at time zone 'Europe/Paris')::date then
    new.lundi := null;
  end if;
  if new.lundi is null then new.rang := null; end if;
  return new;
end;
$$;
revoke all on function prive.garder_calendrier() from public, anon, authenticated;
create trigger anecdotes_calendrier before update on public.anecdotes
  for each row execute function prive.garder_calendrier();

/**
 * Le lundi de la sortie et après : les anecdotes prévues passent « lues à l'antenne ». Renvoie le
 * nombre d'anecdotes basculées. `security invoker` : les règles de la table s'appliquent, seule
 * l'équipe change quelque chose.
 */
create function public.publier_lundis() returns integer
language sql security invoker set search_path = '' as $$
  with basculees as (
    update public.anecdotes set statut = 'lue'
    where lundi <= (now() at time zone 'Europe/Paris')::date
      and statut in ('nouvelle', 'retenue')
    returning 1
  )
  select count(*)::integer from basculees;
$$;
revoke all on function public.publier_lundis() from public, anon, authenticated;
grant execute on function public.publier_lundis() to authenticated;

-- Les réglages d'un lundi. Sans ligne, les coulisses prennent les valeurs par défaut.
create table public.lundis (
  lundi date primary key check (extract(isodow from lundi) = 1),
  -- « Spécial Saint-Valentin », par exemple.
  titre text check (char_length(titre) <= 120),
  -- Le temps de lecture à voix haute visé pour les anecdotes de l'épisode, en minutes.
  duree_cible smallint not null default 20 check (duree_cible between 1 and 240),
  -- Pas d'anecdotes ce lundi (vacances, invitée, rediffusion).
  pause boolean not null default false,
  modifie_le timestamptz not null default now()
);
alter table public.lundis enable row level security;

create function prive.dater_lundi() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.modifie_le := now();
  return new;
end;
$$;
revoke all on function prive.dater_lundi() from public, anon, authenticated;
create trigger lundis_modification before update on public.lundis
  for each row execute function prive.dater_lundi();

-- `lundi` aussi en modification : l'« upsert » de l'API (insérer ou mettre à jour) le réécrit.
revoke all on public.lundis from anon, authenticated;
grant select on public.lundis to authenticated;
grant insert (lundi, titre, duree_cible, pause) on public.lundis to authenticated;
grant update (lundi, titre, duree_cible, pause) on public.lundis to authenticated;
create policy "l'équipe voit les lundis" on public.lundis
  for select to authenticated using ((select prive.est_equipe()));
create policy "l'équipe prépare un lundi" on public.lundis
  for insert to authenticated with check ((select prive.est_equipe()));
create policy "l'équipe règle un lundi" on public.lundis
  for update to authenticated using ((select prive.est_equipe()))
  with check ((select prive.est_equipe()));

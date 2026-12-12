-- Anecdotes du podcast Entre Meufs : dépôt anonyme depuis la page publique, lecture par l'équipe.
--
-- Qui peut quoi :
--   * le public ne touche jamais la base : il passe par /api/anecdotes (Vercel), qui appelle
--     deposer_anecdotes avec la clé secrète ;
--   * l'équipe (adresses de public.equipe, connectées par Supabase Auth) lit, trie, annote,
--     supprime ;
--   * personne ne peut modifier le texte d'une anecdote ni sa date.

create extension if not exists unaccent with schema extensions;

-- Recherche en français, sans tenir compte des accents : « ete » trouve « été ».
create text search configuration public.francais (copy = pg_catalog.french);
alter text search configuration public.francais
  alter mapping for hword, hword_part, word with extensions.unaccent, french_stem;

create type public.statut as enum ('nouvelle', 'retenue', 'lue', 'ecartee');

create table public.themes (
  slug text primary key check (slug ~ '^[a-z]+$'),
  titre text not null,
  ordre smallint not null,
  -- Un thème désactivé n'accepte plus d'anecdotes, les anciennes restent.
  actif boolean not null default true
);

insert into public.themes (slug, titre, ordre) values
  ('ex', 'Les exs de la muerte', 1),
  ('orgasme', 'Découverte incongrue de l''orgasme', 2),
  ('voisins', 'Pires anecdotes de voisins', 3),
  ('evjf', 'Pires anecdotes d''EVJF', 4),
  ('droles', 'Vos anecdotes drôles', 5),
  ('dates', 'Les pires dates', 6),
  ('amities', 'Les amitiés toxiques', 7),
  ('trompe', 'Comment j''ai découvert qu''il me trompait', 8),
  ('voyage', 'Ma pire anecdote de voyage', 9),
  ('coeur', 'Vos courriers du cœur', 10);

create table public.anecdotes (
  id uuid primary key default gen_random_uuid(),
  -- Les anecdotes envoyées ensemble partagent ce numéro, sans rien dire de qui les a envoyées.
  envoi uuid not null,
  theme text not null references public.themes on update cascade,
  texte text not null check (char_length(texte) between 1 and 10000),
  statut public.statut not null default 'nouvelle',
  favori boolean not null default false,
  note text check (char_length(note) <= 2000),
  cree_le timestamptz not null default now(),
  modifie_le timestamptz,
  modifie_par text,
  recherche tsvector generated always as (to_tsvector('public.francais', texte)) stored
);

create index anecdotes_cree_le on public.anecdotes (cree_le desc);
create index anecdotes_theme on public.anecdotes (theme, cree_le desc);
create index anecdotes_statut on public.anecdotes (statut, cree_le desc);
create index anecdotes_envoi on public.anecdotes (envoi);
create index anecdotes_recherche on public.anecdotes using gin (recherche);

-- L'équipe : adresses autorisées à ouvrir les coulisses. Ajouter quelqu'un :
--   insert into public.equipe (email) values ('prenom@exemple.fr');
-- (et lui créer un compte dans Supabase, Authentication > Users).
create table public.equipe (
  email text primary key check (email = lower(email) and email like '%_@_%'),
  ajoute_le timestamptz not null default now()
);

-- Limite d'envois. Une empreinte de l'adresse IP (jamais l'adresse elle-même), sans lien avec les
-- anecdotes, effacée au bout d'un jour.
create table public.envois_recents (
  empreinte text not null,
  cree_le timestamptz not null default now()
);
create index envois_recents_empreinte on public.envois_recents (empreinte, cree_le);

create function public.est_equipe() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.equipe where email = lower(auth.jwt() ->> 'email')
  );
$$;

-- Garde qui a touché une anecdote en dernier, et quand.
create function public.noter_modification() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifie_le := now();
  new.modifie_par := auth.jwt() ->> 'email';
  return new;
end;
$$;

create trigger anecdotes_modification before update on public.anecdotes
  for each row execute function public.noter_modification();

/**
 * Dépose les anecdotes d'un envoi. `anecdotes` : [{"theme": "ex", "texte": "…"}, …].
 * Erreurs renvoyées telles quelles par l'API de Supabase (PostgREST) : PT400 (envoi refusé),
 * PT429 (trop d'envois depuis la même adresse).
 */
create function public.deposer_anecdotes(empreinte text, anecdotes jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  numero uuid := gen_random_uuid();
begin
  if jsonb_typeof(anecdotes) is distinct from 'array'
    or jsonb_array_length(anecdotes) not between 1 and 20 then
    raise exception 'Envoi vide ou trop gros' using errcode = 'PT400';
  end if;
  if exists (
    select 1 from jsonb_array_elements(anecdotes) a
    left join public.themes t on t.slug = a ->> 'theme' and t.actif
    where t.slug is null
      or jsonb_typeof(a -> 'texte') is distinct from 'string'
      or char_length(btrim(a ->> 'texte')) not between 1 and 10000
  ) then
    raise exception 'Thème inconnu ou texte invalide' using errcode = 'PT400';
  end if;

  delete from public.envois_recents where cree_le < now() - interval '1 day';
  if (
    select count(*) from public.envois_recents r
    where r.empreinte = deposer_anecdotes.empreinte and r.cree_le > now() - interval '10 minutes'
  ) >= 5 then
    raise exception 'Trop d''envois' using errcode = 'PT429';
  end if;
  insert into public.envois_recents (empreinte) values (deposer_anecdotes.empreinte);

  insert into public.anecdotes (envoi, theme, texte)
  select numero, a ->> 'theme', btrim(a ->> 'texte') from jsonb_array_elements(anecdotes) a;
  return numero;
end;
$$;

-- Compte des anecdotes par thème et par statut, pour le haut du tableau de bord.
create function public.statistiques()
returns table (theme text, statut public.statut, nombre bigint)
language sql stable security invoker set search_path = '' as $$
  select theme, statut, count(*) from public.anecdotes group by theme, statut;
$$;

-- Droits. Supabase en donne beaucoup par défaut sur le schéma public : on repart de zéro.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

alter table public.themes enable row level security;
alter table public.anecdotes enable row level security;
alter table public.equipe enable row level security;
alter table public.envois_recents enable row level security;

grant select on public.themes to anon, authenticated;
create policy "tout le monde voit les thèmes" on public.themes
  for select to anon, authenticated using (true);

grant select, delete on public.anecdotes to authenticated;
grant update (statut, favori, note) on public.anecdotes to authenticated;
create policy "l'équipe lit" on public.anecdotes
  for select to authenticated using ((select public.est_equipe()));
create policy "l'équipe trie et annote" on public.anecdotes
  for update to authenticated using ((select public.est_equipe()))
  with check ((select public.est_equipe()));
create policy "l'équipe supprime" on public.anecdotes
  for delete to authenticated using ((select public.est_equipe()));

-- Chacun ne voit que sa propre ligne : de quoi savoir si l'on fait partie de l'équipe.
grant select on public.equipe to authenticated;
create policy "chacun se voit" on public.equipe
  for select to authenticated using (email = lower(auth.jwt() ->> 'email'));

grant execute on function public.est_equipe() to authenticated;
grant execute on function public.statistiques() to authenticated;
grant execute on function public.deposer_anecdotes(text, jsonb) to service_role;

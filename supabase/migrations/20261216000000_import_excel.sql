-- Import des réponses d'un Excel depuis les coulisses (admins seulement).
-- La page prépare les réponses (colonnes → thèmes, cases déjà lues, doublons du fichier) ; la base
-- refait les contrôles et écarte ce qu'elle a déjà : un même fichier importé deux fois n'ajoute rien.

-- Le texte « à comparer » : minuscules, sans accents ni ponctuation, espaces réduits.
create function prive.texte_a_comparer(texte text) returns text
language sql immutable parallel safe set search_path = '' as $$
  select btrim(regexp_replace(
    lower(extensions.unaccent('extensions.unaccent'::regdictionary, texte)),
    '[^[:alnum:]]+', ' ', 'g'
  ));
$$;
-- L'équipe en a besoin : l'index ci-dessous la calcule quand une anecdote change.
revoke all on function prive.texte_a_comparer(text) from public, anon;
grant execute on function prive.texte_a_comparer(text) to authenticated;

-- Un horodatage lu sans faire échouer tout le lot.
create function prive.horodatage(texte text) returns timestamptz
language plpgsql stable set search_path = '' as $$
begin
  return texte::timestamptz;
exception when others then
  return null;
end;
$$;
revoke all on function prive.horodatage(text) from public, anon, authenticated;

-- Pour retrouver vite une anecdote déjà là (l'empreinte garde l'index petit).
create index anecdotes_empreinte on public.anecdotes (theme, md5(prive.texte_a_comparer(texte)));

-- lignes : [{ "envoi": uuid, "theme": slug, "texte": "…", "cree_le": horodatage ou null }]
-- Renvoie le nombre d'anecdotes ajoutées (les autres étaient déjà là).
create function public.importer_anecdotes(lignes jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  ajoutees integer;
begin
  if not (select prive.est_admin()) then
    raise exception 'Réservé aux admins' using errcode = 'PT403';
  end if;
  if jsonb_typeof(lignes) is distinct from 'array' or jsonb_array_length(lignes) not between 1 and 500 then
    raise exception 'Lot vide ou trop gros' using errcode = 'PT400';
  end if;
  if exists (
    select 1 from jsonb_array_elements(lignes) l
    left join public.themes t on t.slug = l ->> 'theme'
    where t.slug is null
      or jsonb_typeof(l -> 'texte') is distinct from 'string'
      or char_length(btrim(l ->> 'texte')) not between 1 and 30000
      or (l ->> 'envoi') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(coalesce(l -> 'cree_le', 'null')) not in ('string', 'null')
  ) then
    raise exception 'Thème inconnu ou ligne invalide' using errcode = 'PT400';
  end if;

  with lues as (
    select
      (l ->> 'envoi')::uuid as envoi,
      l ->> 'theme' as theme,
      btrim(l ->> 'texte') as texte,
      -- Une date illisible ou à venir : celle de l'import.
      least(coalesce(prive.horodatage(l ->> 'cree_le'), now()), now()) as cree_le
    from jsonb_array_elements(lignes) l
  ),
  nouvelles as (
    select distinct on (theme, md5(prive.texte_a_comparer(texte))) *
    from lues
    where not exists (
      select 1 from public.anecdotes a
      where a.theme = lues.theme
        and md5(prive.texte_a_comparer(a.texte)) = md5(prive.texte_a_comparer(lues.texte))
    )
    order by theme, md5(prive.texte_a_comparer(texte)), cree_le
  )
  insert into public.anecdotes (envoi, theme, texte, cree_le)
  select envoi, theme, texte, cree_le from nouvelles;
  get diagnostics ajoutees = row_count;
  return ajoutees;
end;
$$;

revoke all on function public.importer_anecdotes(jsonb) from public, anon;
grant execute on function public.importer_anecdotes(jsonb) to authenticated;

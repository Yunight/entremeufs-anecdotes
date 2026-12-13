-- Identifiant anonyme de l'appareil : tiré au hasard par le navigateur, gardé sur l'appareil.
-- Il ne dit pas qui écrit ; il montre seulement que des anecdotes viennent du même appareil.
-- Aucun lien avec l'adresse IP ni avec la table des limites d'envoi.
alter table public.anecdotes add column auteur uuid;
create index anecdotes_auteur on public.anecdotes (auteur) where auteur is not null;

-- Même dépôt qu'avant, avec l'identifiant en plus (facultatif : une anecdote ne se perd jamais).
drop function public.deposer_anecdotes(text, jsonb);
create function public.deposer_anecdotes(empreinte text, anecdotes jsonb, auteur uuid default null)
returns uuid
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
      or char_length(btrim(a ->> 'texte')) not between 1 and 30000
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
  if (
    select count(*) from public.envois_recents r where r.cree_le > now() - interval '1 hour'
  ) >= 300 then
    raise exception 'Trop d''envois pour tout le monde' using errcode = 'PT429';
  end if;
  insert into public.envois_recents (empreinte) values (deposer_anecdotes.empreinte);

  insert into public.anecdotes (envoi, auteur, theme, texte)
  select numero, deposer_anecdotes.auteur, a ->> 'theme', btrim(a ->> 'texte')
  from jsonb_array_elements(anecdotes) a;
  return numero;
end;
$$;
revoke all on function public.deposer_anecdotes(text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.deposer_anecdotes(text, jsonb, uuid) to service_role;

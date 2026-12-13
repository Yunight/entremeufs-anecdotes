-- Les vraies réponses du Google Form sont longues : médiane 1 700 signes, 10 % au-delà de 6 000,
-- la plus longue à 16 000. On passe de 10 000 à 30 000 signes par anecdote, pour ne couper personne.
alter table public.anecdotes drop constraint anecdotes_texte_check;
alter table public.anecdotes
  add constraint anecdotes_texte_check check (char_length(texte) between 1 and 30000);

create or replace function public.deposer_anecdotes(empreinte text, anecdotes jsonb) returns uuid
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

  insert into public.anecdotes (envoi, theme, texte)
  select numero, a ->> 'theme', btrim(a ->> 'texte') from jsonb_array_elements(anecdotes) a;
  return numero;
end;
$$;
revoke all on function public.deposer_anecdotes(text, jsonb) from public, anon, authenticated;
grant execute on function public.deposer_anecdotes(text, jsonb) to service_role;

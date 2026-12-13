-- Durcissement après la revue de sécurité.

-- 1. Faire partie de l'équipe, c'est avoir un COMPTE dont l'adresse est confirmée et qui figure
--    dans `equipe`. Avant, l'e-mail écrit dans le jeton suffisait : si les inscriptions étaient
--    ouvertes par erreur sans confirmation d'adresse, on pouvait se créer un compte au nom d'une
--    adresse de l'équipe pas encore inscrite. Un compte bloqué (« ban ») n'entre plus non plus.
create or replace function prive.est_equipe() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from auth.users u
    join public.equipe e on e.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until < now())
  );
$$;
revoke all on function prive.est_equipe() from public, anon;
grant execute on function prive.est_equipe() to authenticated;

-- Sa propre ligne de l'équipe, aux mêmes conditions. `(select …)` : calculé une fois par requête.
drop policy "chacun se voit" on public.equipe;
create policy "chacun se voit" on public.equipe
  for select to authenticated
  using ((select prive.est_equipe()) and email = lower((select auth.jwt()) ->> 'email'));

-- 2. Plafond global : 300 envois par heure, toutes adresses confondues. La limite par adresse ne
--    suffit pas contre un réseau de machines (ou une seule en IPv6, qui a des milliards
--    d'adresses) qui voudrait remplir la base, gratuite jusqu'à 500 Mo.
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

create index if not exists envois_recents_cree_le on public.envois_recents (cree_le);
alter table public.envois_recents add column if not exists id bigint generated always as identity;
alter table public.envois_recents add primary key (id);

-- 3. Fermé par défaut : Supabase ouvre à anon et authenticated toute nouvelle table ou fonction
--    du schéma public. Une table ajoutée plus tard sans y penser ne sera pas lisible par l'API.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

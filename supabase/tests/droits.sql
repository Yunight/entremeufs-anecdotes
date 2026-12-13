-- Vérifie les droits de chacun sur la base. Lancé par `pnpm test:db` après les migrations.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\o /dev/null

insert into public.equipe (email) values ('animatrice@exemple.fr'), ('cheffe@exemple.fr'), ('bannie@exemple.fr');
-- Les comptes : l'animatrice (adresse confirmée), une curieuse hors équipe, un compte créé au nom
-- de la cheffe sans avoir confirmé l'adresse, et un membre bloqué.
insert into auth.users (id, email, email_confirmed_at, banned_until) values
  ('00000000-0000-4000-8000-000000000001', 'Animatrice@Exemple.fr', now(), null),
  ('00000000-0000-4000-8000-000000000002', 'curieuse@exemple.fr', now(), null),
  ('00000000-0000-4000-8000-000000000003', 'cheffe@exemple.fr', null, null),
  ('00000000-0000-4000-8000-000000000004', 'bannie@exemple.fr', now(), now() + interval '1 year');

-- Dépôt : réservé à la clé secrète (service_role).
set role service_role;
select public.deposer_anecdotes('ip-1', '[{"theme":"ex","texte":"  Il est parti avec mon chat  "},{"theme":"voisins","texte":"Batterie à 3h"}]');
reset role;

do $$ begin
  assert (select count(*) from public.anecdotes) = 2, 'deux anecdotes déposées';
  assert (select count(distinct envoi) from public.anecdotes) = 1, 'un seul envoi';
  assert (select texte from public.anecdotes where theme = 'ex') = 'Il est parti avec mon chat', 'espaces retirés';
  assert (select statut from public.anecdotes limit 1) = 'nouvelle', 'statut par défaut';
end $$;

-- Refus du dépôt : thème inconnu, thème désactivé, texte vide, trop long, pas une liste.
create function pg_temp.refuse(anecdotes jsonb, code text) returns void language plpgsql as $$
begin
  perform public.deposer_anecdotes('ip-refus', anecdotes);
  raise exception 'dépôt accepté à tort : %', anecdotes;
exception when others then
  if sqlstate <> code then raise exception 'code % au lieu de % pour %', sqlstate, code, anecdotes; end if;
end $$;
update public.themes set actif = false where slug = 'voyage';
select pg_temp.refuse('[{"theme":"inconnu","texte":"x"}]', 'PT400');
select pg_temp.refuse('[{"theme":"voyage","texte":"x"}]', 'PT400');
select pg_temp.refuse('[{"theme":"ex","texte":"   "}]', 'PT400');
select pg_temp.refuse('[{"theme":"ex","texte":42}]', 'PT400');
select pg_temp.refuse(jsonb_build_array(jsonb_build_object('theme','ex','texte',repeat('a',30001))), 'PT400');
select pg_temp.refuse('[]', 'PT400');
select pg_temp.refuse('{"theme":"ex","texte":"x"}', 'PT400');
update public.themes set actif = true where slug = 'voyage';

-- Une très longue histoire (30 000 signes) passe.
set role service_role;
select public.deposer_anecdotes('ip-long', jsonb_build_array(jsonb_build_object('theme','coeur','texte',repeat('a',30000))));
reset role;
do $$ begin
  assert (select char_length(texte) from public.anecdotes where theme = 'coeur') = 30000, 'histoire de 30 000 signes gardée';
end $$;
delete from public.anecdotes where theme = 'coeur';
delete from public.envois_recents where empreinte = 'ip-long';

-- Limite : 5 envois par adresse en 10 minutes, les autres adresses passent.
select public.deposer_anecdotes('ip-2', '[{"theme":"ex","texte":"x"}]') from generate_series(1, 5);
do $$ begin
  perform public.deposer_anecdotes('ip-2', '[{"theme":"ex","texte":"de trop"}]');
  raise exception 'sixième envoi accepté';
exception when sqlstate 'PT429' then null;
end $$;
select public.deposer_anecdotes('ip-3', '[{"theme":"ex","texte":"autre adresse"}]');
update public.envois_recents set cree_le = now() - interval '11 minutes' where empreinte = 'ip-2';
select public.deposer_anecdotes('ip-2', '[{"theme":"ex","texte":"plus tard"}]');
update public.envois_recents set cree_le = now() - interval '2 days' where empreinte = 'ip-3';
select public.deposer_anecdotes('ip-4', '[{"theme":"ex","texte":"purge"}]');
do $$ begin
  assert not exists (select 1 from public.envois_recents where empreinte = 'ip-3'), 'empreintes de plus d''un jour effacées';
end $$;

-- Le public (anon) : voit les thèmes, rien d'autre.
set role anon;
do $$ begin
  assert (select count(*) from public.themes) = 10, 'anon voit les thèmes';
  begin perform 1 from public.anecdotes; raise exception 'anon lit les anecdotes';
  exception when insufficient_privilege then null; end;
  begin insert into public.anecdotes (envoi, theme, texte) values (gen_random_uuid(), 'ex', 'x');
    raise exception 'anon écrit une anecdote';
  exception when insufficient_privilege then null; end;
  begin perform public.deposer_anecdotes('ip-anon', '[{"theme":"ex","texte":"x"}]');
    raise exception 'anon dépose directement';
  exception when insufficient_privilege then null; end;
  begin perform 1 from public.equipe; raise exception 'anon lit l''équipe';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Connectée mais hors de l'équipe : ne voit rien, ne change rien.
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000002","email":"curieuse@exemple.fr"}';
do $$ begin
  assert (select count(*) from public.anecdotes) = 0, 'hors équipe : aucune anecdote visible';
  assert not prive.est_equipe(), 'hors équipe';
  assert (select count(*) from public.equipe) = 0, 'ne voit pas l''équipe';
  update public.anecdotes set favori = true;
  delete from public.anecdotes;
  assert (select count(*) from public.statistiques()) = 0, 'statistiques vides';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.anecdotes where favori) = 0, 'rien modifié hors équipe';
  assert (select count(*) from public.anecdotes) = 10, 'rien supprimé hors équipe';
end $$;

-- L'équipe (adresse en majuscules dans le jeton : même personne).
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","email":"Animatrice@Exemple.fr"}';
do $$
declare cible uuid;
begin
  assert prive.est_equipe(), 'fait partie de l''équipe';
  assert (select count(*) from public.equipe) = 1, 'voit sa propre ligne';
  assert (select count(*) from public.anecdotes) = 10, 'lit tout';
  assert (select sum(nombre) from public.statistiques()) = 10, 'statistiques complètes';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'chats')) = 1,
    'recherche au pluriel';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'BATTERIE')) = 1,
    'recherche sans casse';

  select id into cible from public.anecdotes where theme = 'voisins';
  update public.anecdotes set statut = 'retenue', favori = true, note = 'Pour l''épisode 42' where id = cible;
  assert (select modifie_par from public.anecdotes where id = cible) = 'Animatrice@Exemple.fr', 'auteur de la modification';
  assert (select modifie_le from public.anecdotes where id = cible) is not null, 'date de modification';

  begin update public.anecdotes set texte = 'réécrit' where id = cible; raise exception 'texte modifiable';
  exception when insufficient_privilege then null; end;
  begin update public.anecdotes set cree_le = now() where id = cible; raise exception 'date modifiable';
  exception when insufficient_privilege then null; end;
  begin insert into public.anecdotes (envoi, theme, texte) values (gen_random_uuid(), 'ex', 'x');
    raise exception 'l''équipe invente une anecdote';
  exception when insufficient_privilege then null; end;
  begin insert into public.equipe (email) values ('intruse@exemple.fr'); raise exception 'l''équipe s''agrandit seule';
  exception when insufficient_privilege then null; end;
  begin update public.themes set actif = false; raise exception 'thèmes modifiables';
  exception when insufficient_privilege then null; end;

  delete from public.anecdotes where id = cible;
  assert (select count(*) from public.anecdotes) = 9, 'suppression';
end $$;
reset role;

-- Adresse de l'équipe mais jamais confirmée, ou compte bloqué : pas d'accès.
-- Et un jeton qui annonce l'e-mail de l'animatrice sans être son compte non plus.
set role authenticated;
do $$
declare jeton text;
begin
  foreach jeton in array array[
    '{"sub":"00000000-0000-4000-8000-000000000003","email":"cheffe@exemple.fr"}',
    '{"sub":"00000000-0000-4000-8000-000000000004","email":"bannie@exemple.fr"}',
    '{"sub":"00000000-0000-4000-8000-000000000002","email":"animatrice@exemple.fr"}',
    '{"email":"animatrice@exemple.fr"}'
  ] loop
    perform set_config('request.jwt.claims', jeton, true);
    assert not prive.est_equipe(), 'refusée : ' || jeton;
    assert (select count(*) from public.anecdotes) = 0, 'aucune anecdote : ' || jeton;
    assert (select count(*) from public.equipe) = 0, 'aucune ligne d''équipe : ' || jeton;
    delete from public.anecdotes;
  end loop;
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.anecdotes) = 9, 'rien supprimé sans accès';
end $$;

-- Plafond global : 300 envois par heure, quelles que soient les adresses.
-- On complète jusqu'à 299 envois dans l'heure (les tests plus haut en ont déjà fait quelques-uns).
insert into public.envois_recents (empreinte)
select 'foule-' || n from generate_series(
  1, 299 - (select count(*)::int from public.envois_recents where cree_le > now() - interval '1 hour')
) n;
set role service_role;
select public.deposer_anecdotes('ip-300', '[{"theme":"ex","texte":"le trois-centième passe"}]');
do $$ begin
  perform public.deposer_anecdotes('ip-301', '[{"theme":"ex","texte":"de trop"}]');
  raise exception 'plafond global dépassé';
exception when sqlstate 'PT429' then null;
end $$;
reset role;
delete from public.envois_recents where empreinte like 'foule-%' or empreinte = 'ip-300';
delete from public.anecdotes where texte = 'le trois-centième passe';

-- Une table ajoutée plus tard sans droits explicites reste fermée à l'API.
create table public.oubliee (x int);
set role anon;
do $$ begin
  begin perform 1 from public.oubliee; raise exception 'nouvelle table ouverte à anon';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
do $$ begin
  begin perform 1 from public.oubliee; raise exception 'nouvelle table ouverte à authenticated';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
drop table public.oubliee;

-- Recherche sans accents, dans les deux sens.
set role service_role;
select public.deposer_anecdotes('ip-5', '[{"theme":"voyage","texte":"Un été à Séville, catastrophe"}]');
reset role;
do $$ begin
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'ete seville')) = 1, 'sans accents';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'catastrophé')) = 1, 'avec accents';
end $$;

\o
\echo 'Droits et dépôt : tout est bon.'

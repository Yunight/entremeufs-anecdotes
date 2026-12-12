-- Vérifie les droits de chacun sur la base. Lancé par `pnpm test:db` après les migrations.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\o /dev/null

insert into public.equipe (email) values ('animatrice@exemple.fr');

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
select pg_temp.refuse(jsonb_build_array(jsonb_build_object('theme','ex','texte',repeat('a',10001))), 'PT400');
select pg_temp.refuse('[]', 'PT400');
select pg_temp.refuse('{"theme":"ex","texte":"x"}', 'PT400');
update public.themes set actif = true where slug = 'voyage';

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
set request.jwt.claims = '{"email":"curieuse@exemple.fr"}';
do $$ begin
  assert (select count(*) from public.anecdotes) = 0, 'hors équipe : aucune anecdote visible';
  assert not public.est_equipe(), 'hors équipe';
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
set request.jwt.claims = '{"email":"Animatrice@Exemple.fr"}';
do $$
declare cible uuid;
begin
  assert public.est_equipe(), 'fait partie de l''équipe';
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

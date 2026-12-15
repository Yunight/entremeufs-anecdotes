-- Vérifie les droits de chacun sur la base. Lancé par `pnpm test:db` après les migrations.
\set ON_ERROR_STOP on
set client_min_messages = warning;
\o /dev/null

-- Les comptes : l'animatrice (admin), une éditrice, une curieuse hors équipe, un compte au nom
-- de la cheffe jamais confirmé, et un membre bloqué.
insert into auth.users (id, email, email_confirmed_at, banned_until) values
  ('00000000-0000-4000-8000-000000000001', 'Animatrice@Exemple.fr', now(), null),
  ('00000000-0000-4000-8000-000000000002', 'curieuse@exemple.fr', now(), null),
  ('00000000-0000-4000-8000-000000000003', 'cheffe@exemple.fr', null, null),
  ('00000000-0000-4000-8000-000000000004', 'bannie@exemple.fr', now(), now() + interval '1 year'),
  ('00000000-0000-4000-8000-000000000005', 'editrice@exemple.fr', now(), null);
insert into public.equipe (user_id, email, nom, role) values
  ('00000000-0000-4000-8000-000000000001', 'animatrice@exemple.fr', 'Animatrice', 'admin'),
  ('00000000-0000-4000-8000-000000000003', 'cheffe@exemple.fr', 'Cheffe', 'admin'),
  ('00000000-0000-4000-8000-000000000004', 'bannie@exemple.fr', 'Bannie', 'editeur'),
  ('00000000-0000-4000-8000-000000000005', 'editrice@exemple.fr', 'Éditrice', 'editeur');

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
  assert (select count(*) from public.themes) = 17, 'anon voit les thèmes';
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
  assert (select count(*) from public.equipe) = 4, 'voit toute l''équipe';
  assert (select count(*) from public.anecdotes) = 10, 'lit tout';
  assert (select sum(nombre) from public.statistiques()) = 10, 'statistiques complètes';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'chats')) = 1,
    'recherche au pluriel';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'BATTERIE')) = 1,
    'recherche sans casse';

  select id into cible from public.anecdotes where theme = 'voisins';
  update public.anecdotes set statut = 'retenue', favori = true, note = 'Pour l''épisode 42' where id = cible;
  assert (select modifie_par from public.anecdotes where id = cible) = 'Animatrice', 'auteur de la modification : son nom';
  assert (select modifie_le from public.anecdotes where id = cible) is not null, 'date de modification';

  begin update public.anecdotes set texte = 'réécrit' where id = cible; raise exception 'texte modifiable';
  exception when insufficient_privilege then null; end;
  begin update public.anecdotes set cree_le = now() where id = cible; raise exception 'date modifiable';
  exception when insufficient_privilege then null; end;
  begin update public.anecdotes set auteur = gen_random_uuid() where id = cible;
    raise exception 'identifiant anonyme modifiable';
  exception when insufficient_privilege then null; end;
  begin insert into public.anecdotes (envoi, theme, texte) values (gen_random_uuid(), 'ex', 'x');
    raise exception 'l''équipe invente une anecdote';
  exception when insufficient_privilege then null; end;
  begin insert into public.equipe (user_id, email, nom) values ('00000000-0000-4000-8000-000000000002', 'curieuse@exemple.fr', 'Intruse');
    raise exception 'l''équipe s''agrandit seule';
  exception when insufficient_privilege then null; end;
  -- Les thèmes : voir plus bas, « Thèmes du formulaire ».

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

-- Rôles. L'éditrice : tout sur les anecdotes, son propre nom, rien d'autre sur l'équipe.
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000005","email":"editrice@exemple.fr"}';
do $$ begin
  assert prive.est_equipe() and not prive.est_admin(), 'éditrice : membre, pas admin';
  assert (select count(*) from public.anecdotes) = 9, 'l''éditrice lit tout';
  update public.anecdotes set favori = true where theme = 'ex';
  assert (select bool_and(favori) from public.anecdotes where theme = 'ex'), 'l''éditrice annote';
  update public.equipe set nom = 'Léa' where user_id = auth.uid();
  assert (select nom from public.equipe where user_id = auth.uid()) = 'Léa', 'change son propre nom';
  update public.equipe set nom = 'Piratée' where user_id = '00000000-0000-4000-8000-000000000001';
  assert (select nom from public.equipe where user_id = '00000000-0000-4000-8000-000000000001') = 'Animatrice',
    'ne change pas le nom des autres';
  begin update public.equipe set role = 'admin' where user_id = auth.uid(); raise exception 'éditrice devenue admin';
  exception when sqlstate 'PT403' then null; end;
  begin update public.equipe set email = 'autre@exemple.fr' where user_id = auth.uid(); raise exception 'e-mail changé sans confirmation';
  exception when insufficient_privilege then null; end;
  begin delete from public.equipe where user_id = '00000000-0000-4000-8000-000000000004'; raise exception 'éditrice retire quelqu''un';
  exception when insufficient_privilege then null; end;
  begin perform public.role_de(auth.uid()); raise exception 'role_de ouverte';
  exception when insufficient_privilege then null; end;
  begin perform public.compte_de('x@exemple.fr'); raise exception 'compte_de ouverte';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- L'admin : change les rôles et les noms, mais ne peut pas laisser l'équipe sans admin confirmée...
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","email":"animatrice@exemple.fr"}';
do $$ begin
  assert prive.est_admin(), 'animatrice admin';
  update public.equipe set nom = 'Léa B.' where user_id = '00000000-0000-4000-8000-000000000005';
  assert (select nom from public.equipe where user_id = '00000000-0000-4000-8000-000000000005') = 'Léa B.', 'l''admin renomme';
  update public.equipe set role = 'editeur' where user_id = '00000000-0000-4000-8000-000000000003';
  begin update public.equipe set role = 'editeur' where user_id = auth.uid(); raise exception 'plus aucune admin';
  exception when sqlstate 'PT409' then null; end;
  update public.equipe set role = 'admin' where user_id = '00000000-0000-4000-8000-000000000005';
  update public.equipe set role = 'editeur' where user_id = auth.uid();
  assert not prive.est_admin(), 'redevenue éditrice';
end $$;
reset role;
-- Une admin à l'adresse non confirmée ne compte pas : la seule admin valide (5) reste admin.
update public.equipe set role = 'admin' where user_id = '00000000-0000-4000-8000-000000000003';
do $$ begin
  begin update public.equipe set role = 'editeur' where user_id = '00000000-0000-4000-8000-000000000005';
    raise exception 'plus aucune admin valide';
  exception when sqlstate 'PT409' then null; end;
end $$;
update public.equipe set role = 'editeur' where user_id = '00000000-0000-4000-8000-000000000003';
-- Les fonctions de déclencheur ne sont ouvertes à personne.
do $$ begin
  assert not has_function_privilege('anon', 'prive.suivre_email()', 'execute'), 'suivre_email ouverte';
  assert not has_function_privilege('authenticated', 'prive.garder_equipe()', 'execute'), 'garder_equipe ouverte';
end $$;
-- ... et la clé secrète (l'API) non plus, avec les mêmes droits que l'API.
set role service_role;
do $$ begin
  begin delete from public.equipe where role = 'admin'; raise exception 'dernière admin retirée';
  exception when sqlstate 'PT409' then null; end;
end $$;
reset role;
update public.equipe set role = 'admin' where user_id = '00000000-0000-4000-8000-000000000001';

-- L'API : le rôle d'un compte (confirmé, non bloqué) et le compte d'une adresse.
set role service_role;
do $$ begin
  assert public.role_de('00000000-0000-4000-8000-000000000001') = 'admin', 'role_de admin';
  assert public.role_de('00000000-0000-4000-8000-000000000003') is null, 'role_de : adresse non confirmée';
  assert public.role_de('00000000-0000-4000-8000-000000000004') is null, 'role_de : compte bloqué';
  assert public.compte_de(' Curieuse@Exemple.fr ') = '00000000-0000-4000-8000-000000000002', 'compte_de';
  assert public.compte_de('personne@exemple.fr') is null, 'compte_de inconnue';
end $$;
reset role;

-- Nouvelle adresse confirmée : l'équipe suit, l'accès reste.
update auth.users set email = 'Lea.Nouvelle@Exemple.fr' where id = '00000000-0000-4000-8000-000000000005';
do $$ begin
  assert (select email from public.equipe where user_id = '00000000-0000-4000-8000-000000000005') = 'lea.nouvelle@exemple.fr',
    'l''équipe suit le changement d''adresse';
end $$;
-- Compte supprimé : il quitte l'équipe avec lui.
delete from auth.users where id = '00000000-0000-4000-8000-000000000004';
do $$ begin
  assert not exists (select 1 from public.equipe where user_id = '00000000-0000-4000-8000-000000000004'), 'compte supprimé, membre retiré';
end $$;

-- Identifiant anonyme de l'appareil : gardé avec chaque anecdote de l'envoi, facultatif.
set role service_role;
select public.deposer_anecdotes('ip-6', '[{"theme":"ex","texte":"premier"},{"theme":"dates","texte":"deuxième"}]',
  '8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d');
select public.deposer_anecdotes('ip-6', '[{"theme":"voisins","texte":"plus tard, même appareil"}]',
  '8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d');
reset role;
do $$ begin
  assert (select count(*) from public.anecdotes where auteur = '8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d') = 3,
    'même appareil, deux envois';
  assert (select count(distinct envoi) from public.anecdotes where auteur = '8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d') = 2,
    'deux envois distincts';
  assert (select auteur from public.anecdotes where texte = 'Il est parti avec mon chat') is null,
    'sans identifiant, l''anecdote passe';
end $$;
do $$ begin
  set local role anon;
  begin perform public.deposer_anecdotes('ip-anon', '[{"theme":"ex","texte":"x"}]', gen_random_uuid());
    raise exception 'le public dépose directement';
  exception when insufficient_privilege then null; end;
end $$;

-- Recherche sans accents, dans les deux sens.
set role service_role;
select public.deposer_anecdotes('ip-5', '[{"theme":"voyage","texte":"Un été à Séville, catastrophe"}]');
reset role;
do $$ begin
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'ete seville')) = 1, 'sans accents';
  assert (select count(*) from public.anecdotes where recherche @@ websearch_to_tsquery('public.francais', 'catastrophé')) = 1, 'avec accents';
end $$;

-- Thèmes du formulaire : tout le monde les lit, seules les admins les changent.
do $$ begin
  assert (select invite from public.themes where slug = 'ex') = 'Alors, il a fait quoi ?', 'questions reprises du code';
  assert (select count(*) from public.themes where dessin = slug) = 8, 'les anciens thèmes gardent leur dessin';
  assert not exists (select 1 from public.themes where slug in ('orgasme', 'evjf')), 'orgasme et EVJF retirés';
end $$;
do $$ begin
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001","email":"animatrice@exemple.fr"}', true);
  insert into public.themes (slug, titre, sous_titre, invite, dessin, mouvement, ordre)
    values ('mes-collegues', 'Mes collègues', 'Au bureau', 'Raconte', '/dessins/collegues-1a2b.webp', 'danse', 11);
  update public.themes set titre = 'Les exs, encore', ordre = 12 where slug = 'ex';
  assert (select titre from public.themes where slug = 'ex') = 'Les exs, encore', 'l''admin renomme';
  delete from public.themes where slug = 'mes-collegues';
  assert not exists (select 1 from public.themes where slug = 'mes-collegues'), 'l''admin supprime un thème vide';
  -- Un thème qui a des anecdotes ne se supprime pas : on le masque.
  begin delete from public.themes where slug = 'ex';
    raise exception 'thème avec anecdotes supprimé';
  exception when foreign_key_violation then null; end;
  begin update public.themes set slug = 'autre' where slug = 'dates';
    raise exception 'identifiant changé';
  exception when insufficient_privilege then null; end;
  begin update public.themes set dessin = 'https://ailleurs.example/x.webp' where slug = 'dates';
    raise exception 'dessin venu d''ailleurs accepté';
  exception when check_violation then null; end;
  begin update public.themes set mouvement = 'tourbillon' where slug = 'dates';
    raise exception 'animation inconnue acceptée';
  exception when check_violation then null; end;
  begin update public.themes set titre = '   ' where slug = 'dates';
    raise exception 'titre vide accepté';
  exception when check_violation then null; end;
  begin insert into public.themes (slug, titre, ordre) values ('Majuscules', 'x', 13);
    raise exception 'identifiant mal formé accepté';
  exception when check_violation then null; end;
end $$;
update public.themes set titre = 'Les exs de la muerte', ordre = 1 where slug = 'ex';

-- L'éditrice (redevenue éditrice : promue plus haut), une personne hors équipe et le public ne
-- changent rien.
update public.equipe set role = 'editeur' where user_id = '00000000-0000-4000-8000-000000000005';
do $$
declare
  qui text;
begin
  foreach qui in array array['00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000002'] loop
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', qui, 'email', 'x@exemple.fr')::text, true);
    update public.themes set titre = 'piraté' where slug = 'dates';
    delete from public.themes where slug = 'dates';
    begin insert into public.themes (slug, titre, ordre) values ('pirate', 'Piraté', 99);
      raise exception 'insertion acceptée pour %', qui;
    exception when insufficient_privilege then null; end;
    reset role;
  end loop;
  set local role anon;
  begin update public.themes set titre = 'piraté' where slug = 'dates';
    raise exception 'le public modifie un thème';
  exception when insufficient_privilege then null; end;
  reset role;
  assert (select titre from public.themes where slug = 'dates') = 'Les pires dates', 'thème intact';
end $$;
-- Le public lit toujours les thèmes, avec leurs nouveaux champs.
do $$ begin
  set local role anon;
  assert (select count(*) from public.themes where actif and invite <> '') = 17, 'le public lit les thèmes';
end $$;

-- Import Excel : réservé aux admins, contrôlé, et sans rien ajouter de ce que la base a déjà.
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000001","email":"animatrice@exemple.fr"}';
do $$
declare
  avant integer := (select count(*) from public.anecdotes);
  e uuid := gen_random_uuid();
begin
  assert public.importer_anecdotes(jsonb_build_array(
    jsonb_build_object('envoi', e, 'theme', 'colocation', 'texte', '  Ma coloc mangeait mes yaourts  ', 'cree_le', '2025-03-01T10:00:00+01:00'),
    jsonb_build_object('envoi', e, 'theme', 'colocation', 'texte', 'ma coloc mangeait MES yaourts !', 'cree_le', null),
    jsonb_build_object('envoi', e, 'theme', 'voisins', 'texte', 'Ma coloc mangeait mes yaourts', 'cree_le', '2999-01-01T00:00:00Z'),
    jsonb_build_object('envoi', e, 'theme', 'ex', 'texte', 'IL EST PARTI avec mon chat…', 'cree_le', 'pas une date')
  )) = 2, 'import : doublon du lot et anecdote déjà en base écartés';
  assert (select count(*) from public.anecdotes) = avant + 2, 'deux anecdotes de plus';
  assert (select cree_le from public.anecdotes where theme = 'colocation') = '2025-03-01T09:00:00Z',
    'la date du tableur est gardée';
  assert (select cree_le <= now() from public.anecdotes where theme = 'voisins' and texte like 'Ma coloc%'),
    'une date à venir devient celle de l''import';
  assert (select texte from public.anecdotes where theme = 'colocation') = 'Ma coloc mangeait mes yaourts',
    'texte sans les espaces autour';
  assert public.importer_anecdotes(jsonb_build_array(
    jsonb_build_object('envoi', e, 'theme', 'colocation', 'texte', 'Ma coloc mangeait mes yaourts'))) = 0,
    'importer deux fois n''ajoute rien';
  begin perform public.importer_anecdotes('[{"envoi":"00000000-0000-4000-8000-000000000009","theme":"inconnu","texte":"x"}]');
    raise exception 'thème inconnu accepté';
  exception when sqlstate 'PT400' then null; end;
  begin perform public.importer_anecdotes(jsonb_build_array(jsonb_build_object('envoi', e, 'theme', 'ex', 'texte', repeat('a', 30001))));
    raise exception 'texte trop long accepté';
  exception when sqlstate 'PT400' then null; end;
  begin perform public.importer_anecdotes('[{"envoi":"pas-un-uuid","theme":"ex","texte":"x"}]');
    raise exception 'envoi mal formé accepté';
  exception when sqlstate 'PT400' then null; end;
  begin perform public.importer_anecdotes((select jsonb_agg(jsonb_build_object('envoi', e, 'theme', 'ex', 'texte', 'n' || i)) from generate_series(1, 501) i));
    raise exception 'lot trop gros accepté';
  exception when sqlstate 'PT400' then null; end;
  delete from public.anecdotes where theme = 'colocation' or texte like 'Ma coloc%';
end $$;
reset role;
set role authenticated;
set request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000005","email":"editrice@exemple.fr"}';
do $$ begin
  begin perform public.importer_anecdotes('[{"envoi":"00000000-0000-4000-8000-000000000009","theme":"ex","texte":"x"}]');
    raise exception 'l''éditrice importe';
  exception when sqlstate 'PT403' then null; end;
  begin perform prive.horodatage('2025-01-01');
    raise exception 'horodatage ouverte';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role anon;
do $$ begin
  begin perform public.importer_anecdotes('[{"envoi":"00000000-0000-4000-8000-000000000009","theme":"ex","texte":"x"}]');
    raise exception 'le public importe';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

\o
\echo 'Droits et dépôt : tout est bon.'

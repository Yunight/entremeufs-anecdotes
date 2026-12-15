-- Les thèmes du formulaire public deviennent modifiables depuis les coulisses (page Formulaire) :
-- titre, sous-titre, question du champ vide, dessin, animation, ordre, visible ou non.
-- Seules les admins les changent ; tout le monde peut les lire (ils sont affichés au public).

-- Identifiant : tiré du titre à la création, puis figé (les anecdotes y sont rattachées).
alter table public.themes drop constraint themes_slug_check;
alter table public.themes add constraint themes_slug_check check (slug ~ '^[a-z][a-z0-9-]{0,39}$');

alter table public.themes
  add column sous_titre text check (char_length(sous_titre) <= 300),
  add column invite text not null default '' check (char_length(invite) <= 200),
  -- Un dessin livré avec le site (`ex`, `coeur`…) ou un dessin téléversé (`/dessins/xxx.webp`,
  -- ou `.png` quand le navigateur ne sait pas écrire du webp).
  add column dessin text not null default 'coeur'
    check (dessin ~ '^([a-z]+|/dessins/[a-z0-9-]{1,80}\.(webp|png))$'),
  add column mouvement text not null default 'balancier'
    check (mouvement in ('soupir', 'envol', 'tremblement', 'saut', 'fouRire', 'courbette', 'danse',
      'vibreur', 'balancier', 'battement'));
alter table public.themes add constraint themes_titre_check
  check (char_length(btrim(titre)) between 1 and 120);

-- Les thèmes d'aujourd'hui, tels qu'ils étaient écrits dans le code (`src/themes.ts`).
update public.themes t set sous_titre = v.sous_titre, invite = v.invite, dessin = v.dessin,
  mouvement = v.mouvement
from (values
  ('ex', null, 'Alors, il a fait quoi ?', 'ex', 'soupir'),
  ('orgasme', 'Je veux des anecdotes drôles de comment tu as découvert ton premier orgasme lol',
    'C''était où, quand, comment ?', 'orgasme', 'envol'),
  ('voisins', null, 'Qu''est-ce qu''ils ont encore fait ?', 'voisins', 'tremblement'),
  ('evjf', 'C''est pas vrmt girl girl finalement', 'À quel moment ça a dérapé ?', 'evjf', 'saut'),
  ('droles', 'Hontes, bourdes, etc.', 'La honte de ta vie, c''était quoi ?', 'droles', 'fouRire'),
  ('dates', null, 'À quel moment t''as voulu partir ?', 'dates', 'courbette'),
  ('amities', 'Le pire vice de tes potes, les crasses entre copines', 'Elle t''a fait quoi ?',
    'amities', 'danse'),
  ('trompe', 'Anecdotes insolites svp', 'Comment tu l''as grillé ?', 'trompe', 'vibreur'),
  ('voyage', null, 'Ça s''est passé où ?', 'voyage', 'balancier'),
  ('coeur', 'Raconte-nous ton problème ma puce', 'Dis-nous tout', 'coeur', 'battement')
) as v(slug, sous_titre, invite, dessin, mouvement)
where t.slug = v.slug;

-- Droits : les admins ajoutent, modifient, suppriment. L'identifiant ne se modifie pas.
grant insert (slug, titre, sous_titre, invite, dessin, mouvement, ordre, actif)
  on public.themes to authenticated;
grant update (titre, sous_titre, invite, dessin, mouvement, ordre, actif)
  on public.themes to authenticated;
grant delete on public.themes to authenticated;
create policy "les admins ajoutent un thème" on public.themes
  for insert to authenticated with check ((select prive.est_admin()));
create policy "les admins modifient les thèmes" on public.themes
  for update to authenticated using ((select prive.est_admin()))
  with check ((select prive.est_admin()));
-- Un thème qui a déjà des anecdotes ne se supprime pas (clé étrangère) : on le masque.
create policy "les admins suppriment un thème" on public.themes
  for delete to authenticated using ((select prive.est_admin()));

-- Les dessins téléversés : un dossier public (le site les sert sous /dessins/), écrit par les
-- admins seulement. Ignoré sur un Postgres nu (tests locaux) : il n'y a pas de stockage.
do $$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('dessins', 'dessins', true, 1048576, array['image/webp', 'image/png'])
  on conflict (id) do update set public = true, file_size_limit = 1048576,
    allowed_mime_types = array['image/webp', 'image/png'];
  execute $p$create policy "l'équipe voit les dessins" on storage.objects
    for select to authenticated using (bucket_id = 'dessins' and (select prive.est_equipe()))$p$;
  execute $p$create policy "les admins ajoutent un dessin" on storage.objects
    for insert to authenticated with check (bucket_id = 'dessins' and (select prive.est_admin()))$p$;
  execute $p$create policy "les admins suppriment un dessin" on storage.objects
    for delete to authenticated using (bucket_id = 'dessins' and (select prive.est_admin()))$p$;
end $$;

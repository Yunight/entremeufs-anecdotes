-- Les épisodes durent 40 à 50 minutes : un lundi sans réglage vise 45 minutes de lecture, plus 20.
alter table public.lundis alter column duree_cible set default 45;

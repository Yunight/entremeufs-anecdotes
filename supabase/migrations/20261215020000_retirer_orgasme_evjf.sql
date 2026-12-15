-- « Découverte incongrue de l'orgasme » et « Pires anecdotes d'EVJF » quittent le formulaire.
-- Supprimés s'ils n'ont aucune anecdote, masqués sinon (les anecdotes restent).
update public.themes set actif = false where slug in ('orgasme', 'evjf');
delete from public.themes t
where t.slug in ('orgasme', 'evjf')
  and not exists (select 1 from public.anecdotes a where a.theme = t.slug);

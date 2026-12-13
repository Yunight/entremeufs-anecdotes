-- Temps réel : les coulisses ouvertes voient arriver les nouvelles anecdotes et les changements
-- faits par le reste de l'équipe, sans recharger la page.
--
-- Supabase Realtime applique les règles RLS de la table : une ligne n'est envoyée qu'à qui peut la
-- lire, donc seulement à l'équipe connectée. (Pour une suppression, seul l'identifiant part.)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'anecdotes'
    )
  then
    alter publication supabase_realtime add table public.anecdotes;
  end if;
end $$;

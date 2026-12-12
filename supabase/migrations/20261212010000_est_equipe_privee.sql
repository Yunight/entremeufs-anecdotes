-- `est_equipe` ne sert qu'aux règles d'accès : on la range dans un schéma que l'API de Supabase
-- n'expose pas, pour qu'elle ne soit pas appelable en /rest/v1/rpc/est_equipe.
create schema if not exists prive;
grant usage on schema prive to authenticated;
alter function public.est_equipe() set schema prive;
revoke all on function prive.est_equipe() from public, anon;
grant execute on function prive.est_equipe() to authenticated;
-- Les règles suivent la fonction déplacée d'elles-mêmes (elles la désignent par son identifiant).

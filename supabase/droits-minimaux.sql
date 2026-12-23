-- Droits réduits au nécessaire (22/12/2026).
-- Les règles par client (RLS) bloquaient déjà tout : ceci ajoute une seconde barrière.
-- Le site n'écrit directement que dans les tables paie_* ; tout le reste passe par des fonctions.
-- Nouvelle table lisible du site : garder RLS et donner le droit explicitement.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('revoke all on public.%I from anon', t);
    if t not like 'paie\_%' then
      execute format('revoke insert, update, delete, truncate, references, trigger on public.%I from authenticated', t);
    end if;
  end loop;
end $$;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke insert, update, delete, truncate, references, trigger on tables from authenticated;

-- Fonctions appelées seulement par Make (service_role) ou par d'autres fonctions.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('tresorerie_30j', 'nouvel_avis_google', 'preparer_reponse_avis', 'reponse_candidature', 'preparer_veille_marches',
     'preparer_alerte_payeurs', 'profils_payeurs', 'definir_charges_recurrentes', 'veille_marches_requete') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

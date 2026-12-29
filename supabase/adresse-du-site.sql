-- Remplace l'ancienne adresse GitHub par https://fischer-automate.fr/ dans toutes les fonctions de la base
-- (liens et images des mails : invitation, questionnaire, mise en service, accord d'envoi, devis prospect).
-- Part de la version en base, ne change rien d'autre, et peut être relancé sans risque.
-- À lancer seulement quand le site répond en HTTPS sur le domaine.
do $$
declare f record;
begin
  for f in
    select p.oid from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and p.prosrc like '%https://timeofischerpro-ops.github.io/site-offre-ia/%'
  loop
    execute replace(pg_get_functiondef(f.oid), 'https://timeofischerpro-ops.github.io/site-offre-ia/', 'https://fischer-automate.fr/');
  end loop;
end $$;

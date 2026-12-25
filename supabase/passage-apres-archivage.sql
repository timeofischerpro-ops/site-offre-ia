-- Heures gagnées et emails triés après un archivage (25/12/2026)
-- Une ligne archivée (essais masqués) du mois ou de la semaine en cours recevait encore les
-- nouveaux passages sans redevenir visible : le tableau de bord et les rapports restaient à 0.
-- Désormais, le premier passage qui suit l'archivage repart de zéro et rend la ligne visible.
-- À lancer après automatisations-make.sql (remplace enregistrer_passage).
create or replace function public.enregistrer_passage(
  p_client uuid, p_nom text, p_bloc text default null, p_heures numeric default 0,
  p_emails integer default 0, p_statut text default 'actif', p_erreur text default null,
  p_message text default null)
returns void
language plpgsql
set search_path to 'public'
as $function$
declare
  v_mois date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  v_semaine date := date_trunc('week', now() at time zone 'Europe/Paris')::date;
begin
  insert into automatisations (client_id, nom, statut, dernier_passage, derniere_erreur)
  values (p_client, p_nom, p_statut, now(), p_erreur)
  on conflict (client_id, nom) do update
    set statut = excluded.statut, dernier_passage = now(), derniere_erreur = excluded.derniere_erreur;

  if p_bloc is not null and coalesce(p_heures, 0) > 0 then
    insert into heures_bloc (client_id, mois, bloc, heures)
    values (p_client, v_mois, p_bloc, p_heures)
    on conflict (client_id, mois, bloc) do update
      set heures = case when heures_bloc.archive then 0 else heures_bloc.heures end + excluded.heures,
          archive = false;
  end if;

  if coalesce(p_emails, 0) > 0 then
    insert into emails_tries (client_id, semaine_debut, nombre)
    values (p_client, v_semaine, p_emails)
    on conflict (client_id, semaine_debut) do update
      set nombre = case when emails_tries.archive then 0 else emails_tries.nombre end + excluded.nombre,
          archive = false;
  end if;

  if p_message is not null and p_message <> '' then
    insert into activite (client_id, texte) values (p_client, p_message);
  end if;
end;
$function$;

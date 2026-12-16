-- Automatisations Make : clés d'unicité et fonctions d'écriture.
-- Appliqué sur le projet Supabase (migrations « automatisations_make_cles_et_passage »
-- et « fonctions_automatisations_make »). Les fonctions ne sont appelables qu'avec la
-- clé secrète (rôle service_role) : jamais depuis le navigateur.
-- Les tables admins, devis, dossiers_clients, heures_bloc, point_du_matin et la fonction
-- est_admin() (SECURITY INVOKER) sont créées dans les migrations « admin_lecture_globale »
-- et « offres_devis_dossiers_heures ».

-- Migrations suivantes, appliquées sur le même projet (leur code complet est dans l'historique
-- des migrations Supabase ; elles ne contiennent aucun secret) :
--  * modeles_clients_documents_schema : identité et signature du client (adresse, siren, iban, mention TVA,
--    délai de paiement, emails de contact et du comptable), devis en « brouillon », factures client/fournisseur,
--    table emails_urgents.
--  * documents_outils_et_devis : fonctions de mise en forme (h, eur, date_fr, mail_client, mail_interne) et de
--    devis (creer_devis_brouillon, liste_devis_a_relancer, devis_signe, marquer_documents_envoyes).
--  * documents_dossiers_factures_rapports : dossiers, pièces manquantes, factures, impayés, export mensuel,
--    point du matin, rapport hebdomadaire.
--  * fonctions_webhook_texte / fonctions_webhook_ia_brut : fonctions wh_* appelées par les webhooks Make.
-- Toutes ces fonctions sont réservées au rôle service_role (clé secrète, côté Make uniquement).

alter table public.devis add column if not exists email_destinataire text;
alter table public.automatisations add constraint automatisations_client_nom_key unique (client_id, nom);
alter table public.devis add constraint devis_client_numero_key unique (client_id, numero);
alter table public.dossiers_clients add constraint dossiers_client_nom_key unique (client_id, nom);
alter table public.factures add constraint factures_client_numero_key unique (client_id, numero);

-- Passage commun à toutes les offres : état de l'automatisation, heures, emails triés, activité.
create or replace function public.enregistrer_passage(
  p_client uuid, p_nom text, p_bloc text default null, p_heures numeric default 0,
  p_emails integer default 0, p_statut text default 'actif', p_erreur text default null, p_message text default null
) returns void language plpgsql security invoker set search_path = public as $$
declare
  v_mois date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  v_semaine date := date_trunc('week', now() at time zone 'Europe/Paris')::date;
begin
  insert into automatisations (client_id, nom, statut, dernier_passage, derniere_erreur)
  values (p_client, p_nom, p_statut, now(), p_erreur)
  on conflict (client_id, nom) do update
    set statut = excluded.statut, dernier_passage = now(), derniere_erreur = excluded.derniere_erreur;
  if p_bloc is not null and coalesce(p_heures, 0) > 0 then
    insert into heures_bloc (client_id, mois, bloc, heures) values (p_client, v_mois, p_bloc, p_heures)
    on conflict (client_id, mois, bloc) do update set heures = heures_bloc.heures + excluded.heures;
  end if;
  if coalesce(p_emails, 0) > 0 then
    insert into emails_tries (client_id, semaine_debut, nombre) values (p_client, v_semaine, p_emails)
    on conflict (client_id, semaine_debut) do update set nombre = emails_tries.nombre + excluded.nombre;
  end if;
  if p_message is not null and p_message <> '' then
    insert into activite (client_id, texte) values (p_client, p_message);
  end if;
end $$;

create or replace function public.enregistrer_dossier(
  p_client uuid, p_nom text, p_statut text default 'en_cours', p_action text default null, p_etape text default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into dossiers_clients (client_id, nom, statut, derniere_action, date_action, prochaine_etape)
  values (p_client, p_nom, coalesce(nullif(p_statut,''), 'en_cours'), p_action, now(), p_etape)
  on conflict (client_id, nom) do update
    set statut = excluded.statut, derniere_action = excluded.derniere_action,
        date_action = now(), prochaine_etape = excluded.prochaine_etape;
end $$;

create or replace function public.enregistrer_devis(
  p_client uuid, p_numero text, p_destinataire text, p_email text default null,
  p_montant numeric default null, p_statut text default 'envoye', p_date_envoi date default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into devis (client_id, numero, destinataire, email_destinataire, montant_ttc, statut, date_envoi)
  values (p_client, p_numero, p_destinataire, nullif(p_email,''), p_montant,
          coalesce(nullif(p_statut,''), 'envoye'), coalesce(p_date_envoi, (now() at time zone 'Europe/Paris')::date))
  on conflict (client_id, numero) do update
    set destinataire = excluded.destinataire,
        email_destinataire = coalesce(excluded.email_destinataire, devis.email_destinataire),
        montant_ttc = coalesce(excluded.montant_ttc, devis.montant_ttc), statut = excluded.statut;
end $$;

create or replace function public.enregistrer_facture(
  p_client uuid, p_numero text, p_montant numeric, p_statut text default 'en_attente', p_date date default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into factures (client_id, numero, montant_ttc, statut, date_emission)
  values (p_client, p_numero, p_montant, coalesce(nullif(p_statut,''), 'en_attente'),
          coalesce(p_date, (now() at time zone 'Europe/Paris')::date))
  on conflict (client_id, numero) do update set montant_ttc = excluded.montant_ttc, statut = excluded.statut;
end $$;

create or replace function public.liste_devis_a_relancer(p_client uuid, p_jours integer default 5, p_max integer default 3)
returns table (numero text, destinataire text, email_destinataire text, montant_ttc numeric, nb_relances integer)
language sql stable security invoker set search_path = public as $$
  select d.numero, d.destinataire, d.email_destinataire, d.montant_ttc, coalesce(d.nb_relances,0)
  from devis d
  where d.client_id = p_client and d.statut = 'envoye' and coalesce(d.nb_relances,0) < p_max
    and coalesce(d.derniere_relance, d.date_envoi) <= (now() at time zone 'Europe/Paris')::date - p_jours
  order by d.date_envoi
$$;

create or replace function public.noter_relance(p_client uuid, p_numero text)
returns void language sql security invoker set search_path = public as $$
  update devis set nb_relances = coalesce(nb_relances,0) + 1,
                   derniere_relance = (now() at time zone 'Europe/Paris')::date
  where client_id = p_client and numero = p_numero
$$;

create or replace function public.marquer_factures_en_retard(p_client uuid, p_jours integer default 30)
returns integer language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  update factures set statut = 'retard'
  where client_id = p_client and statut = 'en_attente'
    and date_emission <= (now() at time zone 'Europe/Paris')::date - p_jours;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.preparer_point_du_matin(p_client uuid)
returns json language plpgsql security invoker set search_path = public as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  n_devis integer; n_fact integer; n_dossiers integer; total integer; txt text;
begin
  select count(*) into n_devis from liste_devis_a_relancer(p_client);
  select count(*) into n_fact from factures where client_id = p_client and statut = 'retard';
  select count(*) into n_dossiers from dossiers_clients where client_id = p_client and statut <> 'clos';
  total := n_devis + n_fact;
  insert into point_du_matin (client_id, date_envoi, elements_a_valider) values (p_client, v_jour, total)
  on conflict (client_id, date_envoi) do update set elements_a_valider = excluded.elements_a_valider;
  txt := 'Bonjour,' || E'\n\n' || 'Voici votre point du matin :' || E'\n'
      || '- Devis à relancer : ' || n_devis || E'\n'
      || '- Factures en retard : ' || n_fact || E'\n'
      || '- Dossiers en cours : ' || n_dossiers || E'\n\n'
      || case when total = 0 then 'Rien à valider ce matin.' else total || ' élément(s) attendent votre validation.' end
      || E'\n\n' || 'Le détail est dans votre espace client.';
  perform enregistrer_passage(p_client, 'Point du matin', 'matin', 0.1, 0, 'actif', null, null);
  return json_build_object('texte', txt, 'elements', total);
end $$;

-- Réservées à la clé secrète (Make).
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('enregistrer_passage','enregistrer_dossier','enregistrer_devis','enregistrer_facture','liste_devis_a_relancer','noter_relance','marquer_factures_en_retard','preparer_point_du_matin')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

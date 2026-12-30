-- Interrupteurs de la vue admin : une ligne par automatisation, allumée ou éteinte pour de vrai dans Make.
-- Appliqué sur le projet Supabase (migration « interrupteurs_automatisations », 24/12/2026).
-- À lancer après les autres fichiers SQL.
--
-- La page n'appelle jamais ces fonctions : elle passe par la fonction Edge « automatisations », qui vérifie la session
-- admin et parle à Make (clé dans le secret MAKE_API_TOKEN). Ni la clé ni les adresses de webhook ne sont lisibles du site.
--
-- Une copie Make est reconnue à son nom : « [Nom du client] » suivi d'un des noms de catalogue_automatisations.noms_make.
-- Un scénario peut servir à plusieurs lignes (« Chaque matin » d'Outlook) ou à plusieurs clients (comptes de test) :
-- il ne s'éteint dans Make que lorsque plus personne ne s'en sert.

create table if not exists public.catalogue_automatisations (
  code text primary key,
  bloc text not null check (bloc in ('Devis et relances', 'Emails et suivi', 'Facturation en brouillon', 'Inclus pour tous')),
  ordre int not null,
  libelle text not null,
  detail text not null,
  noms_suivi text[] not null,             -- lignes de « automatisations » mises à jour avec l'interrupteur
  formulaire text,                        -- onglet de l'espace client ouvert ou fermé avec l'interrupteur
  noms_make text[] not null               -- fin du nom des copies Make, après « [Nom du client] »
);

create table if not exists public.automatisations_make (
  client_id uuid not null references public.clients(id) on delete cascade,
  code text not null references public.catalogue_automatisations(code),
  scenario_id bigint not null check (scenario_id not in (9199952, 9200166, 9199377)),   -- scénarios personnels du propriétaire
  webhook_url text,
  allumee boolean not null default false,
  change_le timestamptz not null default now(),
  primary key (client_id, code)
);
create index if not exists automatisations_make_scenario on public.automatisations_make (scenario_id);

alter table public.catalogue_automatisations enable row level security;
alter table public.automatisations_make enable row level security;
revoke all on public.catalogue_automatisations, public.automatisations_make from anon, authenticated;
grant select, insert, update, delete on public.catalogue_automatisations, public.automatisations_make to service_role;

insert into public.catalogue_automatisations (code, bloc, ordre, libelle, detail, noms_suivi, formulaire, noms_make) values
  ('devis', 'Devis et relances', 10, 'Créer un devis', 'Onglet « Devis » : le devis en PDF, prêt en brouillon.', '{Brouillon de devis}', 'devis',
    '{"Devis – brouillon depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('devis_envoi', 'Devis et relances', 20, 'Repérer les devis envoyés', 'Note chaque devis envoyé par mail, même fait ailleurs. Nécessaire aux relances.', '{Suivi des envois}', null,
    '{"Devis – détection de l''envoi"}'),
  ('relance_devis', 'Devis et relances', 30, 'Relancer les devis', 'À 3, 7 et 14 jours, arrêt dès que le client répond.', '{Relances de devis}', null,
    '{"Devis – relances J+3, J+7 et J+14","Chaque matin – relances, impayés, rappels, pièces et avis"}'),
  ('signature', 'Devis et relances', 40, 'Remercier après la signature', 'Onglet « Devis signé » : remerciement et ouverture du dossier.', '{Remerciement après signature}', 'signature',
    '{"Devis signé – remerciement depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('veille', 'Devis et relances', 50, 'Veille des marchés publics', 'Le lundi, les nouveaux appels d''offres de ses départements.', '{Veille des marchés publics}', null,
    '{"Devis – veille des marchés publics (BOAMP)"}'),

  ('tri', 'Emails et suivi', 10, 'Trier les mails', 'Tri des mails. Réponse, accusé de réception et réponse aux candidatures en brouillon.', '{Emails et demandes,Réponse aux candidatures}', null,
    '{"Emails et demandes – tri, accusé de réception et brouillon de réponse"}'),
  ('appels', 'Emails et suivi', 20, 'Répondre aux appels manqués', 'SMS à l''appelant et demande triée (Android).', '{Standard – appels manqués}', null,
    '{"Standard – appel manqué, SMS, demande triée et alerte"}'),
  ('rendez_vous', 'Emails et suivi', 30, 'Prendre un rendez-vous', 'Onglet « Rendez-vous » : agenda et confirmation.', '{Prise de rendez-vous}', 'rendez_vous',
    '{"Rendez-vous – agenda et confirmation depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('rappel_rdv', 'Emails et suivi', 40, 'Rappeler les rendez-vous', 'La veille de chaque rendez-vous.', '{Rappel des rendez-vous}', null,
    '{"Rendez-vous – rappel de la veille","Emails et demandes – rappel des rendez-vous de demain","Chaque matin – relances, impayés, rappels, pièces et avis"}'),
  ('dossier', 'Emails et suivi', 50, 'Ouvrir un dossier client', 'Onglet « Dossier » : dossier Drive et mail de bienvenue.', '{Nouveau dossier et bienvenue}', 'dossier',
    '{"Dossier – ouverture et bienvenue depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('pieces', 'Emails et suivi', 60, 'Relancer les pièces manquantes', 'Tous les 5 jours, 3 fois au plus.', '{Relance des pièces manquantes}', null,
    '{"Dossiers – relance des pièces manquantes","Chaque matin – relances, impayés, rappels, pièces et avis"}'),
  ('compte_rendu', 'Emails et suivi', 70, 'Rédiger un compte rendu', 'Onglet « Compte rendu » : des notes au texte propre.', '{Compte rendu de réunion}', 'compte_rendu',
    '{"Compte rendu – rédaction et suivi depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('avis', 'Emails et suivi', 80, 'Demander un avis Google', 'Le lendemain d''un dossier terminé.', '{Demande d''avis Google}', null,
    '{"Dossiers – demande d''avis Google","Dossiers – demande d''avis Google après chantier","Chaque matin – relances, impayés, rappels, pièces et avis"}'),
  ('avis_reponse', 'Emails et suivi', 90, 'Répondre aux avis Google', 'Réponse proposée à chaque nouvel avis, jamais publiée seule.', '{Réponse aux avis Google}', null,
    '{"Suivi – brouillon de réponse aux avis Google"}'),
  ('entretien', 'Emails et suivi', 100, 'Rappeler les entretiens et contrats', 'D''après sa feuille « Échéances ».', '{Rappels d''entretien}', null,
    '{"Suivi – rappels d''entretien et de contrats"}'),

  ('facture', 'Facturation en brouillon', 10, 'Créer une facture', 'Onglet « Facture » : la facture en PDF, prête en brouillon.', '{Brouillon de facture}', 'facture',
    '{"Facture – brouillon depuis l''espace client","Formulaires de l''espace client – brouillons et envois"}'),
  ('impaye', 'Facturation en brouillon', 20, 'Relancer les impayés', '3 rappels à 7 jours d''écart, arrêt dès que le client répond.', '{Relance des impayés}', null,
    '{"Facturation – relance des impayés","Chaque matin – relances, impayés, rappels, pièces et avis"}'),
  ('fournisseurs', 'Facturation en brouillon', 30, 'Saisir les factures fournisseurs', 'Lues dans ses mails et enregistrées.', '{Saisie des factures fournisseurs}', null,
    '{"Facturation – saisie des factures fournisseurs"}'),
  ('payeurs', 'Facturation en brouillon', 40, 'Alerter sur les mauvais payeurs', 'Le lundi, à l''artisan seul.', '{Alerte mauvais payeurs}', null,
    '{"Facturation – alerte mauvais payeurs"}'),
  ('export', 'Facturation en brouillon', 50, 'Export mensuel pour le comptable', 'Les factures du mois, en un seul mail.', '{Export mensuel}', null,
    '{"Facturation – export mensuel pour le comptable"}'),

  ('matin', 'Inclus pour tous', 10, 'Point du matin', 'Devis en attente, urgences et rendez-vous du jour.', '{Point du matin}', null, '{"Point du matin"}'),
  ('hebdo', 'Inclus pour tous', 20, 'Rapport hebdomadaire', 'Le résumé de la semaine.', '{Rapport hebdomadaire}', null, '{"Rapport hebdomadaire"}'),
  ('bilan', 'Inclus pour tous', 30, 'Bilan mensuel chiffré', 'Temps gagné, devis signés et montants encaissés.', '{Bilan mensuel}', null, '{"Bilan mensuel chiffré"}')
on conflict (code) do update set bloc = excluded.bloc, ordre = excluded.ordre, libelle = excluded.libelle, detail = excluded.detail,
  noms_suivi = excluded.noms_suivi, formulaire = excluded.formulaire, noms_make = excluded.noms_make;

-- Met les lignes « automatisations » (tableau de bord du client et liste des clients) sur l'état des interrupteurs.
-- Une ligne en erreur reste en erreur tant que l'automatisation est allumée.
create or replace function public.aligner_blocs(p_client uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
begin
  with noms as (
    select unnest(k.noms_suivi) as nom, coalesce(m.allumee, false) as allumee
      from public.catalogue_automatisations k
      left join public.automatisations_make m on m.code = k.code and m.client_id = p_client
    union all
    -- Lignes au nom d'un bloc entier, sans automatisation propre.
    select f.nom, exists (select 1 from public.automatisations_make m join public.catalogue_automatisations k using (code)
                           where m.client_id = p_client and m.allumee and (k.bloc = f.nom or k.code = any (f.codes)))
      from (values ('Devis et relances', '{}'::text[]), ('Facturation en brouillon', '{}'),
                   ('Suivi et dossiers clients', '{dossier,pieces,compte_rendu,avis,avis_reponse,entretien}')) f(nom, codes)
  )
  update public.automatisations a
     set statut = case when n.allumee then case a.statut when 'pause' then 'actif' else a.statut end else 'pause' end
    from noms n
   where a.client_id = p_client and a.nom = n.nom
     and a.statut is distinct from case when n.allumee then case a.statut when 'pause' then 'actif' else a.statut end else 'pause' end;
end $function$;

-- Tout ce que la fonction Edge doit savoir d'un client. « usages » : nombre de lignes allumées ailleurs sur le même scénario.
create or replace function public.automatisations_client(p_client uuid)
returns json
language sql
stable
security definer
set search_path to ''
as $function$
  select json_build_object('nom', c.nom_entreprise, 'lignes', (
    select json_agg(json_build_object('code', k.code, 'bloc', k.bloc, 'libelle', k.libelle, 'detail', k.detail,
        'formulaire', k.formulaire, 'noms_make', k.noms_make,
        'scenario', m.scenario_id, 'allumee', coalesce(m.allumee, false),
        'webhook', case when k.formulaire is null or m.webhook_url is not null then true else false end,
        'autres_lignes', (select count(*) from public.automatisations_make o where o.scenario_id = m.scenario_id and (o.client_id, o.code) <> (m.client_id, m.code)),
        'autres_allumees', (select count(*) from public.automatisations_make o where o.scenario_id = m.scenario_id and o.allumee and (o.client_id, o.code) <> (m.client_id, m.code)),
        'partage', (select string_agg(distinct x.nom_entreprise, ', ') from public.automatisations_make o join public.clients x on x.id = o.client_id
                     where o.scenario_id = m.scenario_id and o.client_id <> m.client_id),
        'erreur', (select a.derniere_erreur from public.automatisations a where a.client_id = c.id and a.nom = k.noms_suivi[1] and a.statut = 'erreur'),
        'dernier_passage', (select max(a.dernier_passage) from public.automatisations a where a.client_id = c.id and a.nom = any (k.noms_suivi)))
      order by array_position(array['Devis et relances', 'Emails et suivi', 'Facturation en brouillon', 'Inclus pour tous'], k.bloc), k.ordre)
      from public.catalogue_automatisations k
      left join public.automatisations_make m on m.code = k.code and m.client_id = c.id))
    from public.clients c where c.id = p_client
$function$;

-- Rattache une copie Make à une ligne. L'onglet déjà ouvert à la main garde son adresse et compte comme allumé.
create or replace function public.automatisation_relier(p_client uuid, p_code text, p_scenario bigint, p_webhook text default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare v_form text; v_url text; v_avant public.automatisations_make%rowtype;
begin
  select formulaire into v_form from public.catalogue_automatisations where code = p_code;
  select * into v_avant from public.automatisations_make where client_id = p_client and code = p_code for update;
  if v_form = 'devis' then
    select webhook_url into v_url from public.formulaires_devis where client_id = p_client;
  elsif v_form is not null then
    select webhook_url into v_url from public.formulaires where client_id = p_client and type = v_form;
  end if;

  if v_avant.scenario_id <> p_scenario then
    -- Copie remplacée dans Make : l'ancienne adresse ne répond plus, l'onglet se ferme jusqu'au prochain clic sur l'interrupteur.
    -- Une adresse déjà changée à la main est gardée.
    if v_url = v_avant.webhook_url then
      if v_form = 'devis' then
        delete from public.formulaires_devis where client_id = p_client;
      else
        delete from public.formulaires where client_id = p_client and type = v_form;
      end if;
      v_url := null;
    end if;
    update public.automatisations_make
      set scenario_id = p_scenario, webhook_url = coalesce(v_url, p_webhook), allumee = v_url is not null, change_le = now()
      where client_id = p_client and code = p_code;
    return;
  end if;

  insert into public.automatisations_make as m (client_id, code, scenario_id, webhook_url, allumee)
  values (p_client, p_code, p_scenario, coalesce(v_url, p_webhook), v_url is not null)
  on conflict (client_id, code) do update set webhook_url = coalesce(excluded.webhook_url, m.webhook_url);
end $function$;

-- Enregistre l'état voulu, ouvre ou ferme l'onglet de l'espace client et met le tableau de bord à jour.
create or replace function public.automatisation_regler(p_client uuid, p_code text, p_allumee boolean, p_journal boolean default true)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare k public.catalogue_automatisations%rowtype; m public.automatisations_make%rowtype;
begin
  select * into k from public.catalogue_automatisations where code = p_code;
  select * into m from public.automatisations_make where client_id = p_client and code = p_code for update;
  if m.client_id is null then raise exception 'Automatisation non reliée à Make'; end if;
  if p_allumee and k.formulaire is not null and m.webhook_url is null then raise exception 'Adresse du webhook manquante'; end if;

  update public.automatisations_make set allumee = p_allumee, change_le = now() where client_id = p_client and code = p_code;

  if k.formulaire = 'devis' then
    if p_allumee then
      insert into public.formulaires_devis (client_id, webhook_url) values (p_client, m.webhook_url)
        on conflict (client_id) do update set webhook_url = excluded.webhook_url;
    else
      delete from public.formulaires_devis where client_id = p_client;
    end if;
  elsif k.formulaire is not null then
    if p_allumee then
      insert into public.formulaires (client_id, type, webhook_url) values (p_client, k.formulaire, m.webhook_url)
        on conflict (client_id, type) do update set webhook_url = excluded.webhook_url;
    else
      delete from public.formulaires where client_id = p_client and type = k.formulaire;
    end if;
  end if;

  if p_allumee then
    insert into public.automatisations (client_id, nom, statut)
      select p_client, n, 'actif' from unnest(k.noms_suivi) n on conflict (client_id, nom) do nothing;
  end if;
  perform public.aligner_blocs(p_client);
  if p_journal then
    perform public.journaliser('Automatisation', p_client, k.libelle || case when p_allumee then ' : allumée' else ' : éteinte' end);
  end if;
end $function$;

-- « Passer en service » n'allume plus rien sur le papier : les lignes suivent les interrupteurs.
create or replace function public.activer_briques_en_service()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if new.onboarding_statut = 'en_service' and old.onboarding_statut is distinct from 'en_service' then
    perform public.aligner_blocs(new.id);
  end if;
  return new;
end $function$;

-- Outlook et IMAP : le scénario « Chaque matin » fait cinq automatisations, il ne traite que celles qui sont allumées.
create or replace function public.messagerie_quotidien(p_client uuid, p_types text default '')
returns json language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare c clients%rowtype; v_types text[]; j json;
begin
  select * into c from clients where id = p_client;
  if not found then return '[]'::json; end if;
  v_types := case when coalesce(p_types, '') <> '' then string_to_array(p_types, ',') else
    array_remove(array[
      case when 'Devis et relances' = any (c.briques) then 'relance_devis' end,
      case when 'Facturation en brouillon' = any (c.briques) then 'impaye' end,
      case when 'Emails et demandes' = any (c.briques) then 'rappel_rdv' end,
      case when 'Suivi et dossiers clients' = any (c.briques) then 'pieces' end,
      case when 'Suivi et dossiers clients' = any (c.briques) then 'avis' end], null) end;
  -- Avec des interrupteurs (vue admin), ce sont eux qui décident, plus les blocs.
  if coalesce(p_types, '') = '' and exists (select 1 from automatisations_make where client_id = p_client and code in ('relance_devis', 'impaye', 'rappel_rdv', 'pieces', 'avis')) then
    v_types := array(select code from automatisations_make where client_id = p_client and allumee and code in ('relance_devis', 'impaye', 'rappel_rdv', 'pieces', 'avis'));
  end if;
  -- Le scénario passe tous les jours : le week-end, seulement les rappels de rendez-vous (celui du lundi part le dimanche).
  if extract(isodow from public.aujourdhui()) > 5 then
    v_types := array(select t from unnest(v_types) t where t = 'rappel_rdv');
  end if;
  if 'impaye' = any (v_types) then perform public.marquer_factures_en_retard(p_client); end if;

  with t as (
    select 1 as ordre, 'relance_devis' as type, r.numero as reference, r.email_destinataire as email, r.objet, r.html, r.recherche
      from public.relances_du_jour(p_client) r where 'relance_devis' = any (v_types)
    union all
    select 2, 'impaye', i.numero, i.email, i.objet, i.html, i.recherche
      from public.impayes_du_jour(p_client) i where 'impaye' = any (v_types)
    union all
    select 3, 'rappel_rdv', r.id::text, r.email, r.objet, r.html, null
      from public.liste_rdv_a_rappeler(p_client) r where 'rappel_rdv' = any (v_types)
    union all
    select 4, 'pieces', p.nom, p.email, p.objet, p.html, null
      from public.liste_pieces_a_relancer(p_client) p where 'pieces' = any (v_types)
    union all
    select 5, 'avis', a.nom, a.email, a.objet, a.html, null
      from public.liste_avis_a_demander(p_client) a where 'avis' = any (v_types)
  ), x as (
    select t.*, public.email_ok(t.email) as mail,
           -- Sans réponse à chercher, la recherche part de demain : elle ne trouve rien.
           coalesce(substring(t.recherche from 'from:\S+ after:(\d+)')::bigint, floor(extract(epoch from now() + interval '1 day'))::bigint) as ts,
           substring(t.recherche from 'subject:"([^"]+)" after:') as num
      from t
  )
  select coalesce(json_agg(json_build_object(
      'type', x.type, 'reference', x.reference, 'email', x.mail, 'objet', x.objet, 'html', x.html,
      'depuis', x.ts::text, 'jour', to_char(to_timestamp(x.ts) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'numero', coalesce(x.num, ''),
      -- Recherche dans l'objet en IMAP : un texte introuvable quand il n'y a pas de numéro.
      'texte_objet', coalesce(x.num, 'aucun-numero-de-document'),
      'filtre_outlook', 'receivedDateTime ge ' || to_char(to_timestamp(x.ts) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
        || ' and isDraft eq false and (from/emailAddress/address eq ''' || replace(x.mail, '''', '''''') || ''''
        || coalesce(' or contains(subject,''' || replace(x.num, '''', '''''') || ''')', '')
        || ' or startswith(from/emailAddress/address,''postmaster'') or startswith(from/emailAddress/address,''mailer-daemon'')'
        || ' or startswith(from/emailAddress/address,''MicrosoftExchange''))'
    ) order by x.ordre, x.reference), '[]'::json) into j
  from x where x.mail is not null;
  return j;
end $function$;

-- Choisir les blocs vendus n'allume plus rien sur le papier non plus (version complète dans tarifs-par-bloc.sql).
create or replace function public.admin_definir_briques(p_client uuid, p_briques text[])
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  choisies text[];
  v_formule text[];
begin
  if not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  if not exists (select 1 from public.clients where id = p_client) then
    return json_build_object('ok', false, 'erreur', 'Client introuvable.');
  end if;
  v_formule := public.formule_normaliser(p_briques);
  choisies := public.formule_briques(v_formule);
  update public.clients set briques = choisies, formule = v_formule where id = p_client;
  perform public.aligner_blocs(p_client);
  perform public.journaliser('Blocs choisis', p_client, coalesce(nullif(array_to_string(v_formule, ', '), ''), 'aucun') || ' (Point du matin inclus)');
  return json_build_object('ok', true, 'briques', choisies, 'formule', v_formule);
end $function$;

revoke execute on function public.aligner_blocs(uuid), public.automatisations_client(uuid),
  public.automatisation_relier(uuid, text, bigint, text), public.automatisation_regler(uuid, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.aligner_blocs(uuid), public.automatisations_client(uuid),
  public.automatisation_relier(uuid, text, bigint, text), public.automatisation_regler(uuid, text, boolean, boolean) to service_role;

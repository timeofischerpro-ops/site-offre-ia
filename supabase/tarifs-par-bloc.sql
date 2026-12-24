-- Tarifs par bloc et outils seuls (décisions du propriétaire du 24/12/2026).
-- Trois blocs au même prix (« Emails et suivi » réunit les emails et le suivi des dossiers), ou une ou plusieurs automatisations seules,
-- au choix parmi toutes (précision du propriétaire du 24/12, 16 h 08). La liste est dans outils_seuls(), et dans js/admin.js (OUTILS) : changer les deux.
-- Quand les automatisations choisies dans un bloc coûtent autant ou plus que lui, le devis passe au bloc complet, à son prix.
-- Barème du 24/12 : (outils + blocs) x coefficient de volume (petit, moyen, gros), puis les adresses mail au-delà de celle comprise,
-- sans coefficient. Un gros volume est sur mesure : le montant calculé est un minimum.
-- Installation comprise, premier mois à la commande, sans engagement (option 12 mois dont 1 offert), aucune garantie de résultat.
-- Les montants ne sont PAS ici : table privée « tarifs » (formule_bloc ; formule_outil pour une automatisation qui fait
-- gagner de l'argent ou vraiment beaucoup de temps ; formule_outil_temps pour celles qui font gagner du temps, règle du propriétaire du 24/12, 16 h 12 ;
-- une ligne « outil_<code> », par exemple outil_paie, donne son propre prix à une automatisation,
-- boites_incluses, boite_sup_mensuel, boite_sup_installation), avec les coefficients (coef_volume_petit, _moyen, _gros) et les seuils
-- (volume_petit_emails, volume_petit_documents, volume_moyen_emails, volume_moyen_documents). Pour changer le barème, modifier ces lignes suffit.
-- À lancer après les autres fichiers SQL : version en vigueur des fonctions ci-dessous.

-- Ce que le client achète (« formule »), à côté des 4 familles d'automatisations activées (« briques », noms inchangés).
alter table public.clients add column if not exists formule text[];

-- Automatisations vendues seules : nom écrit dans le devis, bloc qui la contient, famille interne à activer, ligne de tarif, et ce qui mesure son volume.
-- Noms et prix : classement validé par le propriétaire le 24/12, 16 h 16. « Relances de devis » comprend le repérage des devis envoyés,
-- « Devis rédigés » le remerciement après signature.
create or replace function public.outils_seuls()
returns table (rang int, code text, nom text, bloc text, famille text, tarif text, mesure text)
language sql immutable set search_path to '' as $$
  values
    (1, 'devis', 'Devis rédigés', 'Devis et relances', 'Devis et relances', 'formule_outil', 'documents'),
    (2, 'relance_devis', 'Relances de devis', 'Devis et relances', 'Devis et relances', 'formule_outil', 'documents'),
    (3, 'veille', 'Marchés publics', 'Devis et relances', 'Devis et relances', 'formule_outil', null),
    (4, 'tri', 'Tri des mails', 'Emails et suivi', 'Emails et demandes', 'formule_outil_temps', 'emails'),
    (5, 'reponses', 'Réponses aux mails préparées', 'Emails et suivi', 'Emails et demandes', 'formule_outil', 'emails'),
    (6, 'accuse', 'Accusé de réception et fiche client', 'Emails et suivi', 'Emails et demandes', 'formule_outil_temps', 'emails'),
    (7, 'candidatures', 'Réponses aux candidatures', 'Emails et suivi', 'Emails et demandes', 'formule_outil_temps', 'emails'),
    (8, 'appels', 'Appels manqués', 'Emails et suivi', 'Emails et demandes', 'formule_outil', null),
    (9, 'rendez_vous', 'Rendez-vous et rappels', 'Emails et suivi', 'Emails et demandes', 'formule_outil_temps', null),
    (10, 'compte_rendu', 'Comptes rendus', 'Emails et suivi', 'Suivi et dossiers clients', 'formule_outil_temps', null),
    (11, 'dossier', 'Dossiers clients et pièces manquantes', 'Emails et suivi', 'Suivi et dossiers clients', 'formule_outil_temps', null),
    (12, 'avis', 'Avis Google', 'Emails et suivi', 'Suivi et dossiers clients', 'formule_outil_temps', null),
    (13, 'entretien', 'Rappels d''entretien et de contrat', 'Emails et suivi', 'Suivi et dossiers clients', 'formule_outil', null),
    (14, 'facture', 'Factures clients en brouillon', 'Facturation en brouillon', 'Facturation en brouillon', 'formule_outil_temps', 'documents'),
    (15, 'impaye', 'Relances d''impayés', 'Facturation en brouillon', 'Facturation en brouillon', 'formule_outil', 'documents'),
    (16, 'fournisseurs', 'Factures fournisseurs et export comptable', 'Facturation en brouillon', 'Facturation en brouillon', 'formule_outil_temps', 'documents'),
    (17, 'tresorerie', 'Trésorerie et alerte mauvais payeurs', 'Facturation en brouillon', 'Facturation en brouillon', 'formule_outil_temps', 'documents'),
    (18, 'paie', 'Fiches de paie', 'Facturation en brouillon', 'Facturation en brouillon', 'formule_outil', null)
$$;
revoke execute on function public.outils_seuls() from public, anon;
grant execute on function public.outils_seuls() to authenticated, service_role;

-- Anciens noms de blocs et d'outils -> noms actuels, sans doublon ni nom inconnu.
create or replace function public.formule_normaliser(p text[]) returns text[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(v.nom order by v.rang), '{}')
  from (values (-3, 'Devis et relances', '{}'::text[]),
               (-2, 'Emails et suivi', '{Emails et demandes,Suivi et dossiers clients}'),
               (-1, 'Facturation en brouillon', '{}')
        union all
        select o.rang, o.nom, case o.code when 'relance_devis' then '{Relances de devis seules}'::text[] when 'tri' then '{Tri des mails seul}'
          when 'impaye' then array['Relances d''impayés seules'] else '{}' end from public.outils_seuls() o) v(rang, nom, anciens)
  where v.nom = any (p) or v.anciens && p
$$;

-- Familles d'automatisations à activer pour ce qui est acheté.
create or replace function public.formule_briques(p text[]) returns text[]
language sql immutable set search_path to '' as $$
  select coalesce(array_agg(f.nom order by f.rang), '{}')
  from (values (1, 'Emails et demandes', 'Emails et suivi'), (2, 'Devis et relances', 'Devis et relances'),
               (3, 'Suivi et dossiers clients', 'Emails et suivi'), (4, 'Facturation en brouillon', 'Facturation en brouillon')) f(rang, nom, bloc)
  where f.bloc = any (p) or exists (select 1 from public.outils_seuls() o where o.famille = f.nom and o.nom = any (p))
$$;
revoke execute on function public.formule_normaliser(text[]), public.formule_briques(text[]) from public, anon;
grant execute on function public.formule_normaliser(text[]), public.formule_briques(text[]) to authenticated, service_role;

create or replace function public.nombre_fr(n integer) returns text
language sql immutable set search_path to '' as $$ select replace(to_char(n, 'FM999,999,990'), ',', ' ') $$;
revoke execute on function public.nombre_fr(integer) from public, anon;
grant execute on function public.nombre_fr(integer) to authenticated, service_role;

-- Seuils de volume, affichés dans la vue admin.
create or replace function public.paliers_volume() returns json
language plpgsql stable security definer set search_path to '' as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then return null; end if;
  return (select json_object_agg(code, valeur) from public.tarifs where code like 'volume\_%');
end $$;
revoke execute on function public.paliers_volume() from public, anon;
grant execute on function public.paliers_volume() to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.calculer_devis(p_briques text[], p_client uuid, p_engagement boolean, p_boites integer, p_volume text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  -- Ce qui se vend : trois blocs, ou des automatisations seules (outils_seuls). Les montants sont dans la table privée « tarifs ».
  blocs text[] := array['Devis et relances','Emails et suivi','Facturation en brouillon'];
  prix_bloc numeric;
  somme numeric;
  seuls json[];
  noms_seuls text[];
  lignes_seuls json[] := '{}';
  choisis_seuls text[] := '{}';
  passe text[] := '{}';
  o record;
  demande text[] := public.formule_normaliser(p_briques);
  choisies text[] := '{}';
  lignes json[] := '{}';
  abo_blocs numeric := 0;
  incluses int;
  max_grille int;
  boites int;
  en_plus int;
  sup_mois numeric;
  sup_inst numeric;
  inst numeric;
  maint numeric;
  duree int;
  offerts int;
  i int;
  volume text := coalesce(p_volume, 'petit');
  coef numeric;
  sup_volume numeric;
  vol_mails int;
  vol_docs int;
  vol_texte text;
  c_nom text; c_adresse text; c_siren text;
  client_json json := null;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  if volume not in ('petit', 'moyen', 'gros') then
    return json_build_object('ok', false, 'erreur', 'Volume inconnu : petit, moyen ou gros.');
  end if;
  select valeur into coef from public.tarifs where code = 'coef_volume_' || volume;

  select valeur into prix_bloc from public.tarifs where code = 'formule_bloc';
  for i in 1..3 loop
    somme := 0; seuls := '{}'; noms_seuls := '{}';
    for o in select s.nom, coalesce((select valeur from public.tarifs where code = 'outil_' || s.code), t.valeur) as montant
               from public.outils_seuls() s left join public.tarifs t on t.code = s.tarif
              where s.bloc = blocs[i] and s.nom = any (demande) order by s.rang loop
      if blocs[i] = any (demande) then
        return json_build_object('ok', false, 'erreur', '« ' || o.nom || ' » est déjà compris dans le bloc « ' || blocs[i] || ' ».');
      end if;
      somme := somme + o.montant;
      seuls := seuls || json_build_object('libelle', o.nom, 'montant', o.montant);
      noms_seuls := noms_seuls || o.nom;
    end loop;
    if somme is null or prix_bloc is null then
      return json_build_object('ok', false, 'erreur', 'Grille de tarifs incomplète.');
    end if;
    -- Plusieurs automatisations d'un même bloc : jamais plus cher que le bloc, donc le client prend le bloc complet.
    if cardinality(noms_seuls) > 1 and somme >= prix_bloc then passe := passe || blocs[i]; end if;
    if blocs[i] = any (demande || passe) then
      choisies := choisies || blocs[i];
      lignes := lignes || json_build_object('libelle', blocs[i], 'montant', prix_bloc);
      abo_blocs := abo_blocs + prix_bloc;
    else
      choisis_seuls := choisis_seuls || noms_seuls;
      lignes_seuls := lignes_seuls || seuls;
      abo_blocs := abo_blocs + somme;
    end if;
  end loop;
  choisies := choisies || choisis_seuls;
  lignes := lignes || lignes_seuls;

  if cardinality(choisies) = 0 then
    return json_build_object('ok', false, 'erreur', 'Aucun bloc ni automatisation choisis.');
  end if;

  -- Coefficient de volume, sur une ligne à part : les blocs gardent le même prix. Total arrondi à l'euro.
  sup_volume := round(abo_blocs * coef) - abo_blocs;
  if sup_volume > 0 then
    lignes := lignes || json_build_object('libelle',
      case when volume = 'moyen' then 'Volume moyen' else 'Gros volume' end || ' (× ' || replace(trim_scale(coef)::text, '.', ',') || ')', 'montant', sup_volume);
  end if;
  abo_blocs := abo_blocs + sup_volume;

  select valeur into duree from public.tarifs where code = 'engagement_mois';
  select valeur into offerts from public.tarifs where code = 'mois_offerts';
  select valeur into incluses from public.tarifs where code = 'boites_incluses';
  select valeur into max_grille from public.tarifs where code = 'boites_max_grille';
  select valeur into sup_mois from public.tarifs where code = 'boite_sup_mensuel';
  select valeur into sup_inst from public.tarifs where code = 'boite_sup_installation';

  -- Volume compris par mois : écrit dans le devis. Un gros volume se fixe avec le client.
  if volume <> 'gros' then
    select valeur into vol_mails from public.tarifs where code = 'volume_' || volume || '_emails';
    select valeur into vol_docs from public.tarifs where code = 'volume_' || volume || '_documents';
    if vol_mails is null or vol_docs is null then
      return json_build_object('ok', false, 'erreur', 'Grille de tarifs incomplète.');
    end if;
    vol_texte := 'Jusqu''à ' || case
      when choisies <@ array(select s.nom from public.outils_seuls() s where s.mesure = 'emails') then public.nombre_fr(vol_mails) || ' emails reçus'
      when choisies <@ array(select s.nom from public.outils_seuls() s where s.mesure = 'documents') then public.nombre_fr(vol_docs) || ' devis ou factures'
      else public.nombre_fr(vol_mails) || ' emails reçus et ' || public.nombre_fr(vol_docs) || ' devis ou factures' end || ' par mois';
  end if;

  boites := coalesce(p_boites, incluses);
  if boites < 1 or boites > 200 then
    return json_build_object('ok', false, 'erreur', 'Nombre de boîtes mail invalide.');
  end if;
  en_plus := greatest(boites - incluses, 0);
  if en_plus > 0 then
    lignes := lignes || json_build_object(
      'libelle', en_plus || case when en_plus > 1 then ' boîtes mail en plus' else ' boîte mail en plus' end,
      'montant', en_plus * sup_mois);
  end if;
  -- Installation comprise ; seules les boîtes mail en plus ont des frais de branchement, une fois.
  inst := en_plus * sup_inst;
  maint := abo_blocs + en_plus * sup_mois;
  if maint is null or inst is null then
    return json_build_object('ok', false, 'erreur', 'Grille de tarifs incomplète.');
  end if;

  if p_client is not null then
    select nom_entreprise, adresse, siren into c_nom, c_adresse, c_siren
    from public.clients where id = p_client;
    if not found then
      return json_build_object('ok', false, 'erreur', 'Client introuvable.');
    end if;
    client_json := json_build_object('nom', c_nom, 'adresse', c_adresse, 'siren', c_siren);
  end if;

  return json_build_object(
    'ok', true,
    'briques', array_to_json(choisies),
    'lignes', array_to_json(lignes),
    'passe_au_bloc', array_to_json(passe),
    'installation_nette', inst,
    'maintenance_mensuelle', maint,
    'abonnement_blocs', abo_blocs,
    'boites', boites,
    'boites_incluses', incluses,
    'boites_en_plus', en_plus,
    'boites_abonnement', en_plus * sup_mois,
    'volume', volume,
    'volume_texte', vol_texte,
    'coefficient', coef,
    'sur_mesure', boites > max_grille or volume = 'gros',
    'sur_mesure_motif', nullif(concat_ws(' et ', case when volume = 'gros' then 'gros volume' end, case when boites > max_grille then boites || ' boîtes mail' end), ''),
    'formule', case when p_engagement then 'engagement' else 'sans_engagement' end,
    'engagement_mois', case when p_engagement then duree else 0 end,
    'mois_offerts', case when p_engagement then offerts else 0 end,
    'mois_factures', case when p_engagement then duree - offerts else null end,
    'total_engagement', case when p_engagement then inst + maint * (duree - offerts) else null end,
    'option_engagement', json_build_object('mois', duree, 'mois_offerts', offerts,
      'mois_factures', duree - offerts, 'total', inst + maint * (duree - offerts)),
    -- Premier mois et branchement des boîtes en plus à la commande, puis chaque mois.
    'paiement', json_build_object('a_la_commande', maint + inst, 'par_mois', maint),
    'point_du_matin', 'Inclus dans l''abonnement',
    'client', client_json
  );
end $function$;

CREATE OR REPLACE FUNCTION public.preparer_devis_prospect(p_prospect uuid, p_engagement boolean, p_boites integer, p_briques text[], p_volume text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_blocs text[];
  v_statut text;
  v_devis json;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  select blocs, statut into v_blocs, v_statut from public.prospects where id = p_prospect;
  if not found then
    return json_build_object('ok', false, 'erreur', 'Prospect introuvable.');
  end if;
  if v_statut in ('devis_envoye', 'accepte', 'perdu') then
    return json_build_object('ok', false, 'erreur', 'Devis déjà envoyé ou prospect clos.');
  end if;

  -- Ce que le prospect prend, choisi par le propriétaire après l'appel.
  if cardinality(p_briques) > 0 then v_blocs := public.formule_normaliser(p_briques); end if;
  v_devis := public.calculer_devis(v_blocs, null, coalesce(p_engagement, false), p_boites, p_volume);
  if (v_devis->>'ok')::boolean is not true then
    return v_devis;
  end if;
  if (v_devis->>'sur_mesure')::boolean then
    return json_build_object('ok', false, 'erreur',
      upper(left(v_devis->>'sur_mesure_motif', 1)) || substr(v_devis->>'sur_mesure_motif', 2) || ' : devis sur mesure à établir à la main. Minimum : '
      || case when (v_devis->>'installation_nette')::numeric > 0 then public.montant_fr((v_devis->>'installation_nette')::numeric) || ' de branchement et ' else '' end
      || public.montant_fr((v_devis->>'maintenance_mensuelle')::numeric) || ' par mois.');
  end if;

  update public.prospects
     set devis = v_devis,
         blocs = array(select json_array_elements_text(v_devis->'briques')),
         engagement = coalesce(p_engagement, false),
         devis_valide_le = null,
         devis_numero = coalesce(devis_numero, 'D' || to_char(now() at time zone 'Europe/Paris', 'YYYYMMDD') || '-' || upper(left(id::text, 4))),
         statut = 'devis_a_envoyer',
         devis_a_envoyer_le = now()
   where id = p_prospect;

  return v_devis;
end $function$;
revoke execute on function public.preparer_devis_prospect(uuid, boolean, integer, text[], text) from public, anon;
grant execute on function public.preparer_devis_prospect(uuid, boolean, integer, text[], text) to authenticated, service_role;

-- Anciens appels sans volume : petit volume.
create or replace function public.calculer_devis(p_briques text[], p_client uuid, p_engagement boolean default false, p_boites integer default null)
returns json language sql security definer set search_path to '' as $$
  select public.calculer_devis(p_briques, p_client, p_engagement, p_boites, 'petit') $$;
create or replace function public.preparer_devis_prospect(p_prospect uuid, p_engagement boolean default false, p_boites integer default null, p_briques text[] default null)
returns json language sql security definer set search_path to '' as $$
  select public.preparer_devis_prospect(p_prospect, p_engagement, p_boites, p_briques, 'petit') $$;
revoke execute on function public.calculer_devis(text[], uuid, boolean, integer), public.preparer_devis_prospect(uuid, boolean, integer, text[]) from public, anon;
grant execute on function public.calculer_devis(text[], uuid, boolean, integer), public.preparer_devis_prospect(uuid, boolean, integer, text[]) to authenticated, service_role;

-- aligner_blocs : voir supabase/interrupteurs-automatisations.sql (mêmes droits, même version de cette fonction).
CREATE OR REPLACE FUNCTION public.admin_definir_briques(p_client uuid, p_briques text[])
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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

CREATE OR REPLACE FUNCTION public.admin_enregistrer_abonnement(p_client uuid, p_boites integer, p_engagement boolean, p_volume text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_briques text[]; d json;
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select coalesce(formule, briques) into v_briques from public.clients where id = p_client;
  if not found then return json_build_object('ok', false, 'erreur', 'Client introuvable.'); end if;
  if coalesce(cardinality(v_briques), 0) = 0 then
    return json_build_object('ok', false, 'erreur', 'Enregistrez d''abord les blocs du client.');
  end if;
  d := public.calculer_devis(v_briques, null, coalesce(p_engagement, false), p_boites, p_volume);
  if (d->>'ok')::boolean is not true then return d; end if;
  if (d->>'sur_mesure')::boolean then
    return json_build_object('ok', false, 'erreur', 'Devis sur mesure : le montant réel n''est pas calculable ici.');
  end if;
  -- Le devis a pu passer au bloc complet : le choix du client suit.
  v_briques := array(select json_array_elements_text(d->'briques'));
  update public.clients set abonnement = d::jsonb, formule = v_briques, briques = public.formule_briques(v_briques) where id = p_client;
  perform public.journaliser('Abonnement', p_client, 'Enregistré : ' || array_to_string(v_briques, ', ') || ', ' || public.montant_fr((d->>'maintenance_mensuelle')::numeric) || ' par mois');
  return json_build_object('ok', true);
end $function$;
create or replace function public.admin_enregistrer_abonnement(p_client uuid, p_boites integer, p_engagement boolean)
returns json language sql security definer set search_path to '' as $$
  select public.admin_enregistrer_abonnement(p_client, p_boites, p_engagement, 'petit') $$;
revoke execute on function public.admin_enregistrer_abonnement(uuid, integer, boolean) from public, anon;
grant execute on function public.admin_enregistrer_abonnement(uuid, integer, boolean) to authenticated, service_role;
revoke execute on function public.calculer_devis(text[], uuid, boolean, integer, text), public.admin_enregistrer_abonnement(uuid, integer, boolean, text) from public, anon;
grant execute on function public.calculer_devis(text[], uuid, boolean, integer, text), public.admin_enregistrer_abonnement(uuid, integer, boolean, text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.devis_prospect_mail(p_prospect uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  p public.prospects%rowtype;
  d jsonb;
  l jsonb;
  lignes text := '';
  test boolean;
  objet text;
  doc text;
  html text;
  m text;
  num text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  select * into p from public.prospects where id = p_prospect;
  if not found or p.devis_valide_le is null or p.devis_envoye_le is not null or p.devis is null then
    return json_build_object('ok', false, 'erreur', 'Aucun devis validé à envoyer.');
  end if;
  if p.email is null or p.email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return json_build_object('ok', false, 'erreur', 'Adresse du prospect invalide.');
  end if;

  d := p.devis;
  num := coalesce(p.devis_numero, '');
  test := coalesce((p.donnees->>'test')::boolean, false);

  for l in select * from jsonb_array_elements(d->'lignes') loop
    lignes := lignes || '<tr><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec">' || public.esc_html(l->>'libelle')
      || '</td><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec;text-align:right;white-space:nowrap">' || public.montant_fr((l->>'montant')::numeric) || '</td></tr>';
  end loop;
  if p.engagement then
    m := '<p>Formule choisie : engagement de ' || (d->>'engagement_mois') || ' mois, dont ' || (d->>'mois_offerts')
      || ' offert. Total sur la durée : ' || public.montant_fr((d->>'total_engagement')::numeric) || '.</p>';
  else
    m := '<p>Abonnement <strong>sans engagement</strong> : arrêt possible à tout moment, à la fin du mois en cours.<br>'
      || 'Option : engagement de ' || (d->'option_engagement'->>'mois') || ' mois avec '
      || (d->'option_engagement'->>'mois_offerts') || ' mois offert.</p>';
  end if;

  doc := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#0b1220">'
    || case when test then '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse"><tr><td bgcolor="#fdf0e1" style="background-color:#fdf0e1;padding:8px 14px;color:#a14b06;font-size:9pt;text-align:center"><strong>EXEMPLE DE TEST</strong> – document fictif, sans valeur commerciale</td></tr></table>' else '' end
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse"><tr>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;padding:10px 16px;color:#0b1220"><span style="font-size:16pt;font-weight:bold;color:#0b1220">fischer</span><span style="font-size:16pt;font-weight:bold;color:#0a7d57">.</span><span style="font-size:16pt;color:#0b1220"> automate</span><br><span style="font-size:9pt;color:#5d6779">Automatisation IA pour artisans et TPE</span></td>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;padding:10px 16px;text-align:right;color:#0b1220"><span style="font-size:18pt;font-weight:bold;color:#0a7d57">DEVIS</span><br><span style="font-size:10pt;color:#0b1220">N° ' || public.esc_html(num) || '</span><br><span style="font-size:9pt;color:#5d6779">' || to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY') || ' · valable 30 jours</span></td>'
    || '</tr></table>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse"><tr><td bgcolor="#10b981" style="background-color:#10b981;font-size:3pt;line-height:3pt;height:5px">&nbsp;</td></tr></table>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:6px"><tr>'
    || '<td style="width:50%;padding:6px 4px;vertical-align:top"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">ÉMIS PAR</span><br><strong>fischer. automate</strong><br>Timéo Fischer<br><span style="color:#5d6779">Automatisation IA sur mesure</span></td>'
    || '<td style="width:50%;padding:6px 4px;vertical-align:top"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">DESTINATAIRE</span><br><strong>' || public.esc_html(coalesce(nullif(trim(p.entreprise), ''), p.nom)) || '</strong><br>À l''attention de ' || public.esc_html(p.nom)
    || coalesce('<br><span style="color:#5d6779">' || public.esc_html(nullif(trim(p.donnees->>'ville'), '')) || '</span>', '') || '</td>'
    || '</tr></table>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:10px"><tr>'
    || '<td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 12px;color:#066446;font-weight:bold;font-size:9pt">DÉSIGNATION</td>'
    || '<td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 12px;color:#066446;font-weight:bold;font-size:9pt;text-align:right">PAR MOIS</td></tr>'
    || lignes || '</table>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:8px"><tr>'
    || '<td bgcolor="#0a7d57" style="background-color:#0a7d57;padding:10px 14px;color:#ffffff;font-size:12pt"><strong>Abonnement mensuel</strong><br><span style="font-size:9pt">Installation, suivi, maintenance, point du matin et rapport hebdomadaire compris<br>'
    || coalesce(public.esc_html(d->>'volume_texte') || '<br>', '')
    || case when (d->>'boites')::int = 1 then 'Une boîte mail branchée'
            when (d->>'boites_en_plus')::int > 0 then (d->>'boites') || ' boîtes mail branchées'
            else 'Jusqu''à ' || (d->>'boites_incluses') || ' boîtes mail branchées' end || '</span></td>'
    || '<td bgcolor="#0a7d57" style="background-color:#0a7d57;padding:10px 14px;color:#ffffff;font-size:12pt;text-align:right;white-space:nowrap"><strong>' || public.montant_fr((d->>'maintenance_mensuelle')::numeric) || ' / mois</strong></td></tr>'
    || case when (d->>'installation_nette')::numeric > 0 then '<tr><td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446">Branchement des boîtes mail en plus (une fois)</td><td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446;text-align:right;white-space:nowrap">' || public.montant_fr((d->>'installation_nette')::numeric) || '</td></tr>' else '' end
    || '<tr><td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446"><strong>À régler à la commande</strong><br><span style="font-size:9pt">Premier mois d''abonnement' || case when (d->>'installation_nette')::numeric > 0 then ' et branchement des boîtes en plus' else '' end || '</span></td><td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446;text-align:right;white-space:nowrap"><strong>' || public.montant_fr((d->'paiement'->>'a_la_commande')::numeric) || '</strong></td></tr></table>'
    || '<p style="margin:4px 0;font-size:9pt;color:#5d6779">TVA non applicable, art. 293 B du CGI</p>'
    || m
    || '<p style="margin:6px 0 2px"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">PAIEMENT</span><br>Par virement : le premier mois à la commande, puis chaque mois. Le premier mois court à partir de la mise en service ; le paiement suivant est dû un mois après cette date.</p>'
    || '<p style="margin:6px 0 2px"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">COMPRIS</span><br>'
    || '• Installation comprise, sur vos propres outils, testée sur vos vraies données<br>• Formation d''une heure<br>• Brouillons d''abord : rien ne part sans votre validation<br>• Alerte en cas de panne et 30 jours de corrections</p>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:6px"><tr>'
    || '<td style="border:1px solid #cbd2dc;padding:12px 14px;width:100%"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">BON POUR ACCORD</span><br><span style="font-size:9pt;color:#5d6779">Date, nom et signature, précédés de « Lu et approuvé, bon pour accord ». Conditions générales de prestation jointes.</span><br><br></td>'
    || '</tr></table>'
    || '<p style="font-size:8pt;color:#8490a5;text-align:center;margin-top:8px">fischer. automate · Devis n° ' || public.esc_html(num) || '</p></div>';

  objet := case when test then '[TEST] ' else '' end || 'Votre devis fischer. automate – ' || coalesce(nullif(trim(p.entreprise), ''), p.nom)
    || ' (n° ' || num || ')';

  html := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2933;max-width:600px">'
    || case when test then '<p style="background:#fff4d6;padding:8px 12px;border-radius:8px"><strong>Test interne</strong> : devis fictif, sans valeur commerciale.</p>' else '' end
    || '<p>Bonjour ' || public.esc_html(p.nom) || ',</p>'
    || '<p>Merci pour notre échange. Vous trouverez en pièces jointes le devis n° ' || public.esc_html(num)
    || ' et les conditions générales de prestation, au format PDF.</p>'
    || '<p><strong>Pour accepter</strong>, renvoyez-moi le devis daté et signé, avec la mention « Lu et approuvé, bon pour accord ». Je vous envoie alors les coordonnées pour le virement, puis l''invitation à votre espace client.</p>'
    || '<p>Une question ? Répondez simplement à ce mail.</p>'
    || '<p>Bien cordialement,<br>Timéo Fischer<br>fischer. automate</p></div>';

  return json_build_object('ok', true, 'to', p.email, 'objet', objet, 'html', html, 'html_devis', doc,
    'nom_pdf_devis', 'Devis ' || num || '.pdf', 'nom_pdf_cgv', 'conditions-generales-de-prestation.pdf');
end $function$;

-- Les fiches de paie : bloc complet, ou « Fiches de paie » prises seules.
create or replace function public.paie_ouverte() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.clients where id = auth.uid() and 'Facturation en brouillon' = any (briques)
    and (formule is null or formule && array['Facturation en brouillon', 'Fiches de paie']));
$$;

-- Chatbot de l'espace client : installation comprise (sauf boîtes en plus), et comparaison sur ce qui est vendu.
do $mig$
declare d text := pg_get_functiondef('public.mon_contexte_chatbot()'::regprocedure);
begin
  d := replace(d, $x$'installation', public.montant_fr((d->>'installation_nette')::numeric)$x$,
    $x$'installation', case when (d->>'installation_nette')::numeric > 0 then 'comprise, sauf branchement des boîtes mail en plus : ' || public.montant_fr((d->>'installation_nette')::numeric) || ' une fois' else 'comprise' end$x$);
  d := replace(d, $x$(select array_agg(x order by x) from unnest(c.briques) x)
      = (select array_agg(x order by x) from jsonb_array_elements_text(d->'briques') x)$x$,
    $x$public.formule_normaliser(coalesce(c.formule, c.briques))
      = public.formule_normaliser(array(select jsonb_array_elements_text(d->'briques')))$x$);
  d := replace(d, $x$json_build_object('blocs', to_json(c.briques), 'montant'$x$,
    $x$json_build_object('blocs', to_json(public.formule_normaliser(coalesce(c.formule, c.briques))), 'montant'$x$);
  if position('volume_compris' in d) = 0 then
    d := replace(d, $x$'boites_mail_comprises_dans_le_devis', d->'boites',$x$,
      $x$'boites_mail_comprises_dans_le_devis', d->'boites', 'volume_compris', d->'volume_texte',$x$);
  end if;
  execute d;
end $mig$;

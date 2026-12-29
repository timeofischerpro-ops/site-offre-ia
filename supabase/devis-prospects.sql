-- Devis des prospects : calcul après l'appel 1, validation par le propriétaire, envoi par Make.
-- Appliqué sur le projet Supabase (migrations « devis_prospect_validation » puis
-- « devis_prospect_envoi_sans_engagement », 18/12/2026 ; « grille_abonnement_et_boites_mail »,
-- 21/12/2026 : un abonnement par nombre de blocs, boîtes mail en plus).
-- Les montants ne sont jamais ici : ils viennent de la table privée « tarifs ».
--
-- Parcours :
--   1. Appel 1 fait → admin_compte_rendu_prospect (statut appel_fait).
--   2. preparer_devis_prospect (statut devis_a_envoyer). Sans engagement par défaut.
--   3. valider_devis_prospect (clic du propriétaire dans admin.html) → appel du webhook
--      Make « Prospect – envoi du devis validé » (adresse dans reglages_internes,
--      clé webhook_devis_prospect, jamais dans le dépôt).
--   4. Make lit devis_prospect_mail, fabrique le PDF du devis (Drive), envoie le mail avec
--      le devis et les CGV en PDF joints, puis appelle
--      noter_devis_prospect_envoye (statut devis_envoye).
-- Sans validation, devis_prospect_mail ne renvoie rien : aucun devis ne peut partir.

alter table public.prospects add column if not exists devis jsonb;
alter table public.prospects add column if not exists devis_valide_le timestamptz;
alter table public.prospects add column if not exists engagement boolean not null default false;
alter table public.prospects add column if not exists devis_numero text;

-- Codes attendus dans la table privée « tarifs » : bloc_devis, bloc_emails, bloc_facturation,
-- bloc_suivi, remise_installation (%), abonnement_1 à abonnement_4 (selon le nombre de blocs),
-- boites_incluses, boite_sup_mensuel, boite_sup_installation, boites_max_grille,
-- engagement_mois, mois_offerts.

-- Boîtes mail : seules les boîtes branchées comptent. Au-delà de boites_incluses, chaque boîte
-- ajoute un montant à l'installation et à l'abonnement. Au-delà de boites_max_grille, le devis est
-- sur mesure (« sur_mesure » = true) : les montants renvoyés sont alors un minimum.
-- Calcul du devis. Par défaut sans engagement ; l'option 12 mois (avec mois offerts)
-- est toujours calculée à part, pour être proposée dans le devis.
drop function if exists public.calculer_devis(text[], uuid);
drop function if exists public.calculer_devis(text[], uuid, boolean);
create or replace function public.calculer_devis(p_briques text[], p_client uuid, p_engagement boolean default false, p_boites int default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  noms text[] := array['Devis et relances','Emails et demandes','Facturation en brouillon','Suivi et dossiers clients'];
  codes text[] := array['bloc_devis','bloc_emails','bloc_facturation','bloc_suivi'];
  choisies text[] := '{}';
  lignes json[] := '{}';
  prix numeric;
  brut_blocs numeric := 0;
  brut numeric;
  incluses int;
  max_grille int;
  boites int;
  en_plus int;
  sup_mois numeric;
  sup_inst numeric;
  abo_blocs numeric;
  nb int;
  taux numeric;
  remise numeric;
  net numeric;
  maint numeric;
  duree int;
  offerts int;
  i int;
  c_nom text; c_adresse text; c_siren text;
  client_json json := null;
  option_json json;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  for i in 1..4 loop
    if noms[i] = any(coalesce(p_briques, '{}')) then
      select valeur into prix from public.tarifs where code = codes[i];
      choisies := choisies || noms[i];
      lignes := lignes || json_build_object('libelle', noms[i], 'montant', prix);
      brut_blocs := brut_blocs + prix;
    end if;
  end loop;

  nb := coalesce(array_length(choisies, 1), 0);
  if nb = 0 then
    return json_build_object('ok', false, 'erreur', 'Aucun bloc choisi.');
  end if;

  select valeur into taux from public.tarifs where code = 'remise_installation';
  select valeur into duree from public.tarifs where code = 'engagement_mois';
  select valeur into offerts from public.tarifs where code = 'mois_offerts';
  select valeur into abo_blocs from public.tarifs where code = 'abonnement_' || nb;
  select valeur into incluses from public.tarifs where code = 'boites_incluses';
  select valeur into max_grille from public.tarifs where code = 'boites_max_grille';
  select valeur into sup_mois from public.tarifs where code = 'boite_sup_mensuel';
  select valeur into sup_inst from public.tarifs where code = 'boite_sup_installation';

  boites := coalesce(p_boites, incluses);
  if boites < 1 or boites > 200 then
    return json_build_object('ok', false, 'erreur', 'Nombre de boîtes mail invalide.');
  end if;
  en_plus := greatest(boites - incluses, 0);
  if en_plus > 0 then
    lignes := lignes || json_build_object(
      'libelle', en_plus || case when en_plus > 1 then ' boîtes mail en plus' else ' boîte mail en plus' end,
      'montant', en_plus * sup_inst);
  end if;
  brut := brut_blocs + en_plus * sup_inst;
  maint := abo_blocs + en_plus * sup_mois;
  if maint is null or brut is null then
    return json_build_object('ok', false, 'erreur', 'Grille de tarifs incomplète.');
  end if;

  -- Remise sur l'installation des blocs, uniquement si les 4 sont pris ensemble (CGV art. 5) ;
  -- jamais de remise sur les boîtes mail en plus ni sur l'abonnement.
  if nb < 4 then
    taux := 0;
  end if;
  remise := round(brut_blocs * taux / 100, 2);
  net := brut - remise;

  option_json := json_build_object(
    'mois', duree,
    'mois_offerts', offerts,
    'mois_factures', duree - offerts,
    'total', net + maint * (duree - offerts)
  );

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
    'installation_brute', brut,
    'remise_pourcent', trim_scale(taux),
    'remise', remise,
    'installation_nette', net,
    'maintenance_mensuelle', maint,
    'abonnement_blocs', abo_blocs,
    'boites', boites,
    'boites_incluses', incluses,
    'boites_en_plus', en_plus,
    'boites_abonnement', en_plus * sup_mois,
    'sur_mesure', boites > max_grille,
    'formule', case when p_engagement then 'engagement' else 'sans_engagement' end,
    'engagement_mois', case when p_engagement then duree else 0 end,
    'mois_offerts', case when p_engagement then offerts else 0 end,
    'mois_factures', case when p_engagement then duree - offerts else null end,
    'total_engagement', case when p_engagement then net + maint * (duree - offerts) else null end,
    'option_engagement', option_json,
    'paiement', json_build_object(
      'a_la_commande', round(net / 2, 2),
      'a_la_mise_en_service', net - round(net / 2, 2)
    ),
    'point_du_matin', 'Inclus dans l''abonnement',
    'client', client_json
  );
end $$;

revoke execute on function public.calculer_devis(text[], uuid, boolean, int) from public, anon;
grant execute on function public.calculer_devis(text[], uuid, boolean, int) to authenticated, service_role;

-- Compte rendu de l'appel 1, saisi par le propriétaire.
create or replace function public.admin_compte_rendu_prospect(p_prospect uuid, p_texte text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin() and coalesce(auth.role(), '') <> 'service_role' then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  if trim(coalesce(p_texte, '')) = '' then
    return json_build_object('ok', false, 'erreur', 'Le compte rendu est vide.');
  end if;
  update public.prospects
     set compte_rendu = left(p_texte, 20000),
         statut = case when statut = 'appel_prevu' then 'appel_fait' else statut end
   where id = p_prospect;
  if not found then
    return json_build_object('ok', false, 'erreur', 'Prospect introuvable.');
  end if;
  return json_build_object('ok', true);
end $$;

-- Calcule le devis d'un prospect à partir des blocs choisis et le met en attente de validation.
-- Refuse les devis sur mesure (trop de boîtes mail) : le propriétaire les établit à la main.
drop function if exists public.preparer_devis_prospect(uuid);
drop function if exists public.preparer_devis_prospect(uuid, boolean);
create or replace function public.preparer_devis_prospect(p_prospect uuid, p_engagement boolean default false, p_boites int default null)
returns json
language plpgsql
security definer
set search_path = public
as $$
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

  v_devis := public.calculer_devis(v_blocs, null, coalesce(p_engagement, false), p_boites);
  if (v_devis->>'ok')::boolean is not true then
    return v_devis;
  end if;
  if (v_devis->>'sur_mesure')::boolean then
    return json_build_object('ok', false, 'erreur',
      (v_devis->>'boites') || ' boîtes mail : devis sur mesure à établir à la main. Minimum : '
      || public.montant_fr((v_devis->>'installation_nette')::numeric) || ' d''installation et '
      || public.montant_fr((v_devis->>'maintenance_mensuelle')::numeric) || ' par mois.');
  end if;

  update public.prospects
     set devis = v_devis,
         engagement = coalesce(p_engagement, false),
         devis_valide_le = null,
         devis_numero = coalesce(devis_numero, 'D' || to_char(now() at time zone 'Europe/Paris', 'YYYYMMDD') || '-' || upper(left(id::text, 4))),
         statut = 'devis_a_envoyer',
         devis_a_envoyer_le = now()
   where id = p_prospect;

  return v_devis;
end $$;

-- Validation par le propriétaire : seul moment où le devis peut partir.
-- Prévient le scénario Make d'envoi (best effort : la validation reste enregistrée).
create or replace function public.valider_devis_prospect(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_url text;
  v_envoi boolean := false;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  update public.prospects
     set devis_valide_le = now()
   where id = p_prospect and statut = 'devis_a_envoyer' and devis is not null and devis_valide_le is null;

  if not found then
    return json_build_object('ok', false, 'erreur', 'Aucun devis en attente de validation pour ce prospect.');
  end if;

  begin
    select valeur into v_url from public.reglages_internes where cle = 'webhook_devis_prospect';
    if v_url is not null then
      perform net.http_post(url := v_url,
        body := jsonb_build_object('prospect', p_prospect),
        headers := '{"Content-Type":"application/json"}'::jsonb);
      v_envoi := true;
    end if;
  exception when others then
    v_envoi := false;
  end;

  perform public.journaliser('Devis prospect', null,
    'Devis validé' || case when v_envoi then ', envoi demandé' else ', envoi NON demandé (webhook absent)' end);
  return json_build_object('ok', true, 'envoi_demande', v_envoi);
end $$;

-- Mail du devis, lu par Make. Le devis est un DOCUMENT PDF (html_devis converti par Make via
-- Drive) joint au mail avec les CGV : jamais écrit dans le corps du mail.
-- Design C (ardoise), choisi le 18/12/2026 : bandeau gris clair, accents ardoise et vert.
-- Mise en page compacte (une page) : tableaux sans bordure, marges réduites.
-- Ne renvoie rien tant que le devis n'est pas validé, ni une fois qu'il est envoyé.
create or replace function public.devis_prospect_mail(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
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
    lignes := lignes || '<tr><td width="74%" style="padding:4px 14px;border-bottom:1px solid #e4dad0"><p style="margin:0;line-height:1.15">'
    || public.esc_html(l->>'libelle')
    || '</p></td><td width="26%" style="padding:4px 14px;border-bottom:1px solid #e4dad0;text-align:right;white-space:nowrap"><p style="margin:0;line-height:1.15">'
    || public.montant_fr((l->>'montant')::numeric)
    || '</p></td></tr>';
  end loop;
  if p.engagement then
    m := '<p style="margin:6px 0">Formule choisie : engagement de ' || (d->>'engagement_mois') || ' mois, dont ' || (d->>'mois_offerts')
      || ' offert. Total sur la durée : ' || public.montant_fr((d->>'total_engagement')::numeric) || '.</p>';
  else
    m := '<p style="margin:6px 0">Abonnement <strong>sans engagement</strong> : arrêt possible à tout moment, à la fin du mois en cours.<br>'
      || 'Option : engagement de ' || (d->'option_engagement'->>'mois') || ' mois avec '
      || (d->'option_engagement'->>'mois_offerts') || ' mois offert.</p>';
  end if;

  -- Bandeaux : img/devis-bandeau.jpg et img/mail-bandeau.jpg, hébergés sur le site (ne pas le renommer ni le supprimer).
  doc := '<html><head><style>@page{size:595pt 842pt;margin:40pt 42pt}</style></head><body><div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#33261f">'
    || case when test then '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse"><tr><td bgcolor="#fdf0e1" style="background-color:#fdf0e1;padding:8px 14px;color:#a14b06;font-size:9pt;text-align:center"><p style="margin:0;line-height:1.15"><strong>EXEMPLE DE TEST</strong> – document fictif, sans valeur commerciale</p></td></tr></table>' else '' end
    || '<p style="margin:0"><img src="https://timeofischerpro-ops.github.io/site-offre-ia/img/devis-bandeau.jpg" width="624" height="80" alt="fischer. automate, automatisation IA pour les entreprises"></p><table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:10px"><tr><td style="padding:2px 4px;vertical-align:top"><p style="margin:0;line-height:1.15"><span style="font-size:20pt;font-weight:bold;color:#33261f">Devis</span></p></td><td style="padding:2px 4px;vertical-align:top;text-align:right"><p style="margin:0;line-height:1.15"><strong>N° '
    || public.esc_html(num)
    || '</strong><br><span style="font-size:9pt;color:#6b5d54">'
    || to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY')
    || ', valable 30 jours</span></p></td></tr></table><table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:6px"><tr><td style="width:50%;padding:2px 4px;vertical-align:top"><p style="margin:0;line-height:1.15"><span style="font-size:10pt;font-weight:bold;color:#8a5530">Émis par</span><br><strong>fischer. automate</strong><br>Timéo Fischer<br><span style="color:#6b5d54">Automatisation IA sur mesure</span></p></td><td style="width:50%;padding:2px 4px;vertical-align:top"><p style="margin:0;line-height:1.15"><span style="font-size:10pt;font-weight:bold;color:#8a5530">Destinataire</span><br><strong>'
    || public.esc_html(coalesce(nullif(trim(p.entreprise), ''), p.nom))
    || '</strong><br>À l''attention de '
    || public.esc_html(p.nom)
    || coalesce('<br><span style="color:#6b5d54">' || public.esc_html(nullif(trim(p.donnees->>'ville'), '')) || '</span>', '')
    || '</p></td></tr></table><table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:10px"><tr><td width="74%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f"><p style="margin:0;line-height:1.15"><strong>Désignation</strong></p></td><td width="26%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f;text-align:right;white-space:nowrap"><p style="margin:0;line-height:1.15"><strong>Par mois</strong></p></td></tr>'
    || lignes
    || '</table><table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:8px"><tr><td width="74%" bgcolor="#33261f" style="background-color:#33261f;padding:6px 14px;color:#ffffff"><p style="margin:0;line-height:1.15"><span style="font-size:12pt"><strong>Abonnement mensuel</strong></span><br><span style="font-size:9pt">Installation, suivi, maintenance, point du matin et rapport hebdomadaire compris<br>'
    || coalesce(public.esc_html(d->>'volume_texte') || '<br>', '')
    || case when (d->>'boites')::int = 1 then 'Une boîte mail branchée'
            when (d->>'boites_en_plus')::int > 0 then (d->>'boites') || ' boîtes mail branchées'
            else 'Jusqu''à ' || (d->>'boites_incluses') || ' boîtes mail branchées' end
    || '</span></p></td><td width="26%" bgcolor="#33261f" style="background-color:#33261f;padding:6px 14px;color:#ffffff;text-align:right;white-space:nowrap"><p style="margin:0;line-height:1.15"><span style="font-size:14pt"><strong>'
    || public.montant_fr((d->>'maintenance_mensuelle')::numeric)
    || '</strong></span> / mois</p></td></tr>'
    || case when (d->>'installation_nette')::numeric > 0 then '<tr><td width="74%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f"><p style="margin:0;line-height:1.15">Branchement des boîtes mail en plus (une fois)</p></td><td width="26%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f;text-align:right;white-space:nowrap"><p style="margin:0;line-height:1.15">' || public.montant_fr((d->>'installation_nette')::numeric) || '</p></td></tr>' else '' end
    || '<tr><td width="74%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f"><p style="margin:0;line-height:1.15"><strong>À régler à la commande</strong><br><span style="font-size:9pt">Premier mois d''abonnement'
    || case when (d->>'installation_nette')::numeric > 0 then ' et branchement des boîtes en plus' else '' end
    || '</span></p></td><td width="26%" bgcolor="#f6f0e9" style="background-color:#f6f0e9;padding:5px 14px;color:#33261f;text-align:right;white-space:nowrap"><p style="margin:0;line-height:1.15"><strong>'
    || public.montant_fr((d->'paiement'->>'a_la_commande')::numeric)
    || '</strong></p></td></tr></table><p style="margin:4px 0;font-size:9pt;color:#6b5d54">TVA non applicable, art. 293 B du CGI</p>'
    || m
    || '<p style="margin:4px 0 0"><span style="font-size:10pt;font-weight:bold;color:#8a5530">Paiement</span><br>Par virement : le premier mois à la commande, puis chaque mois. Le premier mois court à partir de la mise en service ; le paiement suivant est dû un mois après cette date.</p><p style="margin:4px 0 0"><span style="font-size:10pt;font-weight:bold;color:#8a5530">Compris</span><br>• Installation comprise, sur vos propres outils, testée sur vos vraies données. Formation d''une heure.<br>• Brouillons d''abord : rien ne part sans votre validation. Alerte en cas de panne et 30 jours de corrections.</p><table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:6px"><tr><td style="border:1px solid #c9b8a8;padding:8px 14px;width:100%"><p style="margin:0;line-height:1.15"><span style="font-size:10pt;font-weight:bold;color:#8a5530">Bon pour accord</span><br><span style="font-size:9pt;color:#6b5d54">Date, nom et signature, précédés de « Lu et approuvé, bon pour accord ». Conditions générales de prestation jointes.</span><br><br></p></td></tr></table><p style="font-size:8pt;color:#6b5d54;text-align:center;margin-top:2px">fischer. automate, devis n° '
    || public.esc_html(num)
    || '</p></div></body></html>';

  objet := case when test then '[TEST] ' else '' end || 'Votre devis fischer. automate – ' || coalesce(nullif(trim(p.entreprise), ''), p.nom)
    || ' (n° ' || num || ')';

  html := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#33261f;max-width:600px">'
    || case when test then '<p style="background:#fff4d6;padding:8px 12px;border-radius:8px"><strong>Test interne</strong> : devis fictif, sans valeur commerciale.</p>' else '' end
    || '<img src="https://timeofischerpro-ops.github.io/site-offre-ia/img/mail-bandeau.jpg" width="600" alt="fischer. automate" style="width:100%;max-width:600px;height:auto;display:block;border-radius:14px"><div style="padding:8px 6px"><p>Bonjour '
    || public.esc_html(p.nom)
    || ',</p><p>Merci pour notre échange. Vous trouverez en pièces jointes le devis n° '
    || public.esc_html(num)
    || ' et les conditions générales de prestation, au format PDF.</p><p style="background:#f6f0e9;padding:14px 16px;border-radius:12px"><strong>Pour accepter</strong>, renvoyez-moi le devis daté et signé, avec la mention « Lu et approuvé, bon pour accord ». Je vous envoie alors les coordonnées pour le virement, puis l''invitation à votre espace client.</p><p>Une question ? Répondez simplement à ce mail.</p><p>Bien cordialement,<br>Timéo Fischer<br><strong>fischer. automate</strong></p></div></div>';

  return json_build_object('ok', true, 'to', p.email, 'objet', objet, 'html', html, 'html_devis', doc,
    'nom_pdf_devis', 'Devis ' || num || '.pdf', 'nom_pdf_cgv', 'conditions-generales-de-prestation.pdf');
end $$;

-- Appelé par Make une fois le mail parti.
create or replace function public.noter_devis_prospect_envoye(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare v_nom text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  update public.prospects
     set statut = 'devis_envoye', devis_envoye_le = now()
   where id = p_prospect and devis_valide_le is not null and devis_envoye_le is null
   returning coalesce(nullif(trim(entreprise), ''), nom) into v_nom;
  if not found then
    return json_build_object('ok', false, 'erreur', 'Devis déjà noté comme envoyé ou non validé.');
  end if;
  perform public.journaliser('Devis prospect', null, 'Devis envoyé à ' || v_nom);
  return json_build_object('ok', true);
end $$;

-- Suite du prospect : accepté (virement attendu, puis invitation) ou perdu.
create or replace function public.admin_statut_prospect(p_prospect uuid, p_statut text)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.est_admin() and coalesce(auth.role(), '') <> 'service_role' then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  if p_statut not in ('accepte', 'perdu', 'devis_envoye') then
    return json_build_object('ok', false, 'erreur', 'Statut non autorisé.');
  end if;
  update public.prospects set statut = p_statut where id = p_prospect;
  if not found then
    return json_build_object('ok', false, 'erreur', 'Prospect introuvable.');
  end if;
  perform public.journaliser('Devis prospect', null, 'Prospect passé en ' || p_statut);
  return json_build_object('ok', true);
end $$;

-- Montant en français : 1 234,50 €.
create or replace function public.montant_fr(n numeric)
returns text
language sql
immutable
set search_path = public
as $$
  select replace(replace(replace(to_char(coalesce(n, 0), 'FM999,999,990.00'), ',', ' '), '.', ','), ',00', '') || ' €'
$$;

revoke execute on function public.preparer_devis_prospect(uuid, boolean, int) from public, anon;
revoke execute on function public.valider_devis_prospect(uuid) from public, anon;
revoke execute on function public.admin_compte_rendu_prospect(uuid, text) from public, anon;
revoke execute on function public.admin_statut_prospect(uuid, text) from public, anon;
revoke execute on function public.devis_prospect_mail(uuid) from public, anon, authenticated;
revoke execute on function public.noter_devis_prospect_envoye(uuid) from public, anon, authenticated;
grant execute on function public.preparer_devis_prospect(uuid, boolean, int) to authenticated, service_role;
grant execute on function public.valider_devis_prospect(uuid) to authenticated, service_role;
grant execute on function public.admin_compte_rendu_prospect(uuid, text) to authenticated, service_role;
grant execute on function public.admin_statut_prospect(uuid, text) to authenticated, service_role;
grant execute on function public.devis_prospect_mail(uuid) to service_role;
grant execute on function public.noter_devis_prospect_envoye(uuid) to service_role;

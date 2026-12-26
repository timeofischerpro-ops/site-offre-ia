-- Correctifs de la vérification de la nuit du 22 au 23/12/2026.
-- Testés sur une copie locale de la base avant application (accord de Fischer du 22/12/2026).
-- Migrations verification_nuit_correctifs et surveillance_demandes_bloquees, appliquées le 22/12/2026 à 23 h 54 UTC.
-- Ces définitions remplacent celles des autres fichiers de ce dossier : lancer ce fichier après eux.
begin;

-- Quantité à 3 décimales (2,125 m³) : lue 2125, facture multipliée par 1 000.
CREATE OR REPLACE FUNCTION public.demander_automatisation(p_type text, p_demande jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client uuid := auth.uid();
  c public.clients%rowtype;
  v_url text; v_cle uuid; v_id uuid; v_statut text; v_ref text; v jsonb;
  v_nom text := left(trim(coalesce(p_demande->>'nom', '')), 120);
  v_mail text := lower(trim(coalesce(p_demande->>'email', '')));
  v_tva numeric; v_franchise boolean; v_total numeric := 0; v_siren text; v_date date;
  v_lignes jsonb := '[]'::jsonb; l jsonb; i int := 0; v_txt text; v_qte numeric; v_pu numeric;
  v_debut timestamptz; v_duree int;
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  select webhook_url into v_url from public.formulaires where client_id = v_client and type = p_type;
  if v_url is null then return public.demande_refusee(null, 'Cette fonction n''est pas encore en service pour votre entreprise.'); end if;
  begin
    v_cle := (p_demande->>'cle')::uuid;
  exception when others then v_cle := null;
  end;
  if v_cle is null then return public.demande_refusee(null, 'Demande incomplète. Rechargez la page et recommencez.'); end if;

  perform pg_advisory_xact_lock(hashtext('demande:' || v_client::text));
  select id, statut, reference into v_id, v_statut, v_ref from public.demandes
   where client_id = v_client and cle = v_cle and type = p_type for update;
  if v_id is not null and v_statut <> 'erreur' then return json_build_object('ok', true, 'id', v_id); end if;

  if p_type in ('facture', 'rendez_vous', 'dossier') and v_nom = '' then
    return public.demande_refusee('nom', 'Indiquez le nom de votre client.');
  end if;
  if (v_mail <> '' or p_type = 'facture') and public.email_ok(v_mail) is distinct from v_mail then
    return public.demande_refusee('email', 'L''adresse email de votre client n''est pas valable.');
  end if;

  if p_type = 'facture' then
    if trim(coalesce(p_demande->>'adresse', '')) = '' then
      return public.demande_refusee('adresse', 'Indiquez l''adresse de votre client : elle est obligatoire sur une facture.');
    end if;
    v_siren := regexp_replace(coalesce(p_demande->>'siren', ''), '\s', '', 'g');
    if v_siren <> '' and v_siren !~ '^\d{9}(\d{5})?$' then
      return public.demande_refusee('siren', 'Le SIREN contient 9 chiffres (14 pour un SIRET).');
    end if;
    begin
      v_date := (p_demande->>'fin_travaux')::date;
    exception when others then v_date := null;
    end;
    if v_date is null or v_date < date '2000-01-01' or v_date > public.aujourdhui() + 366 then
      return public.demande_refusee('fin_travaux', 'Indiquez la date de fin des travaux.');
    end if;
    if jsonb_typeof(p_demande->'lignes') is distinct from 'array' or jsonb_array_length(p_demande->'lignes') = 0 then
      return public.demande_refusee('designation', 'Ajoutez au moins une ligne.');
    end if;
    if jsonb_array_length(p_demande->'lignes') > 20 then
      return public.demande_refusee(null, 'Une facture peut contenir 20 lignes au plus.');
    end if;
    for l in select * from jsonb_array_elements(p_demande->'lignes') loop
      i := i + 1;
      v_txt := trim(coalesce(l->>'designation', ''));
      -- La page envoie un point décimal : « 2.125 » n'est jamais 2 125.
      v_qte := case when l->>'quantite' ~ '^\d{1,6}\.\d{1,3}$' then (l->>'quantite')::numeric else public.nombre_depuis_texte(l->>'quantite') end;
      v_pu := round(public.nombre_depuis_texte(l->>'prix'), 2);
      if v_txt = '' or length(v_txt) > 1000 then return public.demande_refusee('designation', 'Ligne ' || i || ' : décrivez le travail fait.'); end if;
      if v_qte is null or v_qte <= 0 then return public.demande_refusee('quantite', 'Ligne ' || i || ' : indiquez la quantité.'); end if;
      if v_pu is null or v_pu <= 0 then return public.demande_refusee('prix', 'Ligne ' || i || ' : indiquez votre prix hors taxes.'); end if;
      v_total := v_total + round(v_qte * v_pu, 2);
      v_lignes := v_lignes || jsonb_build_object('designation', v_txt, 'quantite', v_qte, 'prix', v_pu, 'total', round(v_qte * v_pu, 2));
    end loop;
    if v_total <= 0 or v_total >= 10000000 then return public.demande_refusee('prix', 'Vérifiez vos quantités et vos prix.'); end if;
    v_tva := public.nombre_depuis_texte(p_demande->>'taux_tva');
    if v_tva is null or v_tva not in (0, 5.5, 10, 20) then return public.demande_refusee('taux_tva', 'Choisissez le taux de TVA.'); end if;
    v_franchise := coalesce(c.mention_tva, '') ~* '(non applicable|293)';
    if v_franchise and v_tva <> 0 then
      return public.demande_refusee('taux_tva', 'Votre entreprise est enregistrée sans TVA : la facture ne peut pas en compter.');
    end if;
    if not v_franchise and v_tva = 0 then return public.demande_refusee('taux_tva', 'Votre entreprise facture la TVA : choisissez un taux.'); end if;
    v := jsonb_build_object('nom', v_nom, 'email', v_mail, 'adresse', left(trim(p_demande->>'adresse'), 300),
      'pro', coalesce(p_demande->>'pro', '') = 'oui', 'siren', nullif(v_siren, ''), 'fin_travaux', v_date,
      'lignes', v_lignes, 'montant_ht', v_total, 'taux_tva', v_tva);

  elsif p_type = 'signature' then
    select statut into v_txt from public.devis
     where client_id = v_client and numero = p_demande->>'numero' and not archive;
    if v_txt is null then return public.demande_refusee('numero', 'Choisissez le devis signé.'); end if;
    if v_txt = 'signe' and v_ref is distinct from p_demande->>'numero' then
      return public.demande_refusee('numero', 'Ce devis est déjà noté comme signé.');
    end if;
    v := jsonb_build_object('numero', p_demande->>'numero');

  elsif p_type = 'rendez_vous' then
    v_txt := trim(coalesce(p_demande->>'jour', '')) || ' ' || trim(coalesce(p_demande->>'heure', ''));
    if v_txt !~ '^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$' then return public.demande_refusee('jour', 'Indiquez le jour et l''heure.'); end if;
    v_debut := public.horodatage_depuis_texte(v_txt);
    if v_debut is null then return public.demande_refusee('jour', 'Indiquez le jour et l''heure.'); end if;
    if v_debut < now() then return public.demande_refusee('jour', 'Cette date est déjà passée.'); end if;
    v_duree := round(public.nombre_depuis_texte(p_demande->>'duree'));
    if v_duree is null or v_duree not between 5 and 600 then return public.demande_refusee('duree', 'Choisissez la durée.'); end if;
    if exists (select 1 from public.rendez_vous where client_id = v_client and debut = v_debut and lower(nom) = lower(v_nom)) then
      return public.demande_refusee('jour', 'Ce rendez-vous est déjà enregistré.');
    end if;
    v := jsonb_build_object('nom', v_nom, 'email', v_mail, 'debut', v_txt, 'duree', v_duree,
      'lieu', left(trim(coalesce(p_demande->>'lieu', '')), 200), 'objet', left(trim(coalesce(p_demande->>'objet', '')), 200));

  elsif p_type = 'dossier' then
    -- Un devis signé a déjà ouvert « Dossier <nom> » : on le complète au lieu d'en ouvrir un second.
    select nom, drive_url into v_ref, v_txt from public.dossiers_clients
     where client_id = v_client and not archive and lower(nom) in (lower(v_nom), lower('Dossier ' || v_nom))
     order by (lower(nom) = lower(v_nom)) desc limit 1;
    if v_txt is not null then return public.demande_refusee('nom', 'Un dossier existe déjà à ce nom.'); end if;
    v := jsonb_build_object('nom', coalesce(v_ref, v_nom), 'email', v_mail,
      'pieces', left(trim(coalesce(p_demande->>'pieces', '')), 1000), 'etape', left(trim(coalesce(p_demande->>'etape', '')), 200));

  elsif p_type = 'compte_rendu' then
    v_txt := trim(coalesce(p_demande->>'notes', ''));
    if v_nom = '' then return public.demande_refusee('nom', 'Indiquez le client ou le chantier.'); end if;
    if length(v_txt) < 40 then return public.demande_refusee('notes', 'Vos notes sont trop courtes pour en faire un compte rendu.'); end if;
    if length(v_txt) > 8000 then return public.demande_refusee('notes', 'Vos notes sont trop longues (8 000 caractères au plus).'); end if;
    v := jsonb_build_object('nom', v_nom, 'email', v_mail, 'notes', v_txt);
  end if;

  if v_id is null then
    if (select count(*) from public.demandes where client_id = v_client and cree_le > now() - interval '1 day') >= 100 then
      return public.demande_refusee(null, 'Limite de 100 demandes par jour atteinte. Réessayez demain ou contactez-nous.');
    end if;
    insert into public.demandes (client_id, type, cle, donnees) values (v_client, p_type, v_cle, v) returning id into v_id;
  else
    update public.demandes set donnees = v, statut = 'recue', message = null where id = v_id;
  end if;

  perform net.http_post(url := v_url, body := jsonb_build_object('demande', v_id),
    headers := '{"Content-Type":"application/json"}'::jsonb);
  return json_build_object('ok', true, 'id', v_id);
end $function$;

-- Adresse avec apostrophe (o'brien@…) : elle était coupée en brien@…
CREATE OR REPLACE FUNCTION public.email_ok(t text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select lower(rtrim(m[1], '.'))
  from regexp_matches(coalesce(t,''), '(?:^|[\s<>(),;:"''\[\]])([A-Za-z0-9._%+-][A-Za-z0-9._%+''-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?=$|[\s<>(),;:"''\[\].])', 'g') as m
  limit 1
$function$;

-- Deux fournisseurs avec le même numéro de facture : la seconde effaçait la première.
CREATE OR REPLACE FUNCTION public.enregistrer_facture_fournisseur(p_client uuid, p_fournisseur text, p_numero text, p_montant_ttc numeric, p_date date, p_designation text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_four text := coalesce(nullif(p_fournisseur,''),'Fournisseur inconnu'); v_autre factures%rowtype; a text; b text;
begin
  select * into v_autre from factures where client_id = p_client and type = 'fournisseur' and numero = p_numero;
  if found then
    a := public.nom_normalise(v_autre.tiers); b := public.nom_normalise(v_four);
    -- Autre fournisseur ET autre montant : c'est une autre facture, gardée sous « numéro (fournisseur) ».
    if a <> b and strpos(a, b) = 0 and strpos(b, a) = 0 and v_autre.montant_ttc is distinct from p_montant_ttc then
      p_numero := left(p_numero, 60) || ' (' || left(v_four, 40) || ')';
    end if;
  end if;
  insert into factures (client_id, type, numero, tiers, designation, montant_ttc, statut, date_emission)
  values (p_client, 'fournisseur', coalesce(nullif(p_numero,''), 'SANS-N-' || to_char(now(),'YYYYMMDDHH24MISS')), coalesce(nullif(p_fournisseur,''),'Fournisseur inconnu'),
          p_designation, p_montant_ttc, 'en_attente', coalesce(p_date, public.aujourdhui()))
  on conflict (client_id, type, numero) do update set tiers = excluded.tiers, montant_ttc = excluded.montant_ttc, designation = excluded.designation;
  insert into activite (client_id, texte) values (p_client, 'Facture fournisseur saisie : ' || coalesce(nullif(p_fournisseur,''),'fournisseur inconnu') || ' (' || coalesce(nullif(p_numero,''),'sans numéro') || ')');
end $function$;

-- Factures fournisseurs échues : comptées à vie comme « à payer », car rien ne permet de les noter payées.
CREATE OR REPLACE FUNCTION public.tresorerie_30j(p_client uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare
  v_jour date := public.aujourdhui(); v_fin date := public.aujourdhui() + 30;
  c clients%rowtype;
  v_entrees numeric := 0; v_sorties numeric := 0; v_impayes numeric := 0; n_impayes int := 0;
  l_grosses text; corps text; v_ecart numeric;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;
  select coalesce(sum(montant_ttc), 0) into v_entrees from factures
   where client_id = p_client and type = 'client' and statut = 'en_attente' and coalesce(archive, false) = false
     and montant_ttc > 0 and date_emission + coalesce(c.delai_paiement_jours, 30) <= v_fin;
  select coalesce(sum(montant_ttc), 0), count(*) into v_impayes, n_impayes from factures
   where client_id = p_client and type = 'client' and statut = 'retard' and coalesce(archive, false) = false and montant_ttc > 0;
  with sorties as (
    select coalesce(nullif(trim(tiers), ''), 'Fournisseur') as libelle, montant_ttc as montant,
           greatest(date_emission + c.delai_fournisseurs_jours, v_jour) as quand
      from factures
     where client_id = p_client and type = 'fournisseur' and statut in ('en_attente', 'retard')
       and coalesce(archive, false) = false and montant_ttc > 0
       -- Une échéance passée est supposée payée.
       and date_emission + c.delai_fournisseurs_jours between v_jour and v_fin
    union all
    select cr.libelle, cr.montant, d::date
      from charges_recurrentes cr,
           generate_series(cr.prochaine::timestamp, v_fin::timestamp, make_interval(months => cr.periodicite_mois)) d
     where cr.client_id = p_client and cr.actif and d::date >= v_jour
  )
  select coalesce(sum(montant), 0),
         coalesce((select string_agg('<li style="margin:3px 0">' || to_char(g.quand, 'DD/MM') || ' – ' || public.h(g.libelle) || ' : ' || public.eur(g.montant) || '</li>', '' order by g.quand)
                     from (select * from sorties order by montant desc limit 3) g), '')
    into v_sorties, l_grosses
    from sorties;

  v_ecart := v_entrees - v_sorties;
  if v_entrees = 0 and v_sorties = 0 and v_impayes = 0 then
    return json_build_object('a_afficher', false, 'entrees', 0, 'sorties', 0, 'impayes', 0, 'ecart', 0, 'html', '');
  end if;

  corps := '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Trésorerie des 30 prochains jours</h2>'
    || '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">'
    || '<tr><td style="padding:4px 0">Encaissements attendus</td><td style="padding:4px 0;text-align:right;font-weight:700">' || public.eur(v_entrees) || '</td></tr>'
    || '<tr><td style="padding:4px 0">Sorties prévues</td><td style="padding:4px 0;text-align:right;font-weight:700">' || public.eur(v_sorties) || '</td></tr>'
    || '<tr><td style="padding:4px 0;border-top:1px solid #e3e8ee">Écart sur 30 jours</td><td style="padding:4px 0;border-top:1px solid #e3e8ee;text-align:right;font-weight:700;color:'
    || case when v_ecart < 0 then '#b42318' else '#047857' end || '">' || case when v_ecart < 0 then '− ' || public.eur(-v_ecart) else public.eur(v_ecart) end || '</td></tr>'
    || case when n_impayes > 0 then '<tr><td style="padding:4px 0;color:#b45309">Impayés en retard (non comptés)</td><td style="padding:4px 0;text-align:right;color:#b45309">' || public.eur(v_impayes) || '</td></tr>' else '' end
    || '</table>'
    || case when l_grosses <> '' then '<p style="margin:10px 0 2px;font-size:13px;color:#52606d">Plus grosses sorties :</p><ul style="margin:0;padding-left:20px">' || l_grosses || '</ul>' else '' end
    || case when v_ecart < 0 then '<p style="margin:10px 0 0;color:#b42318">Les sorties prévues dépassent les encaissements attendus. Vérifiez votre solde bancaire'
         || case when n_impayes > 0 then ' et pensez aux impayés à relancer' else '' end || '.</p>' else '' end
    || '<p style="margin:8px 0 0;font-size:12px;color:#7a8794">Calcul à partir de vos factures et de vos charges fixes connues, hors solde du compte bancaire.</p>';

  return json_build_object('a_afficher', true, 'entrees', v_entrees, 'sorties', v_sorties, 'impayes', v_impayes, 'ecart', v_ecart, 'html', corps);
end $function$;

-- Numéro écrit +33 (0)6… : refusé.
CREATE OR REPLACE FUNCTION public.tel_fr(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select case
    when d ~ '^33[1-9][0-9]{8}$' then '0' || substr(d, 3)
    when d ~ '^330[1-9][0-9]{8}$' then substr(d, 3)
    when d ~ '^0[1-9][0-9]{8}$'  then d
    else null end
  from (select regexp_replace(regexp_replace(coalesce(p,''), '^\s*00', ''), '[^0-9]', '', 'g') as d) s
$function$;

-- Alertes : un nombre dans un identifiant ou un quota Gmail donnait « connexion expirée ».
CREATE OR REPLACE FUNCTION public.erreur_en_clair(p_detail text)
 RETURNS json
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
  select case
    when p_detail ~* '(rate.?limit|quota.?exceeded|too many)' then
      json_build_object('cause','Une limite d''utilisation a été atteinte momentanément.','action','Patienter quelques minutes : si le message revient, le signaler.')
    when p_detail ~* 'max_tokens' then
      json_build_object('cause','Une information reçue avait un format inattendu.','action','Recommencer : si le message revient, le signaler.')
    when p_detail ~* '(credit|billing|insufficient|balance|payment)' then
      json_build_object('cause','Le crédit du service d''intelligence artificielle est épuisé.','action','Recharger le crédit du service, puis relancer le traitement concerné.')
    when p_detail ~* '(\m(401|403)\M|unauthori[sz]ed|invalid_grant|invalid.?token|token|refresh|permission|forbidden|authoriz|connection.*(invalid|expired|revoked))' then
      json_build_object('cause','La connexion à votre compte (Gmail, Agenda ou Drive) a expiré ou a été refusée.','action','Nous répondre : nous vous enverrons un lien pour autoriser de nouveau ce compte.')
    when p_detail ~* '(\m429\M|rate.?limit|quota|too many|limit)' then
      json_build_object('cause','Une limite d''utilisation a été atteinte momentanément.','action','Patienter quelques minutes : si le message revient, le signaler.')
    when p_detail ~* '(\m404\M|not found|introuvable|does not exist)' then
      json_build_object('cause','Un élément à traiter est introuvable (supprimé ou déplacé).','action','Vérifier que l''élément concerné existe encore, puis recommencer.')
    when p_detail ~* '(\m(400|422)\M|validation failed|invalid|bad request|not a valid|malformed|unprocessable)' then
      json_build_object('cause','Une information reçue avait un format inattendu.','action','Vérifier les informations saisies (adresse email, date, montant) puis recommencer.')
    when p_detail ~* '(timeout|timed out|unavailable|overloaded|econn|\m50[0-9]\M|bad gateway|service)' then
      json_build_object('cause','Un des services utilisés était momentanément indisponible.','action','Rien à faire dans l''immédiat : recommencer plus tard si l''élément n''a pas été traité.')
    else
      json_build_object('cause','Une erreur inattendue s''est produite.','action','Nous avons été prévenus. Si cela se reproduit, contactez-nous.')
  end
$function$;

-- Numéro très long saisi à la main : bloquait toute nouvelle pièce.
CREATE OR REPLACE FUNCTION public.creer_facture_brouillon(p_client uuid, p_destinataire text, p_email text, p_designation text, p_montant_ht numeric DEFAULT NULL::numeric, p_taux_tva numeric DEFAULT 20, p_numero text DEFAULT NULL::text, p_adresse_dest text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype; v_jour date := public.aujourdhui(); v_num text; v_tva numeric := coalesce(p_taux_tva, 20);
  v_ttc numeric; v_ech date; v_objet text; v_html text; v_totaux text; v_doc text;
begin
  perform pg_advisory_xact_lock(hashtext('facture:' || p_client::text));
  select * into c from clients where id = p_client;
  v_ech := v_jour + coalesce(c.delai_paiement_jours, 30);
  v_num := coalesce(nullif(p_numero,''), 'F-' || to_char(v_jour,'YYYY') || '-' ||
           public.lpad_num((coalesce((select max(substring(numero from '^F-\d{4}-(\d{1,6})$')::int) from factures where client_id = p_client and type = 'client' and numero ~ ('^F-' || to_char(v_jour,'YYYY') || '-\d{1,6}$')), 0) + 1)::text));
  v_ttc := case when p_montant_ht is null then null else round(p_montant_ht * (1 + v_tva/100), 2) end;
  v_objet := 'Facture n° ' || v_num || ' – ' || c.nom_entreprise;

  insert into factures (client_id, type, numero, tiers, email_tiers, designation, montant_ht, taux_tva, montant_ttc, statut, date_emission)
  values (p_client, 'client', v_num, p_destinataire, nullif(p_email,''), p_designation, p_montant_ht, v_tva, coalesce(v_ttc, 0), 'brouillon', v_jour)
  on conflict (client_id, type, numero) do update
    set tiers = excluded.tiers, email_tiers = excluded.email_tiers, designation = excluded.designation,
        montant_ht = excluded.montant_ht, taux_tva = excluded.taux_tva, montant_ttc = coalesce(excluded.montant_ttc, 0);
  insert into activite (client_id, texte) values (p_client, 'Brouillon de facture préparé : ' || v_num || case when coalesce(trim(p_destinataire),'') <> '' then ' (' || p_destinataire || ')' else '' end);

  v_totaux := case when p_montant_ht is null then '' else
      '<tr><td style="padding:6px 10px;text-align:right;color:#5d6779">Total HT</td><td style="padding:6px 10px;text-align:right;white-space:nowrap">' || public.eur(p_montant_ht) || '</td></tr>'
   || case when v_tva > 0 then '<tr><td style="padding:6px 10px;text-align:right;color:#5d6779">TVA ' || public.taux_fr(v_tva) || ' %</td><td style="padding:6px 10px;text-align:right;white-space:nowrap">' || public.eur(v_ttc - p_montant_ht) || '</td></tr>' else '' end
   || '<tr><td style="padding:12px 10px;text-align:right;font-weight:700;color:#0b1220">Total à payer TTC</td><td style="padding:12px 10px;text-align:right;font-weight:700;white-space:nowrap;color:#0b1220">' || public.eur(v_ttc) || '</td></tr>' end;

  v_doc := '<div style="border:1px solid #cbd2dc;border-radius:10px;overflow:hidden;background:#ffffff">'
   || '<table role="presentation" width="100%" style="border-collapse:collapse;background:#f4f6f9"><tr>'
   ||   '<td style="padding:22px 24px;vertical-align:top"><div style="font-size:17px;font-weight:700;color:#0b1220">' || public.h(c.nom_entreprise) || '</div>'
   ||     '<div style="font-size:12px;color:#5d6779;line-height:1.5">' || public.h_br(c.adresse) || case when c.siren is not null then '<br>SIREN ' || public.h(c.siren) else '' end || '</div></td>'
   ||   '<td style="padding:22px 24px;vertical-align:top;text-align:right"><div style="font-size:11px;letter-spacing:.1em;color:#5d6779">FACTURE</div>'
   ||     '<div style="font-size:18px;font-weight:700;color:#0b1220">n° ' || public.h(v_num) || '</div>'
   ||     '<div style="font-size:12px;color:#5d6779">Date : ' || public.date_fr(v_jour) || '<br>Échéance : ' || public.date_fr(v_ech) || '</div></td>'
   || '</tr></table>'
   || '<div style="padding:18px 24px 16px">'
   ||   '<div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#5d6779;margin-bottom:4px">Facturé à</div>'
   ||   '<div style="font-weight:700;color:#0b1220">' || public.h(p_destinataire) || '</div>'
   ||   case when coalesce(p_adresse_dest,'') <> '' then '<div style="font-size:12px;color:#5d6779">' || public.h_br(p_adresse_dest) || '</div>' else '' end
   ||   '<table role="presentation" width="100%" style="border-collapse:collapse;margin-top:16px;font-size:14px">'
   ||     '<tr><td style="padding:7px 0;border-bottom:1px solid #cbd2dc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5d6779">Désignation</td>'
   ||         '<td style="padding:7px 0;border-bottom:1px solid #cbd2dc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5d6779;text-align:right">Montant HT</td></tr>'
   ||     '<tr><td style="padding:12px 10px 12px 0;border-bottom:1px solid #e3e7ee">' || public.h_br(p_designation) || '</td>'
   ||         '<td style="padding:12px 0;border-bottom:1px solid #e3e7ee;text-align:right;white-space:nowrap">' || case when p_montant_ht is null then '<span style="color:#b45309">À compléter</span>' else public.eur(p_montant_ht) end || '</td></tr>'
   ||     v_totaux
   ||   '</table>'
   ||   case when v_tva = 0 and coalesce(c.mention_tva,'') <> '' then '<div style="font-size:12px;color:#5d6779;margin-top:10px">' || public.h(c.mention_tva) || '</div>' else '' end
   ||   case when coalesce(c.iban,'') <> '' then '<div style="font-size:13px;margin-top:14px">Règlement par virement : <strong>' || public.h(c.iban) || '</strong></div>' else '' end
   ||   '<div style="font-size:11px;color:#5d6779;margin-top:14px;border-top:1px solid #e3e7ee;padding-top:10px;line-height:1.5">'
   ||     'Paiement à ' || coalesce(c.delai_paiement_jours,30) || ' jours. En cas de retard de paiement, une pénalité de retard égale à trois fois le taux d''intérêt légal sera appliquée, ainsi qu''une indemnité forfaitaire de 40 € pour frais de recouvrement (articles L441-10 et D441-5 du Code de commerce). Pas d''escompte pour paiement anticipé.</div>'
   || '</div></div>';

  v_html := public.mail_client(p_client,
      public.salut(p_destinataire) || ',<br><br>Veuillez trouver ci-dessous la facture n° ' || public.h(v_num) || ', payable avant le ' || public.date_fr(v_ech) || '.<br><br>'
   || v_doc);

  return json_build_object('numero', v_num, 'objet', v_objet, 'html', v_html, 'email', p_email);
end
$function$;

-- Numéro très long saisi à la main : bloquait toute nouvelle pièce.
CREATE OR REPLACE FUNCTION public.creer_devis_brouillon(p_client uuid, p_destinataire text, p_email text, p_designation text, p_montant_ht numeric DEFAULT NULL::numeric, p_taux_tva numeric DEFAULT 20, p_intro text DEFAULT NULL::text, p_validite_jours integer DEFAULT 30, p_numero text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype;
  v_num text; v_ttc numeric; v_tva numeric; v_jour date := public.aujourdhui();
  v_valide date := public.aujourdhui() + coalesce(p_validite_jours, 30);
  v_objet text; v_html text; v_lignes text; v_totaux text; v_doc text;
begin
  perform pg_advisory_xact_lock(hashtext('devis:' || p_client::text));
  select * into c from clients where id = p_client;
  v_num := coalesce(nullif(p_numero,''), 'D-' || to_char(v_jour,'YYYY') || '-' ||
           public.lpad_num((coalesce((select max(substring(numero from '^D-\d{4}-(\d{1,6})$')::int) from devis where client_id = p_client and numero ~ ('^D-' || to_char(v_jour,'YYYY') || '-\d{1,6}$')), 0) + 1)::text));
  v_tva := coalesce(p_taux_tva, 20);
  v_ttc := case when p_montant_ht is null then null else round(p_montant_ht * (1 + v_tva/100), 2) end;
  v_objet := 'Devis n° ' || v_num || ' – ' || c.nom_entreprise;

  insert into devis (client_id, numero, destinataire, email_destinataire, montant_ttc, montant_ht, taux_tva, designation,
                     statut, date_envoi, valide_jusqu_au, objet)
  values (p_client, v_num, p_destinataire, nullif(p_email,''), v_ttc, p_montant_ht, v_tva, p_designation,
          'brouillon', v_jour, v_valide, v_objet)
  on conflict (client_id, numero) do update
    set destinataire = excluded.destinataire, email_destinataire = excluded.email_destinataire,
        montant_ttc = excluded.montant_ttc, montant_ht = excluded.montant_ht, taux_tva = excluded.taux_tva,
        designation = excluded.designation, valide_jusqu_au = excluded.valide_jusqu_au, objet = excluded.objet;

  v_lignes := '<tr><td style="padding:12px 10px 12px 0;border-bottom:1px solid #e3e7ee">' || public.h_br(p_designation) || '</td>'
           || '<td style="padding:12px 0;border-bottom:1px solid #e3e7ee;text-align:right;white-space:nowrap">'
           || case when p_montant_ht is null then '<span style="color:#b45309">À compléter</span>' else public.eur(p_montant_ht) end || '</td></tr>';
  v_totaux := case when p_montant_ht is null then '' else
      '<tr><td style="padding:6px 10px;text-align:right;color:#5d6779">Total HT</td><td style="padding:6px 10px;text-align:right;white-space:nowrap">' || public.eur(p_montant_ht) || '</td></tr>'
   || case when v_tva > 0 then '<tr><td style="padding:6px 10px;text-align:right;color:#5d6779">TVA ' || public.taux_fr(v_tva) || ' %</td><td style="padding:6px 10px;text-align:right;white-space:nowrap">' || public.eur(v_ttc - p_montant_ht) || '</td></tr>' else '' end
   || '<tr><td style="padding:12px 10px;text-align:right;font-weight:700;color:#0b1220">Total TTC</td><td style="padding:12px 10px;text-align:right;font-weight:700;white-space:nowrap;color:#0b1220">' || public.eur(v_ttc) || '</td></tr>' end;

  v_doc := '<div style="border:1px solid #cbd2dc;border-radius:10px;overflow:hidden;background:#ffffff">'
   || '<table role="presentation" width="100%" style="border-collapse:collapse;background:#f4f6f9"><tr>'
   ||   '<td style="padding:22px 24px;vertical-align:top"><div style="font-size:17px;font-weight:700;color:#0b1220">' || public.h(c.nom_entreprise) || '</div>'
   ||     '<div style="font-size:12px;color:#5d6779;line-height:1.5">' || public.h_br(c.adresse) || case when c.siren is not null then '<br>SIREN ' || public.h(c.siren) else '' end || '</div></td>'
   ||   '<td style="padding:22px 24px;vertical-align:top;text-align:right"><div style="font-size:11px;letter-spacing:.1em;color:#5d6779">DEVIS</div>'
   ||     '<div style="font-size:18px;font-weight:700;color:#0b1220">n° ' || public.h(v_num) || '</div>'
   ||     '<div style="font-size:12px;color:#5d6779">Date : ' || public.date_fr(v_jour) || '<br>Valable jusqu''au ' || public.date_fr(v_valide) || '</div></td>'
   || '</tr></table>'
   || '<div style="padding:18px 24px 22px">'
   ||   '<div style="font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#5d6779;margin-bottom:4px">Destinataire</div>'
   ||   '<div style="font-weight:700;color:#0b1220">' || public.h(p_destinataire) || '</div>'
   ||   '<table role="presentation" width="100%" style="border-collapse:collapse;margin-top:16px;font-size:14px">'
   ||     '<tr><td style="padding:7px 0;border-bottom:1px solid #cbd2dc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5d6779">Désignation</td>'
   ||         '<td style="padding:7px 0;border-bottom:1px solid #cbd2dc;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:#5d6779;text-align:right">Montant HT</td></tr>'
   ||     v_lignes || v_totaux
   ||   '</table>'
   ||   case when v_tva = 0 and coalesce(c.mention_tva,'') <> '' then '<div style="font-size:12px;color:#5d6779;margin-top:10px">' || public.h(c.mention_tva) || '</div>' else '' end
   ||   '<div style="font-size:12px;color:#5d6779;margin-top:16px;border-top:1px solid #e3e7ee;padding-top:12px">Pour accepter ce devis, merci de nous le retourner daté et signé, avec la mention « Bon pour accord ».</div>'
   ||   '<div style="margin-top:14px;border:1px solid #cbd2dc;border-radius:8px;height:64px;padding:10px;font-size:12px;color:#5d6779">Bon pour accord, date, nom et signature</div>'
   || '</div></div>';

  v_html := public.mail_client(p_client,
      public.salut(p_destinataire) || ',<br><br>'
   || public.h_br(public.intro_propre(p_intro)) || '<br><br>'
   || v_doc);

  return json_build_object('numero', v_num, 'objet', v_objet, 'html', v_html, 'email', p_email);
end
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée.
CREATE OR REPLACE FUNCTION public.liste_devis_a_relancer(p_client uuid)
 RETURNS TABLE(numero text, email_destinataire text, objet text, html text, rang integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select d.numero, d.email_destinataire,
         case r.rang when 1 then 'Votre devis n° ' || d.numero when 2 then 'Votre devis n° ' || d.numero || ' : un échange ?' else 'Dernier message au sujet du devis n° ' || d.numero end,
         public.mail_client(p_client,
           public.salut(d.destinataire) || ',<br><br>' ||
           case r.rang
             when 1 then 'Nous nous permettons de revenir vers vous au sujet du devis n° ' || public.h(d.numero) ||
                         case when coalesce(d.montant_ttc,0) > 0 then ' d''un montant de ' || public.eur(d.montant_ttc) || ' TTC' else '' end ||
                         '. Avez-vous pu en prendre connaissance ? Nous restons à votre disposition pour toute question.'
             when 2 then 'Nous revenons vers vous concernant le devis n° ' || public.h(d.numero) ||
                         '. Souhaitez-vous que nous en parlions par téléphone, ou que nous l''ajustions à votre besoin ?'
             else 'Nous vous écrivons une dernière fois au sujet du devis n° ' || public.h(d.numero) ||
                  case when d.valide_jusqu_au is not null then ', valable jusqu''au ' || public.date_fr(d.valide_jusqu_au) else '' end ||
                  '. Si votre projet a évolué ou si vous avez fait un autre choix, n''hésitez pas à nous le dire : cela nous aide à organiser notre planning.'
           end),
         r.rang
  from devis d
  cross join lateral (select coalesce(d.nb_relances, 0) + 1 as rang) r
  where d.client_id = p_client and d.statut = 'envoye' and not d.archive and r.rang <= 3 and public.email_ok(d.email_destinataire) is not null
    and public.aujourdhui() >= d.date_envoi + (case r.rang when 1 then 3 when 2 then 7 else 14 end)
    and (d.derniere_relance is null or d.derniere_relance < public.aujourdhui())
  order by d.date_envoi
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée.
CREATE OR REPLACE FUNCTION public.relances_du_jour(p_client uuid, p_ecart integer DEFAULT 4)
 RETURNS TABLE(numero text, email_destinataire text, objet text, html text, rang integer, recherche text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select r.numero, r.email_destinataire, r.objet, r.html, r.rang, r.recherche || x.sauf
  from public.relances_devis_a_controler(p_client, p_ecart) r
  join devis d on d.client_id = p_client and d.numero = r.numero
  cross join (values (' -"Message préparé automatiquement. Le détail est dans votre espace client"')) x(sauf)
  where d.relance_preparee_le is null
  union all
  select d.numero, e.mail, '', '', 0,
         '{(from:' || e.mail || ' after:' || e.ts || ')'
         || case when d.numero not like 'SANS-N-%' and length(d.numero) >= 6 and d.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || d.numero || '" after:' || e.ts || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || (e.ts - 86400) || ')}'
         || ' -"Message préparé automatiquement. Le détail est dans votre espace client"'
  from devis d
  cross join lateral (select public.email_ok(d.email_destinataire) as mail,
    floor(extract(epoch from coalesce(d.envoye_le, (d.date_envoi + 1)::timestamp at time zone 'Europe/Paris')))::bigint as ts) e
  where d.client_id = p_client and d.statut = 'envoye' and not d.archive and d.reponse_le is null and e.mail is not null
    and d.relance_preparee_le between public.aujourdhui() - 30 and public.aujourdhui() - 1
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée. Avoirs exclus. Pénalités citées seulement si la facture en porte.
CREATE OR REPLACE FUNCTION public.liste_impayes_a_relancer(p_client uuid)
 RETURNS TABLE(numero text, email text, objet text, html text, rang integer)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select f.numero, f.email_tiers,
         case r.rang when 1 then 'Rappel : facture n° ' || f.numero when 2 then 'Facture n° ' || f.numero || ' : règlement attendu' else 'Dernier rappel : facture n° ' || f.numero end,
         public.mail_client(p_client,
           public.salut(f.tiers) || ',<br><br>' ||
           case r.rang
             when 1 then 'Sauf erreur de notre part, la facture n° ' || public.h(f.numero) || coalesce(' d''un montant de ' || public.eur_ou_null(f.montant_ttc) || ' TTC', '') ||
                         ' n''a pas encore été réglée. Pouvez-vous vérifier de votre côté ? Si le paiement est parti, merci d''ignorer ce message.'
             when 2 then 'Nous nous permettons de vous relancer au sujet de la facture n° ' || public.h(f.numero) || coalesce(' (' || public.eur_ou_null(f.montant_ttc) || ' TTC)', '') ||
                         ', dont l''échéance est dépassée. Pourriez-vous nous confirmer la date de règlement prévue ?'
             else 'Malgré nos précédents messages, la facture n° ' || public.h(f.numero) || coalesce(' (' || public.eur_ou_null(f.montant_ttc) || ' TTC)', '') ||
                  ' reste impayée. Nous vous remercions de procéder à son règlement dans les meilleurs délais ' ||
                  case when exists (select 1 from public.demandes q where q.client_id = p_client and q.type = 'facture' and q.reference = f.numero and q.donnees->>'pro' = 'true')
                       then ' ; à défaut, les pénalités de retard prévues sur la facture seront applicables.' else '.' end
           end),
         r.rang
  from factures f
  cross join lateral (select coalesce(f.nb_relances,0) + 1 as rang) r
  where f.client_id = p_client and f.type = 'client' and f.statut = 'retard' and not f.archive and f.montant_ttc >= 0 and r.rang <= 3 and public.email_ok(f.email_tiers) is not null
    and (f.derniere_relance is null or f.derniere_relance <= public.aujourdhui() - 7)
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée.
CREATE OR REPLACE FUNCTION public.marquer_factures_en_retard(p_client uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare n integer; v_delai integer;
begin
  select coalesce(delai_paiement_jours, 30) into v_delai from clients where id = p_client;
  update factures set statut = 'retard'
   where client_id = p_client and type = 'client' and statut = 'en_attente' and not archive
     and date_emission + coalesce(v_delai, 30) < public.aujourdhui();
  get diagnostics n = row_count;
  return n;
end $function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée.
CREATE OR REPLACE FUNCTION public.liste_pieces_a_relancer(p_client uuid)
 RETURNS TABLE(nom text, email text, objet text, html text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select d.nom, d.email, 'Documents manquants pour votre dossier',
         public.mail_client(p_client,
           public.salut(d.nom) || ',<br><br>Pour avancer sur votre dossier, il nous manque encore :' ||
           '<div style="background:#f3f5f7;border-radius:8px;padding:6px 16px 12px;margin:10px 0 14px">' || public.liste_html(d.pieces_manquantes) || '</div>' ||
           'Pouvez-vous nous les envoyer en réponse à ce message ? Si vous les avez déjà transmis, ignorez simplement ce rappel.')
  from dossiers_clients d
  where d.client_id = p_client and d.statut <> 'clos' and not d.archive and coalesce(d.pieces_manquantes,'') <> '' and public.email_ok(d.email) is not null
    and (d.derniere_relance_pieces is null or d.derniere_relance_pieces <= public.aujourdhui() - 5)
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée.
CREATE OR REPLACE FUNCTION public.liste_avis_a_demander(p_client uuid)
 RETURNS TABLE(nom text, email text, objet text, html text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select d.nom, d.email, 'Votre avis sur notre intervention – ' || c.nom_entreprise,
    public.mail_client(p_client,
      public.salut(d.nom) || ',<br><br>Merci de nous avoir fait confiance pour votre chantier. Si vous êtes satisfait du résultat, un court avis nous aiderait beaucoup : cela prend moins d''une minute.'
      || '<br><br><a href="' || public.h(c.avis_google_url) || '" style="display:inline-block;background:#334155;color:#ffffff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:8px">Laisser un avis Google</a>'
      || '<br><br>Et si quelque chose ne vous a pas convenu, répondez simplement à ce message : nous préférons le savoir pour le corriger.')
  from dossiers_clients d join clients c on c.id = d.client_id
  where d.client_id = p_client and d.statut = 'clos' and not d.archive and d.avis_demande_le is null and public.email_ok(d.email) is not null
    and coalesce(c.avis_google_url,'') ~* '^https://[^[:space:]<>"]+$'
    and d.date_action <= now() - interval '1 day'
$function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée. Devis dont le client a déjà répondu : plus listés « en attente de réponse ».
CREATE OR REPLACE FUNCTION public.preparer_point_du_matin(p_client uuid, p_rdv text DEFAULT ''::text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype; v_jour date := public.aujourdhui();
  n_devis integer; n_urg integer; n_rdv integer; n_fact integer; n_cand integer; total integer;
  l_devis text; l_urg text; l_rdv text; l_fact text; l_cand text; v_rdv text := coalesce(p_rdv,'');
  tr json; function_corps text;
begin
  select * into c from clients where id = p_client;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(numero) || ' – ' || public.h(destinataire) || coalesce(' (' || public.eur_ou_null(montant_ttc) || ')','') || '</li>', '' order by date_envoi), '')
    into n_devis, l_devis from devis where client_id = p_client and statut = 'envoye' and not archive and reponse_le is null;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(coalesce(expediteur,'?')) || ' : ' || public.h(objet) || '</li>', '' order by recu_le), '')
    into n_urg, l_urg from emails_urgents where client_id = p_client and (not traite or traite_le = v_jour);
  update emails_urgents set traite = true, traite_le = v_jour where client_id = p_client and not traite;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(l) || '</li>', ''), '')
    into n_rdv, l_rdv from unnest(string_to_array(v_rdv, E'\n')) l where trim(l) <> '';
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(numero) || ' – ' || public.h(tiers) || coalesce(' (' || public.eur_ou_null(montant_ttc) || ')','') || '</li>', '' order by date_emission), '')
    into n_fact, l_fact from factures where client_id = p_client and type = 'client' and statut = 'retard' and not archive;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(coalesce(nullif(trim(nom),''), email, '?')) || coalesce(' : ' || nullif(public.h(trim(objet)), ''), '') || '</li>', '' order by recu_le), '')
    into n_cand, l_cand from candidatures where client_id = p_client and (signale_le is null or signale_le = v_jour);
  update candidatures set signale_le = v_jour where client_id = p_client and signale_le is null;
  if 'Facturation en brouillon' = any(coalesce(c.briques, '{}')) then
    tr := public.tresorerie_30j(p_client);
  else
    tr := json_build_object('a_afficher', false, 'html', '');
  end if;
  total := n_devis + n_urg + n_fact;

  insert into point_du_matin (client_id, date_envoi, elements_a_valider) values (p_client, v_jour, total)
  on conflict (client_id, date_envoi) do update set elements_a_valider = excluded.elements_a_valider;
  perform public.enregistrer_passage(p_client, 'Point du matin', 'matin', 0.1, 0, 'actif', null, null);

  function_corps :=
     '<table role="presentation" width="100%" style="border-collapse:collapse;margin-bottom:6px"><tr>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_devis || '</div><div style="font-size:12px;color:#52606d">devis en attente</div></td><td width="8"></td>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_urg || '</div><div style="font-size:12px;color:#52606d">emails urgents</div></td><td width="8"></td>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_rdv || '</div><div style="font-size:12px;color:#52606d">rendez-vous aujourd''hui</div></td>' ||
     '</tr></table>' ||
     case when n_urg > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Emails urgents</h2><ul style="margin:0;padding-left:20px">' || l_urg || '</ul>' else '' end ||
     case when n_rdv > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Rendez-vous du jour</h2><ul style="margin:0;padding-left:20px">' || l_rdv || '</ul>' else '' end ||
     case when n_devis > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Devis en attente de réponse</h2><ul style="margin:0;padding-left:20px">' || l_devis || '</ul>' else '' end ||
     case when n_fact > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#b45309">Factures en retard</h2><ul style="margin:0;padding-left:20px">' || l_fact || '</ul>' else '' end ||
     case when n_cand > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Candidatures reçues</h2><ul style="margin:0;padding-left:20px">' || l_cand || '</ul>'
          || '<p style="margin:4px 0 0;font-size:12px;color:#7a8794">Chaque candidat a reçu un accusé de réception. Aucun entretien n''est proposé sans vous.</p>' else '' end ||
     coalesce(tr->>'html', '') ||
     case when total + n_rdv + n_cand = 0 and coalesce((tr->>'a_afficher')::boolean, false) = false then '<p style="margin:14px 0 0">Rien à traiter ce matin.</p>' else '' end;

  return json_build_object('email', c.email_contact, 'objet', 'Votre point du matin – ' || to_char(v_jour,'DD/MM/YYYY'),
    'html', public.mail_interne('Votre point du matin', function_corps), 'elements', total,
    'devis', n_devis, 'urgents', n_urg, 'rdv', n_rdv, 'retards', n_fact, 'candidatures', n_cand,
    'tresorerie_ecart', (tr->>'ecart')::numeric);
end $function$;

-- Ligne archivée (masquée dans l'espace client) : elle continuait d'être relancée ou comptée. Emails : une seule semaine comptée, pas deux.
CREATE OR REPLACE FUNCTION public.rapport_hebdo(p_client uuid)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype; v_fin date := public.aujourdhui(); v_debut date := public.aujourdhui() - 7;
  v_mails integer; v_h numeric; v_devis_att integer; v_devis_sig integer; v_fact_emises integer; v_fact_ret integer; v_lignes text; v_corps text; v_mois date := date_trunc('month', public.aujourdhui())::date;
begin
  select * into c from clients where id = p_client;
  select coalesce(sum(nombre),0) into v_mails from emails_tries where client_id = p_client and semaine_debut >= date_trunc('week', v_debut)::date and semaine_debut < date_trunc('week', v_fin)::date;
  select coalesce(sum(heures),0) into v_h from heures_bloc where client_id = p_client and mois = v_mois;
  select count(*) into v_devis_att from devis where client_id = p_client and statut = 'envoye' and not archive and reponse_le is null;
  select count(*) into v_devis_sig from devis where client_id = p_client and statut = 'signe';
  select count(*) into v_fact_emises from factures where client_id = p_client and type = 'client' and statut <> 'brouillon' and date_emission >= v_debut;
  select count(*) into v_fact_ret from factures where client_id = p_client and type = 'client' and statut = 'retard' and not archive;
  select coalesce(string_agg('<li style="margin:3px 0">' || public.h(texte) || '</li>', '' order by date_evt desc), '')
    into v_lignes from (select texte, date_evt from activite where client_id = p_client and date_evt >= now() - interval '7 days' order by date_evt desc limit 8) a;

  v_corps :=
    '<p style="margin:0 0 14px">Du ' || public.date_fr(v_debut) || ' au ' || public.date_fr(v_fin) || '.</p>' ||
    '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Emails triés</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700">' || v_mails || '</td></tr>' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Devis en attente de réponse</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700">' || v_devis_att || '</td></tr>' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Devis signés (total)</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700">' || v_devis_sig || '</td></tr>' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Factures émises</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700">' || v_fact_emises || '</td></tr>' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Factures en retard</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;color:' || case when v_fact_ret > 0 then '#b45309' else '#0b1220' end || '">' || v_fact_ret || '</td></tr>' ||
    '<tr><td style="padding:8px 0">Temps gagné ce mois (estimation)</td><td style="padding:8px 0;text-align:right;font-weight:700;color:#0a7d57">' || replace(trim(trailing '.' from trim(trailing '0' from to_char(v_h,'FM990.00'))),'.',',') || ' h</td></tr></table>' ||
    case when v_lignes <> '' then '<h2 style="font-size:14px;margin:20px 0 4px;color:#0b1220">Derniers événements</h2><ul style="margin:0;padding-left:20px">' || v_lignes || '</ul>' else '' end;

  perform public.enregistrer_passage(p_client, 'Rapport hebdomadaire', 'matin', 0.2, 0, 'actif', null, null);
  return json_build_object('email', c.email_contact, 'objet', 'Rapport de la semaine – ' || public.date_fr(v_fin), 'html', public.mail_interne('Votre rapport de la semaine', v_corps));
end $function$;

-- Bilan : les devis restés en brouillon étaient comptés comme envoyés.
CREATE OR REPLACE FUNCTION public.bilan_mensuel_chiffres(p_client uuid, p_mois date DEFAULT NULL::date)
 RETURNS json
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'public'
AS $function$
declare d date := date_trunc('month', coalesce(p_mois, public.aujourdhui() - interval '1 month'))::date;
        f date; r json;
begin
  f := (d + interval '1 month')::date;
  select json_build_object(
    'mois', d,
    'heures', (select coalesce(sum(heures),0) from heures_bloc where client_id = p_client and mois = d),
    'heures_cumul', (select coalesce(sum(heures),0) from heures_bloc where client_id = p_client and mois <= d),
    'emails_tries', (select coalesce(sum(nombre),0) from emails_tries where client_id = p_client and semaine_debut >= d and semaine_debut < f),
    'devis_envoyes', (select count(*) from devis where client_id = p_client and statut <> 'brouillon' and date_envoi >= d and date_envoi < f),
    'devis_relances', (select count(*) from devis where client_id = p_client and derniere_relance >= d and derniere_relance < f),
    'devis_signes', (select count(*) from devis where client_id = p_client and signe_le >= d and signe_le < f),
    'devis_signes_apres_relance', (select count(*) from devis where client_id = p_client and signe_le >= d and signe_le < f and nb_relances > 0),
    'montant_signe_apres_relance', (select coalesce(sum(montant_ttc),0) from devis where client_id = p_client and signe_le >= d and signe_le < f and nb_relances > 0),
    'factures_relancees', (select count(*) from factures where client_id = p_client and type = 'client' and derniere_relance >= d and derniere_relance < f),
    'factures_payees_apres_relance', (select count(*) from factures where client_id = p_client and type = 'client' and payee_le >= d and payee_le < f and nb_relances > 0),
    'montant_recupere', (select coalesce(sum(montant_ttc),0) from factures where client_id = p_client and type = 'client' and payee_le >= d and payee_le < f and nb_relances > 0),
    'impayes_en_cours', (select count(*) from factures where client_id = p_client and type = 'client' and statut = 'retard' and not archive),
    'montant_impaye', (select coalesce(sum(montant_ttc),0) from factures where client_id = p_client and type = 'client' and statut = 'retard' and not archive),
    'appels_manques', (select count(*) from appels_manques where client_id = p_client and appele_le >= d and appele_le < f),
    'demandes_recues', (select count(*) from demandes_appel where client_id = p_client and recue_le >= d and recue_le < f),
    'rappels_entretien', (select count(*) from echeances_entretien where client_id = p_client and rappel_le >= d and rappel_le < f),
    'demandes_urgentes', (select count(*) from demandes_appel where client_id = p_client and recue_le >= d and recue_le < f and priorite = 'urgent')
  ) into r;
  return r;
end $function$;

-- Client sans téléphone : le mail disait « appelez-nous au . »
CREATE OR REPLACE FUNCTION public.preparer_rappels_entretien(p_client uuid)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype; jours int; auj date := public.aujourdhui();
  rappels json; lignes text := ''; nb_brouillons int := 0; nb_appeler int := 0; nb_retard int := 0;
  r record; dest text; corps text; tel text;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('rappels', '[]'::json); end if;
  jours := coalesce(c.rappel_entretien_jours, 30);
  tel := public.tel_affiche(c.telephone);

  select coalesce(json_agg(json_build_object(
           'id', e.id, 'nom', e.nom, 'email', e.email,
           'objet', case e.type when 'contrat' then 'Votre contrat arrive à échéance – ' || c.nom_entreprise
                                else 'Entretien à prévoir – ' || c.nom_entreprise end,
           'html', public.mail_client(p_client,
             public.salut(e.nom) || ',<br><br>' ||
             case e.type
               when 'contrat' then 'Votre ' || case when lower(e.objet) like 'contrat%' then '' else 'contrat ' end || '<b>' || public.h(lower(left(e.objet, 1)) || substr(e.objet, 2)) || '</b> arrive à échéance le <b>' || public.date_fr(e.prochaine) || '</b>.'
                 || '<br><br>Souhaitez-vous le renouveler ? Répondez simplement à ce message et nous nous occupons du reste.'
               else 'L''entretien de votre <b>' || public.h(lower(left(e.objet, 1)) || substr(e.objet, 2)) || '</b> arrive à échéance le <b>' || public.date_fr(e.prochaine) || '</b>.'
                 || '<br><br>Pour convenir d''un rendez-vous, répondez simplement à ce message en nous indiquant vos disponibilités'
                 || coalesce(' ou appelez-nous au ' || nullif(public.h(tel), ''), '') || '.'
                 || '<br><br>Un entretien régulier évite les pannes et prolonge la durée de vie de votre installation.'
             end)
         ) order by e.prochaine), '[]'::json),
         count(*)
    into rappels, nb_brouillons
    from echeances_entretien e
   where e.client_id = p_client and e.actif and e.email is not null
     and e.prochaine between auj and auj + jours
     and e.rappel_pour is distinct from e.prochaine;

  for r in
    select e.*, case when e.prochaine < auj then 'retard'
                     when e.email is null then 'appeler' else 'brouillon' end as quoi
      from echeances_entretien e
     where e.client_id = p_client and e.actif
       and ((e.prochaine between auj and auj + jours and e.rappel_pour is distinct from e.prochaine)
         or (e.prochaine < auj and e.prochaine >= auj - 90 and e.retard_signale_pour is distinct from e.prochaine))
     order by e.prochaine
  loop
    lignes := lignes || '<tr><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || public.h(r.nom) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || public.h(r.objet) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb;white-space:nowrap">' || public.date_fr(r.prochaine) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' ||
         case r.quoi
           when 'brouillon' then 'Brouillon prêt dans Gmail, à relire et envoyer'
           when 'appeler' then 'Pas d''email : à appeler' || coalesce(' au ' || nullif(public.h(public.tel_affiche(r.telephone)), ''), '')
           else 'Échéance dépassée sans entretien noté : à relancer, ou date à noter en colonne H'
         end || '</td></tr>';
    if r.quoi = 'appeler' then nb_appeler := nb_appeler + 1; end if;
    if r.quoi = 'retard' then nb_retard := nb_retard + 1; end if;
  end loop;

  update echeances_entretien set rappel_pour = prochaine, rappel_le = auj
   where client_id = p_client and actif and email is null
     and prochaine between auj and auj + jours and rappel_pour is distinct from prochaine;
  update echeances_entretien set retard_signale_pour = prochaine
   where client_id = p_client and actif and prochaine < auj and prochaine >= auj - 90
     and retard_signale_pour is distinct from prochaine;

  if lignes = '' then
    return json_build_object('rappels', rappels);
  end if;

  dest := coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact));
  corps := 'Bonjour,<br><br>Voici les entretiens et contrats qui arrivent à échéance dans les ' || jours || ' prochains jours'
    || case when nb_retard > 0 then ', ainsi que les échéances dépassées' else '' end || '.'
    || case when nb_brouillons > 0 then ' <b>' || nb_brouillons || ' brouillon' || case when nb_brouillons > 1 then 's' else '' end
         || ' de rappel</b> ' || case when nb_brouillons > 1 then 'vous attendent' else 'vous attend' end
         || ' dans Gmail : rien ne part sans votre validation.' else '' end
    || '<table style="border-collapse:collapse;width:100%;font-size:14px;margin-top:14px">'
    || '<tr><th style="text-align:left;padding:6px 10px;background:#f3f5f7">Client</th><th style="text-align:left;padding:6px 10px;background:#f3f5f7">Objet</th>'
    || '<th style="text-align:left;padding:6px 10px;background:#f3f5f7">Échéance</th><th style="text-align:left;padding:6px 10px;background:#f3f5f7">À faire</th></tr>'
    || lignes || '</table><br>'
    || 'Quand un entretien est fait, notez sa date dans la colonne H de votre feuille « Échéances » : la prochaine échéance se recalcule toute seule.';
  perform public.journaliser('Rappels d''entretien', p_client,
    nb_brouillons || ' brouillon(s), ' || nb_appeler || ' à appeler, ' || nb_retard || ' échéance(s) dépassée(s)');
  return json_build_object(
    'rappels', rappels,
    'alerte', case when dest is null then null else json_build_object(
      'email', dest,
      'objet', 'Entretiens et contrats à venir – ' || c.nom_entreprise,
      'html', public.mail_interne('Entretiens et contrats à venir', corps)) end);
end $function$;

-- Mentions vides : « Tél. », « SIREN » s'affichaient sans rien derrière quand l'information manque.
CREATE OR REPLACE FUNCTION public.document_facture(p_client uuid, p_numero text, d jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c public.clients%rowtype;
  f public.factures%rowtype;
  v_ech date; v_lignes text; v_delai int;
  t constant text := '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse';
  titre constant text := '<span style="font-size:8pt;font-weight:bold;color:#0b1220;letter-spacing:1px">';
  th constant text := '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:9px 12px;color:#0b1220;font-weight:bold;font-size:9pt;';
  td constant text := '<td style="border:0;border-bottom:1px solid #d9e2ec;padding:12px;vertical-align:top;';
begin
  select * into c from public.clients where id = p_client;
  select * into f from public.factures where client_id = p_client and type = 'client' and numero = p_numero;
  v_delai := coalesce(c.delai_paiement_jours, 30);
  v_ech := f.date_emission + v_delai;
  select string_agg('<tr>' || td || '">' || public.h_br(l->>'designation') || '</td>'
      || td || 'text-align:right">' || replace(trim_scale((l->>'quantite')::numeric)::text, '.', ',') || '</td>'
      || td || 'text-align:right;white-space:nowrap">' || public.eur((l->>'prix')::numeric) || '</td>'
      || td || 'text-align:right;white-space:nowrap">' || public.eur((l->>'total')::numeric) || '</td></tr>', '' order by n)
    into v_lignes from jsonb_array_elements(d->'lignes') with ordinality x(l, n);

  return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#0b1220">'
    || t || '"><tr>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px"><span style="font-size:16pt;font-weight:bold;color:#0b1220">' || public.h(c.nom_entreprise) || '</span></td>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px;text-align:right"><span style="font-size:18pt;font-weight:bold;color:#0b1220">FACTURE</span><br><span style="font-size:10pt;color:#0b1220">N° ' || public.h(f.numero) || '</span><br><span style="font-size:9pt;color:#5d6779">Émise le ' || public.date_fr(f.date_emission) || '<br>À payer avant le ' || public.date_fr(v_ech) || '</span></td>'
    || '</tr></table>'
    || t || '"><tr><td bgcolor="#334155" style="background-color:#334155;border:0;font-size:1pt;line-height:1pt;height:2px">&nbsp;</td></tr></table>'
    || t || ';margin-top:10px"><tr>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'ÉMISE PAR</span><br><strong>' || public.h(c.nom_entreprise) || '</strong>'
    ||   coalesce('<br>' || nullif(public.h_br(c.adresse), ''), '') || coalesce('<br>Tél. ' || nullif(public.h(c.telephone), ''), '')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(c.siren), '') || '</span>', '') || '</td>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'FACTURÉE À</span><br><strong>' || public.h(d->>'nom') || '</strong><br>' || public.h_br(d->>'adresse')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(left(d->>'siren', 9)), '') || '</span>', '')
    ||   '<br><span style="color:#5d6779">Travaux terminés le ' || public.date_fr((d->>'fin_travaux')::date) || '</span></td>'
    || '</tr></table>'
    || t || ';margin-top:14px"><tr>' || th || 'width:52%">DÉSIGNATION</td>' || th || 'width:10%;text-align:right">QTÉ</td>'
    || th || 'width:19%;text-align:right">PRIX UNIT. HT</td>' || th || 'width:19%;text-align:right">TOTAL HT</td></tr>' || v_lignes || '</table>'
    || t || ';margin-top:10px">'
    || case when f.taux_tva > 0 then
         '<tr><td style="border:0;padding:4px 14px;text-align:right;color:#5d6779">Total HT</td><td style="width:25%;border:0;padding:4px 14px;text-align:right;white-space:nowrap">' || public.eur(f.montant_ht) || '</td></tr>'
      || '<tr><td style="border:0;padding:4px 14px 10px;text-align:right;color:#5d6779">TVA ' || public.taux_fr(f.taux_tva) || ' %</td><td style="width:25%;border:0;padding:4px 14px 10px;text-align:right;white-space:nowrap">' || public.eur(f.montant_ttc - f.montant_ht) || '</td></tr>'
       else '' end
    || '<tr><td bgcolor="#e6e9ee" style="background-color:#e6e9ee;border:0;padding:10px 14px;color:#0b1220;font-size:12pt"><strong>' || case when f.taux_tva > 0 then 'Total TTC à régler' else 'Total à régler' end || '</strong></td>'
    || '<td bgcolor="#e6e9ee" style="width:25%;background-color:#e6e9ee;border:0;padding:10px 14px;color:#0b1220;font-size:14pt;text-align:right;white-space:nowrap"><strong>' || public.eur(f.montant_ttc) || '</strong></td></tr></table>'
    || case when f.taux_tva = 0 and coalesce(c.mention_tva, '') <> '' then '<p style="margin:8px 0 0;font-size:9pt;color:#5d6779">' || public.h(c.mention_tva) || '</p>' else '' end
    || case when coalesce(c.iban, '') <> '' then
         t || ';margin-top:18px"><tr><td style="border:1px solid #cbd2dc;padding:12px 14px">' || titre || 'RÈGLEMENT PAR VIREMENT</span><br>IBAN : <strong>' || public.h(c.iban) || '</strong><br><span style="font-size:9pt;color:#5d6779">Référence à indiquer : ' || public.h(f.numero) || '</span></td></tr></table>'
       else '' end
    || '<p style="margin:14px 0 0;font-size:8pt;color:#5d6779">Paiement à ' || v_delai || ' jours. Pas d''escompte pour paiement anticipé.'
    || case when (d->>'pro')::boolean then ' En cas de retard, pénalités égales à trois fois le taux d''intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement (articles L441-10 et D441-5 du Code de commerce).' else '' end
    || '</p></div>';
end $function$;

-- Mentions vides : « Tél. », « SIREN » s'affichaient sans rien derrière quand l'information manque.
CREATE OR REPLACE FUNCTION public.preparer_devis_demande(p_client uuid, p_demande uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.demandes_devis%rowtype;
  c public.clients%rowtype;
  v public.devis%rowtype;
  j json; v_doc text;
  t constant text := '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse';
  titre constant text := '<span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">';
begin
  if coalesce(auth.role(), '') <> 'service_role' then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  update public.demandes_devis set statut = 'en_cours'
   where id = p_demande and client_id = p_client and statut = 'recue' returning * into d;
  if not found then return json_build_object('ok', false, 'erreur', 'Demande inconnue ou déjà traitée.'); end if;

  j := public.creer_devis_brouillon(p_client, d.destinataire, d.email, d.designation, d.montant_ht, d.taux_tva, null, 30, d.numero);
  update public.demandes_devis set numero = j->>'numero' where id = d.id;
  select * into c from public.clients where id = p_client;
  select * into v from public.devis where client_id = p_client and numero = j->>'numero';

  v_doc := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#0b1220">'
    || t || '"><tr>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px"><span style="font-size:16pt;font-weight:bold;color:#0b1220">' || public.h(c.nom_entreprise) || '</span></td>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px;text-align:right"><span style="font-size:18pt;font-weight:bold;color:#0a7d57">DEVIS</span><br><span style="font-size:10pt;color:#0b1220">N° ' || public.h(v.numero) || '</span><br><span style="font-size:9pt;color:#5d6779">' || public.date_fr(public.aujourdhui()) || ' · valable jusqu''au ' || public.date_fr(v.valide_jusqu_au) || '</span></td>'
    || '</tr></table>'
    || t || '"><tr><td bgcolor="#10b981" style="background-color:#10b981;border:0;font-size:3pt;line-height:3pt;height:5px">&nbsp;</td></tr></table>'
    || t || ';margin-top:10px"><tr>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'ÉMIS PAR</span><br><strong>' || public.h(c.nom_entreprise) || '</strong>'
    ||   coalesce('<br>' || nullif(public.h_br(c.adresse), ''), '') || coalesce('<br>Tél. ' || nullif(public.h(c.telephone), ''), '')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(c.siren), '') || '</span>', '') || '</td>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'DESTINATAIRE</span><br><strong>' || public.h(d.destinataire) || '</strong><br><span style="color:#5d6779">' || public.h(d.email) || '</span></td>'
    || '</tr></table>'
    || t || ';margin-top:14px"><tr>'
    || '<td bgcolor="#e3f5ec" style="width:75%;background-color:#e3f5ec;border:0;padding:9px 12px;color:#066446;font-weight:bold;font-size:9pt">DÉSIGNATION</td>'
    || '<td bgcolor="#e3f5ec" style="width:25%;background-color:#e3f5ec;border:0;padding:9px 12px;color:#066446;font-weight:bold;font-size:9pt;text-align:right">MONTANT HT</td></tr>'
    || '<tr><td style="border:0;border-bottom:1px solid #d9e2ec;padding:12px;vertical-align:top">' || public.h_br(d.designation) || '</td>'
    || '<td style="border:0;border-bottom:1px solid #d9e2ec;padding:12px;text-align:right;vertical-align:top;white-space:nowrap">' || public.eur(v.montant_ht) || '</td></tr></table>'
    || t || ';margin-top:10px">'
    || case when v.taux_tva > 0 then
         '<tr><td style="border:0;padding:4px 14px;text-align:right;color:#5d6779">Total HT</td><td style="width:25%;border:0;padding:4px 14px;text-align:right;white-space:nowrap">' || public.eur(v.montant_ht) || '</td></tr>'
      || '<tr><td style="border:0;padding:4px 14px 10px;text-align:right;color:#5d6779">TVA ' || public.taux_fr(v.taux_tva) || ' %</td><td style="width:25%;border:0;padding:4px 14px 10px;text-align:right;white-space:nowrap">' || public.eur(v.montant_ttc - v.montant_ht) || '</td></tr>'
       else '' end
    || '<tr><td bgcolor="#0a7d57" style="background-color:#0a7d57;border:0;padding:10px 14px;color:#ffffff;font-size:12pt"><strong>' || case when v.taux_tva > 0 then 'Total TTC' else 'Total à régler' end || '</strong></td>'
    || '<td bgcolor="#0a7d57" style="width:25%;background-color:#0a7d57;border:0;padding:10px 14px;color:#ffffff;font-size:14pt;text-align:right;white-space:nowrap"><strong>' || public.eur(v.montant_ttc) || '</strong></td></tr></table>'
    || case when v.taux_tva = 0 and coalesce(c.mention_tva, '') <> '' then '<p style="margin:8px 0 0;font-size:9pt;color:#5d6779">' || public.h(c.mention_tva) || '</p>' else '' end
    || t || ';margin-top:22px"><tr>'
    || '<td style="border:1px solid #cbd2dc;padding:12px 14px">' || titre || 'BON POUR ACCORD</span><br><span style="font-size:9pt;color:#5d6779">Date, nom et signature, précédés de « Bon pour accord ».</span><br><br><br></td>'
    || '</tr></table></div>';

  return json_build_object('ok', true, 'numero', v.numero, 'objet', j->>'objet', 'email', d.email,
    'nom_pdf', 'Devis ' || v.numero || '.pdf', 'html_devis', v_doc,
    'html', public.mail_client(p_client,
      public.salut(d.destinataire) || ',<br><br>Suite à notre échange, vous trouverez en pièce jointe notre devis n° ' || public.h(v.numero)
      || '. Il est valable 30 jours.<br><br>Pour l''accepter, il suffit de nous le retourner daté et signé, avec la mention « Bon pour accord ». '
      || 'Une question ? Répondez simplement à ce mail.'));
end $function$;

-- Candidat sans nom : « Bonjour , ».
CREATE OR REPLACE FUNCTION public.reponse_candidature(p_client uuid, p_nom text, p_email text, p_objet text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_email text := public.email_ok(p_email);
  v_nom text := nullif(left(trim(coalesce(p_nom, '')), 120), '');
  v_ent text; deja boolean; corps text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  if not exists (select 1 from clients where id = p_client) then
    return json_build_object('envoyer', false, 'raison', 'Client introuvable');
  end if;
  select nullif(trim(nom_entreprise), '') into v_ent from clients where id = p_client;
  select v_email is not null and exists (select 1 from candidatures where client_id = p_client and email = v_email
                  and reponse_le > now() - interval '30 days') into deja;

  insert into candidatures (client_id, nom, email, objet, reponse_le)
  values (p_client, v_nom, coalesce(v_email, left(nullif(trim(coalesce(p_email, '')), ''), 200)), left(nullif(trim(coalesce(p_objet, '')), ''), 200),
          case when v_email is not null and not deja then now() end);
  perform public.enregistrer_passage(p_client, 'Réponse aux candidatures', 'emails', 0.1, 1, 'actif', null, null);

  if v_email is null or deja then
    return json_build_object('envoyer', false, 'raison', case when deja then 'Déjà répondu' else 'Adresse invalide' end);
  end if;

  corps := 'Bonjour' || coalesce(' ' || nullif(public.h(v_nom), ''), '') || ',<br><br>'
    || 'Nous avons bien reçu votre candidature et nous vous en remercions. '
    || 'Nous l''étudions avec attention et nous reviendrons vers vous si votre profil correspond à nos besoins.'
    || '<br><br><span style="font-size:12px;color:#7a8794">Ce message est une réponse automatique.</span>';
  return json_build_object('envoyer', true, 'email', v_email,
    'objet', 'Candidature bien reçue' || coalesce(' – ' || v_ent, ''),
    'html', public.mail_client(p_client, corps));
end $function$;

-- Client qui revient : son dossier terminé n'était pas rouvert.
CREATE OR REPLACE FUNCTION public.devis_signe(p_client uuid, p_numero text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare d devis%rowtype; v_dossier text;
begin
  update devis set statut = 'signe' where client_id = p_client and upper(numero) = upper(trim(p_numero)) and statut <> 'signe' returning * into d;
  if not found then return json_build_object('trouve', false); end if;
  v_dossier := 'Dossier ' || d.destinataire;
  insert into dossiers_clients (client_id, nom, statut, derniere_action, date_action, prochaine_etape, email)
  values (p_client, v_dossier, 'ouvert', 'Devis ' || d.numero || ' signé', now(), 'Planifier le démarrage', d.email_destinataire)
  on conflict (client_id, nom) do update
    set statut = case when dossiers_clients.statut = 'clos' then 'ouvert' else dossiers_clients.statut end,
        prochaine_etape = case when dossiers_clients.statut = 'clos' then excluded.prochaine_etape else dossiers_clients.prochaine_etape end,
        derniere_action = excluded.derniere_action, date_action = now(), email = coalesce(excluded.email, dossiers_clients.email);
  insert into activite (client_id, texte) values (p_client, 'Devis signé : ' || d.numero || ' (' || d.destinataire || ')');
  return json_build_object('trouve', true, 'email', d.email_destinataire,
    'objet', 'Merci pour votre confiance',
    'html', public.mail_client(p_client,
       public.salut(d.destinataire) || ',<br><br>Nous avons bien reçu le devis n° ' || public.h(d.numero) || ' signé et nous vous remercions de votre confiance.<br><br>' ||
       'Nous revenons vers vous très prochainement pour fixer ensemble le démarrage. D''ici là, n''hésitez pas à nous écrire si vous avez la moindre question.'));
end $function$;

-- Même cas, depuis l'onglet « Dossier ».
CREATE OR REPLACE FUNCTION public.nouveau_dossier(p_client uuid, p_nom text, p_email text, p_pieces text DEFAULT NULL::text, p_etape text DEFAULT NULL::text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare c clients%rowtype; v_nom text := coalesce(nullif(trim(coalesce(p_nom,'')),''), 'Nouveau client');
begin
  select * into c from clients where id = p_client;
  insert into dossiers_clients (client_id, nom, statut, derniere_action, date_action, prochaine_etape, email, pieces_manquantes)
  values (p_client, v_nom, 'ouvert', 'Dossier ouvert', now(), coalesce(nullif(p_etape,''), 'Premier rendez-vous'), public.email_ok(p_email), nullif(p_pieces,''))
  on conflict (client_id, nom) do update
    set statut = case when dossiers_clients.statut = 'clos' then 'ouvert' else dossiers_clients.statut end,
        prochaine_etape = case when dossiers_clients.statut = 'clos' then excluded.prochaine_etape else dossiers_clients.prochaine_etape end,
        email = coalesce(nullif(excluded.email,''), dossiers_clients.email), pieces_manquantes = coalesce(excluded.pieces_manquantes, dossiers_clients.pieces_manquantes),
        derniere_action = 'Dossier ouvert', date_action = now();
  insert into activite (client_id, texte) values (p_client, 'Dossier ouvert : ' || v_nom);
  return json_build_object('email', public.email_ok(p_email), 'objet', 'Bienvenue chez ' || c.nom_entreprise,
    'html', public.mail_client(p_client,
      public.salut(p_nom) || ',<br><br>Bienvenue chez ' || public.h(c.nom_entreprise) || ' et merci de votre confiance.<br><br>' ||
      'Votre dossier est ouvert. ' ||
      case when coalesce(p_pieces,'') <> '' then 'Pour démarrer, nous aurons besoin des éléments suivants :' || public.liste_html(p_pieces) || '<br>' else '' end ||
      'Vous pouvez nous joindre à tout moment' || case when coalesce(c.telephone,'') <> '' then ' au ' || public.h(c.telephone) else '' end || ' ou en répondant à ce message.'));
end $function$;

-- Le mail proposait de monter le dossier de candidature : ce service n'est pas dans l'offre.
CREATE OR REPLACE FUNCTION public.preparer_veille_marches(p_client uuid, p_reponse jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  c clients%rowtype; r jsonb; v_jour date := public.aujourdhui();
  v_id text; v_obj text; v_ach text; v_lim date; v_url text; v_dep text; v_nat text; v_lim_txt text;
  n int := 0; l text := ''; corps text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false, 'nb', 0); end if;

  for r in select * from jsonb_array_elements(coalesce(p_reponse->'results', case when jsonb_typeof(p_reponse) = 'array' then p_reponse end, '[]'::jsonb)) loop
    v_id := nullif(trim(coalesce(r->>'idweb', r->>'id', '')), '');
    if v_id is null then continue; end if;
    v_nat := lower(coalesce(r->>'nature_libelle', '') || ' ' || coalesce(r->>'nature', '') || ' ' || coalesce(r->>'nature_categorise_libelle', ''));
    if v_nat ~ '(sultat|attribution)' then continue; end if;
    v_lim_txt := coalesce(r->>'datelimitereponse', '');
    v_lim := case when v_lim_txt ~ '^\d{4}-\d{2}-\d{2}' then left(v_lim_txt, 10)::date end;
    if v_lim is not null and v_lim < v_jour then continue; end if;
    if exists (select 1 from marches_vus where client_id = p_client and idweb = v_id) then continue; end if;
    v_obj := left(coalesce(nullif(trim(r->>'objet'), ''), 'Marché sans intitulé'), 200);
    v_ach := left(nullif(trim(coalesce(r->>'nomacheteur', '')), ''), 120);
    v_dep := case jsonb_typeof(r->'code_departement')
               when 'array' then (select string_agg(x, ', ') from jsonb_array_elements_text(r->'code_departement') x)
               else r->>'code_departement' end;
    v_url := coalesce(nullif(r->>'url_avis', ''), 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22');
    if v_url !~ '^https?://' then v_url := 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22'; end if;
    insert into marches_vus (client_id, idweb, objet, acheteur, date_limite, url) values (p_client, v_id, v_obj, v_ach, v_lim, v_url);
    n := n + 1;
    if n <= 30 then
      l := l || '<li style="margin:0 0 10px"><a href="' || public.h(v_url) || '" style="color:#0b1220;font-weight:700">' || public.h(v_obj) || '</a>'
        || '<br><span style="font-size:13px;color:#52606d">' || coalesce(nullif(public.h(v_ach), ''), 'Acheteur non précisé')
        || coalesce(' · dép. ' || nullif(public.h(v_dep), ''), '')
        || coalesce(' · réponse avant le ' || to_char(v_lim, 'DD/MM/YYYY'), '') || '</span></li>';
    end if;
  end loop;

  perform public.enregistrer_passage(p_client, 'Veille des marchés publics', 'devis', 0.5, 0, 'actif', null, null);
  if n = 0 then return json_build_object('envoyer', false, 'nb', 0); end if;

  corps := '<p style="margin:0 0 12px">' || n || case when n > 1 then ' nouveaux marchés publics correspondent' else ' nouveau marché public correspond' end
    || ' à votre métier et à votre secteur cette semaine.</p>'
    || '<ul style="margin:0;padding-left:18px">' || l || '</ul>'
    || case when n > 30 then '<p style="font-size:13px;color:#52606d">Et ' || (n - 30) || ' autres sur boamp.fr.</p>' else '' end
    || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Chaque lien ouvre l''avis complet sur le BOAMP : pièces à fournir, date limite et dossier de consultation à télécharger. </p>';
  return json_build_object('envoyer', true, 'nb', n, 'email', c.email_contact,
    'objet', 'Marchés publics de la semaine – ' || n || case when n > 1 then ' nouveaux' else ' nouveau' end,
    'html', public.mail_interne('Vos marchés publics de la semaine', corps));
end $function$;

-- Formule d'acceptation alignée sur les CGV et mention de TVA de la micro-entreprise.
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
    lignes := lignes || '<tr><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec">Installation – ' || public.esc_html(l->>'libelle')
      || '</td><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec;text-align:right;white-space:nowrap">' || public.montant_fr((l->>'montant')::numeric) || '</td></tr>';
  end loop;
  if (d->>'remise')::numeric > 0 then
    lignes := lignes || '<tr><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec">Remise ' || (d->>'remise_pourcent') || ' % sur les 4 blocs</td><td style="padding:5px 8px;border-bottom:1px solid #d9e2ec;text-align:right">− '
      || public.montant_fr((d->>'remise')::numeric) || '</td></tr>';
  end if;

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
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;padding:10px 16px;color:#0b1220"><span style="font-size:16pt;font-weight:bold;color:#0b1220">fischer</span><span style="font-size:16pt;font-weight:bold;color:#0a7d57">.</span><span style="font-size:16pt;color:#0b1220"> automate</span><br><span style="font-size:9pt;color:#5d6779">Automatisation IA pour les entreprises</span></td>'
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
    || '<td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 12px;color:#066446;font-weight:bold;font-size:9pt;text-align:right">MONTANT</td></tr>'
    || lignes || '</table>'
    || '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:8px"><tr>'
    || '<td bgcolor="#0a7d57" style="background-color:#0a7d57;padding:10px 14px;color:#ffffff;font-size:12pt"><strong>Installation à régler (une fois)</strong></td>'
    || '<td bgcolor="#0a7d57" style="background-color:#0a7d57;padding:10px 14px;color:#ffffff;font-size:14pt;text-align:right;white-space:nowrap"><strong>' || public.montant_fr((d->>'installation_nette')::numeric) || '</strong></td></tr>'
    || '<tr><td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446"><strong>Abonnement mensuel</strong><br><span style="font-size:9pt">Suivi, maintenance, point du matin et rapport hebdomadaire inclus'
    || case when d ? 'boites' then '<br>' || jsonb_array_length(d->'briques') || case when jsonb_array_length(d->'briques') > 1 then ' blocs, ' else ' bloc, ' end
         || case when (d->>'boites_en_plus')::int > 0 then (d->>'boites') || ' boîtes mail branchées' else 'jusqu''à ' || (d->>'boites_incluses') || ' boîtes mail branchées' end
       else '' end
    || '</span></td>'
    || '<td bgcolor="#e3f5ec" style="background-color:#e3f5ec;padding:9px 14px;color:#066446;font-size:12pt;text-align:right;white-space:nowrap"><strong>' || public.montant_fr((d->>'maintenance_mensuelle')::numeric) || ' / mois</strong></td></tr></table>'
    || '<p style="margin:4px 0;font-size:9pt;color:#5d6779">TVA non applicable, art. 293 B du CGI</p>'
    || m
    || '<p style="margin:6px 0 2px"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">PAIEMENT</span><br>Installation réglée par virement : ' || public.montant_fr((d->'paiement'->>'a_la_commande')::numeric)
    || ' à la commande, ' || public.montant_fr((d->'paiement'->>'a_la_mise_en_service')::numeric) || ' à la mise en service. L''abonnement commence à la mise en service.</p>'
    || '<p style="margin:6px 0 2px"><span style="font-size:8pt;font-weight:bold;color:#0a7d57;letter-spacing:1px">COMPRIS</span><br>'
    || '• Installation sur vos propres outils, testée sur vos vraies données<br>• Formation d''une heure<br>• Brouillons d''abord : rien ne part sans votre validation<br>• Alerte en cas de panne et 30 jours de corrections</p>'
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

-- Migration alertes_copie_proprietaire : copie au propriétaire, automatisation en « erreur » dans la vue admin.
CREATE OR REPLACE FUNCTION public.alerte_erreur(p_client uuid, p_scenario text, p_etape text, p_detail text)
 RETURNS json
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare c clients%rowtype; dest text; v_sc text; v_et text; v_det text; clair json; deja boolean; v_html text; v_admin text;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false); end if;
  v_sc := left(coalesce(nullif(trim(p_scenario),''),'Automatisation'), 120);
  v_et := left(coalesce(nullif(trim(p_etape),''),'étape non précisée'), 120);
  v_det := left(regexp_replace(coalesce(p_detail,''), '[[:cntrl:]]+', ' ', 'g'), 300);
  clair := public.erreur_en_clair(v_det);
  dest := coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact));
  select exists (select 1 from alertes_erreurs where client_id = p_client and scenario = v_sc and envoye and created_at > now() - interval '30 minutes') into deja;
  insert into alertes_erreurs (client_id, scenario, etape, detail, cause, envoye)
    values (p_client, v_sc, v_et, v_det, clair->>'cause', (dest is not null and not deja));
  insert into activite (client_id, texte) values (p_client, left('Automatisation en erreur : ' || v_sc || ' (' || v_et || ') – ' || (clair->>'cause'), 300));
  -- Ligne existante seulement : une ligne créée ici ne repasserait jamais en « actif ».
  update automatisations set statut = 'erreur', derniere_erreur = left(v_et, 120) where client_id = p_client and nom = v_sc;
  if not deja then
    begin
      select public.email_ok(valeur) into v_admin from reglages_internes where cle = 'email_admin';
      if v_admin is not null and v_admin is distinct from dest then
        perform public.envoyer_mail(v_admin, left('Panne chez ' || c.nom_entreprise || ' – ' || v_sc, 200),
          '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2933;max-width:620px"><p><b>' || h(c.nom_entreprise) || '</b> : ' || h(v_sc)
          || '</p><p>Étape : ' || h(v_et) || '<br>Cause probable : ' || h(clair->>'cause') || '<br>À faire : ' || h(clair->>'action')
          || '</p><p style="font-size:12px;color:#7b8794">Détail technique : ' || h(v_det) || '</p><p>'
          || case when dest is null then 'Le client n''a pas été prévenu : aucune adresse enregistrée.' else 'Le client reçoit aussi une alerte.' end || '</p></div>');
      end if;
    exception when others then null; -- la copie ne doit jamais bloquer l'alerte du client
    end;
  end if;
  if dest is null or deja then return json_build_object('envoyer', false); end if;
  v_html := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1f2933;max-width:620px">'
    || 'Bonjour,<br><br>'
    || 'Une automatisation de <b>' || h(c.nom_entreprise) || '</b> n''a pas pu aller au bout. Rien n''a été envoyé à vos clients à cause de cette erreur.<br><br>'
    || '<table style="border-collapse:collapse;width:100%;font-size:14px">'
    || '<tr><td style="padding:6px 10px;background:#f3f5f7;width:34%">Automatisation</td><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || h(v_sc) || '</td></tr>'
    || '<tr><td style="padding:6px 10px;background:#f3f5f7">Étape concernée</td><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || h(v_et) || '</td></tr>'
    || '<tr><td style="padding:6px 10px;background:#f3f5f7">Date et heure</td><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || h(public.date_heure_fr(now())) || '</td></tr>'
    || '<tr><td style="padding:6px 10px;background:#f3f5f7">Cause probable</td><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || h(clair->>'cause') || '</td></tr>'
    || '<tr><td style="padding:6px 10px;background:#f3f5f7">Ce qu''il faut faire</td><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || h(clair->>'action') || '</td></tr>'
    || '</table><br>'
    || 'Les autres automatisations continuent de fonctionner normalement.'
    || case when v_det <> '' then '<br><br><span style="font-size:12px;color:#7b8794">Détail technique : ' || h(v_det) || '</span>' else '' end
    || '<br><br>L''équipe fischer. automate</div>';
  return json_build_object('envoyer', true, 'email', dest, 'objet', 'Une automatisation a rencontré un problème – ' || v_sc, 'html', v_html);
end $function$;

-- Nouveau : une demande restée sans réponse de Make plus de 15 minutes passe en erreur.
-- Le client peut réessayer et reçoit une alerte. À planifier toutes les 10 minutes.
alter table public.demandes add column if not exists maj_le timestamptz not null default now();
alter table public.demandes_devis add column if not exists maj_le timestamptz not null default now();
CREATE OR REPLACE FUNCTION public.trg_demande_maj_le()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.statut is distinct from old.statut then new.maj_le := now(); end if;
  return new;
end $function$;
create or replace trigger demandes_maj_le before update on public.demandes for each row execute function public.trg_demande_maj_le();
create or replace trigger demandes_devis_maj_le before update on public.demandes_devis for each row execute function public.trg_demande_maj_le();
CREATE OR REPLACE FUNCTION public.surveiller_demandes()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare q record; j json; n integer := 0;
begin
  for q in
    select id, client_id, 'demande' as sorte from public.demandes where statut in ('recue', 'en_cours') and maj_le < now() - interval '15 minutes'
    union all
    select id, client_id, 'devis' from public.demandes_devis where statut in ('recue', 'en_cours') and maj_le < now() - interval '15 minutes'
  loop
    if q.sorte = 'devis' then
      update public.demandes_devis set statut = 'erreur' where id = q.id and statut in ('recue', 'en_cours');
    else
      update public.demandes set statut = 'erreur', message = 'La préparation n''a pas abouti. Vérifiez vos brouillons Gmail et votre agenda avant de réessayer.' where id = q.id and statut in ('recue', 'en_cours');
      -- Même règle que echec_demande : sans cette suppression, un nouvel essai répondrait « déjà enregistré ».
      delete from public.rendez_vous r using public.demandes x where x.id = q.id and x.type = 'rendez_vous' and x.reference is not null and r.id = x.reference::bigint and r.client_id = q.client_id;
      update public.demandes set reference = null where id = q.id and type = 'rendez_vous';
    end if;
    j := public.alerte_erreur(q.client_id, 'Demande depuis l''espace client', 'Aucune réponse après 15 minutes', 'timeout');
    if (j->>'envoyer')::boolean then perform public.envoyer_mail(j->>'email', j->>'objet', j->>'html'); end if;
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.surveiller_demandes() from public, anon, authenticated;
select cron.schedule('surveiller-demandes', '*/10 * * * *', 'select public.surveiller_demandes()');

-- Migration surveillance_devis_prospects : devis validé mais envoi non confirmé après 15 minutes.
CREATE OR REPLACE FUNCTION public.surveiller_devis_prospects()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p record; v_admin text; n integer := 0;
begin
  select valeur into v_admin from public.reglages_internes where cle = 'email_admin';
  for p in
    -- Le devis redevient « à valider » : le bouton « Valider et envoyer » remarche.
    update public.prospects set devis_valide_le = null
     where statut = 'devis_a_envoyer' and devis_envoye_le is null and devis_valide_le < now() - interval '15 minutes'
    returning coalesce(nullif(trim(entreprise), ''), nom) as nom, devis_numero
  loop
    perform public.envoyer_mail(v_admin, left('Devis non envoyé – ' || p.nom, 200),
      '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6"><p>Le devis ' || public.h(p.devis_numero) || ' pour <b>' || public.h(p.nom)
      || '</b> a été validé, mais son envoi n''a pas été confirmé après 15 minutes.</p><p>1. Regardez dans vos mails envoyés s''il est parti.<br>2. Vérifiez dans Make que le scénario « Prospect – envoi du devis validé » est actif.<br>3. S''il n''est pas parti, cliquez de nouveau sur « Valider et envoyer » dans la vue admin.</p></div>');
    perform public.journaliser('Devis prospect', null, 'Envoi non confirmé après 15 minutes : devis à valider de nouveau');
    n := n + 1;
  end loop;
  return n;
end $function$;
revoke all on function public.surveiller_devis_prospects() from public, anon, authenticated;
select cron.schedule('surveiller-devis-prospects', '5-59/10 * * * *', 'select public.surveiller_devis_prospects()');

commit;

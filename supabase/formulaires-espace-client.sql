-- Onglets « Facture », « Devis signé », « Rendez-vous », « Dossier » et « Compte rendu » de l'espace client.
-- Appliqué sur le projet Supabase (migration « formulaires_espace_client », 22/12/2026).
-- L'onglet « Devis » garde ses propres fonctions (formulaire-devis.sql) ; le principe est le même.
--
-- Trajet : page → demander_automatisation() → webhook Make du client (il ne reçoit que l'identifiant de la demande)
--          → preparer_demande() → brouillon Gmail, agenda ou dossier Drive → noter_demande_prete().
--
-- Garde-fous :
--   * rien n'est deviné : une case obligatoire vide ou illisible est refusée, avec le nom de la case ;
--   * rien n'est envoyé au client final : l'artisan relit le brouillon et l'envoie ;
--   * une demande ne fait qu'une action, même si le bouton est touché deux fois (cle) ;
--   * après un échec, un nouvel essai reprend le même numéro de facture, sans créer de second rendez-vous ;
--   * une copie Make ne lit que les demandes de son client.
-- L'adresse de chaque webhook est dans formulaires, lisible par personne depuis la page.

create table if not exists public.formulaires (
  client_id uuid not null references public.clients (id) on delete cascade,
  type text not null check (type in ('facture', 'signature', 'rendez_vous', 'dossier', 'compte_rendu')),
  webhook_url text not null,
  primary key (client_id, type)
);
alter table public.formulaires enable row level security;

create table if not exists public.demandes (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  type text not null check (type in ('facture', 'signature', 'rendez_vous', 'dossier', 'compte_rendu')),
  cle uuid not null,
  donnees jsonb not null,
  statut text not null default 'recue' check (statut in ('recue', 'en_cours', 'prete', 'erreur')),
  reference text,   -- numéro de facture ou de devis, identifiant du rendez-vous, nom du dossier
  message text,     -- ce que la page doit dire en plus : étape manquante ou raison du refus
  cree_le timestamptz not null default now(),
  unique (client_id, cle)
);
alter table public.demandes enable row level security;
drop policy if exists "Le client lit ses demandes" on public.demandes;
create policy "Le client lit ses demandes" on public.demandes
  for select to authenticated using (client_id = (select auth.uid()));

-- La page demande quels onglets sont en service pour ce client.
create or replace function public.formulaires_branches()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(json_agg(type), '[]'::json) from public.formulaires where client_id = auth.uid();
$$;

create or replace function public.demande_refusee(p_champ text, p_erreur text)
returns json
language sql
immutable
set search_path = ''
as $$ select json_build_object('ok', false, 'champ', p_champ, 'erreur', p_erreur) $$;

create or replace function public.demander_automatisation(p_type text, p_demande jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $$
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
      v_qte := public.nombre_depuis_texte(l->>'quantite');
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
end $$;

-- Document de la facture, mêmes tableaux simples que le devis : ils sortent proprement de la conversion Drive → PDF.
-- Pénalités et indemnité de 40 € : seulement pour un client professionnel.
create or replace function public.document_facture(p_client uuid, p_numero text, d jsonb)
returns text
language plpgsql
stable
set search_path = ''
as $$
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
    ||   coalesce('<br>' || public.h_br(nullif(c.adresse, '')), '') || coalesce('<br>Tél. ' || public.h(nullif(c.telephone, '')), '')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || public.h(nullif(c.siren, '')) || '</span>', '') || '</td>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'FACTURÉE À</span><br><strong>' || public.h(d->>'nom') || '</strong><br>' || public.h_br(d->>'adresse')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || public.h(left(d->>'siren', 9)) || '</span>', '')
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
end $$;

-- Appelée par Make : fait l'action en base et renvoie ce qu'il faut pour le brouillon, l'agenda ou le dossier Drive.
create or replace function public.preparer_demande(p_client uuid, p_demande uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.demandes%rowtype;
  c public.clients%rowtype;
  dv public.devis%rowtype;
  d jsonb; j json; v_num text; v_ech date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  update public.demandes set statut = 'en_cours'
   where id = p_demande and client_id = p_client and statut = 'recue' returning * into q;
  if not found then return json_build_object('ok', false, 'erreur', 'Demande inconnue ou déjà traitée.'); end if;
  d := q.donnees;
  select * into c from public.clients where id = p_client;

  if q.type = 'facture' then
    j := public.creer_facture_brouillon(p_client, d->>'nom', d->>'email',
      (select string_agg(l->>'designation', E'\n' order by n) from jsonb_array_elements(d->'lignes') with ordinality x(l, n)),
      (d->>'montant_ht')::numeric, (d->>'taux_tva')::numeric, q.reference, d->>'adresse');
    v_num := j->>'numero';
    update public.demandes set reference = v_num where id = q.id;
    select date_emission + coalesce(c.delai_paiement_jours, 30) into v_ech from public.factures
     where client_id = p_client and type = 'client' and numero = v_num;
    return json_build_object('ok', true, 'numero', v_num, 'objet', j->>'objet', 'email', d->>'email',
      'nom_pdf', 'Facture ' || v_num || '.pdf', 'html_document', public.document_facture(p_client, v_num, d),
      'html', public.mail_client(p_client, public.salut(d->>'nom') || ',<br><br>Vous trouverez en pièce jointe notre facture n° ' || public.h(v_num)
        || ', à régler avant le ' || public.date_fr(v_ech) || '.<br><br>Merci de votre confiance. Une question ? Répondez simplement à ce mail.'));

  elsif q.type = 'signature' then
    perform public.devis_signe(p_client, d->>'numero');
    select * into dv from public.devis where client_id = p_client and numero = d->>'numero';
    update public.demandes set reference = dv.numero where id = q.id;
    return json_build_object('ok', true, 'numero', dv.numero, 'email', public.email_ok(dv.email_destinataire), 'objet', 'Merci pour votre confiance',
      'html', public.mail_client(p_client, public.salut(dv.destinataire) || ',<br><br>Nous avons bien reçu le devis '
        || case when dv.numero like 'SANS-N-%' then 'du ' || public.date_fr(dv.date_envoi) else 'n° ' || public.h(dv.numero) end
        || ' signé et nous vous remercions de votre confiance.<br><br>Nous revenons vers vous très prochainement pour fixer ensemble le démarrage. '
        || 'D''ici là, n''hésitez pas à nous écrire si vous avez la moindre question.'));

  elsif q.type = 'rendez_vous' then
    j := public.wh_rendez_vous(p_client, d->>'nom', d->>'email', d->>'debut', d->>'duree', d->>'lieu', d->>'objet');
    if (j->>'ok')::boolean is not true then
      update public.demandes set statut = 'erreur', message = 'Ce rendez-vous est déjà enregistré, ou sa date est passée.' where id = q.id;
      return json_build_object('ok', false);
    end if;
    update public.demandes set reference = j->>'id' where id = q.id;
    return j;

  elsif q.type = 'dossier' then
    j := public.nouveau_dossier(p_client, d->>'nom', d->>'email', d->>'pieces', d->>'etape');
    update public.demandes set reference = d->>'nom' where id = q.id;
    return json_build_object('ok', true, 'nom', d->>'nom', 'email', j->>'email', 'objet', j->>'objet', 'html', j->>'html');

  else
    update public.demandes set reference = d->>'nom' where id = q.id;
    return json_build_object('ok', true, 'nom', d->>'nom', 'notes', d->>'notes');
  end if;
end $$;

-- Compte rendu : range le texte rédigé par Claude et renvoie les deux brouillons (compte rendu et mail de suivi).
create or replace function public.ranger_compte_rendu(p_client uuid, p_demande uuid, p_brut text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare q public.demandes%rowtype; j json;
begin
  if coalesce(auth.role(), '') <> 'service_role' then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select * into q from public.demandes
   where id = p_demande and client_id = p_client and type = 'compte_rendu' and statut = 'en_cours' for update;
  if not found then return json_build_object('ok', false); end if;
  j := public.wh_compte_rendu(p_client, q.donnees->>'nom', q.donnees->>'email', p_brut);
  if j->>'html_cr' is null then
    update public.demandes set statut = 'erreur', message = 'Vos notes ne suffisent pas pour écrire un compte rendu fiable. Ajoutez ce qui a été vu, décidé et ce qu''il reste à faire.' where id = q.id;
    return json_build_object('ok', false);
  end if;
  return (j::jsonb || '{"ok": true}'::jsonb)::json;
end $$;

create or replace function public.noter_demande_prete(p_client uuid, p_demande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare q public.demandes%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update public.demandes set statut = 'prete'
   where id = p_demande and client_id = p_client and statut = 'en_cours' returning * into q;
  if not found then return; end if;
  if q.type = 'dossier' and not exists (select 1 from public.dossiers_clients
      where client_id = p_client and nom = q.reference and drive_url is not null) then
    update public.demandes set message = 'Le dossier Google Drive n''a pas pu être créé : créez-le à la main.' where id = q.id;
  end if;
  perform public.enregistrer_passage(p_client, x.nom, x.bloc, x.heures)
     from (values ('facture', 'Brouillon de facture', 'facturation', 0.5),
                  ('signature', 'Remerciement après signature', 'devis', 0.25),
                  ('rendez_vous', 'Prise de rendez-vous', 'emails', 0.25),
                  ('dossier', 'Nouveau dossier et bienvenue', 'dossiers', 0.25),
                  ('compte_rendu', 'Compte rendu de réunion', 'dossiers', 0.75)) x(type, nom, bloc, heures)
    where x.type = q.type;
end $$;

-- Échec d'une étape. p_partiel = 'oui' : l'essentiel est fait (rendez-vous dans l'agenda, dossier créé), il ne manque
-- que le mail ; la demande est close avec un message, car un nouvel essai ferait l'action deux fois.
create or replace function public.echec_demande(p_client uuid, p_demande uuid, p_etape text, p_detail text, p_partiel text default '')
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare q public.demandes%rowtype; v_nom text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update public.demandes
     set statut = case when p_partiel = 'oui' then 'prete' else 'erreur' end,
         message = case when p_partiel = 'oui' then 'Le mail à votre client n''a pas pu être préparé : écrivez-lui directement.' end
   where id = p_demande and client_id = p_client and statut in ('recue', 'en_cours') returning * into q;
  if not found then return json_build_object('envoyer', false); end if;
  if q.type = 'rendez_vous' and p_partiel is distinct from 'oui' and q.reference is not null then
    -- Rien dans l'agenda : la ligne est retirée, sinon un rappel partirait pour un rendez-vous que l'artisan ne voit pas.
    delete from public.rendez_vous where id = q.reference::bigint and client_id = p_client;
    update public.demandes set reference = null where id = q.id;
  end if;
  v_nom := case q.type when 'facture' then 'Brouillon de facture' when 'signature' then 'Remerciement après signature'
    when 'rendez_vous' then 'Prise de rendez-vous' when 'dossier' then 'Nouveau dossier et bienvenue' else 'Compte rendu de réunion' end;
  perform public.enregistrer_passage(p_client, v_nom, null, 0, 0, 'erreur', left(p_etape, 120), null);
  return public.alerte_erreur(p_client, v_nom, p_etape, p_detail);
end $$;

-- Droits : la page n'accède qu'à ses deux fonctions et à la lecture de ses demandes.
revoke all on public.formulaires from anon, authenticated;
revoke all on public.demandes from anon, authenticated;
grant select on public.demandes to authenticated;
revoke execute on function public.formulaires_branches() from public, anon;
revoke execute on function public.demander_automatisation(text, jsonb) from public, anon;
grant execute on function public.formulaires_branches() to authenticated;
grant execute on function public.demander_automatisation(text, jsonb) to authenticated;
revoke execute on function public.demande_refusee(text, text) from public, anon, authenticated;
revoke execute on function public.document_facture(uuid, text, jsonb) from public, anon, authenticated;
revoke execute on function public.preparer_demande(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.ranger_compte_rendu(uuid, uuid, text) from public, anon, authenticated;
revoke execute on function public.noter_demande_prete(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.echec_demande(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.preparer_demande(uuid, uuid) to service_role;
grant execute on function public.ranger_compte_rendu(uuid, uuid, text) to service_role;
grant execute on function public.noter_demande_prete(uuid, uuid) to service_role;
grant execute on function public.echec_demande(uuid, uuid, text, text, text) to service_role;

-- Les demandes figurent dans les deux exports (client et administrateur).
do $$
declare v_def text; f text;
begin
  foreach f in array array['public.exporter_client(uuid)', 'public.exporter_mes_donnees()'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    if position('''demandes'',' in v_def) = 0 then
      execute regexp_replace(v_def, '(\n\s*)(''factures'', coalesce\(\(select json_agg\(t\) from public\.)factures( t where t\.client_id = \w+\), ''\[\]''::json\),)',
        '\1''demandes'', coalesce((select json_agg(t) from public.demandes\3\1\2factures\3');
    end if;
  end loop;
end $$;

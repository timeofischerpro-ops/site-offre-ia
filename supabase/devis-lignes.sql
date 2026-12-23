-- Devis et factures de métier : plusieurs lignes (quantité, unité, prix unitaire, TVA par ligne), adresse du client,
-- lieu des travaux et mentions obligatoires. À lancer après tous les autres fichiers SQL.
-- Appliqué sur le projet Supabase le 23/12/2026 (migrations « devis_lignes_1_socle » à « devis_lignes_5_mise_en_page_pdf »).
--
-- Rien n'est inventé : une mention que l'artisan n'a pas donnée n'est jamais écrite à sa place.
-- Les réponses de preparer_devis_demande et preparer_demande gardent les mêmes champs : aucun changement dans Make.
--
-- Textes vérifiés à la source le 23/12/2026 :
--   * devis de dépannage, réparation et entretien : arrêté du 24 janvier 2017, art. 4 et annexe 2 (pièces remplacées) ;
--   * assurance professionnelle sur devis et factures : Code de l'artisanat, art. L132-1 ;
--   * déchets de chantier sur les devis : Code de l'environnement, art. D541-45-1 ;
--   * taux réduits de TVA : mentions types du BOFiP, BOI-LETTRE-000280 du 09/09/2026 ;
--   * droit de rétractation : Code de la consommation, art. L221-18, L221-25, L221-28, annexes R221-1 et R221-3 ;
--   * premier paiement après 7 jours si le contrat est signé hors de l'établissement : art. L221-10.
-- Non relu par un juriste ni par un comptable.

alter table public.clients add column if not exists mentions jsonb;
alter table public.demandes_devis add column if not exists donnees jsonb;
alter table public.devis add column if not exists details jsonb;
alter table public.factures add column if not exists details jsonb;
comment on column public.clients.mentions is 'Mentions des devis et factures, saisies par l''artisan (enregistrer_mentions).';
comment on column public.devis.details is 'Lignes, adresse, lieu des travaux et conditions du devis. À ignorer si son total TTC diffère de montant_ttc (devis modifié ensuite).';

-- ---------------------------------------------------------------- Mentions de l'entreprise (saisies une fois)

create or replace function public.enregistrer_mentions(p jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid();
  v jsonb;
  m jsonb := '{}'::jsonb;
  k text;
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  foreach k in array array['statut', 'forme', 'tva_intra', 'assurance', 'assureur', 'contrat', 'zone', 'mediateur', 'dechets_tri', 'dechets_lieu'] loop
    m := m || jsonb_build_object(k, nullif(left(trim(coalesce(p->>k, '')), 300), ''));
  end loop;
  if coalesce(m->>'statut', '') not in ('ei', 'societe') then
    return public.demande_refusee('statut', 'Choisissez votre statut.');
  end if;
  if m->>'statut' = 'societe' and m->>'forme' is null then
    return public.demande_refusee('forme', 'Indiquez la forme et le capital de votre société, par exemple « SARL au capital de 5 000 € ».');
  end if;
  m := m || jsonb_build_object('tva_intra', upper(regexp_replace(m->>'tva_intra', '\s', '', 'g')));
  if m->>'tva_intra' !~ '^FR[0-9A-Z]{2}\d{9}$' then
    return public.demande_refusee('tva_intra', 'Le numéro de TVA commence par FR, suivi de 2 caractères et de votre SIREN.');
  end if;
  if coalesce(m->>'assurance', '') not in ('oui', 'non') then
    return public.demande_refusee('assurance', 'Dites si votre activité demande une assurance obligatoire.');
  end if;
  if m->>'assurance' = 'oui' then
    if m->>'assureur' is null then return public.demande_refusee('assureur', 'Indiquez le nom et l''adresse de votre assureur : ils sont sur votre attestation.'); end if;
    if m->>'zone' is null then return public.demande_refusee('zone', 'Indiquez où votre assurance vous couvre : c''est sur votre attestation.'); end if;
  else
    m := m || '{"assureur": null, "contrat": null, "zone": null}'::jsonb;
  end if;
  if m->>'statut' = 'ei' then m := m || '{"forme": null}'::jsonb; end if;
  v := jsonb_strip_nulls(m);
  update public.clients set mentions = v where id = v_client;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  return json_build_object('ok', true, 'mentions', v);
end $$;
revoke all on function public.enregistrer_mentions(jsonb) from public, anon;
grant execute on function public.enregistrer_mentions(jsonb) to authenticated;

-- ---------------------------------------------------------------- Lignes et totaux

-- Lit les lignes envoyées par la page. Réponse : { erreur, champ } ou { lignes, montant_ht, tva, montant_ttc, taux_tva }.
-- La TVA est calculée par taux, sur le total des lignes de ce taux. taux_tva est vide si le document en mélange plusieurs.
create or replace function public.lire_lignes(p_lignes jsonb, p_taux text, p_mention_tva text, p_quoi text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_franchise boolean := coalesce(p_mention_tva, '') ~* '(non applicable|293)';
  v_lignes jsonb := '[]'::jsonb; v_tva jsonb;
  l jsonb; i int := 0; v_txt text; v_qte numeric; v_pu numeric; v_taux numeric; v_ht numeric := 0; v_ttc numeric;
  t text;
begin
  if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) = 0 then
    return jsonb_build_object('champ', 'designation', 'erreur', 'Ajoutez au moins une ligne.');
  end if;
  if jsonb_array_length(p_lignes) > 40 then
    return jsonb_build_object('erreur', p_quoi || ' peut contenir 40 lignes au plus.');
  end if;
  for l in select * from jsonb_array_elements(p_lignes) loop
    i := i + 1;
    t := 'Ligne ' || i || ' : ';
    v_txt := trim(coalesce(l->>'designation', ''));
    -- La page envoie une virgule décimale ; un point décimal est accepté : « 2.125 » n'est jamais 2 125.
    v_qte := case when l->>'quantite' ~ '^\d{1,6}\.\d{1,3}$' then (l->>'quantite')::numeric else public.nombre_depuis_texte(l->>'quantite') end;
    v_pu := round(public.nombre_depuis_texte(l->>'prix'), 2);
    v_taux := public.nombre_depuis_texte(coalesce(l->>'taux_tva', p_taux));
    if v_txt = '' then return jsonb_build_object('champ', 'designation', 'erreur', t || 'décrivez le travail.'); end if;
    if length(v_txt) > 1000 then return jsonb_build_object('champ', 'designation', 'erreur', t || 'la description est trop longue (1 000 caractères au plus).'); end if;
    if v_qte is null or v_qte <= 0 then return jsonb_build_object('champ', 'quantite', 'erreur', t || 'indiquez la quantité.'); end if;
    if v_pu is null or v_pu <= 0 then return jsonb_build_object('champ', 'prix', 'erreur', t || 'indiquez votre prix hors taxes.'); end if;
    if v_taux is null or v_taux not in (0, 5.5, 10, 20) then return jsonb_build_object('champ', 'taux_tva', 'erreur', t || 'choisissez le taux de TVA.'); end if;
    if v_franchise and v_taux <> 0 then
      return jsonb_build_object('champ', 'taux_tva', 'erreur', 'Votre entreprise est enregistrée sans TVA : ' || lower(left(p_quoi, 1)) || substr(p_quoi, 2) || ' ne peut pas en compter.');
    end if;
    if not v_franchise and v_taux = 0 then return jsonb_build_object('champ', 'taux_tva', 'erreur', 'Votre entreprise facture la TVA : choisissez un taux.'); end if;
    if round(v_qte * v_pu, 2) <= 0 then return jsonb_build_object('champ', 'prix', 'erreur', t || 'vérifiez la quantité et le prix.'); end if;
    v_ht := v_ht + round(v_qte * v_pu, 2);
    v_lignes := v_lignes || jsonb_build_object('designation', v_txt, 'quantite', v_qte, 'unite', left(trim(coalesce(l->>'unite', '')), 12),
      'prix', v_pu, 'taux_tva', v_taux, 'total', round(v_qte * v_pu, 2));
  end loop;
  if v_ht >= 10000000 then return jsonb_build_object('champ', 'prix', 'erreur', 'Vérifiez vos quantités et vos prix.'); end if;
  select jsonb_agg(jsonb_build_object('taux', taux, 'base', base, 'montant', round(base * taux / 100, 2)) order by taux), v_ht + sum(round(base * taux / 100, 2))
    into v_tva, v_ttc
    from (select (x->>'taux_tva')::numeric taux, sum((x->>'total')::numeric) base from jsonb_array_elements(v_lignes) x group by 1) s;
  return jsonb_build_object('lignes', v_lignes, 'montant_ht', v_ht, 'tva', v_tva, 'montant_ttc', v_ttc,
    'taux_tva', case when jsonb_array_length(v_tva) = 1 then v_tva->0->'taux' end);
end $$;

-- ---------------------------------------------------------------- Morceaux communs au devis et à la facture

create or replace function public.doc_emetteur(c public.clients)
returns text
language sql
stable
set search_path = ''
as $$
  select '<strong>' || public.h(c.nom_entreprise) || '</strong>'
    || case c.mentions->>'statut' when 'ei' then '<br>Entrepreneur individuel (EI)' when 'societe' then '<br>' || public.h(c.mentions->>'forme') else '' end
    || coalesce('<br>' || nullif(public.h_br(c.adresse), ''), '') || coalesce('<br>Tél. ' || nullif(public.h(c.telephone), ''), '')
    || coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(c.siren), '') || '</span>', '')
    || coalesce('<br><span style="color:#5d6779">N° TVA ' || nullif(public.h(c.mentions->>'tva_intra'), '') || '</span>', '');
$$;

create or replace function public.doc_lignes(p_lignes jsonb, p_avec_tva boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  with s as (select
      '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:9px 6px;color:#0b1220;font-weight:bold;font-size:8pt;'::text th,
      '<td style="border:0;border-bottom:1px solid #d9e2ec;padding:9px 6px;vertical-align:top;font-size:9pt;'::text td)
  select '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:14px"><tr>'
    || th || 'width:' || case when p_avec_tva then '42' else '49' end || '%">DÉSIGNATION</td>'
    || th || 'width:9%;text-align:right">QTÉ</td>' || th || 'width:10%">UNITÉ</td>'
    || th || 'width:16%;text-align:right">PRIX UNIT.' || case when p_avec_tva then ' HT' else '' end || '</td>'
    || case when p_avec_tva then th || 'width:7%;text-align:right">TVA</td>' else '' end
    || th || 'width:16%;text-align:right">TOTAL' || case when p_avec_tva then ' HT' else '' end || '</td></tr>'
    || (select string_agg('<tr>' || td || '">' || public.h_br(l->>'designation') || '</td>'
         || td || 'text-align:right">' || replace(trim_scale((l->>'quantite')::numeric)::text, '.', ',') || '</td>'
         || td || '">' || public.h(l->>'unite') || '</td>'
         || td || 'text-align:right;white-space:nowrap">' || public.eur((l->>'prix')::numeric) || '</td>'
         || case when p_avec_tva then td || 'text-align:right;white-space:nowrap">' || public.taux_fr((l->>'taux_tva')::numeric) || ' %</td>' else '' end
         || td || 'text-align:right;white-space:nowrap">' || public.eur((l->>'total')::numeric) || '</td></tr>', '' order by n)
       from jsonb_array_elements(p_lignes) with ordinality x(l, n))
    || '</table>'
  from s;
$$;

create or replace function public.doc_totaux(p_ht numeric, p_tva jsonb, p_ttc numeric, p_mention_tva text, p_regler boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  with s as (select exists (select 1 from jsonb_array_elements(p_tva) x where (x->>'taux')::numeric > 0) avec,
      '<td style="border:0;padding:4px 14px;text-align:right;color:#5d6779">'::text a,
      '<td style="width:25%;border:0;padding:4px 14px;text-align:right;white-space:nowrap">'::text b)
  select '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;margin-top:10px">'
    || case when avec then '<tr>' || a || 'Total HT</td>' || b || public.eur(p_ht) || '</td></tr>'
      || (select string_agg('<tr>' || a || 'TVA ' || public.taux_fr((x->>'taux')::numeric) || ' %'
            || case when jsonb_array_length(p_tva) > 1 then ' sur ' || public.eur((x->>'base')::numeric) else '' end || '</td>'
            || b || public.eur((x->>'montant')::numeric) || '</td></tr>', '' order by (x->>'taux')::numeric) from jsonb_array_elements(p_tva) x)
      else '' end
    || '<tr><td bgcolor="#e6e9ee" style="background-color:#e6e9ee;border:0;padding:10px 14px;color:#0b1220;font-size:12pt"><strong>'
    || case when avec then 'Total TTC' || case when p_regler then ' à régler' else '' end when p_regler then 'Total à régler' else 'Total' end || '</strong></td>'
    || '<td bgcolor="#e6e9ee" style="width:25%;background-color:#e6e9ee;border:0;padding:10px 14px;color:#0b1220;font-size:14pt;text-align:right;white-space:nowrap"><strong>'
    || public.eur(p_ttc) || '</strong></td></tr></table>'
    || case when not avec and coalesce(p_mention_tva, '') <> '' then '<p style="margin:8px 0 0;font-size:9pt;color:#5d6779">' || public.h(p_mention_tva) || '</p>' else '' end
  from s;
$$;

-- Mise en page pour Google Docs, qui fabrique le PDF. Dans une cellule, il ajoute du blanc après un <br> : chaque ligne
-- devient donc un paragraphe. Il ignore la marge d'un paragraphe placé juste après un tableau, et tous les sauts de page.
create or replace function public.doc_page(p_html text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '<div style="font-family:Arial,Helvetica,sans-serif;font-size:10pt;color:#0b1220">' || replace(string_agg(
      case when n = 1 then x else '<td' || m[1] || '<p style="margin:0">'
        || replace(replace(m[2], '<br><br>', '<br>&nbsp;<br>'), '<br>', '</p><p style="margin:0">') || '</p></td>' || m[3] end, '' order by n),
      '</table><p', '</table><p style="margin:0;font-size:6pt">&nbsp;</p><p') || '</div>'
    from string_to_table(p_html, '<td') with ordinality t(x, n), lateral regexp_match(x, '^([^>]*>)(.*?)</td>(.*)$') m;
$$;

-- Assurance (devis et factures) et médiateur (clients particuliers seulement).
create or replace function public.doc_assurance(m jsonb, p_pro boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when m->>'assurance' = 'oui' then '<br><strong>Assurance professionnelle :</strong> ' || public.h(m->>'assureur')
      || coalesce(', contrat n° ' || nullif(public.h(m->>'contrat'), ''), '') || '. Couverture géographique : ' || public.h(m->>'zone') || '.' else '' end
    || case when not p_pro and m->>'mediateur' is not null then '<br><strong>Médiateur de la consommation :</strong> ' || public.h(m->>'mediateur')
      || '. En cas de litige, le client peut le saisir gratuitement après une réclamation écrite restée sans solution.' else '' end;
$$;

-- ---------------------------------------------------------------- Devis

create or replace function public.demander_devis(p_demande jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid();
  c public.clients%rowtype;
  v_url text; v_cle uuid; v_id uuid; v_statut text;
  v_dest text := left(trim(coalesce(p_demande->>'destinataire', '')), 120);
  v_mail text := lower(trim(coalesce(p_demande->>'email', '')));
  -- Une page encore ouverte dans son ancienne version envoie une seule prestation, sans les nouvelles questions.
  v_ancien boolean := p_demande->'lignes' is null;
  v_pro boolean := coalesce(p_demande->>'pro', '') = 'oui';
  v_btp boolean; v_reduit boolean;
  v_siren text := regexp_replace(coalesce(p_demande->>'siren', ''), '\s', '', 'g');
  v_jours int; v_acompte numeric; v_prix_devis numeric; v jsonb; d jsonb;
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  select webhook_url into v_url from public.formulaires_devis where client_id = v_client;
  if v_url is null then return public.demande_refusee(null, 'La création de devis n''est pas encore en service pour votre entreprise.'); end if;

  if v_dest = '' then return public.demande_refusee('destinataire', 'Indiquez le nom de votre client.'); end if;
  if public.email_ok(v_mail) is distinct from v_mail then
    return public.demande_refusee('email', 'L''adresse email de votre client n''est pas valable.');
  end if;

  if v_ancien then
    v := public.lire_lignes(jsonb_build_array(jsonb_build_object('designation', p_demande->>'designation', 'quantite', '1', 'unite', 'forfait',
      'prix', p_demande->>'montant_ht')), p_demande->>'taux_tva', c.mention_tva, 'Le devis');
    if v->>'champ' = 'prix' then v := v || '{"champ": "montant_ht"}'::jsonb; end if;
  else
    if c.mentions is null then return public.demande_refusee('mentions', 'Complétez d''abord les mentions de votre entreprise.'); end if;
    v_btp := c.mentions->>'assurance' = 'oui';
    if trim(coalesce(p_demande->>'adresse', '')) = '' then return public.demande_refusee('adresse', 'Indiquez l''adresse de votre client.'); end if;
    if coalesce(p_demande->>'pro', '') not in ('oui', 'non') then return public.demande_refusee('pro', 'Dites si votre client est un particulier ou un professionnel.'); end if;
    if v_pro and v_siren <> '' and v_siren !~ '^\d{9}(\d{5})?$' then return public.demande_refusee('siren', 'Le SIREN contient 9 chiffres (14 pour un SIRET).'); end if;
    if not v_pro and coalesce(p_demande->>'signature', '') not in ('distance', 'local', 'urgence') then
      return public.demande_refusee('signature', 'Dites comment votre client va signer.');
    end if;
    v := public.lire_lignes(p_demande->'lignes', null, c.mention_tva, 'Le devis');
  end if;
  if v ? 'erreur' then return public.demande_refusee(v->>'champ', v->>'erreur'); end if;

  if v_ancien then
    d := v || jsonb_build_object('validite', 30);
  else
    v_reduit := exists (select 1 from jsonb_array_elements(v->'tva') x where (x->>'taux')::numeric in (5.5, 10));
    if v_reduit and coalesce(p_demande->>'logement', '') not in ('oui', 'non') then
      return public.demande_refusee('logement', 'Dites pourquoi vous appliquez un taux réduit.');
    end if;
    v_jours := public.nombre_depuis_texte(p_demande->>'validite');
    if v_jours is null or v_jours not between 1 and 365 then return public.demande_refusee('validite', 'Indiquez la durée de validité du devis.'); end if;
    if trim(coalesce(p_demande->>'delai', '')) = '' then return public.demande_refusee('delai', 'Indiquez quand les travaux commencent et combien de temps ils durent.'); end if;
    if trim(coalesce(p_demande->>'acompte', '')) <> '' then
      v_acompte := public.nombre_depuis_texte(p_demande->>'acompte');
      if v_acompte is null or v_acompte < 0 or v_acompte > 100 then return public.demande_refusee('acompte', 'L''acompte est un pourcentage, entre 0 et 100.'); end if;
    end if;
    if coalesce(p_demande->>'payant', '') = 'oui' then
      v_prix_devis := round(public.nombre_depuis_texte(p_demande->>'prix_devis'), 2);
      if v_prix_devis is null or v_prix_devis <= 0 then return public.demande_refusee('prix_devis', 'Indiquez le prix de ce devis.'); end if;
    end if;
    if v_btp and coalesce(p_demande->>'dechets', '') not in ('oui', 'non') then
      return public.demande_refusee('dechets', 'Dites si ce chantier produit des déchets.');
    end if;
    if p_demande->>'dechets' = 'oui' then
      if trim(coalesce(p_demande->>'dechets_quantite', '')) = '' then return public.demande_refusee('dechets_quantite', 'Estimez la quantité de déchets, par exemple « 0,5 m³ de gravats ».'); end if;
      if trim(coalesce(p_demande->>'dechets_cout', '')) = '' then return public.demande_refusee('dechets_cout', 'Indiquez le coût, ou « compris dans le prix ».'); end if;
      if c.mentions->>'dechets_tri' is null or c.mentions->>'dechets_lieu' is null then
        return public.demande_refusee('mentions', 'Ajoutez dans les mentions de votre entreprise comment vous triez vos déchets et où vous les déposez.');
      end if;
    end if;
    d := v || jsonb_strip_nulls(jsonb_build_object('adresse', left(trim(p_demande->>'adresse'), 300),
      'chantier', nullif(left(trim(coalesce(p_demande->>'chantier', '')), 300), ''),
      'pro', v_pro, 'siren', case when v_pro then nullif(left(v_siren, 9), '') end,
      'signature', case when not v_pro then p_demande->>'signature' end,
      'logement', case when v_reduit then p_demande->>'logement' end,
      'validite', v_jours, 'delai', left(trim(p_demande->>'delai'), 200), 'acompte', nullif(v_acompte, 0), 'prix_devis', v_prix_devis,
      'pieces', case when coalesce(p_demande->>'pieces', '') = 'oui' and not v_pro then true end,
      'dechets', case when p_demande->>'dechets' = 'oui' then jsonb_build_object('quantite', left(trim(p_demande->>'dechets_quantite'), 200),
        'cout', left(trim(p_demande->>'dechets_cout'), 100), 'tri', c.mentions->>'dechets_tri', 'lieu', c.mentions->>'dechets_lieu') end));
  end if;

  begin
    v_cle := (p_demande->>'cle')::uuid;
  exception when others then v_cle := null;
  end;
  if v_cle is null then return public.demande_refusee(null, 'Demande incomplète. Rechargez la page et recommencez.'); end if;

  perform pg_advisory_xact_lock(hashtext('demande_devis:' || v_client::text));
  select id, statut into v_id, v_statut from public.demandes_devis where client_id = v_client and cle = v_cle for update;
  if v_id is not null and v_statut <> 'erreur' then return json_build_object('ok', true, 'id', v_id); end if;

  -- taux_tva de la demande : le plus élevé des lignes. Le détail par ligne est dans « donnees ».
  if v_id is null then
    if (select count(*) from public.demandes_devis where client_id = v_client and cree_le > now() - interval '1 day') >= 50 then
      return public.demande_refusee(null, 'Limite de 50 devis par jour atteinte. Réessayez demain ou contactez-nous.');
    end if;
    insert into public.demandes_devis (client_id, cle, destinataire, email, designation, montant_ht, taux_tva, donnees)
      select v_client, v_cle, v_dest, v_mail, string_agg(x->>'designation', E'\n' order by n), (v->>'montant_ht')::numeric, max((x->>'taux_tva')::numeric), d
        from jsonb_array_elements(v->'lignes') with ordinality l(x, n) returning id into v_id;
  else
    update public.demandes_devis q
       set destinataire = v_dest, email = v_mail, montant_ht = (v->>'montant_ht')::numeric, donnees = d, statut = 'recue',
           designation = s.txt, taux_tva = s.taux
      from (select string_agg(x->>'designation', E'\n' order by n) txt, max((x->>'taux_tva')::numeric) taux
              from jsonb_array_elements(v->'lignes') with ordinality l(x, n)) s
     where q.id = v_id;
  end if;

  perform net.http_post(url := v_url, body := jsonb_build_object('demande', v_id),
    headers := '{"Content-Type":"application/json"}'::jsonb);
  return json_build_object('ok', true, 'id', v_id);
end $$;

create or replace function public.document_devis(p_client uuid, p_numero text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  c public.clients%rowtype;
  v public.devis%rowtype;
  d jsonb; v_cond text; v_reduit numeric; v_pro boolean; v_btp boolean;
  t constant text := '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse';
  titre constant text := '<span style="font-size:8pt;font-weight:bold;color:#0b1220;letter-spacing:1px">';
  ligne constant text := '<p style="margin:0 0 3px;font-size:9pt;color:#0b1220;line-height:1.3">';
  gris constant text := 'bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px';
begin
  select * into c from public.clients where id = p_client;
  select * into v from public.devis where client_id = p_client and numero = p_numero;
  d := v.details;
  v_pro := coalesce((d->>'pro')::boolean, false);

  v_cond := '<strong>Validité :</strong> jusqu''au ' || public.date_fr(v.valide_jusqu_au) || '. '
    || case when d ? 'prix_devis' then 'Devis payant : ' || public.eur((d->>'prix_devis')::numeric) || '.' when d ? 'pro' then 'Devis gratuit.' else '' end
    || coalesce('<br><strong>Début et durée des travaux :</strong> ' || nullif(public.h(rtrim(d->>'delai', '. ')), '') || '.', '')
    || case when d ? 'acompte' then '<br><strong>Paiement :</strong> acompte de ' || public.taux_fr((d->>'acompte')::numeric) || ' %, soit '
         || public.eur(round(v.montant_ttc * (d->>'acompte')::numeric / 100, 2)) || ', à la commande'
         || case when d->>'signature' = 'distance' then ' (au plus tôt 7 jours après la signature si le devis est signé chez le client)' else '' end
         || '. Le solde à ' || coalesce(c.delai_paiement_jours, 30) || ' jours après la facture.'
       else '<br><strong>Paiement :</strong> à ' || coalesce(c.delai_paiement_jours, 30) || ' jours après la facture.' end
    || case when d ? 'dechets' then '<br><strong>Déchets du chantier :</strong> quantité estimée : ' || public.h(d->'dechets'->>'quantite')
         || '. Tri et enlèvement : ' || public.h(d->'dechets'->>'tri') || '. Point de collecte : ' || public.h(d->'dechets'->>'lieu')
         || '. Coût : ' || public.h(d->'dechets'->>'cout') || '.' else '' end
    || public.doc_assurance(c.mentions, v_pro);

  return public.doc_page(t || '"><tr>'
    || '<td ' || gris || '"><span style="font-size:16pt;font-weight:bold;color:#0b1220">' || public.h(c.nom_entreprise) || '</span></td>'
    || '<td ' || gris || ';text-align:right"><span style="font-size:18pt;font-weight:bold;color:#0b1220">DEVIS</span><br><span style="font-size:10pt;color:#0b1220">N° ' || public.h(v.numero) || '</span><br><span style="font-size:9pt;color:#5d6779">' || public.date_fr(public.aujourdhui()) || ' · valable jusqu''au ' || public.date_fr(v.valide_jusqu_au) || '</span></td>'
    || '</tr></table>'
    || t || '"><tr><td bgcolor="#334155" style="background-color:#334155;border:0;font-size:1pt;line-height:1pt;height:2px">&nbsp;</td></tr></table>'
    || t || ';margin-top:10px"><tr>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'ÉMIS PAR</span><br>' || public.doc_emetteur(c) || '</td>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'CLIENT</span><br><strong>' || public.h(v.destinataire) || '</strong>'
    ||   coalesce('<br>' || nullif(public.h_br(d->>'adresse'), ''), '') || coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(d->>'siren'), '') || '</span>', '')
    ||   '<br><span style="color:#5d6779">' || public.h(v.email_destinataire) || '</span>'
    ||   case when d ? 'adresse' then '<br><br>' || titre || 'LIEU DES TRAVAUX</span><br>' || public.h_br(coalesce(d->>'chantier', d->>'adresse')) else '' end || '</td>'
    || '</tr></table>'
    || public.doc_lignes(d->'lignes', v.montant_ttc <> v.montant_ht)
    || public.doc_totaux(v.montant_ht, d->'tva', v.montant_ttc, c.mention_tva, false)
    || ligne || replace(v_cond, '<br>', '</p>' || ligne) || '</p>'
    -- Un paragraphe par taux réduit : la mention à 5,5 % n'est pas celle à 10 %.
    || case when d->>'logement' = 'oui' then coalesce((select string_agg('<p style="margin:12px 0 0;font-size:8pt;color:#0b1220;line-height:1.4"><strong>TVA à ' || public.taux_fr((x->>'taux')::numeric)
         || ' % :</strong> « Je soussigné(e) ' || public.h(v.destinataire) || ' certifie, en qualité de preneur de la prestation, que les travaux réalisés concernent des locaux à usage d''habitation achevés depuis plus de deux ans, '
         || 'qu''ils n''auront pas pour effet, sur une période de deux ans au plus, de concourir à la production d''un immeuble neuf au sens du 2° du 2 du I de l''article 257 du CGI, '
         || 'ni d''entraîner une augmentation de la surface de plancher des locaux existants supérieure à 10 %'
         || case when (x->>'taux')::numeric = 5.5 then ' et qu''ils ont la nature de travaux de rénovation énergétique' else '' end || '. »</p>', '' order by (x->>'taux')::numeric)
         from jsonb_array_elements(d->'tva') x where (x->>'taux')::numeric in (5.5, 10)), '') else '' end
    || case when d->>'signature' = 'urgence' then '<p style="margin:12px 0 0;font-size:9pt;color:#0b1220">Travaux d''entretien ou de réparation urgents, demandés expressément par le client à son domicile : le droit de rétractation ne s''applique pas aux pièces et travaux strictement nécessaires à l''urgence (article L221-28 du Code de la consommation).</p>' else '' end
    || case when d ? 'pieces' then '<p style="margin:12px 0 0;font-size:9pt;color:#0b1220">Souhaitez-vous conserver les pièces, éléments ou appareils remplacés ? &nbsp; OUI ☐ &nbsp; NON ☐</p>' else '' end
    || t || ';margin-top:18px"><tr>'
    || '<td style="border:1px solid #cbd2dc;padding:12px 14px">' || titre || 'BON POUR ACCORD</span><br><span style="font-size:9pt;color:#5d6779">Date, nom et signature du client, précédés de la mention manuscrite '
    || case when d ? 'pieces' then '« Lu et approuvé, bon pour accord »' else '« Bon pour accord »' end || '.</span><br>&nbsp;<br>&nbsp;<br>&nbsp;<br>&nbsp;</td>'
    || '</tr></table>'
    || case when d->>'signature' = 'distance' then
         '<p style="margin:14px 0 6px"><span style="font-size:13pt;font-weight:bold;color:#0b1220">Droit de rétractation</span></p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 8px">Vous avez le droit de vous rétracter du présent contrat sans donner de motif dans un délai de quatorze jours. Le délai de rétractation expire quatorze jours après le jour de la conclusion du contrat.</p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 8px">Pour exercer le droit de rétractation, vous devez nous notifier (' || public.h(concat_ws(', ', c.nom_entreprise, regexp_replace(c.adresse, '\s*\n\s*', ', ', 'g'), nullif(c.telephone, ''), c.email_contact))
      || ') votre décision de rétractation du présent contrat au moyen d''une déclaration dénuée d''ambiguïté (par exemple, lettre envoyée par la poste ou courrier électronique). Vous pouvez utiliser le modèle de formulaire de rétractation mais ce n''est pas obligatoire.</p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 8px">Pour que le délai de rétractation soit respecté, il suffit que vous transmettiez votre communication relative à l''exercice du droit de rétractation avant l''expiration du délai de rétractation.</p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 8px"><strong>Effets de rétractation.</strong> En cas de rétractation de votre part du présent contrat, nous vous rembourserons tous les paiements reçus de vous sans retard excessif et, en tout état de cause, au plus tard quatorze jours à compter du jour où nous sommes informés de votre décision de rétractation du présent contrat. '
      || 'Nous procéderons au remboursement en utilisant le même moyen de paiement que celui que vous aurez utilisé pour la transaction initiale, sauf si vous convenez expressément d''un moyen différent ; en tout état de cause, ce remboursement n''occasionnera pas de frais pour vous.</p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 8px">Si vous avez demandé de commencer la prestation de services pendant le délai de rétractation, vous devrez nous payer un montant proportionnel à ce qui vous a été fourni jusqu''au moment où vous nous avez informé de votre rétractation du présent contrat, par rapport à l''ensemble des prestations prévues par le contrat.</p>'
      || '<p style="font-size:9pt;line-height:1.45;margin:0 0 14px">☐ Je demande que les travaux commencent avant la fin de ce délai de quatorze jours. Je reconnais qu''une fois les travaux entièrement exécutés, je ne disposerai plus du droit de rétractation.</p><p style="font-size:9pt;margin:0 0 28px">Date et signature du client :</p>'
      || t || '"><tr><td style="border:1px solid #cbd2dc;padding:12px 14px;font-size:9pt;line-height:1.6">' || titre || 'MODÈLE DE FORMULAIRE DE RÉTRACTATION</span><br>'
      || '(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat.)<br>'
      || 'À l''attention de ' || public.h(concat_ws(', ', c.nom_entreprise, regexp_replace(c.adresse, '\s*\n\s*', ', ', 'g'), c.email_contact)) || ' :<br>'
      || 'Je/nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de services (*) ci-dessous :<br>'
      || 'Devis n° ' || public.h(v.numero) || '<br>Commandé le (*)/reçu le (*) :<br>Nom du (des) consommateur(s) :<br>Adresse du (des) consommateur(s) :<br>'
      || 'Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier) :<br>Date :<br>(*) Rayez la mention inutile.</td></tr></table>'
       else '' end
  );
end $$;

create or replace function public.preparer_devis_demande(p_client uuid, p_demande uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.demandes_devis%rowtype;
  v public.devis%rowtype;
  x jsonb; j json;
begin
  if coalesce(auth.role(), '') <> 'service_role' then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  update public.demandes_devis set statut = 'en_cours'
   where id = p_demande and client_id = p_client and statut = 'recue' returning * into d;
  if not found then return json_build_object('ok', false, 'erreur', 'Demande inconnue ou déjà traitée.'); end if;

  x := coalesce(d.donnees, public.lire_lignes(jsonb_build_array(jsonb_build_object('designation', d.designation, 'quantite', '1', 'unite', 'forfait',
    'prix', d.montant_ht::text)), d.taux_tva::text, (select mention_tva from public.clients where id = p_client), 'Le devis'));
  j := public.creer_devis_brouillon(p_client, d.destinataire, d.email, d.designation, d.montant_ht, coalesce((x->>'taux_tva')::numeric, 0), null, coalesce((x->>'validite')::int, 30), d.numero);
  update public.demandes_devis set numero = j->>'numero' where id = d.id;
  update public.devis set details = x, taux_tva = (x->>'taux_tva')::numeric, montant_ttc = (x->>'montant_ttc')::numeric
   where client_id = p_client and numero = j->>'numero' returning * into v;

  return json_build_object('ok', true, 'numero', v.numero, 'objet', j->>'objet', 'email', d.email,
    'nom_pdf', 'Devis ' || v.numero || '.pdf', 'html_devis', public.document_devis(p_client, v.numero),
    'html', public.mail_client(p_client,
      public.salut(d.destinataire) || ',<br><br>Suite à notre échange, vous trouverez en pièce jointe notre devis n° ' || public.h(v.numero)
      || '. Il est valable jusqu''au ' || public.date_fr(v.valide_jusqu_au) || '.<br><br>Pour l''accepter, il suffit de nous le retourner daté et signé, avec la mention « Bon pour accord ». '
      || 'Une question ? Répondez simplement à ce mail.'));
end $$;

-- ---------------------------------------------------------------- Facture (versions de la base au 23/12/2026, complétées)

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
  v_siren text; v_date date; v_txt text;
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
    -- Le taux de TVA est sur chaque ligne ; une page encore ouverte dans son ancienne version en envoie un seul.
    v := public.lire_lignes(p_demande->'lignes', p_demande->>'taux_tva', c.mention_tva, 'La facture');
    if v ? 'erreur' then return public.demande_refusee(v->>'champ', v->>'erreur'); end if;
    if p_demande ? 'logement' and coalesce(p_demande->>'logement', '') not in ('oui', 'non')
       and exists (select 1 from jsonb_array_elements(v->'tva') x where (x->>'taux')::numeric in (5.5, 10)) then
      return public.demande_refusee('logement', 'Dites pourquoi vous appliquez un taux réduit.');
    end if;
    v := v || jsonb_strip_nulls(jsonb_build_object('nom', v_nom, 'email', v_mail, 'adresse', left(trim(p_demande->>'adresse'), 300),
      'chantier', nullif(left(trim(coalesce(p_demande->>'chantier', '')), 300), ''),
      'pro', coalesce(p_demande->>'pro', '') = 'oui', 'siren', nullif(v_siren, ''), 'fin_travaux', v_date,
      'logement', nullif(p_demande->>'logement', ''),
      'devis', (select numero from public.devis where client_id = v_client and numero = p_demande->>'devis' and numero !~ '^SANS-N-')));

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
end $function$
;

CREATE OR REPLACE FUNCTION public.document_facture(p_client uuid, p_numero text, d jsonb)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  c public.clients%rowtype;
  f public.factures%rowtype;
  v_ech date; v_delai int; v_tva jsonb; v_pro boolean := coalesce((d->>'pro')::boolean, false);
  t constant text := '<table border="0" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse';
  titre constant text := '<span style="font-size:8pt;font-weight:bold;color:#0b1220;letter-spacing:1px">';
  ligne constant text := '<p style="margin:6px 0 0;font-size:8pt;color:#5d6779;line-height:1.3">';
begin
  select * into c from public.clients where id = p_client;
  select * into f from public.factures where client_id = p_client and type = 'client' and numero = p_numero;
  v_delai := coalesce(c.delai_paiement_jours, 30);
  v_ech := f.date_emission + v_delai;
  v_tva := coalesce(d->'tva', jsonb_build_array(jsonb_build_object('taux', coalesce(f.taux_tva, 0), 'base', f.montant_ht, 'montant', f.montant_ttc - f.montant_ht)));

  return public.doc_page(t || '"><tr>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px"><span style="font-size:16pt;font-weight:bold;color:#0b1220">' || public.h(c.nom_entreprise) || '</span></td>'
    || '<td bgcolor="#f4f6f9" style="background-color:#f4f6f9;border:0;padding:14px 16px;text-align:right"><span style="font-size:18pt;font-weight:bold;color:#0b1220">FACTURE</span><br><span style="font-size:10pt;color:#0b1220">N° ' || public.h(f.numero) || '</span><br><span style="font-size:9pt;color:#5d6779">Émise le ' || public.date_fr(f.date_emission) || '</span><br><span style="font-size:9pt;color:#5d6779">À payer avant le ' || public.date_fr(v_ech) || '</span></td>'
    || '</tr></table>'
    || t || '"><tr><td bgcolor="#334155" style="background-color:#334155;border:0;font-size:1pt;line-height:1pt;height:2px">&nbsp;</td></tr></table>'
    || t || ';margin-top:10px"><tr>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'ÉMISE PAR</span><br>' || public.doc_emetteur(c) || '</td>'
    || '<td style="width:50%;border:0;padding:8px 4px;vertical-align:top">' || titre || 'FACTURÉE À</span><br><strong>' || public.h(d->>'nom') || '</strong><br>' || public.h_br(d->>'adresse')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || nullif(public.h(left(d->>'siren', 9)), '') || '</span>', '')
    ||   case when d ? 'chantier' then '<br><br>' || titre || 'LIEU DES TRAVAUX</span><br>' || public.h_br(d->>'chantier') else '' end
    ||   '<br><span style="color:#5d6779">Travaux terminés le ' || public.date_fr((d->>'fin_travaux')::date) || coalesce('</span><br><span style="color:#5d6779">Devis n° ' || nullif(public.h(d->>'devis'), ''), '') || '</span></td>'
    || '</tr></table>'
    || public.doc_lignes(d->'lignes', f.montant_ttc <> f.montant_ht)
    || public.doc_totaux(f.montant_ht, v_tva, f.montant_ttc, c.mention_tva, true)
    || case when coalesce(c.iban, '') <> '' then
         t || ';margin-top:18px"><tr><td style="border:1px solid #cbd2dc;padding:12px 14px">' || titre || 'RÈGLEMENT PAR VIREMENT</span><br>IBAN : <strong>' || public.h(c.iban) || '</strong><br><span style="font-size:9pt;color:#5d6779">Référence à indiquer : ' || public.h(f.numero) || '</span></td></tr></table>'
       else '' end
    || case when d->>'logement' = 'oui' then coalesce((select string_agg('<p style="margin:12px 0 0;font-size:8pt;color:#0b1220;line-height:1.4"><strong>TVA à ' || public.taux_fr((x->>'taux')::numeric)
         || ' % :</strong> « Par le règlement de la présente facture, le client certifie, en qualité de preneur de la prestation, que les travaux réalisés concernent des locaux à usage d''habitation achevés depuis plus de deux ans, '
         || 'qu''ils n''ont pas eu pour effet, sur une période de deux ans au plus, de concourir à la production d''un immeuble neuf au sens du 2° du 2 du I de l''article 257 du CGI, '
         || 'ni d''entraîner une augmentation de la surface de plancher des locaux existants supérieure à 10 %'
         || case when (x->>'taux')::numeric = 5.5 then ' et qu''ils ont la nature de travaux de rénovation énergétique' else '' end || '. »</p>', '' order by (x->>'taux')::numeric)
         from jsonb_array_elements(v_tva) x where (x->>'taux')::numeric in (5.5, 10)), '') else '' end
    || ligne || 'Paiement à ' || v_delai || ' jours. Pas d''escompte pour paiement anticipé.'
    || case when v_pro then ' En cas de retard, pénalités égales à trois fois le taux d''intérêt légal et indemnité forfaitaire de 40 € pour frais de recouvrement (articles L441-10 et D441-5 du Code de commerce).' else '' end
    || replace(public.doc_assurance(c.mentions, v_pro), '<br>', '</p>' || ligne)
    || '</p>');
end $function$
;

CREATE OR REPLACE FUNCTION public.preparer_demande(p_client uuid, p_demande uuid)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
      (d->>'montant_ht')::numeric, coalesce((d->>'taux_tva')::numeric, 0), q.reference, d->>'adresse');
    v_num := j->>'numero';
    if d ? 'tva' then
      update public.factures set details = d - 'email', taux_tva = (d->>'taux_tva')::numeric, montant_ttc = (d->>'montant_ttc')::numeric
       where client_id = p_client and type = 'client' and numero = v_num;
    end if;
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
end $function$
;

-- ---------------------------------------------------------------- Export comptable

-- Facture à plusieurs taux : la colonne « TVA % » donne chaque taux et sa base hors taxes, au lieu de rester vide.
do $$
declare
  v_def text := pg_get_functiondef('public.export_mensuel(uuid, date)'::regprocedure);
  v_avant text := 'case when f.taux_tva is null then '''' else public.taux_fr(f.taux_tva) end';
begin
  if position('jsonb_array_elements(f.details' in v_def) > 0 then return; end if;
  if position(v_avant in v_def) = 0 then raise exception 'export_mensuel a changé : à reprendre à la main'; end if;
  execute replace(v_def, v_avant, 'case when f.taux_tva is null then coalesce((select string_agg(public.taux_fr((x->>''taux'')::numeric) || '' sur '' || replace(x->>''base'', ''.'', '',''), '' + '' order by (x->>''taux'')::numeric) from jsonb_array_elements(f.details->''tva'') x), '''') else public.taux_fr(f.taux_tva) end');
end $$;

-- ---------------------------------------------------------------- Droits

revoke all on function public.lire_lignes(jsonb, text, text, text) from public, anon, authenticated;
revoke all on function public.doc_emetteur(public.clients) from public, anon, authenticated;
revoke all on function public.doc_lignes(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.doc_totaux(numeric, jsonb, numeric, text, boolean) from public, anon, authenticated;
revoke all on function public.doc_page(text) from public, anon, authenticated;
revoke all on function public.doc_assurance(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.document_devis(uuid, text) from public, anon, authenticated;

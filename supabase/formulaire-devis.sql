-- Onglet « Créer un devis » de l'espace client : l'artisan saisit son client, le travail, SON prix et la TVA.
-- Appliqué sur le projet Supabase (migrations « formulaire_devis » et « formulaire_devis_mise_en_page », 22/12/2026).
--
-- Trajet : page → demander_devis() → webhook Make du client (il ne reçoit que l'identifiant de la demande)
--          → preparer_devis_demande() → PDF → brouillon dans le Gmail de l'artisan → noter_devis_demande_pret().
--
-- Garde-fous :
--   * aucun prix ni taux inventé ou deviné : sans prix ou sans TVA, la demande est refusée ;
--   * rien n'est envoyé au client final : le devis arrive en brouillon, l'artisan relit et envoie ;
--   * une demande ne donne qu'un devis, même si le bouton est touché deux fois (p_demande->>'cle') ;
--   * après un échec, un nouvel essai reprend le même numéro de devis ;
--   * une copie Make ne peut lire que les demandes de son client (client et demande vérifiés ensemble).
-- L'adresse du webhook de chaque client est dans formulaires_devis, lisible par personne depuis la page.

create table if not exists public.formulaires_devis (
  client_id uuid primary key references public.clients (id) on delete cascade,
  webhook_url text not null
);
alter table public.formulaires_devis enable row level security;

create table if not exists public.demandes_devis (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  cle uuid not null,
  destinataire text not null,
  email text not null,
  designation text not null,
  montant_ht numeric not null check (montant_ht > 0),
  taux_tva numeric not null check (taux_tva in (0, 5.5, 10, 20)),
  statut text not null default 'recue' check (statut in ('recue', 'en_cours', 'prete', 'erreur')),
  numero text,
  cree_le timestamptz not null default now(),
  unique (client_id, cle)
);
create index if not exists demandes_devis_client_idx on public.demandes_devis (client_id, cree_le desc);
alter table public.demandes_devis enable row level security;
drop policy if exists "Client : lire ses demandes de devis" on public.demandes_devis;
create policy "Client : lire ses demandes de devis" on public.demandes_devis
  for select to authenticated using (client_id = (select auth.uid()));
drop policy if exists "Admin : lire les demandes de devis" on public.demandes_devis;
create policy "Admin : lire les demandes de devis" on public.demandes_devis
  for select to authenticated using ((select public.est_admin()));

-- L'onglet est-il branché pour le client connecté ?
create or replace function public.formulaire_devis_branche()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.formulaires_devis where client_id = auth.uid());
$$;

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
  v_trav text := trim(coalesce(p_demande->>'designation', ''));
  v_ht numeric := round(public.nombre_depuis_texte(p_demande->>'montant_ht'), 2);
  v_tva numeric := public.nombre_depuis_texte(p_demande->>'taux_tva');
begin
  if v_client is null then return json_build_object('ok', false, 'erreur', 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client;
  if not found then return json_build_object('ok', false, 'erreur', 'Compte non initialisé.'); end if;
  select webhook_url into v_url from public.formulaires_devis where client_id = v_client;
  if v_url is null then return json_build_object('ok', false, 'erreur', 'La création de devis n''est pas encore en service pour votre entreprise.'); end if;

  if v_dest = '' then return json_build_object('ok', false, 'champ', 'destinataire', 'erreur', 'Indiquez le nom de votre client.'); end if;
  if public.email_ok(v_mail) is distinct from v_mail then
    return json_build_object('ok', false, 'champ', 'email', 'erreur', 'L''adresse email de votre client n''est pas valable.');
  end if;
  if v_trav = '' then return json_build_object('ok', false, 'champ', 'designation', 'erreur', 'Décrivez le travail à faire.'); end if;
  if length(v_trav) > 2000 then return json_build_object('ok', false, 'champ', 'designation', 'erreur', 'La description est trop longue (2 000 caractères au plus).'); end if;
  if v_ht is null or v_ht <= 0 then
    return json_build_object('ok', false, 'champ', 'montant_ht', 'erreur', 'Indiquez votre prix hors taxes, par exemple 1250 ou 1250,50.');
  end if;
  if v_tva is null or v_tva not in (0, 5.5, 10, 20) then
    return json_build_object('ok', false, 'champ', 'taux_tva', 'erreur', 'Choisissez le taux de TVA.');
  end if;
  -- La TVA du devis doit être cohérente avec la mention choisie par l'artisan dans son questionnaire.
  if coalesce(c.mention_tva, '') ~* '(non applicable|293)' and v_tva <> 0 then
    return json_build_object('ok', false, 'champ', 'taux_tva', 'erreur', 'Votre entreprise est enregistrée sans TVA : le devis ne peut pas en facturer.');
  end if;
  if coalesce(c.mention_tva, '') !~* '(non applicable|293)' and v_tva = 0 then
    return json_build_object('ok', false, 'champ', 'taux_tva', 'erreur', 'Votre entreprise facture la TVA : choisissez un taux.');
  end if;
  begin
    v_cle := (p_demande->>'cle')::uuid;
  exception when others then v_cle := null;
  end;
  if v_cle is null then return json_build_object('ok', false, 'erreur', 'Demande incomplète. Rechargez la page et recommencez.'); end if;

  perform pg_advisory_xact_lock(hashtext('demande_devis:' || v_client::text));
  select id, statut into v_id, v_statut from public.demandes_devis where client_id = v_client and cle = v_cle for update;
  if v_id is not null and v_statut <> 'erreur' then return json_build_object('ok', true, 'id', v_id); end if;

  if v_id is null then
    if (select count(*) from public.demandes_devis where client_id = v_client and cree_le > now() - interval '1 day') >= 50 then
      return json_build_object('ok', false, 'erreur', 'Limite de 50 devis par jour atteinte. Réessayez demain ou contactez-nous.');
    end if;
    insert into public.demandes_devis (client_id, cle, destinataire, email, designation, montant_ht, taux_tva)
      values (v_client, v_cle, v_dest, v_mail, v_trav, v_ht, v_tva) returning id into v_id;
  else
    update public.demandes_devis
       set destinataire = v_dest, email = v_mail, designation = v_trav, montant_ht = v_ht, taux_tva = v_tva, statut = 'recue'
     where id = v_id;
  end if;

  perform net.http_post(url := v_url, body := jsonb_build_object('demande', v_id),
    headers := '{"Content-Type":"application/json"}'::jsonb);
  return json_build_object('ok', true, 'id', v_id);
end $$;

-- Appelée par Make. Crée (ou reprend) le devis en « brouillon » et renvoie le mail court et le document à mettre en PDF.
-- Numéro, montants et suivi : creer_devis_brouillon, comme le modèle Make. Le document reprend la mise en page
-- « ardoise » du devis prospect (tableaux simples), qui sort proprement de la conversion Drive → PDF.
create or replace function public.preparer_devis_demande(p_client uuid, p_demande uuid)
returns json
language plpgsql
security definer
set search_path = ''
as $$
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
    ||   coalesce('<br>' || public.h_br(nullif(c.adresse, '')), '') || coalesce('<br>Tél. ' || public.h(nullif(c.telephone, '')), '')
    ||   coalesce('<br><span style="color:#5d6779">SIREN ' || public.h(nullif(c.siren, '')) || '</span>', '') || '</td>'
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
end $$;

create or replace function public.noter_devis_demande_pret(p_client uuid, p_demande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_num text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update public.demandes_devis set statut = 'prete'
   where id = p_demande and client_id = p_client and statut = 'en_cours' returning numero into v_num;
  if not found then return; end if;
  perform public.enregistrer_passage(p_client, 'Brouillon de devis', 'devis', 0.5, 0, 'actif', null, 'Brouillon de devis préparé : ' || v_num);
end $$;

-- Échec d'une étape : la page l'affiche et l'artisan peut réessayer. Renvoie l'alerte à envoyer (voir alerte_erreur).
create or replace function public.echec_devis_demande(p_client uuid, p_demande uuid, p_etape text, p_detail text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update public.demandes_devis set statut = 'erreur'
   where id = p_demande and client_id = p_client and statut in ('recue', 'en_cours');
  if not found then return json_build_object('envoyer', false); end if;
  perform public.enregistrer_passage(p_client, 'Brouillon de devis', null, 0, 0, 'erreur', left(p_etape, 120), null);
  return public.alerte_erreur(p_client, 'Brouillon de devis', p_etape, p_detail);
end $$;

-- Droits : la page n'accède qu'à ses deux fonctions et à la lecture de ses demandes.
revoke all on public.formulaires_devis from anon, authenticated;
revoke all on public.demandes_devis from anon, authenticated;
grant select on public.demandes_devis to authenticated;
revoke execute on function public.formulaire_devis_branche() from public, anon;
revoke execute on function public.demander_devis(jsonb) from public, anon;
grant execute on function public.formulaire_devis_branche() to authenticated;
grant execute on function public.demander_devis(jsonb) to authenticated;
revoke execute on function public.preparer_devis_demande(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.noter_devis_demande_pret(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.echec_devis_demande(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.preparer_devis_demande(uuid, uuid) to service_role;
grant execute on function public.noter_devis_demande_pret(uuid, uuid) to service_role;
grant execute on function public.echec_devis_demande(uuid, uuid, text, text) to service_role;

-- Les demandes figurent dans les deux exports de données (client et administrateur).
do $maj$
declare v_def text;
begin
  v_def := pg_get_functiondef('public.exporter_client(uuid)'::regprocedure);
  if v_def not like '%demandes_devis%' then
    execute replace(v_def, $a$'factures', coalesce($a$,
      $b$'demandes_devis', coalesce((select json_agg(t) from public.demandes_devis t where t.client_id = p_client), '[]'::json),
    'factures', coalesce($b$);
  end if;
  v_def := pg_get_functiondef('public.exporter_mes_donnees()'::regprocedure);
  if v_def not like '%demandes_devis%' then
    execute replace(v_def, $a$'factures', coalesce($a$,
      $b$'demandes_devis', coalesce((select json_agg(t) from public.demandes_devis t where t.client_id = p), '[]'::json),
    'factures', coalesce($b$);
  end if;
end $maj$;

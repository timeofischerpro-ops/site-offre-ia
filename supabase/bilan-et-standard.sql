-- Bilan mensuel chiffré et standard téléphonique (appels manqués)
-- Fonctions réservées à service_role (appelées par les scénarios Make). Aucun secret ici.
-- Appliqué en production le 18/12/2026 (migration bilan_mensuel_et_standard), après tests
-- dans une transaction annulée.

-- ---------------------------------------------------------------------------
-- 1. Dates de signature et de paiement (pour compter ce qui a été obtenu dans le mois)
-- ---------------------------------------------------------------------------
alter table public.devis    add column if not exists signe_le date;
alter table public.factures add column if not exists payee_le date;

create or replace function public.trg_devis_signe_le() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.statut = 'signe' then
    if tg_op = 'INSERT' or old.statut is distinct from 'signe' then
      new.signe_le := coalesce(new.signe_le, public.aujourdhui());
    end if;
  else
    new.signe_le := null;
  end if;
  return new;
end $$;

create or replace function public.trg_facture_payee_le() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.statut = 'payee' then
    if tg_op = 'INSERT' or old.statut is distinct from 'payee' then
      new.payee_le := coalesce(new.payee_le, public.aujourdhui());
    end if;
  else
    new.payee_le := null;
  end if;
  return new;
end $$;

create or replace trigger devis_signe_le before insert or update of statut on public.devis
  for each row execute function public.trg_devis_signe_le();
create or replace trigger facture_payee_le before insert or update of statut on public.factures
  for each row execute function public.trg_facture_payee_le();

-- ---------------------------------------------------------------------------
-- 2. Standard téléphonique : tables
-- ---------------------------------------------------------------------------
-- Lien du formulaire « Votre demande » du client (lien prérempli, NUMERO = numéro de l'appelant)
alter table public.clients add column if not exists lien_demande_appel text;
-- Message d'excuse réglable par l'artisan, repris dans le SMS (vide = texte par défaut)
alter table public.clients add column if not exists message_absence text;

create table if not exists public.appels_manques (
  id          bigint generated always as identity primary key,
  client_id   uuid not null references public.clients(id) on delete cascade,
  numero      text not null,
  appele_le   timestamptz not null default now(),
  sms_envoye  boolean not null default false,
  motif       text
);
create index if not exists appels_manques_client_date on public.appels_manques (client_id, appele_le desc);

create table if not exists public.demandes_appel (
  id              bigint generated always as identity primary key,
  client_id       uuid not null references public.clients(id) on delete cascade,
  recue_le        timestamptz not null default now(),
  nom             text,
  telephone       text,
  commune         text,
  besoin          text,
  urgence_client  text,
  rappel          text,
  priorite        text not null check (priorite in ('urgent','normal','devis')),
  resume          text,
  appel_id        bigint references public.appels_manques(id) on delete set null,
  traitee         boolean not null default false,
  traitee_le      date
);
create index if not exists demandes_appel_client_date on public.demandes_appel (client_id, recue_le desc);

alter table public.appels_manques enable row level security;
alter table public.demandes_appel enable row level security;
do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'appels_manques') then
    create policy "Client : lire ses appels manqués" on public.appels_manques for select to authenticated
      using (client_id = (select auth.uid()));
    create policy "Admin : lire les appels manqués" on public.appels_manques for select to authenticated
      using (public.est_admin());
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'demandes_appel') then
    create policy "Client : lire ses demandes" on public.demandes_appel for select to authenticated
      using (client_id = (select auth.uid()));
    create policy "Admin : lire les demandes" on public.demandes_appel for select to authenticated
      using (public.est_admin());
  end if;
end $p$;
revoke all on public.appels_manques, public.demandes_appel from anon;
revoke insert, update, delete, truncate, trigger, references on public.appels_manques, public.demandes_appel from authenticated;

-- Numéro au format national (0X XX XX XX XX) ; null si inexploitable (masqué, trop court)
create or replace function public.tel_fr(p text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select case
    when d ~ '^33[1-9][0-9]{8}$' then '0' || substr(d, 3)
    when d ~ '^0[1-9][0-9]{8}$'  then d
    else null end
  from (select regexp_replace(regexp_replace(coalesce(p,''), '^\s*00', ''), '[^0-9]', '', 'g') as d) s
$$;

create or replace function public.tel_affiche(p text) returns text
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(regexp_replace(public.tel_fr(p), '^(..)(..)(..)(..)(..)$', '\1 \2 \3 \4 \5'), coalesce(p,''))
$$;

-- ---------------------------------------------------------------------------
-- 3. Appel manqué reçu (MacroDroid sur Android, ou numéro virtuel) : texte du SMS
--    envoyer = false si numéro masqué, lien non réglé, ou déjà prévenu dans les 2 dernières heures
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_appel_manque(p_client uuid, p_numero text)
returns json language plpgsql set search_path = public as $$
declare c clients%rowtype; v_tel text; v_motif text; v_lien text; v_sms text; v_id bigint;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false, 'motif', 'client inconnu'); end if;
  v_tel := public.tel_fr(p_numero);
  v_lien := nullif(trim(coalesce(c.lien_demande_appel,'')), '');
  if v_tel is null then v_motif := 'numéro masqué ou invalide';
  elsif v_tel !~ '^0[67]' then v_motif := 'numéro fixe : pas de SMS possible';
  elsif exists (select 1 from appels_manques where client_id = p_client and numero = v_tel and sms_envoye and appele_le > now() - interval '2 hours')
    then v_motif := 'déjà prévenu il y a moins de 2 heures';
  elsif exists (select 1 from demandes_appel where client_id = p_client and public.tel_fr(telephone) = v_tel and recue_le > now() - interval '24 hours')
    then v_motif := 'demande déjà reçue aujourd''hui';
  end if;

  insert into appels_manques (client_id, numero, sms_envoye, motif)
    values (p_client, coalesce(v_tel, left(coalesce(p_numero,'masqué'), 30)), v_motif is null, v_motif)
    returning id into v_id;

  if v_motif is not null then
    return json_build_object('envoyer', false, 'motif', v_motif, 'appel_id', v_id);
  end if;
  -- SMS d'excuse : l'appelant répond directement par SMS (formulaire facultatif, seulement si un lien est réglé)
  v_sms := 'Bonjour' || coalesce(', ici ' || nullif(trim(c.nom_entreprise),''), '') || '. ' ||
           coalesce(nullif(trim(c.message_absence),''), 'Désolé, je ne suis pas disponible.') ||
           ' Quelle est votre demande ? Répondez simplement à ce SMS, je vous rappelle dès que possible.' ||
           coalesce(' Vous pouvez aussi la décrire ici : ' || replace(v_lien, 'NUMERO', replace(public.tel_affiche(v_tel), ' ', '+')), '');
  return json_build_object('envoyer', true, 'appel_id', v_id, 'numero', v_tel,
    'numero_international', '+33' || substr(v_tel, 2), 'sms', v_sms);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Demande reçue par le formulaire, classée par Claude : enregistrement + mail d'alerte
--    Priorité : urgent si Claude OU l'appelant dit urgent (on ne rate jamais une urgence)
-- ---------------------------------------------------------------------------
create or replace function public.priorite_demande(p_claude text, p_urgence_client text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case
    when coalesce(p_claude,'') ~* 'urgent' or coalesce(p_urgence_client,'') ~* 'urgent' then 'urgent'
    when coalesce(p_claude,'') ~* 'devis' then 'devis'
    when coalesce(p_claude,'') ~* 'normal' then 'normal'
    when coalesce(p_urgence_client,'') ~* 'devis' then 'devis'
    else 'normal' end
$$;

create or replace function public.enregistrer_demande_appel(
  p_client uuid, p_nom text, p_telephone text, p_commune text, p_besoin text,
  p_urgence text default null, p_rappel text default null, p_priorite text default null, p_resume text default null)
returns json language plpgsql set search_path = public as $$
declare c clients%rowtype; v_prio text; v_id bigint; v_tel text; v_appel bigint; dest text;
  v_nom text; v_besoin text; v_resume text; v_couleur text; v_label text; v_corps text; ligne text;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('ok', false, 'erreur', 'client inconnu'); end if;
  v_nom := left(coalesce(nullif(trim(p_nom),''), 'Appelant ' || public.tel_affiche(p_telephone)), 120);
  v_besoin := left(coalesce(trim(p_besoin),''), 2000);
  v_resume := left(nullif(trim(regexp_replace(coalesce(p_resume,''), '[[:cntrl:]]+', ' ', 'g')),''), 300);
  v_prio := public.priorite_demande(p_priorite, p_urgence);
  v_tel := public.tel_fr(p_telephone);
  select id into v_appel from appels_manques
    where client_id = p_client and numero = v_tel and appele_le > now() - interval '24 hours'
    order by appele_le desc limit 1;

  insert into demandes_appel (client_id, nom, telephone, commune, besoin, urgence_client, rappel, priorite, resume, appel_id)
  values (p_client, v_nom, left(coalesce(v_tel, p_telephone, ''), 30), left(p_commune, 120), v_besoin,
          left(p_urgence, 120), left(p_rappel, 120), v_prio, v_resume, v_appel)
  returning id into v_id;

  if v_prio = 'urgent' then
    perform public.enregistrer_email_urgent(p_client, left(v_nom || ' – ' || public.tel_affiche(p_telephone), 120),
                                            left('Appel manqué : ' || coalesce(v_resume, v_besoin), 200));
  end if;
  perform public.enregistrer_passage(p_client, 'Standard – appels manqués', 'emails', 0.1, 0, 'actif', null,
    left('Demande reçue après un appel manqué : ' || v_nom || ' (' || v_prio || ')', 300));

  v_label := case v_prio when 'urgent' then 'URGENT' when 'devis' then 'Demande de devis' else 'À rappeler' end;
  v_couleur := case v_prio when 'urgent' then '#b42318' when 'devis' then '#0a7d57' else '#0b1220' end;
  ligne := '<tr><td style="padding:7px 10px;background:#f3f5f7;width:34%%">%s</td><td style="padding:7px 10px;border-bottom:1px solid #e3e8ee">%s</td></tr>';
  v_corps :=
    '<p style="margin:0 0 14px">Priorité : <b style="color:' || v_couleur || '">' || v_label || '</b></p>' ||
    case when v_resume is not null then '<p style="margin:0 0 14px">' || public.h(v_resume) || '</p>' else '' end ||
    '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">' ||
    format(ligne, 'Nom', public.h(v_nom)) ||
    format(ligne, 'Téléphone', case when v_tel is not null
        then '<a href="tel:+33' || substr(v_tel,2) || '" style="color:#0b1220;font-weight:700">' || public.tel_affiche(v_tel) || '</a>'
        else public.h(p_telephone) end) ||
    case when nullif(trim(p_commune),'') is not null then format(ligne, 'Commune', public.h(p_commune)) else '' end ||
    format(ligne, 'Besoin', replace(public.h(v_besoin), E'\n', '<br>')) ||
    case when nullif(trim(p_urgence),'') is not null then format(ligne, 'Urgence (appelant)', public.h(p_urgence)) else '' end ||
    format(ligne, 'Rappel souhaité', public.h(coalesce(nullif(p_rappel,''),'Peu importe'))) ||
    '</table>';
  dest := coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact));
  return json_build_object('ok', true, 'id', v_id, 'priorite', v_prio, 'libelle', v_label,
    'resume', coalesce(v_resume, left(v_besoin, 200)), 'email', dest,
    'objet', case v_prio when 'urgent' then '[URGENT] ' else '' end || 'Demande après appel manqué – ' || v_nom,
    'html', public.mail_interne('Nouvelle demande : ' || v_label, v_corps));
end $$;

-- ---------------------------------------------------------------------------
-- 4 bis. Réponse de l'appelant par SMS (sans formulaire)
--    Acceptée seulement si ce numéro a reçu le SMS d'excuse dans les 48 dernières heures
--    (les autres SMS de l'artisan ne sont ni enregistrés ni triés).
--    Un 2e SMS dans les 2 heures complète la même demande, sans nouvelle alerte.
-- ---------------------------------------------------------------------------
create or replace function public.enregistrer_reponse_sms(
  p_client uuid, p_numero text, p_texte text, p_priorite text default null, p_resume text default null)
returns json language plpgsql set search_path = public as $$
declare v_tel text; d demandes_appel%rowtype; r json;
begin
  v_tel := public.tel_fr(p_numero);
  if v_tel is null or not exists (select 1 from appels_manques where client_id = p_client and numero = v_tel
                                  and sms_envoye and appele_le > now() - interval '48 hours') then
    return json_build_object('accepte', false, 'alerter', false);
  end if;
  select * into d from demandes_appel where client_id = p_client and public.tel_fr(telephone) = v_tel
    and recue_le > now() - interval '2 hours' order by recue_le desc limit 1;
  if found then
    update demandes_appel set besoin = left(coalesce(besoin,'') || E'\n' || coalesce(trim(p_texte),''), 2000),
      priorite = case when public.priorite_demande(p_priorite, null) = 'urgent' then 'urgent' else priorite end
      where id = d.id;
    return json_build_object('accepte', true, 'alerter', false, 'id', d.id);
  end if;
  r := public.enregistrer_demande_appel(p_client, null, v_tel, null, p_texte, null, null, p_priorite, p_resume);
  return (r::jsonb || jsonb_build_object('accepte', true, 'alerter', r->>'email' is not null))::json;
end $$;
revoke all on function public.enregistrer_reponse_sms(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.enregistrer_reponse_sms(uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Bilan mensuel chiffré (mois précédent par défaut)
-- ---------------------------------------------------------------------------
create or replace function public.mois_fr(d date) returns text
language sql immutable set search_path = public, pg_temp as $$
  select (array['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'])[extract(month from d)::int]
         || ' ' || extract(year from d)::int
$$;

create or replace function public.bilan_mensuel_chiffres(p_client uuid, p_mois date default null)
returns json language plpgsql stable set search_path = public as $$
declare d date := date_trunc('month', coalesce(p_mois, public.aujourdhui() - interval '1 month'))::date;
        f date; r json;
begin
  f := (d + interval '1 month')::date;
  select json_build_object(
    'mois', d,
    'heures', (select coalesce(sum(heures),0) from heures_bloc where client_id = p_client and mois = d),
    'heures_cumul', (select coalesce(sum(heures),0) from heures_bloc where client_id = p_client and mois <= d),
    'emails_tries', (select coalesce(sum(nombre),0) from emails_tries where client_id = p_client and semaine_debut >= d and semaine_debut < f),
    'devis_envoyes', (select count(*) from devis where client_id = p_client and date_envoi >= d and date_envoi < f),
    'devis_relances', (select count(*) from devis where client_id = p_client and derniere_relance >= d and derniere_relance < f),
    'devis_signes', (select count(*) from devis where client_id = p_client and signe_le >= d and signe_le < f),
    'devis_signes_apres_relance', (select count(*) from devis where client_id = p_client and signe_le >= d and signe_le < f and nb_relances > 0),
    'montant_signe_apres_relance', (select coalesce(sum(montant_ttc),0) from devis where client_id = p_client and signe_le >= d and signe_le < f and nb_relances > 0),
    'factures_relancees', (select count(*) from factures where client_id = p_client and type = 'client' and derniere_relance >= d and derniere_relance < f),
    'factures_payees_apres_relance', (select count(*) from factures where client_id = p_client and type = 'client' and payee_le >= d and payee_le < f and nb_relances > 0),
    'montant_recupere', (select coalesce(sum(montant_ttc),0) from factures where client_id = p_client and type = 'client' and payee_le >= d and payee_le < f and nb_relances > 0),
    'impayes_en_cours', (select count(*) from factures where client_id = p_client and type = 'client' and statut = 'retard'),
    'montant_impaye', (select coalesce(sum(montant_ttc),0) from factures where client_id = p_client and type = 'client' and statut = 'retard'),
    'appels_manques', (select count(*) from appels_manques where client_id = p_client and appele_le >= d and appele_le < f),
    'demandes_recues', (select count(*) from demandes_appel where client_id = p_client and recue_le >= d and recue_le < f),
    'demandes_urgentes', (select count(*) from demandes_appel where client_id = p_client and recue_le >= d and recue_le < f and priorite = 'urgent')
  ) into r;
  return r;
end $$;

create or replace function public.bilan_mensuel(p_client uuid, p_mois date default null)
returns json language plpgsql set search_path = public as $$
declare c clients%rowtype; k json; v_mois text; v_h numeric; v_corps text; v_lignes text := ''; v_tete text;
  ligne text := '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">%s</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700%s">%s</td></tr>';
  function_h text; function_rien boolean;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('email', null); end if;
  k := public.bilan_mensuel_chiffres(p_client, p_mois);
  v_mois := public.mois_fr((k->>'mois')::date);
  v_h := (k->>'heures')::numeric;
  function_h := replace(trim(trailing '.' from trim(trailing '0' from to_char(round(v_h,1),'FM99990.0'))),'.',',');

  if (k->>'emails_tries')::int > 0 then v_lignes := v_lignes || format(ligne, 'Emails triés et préparés', '', k->>'emails_tries'); end if;
  if (k->>'devis_envoyes')::int > 0 then v_lignes := v_lignes || format(ligne, 'Devis envoyés', '', k->>'devis_envoyes'); end if;
  if (k->>'devis_relances')::int > 0 then v_lignes := v_lignes || format(ligne, 'Devis relancés', '', k->>'devis_relances'); end if;
  if (k->>'devis_signes')::int > 0 then v_lignes := v_lignes || format(ligne, 'Devis signés', '', k->>'devis_signes'); end if;
  if (k->>'devis_signes_apres_relance')::int > 0 then
    v_lignes := v_lignes || format(ligne, 'dont signés après une relance', ';color:#0a7d57',
      (k->>'devis_signes_apres_relance') || coalesce(' (' || public.eur_ou_null(nullif((k->>'montant_signe_apres_relance')::numeric,0)) || ')', ''));
  end if;
  if (k->>'factures_relancees')::int > 0 then v_lignes := v_lignes || format(ligne, 'Factures impayées relancées', '', k->>'factures_relancees'); end if;
  if (k->>'factures_payees_apres_relance')::int > 0 then
    v_lignes := v_lignes || format(ligne, 'Montant encaissé après relance', ';color:#0a7d57',
      coalesce(public.eur_ou_null((k->>'montant_recupere')::numeric), '0 €') || ' (' || (k->>'factures_payees_apres_relance') || ' facture' || case when (k->>'factures_payees_apres_relance')::int > 1 then 's' else '' end || ')');
  end if;
  if (k->>'appels_manques')::int > 0 or (k->>'demandes_recues')::int > 0 then
    v_lignes := v_lignes || format(ligne, 'Appels manqués rattrapés (demandes reçues)', '',
      (k->>'demandes_recues') || ' sur ' || greatest((k->>'appels_manques')::int, (k->>'demandes_recues')::int));
  end if;
  function_rien := v_lignes = '' and v_h = 0;
  if (k->>'impayes_en_cours')::int > 0 then
    v_lignes := v_lignes || format(ligne, 'Factures encore impayées aujourd''hui', ';color:#b45309',
      (k->>'impayes_en_cours') || coalesce(' (' || public.eur_ou_null(nullif((k->>'montant_impaye')::numeric,0)) || ')', ''));
  end if;

  v_tete := case when v_h > 0 then
      '<p style="margin:0 0 6px">En ' || v_mois || ', vos automatisations vous ont fait gagner environ</p>' ||
      '<p style="margin:0 0 4px;font-size:30px;font-weight:700;color:#0a7d57">' || function_h || ' h</p>' ||
      '<p style="margin:0 0 16px;font-size:13px;color:#52606d">soit à peu près ' ||
        replace(trim(trailing '.' from trim(trailing '0' from to_char(round(v_h / 7, 1),'FM9990.0'))),'.',',') ||
        ' journée' || case when v_h / 7 >= 2 then 's' else '' end || ' de travail de bureau (estimation sur la base du temps moyen de chaque tâche).</p>'
    else '<p style="margin:0 0 16px">Voici le bilan de ' || v_mois || '.</p>' end;

  v_corps := v_tete ||
    case when v_lignes <> '' then '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">' || v_lignes || '</table>' else '' end ||
    case when function_rien then '<p style="margin:0">Peu d''activité ce mois-ci : rien de particulier à signaler.</p>' else '' end ||
    case when (k->>'heures_cumul')::numeric > v_h then
      '<p style="margin:16px 0 0;font-size:13px;color:#52606d">Depuis la mise en service : environ ' ||
      replace(trim(trailing '.' from trim(trailing '0' from to_char(round((k->>'heures_cumul')::numeric,1),'FM99990.0'))),'.',',') || ' h gagnées.</p>'
    else '' end;

  perform public.enregistrer_passage(p_client, 'Bilan mensuel', null, 0, 0, 'actif', null, 'Bilan mensuel envoyé : ' || v_mois);
  return json_build_object('email', public.email_ok(c.email_contact), 'objet', 'Votre bilan de ' || v_mois,
    'html', public.mail_interne('Votre bilan de ' || v_mois, v_corps), 'chiffres', k);
end $$;

-- ---------------------------------------------------------------------------
-- 6. Droits : service_role seulement (Make)
-- ---------------------------------------------------------------------------
revoke all on function public.enregistrer_appel_manque(uuid, text) from public, anon, authenticated;
revoke all on function public.enregistrer_demande_appel(uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.bilan_mensuel(uuid, date) from public, anon, authenticated;
revoke all on function public.bilan_mensuel_chiffres(uuid, date) from public, anon, authenticated;
grant execute on function public.enregistrer_appel_manque(uuid, text) to service_role;
grant execute on function public.enregistrer_demande_appel(uuid, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.bilan_mensuel(uuid, date) to service_role;
grant execute on function public.bilan_mensuel_chiffres(uuid, date) to service_role;

-- ---------------------------------------------------------------------------
-- 7. Exports RGPD (client et admin) : ajouter les deux nouvelles tables
-- ---------------------------------------------------------------------------
do $m$
declare d text; n text; v text;
begin
  foreach v in array array['p_client', 'p'] loop
    if v = 'p_client' then d := pg_get_functiondef('public.exporter_client(uuid)'::regprocedure);
    else d := pg_get_functiondef('public.exporter_mes_donnees()'::regprocedure); end if;
    if position('demandes_appel' in d) > 0 then continue; end if;
    n := replace(d,
      format('''alertes_erreurs'', coalesce((select json_agg(t) from public.alertes_erreurs t where t.client_id = %s), ''[]''::json)', v),
      format('''alertes_erreurs'', coalesce((select json_agg(t) from public.alertes_erreurs t where t.client_id = %1$s), ''[]''::json),' || E'\n    ' ||
             '''appels_manques'', coalesce((select json_agg(t) from public.appels_manques t where t.client_id = %1$s), ''[]''::json),' || E'\n    ' ||
             '''demandes_appel'', coalesce((select json_agg(t) from public.demandes_appel t where t.client_id = %1$s), ''[]''::json)', v));
    if n = d then raise exception 'Export % : ligne alertes_erreurs introuvable', v; end if;
    execute n;
  end loop;
end $m$;

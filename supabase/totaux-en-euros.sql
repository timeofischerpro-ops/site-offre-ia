-- Totaux en euros (25/12/2026, demande du propriétaire) : tableau de bord, point du matin,
-- rapport hebdomadaire, bilan mensuel et chatbot de l'espace client.
-- À lancer après tous les autres fichiers SQL. Peut être relancé sans risque.
--
-- Un seul calcul pour tout (totaux_euros), pour que la page et les mails donnent les mêmes montants.
-- Montants TTC. Brouillons, lignes archivées et factures fournisseurs non comptés.
--   devis envoyés = date d'envoi dans la période (quel que soit leur sort ensuite)
--   devis signés  = date de signature dans la période
--   facturé       = date d'émission dans la période ; encaissé = date de paiement dans la période
--   attente, a_encaisser, retard = situation du jour, sans période

-- Droits de l'appelant (pas de security definer) : un client ne lit que ses lignes, l'admin les lit toutes.
create or replace function public.totaux_euros(p_client uuid, p_debut date, p_fin date)
returns json
language sql
stable
set search_path to 'public', 'pg_temp'
as $function$
  with d as (
    select statut, coalesce(montant_ttc, 0) as m, date_envoi, signe_le, reponse_le
      from devis where client_id = p_client and not archive and statut <> 'brouillon'
  ), f as (
    select statut, coalesce(montant_ttc, 0) as m, date_emission, payee_le
      from factures where client_id = p_client and not archive and statut <> 'brouillon' and type = 'client'
  ), dt as (
    select count(*) as nb,
           count(*) filter (where date_envoi between p_debut and p_fin) as env_n,
           coalesce(sum(m) filter (where date_envoi between p_debut and p_fin), 0) as env,
           count(*) filter (where statut = 'signe' and signe_le between p_debut and p_fin) as sig_n,
           coalesce(sum(m) filter (where statut = 'signe' and signe_le between p_debut and p_fin), 0) as sig,
           count(*) filter (where statut = 'envoye' and reponse_le is null) as att_n,
           coalesce(sum(m) filter (where statut = 'envoye' and reponse_le is null), 0) as att
      from d
  ), ft as (
    select count(*) as nb,
           count(*) filter (where date_emission between p_debut and p_fin) as fac_n,
           coalesce(sum(m) filter (where date_emission between p_debut and p_fin), 0) as fac,
           count(*) filter (where statut = 'payee' and payee_le between p_debut and p_fin) as enc_n,
           coalesce(sum(m) filter (where statut = 'payee' and payee_le between p_debut and p_fin), 0) as enc,
           count(*) filter (where statut in ('en_attente', 'retard')) as due_n,
           coalesce(sum(m) filter (where statut in ('en_attente', 'retard')), 0) as due,
           count(*) filter (where statut = 'retard') as ret_n,
           coalesce(sum(m) filter (where statut = 'retard'), 0) as ret
      from f
  )
  select json_build_object(
    'debut', p_debut, 'fin', p_fin, 'a_devis', dt.nb > 0, 'a_factures', ft.nb > 0,
    'devis_envoyes_nb', dt.env_n, 'devis_envoyes', dt.env,
    'devis_signes_nb', dt.sig_n, 'devis_signes', dt.sig,
    'devis_attente_nb', dt.att_n, 'devis_attente', dt.att,
    'facture_nb', ft.fac_n, 'facture', ft.fac,
    'encaisse_nb', ft.enc_n, 'encaisse', ft.enc,
    'a_encaisser_nb', ft.due_n, 'a_encaisser', ft.due,
    'retard_nb', ft.ret_n, 'retard', ft.ret)
  from dt, ft
$function$;

-- Tableau « Vos montants » des mails. p_t2 : deuxième colonne facultative (la semaine, puis le mois).
-- Vide si le client n'a encore ni devis envoyé ni facture émise.
create or replace function public.totaux_html(p_titre text, p_t json, p_col1 text default null, p_t2 json default null, p_col2 text default null)
returns text
language plpgsql
immutable
set search_path to 'public', 'pg_temp'
as $function$
declare
  v text := ''; l record;
  td text := 'padding:8px 0;border-bottom:1px solid #e3e8ee';
  n_col int := case when p_t2 is null then 2 else 3 end;
begin
  if not (p_t->>'a_devis')::boolean and not (p_t->>'a_factures')::boolean then return ''; end if;
  for l in
    select * from (values
      (1, 'a_devis', 'devis_envoyes', 'Devis envoyés', true, '#0b1220'),
      (2, 'a_devis', 'devis_signes', 'Devis signés', true, '#0a7d57'),
      (3, 'a_factures', 'facture', 'Total facturé', true, '#0b1220'),
      (4, 'a_factures', 'encaisse', 'Encaissé', true, '#0a7d57'),
      (5, 'a_devis', 'devis_attente', 'Devis en attente de réponse, aujourd''hui', false, '#0b1220'),
      (6, 'a_factures', 'a_encaisser', 'Reste à encaisser, aujourd''hui', false, '#0b1220'),
      (7, 'a_factures', 'retard', 'dont en retard', false, '#b45309')
    ) as x(rang, si, cle, libelle, periode, couleur)
    order by rang
  loop
    continue when not (p_t->>l.si)::boolean;
    continue when l.cle = 'retard' and (p_t->>'retard_nb')::int = 0;
    v := v || '<tr><td style="' || td || '">' || l.libelle
      || case when l.periode and p_t2 is not null then '' else ' (' || (p_t->>(l.cle || '_nb')) || ')' end || '</td>'
      || case when l.periode and p_t2 is not null then
           '<td style="' || td || ';padding-left:8px;text-align:right;white-space:nowrap;font-weight:700;color:' || l.couleur || '">' || public.eur((p_t->>l.cle)::numeric) || '</td>'
           || '<td style="' || td || ';padding-left:12px;text-align:right;white-space:nowrap;font-weight:700;color:' || l.couleur || '">' || public.eur((p_t2->>l.cle)::numeric) || '</td>'
         else
           '<td colspan="' || (n_col - 1) || '" style="' || td || ';padding-left:8px;text-align:right;white-space:nowrap;font-weight:700;color:' || l.couleur || '">' || public.eur((p_t->>l.cle)::numeric) || '</td>'
         end || '</tr>';
  end loop;
  return '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">' || public.h(p_titre) || '</h2>'
    || '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">'
    || case when p_t2 is not null then '<tr><td></td><td style="padding:4px 0 4px 8px;text-align:right;font-size:12px;color:#52606d">' || public.h(p_col1)
         || '</td><td style="padding:4px 0 4px 12px;text-align:right;font-size:12px;color:#52606d">' || public.h(p_col2) || '</td></tr>' else '' end
    || v || '</table>'
    || '<p style="margin:6px 0 0;font-size:12px;color:#7a8794">Montants TTC, d''après les devis et factures suivis dans votre espace client.</p>';
end $function$;

revoke all on function public.totaux_euros(uuid, date, date) from public, anon;
grant execute on function public.totaux_euros(uuid, date, date) to authenticated, service_role;
revoke all on function public.totaux_html(text, json, text, json, text) from public, anon, authenticated;
grant execute on function public.totaux_html(text, json, text, json, text) to service_role;

-- Corrections des fonctions longues, à partir de la version en base.
create or replace function pg_temp.corriger(p_fonction text, p_avant text, p_apres text)
returns void language plpgsql as $f$
declare v_def text;
begin
  select pg_get_functiondef(p.oid) into strict v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_fonction;
  if strpos(v_def, p_apres) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, p_avant, ''))) <> length(p_avant) then
    raise exception 'Passage introuvable ou en double dans % : %', p_fonction, left(p_avant, 80);
  end if;
  execute replace(v_def, p_avant, p_apres);
end $f$;

-- Point du matin : du 1er du mois à aujourd'hui, juste après les trois compteurs.
select pg_temp.corriger('preparer_point_du_matin',
  $a$     '</tr></table>' ||
     case when n_urg > 0$a$,
  $b$     '</tr></table>' ||
     public.totaux_html('Vos montants en ' || public.mois_fr(v_jour), public.totaux_euros(p_client, date_trunc('month', v_jour)::date, v_jour)) ||
     case when n_urg > 0$b$);

-- Rapport hebdomadaire (lundi) : les 7 jours finis la veille, sans recompter le jour même la semaine suivante.
create or replace function public.rapport_hebdo(p_client uuid)
returns json
language plpgsql
set search_path to 'public'
as $function$
declare
  c clients%rowtype; v_jour date := public.aujourdhui(); v_debut date := v_jour - 7; v_fin date := v_jour - 1;
  v_mois date := date_trunc('month', v_fin)::date;
  v_mails integer; v_h numeric; v_lignes text; v_corps text;
begin
  select * into c from clients where id = p_client;
  select coalesce(sum(nombre),0) into v_mails from emails_tries where client_id = p_client and not archive
     and semaine_debut >= date_trunc('week', v_debut)::date and semaine_debut < date_trunc('week', v_jour)::date;
  select coalesce(sum(heures),0) into v_h from heures_bloc where client_id = p_client and not archive and mois = v_mois;
  select coalesce(string_agg('<li style="margin:3px 0">' || public.h(texte) || '</li>', '' order by date_evt desc), '')
    into v_lignes from (select texte, date_evt from activite where client_id = p_client and not archive
      and date_evt >= now() - interval '7 days' order by date_evt desc limit 8) a;

  v_corps :=
    '<p style="margin:0 0 14px">Du ' || public.date_fr(v_debut) || ' au ' || public.date_fr(v_fin) || '.</p>' ||
    '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Emails triés</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700">' || v_mails || '</td></tr>' ||
    '<tr><td style="padding:8px 0;border-bottom:1px solid #e3e8ee">Temps gagné en ' || public.mois_fr(v_mois) || ' (estimation)</td><td style="padding:8px 0;border-bottom:1px solid #e3e8ee;text-align:right;font-weight:700;color:#0a7d57">' || replace(trim(trailing '.' from trim(trailing '0' from to_char(v_h,'FM990.00'))),'.',',') || ' h</td></tr></table>' ||
    public.totaux_html('Vos montants', public.totaux_euros(p_client, v_debut, v_fin), 'Semaine',
      public.totaux_euros(p_client, v_mois, v_fin), initcap(split_part(public.mois_fr(v_mois), ' ', 1))) ||
    case when v_lignes <> '' then '<h2 style="font-size:14px;margin:20px 0 4px;color:#0b1220">Derniers événements</h2><ul style="margin:0;padding-left:20px">' || v_lignes || '</ul>' else '' end;

  perform public.enregistrer_passage(p_client, 'Rapport hebdomadaire', 'matin', 0.2, 0, 'actif', null, null);
  return json_build_object('email', c.email_contact, 'objet', 'Rapport de la semaine – ' || public.date_fr(v_jour), 'html', public.mail_interne('Votre rapport de la semaine', v_corps));
end $function$;

-- Bilan mensuel : le tableau des montants remplace les lignes « Devis envoyés » et « Devis signés ».
select pg_temp.corriger('bilan_mensuel', $a$declare c clients%rowtype; k json;$a$, $b$declare c clients%rowtype; k json; t json;$b$);
select pg_temp.corriger('bilan_mensuel',
  $a$  if (k->>'devis_envoyes')::int > 0 then v_lignes := v_lignes || format(ligne, 'Devis envoyés', '', k->>'devis_envoyes'); end if;
$a$, $b$  t := public.totaux_euros(p_client, (k->>'mois')::date, ((k->>'mois')::date + interval '1 month - 1 day')::date);
$b$);
select pg_temp.corriger('bilan_mensuel',
  $a$  if (k->>'devis_signes')::int > 0 then v_lignes := v_lignes || format(ligne, 'Devis signés', '', k->>'devis_signes'); end if;
$a$, $b$  -- Devis envoyés et signés : dans le tableau des montants, plus bas.
$b$);
select pg_temp.corriger('bilan_mensuel', $a$'dont signés après une relance'$a$, $b$'Devis signés après une relance'$b$);
select pg_temp.corriger('bilan_mensuel',
  $a$  function_rien := v_lignes = '' and v_h = 0;$a$,
  $b$  function_rien := v_lignes = '' and v_h = 0 and (t->>'devis_envoyes_nb')::int + (t->>'devis_signes_nb')::int + (t->>'facture_nb')::int + (t->>'encaisse_nb')::int = 0;$b$);
select pg_temp.corriger('bilan_mensuel',
  $a$  if (k->>'impayes_en_cours')::int > 0 then
    v_lignes := v_lignes || format(ligne, 'Factures encore impayées aujourd''hui', ';color:#b45309',
      (k->>'impayes_en_cours') || coalesce(' (' || public.eur_ou_null(nullif((k->>'montant_impaye')::numeric,0)) || ')', ''));
  end if;
$a$, $b$  -- Impayés du jour : ligne « dont en retard » du tableau des montants.
$b$);
select pg_temp.corriger('bilan_mensuel',
  $a$'</table>' else '' end ||
    case when function_rien$a$,
  $b$'</table>' else '' end ||
    public.totaux_html('Vos montants en ' || v_mois, t) ||
    case when function_rien$b$);

-- Lignes archivées (essais d'avant la mise en service) : plus comptées dans le bilan, comme sur la page.
do $$
declare v_def text; v_neuf text;
begin
  v_def := pg_get_functiondef('public.bilan_mensuel_chiffres(uuid, date)'::regprocedure);
  if strpos(v_def, 'from devis where client_id = p_client and not archive') = 0 then
    v_neuf := regexp_replace(v_def, 'from (devis|factures|emails_tries|heures_bloc) where client_id = p_client and', 'from \1 where client_id = p_client and not archive and', 'g');
    execute v_neuf;
  end if;
end $$;

-- Chatbot de l'espace client : mêmes totaux, pour répondre à « combien j'ai facturé ce mois ? ».
select pg_temp.corriger('mon_contexte_chatbot',
  $a$    'dossiers', (select json_agg(x)$a$,
  $b$    'totaux_ce_mois', public.totaux_euros(v, date_trunc('month', v_auj)::date, v_auj),
    'totaux_mois_dernier', public.totaux_euros(v, (date_trunc('month', v_auj) - interval '1 month')::date, (date_trunc('month', v_auj) - interval '1 day')::date),
    'dossiers', (select json_agg(x)$b$);

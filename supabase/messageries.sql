-- Autres messageries que Gmail : Outlook / Microsoft 365 et boîtes IMAP (Orange, La Poste, SFR, nom de domaine…).
-- Les règles (relances, impayés, envois automatiques…) restent celles des fonctions existantes : ce fichier ne fait que
-- les réunir pour des scénarios Make plus courts, et traduire la recherche des réponses hors de Gmail.
-- Réservé à service_role (Make). À lancer après les autres fichiers SQL.

alter table public.clients add column if not exists messagerie text not null default 'gmail';
alter table public.clients add column if not exists boite_mail text;   -- adresse de la boîte branchée, si elle diffère de l'adresse de contact
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clients_messagerie_connue') then
    alter table public.clients add constraint clients_messagerie_connue check (messagerie in ('gmail', 'outlook', 'imap'));
  end if;
end $$;

-- « Gmail » écrit dans un message : remplacé par le nom de la messagerie du client.
create or replace function public.dire_messagerie(p_client uuid, p_texte text)
returns text language sql stable set search_path to 'public', 'pg_temp' as $function$
  select case (select messagerie from clients where id = p_client)
    when 'outlook' then replace(replace(replace(p_texte, 'brouillons Gmail', 'brouillons Outlook'), 'dans Gmail', 'dans Outlook'), '(Gmail, Agenda ou Drive)', '(Outlook, Agenda ou Drive)')
    when 'imap' then replace(replace(replace(p_texte, 'brouillons Gmail', 'brouillons'), 'dans Gmail', 'dans votre boîte mail'), '(Gmail, Agenda ou Drive)', '(messagerie, Agenda ou Drive)')
    else p_texte end
$function$;

-- Même fonction qu'avant (arret-relances-reponse.sql), avec le bon nom de messagerie.
create or replace function public.prevenir_artisan(p_client uuid, p_objet text, p_titre text, p_corps text)
returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare c clients%rowtype; v_corps text := public.dire_messagerie(p_client, p_corps);
begin
  select * into c from clients where id = p_client;
  if c.messagerie <> 'gmail' then   -- l'étiquette « Stop relance » n'existe que dans Gmail
    v_corps := replace(v_corps, 'posez l''étiquette « Stop relance » sur son mail d''envoi', 'cliquez « Arrêter les relances » sur sa ligne, dans votre espace client, onglet « Devis »');
  end if;
  perform public.envoyer_mail(coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact)), p_objet,
    public.mail_interne(p_titre, v_corps || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Ce message n''est envoyé qu''à vous.</p>'));
exception when others then null;   -- envoi « au mieux » : un échec ne bloque jamais l'arrêt des relances
end $function$;

-- Envoie l'alerte préparée par alerte_erreur (Make n'a plus besoin d'un module d'envoi).
create or replace function public.messagerie_envoyer_alerte(p_client uuid, p_alerte json)
returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  if coalesce((p_alerte->>'envoyer')::boolean, false) then
    perform public.envoyer_mail(p_alerte->>'email', p_alerte->>'objet', public.dire_messagerie(p_client, p_alerte->>'html'));
  end if;
end $function$;

create or replace function public.messagerie_alerte(p_client uuid, p_scenario text, p_etape text, p_detail text)
returns void language sql set search_path to 'public', 'pg_temp' as $function$
  select public.messagerie_envoyer_alerte(p_client, public.alerte_erreur(p_client, p_scenario, p_etape, p_detail))
$function$;

-- ===== 1. Formulaires de l'espace client =====

create or replace function public.messagerie_demande(p_client uuid, p_demande uuid)
returns json language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare v_type text; j jsonb;
begin
  select type into v_type from demandes where id = p_demande and client_id = p_client;
  if found then
    j := public.preparer_demande(p_client, p_demande)::jsonb;
  else
    v_type := 'devis';
    j := public.preparer_devis_demande(p_client, p_demande)::jsonb;
    j := (j - 'html_devis') || jsonb_build_object('html_document', j->>'html_devis');
  end if;
  -- genre : le chemin à suivre dans Make. « aucun » : demande déjà traitée ou refusée, rien ne se passe.
  return (j || jsonb_build_object('type', v_type, 'genre', case
    when (j->>'ok')::boolean is not true then 'aucun'
    when v_type in ('devis', 'facture') then 'pdf'
    when v_type = 'signature' then 'simple'
    else v_type end))::json;
end $function$;

-- Le brouillon est prêt : note la demande, puis dit s'il part seul (« envoyer ») ou s'il attend (« garder »).
create or replace function public.messagerie_demande_prete(p_client uuid, p_demande uuid, p_email text default '', p_brouillon text default '')
returns text language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare v_type text;
begin
  select type into v_type from demandes where id = p_demande and client_id = p_client;
  if found then
    perform public.noter_demande_prete(p_client, p_demande);
  else
    v_type := 'devis';
    perform public.noter_devis_demande_pret(p_client, p_demande);
  end if;
  return public.decider_envoi(p_client, v_type, p_demande::text, p_email, p_brouillon);
end $function$;

create or replace function public.messagerie_demande_echec(p_client uuid, p_demande uuid, p_etape text, p_detail text, p_partiel text default '')
returns void language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  perform public.messagerie_envoyer_alerte(p_client, case
    when exists (select 1 from demandes where id = p_demande and client_id = p_client)
    then public.echec_demande(p_client, p_demande, p_etape, p_detail, p_partiel)
    else public.echec_devis_demande(p_client, p_demande, p_etape, p_detail) end);
end $function$;

create or replace function public.messagerie_envoi_fait(p_client uuid, p_brouillon text, p_objet text default '', p_erreur text default '')
returns void language sql set search_path to 'public', 'pg_temp' as $function$
  select public.messagerie_envoyer_alerte(p_client, public.noter_envoi(p_client, p_brouillon, p_objet, p_erreur))
$function$;

-- ===== 2. Travail du matin : relances de devis, impayés, rappels de rendez-vous, pièces, avis =====

-- Une ligne par mail à préparer, selon les blocs du client. La recherche écrite pour Gmail est traduite :
-- depuis quand, quelle adresse, quel numéro.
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

-- Messages trouvés → même décision que pour Gmail. p_messages : la réponse de Microsoft (JSON), ou une ligne par mail IMAP
-- (date en secondes ␟ expéditeur ␟ objet ␟ noms des en-têtes ␟ valeurs ␟ texte).
create or replace function public.messagerie_decider(p_client uuid, p_type text, p_reference text, p_email text, p_depuis text, p_numero text, p_messages text)
returns text language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare
  c clients%rowtype; j jsonb; m record; v_miennes text[];
  v_mail text := public.email_ok(p_email); v_lignes text := ''; v_nb int := 0; v_rejet text := '';
  v_num text := lower(nullif(trim(coalesce(p_numero, '')), ''));
begin
  if p_type not in ('relance_devis', 'impaye') then return 'relancer'; end if;
  select * into c from clients where id = p_client;
  v_miennes := array_remove(array[public.email_ok(c.boite_mail), public.email_ok(c.email_contact), public.email_ok(c.email_alertes)], null);

  if ltrim(coalesce(p_messages, '')) like '{%' then
    begin
      j := p_messages::jsonb;
    exception when others then return 'a_verifier';
    end;
    if jsonb_typeof(j->'value') is distinct from 'array' then return 'a_verifier'; end if;
  end if;

  for m in
    select * from (
      select floor(extract(epoch from (v->>'receivedDateTime')::timestamptz))::bigint as ts,
             lower(coalesce(v->'from'->'emailAddress'->>'address', '')) as de, coalesce(v->>'subject', '') as sujet,
             (select string_agg(h->>'name', '¦' order by n) from jsonb_array_elements(case jsonb_typeof(v->'internetMessageHeaders') when 'array' then v->'internetMessageHeaders' else '[]' end) with ordinality u(h, n)
               where lower(h->>'name') in ('auto-submitted', 'x-autoreply', 'x-autorespond', 'precedence')) as noms,
             (select string_agg(replace(coalesce(h->>'value', ''), '¦', ' '), '¦' order by n) from jsonb_array_elements(case jsonb_typeof(v->'internetMessageHeaders') when 'array' then v->'internetMessageHeaders' else '[]' end) with ordinality u(h, n)
               where lower(h->>'name') in ('auto-submitted', 'x-autoreply', 'x-autorespond', 'precedence')) as vals,
             coalesce(v->>'bodyPreview', '') as extrait, coalesce(v->'body'->>'content', '') as corps
        from jsonb_array_elements(coalesce(j->'value', '[]')) v
      union all
      select substring(split_part(l, '␟', 1) from '^\s*(\d{9,11})')::bigint, lower(split_part(l, '␟', 2)), split_part(l, '␟', 3),
             split_part(l, '␟', 4), split_part(l, '␟', 5), left(split_part(l, '␟', 6), 400), split_part(l, '␟', 6)
        from unnest(case when j is null then string_to_array(replace(coalesce(p_messages, ''), chr(13), ''), chr(10)) else '{}' end) l
       where split_part(l, '␟', 2) <> ''
    ) y order by ts desc nulls last
  loop
    if m.ts is null then return 'a_verifier'; end if;
    continue when m.ts < coalesce(substring(p_depuis from '^\d+$')::bigint, 0);
    continue when public.email_ok(m.de) = any (v_miennes) and public.email_ok(m.de) is distinct from v_mail;
    continue when strpos(m.corps, 'Le détail est dans votre espace client') > 0;
    if m.de ~ '^(mailer-daemon|postmaster|microsoftexchange)' then
      -- « Retardé » n'est pas un refus : la messagerie essaie encore.
      if strpos(lower(m.corps), v_mail) > 0 and m.sujet !~* '(delay|retard)' then v_rejet := 'rejet'; end if;
      continue;
    end if;
    continue when public.email_ok(m.de) is distinct from v_mail and (v_num is null or strpos(lower(m.sujet), v_num) = 0);
    v_nb := v_nb + 1;
    v_lignes := v_lignes || '␟from¦subject' || coalesce('¦' || nullif(m.noms, ''), '')
      || '␟' || regexp_replace(translate(m.de || '¦' || replace(m.sujet, '¦', ' '), '␟', ' ') || coalesce('¦' || nullif(m.vals, ''), ''), '[[:cntrl:]]+', ' ', 'g')
      || '␟' || regexp_replace(replace(m.extrait, '␟', ' '), '\s+', ' ', 'g') || chr(10);
  end loop;

  return case p_type
    when 'relance_devis' then public.decider_relance_signale(p_client, p_reference, v_nb::text, v_lignes, v_rejet)
    else public.decider_rappel_impaye(p_client, p_reference, v_nb::text, v_lignes, v_rejet) end;
end $function$;

-- Le brouillon est créé : note l'action et le passage, puis dit s'il part seul.
create or replace function public.messagerie_brouillon_fait(p_client uuid, p_type text, p_reference text, p_email text, p_brouillon text)
returns text language plpgsql set search_path to 'public', 'pg_temp' as $function$
begin
  case p_type
    when 'relance_devis' then
      perform public.noter_relance_preparee(p_client, p_reference);
      perform public.enregistrer_passage(p_client, 'Relances de devis', 'devis', 0.25, 0, 'actif', null, 'Relance de devis préparée : ' || p_reference);
    when 'impaye' then
      perform public.noter_relance_facture(p_client, p_reference);
      perform public.enregistrer_passage(p_client, 'Relance des impayés', 'facturation', 0.25, 0, 'actif', null, 'Relance d''impayé préparée : ' || p_reference);
    when 'rappel_rdv' then
      perform public.noter_rappel_rdv(p_client, p_reference::bigint);
      perform public.enregistrer_passage(p_client, 'Rappel des rendez-vous', 'emails', 0.1);
    when 'pieces' then
      perform public.noter_relance_pieces(p_client, p_reference);
      perform public.enregistrer_passage(p_client, 'Relance des pièces manquantes', 'dossiers', 0.25);
    when 'avis' then
      perform public.noter_demande_avis(p_client, p_reference);
      perform public.enregistrer_passage(p_client, 'Demande d''avis Google', 'dossiers', 0.1);
    else return 'garder';
  end case;
  return public.decider_envoi(p_client, p_type, p_reference, p_email, p_brouillon);
end $function$;

-- ===== 3. Tri des mails reçus =====

-- Avant de lire un mail : les mêmes exclusions que la recherche Gmail du modèle de tri.
create or replace function public.messagerie_a_trier(p_client uuid, p_de text, p_nom text, p_objet text, p_texte text)
returns json language plpgsql stable set search_path to 'public', 'pg_temp' as $function$
declare c clients%rowtype; v_de text := public.email_ok(p_de); v_objet text := lower(coalesce(p_objet, '')); v_oui boolean;
begin
  select * into c from clients where id = p_client;
  v_oui := c.id is not null and v_de is not null
    and v_de not in (coalesce(public.email_ok(c.boite_mail), ''), coalesce(public.email_ok(c.email_contact), ''), coalesce(public.email_ok(c.email_alertes), ''))
    and v_de !~ '^(mailer-daemon|postmaster|microsoftexchange)'
    and v_objet !~ '(bien reçu|réponse automatique|automatic reply|out of office|absence du bureau|undeliver|non remis)'
    and strpos(coalesce(p_texte, ''), 'Le détail est dans votre espace client') = 0
    and (not public.est_expediteur_automatique(v_de, p_nom)
         or v_objet ~ '(devis|demande|formulaire|contact|travaux|chantier|urgent|urgence|dépannage|nouveau message)');
  return json_build_object('trier', coalesce(v_oui, false), 'faq', coalesce(c.faq, ''));
end $function$;

-- Réponse de Claude → fiche, passage, urgence, candidature, et les mails à préparer ou à envoyer.
-- p_suite : en-têtes de réponse (In-Reply-To, References) ; vide = premier message de l'échange.
create or replace function public.messagerie_tri(p_client uuid, p_brut text, p_de text, p_nom text, p_repondre text, p_objet text, p_texte text, p_suite text default '')
returns json language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare
  v_cat text := trim(split_part(coalesce(p_brut, ''), '===', 1));
  v_rep text := trim(regexp_replace(coalesce(p_brut, ''), '^.*===', ''));
  v_premier boolean := trim(coalesce(p_suite, '')) = '' and coalesce(p_objet, '') !~* '^\s*(re|tr|fw|fwd|réf)\s*:';
  d json; k json; v_brouillon json; v_auto json;
begin
  v_cat := regexp_replace(v_cat, '^\s+|\s+$', '', 'g');
  v_rep := regexp_replace(v_rep, '^\s+|\s+$', '', 'g');
  if v_cat not in ('Demande de devis', 'Urgent', 'Facture ou paiement', 'Candidature', 'Autre') then
    return json_build_object('categorie', 'Sans suite');
  end if;
  d := public.destinataire_demande(p_client, v_cat, p_de, p_nom, p_repondre, p_objet, p_texte);

  if v_cat = 'Candidature' then
    if v_premier then
      k := public.reponse_candidature(p_client, p_nom, d->>'email_auto', p_objet);
      if (k->>'envoyer')::boolean then v_auto := json_build_object('email', k->>'email', 'objet', k->>'objet', 'html', k->>'html'); end if;
    end if;
    return json_build_object('categorie', v_cat, 'auto', v_auto);
  end if;

  perform public.fiche_depuis_email(p_client, d->>'nom', d->>'email', p_objet);
  perform public.enregistrer_passage(p_client, 'Emails et demandes', 'emails', 0.05, 1, 'actif', null, 'Email trié : ' || v_cat);
  if v_cat = 'Urgent' then perform public.wh_urgent(p_client, coalesce(nullif(trim(p_nom), ''), p_de), p_objet); end if;
  if v_cat <> 'Facture ou paiement' and d->>'email' is not null and v_rep <> '' then
    v_brouillon := json_build_object('email', d->>'email', 'objet', 'Re: ' || coalesce(p_objet, ''), 'html', public.habiller_reponse(p_client, v_rep));
  end if;
  if v_cat in ('Demande de devis', 'Urgent') and v_premier and d->>'email_auto' is not null then
    v_auto := json_build_object('email', d->>'email_auto', 'objet', 'Bien reçu : ' || coalesce(p_objet, ''), 'html', public.accuse_reception(p_client, v_rep));
  end if;
  return json_build_object('categorie', v_cat, 'brouillon', v_brouillon, 'auto', v_auto);
end $function$;

-- ===== 4. Rappels d'entretien, factures fournisseurs, demandes sans réponse =====

-- Le récapitulatif part directement à l'artisan ; Make ne crée que les brouillons.
create or replace function public.messagerie_entretien(p_client uuid, p_texte text)
returns json language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare j json; n int;
begin
  perform public.synchroniser_echeances(p_client, p_texte);
  j := public.preparer_rappels_entretien(p_client);
  if j->'alerte'->>'email' is not null then
    perform public.envoyer_mail(j->'alerte'->>'email', j->'alerte'->>'objet', public.dire_messagerie(p_client, j->'alerte'->>'html'));
  end if;
  n := json_array_length(coalesce(j->'rappels', '[]'::json));
  perform public.enregistrer_passage(p_client, 'Rappels d''entretien', 'dossiers', n * 0.1);
  return json_build_object('rappels', coalesce(j->'rappels', '[]'::json));
end $function$;

create or replace function public.messagerie_fournisseur(p_client uuid, p_brut text)
returns text language plpgsql set search_path to 'public', 'pg_temp' as $function$
declare v text := public.wh_facture_fournisseur_brut(p_client, p_brut);
begin
  if v = 'saisie' then perform public.enregistrer_passage(p_client, 'Saisie des factures fournisseurs', 'facturation', 0.1); end if;
  return v;
end $function$;

-- Même fonction qu'avant (correctifs-verification-23-12.sql), avec le bon nom de messagerie.
create or replace function public.surveiller_demandes()
returns integer language plpgsql security definer set search_path to '' as $function$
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
      update public.demandes set statut = 'erreur', message = public.dire_messagerie(q.client_id, 'La préparation n''a pas abouti. Vérifiez vos brouillons Gmail et votre agenda avant de réessayer.') where id = q.id and statut in ('recue', 'en_cours');
      -- Même règle que echec_demande : sans cette suppression, un nouvel essai répondrait « déjà enregistré ».
      delete from public.rendez_vous r using public.demandes x where x.id = q.id and x.type = 'rendez_vous' and x.reference is not null and r.id = x.reference::bigint and r.client_id = q.client_id;
      update public.demandes set reference = null where id = q.id and type = 'rendez_vous';
    end if;
    j := public.alerte_erreur(q.client_id, 'Demande depuis l''espace client', 'Aucune réponse après 15 minutes', 'timeout');
    if (j->>'envoyer')::boolean then perform public.envoyer_mail(j->>'email', j->>'objet', public.dire_messagerie(q.client_id, j->>'html')); end if;
    n := n + 1;
  end loop;
  return n;
end $function$;

-- ===== 5. Questionnaire, chatbot et message de connexion refusée =====

alter table public.clients add column if not exists fournisseur_mail text;   -- réponse du client : Gmail, Outlook ou Microsoft 365, Orange…

-- Ajouts ciblés, faits sur la version en base de chaque fonction. Relancer ce bloc ne change rien.
do $patch$
declare p record; v text;
begin
  for p in select * from (values
    ('configurer_client', 'fournisseur_mail', $a$  select * into c from clients where id = p_client;
  if coalesce(c.nom_entreprise,'')$a$, $b$  -- Messagerie de la boîte à brancher : elle choisit les scénarios (Gmail, Outlook ou IMAP) et les mots de la page
  if r ? 'fournisseur_mail' and trim(coalesce(r->>'fournisseur_mail','')) <> '' then
    v := trim(r->>'fournisseur_mail');
    if v in ('Gmail', 'Outlook ou Microsoft 365', 'Orange ou Wanadoo', 'La Poste', 'SFR', 'Free', 'Autre') then
      update clients set fournisseur_mail = v,
        messagerie = case when v = 'Gmail' then 'gmail' when v like 'Outlook%' then 'outlook' else 'imap' end
       where id = p_client;
      appl := appl || 'fournisseur_mail'::text;
    else ign := ign || jsonb_build_object('champ','fournisseur_mail','raison','choix inconnu'); end if;
  end if;

  select * into c from clients where id = p_client;
  if coalesce(c.nom_entreprise,'')$b$),
    ('soumettre_questionnaire', 'fournisseur_mail', $a$'email_alertes','feuille_echeances_url']$a$, $b$'email_alertes','feuille_echeances_url','fournisseur_mail']$b$),
    ('soumettre_questionnaire', 'c.fournisseur_mail', $a$          (15,'Accès à autoriser'$a$, $b$          (14.7,'Messagerie', coalesce(c.fournisseur_mail,'—')),
          (15,'Accès à autoriser'$b$),
    ('sauver_brouillon_questionnaire', 'fournisseur_mail', $a$'feuille_echeances_url','acces'$a$, $b$'feuille_echeances_url','fournisseur_mail','acces'$b$),
    ('mon_contexte_chatbot', 'fournisseur_mail', $a$'email_contact', c.email_contact,$a$, $b$'email_contact', c.email_contact, 'messagerie', coalesce(c.fournisseur_mail, case when c.messagerie = 'gmail' then 'Gmail' when c.messagerie = 'outlook' then 'Outlook ou Microsoft 365' else 'autre que Gmail' end),$b$),
    ('erreur_en_clair', 'authentication', $a$unauthori[sz]ed|$a$, $b$unauthori[sz]ed|authentication|credentials|login failed|$b$)
  ) as t(fn, deja, avant, apres) loop
    select pg_get_functiondef(oid) into v from pg_proc where pronamespace = 'public'::regnamespace and proname = p.fn;
    if position(p.deja in v) > 0 then continue; end if;
    if (length(v) - length(replace(v, p.avant, ''))) <> length(p.avant) then raise exception 'Texte attendu introuvable dans %', p.fn; end if;
    execute replace(v, p.avant, p.apres);
  end loop;
end $patch$;

-- ===== Droits : service_role seulement =====
do $$ declare f record; begin
  for f in select oid::regprocedure as sig from pg_proc where pronamespace = 'public'::regnamespace
             and (proname like 'messagerie\_%' or proname in ('dire_messagerie', 'prevenir_artisan'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

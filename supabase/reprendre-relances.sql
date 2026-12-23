-- Reprendre ou arrêter à la main les relances d'un devis ou d'une facture, depuis l'espace client.
-- À lancer après noreply-et-reponses-impayes.sql. Appliqué en production le 23/12/2026 (migration « reprendre_relances »).
--
-- Une réponse, une adresse refusée ou l'étiquette « Stop relance » arrête les relances (reponse_le).
-- L'artisan lit la réponse ; si elle ne lui convient pas, il clique « Reprendre les relances » : suivre('relances_reprises').
-- Les mails arrivés avant la reprise ne comptent plus : seul un nouveau signe arrête encore les relances.
-- Rien n'est envoyé au client final au moment du clic.

alter table public.devis add column if not exists relances_reprises_le timestamptz, add column if not exists arret_motif text;
alter table public.factures add column if not exists relances_reprises_le timestamptz, add column if not exists arret_motif text;
comment on column public.devis.arret_motif is 'Pourquoi les relances sont arrêtées : reponse, demande, adresse, remplace';
comment on column public.factures.arret_motif is 'Pourquoi les rappels sont arrêtés : reponse, demande, adresse';

CREATE OR REPLACE FUNCTION public.decider_relance_signale(p_client uuid, p_numero text, p_trouves text, p_messages text, p_rejet text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  d devis%rowtype; c clients%rowtype;
  l text; v_lus int := 0; v_noms text[]; v_vals text[]; v_h jsonb;
  v_stop boolean := false; v_rep boolean := false; v_de text; v_extrait text;
  v_brouillon text := '';
begin
  select * into d from devis where client_id = p_client and numero = p_numero for update;
  if not found or d.reponse_le is not null or d.statut <> 'envoye' then return 'arreter'; end if;

  foreach l in array string_to_array(replace(coalesce(p_messages, ''), chr(13), ''), chr(10)) loop
    continue when strpos(l, '␟') = 0;
    v_lus := v_lus + 1;
    if split_part(l, '␟', 1) ~ '\mSENT\M' then v_stop := true; continue; end if;
    v_noms := string_to_array(lower(split_part(l, '␟', 2)), '¦');
    v_vals := string_to_array(split_part(l, '␟', 3), '¦');
    select coalesce(jsonb_object_agg(n, coalesce(v, '')), '{}') into v_h
      from unnest(v_noms, v_vals) as t(n, v) where coalesce(n, '') <> '';
    -- Réponse automatique. « auto-generated » reste une réponse : c'est le cas des outils de signature électronique.
    continue when coalesce(v_h->>'auto-submitted', '') ~* 'auto-replied' or v_h ? 'x-autoreply' or v_h ? 'x-autorespond'
      or coalesce(v_h->>'precedence', '') ~* 'auto_reply'
      or coalesce(v_h->>'subject', '') ~* '^\s*(re\s*:\s*)?(réponse automatique|automatic reply|out of office|absence du bureau|message d''absence|absent du bureau|lu\s*:|read\s*:)';
    if not v_rep then   -- le plus récent d'abord
      v_rep := true;
      v_de := coalesce(public.email_ok(v_h->>'from'), d.email_destinataire);
      v_extrait := replace(replace(replace(replace(replace(split_part(l, '␟', 4), '&#39;', ''''), '&quot;', '"'), '&lt;', '<'), '&gt;', '>'), '&amp;', '&');
      v_extrait := trim(regexp_replace(v_extrait, '\s*(Le (lun|mar|mer|jeu|ven|sam|dim)[^ ]* .*|On (Mon|Tue|Wed|Thu|Fri|Sat|Sun), .*|-{3,}.*|De : .*)$', ''));
    end if;
  end loop;
  if v_lus <> coalesce(substring(p_trouves from '^\d+$')::int, 0) then return 'a_verifier'; end if;

  if not v_rep and not v_stop and trim(coalesce(p_rejet, '')) = '' then
    return case when d.relance_preparee_le is null then 'relancer' else 'en_attente' end;
  end if;

  update devis set reponse_le = now(), arret_motif = case when v_rep then 'reponse' when v_stop then 'demande' else 'adresse' end where id = d.id;
  if d.relance_preparee_le is not null then
    v_brouillon := '<p style="margin:0 0 12px"><strong>Une relance attend encore dans vos brouillons Gmail : supprimez-la.</strong></p>';
  end if;
  if v_rep then
    insert into activite (client_id, texte) values (p_client, left('Relances arrêtées, réponse reçue : devis ' || public.nom_devis(d), 220));
    perform public.prevenir_artisan(p_client,
      case when d.numero like 'SANS-N-%' then 'Votre client a répondu : ' || d.destinataire else 'Votre client a répondu : devis n° ' || d.numero end,
      'Votre client a répondu',
      '<p style="margin:0 0 12px">Une réponse est arrivée pour le devis <strong>' || public.h(public.nom_devis(d)) || '</strong>, de ' || public.h(v_de) || '.</p>'
      || case when coalesce(v_extrait, '') <> '' then '<p style="margin:0 0 12px;padding:10px 14px;border-left:3px solid #10b981;background:#f3f5f7">' || public.h(left(v_extrait, 200)) || case when length(v_extrait) > 200 then '…' else '' end || '</p>' else '' end
      || '<p style="margin:0 0 12px">Les relances automatiques de ce devis sont arrêtées. À vous de lui répondre, depuis votre boîte mail. Si sa réponse ne vous convient pas, reprenez-les dans votre espace client, onglet « Devis ».</p>' || v_brouillon);
  elsif v_stop then
    insert into activite (client_id, texte) values (p_client, left('Relances arrêtées à votre demande : devis ' || public.nom_devis(d), 220));
  else
    insert into activite (client_id, texte) values (p_client, left('Relances arrêtées, adresse ' || d.email_destinataire || ' rejetée : devis ' || public.nom_devis(d) || ' à renvoyer', 220));
    perform public.prevenir_artisan(p_client, 'Adresse refusée : ' || d.destinataire, 'Votre mail n''est pas arrivé',
      '<p style="margin:0 0 12px">L''adresse <strong>' || public.h(d.email_destinataire) || '</strong> a refusé un mail. Votre client n''a peut-être jamais reçu le devis ' || public.h(public.nom_devis(d)) || '.</p>'
      || '<p style="margin:0 0 12px">Les relances de ce devis sont arrêtées. Vérifiez l''adresse avec votre client et renvoyez-lui le devis. Vous pourrez ensuite reprendre les relances dans votre espace client, onglet « Devis ».</p>' || v_brouillon);
  end if;
  return 'arreter';
end $function$;

CREATE OR REPLACE FUNCTION public.decider_rappel_impaye(p_client uuid, p_numero text, p_trouves text, p_messages text, p_rejet text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  f factures%rowtype;
  l text; v_lus int := 0; v_noms text[]; v_vals text[]; v_h jsonb;
  v_stop boolean := false; v_rep boolean := false; v_de text; v_extrait text;
  v_suite constant text := '<p style="margin:0 0 12px">Elle reste dans vos impayés tant que vous ne l''avez pas marquée « Payée » dans votre espace client.</p>';
begin
  select * into f from factures where client_id = p_client and type = 'client' and numero = p_numero for update;
  if not found or f.reponse_le is not null or f.statut <> 'retard' or f.archive then return 'arreter'; end if;

  foreach l in array string_to_array(replace(coalesce(p_messages, ''), chr(13), ''), chr(10)) loop
    continue when strpos(l, '␟') = 0;
    v_lus := v_lus + 1;
    if split_part(l, '␟', 1) ~ '\mSENT\M' then v_stop := true; continue; end if;
    v_noms := string_to_array(lower(split_part(l, '␟', 2)), '¦');
    v_vals := string_to_array(split_part(l, '␟', 3), '¦');
    select coalesce(jsonb_object_agg(n, coalesce(v, '')), '{}') into v_h
      from unnest(v_noms, v_vals) as t(n, v) where coalesce(n, '') <> '';
    continue when coalesce(v_h->>'auto-submitted', '') ~* 'auto-replied' or v_h ? 'x-autoreply' or v_h ? 'x-autorespond'
      or coalesce(v_h->>'precedence', '') ~* 'auto_reply'
      or coalesce(v_h->>'subject', '') ~* '^\s*(re\s*:\s*)?(réponse automatique|automatic reply|out of office|absence du bureau|message d''absence|absent du bureau|lu\s*:|read\s*:)';
    if not v_rep then   -- le plus récent d'abord
      v_rep := true;
      v_de := coalesce(public.email_ok(v_h->>'from'), f.email_tiers);
      v_extrait := replace(replace(replace(replace(replace(split_part(l, '␟', 4), '&#39;', ''''), '&quot;', '"'), '&lt;', '<'), '&gt;', '>'), '&amp;', '&');
      v_extrait := trim(regexp_replace(v_extrait, '\s*(Le (lun|mar|mer|jeu|ven|sam|dim)[^ ]* .*|On (Mon|Tue|Wed|Thu|Fri|Sat|Sun), .*|-{3,}.*|De : .*)$', ''));
    end if;
  end loop;
  if v_lus <> coalesce(substring(p_trouves from '^\d+$')::int, 0) then return 'a_verifier'; end if;
  if not v_rep and not v_stop and trim(coalesce(p_rejet, '')) = '' then return 'relancer'; end if;

  update factures set reponse_le = now(), arret_motif = case when v_rep then 'reponse' when v_stop then 'demande' else 'adresse' end where id = f.id;
  if v_rep then
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés, réponse reçue : facture n° ' || f.numero || ' (' || f.tiers || ')', 220));
    perform public.prevenir_artisan(p_client, 'Votre client a répondu : facture n° ' || f.numero, 'Votre client a répondu',
      '<p style="margin:0 0 12px">Un mail est arrivé après l''échéance de la facture <strong>n° ' || public.h(f.numero) || '</strong> (' || public.h(f.tiers) || '), de ' || public.h(v_de) || '.</p>'
      || case when coalesce(v_extrait, '') <> '' then '<p style="margin:0 0 12px;padding:10px 14px;border-left:3px solid #10b981;background:#f3f5f7">' || public.h(left(v_extrait, 200)) || case when length(v_extrait) > 200 then '…' else '' end || '</p>' else '' end
      || '<p style="margin:0 0 12px">Les rappels automatiques de cette facture sont arrêtés. À vous de lui répondre, depuis votre boîte mail. Si sa réponse ne vous convient pas, reprenez-les dans votre espace client, onglet « Facture ».</p>' || v_suite);
  elsif v_stop then
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés à votre demande : facture n° ' || f.numero || ' (' || f.tiers || ')', 220));
  else
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés, adresse ' || f.email_tiers || ' rejetée : facture n° ' || f.numero || ' à renvoyer', 220));
    perform public.prevenir_artisan(p_client, 'Adresse refusée : ' || f.tiers, 'Votre mail n''est pas arrivé',
      '<p style="margin:0 0 12px">L''adresse <strong>' || public.h(f.email_tiers) || '</strong> a refusé un mail. Votre client n''a peut-être jamais reçu la facture n° ' || public.h(f.numero) || '.</p>'
      || '<p style="margin:0 0 12px">Les rappels de cette facture sont arrêtés. Vérifiez l''adresse avec votre client et renvoyez-lui la facture. Vous pourrez ensuite reprendre les rappels dans votre espace client, onglet « Facture ».</p>' || v_suite);
  end if;
  return 'arreter';
end $function$;

CREATE OR REPLACE FUNCTION public.enregistrer_devis_version(p_client uuid, p_email text, p_brut text, p_ts text)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  j jsonb; r text;
  v_email text := public.email_ok(p_email);
  v_cle text; v_ttc numeric; v_rempl text; v_nom text;
  d devis%rowtype; v_nb int; v_note text;
begin
  r := public.enregistrer_devis_pdf_signale(p_client, p_email, p_brut, p_ts);
  if r not in ('enregistre', 'deja_connu') then return r; end if;
  begin
    j := substring(p_brut from '\{.*\}')::jsonb;
  exception when others then return r;
  end;
  v_cle := case when j->>'numero' ~ '\d' then regexp_replace(upper(left(trim(j->>'numero'), 60)), '[^A-Z0-9]', '', 'g') end;
  v_ttc := public.nombre_depuis_texte(j->>'montant_ttc');
  v_nom := public.nom_normalise(coalesce(j->>'client', ''));

  -- Même numéro, autre montant : la nouvelle version remplace la première et les relances repartent de zéro.
  if r = 'deja_connu' and v_cle is not null and v_ttc > 0 then
    select * into d from devis where client_id = p_client and not archive and statut = 'envoye'
       and public.email_ok(email_destinataire) = v_email and montant_ttc is not null and montant_ttc <> v_ttc
       and regexp_replace(upper(numero), '[^A-Z0-9]', '', 'g') = v_cle for update;
    if found then
      v_note := case when d.relance_preparee_le is not null then public.nom_devis(d) end;
      update devis set montant_ttc = v_ttc, montant_ht = null, date_envoi = public.aujourdhui(),
        envoye_le = coalesce(to_timestamp(substring(p_ts from '^\d{9,11}$')::double precision), now()),
        valide_jusqu_au = public.date_depuis_texte(j->>'validite'), nb_relances = 0, derniere_relance = null, relance_preparee_le = null, reponse_le = null, arret_motif = null, relances_reprises_le = null
       where id = d.id;
      insert into activite (client_id, texte) values (p_client, left('Devis modifié, nouveau montant enregistré : ' || public.nom_devis(d), 220));
      r := 'enregistre';
    end if;
  end if;

  -- « Annule et remplace » : l'ancien devis du même client n'est plus relancé.
  v_rempl := regexp_replace(upper(left(trim(coalesce(j->>'remplace', '')), 60)), '[^A-Z0-9]', '', 'g');
  if v_rempl <> '' and v_rempl is distinct from v_cle then
    select count(*), min(id) into v_nb, d.id from devis
     where client_id = p_client and not archive and statut = 'envoye' and reponse_le is null
       and (public.email_ok(email_destinataire) = v_email or public.nom_normalise(destinataire) = v_nom)
       and case when v_rempl ~ '\d' then regexp_replace(upper(numero), '[^A-Z0-9]', '', 'g') = v_rempl
                -- Remplacement annoncé sans numéro : seulement s'il n'y a qu'un autre devis en cours.
                else regexp_replace(upper(numero), '[^A-Z0-9]', '', 'g') is distinct from v_cle
                     and not (v_cle is null and numero like 'SANS-N-%' and montant_ttc is not distinct from v_ttc) end;
    if v_nb = 1 then
      update devis set reponse_le = now(), arret_motif = 'remplace' where id = d.id returning * into d;
      insert into activite (client_id, texte) values (p_client, left('Devis ' || public.nom_devis(d) || ' annulé et remplacé : ses relances sont arrêtées', 220));
      v_note := coalesce(v_note, case when d.relance_preparee_le is not null then public.nom_devis(d) end);
    elsif v_nb > 1 then
      perform public.prevenir_artisan(p_client, 'Quel devis est remplacé ?', 'Devis remplacé à vérifier',
        '<p style="margin:0 0 12px">Le devis envoyé à <strong>' || public.h(v_email) || '</strong> en remplace un autre, sans dire lequel. Ce client a ' || v_nb || ' devis en cours : ils seront tous relancés.</p>'
        || '<p style="margin:0 0 12px">Pour arrêter celui qui n''est plus valable, posez l''étiquette « Stop relance » sur son mail d''envoi.</p>');
    end if;
  end if;

  if v_note is not null then
    perform public.prevenir_artisan(p_client, 'Brouillon de relance à supprimer : devis ' || v_note, 'Brouillon à supprimer',
      '<p style="margin:0 0 12px">Vous avez envoyé une nouvelle version du devis <strong>' || public.h(v_note) || '</strong>. Un brouillon de relance de l''ancienne version est encore dans vos brouillons Gmail : supprimez-le.</p>');
  end if;
  return r;
end $function$;

CREATE OR REPLACE FUNCTION public.relances_devis_a_controler(p_client uuid, p_ecart integer DEFAULT 0)
 RETURNS TABLE(numero text, email_destinataire text, objet text, html text, rang integer, recherche text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select l.numero, l.email_destinataire, l.objet, l.html, l.rang,
         '{(from:' || e.mail || ' after:' || greatest(e.ts, e.reprise) || ')'
         || case when l.numero not like 'SANS-N-%' and length(l.numero) >= 6 and l.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || l.numero || '" after:' || greatest(e.ts, e.reprise) || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || greatest(e.ts - 86400, e.reprise) || ')}'
         || ' -subject:"réponse automatique" -subject:"automatic reply" -subject:"absence du bureau" -subject:"out of office" -subject:"message d''absence"'
  from public.liste_devis_a_relancer_pdf(p_client) l
  join devis d on d.client_id = p_client and d.numero = l.numero
  cross join lateral (select public.email_ok(l.email_destinataire) as mail,
    floor(extract(epoch from coalesce(d.envoye_le, (d.date_envoi + 1)::timestamp at time zone 'Europe/Paris')))::bigint as ts,
    floor(extract(epoch from d.relances_reprises_le))::bigint as reprise) e
  where d.reponse_le is null
    and (d.derniere_relance is null or public.aujourdhui() >= d.derniere_relance + p_ecart)
$function$;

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
         '{(from:' || e.mail || ' after:' || greatest(e.ts, e.reprise) || ')'
         || case when d.numero not like 'SANS-N-%' and length(d.numero) >= 6 and d.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || d.numero || '" after:' || greatest(e.ts, e.reprise) || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || greatest(e.ts - 86400, e.reprise) || ')}'
         || ' -"Message préparé automatiquement. Le détail est dans votre espace client"'
  from devis d
  cross join lateral (select public.email_ok(d.email_destinataire) as mail,
    floor(extract(epoch from coalesce(d.envoye_le, (d.date_envoi + 1)::timestamp at time zone 'Europe/Paris')))::bigint as ts,
    floor(extract(epoch from d.relances_reprises_le))::bigint as reprise) e
  where d.client_id = p_client and d.statut = 'envoye' and not d.archive and d.reponse_le is null and e.mail is not null
    and d.relance_preparee_le between public.aujourdhui() - 30 and public.aujourdhui() - 1
$function$;

CREATE OR REPLACE FUNCTION public.impayes_du_jour(p_client uuid)
 RETURNS TABLE(numero text, email text, objet text, html text, rang integer, recherche text)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select l.numero, l.email, l.objet, l.html, l.rang,
         '{(from:' || e.mail || ' after:' || greatest(e.ts, e.reprise) || ')'
         || case when length(l.numero) >= 6 and l.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || l.numero || '" after:' || greatest(e.ts, e.reprise) || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || greatest(e.emission, e.reprise) || ')}'
         || ' -"Message préparé automatiquement. Le détail est dans votre espace client"'
  from public.liste_impayes_a_relancer(p_client) l
  join factures f on f.client_id = p_client and f.type = 'client' and f.numero = l.numero
  join clients c on c.id = p_client
  -- Depuis le dernier rappel, sinon depuis l'échéance : un « bien reçu » à l'envoi de la facture n'arrête rien.
  cross join lateral (select public.email_ok(l.email) as mail,
    extract(epoch from coalesce(f.derniere_relance, f.date_emission + coalesce(c.delai_paiement_jours, 30))::timestamp at time zone 'Europe/Paris')::bigint as ts,
    extract(epoch from f.date_emission::timestamp at time zone 'Europe/Paris')::bigint as emission,
    floor(extract(epoch from f.relances_reprises_le))::bigint as reprise) e
  where f.reponse_le is null
$function$;

CREATE OR REPLACE FUNCTION public.suivre(p_action text, p_cible text, p_donnees jsonb DEFAULT '{}'::jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_client uuid := auth.uid();
  v_auj date := public.aujourdhui();
  c public.clients%rowtype;
  f public.factures%rowtype;
  d public.dossiers_clients%rowtype;
  q public.devis%rowtype;
  v_date date; v_txt text; v_nom text; v_mail text; v_montant numeric; v_avis boolean;
  sans_avis constant text := 'Dossier terminé, sans demande d''avis';
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  p_donnees := coalesce(p_donnees, '{}'::jsonb);
  begin
    v_date := (p_donnees->>'le')::date;
  exception when others then v_date := null;
  end;

  if p_action in ('facture_payee', 'facture_non_payee') then
    select * into f from public.factures
     where client_id = v_client and type = 'client' and numero = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Facture introuvable. Rechargez la page.'); end if;
    if p_action = 'facture_payee' then
      if f.statut = 'payee' then return json_build_object('ok', true); end if;
      if v_date is null or v_date > v_auj or v_date < date '2000-01-01' then
        return public.demande_refusee('le', 'Indiquez le jour du paiement : aujourd''hui ou avant.');
      end if;
      update public.factures set statut = 'payee', payee_le = v_date where id = f.id;
      insert into public.activite (client_id, texte) values (v_client, 'Facture payée : ' || f.numero || coalesce(' (' || f.tiers || ')', ''));
    elsif f.statut = 'payee' then
      update public.factures set statut = 'en_attente' where id = f.id;
      perform public.marquer_factures_en_retard(v_client);
      insert into public.activite (client_id, texte) values (v_client, 'Paiement annulé : facture ' || f.numero);
    end if;

  elsif p_action in ('relances_reprises', 'relances_arretees') and p_donnees->>'type' = 'facture' then
    select * into f from public.factures
     where client_id = v_client and type = 'client' and numero = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Facture introuvable. Rechargez la page.'); end if;
    if f.statut <> 'retard' then return public.demande_refusee(null, 'Cette facture n''est pas en retard : elle n''a pas de rappel.'); end if;
    v_nom := f.numero || coalesce(' (' || f.tiers || ')', '');
    if p_action = 'relances_arretees' then
      if f.reponse_le is not null then return json_build_object('ok', true); end if;
      update public.factures set reponse_le = now(), arret_motif = 'demande' where id = f.id;
      insert into public.activite (client_id, texte) values (v_client, left('Rappels arrêtés à votre demande : facture n° ' || v_nom, 220));
    else
      if f.reponse_le is null then return json_build_object('ok', true); end if;
      if f.nb_relances >= 3 then return public.demande_refusee(null, 'Les 3 rappels de cette facture sont déjà faits.'); end if;
      v_mail := lower(trim(coalesce(p_donnees->>'email', '')));
      if f.arret_motif = 'adresse' or v_mail <> '' then
        if public.email_ok(v_mail) is distinct from v_mail then
          return public.demande_refusee('email', 'Indiquez la bonne adresse email de votre client.');
        end if;
        if f.arret_motif = 'adresse' and v_mail = lower(trim(f.email_tiers)) then
          return public.demande_refusee('email', 'Cette adresse a refusé un mail : indiquez la bonne.');
        end if;
      end if;
      update public.factures set reponse_le = null, arret_motif = null, relances_reprises_le = now(),
             email_tiers = coalesce(nullif(v_mail, ''), email_tiers) where id = f.id;
      insert into public.activite (client_id, texte) values (v_client, left('Rappels repris à votre demande : facture n° ' || v_nom, 220));
    end if;

  elsif p_action in ('relances_reprises', 'relances_arretees') and p_donnees->>'type' = 'devis' then
    select * into q from public.devis where client_id = v_client and numero = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Devis introuvable. Rechargez la page.'); end if;
    if q.statut <> 'envoye' then return public.demande_refusee(null, 'Ce devis n''est plus en attente : il n''a pas de relance.'); end if;
    if p_action = 'relances_arretees' then
      if q.reponse_le is not null then return json_build_object('ok', true); end if;
      update public.devis set reponse_le = now(), arret_motif = 'demande' where id = q.id;
      insert into public.activite (client_id, texte) values (v_client, left('Relances arrêtées à votre demande : devis ' || public.nom_devis(q), 220));
    else
      if q.reponse_le is null then return json_build_object('ok', true); end if;
      if q.arret_motif = 'remplace' then return public.demande_refusee(null, 'Ce devis a été remplacé par un autre : c''est le nouveau qui est relancé.'); end if;
      if q.nb_relances >= 3 then return public.demande_refusee(null, 'Les 3 relances de ce devis sont déjà faites.'); end if;
      v_mail := lower(trim(coalesce(p_donnees->>'email', '')));
      if q.arret_motif = 'adresse' or v_mail <> '' then
        if public.email_ok(v_mail) is distinct from v_mail then
          return public.demande_refusee('email', 'Indiquez la bonne adresse email de votre client.');
        end if;
        if q.arret_motif = 'adresse' and v_mail = lower(trim(q.email_destinataire)) then
          return public.demande_refusee('email', 'Cette adresse a refusé un mail : indiquez la bonne.');
        end if;
      end if;
      -- Un ancien brouillon de relance ne bloque plus la suite : la page demande de le supprimer.
      update public.devis set reponse_le = null, arret_motif = null, relances_reprises_le = now(), relance_preparee_le = null,
             email_destinataire = coalesce(nullif(v_mail, ''), email_destinataire) where id = q.id;
      insert into public.activite (client_id, texte) values (v_client, left('Relances reprises à votre demande : devis ' || public.nom_devis(q), 220));
    end if;

  elsif p_action = 'facture_ajoutee' then
    v_txt := trim(coalesce(p_donnees->>'numero', ''));
    v_nom := left(trim(coalesce(p_donnees->>'nom', '')), 120);
    v_mail := lower(trim(coalesce(p_donnees->>'email', '')));
    v_montant := round(public.nombre_depuis_texte(p_donnees->>'montant'), 2);
    if v_txt = '' or length(v_txt) > 40 then return public.demande_refusee('numero', 'Indiquez le numéro de la facture.'); end if;
    if v_nom = '' then return public.demande_refusee('nom', 'Indiquez le nom de votre client.'); end if;
    if v_mail <> '' and public.email_ok(v_mail) is distinct from v_mail then
      return public.demande_refusee('email', 'L''adresse email de votre client n''est pas valable.');
    end if;
    if v_montant is null or v_montant <= 0 or v_montant >= 10000000 then
      return public.demande_refusee('montant', 'Indiquez le montant à payer, par exemple 1250 ou 1250,50.');
    end if;
    if v_date is null or v_date > v_auj or v_date < date '2000-01-01' then
      return public.demande_refusee('le', 'Indiquez la date de la facture : aujourd''hui ou avant.');
    end if;
    insert into public.factures (client_id, type, numero, tiers, email_tiers, montant_ttc, statut, date_emission)
    select v_client, 'client', v_txt, v_nom, nullif(v_mail, ''), v_montant, 'en_attente', v_date
     where not exists (select 1 from public.factures where client_id = v_client and type = 'client' and upper(numero) = upper(v_txt))
    on conflict (client_id, type, numero) do nothing;
    if not found then return public.demande_refusee('numero', 'Une facture porte déjà ce numéro.'); end if;
    perform public.marquer_factures_en_retard(v_client);
    insert into public.activite (client_id, texte) values (v_client, 'Facture ajoutée : ' || v_txt || ' (' || v_nom || ')');

  elsif p_action in ('piece_recue', 'dossier_termine', 'dossier_rouvert') then
    select * into d from public.dossiers_clients
     where client_id = v_client and nom = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Dossier introuvable. Rechargez la page.'); end if;

    if p_action = 'piece_recue' then
      v_txt := trim(coalesce(p_donnees->>'piece', ''));
      update public.dossiers_clients
         set pieces_manquantes = (select string_agg(l, E'\n' order by n)
               from unnest(string_to_array(replace(coalesce(d.pieces_manquantes, ''), E'\r', ''), E'\n')) with ordinality u(l, n)
              where trim(l) <> '' and trim(l) <> v_txt),
             derniere_action = left('Pièce reçue : ' || v_txt, 200), date_action = now()
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, left('Pièce reçue : ' || v_txt || ' (' || d.nom || ')', 220));

    elsif p_action = 'dossier_termine' then
      if d.statut = 'clos' then return json_build_object('ok', true); end if;
      v_avis := coalesce(p_donnees->>'avis', '') = 'oui';
      if v_avis and public.email_ok(d.email) is null then
        return public.demande_refusee('avis', 'Nous n''avons pas l''email de ce client : la demande d''avis ne peut pas être préparée.');
      end if;
      if v_avis and coalesce(c.avis_google_url, '') = '' then
        return public.demande_refusee('avis', 'Le lien de vos avis Google n''est pas enregistré : la demande d''avis ne peut pas être préparée.');
      end if;
      update public.dossiers_clients
         set statut = 'clos', prochaine_etape = null, date_action = now(),
             derniere_action = case when v_avis or avis_demande_le is not null then 'Dossier terminé' else sans_avis end,
             avis_demande_le = case when v_avis then avis_demande_le else coalesce(avis_demande_le, v_auj) end
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, 'Dossier terminé : ' || d.nom);

    elsif d.statut = 'clos' then
      update public.dossiers_clients
         set statut = 'ouvert', derniere_action = 'Dossier rouvert', date_action = now(),
             -- Aucune demande n'était partie : elle redevient possible.
             avis_demande_le = case when derniere_action = sans_avis then null else avis_demande_le end
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, 'Dossier rouvert : ' || d.nom);
    end if;

  else
    return public.demande_refusee(null, 'Action inconnue.');
  end if;
  return json_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.mon_contexte_chatbot()
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v uuid := (select auth.uid());
  v_auj date := (now() at time zone 'Europe/Paris')::date;
  c public.clients%rowtype;
  d jsonb;
  v_abo json;
begin
  select * into c from public.clients where id = v;
  if v is null or c.id is null then return null; end if;

  d := c.abonnement;
  if d is null then
    select p.devis into d
      from public.prospects p join auth.users u on lower(u.email) = lower(trim(p.email))
     where u.id = v and p.statut = 'accepte' and p.devis is not null
     order by p.devis_envoye_le desc nulls last limit 1;
  end if;
  if d is not null and (coalesce(cardinality(c.briques), 0) = 0
     or (select array_agg(x order by x) from unnest(c.briques) x)
      = (select array_agg(x order by x) from jsonb_array_elements_text(d->'briques') x)) then
    v_abo := json_build_object(
      'blocs', d->'briques',
      'abonnement_par_mois', public.montant_fr((d->>'maintenance_mensuelle')::numeric),
      'installation', public.montant_fr((d->>'installation_nette')::numeric),
      'boites_mail_comprises_dans_le_devis', d->'boites',
      'engagement', case when d->>'formule' = 'engagement'
        then (d->>'engagement_mois') || ' mois, dont ' || (d->>'mois_offerts') || ' offert' else 'sans engagement' end);
  else
    v_abo := json_build_object('blocs', to_json(c.briques), 'montant', 'non enregistré dans l''espace client');
  end if;

  return json_build_object(
    'date_du_jour', v_auj,
    'entreprise', json_build_object('nom', c.nom_entreprise, 'adresse', c.adresse, 'siren', c.siren, 'telephone', c.telephone,
      'email_contact', c.email_contact, 'email_alertes', c.email_alertes, 'email_comptable', c.email_comptable,
      'mention_tva', c.mention_tva, 'delai_paiement_jours', c.delai_paiement_jours, 'delai_reponse', c.delai_reponse,
      'iban_renseigne', coalesce(c.iban, '') <> '', 'lien_avis_google_renseigne', coalesce(c.avis_google_url, '') <> '',
      'client_depuis', c.created_at::date, 'suppression_demandee_le', c.sortie_demandee_le),
    'mise_en_service', case c.onboarding_statut when 'a_remplir' then 'questionnaire à remplir'
      when 'recu' then 'questionnaire reçu, automatisations en préparation' else 'en service' end,
    'abonnement', v_abo,
    'automatisations', (select json_agg(json_build_object('nom', nom, 'etat', statut, 'dernier_passage', dernier_passage at time zone 'Europe/Paris') order by nom)
      from public.automatisations where client_id = v),
    'onglets_en_service', (select json_agg(t) from (
      select type as t from public.formulaires where client_id = v
      union all select 'devis' from public.formulaires_devis where client_id = v) x),
    'devis_par_statut', (select json_object_agg(statut, json_build_object('nombre', n, 'total_ttc', t)) from (
      select statut, count(*) n, sum(montant_ttc) t from public.devis where client_id = v and not archive group by statut) x),
    'derniers_devis', (select json_agg(x) from (
      select numero, destinataire, left(coalesce(objet, designation), 120) as objet, montant_ttc, statut, date_envoi, nb_relances, derniere_relance, signe_le, valide_jusqu_au, reponse_le is not null as relances_arretees, arret_motif
        from public.devis where client_id = v and not archive order by date_envoi desc nulls last, id desc limit 25) x),
    'factures_par_statut', (select json_agg(x) from (
      select type, statut, count(*) as nombre, sum(montant_ttc) as total_ttc from public.factures where client_id = v and not archive group by type, statut) x),
    'dernieres_factures', (select json_agg(x) from (
      select numero, type, tiers, montant_ttc, statut, date_emission, nb_relances, derniere_relance, payee_le, reponse_le is not null as rappels_arretes, arret_motif
        from public.factures where client_id = v and not archive order by date_emission desc, id desc limit 25) x),
    'dossiers', (select json_agg(x) from (
      select nom, statut, derniere_action, date_action::date as le, prochaine_etape, left(pieces_manquantes, 200) as pieces_manquantes
        from public.dossiers_clients where client_id = v and not archive order by date_action desc nulls last limit 20) x),
    'prochains_rendez_vous', (select json_agg(x) from (
      select nom, debut at time zone 'Europe/Paris' as debut, duree_min, lieu, objet from public.rendez_vous
       where client_id = v and debut >= now() - interval '2 hours' order by debut limit 10) x),
    'emails_urgents_non_traites', (select json_agg(x) from (
      select recu_le at time zone 'Europe/Paris' as recu_le, expediteur, left(objet, 150) as objet from public.emails_urgents
       where client_id = v and not traite order by recu_le desc limit 10) x),
    'emails_tries_par_semaine', (select json_agg(x) from (
      select semaine_debut, nombre from public.emails_tries where client_id = v and not archive order by semaine_debut desc limit 8) x),
    'heures_economisees', (select json_agg(x) from (
      select mois, bloc, heures from public.heures_bloc where client_id = v and not archive and mois >= v_auj - 100 order by mois desc, bloc limit 20) x),
    'appels_manques_30_jours', (select count(*) from public.appels_manques where client_id = v and appele_le > now() - interval '30 days'),
    'demandes_par_telephone_a_traiter', (select json_agg(x) from (
      select recue_le at time zone 'Europe/Paris' as recue_le, nom, telephone, priorite, left(coalesce(resume, besoin), 200) as demande
        from public.demandes_appel where client_id = v and not traitee order by recue_le desc limit 10) x),
    'entretiens_a_venir', (select json_agg(x) from (
      select nom, objet, type, prochaine from public.echeances_entretien where client_id = v and actif and prochaine >= v_auj - 90 order by prochaine limit 15) x),
    'documents', (select json_agg(x) from (
      select nom, date_doc from public.documents where client_id = v and not archive order by date_doc desc limit 15) x),
    'activite_recente', (select json_agg(x) from (
      select date_evt at time zone 'Europe/Paris' as le, left(texte, 200) as texte from public.activite where client_id = v and not archive order by date_evt desc limit 30) x)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.decider_envoi(p_client uuid, p_type text, p_reference text, p_email text, p_brouillon text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  c public.clients%rowtype;
  v_mail text := lower(trim(coalesce(p_email, '')));
  v_base text; v_nom text; v_lib text; v_num text; v_ttc numeric; v_id uuid;
  v_etat boolean := false;   -- l'action est encore d'actualité
  v_raison text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  if coalesce(p_brouillon, '') = '' or coalesce(p_reference, '') = '' then return 'garder'; end if;
  if not exists (select 1 from public.envois_auto where client_id = p_client and type = p_type and statut = 'actif') then return 'garder'; end if;
  perform pg_advisory_xact_lock(hashtext('envoi:' || p_client::text));
  if exists (select 1 from public.envois where client_id = p_client and brouillon = p_brouillon) then return 'garder'; end if;
  select * into c from public.clients where id = p_client;

  if p_type in ('facture', 'signature', 'rendez_vous', 'dossier', 'devis') then
    begin
      v_id := p_reference::uuid;
    exception when others then return 'garder';
    end;
  end if;

  if p_type = 'devis' then
    select d.email_destinataire, d.destinataire, d.numero, d.montant_ttc, d.statut = 'brouillon'
      into v_base, v_nom, v_num, v_ttc, v_etat
      from public.demandes_devis q join public.devis d on d.client_id = q.client_id and d.numero = q.numero
     where q.id = v_id and q.client_id = p_client;
    v_lib := 'Devis ' || v_num;
  elsif p_type = 'facture' then
    select f.email_tiers, f.tiers, f.numero, f.montant_ttc, f.statut = 'brouillon'
      into v_base, v_nom, v_num, v_ttc, v_etat
      from public.demandes q join public.factures f on f.client_id = q.client_id and f.type = 'client' and f.numero = q.reference
     where q.id = v_id and q.client_id = p_client and q.type = 'facture';
    v_lib := 'Facture ' || v_num;
  elsif p_type = 'signature' then
    select d.email_destinataire, d.destinataire, d.numero, d.statut = 'signe' into v_base, v_nom, v_num, v_etat
      from public.demandes q join public.devis d on d.client_id = q.client_id and d.numero = q.reference
     where q.id = v_id and q.client_id = p_client and q.type = 'signature';
    v_lib := 'Remerciement à ' || v_nom;
  elsif p_type = 'rendez_vous' then
    select r.email, r.nom, r.debut > now() into v_base, v_nom, v_etat
      from public.demandes q join public.rendez_vous r on r.client_id = q.client_id and r.id::text = q.reference
     where q.id = v_id and q.client_id = p_client and q.type = 'rendez_vous';
    v_lib := 'Confirmation de rendez-vous à ' || v_nom;
  elsif p_type = 'dossier' then
    select d.email, d.nom, d.statut <> 'clos' into v_base, v_nom, v_etat
      from public.demandes q join public.dossiers_clients d on d.client_id = q.client_id and d.nom = q.reference
     where q.id = v_id and q.client_id = p_client and q.type = 'dossier';
    v_lib := 'Bienvenue à ' || v_nom;
  elsif p_type = 'relance_devis' then
    select d.email_destinataire, d.destinataire, d.numero, d.montant_ttc, d.statut = 'envoye' and d.reponse_le is null and not d.archive
      into v_base, v_nom, v_num, v_ttc, v_etat
      from public.devis d where d.client_id = p_client and d.numero = p_reference;
    v_lib := 'Relance du devis ' || case when v_num like 'SANS-N-%' then 'de ' || v_nom else v_num end;
  elsif p_type = 'impaye' then
    select f.email_tiers, f.tiers, f.numero, f.montant_ttc, f.statut = 'retard' and f.reponse_le is null and not f.archive,
           case when f.nb_relances >= 3 then 'dernier rappel : à vous de choisir le ton' end
      into v_base, v_nom, v_num, v_ttc, v_etat, v_raison
      from public.factures f where f.client_id = p_client and f.type = 'client' and f.numero = p_reference;
    v_lib := 'Rappel de la facture ' || v_num;
  elsif p_type = 'rappel_rdv' then
    select r.email, r.nom, r.debut > now() into v_base, v_nom, v_etat
      from public.rendez_vous r where r.client_id = p_client and r.id::text = p_reference;
    v_lib := 'Rappel de rendez-vous à ' || v_nom;
  elsif p_type in ('pieces', 'avis') then
    select d.email, d.nom, not d.archive and case when p_type = 'pieces' then d.statut <> 'clos' and coalesce(d.pieces_manquantes, '') <> '' else d.statut = 'clos' end
      into v_base, v_nom, v_etat
      from public.dossiers_clients d where d.client_id = p_client and d.nom = p_reference;
    v_lib := case when p_type = 'pieces' then 'Pièces manquantes : ' else 'Demande d''avis à ' end || v_nom;
  end if;

  v_raison := case
    when v_lib is null then 'document introuvable'
    when c.sortie_demandee_le is not null then 'votre départ est demandé'
    when v_etat is not true then 'la situation a changé entre-temps'
    when v_mail = '' or public.email_ok(v_mail) is distinct from v_mail or v_mail is distinct from lower(trim(coalesce(v_base, ''))) then 'adresse email à vérifier'
    when v_mail ~ '^(no-?reply|ne-?pas-?repondre|mailer-daemon|postmaster)' then 'cette adresse ne lit pas les réponses'
    -- Même client, autre adresse ailleurs dans la base : l'une des deux est peut-être fausse.
    when public.nom_normalise(v_nom) <> '' and exists (
      select 1 from (select destinataire n, email_destinataire m from public.devis where client_id = p_client and not archive
        union all select tiers, email_tiers from public.factures where client_id = p_client and type = 'client' and not archive
        union all select regexp_replace(nom, '^Dossier ', ''), email from public.dossiers_clients where client_id = p_client and not archive) x
       where public.nom_normalise(x.n) = public.nom_normalise(regexp_replace(v_nom, '^Dossier ', ''))
         and public.email_ok(x.m) is not null and public.email_ok(x.m) <> v_mail) then 'ce client a une autre adresse email dans votre espace'
    when p_type in ('devis', 'facture', 'relance_devis', 'impaye') and (v_ttc is null or v_ttc <= 0) then 'montant à vérifier'
    when p_type in ('devis', 'facture') and v_ttc > c.envoi_plafond then 'montant au-dessus de ' || public.eur(c.envoi_plafond)
    when (select count(*) from public.envois where client_id = p_client and statut in ('en_cours', 'envoye') and cree_le > now() - interval '1 day') >= 40 then 'limite de 40 envois par jour atteinte'
    when (select count(*) from public.envois where client_id = p_client and destinataire = v_mail and statut in ('en_cours', 'envoye') and cree_le > now() - interval '1 day') >= 5 then 'déjà 5 mails à ce client aujourd''hui'
    else v_raison end;

  insert into public.envois (client_id, type, reference, libelle, destinataire, brouillon, statut, raison)
  values (p_client, p_type, p_reference, left(coalesce(v_lib, public.nom_envoi(p_type)), 200), nullif(v_mail, ''), p_brouillon,
          case when v_raison is null then 'en_cours' else 'garde' end, v_raison);
  if v_raison is not null then
    insert into public.activite (client_id, texte) values (p_client, left('Gardé en brouillon, à relire : ' || coalesce(v_lib, public.nom_envoi(p_type)) || ' (' || v_raison || ')', 220));
    return 'garder';
  end if;
  return 'envoyer';
end $function$;

-- Droits inchangés : suivre et mon_contexte_chatbot pour les clients connectés, le reste pour service_role seulement.

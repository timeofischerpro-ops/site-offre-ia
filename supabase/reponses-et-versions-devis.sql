-- Relances de devis : prévenir l'artisan, compter les relances envoyées, suivre un devis modifié (bloc Devis et relances).
-- Ajout du 22/12/2026, séance du 29/12 du programme. Fonctions réservées à service_role (scénarios Make). Aucun secret ici.
-- À exécuter après signalement-devis-illisible.sql.
--
--   1. Réponse du client final, ou adresse rejetée : les relances du devis s'arrêtent et l'artisan reçoit un mail, une fois.
--      Un message d'absence automatique est reconnu à ses en-têtes techniques, pas seulement à son objet.
--      Un arrêt demandé par l'artisan lui-même (étiquette « Stop relance ») n'est pas signalé.
--   2. Une relance est comptée quand elle est envoyée, pas quand le brouillon est créé (`devis.relance_preparee_le`).
--      Tant qu'un brouillon attend, aucun autre n'est préparé, mais une réponse est toujours cherchée (30 jours).
--   3. Devis modifié : même numéro avec un autre montant = nouveau montant et relances reprises à zéro ;
--      nouveau numéro avec « annule et remplace » = les relances de l'ancien devis s'arrêtent.

alter table public.devis add column if not exists relance_preparee_le date;  -- brouillon de relance créé, pas encore envoyé

create or replace function public.prevenir_artisan(p_client uuid, p_objet text, p_titre text, p_corps text)
 returns void
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare c clients%rowtype;
begin
  select * into c from clients where id = p_client;
  perform public.envoyer_mail(coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact)), p_objet,
    public.mail_interne(p_titre, p_corps || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Ce message n''est envoyé qu''à vous.</p>'));
exception when others then null;   -- envoi « au mieux » : un échec ne bloque jamais l'arrêt des relances
end $function$;

-- « n° 2026-118 (M. Lenoir) » ou « du 22/12/2026 (Mme Vasseur) » pour un devis sans numéro.
create or replace function public.nom_devis(d public.devis)
 returns text
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select case when d.numero like 'SANS-N-%' then 'du ' || public.date_fr(d.date_envoi) else 'n° ' || d.numero end || ' (' || d.destinataire || ')'
$function$;

-- Devis à contrôler ce jour : ceux à relancer, plus ceux dont le brouillon attend toujours (rang 0, jamais relancés ici).
-- Les mails internes envoyés à l'artisan (« Devis à vérifier : … n° 118 ») ne sont pas des réponses.
create or replace function public.relances_du_jour(p_client uuid, p_ecart integer default 4)
 returns table(numero text, email_destinataire text, objet text, html text, rang integer, recherche text)
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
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
  where d.client_id = p_client and d.statut = 'envoye' and d.reponse_le is null and e.mail is not null
    and d.relance_preparee_le between public.aujourdhui() - 30 and public.aujourdhui() - 1
$function$;

-- p_messages : un mail trouvé par ligne, champs séparés par « ␟ » : étiquettes Gmail, noms d'en-têtes, valeurs, extrait.
-- p_trouves : nombre de mails trouvés ; s'il en manque à la lecture, aucune relance ce jour-là.
-- Réponse : relancer, en_attente (brouillon déjà prêt), arreter ou a_verifier.
create or replace function public.decider_relance_signale(p_client uuid, p_numero text, p_trouves text, p_messages text, p_rejet text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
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

  update devis set reponse_le = now() where id = d.id;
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
      || '<p style="margin:0 0 12px">Les relances automatiques de ce devis sont arrêtées. À vous de lui répondre, depuis votre boîte mail.</p>' || v_brouillon);
  elsif v_stop then
    insert into activite (client_id, texte) values (p_client, left('Relances arrêtées à votre demande : devis ' || public.nom_devis(d), 220));
  else
    insert into activite (client_id, texte) values (p_client, left('Relances arrêtées, adresse ' || d.email_destinataire || ' rejetée : devis ' || public.nom_devis(d) || ' à renvoyer', 220));
    perform public.prevenir_artisan(p_client, 'Adresse refusée : ' || d.destinataire, 'Votre mail n''est pas arrivé',
      '<p style="margin:0 0 12px">L''adresse <strong>' || public.h(d.email_destinataire) || '</strong> a refusé un mail. Votre client n''a peut-être jamais reçu le devis ' || public.h(public.nom_devis(d)) || '.</p>'
      || '<p style="margin:0 0 12px">Les relances de ce devis sont arrêtées. Vérifiez l''adresse avec votre client, puis renvoyez-lui le devis.</p>' || v_brouillon);
  end if;
  return 'arreter';
end $function$;

create or replace function public.noter_relance_preparee(p_client uuid, p_numero text)
 returns void
 language sql
 set search_path to 'public', 'pg_temp'
as $function$
  update devis set relance_preparee_le = public.aujourdhui() where client_id = p_client and numero = p_numero
$function$;

-- Mail envoyé par l'artisan : documents du système marqués comme avant, et relance comptée si c'est son brouillon.
create or replace function public.noter_mail_envoye(p_client uuid, p_objet text, p_email text, p_ts text)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_objet text := lower(trim(regexp_replace(coalesce(p_objet, ''), '\s+', ' ', 'g')));
  v_jour date := coalesce((to_timestamp(substring(p_ts from '^\d{9,11}$')::double precision) at time zone 'Europe/Paris')::date, public.aujourdhui());
begin
  with r as (
    update devis d set nb_relances = d.nb_relances + 1, derniere_relance = v_jour, relance_preparee_le = null
     where d.client_id = p_client and d.relance_preparee_le is not null and v_jour >= d.relance_preparee_le
       and public.email_ok(d.email_destinataire) = public.email_ok(p_email)
       and regexp_replace(v_objet, '( : un échange \?)$', '') in (
         select lower(p || case when d.numero like 'SANS-N-%' then 'du ' || public.date_fr(d.date_envoi) else 'n° ' || d.numero end)
         from unnest(array['Votre devis ', 'Dernier message au sujet du devis ']) p)
    returning d.*
  )
  insert into activite (client_id, texte)
  select p_client, left('Relance envoyée : devis ' || public.nom_devis(d), 220) from r join devis d on d.id = r.id;
  return public.marquer_documents_envoyes_le(p_client, p_objet, p_ts);
end $function$;

-- Même rôle que `enregistrer_devis_pdf_signale`, avec les devis modifiés. Champ JSON en plus : « remplace ».
create or replace function public.enregistrer_devis_version(p_client uuid, p_email text, p_brut text, p_ts text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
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
        valide_jusqu_au = public.date_depuis_texte(j->>'validite'), nb_relances = 0, derniere_relance = null, relance_preparee_le = null, reponse_le = null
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
      update devis set reponse_le = now() where id = d.id returning * into d;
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

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('prevenir_artisan', 'nom_devis', 'relances_du_jour', 'decider_relance_signale', 'noter_relance_preparee', 'noter_mail_envoye', 'enregistrer_devis_version')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

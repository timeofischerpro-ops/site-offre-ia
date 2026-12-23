-- Demandes venues d'une adresse « noreply » (formulaires de site, annuaires) et réponses aux impayés.
-- À lancer après correctifs-verification-23-12.sql. Appelé par les modèles Make 9242291 (tri) et 9242260 (impayés).
-- Exécution réservée à service_role. Appliqué en production le 23/12/2026.

-- Tri : à qui répondre quand le mail vient d'un formulaire de site ou d'un annuaire (« noreply »).
create or replace function public.est_expediteur_automatique(p_email text, p_nom text default '')
returns boolean language sql immutable set search_path to 'public', 'pg_temp' as $$
  select split_part(lower(coalesce(p_email, '')), '@', 1) ~ '(no[-_.]?reply|do[-_.]?not[-_.]?reply|ne[-_.]?pas[-_.]?repondre|^notifications?|^notify|^mailer|^wordpress|^formulaire|^bounces?)'
      or lower(coalesce(p_nom, '')) ~ '\m(no-?reply|ne pas r[ée]pondre)\M'
$$;

create or replace function public.destinataire_demande(
  p_client uuid, p_categorie text, p_de text, p_nom text, p_repondre text, p_objet text, p_texte text)
returns json language plpgsql set search_path to 'public', 'pg_temp' as $$
declare
  c clients%rowtype;
  v_de text := public.email_ok(p_de);
  v_robot boolean := public.est_expediteur_automatique(coalesce(public.email_ok(p_de), p_de), p_nom);
  v_rep text := public.email_ok(p_repondre);
  v_mail text; v_nom text := left(trim(coalesce(p_nom, '')), 120); v_trouves text[]; v_domaine text;
begin
  select * into c from clients where id = p_client;
  if v_rep in (public.email_ok(c.email_contact), public.email_ok(c.email_alertes)) or public.est_expediteur_automatique(v_rep) then v_rep := null; end if;

  if not v_robot then
    v_mail := coalesce(v_rep, v_de);
  elsif trim(coalesce(p_categorie, '')) in ('Demande de devis', 'Urgent', 'Autre') then
    v_mail := v_rep;
    if v_mail is null then
      -- Une seule adresse possible dans le texte, sinon on ne devine pas.
      v_domaine := substring(v_de from '([^.@]+\.[^.@]+)$');
      select array_agg(distinct a) into v_trouves
        from (select public.email_ok(m[1]) a from regexp_matches(coalesce(p_texte, ''), '([A-Za-z0-9._%+''-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})', 'g') m) x
       where a is not null and not public.est_expediteur_automatique(a)
         and a is distinct from public.email_ok(c.email_contact) and a is distinct from public.email_ok(c.email_alertes)
         and a is distinct from v_de
         and (v_domaine in ('gmail.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'laposte.net', 'hotmail.fr', 'hotmail.com', 'outlook.fr', 'outlook.com', 'yahoo.fr', 'yahoo.com', 'icloud.com')
              or substring(a from '([^.@]+\.[^.@]+)$') is distinct from v_domaine);
      if cardinality(v_trouves) = 1 then v_mail := v_trouves[1]; end if;
    end if;
  end if;

  -- Le nom affiché est celui du site, pas celui du client final.
  if v_mail is distinct from v_de then
    v_nom := case when v_mail = v_rep then left(trim(both ' "' from split_part(coalesce(p_repondre, ''), '<', 1)), 120) else '' end;
    if v_nom like '%@%' then v_nom := ''; end if;
  end if;

  if v_robot and v_mail is null and trim(coalesce(p_categorie, '')) in ('Demande de devis', 'Urgent', 'Autre') then
    insert into activite (client_id, texte) values (p_client, left('Demande reçue par un formulaire, à traiter vous-même : ' || coalesce(p_objet, ''), 220));
    perform public.prevenir_artisan(p_client, left('Demande à traiter : ' || coalesce(p_objet, ''), 150), 'Une demande est arrivée par un formulaire',
      '<p style="margin:0 0 12px">Le mail <strong>' || public.h(left(coalesce(p_objet, ''), 150)) || '</strong> contient une demande, mais nous n''avons pas trouvé à quelle adresse répondre. Aucun brouillon n''a été préparé.</p>'
      || '<p style="margin:0 0 12px">Ouvrez-le dans votre boîte mail et répondez depuis le site d''où il vient, ou par téléphone.</p>');
  end if;

  -- email : pour un brouillon. email_auto : pour l'accusé de réception, seulement si la personne a écrit elle-même.
  return json_build_object('email', v_mail, 'nom', v_nom,
    'email_auto', case when not v_robot and v_mail = v_de then v_mail end);
end $$;

-- Impayés : arrêter les rappels quand le client final a répondu.
alter table public.factures add column if not exists reponse_le timestamptz;

create or replace function public.impayes_du_jour(p_client uuid)
returns table(numero text, email text, objet text, html text, rang integer, recherche text)
language sql stable set search_path to 'public', 'pg_temp' as $$
  select l.numero, l.email, l.objet, l.html, l.rang,
         '{(from:' || e.mail || ' after:' || e.ts || ')'
         || case when length(l.numero) >= 6 and l.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || l.numero || '" after:' || e.ts || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || e.emission || ')}'
         || ' -"Message préparé automatiquement. Le détail est dans votre espace client"'
  from public.liste_impayes_a_relancer(p_client) l
  join factures f on f.client_id = p_client and f.type = 'client' and f.numero = l.numero
  join clients c on c.id = p_client
  -- Depuis le dernier rappel, sinon depuis l'échéance : un « bien reçu » à l'envoi de la facture n'arrête rien.
  cross join lateral (select public.email_ok(l.email) as mail,
    extract(epoch from coalesce(f.derniere_relance, f.date_emission + coalesce(c.delai_paiement_jours, 30))::timestamp at time zone 'Europe/Paris')::bigint as ts,
    extract(epoch from f.date_emission::timestamp at time zone 'Europe/Paris')::bigint as emission) e
  where f.reponse_le is null
$$;

-- Même lecture des mails que decider_relance_signale (devis).
create or replace function public.decider_rappel_impaye(p_client uuid, p_numero text, p_trouves text, p_messages text, p_rejet text)
returns text language plpgsql set search_path to 'public', 'pg_temp' as $$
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

  update factures set reponse_le = now() where id = f.id;
  if v_rep then
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés, réponse reçue : facture n° ' || f.numero || ' (' || f.tiers || ')', 220));
    perform public.prevenir_artisan(p_client, 'Votre client a répondu : facture n° ' || f.numero, 'Votre client a répondu',
      '<p style="margin:0 0 12px">Un mail est arrivé après l''échéance de la facture <strong>n° ' || public.h(f.numero) || '</strong> (' || public.h(f.tiers) || '), de ' || public.h(v_de) || '.</p>'
      || case when coalesce(v_extrait, '') <> '' then '<p style="margin:0 0 12px;padding:10px 14px;border-left:3px solid #10b981;background:#f3f5f7">' || public.h(left(v_extrait, 200)) || case when length(v_extrait) > 200 then '…' else '' end || '</p>' else '' end
      || '<p style="margin:0 0 12px">Les rappels automatiques de cette facture sont arrêtés. À vous de lui répondre, depuis votre boîte mail.</p>' || v_suite);
  elsif v_stop then
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés à votre demande : facture n° ' || f.numero || ' (' || f.tiers || ')', 220));
  else
    insert into activite (client_id, texte) values (p_client, left('Rappels arrêtés, adresse ' || f.email_tiers || ' rejetée : facture n° ' || f.numero || ' à renvoyer', 220));
    perform public.prevenir_artisan(p_client, 'Adresse refusée : ' || f.tiers, 'Votre mail n''est pas arrivé',
      '<p style="margin:0 0 12px">L''adresse <strong>' || public.h(f.email_tiers) || '</strong> a refusé un mail. Votre client n''a peut-être jamais reçu la facture n° ' || public.h(f.numero) || '.</p>'
      || '<p style="margin:0 0 12px">Les rappels de cette facture sont arrêtés. Vérifiez l''adresse avec votre client, puis renvoyez-lui la facture.</p>' || v_suite);
  end if;
  return 'arreter';
end $$;

revoke all on function public.est_expediteur_automatique(text, text), public.destinataire_demande(uuid, text, text, text, text, text, text),
  public.impayes_du_jour(uuid), public.decider_rappel_impaye(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.est_expediteur_automatique(text, text), public.destinataire_demande(uuid, text, text, text, text, text, text),
  public.impayes_du_jour(uuid), public.decider_rappel_impaye(uuid, text, text, text, text) to service_role;

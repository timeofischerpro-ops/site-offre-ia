-- Limites d'usage et protections (22/12/2026).
--   * compter_usage / usage_du_jour : compteurs par jour, sans adresse IP ni email en clair ;
--   * reservation_autorisee : plafond des réservations de visio faites depuis le site (fonction Edge reserver-visio) ;
--   * demander_sortie (3 par jour) et soumettre_questionnaire (6 par jour) : pas d'envoi de mails en boucle ;
--   * envoyer_mail : objet sur une seule ligne ;
--   * journaliser : un texte qui commence comme une formule reste du texte dans la feuille Google.
-- Les autres fichiers SQL redéfinissent certaines de ces fonctions : repartir de la version en base.

create table if not exists public.usages_jour (
  cle text not null,
  jour date not null,
  nombre integer not null default 0,
  primary key (cle, jour)
);
alter table public.usages_jour enable row level security;
revoke all on public.usages_jour from public, anon, authenticated;

create or replace function public.usage_du_jour(p_cle text)
returns integer language sql stable security definer set search_path to '' as $$
  select coalesce((select nombre from public.usages_jour
    where cle = p_cle and jour = (now() at time zone 'Europe/Paris')::date), 0);
$$;

-- Compte un usage et répond vrai tant que le plafond du jour n'est pas atteint.
create or replace function public.compter_usage(p_cle text, p_max integer)
returns boolean language plpgsql security definer set search_path to '' as $$
declare v_jour date := (now() at time zone 'Europe/Paris')::date; v_n integer;
begin
  insert into public.usages_jour as u (cle, jour, nombre) values (p_cle, v_jour, 1)
    on conflict (cle, jour) do update set nombre = u.nombre + 1 where u.nombre < p_max
    returning nombre into v_n;
  return v_n is not null;
end $$;

-- Réservations du site : 2 par adresse email, 4 par connexion internet, 12 au total et par jour.
-- Les trois compteurs avancent ensemble ou pas du tout.
create or replace function public.reservation_autorisee(p_email text, p_ip text)
returns boolean language plpgsql security definer set search_path to '' as $$
declare
  v_email text := 'visio:email:' || encode(sha256(convert_to(lower(coalesce(p_email, '')), 'UTF8')), 'hex');
  v_ip text := 'visio:ip:' || encode(sha256(convert_to(coalesce(p_ip, ''), 'UTF8')), 'hex');
begin
  perform pg_advisory_xact_lock(hashtext('visio'));
  if public.usage_du_jour(v_email) >= 2 or public.usage_du_jour('visio:total') >= 12
     or (coalesce(p_ip, '') <> '' and public.usage_du_jour(v_ip) >= 4) then
    return false;
  end if;
  perform public.compter_usage(v_email, 2), public.compter_usage('visio:total', 12);
  if coalesce(p_ip, '') <> '' then perform public.compter_usage(v_ip, 4); end if;
  return true;
end $$;

-- Texte sans danger pour une feuille Google : une ligne, jamais une formule, valide dans le JSON de Make.
create or replace function public.texte_feuille(t text)
returns text language sql immutable set search_path to '' as $$
  select case when v ~ '^\s*[=+@-]' then '''' || v else v end
    from (select translate(regexp_replace(coalesce(t, ''), '[[:cntrl:]]+', ' ', 'g'), '"\', '''/') as v) x;
$$;

revoke all on function public.usage_du_jour(text), public.compter_usage(text, integer),
  public.reservation_autorisee(text, text), public.texte_feuille(text) from public, anon, authenticated;
grant execute on function public.reservation_autorisee(text, text) to service_role;


CREATE OR REPLACE FUNCTION public.envoyer_mail(p_to text, p_objet text, p_html text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_url text;
begin
  if p_to is null or p_to !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return false; end if;
  select valeur into v_url from public.reglages_internes where cle = 'webhook_mail_client';
  if v_url is null then return false; end if;
  perform net.http_post(url := v_url,
    body := jsonb_build_object('to', p_to, 'objet', left(regexp_replace(p_objet, '[[:cntrl:]]+', ' ', 'g'), 250), 'html', p_html),
    headers := '{"Content-Type":"application/json"}'::jsonb);
  return true;
exception when others then
  return false;
end $function$;

CREATE OR REPLACE FUNCTION public.journaliser(p_categorie text, p_client uuid, p_detail text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_nom text; v_url text;
begin
  select nom_entreprise into v_nom from public.clients where id = p_client;
  insert into public.journal_admin (categorie, client_id, nom_client, detail) values (p_categorie, p_client, v_nom, p_detail);
  begin
    select valeur into v_url from public.reglages_internes where cle = 'webhook_journal';
    if v_url is not null then
      -- Guillemets et antislash remplacés, pour rester valide dans le corps JSON envoyé à Make.
      perform net.http_post(url := v_url,
        body := jsonb_build_object(
          'date', to_char(now() at time zone 'Europe/Paris', 'DD/MM/YYYY HH24:MI'),
          'categorie', public.texte_feuille(p_categorie),
          'client', public.texte_feuille(v_nom),
          'detail', public.texte_feuille(p_detail)),
        headers := '{"Content-Type":"application/json"}'::jsonb);
    end if;
  exception when others then null;
  end;
end $function$;

CREATE OR REPLACE FUNCTION public.demander_sortie()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare c public.clients%rowtype; v_admin text; v_date text; html text;
begin
  if auth.uid() is null then return json_build_object('ok', false, 'erreur', 'Connexion requise.'); end if;
  select * into c from public.clients where id = auth.uid();
  if not found then return json_build_object('ok', false, 'erreur', 'Votre compte n''est pas encore initialisé.'); end if;
  if c.sortie_demandee_le is not null then
    return json_build_object('ok', true, 'deja', true, 'suppression_le', to_char((c.sortie_demandee_le + interval '7 days') at time zone 'Europe/Paris', 'DD/MM/YYYY'));
  end if;
  if not public.compter_usage('sortie:' || c.id, 3) then
    return json_build_object('ok', false, 'erreur', 'Vous avez déjà fait et annulé cette demande plusieurs fois aujourd''hui. Réessayez demain ou écrivez-nous.');
  end if;
  update public.clients set sortie_demandee_le = now() where id = c.id;
  v_date := to_char((now() + interval '7 days') at time zone 'Europe/Paris', 'DD/MM/YYYY');
  html := $h$<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2933;max-width:600px">
<p>Bonjour $h$ || public.esc_html(c.nom_entreprise) || $h$,</p>
<p>Nous avons bien reçu votre demande de sortie. Vos données et votre accès seront supprimés le <b>$h$ || v_date || $h$</b>.</p>
<p>D'ici là, vous pouvez exporter vos données depuis votre espace client, ou annuler la demande depuis le même espace.</p>
<p>Bien cordialement,<br>L'équipe fischer. automate</p></div>$h$;
  perform public.mail_client_envoye(c.id, 'Votre demande de sortie est bien reçue', html);
  perform public.journaliser('Sortie', c.id, 'Demande de sortie reçue : suppression prévue le ' || v_date || '. Désactiver les scénarios Make du client.');
  select valeur into v_admin from public.reglages_internes where cle = 'email_admin';
  if v_admin is not null then
    perform public.envoyer_mail(v_admin, 'Demande de sortie – ' || left(c.nom_entreprise, 80),
      '<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px">Le client <b>' || public.esc_html(c.nom_entreprise) || '</b> demande sa sortie. Suppression automatique prévue le ' || v_date || '. Pensez à désactiver ses scénarios Make.</p>');
  end if;
  return json_build_object('ok', true, 'suppression_le', v_date);
end $function$;

CREATE OR REPLACE FUNCTION public.soumettre_questionnaire(p_reponses jsonb)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare
  v_uid uuid := auth.uid();
  c public.clients%rowtype;
  cleaned jsonb := '{}'::jsonb;
  extras jsonb := '{}'::jsonb;
  k text;
  champs text[] := array['nom_entreprise','adresse','siren','telephone','email_contact','mention_tva','delai_paiement_jours','iban','email_comptable','signature','delai_reponse','faq','avis_google_url','email_alertes','feuille_echeances_url'];
  r json;
  ok boolean;
  deja boolean;
  v_url text; v_to text;
  ligne text; html text; objet text;
begin
  if v_uid is null then return json_build_object('ok', false, 'erreur', 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_uid;
  if not found then return json_build_object('ok', false, 'erreur', 'Votre compte n''est pas encore initialisé. Contactez-nous.'); end if;
  if c.onboarding_statut = 'en_service' then
    return json_build_object('ok', false, 'erreur', 'Votre questionnaire a déjà été traité. Pour modifier une information, contactez-nous.');
  end if;
  if p_reponses is null or jsonb_typeof(p_reponses) <> 'object' or length(p_reponses::text) > 14000 then
    return json_build_object('ok', false, 'erreur', 'Réponses invalides.');
  end if;
  if coalesce(p_reponses->>'cgv','') <> 'true' then
    return json_build_object('ok', false, 'erreur', 'Vous devez accepter les conditions générales pour continuer.');
  end if;

  if public.usage_du_jour('questionnaire:' || v_uid) >= 6 then
    return json_build_object('ok', false, 'erreur', 'Vous avez déjà envoyé votre questionnaire plusieurs fois aujourd''hui. Votre dernier envoi est bien enregistré. Réessayez demain ou écrivez-nous.');
  end if;

  foreach k in array champs loop
    if p_reponses ? k and jsonb_typeof(p_reponses->k) = 'string' then
      cleaned := cleaned || jsonb_build_object(k, left(p_reponses->>k, 4000));
    end if;
  end loop;
  foreach k in array array['acces','message'] loop
    if p_reponses ? k and jsonb_typeof(p_reponses->k) = 'string' then
      extras := extras || jsonb_build_object(k, left(p_reponses->>k, 1000));
    end if;
  end loop;

  r := public.configurer_client(v_uid, cleaned);
  ok := coalesce((r->>'pret')::boolean, false) and jsonb_array_length(coalesce((r::jsonb)->'ignores','[]'::jsonb)) = 0;
  if not ok then
    return json_build_object('ok', false, 'erreur', 'Certaines réponses sont à corriger ou à compléter.',
      'manquants', r->'obligatoires_manquants', 'ignores', r->'ignores');
  end if;

  perform public.compter_usage('questionnaire:' || v_uid, 6);
  deja := exists (select 1 from public.onboarding_reponses where client_id = v_uid);
  insert into public.onboarding_reponses (client_id, reponses, cgv_acceptees_le, soumis_le, nb_envois)
  values (v_uid, cleaned || extras, now(), now(), 1)
  on conflict (client_id) do update
    set reponses = excluded.reponses, cgv_acceptees_le = now(), soumis_le = now(),
        nb_envois = public.onboarding_reponses.nb_envois + 1;
  delete from public.onboarding_brouillons where client_id = v_uid;
  update public.clients set onboarding_statut = 'recu', onboarding_recu_le = now() where id = v_uid;
  insert into public.activite (client_id, texte) values (v_uid, case when deja then 'Questionnaire mis à jour' else 'Questionnaire de démarrage envoyé' end);

  -- Notification à l'administrateur (Make envoie le mail). Un échec n'empêche jamais l'enregistrement.
  begin
    select valeur into v_url from public.reglages_internes where cle = 'webhook_questionnaire';
    select valeur into v_to from public.reglages_internes where cle = 'email_admin';
    if v_url is not null and v_to is not null then
      select * into c from public.clients where id = v_uid;
      objet := (case when deja then 'Questionnaire mis à jour – ' else 'Nouveau questionnaire client – ' end) || left(c.nom_entreprise, 80);
      html := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;color:#1f2933;max-width:620px"><h2 style="margin:0 0 6px">' || public.esc_html(objet) || '</h2>'
        || '<p style="color:#52606d;margin:0 0 14px">Le client vient de remplir son questionnaire dans l''espace client. Il peut maintenant passer à la mise en service.</p>'
        || '<table style="border-collapse:collapse;width:100%">';
      for ligne in select format('<tr><td style="border:1px solid #d5dce3;padding:6px 9px;background:#f3f5f7;width:38%%">%s</td><td style="border:1px solid #d5dce3;padding:6px 9px">%s</td></tr>', public.esc_html(l), public.esc_html(v))
        from (values
          (1,'Entreprise', c.nom_entreprise),
          (2,'Email de contact', c.email_contact),
          (3,'Téléphone', c.telephone),
          (4,'Adresse', c.adresse),
          (5,'SIREN / SIRET', c.siren),
          (6,'Mention de TVA', c.mention_tva),
          (7,'Délai de paiement', c.delai_paiement_jours::text || ' jours'),
          (8,'IBAN', case when c.iban is not null then 'renseigné (…' || right(c.iban, 4) || ')' else 'non renseigné' end),
          (9,'Email du comptable', coalesce(c.email_comptable,'—')),
          (10,'Délai de réponse', coalesce(c.delai_reponse,'—')),
          (11,'Signature', coalesce(c.signature,'—')),
          (12,'Informations pour la FAQ', left(coalesce(c.faq,'—'), 600)),
          (13,'Lien d''avis Google', coalesce(c.avis_google_url,'—')),
          (14,'Adresse des alertes', coalesce(c.email_alertes,'identique au contact')),
          (14.5,'Feuille des échéances d''entretien', coalesce(c.feuille_echeances_url,'—')),
          (15,'Accès à autoriser', coalesce(extras->>'acces','—')),
          (16,'Message du client', coalesce(extras->>'message','—')),
          (17,'Conditions générales', 'acceptées le ' || to_char(now() at time zone 'Europe/Paris','DD/MM/YYYY à HH24:MI'))
        ) as t(n, l, v) order by n
      loop
        html := html || ligne;
      end loop;
      html := html || '</table><p style="margin-top:16px">Prochaine étape : suivre la procédure de mise en service, puis passer le client « en service » depuis la vue admin.</p>'
        || '<p style="color:#52606d">fischer. automate</p></div>';
      perform net.http_post(url := v_url, body := jsonb_build_object('to', v_to, 'objet', objet, 'html', html),
        headers := '{"Content-Type":"application/json"}'::jsonb);
    end if;
  exception when others then insert into public.reglages_internes(cle, valeur) values ('derniere_erreur_notification', sqlstate || ' ' || sqlerrm) on conflict (cle) do update set valeur = excluded.valeur;
  end;

  return json_build_object('ok', true);
end $function$;

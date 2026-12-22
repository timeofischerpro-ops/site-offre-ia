-- Devis mal lu ou fichier impossible à ouvrir : l'artisan est prévenu par mail (demande du propriétaire du 22/12/2026).
-- À exécuter après devis-hors-systeme.sql et arret-relances-reponse.sql. Réservé à service_role.
--
-- `enregistrer_devis_pdf_signale` remplace `enregistrer_devis_pdf_le` dans Make (module « Enregistrer le devis lu
-- dans le PDF »), avec les mêmes paramètres et la même réponse. En plus :
--   * montant ou nom du client illisible, ou PDF impossible à lire : une ligne dans l'activité et un mail à l'artisan
--     (email_alertes, sinon email_contact), une seule fois par devis. Rien n'est envoyé au client final.
--   * devis renvoyé dans une version lisible : le montant manquant est complété, sans créer de doublon.
-- Une date de validité absente n'est pas signalée : beaucoup de devis n'en ont pas.
--
-- `signaler_fichier` : pièce jointe dans un format non lu, abîmée ou protégée par un mot de passe. Un mail à l'artisan
-- au plus par destinataire et par 10 minutes (plusieurs pièces jointes = un seul mail), tout est noté dans l'activité.
-- Vidéos, sons, agendas, cartes de visite et signatures : ignorés, ce ne sont pas des devis.
-- Appelée aussi quand une étape Make échoue : une panne (quota, connexion) passe par `alerte_erreur`, comme avant.

create or replace function public.enregistrer_devis_pdf_signale(p_client uuid, p_email text, p_brut text, p_ts text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c clients%rowtype;
  j jsonb; r text;
  v_email text := public.email_ok(p_email);
  v_num text; v_cle text; v_nom text; v_ttc numeric;
  v_manque text; v_devis text; v_corps text;
begin
  begin
    j := substring(p_brut from '\{.*\}')::jsonb;
  exception when others then j := null;
  end;
  if jsonb_typeof(j->'est_devis') is distinct from 'boolean' then j := null; end if;

  v_num := nullif(left(trim(coalesce(j->>'numero', '')), 60), '');
  if v_num !~ '\d' then v_num := null; end if;
  v_cle := regexp_replace(upper(v_num), '[^A-Z0-9]', '', 'g');
  v_nom := nullif(left(trim(coalesce(j->>'client', '')), 120), '');
  v_ttc := public.nombre_depuis_texte(j->>'montant_ttc');
  if v_ttc <= 0 then v_ttc := null; end if;

  -- Même devis renvoyé en version lisible : compléter le montant avant l'enregistrement, qui le trouvera déjà connu.
  if v_ttc is not null and (j->>'est_devis')::boolean
     and public.emetteur_est_client(p_client, coalesce(j->>'emetteur', ''), coalesce(j->>'siren', '')) then
    update devis d set montant_ttc = v_ttc
     where d.client_id = p_client and not d.archive and d.montant_ttc is null and d.statut = 'envoye'
       and d.objet = 'Devis repéré dans un PDF envoyé' and d.email_destinataire = v_email
       and case when v_num is not null then regexp_replace(upper(d.numero), '[^A-Z0-9]', '', 'g') = v_cle
                else d.numero like 'SANS-N-%' and d.date_envoi > public.aujourdhui() - 90
                     and public.nom_normalise(d.destinataire) = public.nom_normalise(v_nom) end;
    if found then
      insert into activite (client_id, texte) values (p_client, left('Montant complété : devis ' || coalesce('n° ' || v_num, 'de ' || v_nom), 200));
    end if;
  end if;

  r := public.enregistrer_devis_pdf_le(p_client, p_email, p_brut, p_ts);

  if j is null then
    if r <> 'a_verifier' then return r; end if;   -- l'activité est déjà notée par enregistrer_devis_pdf
    v_manque := 'le document';
  elsif r = 'enregistre' then
    -- Un devis fait dans le système a déjà son montant : seul celui lu dans le PDF peut manquer.
    if v_ttc is null and not exists (select 1 from devis d where d.client_id = p_client and not d.archive and d.montant_ttc is not null
         and v_cle is not null and regexp_replace(upper(d.numero), '[^A-Z0-9]', '', 'g') = v_cle) then
      v_manque := 'le montant';
    end if;
    if v_nom is null then v_manque := coalesce(v_manque || ' et ', '') || 'le nom du client'; end if;
  end if;
  if v_manque is null then return r; end if;

  v_devis := coalesce('n° ' || v_num, 'sans numéro') || coalesce(' pour ' || v_nom, '');
  if j is not null then
    insert into activite (client_id, texte) values (p_client, left('À vérifier, ' || v_manque || ' illisible : devis ' || v_devis, 220));
  end if;

  -- Envoi « au mieux » : un échec du mail ne bloque jamais l'enregistrement du devis.
  begin
    select * into c from clients where id = p_client;
    if j is null then
      v_corps := '<p style="margin:0 0 12px">Un fichier envoyé à <strong>' || public.h(coalesce(v_email, 'destinataire inconnu')) || '</strong> n''a pas pu être lu.</p>'
        || '<p style="margin:0 0 12px">Si c''est un devis, il <strong>n''est pas suivi</strong> et ne sera pas relancé. Renvoyez-le en version lisible pour qu''il le soit.</p>';
    else
      v_corps := '<p style="margin:0 0 12px">Le devis <strong>' || public.h(v_devis) || '</strong>, envoyé à ' || public.h(v_email)
        || ', est bien enregistré, mais ' || v_manque || case when v_manque like '% et %' then ' n''ont pas pu être lus.</p>' else ' n''a pas pu être lu.</p>' end
        || case when v_ttc is null and v_manque like 'le montant%' then '<p style="margin:0 0 12px"><strong>Montant : à vérifier.</strong> Nous l''avons laissé vide plutôt que de le deviner. '
             || 'Les relances partiront sans indiquer de montant.</p>'
             || '<p style="margin:0 0 12px">Pour le compléter, renvoyez le devis au même client en version lisible : le montant sera ajouté tout seul.</p>' else '' end;
    end if;
    perform public.envoyer_mail(coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact)),
      case when j is null then 'Un fichier envoyé n''a pas pu être lu' else 'Devis à vérifier : ' || v_manque || case when v_manque like '% et %' then ' illisibles' else ' illisible' end || coalesce(' (n° ' || v_num || ')', '') end,
      public.mail_interne(case when j is null then 'Fichier à vérifier' else 'Devis à vérifier' end,
        v_corps || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Ce message n''est envoyé qu''à vous.</p>'));
  exception when others then null;
  end;
  return r;
end $function$;

revoke all on function public.enregistrer_devis_pdf_signale(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.enregistrer_devis_pdf_signale(uuid, text, text, text) to service_role;

create or replace function public.signaler_fichier(p_client uuid, p_email text, p_fichier text, p_etape text default 'format', p_detail text default '')
 returns json
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c clients%rowtype;
  v_email text := coalesce(public.email_ok(p_email), 'destinataire inconnu');
  v_fichier text := left(coalesce(nullif(trim(regexp_replace(coalesce(p_fichier, ''), '[[:cntrl:]]+', ' ', 'g')), ''), 'fichier sans nom'), 90);
  v_debut text; v_deja boolean; v_raison text;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false); end if;

  if p_etape = 'format' then
    if v_fichier ~* '\.(ics|vcf|p7s|p7m|asc|mp4|mov|avi|mkv|webm|3gp|mp3|m4a|wav|ogg|opus|aac)$' then return json_build_object('envoyer', false); end if;
    v_raison := 'ce format n''est pas pris en charge';
  elsif (p_etape = 'lecture' and p_detail ~* 'password|encrypt|could not process|unable to process|not valid|invalid (pdf|image|base64)|no pages|exceeds|too large|at least one page|unsupported|empty')
     or (p_etape = 'conversion' and p_detail ~* '\m400\M|bad request|invalid|convert|conversion|import|export|too large|empty') then
    v_raison := case when p_detail ~* 'password|encrypt' then 'il est protégé par un mot de passe'
                     when p_detail ~* 'exceeds|too large' then 'il est trop lourd ou trop long'
                     else 'il est peut-être abîmé ou protégé' end;
  else
    -- Panne et non fichier en cause : alerte d'erreur habituelle, envoyée par Make.
    return public.alerte_erreur(p_client, 'Détection de l''envoi des devis', left('Lecture du fichier ' || v_fichier, 120), p_detail);
  end if;

  v_debut := 'Fichier impossible à lire, envoyé à ' || v_email || ' : ';
  select exists (select 1 from activite where client_id = p_client and date_evt > now() - interval '10 minutes' and starts_with(texte, v_debut)) into v_deja;
  insert into activite (client_id, texte) values (p_client, left(v_debut || v_fichier || ' (' || v_raison || ')', 300));
  if not v_deja then
    perform public.envoyer_mail(coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact)),
      'Un fichier envoyé n''a pas pu être lu',
      public.mail_interne('Fichier à vérifier',
        '<p style="margin:0 0 12px">Le fichier <strong>' || public.h(v_fichier) || '</strong>, envoyé à ' || public.h(v_email) || ', n''a pas pu être lu : ' || v_raison || '.</p>'
        || '<p style="margin:0 0 12px">Si c''est un devis, il <strong>n''est pas suivi</strong> et ne sera pas relancé. Renvoyez-le en PDF, Word, Excel ou photo pour qu''il le soit. Sinon, vous n''avez rien à faire.</p>'
        || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Ce message n''est envoyé qu''à vous.</p>'));
  end if;
  return json_build_object('envoyer', false);
end $function$;

revoke all on function public.signaler_fichier(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.signaler_fichier(uuid, text, text, text, text) to service_role;

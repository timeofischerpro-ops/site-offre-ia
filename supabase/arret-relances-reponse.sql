-- Arrêt des relances de devis quand le client final a répondu (bloc Devis et relances).
-- Ajout du 22/12/2026, à la demande du propriétaire. Fonctions réservées à service_role (scénarios Make). Aucun secret ici.
-- À exécuter après devis-hors-systeme.sql.
--
-- Principe : avant chaque relance, Make fait deux recherches dans le Gmail de l'artisan.
--   1. Un signe que l'échange continue (colonne `recherche`) : un mail reçu du destinataire APRÈS l'envoi du devis,
--      un mail reçu d'une autre adresse avec le numéro du devis dans l'objet, ou l'étiquette Gmail « Stop relance »
--      posée par l'artisan sur un mail envoyé à ce client (réponse par téléphone, devis signé sur papier…).
--   2. Un mail rejeté pour cette adresse (mailer-daemon, 20 derniers jours).
-- Un seul signe suffit : aucun brouillon n'est préparé et les relances de ce devis s'arrêtent pour de bon
-- (`devis.reponse_le`). Le statut du devis ne change pas : seul l'artisan sait s'il est accepté.
-- Un devis « signe » ou « refuse » n'est déjà plus relancé. Les réponses automatiques ne comptent pas.

alter table public.devis add column if not exists envoye_le timestamptz;   -- heure réelle du mail
alter table public.devis add column if not exists reponse_le timestamptz;  -- relances arrêtées (réponse, mail rejeté ou étiquette)

-- Heure d'envoi : celle du mail si Make l'a transmise, sinon l'heure de l'enregistrement.
create or replace function public.trg_devis_envoye_le()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.statut = 'envoye' and new.envoye_le is null and (tg_op = 'INSERT' or old.statut is distinct from 'envoye') then
    new.envoye_le := coalesce(to_timestamp(nullif(current_setting('app.mail_envoye_ts', true), '')::double precision), now());
  end if;
  return new;
end $function$;

create or replace trigger devis_envoye_le before insert or update of statut on public.devis
  for each row execute function public.trg_devis_envoye_le();

-- Mêmes fonctions que la détection, avec l'heure du mail (secondes Unix).
create or replace function public.marquer_documents_envoyes_le(p_client uuid, p_objet text, p_ts text)
 returns integer
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  perform set_config('app.mail_envoye_ts', coalesce(substring(p_ts from '^\d{9,11}$'), ''), true);
  return public.marquer_documents_envoyes(p_client, p_objet);
end $function$;

create or replace function public.enregistrer_devis_pdf_le(p_client uuid, p_email text, p_brut text, p_ts text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  perform set_config('app.mail_envoye_ts', coalesce(substring(p_ts from '^\d{9,11}$'), ''), true);
  return public.enregistrer_devis_pdf(p_client, p_email, p_brut);
end $function$;

-- Relances du jour, avec la recherche Gmail à faire avant chacune. Un devis qui a déjà reçu une réponse n'y est plus.
-- Heure d'envoi inconnue (devis plus ancien que cet ajout) : on compte à partir du lendemain, pour ne pas prendre
-- la demande de devis du matin pour une réponse.
-- p_ecart : nombre de jours minimum entre deux relances d'un même devis (4 dans Make). Sans lui, un devis ancien
-- jamais relancé (scénario en pause, par exemple) partirait trois fois en trois jours.
drop function if exists public.relances_devis_a_controler(uuid);
create or replace function public.relances_devis_a_controler(p_client uuid, p_ecart integer default 0)
 returns table(numero text, email_destinataire text, objet text, html text, rang integer, recherche text)
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select l.numero, l.email_destinataire, l.objet, l.html, l.rang,
         '{(from:' || e.mail || ' after:' || e.ts || ')'
         || case when l.numero not like 'SANS-N-%' and length(l.numero) >= 6 and l.numero ~ '^[A-Za-z0-9 ._/-]+$'
                 then ' (subject:"' || l.numero || '" after:' || e.ts || ' -from:me -from:mailer-daemon)' else '' end
         || ' (label:stop-relance to:' || e.mail || ' after:' || (e.ts - 86400) || ')}'
         || ' -subject:"réponse automatique" -subject:"automatic reply" -subject:"absence du bureau" -subject:"out of office" -subject:"message d''absence"'
  from public.liste_devis_a_relancer_pdf(p_client) l
  join devis d on d.client_id = p_client and d.numero = l.numero
  cross join lateral (select public.email_ok(l.email_destinataire) as mail,
    floor(extract(epoch from coalesce(d.envoye_le, (d.date_envoi + 1)::timestamp at time zone 'Europe/Paris')))::bigint as ts) e
  where d.reponse_le is null
    and (d.derniere_relance is null or public.aujourdhui() >= d.derniere_relance + p_ecart)
$function$;

-- p_message : « identifiant du signe trouvé | identifiant du mail de rejet », chaque partie vide si rien n'est trouvé.
create or replace function public.decider_relance(p_client uuid, p_numero text, p_message text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  d devis%rowtype; v_nom text;
  v_signe boolean := trim(split_part(coalesce(p_message, ''), '|', 1)) <> '';
  v_rejet boolean := trim(split_part(coalesce(p_message, ''), '|', 2)) <> '';
begin
  if not v_signe and not v_rejet then return 'relancer'; end if;
  update devis set reponse_le = now()
   where client_id = p_client and numero = p_numero and reponse_le is null returning * into d;
  if found then
    v_nom := case when d.numero like 'SANS-N-%' then 'du ' || public.date_fr(d.date_envoi) else 'n° ' || d.numero end || ' (' || d.destinataire || ')';
    insert into activite (client_id, texte) values (p_client, left(case
      when v_signe then 'Relances arrêtées, réponse reçue ou arrêt demandé : devis ' || v_nom
      else 'Relances arrêtées, adresse ' || d.email_destinataire || ' rejetée : devis ' || v_nom || ' à renvoyer' end, 220));
  end if;
  return 'arreter';
end $function$;

revoke all on function public.trg_devis_envoye_le() from public, anon, authenticated;
revoke all on function public.marquer_documents_envoyes_le(uuid, text, text) from public, anon, authenticated;
revoke all on function public.enregistrer_devis_pdf_le(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.relances_devis_a_controler(uuid, integer) from public, anon, authenticated;
revoke all on function public.decider_relance(uuid, text, text) from public, anon, authenticated;
grant execute on function public.marquer_documents_envoyes_le(uuid, text, text) to service_role;
grant execute on function public.enregistrer_devis_pdf_le(uuid, text, text, text) to service_role;
grant execute on function public.relances_devis_a_controler(uuid, integer) to service_role;
grant execute on function public.decider_relance(uuid, text, text) to service_role;

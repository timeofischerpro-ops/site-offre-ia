-- Chatbots du site public et de l'espace client (fonction Edge supabase/functions/chatbot/index.ts).
--
-- Ils répondent, c'est tout : aucun outil ne leur est donné, rien n'est envoyé et rien n'est modifié.
--   * mon_contexte_chatbot() est STABLE : PostgreSQL lui interdit toute écriture. Elle ne lit que les lignes
--     du client connecté (auth.uid()), même si ce compte est aussi administrateur ;
--   * les seules écritures sont l'historique des questions et les compteurs, faites par la fonction Edge.
--
-- Garde-fous de coût : par visiteur ou client et par jour, puis un plafond mensuel séparé pour le site et
-- pour les clients (un abus sur le site public ne coupe pas le chatbot des clients).
-- Historique : lisible par l'administrateur seul (vue admin), effacé au bout de 90 jours ou avec le compte client.

create table if not exists public.chatbot_messages (
  id bigint generated always as identity primary key,
  cree_le timestamptz not null default now(),
  espace text not null check (espace in ('site', 'client')),
  client_id uuid references public.clients (id) on delete cascade,
  conversation uuid not null,
  question text not null,
  reponse text,   -- vide si le chatbot n'a pas pu répondre
  check ((espace = 'client') = (client_id is not null))
);
create index if not exists chatbot_messages_date_idx on public.chatbot_messages (cree_le desc);
create index if not exists chatbot_messages_client_idx on public.chatbot_messages (client_id);
alter table public.chatbot_messages enable row level security;
revoke all on public.chatbot_messages from anon, authenticated;
grant select on public.chatbot_messages to authenticated;
drop policy if exists "Admin : lire les questions au chatbot" on public.chatbot_messages;
create policy "Admin : lire les questions au chatbot" on public.chatbot_messages
  for select to authenticated using ((select public.est_admin()));

-- cle : « site », « clients », empreinte du jour d'un visiteur (jamais son adresse IP) ou identifiant du client.
create table if not exists public.chatbot_compteurs (
  cle text not null,
  jour date not null,
  nombre int not null default 0,
  primary key (cle, jour)
);
alter table public.chatbot_compteurs enable row level security;
revoke all on public.chatbot_compteurs from anon, authenticated;

-- Compte une question et dit si elle est permise : 'ok', 'jour' (limite de la personne) ou 'mois' (plafond commun).
create or replace function public.chatbot_reserver(p_espace text, p_personne text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_total text := case p_espace when 'client' then 'clients' else 'site' end;
  v_max_personne int := case p_espace when 'client' then 40 else 20 end;
  v_max_jour int := case p_espace when 'client' then 200 else 150 end;
  v_max_mois int := 1000;
begin
  perform pg_advisory_xact_lock(hashtext('chatbot:' || v_total));
  if coalesce((select nombre from public.chatbot_compteurs where cle = p_personne and jour = v_jour), 0) >= v_max_personne then
    return 'jour';
  end if;
  if coalesce((select nombre from public.chatbot_compteurs where cle = v_total and jour = v_jour), 0) >= v_max_jour
     or coalesce((select sum(nombre) from public.chatbot_compteurs where cle = v_total and jour >= date_trunc('month', v_jour)::date), 0) >= v_max_mois then
    return 'mois';
  end if;
  insert into public.chatbot_compteurs as k (cle, jour, nombre) values (p_personne, v_jour, 1), (v_total, v_jour, 1)
    on conflict (cle, jour) do update set nombre = k.nombre + 1;
  return 'ok';
end $$;

-- Abonnement du client, enregistré par l'administrateur depuis sa fiche (« Calculer le devis »).
alter table public.clients add column if not exists abonnement jsonb;

create or replace function public.admin_enregistrer_abonnement(p_client uuid, p_boites int, p_engagement boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare v_briques text[]; d json;
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select briques into v_briques from public.clients where id = p_client;
  if not found then return json_build_object('ok', false, 'erreur', 'Client introuvable.'); end if;
  if coalesce(cardinality(v_briques), 0) = 0 then
    return json_build_object('ok', false, 'erreur', 'Enregistrez d''abord les blocs du client.');
  end if;
  d := public.calculer_devis(v_briques, null, coalesce(p_engagement, false), p_boites);
  if (d->>'ok')::boolean is not true then return d; end if;
  if (d->>'sur_mesure')::boolean then
    return json_build_object('ok', false, 'erreur', 'Devis sur mesure : le montant réel n''est pas calculable ici.');
  end if;
  update public.clients set abonnement = d::jsonb where id = p_client;
  perform public.journaliser('Abonnement', p_client, 'Enregistré : ' || array_to_string(v_briques, ', ') || ', ' || public.montant_fr((d->>'maintenance_mensuelle')::numeric) || ' par mois');
  return json_build_object('ok', true);
end $$;
revoke execute on function public.admin_enregistrer_abonnement(uuid, int, boolean) from public, anon;
grant execute on function public.admin_enregistrer_abonnement(uuid, int, boolean) to authenticated;

-- Tout ce que le chatbot de l'espace client a le droit de savoir : le dossier du client connecté, et rien d'autre.
-- L'IBAN n'est pas transmis. L'abonnement est celui enregistré par l'administrateur, sinon celui du devis accepté,
-- et seulement si ses blocs sont encore ceux du client : sinon le montant est absent et le chatbot dit qu'il ne l'a pas.
create or replace function public.mon_contexte_chatbot()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      select numero, destinataire, left(coalesce(objet, designation), 120) as objet, montant_ttc, statut, date_envoi, nb_relances, derniere_relance, signe_le, valide_jusqu_au
        from public.devis where client_id = v and not archive order by date_envoi desc nulls last, id desc limit 25) x),
    'factures_par_statut', (select json_agg(x) from (
      select type, statut, count(*) as nombre, sum(montant_ttc) as total_ttc from public.factures where client_id = v and not archive group by type, statut) x),
    'dernieres_factures', (select json_agg(x) from (
      select numero, type, tiers, montant_ttc, statut, date_emission, nb_relances, derniere_relance, payee_le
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
end $$;

revoke execute on function public.chatbot_reserver(text, text) from public, anon, authenticated;
grant execute on function public.chatbot_reserver(text, text) to service_role;
revoke execute on function public.mon_contexte_chatbot() from public, anon;
grant execute on function public.mon_contexte_chatbot() to authenticated;
grant select, insert on public.chatbot_messages to service_role;

-- Effacement automatique, tous les jours à 3 h 20 UTC.
select cron.schedule('chatbot-menage', '20 3 * * *', $c$
  delete from public.chatbot_messages where cree_le < now() - interval '90 days';
  delete from public.chatbot_compteurs where jour < current_date - 40;
$c$);

-- Les questions du client figurent dans ses exports. On complète la définition en place, sans la recopier ici :
-- d'autres fichiers (formulaires, suivi…) y ajoutent aussi leurs tables.
do $do$
declare r record; v_def text;
begin
  for r in select p.oid, case p.proname when 'exporter_client' then 'p_client' else 'p' end as cible
             from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('exporter_client', 'exporter_mes_donnees') loop
    v_def := pg_get_functiondef(r.oid);
    if position('chatbot_messages' in v_def) = 0 then
      execute replace(v_def, '''payeurs_signales'', coalesce(',
        '''chatbot_messages'', coalesce((select json_agg(t) from public.chatbot_messages t where t.client_id = ' || r.cible || '), ''[]''::json),' || E'\n    ''payeurs_signales'', coalesce(');
    end if;
  end loop;
end $do$;

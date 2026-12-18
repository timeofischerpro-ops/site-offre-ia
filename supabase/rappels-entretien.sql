-- Rappels d'entretien annuel et d'échéances de contrats (bloc « Suivi et dossiers clients »)
-- Fonctions réservées à service_role (appelées par le scénario Make
-- « [Modèle] Suivi – rappels d'entretien et de contrats »). Aucun secret ici.
--
-- Fonctionnement :
--   1. L'artisan tient la liste de ses échéances dans une feuille Google « Échéances »
--      (colonnes A à I, voir synchroniser_echeances). Il garde son outil habituel.
--   2. Chaque matin, Make lit la feuille et envoie son contenu (une ligne par échéance,
--      cellules séparées par une tabulation) à synchroniser_echeances.
--   3. preparer_rappels_entretien liste les échéances qui arrivent dans les N jours
--      (clients.rappel_entretien_jours, 30 par défaut) : un brouillon par client final
--      (à valider par l'artisan, rien ne part seul) et un récapitulatif pour l'artisan
--      (échéances à venir, clients sans email à appeler, échéances dépassées).
--   4. noter_rappel_entretien marque l'échéance comme rappelée : un seul rappel par échéance.
--   Quand l'entretien est fait, l'artisan note la date en colonne H : l'échéance suivante
--   est recalculée (date + périodicité), sans autre manipulation.

-- ---------------------------------------------------------------------------
-- 1. Réglage et table
-- ---------------------------------------------------------------------------
alter table public.clients add column if not exists rappel_entretien_jours integer not null default 30
  check (rappel_entretien_jours between 7 and 120);

create table if not exists public.echeances_entretien (
  id                 bigint generated always as identity primary key,
  client_id          uuid not null references public.clients(id) on delete cascade,
  nom                text not null,
  email              text,
  telephone          text,
  objet              text not null,
  type               text not null default 'entretien' check (type in ('entretien','contrat')),
  date_echeance      date,
  periodicite_mois   integer not null default 12 check (periodicite_mois between 1 and 120),
  fait_le            date,
  prochaine          date,
  actif              boolean not null default true,
  rappel_pour        date,          -- échéance pour laquelle le rappel a été préparé
  rappel_le          date,
  retard_signale_pour date,         -- échéance dépassée déjà signalée à l'artisan
  maj_le             timestamptz not null default now(),
  unique (client_id, nom, objet)
);
create index if not exists echeances_entretien_client_prochaine on public.echeances_entretien (client_id, prochaine);

alter table public.echeances_entretien enable row level security;
do $p$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'echeances_entretien') then
    create policy "Client : lire ses échéances" on public.echeances_entretien for select to authenticated
      using (client_id = (select auth.uid()));
    create policy "Admin : lire les échéances" on public.echeances_entretien for select to authenticated
      using (public.est_admin());
  end if;
end $p$;
revoke all on public.echeances_entretien from anon;
revoke insert, update, delete, truncate, trigger, references on public.echeances_entretien from authenticated;

-- ---------------------------------------------------------------------------
-- 2. Synchronisation depuis la feuille Google
-- ---------------------------------------------------------------------------
-- p_texte : une ligne par échéance, cellules séparées par une tabulation, dans l'ordre :
--   A Client | B Email | C Téléphone | D Objet (ex. « Entretien chaudière gaz »)
--   E Type (Entretien ou Contrat) | F Prochaine échéance (jj/mm/aaaa)
--   G Périodicité en mois (12 par défaut) | H Dernier entretien fait le (facultatif)
--   I Actif (oui/non, oui par défaut)
-- Les lignes absentes de la feuille passent inactives (jamais supprimées).
create or replace function public.synchroniser_echeances(p_client uuid, p_texte text)
returns json
language plpgsql
set search_path = public
as $$
declare
  ligne text; c text[]; n int := 0; ignorees int := 0; vus text[] := '{}';
  v_nom text; v_objet text; v_type text; v_ech date; v_per int; v_fait date; v_actif boolean; v_proch date;
begin
  if not exists (select 1 from clients where id = p_client) then
    return json_build_object('ok', false, 'erreur', 'Client introuvable');
  end if;
  foreach ligne in array regexp_split_to_array(coalesce(p_texte, ''), E'\r?\n') loop
    if trim(replace(ligne, E'\t', '')) = '' then continue; end if;
    c := string_to_array(ligne, E'\t');
    v_nom   := left(nullif(trim(coalesce(c[1], '')), ''), 120);
    v_objet := left(nullif(trim(coalesce(c[4], '')), ''), 160);
    v_ech   := public.date_depuis_texte(c[6]);
    v_fait  := public.date_depuis_texte(c[8]);
    if v_nom is null or v_objet is null or (v_ech is null and v_fait is null) then
      ignorees := ignorees + 1; continue;
    end if;
    v_type  := case when lower(coalesce(c[5], '')) like 'contrat%' then 'contrat' else 'entretien' end;
    v_per   := coalesce(public.nombre_depuis_texte(c[7])::int, 12);
    if v_per < 1 or v_per > 120 then v_per := 12; end if;
    v_actif := lower(trim(coalesce(c[9], ''))) not in ('non', 'n', 'false', '0', 'arrêté', 'arrete');
    -- Prochaine échéance : la plus tardive entre la date saisie et « fait le + périodicité »
    v_proch := greatest(v_ech, (v_fait + make_interval(months => v_per))::date);
    insert into echeances_entretien as e (client_id, nom, email, telephone, objet, type, date_echeance,
                                          periodicite_mois, fait_le, prochaine, actif, maj_le)
    values (p_client, v_nom, public.email_ok(c[2]), left(nullif(trim(coalesce(c[3], '')), ''), 30), v_objet, v_type,
            v_ech, v_per, v_fait, v_proch, v_actif, now())
    on conflict (client_id, nom, objet) do update
      set email = excluded.email, telephone = excluded.telephone, type = excluded.type,
          date_echeance = excluded.date_echeance, periodicite_mois = excluded.periodicite_mois,
          fait_le = excluded.fait_le, prochaine = excluded.prochaine, actif = excluded.actif, maj_le = now();
    vus := vus || (v_nom || E'\x1f' || v_objet);
    n := n + 1;
  end loop;
  update echeances_entretien set actif = false, maj_le = now()
   where client_id = p_client and actif and not ((nom || E'\x1f' || objet) = any(vus));
  return json_build_object('ok', true, 'lignes', n, 'ignorees', ignorees);
end $$;

-- ---------------------------------------------------------------------------
-- 3. Préparation des rappels (brouillons pour les clients finaux + récapitulatif artisan)
-- ---------------------------------------------------------------------------
create or replace function public.preparer_rappels_entretien(p_client uuid)
returns json
language plpgsql
set search_path = public
as $$
declare
  c clients%rowtype; jours int; auj date := public.aujourdhui();
  rappels json; lignes text := ''; nb_brouillons int := 0; nb_appeler int := 0; nb_retard int := 0;
  r record; dest text; corps text; tel text;
begin
  select * into c from clients where id = p_client;
  if not found then return json_build_object('rappels', '[]'::json); end if;
  jours := coalesce(c.rappel_entretien_jours, 30);
  tel := public.tel_affiche(c.telephone);

  -- Brouillons pour les clients finaux qui ont une adresse email
  select coalesce(json_agg(json_build_object(
           'id', e.id, 'nom', e.nom, 'email', e.email,
           'objet', case e.type when 'contrat' then 'Votre contrat arrive à échéance – ' || c.nom_entreprise
                                else 'Entretien à prévoir – ' || c.nom_entreprise end,
           'html', public.mail_client(p_client,
             public.salut(e.nom) || ',<br><br>' ||
             case e.type
               when 'contrat' then 'Votre ' || case when lower(e.objet) like 'contrat%' then '' else 'contrat ' end
                 || '<b>' || public.h(lower(left(e.objet, 1)) || substr(e.objet, 2)) || '</b> arrive à échéance le <b>' || public.date_fr(e.prochaine) || '</b>.'
                 || '<br><br>Souhaitez-vous le renouveler ? Répondez simplement à ce message et nous nous occupons du reste.'
               else 'L''entretien de votre <b>' || public.h(lower(left(e.objet, 1)) || substr(e.objet, 2)) || '</b> arrive à échéance le <b>' || public.date_fr(e.prochaine) || '</b>.'
                 || '<br><br>Pour convenir d''un rendez-vous, répondez simplement à ce message en nous indiquant vos disponibilités'
                 || coalesce(' ou appelez-nous au ' || public.h(tel), '') || '.'
                 || '<br><br>Un entretien régulier évite les pannes et prolonge la durée de vie de votre installation.'
             end)
         ) order by e.prochaine), '[]'::json),
         count(*)
    into rappels, nb_brouillons
    from echeances_entretien e
   where e.client_id = p_client and e.actif and e.email is not null
     and e.prochaine between auj and auj + jours
     and e.rappel_pour is distinct from e.prochaine;

  -- Récapitulatif pour l'artisan : à venir (brouillon prêt ou à appeler), puis dépassées
  for r in
    select e.*, case when e.prochaine < auj then 'retard'
                     when e.email is null then 'appeler' else 'brouillon' end as quoi
      from echeances_entretien e
     where e.client_id = p_client and e.actif
       and ((e.prochaine between auj and auj + jours and e.rappel_pour is distinct from e.prochaine)
         or (e.prochaine < auj and e.prochaine >= auj - 90 and e.retard_signale_pour is distinct from e.prochaine))
     order by e.prochaine
  loop
    lignes := lignes || '<tr><td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || public.h(r.nom) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' || public.h(r.objet) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb;white-space:nowrap">' || public.date_fr(r.prochaine) || '</td>'
      || '<td style="padding:6px 10px;border-bottom:1px solid #e4e7eb">' ||
         case r.quoi
           when 'brouillon' then 'Brouillon prêt dans Gmail, à relire et envoyer'
           when 'appeler' then 'Pas d''email : à appeler' || coalesce(' au ' || public.h(public.tel_affiche(r.telephone)), '')
           else 'Échéance dépassée sans entretien noté : à relancer, ou date à noter en colonne H'
         end || '</td></tr>';
    if r.quoi = 'appeler' then nb_appeler := nb_appeler + 1; end if;
    if r.quoi = 'retard' then nb_retard := nb_retard + 1; end if;
  end loop;

  -- Les échéances sans email et les retards ne passent qu'une fois dans le récapitulatif
  update echeances_entretien set rappel_pour = prochaine, rappel_le = auj
   where client_id = p_client and actif and email is null
     and prochaine between auj and auj + jours and rappel_pour is distinct from prochaine;
  update echeances_entretien set retard_signale_pour = prochaine
   where client_id = p_client and actif and prochaine < auj and prochaine >= auj - 90
     and retard_signale_pour is distinct from prochaine;

  if lignes = '' then
    return json_build_object('rappels', rappels);
  end if;

  dest := coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact));
  corps := 'Bonjour,<br><br>Voici les entretiens et contrats qui arrivent à échéance dans les ' || jours || ' prochains jours'
    || case when nb_retard > 0 then ', ainsi que les échéances dépassées' else '' end || '.'
    || case when nb_brouillons > 0 then ' <b>' || nb_brouillons || ' brouillon' || case when nb_brouillons > 1 then 's' else '' end
         || ' de rappel</b> ' || case when nb_brouillons > 1 then 'vous attendent' else 'vous attend' end
         || ' dans Gmail : rien ne part sans votre validation.' else '' end
    || '<table style="border-collapse:collapse;width:100%;font-size:14px;margin-top:14px">'
    || '<tr><th style="text-align:left;padding:6px 10px;background:#f3f5f7">Client</th><th style="text-align:left;padding:6px 10px;background:#f3f5f7">Objet</th>'
    || '<th style="text-align:left;padding:6px 10px;background:#f3f5f7">Échéance</th><th style="text-align:left;padding:6px 10px;background:#f3f5f7">À faire</th></tr>'
    || lignes || '</table><br>'
    || 'Quand un entretien est fait, notez sa date dans la colonne H de votre feuille « Échéances » : la prochaine échéance se recalcule toute seule.';
  perform public.journaliser('Rappels d''entretien', p_client,
    nb_brouillons || ' brouillon(s), ' || nb_appeler || ' à appeler, ' || nb_retard || ' échéance(s) dépassée(s)');
  return json_build_object(
    'rappels', rappels,
    'alerte', case when dest is null then null else json_build_object(
      'email', dest,
      'objet', 'Entretiens et contrats à venir – ' || c.nom_entreprise,
      'html', public.mail_interne('Entretiens et contrats à venir', corps)) end);
end $$;

-- ---------------------------------------------------------------------------
-- 4. Marquer un rappel préparé (après création du brouillon Gmail)
-- ---------------------------------------------------------------------------
create or replace function public.noter_rappel_entretien(p_client uuid, p_id bigint)
returns void
language sql
set search_path = public
as $$
  update echeances_entretien set rappel_pour = prochaine, rappel_le = public.aujourdhui()
   where client_id = p_client and id = p_id
$$;

revoke all on function public.synchroniser_echeances(uuid, text) from public, anon, authenticated;
revoke all on function public.preparer_rappels_entretien(uuid) from public, anon, authenticated;
revoke all on function public.noter_rappel_entretien(uuid, bigint) from public, anon, authenticated;
grant execute on function public.synchroniser_echeances(uuid, text) to service_role;
grant execute on function public.preparer_rappels_entretien(uuid) to service_role;
grant execute on function public.noter_rappel_entretien(uuid, bigint) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Export des données : ajouter les échéances (exporter_client, exporter_mes_donnees)
-- ---------------------------------------------------------------------------
do $x$
declare d text; v text;
begin
  foreach v in array array['p_client', 'p'] loop
    d := pg_get_functiondef(case v when 'p_client' then 'public.exporter_client(uuid)'::regprocedure
                                   else 'public.exporter_mes_donnees()'::regprocedure end);
    if position('echeances_entretien' in d) = 0 then
      d := replace(d,
        $r$'demandes_appel', coalesce((select json_agg(t) from public.demandes_appel t where t.client_id = $r$ || v || $r$), '[]'::json)$r$,
        $r$'demandes_appel', coalesce((select json_agg(t) from public.demandes_appel t where t.client_id = $r$ || v || $r$), '[]'::json),
    'echeances_entretien', coalesce((select json_agg(t) from public.echeances_entretien t where t.client_id = $r$ || v || $r$), '[]'::json)$r$);
      execute d;
    end if;
  end loop;
end $x$;

-- ---------------------------------------------------------------------------
-- 6. Questionnaire : lien de la feuille « Échéances » (décision du propriétaire du 18/12)
--    et bilan mensuel : nombre de rappels d'entretien et de contrats préparés
-- ---------------------------------------------------------------------------
alter table public.clients add column if not exists feuille_echeances_url text;

do $x$
declare d text;
begin
  -- configurer_client : lien Google Sheets en https uniquement, champ facultatif
  d := pg_get_functiondef('public.configurer_client(uuid, jsonb)'::regprocedure);
  if position('feuille_echeances_url' in d) = 0 then
    d := replace(d, $a$  select * into c from clients where id = p_client;$a$,
$a$  -- Lien de la feuille « Échéances » (rappels d'entretien) : Google Sheets en https uniquement
  if r ? 'feuille_echeances_url' then
    v := trim(coalesce(r->>'feuille_echeances_url',''));
    if v = '' then update clients set feuille_echeances_url = null where id = p_client; appl := appl || 'feuille_echeances_url'::text;
    elsif v ~* '^https://docs\.google\.com/spreadsheets/[^[:space:]<>"]+$' and length(v) <= 500 then update clients set feuille_echeances_url = v where id = p_client; appl := appl || 'feuille_echeances_url'::text;
    else ign := ign || jsonb_build_object('champ','feuille_echeances_url','raison','lien Google Sheets attendu'); end if;
  end if;

  select * into c from clients where id = p_client;$a$);
    d := replace(d, $a$  if c.email_alertes is null then facul := facul || 'email_alertes'::text; end if;$a$,
$a$  if c.email_alertes is null then facul := facul || 'email_alertes'::text; end if;
  if c.feuille_echeances_url is null then facul := facul || 'feuille_echeances_url'::text; end if;$a$);
    if position('lien Google Sheets attendu' in d) = 0 or position('facul || ''feuille_echeances_url''' in d) = 0 then
      raise exception 'configurer_client : remplacement non appliqué';
    end if;
    execute d;
  end if;

  -- bilan_mensuel_chiffres : rappels préparés dans le mois
  d := pg_get_functiondef('public.bilan_mensuel_chiffres(uuid, date)'::regprocedure);
  if position('rappels_entretien' in d) = 0 then
    d := replace(d, $a$    'demandes_urgentes',$a$,
$a$    'rappels_entretien', (select count(*) from echeances_entretien where client_id = p_client and rappel_le >= d and rappel_le < f),
    'demandes_urgentes',$a$);
    if position('rappels_entretien' in d) = 0 then raise exception 'bilan_mensuel_chiffres : remplacement non appliqué'; end if;
    execute d;
  end if;

  -- bilan_mensuel : une ligne « Rappels d'entretien et de contrats préparés »
  d := pg_get_functiondef('public.bilan_mensuel(uuid, date)'::regprocedure);
  if position('rappels_entretien' in d) = 0 then
    d := replace(d, $a$  function_rien := v_lignes = '' and v_h = 0;$a$,
$a$  if coalesce((k->>'rappels_entretien')::int, 0) > 0 then
    v_lignes := v_lignes || format(ligne, 'Rappels d''entretien et de contrats préparés', '', k->>'rappels_entretien');
  end if;
  function_rien := v_lignes = '' and v_h = 0;$a$);
    if position('rappels_entretien' in d) = 0 then raise exception 'bilan_mensuel : remplacement non appliqué'; end if;
    execute d;
  end if;
end $x$;

do $x$
declare d text;
begin
  -- soumettre_questionnaire et sauver_brouillon_questionnaire : accepter le nouveau champ
  d := pg_get_functiondef('public.soumettre_questionnaire(jsonb)'::regprocedure);
  if position('feuille_echeances_url' in d) = 0 then
    d := replace(d, $a$'avis_google_url','email_alertes'];$a$, $a$'avis_google_url','email_alertes','feuille_echeances_url'];$a$);
    d := replace(d, $a$          (14,'Adresse des alertes', coalesce(c.email_alertes,'identique au contact')),$a$,
$a$          (14,'Adresse des alertes', coalesce(c.email_alertes,'identique au contact')),
          (14.5,'Feuille des échéances d''entretien', coalesce(c.feuille_echeances_url,'—')),$a$);
    if position('''feuille_echeances_url''];' in d) = 0 or position('Feuille des échéances' in d) = 0 then
      raise exception 'soumettre_questionnaire : remplacement non appliqué';
    end if;
    execute d;
  end if;
  d := pg_get_functiondef('public.sauver_brouillon_questionnaire(jsonb)'::regprocedure);
  if position('feuille_echeances_url' in d) = 0 then
    d := replace(d, $a$'avis_google_url','email_alertes','acces','message'];$a$, $a$'avis_google_url','email_alertes','feuille_echeances_url','acces','message'];$a$);
    if position('feuille_echeances_url' in d) = 0 then raise exception 'sauver_brouillon_questionnaire : remplacement non appliqué'; end if;
    execute d;
  end if;
end $x$;

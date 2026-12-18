-- Trésorerie à 30 jours, réponse aux candidatures, veille des marchés publics (BOAMP)
-- et brouillon de réponse aux avis Google. Ajouts du 18/12/2026, validés par le propriétaire.
-- Fonctions réservées à service_role (appelées par les scénarios Make). Aucun secret ici.
--
--   Idée                         | Bloc                       | Où
--   -----------------------------+----------------------------+------------------------------------------
--   Trésorerie à 30 jours        | Facturation en brouillon   | preparer_point_du_matin + tresorerie_30j
--   Réponse aux candidatures     | Emails et demandes         | modèle « tri » (catégorie Candidature)
--   Veille des marchés publics   | Devis et relances          | modèle « Devis – veille des marchés publics »
--   Réponse aux avis Google      | Suivi et dossiers clients  | modèle « Suivi – réponse aux avis Google »
--
-- Garde-fous : la réponse aux candidatures est un accusé de réception automatique,
-- jamais une proposition d'entretien (aucun rendez-vous posé dans l'Agenda). La réponse
-- aux avis reste un brouillon envoyé à l'artisan, qui la publie lui-même. La veille et la
-- trésorerie ne vont qu'à l'artisan.

-- ---------------------------------------------------------------------------
-- 1. Réglages et tables
-- ---------------------------------------------------------------------------
alter table public.clients add column if not exists delai_fournisseurs_jours integer not null default 30
  check (delai_fournisseurs_jours between 0 and 120);
alter table public.clients add column if not exists veille_marches_departements text;  -- ex. « 71, 21 »
alter table public.clients add column if not exists veille_marches_mots_cles text;     -- ex. « chauffage, plomberie »

-- Charges fixes connues (salaires, URSSAF, loyer, crédit, leasing...) pour la trésorerie à 30 jours.
create table if not exists public.charges_recurrentes (
  id               bigint generated always as identity primary key,
  client_id        uuid not null references public.clients(id) on delete cascade,
  libelle          text not null,
  montant          numeric(12,2) not null check (montant > 0),
  prochaine        date not null,                       -- prochaine date de sortie
  periodicite_mois integer not null default 1 check (periodicite_mois between 1 and 12),
  actif            boolean not null default true,
  maj_le           timestamptz not null default now()
);
create index if not exists charges_recurrentes_client on public.charges_recurrentes (client_id);

create table if not exists public.candidatures (
  id          bigint generated always as identity primary key,
  client_id   uuid not null references public.clients(id) on delete cascade,
  recu_le     timestamptz not null default now(),
  nom         text,
  email       text,
  objet       text,
  reponse_le  timestamptz,        -- accusé de réception automatique envoyé
  signale_le  date                -- jour où elle a figuré dans le point du matin
);
create index if not exists candidatures_client on public.candidatures (client_id, recu_le);

create table if not exists public.marches_vus (
  client_id   uuid not null references public.clients(id) on delete cascade,
  idweb       text not null,
  objet       text,
  acheteur    text,
  date_limite date,
  url         text,
  vu_le       date not null default (now() at time zone 'Europe/Paris')::date,
  primary key (client_id, idweb)
);

create table if not exists public.avis_google (
  id          bigint generated always as identity primary key,
  client_id   uuid not null references public.clients(id) on delete cascade,
  avis_ref    text not null,
  auteur      text,
  note        integer check (note between 1 and 5),
  texte       text,
  recu_le     timestamptz not null default now(),
  brouillon   text,
  prepare_le  timestamptz,
  unique (client_id, avis_ref)
);

do $p$
declare t text;
begin
  foreach t in array array['charges_recurrentes','candidatures','marches_vus','avis_google'] loop
    execute format('alter table public.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t) then
      execute format('create policy "Client : lire ses lignes" on public.%I for select to authenticated using (client_id = (select auth.uid()))', t);
      execute format('create policy "Admin : tout lire" on public.%I for select to authenticated using (public.est_admin())', t);
    end if;
  end loop;
end $p$;

-- ---------------------------------------------------------------------------
-- 2. Trésorerie à 30 jours (affichée dans le point du matin)
-- ---------------------------------------------------------------------------
-- Charges fixes : une ligne par charge, cellules séparées par une tabulation :
--   Libellé | Montant | Prochaine date (jj/mm/aaaa) | Périodicité en mois (1 par défaut)
-- Remplace la liste du client (renseignée à l'installation, ou lue dans une feuille Google) :
-- les anciennes lignes passent inactives, jamais supprimées.
create or replace function public.definir_charges_recurrentes(p_client uuid, p_texte text)
returns json
language plpgsql
set search_path = public
as $$
declare ligne text; c text[]; n int := 0; ignorees int := 0; v_m numeric; v_d date; v_p int;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  if not exists (select 1 from clients where id = p_client) then
    return json_build_object('ok', false, 'erreur', 'Client introuvable');
  end if;
  update charges_recurrentes set actif = false, maj_le = now() where client_id = p_client and actif;
  foreach ligne in array regexp_split_to_array(coalesce(p_texte, ''), E'\r?\n') loop
    if trim(replace(ligne, E'\t', '')) = '' then continue; end if;
    c := string_to_array(ligne, E'\t');
    v_m := public.nombre_depuis_texte(c[2]);
    v_d := public.date_depuis_texte(c[3]);
    v_p := coalesce(nullif(regexp_replace(coalesce(c[4], ''), '\D', '', 'g'), '')::int, 1);
    if coalesce(trim(c[1]), '') = '' or v_m is null or v_m <= 0 or v_d is null or v_p not between 1 and 12 then
      ignorees := ignorees + 1; continue;
    end if;
    insert into charges_recurrentes (client_id, libelle, montant, prochaine, periodicite_mois)
    values (p_client, left(trim(c[1]), 120), round(v_m, 2), v_d, v_p);
    n := n + 1;
  end loop;
  return json_build_object('ok', true, 'charges', n, 'ignorees', ignorees);
end $$;

create or replace function public.tresorerie_30j(p_client uuid)
returns json
language plpgsql
stable
set search_path = public
as $$
declare
  v_jour date := public.aujourdhui(); v_fin date := public.aujourdhui() + 30;
  c clients%rowtype;
  v_entrees numeric := 0; v_sorties numeric := 0; v_impayes numeric := 0; n_impayes int := 0;
  l_grosses text; corps text; v_ecart numeric;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;

  -- Encaissements attendus : factures clients émises, non payées, échéance dans les 30 jours (ou déjà passée sans être en retard)
  select coalesce(sum(montant_ttc), 0) into v_entrees from factures
   where client_id = p_client and type = 'client' and statut = 'en_attente' and coalesce(archive, false) = false
     and montant_ttc > 0 and date_emission + coalesce(c.delai_paiement_jours, 30) <= v_fin;
  -- Impayés en retard : montrés à part, jamais comptés comme une rentrée sûre
  select coalesce(sum(montant_ttc), 0), count(*) into v_impayes, n_impayes from factures
   where client_id = p_client and type = 'client' and statut = 'retard' and coalesce(archive, false) = false and montant_ttc > 0;

  -- Sorties : factures fournisseurs à payer + charges fixes qui tombent dans les 30 jours
  with sorties as (
    select coalesce(nullif(trim(tiers), ''), 'Fournisseur') as libelle, montant_ttc as montant,
           greatest(date_emission + c.delai_fournisseurs_jours, v_jour) as quand
      from factures
     where client_id = p_client and type = 'fournisseur' and statut in ('en_attente', 'retard')
       and coalesce(archive, false) = false and montant_ttc > 0
       and date_emission + c.delai_fournisseurs_jours <= v_fin
    union all
    select cr.libelle, cr.montant, d::date
      from charges_recurrentes cr,
           generate_series(cr.prochaine::timestamp, v_fin::timestamp, make_interval(months => cr.periodicite_mois)) d
     where cr.client_id = p_client and cr.actif and d::date >= v_jour
  )
  select coalesce(sum(montant), 0),
         coalesce((select string_agg('<li style="margin:3px 0">' || to_char(g.quand, 'DD/MM') || ' – ' || public.h(g.libelle) || ' : ' || public.eur(g.montant) || '</li>', '' order by g.quand)
                     from (select * from sorties order by montant desc limit 3) g), '')
    into v_sorties, l_grosses
    from sorties;

  v_ecart := v_entrees - v_sorties;
  if v_entrees = 0 and v_sorties = 0 and v_impayes = 0 then
    return json_build_object('a_afficher', false, 'entrees', 0, 'sorties', 0, 'impayes', 0, 'ecart', 0, 'html', '');
  end if;

  corps := '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Trésorerie des 30 prochains jours</h2>'
    || '<table role="presentation" width="100%" style="border-collapse:collapse;font-size:14px">'
    || '<tr><td style="padding:4px 0">Encaissements attendus</td><td style="padding:4px 0;text-align:right;font-weight:700">' || public.eur(v_entrees) || '</td></tr>'
    || '<tr><td style="padding:4px 0">Sorties prévues</td><td style="padding:4px 0;text-align:right;font-weight:700">' || public.eur(v_sorties) || '</td></tr>'
    || '<tr><td style="padding:4px 0;border-top:1px solid #e3e8ee">Écart sur 30 jours</td><td style="padding:4px 0;border-top:1px solid #e3e8ee;text-align:right;font-weight:700;color:'
    || case when v_ecart < 0 then '#b42318' else '#047857' end || '">' || case when v_ecart < 0 then '− ' || public.eur(-v_ecart) else public.eur(v_ecart) end || '</td></tr>'
    || case when n_impayes > 0 then '<tr><td style="padding:4px 0;color:#b45309">Impayés en retard (non comptés)</td><td style="padding:4px 0;text-align:right;color:#b45309">' || public.eur(v_impayes) || '</td></tr>' else '' end
    || '</table>'
    || case when l_grosses <> '' then '<p style="margin:10px 0 2px;font-size:13px;color:#52606d">Plus grosses sorties :</p><ul style="margin:0;padding-left:20px">' || l_grosses || '</ul>' else '' end
    || case when v_ecart < 0 then '<p style="margin:10px 0 0;color:#b42318">Les sorties prévues dépassent les encaissements attendus. Vérifiez votre solde bancaire'
         || case when n_impayes > 0 then ' et pensez aux impayés à relancer' else '' end || '.</p>' else '' end
    || '<p style="margin:8px 0 0;font-size:12px;color:#7a8794">Calcul à partir de vos factures et de vos charges fixes connues, hors solde du compte bancaire.</p>';

  return json_build_object('a_afficher', true, 'entrees', v_entrees, 'sorties', v_sorties, 'impayes', v_impayes, 'ecart', v_ecart, 'html', corps);
end $$;

-- Point du matin : même contenu qu'avant, plus les candidatures reçues et, si le client a le bloc
-- « Facturation en brouillon » (clients.briques), la trésorerie à 30 jours.
create or replace function public.preparer_point_du_matin(p_client uuid, p_rdv text default '')
returns json
language plpgsql
set search_path = public
as $function$
declare
  c clients%rowtype; v_jour date := public.aujourdhui();
  n_devis integer; n_urg integer; n_rdv integer; n_fact integer; n_cand integer; total integer;
  l_devis text; l_urg text; l_rdv text; l_fact text; l_cand text; v_rdv text := coalesce(p_rdv,'');
  tr json; function_corps text;
begin
  select * into c from clients where id = p_client;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(numero) || ' – ' || public.h(destinataire) || coalesce(' (' || public.eur_ou_null(montant_ttc) || ')','') || '</li>', '' order by date_envoi), '')
    into n_devis, l_devis from devis where client_id = p_client and statut = 'envoye';
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(coalesce(expediteur,'?')) || ' : ' || public.h(objet) || '</li>', '' order by recu_le), '')
    into n_urg, l_urg from emails_urgents where client_id = p_client and (not traite or traite_le = v_jour);
  update emails_urgents set traite = true, traite_le = v_jour where client_id = p_client and not traite;
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(l) || '</li>', ''), '')
    into n_rdv, l_rdv from unnest(string_to_array(v_rdv, E'\n')) l where trim(l) <> '';
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(numero) || ' – ' || public.h(tiers) || coalesce(' (' || public.eur_ou_null(montant_ttc) || ')','') || '</li>', '' order by date_emission), '')
    into n_fact, l_fact from factures where client_id = p_client and type = 'client' and statut = 'retard';
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(coalesce(nullif(trim(nom),''), email, '?')) || coalesce(' : ' || public.h(nullif(trim(objet),'')), '') || '</li>', '' order by recu_le), '')
    into n_cand, l_cand from candidatures where client_id = p_client and (signale_le is null or signale_le = v_jour);
  update candidatures set signale_le = v_jour where client_id = p_client and signale_le is null;
  if 'Facturation en brouillon' = any(coalesce(c.briques, '{}')) then
    tr := public.tresorerie_30j(p_client);
  else
    tr := json_build_object('a_afficher', false, 'html', '');
  end if;
  total := n_devis + n_urg + n_fact;

  insert into point_du_matin (client_id, date_envoi, elements_a_valider) values (p_client, v_jour, total)
  on conflict (client_id, date_envoi) do update set elements_a_valider = excluded.elements_a_valider;
  perform public.enregistrer_passage(p_client, 'Point du matin', 'matin', 0.1, 0, 'actif', null, null);

  function_corps :=
     '<table role="presentation" width="100%" style="border-collapse:collapse;margin-bottom:6px"><tr>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_devis || '</div><div style="font-size:12px;color:#52606d">devis en attente</div></td><td width="8"></td>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_urg || '</div><div style="font-size:12px;color:#52606d">emails urgents</div></td><td width="8"></td>' ||
     '<td style="padding:10px;text-align:center;background:#f3f5f7;border-radius:8px"><div style="font-size:24px;font-weight:700;color:#0b1220">' || n_rdv || '</div><div style="font-size:12px;color:#52606d">rendez-vous aujourd''hui</div></td>' ||
     '</tr></table>' ||
     case when n_urg > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Emails urgents</h2><ul style="margin:0;padding-left:20px">' || l_urg || '</ul>' else '' end ||
     case when n_rdv > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Rendez-vous du jour</h2><ul style="margin:0;padding-left:20px">' || l_rdv || '</ul>' else '' end ||
     case when n_devis > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Devis en attente de réponse</h2><ul style="margin:0;padding-left:20px">' || l_devis || '</ul>' else '' end ||
     case when n_fact > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#b45309">Factures en retard</h2><ul style="margin:0;padding-left:20px">' || l_fact || '</ul>' else '' end ||
     case when n_cand > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#0b1220">Candidatures reçues</h2><ul style="margin:0;padding-left:20px">' || l_cand || '</ul>'
          || '<p style="margin:4px 0 0;font-size:12px;color:#7a8794">Chaque candidat a reçu un accusé de réception. Aucun entretien n''est proposé sans vous.</p>' else '' end ||
     coalesce(tr->>'html', '') ||
     case when total + n_rdv + n_cand = 0 and coalesce((tr->>'a_afficher')::boolean, false) = false then '<p style="margin:14px 0 0">Rien à traiter ce matin.</p>' else '' end;

  return json_build_object('email', c.email_contact, 'objet', 'Votre point du matin – ' || to_char(v_jour,'DD/MM/YYYY'),
    'html', public.mail_interne('Votre point du matin', function_corps), 'elements', total,
    'devis', n_devis, 'urgents', n_urg, 'rdv', n_rdv, 'retards', n_fact, 'candidatures', n_cand,
    'tresorerie_ecart', (tr->>'ecart')::numeric);
end $function$;

-- ---------------------------------------------------------------------------
-- 3. Réponse automatique aux candidatures (bloc « Emails et demandes »)
-- ---------------------------------------------------------------------------
-- Appelée par le tri des mails quand Claude classe le premier message d'un fil en « Candidature ».
-- Renvoie le mail d'accusé de réception (envoyer = false si l'adresse est invalide ou si ce
-- candidat a déjà reçu une réponse dans les 30 derniers jours). Jamais de proposition d'entretien.
create or replace function public.reponse_candidature(p_client uuid, p_nom text, p_email text, p_objet text default null)
returns json
language plpgsql
set search_path = public
as $$
declare
  v_email text := public.email_ok(p_email);   -- adresse extraite et normalisée, ou null
  v_nom text := nullif(left(trim(coalesce(p_nom, '')), 120), '');
  v_ent text; deja boolean; corps text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  if not exists (select 1 from clients where id = p_client) then
    return json_build_object('envoyer', false, 'raison', 'Client introuvable');
  end if;
  select nullif(trim(nom_entreprise), '') into v_ent from clients where id = p_client;
  select v_email is not null and exists (select 1 from candidatures where client_id = p_client and email = v_email
                  and reponse_le > now() - interval '30 days') into deja;

  insert into candidatures (client_id, nom, email, objet, reponse_le)
  values (p_client, v_nom, coalesce(v_email, left(nullif(trim(coalesce(p_email, '')), ''), 200)), left(nullif(trim(coalesce(p_objet, '')), ''), 200),
          case when v_email is not null and not deja then now() end);
  perform public.enregistrer_passage(p_client, 'Réponse aux candidatures', 'emails', 0.1, 1, 'actif', null, null);

  if v_email is null or deja then
    return json_build_object('envoyer', false, 'raison', case when deja then 'Déjà répondu' else 'Adresse invalide' end);
  end if;

  corps := 'Bonjour' || coalesce(' ' || public.h(v_nom), '') || ',<br><br>'
    || 'Nous avons bien reçu votre candidature et nous vous en remercions. '
    || 'Nous l''étudions avec attention et nous reviendrons vers vous si votre profil correspond à nos besoins.'
    || '<br><br><span style="font-size:12px;color:#7a8794">Ce message est une réponse automatique.</span>';  -- signature ajoutée par mail_client
  return json_build_object('envoyer', true, 'email', v_email,
    'objet', 'Candidature bien reçue' || coalesce(' – ' || v_ent, ''),
    'html', public.mail_client(p_client, corps));
end $$;

-- ---------------------------------------------------------------------------
-- 4. Veille des marchés publics BOAMP (bloc « Devis et relances »)
-- ---------------------------------------------------------------------------
-- Données ouvertes du BOAMP (DILA), API Opendatasoft, sans clé :
--   https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records
-- veille_marches_requete renvoie le filtre « where » (ODSQL) des 7 derniers jours,
-- construit depuis clients.veille_marches_departements et veille_marches_mots_cles.
create or replace function public.veille_marches_requete(p_client uuid)
returns json
language plpgsql
stable
set search_path = public
as $$
declare
  c clients%rowtype; deps text[]; mots text[]; w text; d text; m text; parts text[];
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;
  if not found then return json_build_object('actif', false); end if;
  select coalesce(array_agg(distinct upper(x)), '{}') into deps
    from regexp_split_to_table(coalesce(c.veille_marches_departements, ''), '[,;[:space:]]+') x
   where upper(x) ~ '^(0?[1-9]|[1-8][0-9]|9[0-5]|2A|2B|97[1-6])$';
  select coalesce(array_agg(distinct x), '{}') into mots
    from (select lower(trim(regexp_replace(y, '["\\]', '', 'g'))) x
            from regexp_split_to_table(coalesce(c.veille_marches_mots_cles, ''), '[,;\n]+') y) z
   where length(x) between 3 and 60;
  if cardinality(deps) = 0 or cardinality(mots) = 0 then
    return json_build_object('actif', false, 'raison', 'Départements ou mots-clés non renseignés');
  end if;

  w := 'dateparution >= date''' || to_char(public.aujourdhui() - 7, 'YYYY-MM-DD') || '''';
  parts := '{}';
  foreach d in array deps loop parts := parts || ('code_departement="' || lpad(d, 2, '0') || '"'); end loop;
  w := w || ' and (' || array_to_string(parts, ' or ') || ')';
  parts := '{}';
  -- mot-clé cherché dans l'intitulé et dans les descripteurs BOAMP (« Plomberie », « Chauffage »...)
  foreach m in array mots loop parts := parts || ('search(objet,"' || m || '")') || ('search(descripteur_libelle,"' || m || '")'); end loop;
  w := w || ' and (' || array_to_string(parts, ' or ') || ')';
  return json_build_object('actif', true, 'where', w, 'limit', 100, 'order_by', 'dateparution desc');
end $$;

-- p_reponse : la réponse brute de l'API (objet avec « results »). Ne garde que les avis
-- nouveaux pour ce client, encore ouverts, hors avis de résultat / d'attribution.
create or replace function public.preparer_veille_marches(p_client uuid, p_reponse jsonb)
returns json
language plpgsql
set search_path = public
as $$
declare
  c clients%rowtype; r jsonb; v_jour date := public.aujourdhui();
  v_id text; v_obj text; v_ach text; v_lim date; v_url text; v_dep text; v_nat text; v_lim_txt text;
  n int := 0; l text := ''; corps text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false, 'nb', 0); end if;

  for r in select * from jsonb_array_elements(coalesce(p_reponse->'results', case when jsonb_typeof(p_reponse) = 'array' then p_reponse end, '[]'::jsonb)) loop
    v_id := nullif(trim(coalesce(r->>'idweb', r->>'id', '')), '');
    if v_id is null then continue; end if;
    v_nat := lower(coalesce(r->>'nature_libelle', '') || ' ' || coalesce(r->>'nature', '') || ' ' || coalesce(r->>'nature_categorise_libelle', ''));
    if v_nat ~ '(sultat|attribution)' then continue; end if;
    v_lim_txt := coalesce(r->>'datelimitereponse', '');
    v_lim := case when v_lim_txt ~ '^\d{4}-\d{2}-\d{2}' then left(v_lim_txt, 10)::date end;
    if v_lim is not null and v_lim < v_jour then continue; end if;
    if exists (select 1 from marches_vus where client_id = p_client and idweb = v_id) then continue; end if;
    v_obj := left(coalesce(nullif(trim(r->>'objet'), ''), 'Marché sans intitulé'), 200);
    v_ach := left(nullif(trim(coalesce(r->>'nomacheteur', '')), ''), 120);
    v_dep := case jsonb_typeof(r->'code_departement')
               when 'array' then (select string_agg(x, ', ') from jsonb_array_elements_text(r->'code_departement') x)
               else r->>'code_departement' end;
    v_url := coalesce(nullif(r->>'url_avis', ''), 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22');
    if v_url !~ '^https?://' then v_url := 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22'; end if;
    insert into marches_vus (client_id, idweb, objet, acheteur, date_limite, url) values (p_client, v_id, v_obj, v_ach, v_lim, v_url);
    n := n + 1;
    if n <= 30 then
      l := l || '<li style="margin:0 0 10px"><a href="' || public.h(v_url) || '" style="color:#0b1220;font-weight:700">' || public.h(v_obj) || '</a>'
        || '<br><span style="font-size:13px;color:#52606d">' || coalesce(public.h(v_ach), 'Acheteur non précisé')
        || coalesce(' · dép. ' || public.h(v_dep), '')
        || coalesce(' · réponse avant le ' || to_char(v_lim, 'DD/MM/YYYY'), '') || '</span></li>';
    end if;
  end loop;

  perform public.enregistrer_passage(p_client, 'Veille des marchés publics', 'devis', 0.5, 0, 'actif', null, null);
  if n = 0 then return json_build_object('envoyer', false, 'nb', 0); end if;

  corps := '<p style="margin:0 0 12px">' || n || case when n > 1 then ' nouveaux marchés publics correspondent' else ' nouveau marché public correspond' end
    || ' à votre métier et à votre secteur cette semaine.</p>'
    || '<ul style="margin:0;padding-left:18px">' || l || '</ul>'
    || case when n > 30 then '<p style="font-size:13px;color:#52606d">Et ' || (n - 30) || ' autres sur boamp.fr.</p>' else '' end
    || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Chaque lien ouvre l''avis complet sur le BOAMP : pièces à fournir, date limite et dossier de consultation à télécharger. '
    || 'Un marché vous intéresse ? Répondez à ce mail pour qu''on prépare ensemble le dossier de candidature.</p>';
  return json_build_object('envoyer', true, 'nb', n, 'email', c.email_contact,
    'objet', 'Marchés publics de la semaine – ' || n || case when n > 1 then ' nouveaux' else ' nouveau' end,
    'html', public.mail_interne('Vos marchés publics de la semaine', corps));
end $$;

-- ---------------------------------------------------------------------------
-- 5. Brouillon de réponse aux avis Google (bloc « Suivi et dossiers clients »)
-- ---------------------------------------------------------------------------
-- La demande d'avis après chantier existe déjà (liste_avis_a_demander). Ici : quand un avis
-- est publié, Claude prépare une réponse, envoyée à l'artisan qui la publie lui-même.
-- p_note accepte 1 à 5 ou ONE..FIVE (format de l'API Google Business Profile).
create or replace function public.nouvel_avis_google(p_client uuid, p_ref text, p_auteur text, p_note text, p_texte text)
returns json
language plpgsql
set search_path = public
as $$
declare v_note int; v_ent text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  if coalesce(trim(p_ref), '') = '' or not exists (select 1 from clients where id = p_client) then
    return json_build_object('a_traiter', false);
  end if;
  v_note := case upper(trim(coalesce(p_note, '')))
              when 'ONE' then 1 when 'TWO' then 2 when 'THREE' then 3 when 'FOUR' then 4 when 'FIVE' then 5
              else case when trim(coalesce(p_note, '')) ~ '^[1-5]$' then trim(p_note)::int end end;
  if exists (select 1 from avis_google where client_id = p_client and avis_ref = p_ref and brouillon is not null) then
    return json_build_object('a_traiter', false);
  end if;
  insert into avis_google (client_id, avis_ref, auteur, note, texte)
  values (p_client, left(p_ref, 300), left(nullif(trim(coalesce(p_auteur, '')), ''), 120), v_note, left(coalesce(p_texte, ''), 4000))
  on conflict (client_id, avis_ref) do update set note = excluded.note, texte = excluded.texte;
  select coalesce(nullif(trim(nom_entreprise), ''), 'l''entreprise') into v_ent from clients where id = p_client;
  return json_build_object('a_traiter', true, 'note', v_note, 'entreprise', v_ent,
    'auteur', coalesce(nullif(trim(coalesce(p_auteur, '')), ''), 'le client'));
end $$;

create or replace function public.preparer_reponse_avis(p_client uuid, p_ref text, p_brouillon text)
returns json
language plpgsql
set search_path = public
as $$
declare a avis_google%rowtype; c clients%rowtype; corps text; v_b text := trim(coalesce(p_brouillon, ''));
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into a from avis_google where client_id = p_client and avis_ref = p_ref;
  select * into c from clients where id = p_client;
  if a.id is null or c.id is null or v_b = '' then return json_build_object('envoyer', false); end if;
  update avis_google set brouillon = left(v_b, 4000), prepare_le = now() where id = a.id;
  perform public.enregistrer_passage(p_client, 'Réponse aux avis Google', 'dossiers', 0.1, 0, 'actif', null, null);

  corps := '<p style="margin:0 0 6px"><b>' || public.h(coalesce(a.auteur, 'Un client')) || '</b>'
    || coalesce(' · ' || repeat('★', a.note) || repeat('☆', 5 - a.note), '') || '</p>'
    || case when coalesce(a.texte, '') <> '' then '<p style="margin:0 0 14px;padding:10px 12px;background:#f3f5f7;border-radius:8px">' || public.h_br(a.texte) || '</p>'
            else '<p style="margin:0 0 14px;color:#52606d">Avis sans commentaire.</p>' end
    || case when coalesce(a.note, 5) <= 2 then '<p style="margin:0 0 14px;color:#b42318">Avis négatif : relisez la réponse avec soin, et appelez le client si vous le connaissez avant de publier.</p>' else '' end
    || '<p style="margin:0 0 4px;font-weight:700">Réponse proposée</p>'
    || '<p style="margin:0 0 14px;padding:10px 12px;border:1px solid #e3e8ee;border-radius:8px">' || public.h_br(v_b) || '</p>'
    || '<p style="margin:0;font-size:13px;color:#52606d">Rien n''est publié sans vous. Pour la publier : ouvrez votre fiche Google (application Google Maps ou business.google.com), rubrique Avis, puis collez la réponse en l''ajustant si besoin.</p>';
  return json_build_object('envoyer', true, 'email', c.email_contact,
    'objet', 'Nouvel avis Google' || coalesce(' (' || a.note || '/5)', '') || ' – réponse à valider',
    'html', public.mail_interne('Un nouvel avis vient d''être publié', corps));
end $$;

-- ---------------------------------------------------------------------------
-- 6. Droits et exports
-- ---------------------------------------------------------------------------
-- Chaque nouvelle fonction refuse tout rôle autre que service_role (garde en tête de fonction),
-- et les tables n'ont que des règles de lecture (RLS) : rien n'est modifiable depuis le site.
-- Le retrait des droits ci-dessous (revoke) demande une confirmation dans Supabase : appliqué
-- en migration séparée quand le propriétaire peut la valider (« droits_tresorerie_candidatures »).
do $g$
declare f text;
begin
  foreach f in array array[
    'public.definir_charges_recurrentes(uuid, text)', 'public.tresorerie_30j(uuid)',
    'public.preparer_point_du_matin(uuid, text)', 'public.reponse_candidature(uuid, text, text, text)',
    'public.veille_marches_requete(uuid)', 'public.preparer_veille_marches(uuid, jsonb)',
    'public.nouvel_avis_google(uuid, text, text, text, text)', 'public.preparer_reponse_avis(uuid, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $g$;

-- Les nouvelles tables entrent dans les exports (client et administrateur).
do $e$
declare fn text; def text; nouv text; k text;
begin
  foreach fn in array array['public.exporter_client(uuid)', 'public.exporter_mes_donnees()'] loop
    def := pg_get_functiondef(fn::regprocedure);
    if position('''candidatures''' in def) > 0 then continue; end if;
    nouv := '';
    foreach k in array array['charges_recurrentes', 'candidatures', 'marches_vus', 'avis_google'] loop
      nouv := nouv || E',\n    ''' || k || ''', coalesce((select json_agg(t) from public.' || k || ' t where t.client_id = \1), ''[]''::json)';
    end loop;
    def := regexp_replace(def,
      '(''echeances_entretien'', coalesce\(\(select json_agg\(t\) from public\.echeances_entretien t where t\.client_id = ([a-z_]+)\), ''\[\]''::json\))',
      '\1' || replace(nouv, '\1', '\2'));
    execute def;
  end loop;
end $e$;

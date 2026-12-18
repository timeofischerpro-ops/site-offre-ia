-- Automatisations Make : clés d'unicité et fonctions d'écriture.
-- Appliqué sur le projet Supabase (migrations « automatisations_make_cles_et_passage »
-- et « fonctions_automatisations_make »). Les fonctions ne sont appelables qu'avec la
-- clé secrète (rôle service_role) : jamais depuis le navigateur.
-- Les tables admins, devis, dossiers_clients, heures_bloc, point_du_matin et la fonction
-- est_admin() (SECURITY INVOKER) sont créées dans les migrations « admin_lecture_globale »
-- et « offres_devis_dossiers_heures ».

-- Migrations suivantes, appliquées sur le même projet (leur code complet est dans l'historique
-- des migrations Supabase ; elles ne contiennent aucun secret) :
--  * modeles_clients_documents_schema : identité et signature du client (adresse, siren, iban, mention TVA,
--    délai de paiement, emails de contact et du comptable), devis en « brouillon », factures client/fournisseur,
--    table emails_urgents.
--  * documents_outils_et_devis : fonctions de mise en forme (h, eur, date_fr, mail_client, mail_interne) et de
--    devis (creer_devis_brouillon, liste_devis_a_relancer, devis_signe, marquer_documents_envoyes).
--  * documents_dossiers_factures_rapports : dossiers, pièces manquantes, factures, impayés, export mensuel,
--    point du matin, rapport hebdomadaire.
--  * fonctions_webhook_texte / fonctions_webhook_ia_brut : fonctions wh_* appelées par les webhooks Make.
-- Toutes ces fonctions sont réservées au rôle service_role (clé secrète, côté Make uniquement).

alter table public.devis add column if not exists email_destinataire text;
alter table public.automatisations add constraint automatisations_client_nom_key unique (client_id, nom);
alter table public.devis add constraint devis_client_numero_key unique (client_id, numero);
alter table public.dossiers_clients add constraint dossiers_client_nom_key unique (client_id, nom);
alter table public.factures add constraint factures_client_numero_key unique (client_id, numero);

-- Passage commun à toutes les offres : état de l'automatisation, heures, emails triés, activité.
create or replace function public.enregistrer_passage(
  p_client uuid, p_nom text, p_bloc text default null, p_heures numeric default 0,
  p_emails integer default 0, p_statut text default 'actif', p_erreur text default null, p_message text default null
) returns void language plpgsql security invoker set search_path = public as $$
declare
  v_mois date := date_trunc('month', now() at time zone 'Europe/Paris')::date;
  v_semaine date := date_trunc('week', now() at time zone 'Europe/Paris')::date;
begin
  insert into automatisations (client_id, nom, statut, dernier_passage, derniere_erreur)
  values (p_client, p_nom, p_statut, now(), p_erreur)
  on conflict (client_id, nom) do update
    set statut = excluded.statut, dernier_passage = now(), derniere_erreur = excluded.derniere_erreur;
  if p_bloc is not null and coalesce(p_heures, 0) > 0 then
    insert into heures_bloc (client_id, mois, bloc, heures) values (p_client, v_mois, p_bloc, p_heures)
    on conflict (client_id, mois, bloc) do update set heures = heures_bloc.heures + excluded.heures;
  end if;
  if coalesce(p_emails, 0) > 0 then
    insert into emails_tries (client_id, semaine_debut, nombre) values (p_client, v_semaine, p_emails)
    on conflict (client_id, semaine_debut) do update set nombre = emails_tries.nombre + excluded.nombre;
  end if;
  if p_message is not null and p_message <> '' then
    insert into activite (client_id, texte) values (p_client, p_message);
  end if;
end $$;

create or replace function public.enregistrer_dossier(
  p_client uuid, p_nom text, p_statut text default 'en_cours', p_action text default null, p_etape text default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into dossiers_clients (client_id, nom, statut, derniere_action, date_action, prochaine_etape)
  values (p_client, p_nom, coalesce(nullif(p_statut,''), 'en_cours'), p_action, now(), p_etape)
  on conflict (client_id, nom) do update
    set statut = excluded.statut, derniere_action = excluded.derniere_action,
        date_action = now(), prochaine_etape = excluded.prochaine_etape;
end $$;

create or replace function public.enregistrer_devis(
  p_client uuid, p_numero text, p_destinataire text, p_email text default null,
  p_montant numeric default null, p_statut text default 'envoye', p_date_envoi date default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into devis (client_id, numero, destinataire, email_destinataire, montant_ttc, statut, date_envoi)
  values (p_client, p_numero, p_destinataire, nullif(p_email,''), p_montant,
          coalesce(nullif(p_statut,''), 'envoye'), coalesce(p_date_envoi, (now() at time zone 'Europe/Paris')::date))
  on conflict (client_id, numero) do update
    set destinataire = excluded.destinataire,
        email_destinataire = coalesce(excluded.email_destinataire, devis.email_destinataire),
        montant_ttc = coalesce(excluded.montant_ttc, devis.montant_ttc), statut = excluded.statut;
end $$;

create or replace function public.enregistrer_facture(
  p_client uuid, p_numero text, p_montant numeric, p_statut text default 'en_attente', p_date date default null
) returns void language plpgsql security invoker set search_path = public as $$
begin
  insert into factures (client_id, numero, montant_ttc, statut, date_emission)
  values (p_client, p_numero, p_montant, coalesce(nullif(p_statut,''), 'en_attente'),
          coalesce(p_date, (now() at time zone 'Europe/Paris')::date))
  on conflict (client_id, numero) do update set montant_ttc = excluded.montant_ttc, statut = excluded.statut;
end $$;

create or replace function public.liste_devis_a_relancer(p_client uuid, p_jours integer default 5, p_max integer default 3)
returns table (numero text, destinataire text, email_destinataire text, montant_ttc numeric, nb_relances integer)
language sql stable security invoker set search_path = public as $$
  select d.numero, d.destinataire, d.email_destinataire, d.montant_ttc, coalesce(d.nb_relances,0)
  from devis d
  where d.client_id = p_client and d.statut = 'envoye' and coalesce(d.nb_relances,0) < p_max
    and coalesce(d.derniere_relance, d.date_envoi) <= (now() at time zone 'Europe/Paris')::date - p_jours
  order by d.date_envoi
$$;

create or replace function public.noter_relance(p_client uuid, p_numero text)
returns void language sql security invoker set search_path = public as $$
  update devis set nb_relances = coalesce(nb_relances,0) + 1,
                   derniere_relance = (now() at time zone 'Europe/Paris')::date
  where client_id = p_client and numero = p_numero
$$;

create or replace function public.marquer_factures_en_retard(p_client uuid, p_jours integer default 30)
returns integer language plpgsql security invoker set search_path = public as $$
declare n integer;
begin
  update factures set statut = 'retard'
  where client_id = p_client and statut = 'en_attente'
    and date_emission <= (now() at time zone 'Europe/Paris')::date - p_jours;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.preparer_point_du_matin(p_client uuid)
returns json language plpgsql security invoker set search_path = public as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  n_devis integer; n_fact integer; n_dossiers integer; total integer; txt text;
begin
  select count(*) into n_devis from liste_devis_a_relancer(p_client);
  select count(*) into n_fact from factures where client_id = p_client and statut = 'retard';
  select count(*) into n_dossiers from dossiers_clients where client_id = p_client and statut <> 'clos';
  total := n_devis + n_fact;
  insert into point_du_matin (client_id, date_envoi, elements_a_valider) values (p_client, v_jour, total)
  on conflict (client_id, date_envoi) do update set elements_a_valider = excluded.elements_a_valider;
  txt := 'Bonjour,' || E'\n\n' || 'Voici votre point du matin :' || E'\n'
      || '- Devis à relancer : ' || n_devis || E'\n'
      || '- Factures en retard : ' || n_fact || E'\n'
      || '- Dossiers en cours : ' || n_dossiers || E'\n\n'
      || case when total = 0 then 'Rien à valider ce matin.' else total || ' élément(s) attendent votre validation.' end
      || E'\n\n' || 'Le détail est dans votre espace client.';
  perform enregistrer_passage(p_client, 'Point du matin', 'matin', 0.1, 0, 'actif', null, null);
  return json_build_object('texte', txt, 'elements', total);
end $$;

-- Réservées à la clé secrète (Make).
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('enregistrer_passage','enregistrer_dossier','enregistrer_devis','enregistrer_facture','liste_devis_a_relancer','noter_relance','marquer_factures_en_retard','preparer_point_du_matin')
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;


-- =====================================================================================
-- Correctifs issus de la campagne de tests du 17-18/12/2026 (migration Supabase
-- « correctifs_tests_make_1 », appliquée le 18/12/2026 après validation : 206 cas sur 206).
-- Ré-exécutable : les remplacements déjà appliqués sont ignorés.
-- =====================================================================================

-- C1. Heure : respecter « Z » et les décalages (+01:00) ; accepter « 18 décembre 2026 à 14h »
create or replace function public.horodatage_depuis_texte(t text)
 returns timestamp with time zone language plpgsql stable set search_path to 'public'
as $f$
declare s text := lower(trim(coalesce(t,''))); m text[]; d date; h int := 9; mi int := 0; mois int;
begin
  if s = '' then return null; end if;
  begin
    -- ISO complet avec fuseau explicite : on le respecte tel quel
    if s ~ '^\d{4}-\d{2}-\d{2}[t ]\d{1,2}:\d{2}(:\d{2}(\.\d+)?)?\s*(z|[+-]\d{2}(:?\d{2})?)$' then
      return replace(s, ' ', 'T')::timestamptz;
    end if;
    m := regexp_match(s, '^(\d{4})-(\d{1,2})-(\d{1,2})(?:[t ]+(\d{1,2})(?:[:h](\d{2}))?)?');
    if m is not null then
      d := make_date(m[1]::int, m[2]::int, m[3]::int);
    else
      m := regexp_match(s, '^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[t ]+(?:à[ ]+)?(\d{1,2})(?:[:h](\d{2}))?)?');
      if m is not null then
        d := make_date(m[3]::int, m[2]::int, m[1]::int);
      else
        -- « jeudi 18 décembre 2026 à 14h30 »
        m := regexp_match(s, '^(?:[a-zé]+[ ,]+)?(\d{1,2})(?:er)?[ ]+([a-zéû]+)[ ]+(\d{4})(?:[ ,]+(?:à[ ]+)?(\d{1,2})(?:[:h](\d{2}))?)?');
        if m is null then return null; end if;
        mois := array_position(array['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'], m[2]);
        if mois is null then mois := array_position(array['janv','févr','mars','avr','mai','juin','juil','août','sept','oct','nov','déc'], m[2]); end if;
        if mois is null then return null; end if;
        d := make_date(m[3]::int, mois, m[1]::int);
      end if;
    end if;
    if m[4] is not null then h := m[4]::int; end if;
    if m[5] is not null then mi := m[5]::int; end if;
    if h > 23 or mi > 59 then return null; end if;
    return (d + make_interval(hours => h, mins => mi)) at time zone 'Europe/Paris';
  exception when others then return null;
  end;
end $f$;

-- C2. Montants : « 1,234.56 » (anglais), « +50 », « 850, »
create or replace function public.nombre_depuis_texte(t text)
 returns numeric language sql immutable set search_path to 'public', 'pg_temp'
as $f$
  select case when v is not null and abs(v) < 10000000 then v end
  from (
    select case when s ~ '^-?[0-9]+(\.[0-9]+)?$' then s::numeric end as v
    from (
      select case
               when c ~ ',' and c ~ '\.' then
                 case when strpos(reverse(c), ',') < strpos(reverse(c), '.')
                      then replace(replace(c, '.', ''), ',', '.')     -- 1.234,56
                      else replace(c, ',', '') end                    -- 1,234.56
               when c like '%,%' then replace(c, ',', '.')
               when c ~ '^-?[0-9]{1,3}(\.[0-9]{3})+$' then replace(c, '.', '')
               else c end as s
      from (select regexp_replace(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(t,'')), '(euros?|eur|hors taxes?|ttc|ht)', '', 'g'), '[\s\u00a0\u202f€%]', '', 'g'), '^\+', ''), '[,.]$', '') as c) y
    ) x
  ) z
$f$;

-- C3. Dates : 18-12-2026, 18.12.2026, 1/2/2027
create or replace function public.date_depuis_texte(t text)
 returns date language plpgsql immutable set search_path to 'public', 'pg_temp'
as $f$
declare m text[];
begin
  if coalesce(trim(t),'') = '' then return null; end if;
  if trim(t) ~ '^\d{4}-\d{2}-\d{2}' then return left(trim(t),10)::date; end if;
  m := regexp_match(trim(t), '^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})');
  if m is not null then return make_date(m[3]::int, m[2]::int, m[1]::int); end if;
  return null;
exception when others then return null;
end $f$;

-- C4. Adresse email : jamais de morceau d'adresse (« jéan@x.fr » donnait « an@x.fr »)
create or replace function public.email_ok(t text)
 returns text language sql immutable set search_path to 'public', 'pg_temp'
as $f$
  select lower(rtrim(m[1], '.'))
  from regexp_matches(coalesce(t,''), '(?:^|[\s<>(),;:"''\[\]])([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,})(?=$|[\s<>(),;:"''\[\].])', 'g') as m
  limit 1
$f$;

-- C5. Numérotation au-delà de 999 (lpad tronquait : D-2026-1000 devenait D-2026-100 et écrasait ce devis) :
--     voir lpad_num ci-dessous et les remplacements dans creer_devis_brouillon / creer_facture_brouillon.

-- Fonctions d'aide
create or replace function public.lpad_num(t text) returns text language sql immutable set search_path to 'public'
as $f$ select lpad(t, greatest(3, length(t)), '0') $f$;

create or replace function public.objet_contient_numero(p_objet text, p_numero text) returns boolean language sql immutable set search_path to 'public'
as $f$ select coalesce(p_numero,'') <> '' and strpos(upper(coalesce(p_objet,'')), upper(p_numero)) > 0
   and upper(coalesce(p_objet,'')) ~ ('(^|[^A-Z0-9])' || regexp_replace(upper(p_numero), '([^A-Z0-9])', '\\\1', 'g') || '($|[^0-9])') $f$;

create or replace function public.eur_ou_null(n numeric) returns text language sql immutable set search_path to 'public'
as $f$ select case when coalesce(n,0) > 0 then public.eur(n) end $f$;

create or replace function public.csv_cellule(t text) returns text language sql immutable set search_path to 'public'
as $f$ select case when v ~ '^[=+@-]' then '''' || v else v end
   from (select trim(regexp_replace(replace(coalesce(t,''), ';', ','), '[\r\n\t]+', ' ', 'g')) v) x $f$;

-- C10. Point du matin : un email urgent n'est plus perdu si le point est relancé le même jour
alter table public.emails_urgents add column if not exists traite_le date;

-- Remplacements ciblés dans les fonctions existantes (chaque remplacement doit trouver son texte)
do $p$
declare
  rep text[][] := array[
    array['creer_devis_brouillon', 'lpad((coalesce(', 'public.lpad_num((coalesce('],
    array['creer_devis_brouillon', '+ 1)::text, 3, ''0'')', '+ 1)::text)'],
    array['creer_facture_brouillon', 'lpad((coalesce(', 'public.lpad_num((coalesce('],
    array['creer_facture_brouillon', '+ 1)::text, 3, ''0'')', '+ 1)::text)'],
    array['marquer_documents_envoyes', 'and position(numero in p_objet) > 0;', 'and public.objet_contient_numero(p_objet, numero);'],
    array['enregistrer_compte_rendu', '''email_suivi'', public.email_ok(p_email)', '''email_suivi'', case when trim(coalesce(p_suivi,'''')) <> '''' then public.email_ok(p_email) end'],
    array['liste_devis_a_relancer', 'case when d.montant_ttc is not null then', 'case when coalesce(d.montant_ttc,0) > 0 then'],
    array['liste_impayes_a_relancer', 'public.eur(f.montant_ttc)', 'public.eur_ou_null(f.montant_ttc)'],
    array['preparer_point_du_matin', 'public.eur(montant_ttc)', 'public.eur_ou_null(montant_ttc)'],
    array['preparer_point_du_matin', 'update emails_urgents set traite = true where client_id = p_client and not traite;', 'update emails_urgents set traite = true, traite_le = v_jour where client_id = p_client and not traite;'],
    array['preparer_point_du_matin', 'from emails_urgents where client_id = p_client and not traite;', 'from emails_urgents where client_id = p_client and (not traite or traite_le = v_jour);'],
    array['export_mensuel', 'f.numero || '';'' ||', 'public.csv_cellule(f.numero) || '';'' ||'],
    array['export_mensuel', 'replace(coalesce(f.tiers,''''),'';'','','')', 'public.csv_cellule(f.tiers)'],
    array['export_mensuel', 'replace(replace(coalesce(f.designation,''''),'';'','',''),E''\n'','' '')', 'public.csv_cellule(f.designation)'],
    array['wh_rendez_vous', '  v_duree := coalesce(', '  if exists (select 1 from rendez_vous where client_id = p_client and debut = v_debut and (lower(coalesce(email,'''')) = coalesce(public.email_ok(p_email),'''') and lower(nom) = lower(v_nom))) then' || chr(10) || '    insert into activite (client_id, texte) values (p_client, ''Rendez-vous déjà enregistré (doublon ignoré) : '' || left(v_nom, 60));' || chr(10) || '    return json_build_object(''ok'', false, ''doublon'', true);' || chr(10) || '  end if;' || chr(10) || '  v_duree := coalesce(']
  ];
  i int; def text; avant text; fn text; deja text := '';
begin
  for i in 1 .. array_length(rep, 1) loop
    fn := rep[i][1];
    select pg_get_functiondef(p.oid) into def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = fn;
    if def is null then raise exception 'fonction % introuvable', fn; end if;
    avant := def;
    def := replace(def, rep[i][2], rep[i][3]);
    if def = avant then
      if strpos(avant, rep[i][3]) > 0 then continue; end if;  -- déjà appliqué
      raise exception 'remplacement % non trouvé dans %', i, fn;
    end if;
    execute def;
  end loop;
end $p$;

-- C8. Factures fournisseurs lues par l'IA : ignorer ``` et les phrases d'introduction, numéro normalisé contre les doublons
create or replace function public.wh_facture_fournisseur_brut(p_client uuid, p_brut text)
 returns text language plpgsql set search_path to 'public'
as $f$
declare ligne text; parts text[]; v_montant numeric; v_num text; v_four text; v_exist text;
begin
  select l into ligne from unnest(string_to_array(replace(coalesce(p_brut,''), E'\r', ''), E'\n')) with ordinality u(l, n)
   where l ~ '===' order by n limit 1;
  if ligne is null then return 'ignore'; end if;
  ligne := trim(both ' `*' from ligne);
  parts := regexp_split_to_array(ligne, '\s*===\s*');
  v_four := trim(both ' `*"' from coalesce(parts[1],''));
  if upper(v_four) in ('', 'AUCUNE') or array_length(parts,1) < 3 then return 'ignore'; end if;
  v_montant := public.nombre_depuis_texte(parts[3]);
  v_num := trim(both ' `*"' from coalesce(parts[2],''));
  if v_montant is null or v_num = '' then
    insert into activite (client_id, texte) values (p_client, 'Facture fournisseur à saisir à la main (numéro ou montant illisible) : ' || left(v_four, 60));
    return 'ignore';
  end if;
  -- même facture déjà saisie avec une écriture un peu différente du numéro (FA-778 / FA 778)
  select numero into v_exist from factures where client_id = p_client and type = 'fournisseur'
     and regexp_replace(upper(numero), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(v_num), '[^A-Z0-9]', '', 'g') limit 1;
  perform public.enregistrer_facture_fournisseur(p_client, left(v_four, 120), coalesce(v_exist, left(v_num, 60)),
     v_montant, public.date_depuis_texte(trim(coalesce(parts[4],''))), nullif(left(trim(both ' `*"' from coalesce(parts[5],'')), 200), ''));
  return 'saisie';
end $f$;

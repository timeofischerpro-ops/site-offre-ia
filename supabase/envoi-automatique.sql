-- Envoi automatique : l'artisan peut laisser partir seuls certains mails, type par type (tableau de bord de l'espace client).
-- Appliqué sur le projet Supabase (migration « envoi_automatique », 22/12/2026).
--
-- Double accord : par défaut, rien n'est automatique. L'artisan le demande (statut « demande »), le propriétaire
-- valide dans la vue admin (statut « actif »). Tant que les deux n'ont pas dit oui, tout reste en brouillon.
-- L'arrêt, lui, est immédiat et se fait d'un seul côté, l'un ou l'autre.
-- Trajet dans Make : brouillon Gmail créé comme d'habitude → decider_envoi() → envoi de CE brouillon → noter_envoi().
-- En cas de doute ou de panne, le brouillon est donc toujours là, à relire.
--
-- Restent toujours en brouillon : réponses aux mails, compte rendu et mail de suivi (textes rédigés par l'IA),
-- et le 3e rappel d'un impayé (ton ferme : l'artisan décide).
--
-- envois_auto : une ligne par type branché chez le client (ajoutée à l'installation, une fois la copie Make testée).
-- Sans ligne, la page dit que le type n'est pas encore en service.

create table if not exists public.envois_auto (
  client_id uuid not null references public.clients (id) on delete cascade,
  type text not null check (type in ('devis', 'relance_devis', 'signature', 'rendez_vous', 'rappel_rdv', 'facture', 'impaye', 'dossier', 'pieces', 'avis')),
  statut text not null default 'eteint' check (statut in ('eteint', 'demande', 'actif')),
  demande_le timestamptz,
  valide_le timestamptz,
  primary key (client_id, type)
);
alter table public.envois_auto enable row level security;

-- Au-dessus de ce montant TTC, devis et factures restent en brouillon.
alter table public.clients add column if not exists envoi_plafond numeric not null default 5000 check (envoi_plafond between 0 and 1000000);

create table if not exists public.envois (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  type text not null,
  reference text not null,      -- identifiant de la demande, numéro du document, identifiant du rendez-vous ou nom du dossier
  libelle text not null,
  destinataire text,
  brouillon text not null,      -- identifiant du brouillon Gmail : un même brouillon ne part qu'une fois
  statut text not null check (statut in ('en_cours', 'envoye', 'garde', 'echec')),
  raison text,
  cree_le timestamptz not null default now(),
  unique (client_id, brouillon)
);
create index if not exists envois_client_date on public.envois (client_id, cree_le desc);
alter table public.envois enable row level security;
drop policy if exists "Le client lit ses envois" on public.envois;
create policy "Le client lit ses envois" on public.envois
  for select to authenticated using (client_id = (select auth.uid()));

-- Réglages affichés dans le tableau de bord.
create or replace function public.reglages_envoi()
returns json
language sql
stable
security definer
set search_path = ''
as $$
  select json_build_object('plafond', c.envoi_plafond,
    'types', coalesce((select json_object_agg(e.type, e.statut) from public.envois_auto e where e.client_id = c.id), '{}'::json))
  from public.clients c where c.id = auth.uid();
$$;

create or replace function public.nom_envoi(p_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_type when 'devis' then 'devis' when 'relance_devis' then 'relances de devis' when 'signature' then 'remerciement après signature'
    when 'rendez_vous' then 'confirmation de rendez-vous' when 'rappel_rdv' then 'rappel de la veille' when 'facture' then 'factures'
    when 'impaye' then 'relances d''impayés' when 'dossier' then 'mail de bienvenue' when 'pieces' then 'relance des pièces manquantes'
    when 'avis' then 'demande d''avis Google' when 'tout' then 'tous les mails proposés' else p_type end;
$$;

-- Liste lisible des types donnés, dans l'ordre de la page.
create or replace function public.noms_envoi(p_types text[])
returns text
language sql
immutable
set search_path = ''
as $$
  select string_agg(public.nom_envoi(t), ', ' order by array_position(array['devis', 'relance_devis', 'signature', 'rendez_vous', 'rappel_rdv', 'facture', 'impaye', 'dossier', 'pieces', 'avis'], t))
  from unnest(p_types) t;
$$;

-- Demande ou arrêt par l'artisan. p_type : un type, « tout » (tous les types en service) ou « plafond » (p_valeur = montant).
-- Sinon p_valeur = 'oui' (demande, à valider par le propriétaire) ou 'non' (arrêt immédiat).
create or replace function public.regler_envoi(p_type text, p_valeur text)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid(); c public.clients%rowtype;
  v_montant numeric; v_types text[]; v_recent boolean; v_admin text;
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client for update;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  -- Un seul mail au propriétaire quand l'artisan coche plusieurs lignes à la suite.
  v_recent := exists (select 1 from public.envois_auto where client_id = v_client and statut = 'demande' and demande_le > now() - interval '15 minutes');

  if p_type = 'plafond' then
    v_montant := round(public.nombre_depuis_texte(p_valeur), 2);
    if v_montant is null or v_montant < 0 or v_montant > 1000000 then
      return public.demande_refusee('plafond', 'Indiquez un montant, par exemple 5000.');
    end if;
    if v_montant = c.envoi_plafond then return json_build_object('ok', true); end if;
    update public.clients set envoi_plafond = v_montant where id = v_client;
    insert into public.activite (client_id, texte) values (v_client, 'Envoi automatique : devis et factures relus au-dessus de ' || public.eur(v_montant));
    -- Plafond relevé : plus de documents partiraient seuls, le propriétaire valide à nouveau.
    if v_montant > c.envoi_plafond then
      with m as (update public.envois_auto set statut = 'demande', demande_le = now(), valide_le = null
        where client_id = v_client and type in ('devis', 'facture') and statut = 'actif' returning type)
      select array_agg(type) into v_types from m;
    end if;
  else
    if p_valeur is null or p_valeur not in ('oui', 'non') then return public.demande_refusee(null, 'Réglage inconnu.'); end if;
    if not exists (select 1 from public.envois_auto where client_id = v_client and p_type in (type, 'tout')) then
      return public.demande_refusee(null, 'L''envoi automatique n''est pas encore en service pour ce type de mail.');
    end if;
    if p_valeur = 'non' then
      with m as (update public.envois_auto set statut = 'eteint', demande_le = null, valide_le = null
        where client_id = v_client and p_type in (type, 'tout') and statut <> 'eteint' returning type)
      select array_agg(type) into v_types from m;
      if v_types is not null then
        insert into public.activite (client_id, texte) values (v_client, left('Envoi automatique arrêté : ' || public.noms_envoi(v_types), 400));
        perform public.journaliser('Réglage', v_client, 'Envoi automatique arrêté par le client : ' || public.noms_envoi(v_types));
      end if;
      return json_build_object('ok', true);
    end if;
    with m as (update public.envois_auto set statut = 'demande', demande_le = now(), valide_le = null
      where client_id = v_client and p_type in (type, 'tout') and statut = 'eteint' returning type)
    select array_agg(type) into v_types from m;
  end if;

  if v_types is not null then
    insert into public.activite (client_id, texte) values (v_client, left('Envoi automatique demandé : ' || public.noms_envoi(v_types), 400));
    perform public.journaliser('Réglage', v_client, 'Envoi automatique demandé par le client, à valider : ' || public.noms_envoi(v_types));
    if not v_recent then
      select valeur into v_admin from public.reglages_internes where cle = 'email_admin';
      if v_admin is not null then
        perform public.envoyer_mail(v_admin, 'Envoi automatique à valider : ' || left(c.nom_entreprise, 80),
          '<p style="font-family:Arial,Helvetica,sans-serif;font-size:15px">Le client <b>' || public.esc_html(c.nom_entreprise) || '</b> demande l''envoi automatique : '
          || public.esc_html(public.noms_envoi(v_types)) || '.<br>Rien ne part seul tant que vous n''avez pas accepté : <a href="https://timeofischerpro-ops.github.io/site-offre-ia/admin.html#t-envois">ouvrir la vue admin</a>.</p>');
      end if;
    end if;
  end if;
  return json_build_object('ok', true);
end $$;

-- Vue admin : demandes à valider et envois en service, tous clients.
create or replace function public.admin_envois()
returns json
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  return json_build_object('ok', true, 'lignes', coalesce((
    select json_agg(json_build_object('client_id', c.id, 'nom', c.nom_entreprise, 'type', e.type, 'libelle', public.nom_envoi(e.type),
             'statut', e.statut, 'demande_le', e.demande_le, 'plafond', c.envoi_plafond) order by c.nom_entreprise, e.type)
      from public.envois_auto e join public.clients c on c.id = e.client_id where e.statut <> 'eteint'), '[]'::json));
end $$;

-- Second accord, celui du propriétaire. p_accord = false : refuse une demande ou arrête un envoi en service.
create or replace function public.admin_valider_envoi(p_client uuid, p_types text[], p_accord boolean)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare c public.clients%rowtype; v_types text[];
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select * into c from public.clients where id = p_client;
  if not found then return json_build_object('ok', false, 'erreur', 'Client introuvable.'); end if;
  if p_accord then
    -- Jamais sans demande du client : seul le statut « demande » peut devenir « actif ».
    with m as (update public.envois_auto set statut = 'actif', valide_le = now()
      where client_id = p_client and type = any(p_types) and statut = 'demande' returning type)
    select array_agg(type) into v_types from m;
    if v_types is null then return json_build_object('ok', false, 'erreur', 'Aucune demande en attente pour ces mails.'); end if;
    insert into public.activite (client_id, texte) values (p_client, left('Envoi automatique en service : ' || public.noms_envoi(v_types), 400));
    perform public.journaliser('Réglage', p_client, 'Envoi automatique validé : ' || public.noms_envoi(v_types));
    perform public.mail_client_envoye(p_client, 'Votre envoi automatique est en service', public.mail_interne('Votre envoi automatique est en service',
      '<p style="margin:0 0 12px">Vous l''avez demandé, nous l''avons validé. Ces mails partent maintenant seuls chez vos clients : <strong>' || public.h(public.noms_envoi(v_types)) || '</strong>.</p>'
      || '<p style="margin:0 0 12px">Si une adresse ou un montant semble douteux, le mail reste dans vos brouillons. Vous pouvez tout arrêter à tout moment dans votre espace client, « Envoi automatique ».</p>'));
  else
    with m as (update public.envois_auto set statut = 'eteint', demande_le = null, valide_le = null
      where client_id = p_client and type = any(p_types) and statut <> 'eteint' returning type)
    select array_agg(type) into v_types from m;
    if v_types is null then return json_build_object('ok', true); end if;
    insert into public.activite (client_id, texte) values (p_client, left('Envoi automatique non activé, ces mails restent en brouillon : ' || public.noms_envoi(v_types), 400));
    perform public.journaliser('Réglage', p_client, 'Envoi automatique refusé ou arrêté : ' || public.noms_envoi(v_types));
  end if;
  return json_build_object('ok', true);
end $$;

-- Appelée par Make juste après la création du brouillon. Répond « envoyer » ou « garder ».
-- Tout est relu dans la base au dernier moment : réglage, destinataire, montant, état du dossier.
create or replace function public.decider_envoi(p_client uuid, p_type text, p_reference text, p_email text, p_brouillon text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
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
    select f.email_tiers, f.tiers, f.numero, f.montant_ttc, f.statut = 'retard' and not f.archive,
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
end $$;

-- Après l'envoi. p_erreur vide = parti. Sinon le brouillon est resté dans Gmail et l'artisan est prévenu.
create or replace function public.noter_envoi(p_client uuid, p_brouillon text, p_objet text default '', p_erreur text default '')
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare e public.envois%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update public.envois
     set statut = case when coalesce(p_erreur, '') = '' then 'envoye' else 'echec' end,
         raison = case when coalesce(p_erreur, '') = '' then null else 'l''envoi a échoué' end
   where client_id = p_client and brouillon = p_brouillon and statut = 'en_cours' returning * into e;
  if not found then return json_build_object('envoyer', false); end if;
  if e.statut = 'echec' then
    return public.alerte_erreur(p_client, 'Envoi automatique', left(e.libelle || ' : le brouillon est resté dans Gmail', 120), p_erreur);
  end if;
  insert into public.activite (client_id, texte) values (p_client, left('Envoyé automatiquement : ' || e.libelle || ' (' || e.destinataire || ')', 220));
  -- Même suite que si l'artisan avait cliqué « Envoyer » : le devis ou la facture passe en envoyé, la relance est comptée.
  if e.type in ('devis', 'facture', 'relance_devis') then
    perform public.noter_mail_envoye(p_client, p_objet, e.destinataire, floor(extract(epoch from now()))::bigint::text);
  end if;
  return json_build_object('envoyer', false);
end $$;

revoke all on public.envois_auto from anon, authenticated;
revoke all on public.envois from anon, authenticated;
grant select on public.envois to authenticated;
revoke execute on function public.reglages_envoi() from public, anon;
revoke execute on function public.regler_envoi(text, text) from public, anon;
grant execute on function public.reglages_envoi() to authenticated;
grant execute on function public.regler_envoi(text, text) to authenticated;
revoke execute on function public.admin_envois() from public, anon;
revoke execute on function public.admin_valider_envoi(uuid, text[], boolean) from public, anon;
grant execute on function public.admin_envois() to authenticated;
grant execute on function public.admin_valider_envoi(uuid, text[], boolean) to authenticated;
revoke execute on function public.noms_envoi(text[]) from public, anon, authenticated;
revoke execute on function public.nom_envoi(text) from public, anon, authenticated;
revoke execute on function public.decider_envoi(uuid, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.noter_envoi(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.decider_envoi(uuid, text, text, text, text) to service_role;
grant execute on function public.noter_envoi(uuid, text, text, text) to service_role;

-- Les réglages et les envois figurent dans les deux exports.
do $$
declare v_def text; f text;
begin
  foreach f in array array['public.exporter_client(uuid)', 'public.exporter_mes_donnees()'] loop
    v_def := pg_get_functiondef(f::regprocedure);
    if position('''envois'',' in v_def) = 0 then
      execute regexp_replace(v_def, '(\n\s*)(''factures'', coalesce\(\(select json_agg\(t\) from public\.)factures( t where t\.client_id = \w+\), ''\[\]''::json\),)',
        '\1''envois'', coalesce((select json_agg(t) from public.envois\3\1''envois_auto'', coalesce((select json_agg(t) from public.envois_auto\3\1\2factures\3');
    end if;
  end loop;
end $$;

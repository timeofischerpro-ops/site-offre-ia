-- Devis refusé, relances de pièces limitées, veille des marchés et alerte payeurs fiables, envoi du devis prospect.
-- Demande du propriétaire du 23/12/2026. Appliqué sur Supabase (migration « devis_refuse_et_alertes_fiables »).
--
--   * Devis : bouton « Refusé » de l'espace client, suivre('devis_refuse' | 'devis_non_refuse', numéro). Un devis refusé
--     n'est plus relancé. Renvoyé avec un autre montant sous le même numéro, il redevient « envoyé ».
--   * Pièces manquantes : 3 relances au plus, à 5 jours d'écart, la première 5 jours après la demande. Ensuite le dossier est
--     signalé une fois dans le point du matin ; suivre('pieces_relancer', dossier) redonne 3 relances. Une nouvelle pièce
--     demandée ou un dossier rouvert remet le compte à zéro (déclencheur).
--   * Veille des marchés et alerte payeurs : rien n'est noté « signalé » avant l'envoi du mail. Make confirme après l'envoi
--     (noter_veille_envoyee, noter_payeurs_signales) avec le « lot » reçu. Envoi raté : tout revient au passage suivant.
--   * Devis prospect : echec_devis_prospect rend le devis « à valider » et prévient le propriétaire dès la panne.
--
-- À lancer après les autres fichiers SQL. Les fonctions longues sont corrigées à partir de la version en base :
-- le script s'arrête si un passage attendu a changé, et peut être relancé sans effet.

alter table public.devis add column if not exists refuse_le timestamptz;
alter table public.dossiers_clients
  add column if not exists nb_relances_pieces integer not null default 0,
  add column if not exists pieces_signale_le date;
alter table public.marches_vus add column if not exists departement text;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'marches_vus' and column_name = 'envoye_le') then
    alter table public.marches_vus add column envoye_le date;
    update public.marches_vus set envoye_le = vu_le;   -- lignes d'avant : déjà signalées
  end if;
end $$;
comment on column public.marches_vus.envoye_le is 'Jour où le résumé est vraiment parti ; vide = à renvoyer';
comment on column public.dossiers_clients.nb_relances_pieces is 'Relances préparées pour les pièces demandées (3 au plus)';

create or replace function public.trg_devis_refuse_le()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.statut <> 'refuse' then new.refuse_le := null;
  elsif tg_op = 'INSERT' or old.statut is distinct from 'refuse' then new.refuse_le := now();
  end if;
  return new;
end $$;
drop trigger if exists devis_refuse_le on public.devis;
create trigger devis_refuse_le before insert or update of statut on public.devis
  for each row execute function public.trg_devis_refuse_le();

-- Nouvelle pièce demandée ou dossier rouvert : le compte repart, et la relance attend 5 jours (la demande vient de partir).
create or replace function public.trg_pieces_demandees()
returns trigger language plpgsql set search_path = '' as $$
declare v_avant text[] := '{}';
begin
  if coalesce(new.pieces_manquantes, '') = '' then return new; end if;
  if tg_op = 'UPDATE' then
    select coalesce(array_agg(trim(l)), '{}') into v_avant
      from unnest(string_to_array(replace(coalesce(old.pieces_manquantes, ''), E'\r', ''), E'\n')) l;
  end if;
  if exists (select 1 from unnest(string_to_array(replace(new.pieces_manquantes, E'\r', ''), E'\n')) l
              where trim(l) <> '' and not trim(l) = any (v_avant)) then
    new.nb_relances_pieces := 0;
    new.pieces_signale_le := null;
    new.derniere_relance_pieces := public.aujourdhui();
  elsif tg_op = 'UPDATE' and old.statut = 'clos' and new.statut <> 'clos' then
    new.nb_relances_pieces := 0;
    new.pieces_signale_le := null;
  end if;
  return new;
end $$;
drop trigger if exists pieces_demandees on public.dossiers_clients;
create trigger pieces_demandees before insert or update of pieces_manquantes, statut on public.dossiers_clients
  for each row execute function public.trg_pieces_demandees();

create or replace function public.liste_pieces_a_relancer(p_client uuid)
returns table(nom text, email text, objet text, html text)
language sql stable set search_path = 'public' as $$
  select d.nom, d.email, 'Documents manquants pour votre dossier',
         public.mail_client(p_client,
           public.salut(d.nom) || ',<br><br>Pour avancer sur votre dossier, il nous manque encore :' ||
           '<div style="background:#f3f5f7;border-radius:8px;padding:6px 16px 12px;margin:10px 0 14px">' || public.liste_html(d.pieces_manquantes) || '</div>' ||
           'Pouvez-vous nous les envoyer en réponse à ce message ? Si vous les avez déjà transmis, ignorez simplement ce rappel.')
  from dossiers_clients d
  where d.client_id = p_client and d.statut <> 'clos' and not d.archive and coalesce(d.pieces_manquantes,'') <> '' and public.email_ok(d.email) is not null
    and d.nb_relances_pieces < 3
    and (d.derniere_relance_pieces is null or d.derniere_relance_pieces <= public.aujourdhui() - 5)
$$;

create or replace function public.noter_relance_pieces(p_client uuid, p_nom text)
returns void language sql set search_path = 'public' as $$
  update dossiers_clients set derniere_relance_pieces = public.aujourdhui(), nb_relances_pieces = nb_relances_pieces + 1,
         derniere_action = 'Relance des pièces préparée (' || nb_relances_pieces + 1 || ' sur 3)', date_action = now()
   where client_id = p_client and nom = p_nom
$$;

create or replace function public.preparer_veille_marches(p_client uuid, p_reponse jsonb)
returns json language plpgsql set search_path = 'public' as $$
declare
  c clients%rowtype; r jsonb; m marches_vus%rowtype; v_jour date := public.aujourdhui();
  v_id text; v_lim date; v_url text; v_dep text; v_nat text; v_lim_txt text; v_dest text;
  n int := 0; l text := ''; v_lot text := ''; corps text;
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
    v_dep := case jsonb_typeof(r->'code_departement')
               when 'array' then (select string_agg(x, ', ') from jsonb_array_elements_text(r->'code_departement') x)
               else r->>'code_departement' end;
    v_url := coalesce(nullif(r->>'url_avis', ''), 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22');
    if v_url !~ '^https?://' then v_url := 'https://www.boamp.fr/pages/avis/?q=idweb:%22' || v_id || '%22'; end if;
    insert into marches_vus (client_id, idweb, objet, acheteur, date_limite, url, departement)
    values (p_client, v_id, left(coalesce(nullif(trim(r->>'objet'), ''), 'Marché sans intitulé'), 200),
            left(nullif(trim(coalesce(r->>'nomacheteur', '')), ''), 120), v_lim, v_url, left(nullif(trim(v_dep), ''), 60))
    on conflict (client_id, idweb) do nothing;
  end loop;

  -- Les nouveaux avis, et ceux d'un résumé qui n'est jamais parti s'ils sont encore ouverts.
  for m in
    select * from marches_vus where client_id = p_client and envoye_le is null
       and case when date_limite is null then vu_le >= v_jour - 30 else date_limite >= v_jour end
     order by date_limite nulls last, idweb
  loop
    n := n + 1;
    v_lot := v_lot || case when n > 1 then ',' else '' end || md5(m.idweb);
    if n <= 30 then
      l := l || '<li style="margin:0 0 10px"><a href="' || public.h(m.url) || '" style="color:#0b1220;font-weight:700">' || public.h(m.objet) || '</a>'
        || '<br><span style="font-size:13px;color:#52606d">' || coalesce(nullif(public.h(m.acheteur), ''), 'Acheteur non précisé')
        || coalesce(' · dép. ' || nullif(public.h(m.departement), ''), '')
        || coalesce(' · réponse avant le ' || to_char(m.date_limite, 'DD/MM/YYYY'), '') || '</span></li>';
    end if;
  end loop;

  perform public.enregistrer_passage(p_client, 'Veille des marchés publics', 'devis', 0.5, 0, 'actif', null, null);
  if n = 0 then return json_build_object('envoyer', false, 'nb', 0); end if;
  v_dest := public.email_ok(c.email_contact);
  if v_dest is null then return json_build_object('envoyer', false, 'nb', n, 'erreur', 'Aucune adresse artisan'); end if;

  corps := '<p style="margin:0 0 12px">' || n || case when n > 1 then ' nouveaux marchés publics correspondent' else ' nouveau marché public correspond' end
    || ' à votre métier et à votre secteur cette semaine.</p>'
    || '<ul style="margin:0;padding-left:18px">' || l || '</ul>'
    || case when n > 30 then '<p style="font-size:13px;color:#52606d">Et ' || (n - 30) || ' autres sur boamp.fr.</p>' else '' end
    || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Chaque lien ouvre l''avis complet sur le BOAMP : pièces à fournir, date limite et dossier de consultation à télécharger. </p>';
  return json_build_object('envoyer', true, 'nb', n, 'email', v_dest, 'lot', v_lot,
    'objet', 'Marchés publics de la semaine – ' || n || case when n > 1 then ' nouveaux' else ' nouveau' end,
    'html', public.mail_interne('Vos marchés publics de la semaine', corps));
end $$;

-- Appelées par Make juste après l'envoi du mail à l'artisan. « p_lot » : empreintes rendues par la préparation.
create or replace function public.noter_veille_envoyee(p_client uuid, p_lot text)
returns integer language plpgsql set search_path = 'public' as $$
declare n integer;
begin
  update marches_vus set envoye_le = public.aujourdhui()
   where client_id = p_client and envoye_le is null and md5(idweb) = any (string_to_array(coalesce(p_lot, ''), ','));
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function public.noter_payeurs_signales(p_client uuid, p_lot text)
returns integer language plpgsql set search_path = 'public' as $$
declare n integer;
begin
  insert into payeurs_signales (client_id, cle, nom, nb_factures, nb_retards, retard_moyen, signale_le)
  select p_client, p.cle, left(p.nom, 120), p.nb_factures, p.nb_retards, p.retard_moyen, public.aujourdhui()
    from public.profils_payeurs(p_client) p where md5(p.cle) = any (string_to_array(coalesce(p_lot, ''), ','))
  on conflict (client_id, cle) do update
    set nom = excluded.nom, nb_factures = excluded.nb_factures, nb_retards = excluded.nb_retards,
        retard_moyen = excluded.retard_moyen, signale_le = excluded.signale_le;
  get diagnostics n = row_count;
  return n;
end $$;

-- Envoi du devis prospect en panne (scénario Make 9282648) : le devis redevient « à valider » tout de suite.
create or replace function public.echec_devis_prospect(p_prospect uuid, p_etape text, p_detail text default '')
returns json language plpgsql security definer set search_path = '' as $$
declare v_nom text; v_num text; v_admin text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  update public.prospects set devis_valide_le = null
   where id = p_prospect and statut = 'devis_a_envoyer' and devis_envoye_le is null and devis_valide_le is not null
   returning coalesce(nullif(trim(entreprise), ''), nom), devis_numero into v_nom, v_num;
  if not found then return json_build_object('ok', false); end if;
  select valeur into v_admin from public.reglages_internes where cle = 'email_admin';
  perform public.journaliser('Devis prospect', null, left('Envoi en panne (' || coalesce(p_etape, '') || ') : devis à valider de nouveau', 200));
  perform public.envoyer_mail(v_admin, left('Devis non envoyé – ' || v_nom, 200),
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6"><p>L''envoi du devis ' || coalesce(public.h(v_num), '') || ' pour <b>' || public.h(v_nom)
    || '</b> s''est arrêté à l''étape « ' || coalesce(public.h(left(p_etape, 120)), '') || ' ».</p><p>1. Par sécurité, regardez dans vos mails envoyés s''il est parti.<br>'
    || '2. S''il n''est pas parti, cliquez de nouveau sur « Valider et envoyer » dans la vue admin.</p><p style="font-size:12px;color:#7b8794">Détail technique : '
    || coalesce(public.h(left(regexp_replace(p_detail, '[[:cntrl:]]+', ' ', 'g'), 300)), '') || '</p></div>');
  return json_build_object('ok', true);
end $$;

do $$ declare f text; begin
  foreach f in array array['trg_devis_refuse_le()', 'trg_pieces_demandees()', 'liste_pieces_a_relancer(uuid)', 'noter_relance_pieces(uuid,text)',
    'preparer_veille_marches(uuid,jsonb)', 'noter_veille_envoyee(uuid,text)', 'noter_payeurs_signales(uuid,text)', 'echec_devis_prospect(uuid,text,text)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

-- Corrections des fonctions longues, à partir de la version en base.
create or replace function pg_temp.corriger(p_fonction text, p_avant text, p_apres text)
returns void language plpgsql as $f$
declare v_def text;
begin
  select pg_get_functiondef(p.oid) into strict v_def from pg_proc p
   where p.pronamespace = 'public'::regnamespace and p.proname = p_fonction;
  if strpos(v_def, p_apres) > 0 then return; end if;
  if (length(v_def) - length(replace(v_def, p_avant, ''))) <> length(p_avant) then
    raise exception 'Passage introuvable ou en double dans % : %', p_fonction, left(p_avant, 80);
  end if;
  execute replace(v_def, p_avant, p_apres);
end $f$;

-- Espace client : devis refusé, 3 nouvelles relances de pièces.
select pg_temp.corriger('suivre', $a$  elsif p_action = 'facture_ajoutee' then$a$, $b$  elsif p_action in ('devis_refuse', 'devis_non_refuse') then
    select * into q from public.devis where client_id = v_client and numero = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Devis introuvable. Rechargez la page.'); end if;
    if p_action = 'devis_refuse' then
      if q.statut = 'refuse' then return json_build_object('ok', true); end if;
      if q.statut = 'signe' then return public.demande_refusee(null, 'Ce devis est noté comme signé. Rechargez la page.'); end if;
      if q.statut = 'brouillon' then return public.demande_refusee(null, 'Ce devis n''est pas encore envoyé.'); end if;
      update public.devis set statut = 'refuse' where id = q.id;
      insert into public.activite (client_id, texte) values (v_client, left('Devis refusé, plus de relance : ' || public.nom_devis(q), 220));
    elsif q.statut = 'refuse' then
      update public.devis set statut = 'envoye', relance_preparee_le = null where id = q.id;
      insert into public.activite (client_id, texte) values (v_client, left('Refus annulé : devis ' || public.nom_devis(q), 220));
    end if;

  elsif p_action = 'facture_ajoutee' then$b$);
select pg_temp.corriger('suivre', $a$  elsif p_action in ('piece_recue', 'dossier_termine', 'dossier_rouvert') then$a$,
  $b$  elsif p_action in ('piece_recue', 'pieces_relancer', 'dossier_termine', 'dossier_rouvert') then$b$);
select pg_temp.corriger('suivre', $a$    elsif p_action = 'dossier_termine' then$a$, $b$    elsif p_action = 'pieces_relancer' then
      if d.statut = 'clos' or coalesce(d.pieces_manquantes, '') = '' then
        return public.demande_refusee(null, 'Aucune pièce à relancer dans ce dossier. Rechargez la page.');
      end if;
      if d.nb_relances_pieces < 3 then return json_build_object('ok', true); end if;
      update public.dossiers_clients set nb_relances_pieces = 0, pieces_signale_le = null,
             derniere_action = 'Relances des pièces reprises', date_action = now() where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, left('Relances des pièces reprises à votre demande : ' || d.nom, 220));

    elsif p_action = 'dossier_termine' then$b$);

-- Un devis refusé puis renvoyé avec un autre montant repart en « envoyé ».
select pg_temp.corriger('enregistrer_devis_version', $a$select * into d from devis where client_id = p_client and not archive and statut = 'envoye'
       and public.email_ok$a$, $b$select * into d from devis where client_id = p_client and not archive and statut in ('envoye', 'refuse')
       and public.email_ok$b$);
select pg_temp.corriger('enregistrer_devis_version', $a$update devis set montant_ttc = v_ttc, montant_ht = null,$a$,
  $b$update devis set statut = 'envoye', montant_ttc = v_ttc, montant_ht = null,$b$);

-- Point du matin : pièces toujours manquantes après 3 relances, signalées une fois.
select pg_temp.corriger('preparer_point_du_matin', $a$  tr json; function_corps text;$a$, $b$  tr json; function_corps text; n_pcs integer; l_pcs text;$b$);
select pg_temp.corriger('preparer_point_du_matin', $a$  if 'Facturation en brouillon' = any(coalesce(c.briques, '{}')) then$a$, $b$  with s as (
    update dossiers_clients set pieces_signale_le = v_jour
     where client_id = p_client and statut <> 'clos' and not archive and coalesce(pieces_manquantes, '') <> ''
       and nb_relances_pieces >= 3 and derniere_relance_pieces <= v_jour - 5 and (pieces_signale_le is null or pieces_signale_le = v_jour)
    returning nom, pieces_manquantes)
  select count(*), coalesce(string_agg('<li style="margin:3px 0">' || public.h(nom) || ' : ' || public.h(left(replace(replace(pieces_manquantes, E'\r', ''), E'\n', ', '), 200)) || '</li>', '' order by nom), '')
    into n_pcs, l_pcs from s;
  if 'Facturation en brouillon' = any(coalesce(c.briques, '{}')) then$b$);
select pg_temp.corriger('preparer_point_du_matin', $a$     coalesce(tr->>'html', '') ||$a$, $b$     case when n_pcs > 0 then '<h2 style="font-size:14px;margin:18px 0 4px;color:#b45309">Pièces toujours manquantes après 3 relances</h2><ul style="margin:0;padding-left:20px">' || l_pcs || '</ul>'
          || '<p style="margin:4px 0 0;font-size:12px;color:#7a8794">Les relances sont arrêtées : un appel sera plus efficace. Vous pouvez les reprendre dans votre espace client, onglet « Dossier ».</p>' else '' end ||
     coalesce(tr->>'html', '') ||$b$);
select pg_temp.corriger('preparer_point_du_matin', $a$total + n_rdv + n_cand = 0$a$, $b$total + n_rdv + n_cand + n_pcs = 0$b$);

-- Alerte payeurs : préparer sans rien noter, rendre le lot à confirmer après l'envoi.
select pg_temp.corriger('preparer_alerte_payeurs', $a$  n int := 0; l text := ''; v_devis text;$a$, $b$  n int := 0; l text := ''; v_lot text := ''; v_devis text;$b$);
select pg_temp.corriger('preparer_alerte_payeurs', $a$    insert into payeurs_signales (client_id, cle, nom, nb_factures, nb_retards, retard_moyen, signale_le)
    values (p_client, r.cle, left(r.nom, 120), r.nb_factures, r.nb_retards, r.retard_moyen, v_jour)
    on conflict (client_id, cle) do update
      set nom = excluded.nom, nb_factures = excluded.nb_factures, nb_retards = excluded.nb_retards,
          retard_moyen = excluded.retard_moyen, signale_le = excluded.signale_le;
$a$, $b$    -- Noté « signalé » par noter_payeurs_signales, une fois le mail parti.
    v_lot := v_lot || case when n > 1 then ',' else '' end || md5(r.cle);
$b$);
select pg_temp.corriger('preparer_alerte_payeurs', $a$json_build_object('envoyer', true, 'nb', n, 'email', v_dest,$a$, $b$json_build_object('envoyer', true, 'nb', n, 'email', v_dest, 'lot', v_lot,$b$);

-- Chatbot de l'espace client : il sait combien de relances de pièces sont faites.
select pg_temp.corriger('mon_contexte_chatbot', $a$left(pieces_manquantes, 200) as pieces_manquantes$a$, $b$left(pieces_manquantes, 200) as pieces_manquantes, nb_relances_pieces$b$);

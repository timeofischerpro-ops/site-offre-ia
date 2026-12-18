-- Alerte « mauvais payeurs » (bloc Facturation en brouillon). Ajout du 18/12/2026, validé par le propriétaire.
-- Fonctions réservées à service_role (appelées par le scénario Make). Aucun secret ici.
--
-- Principe : chaque lundi, Supabase relit l'historique des factures clients de l'artisan (24 derniers mois).
-- Un client final qui a réglé en retard (ou n'a toujours pas réglé) au moins 2 factures, et au moins
-- la moitié de ses factures, est signalé à l'artisan, avec ses devis encore ouverts, pour qu'il adapte
-- l'acompte ou les conditions de paiement de la prochaine commande. Un avis Google de 1 ou 2 étoiles
-- laissé sous le même nom est mentionné à côté.
--
-- Garde-fous : l'alerte va SEULEMENT à l'artisan (clients.email_alertes, sinon email_contact).
-- Rien n'est envoyé au client final, rien n'est bloqué, aucun devis n'est modifié : l'artisan décide.
-- Un même client final n'est signalé qu'une fois, puis de nouveau seulement s'il a un nouveau retard
-- (et au plus une fois par mois).

-- ---------------------------------------------------------------------------
-- 1. Réglages et table
-- ---------------------------------------------------------------------------
-- Tolérance avant de compter un retard (jours après l'échéance). 7 par défaut, réglé à l'installation.
alter table public.clients add column if not exists tolerance_retard_jours integer not null default 7
  check (tolerance_retard_jours between 0 and 60);

create table if not exists public.payeurs_signales (
  client_id     uuid not null references public.clients(id) on delete cascade,
  cle           text not null,          -- email du client final, sinon son nom normalisé
  nom           text,
  nb_factures   integer not null,
  nb_retards    integer not null,
  retard_moyen  integer,                -- jours après l'échéance, en moyenne
  signale_le    date not null default (now() at time zone 'Europe/Paris')::date,
  primary key (client_id, cle)
);
alter table public.payeurs_signales enable row level security;
do $p$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'payeurs_signales') then
    create policy "Client : lire ses lignes" on public.payeurs_signales for select to authenticated using (client_id = (select auth.uid()));
    create policy "Admin : tout lire" on public.payeurs_signales for select to authenticated using (public.est_admin());
  end if;
end $p$;

-- Nom comparable : minuscules, sans accents, espaces simples.
create or replace function public.nom_normalise(t text)
returns text
language sql
immutable
set search_path = public
as $$
  select nullif(regexp_replace(lower(translate(trim(coalesce(t, '')),
    'ÀÂÄÁÃÉÈÊËÍÌÎÏÓÒÔÖÕÚÙÛÜÇÑàâäáãéèêëíìîïóòôöõúùûüçñ',
    'AAAAAEEEEIIIIOOOOOUUUUCNaaaaaeeeeiiiiooooouuuucn')), '\s+', ' ', 'g'), '')
$$;

-- ---------------------------------------------------------------------------
-- 2. Profil de paiement de chaque client final
-- ---------------------------------------------------------------------------
-- Une ligne par client final ayant au moins une facture émise sur 24 mois.
-- Échéance = date d'émission + clients.delai_paiement_jours (30 par défaut).
-- Retard = payée plus de tolerance_retard_jours après l'échéance, ou toujours impayée passé ce délai.
create or replace function public.profils_payeurs(p_client uuid)
returns table(cle text, nom text, email text, nb_factures int, nb_retards int, nb_impayees int,
              retard_moyen int, retard_max int, mauvais boolean)
language sql
stable
set search_path = public
as $$
  with c as (
    select coalesce(delai_paiement_jours, 30) as delai, coalesce(tolerance_retard_jours, 7) as tol
    from clients where id = p_client
  ), f as (
    select coalesce(public.email_ok(f.email_tiers), public.nom_normalise(f.tiers)) as cle,
           f.tiers, public.email_ok(f.email_tiers) as email, f.date_emission,
           case when f.statut = 'payee' and f.payee_le is not null then f.payee_le - (f.date_emission + c.delai)
                when f.statut in ('en_attente', 'retard') then public.aujourdhui() - (f.date_emission + c.delai)
           end as jours, f.statut, c.tol
    from factures f cross join c
    where f.client_id = p_client and f.type = 'client' and f.statut <> 'brouillon'
      and f.date_emission >= public.aujourdhui() - 730
  ), g as (
    select cle,
           (array_agg(tiers order by date_emission desc) filter (where nullif(trim(tiers), '') is not null))[1] as nom,
           (array_agg(email order by date_emission desc) filter (where email is not null))[1] as email,
           count(*)::int as nb_factures,
           count(*) filter (where jours > tol)::int as nb_retards,
           count(*) filter (where statut <> 'payee' and jours > tol)::int as nb_impayees,
           round(avg(jours) filter (where jours > tol))::int as retard_moyen,
           max(jours) filter (where jours > tol)::int as retard_max
    from f where cle is not null
    group by cle
  )
  select cle, nom, email, nb_factures, nb_retards, nb_impayees, retard_moyen, retard_max,
         (nb_retards >= 2 and nb_retards * 2 >= nb_factures) as mauvais
  from g
$$;

-- ---------------------------------------------------------------------------
-- 3. Alerte hebdomadaire à l'artisan (scénario « Facturation – alerte mauvais payeurs »)
-- ---------------------------------------------------------------------------
create or replace function public.preparer_alerte_payeurs(p_client uuid)
returns json
language plpgsql
set search_path = public
as $$
declare
  c clients%rowtype; r record; v_jour date := public.aujourdhui();
  n int := 0; l text := ''; v_devis text; v_avis text; corps text; v_dest text;
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then raise exception 'Accès refusé'; end if;
  select * into c from clients where id = p_client;
  if not found then return json_build_object('envoyer', false, 'nb', 0); end if;

  for r in
    select p.* from public.profils_payeurs(p_client) p
    left join payeurs_signales s on s.client_id = p_client and s.cle = p.cle
    where p.mauvais
      and (s.cle is null or (p.nb_retards > s.nb_retards and s.signale_le <= v_jour - 30))
    order by p.nb_impayees desc, p.nb_retards desc, p.retard_moyen desc nulls last
  loop
    n := n + 1;
    insert into payeurs_signales (client_id, cle, nom, nb_factures, nb_retards, retard_moyen, signale_le)
    values (p_client, r.cle, left(r.nom, 120), r.nb_factures, r.nb_retards, r.retard_moyen, v_jour)
    on conflict (client_id, cle) do update
      set nom = excluded.nom, nb_factures = excluded.nb_factures, nb_retards = excluded.nb_retards,
          retard_moyen = excluded.retard_moyen, signale_le = excluded.signale_le;

    if n > 20 then continue; end if;

    -- Devis encore ouverts pour ce client final (même email, sinon même nom).
    select string_agg('n° ' || public.h(d.numero) || coalesce(' (' || public.eur_ou_null(d.montant_ttc) || ' TTC)', ''), ', ' order by d.id)
      into v_devis
      from devis d
     where d.client_id = p_client and d.statut in ('brouillon', 'envoye', 'en_attente') and coalesce(d.archive, false) = false
       and ((r.email is not null and public.email_ok(d.email_destinataire) = r.email)
            or public.nom_normalise(d.destinataire) = public.nom_normalise(r.nom));

    -- Avis Google de 1 ou 2 étoiles laissé sous le même nom (simple rapprochement de nom).
    select string_agg(a.note || '/5 le ' || to_char(a.recu_le at time zone 'Europe/Paris', 'DD/MM/YYYY'), ', ' order by a.recu_le)
      into v_avis
      from avis_google a
     where a.client_id = p_client and a.note <= 2 and public.nom_normalise(a.auteur) = public.nom_normalise(r.nom);

    l := l || '<li style="margin:0 0 12px"><strong>' || public.h(coalesce(r.nom, r.email, 'Client sans nom')) || '</strong>'
      || case when r.email is not null and r.nom is not null then ' <span style="color:#52606d">(' || public.h(r.email) || ')</span>' else '' end
      || '<br><span style="font-size:14px">' || r.nb_retards || ' facture' || case when r.nb_retards > 1 then 's' else '' end
      || ' réglée' || case when r.nb_retards > 1 then 's' else '' end || ' en retard sur ' || r.nb_factures
      || coalesce(', en moyenne ' || r.retard_moyen || ' jours après l''échéance', '')
      || case when r.nb_impayees > 0 then ', dont ' || r.nb_impayees || ' toujours impayée' || case when r.nb_impayees > 1 then 's' else '' end else '' end
      || '.</span>'
      || coalesce('<br><span style="font-size:14px">Devis en cours : ' || v_devis || '. Pensez à l''acompte avant de commencer.</span>', '')
      || case when v_avis is not null then '<br><span style="font-size:13px;color:#9a3412">Avis Google négatif sous le même nom : ' || public.h(v_avis) || ' (à vérifier, ce n''est peut-être pas la même personne).</span>' else '' end
      || '</li>';
  end loop;

  perform public.enregistrer_passage(p_client, 'Alerte mauvais payeurs', 'facturation', 0.2, 0, 'actif', null, null);
  if n = 0 then return json_build_object('envoyer', false, 'nb', 0); end if;

  v_dest := coalesce(public.email_ok(c.email_alertes), public.email_ok(c.email_contact));
  if v_dest is null then return json_build_object('envoyer', false, 'nb', n, 'erreur', 'Aucune adresse artisan'); end if;

  corps := '<p style="margin:0 0 12px">' || case when n > 1 then n || ' de vos clients paient' else 'Un de vos clients paie' end
    || ' régulièrement en retard. Avant leur prochaine commande, vous pouvez adapter l''acompte ou les conditions de paiement.</p>'
    || '<ul style="margin:0;padding-left:18px">' || l || '</ul>'
    || case when n > 20 then '<p style="font-size:13px;color:#52606d">Et ' || (n - 20) || ' autres (liste complète sur demande).</p>' else '' end
    || '<p style="margin:14px 0 0;font-size:13px;color:#52606d">Ce message n''est envoyé qu''à vous. Rien n''a été envoyé à ces clients '
    || 'et aucun devis n''a été modifié : c''est vous qui décidez. Calcul : factures des 24 derniers mois, réglées plus de '
    || coalesce(c.tolerance_retard_jours, 7) || ' jours après l''échéance (' || coalesce(c.delai_paiement_jours, 30) || ' jours après la facture).</p>';

  return json_build_object('envoyer', true, 'nb', n, 'email', v_dest,
    'objet', case when n > 1 then n || ' clients paient souvent en retard' else 'Un client paie souvent en retard' end,
    'html', public.mail_interne('Clients qui paient en retard', corps));
end $$;

-- ---------------------------------------------------------------------------
-- 4. Droits et exports
-- ---------------------------------------------------------------------------
-- Les fonctions refusent tout rôle autre que service_role (garde en tête de preparer_alerte_payeurs ;
-- profils_payeurs n'est appelée que par elle). Retrait des droits publics : migration séparée
-- (« droits_alerte_payeurs »), appliquée quand le propriétaire peut valider la confirmation Supabase.
do $g$
declare f text;
begin
  foreach f in array array['public.profils_payeurs(uuid)', 'public.preparer_alerte_payeurs(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $g$;

-- La table entre dans les exports (client et administrateur).
do $e$
declare fn text; def text;
begin
  foreach fn in array array['public.exporter_client(uuid)', 'public.exporter_mes_donnees()'] loop
    def := pg_get_functiondef(fn::regprocedure);
    if position('''payeurs_signales''' in def) > 0 then continue; end if;
    def := regexp_replace(def,
      '(''avis_google'', coalesce\(\(select json_agg\(t\) from public\.avis_google t where t\.client_id = ([a-z_]+)\), ''\[\]''::json\))',
      E'\\1,\n    ''payeurs_signales'', coalesce((select json_agg(t) from public.payeurs_signales t where t.client_id = \\2), ''[]''::json)');
    execute def;
  end loop;
end $e$;

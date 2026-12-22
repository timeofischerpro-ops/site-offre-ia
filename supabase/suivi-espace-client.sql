-- Boutons de suivi de l'espace client : facture payée, facture faite ailleurs, pièce reçue, dossier terminé.
-- Appliqué sur le projet Supabase (migration « suivi_espace_client », 22/12/2026).
--
-- Tout se passe dans la base, sans Make : l'effet est immédiat et chaque action s'annule depuis la page.
--   * facture payée : ses relances s'arrêtent et sa date de paiement sert à l'alerte « mauvais payeurs » ;
--   * facture faite ailleurs : elle entre dans les relances d'impayés, la trésorerie et l'alerte « mauvais payeurs » ;
--   * pièce reçue : elle n'est plus réclamée au client final ;
--   * dossier terminé : l'artisan choisit si une demande d'avis Google est préparée (modèle Make 9252075, brouillon).
-- Rien n'est envoyé au client final.

create or replace function public.suivre(p_action text, p_cible text, p_donnees jsonb default '{}'::jsonb)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_client uuid := auth.uid();
  v_auj date := public.aujourdhui();
  c public.clients%rowtype;
  f public.factures%rowtype;
  d public.dossiers_clients%rowtype;
  v_date date; v_txt text; v_nom text; v_mail text; v_montant numeric; v_avis boolean;
  sans_avis constant text := 'Dossier terminé, sans demande d''avis';
begin
  if v_client is null then return public.demande_refusee(null, 'Connexion requise.'); end if;
  select * into c from public.clients where id = v_client;
  if not found then return public.demande_refusee(null, 'Compte non initialisé.'); end if;
  p_donnees := coalesce(p_donnees, '{}'::jsonb);
  begin
    v_date := (p_donnees->>'le')::date;
  exception when others then v_date := null;
  end;

  if p_action in ('facture_payee', 'facture_non_payee') then
    select * into f from public.factures
     where client_id = v_client and type = 'client' and numero = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Facture introuvable. Rechargez la page.'); end if;
    if p_action = 'facture_payee' then
      if f.statut = 'payee' then return json_build_object('ok', true); end if;
      if v_date is null or v_date > v_auj or v_date < date '2000-01-01' then
        return public.demande_refusee('le', 'Indiquez le jour du paiement : aujourd''hui ou avant.');
      end if;
      update public.factures set statut = 'payee', payee_le = v_date where id = f.id;
      insert into public.activite (client_id, texte) values (v_client, 'Facture payée : ' || f.numero || coalesce(' (' || f.tiers || ')', ''));
    elsif f.statut = 'payee' then
      update public.factures set statut = 'en_attente' where id = f.id;
      perform public.marquer_factures_en_retard(v_client);
      insert into public.activite (client_id, texte) values (v_client, 'Paiement annulé : facture ' || f.numero);
    end if;

  elsif p_action = 'facture_ajoutee' then
    v_txt := trim(coalesce(p_donnees->>'numero', ''));
    v_nom := left(trim(coalesce(p_donnees->>'nom', '')), 120);
    v_mail := lower(trim(coalesce(p_donnees->>'email', '')));
    v_montant := round(public.nombre_depuis_texte(p_donnees->>'montant'), 2);
    if v_txt = '' or length(v_txt) > 40 then return public.demande_refusee('numero', 'Indiquez le numéro de la facture.'); end if;
    if v_nom = '' then return public.demande_refusee('nom', 'Indiquez le nom de votre client.'); end if;
    if v_mail <> '' and public.email_ok(v_mail) is distinct from v_mail then
      return public.demande_refusee('email', 'L''adresse email de votre client n''est pas valable.');
    end if;
    if v_montant is null or v_montant <= 0 or v_montant >= 10000000 then
      return public.demande_refusee('montant', 'Indiquez le montant à payer, par exemple 1250 ou 1250,50.');
    end if;
    if v_date is null or v_date > v_auj or v_date < date '2000-01-01' then
      return public.demande_refusee('le', 'Indiquez la date de la facture : aujourd''hui ou avant.');
    end if;
    insert into public.factures (client_id, type, numero, tiers, email_tiers, montant_ttc, statut, date_emission)
    select v_client, 'client', v_txt, v_nom, nullif(v_mail, ''), v_montant, 'en_attente', v_date
     where not exists (select 1 from public.factures where client_id = v_client and type = 'client' and upper(numero) = upper(v_txt))
    on conflict (client_id, type, numero) do nothing;
    if not found then return public.demande_refusee('numero', 'Une facture porte déjà ce numéro.'); end if;
    perform public.marquer_factures_en_retard(v_client);
    insert into public.activite (client_id, texte) values (v_client, 'Facture ajoutée : ' || v_txt || ' (' || v_nom || ')');

  elsif p_action in ('piece_recue', 'dossier_termine', 'dossier_rouvert') then
    select * into d from public.dossiers_clients
     where client_id = v_client and nom = p_cible and not archive for update;
    if not found then return public.demande_refusee(null, 'Dossier introuvable. Rechargez la page.'); end if;

    if p_action = 'piece_recue' then
      v_txt := trim(coalesce(p_donnees->>'piece', ''));
      update public.dossiers_clients
         set pieces_manquantes = (select string_agg(l, E'\n' order by n)
               from unnest(string_to_array(replace(coalesce(d.pieces_manquantes, ''), E'\r', ''), E'\n')) with ordinality u(l, n)
              where trim(l) <> '' and trim(l) <> v_txt),
             derniere_action = left('Pièce reçue : ' || v_txt, 200), date_action = now()
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, left('Pièce reçue : ' || v_txt || ' (' || d.nom || ')', 220));

    elsif p_action = 'dossier_termine' then
      if d.statut = 'clos' then return json_build_object('ok', true); end if;
      v_avis := coalesce(p_donnees->>'avis', '') = 'oui';
      if v_avis and public.email_ok(d.email) is null then
        return public.demande_refusee('avis', 'Nous n''avons pas l''email de ce client : la demande d''avis ne peut pas être préparée.');
      end if;
      if v_avis and coalesce(c.avis_google_url, '') = '' then
        return public.demande_refusee('avis', 'Le lien de vos avis Google n''est pas enregistré : la demande d''avis ne peut pas être préparée.');
      end if;
      update public.dossiers_clients
         set statut = 'clos', prochaine_etape = null, date_action = now(),
             derniere_action = case when v_avis or avis_demande_le is not null then 'Dossier terminé' else sans_avis end,
             avis_demande_le = case when v_avis then avis_demande_le else coalesce(avis_demande_le, v_auj) end
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, 'Dossier terminé : ' || d.nom);

    elsif d.statut = 'clos' then
      update public.dossiers_clients
         set statut = 'ouvert', derniere_action = 'Dossier rouvert', date_action = now(),
             -- Aucune demande n'était partie : elle redevient possible.
             avis_demande_le = case when derniere_action = sans_avis then null else avis_demande_le end
       where id = d.id;
      insert into public.activite (client_id, texte) values (v_client, 'Dossier rouvert : ' || d.nom);
    end if;

  else
    return public.demande_refusee(null, 'Action inconnue.');
  end if;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.suivre(text, text, jsonb) from public, anon;
grant execute on function public.suivre(text, text, jsonb) to authenticated;

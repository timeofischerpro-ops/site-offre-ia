-- Devis faits hors du système (Word, Excel, autre logiciel) repérés dans les mails envoyés (bloc Devis et relances).
-- Ajout du 22/12/2026, à la demande du propriétaire. Fonctions réservées à service_role (scénario Make). Aucun secret ici.
--
-- Principe : quand un mail envoyé ne porte aucun numéro de devis connu dans son objet, Make fait lire ses PDF par Claude,
-- qui répond en JSON imposé par un schéma (est_devis, numero, client, montant_ttc, validite, designation, emetteur, siren ;
-- une réponse en texte libre décalait les champs des devis sans numéro). `enregistrer_devis_pdf` vérifie ces champs puis crée le devis en « envoye » : il entre alors dans les relances.
--
-- Garde-fous :
--   * l'émetteur doit être l'artisan (SIREN ou nom) : le devis d'un fournisseur transféré n'est jamais relancé,
--     il est seulement signalé dans l'activité. Émetteur illisible : accepté si le devis n'est pas adressé à l'artisan ;
--   * l'adresse relancée est celle du destinataire du mail, jamais une adresse lue dans le PDF ;
--   * un devis renvoyé n'est pas créé deux fois et ses dates de relance ne bougent pas ;
--   * un devis sans numéro est enregistré sous « SANS-N-… », jamais montré au client final (voir la liste ci-dessous).

create or replace function public.emetteur_est_client(p_client uuid, p_emetteur text, p_siren text)
 returns boolean
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  with v as (
    select regexp_replace(coalesce(c.siren, ''), '\D', '', 'g') as siren_c,
           left(regexp_replace(coalesce(p_siren, ''), '\D', '', 'g'), 9) as siren_p,
           regexp_replace(public.nom_normalise(c.nom_entreprise), '[^a-z0-9]', '', 'g') as nom_c,
           regexp_replace(public.nom_normalise(p_emetteur), '[^a-z0-9]', '', 'g') as nom_p
    from clients c where c.id = p_client
  )
  select coalesce((select case
      -- Deux SIREN lisibles : ils tranchent seuls.
      when length(siren_c) = 9 and length(siren_p) = 9 then siren_c = siren_p
      when length(nom_c) < 3 or length(nom_p) < 3 then false
      else strpos(nom_c, nom_p) > 0 or strpos(nom_p, nom_c) > 0 end from v), false)
$function$;

create or replace function public.enregistrer_devis_pdf(p_client uuid, p_email text, p_brut text)
 returns text
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  c clients%rowtype; d devis%rowtype;
  j jsonb;
  v_email text := public.email_ok(p_email);
  v_num text; v_nom text; v_ttc numeric; v_valide date; v_des text; v_emetteur text;
  v_jour date := public.aujourdhui();
begin
  select * into c from clients where id = p_client;
  if not found then return 'ignore'; end if;

  begin
    j := substring(p_brut from '\{.*\}')::jsonb;
  exception when others then j := null;
  end;
  if j is null or jsonb_typeof(j->'est_devis') is distinct from 'boolean' then
    insert into activite (client_id, texte) values (p_client, 'PDF envoyé à vérifier (lecture impossible) : ' || coalesce(v_email, 'destinataire inconnu'));
    return 'a_verifier';
  end if;
  if not (j->>'est_devis')::boolean then return 'ignore'; end if;

  v_num := nullif(left(trim(coalesce(j->>'numero', '')), 60), '');
  if v_num !~ '\d' then v_num := null; end if;   -- « sans numéro », « néant »…
  v_nom := coalesce(nullif(left(trim(coalesce(j->>'client', '')), 120), ''), 'Client');
  v_ttc := public.nombre_depuis_texte(j->>'montant_ttc');
  if v_ttc <= 0 then v_ttc := null; end if;
  v_valide := public.date_depuis_texte(j->>'validite');
  v_des := nullif(left(trim(coalesce(j->>'designation', '')), 200), '');
  v_emetteur := left(trim(coalesce(j->>'emetteur', '')), 120);

  -- Un mail envoyé à soi-même n'est pas un envoi au client final.
  if v_email is null or v_email in (coalesce(public.email_ok(c.email_contact), ''), coalesce(public.email_ok(c.email_alertes), '')) then
    return 'ignore';
  end if;
  -- Émetteur illisible : accepté, sauf si le devis est adressé à l'artisan lui-même (devis d'un fournisseur).
  if not public.emetteur_est_client(p_client, v_emetteur, coalesce(j->>'siren', ''))
     and not (v_emetteur = '' and coalesce(j->>'siren', '') = '' and not public.emetteur_est_client(p_client, v_nom, '')) then
    insert into activite (client_id, texte) values (p_client, 'Devis envoyé non suivi, émetteur différent : ' || coalesce(nullif(left(v_emetteur, 60), ''), 'inconnu') || ' (à ' || v_email || ')');
    return 'a_verifier';
  end if;

  perform pg_advisory_xact_lock(hashtext('devis:' || p_client::text));

  if v_num is not null then
    select * into d from devis where client_id = p_client and not archive
       and regexp_replace(upper(numero), '[^A-Z0-9]', '', 'g') = regexp_replace(upper(v_num), '[^A-Z0-9]', '', 'g') limit 1;
  else
    -- Sans numéro : même destinataire et même montant dans les 90 jours = le même devis renvoyé.
    select * into d from devis where client_id = p_client and not archive and numero like 'SANS-N-%'
       and email_destinataire = v_email and montant_ttc is not distinct from v_ttc
       and (v_ttc is not null or public.nom_normalise(destinataire) = public.nom_normalise(v_nom))
       and date_envoi > v_jour - 90 limit 1;
  end if;

  if d.id is not null then
    if d.statut <> 'brouillon' then return 'deja_connu'; end if;
    -- Devis du système dont l'objet du mail a été changé : le numéro est retrouvé dans le PDF.
    update devis set statut = 'envoye', date_envoi = v_jour where id = d.id;
    insert into activite (client_id, texte) values (p_client, 'Devis envoyé : ' || d.numero);
    return 'enregistre';
  end if;

  -- « D-AAAA-… » est la numérotation du système : ne jamais y insérer un numéro venu d'ailleurs, il décalerait la suite.
  if v_num is not null and v_num ~* '^D-\d{4}-\d+$' then
    insert into activite (client_id, texte) values (p_client, 'Devis envoyé non suivi, numéro du système inconnu : ' || v_num);
    return 'a_verifier';
  end if;

  insert into devis (client_id, numero, destinataire, email_destinataire, montant_ttc, montant_ht, taux_tva, designation, statut, date_envoi, valide_jusqu_au, objet)
  values (p_client, coalesce(v_num, 'SANS-N-' || to_char(clock_timestamp() at time zone 'Europe/Paris', 'YYYYMMDDHH24MISSMS')),
          v_nom, v_email, v_ttc, null, null, v_des, 'envoye', v_jour, v_valide, 'Devis repéré dans un PDF envoyé')
  on conflict (client_id, numero) do nothing;
  if not found then return 'deja_connu'; end if;
  insert into activite (client_id, texte) values (p_client, left('Devis envoyé repéré : ' || v_nom || coalesce(' (n° ' || v_num || ')', ' (sans numéro)'), 200));
  return 'enregistre';
end $function$;

-- Même liste que `liste_devis_a_relancer`. Un devis sans numéro y est nommé par sa date d'envoi :
-- « votre devis du 22/12/2026 » au lieu de « votre devis n° SANS-N-… ». `numero` reste intact pour `noter_relance`.
create or replace function public.liste_devis_a_relancer_pdf(p_client uuid)
 returns table(numero text, email_destinataire text, objet text, html text, rang integer)
 language sql
 stable
 set search_path to 'public', 'pg_temp'
as $function$
  select l.numero, l.email_destinataire,
         case when l.numero like 'SANS-N-%' then replace(l.objet, 'n° ' || l.numero, 'du ' || public.date_fr(d.date_envoi)) else l.objet end,
         case when l.numero like 'SANS-N-%' then replace(l.html, 'n° ' || l.numero, 'du ' || public.date_fr(d.date_envoi)) else l.html end,
         l.rang
  from public.liste_devis_a_relancer(p_client) l
  join devis d on d.client_id = p_client and d.numero = l.numero
$function$;

revoke all on function public.emetteur_est_client(uuid, text, text) from public, anon, authenticated;
revoke all on function public.enregistrer_devis_pdf(uuid, text, text) from public, anon, authenticated;
revoke all on function public.liste_devis_a_relancer_pdf(uuid) from public, anon, authenticated;
grant execute on function public.emetteur_est_client(uuid, text, text) to service_role;
grant execute on function public.enregistrer_devis_pdf(uuid, text, text) to service_role;
grant execute on function public.liste_devis_a_relancer_pdf(uuid) to service_role;

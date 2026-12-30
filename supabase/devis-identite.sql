-- Mentions du devis envoyé aux prospects (vérification de conformité du 30/12/2026).
-- À lancer après tarifs-par-bloc.sql. Part de la version EN BASE des deux fonctions et n'en change que les passages ci-dessous ;
-- s'arrête sans rien modifier si l'un d'eux est introuvable. Peut être relancé sans effet.
-- 1. Émetteur : « Entrepreneur individuel (EI) », adresse, SIRET, téléphone et email, lus dans reglages_internes
--    (emetteur_adresse, emetteur_siret, emetteur_telephone, email_admin). Aucune de ces valeurs n'est écrite ici.
-- 2. TVA : article L. 233-3 du CIBS, en vigueur le 01/01/2027, avec l'ancienne référence.
-- 3. Droit de rétractation des entreprises de 5 salariés ou moins, et case pour commencer avant la fin du délai.
-- 4. Aucun devis réel ne part tant que l'adresse et le SIRET manquent. Un prospect de test (donnees.test) passe toujours.
do $migration$
declare
  f text; g text;
begin
  -- Devis
  f := pg_get_functiondef('public.devis_prospect_mail(uuid)'::regprocedure);
  if position('emetteur_siret' in f) = 0 then
    g := replace(f, $a$<br>Timéo Fischer<br><span style="color:#6b5d54">Automatisation IA sur mesure</span></p>$a$,
      $b$<br>Timéo Fischer, entrepreneur individuel (EI)<br><span style="color:#6b5d54">'
    || coalesce((select string_agg(public.esc_html(case r.cle when 'emetteur_siret' then 'SIRET ' when 'emetteur_telephone' then 'Tél. ' else '' end || trim(r.valeur)), '<br>'
         order by array_position(array['emetteur_adresse','emetteur_siret','emetteur_telephone','email_admin'], r.cle))
         from public.reglages_internes r
        where r.cle in ('emetteur_adresse','emetteur_siret','emetteur_telephone','email_admin') and trim(coalesce(r.valeur, '')) <> ''), '')
    || '</span></p>$b$);
    if g = f then raise exception 'Émetteur introuvable'; end if;
    f := g;
    g := replace(f, 'TVA non applicable, art. 293 B du CGI', 'Montants hors taxes. TVA non applicable, art. L. 233-3 du CIBS (ancien art. 293 B du CGI)');
    if g = f then raise exception 'Mention de TVA introuvable'; end if;
    f := g;
    g := replace(f, $a$Conditions générales de prestation jointes.</span><br><br></p>$a$,
      $b$Conditions générales de prestation jointes.<br>Entreprise de 5 salariés ou moins : 14 jours pour vous rétracter, sans motif (article 10 des conditions générales, avec le formulaire).<br>☐ Je demande que l''installation commence avant la fin de ces 14 jours.</span><br><br></p>$b$);
    if g = f then raise exception 'Bon pour accord introuvable'; end if;
    f := g;
    g := replace(f, 'Je vous envoie alors les coordonnées pour le virement, puis l''''invitation à votre espace client.',
      'Je vous envoie alors le contrat RGPD à signer et les coordonnées pour le virement, puis l''''invitation à votre espace client.');
    if g = f then raise exception 'Texte du mail introuvable'; end if;
    execute g;
  end if;

  -- Validation
  f := pg_get_functiondef('public.valider_devis_prospect(uuid)'::regprocedure);
  if position('emetteur_siret' in f) = 0 then
    g := replace(f, E'  update public.prospects\n     set devis_valide_le = now()', $b$  if not exists (select 1 from public.prospects where id = p_prospect and coalesce((donnees->>'test')::boolean, false))
     and (select count(*) from public.reglages_internes where cle in ('emetteur_adresse', 'emetteur_siret') and trim(coalesce(valeur, '')) <> '') < 2 then
    return json_build_object('ok', false, 'erreur', 'Devis bloqué : votre adresse et votre SIRET ne sont pas encore enregistrés. Ils sont obligatoires sur un devis.');
  end if;

  update public.prospects
     set devis_valide_le = now()$b$);
    if g = f then raise exception 'Validation introuvable'; end if;
    execute g;
  end if;
end
$migration$;

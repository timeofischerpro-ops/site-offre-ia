-- Tout en brouillon par défaut (demande du propriétaire du 30/12/2026), à lancer après tous les autres fichiers SQL.
-- L'accusé de réception et la réponse d'attente à une candidature partaient seuls. Ils arrivent maintenant dans les
-- brouillons, comme les autres mails. Ils rejoignent l'option « Envoi automatique » (envoi-automatique.sql) :
-- éteinte par défaut, accord signé par le client, puis validation du propriétaire. Types « accuse » et « candidature ».
-- Seule exception restante : le SMS après un appel manqué (un SMS n'a pas de brouillon).
--
-- Trajet dans Make : brouillon créé → decider_envoi(type, adresse, adresse, brouillon) → « envoyer » ou « garder ».

alter table public.envois_auto drop constraint if exists envois_auto_type_check;
alter table public.envois_auto add constraint envois_auto_type_check check (type in
  ('devis', 'relance_devis', 'signature', 'rendez_vous', 'rappel_rdv', 'facture', 'impaye', 'dossier', 'pieces', 'avis', 'accuse', 'candidature'));

-- Corrige la version en base des fonctions. Un texte introuvable arrête tout : la fonction a changé, à relire d'abord.
do $maj$
declare
  r record; v text;
begin
  for r in select * from (values
    ('public.nom_envoi(text)', $a$ when 'tout' then$a$, $b$ when 'accuse' then 'accusés de réception' when 'candidature' then 'réponses d''attente aux candidatures' when 'tout' then$b$),
    ('public.noms_envoi(text[])', $a$'pieces', 'avis']$a$, $b$'pieces', 'avis', 'accuse', 'candidature']$b$),
    ('public.texte_accord_envoi(text, numeric, text[])', $a$'pieces', 'avis']$a$, $b$'pieces', 'avis', 'accuse', 'candidature']$b$),
    ('public.texte_accord_envoi(text, numeric, text[])', $a$Version du 22/12/2026$a$, $b$Version du 30/12/2026$b$),

    -- L'adresse est celle de la personne qui vient d'écrire (destinataire_demande, email_auto) : elle sert de référence.
    ('public.decider_envoi(uuid, text, text, text, text)', $a$  end if;

  v_raison := case
    when v_lib is null$a$, $b$  elsif p_type = 'accuse' then
    v_base := public.email_ok(p_reference); v_etat := true;
    v_lib := 'Accusé de réception à ' || v_mail;
  elsif p_type = 'candidature' then
    select k.email, k.nom, k.reponse_le > now() - interval '1 hour' into v_base, v_nom, v_etat
      from public.candidatures k where k.client_id = p_client and k.email = public.email_ok(p_reference) and k.reponse_le is not null
     order by k.reponse_le desc limit 1;
    v_lib := 'Réponse d''attente à ' || coalesce(v_nom, v_base);
  end if;

  v_raison := case
    when v_lib is null$b$),

    -- « Réponse automatique » : seulement si le mail part vraiment sans relecture.
    ('public.reponse_candidature(uuid, text, text, text)', $a$
    || '<br><br><span style="font-size:12px;color:#7a8794">Ce message est une réponse automatique.</span>';$a$, $b$
    || case when exists (select 1 from envois_auto where client_id = p_client and type = 'candidature' and statut = 'actif')
         then '<br><br><span style="font-size:12px;color:#7a8794">Ce message est une réponse automatique.</span>' else '' end;$b$),

    ('public.preparer_point_du_matin(uuid, text)', $a$Chaque candidat a reçu un accusé de réception. Aucun$a$,
      $b$' || case when exists (select 1 from envois_auto where client_id = p_client and type = 'candidature' and statut = 'actif')
               then 'Une réponse d''attente part seule à chaque candidat, sauf en cas de doute : elle reste alors dans vos brouillons.'
               else 'Les réponses d''attente sont dans vos brouillons, à relire et à envoyer.' end || ' Aucun$b$),

    ('public.messagerie_tri(uuid, text, text, text, text, text, text, text)', $a$v_auto := json_build_object('email', k->>'email',$a$,
      $b$v_auto := json_build_object('type', 'candidature', 'email', k->>'email',$b$),
    ('public.messagerie_tri(uuid, text, text, text, text, text, text, text)', $a$v_auto := json_build_object('email', d->>'email_auto',$a$,
      $b$v_auto := json_build_object('type', 'accuse', 'email', d->>'email_auto',$b$),

    ('public.admin_statut_onboarding(uuid, text)', $a$Rien n'est envoyé à vos clients sans votre validation, sauf l'accusé de réception, le point du matin et le rapport hebdomadaire.$a$,
      $b$Tous les mails pour vos clients vous attendent dans vos brouillons : aucun ne part sans vous. Seul le SMS après un appel manqué, si vous utilisez le standard, part tout de suite. Le point du matin et le rapport hebdomadaire vous sont envoyés à vous seul.$b$)
  ) x(f, avant, apres) loop
    v := pg_get_functiondef(r.f::regprocedure);
    if strpos(v, r.apres) > 0 then continue; end if;   -- déjà fait
    if strpos(v, r.avant) = 0 then raise exception 'Texte introuvable dans %', r.f; end if;
    execute replace(v, r.avant, r.apres);
  end loop;
end $maj$;

update public.catalogue_automatisations set detail = 'Tri des mails. Réponse, accusé de réception et réponse aux candidatures en brouillon.' where code = 'tri';

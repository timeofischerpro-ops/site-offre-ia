-- Suppression définitive d'un client ou d'un prospect depuis la vue admin (admin.html).
-- Appliqué sur le projet Supabase (migration « suppressions_admin », 22/12/2026).
--
-- Garde-fous :
--   * réservé à l'administrateur (est_admin) ;
--   * un compte administrateur ne peut pas être supprimé : la suppression de son compte de connexion
--     effacerait aussi ses droits d'accès à la vue admin ;
--   * client : le nom exact de l'entreprise doit être recopié ;
--   * prospect : refusé pendant les 10 minutes qui suivent la validation du devis (envoi en cours).
-- Les scénarios Make et les rendez-vous de l'agenda ne sont pas touchés : à faire à la main.

create or replace function public.supprimer_client(p_client uuid, p_confirmation text)
returns json
language plpgsql
security definer
set search_path = public, auth
as $$
declare c public.clients%rowtype;
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select * into c from public.clients where id = p_client;
  if not found then return json_build_object('ok', false, 'erreur', 'Client introuvable.'); end if;
  if exists (select 1 from public.admins where user_id = p_client) then
    return json_build_object('ok', false, 'erreur', 'Ce compte est un compte administrateur.');
  end if;
  if p_confirmation is distinct from c.nom_entreprise then
    return json_build_object('ok', false, 'erreur', 'Recopiez exactement le nom de l''entreprise pour confirmer.');
  end if;
  perform public.journaliser('Sortie', p_client, 'Client supprimé depuis la vue admin. Ses scénarios Make sont à désactiver à la main.');
  delete from public.clients where id = p_client;   -- supprime en cascade toutes ses données liées
  delete from auth.users where id = p_client;        -- supprime le compte de connexion
  return json_build_object('ok', true);
end $$;

-- Le journal ne garde ni le nom ni l'email du prospect supprimé.
create or replace function public.supprimer_prospect(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare p public.prospects%rowtype;
begin
  if not public.est_admin() then return json_build_object('ok', false, 'erreur', 'Accès refusé.'); end if;
  select * into p from public.prospects where id = p_prospect for update;
  if not found then return json_build_object('ok', false, 'erreur', 'Prospect introuvable.'); end if;
  if p.statut = 'devis_a_envoyer' and p.devis_valide_le > now() - interval '10 minutes' then
    return json_build_object('ok', false, 'erreur', 'Son devis est en cours d''envoi. Réessayez dans 10 minutes.');
  end if;
  delete from public.prospects where id = p_prospect;
  perform public.journaliser('Prospect', null, 'Fiche prospect supprimée depuis la vue admin.');
  return json_build_object('ok', true);
end $$;

revoke all on function public.supprimer_prospect(uuid) from public, anon;
grant execute on function public.supprimer_prospect(uuid) to authenticated, service_role;

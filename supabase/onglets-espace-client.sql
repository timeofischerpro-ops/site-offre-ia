-- Vue admin : dire quels onglets de l'espace client sont vraiment ouverts pour un client.
-- Cocher un bloc ne branche pas les scénarios Make : sans ligne dans formulaires / formulaires_devis,
-- l'onglet affiche « pas encore en service ». La vue admin l'affiche donc sous les blocs.
-- Depuis le 24/12/2026, la vue admin ne s'en sert plus : voir interrupteurs-automatisations.sql.
-- Appliqué sur le projet Supabase (migration « admin_onglets_client », 23/12/2026). Lecture seule, sans adresse de webhook.

create or replace function public.admin_onglets_client(p_client uuid)
returns json
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;
  return json_build_object('ok', true,
    'devis', exists (select 1 from public.formulaires_devis where client_id = p_client),
    'autres', (select coalesce(json_agg(type), '[]'::json) from public.formulaires where client_id = p_client));
end $function$;

revoke execute on function public.admin_onglets_client(uuid) from public, anon;
grant execute on function public.admin_onglets_client(uuid) to authenticated;

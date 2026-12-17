-- Devis des prospects : calcul après l'appel 1, validation par le propriétaire.
-- Appliqué sur le projet Supabase (migration « devis_prospect_validation »).
-- Rien n'est envoyé par ces fonctions : l'envoi (PDF + CGV) ne se fait qu'après
-- valider_devis_prospect. Fonctions réservées à service_role et à l'admin.

alter table public.prospects add column if not exists devis jsonb;
alter table public.prospects add column if not exists devis_valide_le timestamptz;

-- Calcule le devis d'un prospect à partir des blocs choisis et le met en attente.
create or replace function public.preparer_devis_prospect(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_blocs text[];
  v_statut text;
  v_devis json;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  select blocs, statut into v_blocs, v_statut from public.prospects where id = p_prospect;
  if not found then
    return json_build_object('ok', false, 'erreur', 'Prospect introuvable.');
  end if;
  if v_statut in ('devis_envoye', 'accepte', 'perdu') then
    return json_build_object('ok', false, 'erreur', 'Devis déjà envoyé ou prospect clos.');
  end if;

  v_devis := public.calculer_devis(v_blocs, null);
  if (v_devis->>'ok')::boolean is not true then
    return v_devis;
  end if;

  update public.prospects
     set devis = v_devis,
         devis_valide_le = null,
         statut = 'devis_a_envoyer',
         devis_a_envoyer_le = now()
   where id = p_prospect;

  return v_devis;
end $$;

-- Validation par le propriétaire : seul moment où le devis peut partir.
create or replace function public.valider_devis_prospect(p_prospect uuid)
returns json
language plpgsql
security definer
set search_path = public
as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' and not public.est_admin() then
    return json_build_object('ok', false, 'erreur', 'Accès refusé.');
  end if;

  update public.prospects
     set devis_valide_le = now()
   where id = p_prospect and statut = 'devis_a_envoyer' and devis is not null and devis_valide_le is null;

  if not found then
    return json_build_object('ok', false, 'erreur', 'Aucun devis en attente de validation pour ce prospect.');
  end if;
  return json_build_object('ok', true);
end $$;

revoke execute on function public.preparer_devis_prospect(uuid) from public, anon;
revoke execute on function public.valider_devis_prospect(uuid) from public, anon;
grant execute on function public.preparer_devis_prospect(uuid) to authenticated, service_role;
grant execute on function public.valider_devis_prospect(uuid) to authenticated, service_role;

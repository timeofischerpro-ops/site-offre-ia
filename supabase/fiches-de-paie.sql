-- Onglet « Fiche de paie » de l'espace client (bloc « Facturation en brouillon »).
-- Appliqué sur le projet Supabase (migration « fiches_de_paie », 22/12/2026).
--
-- Le calcul se fait dans le navigateur du client (js/paie-calcul.js, moteur officiel de l'Urssaf).
-- La base ne fait que garder les fiches, sans aucun mail, aucun scénario Make et aucune ligne de journal.
--
-- Garde-fous :
--   * données de salariés : chaque client ne voit que les siennes, l'administrateur n'y a PAS accès
--     depuis la vue admin (aucune règle « est_admin » ici, c'est voulu) ;
--   * ni numéro de sécurité sociale, ni IBAN, ni motif médical : l'outil ne les demande pas ;
--   * enregistrer demande le bloc « Facturation en brouillon » ; relire et supprimer restent possibles
--     sans lui, pour que le client récupère ses fiches ;
--   * une fiche définitive se rouvre pour être corrigée, mais ne se supprime pas avant 5 ans
--     (l'employeur doit garder un double pendant 5 ans) ; un brouillon se supprime librement.

create table if not exists public.paie_entreprise (
  client_id uuid primary key references public.clients (id) on delete cascade,
  infos jsonb not null check (jsonb_typeof(infos) = 'object' and pg_column_size(infos) < 8000),
  modifie_le timestamptz not null default now()
);

create table if not exists public.paie_salaries (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.clients (id) on delete cascade,
  nom text not null check (char_length(btrim(nom)) between 2 and 120),
  infos jsonb not null check (jsonb_typeof(infos) = 'object' and pg_column_size(infos) < 8000),
  actif boolean not null default true,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (id, client_id)
);
create index if not exists paie_salaries_client_idx on public.paie_salaries (client_id);

create table if not exists public.paie_fiches (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.clients (id) on delete cascade,
  salarie_id uuid not null,
  mois text not null check (mois ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  statut text not null default 'brouillon' check (statut in ('brouillon', 'definitive')),
  saisie jsonb not null check (jsonb_typeof(saisie) = 'object' and pg_column_size(saisie) < 30000),
  resultat jsonb not null check (jsonb_typeof(resultat) = 'object' and pg_column_size(resultat) < 60000),
  corrections jsonb not null default '{}' check (jsonb_typeof(corrections) = 'object' and pg_column_size(corrections) < 10000),
  verifiee_le timestamptz,
  cree_le timestamptz not null default now(),
  modifie_le timestamptz not null default now(),
  unique (client_id, salarie_id, mois),
  -- Le salarié est forcément celui du même client.
  foreign key (salarie_id, client_id) references public.paie_salaries (id, client_id) on delete cascade,
  -- Une fiche définitive porte la date à laquelle le client a déclaré l'avoir vérifiée.
  check (statut = 'brouillon' or verifiee_le is not null)
);
create index if not exists paie_fiches_salarie_idx on public.paie_fiches (salarie_id, client_id);

alter table public.paie_entreprise enable row level security;
alter table public.paie_salaries enable row level security;
alter table public.paie_fiches enable row level security;
revoke all on public.paie_entreprise, public.paie_salaries, public.paie_fiches from anon, authenticated;
grant select, insert, update on public.paie_entreprise to authenticated;
grant select, insert, update, delete on public.paie_salaries, public.paie_fiches to authenticated;

-- Le client connecté a-t-il le bloc « Facturation en brouillon » ?
create or replace function public.paie_ouverte()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.clients where id = auth.uid() and 'Facturation en brouillon' = any (briques));
$$;
revoke all on function public.paie_ouverte() from public, anon;
grant execute on function public.paie_ouverte() to authenticated;

-- Entreprise
drop policy if exists "Client : lire sa paie (entreprise)" on public.paie_entreprise;
create policy "Client : lire sa paie (entreprise)" on public.paie_entreprise
  for select to authenticated using (client_id = (select auth.uid()));
drop policy if exists "Client : créer sa paie (entreprise)" on public.paie_entreprise;
create policy "Client : créer sa paie (entreprise)" on public.paie_entreprise
  for insert to authenticated with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));
drop policy if exists "Client : modifier sa paie (entreprise)" on public.paie_entreprise;
create policy "Client : modifier sa paie (entreprise)" on public.paie_entreprise
  for update to authenticated using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));

-- Salariés
drop policy if exists "Client : lire ses salariés" on public.paie_salaries;
create policy "Client : lire ses salariés" on public.paie_salaries
  for select to authenticated using (client_id = (select auth.uid()));
drop policy if exists "Client : ajouter un salarié" on public.paie_salaries;
create policy "Client : ajouter un salarié" on public.paie_salaries
  for insert to authenticated with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));
drop policy if exists "Client : modifier un salarié" on public.paie_salaries;
create policy "Client : modifier un salarié" on public.paie_salaries
  for update to authenticated using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));
-- Un salarié qui a des fiches ne se supprime pas : on supprime d'abord ses brouillons.
drop policy if exists "Client : supprimer un salarié sans fiche" on public.paie_salaries;
create policy "Client : supprimer un salarié sans fiche" on public.paie_salaries
  for delete to authenticated using (client_id = (select auth.uid())
    and not exists (select 1 from public.paie_fiches f where f.salarie_id = paie_salaries.id));

-- Fiches
drop policy if exists "Client : lire ses fiches de paie" on public.paie_fiches;
create policy "Client : lire ses fiches de paie" on public.paie_fiches
  for select to authenticated using (client_id = (select auth.uid()));
drop policy if exists "Client : créer une fiche de paie" on public.paie_fiches;
create policy "Client : créer une fiche de paie" on public.paie_fiches
  for insert to authenticated with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));
drop policy if exists "Client : corriger une fiche de paie" on public.paie_fiches;
create policy "Client : corriger une fiche de paie" on public.paie_fiches
  for update to authenticated using (client_id = (select auth.uid()))
  with check (client_id = (select auth.uid()) and (select public.paie_ouverte()));
drop policy if exists "Client : supprimer un brouillon de fiche" on public.paie_fiches;
create policy "Client : supprimer un brouillon de fiche" on public.paie_fiches
  for delete to authenticated using (client_id = (select auth.uid())
    and (verifiee_le is null or mois < to_char(now() - interval '5 years', 'YYYY-MM')));

-- Dates tenues par la base. Une fiche déjà déclarée vérifiée garde cette trace
-- même rouverte : elle ne redevient pas supprimable.
create or replace function public.paie_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.modifie_le := now();
  if tg_table_name = 'paie_fiches' then
    if tg_op = 'INSERT' then new.cree_le := now(); end if;
    if new.statut = 'definitive' and (tg_op = 'INSERT' or old.statut <> 'definitive') then new.verifiee_le := now();
    elsif tg_op = 'UPDATE' then new.verifiee_le := old.verifiee_le;
    else new.verifiee_le := null;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.paie_dates() from public, anon, authenticated;
drop trigger if exists paie_dates on public.paie_entreprise;
create trigger paie_dates before insert or update on public.paie_entreprise for each row execute function public.paie_dates();
drop trigger if exists paie_dates on public.paie_salaries;
create trigger paie_dates before insert or update on public.paie_salaries for each row execute function public.paie_dates();
drop trigger if exists paie_dates on public.paie_fiches;
create trigger paie_dates before insert or update on public.paie_fiches for each row execute function public.paie_dates();

-- « Exporter mes données » : le client récupère aussi sa paie. On complète la fonction en place, quelle que
-- soit sa version. L'export fait par l'administrateur (exporter_client) ne contient PAS la paie, volontairement.
do $$
declare d text := pg_get_functiondef('public.exporter_mes_donnees'::regproc);
        repere text := '''payeurs_signales'', coalesce(';
        t text; ajout text := '';
begin
  if position('paie_fiches' in d) > 0 then return; end if;
  if position(repere in d) = 0 then raise exception 'exporter_mes_donnees : repère introuvable'; end if;
  foreach t in array array['paie_entreprise', 'paie_salaries', 'paie_fiches'] loop
    ajout := ajout || format('%L, coalesce((select json_agg(t) from public.%I t where t.client_id = p), ''[]''::json),' || E'\n    ', t, t);
  end loop;
  execute replace(d, repere, ajout || repere);
end $$;

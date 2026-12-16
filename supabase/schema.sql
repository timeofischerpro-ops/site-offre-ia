-- fischer. automate : base de l'espace client
--
-- À exécuter une fois dans l'éditeur SQL du projet Supabase.
-- Projet créé dans une région de l'Union européenne.
--
-- Règles :
-- - Les clients ne peuvent que LIRE leurs propres lignes (RLS).
-- - Aucune inscription libre : les comptes sont créés par l'éditeur (invitation),
--   désactiver l'inscription publique dans Authentication > Sign In / Providers.
-- - Les automatisations écrivent avec la clé « service_role » (jamais dans le site).

create table if not exists public.clients (
  id uuid primary key references auth.users (id) on delete cascade,
  nom_entreprise text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.emails_tries (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  semaine_debut date not null,
  nombre integer not null default 0,
  unique (client_id, semaine_debut)
);

create table if not exists public.automatisations (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  nom text not null,
  statut text not null default 'actif' check (statut in ('actif', 'pause', 'erreur')),
  dernier_passage timestamptz,
  derniere_erreur text
);

create table if not exists public.documents (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  nom text not null,
  date_doc date not null default current_date,
  url text
);

create table if not exists public.factures (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  numero text not null,
  montant_ttc numeric(10, 2) not null,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'payee', 'retard')),
  date_emission date not null default current_date
);

create table if not exists public.activite (
  id bigserial primary key,
  client_id uuid not null references public.clients (id) on delete cascade,
  date_evt timestamptz not null default now(),
  texte text not null
);

-- Sécurité au niveau de la base : chaque client ne voit que son dossier.
alter table public.clients enable row level security;
alter table public.emails_tries enable row level security;
alter table public.automatisations enable row level security;
alter table public.documents enable row level security;
alter table public.factures enable row level security;
alter table public.activite enable row level security;

create policy "Client : lire son dossier" on public.clients
  for select to authenticated using (id = auth.uid());

create policy "Client : lire ses emails triés" on public.emails_tries
  for select to authenticated using (client_id = auth.uid());

create policy "Client : lire ses automatisations" on public.automatisations
  for select to authenticated using (client_id = auth.uid());

create policy "Client : lire ses documents" on public.documents
  for select to authenticated using (client_id = auth.uid());

create policy "Client : lire ses factures" on public.factures
  for select to authenticated using (client_id = auth.uid());

create policy "Client : lire son activité" on public.activite
  for select to authenticated using (client_id = auth.uid());

-- Aucune politique d'écriture pour les clients : seules les automatisations (service_role) écrivent.

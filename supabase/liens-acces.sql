-- Liens d'accès à l'espace client : invitation (7 jours) et mot de passe oublié (1 heure).
-- Appliqué sur le projet Supabase (migration « liens_acces_client », 22/12/2026).
--
-- Pourquoi : le service de mail intégré de Supabase n'est pas prévu pour de vrais clients (adresses
-- de l'équipe seulement, quelques mails par heure) et ses liens expirent vite. Le mail part donc par
-- envoyer_mail (scénario Make des mails client) et le lien porte notre propre jeton.
--
-- Garde-fous :
--   * seule l'empreinte SHA-256 du jeton est enregistrée ;
--   * le jeton est dans la partie # de l'adresse : jamais transmis au serveur du site ;
--   * il reste utilisable jusqu'au choix du mot de passe, puis il est fermé ; un nouveau lien ferme les anciens ;
--   * le mail part toujours à l'adresse de connexion (auth.users), pas à l'adresse de contact modifiable ;
--   * mot de passe oublié : 1 lien par 2 minutes et 5 par jour, compte administrateur exclu.
-- Fonctions réservées à service_role (appelées par les fonctions Edge), sauf fermer_mes_liens_acces.

create table if not exists public.liens_acces (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  motif text not null check (motif in ('invitation', 'oubli')),
  empreinte text not null unique,
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null,
  utilise_le timestamptz
);
create index if not exists liens_acces_user_idx on public.liens_acces (user_id, cree_le desc);
alter table public.liens_acces enable row level security;
revoke all on public.liens_acces from anon, authenticated;

create or replace function public.envoyer_lien_acces(p_user uuid, p_motif text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text; v_nom text; v_jeton text; v_lien text; v_html text; v_objet text;
begin
  select u.email, c.nom_entreprise into v_email, v_nom
    from auth.users u join public.clients c on c.id = u.id where u.id = p_user;
  if v_email is null or p_motif not in ('invitation', 'oubli') then return false; end if;

  v_jeton := encode(extensions.gen_random_bytes(32), 'hex');
  update public.liens_acces set utilise_le = now() where user_id = p_user and utilise_le is null;
  insert into public.liens_acces (user_id, motif, empreinte, expire_le)
    values (p_user, p_motif, encode(extensions.digest(v_jeton, 'sha256'), 'hex'),
            now() + case p_motif when 'invitation' then interval '7 days' else interval '1 hour' end);

  v_lien := 'https://timeofischerpro-ops.github.io/site-offre-ia/espace-client.html#acces=' || v_jeton;
  if p_motif = 'invitation' then
    v_objet := 'Votre espace client est prêt';
    v_html := '<p>Votre espace client est ouvert. Choisissez votre mot de passe, puis remplissez le questionnaire de démarrage : il prend une dizaine de minutes.</p>'
      || '<p><a href="' || v_lien || '" style="color:#0a7d57">Créer mon mot de passe</a></p>'
      || '<p>Votre identifiant : ' || public.esc_html(v_email) || '<br>Ce lien est personnel et valable 7 jours.</p>';
  else
    v_objet := 'Choisissez un nouveau mot de passe';
    v_html := '<p>Vous avez demandé un nouveau mot de passe pour votre espace client.</p>'
      || '<p><a href="' || v_lien || '" style="color:#0a7d57">Choisir un nouveau mot de passe</a></p>'
      || '<p>Ce lien est valable 1 heure. Si vous n''êtes pas à l''origine de cette demande, ignorez ce mail : votre mot de passe ne change pas.</p>';
  end if;
  v_html := '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2933;max-width:600px">'
    || '<p>Bonjour ' || public.esc_html(v_nom) || ',</p>' || v_html
    || '<p>Bien cordialement,<br>L''équipe fischer. automate</p></div>';
  return public.envoyer_mail(v_email, v_objet, v_html);
end $$;

-- Compte correspondant à un jeton encore valable (aucune ligne sinon).
create or replace function public.compte_du_lien_acces(p_jeton text)
returns table (email text, motif text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.email::text, l.motif
    from public.liens_acces l join auth.users u on u.id = l.user_id
   where l.empreinte = encode(extensions.digest(p_jeton, 'sha256'), 'hex')
     and l.utilise_le is null and l.expire_le > now();
$$;

-- Nouvelle invitation : possible tant que le client n'a jamais choisi son mot de passe.
create or replace function public.renvoyer_invitation(p_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid;
begin
  select u.id into v_user from auth.users u join public.clients c on c.id = u.id
   where lower(u.email) = lower(trim(p_email)) and u.last_sign_in_at is null
     and not exists (select 1 from public.admins a where a.user_id = u.id);
  if v_user is null or not public.envoyer_lien_acces(v_user, 'invitation') then return null; end if;
  return v_user;
end $$;

-- Mot de passe oublié : ne dit jamais si le compte existe.
create or replace function public.demander_nouveau_mot_de_passe(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid;
begin
  -- Verrou sur le compte : deux demandes simultanées ne contournent pas la limite.
  select u.id into v_user from auth.users u join public.clients c on c.id = u.id
   where lower(u.email) = lower(trim(p_email))
     and not exists (select 1 from public.admins a where a.user_id = u.id)
   for update of c;
  if v_user is null then return; end if;
  if exists (select 1 from public.liens_acces where user_id = v_user and motif = 'oubli' and cree_le > now() - interval '2 minutes')
     or (select count(*) from public.liens_acces where user_id = v_user and motif = 'oubli' and cree_le > now() - interval '1 day') >= 5
  then return; end if;
  perform public.envoyer_lien_acces(v_user, 'oubli');
end $$;

-- Appelée par l'espace client une fois le mot de passe enregistré : ferme les liens du client connecté.
create or replace function public.fermer_mes_liens_acces()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.liens_acces set utilise_le = now() where user_id = (select auth.uid()) and utilise_le is null;
$$;

revoke execute on function public.envoyer_lien_acces(uuid, text) from public, anon, authenticated;
revoke execute on function public.compte_du_lien_acces(text) from public, anon, authenticated;
revoke execute on function public.renvoyer_invitation(text) from public, anon, authenticated;
revoke execute on function public.demander_nouveau_mot_de_passe(text) from public, anon, authenticated;
revoke execute on function public.fermer_mes_liens_acces() from public, anon;
grant execute on function public.envoyer_lien_acces(uuid, text) to service_role;
grant execute on function public.compte_du_lien_acces(text) to service_role;
grant execute on function public.renvoyer_invitation(text) to service_role;
grant execute on function public.demander_nouveau_mot_de_passe(text) to service_role;
grant execute on function public.fermer_mes_liens_acces() to authenticated;

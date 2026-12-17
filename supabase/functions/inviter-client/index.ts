// Edge Function « inviter-client » (déployée sur le projet Supabase fischer-automate).
// Appelée par le bouton « Envoyer l'invitation » de admin.html, uniquement avec une session administrateur.
// 1. vérifie la session admin (est_admin), 2. envoie l'invitation Supabase (mail avec le lien d'accès),
// 3. crée la fiche client et ses 5 automatisations en pause (initialiser_client).
// La clé secrète reste dans l'environnement Supabase : jamais dans le dépôt ni dans le navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': 'https://timeofischerpro-ops.github.io',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const REDIRECT = 'https://timeofischerpro-ops.github.io/site-offre-ia/espace-client.html';

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, erreur: 'Méthode non autorisée.' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Seul un administrateur connecté peut inviter : on vérifie avec SA session, pas avec la clé secrète.
  const utilisateur = createClient(url, anon, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: estAdmin, error: errAdmin } = await utilisateur.rpc('est_admin');
  if (errAdmin || estAdmin !== true) return json({ ok: false, erreur: 'Accès refusé.' }, 403);

  let corps: { email?: unknown; nom?: unknown };
  try {
    corps = await req.json();
  } catch {
    return json({ ok: false, erreur: 'Requête invalide.' }, 400);
  }
  const email = String(corps.email ?? '').trim().toLowerCase();
  const nom = String(corps.nom ?? '').trim().slice(0, 120);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, erreur: 'Adresse email invalide.' }, 400);
  if (!nom) return json({ ok: false, erreur: "Indiquez le nom de l'entreprise." }, 400);

  const svc = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. Invitation : Supabase envoie le mail avec le lien qui ouvre « Créez votre mot de passe ».
  const { data: invitation, error: errInvitation } = await svc.auth.admin.inviteUserByEmail(email, { redirectTo: REDIRECT });
  if (errInvitation || !invitation?.user) {
    const existe = /already|registered|exists/i.test(errInvitation?.message ?? '');
    return json({
      ok: false,
      erreur: existe ? 'Cette adresse a déjà un compte client.' : "Invitation impossible, vérifiez l'adresse.",
    }, 400);
  }

  // 2. Fiche client + 5 automatisations en pause (statut « à remplir »).
  const id = invitation.user.id;
  const { error: errInit } = await svc.rpc('initialiser_client', {
    p_user: id,
    p_reglages: { nom_entreprise: nom, email_contact: email },
  });
  if (errInit) {
    // Pas de compte orphelin : on annule l'invitation si la fiche n'a pas pu être créée.
    await svc.auth.admin.deleteUser(id);
    return json({ ok: false, erreur: 'Fiche client impossible à créer, invitation annulée.' }, 500);
  }

  // 3. Trace dans le journal admin (et la feuille Google, via Make).
  await svc.rpc('journaliser', { p_categorie: 'Invitation', p_client: id, p_detail: 'Invitation envoyée à ' + email });

  return json({ ok: true, id, email });
});

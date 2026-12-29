// Edge Function « inviter-client » (déployée sur le projet Supabase fischer-automate).
// Appelée par le bouton « Envoyer l'invitation » de admin.html, uniquement avec une session administrateur.
// 1. vérifie la session admin (est_admin), 2. crée le compte et la fiche client avec ses 5 automatisations
// en pause (initialiser_client), 3. envoie le mail d'invitation (envoyer_lien_acces, lien valable 7 jours).
// Même adresse invitée une 2e fois avant sa première connexion : un nouveau lien est envoyé.
// La clé secrète reste dans l'environnement Supabase : jamais dans le dépôt ni dans le navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': 'https://fischer-automate.fr',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } });

// Adresses du site autorisées : le domaine, et l'ancienne adresse GitHub (redirigée vers lui).
const ORIGINES = ['https://fischer-automate.fr', 'https://www.fischer-automate.fr', 'https://timeofischerpro-ops.github.io'];
const avecOrigine = (traiter: (req: Request) => Promise<Response>) => async (req: Request) => {
  const reponse = await traiter(req);
  const origine = req.headers.get('Origin') ?? '';
  if (ORIGINES.includes(origine)) reponse.headers.set('Access-Control-Allow-Origin', origine);
  reponse.headers.set('Vary', 'Origin');
  return reponse;
};

Deno.serve(avecOrigine(async (req: Request) => {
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

  // 1. Compte de connexion, sans mail de Supabase (son service intégré refuse les adresses hors équipe).
  const { data: compte, error: errCompte } = await svc.auth.admin.createUser({ email, email_confirm: false });
  if (errCompte || !compte?.user) {
    const existe = errCompte?.code === 'email_exists' || /already|registered|exists/i.test(errCompte?.message ?? '');
    if (!existe) return json({ ok: false, erreur: "Invitation impossible, vérifiez l'adresse." }, 400);
    // Client déjà invité mais jamais connecté : on renvoie un lien neuf.
    const { data: renvoye } = await svc.rpc('renvoyer_invitation', { p_email: email });
    if (!renvoye) return json({ ok: false, erreur: 'Cette adresse a déjà un compte client.' }, 400);
    await svc.rpc('journaliser', { p_categorie: 'Invitation', p_client: renvoye, p_detail: 'Invitation renvoyée à ' + email });
    return json({ ok: true, id: renvoye, email, renvoi: true });
  }

  // 2. Fiche client + 5 automatisations en pause (statut « à remplir »).
  const id = compte.user.id;
  const { data: fiche, error: errInit } = await svc.rpc('initialiser_client', {
    p_user: id,
    p_reglages: { nom_entreprise: nom, email_contact: email },
  });
  if (errInit || fiche?.ok === false) {
    // Pas de compte orphelin : on annule l'invitation si la fiche n'a pas pu être créée.
    await svc.auth.admin.deleteUser(id);
    return json({ ok: false, erreur: 'Fiche client impossible à créer, invitation annulée.' }, 500);
  }

  // 3. Mail d'invitation : lien personnel vers « Créez votre mot de passe ».
  const { data: envoye, error: errMail } = await svc.rpc('envoyer_lien_acces', { p_user: id, p_motif: 'invitation' });
  if (errMail || envoye !== true) {
    await svc.auth.admin.deleteUser(id);
    return json({ ok: false, erreur: "Mail d'invitation impossible à envoyer, invitation annulée. Réessayez." }, 500);
  }

  // 4. Trace dans le journal admin (et la feuille Google, via Make).
  await svc.rpc('journaliser', { p_categorie: 'Invitation', p_client: id, p_detail: 'Invitation envoyée à ' + email });

  return json({ ok: true, id, email });
}));

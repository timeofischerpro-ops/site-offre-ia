// Edge Function « lien-acces » (déployée sur le projet Supabase fischer-automate).
// Appelée par espace-client.html, sans connexion préalable. Deux actions :
//   ouvrir : échange le jeton du mail (invitation ou mot de passe oublié) contre une ouverture de session ;
//   oubli  : envoie un lien « nouveau mot de passe » si le compte existe (la réponse est toujours la même).
// Jetons, durées et limites d'envoi : supabase/liens-acces.sql.
// La clé secrète reste dans l'environnement Supabase : jamais dans le dépôt ni dans le navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': 'https://fischer-automate.fr',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), {
    status: statut,
    headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });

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
  if (req.method !== 'POST') return json({ ok: false }, 405);

  let corps: { action?: unknown; jeton?: unknown; email?: unknown };
  try {
    corps = await req.json();
  } catch {
    return json({ ok: false }, 400);
  }

  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (corps?.action === 'oubli') {
    const email = String(corps.email ?? '').trim().slice(0, 254);
    const { error } = await svc.rpc('demander_nouveau_mot_de_passe', { p_email: email });
    if (error) {
      console.error('oubli', error.code);
      return json({ ok: false }, 500);
    }
    return json({ ok: true });
  }

  if (corps?.action === 'ouvrir') {
    const jeton = String(corps.jeton ?? '');
    if (!/^[0-9a-f]{64}$/.test(jeton)) return json({ ok: false, expire: true });
    const { data, error } = await svc.rpc('compte_du_lien_acces', { p_jeton: jeton });
    if (error) {
      console.error('ouvrir', error.code);
      return json({ ok: false }, 500);
    }
    const compte = data?.[0];
    if (!compte) return json({ ok: false, expire: true });
    // « recovery » convient aussi à un compte jamais ouvert : l'adresse est confirmée au passage. Aucun mail envoyé.
    const { data: lien, error: errLien } = await svc.auth.admin.generateLink({ type: 'recovery', email: compte.email });
    if (errLien || !lien?.properties?.hashed_token) {
      console.error('generateLink', errLien?.code);
      return json({ ok: false }, 500);
    }
    return json({ ok: true, motif: compte.motif, code: lien.properties.hashed_token });
  }

  return json({ ok: false }, 400);
}));

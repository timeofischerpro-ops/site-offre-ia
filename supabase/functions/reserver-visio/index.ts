// Edge Function « reserver-visio » (projet Supabase fischer-automate).
// Appelée par le formulaire de devis du site, au moment de l'envoi, avec le créneau choisi.
// 1. revérifie que le créneau est toujours libre dans Calendly, 2. crée la « Visio 1 » avec le prospect
// comme invité (Calendly envoie la confirmation et le lien Zoom), 3. trace la réservation dans le journal admin.
// La clé Calendly reste dans le secret CALENDLY_TOKEN (jamais dans le dépôt ni dans le navigateur).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': 'https://fischer-automate.fr',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

// Visio 1 « Échange découverte » (20 min, Zoom).
const TYPE_VISIO_1 = 'https://api.calendly.com/event_types/2cc2024b-2184-487f-99e5-332362e98afc';
const QUESTION_PREPARATION = 'Veuillez partager tout ce qui pourra être utile à la préparation de notre réunion.';

// Blocs proposés sur le site (mêmes libellés que la base : tarifs et activation).
const BLOCS = ['Devis et relances', 'Emails et demandes', 'Suivi et dossiers clients', 'Facturation en brouillon'];
const CHAMPS_PROSPECT = ['fonction', 'entreprise', 'ville', 'cible', 'taille', 'messagerie', 'logiciels', 'besoin', 'priorite', 'volume_devis', 'delai', 'premier_echange', 'offre'];

// Garde seulement les champs attendus, en texte court (le formulaire public n'écrit rien d'autre).
function nettoyerProspect(brut: unknown): Record<string, string> {
  const source = (brut && typeof brut === 'object') ? brut as Record<string, unknown> : {};
  const propre: Record<string, string> = {};
  for (const champ of CHAMPS_PROSPECT) {
    propre[champ === 'cible' ? 'activite' : champ] = String(source[champ] ?? '').trim().slice(0, 1000);
  }
  propre.entreprise = propre.entreprise.slice(0, 200);
  return propre;
}

const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } });

async function empreinte(texte: string): Promise<string> {
  const octets = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texte));
  return Array.from(new Uint8Array(octets), (o) => o.toString(16).padStart(2, '0')).join('');
}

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

  const jeton = Deno.env.get('CALENDLY_TOKEN');
  if (!jeton) return json({ ok: false, erreur: 'Configuration Calendly absente.' }, 500);

  let corps: { creneau?: unknown; nom?: unknown; email?: unknown; telephone?: unknown; besoin?: unknown; website?: unknown; prospect?: unknown };
  try {
    corps = await req.json();
  } catch {
    return json({ ok: false, erreur: 'Requête invalide.' }, 400);
  }
  // Champ piège anti-robots : doit rester vide.
  if (corps.website) return json({ ok: true });

  const creneau = String(corps.creneau ?? '');
  const nom = String(corps.nom ?? '').trim().slice(0, 120);
  const email = String(corps.email ?? '').trim().toLowerCase().slice(0, 200);
  const besoin = String(corps.besoin ?? '').trim().slice(0, 1000);
  const debut = new Date(creneau);
  if (!creneau || isNaN(debut.getTime()) || debut.getTime() < Date.now()) {
    return json({ ok: false, erreur: 'Choisissez un créneau disponible.' }, 400);
  }
  if (!nom) return json({ ok: false, erreur: 'Indiquez votre nom.' }, 400);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, erreur: 'Adresse email invalide.' }, 400);
  // Téléphone : c'est moi qui appelle, donc le numéro est obligatoire. Format international (+33…).
  let telephone = String(corps.telephone ?? '').replace(/[\s.\-()]/g, '');
  if (telephone.startsWith('00')) telephone = '+' + telephone.slice(2);
  if (/^0[1-9]\d{8}$/.test(telephone)) telephone = '+33' + telephone.slice(1);
  if (!/^\+\d{8,15}$/.test(telephone)) return json({ ok: false, erreur: 'Indiquez un numéro de téléphone valide.' }, 400);

  // 1. Le créneau est-il toujours libre ?
  // Calendly refuse une date passée : la fenêtre commence au plus tôt dans une minute.
  const fenetreDebut = new Date(Math.max(debut.getTime() - 30 * 60e3, Date.now() + 60e3)).toISOString();
  const fenetreFin = new Date(debut.getTime() + 30 * 60e3).toISOString();
  const url = new URL('https://api.calendly.com/event_type_available_times');
  url.searchParams.set('event_type', TYPE_VISIO_1);
  url.searchParams.set('start_time', fenetreDebut);
  url.searchParams.set('end_time', fenetreFin);
  const dispo = await fetch(url, { headers: { Authorization: `Bearer ${jeton}` } });
  if (!dispo.ok) return json({ ok: false, erreur: 'Calendly indisponible, réessayez dans un instant.' }, 502);
  const { collection = [] } = await dispo.json();
  const libre = collection.some((c: { status: string; start_time: string }) =>
    c.status === 'available' && new Date(c.start_time).getTime() === debut.getTime());
  if (!libre) return json({ ok: false, erreur: 'Ce créneau vient d\'être pris. Choisissez-en un autre.' }, 409);

  // Plafond par jour (supabase/limites-usage.sql), pour qu'un robot ne remplisse pas l'agenda.
  // En cas de panne du compteur, la réservation passe : un vrai prospect n'est jamais bloqué par erreur.
  const svc = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  try {
    // cf-connecting-ip est écrit par Cloudflare : le visiteur ne peut pas le choisir.
    // Empreinte différente chaque jour : l'adresse IP n'est ni enregistrée ni retrouvable.
    const ip = req.headers.get('cf-connecting-ip');
    const empreinteIp = ip ? await empreinte(`${new Date().toISOString().slice(0, 10)}|${ip}|${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`) : '';
    const { data: autorisee, error } = await svc.rpc('reservation_autorisee', { p_email: email, p_ip: empreinteIp });
    if (error) console.error('reserver-visio limite', error.message);
    else if (autorisee === false) {
      return json({ ok: false, erreur: 'Trop de réservations aujourd\'hui. Écrivez-moi ou appelez-moi directement.' }, 429);
    }
  } catch (e) {
    console.error('reserver-visio limite', e);
  }

  // 2. Réservation de la visio : Calendly envoie la confirmation et le lien Zoom au prospect.
  const reservation = await fetch('https://api.calendly.com/invitees', {
    method: 'POST',
    headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_type: TYPE_VISIO_1,
      start_time: debut.toISOString(),
      invitee: { name: nom, email, timezone: 'Europe/Paris' },
      // Appel téléphonique : Calendly enregistre le numéro où je vous appelle.
      location: { kind: 'outbound_call', location: telephone },
      questions_and_answers: besoin
        ? [{ question: QUESTION_PREPARATION, answer: besoin, position: 0 }]
        : [],
    }),
  });
  if (!reservation.ok) {
    console.error('reserver-visio invitee', reservation.status, await reservation.text());
    return json({ ok: false, erreur: 'Réservation impossible. Réessayez ou écrivez-moi directement.' }, 502);
  }

  // 3. Trace dans le journal admin (et la feuille Google, via Make) et fiche prospect pour l'appel.
  const quand = debut.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' });
  try {
    const fiche = nettoyerProspect(corps.prospect);
    const { error: erreurProspect } = await svc.from('prospects').insert({
      creneau_appel: debut.toISOString(),
      nom,
      email,
      telephone,
      entreprise: fiche.entreprise || null,
      blocs: BLOCS.filter((b) => (fiche.offre || '').includes(b)),
      donnees: fiche,
    });
    if (erreurProspect) console.error('reserver-visio prospect', erreurProspect.message);
    await svc.rpc('journaliser', {
      p_categorie: 'Appel 1 réservé',
      p_client: null,
      p_detail: `${nom} (${email}, ${telephone}) – ${quand} (heure de Paris)`,
    });
  } catch {
    // Le journal ne bloque jamais la réservation.
  }

  return json({ ok: true, quand });
}));

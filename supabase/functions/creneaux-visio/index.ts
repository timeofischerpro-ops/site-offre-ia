// Edge Function « creneaux-visio » (projet Supabase fischer-automate).
// Appelée par le formulaire de devis du site : renvoie les créneaux libres de la « Visio 1 »
// lus dans Calendly sur les 14 prochains jours. La clé Calendly reste dans le secret CALENDLY_TOKEN
// (jamais dans le dépôt ni dans le navigateur).
const CORS = {
  'Access-Control-Allow-Origin': 'https://fischer-automate.fr',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

// Visio 1 « Échange découverte » (20 min, Zoom).
const TYPE_VISIO_1 = 'https://api.calendly.com/event_types/2cc2024b-2184-487f-99e5-332362e98afc';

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
  if (req.method !== 'GET') return json({ ok: false, erreur: 'Méthode non autorisée.' }, 405);

  const jeton = Deno.env.get('CALENDLY_TOKEN');
  if (!jeton) return json({ ok: false, erreur: 'Configuration Calendly absente.' }, 500);

  // Calendly limite chaque requête de disponibilité à 7 jours : on interroge deux semaines.
  const libres: string[] = [];
  try {
    for (let semaine = 0; semaine < 2; semaine++) {
      // Calendly refuse une date de début déjà passée au moment de la requête : on part d'une heure.
      const debut = new Date(Date.now() + 3600e3 + semaine * 7 * 86400e3);
      const fin = new Date(debut.getTime() + 7 * 86400e3 - 60e3);
      const url = new URL('https://api.calendly.com/event_type_available_times');
      url.searchParams.set('event_type', TYPE_VISIO_1);
      url.searchParams.set('start_time', debut.toISOString());
      url.searchParams.set('end_time', fin.toISOString());
      const reponse = await fetch(url, { headers: { Authorization: `Bearer ${jeton}` } });
      if (!reponse.ok) {
        console.error('Calendly', reponse.status, await reponse.text());
        throw new Error(`Calendly ${reponse.status}`);
      }
      const donnees = await reponse.json();
      for (const c of donnees.collection ?? []) {
        if (c.status === 'available') libres.push(c.start_time);
      }
    }
  } catch (erreur) {
    console.error('creneaux-visio', String(erreur));
    return json({ ok: false, erreur: 'Créneaux indisponibles pour le moment.' }, 502);
  }
  return json({ ok: true, creneaux: libres });
}));

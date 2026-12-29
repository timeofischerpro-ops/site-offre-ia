// Edge Function « automatisations » (déployée sur le projet Supabase fischer-automate).
// Interrupteurs de la vue admin : lit l'état réel des scénarios Make d'un client, les allume et les éteint.
// Appelée par js/admin.js, uniquement avec une session administrateur. La clé Make reste dans le secret MAKE_API_TOKEN
// (droits : scenarios:read, scenarios:write, hooks:read), jamais dans le dépôt ni dans le navigateur.
//
// Garde-fous : seul un scénario relié au client dans la base peut être touché ; il doit s'appeler « [Nom du client] … »
// ou avoir été relié à la main, contenir l'identifiant du client, et n'être ni un modèle ni un scénario personnel.
// Règles de la base : supabase/interrupteurs-automatisations.sql.
import { createClient } from 'npm:@supabase/supabase-js@2';

const MAKE = 'https://eu1.make.com/api/v2';
const EQUIPE = 4006899;
const INTERDITS = [9199952, 9200166, 9199377];
const NOM_INTERDIT = /^\s*(\[(mod[eè]le|outlook|imap|à supprimer)|prospection|prospect |journal |notification )/i;

const CORS = {
  'Access-Control-Allow-Origin': 'https://fischer-automate.fr',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (corps: unknown, statut = 200) =>
  new Response(JSON.stringify(corps), { status: statut, headers: { ...CORS, 'Content-Type': 'application/json' } });

type Ligne = {
  code: string; bloc: string; libelle: string; detail: string; formulaire: string | null; noms_make: string[];
  scenario: number | null; allumee: boolean; webhook: boolean; autres_lignes: number; autres_allumees: number;
  partage: string | null; erreur: string | null; dernier_passage: string | null;
};
type Scenario = { id: number; name: string; actif: boolean; invalide: boolean; hook: number | null };

// Erreur dont le texte peut être montré tel quel dans la page.
class Dit extends Error {}

async function make(chemin: string, methode = 'GET'): Promise<any> {
  const cle = Deno.env.get('MAKE_API_TOKEN');
  if (!cle) throw new Dit('La clé Make n’est pas encore enregistrée dans Supabase (secret MAKE_API_TOKEN).');
  let r: Response;
  try {
    r = await fetch(MAKE + chemin, { method: methode, headers: { Authorization: 'Token ' + cle.trim() }, signal: AbortSignal.timeout(20_000) });
  } catch {
    throw new Dit('Make ne répond pas. Réessayez dans une minute.');
  }
  if (r.ok) return await r.json().catch(() => ({}));
  const detail = await r.text().catch(() => '');
  console.error('Make', methode, chemin.split('?')[0], r.status, detail.slice(0, 300));
  if (r.status === 401) throw new Dit('Make refuse la clé. Créez-en une nouvelle et remplacez le secret MAKE_API_TOKEN.');
  if (r.status === 403) throw new Dit('La clé Make n’a pas tous les droits : scenarios:read, scenarios:write et hooks:read.');
  if (r.status === 404) throw new Dit('Ce scénario n’existe plus dans Make.');
  if (r.status === 429) throw new Dit('Trop de demandes à Make en une minute. Attendez un peu puis réessayez.');
  throw new Dit('Make a refusé. Ouvrez le scénario dans Make : un module est sans doute à compléter.');
}

const lireScenario = (s: any): Scenario => ({
  id: Number(s.id), name: String(s.name ?? ''), actif: Boolean(s.isActive ?? s.islinked), invalide: Boolean(s.isinvalid), hook: s.hookId ? Number(s.hookId) : null,
});

async function listerScenarios(): Promise<Map<number, Scenario>> {
  const tous = new Map<number, Scenario>();
  for (let page = 0; page < 20; page++) {
    const r = await make(`/scenarios?teamId=${EQUIPE}&pg%5Blimit%5D=100&pg%5Boffset%5D=${page * 100}`);
    const lot = (r.scenarios ?? []) as any[];
    const avant = tous.size;
    lot.forEach((s) => tous.set(Number(s.id), lireScenario(s)));
    if (lot.length < 100 || tous.size === avant) break;
  }
  return tous;
}

const simplifier = (t: string) => t.normalize('NFC').toLowerCase().replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();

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
  const sansSession = { auth: { persistSession: false, autoRefreshToken: false } };
  // L'administrateur est vérifié avec SA session, pas avec la clé secrète.
  const utilisateur = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, ...sansSession,
  });
  const { data: estAdmin, error: errAdmin } = await utilisateur.rpc('est_admin');
  if (errAdmin || estAdmin !== true) return json({ ok: false, erreur: 'Accès refusé.' }, 403);

  let corps: any;
  try { corps = await req.json(); } catch { return json({ ok: false, erreur: 'Requête invalide.' }, 400); }
  const client = String(corps?.client ?? '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(client)) return json({ ok: false, erreur: 'Client inconnu.' }, 400);

  const svc = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, sansSession);
  const base = async (fonction: string, p: Record<string, unknown>) => {
    const { data, error } = await svc.rpc(fonction, p);
    if (error) { console.error(fonction, error.message); throw new Dit('La base n’a pas enregistré le changement. Réessayez.'); }
    return data;
  };
  const lireClient = async () => {
    const d = await base('automatisations_client', { p_client: client });
    if (!d) throw new Dit('Client introuvable.');
    return d as { nom: string; lignes: Ligne[] };
  };

  // Relie les copies nouvellement créées, puis aligne la base sur ce qui tourne vraiment dans Make.
  const etat = async () => {
    const scenarios = await listerScenarios();
    let fiche = await lireClient();
    let change = false;
    const debut = simplifier(`[${fiche.nom}]`) + ' ';
    const siens = [...scenarios.values()].filter((s) => simplifier(s.name).startsWith(debut) && !NOM_INTERDIT.test(s.name) && !INTERDITS.includes(s.id));
    for (const l of fiche.lignes) {
      if (l.scenario && scenarios.has(l.scenario)) continue;
      // Deux copies du même nom : on ne devine pas laquelle est la bonne.
      const trouves = siens.filter((s) => l.noms_make.some((n) => simplifier(s.name) === debut + simplifier(n)));
      if (trouves.length !== 1) continue;
      await base('automatisation_relier', { p_client: client, p_code: l.code, p_scenario: trouves[0].id });
      change = true;
    }
    if (change) fiche = await lireClient();
    change = false;
    for (const l of fiche.lignes) {
      if (!l.scenario) continue;
      const actif = scenarios.get(l.scenario)?.actif ?? false;
      // Éteint dans Make : éteint ici. Allumé à la main dans Make : allumé ici, sauf s'il sert aussi à d'autres lignes.
      if (l.allumee === actif || (actif && (Number(l.autres_lignes) > 0 || !l.webhook))) continue;
      await base('automatisation_regler', { p_client: client, p_code: l.code, p_allumee: actif, p_journal: false });
      change = true;
    }
    if (change) fiche = await lireClient();
    await base('aligner_blocs', { p_client: client });
    return fiche.lignes.map((l) => {
      const s = l.scenario ? scenarios.get(l.scenario) : undefined;
      return {
        code: l.code, bloc: l.bloc, libelle: l.libelle, detail: l.detail, onglet: Boolean(l.formulaire),
        etat: !s ? 'absente' : l.allumee ? 'allumee' : 'eteinte',
        invalide: Boolean(s?.invalide), scenario: s?.id ?? null, partage: l.partage,
        erreur: l.erreur, dernier_passage: l.dernier_passage,
      };
    });
  };

  const regler = async (code: string, allumer: boolean) => {
    const l = (await lireClient()).lignes.find((x) => x.code === code);
    if (!l) throw new Dit('Automatisation inconnue.');
    if (!l.scenario) throw new Dit('Pas encore installée chez ce client.');
    if (INTERDITS.includes(l.scenario)) throw new Dit('Ce scénario ne peut pas être touché d’ici.');

    if (!allumer) {
      // La base d'abord : l'onglet se ferme avant que Make n'arrête d'écouter.
      await base('automatisation_regler', { p_client: client, p_code: code, p_allumee: false });
      if (Number(l.autres_allumees) > 0) return;
      try {
        await make(`/scenarios/${l.scenario}/stop`, 'POST');
      } catch (e) {
        if (lireScenario((await make(`/scenarios/${l.scenario}`)).scenario ?? {}).actif) {
          await base('automatisation_regler', { p_client: client, p_code: code, p_allumee: true });
          throw e;
        }
      }
      return;
    }

    const s = lireScenario((await make(`/scenarios/${l.scenario}`)).scenario ?? {});
    if (!s.id || NOM_INTERDIT.test(s.name)) throw new Dit('Ce scénario est un modèle ou un scénario personnel : il ne s’allume pas d’ici.');
    if (s.invalide) throw new Dit('Ce scénario a un module à compléter dans Make avant de pouvoir être allumé.');
    const plan = JSON.stringify(await make(`/scenarios/${l.scenario}/blueprint`)).toLowerCase();
    if (!plan.includes(client)) throw new Dit('Ce scénario est réglé pour un autre client. Corrigez « Client concerné » dans Make.');
    if (l.formulaire && !l.webhook) {
      const adresse = s.hook ? (await make(`/hooks/${s.hook}`)).hook?.url : null;
      if (!adresse) throw new Dit('L’adresse du webhook est introuvable dans Make.');
      await base('automatisation_relier', { p_client: client, p_code: code, p_scenario: l.scenario, p_webhook: adresse });
    }
    if (!s.actif) {
      try {
        await make(`/scenarios/${l.scenario}/start`, 'POST');
      } catch (e) {
        if (!lireScenario((await make(`/scenarios/${l.scenario}`)).scenario ?? {}).actif) throw e;
      }
    }
    try {
      await base('automatisation_regler', { p_client: client, p_code: code, p_allumee: true });
    } catch (e) {
      if (!s.actif) await make(`/scenarios/${l.scenario}/stop`, 'POST').catch(() => null);
      throw e;
    }
  };

  try {
    if (corps.action === 'lire') return json({ ok: true, lignes: await etat() });
    if (corps.action === 'regler') {
      const codes = Array.isArray(corps.codes) ? [...new Set(corps.codes.map(String))].slice(0, 30) as string[] : [];
      if (!codes.length || typeof corps.allumer !== 'boolean') return json({ ok: false, erreur: 'Requête invalide.' }, 400);
      const erreurs: Record<string, string> = {};
      for (const code of codes) {
        try { await regler(code, corps.allumer); } catch (e) {
          if (!(e instanceof Dit)) throw e;
          erreurs[code] = e.message;
        }
      }
      return json({ ok: true, lignes: await etat(), erreurs });
    }
    return json({ ok: false, erreur: 'Requête invalide.' }, 400);
  } catch (e) {
    if (e instanceof Dit) return json({ ok: false, erreur: e.message });
    console.error(e);
    return json({ ok: false, erreur: 'Erreur inattendue. Réessayez.' }, 500);
  }
}));

#!/usr/bin/env python3
"""Moteur ElevenLabs pour un dialogue : prépare les prompts, puis récupère les prises générées via le
connecteur MCP ElevenLabs, garde la meilleure par réplique (vérification Whisper) et écrit vo/rapport.json
au format d'assembler.py.

La génération elle-même passe par l'outil MCP `creative_generate_speech` (pas d'appel API direct : la clé reste
dans le connecteur de l'utilisateur). Ce script fait tout le reste.

1) Prompts à envoyer, une ligne par réplique (voix, modèle, texte avec balises de jeu) :
    python3 elevenlabs.py prompts dialogue.json [--voix H=<voice_id> --voix C=<voice_id>]

2) Après génération : enregistrer les session_ids par réplique dans sessions.json
   ({"1": ["sid_a", "sid_b"], "2": [...]}), appeler creative_get_flow_run_status (20 sessions max par appel) et
   garder le JSON de chaque résultat dans un fichier (le connecteur l'écrit souvent lui-même dans un fichier quand il
   est trop long). Puis :
    ~/.venv-voix/bin/python elevenlabs.py choisir dialogue.json --sessions sessions.json \
        --statuts statut1.json statut2.json --out vo/ [--fixe 3=<generation_id>] [--whisper small]

   Télécharge chaque prise dans <out>/../prises_el/ (dossier à part : contenu téléchargé), la transcrit, garde la
   plus fidèle au texte (--fixe impose une prise choisie à l'oreille par l'utilisateur), la nettoie (-18 LUFS,
   48 kHz) en <out>/lNN.wav et écrit <out>/rapport.json. Ensuite : assembler.py dialogue.json <out>/ comme d'habitude.

dialogue.json : même format que pour dire.py. Champs propres à ElevenLabs (facultatifs) :
  - racine  "elevenlabs": {"modele": "eleven_v4", "voix": {"H": "<voice_id>", "C": "<voice_id>"}}
  - ligne   "balise": "[whispering]"  (remplace la balise déduite du ton ; "" pour aucune)
Balises déduites du ton : chuchote → [whispering], doux → [softly], desespere → [sighs], calme → [calmly],
crie → [shouting] ; normal et fort → aucune (la voix porte déjà assez).
"""
import argparse, glob, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(__file__))

BALISES = {'chuchote': '[whispering]', 'doux': '[softly]', 'desespere': '[sighs]', 'calme': '[calmly]', 'crie': '[shouting]'}
# Le ton est déjà dans la prise ElevenLabs : gains de montage plus doux que pour Piper/Chatterbox
GAINS = {'chuchote': -5.0, 'doux': -2.0, 'normal': 0.0, 'fort': 2.0, 'crie': 3.0, 'desespere': -1.0, 'calme': 0.0}


def prompt(L):
    b = L.get('balise', BALISES.get(L.get('ton', 'normal'), ''))
    return f'{b} {L["texte"]}'.strip()


def cmd_prompts(a):
    D = json.load(open(a.dialogue)); cfg = D.get('elevenlabs', {})
    voix = dict(cfg.get('voix', {})); voix.update(dict(v.split('=', 1) for v in a.voix))
    modele = cfg.get('modele', 'eleven_v4')
    for i, L in enumerate(D['lignes'], 1):
        print(json.dumps({'ligne': i, 'qui': L['qui'], 'voice_id': voix.get(L['qui'], '?'), 'model_id': modele,
                          'prompt': prompt(L)}, ensure_ascii=False))


def generations(statuts):
    """(session_id, generation_id, url, url_secours, duree) pour chaque prise terminée."""
    out = []
    for f in statuts:
        d = json.load(open(f))
        secours = {g['generation_id']: g.get('fallback_download_url') for g in d.get('generation_links', [])}
        for g in d.get('generations', []):
            if g.get('status') != 'completed':
                print(f'prise {g.get("id")} non terminée ({g.get("status")}) : relancer creative_get_flow_run_status plus tard')
                continue
            m = re.search(r'content_generation/([^/]+)/([^/]+)/', g['content_url'])
            out.append((m.group(1), m.group(2), g['content_url'], secours.get(m.group(2)), g.get('duration_secs')))
    return out


def telecharger(url, secours, dst):
    for u in (url, secours):
        if not u: continue
        r = subprocess.run(['curl', '-s', '-m', '90', '-o', dst, '-w', '%{http_code}', u], capture_output=True, text=True)
        if r.stdout == '200' and os.path.getsize(dst) > 1000: return True
    return False


def cmd_choisir(a):
    import numpy as np
    from dire import Moteurs, similarite, nettoyer
    D = json.load(open(a.dialogue))
    S = json.load(open(a.sessions)); S = S.get('lines', S)
    fixe = dict(f.split('=', 1) for f in a.fixe)
    os.makedirs(a.out, exist_ok=True)
    dl = os.path.join(os.path.dirname(os.path.abspath(a.out)), 'prises_el'); os.makedirs(dl, exist_ok=True)
    for ses, gid, url, sec, _ in generations(a.statuts):
        dst = f'{dl}/{ses}_{gid}.mp3'
        if not os.path.exists(dst) and not telecharger(url, sec, dst):
            print(f'téléchargement impossible : {ses}/{gid} (liens expirés ? relire le statut)')
    M = Moteurs(); gl = D.get('glossaire')
    rap = []
    for i, L in enumerate(D['lignes'], 1):
        fichiers = [f for s in S.get(str(i), []) for f in glob.glob(f'{dl}/{s}_*.mp3')]
        if str(i) in fixe: fichiers = [f for f in fichiers if fixe[str(i)] in f]
        if not fichiers: raise SystemExit(f'Réplique {i} : aucune prise téléchargée (sessions.json ou statuts incomplets)')
        best = None
        for f in fichiers:
            x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ar', '16000', '-ac', '1', '-f', 'f32le', '-'],
                                             capture_output=True, check=True).stdout, np.float32)
            txt = M.transcrire(x, 16000, a.whisper, gl); sc = similarite(L['texte'], txt)
            print(f'{i:2d} {os.path.basename(f)[:41]} {sc:.2f} | {txt[:70]}', flush=True)
            if best is None or sc > best[0]: best = (sc, f, txt)
        wav = os.path.join(a.out, f'l{i:02d}.wav'); nettoyer(best[1], wav)
        ton = L.get('ton', 'normal')
        rap.append({'ligne': i, 'qui': L['qui'], 'fichier': os.path.abspath(wav), 'ton': ton,
                    'gain_db': L.get('gain_db', GAINS.get(ton, 0.0)), 'source': os.path.basename(best[1]),
                    'transcription': best[2], 'similarite': best[0], 'a_reprendre': best[0] < a.seuil})
    json.dump(rap, open(os.path.join(a.out, 'rapport.json'), 'w'), ensure_ascii=False, indent=1)
    rep = [r['ligne'] for r in rap if r['a_reprendre']]
    print(f'{len(rap)} répliques → {a.out}/rapport.json' + (f' ; à vérifier (Whisper medium ou oreille) : {rep}' if rep else ''))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sp = ap.add_subparsers(dest='cmd', required=True)
    p = sp.add_parser('prompts'); p.add_argument('dialogue'); p.add_argument('--voix', action='append', default=[])
    c = sp.add_parser('choisir'); c.add_argument('dialogue'); c.add_argument('--sessions', required=True)
    c.add_argument('--statuts', nargs='+', required=True); c.add_argument('--out', default='vo')
    c.add_argument('--fixe', action='append', default=[], help='N=<generation_id> : prise imposée pour la réplique N')
    c.add_argument('--whisper', default='small'); c.add_argument('--seuil', type=float, default=0.75)
    a = ap.parse_args()
    cmd_prompts(a) if a.cmd == 'prompts' else cmd_choisir(a)


if __name__ == '__main__':
    main()

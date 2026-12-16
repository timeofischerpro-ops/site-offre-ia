#!/usr/bin/env python3
"""Prépare le minutage d'une vidéo à partir du dialogue monté par assembler.py :
- timeline.json pour la scène 3D : {duree, lines:[{i, who, ton, start, end, text, sub, mots:[[mot, debut, fin]]}]}
  (les temps des mots servent à faire apparaître une carte ou un bruitage pile sur le mot prononcé) ;
- env.json : enveloppe de voix par personnage, une valeur 0-1 par image (bouche, rebond, respiration).

Usage : ~/.venv-voix/bin/python minutage.py timeline_brut.json --out prj/ [--fps 30] [--glossaire "devis, relances"]

Le texte de la réplique est donné à Whisper en indice pour caler les mots ; s'il le fait halluciner (« sous-titres
réalisés par… » sur une réplique courte), nouvel essai avec le glossaire, puis sans indice. Si rien n'est fiable,
mots = [] : la scène retombe alors sur une fraction de réplique.
Dans main.js :  const Wt = (i, w, f = .5) => (L[i].mots.find(m => m[0].replace(/^[-']+/, '') === w) || [0, at(i, f)])[1];
"""
import argparse, json, os, re, sys, wave
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from dire import similarite  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('timeline'); ap.add_argument('--out', default='.')
    ap.add_argument('--fps', type=int, default=30); ap.add_argument('--whisper', default='small')
    ap.add_argument('--glossaire', default='')
    a = ap.parse_args()
    from faster_whisper import WhisperModel
    T = json.load(open(a.timeline)); FPS = a.fps
    m = WhisperModel(a.whisper, device='cpu', compute_type='int8')
    n = int(T['duree'] * FPS) + 2
    env = {}; lines = []
    for l in T['lines']:
        with wave.open(l['fichier']) as w:
            sr = w.getframerate(); x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32767
        x16 = np.interp(np.arange(0, len(x), sr / 16000), np.arange(len(x)), x).astype(np.float32)
        best = (-1, [])
        for indice in (l['texte'], a.glossaire or None, None):   # le texte en indice d'abord ; s'il fait halluciner, sans
            segs, _ = m.transcribe(x16, language='fr', word_timestamps=True, initial_prompt=indice)
            mots = [[re.sub(r"[^\wÀ-ÿ'-]", '', wd.word.strip()).lower(), round(l['debut'] + wd.start, 2), round(l['debut'] + wd.end, 2)]
                    for s in segs for wd in s.words]
            sc = similarite(l['texte'], ' '.join(w[0] for w in mots))
            if sc > best[0]: best = (sc, mots)
            if sc >= 0.8: break
        sc, mots = best
        if sc < 0.5:
            print(f'réplique {l["i"]} : mots non fiables ({" ".join(w[0] for w in mots)[:50]}…), ignorés'); mots = []
        e = env.setdefault(l['qui'], np.zeros(n)); hop = sr // FPS
        for k in range(len(x) // hop):
            f = int(round(l['debut'] * FPS)) + k
            if f < n: e[f] = max(e[f], float(np.sqrt(np.mean(x[k * hop:(k + 1) * hop] ** 2))))
        lines.append({'i': l['i'], 'who': l['qui'], 'ton': l.get('ton', 'normal'), 'start': l['debut'], 'end': l['fin'],
                      'text': l['texte'], 'sub': re.sub(r'\s+', ' ', l['texte']).strip(), 'mots': mots})
    out = {}
    for k, e in env.items():
        e = np.convolve(e, [0.25, 0.5, 0.25], mode='same'); ref = np.percentile(e[e > 0], 95) if (e > 0).any() else 1
        out[k] = [round(float(v), 3) for v in np.clip(e / (ref + 1e-9), 0, 1)]
    os.makedirs(a.out, exist_ok=True)
    json.dump({'duree': T['duree'], 'lines': lines}, open(os.path.join(a.out, 'timeline.json'), 'w'), ensure_ascii=False)
    json.dump(out, open(os.path.join(a.out, 'env.json'), 'w'))
    print(f'{a.out}/timeline.json ({len(lines)} répliques, {T["duree"]} s) + env.json ({", ".join(out)})')


if __name__ == '__main__':
    main()

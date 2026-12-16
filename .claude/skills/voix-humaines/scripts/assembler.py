#!/usr/bin/env python3
"""Assemble les répliques de dire.py en une piste de dialogue avec des pauses humaines, et écrit le minutage.

Usage : assembler.py dialogue.json vo/ --out dialogue.wav [--timeline timeline.json] [--fond -58] [--fin 1.5]
Pauses : 0,15-0,3 s entre deux personnages, 0,1-0,2 s quand le même personnage enchaîne, +0,4 s avant une réplique
« chute » (champ "pause_avant" dans dialogue.json pour forcer une valeur). Chevauchement possible : "chevauche": 0.1.
Sortie : dialogue.wav (mono 48 kHz, fond de pièce très bas pour éviter le silence numérique) et timeline.json
([{i, qui, ton, debut, fin, texte, fichier}], durée totale) utilisable pour caler animations, sous-titres et bruitages.
"""
import argparse, json, os, subprocess, wave
import numpy as np


def lire(path):
    with wave.open(path) as w:
        sr = w.getframerate()
        return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767, sr


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('dialogue'); ap.add_argument('vo')
    ap.add_argument('--out', default='dialogue.wav'); ap.add_argument('--timeline', default='timeline.json')
    ap.add_argument('--fond', type=float, default=-58.0, help='niveau du fond de pièce en dBFS (0 = aucun)')
    ap.add_argument('--debut', type=float, default=0.35); ap.add_argument('--fin', type=float, default=1.5)
    a = ap.parse_args()
    D = json.load(open(a.dialogue)); rap = {r['ligne']: r for r in json.load(open(f'{a.vo}/rapport.json'))}
    SR = 48000
    rng = np.random.default_rng(7)
    t = a.debut; clips = []; prev = None; tl = []
    for i, L in enumerate(D['lignes'], 1):
        if i not in rap: raise SystemExit(f'Réplique {i} absente du rapport : relancer dire.py')
        x, sr = lire(rap[i]['fichier'])
        if sr != SR: x = np.interp(np.arange(0, len(x), sr / SR), np.arange(len(x)), x).astype(np.float32)
        if prev is not None:   # un aparté chuchoté ou une réplique qui suit un cri respire un peu plus
            pause = L.get('pause_avant')
            if pause is None:
                pause = rng.uniform(0.15, 0.3) if prev != L['qui'] else rng.uniform(0.1, 0.2)
                if L.get('chute'): pause += 0.4
                if rap[i].get('ton') == 'chuchote': pause += 0.15
            t += pause - float(L.get('chevauche', 0))
        g = 10 ** (float(L.get('gain_db', rap[i].get('gain_db', 0.0))) / 20)   # ton : chuchoté plus bas, crié plus haut
        x = x * g
        if g > 1: x = np.tanh(x * 1.2) / 1.2                                   # limiteur doux : pas de saturation dure
        clips.append((t, x))
        tl.append({'i': i - 1, 'qui': L['qui'], 'ton': rap[i].get('ton', 'normal'), 'debut': round(t, 3), 'fin': round(t + len(x) / SR, 3), 'texte': L['texte'], 'fichier': rap[i]['fichier']})
        t += len(x) / SR; prev = L['qui']
    total = t + a.fin
    out = np.zeros(int(total * SR), dtype=np.float32)
    for t0, x in clips:
        s = int(t0 * SR); out[s:s + len(x)] += x
    if a.fond < 0:   # fond de pièce : bruit rose très bas, légère respiration
        b = np.cumsum(rng.normal(size=len(out))); b -= np.convolve(b, np.ones(2400) / 2400, mode='same')
        b = b / (np.abs(b).max() + 1e-9) * 10 ** (a.fond / 20) * 4
        out += b.astype(np.float32)
    out = np.clip(out, -0.98, 0.98)
    tmp = a.out + '.tmp.wav'
    with wave.open(tmp, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((out * 32767).astype(np.int16).tobytes())
    os.replace(tmp, a.out)
    json.dump({'duree': round(total, 2), 'lines': tl}, open(a.timeline, 'w'), ensure_ascii=False, indent=1)
    print(f'{a.out} : {total:.1f} s, {len(tl)} répliques → {a.timeline}')


if __name__ == '__main__':
    main()

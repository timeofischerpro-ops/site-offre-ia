#!/usr/bin/env python3
"""Transcrit une vidéo ou un son (Whisper), minute chaque phrase et devine qui parle d'après la hauteur.

Usage : ~/.venv-voix/bin/python transcrire.py ref.mp4 [--modele small|medium] [--json sortie.json]
Sortie : tableau début | fin | voix (A/B…) | f0 | texte. Les voix sont regroupées par hauteur médiane
(écart > 3 demi-tons = voix différente) : fiable pour homme/femme ou homme/personnage aigu, pas pour deux hommes proches.
"""
import argparse, json, os, sys
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from profil_voix import charger, yin, SR  # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('fichier'); ap.add_argument('--modele', default='small'); ap.add_argument('--json')
    a = ap.parse_args()
    from faster_whisper import WhisperModel
    x = charger(a.fichier).astype(np.float32)
    m = WhisperModel(a.modele, device='cpu', compute_type='int8')
    segs, _ = m.transcribe(x, language='fr', beam_size=5, word_timestamps=True)
    mots = [w for s in segs for w in (s.words or [])]
    # phrases = mots séparés par une pause > 0,12 s, une ponctuation finale ou 2,6 s de parole
    groupes, cur = [], []
    for w in mots:
        if cur and (w.start - cur[-1].end > 0.12 or cur[-1].word.strip()[-1:] in '.?!' or w.end - cur[0].start > 2.6):
            groupes.append(cur); cur = []
        cur.append(w)
    if cur: groupes.append(cur)
    rows = []
    for g in groupes:
        d, f_ = g[0].start, g[-1].end
        f0, _ = yin(x[int(d * SR):int(f_ * SR)].astype(np.float64))
        f = float(np.nanmedian(f0)) if np.sum(~np.isnan(f0)) > 5 else None
        rows.append({'debut': round(d, 2), 'fin': round(f_, 2), 'f0': round(f, 1) if f else None, 'texte': ''.join(w.word for w in g).strip()})
    # regroupement des voix par hauteur
    centres = []
    for r in rows:
        if not r['f0']: r['voix'] = '?'; continue
        for k, c in enumerate(centres):
            if abs(12 * np.log2(r['f0'] / c)) < 3: r['voix'] = 'ABCDEF'[k]; break
        else:
            centres.append(r['f0']); r['voix'] = 'ABCDEF'[len(centres) - 1]
    print('| début | fin | voix | f0 | texte |\n|---|---|---|---|---|')
    for r in rows: print(f"| {r['debut']} | {r['fin']} | {r['voix']} | {r['f0']} | {r['texte']} |")
    if a.json: json.dump(rows, open(a.json, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()

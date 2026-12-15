#!/usr/bin/env python3
"""Carte d'identité d'une voix : ce qu'une oreille entraînée entend, mesuré.

Usage :
    profil_voix.py fichier.wav|mp4 [--debut 3.2 --fin 9.8] [--json sortie.json]
    profil_voix.py a.wav b.wav c.wav --tableau            # compare plusieurs voix
    profil_voix.py candidat.wav --cible ref.json            # distance à une voix de référence

Mesures (voir references/oreille.md pour les interpréter) :
  f0_hz        hauteur médiane (homme ~85-155, femme ~165-255)
  etendue_st   écart p10→p90 de la mélodie en demi-tons (monotone < 4, vivant 6-10, très expressif > 10)
  variation_st écart-type de la mélodie en demi-tons
  debit_syl_s  syllabes par seconde sur le temps de parole (posé 3,5-4,5 ; normal 4,5-5,5 ; rapide > 6)
  pauses_pct   part de silence entre les mots
  pause_moy_s  durée moyenne d'une pause
  dynamique_db écart-type du niveau syllabe à syllabe (plat < 4, vivant 5-8)
  brillance_hz centroïde spectral (sombre < 1500, clair > 2200)
  souffle      part de bruit dans la voix (0 = très timbrée, > 0,35 = voilée / soufflée)
  micro_var    instabilité fine de la hauteur entre trames voisines (voix de synthèse lisse < 0,12 st)
"""
import argparse, json, subprocess, sys
import numpy as np

SR = 16000


def charger(path, debut=None, fin=None):
    cmd = ['ffmpeg', '-v', 'error']
    if debut is not None: cmd += ['-ss', str(debut)]
    if fin is not None: cmd += ['-to', str(fin)]
    cmd += ['-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    x = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype=np.float32)
    return x.astype(np.float64)


def yin(x, fmin=65, fmax=420, frame=0.04, hop=0.01, seuil=0.2):
    """Hauteur par YIN vectorisé. Renvoie f0 (nan si non voisé) et l'apériodicité (0 = voix pure)."""
    n, h = int(frame * SR), int(hop * SR)
    tmax, tmin = int(SR / fmin), int(SR / fmax)
    if len(x) < n + tmax: return np.array([]), np.array([])
    idx = np.arange(0, len(x) - n - tmax, h)
    f0 = np.full(len(idx), np.nan); ap = np.ones(len(idx))
    for k, i in enumerate(idx):
        w = x[i:i + n + tmax]
        if np.sqrt(np.mean(w[:n] ** 2)) < 1e-3: continue
        # différence au carré via FFT
        a = w[:n]
        cum = np.concatenate([[0], np.cumsum(w ** 2)])
        e0 = cum[n]
        et = cum[np.arange(tmax + 1) + n] - cum[np.arange(tmax + 1)]
        F = np.fft.rfft(w, 2 * len(w)); A = np.fft.rfft(a, 2 * len(w))
        corr = np.fft.irfft(np.conj(A) * F)[:tmax + 1]
        d = e0 + et - 2 * corr
        d[0] = 0
        cmnd = np.ones_like(d)
        cs = np.cumsum(d[1:])
        cmnd[1:] = d[1:] * np.arange(1, tmax + 1) / np.maximum(cs, 1e-12)
        seg = cmnd[tmin:tmax]
        cand = np.where(seg < seuil)[0]
        if len(cand):
            j = cand[0]
            while j + 1 < len(seg) and seg[j + 1] < seg[j]: j += 1
            t = j + tmin
            # interpolation parabolique
            if 1 <= t < tmax:
                y0, y1, y2 = cmnd[t - 1], cmnd[t], cmnd[t + 1]
                den = y0 - 2 * y1 + y2
                t = t + (0.5 * (y0 - y2) / den if abs(den) > 1e-9 else 0)
            f0[k] = SR / t; ap[k] = float(seg[j])
        else:
            ap[k] = float(seg.min())
    return f0, ap


def profil(x):
    hop = int(0.01 * SR)
    # niveau par trame de 20 ms
    fr = int(0.02 * SR)
    nfr = len(x) // hop - 2
    rms = np.array([np.sqrt(np.mean(x[i * hop:i * hop + fr] ** 2)) for i in range(max(0, nfr))])
    db = 20 * np.log10(rms + 1e-9)
    if len(db) == 0: return {}
    plancher = np.percentile(db, 10); haut = np.percentile(db, 95)
    actif = db > max(plancher + 0.35 * (haut - plancher), haut - 32)
    # lisser l'activité (pauses de moins de 120 ms = enchaînement)
    a = actif.copy()
    for i in range(1, len(a) - 12):
        if not a[i] and a[i - 1]:
            j = i
            while j < len(a) and not a[j] and j - i < 12: j += 1
            if j < len(a) and a[j] and j - i < 12: a[i:j] = True
    debut = np.argmax(a); fin = len(a) - np.argmax(a[::-1])
    a_utile = a[debut:fin]
    pauses = []
    run = 0
    for v in a_utile:
        if not v: run += 1
        elif run: pauses.append(run * 0.01); run = 0
    pauses = [p for p in pauses if p >= 0.12]
    parole_s = a_utile.sum() * 0.01
    # syllabes : pics d'énergie dans la bande 300-2500 Hz, espacés d'au moins 90 ms
    X = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(np.pad(x, (0, fr)), fr)[::hop][:nfr] * np.hanning(fr), axis=1))
    freqs = np.fft.rfftfreq(fr, 1 / SR)
    bande = X[:, (freqs > 300) & (freqs < 2500)].sum(1)
    env = np.convolve(bande, np.ones(5) / 5, mode='same')
    pics = []
    for i in range(2, len(env) - 2):
        if a[i] and env[i] == env[i - 2:i + 3].max() and env[i] > 0.25 * np.percentile(env[a], 90):
            if not pics or i - pics[-1] >= 9: pics.append(i)
            elif env[i] > env[pics[-1]]: pics[-1] = i
    syl_db = db[pics] if pics else np.array([0.0])
    cent = (X * freqs).sum(1) / np.maximum(X.sum(1), 1e-9)
    f0, ap = yin(x)
    n = min(len(f0), len(a))
    f0, ap = f0[:n], ap[:n]
    v = ~np.isnan(f0) & a[:n]
    st = 12 * np.log2(f0[v] / np.nanmedian(f0[v])) if v.sum() > 5 else np.array([0.0])
    # micro-variation : écart moyen entre trames voisines voisées, en demi-tons
    fv = f0.copy(); fv[~v] = np.nan
    dd = np.abs(np.diff(12 * np.log2(fv)))
    dd = dd[~np.isnan(dd) & (dd < 1.5)]
    return {
        'duree_s': round(len(x) / SR, 2),
        'parole_s': round(float(parole_s), 2),
        'f0_hz': round(float(np.nanmedian(f0[v])), 1) if v.sum() > 5 else None,
        'etendue_st': round(float(np.percentile(st, 90) - np.percentile(st, 10)), 1),
        'variation_st': round(float(np.std(st)), 2),
        'debit_syl_s': round(len(pics) / max(parole_s, 0.1), 2),
        'pauses_pct': round(100 * (1 - a_utile.mean()), 1),
        'pause_moy_s': round(float(np.mean(pauses)), 2) if pauses else 0.0,
        'dynamique_db': round(float(np.std(syl_db)), 1),
        'brillance_hz': round(float(np.median(cent[a[:len(cent)]])), 0),
        'souffle': round(float(np.median(ap[v])), 3) if v.sum() > 5 else None,
        'micro_var': round(float(np.median(dd)), 3) if len(dd) else None,
    }


# poids et échelles pour la distance entre deux voix (1 unité ≈ une différence nettement audible)
ECHELLE = {'f0_hz': ('log', 1.5), 'etendue_st': ('lin', 2.0), 'debit_syl_s': ('lin', 0.6), 'pauses_pct': ('lin', 8),
           'dynamique_db': ('lin', 1.5), 'brillance_hz': ('log', 2.5), 'souffle': ('lin', 0.08), 'micro_var': ('lin', 0.05)}


def distance(p, cible):
    tot, det = 0.0, {}
    for k, (mode, s) in ECHELLE.items():
        if p.get(k) is None or cible.get(k) is None: continue
        d = 12 * abs(np.log2(p[k] / cible[k])) / s if mode == 'log' else abs(p[k] - cible[k]) / s
        det[k] = round(d, 2); tot += d * d
    return round(float(np.sqrt(tot)), 2), det


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('fichiers', nargs='+')
    ap.add_argument('--debut', type=float); ap.add_argument('--fin', type=float)
    ap.add_argument('--json'); ap.add_argument('--cible', help='profil JSON de la voix à approcher')
    ap.add_argument('--tableau', action='store_true')
    a = ap.parse_args()
    cible = json.load(open(a.cible)) if a.cible else None
    res = []
    for f in a.fichiers:
        p = profil(charger(f, a.debut, a.fin)); p['fichier'] = f
        if cible: p['distance'], p['ecarts'] = distance(p, cible)
        res.append(p)
    if cible: res.sort(key=lambda r: r['distance'])
    if a.tableau or len(res) > 1:
        cols = ['f0_hz', 'etendue_st', 'debit_syl_s', 'pauses_pct', 'dynamique_db', 'brillance_hz', 'souffle', 'micro_var'] + (['distance'] if cible else [])
        print('| fichier | ' + ' | '.join(cols) + ' |'); print('|' + '---|' * (len(cols) + 1))
        for r in res: print(f"| {r['fichier'].split('/')[-1]} | " + ' | '.join(str(r.get(c)) for c in cols) + ' |')
    else:
        print(json.dumps(res[0], ensure_ascii=False, indent=1))
    if a.json: json.dump(res if len(res) > 1 else res[0], open(a.json, 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Analyse « à l'oreille » d'un fichier audio ou vidéo, sans l'écouter.

Usage :
    python3 analyse_audio.py <fichier> [--out DOSSIER] [--frames]

Produit dans DOSSIER (par défaut ./analyse_<nom>) :
    rapport.md       synthèse lisible (à lire en premier)
    rapport.json     mêmes données, exploitables par d'autres scripts
    spectre.png      spectrogramme (voix = stries horizontales, bruitages = traits verticaux)
    onde.png         forme d'onde
    planche.png      planche d'images (vidéo seulement) : lire les sous-titres incrustés
    images/          une image par seconde en pleine résolution (option --frames)

Dépendances : ffmpeg, ffprobe, numpy. Transcription seulement si whisper/faster_whisper est installé.
"""
import argparse, json, os, subprocess, sys, wave
import numpy as np


def run(cmd, **kw):
    return subprocess.run(cmd, check=True, capture_output=True, text=True, **kw)


def probe(path):
    out = run(['ffprobe', '-v', 'error', '-show_entries',
               'format=duration,size:stream=index,codec_type,codec_name,sample_rate,channels,width,height,r_frame_rate',
               '-of', 'json', path]).stdout
    return json.loads(out)


def loudness(path):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True)
    res = {}
    for line in p.stderr.splitlines()[-30:]:
        s = line.strip()
        if s.startswith('I:'):
            res['lufs_integre'] = float(s.split()[1])
        elif s.startswith('LRA:'):
            res['lra'] = float(s.split()[1])
        elif s.startswith('Peak:'):
            res['crete_dbfs'] = float(s.split()[1])
    return res


def read_mono(path, sr):
    tmp = path + f'.{sr}.wav'
    run(['ffmpeg', '-y', '-loglevel', 'error', '-i', path, '-vn', '-ac', '1', '-ar', str(sr), tmp])
    with wave.open(tmp, 'rb') as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32768
    os.remove(tmp)
    return x


def stft_bands(x, sr, win, hop):
    """Énergie (dB) par bande et flux spectral, trame par trame."""
    bands = {'grave': (40, 250), 'medium': (250, 2000), 'aigu': (2000, 8000), 'air': (8000, sr / 2)}
    n = max(1, (len(x) - win) // hop)
    f = np.fft.rfftfreq(win, 1 / sr)
    masks = {k: (f >= lo) & (f < hi) for k, (lo, hi) in bands.items()}
    hann = np.hanning(win)
    out = {k: np.zeros(n) for k in bands}
    flux_hi = np.zeros(n)
    flux_all = np.zeros(n)
    flux_low = np.zeros(n)
    rms = np.zeros(n)
    prev = None
    for i in range(n):
        seg = x[i * hop:i * hop + win]
        rms[i] = np.sqrt(np.mean(seg ** 2))
        S = np.abs(np.fft.rfft(seg * hann))
        P = S ** 2
        for k, m in masks.items():
            out[k][i] = 10 * np.log10(P[m].sum() + 1e-12)
        if prev is not None:
            d = np.maximum(S - prev, 0)
            flux_hi[i] = d[f >= 2000].sum()
            flux_low[i] = d[f < 200].sum()
            flux_all[i] = d.sum()
        prev = S
    rms_db = 20 * np.log10(rms + 1e-9)
    return out, flux_hi, flux_all, flux_low, rms_db


def segments(active, t, min_gap=0.25, min_len=0.15):
    segs, start = [], None
    for i, a in enumerate(active):
        if a and start is None:
            start = t[i]
        if not a and start is not None:
            segs.append([start, t[i]]); start = None
    if start is not None:
        segs.append([start, t[-1]])
    merged = []
    for s in segs:
        if merged and s[0] - merged[-1][1] < min_gap:
            merged[-1][1] = s[1]
        else:
            merged.append(s)
    return [s for s in merged if s[1] - s[0] >= min_len]


def peaks(sig, t, k=2.5, min_gap=0.12):
    thr = sig.mean() + k * sig.std()
    res, last = [], -1e9
    for i in range(1, len(sig) - 1):
        if sig[i] > thr and sig[i] >= sig[i - 1] and sig[i] >= sig[i + 1] and t[i] - last >= min_gap:
            res.append(round(float(t[i]), 2)); last = t[i]
    return res


def tempo(flux, hop_s):
    env = flux - flux.mean()
    if len(env) < 50 or env.std() == 0:
        return None, 0.0
    ac = np.correlate(env, env, mode='full')[len(env) - 1:]
    ac /= ac[0] + 1e-12
    lags = np.arange(len(ac)) * hop_s
    m = (lags >= 60 / 180) & (lags <= 60 / 70)
    if not m.any():
        return None, 0.0
    i = np.argmax(np.where(m, ac, -1))
    conf = float(ac[i] / (np.abs(ac[m]).mean() + 1e-9))
    return round(60 / lags[i], 1), round(conf, 2)


def transcribe(path):
    try:
        import faster_whisper  # noqa
        from faster_whisper import WhisperModel
        model = WhisperModel('small', compute_type='int8')
        segs, info = model.transcribe(path)
        return [{'debut': round(s.start, 2), 'fin': round(s.end, 2), 'texte': s.text.strip()} for s in segs], 'faster_whisper'
    except Exception:
        pass
    try:
        import whisper  # noqa
        model = whisper.load_model('small')
        r = model.transcribe(path)
        return [{'debut': round(s['start'], 2), 'fin': round(s['end'], 2), 'texte': s['text'].strip()} for s in r['segments']], 'whisper'
    except Exception:
        return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('fichier')
    ap.add_argument('--out')
    ap.add_argument('--frames', action='store_true', help='extraire une image par seconde (lecture des sous-titres)')
    ap.add_argument('--no-transcription', action='store_true')
    a = ap.parse_args()

    src = os.path.abspath(a.fichier)
    name = os.path.splitext(os.path.basename(src))[0]
    out = os.path.abspath(a.out or f'analyse_{name}')
    os.makedirs(out, exist_ok=True)

    info = probe(src)
    dur = float(info['format']['duration'])
    streams = info.get('streams', [])
    has_audio = any(s['codec_type'] == 'audio' for s in streams)
    video = next((s for s in streams if s['codec_type'] == 'video'), None)
    if not has_audio:
        sys.exit("Pas de piste audio dans ce fichier.")

    rep = {'fichier': src, 'duree_s': round(dur, 2), 'flux': streams}
    rep['niveau'] = loudness(src)

    # Visuels
    run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vn', '-lavfi',
         'showspectrumpic=s=1600x600:legend=1:scale=log', os.path.join(out, 'spectre.png')])
    run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vn', '-lavfi',
         'showwavespic=s=1600x300:split_channels=0:colors=0xFF7A3D', '-frames:v', '1', os.path.join(out, 'onde.png')])
    if video:
        cols = 10
        rows = max(1, int(np.ceil(dur / cols)))
        run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vf',
             f'fps=1,scale=180:-2,tile={cols}x{rows}', '-frames:v', '1', os.path.join(out, 'planche.png')])
        if a.frames:
            os.makedirs(os.path.join(out, 'images'), exist_ok=True)
            run(['ffmpeg', '-y', '-loglevel', 'error', '-i', src, '-vf', 'fps=1',
                 os.path.join(out, 'images', 's%03d.png')])

    # Analyse du signal
    sr = 22050
    x = read_mono(src, sr)
    win, hop = int(0.05 * sr), int(0.025 * sr)
    bands, flux_hi, flux_all, flux_low, rms_db = stft_bands(x, sr, win, hop)
    t = np.arange(len(rms_db)) * hop / sr
    # enveloppe lissée sur 150 ms, seuil adaptatif entre le plancher et les passages forts
    pw = np.convolve(10 ** (rms_db / 10), np.ones(6) / 6, mode='same')
    sm_db = 10 * np.log10(pw + 1e-12)
    valid = sm_db > -80
    floor = np.percentile(sm_db[valid], 10) if valid.any() else -60
    loud = np.percentile(sm_db[valid], 90) if valid.any() else -10
    active = sm_db > floor + 0.4 * (loud - floor)
    act = segments(active, t)
    pauses = [[round(act[i][1], 2), round(act[i + 1][0], 2)] for i in range(len(act) - 1)]
    actif_s = sum(e - s for s, e in act)

    # Fond musical : les graves restent-ils présents pendant les pauses ?
    in_pause = np.zeros(len(t), bool)
    for s, e in pauses:
        in_pause |= (t >= s) & (t < e)
    grave_actif = float(np.median(bands['grave'][active])) if active.any() else None
    grave_pause = float(np.median(bands['grave'][in_pause])) if in_pause.any() else None
    if grave_actif is None or grave_pause is None:
        fond = 'indéterminé (pas assez de pauses)'
    else:
        ecart = grave_actif - grave_pause
        if ecart < 8:
            fond = f'probable : un fond continu reste présent dans les pauses (écart grave {ecart:.0f} dB)'
        elif ecart < 16:
            fond = f'possible mais discret : fond faible sous la voix (écart grave {ecart:.0f} dB)'
        else:
            fond = f'peu probable ou très bas : les graves tombent dans les pauses (écart {ecart:.0f} dB)'

    # Transitoires (bruitages candidats) : pics de flux dans les aigus
    trans = peaks(flux_hi, t)
    bpm, conf = tempo(flux_low, hop / sr)
    if conf < 2:
        bpm2, conf2 = tempo(flux_all, hop / sr)
        if conf2 > conf:
            bpm, conf = bpm2, conf2

    # Voix : la parole module l'énergie des médiums à 3–8 Hz de façon diffuse ;
    # une musique rythmée module aussi, mais avec un pic net (périodique).
    env = 10 ** (bands['medium'] / 20)
    env = env - env.mean()
    spec = np.abs(np.fft.rfft(env))
    fm = np.fft.rfftfreq(len(env), hop / sr)
    m38 = (fm >= 3) & (fm <= 8)
    syl = spec[m38].sum() / (spec[(fm > 0.5) & (fm < 20)].sum() + 1e-9)
    pic = spec[m38].max() / (spec[m38].mean() + 1e-9)
    if syl > 0.3 and pic < 7:
        voix = 'probable (modulation syllabique diffuse)'
    elif pic >= 7:
        voix = 'non détectée : modulation périodique (musique rythmée)'
    else:
        voix = 'incertaine'
    rep['activite'] = {'passages': [[round(s, 2), round(e, 2)] for s, e in act], 'pauses': pauses,
                       'taux_actif': round(actif_s / dur, 2), 'nb_passages': len(act),
                       'duree_moy_passage_s': round(actif_s / max(1, len(act)), 2)}
    rep['voix'] = {'presence': voix, 'indice_syllabique': round(float(syl), 2), 'pic_periodique': round(float(pic), 2)}
    rep['fond_musical'] = {'verdict': fond, 'grave_actif_db': grave_actif, 'grave_pause_db': grave_pause}
    rep['transitoires_s'] = trans
    rep['tempo'] = {'bpm_indicatif': bpm, 'confiance': conf}

    trans_txt = None
    if not a.no_transcription:
        trans_txt, moteur = transcribe(src)
        rep['transcription'] = {'moteur': moteur, 'segments': trans_txt}

    with open(os.path.join(out, 'rapport.json'), 'w') as fh:
        json.dump(rep, fh, ensure_ascii=False, indent=2)

    niv = rep['niveau']
    L = []
    L.append(f'# Analyse audio — {os.path.basename(src)}\n')
    L.append(f'- Durée : {dur:.2f} s' + (f" · vidéo {video['width']}×{video['height']}" if video else ''))
    L.append(f"- Niveau : {niv.get('lufs_integre')} LUFS intégré · LRA {niv.get('lra')} LU · crête {niv.get('crete_dbfs')} dBFS")
    L.append(f'- Voix : {voix}')
    L.append(f"- Activité : {len(act)} passages, {rep['activite']['taux_actif']*100:.0f} % du temps, "
             f"passage moyen {rep['activite']['duree_moy_passage_s']} s")
    L.append(f'- Fond musical : {fond}')
    L.append(f'- Tempo indicatif : {bpm} BPM (confiance {conf}, fiable seulement au-dessus de ~2)')
    L.append(f'- Transitoires (bruitages ou consonnes fortes) : {len(trans)} → {", ".join(map(str, trans[:40]))}')
    L.append('\n## Passages actifs (s)\n')
    L.append(', '.join(f'{s:.2f}–{e:.2f}' for s, e in act))
    L.append('\n## Pauses (s)\n')
    L.append(', '.join(f'{s:.2f}–{e:.2f}' for s, e in pauses) or 'aucune')
    L.append('\n## Transcription\n')
    if trans_txt:
        L += [f"- {s['debut']:.2f}–{s['fin']:.2f} : {s['texte']}" for s in trans_txt]
    else:
        L.append('Aucun moteur de transcription disponible. Lire les sous-titres sur planche.png'
                 + (' et images/' if a.frames else ' (relancer avec --frames pour les images pleine taille)') + '.')
    L.append('\n## Fichiers\n')
    L.append('- spectre.png · onde.png' + (' · planche.png' if video else '') + (' · images/' if a.frames and video else ''))
    with open(os.path.join(out, 'rapport.md'), 'w') as fh:
        fh.write('\n'.join(L) + '\n')
    print(os.path.join(out, 'rapport.md'))


if __name__ == '__main__':
    main()

#!/usr/bin/env python3
"""Voix-off neuronale (Kokoro) calée sur un minutage.

Usage :
    python3 tts.py repliques.json --out vo/ [--voix femme-douce] [--style douce] [--total 46] [--pitch 0] [--lufs -16]
    python3 tts.py --liste-voix

repliques.json : liste de répliques
    [{"start": 0.35, "max": 3.6, "text": "Devis, relances…"}, ...]
  - start : début dans la vidéo (s). Absent = enchaîné après la précédente + 0,4 s.
  - max   : durée maximale (s). La vitesse s'ajuste pour tenir ; sinon avertissement.
  Un .txt (une réplique par ligne, sans minutage) est aussi accepté.

Sorties dans --out :
    ligne_01.wav …        chaque réplique traitée (44,1 kHz)
    voix_complete.wav     toutes les répliques posées à leur minutage
    rapport.json          vitesse, durée, dépassements

--voix : un préréglage (voir PRESETS), un nom Kokoro (ff_siwis, am_onyx…) ou un mélange « ff_siwis:0.5,am_onyx:0.5 ».
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile

KOKORO_DIR = os.environ.get('KOKORO_DIR', os.path.expanduser('~/.cache/kokoro'))

PRESETS = {
    # nom : (voix ou mélange, langue)
    'femme-douce': ('ff_siwis', 'fr-fr'),
    'homme-pose': ('ff_siwis:0.45,am_onyx:0.55', 'fr-fr'),
    'neutre': ('ff_siwis:0.6,am_michael:0.4', 'fr-fr'),
    'en-femme': ('af_heart', 'en-us'),
    'en-homme': ('am_michael', 'en-us'),
}

STYLES = {
    # vitesses essayées dans l'ordre + chaîne de traitement ffmpeg
    'douce': ([0.92, 0.97, 1.02, 1.08, 1.14],
              'highpass=f=80,lowpass=f=12000,deesser=i=0.4,'
              'acompressor=threshold=0.1:ratio=2.5:attack=10:release=200:makeup=2,'
              'aecho=0.8:0.6:35:0.08'),
    'neutre': ([1.0, 1.05, 1.1, 1.16],
               'highpass=f=80,deesser=i=0.4,acompressor=threshold=0.1:ratio=3:attack=8:release=150:makeup=2'),
    'energique': ([1.08, 1.14, 1.2, 1.26],
                  'highpass=f=90,equalizer=f=3000:t=q:w=1:g=3,deesser=i=0.5,'
                  'acompressor=threshold=0.08:ratio=4:attack=5:release=100:makeup=3'),
}


def sh(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True)


def dur(path):
    return float(sh(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).stdout.strip())


def lufs(path):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128', '-f', 'null', '-'],
                       capture_output=True, text=True)
    for line in reversed(p.stderr.splitlines()):
        if line.strip().startswith('I:'):
            return float(line.split()[1])
    return None


def load_lines(path):
    if path.endswith('.txt'):
        return [{'text': l.strip()} for l in open(path, encoding='utf-8') if l.strip()]
    data = json.load(open(path, encoding='utf-8'))
    return data['lines'] if isinstance(data, dict) else data


def kokoro_engine():
    try:
        from kokoro_onnx import Kokoro
        import soundfile  # noqa
    except Exception:
        return None
    m, v = os.path.join(KOKORO_DIR, 'kokoro-v1.0.onnx'), os.path.join(KOKORO_DIR, 'voices-v1.0.bin')
    if not (os.path.exists(m) and os.path.exists(v)):
        return None
    return Kokoro(m, v)


def resolve_voice(k, spec):
    if ':' not in spec:
        return spec
    style = None
    for part in spec.split(','):
        name, w = part.split(':')
        vec = float(w) * k.get_voice_style(name.strip())
        style = vec if style is None else style + vec
    return style


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('script', nargs='?')
    ap.add_argument('--out', default='vo')
    ap.add_argument('--voix', default='femme-douce')
    ap.add_argument('--langue')
    ap.add_argument('--style', default='douce', choices=STYLES)
    ap.add_argument('--pitch', type=float, default=0.0, help='décalage en demi-tons (ex. -1)')
    ap.add_argument('--total', type=float, help='durée de la piste complète (s)')
    ap.add_argument('--lufs', type=float, default=-16.0, help='niveau cible de la piste voix seule')
    ap.add_argument('--liste-voix', action='store_true')
    a = ap.parse_args()

    k = kokoro_engine()
    if a.liste_voix:
        print('Préréglages :', ', '.join(f'{n} ({v})' for n, (v, _) in PRESETS.items()))
        print('Voix Kokoro :', ', '.join(sorted(k.get_voices())) if k else 'Kokoro non installé (lancer setup_kokoro.sh)')
        return
    if not a.script:
        ap.error('fichier de répliques manquant')

    voice_spec, lang = PRESETS.get(a.voix, (a.voix, a.langue or 'fr-fr'))
    lang = a.langue or lang
    speeds, chain = STYLES[a.style]
    if a.pitch:
        chain = f'rubberband=pitch={2 ** (a.pitch / 12):.4f},' + chain

    os.makedirs(a.out, exist_ok=True)
    tmp = tempfile.mkdtemp()
    lines = load_lines(a.script)
    engine = 'kokoro' if k else 'espeak-ng'
    if not k:
        print('ATTENTION : Kokoro indisponible, repli sur espeak-ng (voix robotique). Lancer setup_kokoro.sh.', file=sys.stderr)
        if not shutil.which('espeak-ng'):
            sys.exit('Ni Kokoro ni espeak-ng disponibles.')
    voice = resolve_voice(k, voice_spec) if k else None

    report, cursor = [], 0.0
    for i, ln in enumerate(lines, 1):
        text = ln['text']
        start = float(ln['start']) if 'start' in ln else cursor
        mx = float(ln['max']) if 'max' in ln else None
        raw = os.path.join(tmp, f'raw_{i:02d}.wav')
        chosen = None
        for sp in speeds:
            if k:
                import soundfile as sf
                samples, sr = k.create(text, voice=voice, speed=sp, lang=lang)
                sf.write(raw, samples, sr)
            else:
                sh(['espeak-ng', '-v', 'fr-fr' if lang.startswith('fr') else 'en-us',
                    '-s', str(int(165 * sp)), '-p', '42', '-w', raw, text])
            d = dur(raw)
            # le traitement ajoute ~0,1 s (écho, silence de fin)
            chosen = (sp, d)
            if mx is None or d + 0.12 <= mx:
                break
        out = os.path.join(a.out, f'ligne_{i:02d}.wav')
        sh(['ffmpeg', '-y', '-loglevel', 'error', '-i', raw, '-af', chain + ',apad=pad_dur=0.08',
            '-ar', '44100', '-ac', '1', out])
        d = dur(out)
        over = mx is not None and d > mx
        report.append({'ligne': i, 'start': round(start, 2), 'max': mx, 'vitesse': chosen[0],
                       'duree': round(d, 2), 'depasse': over, 'texte': text})
        flag = '  ⚠ DÉPASSE : raccourcir le texte' if over else ''
        print(f'{i:02d} début {start:6.2f}s  durée {d:4.2f}s / max {mx}  vitesse {chosen[0]}{flag}')
        cursor = start + d + 0.4

    total = a.total or (max(r['start'] + r['duree'] for r in report) + 0.5)
    # Piste complète : chaque réplique posée à son minutage
    cmd, fg = ['ffmpeg', '-y', '-loglevel', 'error'], []
    for idx, r in enumerate(report):
        cmd += ['-i', os.path.join(a.out, f"ligne_{r['ligne']:02d}.wav")]
        fg.append(f"[{idx}:a]adelay={int(r['start'] * 1000)}:all=1[a{idx}]")
    fg.append(''.join(f'[a{i}]' for i in range(len(report))) +
              f'amix=inputs={len(report)}:normalize=0:duration=longest,apad,atrim=0:{total}[v]')
    full = os.path.join(a.out, 'voix_complete.wav')
    sh(cmd + ['-filter_complex', ';'.join(fg), '-map', '[v]', '-ar', '44100', '-ac', '1', full])

    # Gain commun pour amener la voix seule au niveau cible (répliques et piste complète)
    cur = lufs(full)
    if cur is not None:
        gain = a.lufs - cur
        for f in [full] + [os.path.join(a.out, f"ligne_{r['ligne']:02d}.wav") for r in report]:
            g = f + '.g.wav'
            sh(['ffmpeg', '-y', '-loglevel', 'error', '-i', f, '-af', f'volume={gain:.2f}dB,alimiter=limit=0.95', g])
            os.replace(g, f)
    json.dump({'moteur': engine, 'voix': a.voix, 'style': a.style, 'pitch': a.pitch, 'total': total,
               'lufs_voix': lufs(full), 'repliques': report},
              open(os.path.join(a.out, 'rapport.json'), 'w'), ensure_ascii=False, indent=2)
    shutil.rmtree(tmp, ignore_errors=True)
    print(f'Piste complète : {full} ({total:.2f} s, moteur {engine})')
    if any(r['depasse'] for r in report):
        sys.exit(2)


if __name__ == '__main__':
    main()

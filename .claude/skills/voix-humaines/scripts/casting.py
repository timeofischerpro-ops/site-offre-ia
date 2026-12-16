#!/usr/bin/env python3
"""Casting de voix : fait lire la même réplique à beaucoup de voix, les mesure, les classe
et prépare une audition à écouter par un humain (le dernier mot revient à l'oreille).

Usage :
    casting.py --texte "Bah ouais… j'en vois pas le bout." --voix piper:mls:* --voix piper:tom \
               --voix kokoro:ff_siwis --genre homme --top 8 --out casting_homme
    casting.py ... --cible ref_profil.json        # classe par ressemblance à une voix de référence

Moteurs :
  piper:<nom>[:<locuteur>|:*]   modèles dans ~/.cache/piper (fr_FR-<nom>-*.onnx) ; * = tous les locuteurs
  kokoro:<voix>                 voix Kokoro (ff_siwis, mélange « ff_siwis:0.5,am_onyx:0.5 »)
Sorties : <out>/<id>.wav, casting.json, casting.md (classement), audition.wav (top N enchaînés, bip entre chaque).
"""
import argparse, glob, json, os, subprocess, sys, wave
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from profil_voix import profil, charger, distance  # noqa: E402

PIPER_DIR = os.environ.get('PIPER_DIR', os.path.expanduser('~/.cache/piper'))
KOKORO_DIR = os.environ.get('KOKORO_DIR', os.path.expanduser('~/.cache/kokoro'))


def piper_voices(spec):
    _, nom, *rest = spec.split(':')
    model = sorted(glob.glob(f'{PIPER_DIR}/*-{nom}-*.onnx'))
    if not model: sys.exit(f'Modèle Piper introuvable : {nom} (voir setup_voix.sh)')
    model = model[-1]
    cfg = json.load(open(model + '.json'))
    ids = cfg.get('speaker_id_map') or {}
    if rest and rest[0] == '*': spk = list(ids.items()) or [('0', 0)]
    elif rest: spk = [(rest[0], ids.get(rest[0], int(rest[0]) if rest[0].isdigit() else 0))]
    else: spk = [(list(ids)[0], 0)] if ids else [(nom, None)]
    return model, [(f'piper-{nom}-{n}', sid) for n, sid in spk]


def synth_piper(model, items, texte, out, ls=1.0, ns=0.667, nw=0.8):
    from piper import PiperVoice, SynthesisConfig
    v = PiperVoice.load(model)
    res = []
    for ident, sid in items:
        f = f'{out}/{ident}.wav'
        with wave.open(f, 'wb') as w:
            v.synthesize_wav(texte, w, syn_config=SynthesisConfig(speaker_id=sid, length_scale=ls, noise_scale=ns, noise_w_scale=nw))
        res.append((ident, f))
    return res


def synth_kokoro(voix, texte, out):
    from kokoro_onnx import Kokoro
    import soundfile as sf
    k = Kokoro(f'{KOKORO_DIR}/kokoro-v1.0.onnx', f'{KOKORO_DIR}/voices-v1.0.bin')
    if ':' in voix and ',' in voix or voix.count(':') == 1 and voix.split(':')[1].replace('.', '').isdigit():
        style = sum(float(p.split(':')[1]) * k.get_voice_style(p.split(':')[0]) for p in voix.split(','))
    else: style = voix
    a, sr = k.create(texte, voice=style, speed=1.0, lang='fr-fr')
    ident = 'kokoro-' + voix.replace(':', '').replace(',', '+').replace('.', '')
    f = f'{out}/{ident}.wav'; sf.write(f, a, sr)
    return [(ident, f)]


# une voix « humaine » : mélodie vivante, micro-instabilité, nuances de niveau
NATUREL = {'etendue_st': (6.5, 11), 'micro_var': (0.15, 0.35), 'dynamique_db': (4.5, 8), 'variation_st': (2.2, 4.5)}


def score_naturel(p):
    s = 0.0
    for k, (lo, hi) in NATUREL.items():
        v = p.get(k)
        if v is None: s += 1; continue
        s += max(0, lo - v) / (hi - lo) + max(0, v - hi) / (hi - lo)
    return round(s, 2)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--texte', required=True)
    ap.add_argument('--voix', action='append', required=True)
    ap.add_argument('--genre', choices=['homme', 'femme'])
    ap.add_argument('--cible')
    ap.add_argument('--top', type=int, default=8)
    ap.add_argument('--out', default='casting')
    ap.add_argument('--noise', type=float, default=0.667, help='Piper : variation du timbre (0,5-0,9)')
    ap.add_argument('--noise-w', type=float, default=0.8, help='Piper : variation du rythme (0,6-1,2)')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    fichiers = []
    for spec in a.voix:
        if spec.startswith('piper:'):
            model, items = piper_voices(spec)
            fichiers += synth_piper(model, items, a.texte, a.out, ns=a.noise, nw=a.noise_w)
        elif spec.startswith('kokoro:'):
            fichiers += synth_kokoro(spec.split(':', 1)[1], a.texte, a.out)
        elif os.path.exists(spec):
            fichiers.append((os.path.splitext(os.path.basename(spec))[0], spec))
        else: sys.exit(f'Voix inconnue : {spec}')
    cible = json.load(open(a.cible)) if a.cible else None
    rows = []
    for ident, f in fichiers:
        p = profil(charger(f)); p['id'] = ident; p['fichier'] = f
        if not p.get('f0_hz'): continue
        p['genre'] = 'homme' if p['f0_hz'] < 160 else 'femme'
        p['naturel'] = score_naturel(p)
        if cible: p['distance'], _ = distance(p, cible)
        rows.append(p)
    if a.genre: rows = [r for r in rows if r['genre'] == a.genre]
    rows.sort(key=lambda r: (r['distance'] + 0.5 * r['naturel']) if cible else r['naturel'])
    json.dump(rows, open(f'{a.out}/casting.json', 'w'), ensure_ascii=False, indent=1)
    cols = ['id', 'f0_hz', 'etendue_st', 'debit_syl_s', 'dynamique_db', 'micro_var', 'souffle', 'naturel'] + (['distance'] if cible else [])
    with open(f'{a.out}/casting.md', 'w') as md:
        md.write(f'# Casting — « {a.texte} »\n\nClassement (meilleur en haut). `naturel` : 0 = dans la zone d\'une voix humaine vivante.\n\n')
        md.write('| # | ' + ' | '.join(cols) + ' |\n|' + '---|' * (len(cols) + 1) + '\n')
        for i, r in enumerate(rows): md.write(f'| {i + 1} | ' + ' | '.join(str(r.get(c)) for c in cols) + ' |\n')
    # audition : top N enchaînés avec un bip
    top = rows[:a.top]
    if top:
        bip = f'{a.out}/_bip.wav'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=880:d=0.12,volume=0.15,apad=pad_dur=0.45', '-ar', '24000', '-ac', '1', bip], check=True)
        args, flt = [], ''
        for i, r in enumerate(top):
            args += ['-i', bip, '-i', r['fichier']]
            flt += f'[{2 * i}:a]aresample=24000,aformat=channel_layouts=mono[b{i}];[{2 * i + 1}:a]aresample=24000,aformat=channel_layouts=mono,loudnorm=I=-18[v{i}];'
        flt += ''.join(f'[b{i}][v{i}]' for i in range(len(top))) + f'concat=n={2 * len(top)}:v=0:a=1[o]'
        subprocess.run(['ffmpeg', '-v', 'error', '-y', *args, '-filter_complex', flt, '-map', '[o]', f'{a.out}/audition.wav'], check=True)
        os.remove(bip)
    print(open(f'{a.out}/casting.md').read().split('\n\n', 2)[-1][:3000])
    print(f'Audition : {a.out}/audition.wav (ordre = classement)')


if __name__ == '__main__':
    main()

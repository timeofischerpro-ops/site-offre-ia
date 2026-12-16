#!/usr/bin/env python3
"""Bruitages, musique de fond et mixage final — 100 % synthétisés, libres de droits.

Sous-commandes :
  gen     [--out sfx/] [--liste]                  bibliothèque de bruitages (WAV 44,1 kHz)
  musique --style lofi|ambient|pulse|piano --duree 46 [--bpm 85] [--tonalite A] [--majeur] --out music.wav
  mix     plan.json --out mix.wav                 mixage voix + musique (ducking) + bruitages, niveau LUFS cible
  niveau  fichier                                  LUFS intégré, LRA, crête

Plan de mixage (plan.json) :
{
  "duree": 46,
  "lufs": -14,                 // -14 réseaux sociaux ; -10 « punchy » (compression master auto)
  "voix":    [{"fichier": "vo/voix_complete.wav", "debut": 0, "vol": 1.0}],
  "musique": {"fichier": "music.wav", "vol": 0.35, "ducking": true, "fondu_fin": 2},
  "sfx":     [{"fichier": "sfx/ding.wav", "debut": 13.7, "vol": 0.6}]
}
"""
import argparse, json, os, subprocess, sys, tempfile, wave
import numpy as np

SR = 44100

# nom : (source ffmpeg lavfi, filtres, description). Les virgules des expressions sont échappées automatiquement.
LIB = {
    'pop':        ('aevalsrc=0.6*sin(2*PI*(260*t+350*t*t))*exp(-14*t)', 0.3, None, 'apparition d’un élément'),
    'bulle':      ('aevalsrc=0.4*sin(2*PI*(400*t+1200*t*t))*exp(-18*t)', 0.25, None, 'petite apparition douce'),
    'ding':       ('aevalsrc=0.35*sin(2*PI*1046.5*t)*exp(-5*t)+0.18*sin(2*PI*1568*t)*exp(-7*t)', 1.1, None, 'validation, tâche faite'),
    'tick':       ('aevalsrc=0.5*sin(2*PI*1800*t)*exp(-90*t)', 0.12, None, 'case cochée, pastille'),
    'clic':       ('aevalsrc=0.5*sin(2*PI*900*t)*exp(-60*t)+0.5*(random(0)-0.5)*exp(-120*t)', 0.1, None, 'bouton pressé'),
    'notification': ('aevalsrc=0.3*sin(2*PI*880*t)*exp(-9*t)+0.3*gt(t,0.11)*sin(2*PI*1318.5*t)*exp(-9*(t-0.11))', 0.9, None, 'message reçu'),
    'succes':     ('aevalsrc=0.22*(sin(2*PI*1046.5*t)*exp(-7*t)+gt(t,0.08)*sin(2*PI*1318.5*t)*exp(-7*(t-0.08))+gt(t,0.16)*sin(2*PI*1568*t)*exp(-6*(t-0.16)))', 1.0, None, 'réussite, résultat positif'),
    'erreur':     ('aevalsrc=0.3*(sin(2*PI*330*t)+0.3*sin(2*PI*990*t))*exp(-6*t)+0.3*gt(t,0.14)*(sin(2*PI*262*t)+0.3*sin(2*PI*786*t))*exp(-6*(t-0.14))', 0.8, None, 'problème, avant/après'),
    'alerte':     ('aevalsrc=0.35*sin(2*PI*392*t)*exp(-6*t)+0.2*sin(2*PI*523*t)*exp(-8*t)', 0.9, None, 'alerte, indicateur'),
    'carillon':   ('aevalsrc=0.3*sin(2*PI*523.25*t)*exp(-3*t)+0.25*sin(2*PI*659.25*t)*exp(-3.5*t)+0.2*sin(2*PI*783.99*t)*exp(-4*t)', 2.2, None, 'titre final, conclusion'),
    'impact':     ('aevalsrc=0.9*sin(2*PI*(70*t-12*t*t))*exp(-5*t)+0.4*(random(0)-0.5)*exp(-25*t)', 1.2, None, 'révélation, gros titre'),
    'montee':     ('aevalsrc=0.25*sin(2*PI*(200*t+250*t*t))*(t/1.6)+0.15*(random(0)-0.5)*(t/1.6)*(t/1.6)', 1.6, None, 'tension avant révélation'),
    'clavier':    ('aevalsrc=0.7*(random(0)-0.5)*exp(-300*(t-floor(t*11)/11))*(0.6+0.4*sin(7*t))', 1.2, None, 'saisie, IA qui écrit'),
    'whoosh':     ('anoisesrc=d=0.7:c=pink:a=0.3', None, 'afade=t=in:d=0.35,afade=t=out:st=0.35:d=0.35,lowpass=f=1400', 'transition, carte qui glisse'),
    'swoosh':     ('anoisesrc=d=0.4:c=white:a=0.25', None, 'highpass=f=2000,afade=t=in:d=0.15,afade=t=out:st=0.15:d=0.25', 'transition rapide, aigu'),
    'glitch':     ('aevalsrc=0.4*(random(0)-0.5)*gt(sin(2*PI*23*t),0.3)*exp(-3*t)+0.2*sin(2*PI*120*t)*gt(sin(2*PI*17*t),0)', 0.5, None, 'bug, effet tech'),
}


def sh(cmd):
    return subprocess.run(cmd, check=True, capture_output=True, text=True)


def esc(src):
    """Échappe les virgules de l'expression aevalsrc (sinon ffmpeg les lit comme séparateurs de filtres)."""
    if src.startswith('aevalsrc='):
        return 'aevalsrc=' + src[len('aevalsrc='):].replace(',', '\\,')
    return src


def cmd_gen(a):
    if a.liste:
        for k, (_, _, _, desc) in LIB.items():
            print(f'{k:13s} {desc}')
        return
    os.makedirs(a.out, exist_ok=True)
    for name, (src, d, af, _) in LIB.items():
        s = esc(src) + (f':s={SR}:d={d}' if d else '')
        cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', s]
        if af:
            cmd += ['-af', af]
        sh(cmd + ['-ar', str(SR), '-ac', '1', os.path.join(a.out, f'{name}.wav')])
    print(f'{len(LIB)} bruitages dans {a.out}/ : {", ".join(LIB)}')


# ---------------- musique ----------------
KEYS = {'C': 3, 'C#': 4, 'D': 5, 'D#': 6, 'E': 7, 'F': 8, 'F#': 9, 'G': 10, 'G#': 11, 'A': 0, 'A#': 1, 'B': 2}
PROG_MIN = [(0, 'm'), (8, 'M'), (3, 'M'), (10, 'M')]   # i – VI – III – VII
PROG_MAJ = [(0, 'M'), (7, 'M'), (9, 'm'), (5, 'M')]    # I – V – vi – IV


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):  # boucle simple ; ~1 s pour 46 s de son
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def cmd_musique(a):
    style = a.style
    bpm = a.bpm or {'lofi': 85, 'ambient': 70, 'pulse': 110, 'piano': 80}[style]
    n = int(a.duree * SR)
    L = np.zeros(n); R = np.zeros(n)
    rng = np.random.default_rng(a.seed)
    beat = 60 / bpm; bar = 4 * beat
    base = 110 * 2 ** (KEYS[a.tonalite] / 12)          # fondamentale autour de La2
    prog = PROG_MAJ if a.majeur else PROG_MIN

    def put(buf, t0, sig):
        i = int(t0 * SR)
        if i >= n:
            return
        j = min(n, i + len(sig))
        buf[i:j] += sig[:j - i]

    def tone(f, d, att, rel, harm=(1, .3, .1), det=0.0):
        t = np.arange(int(d * SR)) / SR
        s = sum(h * np.sin(2 * np.pi * f * (k + 1) * (1 + det) * t) for k, h in enumerate(harm))
        env = np.minimum(1, t / max(att, 1e-3)) * np.minimum(1, np.maximum(0, (d - t) / max(rel, 1e-3)))
        return s * env

    nbars = int(np.ceil(a.duree / bar))
    for b in range(nbars):
        r, q = prog[b % 4]
        root = base * 2 ** (r / 12)
        notes = [0, 3 if q == 'm' else 4, 7, 12]
        t0 = b * bar
        # nappe d'accord (deux oscillateurs légèrement désaccordés, un par canal)
        att = {'ambient': 1.2, 'piano': 0.3}.get(style, 0.4)
        amp = {'ambient': 0.09, 'piano': 0.04, 'pulse': 0.06}.get(style, 0.07)
        for st in notes:
            f = root * 2 ** (st / 12)
            put(L, t0, amp * tone(f, bar + 0.3, att, 0.8, det=-0.003))
            put(R, t0 + 0.01, amp * tone(f, bar + 0.3, att, 0.8, det=0.003))
        # basse
        bass_step = {'lofi': 2 * beat, 'ambient': bar, 'pulse': beat / 2, 'piano': 2 * beat}[style]
        k = 0.0
        while k < bar - 1e-6:
            s = 0.16 * tone(root / 2, bass_step * 0.9, 0.01, 0.1, harm=(1, .15))
            put(L, t0 + k, s); put(R, t0 + k, s); k += bass_step
        # arpège façon piano
        if style == 'piano':
            for i in range(8):
                st = notes[[0, 1, 2, 3, 2, 1, 2, 3][i]] + 12
                t = np.arange(int(1.2 * SR)) / SR
                pl = 0.12 * np.sin(2 * np.pi * root * 2 ** (st / 12) * t) * np.exp(-4 * t)
                put(L, t0 + i * beat / 2, pl); put(R, t0 + i * beat / 2 + 0.006, pl)
        # batterie
        if style in ('lofi', 'pulse'):
            kt = np.arange(int(0.35 * SR)) / SR
            kick = 0.55 * np.sin(2 * np.pi * (45 * kt + (75 / 8) * (1 - np.exp(-8 * kt)))) * np.exp(-8 * kt)
            hits = [0, 2] if style == 'lofi' else [0, 1, 2, 3]
            for h in hits:
                put(L, t0 + h * beat, kick); put(R, t0 + h * beat, kick)
            if style == 'lofi':
                st_ = np.arange(int(0.2 * SR)) / SR
                snare = 0.12 * (rng.standard_normal(len(st_)) * np.exp(-22 * st_) + np.sin(2 * np.pi * 185 * st_) * np.exp(-30 * st_))
                for h in [1, 3]:
                    put(L, t0 + h * beat, snare); put(R, t0 + h * beat, snare)
            sub = 2 if style == 'lofi' else 4
            for i in range(4 * sub):
                ht = np.arange(int(0.05 * SR)) / SR
                hat = np.diff(rng.standard_normal(len(ht) + 1)) * np.exp(-60 * ht) * (0.025 if i % 2 else 0.04)
                put(L, t0 + i * beat / sub, hat); put(R, t0 + i * beat / sub + 0.003, hat)
    if style in ('lofi', 'ambient', 'piano'):
        L = onepole_lp(L, 2600 if style == 'lofi' else 4000)
        R = onepole_lp(R, 2600 if style == 'lofi' else 4000)
    if style == 'lofi':
        for _ in range(int(a.duree * 6)):
            p = rng.uniform(0, a.duree); s = rng.uniform(0.01, 0.04) * (1 if rng.random() > .5 else -1)
            put(L, p, np.array([s, -s / 2])); put(R, p, np.array([s, -s / 2]))
    t = np.arange(n) / SR
    fade = np.minimum(1, t / 1.0) * np.minimum(1, np.maximum(0, (a.duree - t) / 2.0))
    st = np.stack([L * fade, R * fade], 1)
    st *= 0.6 / (np.abs(st).max() + 1e-9)
    with wave.open(a.out, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((st * 32767).astype('<i2').tobytes())
    print(f'Musique {style} {bpm} BPM en {a.tonalite} {"majeur" if a.majeur else "mineur"} : {a.out} ({a.duree} s)')


# ---------------- mixage ----------------
def measure(path):
    p = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                       capture_output=True, text=True)
    r = {}
    for line in p.stderr.splitlines()[-30:]:
        s = line.strip()
        for key, lab in (('I:', 'lufs'), ('LRA:', 'lra'), ('Peak:', 'crete')):
            if s.startswith(key):
                r[lab] = float(s.split()[1])
    return r


def cmd_mix(a):
    plan = json.load(open(a.plan, encoding='utf-8'))
    D = float(plan['duree']); target = float(plan.get('lufs', -14))
    voix = plan.get('voix', []); mus = plan.get('musique'); sfx = plan.get('sfx', [])
    cmd, fg, idx = ['ffmpeg', '-y', '-loglevel', 'error'], [], 0
    fmt = f'aformat=sample_rates={SR}:channel_layouts=stereo'

    def add_input(path, loop=False):
        nonlocal idx
        if not os.path.exists(path):
            sys.exit(f'Fichier introuvable : {path}')
        if loop:
            cmd.extend(['-stream_loop', '-1'])
        cmd.extend(['-i', path]); idx += 1
        return idx - 1

    buses = []
    if voix:
        labs = []
        for v in voix:
            i = add_input(v['fichier'])
            fg.append(f"[{i}:a]{fmt},adelay={int(float(v.get('debut', 0)) * 1000)}:all=1,volume={v.get('vol', 1.0)}[v{i}]")
            labs.append(f'[v{i}]')
        fg.append(''.join(labs) + f'amix=inputs={len(labs)}:normalize=0:duration=longest,apad,atrim=0:{D},asplit=2[vbus][vsc]')
        buses.append('[vbus]')
    if mus:
        i = add_input(mus['fichier'], loop=True)
        ff = float(mus.get('fondu_fin', 2))
        fg.append(f"[{i}:a]{fmt},atrim=0:{D},volume={mus.get('vol', 0.35)},afade=t=out:st={max(0, D - ff)}:d={ff}[mraw]")
        if voix and mus.get('ducking', True):
            fg.append('[mraw][vsc]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=400[mbus]')
        else:
            if voix:
                fg.append('[vsc]anullsink')
            fg.append('[mraw]anull[mbus]')
        buses.append('[mbus]')
    elif voix:
        fg.append('[vsc]anullsink')
    if sfx:
        labs = []
        for s in sfx:
            i = add_input(s['fichier'])
            fg.append(f"[{i}:a]{fmt},adelay={int(float(s['debut']) * 1000)}:all=1,volume={s.get('vol', 0.6)}[s{i}]")
            labs.append(f'[s{i}]')
        fg.append(''.join(labs) + f'amix=inputs={len(labs)}:normalize=0:duration=longest[sbus]')
        buses.append('[sbus]')
    if not buses:
        sys.exit('Plan vide.')
    punch = ',acompressor=threshold=0.125:ratio=4:attack=5:release=80' if target > -12 else ''
    fg.append(''.join(buses) + f'amix=inputs={len(buses)}:normalize=0:duration=longest,apad,atrim=0:{D}{punch}[pre]')

    tmp = tempfile.mkdtemp()
    pre = os.path.join(tmp, 'pre.wav')
    script = os.path.join(tmp, 'graph.txt')
    open(script, 'w').write(';\n'.join(fg))
    sh(cmd + ['-filter_complex_script', script, '-map', '[pre]', '-ar', str(SR), '-ac', '2', pre])

    # Deux passes gain + limiteur (-1 dBTP) pour atteindre la cible
    src, gain = pre, 0.0
    for _ in range(2):
        m = measure(src)
        gain += target - m.get('lufs', target)
        sh(['ffmpeg', '-y', '-loglevel', 'error', '-i', pre, '-af',
            f'volume={gain:.2f}dB,alimiter=limit=0.89:attack=3:release=50:level=disabled', '-ar', str(SR), a.out])
        src = a.out
    m = measure(a.out)
    print(f"Mix : {a.out} — {m.get('lufs')} LUFS (cible {target}), crête {m.get('crete')} dBFS, LRA {m.get('lra')} LU")


def cmd_niveau(a):
    m = measure(a.fichier)
    print(f"{a.fichier} : {m.get('lufs')} LUFS intégré · LRA {m.get('lra')} LU · crête {m.get('crete')} dBFS")


def main():
    ap = argparse.ArgumentParser()
    sp = ap.add_subparsers(dest='cmd', required=True)
    g = sp.add_parser('gen'); g.add_argument('--out', default='sfx'); g.add_argument('--liste', action='store_true')
    m = sp.add_parser('musique')
    m.add_argument('--style', default='lofi', choices=['lofi', 'ambient', 'pulse', 'piano'])
    m.add_argument('--duree', type=float, required=True); m.add_argument('--bpm', type=float)
    m.add_argument('--tonalite', default='A', choices=list(KEYS)); m.add_argument('--majeur', action='store_true')
    m.add_argument('--seed', type=int, default=1); m.add_argument('--out', default='music.wav')
    x = sp.add_parser('mix'); x.add_argument('plan'); x.add_argument('--out', default='mix.wav')
    n = sp.add_parser('niveau'); n.add_argument('fichier')
    a = ap.parse_args()
    {'gen': cmd_gen, 'musique': cmd_musique, 'mix': cmd_mix, 'niveau': cmd_niveau}[a.cmd](a)


if __name__ == '__main__':
    main()

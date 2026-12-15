import os, subprocess

D = '/tmp/claude-0/s/391709100477/scratchpad/video'
os.chdir(D)
os.makedirs('vo', exist_ok=True)
os.makedirs('sfx', exist_ok=True)

def ffprobe_dur(p):
    return float(subprocess.check_output(
        ['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', p]).decode().strip())

def ff(args):
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error'] + args, check=True)

# ---- Voix-off (start, durée max, texte) ----
VO = [
    (0.35, 3.6, "Devis, relances, emails, factures. Encore tout à la main ?"),
    (4.35, 2.6, "Voici ce que l'IA peut prendre en charge."),
    (7.35, 4.4, "Devis envoyés, relances à J plus 3, J plus 7, J plus 14. Sans oubli."),
    (12.35, 4.4, "Emails triés, demandes qualifiées, brouillon de réponse prêt."),
    (17.35, 4.4, "Factures fournisseurs pré-saisies, impayés relancés, export mensuel prêt."),
    (22.35, 4.4, "Compte rendu, actions et mail de suivi, dès la fin de la réunion."),
    (27.35, 4.4, "Dossier client créé, justificatifs classés, mail de bienvenue."),
    (32.35, 4.4, "Un rapport chaque semaine, et une alerte dès qu'un indicateur dérive."),
    (37.35, 3.4, "Rien de sensible ne part sans votre accord."),
    (41.35, 4.4, "Trente minutes d'échange pour cadrer votre besoin."),
]

vo_files = []
for i, (st, mx, text) in enumerate(VO):
    chosen = None
    for rate in [165, 180, 195, 210, 225, 240]:
        out = f'vo/l{i}.wav'
        subprocess.run(['espeak-ng', '-v', 'fr-fr', '-s', str(rate), '-p', '42', '-w', out, text], check=True)
        d = ffprobe_dur(out)
        if d <= mx:
            chosen = (rate, d)
            break
    print(f'VO {i} start={st} rate={chosen[0] if chosen else "?"} dur={chosen[1] if chosen else d:.2f} max={mx}')
    vo_files.append((st, f'vo/k{i}.wav', 1.5))

# ---- Effets sonores ----
SFX_DEFS = {
    'pop':    "aevalsrc=0.6*sin(2*PI*(260+700*t)*t)*exp(-14*t):s=44100:d=0.3",
    'ding':   "aevalsrc=0.35*sin(2*PI*1046.5*t)*exp(-5*t)+0.18*sin(2*PI*1568*t)*exp(-7*t):s=44100:d=1.1",
    'tick':   "aevalsrc=0.5*sin(2*PI*1800*t)*exp(-90*t):s=44100:d=0.12",
    'click':  "aevalsrc=0.5*sin(2*PI*900*t)*exp(-60*t)+0.25*random(0)*exp(-120*t):s=44100:d=0.1",
    'alert':  "aevalsrc=0.35*sin(2*PI*392*t)*exp(-6*t)+0.2*sin(2*PI*523*t)*exp(-8*t):s=44100:d=0.9",
    'chime':  "aevalsrc=0.3*sin(2*PI*523.25*t)*exp(-3*t)+0.25*sin(2*PI*659.25*t)*exp(-3.5*t)+0.2*sin(2*PI*783.99*t)*exp(-4*t):s=44100:d=2.2",
}
for name, expr in SFX_DEFS.items():
    ff(['-f', 'lavfi', '-i', expr, f'sfx/{name}.wav'])
# whoosh = bruit filtré avec fondu
ff(['-f', 'lavfi', '-i', 'anoisesrc=d=0.7:c=pink:a=0.3',
    '-af', 'afade=t=in:d=0.35,afade=t=out:st=0.35:d=0.35,lowpass=f=1400', 'sfx/whoosh.wav'])

SFX_EVENTS = [
    (4.2, 'pop', 0.7), (7.2, 'whoosh', 0.6), (8.6, 'tick', 0.7), (9.4, 'tick', 0.7), (10.2, 'tick', 0.7),
    (12.2, 'whoosh', 0.6), (13.7, 'ding', 0.6), (14.4, 'ding', 0.6), (15.1, 'ding', 0.6), (15.4, 'ding', 0.5),
    (17.2, 'whoosh', 0.6), (19.0, 'tick', 0.7), (19.3, 'tick', 0.7), (19.6, 'tick', 0.7),
    (20.2, 'alert', 0.6), (21.0, 'ding', 0.5),
    (22.5, 'whoosh', 0.6), (23.2, 'tick', 0.7), (23.6, 'tick', 0.7), (24.0, 'tick', 0.7),
    (25.0, 'whoosh', 0.6), (27.5, 'whoosh', 0.5), (28.6, 'tick', 0.7), (29.0, 'tick', 0.7), (29.4, 'tick', 0.7),
    (30.3, 'ding', 0.6), (32.4, 'whoosh', 0.6), (33.4, 'click', 0.6), (35.2, 'alert', 0.7),
    (38.8, 'click', 0.9), (39.1, 'ding', 0.8), (42.0, 'chime', 0.7),
]

# ---- Nappe lo-fi + pulsation (90 BPM) ----
ff(['-f', 'lavfi', '-i',
    "aevalsrc=0.05*(sin(2*PI*110*t)+0.6*sin(2*PI*138.59*t)+0.5*sin(2*PI*164.81*t))*(0.7+0.3*sin(2*PI*0.25*t))"
    "+0.2*sin(2*PI*55*t)*exp(-10*(t-0.66667*floor(t/0.66667))):s=44100:d=46",
    '-af', 'afade=t=in:d=1,afade=t=out:st=44:d=2', 'sfx/music.wav'])

# ---- Mixage ----
inputs = [('sfx/music.wav', 0.0, 0.9)]
inputs += [(f, st, v) for (st, f, v) in vo_files]
inputs += [(f'sfx/{name}.wav', st, vol) for (st, name, vol) in SFX_EVENTS]

cmd = []
fg = []
labels = []
for idx, (path, st, vol) in enumerate(inputs):
    cmd += ['-i', path]
    ms = int(round(st * 1000))
    fg.append(f'[{idx}:a]adelay={ms}:all=1,volume={vol},aformat=sample_rates=44100:channel_layouts=stereo[a{idx}]')
    labels.append(f'[a{idx}]')
fg.append(''.join(labels) + f'amix=inputs={len(labels)}:duration=longest:normalize=0,alimiter=limit=0.95,atrim=0:46[out]')
with open('mix_filter.txt', 'w') as fh:
    fh.write(';\n'.join(fg))
ff(cmd + ['-filter_complex_script', 'mix_filter.txt', '-map', '[out]', '-t', '46', '-ar', '44100', '-ac', '2', 'mix.wav'])
print('mix.wav duration', round(ffprobe_dur('mix.wav'), 2))

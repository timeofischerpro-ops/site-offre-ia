#!/usr/bin/env python3
"""Fait jouer un dialogue par des voix humaines : plusieurs prises par réplique, vérification
par transcription (Whisper), choix de la meilleure prise, nettoyage studio.

Usage (avec le Python du venv créé par setup_voix.sh) :
    ~/.venv-voix/bin/python dire.py dialogue.json --out vo/ [--prises 3] [--lignes 1,4,7] [--whisper small]

dialogue.json :
{
  "voix": {
    "H": {"moteur": "chatterbox", "prompt": "voix_homme.wav", "expressivite": 0.55},
    "C": {"moteur": "piper", "modele": "mls", "locuteur": "2284", "vitesse": 1.1}
  },
  "lignes": [
    {"qui": "H", "texte": "Bah ouais… j'en vois pas le bout.", "jeu": "las", "intensite": 0.3},
    {"qui": "C", "texte": "Toi ? T'es un cube !", "intensite": 0.8, "souffle": true}
  ]
}
- texte : forme PARLÉE (« J plus trois », pas « J+3 »). Le sous-titre écrit se gère à part.
- intensite 0-1 : 0,2 posé / 0,5 naturel / 0,8 très expressif (règle l'expressivité et le rythme).
- souffle : petite inspiration avant la réplique (début de tirade, surprise).
- glossaire (racine, facultatif) : mots rares du sujet, orthographiés comme voulu (« devis, relances, mails, factures »).
  Whisper les connaît alors et ne rejette plus à tort une bonne prise (sans glossaire « devis » devient « de vie »).
  Ne pas y mettre les phrases du dialogue : la vérification n'aurait plus de sens.
Sorties : <out>/ligne_XX_<qui>.wav (prise retenue, nettoyée, -18 LUFS), <out>/prises/ (toutes les prises),
<out>/rapport.json (texte, transcription, similarité, durée, prise retenue).
"""
import argparse, difflib, json, os, re, subprocess, sys, unicodedata, wave
import numpy as np

sys.path.insert(0, os.path.dirname(__file__))
from profil_voix import profil, charger  # noqa: E402

PIPER_DIR = os.environ.get('PIPER_DIR', os.path.expanduser('~/.cache/piper'))
NOMBRES = {'0': 'zero', '1': 'un', '2': 'deux', '3': 'trois', '4': 'quatre', '5': 'cinq', '6': 'six', '7': 'sept', '8': 'huit',
           '9': 'neuf', '10': 'dix', '12': 'douze', '14': 'quatorze', '15': 'quinze', '20': 'vingt', '30': 'trente'}


def normal(s):
    s = unicodedata.normalize('NFD', s.lower()); s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    s = s.replace('+', ' plus ').replace("'", ' ').replace('’', ' ')
    s = re.sub(r'[^a-z0-9 ]', ' ', s)
    return ' '.join(NOMBRES.get(w, w) for w in s.split())


def similarite(a, b):
    return round(difflib.SequenceMatcher(None, normal(a).split(), normal(b).split()).ratio(), 3)


def syllabes(t):
    return max(1, len(re.findall(r'[aeiouyàâäéèêëîïôöùûü]+', normal(t))))


class Moteurs:
    def __init__(self):
        self.cb = None; self.piper = {}; self.stt = None

    def chatterbox(self, texte, v, intensite, seed):
        import torch
        if self.cb is None:
            from chatterbox.mtl_tts import ChatterboxMultilingualTTS
            torch.set_num_threads(os.cpu_count() or 4)
            self.cb = ChatterboxMultilingualTTS.from_pretrained(device='cpu')
        base = float(v.get('expressivite', 0.5))
        ex = min(1.3, max(0.25, base + (intensite - 0.5) * 0.7))
        cfg = float(v.get('rythme', 0.5)) - 0.2 * max(0, intensite - 0.6)   # très expressif → cfg plus bas
        torch.manual_seed(seed)
        w = self.cb.generate(texte, language_id=v.get('langue', 'fr'), audio_prompt_path=v['prompt'],
                             exaggeration=ex, cfg_weight=max(0.2, cfg), temperature=float(v.get('temperature', 0.8)))
        return w.squeeze(0).numpy(), self.cb.sr

    def piper_tts(self, texte, v, intensite, seed):
        import glob
        from piper import PiperVoice, SynthesisConfig
        nom = v.get('modele', 'mls')
        if nom not in self.piper:
            self.piper[nom] = PiperVoice.load(sorted(glob.glob(f'{PIPER_DIR}/*-{nom}-*.onnx'))[-1])
        pv = self.piper[nom]
        ids = pv.config.speaker_id_map or {}
        sid = ids.get(str(v.get('locuteur')), None) if ids else None
        rng = np.random.default_rng(seed)
        cfg = SynthesisConfig(speaker_id=sid, length_scale=1 / float(v.get('vitesse', 1.0)) * (1 + rng.uniform(-0.04, 0.04)),
                              noise_scale=0.6 + 0.25 * intensite, noise_w_scale=0.7 + 0.5 * intensite)
        chunks = list(pv.synthesize(texte, syn_config=cfg))
        a = np.concatenate([c.audio_float_array for c in chunks]); return a, chunks[0].sample_rate

    def transcrire(self, a, sr, modele, glossaire=None):
        if self.stt is None:
            from faster_whisper import WhisperModel
            self.stt = WhisperModel(modele, device='cpu', compute_type='int8')
        x = a if sr == 16000 else np.interp(np.arange(0, len(a), sr / 16000), np.arange(len(a)), a)
        segs, _ = self.stt.transcribe(x.astype(np.float32), language='fr', beam_size=5,
                                      initial_prompt=glossaire or None)
        return ' '.join(s.text.strip() for s in segs)


def souffle(sr, dur=0.32, seed=0):
    """Inspiration discrète : bruit rose filtré 400-2500 Hz, montée puis chute rapide, ~ -32 dB."""
    rng = np.random.default_rng(seed); n = int(dur * sr)
    b = np.cumsum(rng.normal(size=n)); b -= np.convolve(b, np.ones(64) / 64, mode='same')
    spec = np.fft.rfft(b); f = np.fft.rfftfreq(n, 1 / sr); spec[(f < 400) | (f > 2500)] *= 0.08
    b = np.fft.irfft(spec, n); t = np.linspace(0, 1, n)
    env = np.sin(np.pi * np.clip(t / 0.85, 0, 1)) ** 1.5
    b = b / (np.abs(b).max() + 1e-9) * env * 0.035
    return np.concatenate([b, np.zeros(int(0.06 * sr))])


def ecrire(path, a, sr):
    a = np.clip(a, -1, 1)
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((a * 32767).astype(np.int16).tobytes())


def nettoyer(src, dst):
    """Coupe les silences de bord (garde 60 ms), filtre, compresse doucement, -18 LUFS."""
    af = ('silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.06,areverse,'
          'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,'
          'highpass=f=70,deesser=i=0.3,acompressor=threshold=0.12:ratio=2:attack=8:release=150,'
          'afade=t=in:d=0.01,loudnorm=I=-18:TP=-2:LRA=9')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-af', af, '-ar', '48000', '-ac', '1', dst], check=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('dialogue'); ap.add_argument('--out', default='vo')
    ap.add_argument('--prises', type=int, default=3); ap.add_argument('--lignes')
    ap.add_argument('--whisper', default='small'); ap.add_argument('--seuil', type=float, default=0.86)
    a = ap.parse_args()
    D = json.load(open(a.dialogue)); V = D['voix']
    os.makedirs(f'{a.out}/prises', exist_ok=True)
    garder = {int(x) for x in a.lignes.split(',')} if a.lignes else None
    rap_path = f'{a.out}/rapport.json'
    rapport = {r['ligne']: r for r in json.load(open(rap_path))} if os.path.exists(rap_path) else {}
    M = Moteurs()
    for i, L in enumerate(D['lignes'], 1):
        if garder and i not in garder: continue
        v = V[L['qui']]; inten = float(L.get('intensite', 0.5)); texte = L['texte']
        attendu = syllabes(texte) / 5.5
        prises = []
        for k in range(a.prises):
            seed = 1000 * i + 17 * k + 3
            x, sr = (M.chatterbox if v['moteur'] == 'chatterbox' else M.piper_tts)(texte, v, inten, seed)
            brut = f'{a.out}/prises/l{i:02d}_p{k + 1}.wav'; ecrire(brut, x, sr)
            tr = M.transcrire(x, sr, a.whisper, D.get('glossaire')); sim = similarite(texte, tr)
            dur = len(x) / sr
            p = profil(charger(brut)) if dur > 0.6 else {}
            # pénalités : mots faux, durée anormale (hallucination / mots avalés), voix plate
            score = (1 - sim) * 10 + max(0, dur / max(attendu, 0.4) - 1.8) * 3 + max(0, 0.5 - dur / max(attendu, 0.4)) * 4
            score += 0.3 * max(0, 5 - (p.get('etendue_st') or 5))
            prises.append({'prise': k + 1, 'fichier': brut, 'transcription': tr, 'similarite': sim, 'duree': round(dur, 2), 'score': round(score, 2),
                           'etendue_st': p.get('etendue_st'), 'debit_syl_s': p.get('debit_syl_s')})
            print(f'  l{i:02d} p{k + 1}  sim {sim:.2f}  {dur:4.1f}s  « {tr} »', flush=True)
            if sim >= 0.97 and k >= 1: break          # deux prises dont une parfaite : suffisant
        best = min(prises, key=lambda r: r['score'])
        out = f'{a.out}/ligne_{i:02d}_{L["qui"]}.wav'
        tmp = out + '.tmp.wav'
        if L.get('souffle'):
            with wave.open(best['fichier']) as w:
                sr0 = w.getframerate(); xv = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32767
            ecrire(tmp, np.concatenate([souffle(sr0, seed=i), xv]), sr0)
            nettoyer(tmp, out); os.remove(tmp)
        else:
            nettoyer(best['fichier'], out)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', out], capture_output=True, text=True).stdout)
        alerte = best['similarite'] < a.seuil
        rapport[i] = {'ligne': i, 'qui': L['qui'], 'texte': texte, 'retenue': best['prise'], 'similarite': best['similarite'],
                      'transcription': best['transcription'], 'duree': round(dur, 2), 'fichier': out, 'prises': prises, 'a_reprendre': alerte}
        print(f'l{i:02d} {L["qui"]} → prise {best["prise"]} ({best["similarite"]:.2f}, {dur:.2f}s){"  ⚠ À REPRENDRE" if alerte else ""}', flush=True)
        json.dump([rapport[k] for k in sorted(rapport)], open(rap_path, 'w'), ensure_ascii=False, indent=1)
    bad = [r['ligne'] for r in rapport.values() if r['a_reprendre']]
    print('Répliques à reprendre (réécrire ou --prises 5) :', bad if bad else 'aucune')


if __name__ == '__main__':
    main()

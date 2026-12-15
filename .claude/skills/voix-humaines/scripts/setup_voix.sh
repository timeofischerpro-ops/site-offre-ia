#!/usr/bin/env bash
# Installe les moteurs de voix humaines dans ~/.venv-voix et télécharge les voix françaises.
#   Chatterbox multilingue (expressif, voix guidée par un extrait)  — licence MIT, ~3 Go au 1er lancement (Hugging Face)
#   Piper + 5 modèles français (129 voix dont 125 lecteurs MLS)     — voir licences dans references/licences.md
#   faster-whisper (transcription, vérification des prises)         — modèle « small » ~500 Mo au 1er lancement
#   kokoro-onnx (voix de secours, déjà utilisée par le skill voix-off)
# Réseau requis : pypi.org, download.pytorch.org, huggingface.co (+ ses CDN).
set -euo pipefail
V="${VENV:-$HOME/.venv-voix}"
PIPER_DIR="${PIPER_DIR:-$HOME/.cache/piper}"
if [ ! -x "$V/bin/python" ]; then
  python3 -m venv "$V"
  "$V/bin/pip" install -q --upgrade pip
  "$V/bin/pip" install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu
  "$V/bin/pip" install -q chatterbox-tts piper-tts faster-whisper kokoro-onnx soundfile
fi
mkdir -p "$PIPER_DIR"
B=https://huggingface.co/rhasspy/piper-voices/resolve/main/fr/fr_FR
for v in mls/medium/fr_FR-mls-medium tom/medium/fr_FR-tom-medium upmc/medium/fr_FR-upmc-medium siwis/medium/fr_FR-siwis-medium gilles/low/fr_FR-gilles-low; do
  n=$(basename "$v")
  [ -s "$PIPER_DIR/$n.onnx" ] || curl -sfL -o "$PIPER_DIR/$n.onnx" "$B/$v.onnx"
  [ -s "$PIPER_DIR/$n.onnx.json" ] || curl -sfL -o "$PIPER_DIR/$n.onnx.json" "$B/$v.onnx.json"
done
"$V/bin/python" -c "import chatterbox, piper, faster_whisper; print('Moteurs OK')"
ls "$PIPER_DIR"/*.onnx | wc -l | xargs echo "Modèles Piper :"

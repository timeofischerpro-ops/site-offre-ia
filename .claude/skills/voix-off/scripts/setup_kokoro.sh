#!/usr/bin/env bash
# Installe le moteur de voix neuronal Kokoro (ONNX, CPU) et ses modèles.
# Modèles (~350 Mo) téléchargés depuis les releases GitHub de kokoro-onnx dans $KOKORO_DIR.
set -euo pipefail
KOKORO_DIR="${KOKORO_DIR:-$HOME/.cache/kokoro}"
mkdir -p "$KOKORO_DIR"
python3 -c "import kokoro_onnx, soundfile" 2>/dev/null || python3 -m pip install -q kokoro-onnx soundfile
command -v espeak-ng >/dev/null || { (apt-get install -y espeak-ng >/dev/null 2>&1 || (apt-get update >/dev/null 2>&1 && apt-get install -y espeak-ng >/dev/null 2>&1)) || echo "espeak-ng non installé (repli robotique indisponible)"; }
BASE="https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  if [ ! -s "$KOKORO_DIR/$f" ]; then
    echo "Téléchargement $f..."
    curl -fL --retry 3 -o "$KOKORO_DIR/$f.part" "$BASE/$f" && mv "$KOKORO_DIR/$f.part" "$KOKORO_DIR/$f"
  fi
done
python3 -c "import kokoro_onnx; print('Kokoro prêt :', '$KOKORO_DIR')"

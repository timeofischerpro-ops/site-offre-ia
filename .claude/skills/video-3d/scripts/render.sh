#!/usr/bin/env bash
# Pilote du rendu vidéo 3D.
#   render.sh nouveau <dossier>                          copie le gabarit
#   render.sh apercu  <dossier> [t1,t2,...]              captures PNG à ces instants (apercus/)
#   render.sh images  <dossier>                          toutes les images (frames/)
#   render.sh monter  <dossier> <audio.wav|-> <sortie.mp4>   assemble images + son (H.264/AAC, 9:16)
set -euo pipefail
SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
CMD="${1:?commande}"; P="${2:?dossier}"

if [ "$CMD" = nouveau ]; then
  [ -e "$P/main.js" ] && { echo "$P contient déjà un projet (main.js) : rien copié"; exit 1; }
  mkdir -p "$P" && cp -r "$SKILL_DIR/assets/template/." "$P/" && echo "Projet créé : $P (modifier main.js et index.html)"; exit 0
fi
# chemins audio/sortie rendus absolus AVANT de changer de dossier
if [ "$CMD" = monter ]; then
  A3="${3:?audio ou -}"; O4="${4:?sortie.mp4}"
  [ "$A3" = "-" ] || A3="$(cd "$(dirname "$A3")" && pwd)/$(basename "$A3")"
  O4="$(mkdir -p "$(dirname "$O4")" && cd "$(dirname "$O4")" && pwd)/$(basename "$O4")"
fi
P="$(cd "$P" && pwd)"; cd "$P"
[ -f node_modules/three/build/three.module.js ] || { [ -f package.json ] || npm init -y >/dev/null; npm install --silent three@0.160.0; }

serve() {
  PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
  python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
  SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT
  for _ in $(seq 1 30); do curl -s -o /dev/null "http://127.0.0.1:$PORT/index.html" && break; sleep 0.2; done
  URL="http://127.0.0.1:$PORT/index.html"
}

case "$CMD" in
  apercu) serve; node "$SKILL_DIR/scripts/record.cjs" "$URL" preview "${3:-}" "$P" ;;
  images) serve; node "$SKILL_DIR/scripts/record.cjs" "$URL" full "" "$P" ;;
  monter)
    AUDIO="$A3"; OUT="$O4"; FPS=$(cat frames/fps.txt 2>/dev/null || echo 30)
    N=$(ls frames/*.jpg | wc -l); DUR=$(python3 -c "print($N/$FPS)")
    if [ "$AUDIO" = "-" ]; then
      ffmpeg -y -loglevel error -framerate "$FPS" -i frames/f%05d.jpg -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -movflags +faststart "$OUT"
    else
      ffmpeg -y -loglevel error -framerate "$FPS" -i frames/f%05d.jpg -i "$AUDIO" -map 0:v -map 1:a \
        -c:v libx264 -preset medium -crf 22 -pix_fmt yuv420p -c:a aac -b:a 192k -t "$DUR" -movflags +faststart "$OUT"
    fi
    ffprobe -v error -show_entries format=duration:stream=codec_name,width,height -of compact "$OUT" ;;
  *) echo "Commande inconnue : $CMD"; exit 1 ;;
esac

#!/usr/bin/env bash
cd /tmp/claude-0/s/391709100477/scratchpad/comedie/prj
PORT=$(python3 -c 'import socket;s=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1])')
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SRV=$!; trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
U="http://127.0.0.1:$PORT/index.html"; D="$(pwd)"
node ../../v4/record_range.cjs "$U" full "" "$D" 0 600 > ../w1.log 2>&1 &
node ../../v4/record_range.cjs "$U" full "" "$D" 600 1200 > ../w2.log 2>&1 &
node ../../v4/record_range.cjs "$U" full "" "$D" 1200 1800 > ../w3.log 2>&1 &
wait

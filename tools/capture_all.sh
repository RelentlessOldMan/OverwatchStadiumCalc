#!/bin/bash
# Capture each hero's armory: Esc (close armory), H (hero select), portrait + Continue, verify, batch, parse.
# Usage: tools/capture_all.sh "Moira:1347,902" "Pharah:1139,840" ...   (run from the repo root, armory open)
for arg in "$@"; do
  name="${arg%%:*}"; xy="${arg#*:}"; slug=$(echo "$name" | tr 'A-Z' 'a-z' | tr -cd 'a-z0-9')
  out="shots/all/$slug"; mkdir -p "$out/wide"
  powershell -NoProfile -File tools/ow-capture.ps1 -Out "$out/_esc.png" -Key "{ESC}" -Wait 1500 >/dev/null
  powershell -NoProfile -File tools/ow-capture.ps1 -Out "$out/_select.png" -Key "h" -Wait 2500 >/dev/null
  powershell -NoProfile -File tools/ow-capture.ps1 -Out "$out/_open.png" -Clicks "$xy;960,987" -Wait 4000 >/dev/null
  got=$(python tools/switch_msg.py "$out/_open.png" "$name")
  echo "$name -> $got"
  case "$got" in NONE*) echo "switch not confirmed; stopping"; exit 1;; esac
  echo "$got" > "$out/hero.txt"
  powershell -NoProfile -File tools/ow-batch.ps1 -Steps tools/steps_hero.txt -OutDir "$out" || { echo "batch failed"; exit 1; }
  (python tools/cards_to_items.py "$out" > "$out/parse.log" 2>&1 && rm -rf "$out/wide") &
done
wait

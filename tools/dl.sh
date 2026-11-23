#!/bin/bash
BASE='https://web.archive.org/web/2026id_/https://www.threejspunk.com'
DEST=~/Documents/threejspunk/game-assets
while IFS= read -r p; do
  [ -z "$p" ] && continue
  out="$DEST$p"
  mkdir -p "$(dirname "$out")"
  curl -skL --max-time 300 "$BASE$p" -o "$out"
  if head -c 15 "$out" | grep -qi '<!\|<html\|Wayback'; then echo "FAIL $p"; rm -f "$out"; else echo "OK  $p $(wc -c < "$out")"; fi
done < urls.txt

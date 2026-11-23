#!/bin/bash
# Resolve each URL's snapshot timestamp via the Wayback CDX API, then fetch raw content.
DEST=~/Documents/threejspunk/game-assets
while IFS= read -r p; do
  [ -z "$p" ] && continue
  out="$DEST$p"
  mkdir -p "$(dirname "$out")"
  # get latest successful snapshot
  ts_url=$(curl -sk --max-time 60 "https://web.archive.org/cdx/search/cdx?url=www.threejspunk.com${p}&output=json&filter=statuscode:200&limit=-1" | tail -1 | grep -oE '[0-9]{14}' | head -1)
  if [ -z "$ts_url" ]; then echo "NOSNAP $p"; continue; fi
  curl -skL --max-time 600 "https://web.archive.org/web/${ts_url}id_/https://www.threejspunk.com${p}" -o "$out"
  if head -c 15 "$out" | grep -qi '<!\|<html\|Wayback'; then echo "FAIL $p (ts $ts_url)"; rm -f "$out"; else echo "OK  $p $(wc -c < "$out") ts=$ts_url"; fi
  sleep 1
done < urls.txt

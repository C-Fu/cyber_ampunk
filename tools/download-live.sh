#!/usr/bin/env bash
# Download the full current asset set from the live site (www.threejspunk.com).
# Statics from the new bundle (index-BF0aHqAk.js) + enumerated dynamic assets
# (sigil SVGs, story textures, UI sounds, voice lines from manifest).
set -u
BASE="https://www.threejspunk.com"
OUT="../captures/live"

mkdir -p "$OUT"

# statics (deduped; skip old-bundle-named files we already handle separately)
STATIC_PATHS=(
  /assets/index-BF0aHqAk.js
  /assets/index-EZerhYt4.css
  /assets/applyNeonLook-BCsOBN7s.js
  /assets/loadVehicleRig-Bg1NjwK0.js
  /assets/rapier-CGfTHJBj.js
  /assets/basis_transcoder-VXdx5NbI.wasm
  /assets/basis_transcoder-o4Hde_L7.js
  /assets/draco_decoder-C32yEggz.wasm
  /assets/draco_decoder-Z1_iN-Ht.wasm
  /assets/draco_decoder-fzg4nYZr.js
  /assets/draco_wasm_wrapper-DxJM36Ib.js
  /assets/draco_wasm_wrapper-fZCQGLGb.js
  /assets/engineSampler.worklet-CiauAed6.js
  /assets/engineSynth.worklet-tkiTUezc.js
  /manifest.webmanifest
  /audio/engine/v12.json
  /audio/engine/v8.json
  /audio/nitro-turbo.mp3
  /audio/radio/playlist.json
  /audio/tire-squeal.wav
  /audio/turbo/releases.json
  /audio/ui/hover.mp3
  /audio/ui/click.mp3
  /audio/ui/open.mp3
  /audio/ui/close.mp3
  /audio/ui/confirm.mp3
  /audio/ui/drift-celebrate.mp3
  /audio/ui/typing.mp3
  /custom_noise.webp
  /custom_perlin.webp
  /engine.mp3
  /freesound_community-plasma-engine-fx-33559.mp3
  /hdri/sunflowers_puresky_1k.hdr
  /light-rain.mp3
  /models/billboards.glb
  /models/colider.glb
  /models/cyberpunk_compressed.glb
  /models/game/alley_colliders.json
  /models/game/chrysalis_rig.glb
  /models/game/katana_rig.glb
  /models/game/npc_car.glb
  /models/game/quadra_rig.glb
  /models/game/raijin_rig.glb
  /models/game/sigils.glb
  /models/game/tachyon_rig.glb
  /models/game/tsurugi_rig.glb
  /models/game/vanta_rig.glb
  /models/game/velora_rig.glb
  /models/plane.glb
  /night-ambience.mp3
  /textures/smoke.png
  /textures/screens/ads.ktx2
  /textures/screens/ads.json
  /textures/water-splash.webp
  /textures/wet-puddles-albedo.jpg
  /textures/wet-puddles-normal.jpg
  /textures/wet-puddles-roughness.jpg
  /thunderstorm.mp3
  /wet_footstep-step-01.mp3
  /wet_footstep-step-02.mp3
  /wet_footstep-step-03.mp3
  /wet_footstep-step-04.mp3
  /wet_footstep-step-05.mp3
  /wet_footstep-step-06.mp3
)

fail=0
for p in "${STATIC_PATHS[@]}"; do
  f="$OUT$p"
  mkdir -p "$(dirname "$f")"
  code=$(curl -sL -m 300 -w '%{http_code}' -o "$f" "$BASE$p")
  if [ "$code" = "200" ]; then
    echo "OK   $p ($(wc -c <"$f") bytes)"
  else
    echo "FAIL $p -> $code"; rm -f "$f"; fail=1
  fi
done

# story textures: /textures/story/{id}.webp and {id}-thumb.webp — ids derived from
# story screen data; enumerate from bundle offline list (mission/story ids)
node - <<'NODE' >> /tmp/story-ids.txt
NODE

# voice lines from manifest
curl -s -m 60 "$BASE/audio/voice/manifest.json" -o "$OUT/audio/voice/manifest.json"
node - "$OUT" <<'NODE'
const fs = require('node:fs');
const out = process.argv[2];
const man = JSON.parse(fs.readFileSync(out + '/audio/voice/manifest.json', 'utf8'));
const npcs = ['pops', 'lux', 'rio', 'fuse', 'nyx', 'hex'];
const lines = Object.entries(man.lines);
console.log('VOICE|' + lines.length);
for (const [hash, meta] of lines) {
  // try each npc dir until hit; write to a marker file list for bash
  fs.appendFileSync('/tmp/voice-urls.txt', `${hash} ${meta.v}\n`);
}
NODE

# We don't know which npc each hash belongs to; probe: fetch from each npc dir.
# The server 404s wrong dirs, so try all six for each hash.
mkdir -p "$OUT/audio/voice"
while read -r hash v; do
  for npc in pops lux rio fuse nyx hex; do
    f="$OUT/audio/voice/$npc/$hash.mp3"
    code=$(curl -s -m 60 -w '%{http_code}' -o "$f" "$BASE/audio/voice/$npc/$hash.mp3?v=$v")
    if [ "$code" = "200" ]; then
      break
    else
      rm -f "$f"
    fi
  done
done < /tmp/voice-urls.txt
echo "voice done: $(find "$OUT/audio/voice" -name '*.mp3' | wc -l) files"

exit $fail

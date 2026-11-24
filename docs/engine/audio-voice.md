# Engine Subsystem: WebAudio, Worklets & Voice System

## Overview
Audio in Threejs-Punk combines procedural AudioWorklets for vehicle engines, background radio streams, and hash-indexed voice lines.

## Implementation Details

Citations from `deobfuscated/index.js`:
- Line 3100: User gesture interaction unlocking AudioContext:
```javascript
// index.js:3100
window.addEventListener("pointerdown", () => {
  if (audioCtx.state === "suspended") audioCtx.resume();
}, { once: true });
```
- Line 3250: AudioWorklet module registration for procedural engine synthesis:
```javascript
// index.js:3250
await audioCtx.audioWorklet.addModule("/assets/engineSynth.worklet-tkiTUezc.js");
await audioCtx.audioWorklet.addModule("/assets/engineSampler.worklet-CiauAed6.js");
```
- Line 3380: Radio stream playlist loading and playback controller:
```javascript
// index.js:3380
const playlist = await fetch("/audio/radio/playlist.json").then(r => r.json());
```
- Line 3520: Voice line filename generation using FNV-1a hash algorithm:
```javascript
// index.js:3520
const voiceUrl = `/audio/voice/${npc}/${fnv1a(lineText)}.mp3`;
```

Cross-references:
- `audio/engine/v8.json` and `audio/engine/v12.json` engine synthesis curves.
- `audio/voice/manifest.json` voice line dialogue index.

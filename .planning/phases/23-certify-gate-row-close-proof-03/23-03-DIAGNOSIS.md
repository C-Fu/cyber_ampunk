# 23-03 Diagnosis: the two load-sensitive rows in the official Phase 23 record

**Plan:** 23-03 (PROOF-03 gap closure, harness hardening)
**Date:** 2026-12-13
**Record:** `builds/verify-artifacts/phase23/gate.json` sha256 `3C6B514E79B5DB1F4EE41D02A4944E4C427D297468E0D5CD14B74D842DD87669` (immutable; this plan never overwrites it)
**Log:** `builds/verify-artifacts/phase23/gate.log` (UTF-16LE; the `→`/`—` glyphs read as `ΓåÆ`/`ΓÇö` when decoded as UTF-8)

## 1. The recorded rows, verbatim

From `gate.json` (the `errors` and `screenshots` arrays, quoted exactly):

```json
{
  "id": "putrajaya_test/select",
  "verdict": "FAIL",
  "failedMarkers": ["audioRunning", "audioNodesCreated", "screenshotsOk"],
  "errors": [
    "marker failed: audioRunning — AudioContext states [\"running\"] runningSeen [true] nodes {\"worklet\":0,\"bufferSource\":0,\"oscillator\":0,\"constantSource\":0} (instances true)",
    "marker failed: audioNodesCreated — counts {\"worklet\":0,\"bufferSource\":0,\"oscillator\":0,\"constantSource\":0}",
    "builds\\verify-artifacts\\run-1797134093557\\select.png: 3643 bytes < 5000"
  ],
  "screenshots": [
    { "path": "builds\\verify-artifacts\\run-1797134093557\\select.png", "bytes": 3643, "pngMagic": true }
  ],
  "durationMs": 14843
}
```

```json
{
  "id": "putrajaya_test/direct-url",
  "verdict": "FAIL",
  "failedMarkers": ["screenshotsOk"],
  "errors": [
    "builds\\verify-artifacts\\run-1797134113426\\direct-putrajaya_test.png: 3561 bytes < 5000"
  ],
  "screenshots": [
    { "path": "builds\\verify-artifacts\\run-1797134113426\\direct-putrajaya_test.png", "bytes": 3561, "pngMagic": true }
  ],
  "durationMs": 11120
}
```

Matching `gate.log` lines (decoded from UTF-16LE):

```
[gate] putrajaya_test/select …
[gate] putrajaya_test/select → FAIL (audioRunning, audioNodesCreated, screenshotsOk)
[gate] putrajaya_test/direct-url …
[gate] putrajaya_test/direct-url → FAIL (screenshotsOk)
marker failed: audioRunning — AudioContext states ["running"] runningSeen [true] nodes {"worklet":0,"bufferSource":0,"oscillator":0,"constantSource":0} (instances true)
marker failed: audioNodesCreated — counts {"worklet":0,"bufferSource":0,"oscillator":0,"constantSource":0}
builds\verify-artifacts\run-1797134093557\select.png: 3643 bytes < 5000
builds\verify-artifacts\run-1797134113426\direct-putrajaya_test.png: 3561 bytes < 5000
```

## 2. The frames are valid PNGs - and near-uniform

Measured with a Node one-liner that reads the IHDR width/height, inflates every IDAT chunk with the built-in `zlib` and counts distinct byte values in the inflated frame:

| PNG | bytes | IHDR | inflated | distinct byte values |
|---|---|---|---|---|
| `run-1797134093557/select.png` (putrajaya_test/select) | 3643 | 764×485 | 1,112,105 | **134** |
| `run-1797134113426/direct-putrajaya_test.png` (putrajaya_test/direct-url) | 3561 | 764×485 | 1,112,105 | **95** |
| `run-1797133834089/select.png` (ampang/select, same record) | 3542 | 764×485 | 1,112,105 | **92** |
| `run-1797134082463/title.png` (putrajaya_test/title, same record) | 161461 | 764×485 | 1,112,105 | **256** |
| `run-1797133817661/title.png` (earlier run in the same matrix) | 161435 | 764×485 | 1,112,105 | **256** |

Both failing frames are structurally valid 764×485 PNGs (`pngMagic: true`, a readable IHDR, IDAT that inflates to exactly the expected 764×485×3 + row-filter bytes) whose inflated content has only about a hundred distinct byte values - i.e. a near-uniform frame, not a lit scene. The title frame from the same record has all 256 values at ~44× the encoded size.

The ampang/select frame is equally near-uniform (3542 bytes, 92 values) yet its row is **green**: `ampang/select` does not set `requireScreenshots` (`{ build: 'ampang', label: 'select', opts: { scenario: 'select', mapName: 'ampang' } }`), while the putrajaya identity rows do (`requireScreenshots: true`). **The blank select frame is therefore NOT putrajaya-specific** - it is a general property of the select capture after a fixed settle; only the putrajaya rows gate it.

For comparison, in the Phase 22 official record (`builds/verify-artifacts/phase22/gate.json`) the same rows PASSed with real frames: select 14654 ms / 294469 bytes and direct-url 13237 ms / 292783 bytes.

## 3. Per-row cause

**(a) `putrajaya_test/select` audio (`audioRunning`, `audioNodesCreated`).** The probe is read ONCE, 3 s after the HUD appears. The recorded state shows the AudioContext alive and running (`states ["running"]`, `runningSeen [true]`, `instances true`) with every engine node count at 0. The engine graph build (`AudioWorkletNode` + buffer sources) is asynchronous and had not run yet on the heaviest world under full-matrix load; the same code path passes in the Phase 22 record. The marker conjunction is correct - a running context with zero nodes is silence - but a single read at a fixed instant is not a deadline.

**(b) `putrajaya_test/select` and `putrajaya_test/direct-url` screenshots (`screenshotsOk`).** A single frame is captured after a fixed settle. The loading-copy heuristic (`COMPILING SHADERS|STREAMING|LINKING|BOOTING`) can clear while the first lit WebGPU frame has not been presented, so a valid but near-uniform PNG is written (section 2). The gate's predicate (PNG magic AND at least 5000 bytes, `assertRowScreenshots` in `tools/run-verify-gate.js`) then correctly rejects it.

## 4. Why a bounded retry is honest

A retry is honest because it evaluates the **SAME** predicate, not a weaker one:

- the frame predicate is the gate's own: PNG magic AND at least 5000 bytes (`isEvidenceFrame` mirrors `assertRowScreenshots`; `EVIDENCE_MIN_BYTES` is asserted to be 5000);
- the audio predicate is the exact `audioRunning` marker conjunction (at least one instance, at least one record, every context `runningSeen === true` and `state === 'running'` at the read instant, at least one engine node);
- both loops stop at a recorded deadline AND attempt cap, and record attempts, waited time, final bytes/magic and the exhaustion reason in the probe;
- exhaustion leaves the marker false - the gate then fails the row exactly as today.

No threshold, marker, dwell band or check is weakened. The negative fixture (`tools/check-verify-hardening.js`) proves the crux: an always-blank frame and a never-created audio node still FAIL after the retry loop exhausts.

// Pure evidence-capture retry policy (Phase 23, plan 23-03): the ONE predicate
// pair behind the hardened putrajaya_test/select and putrajaya_test/direct-url
// captures, shared by the harness (toolkit/lib/verify.js) and its negative
// fixture (tools/check-verify-hardening.js). No browser, no I/O: every function
// is a pure decision over data the caller already read.
//
// The retry policy never widens what counts as evidence. `isEvidenceFrame` is
// the gate's own predicate (PNG magic AND >= 5000 bytes) and `audioEvidenceOk`
// is the exact audioRunning marker conjunction, so exhausting the retry loop
// leaves the condition false and the gate fails the row exactly as before.

const EVIDENCE_MIN_BYTES = 5000;

// PNG magic only: a zero-byte file or an HTML error page with a .png name is
// not a screenshot (same check as the gate's assertRowScreenshots).
function isPng(buf) {
  return !!buf && buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
}

// The gate's evidence predicate: a real PNG of plausible size.
function isEvidenceFrame(buf, minBytes = EVIDENCE_MIN_BYTES) {
  return isPng(buf) && buf.length >= minBytes;
}

// Decide whether a bounded poll should capture again. Retries only while BOTH
// the attempts cap and the waited-time deadline have room left; reports
// exhausted (never satisfied) when the condition never held, with a reason
// naming the cap that ended the wait. A satisfied poll stops at its attempt.
function retryEvidence({ ok, attempts, waitedMs, deadlineMs, maxAttempts, intervalMs }) {
  const a = Number(attempts) || 0;
  const waited = Number(waitedMs) || 0;
  const deadline = Number(deadlineMs) || 0;
  const cap = Number(maxAttempts) || 0;
  const interval = Math.max(0, Number(intervalMs) || 0);
  if (ok === true) return { retry: false, satisfied: true, exhausted: false, nextWaitMs: 0, reason: null };
  const attemptsLeft = a < cap;
  const timeLeft = waited < deadline;
  if (!attemptsLeft || !timeLeft) {
    const reason = !attemptsLeft && !timeLeft
      ? `attempts cap (${cap}) and deadline (${deadline} ms) reached`
      : !attemptsLeft
        ? `attempts cap reached (${cap})`
        : `deadline reached (${deadline} ms)`;
    return { retry: false, satisfied: false, exhausted: true, nextWaitMs: 0, reason };
  }
  return { retry: true, satisfied: false, exhausted: false, nextWaitMs: Math.min(interval, deadline - waited), reason: null };
}

// The exact audioRunning marker conjunction (toolkit/lib/verify.js): at least
// one AudioContext, at least one instance record, every context observed
// running at some point AND running at the read instant, and at least one
// engine node (AudioWorklet or BufferSource) actually created. A running
// context with zero nodes is silence, not working audio.
function audioEvidenceOk({ instances, records, counts }) {
  const states = Array.isArray(instances) ? instances : [];
  const recs = Array.isArray(records) ? records : [];
  const c = counts || {};
  const engineNodes = (c.worklet || 0) + (c.bufferSource || 0);
  return states.length >= 1
    && recs.length >= 1
    && recs.every((r) => r.runningSeen === true && r.state === 'running')
    && engineNodes > 0;
}

module.exports = { EVIDENCE_MIN_BYTES, isPng, isEvidenceFrame, retryEvidence, audioEvidenceOk };

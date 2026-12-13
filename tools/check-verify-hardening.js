// Negative fixture for the evidence-capture retry policy (Phase 23, 23-03):
// proves that a bounded retry loop can never manufacture a pass. Every case is
// a named mutation or control over toolkit/lib/evidence-policy.js -- the two
// load-sensitive rows (putrajaya_test/select audio + screenshot,
// putrajaya_test/direct-url screenshot) may retry, but an always-blank frame
// and a never-created audio node must still FAIL under the gate's own
// predicate (PNG magic AND >= 5000 bytes; the exact audio marker conjunction).
//
//   node tools/check-verify-hardening.js --self-check
//
// Prints exactly one JSON line: { ok, verdict, cases } with cases an OBJECT
// keyed by case name ({ pass, detail } per case).
const {
  EVIDENCE_MIN_BYTES,
  isPng,
  isEvidenceFrame,
  retryEvidence,
  audioEvidenceOk,
} = require('../toolkit/lib/evidence-policy.js');

if (!process.argv.includes('--self-check')) {
  console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'usage: node tools/check-verify-hardening.js --self-check' }));
  process.exitCode = 2;
  return;
}

const cases = {};
const record = (name, pass, detail) => { cases[name] = { pass: pass === true, detail }; };

// A syntactically valid PNG header followed by filler: enough for the magic
// check, size decided by `bytes`.
const png = (bytes, fill = 0x20) => {
  const b = Buffer.alloc(bytes, fill);
  b[0] = 0x89; b[1] = 0x50; b[2] = 0x4e; b[3] = 0x47;
  return b;
};
// The gate's predicate, restated here so the fixture fails if either module drifts.
const gateAccepts = (buf) => isPng(buf) && buf.length >= 5000;

// ---------------------------------------------------------- frame predicate --
{
  const frame = png(EVIDENCE_MIN_BYTES - 1);
  record('frame-too-small-rejected', isEvidenceFrame(frame) === false && gateAccepts(frame) === false, { bytes: frame.length, minBytes: EVIDENCE_MIN_BYTES });
}
{
  const frame = Buffer.alloc(6000, 0x47); // "GGGG..." - plausible size, not a PNG
  record('frame-not-png-rejected', isEvidenceFrame(frame) === false && gateAccepts(frame) === false, { bytes: frame.length, firstBytes: frame.subarray(0, 4).toString('hex') });
}
{
  const atThreshold = png(EVIDENCE_MIN_BYTES);
  const above = png(6000);
  record('frame-accepted', isEvidenceFrame(atThreshold) === true && isEvidenceFrame(above) === true && gateAccepts(atThreshold) && gateAccepts(above), { bytes: [atThreshold.length, above.length], minBytes: EVIDENCE_MIN_BYTES });
}

// ------------------------------------------------------------- retry policy --
// Replays a poll loop exactly as the harness runs it: decide on the frame at
// attempt N, wait nextWaitMs, capture again. Returns the final decision.
const replay = (frames, policy) => {
  let attempts = 0;
  let waitedMs = 0;
  let frame = frames[0];
  for (;;) {
    attempts += 1;
    frame = frames[Math.min(attempts - 1, frames.length - 1)];
    const decision = retryEvidence({ ok: isEvidenceFrame(frame), attempts, waitedMs, ...policy });
    if (!decision.retry) return { decision, attempts, waitedMs, frame };
    waitedMs += decision.nextWaitMs;
  }
};
{
  const r = replay([png(1200), png(8000)], { deadlineMs: 20000, maxAttempts: 20, intervalMs: 1000 });
  record('retry-blank-then-good', r.decision.satisfied === true && r.decision.exhausted === false && r.attempts === 2 && isEvidenceFrame(r.frame), { attempts: r.attempts, waitedMs: r.waitedMs });
}
{
  // The crux: a frame that never becomes evidence exhausts the loop and the
  // FINAL frame is still rejected by the gate predicate - the retry cannot pass
  // a blank capture by waiting.
  const blank = png(1200);
  const r = replay([blank], { deadlineMs: 20000, maxAttempts: 20, intervalMs: 1000 });
  record('retry-always-blank-exhausts', r.decision.exhausted === true && r.decision.satisfied === false && gateAccepts(r.frame) === false, { attempts: r.attempts, waitedMs: r.waitedMs, finalBytes: r.frame.length, reason: r.decision.reason });
}
{
  const r = replay([png(1200)], { deadlineMs: 600000, maxAttempts: 3, intervalMs: 1000 });
  record('retry-max-attempts-exhausts', r.decision.exhausted === true && r.decision.satisfied === false && /attempts cap/.test(String(r.decision.reason)), { attempts: r.attempts, reason: r.decision.reason });
}
{
  const r = replay([png(1200)], { deadlineMs: 1000, maxAttempts: 100, intervalMs: 500 });
  record('exhaustion-reason-records-deadline', r.decision.exhausted === true && r.decision.satisfied === false && /deadline/.test(String(r.decision.reason)), { attempts: r.attempts, waitedMs: r.waitedMs, reason: r.decision.reason });
}

// ----------------------------------------------------------- audio predicate --
const countsNone = { worklet: 0, bufferSource: 0, oscillator: 0, constantSource: 0 };
const countsEngine = { worklet: 1, bufferSource: 2, oscillator: 0, constantSource: 0 };
const runningRec = { state: 'running', runningSeen: true, resumedStates: ['running'] };
{
  record('audio-node-never-created', audioEvidenceOk({ instances: ['running'], records: [runningRec], counts: countsNone }) === false, { counts: countsNone });
}
{
  record('audio-suspended-rejected', audioEvidenceOk({ instances: ['suspended'], records: [{ state: 'suspended', runningSeen: true, resumedStates: [] }], counts: countsEngine }) === false, { state: 'suspended', counts: countsEngine });
}
{
  record('audio-running-never-seen-rejected', audioEvidenceOk({ instances: ['running'], records: [{ state: 'running', runningSeen: false, resumedStates: [] }], counts: countsEngine }) === false, { runningSeen: false, counts: countsEngine });
}
{
  // The audio poll stops at the first satisfying attempt (never waits out the
  // deadline once the exact conjunction holds).
  const snapshots = [
    { instances: ['running'], records: [runningRec], counts: countsNone },
    { instances: ['running'], records: [runningRec], counts: { ...countsNone, oscillator: 1 } },
    { instances: ['running'], records: [runningRec], counts: countsEngine },
    { instances: ['running'], records: [runningRec], counts: countsEngine },
  ];
  let attempts = 0;
  let waitedMs = 0;
  let decision;
  for (;;) {
    attempts += 1;
    const snap = snapshots[Math.min(attempts - 1, snapshots.length - 1)];
    decision = retryEvidence({ ok: audioEvidenceOk(snap), attempts, waitedMs, deadlineMs: 30000, maxAttempts: 60, intervalMs: 500 });
    if (!decision.retry) break;
    waitedMs += decision.nextWaitMs;
  }
  record('audio-satisfied-at-attempt', decision.satisfied === true && decision.exhausted === false && attempts === 3, { attempts, waitedMs });
}

const failures = Object.entries(cases).filter(([, c]) => !c.pass).map(([name]) => name);
const ok = failures.length === 0;
console.log(JSON.stringify({ ok, verdict: ok ? 'PASS' : 'FAIL', cases }));
process.exitCode = ok ? 0 : 1;

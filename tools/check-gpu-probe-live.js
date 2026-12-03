// Liveness check for the title gate's GPU probe (Phase 11 plan 11-02 must_have:
// "the GPU init-script probe is proven live"). A title run that reads zero
// adapter requests proves nothing if the probe never sees navigator.gpu: this
// boots the same build through the pick (`select`) and asserts the identical
// instrumentation observes `requestAdapter` calls > 0. Zero on the title run
// therefore means "did not request", not "cannot see".
// Depends on builds/ampang being deployed (node tools/check-title-gate.js covers
// the title-side negatives; this covers probe visibility only).
const process = require('node:process');
const { verify } = require('../toolkit/lib/verify.js');

(async () => {
  const r = await verify('builds/ampang', { scenario: 'select', mapName: 'ampang' });
  const calls = r.probe && typeof r.probe.gpuAdapterRequests === 'number' ? r.probe.gpuAdapterRequests : null;
  const out = {
    gate: 'gpu-probe-live',
    build: 'builds/ampang',
    scenario: r.scenario,
    // Boot-time verdict is NOT this check's business (11-03 owns select markers).
    verdict: r.verdict,
    gpuAdapterRequests: calls,
    live: calls !== null && calls > 0,
    selectErrors: r.errors,
  };
  console.log(JSON.stringify(out, null, 2));
  if (out.live) process.exit(0);
  console.error(`GPU PROBE NOT LIVE: adapter requests observed = ${JSON.stringify(calls)} (a zero on the title run cannot be trusted then)`);
  process.exit(1);
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});

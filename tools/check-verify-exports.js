// Static check: toolkit/lib/verify.js still exports `verify` as a loadable
// CommonJS module (Phase 11 plan 11-02). Load failure = harness error (exit 2).
const mod = require('../toolkit/lib/verify.js');
const kind = typeof mod.verify;
console.log(`verify-exported:${kind}`);
process.exit(kind === 'function' ? 0 : 1);

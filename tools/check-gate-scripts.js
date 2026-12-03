// Static check: the phase-11 gate is reachable as one command. Prints
// `verify:gate:<bool>` and `verify:gate:selftest:<bool>` from package.json and
// exits 0 only when both scripts exist. Argument-free (reads package.json).
const fs = require('node:fs');
const path = require('node:path');
const process = require('node:process');

const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
const scripts = pkg.scripts || {};
const gate = typeof scripts['verify:gate'] === 'string' && scripts['verify:gate'].includes('run-verify-gate.js');
const selftest = typeof scripts['verify:gate:selftest'] === 'string'
  && scripts['verify:gate:selftest'].includes('check-serve-contract.js')
  && scripts['verify:gate:selftest'].includes('check-title-gate.js')
  && scripts['verify:gate:selftest'].includes('check-select-gate.js');

console.log(`verify:gate:${gate}`);
console.log(`verify:gate:selftest:${selftest}`);
process.exit(gate && selftest ? 0 : 1);

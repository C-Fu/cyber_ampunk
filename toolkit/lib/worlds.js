// toolkit/lib/worlds.js — the ONLY world list in tooling code (ROUTE-02).
// Every consumer (serve, serve-contract, deploy, verify, toolkit usage
// strings, tools/check-title-layout.js) imports this frozen list instead of
// carrying its own literal. The one exception by design is the static title
// shell in mods/ampang/overlay/index.html, which keeps its own literal (no
// build step for a static page); the phase check asserts it equals this set.
const WORLDS = Object.freeze(['metro', 'ampang', 'putrajaya_test']);
const WORLDS_SET = new Set(WORLDS);
const isWorld = (w) => WORLDS_SET.has(w);
module.exports = { WORLDS, WORLDS_SET, isWorld };

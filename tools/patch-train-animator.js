// Splice the moving-LRT animator into the DEPLOYED overlay bundle (D-16,
// 2026-12-06, user-authorized supersession of D-12's no-bundle-patch rule).
// Patches ONLY mods/ampang/overlay/assets/index-BF0aHqAk.js — never the
// capture (captures/live/) and never the orphan root copy
// mods/ampang/overlay/index-BF0aHqAk.js. The splice sits immediately after
// the unique city-build anchor `a.add(A.root,g.root);` inside zX, where `g`
// is the city:towers layer, `n` the kit, `s` the map and `l` groundY; the
// module temps hA (Vector3) / VR (Quaternion) / Cj (Y axis) are in scope.
// Everything is guarded: a try/catch means a bundle change can never break
// boot, `?notrains` disables the rAF loop (negative-test kill switch), and
// a missing twr_lrt_train asset is a no-op (metro build unaffected).
// Usage: node tools/patch-train-animator.js [--check|--revert]
//   (default applies the splice; --check reports patched/unpatched;
//    --revert removes the exact splice text). Every write is parse-checked
//    with `node --check` before it lands, and the anchor must occur once.
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const BUNDLE = 'mods/ampang/overlay/assets/index-BF0aHqAk.js';
const ANCHOR = 'a.add(A.root,g.root);';
const MARK = '__lmTrainMover';

// 14 km/h = 3.89 m/s along the straight z=-150 corridor (stations at
// x=190/430/670, trains at z=-169.5/-130.5). South lane (z<-150) travels
// +X, north lane -X; headlight leads: the consist head is at local +X
// (tools/landmarks/lrt-train.forma T_head at x=+28.1), so rotY=base for +X
// travel and base+PI for -X travel. LM_TRAIN_EVERY throttles the animator
// (1 = every rAF frame); raise it (2/3) if the perf row threatens the
// ceiling — never raise the ceiling instead.
const SPLICE = ';{try{if(!globalThis.__lmTrainMover){const __lmNotrains=typeof location!=="undefined"&&new URLSearchParams(location.search).has("notrains");const __lmTi=n.towers.findIndex(t=>t.name==="twr_lrt_train");if(__lmTi>=0){const __lmItems=[];for(let __lmU=0;__lmU*5<s.towers.length;__lmU++){if(s.towers[__lmU*5]!==__lmTi)continue;const __lmBaseX=s.towers[__lmU*5+1],__lmBaseZ=s.towers[__lmU*5+2];__lmItems.push({u:__lmU,x:__lmBaseX,y:l,z:__lmBaseZ,baseX:__lmBaseX,baseZ:__lmBaseZ,baseRotY:s.towers[__lmU*5+3],rotY:s.towers[__lmU*5+3],scale:s.towers[__lmU*5+4],dir:__lmBaseZ<-150?1:-1,phase:__lmU*300});}if(__lmItems.length){const __lmSpeed=3.89,LM_TRAIN_EVERY=1;const __lmV=new hA.constructor(),__lmQ=new VR.constructor();globalThis.__lmTrainMover={items:__lmItems,layer:g,enabled:!__lmNotrains,every:LM_TRAIN_EVERY,speed:__lmSpeed,groundY:l};if(!__lmNotrains){let __lmFrame=0;const __lmT0=performance.now();const __lmTick=()=>{requestAnimationFrame(__lmTick);if(++__lmFrame%LM_TRAIN_EVERY)return;const __lmT=(performance.now()-__lmT0)/1000;for(const __lmIt of __lmItems){let __lmX=(__lmIt.baseX+__lmIt.phase+__lmIt.dir*__lmSpeed*__lmT)%1800;if(__lmX>900)__lmX-=1800;if(__lmX<-900)__lmX+=1800;__lmIt.x=__lmX;__lmIt.rotY=__lmIt.baseRotY+(__lmIt.dir<0?Math.PI:0);__lmV.set(__lmIt.x,l,__lmIt.baseZ);__lmQ.setFromAxisAngle(Cj,__lmIt.rotY);g.setInstanceTransform(__lmIt.u,__lmV,__lmQ,__lmIt.scale);}};requestAnimationFrame(__lmTick);}}}}}catch(__lmErr){}}';

function count(haystack, needle) {
  let n = 0;
  let i = 0;
  while ((i = haystack.indexOf(needle, i)) >= 0) { n++; i += needle.length; }
  return n;
}

function parseOk(content) {
  const tmp = path.join(path.dirname(BUNDLE), '.patch-train-check.mjs');
  fs.writeFileSync(tmp, content, 'utf8');
  try {
    const r = cp.spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    return r.status === 0;
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
}

function main() {
  const mode = process.argv.includes('--revert') ? 'revert'
    : process.argv.includes('--check') ? 'check' : 'apply';
  if (!fs.existsSync(BUNDLE)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `bundle missing: ${BUNDLE}` }));
    process.exitCode = 1;
    return;
  }
  const content = fs.readFileSync(BUNDLE, 'utf8');
  const patched = count(content, MARK) > 0;
  const anchorCount = count(content, ANCHOR);

  if (mode === 'check') {
    console.log(JSON.stringify({
      ok: true, bundle: BUNDLE, patched, spliceCount: count(content, SPLICE),
      anchorCount, verdict: patched ? 'PATCHED' : 'UNPATCHED',
    }));
    return;
  }

  if (mode === 'revert') {
    if (!patched) {
      console.log(JSON.stringify({ ok: true, bundle: BUNDLE, reverted: false, note: 'splice not present; nothing to revert' }));
      return;
    }
    if (count(content, SPLICE) !== 1) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'splice text not found exactly once; refusing to revert by hand-edited guess' }));
      process.exitCode = 1;
      return;
    }
    const next = content.replace(SPLICE, '');
    if (!parseOk(next)) {
      console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'reverted bundle fails node --check; not writing' }));
      process.exitCode = 1;
      return;
    }
    fs.writeFileSync(BUNDLE, next, 'utf8');
    console.log(JSON.stringify({ ok: true, bundle: BUNDLE, reverted: true, parses: true }));
    return;
  }

  // apply
  if (patched) {
    if (count(content, SPLICE) === 1 && parseOk(content)) {
      console.log(JSON.stringify({ ok: true, bundle: BUNDLE, alreadyPatched: true, parses: true }));
      return;
    }
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'train animator mark present but not the expected splice (or bundle unparseable); refusing' }));
    process.exitCode = 1;
    return;
  }
  if (anchorCount !== 1) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `anchor "${ANCHOR}" occurs ${anchorCount} times, expected exactly 1; refusing to splice` }));
    process.exitCode = 1;
    return;
  }
  const next = content.replace(ANCHOR, ANCHOR + SPLICE);
  if (!parseOk(next)) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: 'spliced bundle fails node --check; not writing' }));
    process.exitCode = 1;
    return;
  }
  fs.writeFileSync(BUNDLE, next, 'utf8');
  console.log(JSON.stringify({ ok: true, bundle: BUNDLE, patched: true, anchor: ANCHOR, parses: true }));
}

if (require.main === module) {
  try { main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exitCode = 2; }
}
module.exports = { BUNDLE, ANCHOR, MARK, SPLICE, count };

const fs = require('fs');
const cp = require('child_process');

const mAmpang = JSON.parse(fs.readFileSync('data/missions-ampang.json', 'utf8'));
const rAmpang = JSON.parse(fs.readFileSync('data/races-ampang.json', 'utf8'));
const sAmpang = JSON.parse(fs.readFileSync('data/sigils-ampang.json', 'utf8'));

// Build coordinate override maps by id
const missionOverrides = {};
mAmpang.forEach(m => {
  missionOverrides[m.id] = { start: m.start, route: m.route };
});

const raceOverrides = {};
rAmpang.forEach(r => {
  raceOverrides[r.id] = { start: r.start, route: r.route };
});

const sigilOverrides = {};
sAmpang.forEach(s => {
  sigilOverrides[s.id] = { anchor: s.anchor };
});

// The missions/races/sigils const is one enormous comma-chained declaration? No — only the
// sigil block is chained: `...,VT=new Map(ko.map(...)),gj={...},xb=r=>gj[r]??r,Aj=3,...`,
// and that chain keeps going through the card list `Lo` until a top-level `;` at E_="quadra".
// Splicing anywhere inside it orphans the remaining declarators, so the remapper must sit
// after that `;`.
const SIGIL_CHAIN_ANCHOR = 'xb=r=>gj[r]??r';
const INJECTED_MARK = 'const isAmpang = (typeof location';

// Yields the code character at `i`, skipping // and /* */ comments and string/template text,
// so delimiters inside comments cannot unbalance the depth count.
function skipNonCode(content, i) {
  let j = i;
  while (j < content.length) {
    const c = content[j];
    if (c === '/' && content[j + 1] === '/') {
      const nl = content.indexOf('\n', j);
      j = nl < 0 ? content.length : nl + 1;
      continue;
    }
    if (c === '/' && content[j + 1] === '*') {
      const end = content.indexOf('*/', j + 2);
      j = end < 0 ? content.length : end + 2;
      continue;
    }
    return j;
  }
  return j;
}

// End index (exclusive) of the top-level `;` that closes the statement containing `from`.
function statementEnd(content, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < content.length; i++) {
    const c = content[i];
    if (quote) {
      if (c === '\\') { i++; continue; }
      if (c === quote) quote = null;
      continue;
    }
    const n = skipNonCode(content, i);
    if (n !== i) {
      // A comment starts here (or the file ended inside one): resume after it.
      if (n >= content.length) return -1;
      i = n - 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { quote = c; continue; }
    if (c === '{' || c === '(' || c === '[') depth++;
    else if (c === '}' || c === ')' || c === ']') depth--;
    else if (c === ';' && depth === 0) return i + 1;
  }
  return -1;
}

// Index just past the `;` that terminates the sigil declarator chain, or -1.
function chainEndAfter(content) {
  const anchor = content.indexOf(SIGIL_CHAIN_ANCHOR);
  if (anchor < 0) return -1;
  // `ko`/`VT` are declared between `bb` and the anchor; the statement they belong to starts
  // at the `bb` mutation, so counting depth from there avoids landing on a `;` that sits
  // inside a template literal or comment earlier in the module.
  const start = content.lastIndexOf('bb=[...Gf,...pl]', anchor);
  return statementEnd(content, start < 0 ? anchor : start);
}

function buildInjection() {
  const lines = [
    '(function(){',
    '  const isAmpang = (typeof location !== "undefined" && new URLSearchParams(location.search).get("map") === "ampang");',
    '  if (!isAmpang) return;',
    '  const MO = ' + JSON.stringify(missionOverrides) + ';',
    '  const RO = ' + JSON.stringify(raceOverrides) + ';',
    '  const SO = ' + JSON.stringify(sigilOverrides) + ';',
    '  Gf.forEach(m => { if (MO[m.id]) { m.start = MO[m.id].start; m.route = MO[m.id].route; } });',
    '  pl.forEach(r => { if (RO[r.id]) { r.start = RO[r.id].start; r.route = RO[r.id].route; } });',
    '  ko.forEach(s => { if (SO[s.id]) { s.anchor = SO[s.id].anchor; } });',
    '})();',
  ];
  return lines.join('\n');
}

function moduleOk(filePath) {
  if (!fs.existsSync(filePath)) return true;
  const tmp = filePath + '.check.mjs';
  fs.copyFileSync(filePath, tmp);
  const r = cp.spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
  fs.unlinkSync(tmp);
  return r.status === 0;
}

// Historical-breakage guard. An older patch-bounds spliced its remapper into the middle of the
// comma-chained sigil declaration (`VT=new Map(...);`, IIFE, then `,gj={...}`), which orphaned
// the rest of the chain and broke the parse. Repair it in place before injecting, so re-running
// the script on any damaged overlay is always safe.
function repairMisplacedIife(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const content = fs.readFileSync(filePath, 'utf8');
  const anchor = content.indexOf(SIGIL_CHAIN_ANCHOR);
  const vtAt = content.indexOf('VT=new Map(ko.map(r=>[r.id,r]))');
  const badMark = vtAt < 0 ? -1 : content.indexOf('(function(){', vtAt);
  // Only a bundle that does not parse is a candidate for repair; the damaged shape always is.
  if (anchor < 0 || badMark < 0 || moduleOk(filePath)) return false;
  if (!/}\)\(\);\n+,gj=/.test(content)) return false;

  const start = badMark; // index of "(function(){"
  const m = /^\(function\(\)\{[\s\S]*?\}\)\(\);/.exec(content.slice(start));
  if (!m) {
    console.error('repair: IIFE does not terminate in', filePath);
    return false;
  }
  const iife = m[0];

  // Reconnect the chain. `...VT=new Map(ko.map(r=>[r.id,r]))` + `;` + IIFE + `\n,gj={` becomes
  // `...VT=new Map(ko.map(r=>[r.id,r]))\n,gj={`: the declared `VT` value is already complete,
  // so only the `;` that cut the chain has to go; the comma before `gj` stays.
  // Reconnect the chain: `VT=new Map(...));` + IIFE + `\n,gj={` -> `VT=new Map(...))\n\n,gj={`
  // (the blank line is where the IIFE used to sit, matching a clean injection layout).
  // Reconnect the chain. Cutting the IIFE leaves `VT=new Map(...));` immediately before the
  // chain's `,gj={` (with a variable number of newlines between). Drop the `;` that closed
  // VT and keep the comma, collapsing the gap to the clean injection layout.
  let fixed = content.slice(0, start) + content.slice(start + iife.length);
  const vtClose = 'VT=new Map(ko.map(r=>[r.id,r]));';
  const at2 = fixed.indexOf(vtClose);
  if (at2 < 0) {
    console.error('repair: VT declarator missing after IIFE extraction in', filePath);
    return false;
  }
  const after = fixed.slice(at2 + vtClose.length).replace(/^\s*,gj=/, '\n\n,gj=');
  fixed = fixed.slice(0, at2) + 'VT=new Map(ko.map(r=>[r.id,r]))' + after;

  // Re-attach the IIFE after the chain terminator so the remapper still runs.
  const k = chainEndAfter(fixed);
  if (k < 0) {
    console.error('repair: chain end not found in', filePath);
    return false;
  }
  fixed = fixed.slice(0, k) + '\n' + iife + ';' + fixed.slice(k);
  if (!moduleOk(fixed)) {
    // Nothing is written unless the relocated bundle is a valid module.
    console.error('repair: repaired bundle still fails to parse in', filePath);
    return false;
  }
  fs.writeFileSync(filePath, fixed);
  console.log('Repaired a misplaced Ampang remapper IIFE in', filePath);
  return true;
}

function patchFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');

  // Sanity: refuse to patch a bundle whose data objects are missing.
  const target = 'bb=[...Gf,...pl]';
  if (!content.includes(target)) {
    console.error('Target ' + target + ' not found in', filePath);
    return;
  }

  // Already injected (idempotent re-run)?
  if (content.includes(INJECTED_MARK)) {
    if (!moduleOk(filePath)) {
      console.error('Ampang remapper present but bundle does not parse:', filePath);
      process.exitCode = 1;
      return;
    }
    console.log('Ampang coordinate remapper already present in', filePath);
    return;
  }

  // The bundle declares the sigils (and the car catalog that follows) as ONE comma-chained
  // const: `...,VT=new Map(...),gj={...},xb=r=>gj[r]??r,...,Lo=[{...}],E_="quadra";`.
  // Inserting the remapper *inside* that chain splits it and leaves gj undeclared, so the
  // IIFE must sit after the chain's terminating ';'.
  const k = chainEndAfter(content);
  if (k < 0) {
    console.error('Sigil declarator chain (' + SIGIL_CHAIN_ANCHOR + ') not found in', filePath);
    return;
  }
  const injection = buildInjection();
  content = content.slice(0, k) + '\n' + injection + content.slice(k);
  fs.writeFileSync(filePath, content);
  console.log('Successfully injected Ampang coordinate remapper into', filePath);
}

// The capture is the pristine source of truth for builds (toolkit deploy copies it), so the
// patch is applied to the overlay only.
const OVERLAY = 'mods/ampang/overlay/assets/index-BF0aHqAk.js';
if (require.main === module) {
  repairMisplacedIife(OVERLAY);
  patchFile(OVERLAY);
  console.log('Bundle coordinate patches applied!');
}
module.exports = { repairMisplacedIife, patchFile, chainEndAfter, statementEnd, moduleOk };

// Prefix root-absolute asset references in a GitHub Pages project-site copy.
// A project site is served under /<repo>/ , but the captured build references
// its assets as "/assets/...", "/maps/...", "/models/..." (they only resolve at a
// domain root). This rewrites quoted occurrences of the copy's own root entries
// to "<base>/<entry>", quote-anchored (idempotent) and limited to text files.
// Usage: node tools/prefix-pages-root.js --dir <copy> --base /cyber_ampunk [--skip viewer]
// Exit codes: 0 ok, 1 refusal, 2 harness error.
const fs = require('node:fs');
const path = require('node:path');

const TEXT_EXT = new Set(['.html', '.js', '.mjs', '.css', '.json', '.webmanifest', '.svg']);

function argValue(flag, dflt) {
  const i = process.argv.indexOf(flag);
  if (i < 0) return dflt;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) throw new Error(`${flag} requires a value`);
  return v;
}

function main() {
  const dir = path.resolve(argValue('--dir'));
  const base = argValue('--base');
  const skip = argValue('--skip', null);
  if (!/^\/[\w.-]+$/.test(base) || base.includes('..')) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `invalid base: ${base}` }));
    return 1;
  }
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    console.log(JSON.stringify({ ok: false, verdict: 'FAIL', error: `not a directory: ${dir}` }));
    return 1;
  }
  // Root entries of this copy, longest first so "assets" never eats "assets-x".
  const entries = fs.readdirSync(dir)
    .filter((n) => !n.startsWith('.'))
    .filter((n) => !skip || n !== skip)
    .sort((a, b) => b.length - a.length);
  const quotes = ['"', "'", '`'];
  let files = 0, replacements = 0;
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (skip && e.name === skip && d === dir) continue; walk(p); continue; }
      if (!TEXT_EXT.has(path.extname(e.name).toLowerCase())) continue;
      let text = fs.readFileSync(p, 'utf8');
      const before = text;
      for (const q of quotes) {
        for (const name of entries) {
          // Quote-anchored: never matches a path already prefixed with base.
          const from = `${q}/${name}`;
          let idx = 0;
          while ((idx = text.indexOf(from, idx)) >= 0) {
            text = text.slice(0, idx) + `${q}${base}/${name}` + text.slice(idx + from.length);
            idx += base.length + name.length + 1;
            replacements++;
          }
        }
      }
      // Unquoted CSS url(/fonts/...) and JS import(/assets/...) forms: paren-anchored.
      for (const name of entries) {
        const from = `(/${name}`;
        let idx = 0;
        while ((idx = text.indexOf(from, idx)) >= 0) {
          text = text.slice(0, idx) + `(${base}/${name}` + text.slice(idx + from.length);
          idx += base.length + name.length + 1;
          replacements++;
        }
      }
      // The shell's post-pick URL rewrite targets the site root.
      for (const q of quotes) {
        const from = `${q}/?map=`;
        let idx = 0;
        while ((idx = text.indexOf(from, idx)) >= 0) {
          text = text.slice(0, idx) + `${q}${base}/?map=` + text.slice(idx + from.length);
          idx += base.length + 6;
          replacements++;
        }
      }
      // Manifest root-scoped fields are the bare site root.
      for (const field of ['start_url', 'id', 'scope']) {
        const from = `"${field}": "/"`;
        if (text.includes(from)) {
          text = text.replace(from, `"${field}": "${base}/"`);
          replacements++;
        }
      }
      if (text !== before) { fs.writeFileSync(p, text); files++; }
    }
  };
  walk(dir);
  console.log(JSON.stringify({ ok: true, verdict: 'PASS', dir, base, files, replacements, entries: entries.length }));
  return 0;
}

try { process.exitCode = main(); } catch (e) { console.error('HARNESS ERROR:', e); process.exitCode = 2; }

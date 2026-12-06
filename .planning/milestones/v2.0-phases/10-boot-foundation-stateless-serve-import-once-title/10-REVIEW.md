---
phase: 10-boot-foundation-stateless-serve-import-once-title
reviewed: 2026-12-03T22:05:00Z
depth: deep
files_reviewed: 7
files_reviewed_list:
  - toolkit/lib/serve.js
  - toolkit/lib/deploy.js
  - toolkit/index.js
  - tools/serve.mjs
  - mods/ampang/overlay/index.html
  - toolkit/lib/verify.js
  - docs/modding-guide.md
findings:
  critical: 2
  warning: 7
  info: 3
  total: 12
status: findings
---

# Phase 10: Code Review Report

**Reviewed:** 2026-12-03T22:05:00Z
**Depth:** deep
**Files Reviewed:** 7
**Status:** findings

## Summary

Reviewed the stateless serve/deploy contract (`toolkit/lib/serve.js`, `toolkit/lib/deploy.js`,
`toolkit/index.js`, `tools/serve.mjs`), the static import-once title shell
(`mods/ampang/overlay/index.html`) against its `10-UI-SPEC.md` contract, the shell-aware verify
harness (`toolkit/lib/verify.js`), and the doc delta (`docs/modding-guide.md`). Depth was `deep`:
call chains were traced across `toolkit/index.js → serve/verify → lib/*`, and DTOs (`mapPathMatches`,
`mapJsonFetches`, `buildDefaultMap`) were checked end-to-end.

I verified findings empirically against the real build (`builds/ampang`) with a headless
Chrome + the real `toolkit/lib/serve.js`: a path-normalization probe, a double-click probe, a
retry-after-aborted-import probe, and a small-viewport layout probe. Findings that passed adversarial
scrutiny and did **not** reproduce are recorded in *Not Findings* at the bottom.

The key concerns:

1. **The `?map=` whitelist is bypassable by path spelling (CR-01).** It is applied only when the
   decoded path string equals `/index.html`, so `/INDEX.HTML` (case-insensitive FS), `/./index.html`,
   `//index.html`, and `/index.html/../index.html` all reach the shell without the `?map=` check.
   The document serves; the bundle then falls back to `/maps/metro/`. This weakens the BOOT-03
   "unknown world → 400" guarantee the phase claims (the exact invocations the phase probed —
   `/` and `/?map=foo` — do pass; the class does not).
2. **The verify harness cannot detect the D-17 wrong-tree condition (CR-02).** `--map-name metro`
   "passing" is an artifact of the overlay's `maps/metro/map.json` declaring `name:"ampang"`: the
   name marker compares a file to itself, so it cannot distinguish "metro tree is intact" from
   "metro tree holds Ampang data." The verify gate therefore asserts less than
   `10-VERIFICATION.md` and `modding-guide.md` claim.
3. Seven **WARNING** findings: a deploy flag-parse edge case (`--map` value leaking into the
   positional build path, risking a stray `rmSync`), a `buildDefaultMap` that is written but
   never consumed (so `--map` is latent), the retained game stylesheet overriding the UI-SPEC's
   documented tagline size and injecting a user-facing 404, silent `aria-live` regions, a
   duplicate `page.goto` that can poison the map-load count, a deploy `data-entry` existence
   check that doesn't contain the path, and a doc overclaim about verify integrity.

Overall: the shell's import-once guarantee is **correct** (double-click and retry both
produces exactly one execution — empirically confirmed), and the stateless design removes all
hidden mutable server state. But the CR-01/CR-02 pair means the "unknown world is rejected"
invariant only holds for the exact `/index.html` spelling, not for the class of document requests
that reach the shell.

---

## Critical Issues

### CR-01: `?map=` whitelist bypassable — document requests that aren't literally `/index.html`

**File:** `toolkit/lib/serve.js:68`
**Issue:** The world whitelist is gated exclusively on `p === '/index.html'` (after the single
`if (p === '/') p = '/index.html'` at line 64). Any spelling of the document path that does not
normalize to that exact string skips the `?map=` check entirely:

- `GET /INDEX.HTML?map=foo` — on case-insensitive file systems (Windows/macOS, this project's dev
  target is Windows) `fs.readFile('X:/…/index.html')` from a differently-cased path still returns
  the shell; the whitelist string comparison at line 68 is exact-case, so it is skipped and the
  bundle boots with `?map=foo`, falling back to `/maps/metro/`.
- `GET /./index.html?map=foo`, `GET //index.html?map=foo`,
  `GET /index.html/../index.html?map=foo` — none of these strings equals `'/index.html'`, the
  server performs no normalization, so the whitelist at `:68` never runs; at `:79` `path.join`
  resolves each to `root/index.html`, which exists (the `f !== indexPath` early-allow only helps
  the positive-path check, not the missing whitelist).
- The reverse-direction bypass also exists: `GET /index.html/../secret.txt` normalizes to
  `root/secret.txt` and passes the prefix guard at `:79` (allowed, since it lives under root) —
  that is fine. The problematic direction is only "document reached without the world being checked."

Net effect: the documented "unknown `?map=` → 400" protects only the exact strings `/` and
`/index.html`. The stated BOOT-03 guarantee (10-VERIFICATION line 26: "`/?map=foo` → 400") is
not the property the server enforces; it enforces "/index.html and / reject unknown worlds; every
other spelling that resolves to the document bypasses the check."

I confirmed the FS side empirically with Node's `path.join` on this repo's Windows root:
`path.join(root, '/./index.html')`, `path.join(root, '/index.html/../index.html')`,
`path.join(root, '//index.html')` all resolve to `root/index.html` while none of them equals the
raw string `/index.html`; the guards at `serve.js:68` and `:79` therefore both miss them.

The security impact is low for a personal offline server serving a captured game on localhost
(zero auth boundary by design). But the **contract** this phase ships is a stateless server whose
only stated invariant is "the document world is whitelisted." That invariant is false, and a
future phase (or the mod-manifest consumer) that trusts it would be misled.

**Fix:** Canonicalize the path before comparison, and apply the whitelist to the resolved file,
not the raw string:

```js
// after decodeURIComponent(p)
p = p.replace(/\\/g, '/');
p = path.posix.normalize(p);                          // collapse ./, .., //  → canonical form
if (p === '/' || p.endsWith('/index.html')) p = '/index.html';

const f = path.join(root, p);
const resolved = path.resolve(f);
const resolvedIndex = path.resolve(indexPath);
const isDoc = resolved.toLowerCase() === resolvedIndex.toLowerCase(); // case-insensitive FS
if (isDoc) {
  const w = urlObj.searchParams.get('map');
  if (w !== null && !WORLDS.has(w)) { res.writeHead(400, ...); return; }
} else if (!resolved.startsWith(root + path.sep)) {
  res.writeHead(403); res.end(); return;
}
```

Even simpler for this codebase: run the whitelist check on `p` after `path.posix.normalize`, and
run the serve check against `path.resolve(f)` compared lowercase to `indexPath` resolved
lowercase. (Root cause: the whitelist must test the *resolved* document, not a raw string; the
current exact-string comparison and exact-prefix containment are two separate guards that can
disagree about what the "document" is.)

---

### CR-02: verify's `mapNameMatches` cannot distinguish metro tree integrity from content identity — the PASS gate is weaker than documented

**File:** `toolkit/lib/verify.js:222-229`, `:376-387`
**Issue:** `expectedMapName` is read from the requested world's own `map.json`:

```js
expectedMapName = JSON.parse(fs.readFileSync(
  path.join(dir, requestedWorld ? `maps/${requestedWorld}` : 'maps/metro', 'map.json'), 'utf8')).name;
```

`mapNameMatches` then only checks `markers.observedMapName === expectedMapName`. In the current
repo the overlay ships `mods/ampang/overlay/maps/metro/map.json` declaring `"name":"ampang"`
(D-17). So `verify builds/ampang --scenario boot --map-name metro` reports
`mapNameMatches: true` even though **the metro tree is the ampang tree**. `10-VERIFICATION.md`
line 53 and `10-04-SUMMARY.md` line 200 both report this as a "PASS" — which is true to the
code, but the docs then claim "PASS is only possible if the served body name matches that
world's own file" (modding-guide.md "What verify PASS means"). Read naively that is a real
integrity check; in practice it's a tautology that compares a tree's `name` field to itself.

This matters because the phase's own follow-up (D-17) is deferred to Phase 11. When Phase 11
"fixes" metro identity, the verification gate must actually fail on a wrong tree. Today it
cannot. A future "verify metro is independent" assertion will read `PASS` for a build that
serves Ampang content at `/maps/metro/`. That's a false-PASS on the very invariant D-17 says is
open.

Evidence from the phase's own captured output (`10-04-SUMMARY.md` lines 202-243, `10-VERIFICATION.md`
line 53): `verify --scenario boot --map-name metro` on `builds/ampang` returns
`observedMapName:"ampang", expectedMapName:"ampang", mapNameMatches:true, verdict:"PASS"` — i.e.
the check passes by construction whenever `maps/<w>/map.json` is internally consistent with
itself, which it trivially is (it reads the same file both sides of the comparison). `10-04`
owns this as a known divergence, but the check design means the divergence can never surface
as FAIL, so it will silently persist through any number of `verify` runs that claim `PASS`.

**Fix:** Split the check into two markers:

```js
// content identity: a world's name must be that world, not whatever its file says
const worldDeclaredName = (w) => { try { return JSON.parse(fs.readFileSync(path.join(dir, `maps/${w}/map.json`),'utf8')).name; } catch { return null; } };
const mapNameMatches = expectedMapName != null && markers.observedMapName === expectedMapName; // keep
const mapWorldIdentity = requestedWorld == null || worldDeclaredName(requestedWorld) === requestedWorld; // NEW: the served file declares the world it's served from
allMarkers.mapWorldIdentity = mapWorldIdentity;
```

Now the metro D-17 divergence will FAIL the identity marker until Phase 11 restores metro
content, instead of being silently absorbed by `mapNameMatches`. Update `modding-guide.md`
"What verify PASS means" accordingly.

---

## Warnings

### WR-01: deploy's `--map` flag can swallow the positional build path

**File:** `toolkit/lib/deploy.js:57-63` (via `toolkit/index.js:57-63`, `:80-84`)
**Issue:** `main()` builds positionals with `argv.filter(a => !a.startsWith('--'))`, which strips
the flag *tokens* but keeps their *values*. The deploy verb then re-reads `--map` from the raw
argv. This is correct for the canonical forms (`deploy <mod> <build> --map ampang`), but with a
flag placed before or interleaved with the values, a flag value leaks into the positional array
and is treated as an argument. The reproducible leak:

```
node toolkit/index.js deploy mods/ampang --map metro
```

`positional` (after stripping `--map`) = `['deploy', 'mods/ampang', 'metro']` → `args[0]='mods/ampang'`,
`args[1]='metro'`, so `verbs.deploy` and the map flag both see `metro`. The build dir isn't the
user's intended path. With trailing `<build>` present (`… mods/ampang --map metro builds/x`),
`args[1]='metro'` wins while the real build path `builds/x` is discarded/never deployed, and
`deploy.js:77` runs `fs.rmSync('metro', { recursive: true, force: true })` on a directory in
the CWD before copying. The path is user-influenced and `rmSync` is destructive — even for a
malformed invocation, silently deleting a directory named after a world is a footgun, and the
toolkit contract promises a single JSON object on stdout with zero surprise (10-04 plan/verify
all rely on this).

**Fix:** Parse flags and positionals once in `main()`, not per-verb, and pass the real
positionals down. A minimal change:

```js
// toolkit/index.js — replace per-verb flag reads with pre-parsed args
const FLAGS_WITH_VALUE = new Set(['--port','--host','--map','--scenario','--map-name']);
function splitArgs(argv) {
  const flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      if (FLAGS_WITH_VALUE.has(a)) { flags[a.slice(2)] = argv[++i]; }
      else flags[a.slice(2)] = true;
    } else pos.push(a);
  }
  return { flags, pos };
}
```

Then `verbs.deploy(pos)` with `pos` guaranteed to be real positionals; pass `flags` through via a
shared arg object. Until then, at minimum guard deploy against a build path that is literally a
world name:

```js
if (args[1] === 'metro' || args[1] === 'ampang') {
  return { ok: false, error: `refusing to deploy into '${args[1]}' (looks like a misplaced --map value)` };
}
```

before the `fs.rmSync` at `deploy.js:77`.

### WR-02: `buildDefaultMap` is recorded but consumed by nothing — `--map` is cosmetic

**File:** `toolkit/lib/deploy.js:99-107`; consumers: `toolkit/lib/serve.js`, `mods/ampang/overlay/index.html`, `toolkit/lib/verify.js`
**Issue:** deploy writes `buildDefaultMap` into `mod-manifest.json`. No code in the repo reads
it. `serve` does not read the manifest; the shell defaults both buttons present regardless; the
bundle's map root is read from `location.search` and can't see the file. So `--map ampang` is a
no-op for runtime behavior — it changes only a JSON field nobody consumes. That contradicts the
phase's headline "`--map` records the build's default world intent" (`10-01-SUMMARY.md`,
`docs/modding-guide.md`): the "default world" is exactly the field that no runtime path reads.
The docs let a user expect `deploy --map ampang` to make Ampang the boot world; it does not —
the boot world is always whichever button the user clicks (or `?map=` in the URL, and the shell
always shows both buttons).

**Fix:** Either (a) consume it — have `serve` (or the shell's loader) resolve the default world
when the document has no `?map=`, e.g. shell reads `/mod-manifest.json` and preselects
`buildDefaultMap`; or (b) be honest in the docs: `--map` is "recorded metadata, consumed by
later tooling (Phase 11+); it does not change runtime boot". Finish the semantic before a user
relies on it. Since the phase's scope is "stateless serve", I'd recommend (b): doc it as
metadata only.

### WR-03: Retained game stylesheet overrides the UI-SPEC's documented tagline size on the title shell

**File:** `mods/ampang/overlay/index.html:136` (the `<link rel="stylesheet" href="/assets/index-EZerhYt4.css">`), competing with the inline `.intro-tagline` at `:252-261`
**Issue:** UI-SPEC §Typography line 99 contracts tagline at **16px**, `line-height 1.5`. The
retained game stylesheet (`index-EZerhYt4.css`) defines
`.intro-container .intro-tagline { font-size: clamp(1.05rem,2.4vw,1.35rem); line-height: 1.35; text-shadow: …; margin-bottom: 1.75rem; max-width: 22rem; }`.
That selector (`.intro-container .intro-tagline`, specificity 0,2,0) outranks the inline
`.intro-tagline` (0,1,0), regardless of source order. At 1280px wide, `2.4vw = 30.72px`, clamped
to `1.35rem = 21.6px` → the tagline computes at **21.6px**, not 16px. It also gains a
`text-shadow` (not on the UI-SPEC palette contract) and `max-width: 22rem`, so the table tagline
`Two cities under the same rain. Pick your world.` wraps at ~350px rather than using the stack
width. Visible contract drift against "Typography: Exactly 4 sizes" and "no gradient accent bleed
into body text."

This is the same class of cascade bug the 10-02 executor hit and patched for `.intro-card__still`
via `insertRule` (a fix that is also fragile — see IN-02). The executor did not notice the
tagline rules.

**Fix:** In the inline `<style>` block, raise the tagline specificity and reset the inherited
properties:

```css
#title-shell.intro-container .intro-tagline,
.intro-card .intro-card__tagline {
  margin: 0;
  font-size: 16px;
  line-height: 1.5;
  color: #c8d3e0;
  text-shadow: none;
  max-width: 60ch;
}
```

Note the more general issue: the game stylesheet also ships
`.intro-container *{...font-family:Orbitron,sans-serif; user-select:none; box-sizing:border-box}` —
the `font-family` there forces **Orbitron on the Gloock tagline and credit** unless the inline
rules have higher specificity. Audit every `.intro-*` selector against the game stylesheet, or
remove the stylesheet `<link>` from the title page entirely (see WR-05).

### WR-04: Static `aria-live` regions are updated via `hidden`/`data-*` attributes, never text — screen readers announce nothing

**File:** `mods/ampang/overlay/index.html:544` (`<p class="intro-hint" aria-live="polite" hidden>LOADING WORLD</p>`), `:553` (`<p id="boot-status" class="intro-visually-hidden" aria-live="polite" data-state="ready"></p>`), `:577-580` (`setState` sets only `data-state`), `:610` (`hint.hidden = false`)
**Issue:** A `aria-live` region announces only when its **text content** changes; visibility
changes (`hidden` → shown) and `data-*` attribute changes do not fire the live region. In this
shell:
- `.intro-hint` already contains the text `LOADING WORLD` in markup; `setBusy` merely unhides it
  → not announced.
- `#boot-status` has **empty** text content; `setState('chosen' | 'handoff' | 'error')` changes only
  `data-state` via `setAttribute` → the live region is permanently silent.

UI-SPEC §Interaction line 165 and §Accessibility line 183 state "`.intro-hint` appears
(`aria-live="polite"`)" and "handoff hint and `#boot-status` use `aria-live='polite'`". The
intent is announcement; the implementation delivers none. Screen-reader users get no
"loading world" / "loaded" cue after pressing ENTER.

Not a visual failure (verify does not assert it), but a real accessibility regression vs. the
UI-SPEC §Accessibility requirement "handoff hint and `#boot-status` use `aria-live='polite'`"
(intent: announce).

**Fix:** In `setState`/`setBusy`/`showError`, mutate `statusEl.textContent` to a human string
(and keep the `data-state` for the machine hook):

```js
function setState(s) {
  state = s;
  if (statusEl) {
    statusEl.setAttribute('data-state', s);
    statusEl.textContent = { ready: 'Ready', chosen: 'Loading world', handoff: 'Loaded', error: 'Load failed' }[s] || '';
  }
}
```

(Same treatment for `.intro-hint` if you rely on the live region yourself; otherwise remove
the redundant `LOADING WORLD` from markup and set it in `setBusy`.)

### WR-05: Retained game stylesheet causes a user-facing `/audio/engine/v8.wav` 404 and contradicts the UI-SPEC "self-contained shell" contract

**File:** `mods/ampang/overlay/index.html:136` (the retained `index-EZerhYt4.css` link)
**Issue:** The executor flagged this as out of plan scope in 10-02-SUMMARY line 140 and
10-VERIFICATION line 76. It is user-facing (a network 404 before any pick) and it directly
contradicts the UI-SPEC §Asset Bindings line 213 which moved the shell CSS inline and says the
captured `index-EZerhYt4.css` "is not shipped in the overlay — do **not** rely on it for the
shell". The `<link>` is the sole reason the missing `v8.wav` is requested (the shell uses none
of the game stylesheet's rules, and every `.intro-*` rule that overlaps is fighting it as noted
in WR-03). The link makes the shell non-self-contained: any future game-stylesheet rebuild
changes shell appearance (WR-03 already demonstrates two such drift points) and can add new
preload 404s.

**Decision (this review): IN SCOPE for the shell.** Removing the link kills the 404, removes
WR-03's cascade fights, and restores the UI-SPEC's "self-contained" invariant. The only reason
it was kept — keep the shell looking native — is better served by the inline rules that already
exist (the executor's own `insertRule` hack for `.intro-card__still` is evidence the game sheet
is more liability than asset here).

**Fix:** Delete line 136 (`<link rel="stylesheet" crossorigin href="/assets/index-EZerhYt4.css">`)
from `mods/ampang/overlay/index.html`, then remove the `insertRule('.intro-card__still{height:auto}')`
hack at `:564-565` (IN-02). Re-screenshot the three viewports and re-run the loader structural
check and the boot/drive gate.

**Caveat before removing:** confirm the game does not re-inject this stylesheet after the boot.
In the captured build Vite placed the `<link>` in the build's `index.html` `<head>`; the overlay
`index.html` replaces that document, and the bundle does not create a `<link>` at runtime. Verify
by loading a driven build with the link removed and confirming the in-game HUD is styled; if the
game HUD loses its CSS, the game *does* depend on the page-linked sheet and you must keep the
link and suppress only the `v8.wav` preload (e.g. serve a 1-byte `/audio/engine/v8.wav`
placeholder or preconnect hint) with the 404 explicitly documented as accepted. Either resolution
must be explicit; "left as noise" is not acceptable for a user-facing 404.

### WR-06: validate's `entry` existence check is path-joined without normalization, so a hostile `data-entry` (from a tampered overlay) can escape and an absolute-looking entry is accepted silently

**File:** `toolkit/lib/deploy.js:58-65`
**Issue:** `checkEntry` resolves the entry file existence as `path.join(buildDir, entry.replace(/^\/+/, ''))`. It does not normalize the result nor verify it stays under `buildDir`. A malicious/corrupt overlay `index.html` carrying `data-entry="/../package.json"` or `/..\\..\\toolkit/index.js` would:
1. Pass `entry.match(...)` (just a string extract).
2. `path.join(buildDir, '../package.json')` resolves outside the build.
3. `fs.existsSync(...)` returns true if that file exists on disk.
4. Deploy writes `entry` into `mod-manifest.json` and returns `ok:true`.

The built manifest then advertises an entry path the serve-side will 404, and (more importantly) deploy's "verification" has certified a build that would immediately fail to boot. Threat model: overlays are authored by trusted users; still, the whole point of this phase's deploy guard is "fail loudly when the entry is wrong." A path-escaping entry is exactly the wrong-entry case.

**Fix:** Normalize and contain:

```js
const rel = entry.replace(/^[\/\\]+/, '');
const onDisk = path.resolve(buildDir, rel);
if (!onDisk.startsWith(path.resolve(buildDir) + path.sep)) {
  return { ok: false, error: 'data-entry escapes build dir: ' + entry };
}
if (!fs.existsSync(onDisk)) { /* existing message */ }
```

Also reject entries that don't point under `/assets/` (it is the bundle dir; the manifest is for the boot loader, which already names `/assets/...`).

### WR-07: docs "What verify PASS means" overclaims integrity and underdocuments the world-identity split

**File:** `docs/modding-guide.md:76`
**Issue:** The updated sentence says "its served response body `name` matches that world's own `map.json`… exactly one map.json load occurred." As shown in CR-02, `name` matches that world's *own* file (trivial self-check), not that the world is that world. The doc reinforces the false confidence. Combined with WR-02 (`buildDefaultMap` unused), the doc is the only place a future maintainer learns the intended `--map` semantics; it should say what the code actually does.

**Fix:** Amend to:

> A PASS requires: the requested world's path `/maps/<--map-name>/map.json` was served (HTTP 200); exactly **one** `map.json` load occurred; the served body's `name` equals the `name` declared by that same on-disk file (a within-file consistency check, not a world-identity check — see D-17); `#title-shell` detached; the `[metro]` city log appeared; a canvas + HUD; WebGPU. Metro/Ampang identity independence is **not** asserted until the `mapWorldIdentity` marker (Phase 11). `--map` on deploy records metadata only; it does not change runtime boot.

---

## Info

### IN-01: Duplicate `page.goto` call

**File:** `toolkit/lib/verify.js:341-343`
**Issue:** Identical `await page.goto(url, { waitUntil: 'domcontentloaded' })` and the comment
`// 4. Run the scenario.` appear twice. The second navigation reloads the document — a fresh
boot with two `map.json` fetches in a debug run. The response listener is cumulative
(`mapJsonFetches += 1`), so the double `goto` is a latent hazard: if the first `goto` ever
navigates far enough to fetch a map, `mapJsonFetches === 1` becomes unreachable. Today
`domcontentloaded` resolves before the injection, so it's benign dead code.
**Fix:** Delete lines 342–343 (the second `goto` + comment), keeping one.

### IN-02: `insertRule` stylesheet hack is order-fragile and silently degrades

**File:** `mods/ampang/overlay/index.html:564-565`
**Issue:** `document.styleSheets[document.styleSheets.length - 1].insertRule(STILL_RULE)` assumes
the last stylesheet is the one the rule should target. Today the last sheet is the inline
`<style>` (which is correct), but the inline block is empty at the time `insertRule` runs only
because the rule is the first to be authored into it; if a later author adds any inline rule
*after* this script, the last sheet remains the inline one (fine), but if someone adds another
`<style>` or `<link>` after the inline block the injected rule lands in the wrong sheet. Silently
caught (`.catch(() => {})`), so a failure silently reintroduces the 9:16 sliver. Fixing WR-03
(removing the game stylesheet) removes the need for this hack entirely — a normal
`.intro-card__still{height:auto}` inline rule would win.
**Fix:** Delete the `insertRule` body when the game stylesheet link is removed (see WR-05). If the link must stay, use a real inline `<style>` rule with a high-specificity selector instead of `insertRule`, and log on failure.

### IN-03: `?nointro` with unknown `map` returns a blank page and a console error, but leaves the URL as-is

**File:** `mods/ampang/overlay/index.html:657-671`
**Issue:** The deep-link path with an unknown/absent `map` (`?nointro`, `?nointro&map=`) removes
the shell at `:660`, then on the unknown-world `else` branch only calls `setState('error')` +
`console.error` (`:667-668`). There is no visible error and no RETRY — the user sees a black
page. Over HTTP, `serve.js` is supposed to reject an unknown `?map=` with 400, but the
whitelist bypass in CR-01 (e.g. `/./index.html?map=foo&nointro`) or a `file://` open reaches the
loader directly. That is the "silent dark screen" D-14 exists to prevent.
**Fix:** Only strip the shell once the world is known; on the unknown branch leave the shell
mounted and surface the recoverable error (buttons re-enabled) so the user can pick a world:

```js
if (qp.has('nointro')) {
  var w = qp.get('map');
  if (WORLDS[w]) {
    if (shell && shell.parentNode) shell.parentNode.removeChild(shell);
    shell = null;
    setState('chosen');
    importOnce();
  } else {
    setState('error');
    showError('unknown world: ' + String(w));   // shows .intro-error; buttons re-enabled
  }
  return;
}
```

---

## Not Findings (checked and did not reproduce / acceptable as-designed)

- **Import-once guarantee under double-click** — verified with headless Chrome via the real
  `builds/ampang`. `dblclick('button[data-world=metro]')` → `bootModules:1`, URL `?map=metro&nointro`,
  shell gone. The `handoffDone` + `document.getElementById('boot-module')` guards (index.html:614-625)
  and the state gate (`state !== 'ready' && state !== 'error'`, index.html:629) correctly reject the
  second click.
- **Retry after a failed import** — with the bundle route aborted then allowed, the error UI
  appears (`#boot-module` removed by `showError`), and a RETRY click re-imports exactly once
  (2 network bundle requests total, 1 success). Correct.
- **`serve.js` prefix-traversal guard** — `f !== indexPath && !f.startsWith(root + path.sep)` blocks
  `../` escape and the sibling-prefix footgun (`builds` vs `builds-evil`) that the old
  `f.startsWith(root)` had; the only remaining containment gap is the not-normalized document
  whitelist (CR-01). Windows backslash variants (`/a/..\\..\\x`) also fail the guard. Acceptable.
- **`?map=` reflected into `400 bad world: <value>`** — response is `text/plain`, so no XSS;
  the value is echoed verbatim (CRLF/header concerns are absent; no reflected HTML).
- **`location.search` XSS in the loader** — `URLSearchParams` + `WORLDS[w]` map lookup only;
  the value never reaches HTML. Safe.
- **Server-side hidden mutable state** — grep of `toolkit/lib/serve.js` for module-scope mutable
  state: `WORLDS` is a frozen-ish `Set` (read only), `latestBuild` scans on start only. No
  per-request variable persists between requests. Verified: stateless contract holds.
- **`tools/serve.mjs` shim** — delegates to the same routing code; adds only a deprecation line
  on stderr; stdout contract matches (`{"verb":"serve","via":"tools/serve.mjs",…}` once). Safe.
- **Deploy `--map` whitelist** — `deploy.js:74` correctly rejects unknown worlds.
- **Deploy routed-tree check** — both `maps/<w>/map.json` required; correct for the two-card shell.
- **`walkFiles` traversal check** — `path.resolve(target)` compared to `path.resolve(buildDir)+sep`
  is done correctly; overlay symlinks (`e.isFile()` + `copyFileSync`) are not a traversal vector here.
- **Shell accessibility: keyboard** — ArrowLeft/Right focus roving, native Tab order, native
  Enter/Space on `<button>`, focus-visible outlines present; no `outline: none`. OK.
- **Shell `<h1>`/card semantics** — `aria-labelledby` on `article`, `aria-hidden` on decorative
  rule, `lang="en"`, `<noscript>`. OK.
- **`10-03` metro `PASS`** — code-correct for the current expectation, but see CR-02 for the
  label; this is the false-PASS concern.

---

_Reviewed: 2026-12-03T22:05:00Z_
_Reviewer: OpenCode (gsd-code-reviewer)_
_Depth: deep_

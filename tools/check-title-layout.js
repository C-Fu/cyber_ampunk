// Title-shell layout gate (Phase 10 UI review → 10-UI-REVIEW-FIX.md).
//
// Boots a deployed static title shell in headless Chrome over CDP (the same
// launch recipe as `toolkit verify`: fresh profile, --headless=new,
// connectOverCDP) and measures, at each viewport, the four states a player can
// be in:
//
//   Ready    both ENTER buttons fully inside a desktop viewport with no
//            scrolling; the brand never clipped; every button reachable.
//   Loading  a pick with the bundle request STALLED: LOADING WORLD in view
//            wherever the stack is scrolled, one import, one live announcement.
//   Error    the stalled request is then FAILED (404): LINK FAILED + RETRY in
//            view, RETRY focused with a painted ring, ENTER buttons reachable.
//   Recover  the bundle is unblocked and RETRY is activated: exactly one new
//            import, then the shell hands off.
//
// The bundle request is intercepted at this script's own static server (same
// MIME map and no-store header as toolkit/lib/serve.js), so import counts are
// real network requests — never URL-deduped page events, and never dependent on
// request-interception ordering. Nothing under toolkit/ or builds/ is written
// except the screenshot folder.
//
// Usage: node tools/check-title-layout.js [build-dir] [--shots <dir>] [--only <WxH>]
//   build-dir  a deployed shell build (default builds/ampang); read-only
//   --shots    screenshot folder (default builds/verify-artifacts/title-layout-<ts>/)
//   --only     one viewport, e.g. 1280x720 (diagnostics; still a full verdict)
//
// Exit codes: 0 PASS, 1 FAIL (any marker), 2 harness error.
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const process = require('node:process');
const { chromium } = require('playwright-core');

const { WORLDS } = require('../toolkit/lib/worlds.js');

// Desktop rows assert "in view without scrolling"; phone rows assert "not
// clipped and reachable" and only record what was in view. The last row is
// 1280×720 at 200 % zoom (the shell's "usable at 200 %" constraint).
const VIEWPORTS = [
  { w: 1280, h: 720, kind: 'desktop' },
  { w: 1366, h: 768, kind: 'desktop' },
  { w: 1536, h: 864, kind: 'desktop' },
  { w: 1920, h: 1080, kind: 'desktop' },
  { w: 768, h: 1024, kind: 'desktop' },
  { w: 375, h: 812, kind: 'phone' },
  { w: 320, h: 568, kind: 'phone' },
  { w: 640, h: 360, kind: 'phone', note: '1280x720 at 200% zoom' },
];

// The UI-SPEC copywriting contract (17 strings), byte-exact. The Ampang label
// ends in the BRAND's letters (AMPUNK — U+55 U+4E U+4B), not the world id's.
// Lookalike strings are verified by code point, never by eye.
const COPY = {
  enterMetro: 'ENTER METRO',
  enterAmpang: 'ENTER AMPUNK',
  enterPutrajayaTest: 'ENTER PUTRAJAYA_TEST',
  brandLabel: 'CYBER_AMPUNK',
  kicker: 'through the looking glass',
  metroTagline: 'Metro — rain-soaked neon megacity',
  ampangTagline: 'Ampang — KLCC skyline under the same rain',
  putrajayaTagline: 'Putrajaya — lake city under the same rain',
  metroMeta: 'KLCC · NEON · LRT',
  ampangMeta: 'JALAN AMPANG · RAIN · NEON',
  putrajayaMeta: 'PUTRA MOSQUE · LAKE · NEON',
  shellTagline: 'Three cities under the same rain. Pick your world.',
  credit: '://BY C-Fu',
  viewerLink: 'MAP VIEWER',
  loading: 'LOADING WORLD',
  errorHeading: 'LINK FAILED',
  errorBody: "Couldn't load the world. Check your connection and try again.",
  retry: 'RETRY',
};
const ZWSP = '\u200B';

const BROWSERS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

// Same map as toolkit/lib/serve.js: a module script served as anything but
// text/javascript is refused by the browser, which would fake an import failure.
const MIME = {
  '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.hdr': 'application/octet-stream', '.glb': 'model/binary.gltf', '.gltf': 'model/gltf+json',
  '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.txt': 'text/plain',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function arg(argv, name) {
  const i = argv.indexOf(name);
  return i !== -1 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : null;
}

function harnessError(msg) {
  console.error(`HARNESS ERROR: ${msg}`);
  process.exit(2);
}

// An OS-assigned ephemeral port (high by construction); 8899 is never used.
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => (p === 8899 ? freePort().then(resolve, reject) : resolve(p)));
    });
  });
}

// ---------------------------------------------------------------- page probes --
// Every function below runs in the page (serialised by Playwright): no closure
// over this module's scope; constants travel as arguments.

// Counts `#boot-module` appends, latches the handoff state, and — while armed —
// records every live region whose subtree changed (what a screen reader would
// announce; speech itself is inferred from DOM mutations).
function INSTALL_AUDIT() {
  const LIVE = '[aria-live]:not([aria-live="off"]),[role="alert"],[role="status"],[role="log"]';
  const audit = { bootModulesAdded: 0, bootModulesMax: 0, handoffSeen: false, live: null };
  window.__audit = audit;
  const regionOf = (el) => (el && el.closest ? el.closest(LIVE) : null);
  const note = (reg) => {
    if (!reg || !audit.live || audit.live.seen.has(reg)) return;
    audit.live.seen.add(reg);
    audit.live.regions.push({
      tag: reg.tagName.toLowerCase(), id: reg.id || null, cls: String(reg.className || ''),
      role: reg.getAttribute('role'), ariaLive: reg.getAttribute('aria-live'),
      text: (reg.textContent || '').trim().slice(0, 40),
    });
  };
  new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes || []) if (n && n.id === 'boot-module') audit.bootModulesAdded += 1;
    }
    audit.bootModulesMax = Math.max(audit.bootModulesMax, document.querySelectorAll('#boot-module').length);
    const s = document.getElementById('boot-status');
    if (s && s.getAttribute('data-state') === 'handoff') audit.handoffSeen = true;
    if (!audit.live) return;
    for (const r of records) {
      if (r.type === 'attributes') continue;
      if (r.type === 'characterData') { note(regionOf(r.target.parentElement)); continue; }
      for (const n of r.addedNodes || []) note(regionOf(n.parentElement) || (n.nodeType === 1 ? regionOf(n) : null));
      note(regionOf(r.target.nodeType === 1 ? r.target : r.target.parentElement));
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-state'] });
  audit.arm = () => { audit.live = { seen: new Set(), regions: [] }; };
  audit.report = () => { const out = audit.live ? audit.live.regions : null; audit.live = null; return out; };
}

function READY_STATE() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const shell = document.getElementById('title-shell');
  const status = document.getElementById('boot-status');
  const brand = document.querySelector('.intro-brand');
  const r2 = (n) => Math.round(n * 100) / 100;
  const rect = (el) => { const b = el.getBoundingClientRect(); return { x: r2(b.left), y: r2(b.top), w: r2(b.width), h: r2(b.height), right: r2(b.right), bottom: r2(b.bottom) }; };
  const inside = (b) => b.left >= -0.5 && b.top >= -0.5 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5;
  const hit = (el) => { const b = el.getBoundingClientRect(); const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!t && (t === el || el.contains(t)); };
  return {
    vw, vh,
    shell: shell ? { scrollTop: shell.scrollTop, scrollHeight: shell.scrollHeight, clientHeight: shell.clientHeight, scrollWidth: shell.scrollWidth, clientWidth: shell.clientWidth } : null,
    docScrollWidth: document.documentElement.scrollWidth,
    dataShell: shell ? shell.getAttribute('data-shell') : null,
    dataReady: shell ? shell.getAttribute('data-ready') : null,
    statusState: status ? status.getAttribute('data-state') : null,
    canvases: document.querySelectorAll('canvas').length,
    fontsLoaded: document.fonts.check('700 32px Orbitron') && document.fonts.check('16px Gloock'),
    brandFont: brand ? getComputedStyle(brand).fontSize : null,
    brandBox: brand ? rect(brand) : null,
    brandSpans: brand ? [].slice.call(brand.querySelectorAll('span')).map((s) => ({ text: s.textContent, rect: rect(s) })) : [],
    buttons: [].slice.call(document.querySelectorAll('button.intro-button[data-world]')).map((b) => { const bb = b.getBoundingClientRect(); return { world: b.getAttribute('data-world'), text: b.textContent, disabled: b.disabled, rect: rect(b), inView: inside(bb), hit: hit(b) }; }),
  };
}

// The 17 contract strings as the DOM carries them (ZWSP proof-markers included).
function DOM_COPY() {
  const t = (sel) => { const el = document.querySelector(sel); return el ? el.textContent : null; };
  const brand = document.querySelector('.intro-brand');
  return {
    enterMetro: t('button.intro-button--metro'),
    enterAmpang: t('button.intro-button--ampang'),
    enterPutrajayaTest: t('button.intro-button--putrajaya_test'),
    brandLabel: brand ? brand.getAttribute('aria-label') : null,
    kicker: t('.intro-kicker'),
    metroTagline: t('.intro-card[data-world="metro"] .intro-card__tagline'),
    ampangTagline: t('.intro-card[data-world="ampang"] .intro-card__tagline'),
    putrajayaTagline: t('.intro-card[data-world="putrajaya_test"] .intro-card__tagline'),
    metroMeta: t('.intro-card[data-world="metro"] .intro-card__meta'),
    ampangMeta: t('.intro-card[data-world="ampang"] .intro-card__meta'),
    putrajayaMeta: t('.intro-card[data-world="putrajaya_test"] .intro-card__meta'),
    shellTagline: t('.intro-tagline'),
    credit: t('.intro-credit'),
    viewerLink: t('.intro-footer__link'),
    loading: t('.intro-hint'),
    errorHeading: t('.intro-error__heading'),
    errorBody: t('.intro-error__body'),
    retry: t('.intro-retry'),
  };
}

// Each ENTER button, scrolled into view: inside the viewport and top-most at
// its centre (not trapped under another element).
function REACHABILITY() {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const shell = document.getElementById('title-shell');
  const s0 = shell.scrollTop;
  const r2 = (n) => Math.round(n * 100) / 100;
  const out = [];
  for (const b of document.querySelectorAll('button.intro-button[data-world]')) {
    b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect();
    const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    out.push({
      world: b.getAttribute('data-world'),
      y: r2(r.top), bottom: r2(r.bottom),
      inView: r.left >= -0.5 && r.top >= -0.5 && r.right <= vw + 0.5 && r.bottom <= vh + 0.5,
      hit: !!t && (t === b || b.contains(t)),
      neededScroll: shell.scrollTop !== s0,
    });
  }
  shell.scrollTop = s0;
  return out;
}

// Per-card geometry for the third-card backstops: the long name must fit inside
// the card's inner width, the ENTER button must stay inside the card border box,
// and (on the 3-across rows) every ENTER button must share one top y.
function CARD_METRICS() {
  const r2 = (n) => Math.round(n * 100) / 100;
  const rect = (el) => { const b = el.getBoundingClientRect(); return { x: r2(b.left), y: r2(b.top), w: r2(b.width), h: r2(b.height), right: r2(b.right), bottom: r2(b.bottom) }; };
  return [].slice.call(document.querySelectorAll('.intro-card[data-world]')).map((card) => {
    const cs = getComputedStyle(card);
    const name = card.querySelector('.intro-card__name');
    const btn = card.querySelector('button.intro-button');
    return {
      world: card.getAttribute('data-world'),
      card: rect(card),
      innerW: r2(card.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
      nameScrollW: name ? name.scrollWidth : null,
      button: btn ? rect(btn) : null,
    };
  });
}

function FOCUS() {
  const a = document.activeElement;
  if (!a || !a.tagName) return null;
  const cs = getComputedStyle(a);
  return {
    tag: a.tagName.toLowerCase(), id: a.id || null, cls: String(a.className || ''),
    world: a.getAttribute('data-world'), text: (a.textContent || '').trim().slice(0, 30),
    outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth,
  };
}

function LAYOUT_SIG() {
  const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].map((n) => Math.round(n * 2) / 2); };
  return {
    brand: [].slice.call(document.querySelectorAll('.intro-brand span')).map(r),
    tagline: r(document.querySelector('.intro-tagline')),
    buttons: [].slice.call(document.querySelectorAll('button.intro-button')).map(r),
  };
}

function REDUCED_MOTION() {
  const cs = (sel) => { const el = document.querySelector(sel); if (!el) return null; const s = getComputedStyle(el); return { transitionDuration: s.transitionDuration, animationName: s.animationName }; };
  return { shell: cs('#title-shell'), button: cs('button.intro-button'), hint: cs('.intro-hint'), error: cs('.intro-error') };
}

// Rects of the status boxes at the shell's current scroll position.
function STATUS_AT_SCROLL(top) {
  const shell = document.getElementById('title-shell');
  if (shell) shell.scrollTop = top === 'max' ? shell.scrollHeight : top;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const r2 = (n) => Math.round(n * 100) / 100;
  const one = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const hidden = el.hidden || getComputedStyle(el).display === 'none';
    const b = el.getBoundingClientRect();
    const rect = { x: r2(b.left), y: r2(b.top), w: r2(b.width), h: r2(b.height), right: r2(b.right), bottom: r2(b.bottom) };
    const inView = rect.x >= -0.5 && rect.y >= -0.5 && rect.right <= vw + 0.5 && rect.bottom <= vh + 0.5;
    let hit = null;
    if (!hidden && inView) { const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); hit = !!t && (t === el || el.contains(t)); }
    return { hidden, rect, inView, hit };
  };
  return {
    scrollTop: shell ? shell.scrollTop : null,
    hint: one('.intro-hint'), error: one('.intro-error'), heading: one('.intro-error__heading'), retry: one('.intro-retry'),
  };
}

function CHOSEN_STATE() {
  const hint = document.querySelector('.intro-hint');
  const status = document.getElementById('boot-status');
  const LIVE = '[aria-live]:not([aria-live="off"]),[role="alert"],[role="status"],[role="log"]';
  return {
    hintHidden: !hint || hint.hidden || getComputedStyle(hint).display === 'none',
    hintText: hint ? hint.textContent : null,
    hintIsLiveRegion: !!hint && (hint.hasAttribute('aria-live') || !!hint.closest(LIVE)),
    statusState: status ? status.getAttribute('data-state') : null,
    statusText: status ? status.textContent : null,
    chosen: [].slice.call(document.querySelectorAll('.intro-card--chosen')).map((c) => c.getAttribute('data-world')),
    buttons: [].slice.call(document.querySelectorAll('button.intro-button[data-world]')).map((b) => ({ world: b.getAttribute('data-world'), disabled: b.disabled, ariaDisabled: b.getAttribute('aria-disabled') })),
    bootModules: document.querySelectorAll('#boot-module').length,
    bootModulesAdded: window.__audit ? window.__audit.bootModulesAdded : null,
    bootModulesMax: window.__audit ? window.__audit.bootModulesMax : null,
  };
}

function ERROR_STATE() {
  const q = (sel) => document.querySelector(sel);
  const box = q('.intro-error');
  const hint = q('.intro-hint');
  const status = document.getElementById('boot-status');
  const a = document.activeElement;
  return {
    errorHidden: !box || box.hidden || getComputedStyle(box).display === 'none',
    errorRole: box ? box.getAttribute('role') : null,
    heading: q('.intro-error__heading') ? q('.intro-error__heading').textContent : null,
    body: q('.intro-error__body') ? q('.intro-error__body').textContent : null,
    retry: q('.intro-retry') ? q('.intro-retry').textContent : null,
    hintHidden: !hint || hint.hidden || getComputedStyle(hint).display === 'none',
    statusState: status ? status.getAttribute('data-state') : null,
    buttons: [].slice.call(document.querySelectorAll('button.intro-button[data-world]')).map((b) => ({ world: b.getAttribute('data-world'), disabled: b.disabled, ariaDisabled: b.getAttribute('aria-disabled') })),
    active: a && a.tagName ? { tag: a.tagName.toLowerCase(), cls: String(a.className || ''), text: (a.textContent || '').trim().slice(0, 30) } : null,
  };
}

// Computed edge styling of every card, for a pixel sample just outside the
// chosen card's left border.
function CARDS_EDGE() {
  return [].slice.call(document.querySelectorAll('.intro-card')).map((c) => {
    const b = c.getBoundingClientRect();
    const cs = getComputedStyle(c);
    const lo = Math.max(b.top, 0) + 4;
    const hi = Math.min(b.bottom, window.innerHeight) - 4;
    return {
      world: c.getAttribute('data-world'),
      chosen: c.classList.contains('intro-card--chosen'),
      outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth, outlineColor: cs.outlineColor,
      borderColor: cs.borderColor,
      x: b.left, w: b.width, h: b.height,
      midY: hi > lo ? Math.min(Math.max(b.top + b.height / 2, lo), hi) : null,
    };
  });
}

// ------------------------------------------------------------------- helpers --

async function waitForCdp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok && (await r.text()).includes('Browser')) return true;
    } catch { /* not up yet */ }
    await sleep(250);
  }
  return false;
}

// Poll `fn` (sync or async) until it holds or the deadline passes.
async function until(fn, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return true;
    await sleep(50);
  }
  return fn();
}

// A single viewport pixel from a 1×1 screenshot (Chrome writes 8-bit RGB/RGBA,
// non-interlaced; for the first pixel every scanline filter is the identity).
function pngPixel(buf) {
  let off = 8;
  let bpp = 3;
  const idat = [];
  while (off + 12 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('ascii', off + 4, off + 8);
    if (type === 'IHDR') bpp = buf[off + 16] === 6 ? 4 : 3;
    else if (type === 'IDAT') idat.push(buf.subarray(off + 8, off + 8 + len));
    else if (type === 'IEND') break;
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  return [raw[1], raw[2], raw[3]];
}

async function samplePixel(page, x, y) {
  const vp = page.viewportSize();
  const px = Math.round(x);
  const py = Math.round(y);
  if (!vp || px < 0 || py < 0 || px >= vp.width || py >= vp.height) return null;
  return pngPixel(await page.screenshot({ clip: { x: px, y: py, width: 1, height: 1 } }));
}

const samePix = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Is a focus ring actually PAINTED around `sel`? Samples the middle of the left
// outline band and, for contrast, the gap just inside (or beside) it.
async function ringPainted(page, sel) {
  const g = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: b.left, y: b.top + b.height / 2,
      outlineStyle: cs.outlineStyle, outlineWidth: parseFloat(cs.outlineWidth), outlineOffset: parseFloat(cs.outlineOffset),
    };
  }, sel);
  if (!g) return { painted: false, reason: 'element missing' };
  if (g.outlineStyle === 'none' || !(g.outlineWidth > 0)) return { painted: false, reason: `outline-style ${g.outlineStyle}`, ...g };
  const on = await samplePixel(page, g.x - g.outlineOffset - g.outlineWidth / 2, g.y);
  const ref = await samplePixel(page, g.outlineOffset > 0 ? g.x - g.outlineOffset / 2 : g.x - g.outlineOffset - g.outlineWidth - 2, g.y);
  return { painted: !!on && !!ref && !samePix(on, ref), on, ref, ...g };
}

// Is the chosen card told apart from the others by something PAINTED outside
// its border box (a shape), rather than by colour alone? `band` samples the
// 2 px just outside the chosen card's left border; `ref` samples clear
// background further out, where no card or outline can reach.
async function chosenCue(page) {
  await page.evaluate(() => { const c = document.querySelector('.intro-card--chosen'); if (c) c.scrollIntoView({ block: 'center' }); });
  const cards = await page.evaluate(CARDS_EDGE);
  const chosen = cards.find((c) => c.chosen) || null;
  const others = cards.filter((c) => !c.chosen);
  if (!chosen || chosen.midY === null) return { cards, chosen, others, bandPainted: false, reason: 'chosen card edge not in the viewport' };
  const band = await samplePixel(page, chosen.x - 1, chosen.midY);
  const ref = await samplePixel(page, chosen.x - 8, chosen.midY);
  return {
    cards, chosen, others,
    bandPainted: !!band && !!ref && !samePix(band, ref), band, ref,
    otherOutlines: others.map((c) => c.outlineStyle),
  };
}

async function centerOf(page, sel) {
  return page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  }, sel);
}

const shellState = (page) => page.evaluate(() => { const s = document.getElementById('boot-status'); return s ? s.getAttribute('data-state') : null; });
const shellScroll = (page) => page.evaluate(() => { const s = document.getElementById('title-shell'); return s ? s.scrollTop : 0; });

// A real pick of `world`: mouse click, or Enter / Space on the focused button.
async function pickWorld(page, world, how) {
  const sel = `button.intro-button[data-world="${world}"]`;
  if (how === 'mouse') {
    const c = await centerOf(page, sel);
    if (!c) throw new Error(`no button for ${world}`);
    await page.mouse.click(c.x, c.y);
    return;
  }
  await page.evaluate((s) => { const el = document.querySelector(s); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } }, sel);
  await page.keyboard.press(how === 'enter' ? 'Enter' : 'Space');
}

// Rects of the status boxes at the pick-time scroll position, at the end of
// the scroll range and back at the top — a viewport-pinned box is the same
// rectangle in all three.
async function statusTriplet(page) {
  const s0 = await shellScroll(page);
  const atPick = await page.evaluate(STATUS_AT_SCROLL, s0);
  const atEnd = await page.evaluate(STATUS_AT_SCROLL, 'max');
  const atTop = await page.evaluate(STATUS_AT_SCROLL, 0);
  await page.evaluate(STATUS_AT_SCROLL, s0);
  return { atPick, atEnd, atTop };
}

const sameRect = (p, q) => !!p && !!q && ['x', 'y', 'w', 'h'].every((k) => Math.abs(p.rect[k] - q.rect[k]) <= 0.5);
const inView = (b) => !!b && !b.hidden && b.inView;
const range = (b) => (b ? `y=${b.rect.y}..${b.rect.bottom} (h=${b.rect.h})` : 'missing');

// ----------------------------------------------------------- static contract --
// What the harness selects and what the copy contract pins, read from the
// deployed document itself.
function staticContract(html, build, entry) {
  const count = (re) => (html.match(re) || []).length;
  const preloads = html.match(/<link rel="preload"[^>]*>/g) || [];
  const hooks = {
    shellRoot: /<div\s+id="title-shell"\s+class="intro-container"\s+data-shell="static"\s+data-ready="false"/.test(html),
    bootStatus: /<p id="boot-status" class="intro-visually-hidden" aria-live="polite" data-state="ready"><\/p>/.test(html),
    entry: !!entry && /^\/assets\/index-[A-Za-z0-9_-]{8}\.js$/.test(entry) && fs.existsSync(path.join(build, entry)),
    metroButton: /<button type="button" class="intro-button intro-button--metro" data-world="metro">ENTER METRO<\/button>/.test(html),
    ampangButton: html.includes(`<button type="button" class="intro-button intro-button--ampang" data-world="ampang">${COPY.enterAmpang}</button>`),
    putrajayaButton: html.includes(`<button type="button" class="intro-button intro-button--putrajaya_test" data-world="putrajaya_test">${COPY.enterPutrajayaTest}</button>`),
    zwspNames: /<h2 class="intro-card__name" id="card-name-metro">METRO&#8203;<\/h2>/.test(html) && /<h2 class="intro-card__name" id="card-name-ampang">AMPUNK&#8203;<\/h2>/.test(html) && /<h2 class="intro-card__name" id="card-name-putrajaya_test">PUTRAJAYA_<wbr>TEST&#8203;<\/h2>/.test(html),
    zwspTaglines: html.includes(`${COPY.metroTagline}&#8203;</p>`) && html.includes(`${COPY.ampangTagline}&#8203;</p>`) && html.includes(`${COPY.putrajayaTagline}&#8203;</p>`),
    // The single MAP VIEWER footer anchor (Phase 21): exact markup, exactly one
    // /__viewer/ anchor, and it sits after the credit inside the stack.
    footerLink: /<p class="intro-footer"><a class="intro-footer__link" href="\/__viewer\/">MAP VIEWER<\/a><\/p>/.test(html),
    oneViewerAnchor: count(/<a\b[^>]*href="\/__viewer\/"/g) === 1,
    footerAfterCredit: html.indexOf('class="intro-footer"') !== -1
      && html.indexOf('class="intro-credit"') !== -1
      && html.indexOf('class="intro-footer"') > html.indexOf('class="intro-credit"'),
  };
  const copy = {
    enterMetro: hooks.metroButton,
    enterAmpang: hooks.ampangButton,
    enterPutrajayaTest: hooks.putrajayaButton,
    brand: html.includes('<span class="intro-brand-line">CYBER_</span><span class="intro-brand-line--accent">AMPUNK</span>') && html.includes(`aria-label="${COPY.brandLabel}"`),
    kicker: html.includes(`>${COPY.kicker}</p>`),
    metroTagline: html.includes(`${COPY.metroTagline}&#8203;`),
    ampangTagline: html.includes(`${COPY.ampangTagline}&#8203;`),
    putrajayaTagline: html.includes(`${COPY.putrajayaTagline}&#8203;`),
    metroMeta: html.includes(`>${COPY.metroMeta}</p>`),
    ampangMeta: html.includes(`>${COPY.ampangMeta}</p>`),
    putrajayaMeta: html.includes(`>${COPY.putrajayaMeta}</p>`),
    shellTagline: html.includes(`>${COPY.shellTagline}</p>`),
    credit: html.includes(`>${COPY.credit}</p>`),
    loading: html.includes(`>${COPY.loading}</p>`),
    errorHeading: html.includes(`>${COPY.errorHeading}</p>`),
    errorBody: html.includes(`>${COPY.errorBody}</p>`),
    retry: html.includes(`<button type="button" class="intro-retry">${COPY.retry}</button>`),
  };
  const budget = {
    noModuleScript: !/<script[^>]*type="module"/i.test(html),
    twoScripts: count(/<script\b/g) === 2,
    twoFontPreloads: preloads.length === 2 && preloads.every((p) => /as="font"/.test(p)),
    threeStills: count(/<img\b/g) === 3,
    noStylesheetLink: !/<link[^>]+rel="stylesheet"/.test(html),
    twoFontFaces: count(/@font-face\s*\{/g) === 2,
  };
  return { hooks, copy, budget };
}

// ---------------------------------------------------------------------- main --

(async () => {
  const started = Date.now();
  const argv = process.argv.slice(2);
  const positional = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--shots' && argv[i - 1] !== '--only');
  const build = positional[0] || path.join('builds', 'ampang');
  const only = arg(argv, '--only');
  const shots = arg(argv, '--shots') || path.join('builds', 'verify-artifacts', `title-layout-${started}`);

  if (!fs.existsSync(build)) harnessError(`prerequisite ${build} is missing — deploy it first (node toolkit/index.js deploy mods/ampang ${build} --map ampang)`);
  const htmlFile = path.join(build, 'index.html');
  if (!fs.existsSync(htmlFile)) harnessError(`${build} has no index.html`);
  const html = fs.readFileSync(htmlFile, 'utf8');
  const entry = (html.match(/data-entry="([^"]+)"/) || [])[1] || null;
  if (!/id="title-shell"/.test(html) || !entry) harnessError(`${build} is not a shell build (no #title-shell / data-entry in index.html)`);
  const browserExe = BROWSERS.find((p) => fs.existsSync(p));
  if (!browserExe) harnessError('no Chrome/Edge found in well-known locations');

  let manifest = {};
  try { manifest = JSON.parse(fs.readFileSync(path.join(build, 'mod-manifest.json'), 'utf8')); } catch { /* optional */ }
  const hasMap = (w) => fs.existsSync(path.join(build, 'maps', w, 'map.json'));
  const worlds = WORLDS.filter(hasMap);
  // Present button count: the cards this build's shell actually carries
  // (2 on today's ampang/metro shells, 3 after the 16-04 shell lands) —
  // derived from the served build, never hardcoded to either number.
  const buttonWorlds = [...html.matchAll(/<button\b[^>]*\bdata-world="([^"]+)"/g)].map((m) => m[1]);
  const expectedButtonCount = buttonWorlds.length || worlds.length;
  if (!worlds.length) harnessError(`${build} ships no maps/<world>/map.json — Recover cannot boot a world`);
  const world = hasMap(manifest.buildDefaultMap) ? manifest.buildDefaultMap : (worlds.includes('ampang') ? 'ampang' : worlds[0]);
  // The second pick (from the error state) switches world; it only proves that
  // one card at a time reads as chosen, so it needs no map tree of its own.
  const other = WORLDS.find((w) => w !== world);
  const viewports = VIEWPORTS.filter((v) => !only || `${v.w}x${v.h}` === only);
  if (!viewports.length) harnessError(`--only ${JSON.stringify(only)} matched no viewport (${VIEWPORTS.map((v) => `${v.w}x${v.h}`).join(', ')})`);

  const out = {
    check: 'title-layout',
    build: build.split(path.sep).join('/'),
    htmlSha256: crypto.createHash('sha256').update(html).digest('hex'),
    world, entry, buttonWorlds, expectedButtonCount,
    ports: { http: null, cdp: null },
    viewports: [],
    markers: {},
    failedMarkers: [],
    errors: [],
    screenshots: [],
    durationMs: 0,
  };
  // Only required-true booleans enter `markers` (tools/inspect-verdict.js reads
  // every non-true boolean there as a failed gate); observations stay in the row.
  // A non-boolean is a bug in this check (an `&&` chain that ends in an object
  // is not a PASS) and fails loudly instead of becoming a silent FAIL.
  const mark = (name, ok, detail) => {
    if (typeof ok !== 'boolean') throw new Error(`marker ${name} was given a non-boolean value (${typeof ok})`);
    out.markers[name] = ok;
    if (ok !== true) {
      out.failedMarkers.push(name);
      out.errors.push(`marker failed: ${name}${detail ? ` — ${detail}` : ''}`);
    }
  };

  // 1. Static contract: hooks, 13 copy strings, pre-pick budget.
  const sc = staticContract(html, build, entry);
  out.static = sc;
  const hookBad = Object.entries(sc.hooks).filter(([, v]) => !v).map(([k]) => k);
  mark('static.hooksByteCompatible', hookBad.length === 0, `missing: ${hookBad.join(', ')}`);
  const copyBad = Object.entries(sc.copy).filter(([, v]) => !v).map(([k]) => k);
  mark('static.copy17ByteExact', copyBad.length === 0, `not byte-exact in index.html: ${copyBad.join(', ')}`);
  const budgetBad = Object.entries(sc.budget).filter(([, v]) => !v).map(([k]) => k);
  mark('static.nothingNewBeforePick', budgetBad.length === 0, `violated: ${budgetBad.join(', ')}`);

  // 2. Static server with bundle-request interception. `bundle.mode`:
  //   pass  — serve normally
  //   stall — hold the response (the import stays pending → Loading)
  //   block — answer 404 (the import rejects → Error)
  const root = path.resolve(build);
  const bundle = { mode: 'pass', hits: [], mapHits: {}, held: [] };
  const fontBlock = { on: false };
  const isEntry = (p) => p === entry || /^\/assets\/index-[A-Za-z0-9_-]{8}\.js$/.test(p);
  const serveFile = (res, file) => {
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end(`404 ${path.basename(file)}`); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  };
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); res.end('bad path'); return; }
    p = path.posix.normalize(p.replace(/\\/g, '/'));
    if (!p.startsWith('/')) p = '/' + p;
    const file = path.resolve(root, '.' + (p.endsWith('/') ? p + 'index.html' : p));
    if (file !== root && !file.toLowerCase().startsWith(root.toLowerCase() + path.sep)) { res.writeHead(403); res.end(); return; }
    if (fontBlock.on && p.endsWith('.woff2')) { res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('404 (check: font blocked)'); return; }
    if (isEntry(p)) {
      bundle.hits.push({ at: Date.now(), mode: bundle.mode });
      if (bundle.mode === 'block') { res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); res.end('404 (check: bundle request blocked)'); return; }
      if (bundle.mode === 'stall') { bundle.held.push({ res, file }); return; }
    }
    const m = /^\/maps\/([^/]+)\/map\.json$/.exec(p);
    if (m) bundle.mapHits[m[1]] = (bundle.mapHits[m[1]] || 0) + 1;
    serveFile(res, file);
  });
  const releaseHeld = (action) => {
    const held = bundle.held.splice(0);
    for (const h of held) {
      if (h.res.writableEnded || h.res.destroyed) continue;
      if (action === 'fail') { h.res.writeHead(404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); h.res.end('404 (check: stalled bundle request failed)'); }
      else serveFile(h.res, h.file);
    }
    return held.length;
  };

  let chromeProc = null;
  let browser = null;
  let profileDir = null;
  const watchdog = setTimeout(() => { console.error('HARNESS ERROR: check exceeded 10 minutes'); process.exit(2); }, 10 * 60 * 1000);
  watchdog.unref();

  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    let httpPort = server.address().port;
    if (httpPort === 8899) { await new Promise((r) => server.close(r)); httpPort = await freePort(); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(httpPort, '127.0.0.1', resolve); }); }
    out.ports.http = httpPort;
    const baseUrl = `http://127.0.0.1:${httpPort}/`;

    // 3. Fresh-profile headless Chrome over CDP.
    const cdpPort = await freePort();
    out.ports.cdp = cdpPort;
    profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tk-title-layout-'));
    chromeProc = spawn(browserExe, [
      `--remote-debugging-port=${cdpPort}`,
      `--user-data-dir=${profileDir}`,
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ], { stdio: 'ignore' });
    if (!(await waitForCdp(cdpPort, 30000))) throw new Error(`Chrome CDP endpoint did not come up on port ${cdpPort}`);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${cdpPort}`);
    const ctx = browser.contexts()[0] || (await browser.newContext());
    fs.mkdirSync(shots, { recursive: true });
    const shot = async (page, name) => {
      const file = path.join(shots, name);
      await page.screenshot({ path: file }).catch(() => {});
      out.screenshots.push(file.split(path.sep).join('/'));
    };

    // 3b. Partial-font backstop (UI-SPEC §UI Considerations "partial"): with
    // both woff2 preloads blocked the fallback stacks must still lay out a
    // readable shell -- all three cards present, the long name still inside its
    // card, no horizontal overflow. Runs before any viewport so the browser
    // cache cannot mask the 404.
    {
      fontBlock.on = true;
      const page = await ctx.newPage();
      try {
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.goto(baseUrl, { waitUntil: 'load' });
        const gate = await page.waitForFunction((n) => {
          const s = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
          const b = document.querySelectorAll('button.intro-button[data-world]');
          return !!s && b.length === n && [].every.call(b, (x) => !x.disabled);
        }, expectedButtonCount, { timeout: 15000 }).then(() => true).catch(() => false);
        const st = await page.evaluate(READY_STATE);
        const cm = await page.evaluate(CARD_METRICS);
        const readable = gate && st.fontsLoaded === false
          && st.buttons.length === expectedButtonCount && st.buttons.every((b) => b.rect.w > 0 && b.rect.h > 0)
          && st.brandSpans.length === 2 && st.brandSpans.every((s) => s.rect.w > 0)
          && cm.length === expectedButtonCount && cm.every((c) => c.nameScrollW !== null && c.nameScrollW <= c.innerW + 0.5)
          && st.shell.scrollWidth <= st.shell.clientWidth + 1;
        mark('partialFont.readableShell', readable, JSON.stringify({ gate, fontsLoaded: st.fontsLoaded, buttons: st.buttons.map((b) => b.world), shell: st.shell, cards: cm.map((c) => ({ world: c.world, innerW: c.innerW, nameScrollW: c.nameScrollW })) }));
        await shot(page, 'partial-font-ready.png');
      } finally {
        fontBlock.on = false;
        await page.close().catch(() => {});
      }
    }

    // 4. One fresh document per viewport.
    for (let i = 0; i < viewports.length; i++) {
      const vp = viewports[i];
      const key = `${vp.w}x${vp.h}`;
      console.error(`[check] ${key} …`);
      const rec = { viewport: key, kind: vp.kind, ...(vp.note ? { note: vp.note } : {}), ready: {}, loading: {}, error: {}, recover: {} };
      out.viewports.push(rec);
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => { if (pageErrors.length < 5) pageErrors.push(String(e).slice(0, 200)); });
      try {
        await page.setViewportSize({ width: vp.w, height: vp.h });
        await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
        await page.goto(baseUrl, { waitUntil: 'load' });
        const gate = await page.waitForFunction((n) => {
          const s = document.querySelector('#title-shell[data-shell="static"][data-ready="true"]');
          const b = document.querySelectorAll('button.intro-button[data-world]');
          return !!s && b.length === n && [].every.call(b, (x) => !x.disabled);
        }, expectedButtonCount, { timeout: 15000 }).then(() => true).catch(() => false);
        await page.evaluate(() => document.fonts.ready.then(() => true));
        await page.evaluate(INSTALL_AUDIT);
        // Requests are counted per document: the server's tally is cumulative
        // across viewports, so every "nothing started" claim is relative to this.
        const hitsAtLoad = bundle.hits.length;

        // ── Ready ────────────────────────────────────────────────────────────
        const st = await page.evaluate(READY_STATE);
        rec.ready.shell = st.shell;
        rec.ready.docScrollWidth = st.docScrollWidth;
        rec.ready.brand = { font: st.brandFont, box: st.brandBox, spans: st.brandSpans.map((s) => ({ text: s.text, x: s.rect.x, right: s.rect.right, w: s.rect.w })) };
        rec.ready.buttons = st.buttons.map((b) => ({ world: b.world, y: b.rect.y, bottom: b.rect.bottom, inView: b.inView, hit: b.hit }));
        mark(`${key}.ready.shellReady`, gate && st.dataShell === 'static' && st.dataReady === 'true' && st.buttons.length === expectedButtonCount
          && st.buttons.every((b) => !b.disabled) && st.canvases === 0 && st.statusState === 'ready' && !!st.shell,
          `gate=${gate} data-shell=${st.dataShell} data-ready=${st.dataReady} buttons=${st.buttons.length} disabled=${JSON.stringify(st.buttons.map((b) => b.disabled))} canvases=${st.canvases} state=${st.statusState}`);
        if (out.markers[`${key}.ready.shellReady`] !== true) {
          rec.skipped = 'shell not ready — later phases skipped';
          continue;
        }
        mark(`${key}.ready.webFontsLoaded`, st.fontsLoaded === true, `document.fonts.check → ${st.fontsLoaded}`);
        const dom = await page.evaluate(DOM_COPY);
        const copyBadDom = Object.keys(COPY).filter((k) => {
          const want = (k === 'metroTagline' || k === 'ampangTagline' || k === 'putrajayaTagline') ? COPY[k] + ZWSP : COPY[k];
          return dom[k] !== want;
        });
        rec.ready.copy = copyBadDom;
        mark(`${key}.ready.copy17ByteExact`, copyBadDom.length === 0, `DOM text differs for: ${copyBadDom.map((k) => `${k}=${JSON.stringify(dom[k])}`).join('; ')}`);
        rec.ready.buttonsInViewAtLoad = st.buttons.map((b) => ({ world: b.world, inView: b.inView }));
        if (vp.kind === 'desktop') {
          const bad = st.buttons.filter((b) => !(b.inView && b.hit));
          mark(`${key}.ready.ctasInView`, st.shell.scrollTop === 0 && bad.length === 0,
            `scrollTop=${st.shell.scrollTop}; ${st.buttons.map((b) => `${b.world} ${range({ rect: b.rect })} of ${vp.h}`).join('; ')}; off-screen/unhit: ${bad.map((b) => b.world).join(',') || 'none'}`);
        }
        const clipped = st.brandSpans.filter((s) => s.rect.x < -0.5 || s.rect.right > st.vw + 0.5);
        mark(`${key}.ready.brandNotClipped`, st.brandSpans.length === 2 && clipped.length === 0,
          st.brandSpans.length !== 2 ? `${st.brandSpans.length} brand spans` : `spans at ${st.brandSpans.map((s) => `x=${s.rect.x}..${s.rect.right}`).join(' / ')} in a ${st.vw} px viewport; font ${st.brandFont}`);
        mark(`${key}.ready.noHorizontalScroll`, st.shell.scrollWidth <= st.shell.clientWidth + 1 && st.docScrollWidth <= st.vw + 1,
          `shell scrollWidth=${st.shell.scrollWidth} clientWidth=${st.shell.clientWidth} document.scrollWidth=${st.docScrollWidth} viewport=${st.vw}`);
        const reach = await page.evaluate(REACHABILITY);
        rec.ready.reachable = reach.map((r) => ({ world: r.world, inView: r.inView, hit: r.hit, neededScroll: r.neededScroll }));
        mark(`${key}.ready.buttonsReachable`, reach.length === expectedButtonCount && reach.every((r) => r.inView && r.hit), JSON.stringify(rec.ready.reachable));
        // Third-card backstops (UI-SPEC §UI Considerations): the 14-character
        // name never paints outside the card, the button never leaves the card
        // border box, and on the 3-across rows all ENTER buttons share one top y.
        const cm = await page.evaluate(CARD_METRICS);
        rec.ready.cards = cm;
        mark(`${key}.ready.cardNamesFit`, cm.length === expectedButtonCount && cm.every((c) => c.nameScrollW !== null && c.nameScrollW <= c.innerW + 0.5),
          `name scrollWidth vs card inner width: ${cm.map((c) => `${c.world} ${c.nameScrollW}/${c.innerW}`).join('; ')}`);
        mark(`${key}.ready.buttonsInsideCards`, cm.length === expectedButtonCount && cm.every((c) => !!c.button
          && c.button.x >= c.card.x - 0.5 && c.button.y >= c.card.y - 0.5 && c.button.right <= c.card.right + 0.5 && c.button.bottom <= c.card.bottom + 0.5),
          `button vs card border box: ${cm.map((c) => `${c.world} ${JSON.stringify(c.button)} in ${JSON.stringify(c.card)}`).join('; ')}`);
        if (vp.w >= 768) {
          // The UI-SPEC pin is `margin-top: auto` on the button inside `flex: 1`
          // bodies: it aligns the button ROW on its shared bottom edge. The
          // sanctioned 2-line wrap of ENTER PUTRAJAYA_TEST (UI-SPEC Typography)
          // makes the third button taller, so identical TOP y is impossible by
          // construction; the shared edge is the bottom. Tops are recorded.
          mark(`${key}.ready.buttonRowPinned`, cm.length === expectedButtonCount && cm.every((c) => !!c.button && Math.abs(c.button.bottom - cm[0].button.bottom) <= 0.5),
            `ENTER button bottoms: ${cm.map((c) => `${c.world} ${c.button && c.button.bottom}`).join('; ')} (tops: ${cm.map((c) => `${c.world} ${c.button && c.button.y}`).join('; ')})`);
        }

        // Keyboard: Tab lands on the first ENTER, arrows rove without activating.
        await page.evaluate(() => { const a = document.activeElement; if (a && a.blur) a.blur(); });
        await page.keyboard.press('Tab');
        const f1 = await page.evaluate(FOCUS);
        const ring1 = await ringPainted(page, 'button.intro-button[data-world="metro"]');
        rec.ready.tab = f1;
        rec.ready.enterFocusRing = ring1;
        mark(`${key}.ready.firstTabStopIsEnterMetro`, !!f1 && f1.world === 'metro', `activeElement=${JSON.stringify(f1)}`);
        mark(`${key}.ready.enterFocusRingPainted`, !!f1 && f1.world === 'metro' && ring1.painted, `outline ${ring1.outlineStyle} ${ring1.outlineWidth || ''}, band=${JSON.stringify(ring1.on)} gap=${JSON.stringify(ring1.ref)}`);
        await page.keyboard.press('ArrowRight');
        const f2 = await page.evaluate(FOCUS);
        await page.keyboard.press('ArrowLeft');
        const f3 = await page.evaluate(FOCUS);
        rec.ready.arrows = [f2 && f2.world, f3 && f3.world];
        const hitsAfterArrows = bundle.hits.length;
        mark(`${key}.ready.arrowKeysRoveWithoutActivating`, !!f2 && f2.world === 'ampang' && !!f3 && f3.world === 'metro' && hitsAfterArrows === hitsAtLoad && (await shellState(page)) === 'ready',
          `ArrowRight→${f2 && f2.world} ArrowLeft→${f3 && f3.world} bundle requests started by the keys=${hitsAfterArrows - hitsAtLoad} state=${await shellState(page)}`);

        // Footer link (Phase 21): Tab from the LAST ENTER button reaches the
        // MAP VIEWER anchor and Shift+Tab returns to it - the roving handler
        // intercepts arrows/Enter/Space only, so Tab order stays native.
        const lastWorld = buttonWorlds[buttonWorlds.length - 1];
        await page.evaluate((w) => {
          const el = document.querySelector(`button.intro-button[data-world="${w}"]`);
          if (el) el.focus();
        }, lastWorld);
        await page.keyboard.press('Tab');
        const fFooter = await page.evaluate(FOCUS);
        await page.keyboard.press('Shift+Tab');
        const fLast = await page.evaluate(FOCUS);
        rec.ready.footerTab = { forward: fFooter, back: fLast };
        mark(`${key}.ready.footerLinkReachable`,
          !!fFooter && fFooter.tag === 'a' && fFooter.cls === 'intro-footer__link' && fFooter.text === COPY.viewerLink
            && !!fLast && fLast.world === lastWorld,
          `Tab from ${lastWorld} → ${JSON.stringify(fFooter)}; Shift+Tab → ${JSON.stringify(fLast)}`);
        // Evidence, not a marker: whether the link is inside the viewport at
        // load (TO-VERIFY per the UI-SPEC; the ENTER in-view markers keep
        // precedence if a short viewport scrolls the footer).
        rec.ready.footerLink = await page.evaluate(() => {
          const shell = document.getElementById('title-shell');
          if (shell) shell.scrollTop = 0;
          const a = document.querySelector('.intro-footer__link');
          if (!a) return null;
          const b = a.getBoundingClientRect();
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const r = (n) => Math.round(n * 100) / 100;
          return {
            x: r(b.left), y: r(b.top), w: r(b.width), h: r(b.height), right: r(b.right), bottom: r(b.bottom),
            inView: b.left >= -0.5 && b.top >= -0.5 && b.right <= vw + 0.5 && b.bottom <= vh + 0.5,
          };
        });

        // Reduced motion: no transition, no animation, identical layout.
        const sigA = await page.evaluate(LAYOUT_SIG);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        const rm = await page.evaluate(REDUCED_MOTION);
        const sigB = await page.evaluate(LAYOUT_SIG);
        await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'none' });
        rec.ready.reducedMotion = rm;
        const still = rm.shell && rm.shell.transitionDuration === '0s' && rm.shell.animationName === 'none'
          && rm.button && rm.button.transitionDuration === '0s'
          && rm.hint && rm.hint.transitionDuration === '0s' && rm.hint.animationName === 'none'
          && rm.error && rm.error.transitionDuration === '0s' && rm.error.animationName === 'none';
        mark(`${key}.ready.reducedMotionRespected`, still === true && JSON.stringify(sigA) === JSON.stringify(sigB), `computed=${JSON.stringify(rm)} layoutIdentical=${JSON.stringify(sigA) === JSON.stringify(sigB)}`);
        await page.evaluate(() => { const s = document.getElementById('title-shell'); if (s) s.scrollTop = 0; });
        await shot(page, `${key}-1-ready.png`);

        // ── Loading → Error, twice ───────────────────────────────────────────
        // First pick: the OTHER world (keyboard or mouse, varying by viewport).
        // Second pick: this build's world from the error state, by mouse — the
        // "switch world instead of retrying" path, and the one that proves a
        // stale highlight cannot mark two cards chosen. RETRY then re-links the
        // build's own world.
        const how = ['mouse', 'enter', 'space'][i % 3];
        let liveRegions = null;
        let firstPick = null;
        for (let cycle = 0; cycle < 2; cycle++) {
          const pick = cycle === 0 ? other : world;
          if (cycle === 0) firstPick = pick;
          bundle.mode = 'stall';
          const hitsBefore = bundle.hits.length;
          await page.evaluate(() => window.__audit.arm());
          await pickWorld(page, pick, cycle === 0 ? how : 'mouse');
          const arrived = await until(() => bundle.hits.length >= hitsBefore + 1, 5000);
          await page.evaluate(() => new Promise((r) => setTimeout(r, 0))); // flush the pick task's mutation records
          const live = await page.evaluate(() => window.__audit.report());
          if (cycle === 0) liveRegions = live;
          const tri = await statusTriplet(page);
          const cs = await page.evaluate(CHOSEN_STATE);
          rec.loading[`pick${cycle + 1}`] = {
            world: pick, how: cycle === 0 ? how : 'mouse',
            hint: {
              hidden: tri.atPick.hint.hidden,
              atPick: tri.atPick.hint.rect, atEnd: tri.atEnd.hint.rect, atTop: tri.atTop.hint.rect,
              inViewAtPick: tri.atPick.hint.inView, inViewAtEnd: tri.atEnd.hint.inView, inViewAtTop: tri.atTop.hint.inView,
            },
            statusState: cs.statusState, statusText: cs.statusText, chosen: cs.chosen, disabled: cs.buttons.map((b) => b.disabled && b.ariaDisabled === 'true'),
            liveRegions: live,
          };
          const shown = cs.hintText === COPY.loading && !cs.hintHidden && cs.statusState === 'chosen' && cs.statusText === 'Loading world'
            && cs.buttons.length === expectedButtonCount && cs.buttons.every((b) => b.disabled && b.ariaDisabled === 'true')
            && cs.chosen.length === 1 && cs.chosen[0] === pick;
          mark(`${key}.loading${cycle + 1}.loadingShown`, shown, `hint=${JSON.stringify(cs.hintText)} hidden=${cs.hintHidden} state=${cs.statusState} statusText=${JSON.stringify(cs.statusText)} chosen=${JSON.stringify(cs.chosen)} disabled=${JSON.stringify(cs.buttons)}`);
          mark(`${key}.loading${cycle + 1}.loadingInView`, arrived && inView(tri.atPick.hint) && tri.atPick.hint.hit === true,
            `request arrived=${arrived}; LOADING WORLD ${range(tri.atPick.hint)} in a ${vp.h} px viewport (scrollTop ${tri.atPick.scrollTop})`);
          mark(`${key}.loading${cycle + 1}.pinnedWhileScrolled`, inView(tri.atPick.hint) && inView(tri.atEnd.hint) && inView(tri.atTop.hint)
            && sameRect(tri.atPick.hint, tri.atEnd.hint) && sameRect(tri.atPick.hint, tri.atTop.hint),
            `pick ${range(tri.atPick.hint)} / scrolled ${range(tri.atEnd.hint)} / top ${range(tri.atTop.hint)}`);
          mark(`${key}.loading${cycle + 1}.singleImport`, arrived && bundle.hits.length === hitsBefore + 1 && cs.bootModules === 1,
            `bundle requests=${bundle.hits.length} (expected ${hitsBefore + 1}), #boot-module in DOM=${cs.bootModules}`);
          if (cycle === 0) {
            // Double activation while the import is pending: a double click on
            // the picked button, a click on the other button, a click on the
            // card still. None may start a second import.
            const c1 = await centerOf(page, `button.intro-button[data-world="${pick}"]`);
            await page.mouse.dblclick(c1.x, c1.y);
            const c2 = await centerOf(page, `button.intro-button[data-world="${world}"]`);
            await page.mouse.click(c2.x, c2.y);
            const c3 = await centerOf(page, `.intro-card[data-world="${pick}"] .intro-card__still`);
            await page.mouse.click(c3.x, c3.y);
            await sleep(200);
            const cs2 = await page.evaluate(CHOSEN_STATE);
            const extraRequests = bundle.hits.length - (hitsBefore + 1);
            rec.loading.doubleClick = { extraClicks: 3, extraRequests, bootModulesAdded: cs2.bootModulesAdded, bootModulesMax: cs2.bootModulesMax, state: cs2.statusState };
            mark(`${key}.loading1.doubleClickSafe`, extraRequests === 0 && cs2.bootModulesAdded === 1 && cs2.bootModulesMax === 1 && cs2.statusState === 'chosen', JSON.stringify(rec.loading.doubleClick));

            // One pick, one announcement: exactly one live region changed, and
            // it is #boot-status (the hint carries no live region of its own).
            rec.loading.liveRegions = liveRegions;
            mark(`${key}.loading1.announcedOnce`, Array.isArray(liveRegions) && liveRegions.length === 1 && liveRegions[0].id === 'boot-status' && cs.hintIsLiveRegion === false,
              `live regions mutated by the pick: ${JSON.stringify(liveRegions)}; hint is a live region: ${cs.hintIsLiveRegion}`);

            // Chosen card: colour alone is no cue under forced colors — the
            // choice must be painted as a shape outside the border box, and
            // only on the one chosen card.
            const normal = await chosenCue(page);
            rec.loading.chosenCue = { normal: { bandPainted: normal.bandPainted, chosenBorder: normal.chosen && normal.chosen.borderColor, otherBorder: (normal.others[0] || {}).borderColor } };
            await page.emulateMedia({ forcedColors: 'active' });
            const fc = await chosenCue(page);
            await shot(page, `${key}-2-loading-forced-colors.png`);
            await page.emulateMedia({ forcedColors: 'none' });
            rec.loading.chosenCue.forcedColors = { chosen: fc.chosen && { outlineStyle: fc.chosen.outlineStyle, outlineWidth: fc.chosen.outlineWidth, outlineColor: fc.chosen.outlineColor }, otherOutlines: fc.otherOutlines, band: fc.band, ref: fc.ref, bandPainted: fc.bandPainted };
            mark(`${key}.loading1.chosenPerceivableInForcedColors`, !!fc.chosen && fc.chosen.outlineStyle === 'solid' && parseFloat(fc.chosen.outlineWidth) >= 2
              && fc.bandPainted === true && fc.otherOutlines.length === expectedButtonCount - 1 && fc.otherOutlines.every((o) => o === 'none'),
            `chosen card outline=${JSON.stringify(rec.loading.chosenCue.forcedColors.chosen)}, band pixel=${JSON.stringify(fc.band)} background=${JSON.stringify(fc.ref)}, other card outline=${JSON.stringify(fc.otherOutlines)}`);
            await shot(page, `${key}-2-loading.png`);
          }

          // Fail the held request → Error.
          const failed = releaseHeld('fail');
          const errored = await until(async () => (await shellState(page)) === 'error', 15000);
          const etri = await statusTriplet(page);
          const es = await page.evaluate(ERROR_STATE);
          const erec = {
            heldFailed: failed, state: es.statusState, scrollTopAtPick: etri.atPick.scrollTop,
            heading: { atPick: etri.atPick.heading.rect, atEnd: etri.atEnd.heading.rect, atTop: etri.atTop.heading.rect, inViewAtPick: etri.atPick.heading.inView, inViewAtEnd: etri.atEnd.heading.inView, inViewAtTop: etri.atTop.heading.inView },
            retry: { atPick: etri.atPick.retry.rect, inViewAtPick: etri.atPick.retry.inView, hit: etri.atPick.retry.hit },
            errorBox: { atPick: etri.atPick.error.rect, atEnd: etri.atEnd.error.rect, atTop: etri.atTop.error.rect },
            activeElement: es.active,
          };
          if (cycle === 0) rec.error.first = erec; else rec.error.second = erec;
          const shownErr = !es.errorHidden && es.errorRole === 'alert' && es.heading === COPY.errorHeading && es.body === COPY.errorBody && es.retry === COPY.retry
            && es.hintHidden && es.statusState === 'error' && es.buttons.length === expectedButtonCount && es.buttons.every((b) => !b.disabled && b.ariaDisabled === null);
          mark(`${key}.error${cycle + 1}.errorShown`, shownErr && errored,
            `state=${es.statusState} hidden=${es.errorHidden} role=${es.errorRole} heading=${JSON.stringify(es.heading)} hintHidden=${es.hintHidden} buttons=${JSON.stringify(es.buttons)}`);
          mark(`${key}.error${cycle + 1}.headingInView`, inView(etri.atPick.heading), `LINK FAILED ${range(etri.atPick.heading)} in a ${vp.h} px viewport (scrollTop ${etri.atPick.scrollTop})`);
          mark(`${key}.error${cycle + 1}.retryInView`, inView(etri.atPick.retry) && etri.atPick.retry.hit === true, `RETRY ${range(etri.atPick.retry)} in a ${vp.h} px viewport, hit-testable=${etri.atPick.retry.hit}`);
          mark(`${key}.error${cycle + 1}.retryFocused`, !!es.active && es.active.cls === 'intro-retry' && es.active.text === COPY.retry, `document.activeElement=${JSON.stringify(es.active)}`);
          const ring = await ringPainted(page, '.intro-retry');
          if (cycle === 0) rec.error.retryFocusRing = ring;
          mark(`${key}.error${cycle + 1}.retryFocusRingPainted`, ring.painted === true, `outline ${ring.outlineStyle} ${ring.outlineWidth || ''}, band=${JSON.stringify(ring.on)} gap=${JSON.stringify(ring.ref)}`);
          mark(`${key}.error${cycle + 1}.pinnedWhileScrolled`, inView(etri.atPick.error) && inView(etri.atEnd.error) && inView(etri.atTop.error)
            && sameRect(etri.atPick.error, etri.atEnd.error) && sameRect(etri.atPick.error, etri.atTop.error)
            && inView(etri.atEnd.retry) && etri.atEnd.retry.hit === true && inView(etri.atTop.retry) && etri.atTop.retry.hit === true,
            `pick ${range(etri.atPick.error)} / scrolled ${range(etri.atEnd.error)} / top ${range(etri.atTop.error)}`);
          if (cycle === 0) {
            // RETRY's focus ring under forced colors — measured on the focus
            // showError() gave it, before any key of ours moves that focus.
            await page.emulateMedia({ forcedColors: 'active' });
            const ringFc = await ringPainted(page, '.intro-retry');
            await shot(page, `${key}-3-error-forced-colors.png`);
            await page.emulateMedia({ forcedColors: 'none' });
            rec.error.retryFocusRingForcedColors = ringFc;
            mark(`${key}.error1.retryFocusRingInForcedColors`, ringFc.painted === true, `outline ${ringFc.outlineStyle} ${ringFc.outlineWidth || ''}, band=${JSON.stringify(ringFc.on)} gap=${JSON.stringify(ringFc.ref)}`);
            // Focus order around RETRY: with RETRY focused, Shift+Tab steps
            // back over the MAP VIEWER footer link to the last ENTER button,
            // and two Tabs return to RETRY (the footer link is the only new
            // stop between them; the roving handler never intercepts Tab).
            const f0 = await page.evaluate(FOCUS);
            await page.keyboard.press('Shift+Tab');
            const back1 = await page.evaluate(FOCUS);
            await page.keyboard.press('Shift+Tab');
            const back2 = await page.evaluate(FOCUS);
            await page.keyboard.press('Tab');
            await page.keyboard.press('Tab');
            const fwd = await page.evaluate(FOCUS);
            rec.error.tabOrder = {
              start: f0 && f0.cls,
              back1: back1 && (back1.cls || back1.world),
              back2: back2 && back2.world,
              forward: fwd && fwd.cls,
            };
            mark(`${key}.error1.tabOrderFromRetry`, !!f0 && f0.cls === 'intro-retry'
              && !!back1 && back1.cls === 'intro-footer__link'
              && !!back2 && back2.world === buttonWorlds[buttonWorlds.length - 1]
              && !!fwd && fwd.cls === 'intro-retry',
              `before the keys activeElement=${JSON.stringify(f0)}; Shift+Tab→${JSON.stringify(back1)} Shift+Tab→${JSON.stringify(back2)} Tab,Tab→${JSON.stringify(fwd)} (last ENTER button is ${buttonWorlds[buttonWorlds.length - 1]})`);
            // The re-enabled ENTER buttons stay reachable: no control is trapped
            // under the docked alert.
            const ereach = await page.evaluate(REACHABILITY);
            rec.error.reachable = ereach.map((r) => ({ world: r.world, inView: r.inView, hit: r.hit }));
            mark(`${key}.error1.enterButtonsReachable`, ereach.length === expectedButtonCount && ereach.every((r) => r.inView && r.hit), JSON.stringify(rec.error.reachable));
            await shot(page, `${key}-3-error.png`);
          }
        }

        // ── Recover: unblock, activate RETRY ─────────────────────────────────
        bundle.mode = 'pass';
        const addedBefore = await page.evaluate(() => window.__audit.bootModulesAdded);
        const hitsBefore = bundle.hits.length;
        const activeBefore = await page.evaluate(FOCUS);
        if (i % 2 === 1) await page.keyboard.press('Enter'); // RETRY is focused
        else { const c = await centerOf(page, '.intro-retry'); await page.mouse.click(c.x, c.y); }
        // No new request within 10 s means the activation never reached the
        // loader: fail fast instead of waiting out a handoff that cannot come.
        const requested = await until(() => bundle.hits.length > hitsBefore, 10000);
        const detached = requested
          ? await page.waitForFunction(() => !document.getElementById('title-shell'), null, { timeout: 90000 }).then(() => true).catch(() => false)
          : false;
        const mapSeen = await until(() => (bundle.mapHits[world] || 0) >= 1, 20000);
        await sleep(250);
        const fin = await page.evaluate(() => ({
          added: window.__audit.bootModulesAdded, max: window.__audit.bootModulesMax, handoffSeen: window.__audit.handoffSeen,
          shells: document.querySelectorAll('#title-shell').length, canvases: document.querySelectorAll('canvas').length,
        }));
        rec.recover = {
          how: i % 2 === 1 ? 'Enter on focused RETRY' : 'mouse click on RETRY', activeBefore: activeBefore && `${activeBefore.tag}.${activeBefore.cls}`,
          newBundleRequests: bundle.hits.length - hitsBefore, newBootModules: fin.added - addedBefore, bootModulesMax: fin.max,
          handoffStatusSeen: fin.handoffSeen, shells: fin.shells, mapRequests: bundle.mapHits, canvases: fin.canvases,
        };
        mark(`${key}.recover.oneNewImport`, bundle.hits.length === hitsBefore + 1 && fin.added === addedBefore + 1 && fin.max === 1, JSON.stringify(rec.recover));
        mark(`${key}.recover.handedOff`, detached && fin.shells === 0 && fin.handoffSeen === true, JSON.stringify(rec.recover));
        mark(`${key}.recover.mapRequested`, mapSeen, `maps/<world>/map.json requests after the retry: ${JSON.stringify(bundle.mapHits)} (expected /maps/${world}/map.json)`);
        // Regression (2026-12-06 browser report): the shell page linked no game
        // stylesheet, so the booted game rendered as unstyled white DOM — every
        // marker passed anyway. The loader now injects index-EZerhYt4.css at
        // importOnce; assert it is present, loaded, and the canvas it lays out
        // actually covers the viewport. Marker-only gates cannot see this class
        // of failure; geometry can.
        await page.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 30000 }).catch(() => {});
        const styled = await page.evaluate(() => {
          const link = document.getElementById('game-stylesheet');
          const c = document.querySelector('canvas');
          const r = c ? c.getBoundingClientRect() : null;
          let sheet = false;
          try { sheet = !!(link && link.sheet); } catch { sheet = false; }
          return { link: !!link, href: link && link.getAttribute('href'), sheet, cw: r ? r.width : 0, ch: r ? r.height : 0, vw: window.innerWidth, vh: window.innerHeight };
        }).catch(() => null);
        rec.recover.styled = styled;
        mark(`${key}.recover.gameStylesheetApplied`, !!styled && styled.link === true && /index-EZerhYt4\.css/.test(styled.href || '') && styled.sheet === true, JSON.stringify(styled));
        mark(`${key}.recover.canvasCoversViewport`, !!styled && styled.cw >= styled.vw * 0.9 && styled.ch >= styled.vh * 0.9, JSON.stringify(styled));
        // Resize refit (2026-12-06 browser report): the bundle registers its
        // resize handler late in boot, so a resize during loading left the
        // canvas at its boot size forever. The loader shim re-dispatches
        // resize until sizes agree. Prove it on the first viewport only:
        // grow the window and require the canvas to follow.
        if (i === 0) {
          await page.setViewportSize({ width: 1920, height: 900 }).catch(() => {});
          // The bundle handler registers late in boot; the shim re-dispatches
          // resize every 500ms, so poll for the refit rather than sleeping.
          await page.waitForFunction(() => {
            const c = document.querySelector('canvas');
            if (!c) return false;
            const r = c.getBoundingClientRect();
            return r.width >= window.innerWidth * 0.9 && r.height >= window.innerHeight * 0.9;
          }, null, { timeout: 45000 }).catch(() => {});
          await page.waitForTimeout(400);
          const resized = await page.evaluate(() => {
            const c = document.querySelector('canvas');
            const r = c ? c.getBoundingClientRect() : null;
            return { cw: r ? r.width : 0, ch: r ? r.height : 0, vw: window.innerWidth, vh: window.innerHeight };
          }).catch(() => null);
          rec.recover.resized = resized;
          mark(`${key}.recover.canvasRefitsOnResize`, !!resized && resized.cw >= resized.vw * 0.9 && resized.ch >= resized.vh * 0.9, JSON.stringify(resized));
          await page.setViewportSize({ width: rec.viewportW || 1280, height: rec.viewportH || 720 }).catch(() => {});
        }
      } finally {
        rec.pageErrors = pageErrors;
        await page.close().catch(() => {});
      }
    }
  } finally {
    try { if (browser) await browser.close(); } catch { /* already gone */ }
    try { if (chromeProc) chromeProc.kill(); } catch { /* already gone */ }
    await new Promise((resolve) => { server.close(resolve); if (server.closeAllConnections) server.closeAllConnections(); });
    await sleep(300);
    try { if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true }); } catch { /* Chrome still releasing the profile */ }
    clearTimeout(watchdog);
  }

  for (const rec of out.viewports) {
    rec.pass = Object.keys(out.markers).filter((k) => k.startsWith(`${rec.viewport}.`)).every((k) => out.markers[k] === true);
  }
  out.bundleRequests = { total: bundle.hits.length, held: bundle.hits.filter((h) => h.mode === 'stall').length };

  out.verdict = out.failedMarkers.length ? 'FAIL' : 'PASS';
  out.ok = out.verdict === 'PASS';
  out.durationMs = Date.now() - started;
  console.log(JSON.stringify(out, null, 2));
  // Node 26 on Windows: a bare process.exit() right after the CDP sockets close
  // can abort with 0xC0000409 (see tools/run-verify-gate.js). Set the code and
  // let the loop drain; the guard forces the same code if anything holds it.
  process.exitCode = out.ok ? 0 : 1;
  const guard = setTimeout(() => process.exit(process.exitCode), 2000);
  guard.unref();
})().catch((e) => {
  console.error('HARNESS ERROR:', e);
  process.exit(2);
});

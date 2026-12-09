#!/usr/bin/env node
/**
 * SUKODA UI lint — keeps the portal in one voice.
 *
 * Counts drift per check per file and compares against scripts/ui-lint.baseline.json.
 * A count may only go down. A higher count in any file fails the build and names
 * the file; a lower count is written back so the ratchet tightens.
 *
 *   node scripts/ui-lint.js            # check
 *   node scripts/ui-lint.js --update   # accept current counts (only after a deliberate, reviewed sweep)
 *
 * Checks:
 *   hex        raw #RRGGBB in HTML (tokens live in assets/css/main.css)
 *   px         arbitrary font sizes text-[Npx] (scale: text-xs/sm/base, serif lg/xl/2xl/3xl, .eyebrow)
 *   eyebrow    hand-rolled caps labels (text-[10|11px] … uppercase) instead of .eyebrow
 *   emptyEn    lang === 'et' ? '…' : ''  — Estonian without English (hard zero)
 *   ternary    inline lang === 'et' ? … : … — binary, cannot carry ru; new strings use T + t() (ratchet)
 *   etOnlyCore { et: '…' } without en: in functions/lib/haldus-core.js (hard zero)
 *   noRuCore   et: '…', en: '…' without ru: (and every later language of the list) in haldus-core.js (ratchet)
 *
 * The app's one look (portal-html.mdc "One look"), counted inside class values only, so a stylesheet,
 * a comment or the class's own definition never counts:
 *   oldControl retired buttons, links, docks and the account circle (.p-btn*, .h-link*, .p-sheet-btn …)
 *   oldField   the desk's underlined fields (.h-label, .h-input, .h-select) instead of .p-field + .eyebrow
 *   handLink   a hand-rolled underlined link instead of .p-link / .p-text-link
 *   handLogo   a hand-set serif logo instead of .w-logo
 *   smallIcon  a 40 px icon button (w-10 h-10); touch targets are 44 px
 */
const fs = require('fs');
const path = require('path');
const { CODES } = require('../functions/lib/keeled');

const ROOT = path.join(__dirname, '..');
const BASELINE = path.join(__dirname, 'ui-lint.baseline.json');
const PAGES = ['index.html', 'koduomanikule.html', 'minu.html', 'haldus.html', 'lunasta.html', 'kaart.html', 'admin.html'];
const CORE = 'functions/lib/haldus-core.js';
// The app: the resident app (half of it is markup in assets/js/minu/*.js), the desk, the redeem page and the store shells.
// kaart.html and 404.html are web pages, but they borrow the retired buttons, so the classes cannot be deleted before them.
const APP = ['minu.html', 'haldus.html', 'lunasta.html', 'public/app.html', 'public/too.html', 'kaart.html', '404.html',
  ...fs.readdirSync(path.join(ROOT, 'assets/js/minu')).filter((f) => f.endsWith('.js')).map((f) => `assets/js/minu/${f}`)];

// noRuCore asks a catalogue entry for every language of the list after et and en (functions/lib/keeled.js). With et, en,
// ru it is `(?!,\s*ru:)`, as it always was; the name stays so scripts/ui-lint.baseline.json keeps its keys.
const LATER = CODES.filter((c) => c !== 'et' && c !== 'en');
const ALL_LATER = LATER.map((c, i) => (i < LATER.length - 1 ? String.raw`,\s*${c}:\s*'[^']*'` : String.raw`,\s*${c}:`)).join('');

const CHECKS = {
  hex: { files: PAGES, re: /#[0-9A-Fa-f]{6}\b/g, hint: 'use a token from assets/css/main.css (border-line, border-line-strong, text-muted-light)' },
  px: { files: PAGES, re: /\btext-\[[0-9.]+px\]/g, hint: 'use text-xs / text-sm / text-base or class="eyebrow"' },
  eyebrow: { files: PAGES, re: /text-\[1[01]px\][^"]*\buppercase\b|\buppercase\b[^"]*text-\[1[01]px\]/g, hint: 'use class="eyebrow"' },
  emptyEn: { files: PAGES, re: /lang === 'et' \? '[^']+' : ''/g, hint: 'add the English text' },
  ternary: { files: PAGES, re: /lang === 'et' \?/g, hint: "new strings go through T = { key: { et, en, ru } } and t('key') — see portal-html.mdc" },
  etOnlyCore: { files: [CORE], re: /\{\s*et:\s*'[^']*'\s*\}/g, hint: 'add en: next to et:' },
  noRuCore: { files: [CORE], re: new RegExp(String.raw`et:\s*'[^']*',\s*en:\s*'[^']*'(?!${ALL_LATER})`, 'g'), hint: `add ${LATER.join(', ')} next to en: — every language of functions/lib/keeled.js on the resident side` },
  oldControl: { files: APP, classes: true, re: /(?<![\w-])(?:p-btn-2|p-btn-sm|p-btn-wrap|p-btn|p-cta|h-link-accent|h-link|h-wish-btn|p-sheet-btn|h-dock-btn|h-has-dock|h-dock|h-account)(?![\w-])/g, hint: 'use .p-go, .p-go-2, .p-link, .p-dock or .p-icon-btn (portal-html.mdc "One look")' },
  oldField: { files: APP, classes: true, re: /(?<![\w-])(?:h-label|h-input|h-select)(?![\w-])/g, hint: 'use .p-field or .p-area with an .eyebrow label' },
  handLink: { files: APP, classes: true, re: /\bunderline underline-offset-4\b/g, hint: 'use .p-link for an action or .p-text-link inside a sentence' },
  handLogo: { files: APP, classes: true, re: /tracking-\[0\.08em\]/g, hint: 'use .w-logo' },
  smallIcon: { files: APP, re: /<button\b[^>]*\bw-10 h-10\b/g, hint: 'icon buttons are 44 px: .p-icon-btn' },
};

function read(rel) {
  const p = path.join(ROOT, rel);
  return fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
}

function lineOf(text, index) {
  return text.slice(0, index).split('\n').length;
}

/** Every class value with its offset: class="…", :class="…" and x-bind:class="…", also inside JS template strings */
function classValues(text) {
  const out = [];
  const re = /(?:^|[^\w:-])(?:x-bind:class|:class|class)="([^"]*)"/g;
  let m;
  while ((m = re.exec(text))) out.push({ value: m[1], index: m.index + m[0].length - m[1].length - 1 });
  return out;
}

/** → { check: { file: count } }, plus matches[check][file] = ['file:line  snippet', …] */
function run() {
  const counts = {};
  const matches = {};
  for (const [name, check] of Object.entries(CHECKS)) {
    counts[name] = {};
    matches[name] = {};
    for (const rel of check.files) {
      const text = read(rel);
      if (!text) continue;
      const re = new RegExp(check.re.source, check.re.flags);
      let m;
      let n = 0;
      const list = [];
      for (const span of check.classes ? classValues(text) : [{ value: text, index: 0 }]) {
        re.lastIndex = 0;
        while ((m = re.exec(span.value))) {
          n++;
          list.push(`${rel}:${lineOf(text, span.index + m.index)}  ${m[0].slice(0, 70)}`);
        }
      }
      if (n) { counts[name][rel] = n; matches[name][rel] = list; }
    }
  }
  return { counts, matches };
}

function total(perFile) {
  return Object.values(perFile).reduce((a, b) => a + b, 0);
}

function main() {
  const update = process.argv.includes('--update');
  const { counts, matches } = run();
  const baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : null;

  if (!baseline || update) {
    fs.writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
    const summary = Object.fromEntries(Object.entries(counts).map(([k, v]) => [k, total(v)]));
    console.log(`ui-lint: baseline ${baseline ? 'updated' : 'created'}`, summary);
    return;
  }

  let failed = false;
  let tightened = false;
  for (const [name, perFile] of Object.entries(counts)) {
    const was = baseline[name] || {};
    const files = new Set([...Object.keys(perFile), ...Object.keys(was)]);
    const grew = [];
    for (const f of files) {
      const now = perFile[f] || 0;
      const before = was[f] || 0;
      if (now > before) grew.push({ f, now, before });
      else if (now < before) tightened = true;
    }
    const nowTotal = total(perFile);
    const wasTotal = total(was);
    if (grew.length) {
      failed = true;
      console.error(`✗ ${name}: ${nowTotal} (baseline ${wasTotal}) — ${CHECKS[name].hint}`);
      for (const g of grew) {
        console.error(`    ${g.f}: ${g.now} (was ${g.before}) — last hits in this file:`);
        for (const s of (matches[name][g.f] || []).slice(-3)) console.error(`      ${s}`);
      }
    } else if (nowTotal < wasTotal) {
      console.log(`✓ ${name}: ${nowTotal} (was ${wasTotal}) — baseline tightened`);
    } else {
      console.log(`· ${name}: ${nowTotal}`);
    }
  }
  if (failed) {
    console.error('\nui-lint: new drift introduced. Fix it, or run with --update only after a deliberate, reviewed sweep.');
    process.exit(1);
  }
  if (tightened) fs.writeFileSync(BASELINE, JSON.stringify(counts, null, 2) + '\n');
  console.log('ui-lint: ok');
}

if (require.main === module) main();
module.exports = { run, CHECKS };

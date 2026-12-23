/**
 * The one language list (functions/lib/keeled.js): who reads it, the first language a visitor sees, and one parity
 * test over every surface: each language of the list after et has every text et has, with the same {placeholders}.
 * Plan: docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 4.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const keeled = require('../lib/keeled');
const core = require('../lib/haldus-core');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const OTHER = keeled.CODES.filter((c) => c !== 'et');
const FIRST_LANGUAGE = JSON.parse(read('functions/test/fixtures/first-language.json')).cases;

test('the list is et, en, ru and es, each named in itself with its Intl locale', () => {
  assert.deepEqual(keeled.LANGUAGES, [
    { code: 'et', name: 'Eesti', locale: 'et-EE' },
    { code: 'en', name: 'English', locale: 'en-GB' },
    { code: 'ru', name: 'Русский', locale: 'ru-RU' },
    { code: 'es', name: 'Español', locale: 'es-ES' },
  ]);
  assert.deepEqual(keeled.CODES, ['et', 'en', 'ru', 'es']);
  assert.equal(keeled.localeOf('es'), 'es-ES');
  assert.equal(keeled.localeOf('pt'), 'et-EE', 'a code outside the list reads as Estonian, as langOf does');
});

test('the first language: chosen before, then ?lang, then Estonian in the Tallinn zone, then the browser, then English', () => {
  const f = keeled.firstLanguage;
  // The cases live in a file the app's test reads too (mobile/test/languages_test.dart)
  for (const { want, ...input } of FIRST_LANGUAGE) assert.equal(f(input), want, JSON.stringify(input));
  assert.equal(f(), 'en', 'no input');
  assert.equal(f({}), 'en');
});

test('browserLanguage reads the stored choice, the link, the browser languages and the zone of the window it gets', () => {
  const win = (over = {}) => ({
    localStorage: { getItem: (k) => (k === 'sukoda_lang' ? over.stored || null : null) },
    location: { search: over.search || '' },
    navigator: { languages: over.languages || [], language: over.language || '' },
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: over.zone || 'UTC' }) }) },
  });
  assert.equal(keeled.browserLanguage(win({ zone: 'Europe/Tallinn', languages: ['en-US'] })), 'et');
  assert.equal(keeled.browserLanguage(win({ zone: 'Europe/Madrid', languages: ['es-ES', 'en'] })), 'es');
  assert.equal(keeled.browserLanguage(win({ zone: 'America/Sao_Paulo', languages: ['pt-BR', 'en'] })), 'en');
  assert.equal(keeled.browserLanguage(win({ zone: 'Europe/Riga', language: 'ru-RU' })), 'ru');
  assert.equal(keeled.browserLanguage(win({ zone: 'Europe/Tallinn', search: '?kutse=ab&lang=ru' })), 'ru');
  assert.equal(keeled.browserLanguage(win({ stored: 'en', zone: 'Europe/Tallinn', search: '?lang=ru' })), 'en');
  const privateMode = { ...win({ zone: 'Europe/Tallinn' }), localStorage: { getItem() { throw new Error('SecurityError'); } } };
  assert.equal(keeled.browserLanguage(privateMode), 'et');
  assert.equal(keeled.browserLanguage({}), 'en', 'a window with nothing in it');
});

test('the server takes its languages from the list: langOf and pick fall back to Estonian outside it', () => {
  assert.deepEqual(core.LANGS, keeled.CODES);
  assert.equal(core.langOf('es'), 'es');
  assert.equal(core.langOf('pt'), 'et', 'pt is not in the list yet');
  assert.equal(core.langOf({ lang: 'ru' }), 'ru');
  assert.equal(core.langOf({ lang: 'xx' }), 'et');
  assert.equal(core.langOf(undefined), 'et');
  assert.equal(core.pick({ et: 'Tere', en: 'Hello', ru: 'Здравствуйте' }, 'ru'), 'Здравствуйте');
  assert.equal(core.pick({ et: 'Tere', en: 'Hello', es: 'Hola' }, 'es'), 'Hola');
  assert.equal(core.pick({ et: 'Tere', en: 'Hello', pt: 'Olá' }, 'pt'), 'Tere');
  assert.equal(core.pick({ et: 'Tere', ru: ' ' }, 'ru'), 'Tere');
});

test('every page reads the one list: no page or script keeps its own et, en, ru', () => {
  const main = read('assets/js/main.js');
  assert.match(main, /import \{ LANGUAGES, browserLanguage \} from '\.\.\/\.\.\/functions\/lib\/keeled\.js';/);
  // Set before Alpine starts (a microtask after this module), so each page's component reads them when Alpine creates it
  assert.ok(main.indexOf('window.SUKODA_LANGS = LANGUAGES;') < main.indexOf('queueMicrotask(() => Alpine.start())'));
  assert.ok(main.indexOf('window.SUKODA_FIRST_LANG = () => browserLanguage(window);') < main.indexOf('queueMicrotask(() => Alpine.start())'));
  // Vite turns the CommonJS list into a module, as it does with qr.js
  assert.match(read('vite.config.js'), /CJS_FOR_BROWSER = \['\/functions\/lib\/qr\.js', '\/functions\/lib\/keeled\.js', '\/functions\/lib\/aadress\.js', '\/functions\/lib\/riik\.js', '\/functions\/lib\/us-sonad\.js'\]/);
  assert.match(read('assets/js/kuupaev.mjs'), /import \{ localeOf \} from '\.\.\/\.\.\/functions\/lib\/keeled\.js';/);
  assert.match(read('assets/js/kaart.js'), /lang: browserLanguage\(window\),\n\s+langs: LANGUAGES,/);

  const pages = ['haldus.html', 'minu.html', 'lunasta.html', 'index.html', 'koduomanikule.html', '404.html', 'kaart.html',
    'privaatsus.html', 'tingimused.html', 'assets/js/kaart.js', 'assets/js/main.js', 'assets/js/minu/minu.js'];
  for (const rel of pages) {
    const src = read(rel);
    assert.doesNotMatch(src, /\[\s*'et',\s*'en',\s*'ru'\s*\]/, `${rel} keeps its own list`);
    assert.doesNotMatch(src, /\{ code: 'et', name: 'Eesti' \}/, `${rel} keeps its own rows`);
    assert.doesNotMatch(src, /localStorage\.getItem\('sukoda_lang'\) \|\| 'et'/, `${rel} skips the first-language rule`);
    // The two legal pages are written in et and en only, so their two buttons stay (any other language reads English)
    if (!/privaatsus|tingimused/.test(rel)) assert.doesNotMatch(src, /@click="lang = '(et|en|ru)'/, `${rel} writes a language button by hand`);
  }
  for (const rel of ['privaatsus.html', 'tingimused.html']) {
    assert.match(read(rel), /x-data="\{ lang: window\.SUKODA_FIRST_LANG\(\) === 'et' \? 'et' : 'en' \}"/, rel);
  }
  for (const rel of ['haldus.html', 'minu.html', 'lunasta.html', 'index.html', 'koduomanikule.html', '404.html']) {
    const src = read(rel);
    assert.match(src, /lang: window\.SUKODA_FIRST_LANG\(\),|this\.lang = window\.SUKODA_FIRST_LANG\(\);/, `${rel} first language`);
    assert.match(src, /langs: window\.SUKODA_LANGS,/, `${rel} list`);
  }
  // The desk fills each language after et and en from its own file
  // Every file is loaded before main.js, which reads them
  const later = keeled.CODES.filter((c) => c !== 'et' && c !== 'en');
  for (const code of later) {
    const name = 'haldus' + code.charAt(0).toUpperCase() + code.slice(1);
    assert.match(read(`assets/js/haldus-${code}.js`), new RegExp(`window\\.SUKODA_HALDUS_LANG\\.${code} = ${name};`));
  }
  assert.equal((read('haldus.html').match(/Object\.entries\(window\.SUKODA_HALDUS_LANG \|\| \{\}\)/g) || []).length, 2);
  const loaders = later.map((code) => `<script type="module" src="\\/assets\\/js\\/haldus-${code}\\.js"><\\/script>\\s*`).join('');
  assert.match(read('haldus.html'), new RegExp(loaders + '<script type="module" src="\\/assets\\/js\\/main\\.js"><\\/script>'));
});

test('the store shells keep a copy of the list and the first-language rule, the same as functions/lib/keeled.js', () => {
  const app = read('public/app.js');
  const list = app.match(/var LANGUAGES = (\[[\s\S]*?\n {2}\]);/);
  assert.ok(list, 'LANGUAGES not found in public/app.js');
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInNewContext('(' + list[1] + ')'))), keeled.LANGUAGES);
  const fn = app.match(/\n {2}(function firstLanguage\(o\) \{[\s\S]*?\n {2}\})\n/);
  assert.ok(fn, 'firstLanguage not found in public/app.js');
  const copy = vm.runInNewContext(`var LANGS = ${JSON.stringify(keeled.CODES)}; (${fn[1]})`);
  for (const { want, ...o } of FIRST_LANGUAGE) assert.equal(copy(o), want, JSON.stringify(o));
  for (const page of ['public/app.html', 'public/too.html']) {
    const rows = [...read(page).matchAll(/data-lang="(\w+)" lang="(\w+)"><span>([^<]+)<\/span>/g)].map((m) => ({ code: m[1], tag: m[2], name: m[3] }));
    assert.deepEqual(rows, keeled.LANGUAGES.map((l) => ({ code: l.code, tag: l.code, name: l.name })), page);
  }
});

test('the app language list is keeled.js', () => {
  // mobile/lib/languages.dart copies the list; its firstLanguage reads the same fixture in the app's own test
  const src = read('mobile/lib/languages.dart');
  const rows = [...src.matchAll(/Language\('(\w+)', '([^']+)', '([\w-]+)'\)/g)].map((m) => ({ code: m[1], name: m[2], locale: m[3] }));
  assert.deepEqual(rows, keeled.LANGUAGES);
  // A row in another shape would slip past the pattern: every `Language(` but the constructor is a row it read
  assert.equal(src.match(/\bLanguage\(/g).length - 1, rows.length, 'a row of languages.dart the pattern cannot read');
});

test('an app text with a web key is the web\'s text in every language', () => {
  // shell.* is public/app.js, desk.* the desk, home.* the resident app; push.* the card of public/push.js, app.* belongs to the app alone
  const web = { shell: shellRows(), desk: deskRows(), home: residentRows(), push: pushRows() };
  const differ = [];
  for (const [key, row] of Object.entries(appRows())) {
    const [ns, name] = key.split('.');
    if (ns === 'app') continue;
    assert.ok(web[ns], `${key}: unknown surface ${ns}`);
    assert.ok(web[ns][name], `${key}: no such key on the web`);
    for (const code of keeled.CODES) if (row[code] !== web[ns][name][code]) differ.push(`${key}.${code}: ${row[code]} / ${web[ns][name][code]}`);
  }
  assert.deepEqual(differ, []);
});

// ---- One parity test over every surface ----

const holes = (s) => [...new Set(String(s).match(/\{\w+\}/g) || [])].sort().join(' ');

/** Problems of one surface: `rows` is { key: { et, en, ru, … } }; a row without a string et is not a text */
function parity(surface, rows) {
  const out = [];
  for (const [k, row] of Object.entries(rows)) {
    if (!row || typeof row.et !== 'string') continue;
    for (const code of OTHER) {
      const v = row[code];
      if (typeof v !== 'string') { out.push(`${surface} ${k}.${code} missing`); continue; }
      if (row.et.trim() && !v.trim()) { out.push(`${surface} ${k}.${code} empty`); continue; }
      if (holes(v) !== holes(row.et)) out.push(`${surface} ${k}.${code} placeholders ${holes(row.et) || '-'} / ${holes(v) || '-'}`);
    }
  }
  return out;
}

/** The desk dictionary as the page builds it: COPY in haldus.html (et, en) plus assets/js/haldus-<code>.js per language */
function deskRows() {
  const html = read('haldus.html');
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(html.slice(html.indexOf('const COPY = {'), html.indexOf('const MONTHS =')).replace('const COPY =', 'this.COPY ='), sandbox);
  const rows = sandbox.COPY;
  for (const code of OTHER) {
    const rel = `assets/js/haldus-${code}.js`;
    if (!fs.existsSync(path.join(root, rel))) continue;
    const file = {};
    vm.runInNewContext(read(rel).replace(/^export\s+const\s+\w+\s*=/m, 'this.D =').replace(/if\s*\(typeof window[\s\S]*$/m, ''), file);
    for (const [k, v] of Object.entries(file.D)) if (rows[k]) rows[k][code] = v;
  }
  return rows;
}

/** The resident dictionary as the browser merges it: the served kodu.js, dict.js, telli.js and minu.js */
function residentRows() {
  const dict = {};
  const sandbox = { dict, add(partial) { Object.assign(dict, partial); } };
  vm.createContext(sandbox);
  vm.runInContext(read('public/assets/js/minu/kodu.js'), sandbox);
  vm.runInContext(read('assets/js/minu/dict.js')
    .replace(/^export\s+const\s+dict\s*=/m, 'Object.assign(dict,')
    .replace(/\};\s*export\s+function\s+add[\s\S]*$/m, '});'), sandbox);
  for (const rel of ['assets/js/minu/telli.js', 'assets/js/minu/minu.js']) {
    const raw = read(rel).replace(/^import\s+[^\n]+$/gm, '');
    vm.runInContext(raw.slice(0, raw.indexOf('\n});') + 4), sandbox);
  }
  return { ...(sandbox.SUKODA_MINU && sandbox.SUKODA_MINU.dict), ...sandbox.dict };
}

/** The texts of the store app, one file: { key: { et, en, ru } } */
function appRows() {
  return JSON.parse(read('mobile/assets/texts.json'));
}

/** The T of public/app.js, the sign-in shell the store app ports */
function shellRows() {
  const m = read('public/app.js').match(/var T = (\{[\s\S]*?\n {2}\});/);
  assert.ok(m, 'T not found in public/app.js');
  return vm.runInNewContext('(' + m[1] + ')');
}

/** The T of public/push.js, the notification card of both apps */
function pushRows() {
  const m = read('public/push.js').match(/var T = (\{[\s\S]*?\n {2}\});/);
  assert.ok(m, 'T not found in public/push.js');
  return vm.runInNewContext('(' + m[1] + ')');
}

/** A web page's T, from its component as Alpine creates it */
function pageRows(rel, factory) {
  const html = read(rel);
  const source = html.slice(html.indexOf(`function ${factory}()`), html.lastIndexOf('</script>'));
  const sandbox = { window: { SUKODA_LANGS: keeled.LANGUAGES, SUKODA_FIRST_LANG: () => 'et' }, localStorage: { getItem: () => null } };
  vm.createContext(sandbox);
  vm.runInContext(`${source}\nthis.T = ${factory}().T;`, sandbox);
  assert.ok(Object.keys(sandbox.T).length > 10, `${rel} T not found`);
  return sandbox.T;
}

/** Every { et, … } text row inside a catalogue, wherever it sits */
function catalogueRows(name, value, out = {}) {
  if (Array.isArray(value)) value.forEach((v, i) => catalogueRows(`${name}[${i}]`, v, out));
  else if (value && typeof value === 'object') {
    if (typeof value.et === 'string') out[name] = value;
    for (const [k, v] of Object.entries(value)) if (v && typeof v === 'object') catalogueRows(`${name}.${k}`, v, out);
  }
  return out;
}

/** Keys of one language's section of a { et: {…}, en: {…}, … } dictionary in functions/haldus.js */
function mailKeys(src, start, code) {
  const s = src.indexOf(`\n    ${code}: {`, start);
  if (s < 0) return null;
  const e = src.indexOf('\n    },', s);
  return [...src.slice(s, e).matchAll(/^ {6}([a-zA-Z0-9_]+):/gm)].map((m) => m[1]).sort();
}

// Differences that were in the texts when this test came; the list may only get shorter (plan lõik 4). The one
// exception is the app's home.* copy of a listed web line: the app must equal the web, so it comes and goes with it.
// The Estonian greeting declines the name ({to}: „Kristile“), the English one names it; Russian says both without it.
const KNOWN = [
  'resident greetBody.en placeholders {to} / {name}',
  'resident greetBody.ru placeholders {to} / -',
  'resident sendNoun.ru placeholders {noun} / -',
  // The app's copy of the line above (osa 6d)
  'app home.sendNoun.ru placeholders {noun} / -',
];

test('every language of the list after et has every text et has, with the same {placeholders}', () => {
  const problems = [
    ...parity('desk', deskRows()),
    ...parity('resident', residentRows()),
    ...parity('index.html', pageRows('index.html', 'landing')),
    ...parity('koduomanikule.html', pageRows('koduomanikule.html', 'landing')),
    ...parity('lunasta.html', pageRows('lunasta.html', 'lunastaApp')),
    ...parity('404.html', pageRows('404.html', 'notFoundPage')),
    ...parity('app', appRows()),
    ...parity('public/push.js', pushRows()),
  ];
  for (const name of ['SERVICE_CATALOGUE', 'MAINTENANCE_CATALOGUE', 'TIME_WINDOWS', 'PROVIDER_PLANS', 'INCLUDED_LABEL', 'SERVICE_CATEGORIES']) {
    const rows = catalogueRows(name, core[name]);
    // A renamed catalogue fails here instead of leaving the parity check with nothing to read
    assert.ok(Object.keys(rows).length > 0, `${name} not found or has no text rows`);
    problems.push(...parity(name, rows));
  }
  assert.deepEqual(problems.filter((p) => !KNOWN.includes(p)), []);
  assert.deepEqual(KNOWN.filter((p) => !problems.includes(p)), [], 'fixed: take it off KNOWN');
});

test('a sample text outside et names no Estonian number or place, and no field writes one by hand (lõik 5.2)', () => {
  const estonian = /\+372|Tallinn|Viimsi|Kristiine|Kesklinn|Таллин|Виймси|Кристийне/;
  const found = [];
  for (const [surface, rows] of [['desk', deskRows()], ['resident', residentRows()], ['app', appRows()]]) {
    for (const [k, row] of Object.entries(rows)) {
      for (const code of OTHER) if (typeof row?.[code] === 'string' && estonian.test(row[code])) found.push(`${surface} ${k}.${code}: ${row[code]}`);
    }
  }
  assert.deepEqual(found, []);
  // Estonian keeps the samples it had
  assert.equal(deskRows().phonePh.et, '+372 5555 5555');
  assert.equal(deskRows().districtsPh.et, 'Kristiine, Kesklinn');
  assert.equal(residentRows().phonePh.et, '+372 …');
  for (const rel of ['haldus.html', 'minu.html', 'assets/js/minu/minu.js', 'assets/js/minu/telli.js']) {
    const typed = [...read(rel).matchAll(/\splaceholder="([^"]*)"/g)].map((m) => m[1]).filter((v) => estonian.test(v) || /\d+ €/.test(v));
    assert.deepEqual(typed, [], `${rel} writes a sample by hand`);
  }
});

test('the e-mail and push dictionary of functions/haldus.js has the same keys in every language of the list', () => {
  const src = read('functions/haldus.js');
  const start = src.indexOf('  const T = {');
  const et = mailKeys(src, start, 'et');
  assert.ok(et.length > 50, 'e-mail dictionary not found');
  for (const code of OTHER) assert.deepEqual(mailKeys(src, start, code), et, `T.${code}`);
});

test('a server text written in place has a row for every language, so a merge that drops one fails here', () => {
  // T and the catalogues have their own parity checks; this covers the { et, en, ru, … } objects inside the handlers
  const last = keeled.CODES[keeled.CODES.length - 1];
  const before = keeled.CODES[keeled.CODES.length - 2];
  const endsEarly = new RegExp(`\\b${before}:\\s*(['"\`])(?:\\\\.|(?!\\1)[^\\\\])*\\1,?\\s*\\}`, 'g');
  for (const rel of ['functions/haldus.js', 'functions/index.js', 'functions/push.js', 'functions/lib/haldus-core.js', 'functions/lib/email-ui.js']) {
    const src = read(rel);
    const hits = [...src.matchAll(endsEarly)].map((m) => `${rel}:${src.slice(0, m.index).split('\n').length} has no ${last}`);
    assert.deepEqual(hits, [], rel);
  }
});

test('every language of the list opens Stripe Checkout in itself', () => {
  // haldus.js passes core.langOf(lang) as the Checkout locale; a code Stripe does not know would stop every payment in it.
  // The list is Stripe's Checkout Locale type (stripe-node 14); CI installs only the root packages, so it is written here
  // and checked against the installed types wherever functions/node_modules exists.
  const STRIPE = ['auto', 'bg', 'cs', 'da', 'de', 'el', 'en', 'en-GB', 'es', 'et', 'fi', 'fil', 'fr', 'fr-CA', 'hr', 'hu', 'id', 'it', 'ja',
    'ko', 'lt', 'lv', 'ms', 'mt', 'nb', 'nl', 'pl', 'pt', 'pt-BR', 'ro', 'ru', 'sk', 'sl', 'sv', 'th', 'tr', 'vi', 'zh', 'zh-HK', 'zh-TW'];
  assert.deepEqual(keeled.CODES.filter((c) => !STRIPE.includes(c)), []);
  const file = path.join(root, 'functions/node_modules/stripe/types/Checkout/SessionsResource.d.ts');
  if (!fs.existsSync(file)) return;
  const types = fs.readFileSync(file, 'utf8');
  const block = types.slice(types.indexOf('type Locale ='), types.indexOf(';', types.indexOf('type Locale =')));
  const installed = [...block.matchAll(/'([a-zA-Z-]+)'/g)].map((m) => m[1]);
  assert.deepEqual(STRIPE.filter((c) => !installed.includes(c)), [], 'a locale this list names is gone from the installed Stripe');
});

test('ui-lint asks a catalogue entry for every language of the list after en', () => {
  const lint = read('scripts/ui-lint.js');
  assert.match(lint, /require\('\.\.\/functions\/lib\/keeled'\)/);
  const { CHECKS } = require('../../scripts/ui-lint.js');
  const flags = (entry) => new RegExp(CHECKS.noRuCore.re.source).test(entry);
  const later = keeled.CODES.filter((c) => c !== 'et' && c !== 'en');
  const full = later.map((c) => `, ${c}: 'x'`).join('');
  assert.equal(flags(`et: 'a', en: 'b'${full} }`), false, 'an entry with every language');
  // An entry that stops one language short is flagged, whichever language that is
  for (let i = 0; i < later.length; i += 1) assert.equal(flags(`et: 'a', en: 'b'${later.slice(0, i).map((c) => `, ${c}: 'x'`).join('')} }`), true, `stops before ${later[i]}`);
});

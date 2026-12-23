/**
 * The app shells /app and /too (public/app.html, public/too.html, public/app.js): the sign-in a resident
 * or a housekeeper meets first. The script runs here against the ids the real markup carries.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const keeled = require('../lib/keeled');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function element(doc, attrs) {
  const listeners = {};
  const classes = new Set();
  return {
    hidden: /\shidden(?=[\s>]|$)/.test(attrs),
    className: (attrs.match(/\bclass="([^"]*)"/) || [])[1] || '',
    textContent: '', value: '', disabled: false, children: [], parentNode: null, nextElementSibling: null, attrs: {},
    classList: { toggle(c, on) { if (on) classes.add(c); else classes.delete(c); }, add(c) { classes.add(c); }, contains(c) { return classes.has(c); } },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    addEventListener(type, fn) { listeners[type] = fn; },
    fire(type) { return listeners[type]({ preventDefault() {}, key: '' }); },
    focus() { doc.activeElement = this; },
    appendChild(child) { child.parentNode = this; child.nextElementSibling = null; },
    insertBefore(child, before) { child.parentNode = this; child.nextElementSibling = before; },
  };
}

/** Boot public/app.js on one of the two shells. `answer` is what the server says, or 'offline'. */
function shell(page, { search = '', store = {}, answer, markup, timeZone = 'Europe/Tallinn', languages } = {}) {
  const html = markup || read(page);
  const doc = { activeElement: null };
  const byId = {};
  const langRows = [];
  for (const m of html.matchAll(/<\w+\b([^>]*)>/g)) {
    const id = (m[1].match(/\bid="([^"]+)"/) || [])[1];
    const code = (m[1].match(/\bdata-lang="([^"]+)"/) || [])[1];
    if (!id && !code) continue;
    const el = element(doc, m[1]);
    if (id) byId[id] = el;
    if (code) { el.attrs['data-lang'] = code; langRows.push(el); }
  }
  byId.cells.children = Array.from({ length: 6 }, () => element(doc, ''));
  // As in the markup: the second button sits before the primary one in the action bar.
  const bar = element(doc, '');
  bar.insertBefore(byId.later, byId.primary);
  byId.primary.parentNode = bar;
  const htmlEl = element(doc, '');
  if (/data-app="desk"/.test(html)) htmlEl.attrs['data-app'] = 'desk';
  Object.assign(doc, {
    documentElement: htmlEl,
    getElementById: (id) => byId[id] || null,
    querySelectorAll: (sel) => (sel === '[data-lang]' ? langRows : []),
  });
  const state = { left: '', scrolled: 0, calls: [] };
  const sandbox = {
    document: doc,
    URLSearchParams,
    navigator: { userAgent: '', platform: '', maxTouchPoints: 0, languages },
    // The browser's own zone, so the first language does not depend on the machine running the tests
    Intl: { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone }) }) },
    location: { search, replace(dest) { state.left = dest; } },
    localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem(k, v) { store[k] = String(v); }, removeItem(k) { delete store[k]; } },
    matchMedia: () => ({ matches: false }),
    addEventListener() {},
    scrollTo() { state.scrolled += 1; },
    fetch(url, init) {
      state.calls.push({ url, body: JSON.parse(init.body) });
      if (answer === 'offline') return Promise.reject(new TypeError('Load failed'));
      return Promise.resolve({ ok: answer.status < 400, status: answer.status, json: () => Promise.resolve(answer.body) });
    },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('public/app.js'), sandbox);
  return { el: byId, langRows, doc, store, state };
}

test('both shells show one language control that names the language in itself', () => {
  for (const page of ['public/app.html', 'public/too.html']) {
    const s = shell(page);
    assert.equal(s.el['lang-name'].textContent, 'Eesti', page);
    assert.equal(s.el['lang-btn'].getAttribute('aria-label'), 'Keel: Eesti');
    assert.equal(s.el.langs.hidden, true, 'the rows start closed');
    assert.equal(s.langRows.length, keeled.LANGUAGES.length);

    s.el['lang-btn'].fire('click');
    assert.equal(s.el.langs.hidden, false);
    assert.equal(s.el['lang-btn'].getAttribute('aria-expanded'), 'true');
    assert.equal(s.state.scrolled, 1, 'the rows open behind the action bar, so the page scrolls to them');

    s.langRows[2].fire('click');
    assert.equal(s.store.sukoda_lang, 'ru');
    assert.equal(s.el.langs.hidden, true, 'a choice closes the rows');
    assert.equal(s.el['lang-btn'].getAttribute('aria-expanded'), 'false');
    assert.equal(s.doc.activeElement, s.el['lang-btn'], 'the focus returns to the control');
    assert.equal(s.el['lang-name'].textContent, 'Русский');
    assert.equal(s.el.title.textContent, 'Войти', 'the screen follows the choice');
    assert.equal(s.langRows[2].getAttribute('aria-pressed'), 'true');
    assert.equal(s.langRows[0].getAttribute('aria-pressed'), 'false');
  }
});

test('the language rows carry the full names, each marked with its own language', () => {
  for (const page of ['public/app.html', 'public/too.html']) {
    const html = read(page);
    for (const [code, name] of [['et', 'Eesti'], ['en', 'English'], ['ru', 'Русский']]) {
      assert.match(html, new RegExp(`data-lang="${code}" lang="${code}"><span>${name}</span>`), page + ' ' + code);
    }
    assert.doesNotMatch(html, />(ET|EN|RU)</, page + ' has no two-letter language button');
  }
});

test('too many attempts says so in the reader\'s language at both steps', async () => {
  const limited = { status: 429, body: { error: 'Too many requests. Please try again later.' } };
  const s = shell('public/too.html', { answer: limited });
  s.el.field.value = 'kodu@example.test';
  s.el.primary.fire('click');
  assert.equal(s.el.primary.textContent, 'Saadan…', 'the button says what it is doing');
  assert.equal(s.el.primary.disabled, true);
  await tick();
  assert.equal(s.el['login-error'].textContent, 'Liiga palju katseid. Proovi mõne minuti pärast uuesti.');
  assert.equal(s.el['login-error'].hidden, false);
  assert.equal(s.el.primary.disabled, false, 'the person can try again');
  assert.equal(s.el.primary.textContent, 'Saada kood');

  const code = shell('public/app.html', { search: '?email=kodu%40example.test&sent=1', store: { sukoda_lang: 'en' }, answer: limited });
  code.el.field.value = '123456';
  code.el.primary.fire('click');
  assert.equal(code.el.primary.textContent, 'Checking…');
  await tick();
  assert.equal(code.el['login-error'].textContent, 'Too many attempts. Try again in a few minutes.');
  assert.equal(code.state.calls[0].url, '/api/haldus/login/verify');
  assert.deepEqual(code.state.calls[0].body, { email: 'kodu@example.test', code: '123456', app: 'home' });
});

test('a 429 that carries the server\'s own sentence keeps it', async () => {
  const s = shell('public/app.html', { store: { sukoda_lang: 'ru' }, answer: { status: 429, body: { error: { et: 'Oota minut.', en: 'Wait a minute.', ru: 'Подождите минуту.' } } } });
  s.el.field.value = 'kodu@example.test';
  s.el.primary.fire('click');
  await tick();
  assert.equal(s.el['login-error'].textContent, 'Подождите минуту.');
});

test('a shell page cached before the language control still boots with the new script', () => {
  // The service worker can serve yesterday's page with today's app.js: three language buttons, no #lang-btn
  const old = read('public/app.html').replace(/<button[^>]*id="lang-btn"[\s\S]*?<\/button>/, '').replace(/(id="langs" role="group") hidden/, '$1');
  assert.doesNotMatch(old, /lang-btn|lang-name/);
  const s = shell('public/app.html', { markup: old, search: '?email=kodu%40example.test' });
  assert.equal(s.el.title.textContent, 'Sisene');
  s.langRows.find((r) => r.attrs['data-lang'] === 'en').fire('click');
  assert.equal(s.store.sukoda_lang, 'en');
  assert.equal(s.el.title.textContent, 'Sign in');
});

test('a lost connection is named as one, never as a wrong code', async () => {
  const mail = shell('public/app.html', { answer: 'offline' });
  mail.el.field.value = 'kodu@example.test';
  mail.el.primary.fire('click');
  await tick();
  assert.equal(mail.el['login-error'].textContent, 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.');
  assert.equal(mail.el.primary.disabled, false);

  const code = shell('public/too.html', { search: '?email=kodu%40example.test&sent=1', store: { sukoda_lang: 'ru' }, answer: 'offline' });
  code.el.field.value = '123456';
  code.el.primary.fire('click');
  await tick();
  assert.equal(code.el['login-error'].textContent, 'Нет соединения. Проверьте сеть и попробуйте снова.');
  assert.equal(code.store.sukoda_haldus_token, undefined);
});

test('the server\'s own sentence is shown in the reader\'s language, and a plain refusal gets the screen\'s sentence', async () => {
  const own = { status: 400, body: { error: { et: 'Sisesta e-posti aadress.', en: 'Enter your e-mail address.', ru: 'Введите адрес эл. почты.' } } };
  const s = shell('public/app.html', { store: { sukoda_lang: 'en' }, answer: own });
  s.el.field.value = 'kodu@example.test';
  s.el.primary.fire('click');
  await tick();
  assert.equal(s.el['login-error'].textContent, 'Enter your e-mail address.');

  const plain = shell('public/app.html', { search: '?email=kodu%40example.test&sent=1', answer: { status: 400, body: { error: 'Invalid code' } } });
  plain.el.field.value = '123456';
  plain.el.primary.fire('click');
  await tick();
  assert.equal(plain.el['login-error'].textContent, 'Kood ei sobi. Kontrolli kirja või küsi uus.');
});

test('a right code signs in on this device and opens the app it belongs to', async () => {
  for (const [page, key, dest, app] of [['public/app.html', 'sukoda_portal_token', '/minu', 'home'], ['public/too.html', 'sukoda_haldus_token', '/haldus', 'desk']]) {
    const s = shell(page, { search: '?email=kodu%40example.test&sent=1', answer: { status: 200, body: { token: 'test-session' } } });
    s.el.field.value = '123456';
    s.el.primary.fire('click');
    await tick();
    assert.equal(s.store[key], 'test-session', page);
    assert.equal(s.state.left, dest);
    assert.equal(s.state.calls[0].body.app, app);
  }
});

test('the shells use the shared buttons and the error tone', () => {
  const css = read('public/app-shell.css');
  const js = read('public/app.js');
  assert.doesNotMatch(css + js, /p-btn/, 'the retired buttons are gone from the shell');
  assert.match(css, /\.err \{[^}]*color: var\(--color-err\)/);
  for (const page of ['public/app.html', 'public/too.html']) {
    const html = read(page);
    assert.doesNotMatch(html, /p-btn/, page);
    assert.match(html, /class="p-go" id="primary"/, page);
    assert.match(html, /class="p-go-2" id="later"/, page);
    assert.match(html, /id="login-error" role="alert"/, page);
  }
  // The second button is the framed one on the install hint and the quiet link under the code cells.
  const hint = shell('public/app.html');
  assert.equal(hint.el.later.className, 'p-go-2');
  const code = shell('public/app.html', { search: '?email=kodu%40example.test&sent=1' });
  assert.equal(code.el.later.className, 'p-link');
  assert.equal(code.el.later.textContent, 'Saada uus kood');
  assert.match(css, /\.p-link \{/);
});

test('the two shells differ only in what names the desk', () => {
  const strip = (html) => html
    .replace(/<html lang="et"( data-app="desk")?>/, '<html>')
    .replace(/content="(SUKODA|Töölaud)"/, 'content=""')
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/url=\/(minu|haldus)"/, 'url="')
    .replace(/manifest(-desk)?\.webmanifest/, 'manifest')
    .replace(/icons\/(icon|desk)-/g, 'icons/')
    .replace(/<p class="eyebrow">[^<]*<\/p>/, '');
  assert.equal(strip(read('public/too.html')), strip(read('public/app.html')));
});

// The redeem page /lunasta is the third entry screen: the same language control and the same words.
function redeemPage(store = {}) {
  const html = read('lunasta.html');
  const source = html.slice(html.indexOf('function lunastaApp()'), html.lastIndexOf('</script>'));
  // As main.js sets them for the page in Tallinn (functions/lib/keeled.js)
  const window = { SUKODA_RIIK: { ...require('../lib/riik'), ...require('../lib/us-sonad') }, SUKODA_LANGS: keeled.LANGUAGES, SUKODA_FIRST_LANG: () => keeled.firstLanguage({ stored: store.sukoda_lang, timeZone: 'Europe/Tallinn' }) };
  const sandbox = { window, localStorage: { getItem: (k) => (k in store ? store[k] : null) } };
  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.app = lunastaApp();', sandbox);
  return { html, app: sandbox.app };
}

test('the redeem page has one language control and the shared links', () => {
  const { html, app } = redeemPage({ sukoda_lang: 'ru' });
  assert.equal(app.langName(), 'Русский');
  assert.deepEqual(Array.from(app.langs, (l) => l.name), keeled.LANGUAGES.map((l) => l.name));
  assert.equal((html.match(/class="p-lang"/g) || []).length, 1);
  assert.match(html, /@click="lang = l\.code; langOpen = false; \$refs\.langBtn\.focus\(\)"/, 'a choice closes the rows and returns the focus');
  assert.doesNotMatch(html, /@click="lang = '(et|en|ru)'"/, 'no three language buttons');
  assert.doesNotMatch(html, /underline underline-offset-4/, 'links are .p-link or .p-text-link');
  assert.equal((html.match(/class="p-text-link"/g) || []).length, 2 * keeled.LANGUAGES.length, 'the two consent links in every language');
});

test('the redeem page reads the invite in the words of the desk\'s country', () => {
  for (const [country, size, error] of [['US', 'Studio or 1 bedroom', 'This visit is canceled'], ['EE', '1–2 rooms', 'This visit is cancelled'], [undefined, '1–2 rooms', 'This visit is cancelled']]) {
    const { app } = redeemPage({ sukoda_lang: 'en' });
    app.provider = { name: 'Lee', country };
    assert.equal(app.t('sizeSmall'), size, `${country}`);
    assert.equal(app.errText({ et: 'Tühistatud', en: 'This visit is cancelled' }), error, `${country}`);
  }
});

test('the redeem page names a lost connection with the words of both apps', () => {
  const dict = read('assets/js/minu/dict.js');
  const row = dict.match(/netFail: \{ et: '([^']+)', en: '([^']+)', ru: '([^']+)', es: '([^']+)' \}/);
  assert.ok(row, 'resident netFail not found');
  for (const [i, lang] of keeled.CODES.entries()) {
    const { app } = redeemPage({ sukoda_lang: lang });
    assert.equal(app.t('errNet'), row[i + 1], lang);
  }
});

test('both shells open with the wordmark, and the desk shell says under it what it is', () => {
  assert.match(read('public/app.html'), /<main class="shell">\s*<p class="w-logo">SUKODA<\/p>\s*<h1 class="p-h" id="title">/);
  assert.match(read('public/too.html'), /<main class="shell">\s*<p class="w-logo">SUKODA<\/p><p class="eyebrow">Töölaud<\/p>\s*<h1 class="p-h" id="title">/);
  const css = read('public/app-shell.css');
  assert.match(css, /\.w-logo \{[^}]*font-size: 30px;[^}]*letter-spacing: 0\.08em;[^}]*font-weight: 300;/);
  // The weights the shared classes ask for have a face each, as in the two apps; no new file is downloaded for them
  for (const [family, weight] of [['"Cormorant Garamond"', 300], ['"Cormorant Garamond"', 500], ['Inter', 500]]) {
    assert.ok(css.includes(`font-family: ${family};\n  font-style: normal;\n  font-weight: ${weight};`), `${family} ${weight}`);
  }
  assert.deepEqual([...new Set([...css.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1]))].sort(), fs.readdirSync(path.join(root, 'public/fonts')).sort());
  // Every family and weight with a Latin face has a Cyrillic one, or Russian text at that weight leaves the font
  const faces = [...css.matchAll(/@font-face \{([^}]*)\}/g)].map((m) => ({ key: `${m[1].match(/font-family: ([^;]+);/)[1]} ${m[1].match(/font-weight: (\d+);/)[1]}`, cyrillic: /unicode-range/.test(m[1]) }));
  const latin = faces.filter((f) => !f.cyrillic).map((f) => f.key).sort();
  assert.deepEqual(faces.filter((f) => f.cyrillic).map((f) => f.key).sort(), latin);
  assert.equal(latin.length, 5);
});

test('a changed shell file comes with a new service worker cache name', () => {
  // The installed app keeps serving the old shell until the cache name changes. When a shell file changes, bump CACHE in
  // public/sw.js and write the new pair here.
  const pinned = { cache: 'sukoda-shell-v21', hash: '7a1f5d025ee9194c' };
  const files = ['public/app.html', 'public/too.html', 'public/app.js', 'public/push.js', 'public/app-shell.css'];
  const hash = require('crypto').createHash('sha256').update(Buffer.concat(files.map((f) => fs.readFileSync(path.join(root, f))))).digest('hex').slice(0, 16);
  const cache = read('public/sw.js').match(/var CACHE = '([^']+)'/)[1];
  if (hash !== pinned.hash) assert.notEqual(cache, pinned.cache, 'a shell file changed: bump CACHE in public/sw.js');
  assert.deepEqual({ cache, hash }, pinned, 'write the new cache name and hash into this test');
});

test('the 404 page and the printed card have one language button, as the landing page does', () => {
  for (const page of ['404.html', 'kaart.html']) {
    const html = read(page);
    assert.doesNotMatch(html, />ET<\/button>|>EN<\/button>|>RU<\/button>/, page);
    assert.match(html, /<button type="button" class="w-nv w-lang-btn" @click="open = !open" :aria-expanded="open" :aria-label="t\('langLabel'\)">/, page);
    // One row per language of the list (functions/lib/keeled.js), each named in itself
    assert.match(html, /<template x-for="l in langs" :key="l\.code">\s*<button type="button" :lang="l\.code" @click="lang = l\.code; open = false" :aria-pressed="lang === l\.code" x-text="l\.name"><\/button>/, page);
  }
  // The card's control sits at the foot of the page, so its menu opens upward
  assert.match(read('kaart.html'), /<span class="w-lang is-up" x-data=/);
  assert.match(read('assets/css/main.css'), /\.w-lang\.is-up \.w-lang-menu \{ top: auto; bottom: calc\(100% \+ 4px\); \}/);
  assert.match(read('assets/js/kaart.js'), /langLabel: \{ et: 'Keel', en: 'Language', ru: 'Язык', es: 'Idioma' \}/);
});

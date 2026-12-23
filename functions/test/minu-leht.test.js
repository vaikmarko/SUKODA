/**
 * The resident app page (minu.html): the entry screen, the shared error and date helpers, the dialogs' focus,
 * and the one look of Kodu, the visits tab and the four dialogs (docs/plaanid/2026-12-03-uhtne-stiil.md, lõik 3).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const keeled = require('../lib/keeled');
const riik = { ...require('../lib/riik'), ...require('../lib/us-sonad') };

const root = path.join(__dirname, '../..');
const html = fs.readFileSync(path.join(root, 'minu.html'), 'utf8');
const start = html.indexOf('x-data="{') + 'x-data="'.length;
const end = html.indexOf('"', start);
const source = html.slice(start, end);
const markup = html.slice(end);
const NOW = new Date('2026-12-03T10:00:00Z'); // Thursday 12:00 in Tallinn

// The dictionary as the browser merges it: kodu.js, then the modules
const dict = {};
for (const rel of ['public/assets/js/minu/kodu.js', 'assets/js/minu/dict.js', 'assets/js/minu/telli.js', 'assets/js/minu/minu.js']) {
  for (const m of fs.readFileSync(path.join(root, rel), 'utf8').matchAll(/^\s+(\w+): \{ et: '((?:[^'\\]|\\.)*)', en: '((?:[^'\\]|\\.)*)', ru: '((?:[^'\\]|\\.)*)'(?:, es: '((?:[^'\\]|\\.)*)')? \},?$/gm)) dict[m[1]] = { et: m[2], en: m[3], ru: m[4], es: m[5] };
}

/** The page object, built as Alpine builds it, on a fake window */
function app(over) {
  const store = {};
  // The page in Tallinn, as main.js sets the language list and the first language (functions/lib/keeled.js)
  const win = { SUKODA_MINU: { dict }, SUKODA_RIIK: riik, SUKODA_LANGS: keeled.LANGUAGES, SUKODA_FIRST_LANG: () => keeled.firstLanguage({ stored: store.sukoda_lang, timeZone: 'Europe/Tallinn' }), scrollTo() {}, location: { assign() {} } };
  const vm = new Function('window', 'localStorage', 'return (' + source + ');')(win, { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } });
  return Object.assign(vm, { window: win, $nextTick: (f) => f(), $refs: {} }, over);
}
const tallinnDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
async function timed(vm) {
  const { formatUpcoming, formatRecord } = await import(pathToFileURL(path.join(root, 'assets/js/kuupaev.mjs')).href);
  vm.window.SUKODA_TIME = {
    formatUpcoming: (v, lang, o) => formatUpcoming(v, lang, { now: NOW, ...o }),
    formatRecord: (v, lang, o) => formatRecord(v, lang, { now: NOW, ...o }),
    getDateString: (d = NOW) => tallinnDay(d),
    formatDate: (iso, locale, opts) => new Intl.DateTimeFormat(locale, { timeZone: 'Europe/Tallinn', ...opts }).format(new Date(iso)),
  };
  return vm;
}
const reply = (status, body) => ({ ok: status < 400, status, json: async () => { if (body === undefined) throw new SyntaxError('Unexpected token <'); return body; } });
async function withFetch(answer, run) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => { calls.push([url, init && init.body ? JSON.parse(init.body) : null]); if (answer instanceof Error) throw answer; return answer; };
  try { await run(calls); } finally { globalThis.fetch = real; }
}

test('the calendar of the family stands each date under its own weekday: Sunday first in the US, Monday first elsewhere', async () => {
  // What main.js hands the page, or the page throws on its first text
  const handed = fs.readFileSync(path.join(root, 'assets/js/main.js'), 'utf8').match(/window\.SUKODA_RIIK = \{([^}]*)\}/)[1].split(',').map((x) => x.trim());
  for (const page of ['haldus.html', 'minu.html', 'lunasta.html', 'public/assets/js/minu/kodu.js']) {
    for (const [, name] of fs.readFileSync(path.join(root, page), 'utf8').matchAll(/(?:RIIK\(\)|SUKODA_RIIK)\.(\w+)/g)) assert.ok(handed.includes(name), `${page} calls ${name}`);
  }
  for (const [country, letters, sunday] of [['US', 'Su Mo Tu We Th Fr Sa', 0], ['EE', 'Mo Tu We Th Fr Sa Su', 6], ['ES', 'Mo Tu We Th Fr Sa Su', 6], [undefined, 'Mo Tu We Th Fr Sa Su', 6]]) {
    const vm = await timed(app({ order: { country }, lang: 'en', telliCursor: '2026-12' }));
    vm.window.SUKODA_TIME.shiftDateString = (day) => day;
    assert.equal(vm.telliWeekdays.join(' '), letters, `${country}`);
    // 6 December 2026 is a Sunday
    assert.equal(vm.telliMonthCells.findIndex((c) => c.iso === '2026-12-06') % 7, sunday, `${country}, a new visit`);
  }
});

test('the resident object defines every field and method once: a second definition silently replaces the first', () => {
  const seen = {};
  for (const line of source.split('\n')) {
    const m = line.match(/^ {4}(?:async |get )?(\w+)(?:\(|:)/);
    if (m) seen[m[1]] = (seen[m[1]] || 0) + 1;
  }
  assert.ok(Object.keys(seen).length > 200, 'object not read');
  assert.deepEqual(Object.keys(seen).filter((k) => seen[k] > 1), []);
});

test('the clean shows the price the server sends, or none', () => {
  const shown = (priceHint) => app({ extras: { catalogue: [{ id: 'extra-clean', priceHint }] } }).cleanShelfPrice;
  assert.deepEqual([shown('60 €'), shown('$120'), shown(null)], ['60 €', '$120', '']);
});

test('the language of a mailed link stays after a reload, unless the device has chosen its own', async () => {
  const open = async (search, stored) => {
    const store = stored ? { sukoda_lang: stored } : {};
    const win = { SUKODA_MINU: { dict }, SUKODA_RIIK: riik, SUKODA_LANGS: keeled.LANGUAGES, location: { search, replace() {} }, history: { replaceState() {} }, scrollTo() {}, addEventListener() {},
      SUKODA_FIRST_LANG: () => keeled.firstLanguage({ stored: store.sukoda_lang, url: new URLSearchParams(search).get('lang'), browser: ['es-US'], timeZone: 'America/Chicago' }) };
    const vm = new Function('window', 'localStorage', 'document', 'return (' + source + ');')(win, { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; }, removeItem: (k) => { delete store[k]; } }, { documentElement: {} });
    vm.loadProfile = async () => {};
    await withFetch(reply(200, { token: 't2' }), () => vm.init());
    assert.equal(store.sukoda_portal_token, 't2');
    return [vm.lang, store.sukoda_lang];
  };
  assert.deepEqual(await open('?token=t1&kutse=1&lang=en'), ['en', 'en']);
  assert.deepEqual(await open('?token=t1&lang=en', 'es'), ['es', 'es'], 'her own choice wins');
  assert.deepEqual(await open('?token=t1&kutse=1'), ['es', undefined], 'an Estonian home\'s link stores nothing, as before');
  assert.deepEqual(await open('?token=t1&lang=xx'), ['es', undefined]);
});

test('a server error is one plain sentence in the reader\'s language; a 429 says errMany', () => {
  const vm = app({ lang: 'ru' });
  assert.equal(vm.errText({ et: 'Vali kuupäev', en: 'Choose a date', ru: 'Выберите дату' }, 'fb'), 'Выберите дату');
  assert.equal(vm.errText({ et: 'Vali kuupäev' }, 'fb'), 'Vali kuupäev');
  assert.equal(vm.errText('Kuupäev on minevikus', 'fb'), 'Kuupäev on minevikus');
  for (const tech of ['Unauthorized', 'Server error', 'Too many requests. Please try again later.', 'Not found', 'Reschedule failed', 'x'.repeat(200), '', undefined, 42]) assert.equal(vm.errText(tech, 'fb'), 'fb', String(tech));
  assert.equal(vm.failText({ status: 429 }, { error: 'Too many requests' }, 'fb'), dict.errMany.ru);
  assert.equal(vm.failText({ status: 400 }, { error: { et: 'a', en: 'b', ru: 'в' } }, 'fb'), 'в');
  assert.equal(vm.failText({ status: 500 }, {}, 'fb'), 'fb');
  // A 429 that carries the server's own sentence keeps it: „Sul on juba mitu vastuseta soovi…“ says why
  const full = 'Sul on juba mitu vastuseta soovi. Oota vastust või tühista mõni soov.';
  assert.equal(vm.failText({ status: 429 }, { error: full }, 'fb'), full);
  assert.equal(vm.failText({ status: 429 }, { error: { et: 'a', en: 'b', ru: 'в' } }, 'fb'), 'в');
  // Only a sentence the page threw itself is shown; a lost connection is netFail, the browser's own words never
  assert.equal(vm.caughtText(new TypeError('Load failed'), 'fb'), dict.netFail.ru);
  assert.equal(vm.caughtText(new SyntaxError('Unexpected token <'), 'fb'), 'fb');
  assert.equal(vm.caughtText(new ReferenceError('x is not defined'), 'fb'), 'fb');
  assert.equal(vm.caughtText(new Error('Vali kuupäev'), 'fb'), 'Vali kuupäev');
});

test('the sign-in form says errMany on a 429, loginFailed on another refusal and netFail without a connection', async () => {
  const run = async (answer) => {
    const vm = app({ loginEmail: ' Mari@Example.com ' });
    let sent;
    await withFetch(answer, async (calls) => { await vm.sendMagicLink(); sent = calls; });
    assert.equal(vm.loginSending, false);
    assert.deepEqual(sent, [['/api/magic-link', { email: 'mari@example.com' }]]);
    return [vm.loginError, vm.loginSent];
  };
  assert.deepEqual(await run(reply(429, { error: 'Too many requests' })), [dict.errMany.et, false]);
  assert.deepEqual(await run(reply(500, {})), [dict.loginFailed.et, false]);
  assert.deepEqual(await run(new TypeError('Failed to fetch')), [dict.netFail.et, false]);
  assert.deepEqual(await run(reply(200, { desk: true })), ['', true]);
});

test('an away period: the server\'s sentence comes in the reader\'s language, a reply that is not JSON is not „no connection“', async () => {
  const run = async (answer, lang) => {
    const vm = app({ lang, awayFrom: '2026-12-10', awayTo: '2026-12-12', token: 't', extras: { away: [] } });
    await withFetch(answer, () => vm.addAway());
    assert.equal(vm.awayProcessing, false);
    return vm.awayError;
  };
  const clash = { et: 'Periood kattub olemasolevaga', en: 'The period overlaps an existing one', ru: 'Период пересекается с существующим' };
  assert.equal(await run(reply(400, { error: clash }), 'ru'), clash.ru);
  assert.equal(await run(reply(400, { error: clash }), 'en'), clash.en);
  assert.equal(await run(reply(429, { error: 'Too many requests' }), 'et'), dict.errMany.et);
  assert.equal(await run(reply(502), 'et'), dict.awaySaveFail.et);
  assert.equal(await run(new TypeError('Load failed'), 'et'), dict.netFail.et);
});

test('removing an away period marks that one row busy, so „Eemalda“ says „Eemaldan…“ and the add button keeps its word', async () => {
  const vm = app({ lang: 'et', token: 't', extras: { away: [{ id: 'a1' }, { id: 'a2' }] }, loadProfile: async () => {} });
  const real = globalThis.confirm;
  globalThis.confirm = () => true;
  let during = null;
  const answer = { ok: true, status: 200, json: async () => { during = [vm.awayProcessing, vm.awayRemoving]; return { awayPeriods: [{ id: 'a2' }] }; } };
  try { await withFetch(answer, (calls) => vm.removeAway({ id: 'a1' }).then(() => assert.deepEqual(calls[0], ['/api/me/away/remove', { periodId: 'a1' }]))); } finally { globalThis.confirm = real; }
  assert.deepEqual(during, [true, 'a1']);
  assert.deepEqual([vm.awayProcessing, vm.awayRemoving], [false, '']);
  assert.deepEqual(vm.extras.away, [{ id: 'a2' }]);

  globalThis.confirm = () => true;
  try { await withFetch(new TypeError('Load failed'), () => vm.removeAway({ id: 'a2' })); } finally { globalThis.confirm = real; }
  assert.deepEqual([vm.awayProcessing, vm.awayRemoving, vm.awayError], [false, '', dict.netFail.et]);
});

test('asking for another visit time says errMany on a 429 and netFail without a connection', async () => {
  const vm = app({ token: 't', proposeBooking: { id: 'b1' }, proposeDate: '2026-12-10', proposeTime: '10:00' });
  await withFetch(reply(429, { error: 'Too many requests' }), () => vm.submitPropose());
  assert.deepEqual([vm.proposeError, vm.proposeProcessing, vm.proposeSuccess], [dict.errMany.et, false, false]);
  await withFetch(new TypeError('Failed to fetch'), () => vm.submitPropose());
  assert.deepEqual([vm.proposeError, vm.proposeProcessing], [dict.netFail.et, false]);
});

test('„Tühista visiit“ asks in the same dialog: „Loobu“ brings the form back, the black button cancels once and says so', async () => {
  const focused = [];
  const env = { document: globalThis.document, raf: globalThis.requestAnimationFrame, timeout: globalThis.setTimeout };
  globalThis.requestAnimationFrame = (f) => f();
  globalThis.document = { activeElement: null, getElementById: (id) => ({ focus: () => focused.push(id) }) };
  const closing = [];
  globalThis.setTimeout = (f, ms) => { closing.push(ms); };
  try {
    const visit = { id: 'b1', scheduledAt: '2026-12-15T08:00:00Z' };
    const open = async (over) => timed(app({ token: 't', proposeBooking: visit, proposeDate: '2026-12-16', proposeTime: '11:00', proposeNote: 'Oleme reisil', loadProfile: async () => {}, ...over }));
    // No native confirm: the question is the dialog's own second state
    const real = globalThis.confirm;
    globalThis.confirm = () => { throw new Error('the browser\'s own confirm was asked'); };
    try {
      const vm = await open();
      await withFetch(reply(200, {}), async (calls) => {
        vm.askCancelVisit();
        assert.deepEqual([vm.proposeAsking, focused.pop()], [true, 'propose-modal-title']);
        vm.keepVisit();
        assert.deepEqual([vm.proposeAsking, vm.proposeNote, vm.proposeDate, vm.proposeTime, focused.pop()], [false, 'Oleme reisil', '2026-12-16', '11:00', 'propose-modal-title']);
        assert.deepEqual(calls, [], 'keeping the visit sends nothing');
        await vm.cancelVisit();
        assert.deepEqual(calls, [], 'nothing is cancelled before the question is on screen');

        vm.askCancelVisit();
        let during = null;
        const sent = vm.cancelVisit();
        during = [vm.proposeCancelling, vm.proposeBooking && vm.closePropose(), vm.proposeBooking && vm.proposeBooking.id];
        vm.cancelVisit(); // a second press while the first is on its way
        await sent;
        assert.deepEqual(during, [true, undefined, 'b1'], 'the dialog cannot be closed while the cancel is on its way');
        assert.deepEqual(calls, [['/api/me/requests/cancel-visit', { bookingId: 'b1', note: 'Oleme reisil' }]]);
      });
      assert.deepEqual([vm.proposeCancelled, vm.proposeSuccess, vm.proposeCancelling, vm.proposeSentBody], [true, true, false, dict.cancelVisitTold.et]);
      assert.deepEqual(closing, [2500]);

      const refused = await open({ proposeAsking: true });
      const sentence = 'Seda visiiti ei saa enam tühistada. Visiit on alanud, tehtud või tühistatud.';
      await withFetch(reply(400, { error: sentence }), () => refused.cancelVisit());
      assert.deepEqual([refused.proposeError, refused.proposeSuccess, refused.proposeCancelled, refused.proposeCancelling, refused.proposeNote], [sentence, false, false, false, 'Oleme reisil']);

      // A dialog opened again starts from the form
      refused.window.SUKODA_TIME.getDateParts = () => null;
      Object.defineProperty(refused, 'minRequestDate', { value: '2026-12-04' });
      const realWindow = globalThis.window; globalThis.window = refused.window;
      try { refused.openPropose(visit); } finally { globalThis.window = realWindow; }
      assert.deepEqual([refused.proposeAsking, refused.proposeError, refused.proposeCancelled], [false, '', false]);
    } finally { globalThis.confirm = real; }
  } finally { globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf; globalThis.setTimeout = env.timeout; }
});

test('the cancel question is a second state of the propose dialog: one black button a state, no „Cancel“ over „Cancel visit“', () => {
  const dialog = markup.slice(markup.indexOf('aria-labelledby="propose-modal-title"'), markup.indexOf('<!-- Footer'));
  assert.match(dialog, /id="propose-modal-title" tabindex="-1"[^>]*x-text="t\(proposeAsking \? 'cancelVisitTitle' : 'proposeTitle'\)"/);
  const form = dialog.slice(dialog.indexOf('x-show="!proposeAsking"'), dialog.indexOf('x-show="proposeAsking"'));
  const ask = dialog.slice(dialog.indexOf('x-show="proposeAsking"'));
  assert.ok(form.length > 0 && ask.length > 0);
  for (const [name, part] of [['form', form], ['question', ask]]) assert.equal((part.match(/class="p-go /g) || []).length, 1, name);
  // Words rule 2: the form is left by its X; „Loobu“ / „Cancel“ never stands over „Tühista visiit“ / „Cancel visit“
  assert.doesNotMatch(dialog, /docCancel/);
  assert.match(form, /@click="askCancelVisit\(\)" :disabled="proposeProcessing" class="p-link" x-text="t\('cancelVisitTitle'\)"/);
  // The same 12 px over the link as in the app (NewTimeScreen)
  assert.match(form, /<div class="mt-3 text-center">\s*<button type="button" @click="askCancelVisit\(\)"/);
  assert.match(ask, /x-text="t\('cancelVisitAsk', \{ what: visitLabel\(proposeBooking\), when: whenLine\(proposeBooking\?\.scheduledAt\) \}\)"/);
  assert.match(ask, /@click="cancelVisit\(\)" :disabled="proposeCancelling" class="p-go is-sm flex-1" x-text="proposeCancelling \? t\('cancellingVisit'\) : t\('cancelVisitTitle'\)"/);
  assert.match(ask, /@click="keepVisit\(\)" :disabled="proposeCancelling" class="p-go-2 is-sm" x-text="t\('keepVisit'\)"/);
  // While the cancel is on its way nothing else in the dialog answers
  assert.match(dialog, /@click="closePropose\(\)" :disabled="proposeCancelling" :aria-label="t\('docClose'\)" class="p-icon-btn"/);
  assert.match(form, /:disabled="!proposeDate \|\| !proposeTime \|\| proposeSame \|\| proposeProcessing \|\| proposeCancelling" class="p-go is-sm flex-1"/);
  assert.doesNotMatch(source, /confirm\(this\.t\('cancelVisitAsk'/);
  // The link also stands on an extra's row: the question names the row and the check says „teenus“ for an extra
  assert.match(dialog, /x-text="t\(proposeCancelled \? \(proposeBooking\?\.kind === 'extra' \? 'cancelServiceDone' : 'cancelVisitDone'\) : 'doneRequest'\)"/);
  const vm = app({ lang: 'et' });
  const asks = (b) => vm.t('cancelVisitAsk', { what: vm.visitLabel(b), when: 'T 15. detsember 10:00' });
  assert.equal(asks({ kind: 'extra', serviceName: 'Aknad ja rõdu' }), 'Kas tühistad: Aknad ja rõdu? T 15. detsember 10:00 jääb ära.');
  assert.equal(asks({ kind: 'regular' }), 'Kas tühistad: Koristus? T 15. detsember 10:00 jääb ära.');
  for (const lang of ['et', 'en', 'ru', 'es']) assert.match(dict.cancelVisitAsk[lang], /\{what\}.*\{when\}/, lang);
});

test('handing the home over and saving the people say errMany on a 429 and netFail without a connection', async () => {
  const limited = reply(429, { error: 'Too many requests. Please try again later.' });
  const offline = new TypeError('Failed to fetch');
  const h = app({ token: 't', viewer: { primary: true } });
  await withFetch(limited, () => h.handOverHome());
  assert.deepEqual([h.handover.error, h.handover.busy], [dict.errMany.et, false]);
  await withFetch(reply(400, { error: 'confirm' }), () => h.handOverHome());
  assert.equal(h.handover.error, dict.handoverFail.et);
  await withFetch(offline, () => h.handOverHome());
  assert.equal(h.handover.error, dict.netFail.et);
  const c = app({ token: 't', contacts: [{ name: 'A', email: 'a@example.test' }] });
  await withFetch(limited, () => c.saveContacts());
  assert.deepEqual([c.contactsError, c.contactsSaving], [dict.errMany.et, false]);
  await withFetch(offline, () => c.saveContacts());
  assert.equal(c.contactsError, dict.netFail.et);
});

test('a refusal reaches the line in the reader\'s language at each place that shows one', async () => {
  const refused = reply(400, { error: { et: 'x', en: 'y', ru: 'z' } });
  const vm = app({ token: 't', lang: 'en' });
  const real = globalThis.confirm;
  globalThis.confirm = () => true;
  try { await withFetch(refused, () => vm.removeAway({ id: 'a2' })); } finally { globalThis.confirm = real; }
  assert.equal(vm.awayError, 'y');
});

test('dates follow the two shapes of the rule in et, en and ru', async () => {
  const et = await timed(app({ lang: 'et' }));
  // Upcoming: homme, then weekday, day and month with the clock; a day string has no clock
  assert.equal(et.whenLine('2026-12-04T08:00:00Z'), 'Homme 10:00');
  assert.equal(et.whenLine('2026-12-11T12:00:00Z'), 'R 11. detsember 14:00');
  assert.equal(et.whenMid('2026-12-11', false), 'R 11. detsember');
  // Today is still upcoming, with or without a clock
  assert.equal(et.whenLine('2026-12-03T06:00:00Z'), 'Täna 08:00');
  assert.equal(et.whenLine('2026-12-03'), 'Täna');
  assert.equal(et.whenLine('2027-01-08T08:00:00Z'), 'R 8. jaanuar 2027 10:00');
  // A passed moment: day and month, the year only when it is not this year; a message stamp has the clock
  assert.equal(et.whenLine('2026-12-02T12:32:00Z'), '2. detsember 14:32');
  assert.equal(et.listDate('2026-12-02T12:32:00Z'), '2. detsember');
  assert.equal(et.listDate('2025-11-24'), '24. november 2025');
  assert.equal(et.formatMsgTime('2026-12-02T12:32:00Z'), '2. detsember 14:32');
  assert.equal(et.recordDate('2026-03-14'), '14. märts 2026');
  assert.equal(et.awayRange({ from: '2026-12-15', to: '2026-12-20' }), '15. detsember – 20. detsember');
  assert.equal(et.awayRange({ from: '2026-12-15', to: '2026-12-15' }), '15. detsember');
  // The Kodu card keeps the long weekday and drops this year
  assert.equal(et.formatDate('2026-12-08T08:00:00Z'), 'teisipäev, 8. detsember');
  assert.match(et.formatDate('2027-01-08T08:00:00Z'), /2027/);
  assert.deepEqual([et.whenMid(''), et.listDate(null), et.recordDate(undefined), et.formatMsgTime('')], ['', '', '', '']);
  // A value that is not a date leaves the place empty and does not take the card down with it
  assert.deepEqual([et.whenMid('asap'), et.formatDate('2026-13-45')], ['', '']);
  // A due month is the Tallinn month wherever the phone is: noon UTC, not the phone's noon
  assert.match(source, /nextDueAt \+ 'T12:00:00Z'/);
  const en = await timed(app({ lang: 'en' }));
  assert.equal(en.whenLine('2026-12-11T12:00:00Z'), 'Fri 11 December 14:00');
  assert.equal(en.listDate('2026-12-02'), '2 December');
  const ru = await timed(app({ lang: 'ru' }));
  assert.equal(ru.whenLine('2026-12-04T08:00:00Z'), 'Завтра 10:00');
  assert.equal(ru.listDate('2026-12-02'), '2 декабря');
  // No page-made date options are left outside the helpers
  assert.doesNotMatch(html, /toLocaleDateString|formatDateShort|formatDateLong/);
});

test('the entry screen has one language control that names the language in itself and gives the focus back', () => {
  const entry = markup.slice(markup.indexOf('Sisene.html'), markup.indexOf('STATE 2: LOGGED IN'));
  assert.equal(entry.match(/class="p-lang"/g).length, 1);
  assert.match(entry, /class="p-lang" x-ref="langBtn" @click="toggleEntryLang\(\)" :aria-expanded="langOpen" aria-controls="entry-langs" :aria-label="t\('langLabel'\) \+ ': ' \+ langName"/);
  assert.match(entry, /id="entry-langs" x-show="langOpen" x-cloak[\s\S]*?<template x-for="l in langs"[\s\S]*?class="p-row" :lang="l\.code" :aria-pressed="lang === l\.code" @click="setPortalLang\(l\.code\); langOpen = false; \$refs\.langBtn\.focus\(\)"/);
  assert.equal(entry.match(/setPortalLang\(/g).length, 1, 'no second set of language buttons');
  assert.doesNotMatch(entry, />ET<|>EN<|>RU<|animate-spin|text-red-/);
  // The form's own button sits on the action bar and says its verb while it works
  assert.match(entry, /<div class="p-actbar" x-show="!loginSent">\s*<button type="submit" form="login-form" :disabled="loginSending \|\| !loginEmail" class="p-go is-wide" x-text="loginSending \? t\('telliSending'\) : t\('sendLink'\)">/);
  const vm = app();
  assert.deepEqual(['et', 'en', 'ru', 'xx'].map((l) => { vm.lang = l; return vm.langName; }), ['Eesti', 'English', 'Русский', 'Eesti']);
  // On a phone the opened rows are scrolled above the sticky action bar
  const scrolls = [];
  const env = { document: globalThis.document, raf: globalThis.requestAnimationFrame };
  globalThis.document = { documentElement: { scrollHeight: 900 } }; globalThis.requestAnimationFrame = (f) => f();
  try {
    vm.window.scrollTo = (o) => scrolls.push(o.top);
    // The page calls the global scrollTo of its window
    const realWindow = globalThis.window; globalThis.window = vm.window;
    try { vm.toggleEntryLang(); vm.toggleEntryLang(); } finally { globalThis.window = realWindow; }
    assert.deepEqual([vm.langOpen, scrolls], [false, [900]]);
  } finally { globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf; }
});

test('a dialog takes the focus to its title and gives it back to what opened it', () => {
  for (const key of ['request', 'thread', 'propose']) {
    assert.match(markup, new RegExp(`id="${key}-modal-title" tabindex="-1"`), key);
    assert.match(markup, new RegExp(`aria-labelledby="${key}-modal-title"`), key);
  }
  for (const [open, key] of [['openRequest', 'request'], ['openThread', 'thread'], ['openPropose', 'propose']]) {
    assert.match(source, new RegExp(`${open}\\([^)]*\\) \\{[\\s\\S]{0,260}?this\\.dialogOpened\\('${key}'\\);`), open);
  }
  for (const [close, key] of [['closeRequest', 'request'], ['closeThread', 'thread'], ['closePropose', 'propose']]) {
    assert.match(source, new RegExp(`${close}\\(\\) \\{[^}]*this\\.dialogClosed\\('${key}'\\);`), close);
  }
  const focused = [];
  const el = (id, shown = true) => ({ id, isConnected: true, getClientRects: () => (shown ? [1] : []), focus: () => focused.push(id) });
  const env = { document: globalThis.document, raf: globalThis.requestAnimationFrame };
  const title = el('thread-modal-title');
  globalThis.requestAnimationFrame = (f) => f();
  try {
    const vm = app();
    globalThis.document = { activeElement: el('row'), getElementById: (id) => (id === 'thread-modal-title' ? title : null) };
    vm.dialogOpened('thread');
    vm.dialogClosed('thread');
    assert.deepEqual(focused, ['thread-modal-title', 'row']);
    // An opener that is no longer on screen is left alone, and a second close does nothing
    globalThis.document.activeElement = el('gone', false);
    vm.dialogOpened('thread');
    vm.dialogClosed('thread'); vm.dialogClosed('thread');
    assert.deepEqual(focused, ['thread-modal-title', 'row', 'thread-modal-title']);
  } finally { globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf; }
});

test('Konto and Telli sub-screens move the focus to the title and back to the row', () => {
  const focused = [];
  const env = { document: globalThis.document, raf: globalThis.requestAnimationFrame, window: globalThis.window };
  globalThis.requestAnimationFrame = (f) => f();
  globalThis.document = { getElementById: (id) => ({ focus: () => focused.push(id) }) };
  try {
    const vm = app();
    globalThis.window = vm.window;
    vm.openMine('away');
    assert.deepEqual([vm.minePane, focused], ['away', ['mine-title']]);
    vm.closeMine();
    assert.deepEqual([vm.minePane, focused], ['', ['mine-title', 'mine-row-away']]);
  } finally { globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf; globalThis.window = env.window; }
  assert.match(source, /setTelliOpen\(id\) \{\n +const was = this\.telliOpen;\n +this\.telliOpen = this\.telliOpen === id \? '' : id;\n(?: +\/\/[^\n]*\n)* +this\.focusShown\(this\.telliOpen \? 'telli-title' : 'telli-row-' \+ was\);/);
});

test('the page keeps to the one look: no retired control, hand link, small icon button, raw colour or spinner in a button', () => {
  assert.doesNotMatch(markup, /\bp-btn\b|\bp-btn-2\b|p-sheet-btn|underline underline-offset-4|text-red-|bg-green-50|border-\[#|bg-\[#/);
  assert.doesNotMatch(markup, /<button[^>]*\bw-10 h-10\b/);
  // Loading spinners stay only where a screen loads, never as a button's whole label
  for (const m of markup.matchAll(/<button\b[\s\S]*?<\/button>/g)) assert.doesNotMatch(m[0], /animate-spin/);
  // Every icon-only close button has its name
  assert.equal(markup.match(/class="p-icon-btn"/g).length, markup.match(/:aria-label="t\('docClose'\)" class="p-icon-btn"/g).length);
  // An error is announced; none is plain red text
  for (const name of ['loginError', 'awayError', 'requestError', 'threadError', 'proposeError', 'proposalError']) {
    for (const m of markup.matchAll(new RegExp(`<p x-show="${name}"[^>]*>`, 'g'))) assert.match(m[0], /text-err[^>]*role="alert"/, name);
  }
  // The pressed button says its own verb
  for (const pair of [["awayProcessing && !awayRemoving ? t('marking') : t('awaySave')"], ["awayRemoving === p.id ? t('removing') : t('docRemove')"], ["threadSending ? t('telliSending') : t('sendWord')"], ["proposeProcessing ? t('telliSending') : t('sendWord')"]]) assert.ok(markup.includes(pair[0]), pair[0]);
  for (const key of ['removing', 'errMany', 'navMain']) assert.ok(dict[key] && dict[key].et && dict[key].en && dict[key].ru, key);
  assert.doesNotMatch(markup, /aria-label="(Main|Mobile) navigation"/);
});

test('in a dialog the black button comes first, the away shortcuts are links on both screens and the push offer stays off sub-screens', () => {
  // „Saada“ before „Võta tagasi“ / „Loobu“, as on the desk and the Kodu card (portal-html.mdc, One look)
  for (const [first, second] of [['threadSending ?', "t('withdraw')"], ['proposeCancelling ?', '@click="keepVisit()"']]) {
    assert.ok(markup.indexOf(first) > 0 && markup.indexOf(first) < markup.indexOf(second), first);
  }
  // All three dialogs rise from the bottom on a phone
  assert.equal((markup.match(/flex items-end sm:items-center justify-center sm:p-4 bg-black\/40" role="dialog"/g) || []).length, 3);
  const minuJs = fs.readFileSync(path.join(root, 'assets/js/minu/minu.js'), 'utf8');
  for (const src of [markup, minuJs]) assert.match(src, /presetAwayMonth\(1\)[^>]*class="p-link"|class="p-link"[^>]*presetAwayMonth\(1\)/);
  assert.doesNotMatch(minuJs, /placeholder="nimi@/);
  const offer = markup.slice(markup.indexOf('id="push-offer"') - 200, markup.indexOf('id="push-offer"'));
  assert.match(offer, /x-show="!\(activeTab === 'extras' && telliOpen\) && !\(activeTab === 'mine' && minePane\)"/);
});

// ---------- „Hinnas sees“ lõik 3 (docs/plaanid/2026-12-02-hinnas-sees.md) ----------

test('her own service shows the server\'s „Hinnas sees“ label, else her price, else nothing; an included service\'s wish says nothing about a price', () => {
  const vm = app({ extras: { catalogue: [], provider: { ownServices: [
    { id: 'own-ab12cd', name: 'Triikimine kodus', price: '', priceLabel: { text: 'Hinnas sees', included: true } },
    { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' },
    { id: 'own-qq11qq', name: 'Lillede kastmine', price: '' },
  ] } } });
  assert.deepEqual(vm.ownServiceRows.map((r) => r.priceLabel), [{ text: 'Hinnas sees', included: true }, { text: '20 €' }, null]);
  assert.equal(vm.addonPrice('own-ab12cd'), 'Hinnas sees');
  assert.equal(vm.addonPrice('own-qq11qq'), '');
  // The wish dialog's last line: no „ja hind“ where the service is in the price
  assert.match(markup, /x-show="requestFootKey" [^>]*x-text="requestFootKey \? t\(requestFootKey\) : ''"/);
  const foot = (requestService, kind = 'visit', orderable = true) => app({ requestService: { category: 'cleaning', kind, ...requestService }, extras: { categories: [{ id: 'cleaning', orderable }] } }).requestFootKey;
  assert.equal(foot({ id: 'linens', priceLabel: { text: 'Hinnas sees', included: true } }), 'footVisitIncluded');
  assert.equal(foot({ id: 'linens', priceLabel: { text: '20 €', included: false } }), 'footVisit');
  assert.equal(foot({ id: 'linens' }), 'footVisit');
  // A note to her and a service nobody offers yet keep their own sentence
  assert.equal(foot({ id: 'cleaning-note', priceLabel: { included: true } }, 'question'), '', 'her lead already says who answers');
  assert.equal(foot({ id: 'linens', priceLabel: { included: true } }, 'visit', false), 'footInterest');
  assert.equal(dict.footVisitIncluded.et, 'Lõplik aeg kinnitatakse vastuses. Vastus tuleb siia.');
  for (const lang of keeled.CODES) assert.doesNotMatch(dict.footVisitIncluded[lang], /hind|price|цена|precio/i, lang);
});

test('the server\'s English default refusals never reach the screen: the screen says its own sentence instead', () => {
  const vm = app({ lang: 'ru' });
  for (const raw of ['Inactive home', 'Invalid category', 'Unknown service', 'Invalid preferredDate', 'Unknown action']) {
    assert.equal(vm.errText(raw, 'oma lause'), 'oma lause', raw);
  }
  assert.equal(vm.errText('Vali kellaaeg.', 'oma lause'), 'Vali kellaaeg.', 'a sentence written for the person passes');
});

test('a busy button says its own verb, and the same action carries the same word', () => {
  const minuJs = fs.readFileSync(path.join(root, 'assets/js/minu/minu.js'), 'utf8');
  assert.match(minuJs, /x-text="handover\.busy \? t\('handingOver'\) : t\('handoverGo'\)"/);
  assert.match(minuJs, /handingOver: \{ et: 'Annan üle…', en: 'Handing over…', ru: 'Передача…', es: 'Traspasando…' \}/);
  const lunasta = fs.readFileSync(path.join(root, 'lunasta.html'), 'utf8');
  assert.match(lunasta, /x-text="state === 'sending' \? t\('opening'\) : t\('openMine'\)"/);
  assert.match(lunasta, /opening: \{ et: 'Avan…', en: 'Opening…', ru: 'Открытие…', es: 'Abriendo…' \}/);
  assert.match(lunasta, /this\.error = this\.errText\(r\.data\.error, 'errFail'\)/, 'a refusal without a reason is not called a lost connection');
  assert.doesNotMatch(lunasta, /Saadan…/);
  // Ajad has one black button at most: „Telli koristus“. Marking away dates is secondary there.
  assert.match(markup, /@click="addAway\(\)" :disabled="awayProcessing \|\| !awayFrom" class="p-go-2 is-wide mt-5"/);
});

test('no home is told to pay by card: „Telli“ on the button and her own price on the bar, no price from SUKODA', () => {
  const vm = app({ extras: { catalogue: [{ id: 'extra-clean', category: 'cleaning', priceHint: '65 €' }], categories: [], requests: [] }, isOrderable: () => true, telliOpen: 'clean' });
  assert.equal(vm.cleanButtonText, dict.confirmOrder.et);
  assert.equal(vm.telliButtonLabel, dict.confirmOrder.et);
  assert.equal(vm.cleanShelfPrice, '65 €');
  assert.doesNotMatch(source + markup, /requests\/quote|telliQuote|140/);
});

test('Telli has no directory of other specialists and no page code that nothing calls', () => {
  const telli = fs.readFileSync(path.join(root, 'assets/js/minu/telli.js'), 'utf8');
  for (const gone of ['expandableCategories', 'directoryForCategory', 'connectSpecialist', 'inviteOwnSpecialist', '/api/me/providers/connect', 'addonChooser', 'serviceIcon', 'awaitingRequests']) {
    assert.ok(!source.includes(gone) && !markup.includes(gone) && !telli.includes(gone), gone);
  }
  // The sentence for a service without a specialist no longer sends the resident to a list that is not there
  for (const l of ['et', 'en', 'ru']) assert.doesNotMatch(dict.notOrderable[l], /Telli|Book|Услуги|kutsu|invite|приглас/, l);
  // Every method and getter of the page is used somewhere: by the page, its modules or Alpine itself
  const all = [source, markup, ...['dict.js', 'telli.js', 'minu.js', 'kodu.js', 'mount.js'].map((f) => fs.readFileSync(path.join(root, 'assets/js/minu', f), 'utf8'))].join('\n');
  const idle = [...source.matchAll(/^ {4}(?:async |get )?(\w+)(?:\(|:)/gm)].map((m) => m[1]).filter((k) => all.split(new RegExp('(?<![\\w$])' + k + '(?![\\w$])')).length <= 2);
  assert.deepEqual(idle, ['init', 'logoutAllDevices']);
});

test('every function a template calls is on the page: removing a method that only markup uses fails here', () => {
  const pages = [markup, ...['telli.js', 'minu.js', 'kodu.js'].map((f) => fs.readFileSync(path.join(root, 'assets/js/minu', f), 'utf8'))].join('\n');
  const members = new Set([...source.matchAll(/^ {4}(?:async |get )?(\w+)(?:\(|:)/gm)].map((m) => m[1]));
  const called = new Set();
  // Alpine attributes only: x-…, @event and :bound, in double quotes as the pages write them
  for (const attr of pages.matchAll(/\s(?:x-[\w:.-]+|@[\w:.-]+|:[\w-]+)="([^"]*)"/g)) {
    for (const call of attr[1].matchAll(/(?<![\w.$])([A-Za-z_]\w*)\(/g)) called.add(call[1]);
  }
  assert.ok(called.size > 80, 'template calls not read: ' + called.size);
  const known = new Set(['if', 'String', 'Number', 'Boolean', 'Math', 'Date', 'confirm', 'setTimeout', 'requestAnimationFrame', 'encodeURIComponent']);
  assert.deepEqual([...called].filter((name) => !members.has(name) && !known.has(name)).sort(), []);
});

test('a role dot uses the palette', () => {
  const page = fs.readFileSync(path.join(__dirname, '../../minu.html'), 'utf8');
  const dot = page.match(/partnerDot\(category\) \{ return (.*); \},/);
  assert.ok(dot, 'partnerDot not found');
  assert.deepEqual(dot[1].match(/'bg-[^']+'/g), ["'bg-black'", "'bg-muted'", "'bg-muted-light'"]);
  // .eyebrow is unlayered: a Tailwind colour on it does nothing
  assert.ok(!/class="eyebrow [^"]*text-paper/.test(page));
});

test('the invite to a household\'s own person: owner only, one link kept on screen, never the browser\'s own words', async () => {
  const catalogue = [{ id: 'small-repairs', category: 'handyman' }, { id: 'pet-sitting', category: 'pets' }, { id: 'flowers', category: 'flowers' }];
  const categories = [{ id: 'handyman', orderable: false }, { id: 'pets', orderable: false }, { id: 'cleaning', orderable: true }, { id: 'flowers', orderable: false }];
  const base = { token: 't', lang: 'ru', extras: { catalogue, categories }, viewer: { primary: true } };
  const vm = app({ ...base, telliOpen: 'fix' });
  assert.deepEqual(vm.invitableRoles.map((c) => c.id), ['handyman', 'pets'], 'only work nobody holds, and no flowers');
  assert.equal(vm.telliInvitable, true);
  assert.equal(app({ ...base, telliOpen: 'fix', viewer: { primary: false } }).telliInvitable, false, 'a member keeps „Soovin“');
  // The browser refuses the share sheet after the wait: the link stays on screen, no error shown
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const env = { document: globalThis.document, raf: globalThis.requestAnimationFrame };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { share: async () => { throw new Error('The request is not allowed by the user agent'); } } });
  try {
    await withFetch(reply(200, { url: 'https://sukoda.ee/haldus?alusta&kutse=abc&role=handyman&lang=ru' }), async (calls) => {
      await vm.sendHomeInvite('handyman');
      await vm.sendHomeInvite('handyman');
      assert.deepEqual(calls, [['/api/haldus/invite-partner', { role: 'handyman', lang: 'ru' }]], 'a second press reuses the link');
    });
    assert.deepEqual([vm.inviteUrls[vm.inviteRole], vm.inviteError, vm.inviteBusy], ['https://sukoda.ee/haldus?alusta&kutse=abc&role=handyman&lang=ru', '', '']);
    // A refusal from the server reads in the reader's language; a lost connection is netFail
    const other = app({ ...base });
    await withFetch(reply(403, { error: { et: 'Kutset saab saata kodu omanik.', en: 'x', ru: 'Приглашение может отправить владелец дома.' } }), () => other.sendHomeInvite('pets'));
    assert.equal(other.inviteError, 'Приглашение может отправить владелец дома.');
    await withFetch(new TypeError('Failed to fetch'), () => other.sendHomeInvite('pets'));
    assert.equal(other.inviteError, dict.netFail.ru);
    // Another pane: the old link and its note leave the screen (setTelliOpen clears the same fields)
    globalThis.requestAnimationFrame = (f) => f();
    globalThis.document = { getElementById: () => null };
    vm.openMine('people');
    assert.deepEqual([vm.inviteRole, vm.inviteError], ['', '']);
  } finally {
    if (nav) Object.defineProperty(globalThis, 'navigator', nav); else delete globalThis.navigator;
    globalThis.document = env.document; globalThis.requestAnimationFrame = env.raf;
  }
});

test('the app shows its days and clocks in the home\'s zone as soon as the home is loaded (lõik 2)', async () => {
  const seen = [];
  const vm = app({ token: 't', loadExtras() {} });
  vm.window.SUKODA_TIME = { useZone: (z, country) => { seen.push(z, country); return true; } };
  await withFetch(reply(200, { order: { timeZone: 'Europe/Madrid', country: 'ES', contacts: [] }, bookings: [] }), () => vm.loadProfile());
  assert.deepEqual([seen, vm.authenticated], [['Europe/Madrid', 'ES'], true]);
  // An answer from before the zone was sent leaves the app on Tallinn (useZone of nothing is Tallinn)
  await withFetch(reply(200, { order: { contacts: [] }, bookings: [] }), () => vm.loadProfile());
  assert.deepEqual(seen, ['Europe/Madrid', 'ES', undefined, undefined]);
});

test('a US home reads 2:30 PM, and its own time asked again is still known as the same time', async () => {
  const { clockText } = require('../lib/riik');
  for (const [country, shown, big] of [['US', '2:30\u00a0PM', ['2:30', '\u00a0PM']], ['EE', '14:30', ['14:30', '']]]) {
    // The country comes from the loaded home itself: Alpine redraws only what read the page's own state
    const vm = await timed(app({ lang: 'en', order: { country } }));
    Object.assign(vm.window.SUKODA_TIME, { formatTime: () => '14:30', clock: (time, c = '') => clockText(time, c) });
    vm.proposeBooking = { scheduledAt: '2026-12-17T12:30:00Z' };
    Object.assign(vm, { proposeDate: '2026-12-17', proposeTime: '14:30' });
    assert.deepEqual([vm.formatTime('2026-12-17T12:30:00Z'), vm.bigClock({ scheduledAt: '2026-12-17T12:30:00Z' }), vm.bigClock(null), vm.proposeSame], [shown, big, ['', ''], true], country);
    vm.proposeTime = '15:00';
    assert.equal(vm.proposeSame, false, country);
  }
});

// docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 5
test('a home outside Estonia has no flower preference to write, and its title keeps the house number after a comma', () => {
  const keys = (order) => app({ order }).profileFields.map((f) => f.key);
  const all = ['access', 'pets', 'allergies', 'flowerPreference', 'linens', 'towels', 'specialRequests'];
  assert.deepEqual(keys({ country: 'EE' }), all);
  assert.deepEqual(keys({}), all, 'an answer from before is Estonian');
  assert.deepEqual(keys(null), all, 'before the home has loaded');
  assert.deepEqual(keys({ country: 'ES' }), all.filter((k) => k !== 'flowerPreference'));
  assert.deepEqual(keys({ country: '' }), all.filter((k) => k !== 'flowerPreference'));
  const title = (order) => {
    const vm = app({ order, viewer: null });
    vm.window.SUKODA_SHORT_ADDRESS = require('../lib/aadress').shortAddress;
    return vm.homeTitle();
  };
  assert.equal(title({ customerAddress: 'Calle de Alcalá, 45, 2º' }), 'Calle de Alcalá, 45');
  assert.equal(title({ customerAddress: 'Rua Augusta, 1200' }), 'Rua Augusta, 1200');
  assert.equal(title({ address: 'Pärnu mnt 12, Tallinn' }), 'Pärnu mnt 12');
  const main = fs.readFileSync(path.join(root, 'assets/js/main.js'), 'utf8');
  assert.match(main, /^window\.SUKODA_SHORT_ADDRESS = shortAddress;$/m);
  assert.match(main, /^import \{ shortAddress \} from '\.\.\/\.\.\/functions\/lib\/aadress\.js';$/m);
});

test('a home outside Estonia leaves the Kodu profile card once linens and access are written: the flower field is not on its form', () => {
  // The served kodu.js reads the page's own homeInEstonia (the same getter that hides the field)
  const sandbox = {};
  require('vm').createContext(sandbox);
  require('vm').runInContext(fs.readFileSync(path.join(root, 'public/assets/js/minu/kodu.js'), 'utf8'), sandbox);
  const card = (country) => {
    const vm = app({
      order: { country, status: 'paid', subscriptionStatus: 'active', provider: { name: 'Ana' } },
      homeProfile: { linens: 'Esikukapis', access: 'Kood 1234', flowerPreference: '' },
      extrasLoaded: true,
      extras: { requests: [], away: [] },
    });
    vm.window.SUKODA_MINU.pickNextThing = sandbox.SUKODA_MINU.pickNextThing;
    return vm.nextThing.kind;
  };
  assert.equal(card('ES'), 'calm');
  assert.equal(card('EE'), 'profile', 'an Estonian home still asks for its flowers');
  assert.equal(card(undefined), 'profile', 'an answer from before is Estonian');
});

test('a home nobody works in: Telli hides „Saad tellida“ and the list, and the owner can invite the housekeeper', () => {
  const telli = fs.readFileSync(path.join(root, 'assets/js/minu/telli.js'), 'utf8');
  const off = (id) => ({ id, orderable: false });
  const catalogue = [{ id: 'extra-clean', category: 'cleaning' }, { id: 'windows', category: 'cleaning' }, { id: 'small-repairs', category: 'handyman' }, { id: 'lawn', category: 'garden' }];
  const home = (over = {}, order = { provider: null }) => app({ order, extras: { provider: null, categories: [off('cleaning'), off('handyman'), off('garden')], catalogue, requests: [], ...over } });
  assert.equal(home().telliHasOffers, false, 'the housekeeper closed the account');
  assert.equal(home({ categories: [off('cleaning'), off('handyman'), { id: 'garden', orderable: true }] }).telliHasOffers, true, 'a gardener is still there');
  assert.equal(home({ categories: [off('cleaning'), { id: 'handyman', orderable: true }, off('garden')] }).telliHasOffers, true, 'a handyman is still there');
  assert.equal(home({}, { provider: { name: 'Mari' } }).telliHasOffers, true, 'a housekeeper takes „Muu soov“ at least');
  assert.equal(home({ catalogue: [], categories: [] }).telliHasOffers, false, 'an empty catalogue offers no repairs either');
  const empty = telli.slice(telli.indexOf('x-show="extrasLoaded && !telliHasOffers"'), telli.indexOf('<div x-show="telliHasOffers">'));
  assert.match(empty, /x-show="viewer && viewer\.primary"[\s\S]*t\('inviteLead'\)[\s\S]*sendHomeInvite\('cleaning'\)[\s\S]*\$\{inviteBox\}/);
  assert.match(empty, /x-show="!\(viewer && viewer\.primary\)"[^>]*t\('inviteByOwner'\)/);
  // The heading, the price line and the rows sit in the block that goes
  const offers = telli.slice(telli.indexOf('<div x-show="telliHasOffers">'), telli.indexOf('x-show="pastRequests.length"'));
  for (const part of ["t('offersPlain')", 'extras.provider.priceNote', "offerRows('telliPrimaryExtras')", 'telliMoreExtras.length']) assert.ok(offers.includes(part), part);
});

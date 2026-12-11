/**
 * The store app's copy of the resident's Kodu and Ajad (mobile/lib/home/kodu.dart) answers as minu.html does.
 * functions/test/fixtures/kodu-next.json holds homes as GET /api/me and GET /api/me/extras give them and what the page
 * shows on them at a moment in a language; this test runs the page's own methods, kodu.js's pickNextThing, main.js's own
 * time helpers and the template expressions the app repeats, taken from minu.html as text. mobile/test/kodu_test.dart runs
 * the Dart copy on the same file. When the web changes and the app does not, this test goes red: write the web's new
 * answer into the fixture, then change the app until its test is green. Plan: docs/plaanid/2026-12-10-mobiilirakendus.md,
 * osa 6a.
 */
// Days are counted in the home's zone, never the process's: in UTC a wrong reading shows
process.env.TZ = 'UTC';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('minu.html');
const { LANGUAGES } = require('../lib/keeled');

/** A page method or getter as minu.html writes it */
function pageMethod(name) {
  const m = html.match(new RegExp('^ {4}(get |async )?' + name + '\\(([^)]*)\\) \\{(?:\\n([\\s\\S]*?)\\n {4}| (.*) )\\},$', 'm'));
  assert.ok(m, name + ' not found in minu.html');
  const Fn = m[1] === 'async ' ? Object.getPrototypeOf(async () => {}).constructor : Function;
  return { fn: new Fn(m[2], m[3] ?? m[4]), get: m[1] === 'get ' };
}

/** A data field's starting value as the page writes it (homeProfile, extras) */
function pageValue(name) {
  const m = html.match(new RegExp('^ {4}' + name + ': (\\{[^\\n]*\\}|\\{\\n[\\s\\S]*?\\n {4}\\}),$', 'm'));
  assert.ok(m, name + ' not found in minu.html');
  return new Function('return ' + m[1])();
}

/** An expression of the page's markup, found by what stands around it; a template edit fails here or in the answers */
function pageExpr(re, what) {
  const m = html.match(re);
  assert.ok(m, what + ' is not found in minu.html');
  return m[1];
}

const METHODS = ['t', 'locale', 'nextThing', 'pendingRescheduleIds', 'pendingReschedules', 'hasCleaner', 'showProvider', 'homeInEstonia',
  'isNotCovered', 'upcomingBookings', 'pastBookings', 'lastVisit', 'homeTitle', 'homeVisit', 'homeWeekdayDate', 'homeDay',
  'brand', 'cleanerFirst', 'visitLabel', 'formatDate', 'formatTime', 'whenMid', 'whenLine', 'listDate', 'awayRange', 'askedLabel',
  'threadMessages', 'canReplyTo', 'formatMsgTime', 'requestStatusLabel', 'shortName', 'partnerDot', 'errText', 'failText',
  'openPropose', 'minRequestDate',
  'openVisitFeedback', 'openRequest', 'serviceById', 'requestKind', 'requestNoun', 'requestNeedsNote', 'requestNoteTooShort',
  'requestPlaceholder', 'resolveAccess', 'requestFootKey', 'isOrderable', 'partnerNameFor', 'providerFace', 'requestDoneBody',
  'recordDate', 'cleanerTo', 'submitRequest'];

const EXPR = {
  titleShown: pageExpr(/<h1 class="p-home-title" x-show="([^"]*)"/, 'the Kodu title'),
  visitShown: pageExpr(/<article class="p-sheet p-6 mt-5" x-show="(homeVisit\(\))"/, 'the visit card'),
  nextShown: pageExpr(/<article class="p-sheet p-6 mt-5" x-show="(!homeVisit\(\)[^"]*)"/, 'the next-thing card'),
  calendarBox: pageExpr(/<div class="mt-6" x-show="([^"]*)" x-cloak>\s*<button type="button" class="p-link"/, 'the box of Ava kalender'),
  calendarShown: pageExpr(/<button type="button" class="p-link" x-show="([^"]*)" @click="activeTab = 'visits'" x-text="t\('seeCalendar'\)"/, 'the Ava kalender link'),
  pendingLine: pageExpr(/x-for="request in pendingReschedules"[\s\S]*?<p class="text-sm[^"]*" x-text="([^"]*)"/, 'the pending row'),
  timesEmpty: pageExpr(/<div x-show="([^"]*)" class="px-6 py-10">/, 'the empty upcoming list'),
  upcomingMeta: pageExpr(/x-for="booking in upcomingBookings"[\s\S]*?<p class="text-sm[^"]*" x-text="([^"]*)"/, 'the upcoming row'),
  emergency: pageExpr(/<p x-show="([^"]*)" x-cloak class="text-sm text-muted font-sans font-light mt-6">\s*<span x-text="t\('emergency'\)/, 'the emergency line'),
  visitClock: pageExpr(/x-show="homeVisit\(\)" x-cloak>[\s\S]*?<p class="p-clock" x-text="([^"]*)"/, 'the visit clock'),
  visitDay: pageExpr(/x-show="homeVisit\(\)" x-cloak>[\s\S]*?<p class="mt-1\.5 text-lg" x-text="([^"]*)"/, 'the visit day'),
  visitAway: pageExpr(/<p x-show="(nextThing\.away)" x-cloak/, 'the away line'),
  pendingAsked: pageExpr(/x-for="request in pendingReschedules"[\s\S]*?<p class="font-sans" x-text="([^"]*)"/, 'the pending day'),
  upcomingLine: pageExpr(/x-for="booking in upcomingBookings"[\s\S]*?<p class="font-sans" x-text="([^"]*)"/, 'the upcoming day'),
  pastDate: pageExpr(/x-for="booking in pastBookings"[\s\S]*?<p class="text-sm font-sans" x-text="([^"]*)"/, 'the past day'),
  pastMeta: pageExpr(/x-for="booking in pastBookings"[\s\S]*?<p class="text-sm text-muted[^"]*" x-text="([^"]*)"/, 'the past row'),
  // Osa 6d: the two Kodu cards under the next thing and a done row's „Tagasiside“
  lastShown: pageExpr(/<button type="button" class="p-sheet mt-3\.5 w-full px-5 py-4[^"]*" x-show="([^"]*)"/, 'the last visit card'),
  lastLine: pageExpr(/<span class="eyebrow" x-text="t\('lastVisitLabel'\)"><\/span>\s*<span class="block mt-1\.5 text-sm" x-text="([^"]*)"/, 'the last visit line'),
  writeShown: pageExpr(/<button type="button" class="p-sheet mt-3\.5 w-full px-5 h-16[^"]*" x-show="([^"]*)"/, 'the Kirjuta card'),
  writeText: pageExpr(/<span x-text="(t\('writeTo'[^"]*)"><\/span>/, 'the Kirjuta text'),
  pastFeedback: pageExpr(/<button type="button" x-show="([^"]*)" @click="openVisitFeedback\(booking\)"/, 'a done row\'s Tagasiside'),
};

/** The thread dialog (osa 6b): its expressions are looked for inside it only */
const threadHtml = html.slice(html.indexOf('aria-labelledby="thread-modal-title"'), html.indexOf('<!-- Propose new time modal'));
function threadExpr(re, what) {
  const m = threadHtml.match(re);
  assert.ok(m, what + ' is not found in the thread dialog of minu.html');
  return m[1];
}
const THREAD = {
  dot: threadExpr(/<span class="w-2 h-2 rounded-full shrink-0" :class="([^"]*)"/, 'the dot'),
  eyebrow: threadExpr(/<span class="eyebrow truncate" x-text="([^"]*)"/, 'the eyebrow'),
  title: threadExpr(/id="thread-modal-title"[^>]*x-text="([^"]*)"/, 'the title'),
  sent: threadExpr(/t\('sentLabel'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the sent line'),
  whenShown: threadExpr(/<div x-show="([^"]*)">\s*<dt class="eyebrow mb-1" x-text="t\('confirmedTime'\)/, 'the confirmed time box'),
  when: threadExpr(/t\('confirmedTime'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the confirmed time'),
  priceShown: threadExpr(/<div x-show="([^"]*)">\s*<dt class="eyebrow mb-1" x-text="t\('priceLabel'\)/, 'the price box'),
  price: threadExpr(/t\('priceLabel'\)"><\/dt>\s*<dd class="font-light" x-text="([^"]*)"/, 'the price'),
  accessShown: threadExpr(/<div x-show="([^"]*)" class="col-span-2">/, 'the access box'),
  access: threadExpr(/t\('accessThisTime'\)"><\/dt>\s*<dd class="[^"]*" x-text="([^"]*)"/, 'the access'),
  messages: threadExpr(/<template x-for="m in ([^"]*)"/, 'the messages'),
  name: threadExpr(/<p class="eyebrow mb-1">\s*<span x-text="([^"]*)"/, 'the name of a message'),
  timeShown: threadExpr(/<span x-show="([^"]*)" x-text="' · ' \+ formatMsgTime/, 'the time of a message'),
  time: threadExpr(/<span x-show="m\.at" x-text="([^"]*)"/, 'the time of a message'),
  text: threadExpr(/whitespace-pre-line" :class="[^"]*" x-text="([^"]*)"/, 'the text of a message'),
  boxed: threadExpr(/whitespace-pre-line" :class="([^"]*)"/, 'the box of a message'),
  form: threadExpr(/<form x-show="([^"]*)"/, 'the reply form'),
  placeholder: threadExpr(/<textarea id="thread-text"[^>]*:placeholder="([^"]*)"/, 'the placeholder'),
  withdraw: threadExpr(/<button type="button" x-show="([^"]*)" @click="cancelRequest/, 'Võta tagasi'),
};

/** „Muuda aega“'s dialog (osa 6c): the visit's line over the fields */
const proposeHtml = html.slice(html.indexOf('aria-labelledby="propose-modal-title"'), html.indexOf('<!-- Reschedule modal'));
const PROPOSE = {
  when: (proposeHtml.match(/<span class="text-black" x-text="([^"]*)"><\/span><span x-text="([^"]*)"><\/span>/) || []).slice(1),
};
assert.equal(PROPOSE.when.length, 2, 'the visit line of the propose dialog is not found in minu.html');

// Osa 6d: the request dialog as it stands for a note to the housekeeper
const requestHtml = html.slice(html.indexOf('<!-- Request form:'), html.indexOf('<!-- Propose new time modal'));
function requestExpr(re, what) {
  const m = requestHtml.match(re);
  assert.ok(m, what + ' is not found in the request dialog of minu.html');
  return m[1];
}
const NOTE = {
  eyebrow: requestExpr(/<span class="eyebrow" x-text="(requestNoun[^"]*)"/, 'the eyebrow'),
  title: requestExpr(/<h3 id="request-modal-title"[^>]*x-text="([^"]*)"/, 'the title'),
  lead: requestExpr(/<p class="text-sm text-muted font-sans font-light mb-7 leading-relaxed" x-text="([^"]*)"/, 'the lead'),
  notOrderable: requestExpr(/<p x-show="([^"]*)" x-cloak class="bg-cream\/60[^"]*" x-text="t\('notOrderable'\)"/, 'the not-orderable line'),
  label: requestExpr(/<label class="eyebrow" for="request-note" x-text="([^"]*)"/, 'the note label'),
  foot: requestExpr(/<p class="text-sm text-muted leading-relaxed" x-text="([^"]*)"><\/p>\s*<button type="submit"/, 'the foot line'),
  locked: requestExpr(/<button type="submit" :disabled="([^"]*)"/, 'the send lock'),
  button: requestExpr(/<button type="submit"[^>]*x-text="([^"]*)"/, 'the send button'),
  doneTitle: requestExpr(/<h3 class="font-serif text-2xl font-light mb-3" x-text="([^"]*)"/, 'the done title'),
  doneName: requestExpr(/<span x-text="(requestService\?\.name)"><\/span>/, 'the done name'),
  doneBody: requestExpr(/max-w-sm mx-auto" x-text="(requestDoneBody)"/, 'the done body'),
  openShown: requestExpr(/<button type="button" x-show="([^"]*)" @click="const id = requestDone/, 'Ava'),
};

/** Run a template expression on the page as Alpine does: names resolve on the page, `this` is the page */
function run(page, expr, scope = {}) {
  const names = Object.keys(scope);
  return new Function('page', ...names, `with (page) { return (${expr}); }`)(page, ...names.map((n) => scope[n]));
}

/** The resident dictionary as the browser merges it: the served kodu.js, dict.js, telli.js and minu.js (keeled.test.js) */
function residentDict(sandbox) {
  const dict = {};
  const box = { dict, add(partial) { Object.assign(dict, partial); } };
  vm.createContext(box);
  vm.runInContext(read('assets/js/minu/dict.js')
    .replace(/^export\s+const\s+dict\s*=/m, 'Object.assign(dict,')
    .replace(/\};\s*export\s+function\s+add[\s\S]*$/m, '});'), box);
  for (const rel of ['assets/js/minu/telli.js', 'assets/js/minu/minu.js']) {
    const raw = read(rel).replace(/^import\s+[^\n]+$/gm, '');
    vm.runInContext(raw.slice(0, raw.indexOf('\n});') + 4), box);
  }
  return { ...sandbox.SUKODA_MINU.dict, ...box.dict };
}

/** window as main.js and the classic kodu.js leave it, in this realm: a vm context has its own Date, which the fake clock misses */
async function loadPage() {
  const { formatUpcoming, formatRecord } = await import(pathToFileURL(path.join(root, 'assets/js/kuupaev.mjs')).href);
  const main = read('assets/js/main.js');
  const window = { scrollTo() {} };
  new Function('window', 'formatUpcoming', 'formatRecord', main.slice(main.indexOf('const TALLINN_TIME_ZONE'), main.indexOf('window.Alpine')))(window, formatUpcoming, formatRecord);
  window.SUKODA_SHORT_ADDRESS = require('../lib/aadress').shortAddress;
  window.SUKODA_ET = require('../lib/et-name');
  const bucket = {};
  new Function('globalThis', read('public/assets/js/minu/kodu.js'))(bucket);
  window.SUKODA_MINU = { pickNextThing: bucket.SUKODA_MINU.pickNextThing, dict: residentDict(bucket) };
  globalThis.window = window;
}

/** A home as loadProfile and loadExtras leave it; `extras: null` is a home whose extras have not come. A copy of their
 * assignments, not a run of them: a change to how loadProfile filters bookings is not seen here */
function homeFor(home, lang) {
  const { me, extras } = home;
  const p = {
    lang, langs: LANGUAGES, order: me.order, viewer: me.viewer || null, bookings: me.bookings || [],
    homeProfile: me.order.homeProfile ? { ...pageValue('homeProfile'), ...me.order.homeProfile } : pageValue('homeProfile'),
    extras: { ...pageValue('extras'), ...(extras || {}) },
    extrasLoaded: Boolean(extras),
  };
  for (const name of METHODS) {
    const m = pageMethod(name);
    if (m.get) Object.defineProperty(p, name, { get: m.fn, configurable: true }); else p[name] = m.fn;
  }
  globalThis.window.SUKODA_TIME.useZone(me.order.timeZone);
  return p;
}

const at = (iso) => new Date(iso).getTime();

/** Everything Kodu and Ajad show for one home at one moment in one language; `setNow` moves the fake clock */
function viewAnswers(home, view, setNow) {
  setNow(at(view.now));
  const p = homeFor(home, view.lang);
  const visit = p.homeVisit();
  assert.equal(Boolean(run(p, EXPR.visitAway)), Boolean(p.nextThing.away), 'the away line reads nextThing.away');
  return {
    title: p.homeTitle(),
    shown: { title: run(p, EXPR.titleShown), visit: Boolean(run(p, EXPR.visitShown)), next: run(p, EXPR.nextShown), calendar: Boolean(run(p, EXPR.calendarBox) && run(p, EXPR.calendarShown)) },
    emergency: run(p, EXPR.emergency) || null,
    next: p.nextThing,
    visit: visit && { id: visit.id, clock: run(p, EXPR.visitClock), day: run(p, EXPR.visitDay), cleaner: p.cleanerFirst(visit), label: p.visitLabel(visit) },
    last: p.lastVisit ? p.lastVisit.id : null,
    cards: {
      last: run(p, EXPR.lastShown) ? run(p, EXPR.lastLine) : null,
      write: run(p, EXPR.writeShown) ? run(p, EXPR.writeText) : null,
    },
    notes: { write: noteAnswer(p, null), last: p.lastVisit ? noteAnswer(p, p.lastVisit) : null },
    times: {
      pending: p.pendingReschedules.map((r) => run(p, EXPR.pendingAsked, { request: r })),
      pendingLine: run(p, EXPR.pendingLine),
      empty: run(p, EXPR.timesEmpty),
      upcoming: p.upcomingBookings.map((b) => ({ id: b.id, line: run(p, EXPR.upcomingLine, { booking: b }), meta: run(p, EXPR.upcomingMeta, { booking: b }), newTime: newTimeAnswer(p, b) })),
      newTimeMin: p.minRequestDate,
      past: p.pastBookings.map((b) => ({ id: b.id, date: run(p, EXPR.pastDate, { booking: b }), meta: run(p, EXPR.pastMeta, { booking: b }), note: b.completedNote || '',
        feedback: Boolean(run(p, EXPR.pastFeedback, { booking: b })) })),
    },
    threads: (p.extras.requests || []).map((r) => threadAnswer(p, r)),
  };
}

/** „Muuda aega“ opened on a visit (osa 6c): the day and the time it starts with, and the line over the fields */
function newTimeAnswer(p, b) {
  p.dialogOpened = () => {};
  p.openPropose(b);
  return { date: p.proposeDate, time: p.proposeTime, line: PROPOSE.when.map((e) => run(p, e)).join('') };
}

/** The note screen (osa 6d) opened from a card or a done row; `visit` null is „Kirjuta {nimi}“. submitRequest builds its
 * body before its first await: a fetch that never answers records it and leaves the page sending, so `requestProcessing`
 * is put back. The 500-unit cut is kept as its length and its end */
function noteAnswer(p, visit) {
  Object.assign(p, { dialogOpened() {}, refreshQuote() {}, loadExtras() {}, ownServiceRows: [], token: 't', requestProcessing: false });
  p.openVisitFeedback(visit);
  const locked = ['', 'abcd', 'abcde', '   abcd   '].map((text) => {
    p.requestNote = text;
    return Boolean(run(p, NOTE.locked));
  });
  const body = (text) => {
    let sent = null;
    const keep = globalThis.fetch;
    globalThis.fetch = (url, init) => {
      sent = { url, ...JSON.parse(init.body) };
      return new Promise(() => {});
    };
    p.requestNote = text;
    p.submitRequest();
    globalThis.fetch = keep;
    p.requestProcessing = false;
    return sent;
  };
  const long = body('Aitäh! ' + 'a'.repeat(600));
  const answer = {
    eyebrow: run(p, NOTE.eyebrow),
    title: run(p, NOTE.title),
    lead: run(p, NOTE.lead),
    notOrderable: Boolean(run(p, NOTE.notOrderable)),
    label: run(p, NOTE.label),
    placeholder: p.requestPlaceholder,
    foot: run(p, NOTE.foot),
    button: run(p, NOTE.button),
    locked,
    body: body('  Aitäh, kõik oli hea  '),
    long: { length: long.note.length, end: long.note.slice(-12) },
  };
  const done = (providerName) => {
    p.requestDone = { success: true, request: { id: 'rq' }, providerName };
    return { title: run(p, NOTE.doneTitle), name: run(p, NOTE.doneName), body: run(p, NOTE.doneBody), open: Boolean(run(p, NOTE.openShown)) };
  };
  answer.done = done('Kristi Kask');
  answer.doneNoName = done('');
  Object.assign(p, { requestService: null, requestDone: null, feedbackVisit: null, requestNote: '' });
  return answer;
}

/** A request's thread as the dialog shows it (osa 6b): `threadDeclinesOffer` only changes the placeholder */
function threadAnswer(p, r) {
  p.viewRequest = r;
  p.threadDeclinesOffer = false;
  const placeholder = run(p, THREAD.placeholder);
  p.threadDeclinesOffer = true;
  const placeholderOffer = run(p, THREAD.placeholder);
  return {
    id: r.id,
    dot: run(p, THREAD.dot),
    eyebrow: run(p, THREAD.eyebrow),
    title: run(p, THREAD.title) ?? '',
    sent: run(p, THREAD.sent),
    when: run(p, THREAD.whenShown) ? run(p, THREAD.when) : null,
    price: run(p, THREAD.priceShown) ? run(p, THREAD.price) : null,
    access: run(p, THREAD.accessShown) ? run(p, THREAD.access) : null,
    messages: run(p, THREAD.messages).map((m) => ({
      name: run(p, THREAD.name, { m }),
      time: run(p, THREAD.timeShown, { m }) ? run(p, THREAD.time, { m }) : '',
      text: run(p, THREAD.text, { m }),
      boxed: Boolean(run(p, THREAD.boxed, { m })),
    })),
    form: Boolean(run(p, THREAD.form)),
    withdraw: Boolean(run(p, THREAD.withdraw)),
    placeholder,
    placeholderOffer,
  };
}

/** A server's answer as a screen says it (minu.html failText through errText); `fallback` is a dictionary key */
function errAnswer(c) {
  const p = homeFor({ me: { order: { timeZone: 'Europe/Tallinn' } }, extras: null }, c.lang);
  return p.failText({ status: c.status }, c.data, p.t(c.fallback));
}

/** The Kodu card's long day and the visit card's weekday line, in a zone at a moment */
function dateAnswer(c, setNow) {
  setNow(at(c.now));
  const p = homeFor({ me: { order: { timeZone: c.zone } }, extras: null }, c.lang);
  return { long: p.formatDate(c.at), day: p.homeWeekdayDate(c.at) };
}

// ---- The tests ----

const FIXTURE = JSON.parse(read('functions/test/fixtures/kodu-next.json'));

test('the app\'s copy of Kodu and Ajad answers as minu.html does', async (t) => {
  await loadPage();
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const views = FIXTURE.homes.flatMap((h) => h.views);
  assert.ok(FIXTURE.homes.length >= 25 && views.length >= 40);
  for (const kind of ['unpaid', 'proposal', 'visit', 'request', 'away', 'loading', 'profile', 'calm']) {
    assert.ok(views.some((v) => v.want.next.kind === kind), `a card of kind ${kind}`);
  }
  for (const { code } of LANGUAGES) assert.ok(views.some((v) => v.lang === code), `a view in ${code}`);
  assert.ok(new Set(FIXTURE.homes.map((h) => h.me.order.timeZone)).size >= 2, 'homes in two zones');
  assert.ok(views.some((v) => v.want.next.pending === true), 'a new time waiting');
  assert.ok(FIXTURE.homes.some((h) => h.extras === null && h.views.some((v) => v.want.next.kind === 'visit')), 'a visit before the extras come');
  for (const home of FIXTURE.homes) {
    for (const view of home.views) assert.deepEqual(viewAnswers(home, view, setNow), view.want, `${home.name}, ${view.lang} ${view.now}`);
  }
  assert.ok(FIXTURE.dates.length >= 19 * LANGUAGES.length);
  assert.ok(new Set(FIXTURE.dates.map((c) => c.zone)).size >= 2, 'dates in two zones');
  assert.ok(FIXTURE.dates.some((c) => /\d{4}/.test(c.want.long)) && FIXTURE.dates.some((c) => !/\d{4}/.test(c.want.long)), 'dates with and without a year');
  for (const c of FIXTURE.dates) assert.deepEqual(dateAnswer(c, setNow), c.want, `${c.lang} ${c.at} ${c.zone}`);
  // Osa 6b: a thread in every state, a specialist's message in its box, and the error sentences
  const threads = views.flatMap((v) => v.want.threads);
  for (const s of ['Ootab vastust', 'Kinnitatud', 'Tehtud', 'Vastatud', 'Vajab uut aega', 'Vaadatud üle', 'Tühistatud']) {
    assert.ok(threads.some((th) => th.eyebrow.startsWith(s)), `a thread „${s}“`);
  }
  assert.ok(threads.some((th) => th.messages.some((m) => m.boxed)) && threads.some((th) => th.messages.some((m) => m.name === 'SUKODA')));
  // The note and the answer stand for empty messages, the answer with its time; a dot of „other“; a message without a time
  assert.ok(threads.filter((th) => th.messages.length === 2 && th.messages[1].boxed && th.messages[1].time).length >= 4, 'note and answer with a time');
  // Each of the answer's four time fields, and two of them on one wish (their order decides)
  const answered = FIXTURE.homes.flatMap((h) => h.extras?.requests || []).filter((r) => !(r.messages || []).some((m) => m.text) && r.providerMessage);
  for (const k of ['answeredAt', 'confirmedAt', 'completedAt', 'declinedAt']) assert.ok(answered.some((r) => r[k]), `an answer timed by ${k}`);
  assert.ok(answered.some((r) => r.answeredAt && r.confirmedAt) && answered.some((r) => r.answeredAt && r.declinedAt), 'two answer times on one wish');
  assert.ok(threads.some((th) => th.dot === 'bg-muted-light') && threads.some((th) => th.messages.some((m) => !m.time)));
  // The same thread in the same language at the same moment reads its times in the home's zone
  const threadsOf = (name) => FIXTURE.homes.find((h) => h.name === name).views.flatMap((v) => v.want.threads.map((th) => ({ ...th, lang: v.lang, now: v.now })));
  const tallinn = threadsOf('threads in every state');
  assert.ok(threadsOf('threads in New York').some((a) => tallinn.some((b) => b.id === a.id && b.lang === a.lang && b.now === a.now
    && b.messages.map((m) => m.time).join() !== a.messages.map((m) => m.time).join())), 'message times differ by zone');
  // Every technical word of errText, and a 429 whose map has neither the page's language nor et
  const technical = FIXTURE.errors.map((c) => typeof c.data?.error === 'string' ? c.data.error.toLowerCase() : '').join('|');
  for (const w of ['exception', 'firestore', 'undefined', 'token', 'forbidden', 'method not allowed', 'invalid category', 'unknown action']) assert.ok(technical.includes(w), `an error with „${w}“`);
  assert.ok(FIXTURE.errors.some((c) => c.status === 429 && c.data?.error && typeof c.data.error === 'object' && !c.data.error[c.lang] && !c.data.error.et), 'a 429 in another language');
  assert.ok(FIXTURE.errors.some((c) => typeof c.data?.error === 'string' && c.data.error.length === 199) && FIXTURE.errors.some((c) => typeof c.data?.error === 'string' && c.data.error.length === 200), 'the 200-character edge');
  assert.ok(FIXTURE.errors.some((c) => c.data?.error && typeof c.data.error === 'object' && !c.data.error[c.lang] && c.data.error.et), 'a map without the page language falls back to et');
  assert.ok(FIXTURE.errors.length >= 38);
  // Osa 6c: „Muuda aega“ starts on the visit's day, or on tomorrow for a visit before it; in a zone, near midnight, in summer
  const starts = views.flatMap((v) => v.want.times.upcoming.map((u) => ({ ...u, min: v.want.times.newTimeMin, now: v.now, zone: v.zone })));
  assert.ok(starts.length >= 40 && starts.every((u) => u.newTime.date >= u.min), 'never before tomorrow');
  assert.ok(starts.some((u) => u.newTime.date === u.min) && starts.some((u) => u.newTime.date > u.min));
  assert.ok(starts.some((u) => u.newTime.time >= '23:00' || u.newTime.time <= '01:00'), 'a start near midnight');
  const newTimeOf = (name, id) => FIXTURE.homes.find((h) => h.name === name).views[0].want.times.upcoming.find((u) => u.id === id).newTime;
  assert.equal(newTimeOf('a summer visit seen in winter', 'b-summer').time, '09:00', 'summer time in Tallinn, seen in winter');
  assert.equal(newTimeOf('a summer visit in New York', 'b-summer-ny').date, '2027-06-30', 'the home\'s day, not the UTC day');
  assert.equal(newTimeOf('a summer visit seen in winter', 'b-today').date, '2026-12-12', 'a visit today starts on tomorrow');
  for (const c of FIXTURE.errors) assert.equal(errAnswer(c), c.want, JSON.stringify(c.data));
  // Osa 6d: the name declines in Estonian only; the tag is the home's day with its year; the cut; a home with no
  // housekeeper; a partner's name; a done visit with no time; a cancelled done row has no link
  const named = views.filter((v) => v.want.cards.write);
  assert.ok(named.some((v) => v.lang === 'et' && v.want.cards.write === 'Kirjuta Peetrile'), 'the Estonian allative');
  assert.ok(named.filter((v) => v.lang !== 'et').length >= 6 && named.filter((v) => v.lang !== 'et').every((v) => !/Peetri|Kristile/.test(v.want.cards.write)));
  const noteOf = (name, lang) => FIXTURE.homes.find((h) => h.name === name).views.find((v) => v.lang === lang).want.notes;
  assert.ok(noteOf('a note in New York late at night', 'et').last.body.note.startsWith('[2. detsember 2026] '), 'the New York day, not the UTC day');
  assert.ok(noteOf('a note in Tallinn after midnight', 'et').last.body.note.startsWith('[3. detsember 2026] '), 'the Tallinn day after midnight');
  assert.match(noteOf('the last visit was last year', 'et').last.lead, /2025/);
  assert.equal(noteOf('a note in Tallinn after midnight', 'et').write.body.note, 'Aitäh, kõik oli hea', 'no tag without a visit');
  assert.ok(views.every((v) => v.want.notes.write.long.length === 500));
  assert.ok(views.some((v) => JSON.stringify(v.want.notes.write.locked) === '[true,true,false,true]'), 'five characters after the trim');
  assert.ok(views.some((v) => v.want.cards.last) && views.some((v) => v.want.last && !v.want.cards.last), 'the last visit card shown and held back');
  const free = noteOf('a past visit and no housekeeper now', 'et');
  assert.ok(free.last.notOrderable && free.last.button === 'Soovin seda' && !free.last.locked[0], 'the web sends an empty note with no housekeeper');
  assert.ok(FIXTURE.homes.find((h) => h.name === 'a past visit and no housekeeper now').views.every((v) => v.want.times.past.every((r) => !r.feedback)));
  assert.equal(noteOf('a partner\'s name on the note', 'et').write.eyebrow, 'Sõnum · Puhas Kodu');
  assert.equal(noteOf('a partner\'s name the home does not see', 'et').write.eyebrow, 'Sõnum', 'hidden where the home does not see its partner');
  assert.ok(noteOf('a done visit with no time', 'et').last.body.note === 'Aitäh, kõik oli hea' && noteOf('a done visit with no time', 'et').last.title === 'Tagasiside koduhoidjale');
  assert.ok(views.some((v) => v.want.times.past.some((r) => r.id === 'b-cxp' && !r.feedback)) && views.some((v) => v.want.times.past.some((r) => r.feedback)));
  assert.ok(views.some((v) => v.want.notes.write.done.body !== v.want.notes.write.doneNoName.body), 'a done body with the name');
});

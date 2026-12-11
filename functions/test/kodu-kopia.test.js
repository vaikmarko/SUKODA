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
  const m = html.match(new RegExp('^ {4}(get )?' + name + '\\(([^)]*)\\) \\{(?:\\n([\\s\\S]*?)\\n {4}| (.*) )\\},$', 'm'));
  assert.ok(m, name + ' not found in minu.html');
  return { fn: new Function(m[2], m[3] ?? m[4]), get: m[1] === 'get ' };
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
  'brand', 'cleanerFirst', 'visitLabel', 'formatDate', 'formatTime', 'whenMid', 'whenLine', 'listDate', 'awayRange', 'askedLabel'];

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
    times: {
      pending: p.pendingReschedules.map((r) => run(p, EXPR.pendingAsked, { request: r })),
      pendingLine: run(p, EXPR.pendingLine),
      empty: run(p, EXPR.timesEmpty),
      upcoming: p.upcomingBookings.map((b) => ({ id: b.id, line: run(p, EXPR.upcomingLine, { booking: b }), meta: run(p, EXPR.upcomingMeta, { booking: b }) })),
      past: p.pastBookings.map((b) => ({ id: b.id, date: run(p, EXPR.pastDate, { booking: b }), meta: run(p, EXPR.pastMeta, { booking: b }), note: b.completedNote || '' })),
    },
  };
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
});

/**
 * The store app's copies of the desk's Tööd logic (mobile/lib/desk/today.dart, mobile/lib/dates.dart) answer as
 * haldus.html does. functions/test/fixtures/desk-today.json holds desks and what the page shows on them (desk-requests.json
 * the same for Soovid, mobile/lib/desk/requests.dart and mobile/test/requests_test.dart; desk-calendar.json for Kalender and
 * the visit form, mobile/lib/desk/calendar.dart and mobile/test/calendar_test.dart); this test runs
 * the page's own methods, main.js's own time helpers and the template expressions the app repeats, taken from
 * haldus.html as text. mobile/test/today_test.dart runs the Dart copies on the same file. When the web changes and the
 * app does not, this test goes red: write the web's new answer into the fixture, then change the app until its test
 * is green. Plan: docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 3, "Koopiate test".
 */
// todayHeading reads todayStr + 'T12:00:00' in the process zone: in UTC that noon is the same day from UTC−11 to +11
process.env.TZ = 'UTC';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { pathToFileURL } = require('url');

const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const html = read('haldus.html');
const { LANGUAGES } = require('../lib/keeled');

/** A desk method or getter as the page writes it (haldus-konto.test.js) */
function deskMethod(name) {
  const m = html.match(new RegExp('^ {12}(async |get )?' + name + '\\(([^)]*)\\) \\{(?:\\n([\\s\\S]*?)\\n {12}| (.*) )\\},$', 'm'));
  assert.ok(m, name + ' not found');
  const Fn = m[1] === 'async ' ? (async () => {}).constructor : Function;
  return { fn: new Fn(m[2], m[3] ?? m[4]), get: m[1] === 'get ' };
}

/** COPY with every language after et and en merged in from its assets/js/haldus-<code>.js, as the page builds it */
const COPY = (() => {
  const sandbox = {};
  vm.createContext(sandbox);
  vm.runInContext(html.slice(html.indexOf('const COPY = {'), html.indexOf('const MONTHS =')).replace('const COPY =', 'this.COPY ='), sandbox);
  for (const { code } of LANGUAGES.filter((l) => l.code !== 'et' && l.code !== 'en')) {
    vm.runInContext(read(`assets/js/haldus-${code}.js`)
      .replace(/^export\s+const\s+\w+\s*=/m, 'this.DICT =')
      .replace(/if\s*\(typeof window[\s\S]*$/m, ''), sandbox);
    for (const [k, v] of Object.entries(sandbox.DICT)) if (sandbox.COPY[k] && typeof v === 'string') sandbox.COPY[k][code] = v;
  }
  return sandbox.COPY;
})();

const METHODS = ['t', 'capFirst', 'byTime', 'dateOf', 'clockOf', 'clock', 'fmtTime', 'whenMid', 'whenLine', 'deskLocale', 'liveBookings', 'todayVisits',
  'tomorrowVisits', 'unmarkedPast', 'isCleaningProvider', 'customerOf', 'visitWhen', 'visitEyebrow', 'visitJobLine', 'todayTasks', 'nameOf',
  'maintName', 'addressFor', 'streetTitle', 'hasAccess', 'accessVisible', 'entranceCode', 'visitRows', 'bringValue', 'bringLine',
  'jobText', 'jobRequest', 'standingNote', 'passFact', 'todayHeading', 'httpsUrl', 'floorPlanFor', 'jobPhoto', 'residentPhone',
  'telHref', 'mapsHref', 'currency', 'priceCents', 'sumShort', 'pricePh', 'nextHomeVisit', 'ownClientOrder', 'markTodayDone', 'completeVisit', 'errText',
  'failText', 'cancelVisit'];

/** An expression of the page's markup, found by what stands around it; a template edit fails here or in the answers */
function pageExpr(re, what) {
  const m = html.match(re);
  assert.ok(m, what + ' is not found in haldus.html');
  return m[1];
}

/** A line of spans and text („<span x-text="a"></span> · <span x-text="b"></span>“) as one expression: x-text paints null as nothing */
function lineExpr(inner) {
  return inner.split(/<span x-text="([^"]*)"><\/span>/).map((part, i) => (i % 2 ? `__text(${part})` : JSON.stringify(part))).join(' + ');
}

const EXPR = {
  unmarkedShown: pageExpr(/x-for="b in (unmarkedPast\.slice\([^"]*\))"/, 'the unmarked list'),
  unmarkedLine: lineExpr(pageExpr(/x-for="b in unmarkedPast\.slice[^"]*"[\s\S]*?<p>(.*?)<\/p>/, 'the unmarked row')),
  laterMeta: pageExpr(/x-for="b in todayVisits\.slice\(1\)"[\s\S]*?class="p-row-meta" x-text="([^"]*)"/, 'the later-today row'),
  canMark: pageExpr(/<template x-if="(dateOf\(openedVisit\.scheduledAt\)[^"]*)">/, 'the note and Tehtud of the visit card'),
  doneSubtitle: pageExpr(/x-if="doneInfo"[\s\S]*?<p class="text-muted mt-2" x-text="([^"]*)"/, 'the Tehtud subtitle'),
  doneNotice: pageExpr(/x-if="doneInfo"[\s\S]*?<span x-text="(doneInfo\.notified[^"]*)"/, 'the Tehtud notice line'),
  doneCents: pageExpr(/x-show="doneInfo\.cents"[\s\S]*?<span class="font-medium shrink-0" x-text="([^"]*)"/, 'the Tehtud month line'),
  nextHomeLabel: pageExpr(/<button [^>]*x-show="nextHomeVisit"[^>]*x-text="([^"]*)"/, 'the next-home button'),
};

/** Run a template expression on the desk as Alpine does: names resolve on the desk, `this` is the desk */
function run(desk, expr, scope = {}) {
  const names = Object.keys(scope);
  return new Function('desk', '__text', ...names, `with (desk) { return (${expr}); }`)(desk, (v) => (v == null ? '' : String(v)), ...names.map((n) => scope[n]));
}

/** window.SUKODA_TIME as main.js builds it, in this realm: a vm context has its own Date, which the fake clock misses */
async function loadPage() {
  const { formatUpcoming, formatRecord } = await import(pathToFileURL(path.join(root, 'assets/js/kuupaev.mjs')).href);
  const main = read('assets/js/main.js');
  const window = { scrollTo() {} };
  new Function('window', 'formatUpcoming', 'formatRecord', 'clockText', main.slice(main.indexOf('const TALLINN_TIME_ZONE'), main.indexOf('window.Alpine')))(window, formatUpcoming, formatRecord, require('../lib/riik').clockText);
  // The page's globals the desk methods read: T() (haldus.html), shortAddress (main.js), window.scrollTo
  globalThis.window = window;
  globalThis.T = () => window.SUKODA_TIME;
  globalThis.shortAddress = require('../lib/aadress').shortAddress;
  globalThis.RIIK = () => require('../lib/riik');
}

/** A desk as loadData leaves it: the page's zone is the desk's, today is counted in it, the clock ticked just now */
function deskFor(me, lang) {
  const d = {
    lang, T: COPY, langs: LANGUAGES, provider: me.provider, customers: me.customers, bookings: me.bookings, requests: me.requests,
    maintenanceCatalogue: me.maintenanceCatalogue || [], doneInfo: null, todayNotes: {}, todaySavingId: '', range: {}, toasts: [],
    showToast(s) { this.toasts.push(s); },
  };
  for (const name of METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  globalThis.T().useZone(me.provider && me.provider.timeZone, me.provider && me.provider.country);
  d.todayStr = globalThis.T().getDateString();
  d.nowTick = Date.now();
  return d;
}

/** mapsHref reads the browser: an iPhone opens Apple Maps */
function onAgent(userAgent, fn) {
  const was = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true, writable: true });
  try { return fn(); } finally { Object.defineProperty(globalThis, 'navigator', was); }
}

const at = (iso) => new Date(iso).getTime();

/** Everything Tööd, the visit card and „Jäi ära“ show for one visit */
function visitAnswers(d, b) {
  let sheet = null;
  d.openMsgModal = (o) => { sheet = o; };
  d.cancelVisit(b);
  return {
    eyebrow: d.visitEyebrow(b), street: d.streetTitle(b), jobLine: d.visitJobLine(b), rows: d.visitRows(b), code: d.entranceCode(b),
    time: d.fmtTime(b.scheduledAt), when: d.visitWhen(b), whenLine: d.whenLine(b.scheduledAt),
    laterMeta: run(d, EXPR.laterMeta, { b }), unmarkedLine: run(d, EXPR.unmarkedLine, { b }), canMark: run(d, EXPR.canMark, { openedVisit: b }),
    cancelSubtitle: sheet.subtitle, phone: d.residentPhone(b), address: d.addressFor(b), tel: d.telHref(d.residentPhone(b)),
    photo: d.jobPhoto(b), floorPlan: d.floorPlanFor(b),
  };
}

/** Tööd for one desk at one moment in one language; `setNow` moves the fake clock */
function viewAnswers(me, view, setNow) {
  setNow(at(view.now));
  const d = deskFor(me, view.lang);
  const ids = (list) => list.map((b) => b.id);
  // The visits Tööd lists: a card or a row, each opens or marks one; an extra riding along is part of its clean's card
  const visits = {};
  for (const b of [...d.unmarkedPast, ...d.todayVisits, ...d.tomorrowVisits]) visits[b.id] = visitAnswers(d, b);
  return {
    todayStr: d.todayStr, todayHeading: d.todayHeading(), hasCustomers: d.customers.length > 0, isCleaningProvider: d.isCleaningProvider,
    todayVisits: ids(d.todayVisits), tomorrowVisits: ids(d.tomorrowVisits), unmarkedPast: ids(d.unmarkedPast),
    unmarkedShown: ids(run(d, EXPR.unmarkedShown)), visits,
  };
}

/** Tehtud on the card: markTodayDone with completeVisit answering `res` and the reload bringing `after` */
async function doneAnswers(me, done, setNow) {
  setNow(at(done.now));
  const d = deskFor(me, done.lang);
  d.completeVisit = async () => { d.bookings = done.after; return done.res; };
  await d.markTodayDone(d.bookings.find((b) => b.id === done.visit));
  const next = d.nextHomeVisit;
  return {
    doneInfo: d.doneInfo, subtitle: run(d, EXPR.doneSubtitle), notice: run(d, EXPR.doneNotice), cents: run(d, EXPR.doneCents),
    nextHome: next ? next.id : null, nextHomeLabel: run(d, EXPR.nextHomeLabel),
  };
}

/** Tehtud on an unmarked row: the toast completeVisit says for the server's answer */
async function toastAnswer(res) {
  const d = deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, 'et');
  d.api = async () => ({ ok: true, status: 200, json: async () => res });
  d.loadData = async () => {};
  d.sayVisitError = (s) => { throw new Error(s); };
  await d.completeVisit({ id: 'b1' });
  const key = Object.keys(COPY).find((k) => COPY[k].et === d.toasts[0]);
  assert.ok(key, 'the toast is not a desk text: ' + d.toasts[0]);
  return key;
}

/** „Juhata kohale“: Apple Maps on an iPhone, Google Maps elsewhere */
function mapsAnswer(address) {
  const d = deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, 'et');
  return [onAgent('iPhone', () => d.mapsHref(address)), onAgent('Android', () => d.mapsHref(address))];
}

/** A server error as the desk writes it (failText → errText) */
function errorAnswer(e) {
  const d = deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, e.lang);
  return d.failText({ status: e.status }, e.data, e.fallback ? d.t(e.fallback) : undefined);
}

/** A visit's, a wish's or a line's service name in the desk's language (nameOf) */
function nameAnswer(c) {
  return deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, c.lang).nameOf(c.x);
}

/** dates.json's cases for main.js and the desk: the zone rule, the day, the shift, the clock and the day heading */
function dateAnswers(dates) {
  const time = globalThis.T();
  const d = deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, 'et');
  return {
    zones: dates.zones.map((c) => { time.useZone(c.zone); return { ...c, want: time.timeZone }; }),
    days: dates.days.map((c) => { time.useZone(c.timeZone); return { ...c, want: time.getDateString(c.at) }; }),
    shifts: dates.shifts.map((c) => ({ ...c, want: time.shiftDateString(c.day, c.by) })),
    times: dates.times.map((c) => { time.useZone(c.timeZone); return { ...c, want: d.fmtTime(c.at) }; }),
    headings: dates.headings.map((c) => { time.useZone(c.timeZone); d.lang = c.lang; d.todayStr = c.day; return { ...c, want: d.todayHeading() }; }),
  };
}

// ---- Soovid (mobile/lib/desk/requests.dart) ----

/** The page's own lists and the globals fmtDateLong and timeOptions read (MONTHS, WEEKDAYS, pad) */
const PAGE = (() => {
  const pad = new Function('return ' + pageExpr(/^ {8}const pad = (.*);$/m, 'pad'))();
  const value = (re, what) => new Function('pad', 'return ' + pageExpr(re, what))(pad);
  const list = (name) => value(new RegExp('^ {12}' + name + ': (.*),$', 'm'), name);
  return {
    pad, timeOptions: list('timeOptions'), durationOptions: list('durationOptions'), proposeClocks: list('proposeClocks'),
    homeProfileFields: list('homeProfileFields'),
    MONTHS: value(/^ {8}const MONTHS = (.*);$/m, 'MONTHS'), WEEKDAYS: value(/^ {8}const WEEKDAYS = (.*);$/m, 'WEEKDAYS'),
  };
})();

const WISH_METHODS = ['pendingRequests', 'proposedRequests', 'handledRequests', 'requestStatusLabel', 'requestChip', 'threadMessages',
  'lastThreadText', 'hasNewClientMessage', 'termsFor', 'termsIncluded', 'priceIncluded', 'listPriceFor', 'priceApplies', 'termsLine',
  'requestPriceShown', 'requestPriceSent', 'ownClientRequest', 'fmtDateLong', 'recordDate', 'inLang', 'openConfirmRequest', 'proposeDays',
  'proposeWished', 'openPropose', 'availFormFrom'];

/** An expression the page writes in more than one place: every place must say the same, since the app repeats it once */
function samePageExpr(re, what) {
  const all = [...html.matchAll(re)].map((m) => m[1]);
  assert.ok(all.length, what + ' is not found in haldus.html');
  assert.ok(all.every((x) => x === all[0]), what + ' differs between its places in haldus.html');
  return all[0];
}

/** Spans with an optional x-show as one expression: a hidden span paints nothing, x-text paints null as nothing */
function spansExpr(inner) {
  const parts = inner.split(/<span(?: x-show="([^"]*)")? x-text="([^"]*)"><\/span>/);
  const out = [];
  for (let i = 0; i < parts.length; i += 3) {
    assert.ok(!parts[i].includes('<'), 'a tag the copy does not know in ' + inner);
    if (parts[i]) out.push(JSON.stringify(parts[i]));
    if (i + 2 < parts.length) out.push(parts[i + 1] === undefined ? `__text(${parts[i + 2]})` : `((${parts[i + 1]}) ? __text(${parts[i + 2]}) : '')`);
  }
  return out.join(' + ');
}

const WISH_EXPR = {
  wishMeta: (() => {
    const m = html.match(/x-for="r in pendingRequests"[\s\S]*?<p [^>]*x-show="([^"]*)">\s*(<span x-text="r\.preferredDate[\s\S]*?)\s*<\/p>/);
    assert.ok(m, 'the line of a waiting wish is not found in haldus.html');
    return `(${m[1]}) ? (${spansExpr(m[2])}) : ''`;
  })(),
  speakerOf: samePageExpr(/x-text="(\(m\.by === 'client' \? [^"]*\)) \+ ': '"/g, 'the writer of a message'),
  handledWhen: pageExpr(/x-text="(r\.scheduledAt \? whenLine\([^"]*)"/, 'the day of a handled wish'),
  conflictLine: samePageExpr(/x-text="(inLang\(c\.labels, c\.label\) \|\| [^"]*)"/g, 'the overlapping visit'),
  customerAddress: spansExpr(samePageExpr(/<p class="text-sm font-sans font-light text-muted truncate">(<span x-text="r\.customerName">.*?)<\/p>/g, 'the client and address of a wish')),
};

/** The Tööd desk with Soovid's methods, the catalogue and availForm as loadData leaves them outside the Tööaeg form */
function wishDesk(me, lang) {
  const d = deskFor(me, lang);
  for (const name of WISH_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  Object.assign(d, { catalogue: me.catalogue, durationOptions: PAGE.durationOptions, proposeClocks: PAGE.proposeClocks, activeTab: 'requests', focusForm() {} });
  d.availForm = d.availFormFrom(me.provider && me.provider.availability);
  return d;
}

/** Everything Soovid, „Kinnita“ and „Paku teist aega“ show for one wish */
function wishAnswers(d, r) {
  // A desk as loaded: the web keeps a clock openConfirmRequest added for the rest of the session, the app starts each wish anew
  d.timeOptions = [...PAGE.timeOptions];
  d.openConfirmRequest(r);
  const c = d.confirmModal;
  d.openPropose(r);
  const thread = d.threadMessages(r);
  const shown = d.requestPriceShown(r);
  return {
    statusLabel: d.requestStatusLabel(r.status, r), chip: d.requestChip(r.status).replace('p-badge-', ''), thread,
    speakers: thread.map((m) => run(d, WISH_EXPR.speakerOf, { m, r })), lastThreadText: d.lastThreadText(r), hasNewClientMessage: d.hasNewClientMessage(r),
    termsFor: d.termsFor(r), termsIncluded: d.termsIncluded(r), termsLine: d.termsLine(r), priceIncluded: d.priceIncluded(r),
    listPrice: d.listPriceFor(r, r.serviceId), priceApplies: d.priceApplies(r, r.serviceId), priceShown: shown, priceSent: d.requestPriceSent(r, shown),
    ownClient: d.ownClientRequest(r),
    confirm: { date: c.date, time: c.time, durationMin: c.durationMin, price: c.price, timeOptions: d.timeOptions },
    propose: { date: d.propose.date, time: d.propose.time }, proposeWished: d.proposeWished(),
    wishMeta: run(d, WISH_EXPR.wishMeta, { r }), handledWhen: run(d, WISH_EXPR.handledWhen, { r }), customerAddress: run(d, WISH_EXPR.customerAddress, { r }),
    wishDay: d.fmtDateLong(r.preferredDate),
  };
}

/** Soovid for one desk at one moment in one language: the three lists, every listed wish, the offer's days, the overlaps */
function wishView(desk, view, setNow) {
  setNow(at(view.now));
  const d = wishDesk(desk.me, view.lang);
  const ids = (list) => list.map((r) => r.id);
  const requests = {};
  for (const r of [...d.pendingRequests, ...d.proposedRequests, ...d.handledRequests]) requests[r.id] = wishAnswers(d, r);
  return {
    todayStr: d.todayStr, pendingRequests: ids(d.pendingRequests), proposedRequests: ids(d.proposedRequests), handledRequests: ids(d.handledRequests),
    proposeDays: d.proposeDays, conflictLines: desk.conflicts.map((c) => run(d, WISH_EXPR.conflictLine, { c })),
    fmtDateLong: desk.days.map((v) => d.fmtDateLong(v)), recordDate: desk.days.map((v) => d.recordDate(v)),
    inLang: desk.texts.map((x) => d.inLang(x.texts, x.fallback)), requests,
  };
}

/** The page's easter and holidays, taken as text: holidayName reads holidays as a global */
const HOLIDAYS = (() => {
  const start = html.indexOf('        function easter(y) {');
  const end = html.indexOf('            return holidayCache[y];\n        }\n', start);
  assert.ok(start > 0 && end > start, 'easter and holidays are not found in haldus.html');
  return new Function(html.slice(start, end) + 'return holidayCache[y]; }\nreturn { easter, holidays };')();
})();

const CAL_METHODS = ['calMonthLabel', 'calCells', 'calDays', 'dayVisits', 'chipClass', 'holidayName', 'visitRowMeta', 'visitRowSide',
  'visitIsLive', 'visitIsPast', 'openVisitModal', 'syncVisitPrice', 'activeCustomers', 'firstName', 'svcName', 'ownField'];

const CAL_EXPR = {
  isPast: pageExpr(/const isPast = (new Date\(T\(\)\.tallinnDateTimeToIso\(v\.date, v\.time\)\) < new Date\(\));/, 'saveVisit\'s past check'),
  title: pageExpr(/<h3 id="visit-title"[^>]* x-text="([^"]*)"/, 'the visit form\'s title'),
  subtitle: lineExpr(pageExpr(/<p x-show="visitModal\.bookingId" class="text-muted mt-2">(.*?)<\/p>/, 'the visit form\'s subtitle')),
  cellLabel: pageExpr(/x-for="\(cell, i\) in calCells"[\s\S]*?:aria-label="([^"]*)"/, 'a calendar day\'s label'),
};

/** The page's chip classes by their tone, as the app names them; a class the app does not know stays as it is */
const CHIP_TONES = { 'p-badge-ok': 'ok', 'p-badge-warn': 'warn', 'bg-accent/15 text-black': 'accent' };

/** The Soovid desk with Kalender's methods and the page's globals they read */
function calDesk(me, lang) {
  Object.assign(globalThis, { pad: PAGE.pad, holidays: HOLIDAYS.holidays });
  const d = wishDesk(me, lang);
  for (const name of CAL_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  return d;
}

/** What the visit form opens with, its title and its subtitle */
function visitForm(d, args) {
  d.openVisitModal(args);
  const v = d.visitModal;
  return {
    orderId: v.orderId, bookingId: v.bookingId, customerName: v.customerName, currentStart: v.currentStart, date: v.date, time: v.time,
    durationMin: v.durationMin, serviceId: v.serviceId, note: v.note,
    title: run(d, CAL_EXPR.title, { visitModal: v }), subtitle: v.bookingId ? run(d, CAL_EXPR.subtitle, { visitModal: v }) : '',
  };
}

/** Kalender for one desk at one moment in one language and one month: the grid, every visit in it, the forms, the prices */
function calView(desk, view, setNow) {
  setNow(at(view.now));
  const d = calDesk(desk.me, view.lang);
  d.calMonth = view.month;
  const ids = (list) => list.map((b) => b.id);
  const visits = {};
  for (const cell of d.calCells) {
    for (const b of cell.items) {
      visits[b.id] = {
        chip: CHIP_TONES[d.chipClass(b)] || d.chipClass(b), name: d.firstName(b.customerName), time: d.fmtTime(b.scheduledAt),
        street: d.streetTitle(b), meta: d.visitRowMeta(b, false), metaOwn: d.visitRowMeta(b, true), side: d.visitRowSide(b),
        live: d.visitIsLive(b), past: d.visitIsPast(b), form: visitForm(d, { booking: b }),
      };
    }
  }
  return {
    todayStr: d.todayStr, monthLabel: d.calMonthLabel, weekdays: d.calDays(), activeCustomers: ids(d.activeCustomers),
    cells: d.calCells.map((cell) => ({
      date: cell.date, day: cell.day, items: ids(cell.items), holiday: cell.holiday, label: run(d, CAL_EXPR.cellLabel, { cell }),
    })),
    visits,
    forms: desk.forms.map((f) => visitForm(d, f)),
    prices: desk.prices.map((p) => {
      d.visitModal = { ...p };
      d.syncVisitPrice();
      return { price: d.visitModal.price, applies: d.priceApplies(p, p.serviceId), own: d.ownClientOrder(p.orderId) };
    }),
    // saveVisit's own line: T there is the page's global, not the desk's T
    isPast: desk.moments.map((v) => new Function('v', `return (${CAL_EXPR.isPast});`)(v)),
    holidays: desk.days.map((x) => d.holidayName(x)),
    services: d.catalogue.map((s) => d.svcName(s)),
  };
}

const HOME_METHODS = ['filteredCustomers', 'homeWhen', 'roleLabel', 'nextVisitFor', 'customerUpcoming', 'awayLabel', 'listDate', 'clientSource',
  'sizeLabel', 'scheduleLabel', 'visibleHomeProfileFields', 'inEstonia', 'hasHomeProfile', 'rhythmLine', 'awayLine', 'contactsLine', 'homeInvoice',
  'invoiceMonthLabel', 'sumLabel', 'sumWord', 'invoiceLine'];

const HOME_EXPR = {
  empty: pageExpr(/<p x-show="filteredCustomers\.length === 0"[^>]* x-text="([^"]*)"/, 'the empty Kodud line'),
  search: pageExpr(/<input type="text" x-show="([^"]*)" x-model="customerSearch"/, 'the Kodud search field'),
  invite: pageExpr(/id="homes-invite-link" x-show="([^"]*)"/, 'the invite link under Kodud'),
  inviteUrl: pageExpr(/<span class="min-w-0 truncate select-all" x-text="(\(provider\?\.inviteUrl[^"]*)"/, 'the invite link\'s text'),
  status: pageExpr(/x-text="t\('statusLabel'\)"><\/span><span x-text="([^"]*)"/, 'the home\'s status'),
  rows: pageExpr(/<div class="p-rows mt-3\.5" x-show="([^"]*)">\s*<button type="button" class="p-row" id="detail-row-schedule"/, 'the home\'s rows'),
  schedule: pageExpr(/id="detail-row-schedule" x-show="([^"]*)"/, 'the schedule row'),
  rhythm: pageExpr(/id="detail-row-rhythm" x-show="([^"]*)"/, 'the rhythm row'),
  away: pageExpr(/id="detail-row-away" x-show="([^"]*)"/, 'the away row'),
  addVisit: pageExpr(/x-text="t\('upcomingTitle'\)"><\/p>\s*<button type="button" x-show="([^"]*)"/, 'Lisa visiit on the home'),
  resend: pageExpr(/<div x-show="([^"]*)" class="mt-6">\s*<button type="button" @click="resendPortal\(\)"/, 'Saada rakenduse link uuesti'),
  end: pageExpr(/<div class="text-center mt-3" x-show="([^"]*)">\s*<button type="button" @click="archiveCustomer\(\)"/, 'Lõpeta koostöö'),
};

/** The Kalender desk with Kodud's methods, the invoice and the open card */
function homeDesk(me, lang) {
  const d = calDesk(me, lang);
  for (const name of HOME_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  Object.assign(d, { invoice: me.invoice || { months: [] }, homeProfileFields: PAGE.homeProfileFields, customerSearch: '', detail: { customer: null } });
  return d;
}

/** Kodud for one desk at one moment in one language: the list and its searches, and every home's card */
function homeView(desk, view, setNow) {
  setNow(at(view.now));
  const d = homeDesk(desk.me, view.lang);
  const ids = (list) => list.map((x) => x.id);
  const searches = desk.searches.map((q) => {
    d.customerSearch = q;
    return { q, homes: ids(d.filteredCustomers), empty: d.filteredCustomers.length ? '' : run(d, HOME_EXPR.empty) };
  });
  d.customerSearch = '';
  const homes = {};
  for (const c of d.customers) {
    d.detail.customer = c;
    const shown = (expr) => Boolean(run(d, expr));
    homes[c.id] = {
      when: d.homeWhen(c), source: d.clientSource(c), size: d.sizeLabel(c.size), status: run(d, HOME_EXPR.status),
      profile: d.hasHomeProfile(c) ? d.visibleHomeProfileFields.filter((f) => c.homeProfile?.[f.key]).map((f) => [d.t(f.key), c.homeProfile[f.key]]) : null,
      rows: shown(HOME_EXPR.rows), schedule: shown(HOME_EXPR.schedule) ? d.scheduleLabel(c.schedule) : null,
      rhythm: shown(HOME_EXPR.rhythm) ? d.rhythmLine(c) : null, away: shown(HOME_EXPR.away) ? d.awayLine(c) : null,
      contacts: shown(HOME_EXPR.rows) ? d.contactsLine(c) : null,
      invoice: d.homeInvoice(c.id).map((b) => ({ month: d.invoiceMonthLabel(b.month), sum: b.cents ? d.sumLabel(b.cents) : d.sumWord(b), lines: b.lines.map((l) => d.invoiceLine(l)) })),
      upcoming: ids(d.customerUpcoming(c.id)), addVisit: shown(HOME_EXPR.addVisit), resend: shown(HOME_EXPR.resend), end: shown(HOME_EXPR.end),
    };
  }
  return {
    todayStr: d.todayStr, search: Boolean(run(d, HOME_EXPR.search)), invite: Boolean(run(d, HOME_EXPR.invite)), inviteUrl: run(d, HOME_EXPR.inviteUrl),
    searches, homes,
  };
}

const ADD_METHODS = ['openCustomerModal', 'clientBack', 'blankCustomerForm', 'sizeChoices', 'rhythmChoices', 'weekdayChoices', 'hourChoices',
  'offerServices', 'durationForSize', 'nextWeekday', 'addMonthsStr', 'intervalOf', 'toggleService', 'firstVisitLine', 'saveCustomer',
  'caughtText'];

const ADD_EXPR = {
  day: pageExpr(/<div x-show="([^"]*)">\s*<p class="eyebrow" x-text="t\('dayLabel'\)"/, 'Lisa klient\'s day row'),
  date: pageExpr(/<div x-show="([^"]*)" x-cloak>\s*<label class="eyebrow" for="add-client-date"/, 'Lisa klient\'s date row'),
  time: pageExpr(/<div x-show="([^"]*)">\s*<p class="eyebrow" x-text="t\('timeLabel'\)"/, 'Lisa klient\'s time row'),
  price: pageExpr(/<div x-show="([^"]*)" class="grid sm:grid-cols-2 gap-4 items-end">\s*<div>\s*<label class="eyebrow" for="add-client-price"/, 'Lisa klient\'s price row'),
  services: pageExpr(/<div x-show="([^"]*)">\s*<p class="eyebrow" x-text="t\('whatLabel'\)"/, 'Lisa klient\'s extras'),
};

/** The Kodud desk with Lisa klient's methods. Its api answers a save from the step's answers, in order, and keeps every call. */
function addDesk(me, lang, from) {
  const d = homeDesk(me, lang);
  for (const name of ADD_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  Object.assign(d, {
    calls: [], answers: [], activeTab: from, customerModal: { open: false, form: {} }, availForm: d.availFormFrom(me.provider && me.provider.availability),
    $nextTick() {}, focusForm() {}, logout() { this.calls.push({ logout: true }); },
    async loadData() { this.calls.push({ reload: true }); },
    async api(url, opts) {
      this.calls.push({ url, body: JSON.parse(opts.body) });
      const a = this.answers.shift();
      assert.ok(a, `an answer for ${url}`);
      return { status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => a.data };
    },
  });
  return d;
}

/** Lisa klient for one desk at one moment in one language: what the form opens with and offers, then every step's answer */
async function addView(desk, kase, setNow) {
  setNow(at(kase.now));
  const d = addDesk(desk.me, kase.lang, kase.from);
  d.openCustomerModal();
  const m = d.customerModal;
  const want = {
    back: d.clientBack(), form: JSON.parse(JSON.stringify(m.form)),
    rhythms: d.rhythmChoices.map((r) => [r.id, d.t(r.key)]), sizes: d.sizeChoices.map((c) => [c.id, d.t(c.key)]),
    weekdays: d.weekdayChoices.map((w) => [w.n, w.label]), hours: d.hourChoices, services: d.offerServices.map((x) => [x.id, x.label]),
    servicesShown: Boolean(run(d, ADD_EXPR.services)), steps: [],
  };
  for (const step of kase.steps) {
    if (step.set) {
      Object.assign(m.form, JSON.parse(JSON.stringify(step.set)));
      const shows = Object.fromEntries(['day', 'date', 'time', 'price'].map((k) => [k, Boolean(run(d, ADD_EXPR[k]))]));
      want.steps.push({ firstVisit: d.firstVisitLine(), shows });
    } else if (step.toggle) {
      d.toggleService(step.toggle);
      want.steps.push({ services: [...m.form.services] });
    } else {
      d.calls = []; d.answers = JSON.parse(JSON.stringify(step.save));
      await d.saveCustomer();
      want.steps.push({
        calls: d.calls.filter((c) => c.url).map((c) => ({ url: c.url, body: c.body })), reload: d.calls.some((c) => c.reload),
        done: m.done, error: m.error, existing: m.existingWarning,
      });
    }
  }
  return JSON.parse(JSON.stringify(want));
}

const PART_METHODS = ['openCustomerDetail', 'openDetailView', 'closeDetailView', 'leaveDetailView', 'schedulePreview', 'ruWeekdayOrdinal',
  'saveSchedule', 'saveContacts', 'saveNotes', 'okJson', 'caughtText', 'rowKey', 'maintIntervalLabel', 'maintDueLabel', 'maintSuggestionsFor',
  'maintAction', 'addCustomerAway', 'removeCustomerAway', 'maintName', 'ownField', 'svcName'];

/** A button of Kodu hooldus as the page has it: when it shows, what it posts, what it says */
function rhythmButton(re, what) {
  const m = html.match(re);
  assert.ok(m, what + ' is not found in haldus.html');
  return m.groups;
}
const AWAY_RANGE = html.match(/<p><span x-text="(recordDate\(p\.from\))"><\/span><span x-show="([^"]*)"> – <span x-text="(recordDate\(p\.to\))"><\/span><\/span><\/p>/);
assert.ok(AWAY_RANGE, 'an away row\'s dates are not found in haldus.html');

const PART_EXPR = {
  price: pageExpr(/<div class="sm:col-span-2" x-show="([^"]*)"><label class="eyebrow" for="sched-price"/, 'the schedule\'s price field'),
  addRow: pageExpr(/<button type="button" @click="(detail\.contactsForm\.push\([^"]*\))" class="p-link mt-2"/, 'Lisa rida'),
  removeRow: pageExpr(/<button type="button" @click="(detail\.contactsForm\.splice\([^"]*\))" class="p-link"/, 'a contact\'s Eemalda'),
  dot: pageExpr(/<span class="mt-2 w-2 h-2 rounded-full shrink-0" :class="([^"]*)"><\/span>/, 'a rhythm row\'s dot'),
  who: pageExpr(/<span x-text="maintName\(it\)"><\/span> <span class="text-sm text-muted" x-text="([^"]*)"><\/span>/, 'a rhythm row\'s who'),
  meta: spansExpr(pageExpr(/<p class="text-sm text-muted mt-0\.5">\s*([\s\S]*?)\s*<\/p>/, 'a rhythm row\'s second line')),
  done: rhythmButton(/<button type="button" x-show="(?<show>[^"]*)" @click="(?<click>maintAction\(\{ action: 'done'[^"]*)" :disabled="detail\.saving" class="p-link" x-text="(?<text>[^"]*)"/, 'Tehtud täna'),
  update: rhythmButton(/<button type="button" @click="(?<click>maintAction\(\{ action: 'update'[^"]*)" :disabled="detail\.saving" class="p-link" x-text="(?<text>[^"]*)"/, 'Teen mina'),
  remove: rhythmButton(/<button type="button" x-show="(?<show>[^"]*)" @click="if \(confirm\(t\('removeRowAsk'\)\)\) (?<click>maintAction\(\{ action: 'remove'[^"]*)" :disabled="detail\.saving" class="p-link" x-text="(?<text>[^"]*)"/, 'a rhythm row\'s Eemalda'),
  chip: rhythmButton(/<button type="button" @click="(?<click>maintAction\(\{ action: 'add', catalogId: m\.id \}\))" :disabled="detail\.saving" class="p-chip is-wrap" :class="(?<quiet>[^"]*)" :title="[^"]*" x-text="(?<text>[^"]*)"/, 'a rhythm suggestion'),
  own: rhythmButton(/<button type="button" @click="(?<click>maintAction\(\{ action: 'add', name: [^"]*)" :disabled="(?<off>[^"]*)"/, 'Lisa of an own row'),
  awayRange: `__text(${AWAY_RANGE[1]}) + ((${AWAY_RANGE[2]}) ? ' – ' + __text(${AWAY_RANGE[3]}) : '')`,
  awayMeta: pageExpr(/recordDate\(p\.to\)[^\n]*\n\s*<p class="text-sm text-muted" x-text="([^"]*)"><\/p>/, 'an away row\'s second line'),
  awayOff: pageExpr(/@click="addCustomerAway\(\)" :disabled="([^"]*)"/, 'the away form\'s Salvesta'),
};

/** The Kodud desk with the home's forms open on one home. Its api answers a save from the step's answers, in order. */
function partDesk(me, lang) {
  const d = homeDesk(me, lang);
  // openCustomerDetail keeps the element that opened the card, for the focus when it closes
  globalThis.document = { activeElement: null };
  // Eemalda asks first; the app asks with its own dialog, so here she says yes
  globalThis.confirm = () => true;
  for (const name of PART_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  // loadData takes /me's list, else the page's own (haldus.html:1895, 2026)
  d.maintenanceIntervals = me.maintenanceIntervals || JSON.parse(html.match(/maintenanceIntervals: (\[[\d, ]*\])/)[1]);
  Object.assign(d, {
    calls: [], answers: [], focusShown() {}, logout() { this.calls.push({ logout: true }); },
    async loadData() { this.calls.push({ reload: true }); },
    async api(url, opts) {
      this.calls.push({ url, body: JSON.parse(opts.body) });
      const a = this.answers.shift();
      assert.ok(a, `an answer for ${url}`);
      return { status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => a.data };
    },
  });
  return d;
}

/** A home's schedule, contacts or notes form at a moment in a language: what it opens with, then every step's answer */
async function partView(desk, kase, setNow) {
  setNow(at(kase.now));
  // A save changes the home it was made on: every case starts from the desk as given
  const d = partDesk(JSON.parse(JSON.stringify(desk.me)), kase.lang);
  d.openCustomerDetail(d.customers.find((c) => c.id === kase.home));
  d.openDetailView(kase.view);
  const rows = () => d.detail.contactsForm.map(({ _k, ...r }) => r);
  const card = () => ({ schedule: d.scheduleLabel(d.detail.customer.schedule), contacts: d.contactsLine(d.detail.customer), notes: d.detail.customer.providerNotes || '' });
  const want = { view: d.detail.view, steps: [] };
  if (kase.view === 'schedule') Object.assign(want, { form: { ...d.detail.scheduleForm }, price: Boolean(run(d, PART_EXPR.price)), preview: d.schedulePreview(d.detail.scheduleForm) });
  if (kase.view === 'contacts') want.rows = rows();
  if (kase.view === 'notes') want.notes = d.detail.notes;
  const rhythm = () => ({
    rows: (d.detail.customer.maintenance || []).map((it) => ({
      id: it.id, name: d.maintName(it), who: run(d, PART_EXPR.who, { it }), meta: run(d, PART_EXPR.meta, { it }), dot: run(d, PART_EXPR.dot, { it }),
      done: Boolean(run(d, PART_EXPR.done.show, { it })), switch: run(d, PART_EXPR.update.text, { it }), remove: Boolean(run(d, PART_EXPR.remove.show, { it })),
    })),
    chips: d.maintSuggestionsFor(d.detail.customer).map((m) => ({ id: m.id, label: run(d, PART_EXPR.chip.text, { m }), quiet: Boolean(run(d, PART_EXPR.chip.quiet, { m })['is-quiet']) })),
    form: { ...d.detail.maintForm }, addOff: Boolean(run(d, PART_EXPR.own.off)),
  });
  const away = () => ({
    periods: (d.detail.customer.awayPeriods || []).map((p) => ({ id: p.id, range: run(d, PART_EXPR.awayRange, { p }), meta: run(d, PART_EXPR.awayMeta, { p }) })),
    form: { ...d.detail.awayForm }, saveOff: Boolean(run(d, PART_EXPR.awayOff)),
  });
  if (kase.view === 'rhythm') Object.assign(want, rhythm(), { intervals: d.maintenanceIntervals.map((m) => d.maintIntervalLabel(m)) });
  if (kase.view === 'away') Object.assign(want, away());
  // A press on Kodu rütm or Eemalolek: the requests it sends with the step's answers, its toasts and error, and the screen after
  const press = async (step, go) => {
    d.calls = []; d.toasts = []; d.answers = JSON.parse(JSON.stringify(step.answers));
    await go();
    want.steps.push({
      calls: d.calls.filter((c) => c.url).map((c) => ({ url: c.url, body: c.body })), reload: d.calls.some((c) => c.reload),
      // The page reloads Eemalolek from the server (here a stub), so its periods after a press are the app's own test
      toasts: d.toasts, error: d.detail.error, ...(kase.view === 'rhythm' ? rhythm() : { ...away(), periods: undefined }),
    });
  };
  for (const step of kase.steps) {
    const item = () => d.detail.customer.maintenance.find((x) => x.id === step.item);
    if (step.press) {
      await press(step, () => run(d, PART_EXPR[step.press].click, { it: item() }));
    } else if (step.chip) {
      await press(step, () => run(d, PART_EXPR.chip.click, { m: d.maintenanceCatalogue.find((m) => m.id === step.chip) }));
    } else if (step.maintForm) {
      Object.assign(d.detail.maintForm, step.maintForm);
      want.steps.push({ form: { ...d.detail.maintForm }, addOff: Boolean(run(d, PART_EXPR.own.off)) });
    } else if (step.addOwn) {
      await press(step, () => run(d, PART_EXPR.own.click));
    } else if (step.awayForm) {
      Object.assign(d.detail.awayForm, step.awayForm);
      want.steps.push({ form: { ...d.detail.awayForm }, saveOff: Boolean(run(d, PART_EXPR.awayOff)) });
    } else if (step.saveAway) {
      await press(step, () => d.addCustomerAway());
    } else if (step.removeAway) {
      await press(step, () => d.removeCustomerAway(d.detail.customer.awayPeriods.find((p) => p.id === step.removeAway)));
    } else if (step.set) {
      Object.assign(d.detail.scheduleForm, step.set);
      want.steps.push({ preview: d.schedulePreview(d.detail.scheduleForm), price: Boolean(run(d, PART_EXPR.price)) });
    } else if (step.edit) {
      const { i, ...fields } = step.edit;
      Object.assign(d.detail.contactsForm[i], fields);
      want.steps.push({ rows: rows() });
    } else if (step.add) {
      run(d, PART_EXPR.addRow);
      want.steps.push({ rows: rows() });
    } else if (step.remove != null) {
      run(d, PART_EXPR.removeRow, { i: step.remove });
      want.steps.push({ rows: rows() });
    } else if (step.notes != null) {
      d.detail.notes = step.notes;
      want.steps.push({ notes: d.detail.notes });
    } else {
      d.calls = []; d.toasts = []; d.answers = JSON.parse(JSON.stringify(step.save));
      await d[{ schedule: 'saveSchedule', contacts: 'saveContacts', notes: 'saveNotes' }[kase.view]]();
      want.steps.push({
        calls: d.calls.filter((c) => c.url).map((c) => ({ url: c.url, body: c.body })), reload: d.calls.some((c) => c.reload),
        toasts: d.toasts, error: d.detail.error, view: d.detail.view, card: card(),
      });
    }
  }
  return JSON.parse(JSON.stringify(want));
}

const ACCOUNT_METHODS = ['availFormFrom', 'toggleWorkDay', 'allWeekdayChoices', 'availFormOpen', 'resetAvailDraft', 'saveAvailability',
  'saveProviderAway', 'removeProviderAway', 'saveProfile', 'toggleProfileService', 'fmtDateShort', 'openAccount', 'okJson', 'caughtText',
  'cleanerExtraRows', 'offeredRows', 'addableRows', 'toggleOfferedExtra', 'addOwnService', 'ownField', 'svcName', 'svcHint'];

const ACCOUNT_AWAY = html.match(/x-for="ap in \(provider\?\.awayPeriods \|\| \[\]\)"[\s\S]*?<span><span x-text="([^"]*)"><\/span><span x-show="([^"]*)" x-text="([^"]*)"><\/span><\/span>/);
assert.ok(ACCOUNT_AWAY, 'a period\'s row on Puhkus või eemalolek is not found in haldus.html');

const ACCOUNT_EXPR = {
  meta: pageExpr(/<p class="p-row-meta" x-text="([^"]*)" x-show="isCleaningProvider"><\/p>/, 'Konto card\'s second line'),
  work: pageExpr(/id="acc-row-work"[\s\S]*?<span x-text="([^"]*)"><\/span>/, 'Tööaeg row\'s side'),
  away: pageExpr(/id="acc-row-away"[\s\S]*?<span x-text="([^"]*)"><\/span>/, 'Eemalolek row\'s side'),
  services: pageExpr(/id="acc-row-services" x-show="([^"]*)"/, 'Teenused ja hinnad row\'s condition'),
  // A catalogue row's „Hinnas sees“ box (haldus.html:607): not on Koristus and flowers
  included: pageExpr(/<label x-show="([^"]*)" class="flex items-start gap-2 py-3 text-base text-muted"><input type="checkbox" class="mt-1 accent-black" :value="ex\.id" x-model="availForm\.includedExtras"/, 'a service row\'s „Hinnas sees“'),
  // The fields the steps type into, held to the page: what shows them and the model they write
  priceShown: pageExpr(/<input x-show="([^"]*)" type="text" maxlength="40" class="h-price-in" :placeholder="svcSumHint\(ex\)" [^>]*x-model="availForm\.extraPrices\[ex\.id\]">/, 'a service row\'s price'),
  ownFields: pageExpr(/<template x-for="\(own, i\) in availForm\.ownServices" :key="own\.id">([\s\S]*?)<\/template>/, 'an own service\'s row'),
  awayLine: `__text(${ACCOUNT_AWAY[1]}) + ((${ACCOUNT_AWAY[2]}) ? __text(${ACCOUNT_AWAY[3]}) : '')`,
  // loadData fills Minu andmed from the answer `d`; the page's own literal
  profile: pageExpr(/this\.profileForm = (\{[\s\S]*?\n {20}\});/, 'loadData\'s profileForm'),
};
const EDITABLE_SERVICES = vm.runInNewContext('(' + pageExpr(/editableServices: (\[[\s\S]*?\]),\n/, 'editableServices') + ')');

/** Konto as loadData leaves it, with Tööaeg, Eemalolek or Minu andmed open. Its api answers from the step's answers. */
function accountDesk(me, lang) {
  const d = deskFor(me, lang);
  for (const name of ACCOUNT_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  Object.assign(d, {
    activeTab: 'account', accountOpen: '', pricingStep: false, availSaving: false, availError: '', profileSaving: false, profileError: '',
    providerAway: { from: '', to: '', busy: false, removing: '', error: '', saved: false }, editableServices: EDITABLE_SERVICES,
    servicePickerOpen: true,
    $nextTick() {}, calls: [], answers: [], logout() { this.calls.push({ logout: true }); },
    async loadData() { this.calls.push({ reload: true }); },
    async api(url, opts) {
      this.calls.push({ url, body: JSON.parse(opts.body) });
      const a = this.answers.shift();
      assert.ok(a, `an answer for ${url}`);
      return { status: a.status, ok: a.status >= 200 && a.status < 300, json: async () => a.data };
    },
  });
  globalThis.document = { getElementById: () => null };
  // loadData's this.catalogue = d.catalogue: Teenused ja hinnad lists its rows
  d.catalogue = me.catalogue || [];
  d.availForm = d.availFormFrom(me.provider.availability);
  d.profileForm = new Function('d', `return (${ACCOUNT_EXPR.profile});`).call(d, me);
  return d;
}

/** Konto at a moment in a language: its card and rows, or a screen with what it opens with and every step's answer */
async function accountView(desk, kase, setNow) {
  setNow(at(kase.now));
  // A save changes the desk it was made on: every case starts from the desk as given
  const d = accountDesk(JSON.parse(JSON.stringify(desk.me)), kase.lang);
  if (kase.view === 'konto') {
    return JSON.parse(JSON.stringify({
      name: d.provider.name, meta: d.isCleaningProvider ? run(d, ACCOUNT_EXPR.meta) : '', work: run(d, ACCOUNT_EXPR.work), away: run(d, ACCOUNT_EXPR.away),
      services: Boolean(run(d, ACCOUNT_EXPR.services)),
      days: d.allWeekdayChoices, forms: (kase.saved || []).map((saved) => d.availFormFrom(saved)),
    }));
  }
  // Teenused ja hinnad is a view of its own (openView), the rest open inside Konto
  if (kase.view === 'services') d.activeTab = 'services'; else d.openAccount(kase.view);
  // Copies: the page's toggles change its lists in place, and a step's want is the form at that step
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const work = () => copy(d.availForm);
  const want = { steps: [] };
  if (kase.view === 'work' || kase.view === 'services') want.form = work();
  const rows = () => ({
    offered: d.offeredRows.map((ex) => ({ id: ex.id, name: d.svcName(ex), hint: d.svcHint(ex), included: Boolean(run(d, ACCOUNT_EXPR.included, { ex })) })),
    addable: d.addableRows.map((ex) => ({ id: ex.id, name: d.svcName(ex), hint: d.svcHint(ex) })),
  });
  if (kase.view === 'services') Object.assign(want, rows());
  const own = (id) => d.availForm.ownServices.find((o) => o.id === id);
  const offered = (id) => d.offeredRows.find((ex) => ex.id === id);
  const ownRow = ACCOUNT_EXPR.ownFields;
  for (const model of ['own.name', 'own.included', 'own.price']) assert.ok(ownRow.includes(`x-model="${model}"`), `an own row writes ${model}`);
  const ownPriceShown = ownRow.match(/<input x-show="([^"]*)" type="text" maxlength="40" class="h-price-in"/)[1];
  const removeOwn = ownRow.match(/<button type="button" class="w-11 h-11[^"]*" @click="([^"]*)"/)[1];
  if (kase.view === 'away') want.periods = (d.provider.awayPeriods || []).map((ap) => ({ id: ap.id, line: run(d, ACCOUNT_EXPR.awayLine, { ap }) }));
  if (kase.view === 'profile') want.form = copy(d.profileForm);
  // A save: the requests it sends with the step's answers, its toasts, error line and status line, and the form after
  const press = async (step, go, after) => {
    d.calls = []; d.toasts = []; d.answers = JSON.parse(JSON.stringify(step.answers));
    await go();
    want.steps.push(copy({ calls: d.calls.filter((c) => c.url).map((c) => ({ url: c.url, body: c.body })), toasts: d.toasts, ...after() }));
  };
  for (const step of kase.steps) {
    if (step.day) {
      d.toggleWorkDay(step.day);
      want.steps.push({ days: [...d.availForm.days] });
    } else if (step.work) {
      const { start, end, ...rest } = step.work;
      Object.assign(d.availForm, rest);
      if (start) d.availForm.hours.start = start;
      if (end) d.availForm.hours.end = end;
      want.steps.push({ form: work() });
    } else if (step.saveWork) {
      await press(step, () => d.saveAvailability(), () => ({ error: d.availError, availability: copy(d.provider.availability) }));
    } else if (step.away) {
      Object.assign(d.providerAway, step.away);
      want.steps.push({ form: { from: d.providerAway.from, to: d.providerAway.to } });
    } else if (step.saveAway) {
      await press(step, () => d.saveProviderAway(), () => ({ error: d.providerAway.error, saved: d.providerAway.saved, form: { from: d.providerAway.from, to: d.providerAway.to } }));
    } else if (step.removeAway) {
      await press(step, () => d.removeProviderAway(d.provider.awayPeriods.find((ap) => ap.id === step.removeAway)), () => ({ saved: d.providerAway.saved }));
    } else if (step.service) {
      d.toggleProfileService(step.service);
      want.steps.push({ services: [...d.profileForm.services] });
    } else if (step.profile) {
      Object.assign(d.profileForm, step.profile);
      want.steps.push({ form: copy(d.profileForm) });
    } else if (step.saveProfile) {
      await press(step, () => d.saveProfile(), () => ({ error: d.profileError }));
    } else if (step.extra) {
      d.toggleOfferedExtra(step.extra);
      want.steps.push({ ...rows(), offeredExtras: [...d.availForm.offeredExtras], includedExtras: [...d.availForm.includedExtras] });
    } else if (step.included) {
      assert.ok(run(d, ACCOUNT_EXPR.included, { ex: offered(step.included) }), `${kase.name}: „Hinnas sees“ shows on ${step.included}`);
      // The box's x-model on the array, as Alpine ^3 writes it: ticked goes last, unticked is filtered out
      const list = d.availForm.includedExtras;
      if (list.includes(step.included)) list.splice(list.indexOf(step.included), 1); else list.push(step.included);
      want.steps.push({ includedExtras: [...list] });
    } else if (step.price) {
      assert.ok(run(d, ACCOUNT_EXPR.priceShown, { ex: offered(step.price.id) }), `${kase.name}: the price field of ${step.price.id} shows`);
      d.availForm.extraPrices[step.price.id] = step.price.value;
      want.steps.push({ extraPrices: copy(d.availForm.extraPrices) });
    } else if (step.own) {
      // Its id is random on both sides: the step names it, and the app's own test pins its shape
      d.addOwnService();
      const row = d.availForm.ownServices[d.availForm.ownServices.length - 1];
      const { id, ...added } = copy(row);
      want.steps.push({ added, idTaken: /^own-[a-z0-9]{4,16}$/.test(id), servicePickerOpen: d.servicePickerOpen });
      row.id = step.own;
    } else if (step.ownEdit) {
      const { id, ...rest } = step.ownEdit;
      if ('price' in rest) assert.ok(run(d, ownPriceShown, { own: own(id) }), `${kase.name}: the price field of ${id} shows`);
      Object.assign(own(id), rest);
      want.steps.push({ ownServices: copy(d.availForm.ownServices) });
    } else if (step.removeOwn) {
      run(d, removeOwn, { own: own(step.removeOwn), i: d.availForm.ownServices.indexOf(own(step.removeOwn)) });
      want.steps.push({ ownServices: copy(d.availForm.ownServices) });
    } else if (step.saveServices) {
      await press(step, () => d.saveAvailability(), () => ({ error: d.availError, availability: copy(d.provider.availability) }));
    }
  }
  return JSON.parse(JSON.stringify(want));
}

const MONEY_METHODS = ['earnedLabel', 'hasOwnClients', 'invoiceMonthLabel', 'isInvoiced', 'downloadInvoiceCsv', 'currentMonthKey', 'monthChoices',
  'monthPos', 'monthBlock', 'currentMonthCents', 'monthGenitive', 'monthCountLine', 'homeCountLine', 'countWord', 'sumWord', 'inLang', 'planHomes',
  'planRowText', 'planRenewal', 'fmtDateShort'];

/** A line of spans, some shown only on a condition („<span x-show="s" x-text="e"></span>“), as one expression */
function spanLine(inner) {
  const bits = inner.split(/<span(?: x-show="([^"]*)")? x-text="([^"]*)"><\/span>/);
  const parts = [];
  for (let i = 0; i < bits.length; i += 3) {
    if (bits[i]) parts.push(JSON.stringify(bits[i]));
    if (i + 2 < bits.length) parts.push(bits[i + 1] ? `((${bits[i + 1]}) ? __text(${bits[i + 2]}) : '')` : `__text(${bits[i + 2]})`);
  }
  return parts.join(' + ');
}

const MONEY_EXPR = {
  // Konto's rows (haldus.html 661–687)
  monthShown: pageExpr(/id="acc-row-month" x-show="([^"]*)"/, 'the month row\'s condition'),
  monthLabel: pageExpr(/id="acc-row-month"[^>]*>\s*<span class="p-row-name" x-text="([^"]*)"/, 'the month row\'s name'),
  monthSide: pageExpr(/id="acc-row-month"[\s\S]*?<span x-text="([^"]*)"><\/span>/, 'the month row\'s side'),
  earnedShown: pageExpr(/<div class="p-line h-pad" x-show="([^"]*)">\s*<span class="p-row-name" x-text="t\('earned'\)"/, 'the earned line\'s condition'),
  earnedSide: pageExpr(/x-text="t\('earned'\)"><\/span>\s*<span class="p-row-side text-muted" x-text="([^"]*)"/, 'the earned line\'s side'),
  planSide: pageExpr(/id="acc-row-plan"[\s\S]*?<span x-text="([^"]*)"><\/span>/, 'the plan row\'s side'),
  colleagueShown: pageExpr(/id="acc-row-colleague" x-show="([^"]*)"/, 'the colleague row\'s condition'),
  colleagueSide: pageExpr(/id="acc-row-colleague"[\s\S]*?<span x-text="([^"]*)"><\/span>/, 'the colleague row\'s side'),
  // The month (530–564)
  title: pageExpr(/id="acc-month-title" tabindex="-1" x-text="([^"]*)"/, 'the month\'s title'),
  prevOff: pageExpr(/class="p-stepper-btn" :disabled="([^"]*)" @click="monthIndex = monthPos - 1"/, 'the previous month\'s button'),
  nextOff: pageExpr(/class="p-stepper-btn" :disabled="([^"]*)" @click="monthIndex = monthPos \+ 1"/, 'the next month\'s button'),
  total: pageExpr(/<p class="h-big-sum mt-2" x-text="([^"]*)"/, 'the month\'s sum'),
  countShown: pageExpr(/<p class="text-muted mt-2" x-show="([^"]*)" x-text="monthCountLine/, 'the count line\'s condition'),
  countLine: pageExpr(/<p class="text-muted mt-2" x-show="[^"]*" x-text="(monthCountLine[^"]*)"/, 'the count line'),
  empty: pageExpr(/<p x-show="([^"]*)" class="text-sm text-muted mt-5" x-text="t\('monthEmpty'\)"/, 'the empty month'),
  homes: pageExpr(/x-for="home in ([^"]*)" :key="home\.orderId/, 'the month\'s homes'),
  homeName: pageExpr(/x-for="home in [\s\S]*?<span class="p-row-name" x-text="([^"]*)"/, 'a home\'s name'),
  homeMeta: pageExpr(/x-for="home in [\s\S]*?<span class="p-row-meta" x-text="([^"]*)"/, 'a home\'s count'),
  homeSum: pageExpr(/<span class="h-month-side">\s*<span class="block font-medium" x-text="([^"]*)"/, 'a home\'s sum'),
  sent: pageExpr(/<span x-show="([^"]*)" class="block text-sm text-muted mt-0\.5" x-text="t\('invoiceSentDone'\)"/, '„Arve saadetud“'),
  mark: pageExpr(/<button type="button" x-show="([^"]*)" class="p-link text-right" @click="toggleInvoiceSent/, '„Märgi arve saadetuks“'),
  bar: pageExpr(/<div class="p-order-bar is-stack" x-show="([^"]*)">\s*<button type="button" class="p-go is-wide" @click="downloadInvoiceCsv/, 'the statement\'s bar'),
  // Pakett (792–823) and Kutsu kolleeg (827–848)
  planLine: spanLine(pageExpr(/id="acc-plan-title"[^>]*><\/h1>\s*<p class="text-muted mt-2">([\s\S]*?)<\/p>/, 'Pakett\'s line')),
  invoiceLine: lineExpr(pageExpr(/x-for="inv in invoices"[\s\S]*?<span class="min-w-0">((?:<span x-text="[^"]*"><\/span>| · )+)<\/span>/, 'an invoice\'s line')),
  invoiceAmount: pageExpr(/x-for="inv in invoices"[\s\S]*?<span class="font-serif text-base" x-text="([^"]*)"/, 'an invoice\'s sum'),
  invoiceHref: pageExpr(/<a :href="([^"]*)" target="_blank" rel="noopener" class="p-link">PDF<\/a>/, 'an invoice\'s PDF'),
  colleagueLink: pageExpr(/id="acc-colleague-title"[\s\S]*?<span class="min-w-0 truncate select-all" x-text="([^"]*)"/, 'the colleague link'),
  colleagues: pageExpr(/x-for="\(c, i\) in ([^"]*)" :key="i"/, 'the invited colleagues'),
  colleagueRow: pageExpr(/x-text="c\.name"><\/span>\s*<span class="p-row-side text-muted" x-text="([^"]*)"/, 'an invited colleague\'s side'),
};

/** The statement downloadInvoiceCsv hands the browser: the Blob's text and type, and the file's name */
function statementOf(d, block) {
  let file = null;
  const was = { Blob: globalThis.Blob, URL: globalThis.URL, document: globalThis.document };
  globalThis.Blob = class { constructor(parts, opts) { this.text = parts.join(''); this.type = opts.type; } };
  globalThis.URL = { createObjectURL: (b) => { file = { text: b.text, type: b.type }; return 'blob:statement'; }, revokeObjectURL() {} };
  globalThis.document = { createElement: () => ({ click() { file.name = this.download; } }) };
  try { d.downloadInvoiceCsv(block); } finally { Object.assign(globalThis, was); }
  return file;
}

/** Konto's money rows, every month of Kuu kokkuvõte with its statement, Pakett and Kutsu kolleeg, at a moment in a language */
function moneyView(desk, kase, setNow) {
  setNow(at(kase.now));
  const me = JSON.parse(JSON.stringify(desk.me));
  const d = deskFor(me, kase.lang);
  for (const name of MONEY_METHODS) {
    const m = deskMethod(name);
    if (m.get) Object.defineProperty(d, name, { get: m.fn, configurable: true }); else d[name] = m.fn;
  }
  // loadData keeps these from /me (2027–2033), loadEarned and loadInvoices their own answers
  Object.assign(d, {
    invoice: me.invoice || { months: [] }, billing: me.billing, colleagueUrl: me.colleagueUrl || null, colleagues: me.colleagues || [],
    earnedCents: kase.earned === undefined ? null : kase.earned, invoices: kase.invoices || [], monthIndex: -1,
  });
  const opens = d.monthPos;
  const months = d.monthChoices.map((_, i) => {
    d.monthIndex = i;
    const block = d.monthBlock;
    return {
      month: block.month, title: run(d, MONEY_EXPR.title), prevOff: Boolean(run(d, MONEY_EXPR.prevOff)), nextOff: Boolean(run(d, MONEY_EXPR.nextOff)),
      total: run(d, MONEY_EXPR.total), count: run(d, MONEY_EXPR.countShown) ? run(d, MONEY_EXPR.countLine) : null,
      empty: Boolean(run(d, MONEY_EXPR.empty)),
      homes: run(d, MONEY_EXPR.homes).map((home) => ({
        name: run(d, MONEY_EXPR.homeName, { home }), meta: run(d, MONEY_EXPR.homeMeta, { home }), sum: run(d, MONEY_EXPR.homeSum, { home }),
        sent: Boolean(run(d, MONEY_EXPR.sent, { home })), mark: Boolean(run(d, MONEY_EXPR.mark, { home })),
      })),
      statement: run(d, MONEY_EXPR.bar) ? statementOf(d, block) : null,
    };
  });
  d.monthIndex = -1;
  return JSON.parse(JSON.stringify({
    konto: {
      month: run(d, MONEY_EXPR.monthShown) ? { label: run(d, MONEY_EXPR.monthLabel), side: run(d, MONEY_EXPR.monthSide) } : null,
      earned: run(d, MONEY_EXPR.earnedShown) ? run(d, MONEY_EXPR.earnedSide) : null,
      plan: run(d, MONEY_EXPR.planSide),
      colleague: run(d, MONEY_EXPR.colleagueShown) ? run(d, MONEY_EXPR.colleagueSide) : null,
    },
    opens, months,
    plan: {
      line: run(d, MONEY_EXPR.planLine),
      invoices: d.invoices.map((inv) => ({
        line: run(d, MONEY_EXPR.invoiceLine, { inv }), amount: run(d, MONEY_EXPR.invoiceAmount, { inv }), href: run(d, MONEY_EXPR.invoiceHref, { inv }),
      })),
    },
    colleague: {
      link: run(d, MONEY_EXPR.colleagueLink),
      rows: run(d, MONEY_EXPR.colleagues).map((c) => ({ name: c.name, side: run(d, MONEY_EXPR.colleagueRow, { c }) })),
    },
  }));
}

/** The example prices in the desk's empty price fields, in what she charges in */
const PLACEHOLDERS = {
  visit: pageExpr(/<input id="visit-price"[^>]*:placeholder="([^"]*)"/, 'Lisa visiit\'s price'),
  confirm: pageExpr(/<input id="confirm-price"[^>]*:placeholder="([^"]*)"/, 'a wish\'s price'),
  client: pageExpr(/<input id="add-client-price"[^>]*:placeholder="([^"]*)"/, 'Lisa klient\'s price'),
  schedule: pageExpr(/<input id="sched-price"[^>]*:placeholder="([^"]*)"/, 'the schedule\'s price field\'s example'),
  own: pageExpr(/:placeholder="([^"]*)" :aria-label="\(own\.name/, 'an own service\'s price'),
  note: pageExpr(/<input id="work-price-note"[^>]*:placeholder="([^"]*)"/, 'the price line'),
};
const placeholderAnswer = (d) => Object.fromEntries(Object.entries(PLACEHOLDERS).map(([k, expr]) => [k, run(d, expr)]));

/** countWord: the number and its word in the desk's language */
function countAnswer(c) {
  const d = deskFor({ provider: {}, customers: [], bookings: [], requests: [] }, c.lang);
  d.countWord = deskMethod('countWord').fn;
  return d.countWord(c.n, c.kind);
}

// ---- The tests ----

const FIXTURE = JSON.parse(read('functions/test/fixtures/desk-today.json'));
const DATES = JSON.parse(read('functions/test/fixtures/dates.json'));
const WISHES = JSON.parse(read('functions/test/fixtures/desk-requests.json'));
const CALENDAR = JSON.parse(read('functions/test/fixtures/desk-calendar.json'));
const HOMES = JSON.parse(read('functions/test/fixtures/desk-homes.json'));
const ADDS = JSON.parse(read('functions/test/fixtures/desk-addclient.json'));
const PARTS = JSON.parse(read('functions/test/fixtures/desk-homeparts.json'));
const ACCOUNT = JSON.parse(read('functions/test/fixtures/desk-account.json'));
const MONEY = JSON.parse(read('functions/test/fixtures/desk-money.json'));

test('the app\'s copies of the desk\'s Tööd logic answer as haldus.html does', async (t) => {
  await loadPage();
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  assert.ok(FIXTURE.desks.length >= 11);
  assert.ok(FIXTURE.desks.flatMap((d) => d.views).length >= 29);
  assert.ok(FIXTURE.desks.flatMap((d) => d.done || []).length >= 4);
  assert.ok(FIXTURE.toasts.length >= 7 && FIXTURE.maps.length >= 5 && FIXTURE.errors.length >= 21 && FIXTURE.names.length >= 9);
  for (const desk of FIXTURE.desks) {
    for (const view of desk.views) {
      assert.deepEqual(viewAnswers(desk.me, view, setNow), view.want, `${desk.name}, ${view.lang} ${view.now}`);
    }
    for (const done of desk.done || []) {
      assert.deepEqual(await doneAnswers(desk.me, done, setNow), done.want, `${desk.name}, Tehtud on ${done.visit}`);
    }
  }
  for (const c of FIXTURE.toasts) assert.equal(await toastAnswer(c.res), c.want, JSON.stringify(c.res));
  for (const m of FIXTURE.maps) assert.deepEqual(mapsAnswer(m.address), m.want, m.address);
  for (const e of FIXTURE.errors) assert.equal(errorAnswer(e), e.want, JSON.stringify(e));
  for (const c of FIXTURE.names) assert.equal(nameAnswer(c), c.want, JSON.stringify(c));
});

test('the day, the clock and the day heading of dates.json read as main.js and the desk write them', async () => {
  await loadPage();
  const got = dateAnswers(DATES);
  assert.ok(DATES.zones.length >= 6 && DATES.days.length >= 12 && DATES.shifts.length >= 8 && DATES.times.length >= 10);
  assert.ok(DATES.headings.length >= 13 * LANGUAGES.length);
  for (const part of ['zones', 'days', 'shifts', 'times', 'headings']) assert.deepEqual(got[part], DATES[part], part);
  for (const { code: lang } of LANGUAGES) {
    assert.equal(new Set(DATES.headings.filter((c) => c.lang === lang).map((c) => c.want.split(/[ ,]/)[0])).size, 7, `every weekday in ${lang}`);
  }
});

test('the app\'s copies of the desk\'s Soovid logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  assert.deepEqual({ durationOptions: PAGE.durationOptions, proposeClocks: PAGE.proposeClocks },
    { durationOptions: WISHES.durationOptions, proposeClocks: WISHES.proposeClocks });
  // Every list has a floor: an emptied list would pass on both sides
  const views = WISHES.desks.flatMap((d) => d.views);
  assert.ok(WISHES.desks.length >= 4 && views.length >= 5);
  assert.ok(views.flatMap((v) => Object.keys(v.want.requests)).length >= 98);
  for (const { code } of LANGUAGES) assert.ok(views.some((v) => v.lang === code), `a view in ${code}`);
  for (const desk of WISHES.desks) {
    for (const view of desk.views) assert.deepEqual(wishView(desk, view, setNow), view.want, `${desk.name}, ${view.lang} ${view.now}`);
  }
});

test('the app\'s copies of the desk\'s Kalender logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const views = CALENDAR.desks.flatMap((d) => d.views);
  assert.ok(CALENDAR.desks.length >= 4 && views.length >= 10);
  assert.ok(views.flatMap((v) => Object.keys(v.want.visits)).length >= 40);
  for (const { code } of LANGUAGES) assert.ok(views.some((v) => v.lang === code), `a view in ${code}`);
  for (const desk of CALENDAR.desks) {
    for (const view of desk.views) assert.deepEqual(calView(desk, view, setNow), view.want, `${desk.name}, ${view.lang} ${view.now} ${view.month}`);
  }
  assert.ok(Object.keys(CALENDAR.easter).length >= 60);
  for (const [y, want] of Object.entries(CALENDAR.easter)) assert.equal(HOLIDAYS.easter(Number(y)).toISOString().slice(0, 10), want, `easter ${y}`);
  for (const [y, want] of Object.entries(CALENDAR.holidays)) assert.deepEqual(HOLIDAYS.holidays(Number(y)), want, `holidays ${y}`);
  for (const c of CALENDAR.monthLabels) {
    const d = calDesk({ provider: { timeZone: 'Europe/Tallinn' }, customers: [], bookings: [], requests: [], catalogue: [] }, c.lang);
    d.calMonth = c.month;
    assert.equal(d.calMonthLabel, c.want, `${c.lang} ${c.month}`);
  }
});

test('the app\'s copies of the desk\'s Kodud logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  assert.deepEqual(PAGE.homeProfileFields, HOMES.homeProfileFields);
  // Every list has a floor: an emptied list would pass on both sides
  const views = HOMES.desks.flatMap((d) => d.views);
  assert.ok(HOMES.desks.length >= 3 && views.length >= 8);
  assert.ok(views.flatMap((v) => Object.keys(v.want.homes)).length >= 50);
  for (const { code } of LANGUAGES) assert.ok(views.some((v) => v.lang === code), `a view in ${code}`);
  for (const desk of HOMES.desks) {
    for (const view of desk.views) assert.deepEqual(homeView(desk, view, setNow), view.want, `${desk.name}, ${view.lang} ${view.now}`);
  }
});

test('the app\'s copy of the desk\'s Lisa klient answers as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const cases = ADDS.desks.flatMap((d) => d.cases);
  assert.ok(ADDS.desks.length >= 4 && cases.length >= 12);
  assert.ok(cases.flatMap((c) => c.want.steps).filter((s) => s.calls).length >= 14);
  for (const { code } of LANGUAGES) assert.ok(cases.some((c) => c.lang === code), `a case in ${code}`);
  for (const desk of ADDS.desks) {
    for (const kase of desk.cases) assert.deepEqual(await addView(desk, kase, setNow), kase.want, `${desk.name}, ${kase.name}`);
  }
});

test('the app\'s copies of the home\'s form logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const cases = PARTS.desks.flatMap((d) => d.cases);
  assert.ok(PARTS.desks.length >= 2 && cases.length >= 14);
  assert.ok(cases.flatMap((c) => c.want.steps).filter((s) => s.preview).length >= 29);
  assert.ok(cases.flatMap((c) => c.want.steps).filter((s) => s.calls).length >= 14);
  for (const { code } of LANGUAGES) assert.ok(cases.some((c) => c.lang === code), `a case in ${code}`);
  // and every view a save that posts
  for (const view of ['schedule', 'contacts', 'notes', 'rhythm', 'away']) {
    assert.ok(cases.some((c) => c.view === view && c.want.steps.some((s) => s.calls && s.calls.length)), `a save on ${view}`);
  }
  // Kodu rütm: every button, a toast with and without a mail, and both screens in every language
  const rhythm = cases.filter((c) => c.view === 'rhythm').flatMap((c) => c.want.steps).filter((s) => s.calls);
  for (const action of ['done', 'update', 'remove', 'add']) assert.ok(rhythm.filter((s) => s.calls.some((c) => c.body.action === action)).length >= 2, `two ${action} presses`);
  for (const view of ['rhythm', 'away']) for (const { code } of LANGUAGES) assert.ok(cases.some((c) => c.view === view && c.lang === code), `${view} in ${code}`);
  for (const desk of PARTS.desks) {
    for (const kase of desk.cases) assert.deepEqual(await partView(desk, kase, setNow), kase.want, `${desk.name}, ${kase.name}`);
  }
});

test('the app\'s copies of the desk\'s Konto logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const cases = ACCOUNT.desks.flatMap((d) => d.cases);
  assert.ok(ACCOUNT.desks.length >= 2 && cases.length >= 14);
  for (const { code } of LANGUAGES) for (const view of ['konto', 'away']) assert.ok(cases.some((c) => c.view === view && c.lang === code), `${view} in ${code}`);
  // A cleaner with no districts yet, every month's short name in every language, and Minu andmed with no chip of hers
  const kontos = cases.filter((c) => c.view === 'konto');
  assert.ok(kontos.some((c) => c.want.meta && !c.want.meta.includes('·')), 'Konto of a cleaner with no districts');
  for (const { code } of LANGUAGES) assert.ok(kontos.some((c) => c.lang === code && c.want.away.split(', ').length >= 12), `every month in ${code}`);
  assert.ok(ACCOUNT.desks.some((d) => (d.me.provider.services || []).every((x) => x === 'flowers') && d.cases.some((c) => c.view === 'profile')));
  // Teenused ja hinnad in every language, and a cleaner whose catalogue has no flowers (Madrid)
  for (const { code } of LANGUAGES) assert.ok(cases.some((c) => c.view === 'services' && c.lang === code), `services in ${code}`);
  assert.ok(cases.some((c) => c.view === 'services' && c.want.offered.length + c.want.addable.length > 0 && ![...c.want.offered, ...c.want.addable].some((r) => r.id === 'flowers')));
  assert.ok(cases.some((c) => c.view === 'services' && c.want.steps.some((s) => s.offered && !s.offered.length)), 'every row taken off');
  for (const [what, has] of [['an own service added', (s) => s.added], ['a box ticked', (s) => s.includedExtras && !s.offered],
    ['a price typed', (s) => s.extraPrices], ['an own service edited', (s) => s.ownServices]]) {
    assert.ok(cases.some((c) => c.view === 'services' && c.want.steps.some(has)), what);
  }
  assert.ok(cases.some((c) => c.view === 'services' && !c.want.addable.length), 'a new cleaner offers every row');
  for (const [view, save] of [['work', 'saveWork'], ['away', 'saveAway'], ['profile', 'saveProfile'], ['services', 'saveServices']]) {
    assert.ok(cases.filter((c) => c.view === view).flatMap((c) => c.steps).filter((s) => s[save]).length >= 3, `three saves on ${view}`);
  }
  for (const desk of ACCOUNT.desks) {
    for (const kase of desk.cases) assert.deepEqual(await accountView(desk, kase, setNow), kase.want, `${desk.name}, ${kase.name}`);
  }
});

test('the app\'s copies of the desk signup\'s trades answer as haldus.html does', () => {
  const { zones, toggles } = ACCOUNT.signup;
  // Every list has a floor: an emptied list would pass on both sides
  assert.ok(zones.length >= 8 && zones.some((c) => c.want) && zones.some((c) => !c.want) && toggles.length >= 3);
  assert.ok(toggles.every((c) => c.steps.length > 0 && c.want.length === c.steps.length));
  const inEstonia = deskMethod('zoneInEstonia').fn;
  for (const c of zones) assert.equal(inEstonia(c.zone), c.want, String(c.zone));
  const toggle = deskMethod('toggleSignupService').fn;
  for (const c of toggles) {
    const d = { signupForm: { services: ['cleaning'] } };
    assert.deepEqual(c.steps.map((id) => (toggle.call(d, id), [...d.signupForm.services])), c.want, c.steps.join(' '));
  }
  // The app draws the signup's chips from Minu andmed's list (account.dart editableServices): the web's two lists agree
  const signup = vm.runInNewContext('(' + pageExpr(/signupServices: (\[[\s\S]*?\]),\n/, 'signupServices') + ')');
  assert.deepEqual(JSON.parse(JSON.stringify(signup)), JSON.parse(JSON.stringify(EDITABLE_SERVICES)));
});

test('the app\'s copies of the desk\'s month, plan and colleague logic answer as haldus.html does', async (t) => {
  await loadPage();
  Object.assign(globalThis, { MONTHS: PAGE.MONTHS, WEEKDAYS: PAGE.WEEKDAYS });
  t.mock.timers.enable({ apis: ['Date'], now: 0 });
  const setNow = (ms) => t.mock.timers.setTime(ms);
  // Every list has a floor: an emptied list would pass on both sides
  const cases = MONEY.desks.flatMap((d) => d.cases);
  assert.ok(MONEY.desks.length >= 10 && cases.length >= 36);
  for (const currency of ['USD', 'GBP']) assert.ok(MONEY.desks.some((d) => d.me.provider.currency === currency), currency);
  for (const { code } of LANGUAGES) {
    assert.ok(cases.some((c) => c.lang === code && c.want.konto.month && c.want.months.some((m) => m.statement)), `a month with a statement in ${code}`);
    assert.ok(cases.some((c) => c.lang === code && c.want.plan.invoices.length), `invoices in ${code}`);
    assert.ok(cases.some((c) => c.lang === code && c.want.colleague.rows.length), `colleagues in ${code}`);
  }
  const months = cases.flatMap((c) => c.want.months);
  const homes = months.flatMap((m) => m.homes);
  for (const [what, ok] of [['a marked home', homes.some((h) => h.sent)], ['a home to mark', homes.some((h) => h.mark)],
    ['a home that cannot be marked', homes.some((h) => !h.sent && !h.mark)], ['a month with no work', months.some((m) => m.empty)],
    ['two months', cases.some((c) => c.want.months.length === 2)], ['no own homes', cases.some((c) => !c.want.konto.month)],
    ['the earned line', cases.some((c) => c.want.konto.earned)], ['no earned line', cases.some((c) => !c.want.konto.earned)],
    ['no colleague row', cases.some((c) => !c.want.konto.colleague)],
    ['a deleted home to mark', homes.some((h) => h.name === 'Kustutatud kodu' && h.mark)],
    ['a line with no name', MONEY.desks.some((d) => (d.me.invoice.months || []).some((m) => m.homes.some((h) => h.lines.some((l) => !l.name))))],
    ['a home with only flowers', homes.some((h) => h.meta && !/\d/.test(h.meta))],
    ...[['a plan that ends, paid', (b) => b.cancelAtPeriodEnd && b.status !== 'past_due'], ['a failed payment that renews', (b) => b.status === 'past_due' && !b.cancelAtPeriodEnd],
      ['a free month beside a subscription', (b) => b.grantUntil && b.hasSubscription]].map(([what, is]) => [what, MONEY.desks.some((d) => d.me.billing.hasSubscription !== undefined && is(d.me.billing))]),
    ['an invoice with no day and no PDF', cases.some((c) => c.want.plan.invoices.some((i) => i.line.startsWith(' · ') && !i.href.endsWith('/pdf')))], ['a failed payment', cases.some((c) => c.want.plan.line.includes(' · ') && c.want.konto.plan === c.want.konto.plan.charAt(0).toLocaleUpperCase() + c.want.konto.plan.slice(1) && !/\d/.test(c.want.konto.plan))]]) {
    assert.ok(ok, what);
  }
  // Dollars, pounds and a server from before the field, which is euros
  for (const currency of ['USD', 'GBP', undefined]) assert.ok(MONEY.placeholders.some((c) => c.currency === currency), `placeholders in ${currency}`);
  for (const c of MONEY.placeholders) {
    assert.deepEqual(placeholderAnswer(deskFor({ provider: { currency: c.currency }, customers: [], bookings: [], requests: [] }, c.lang)), c.want, `${c.currency} ${c.lang}`);
  }
  assert.ok(MONEY.counts.length >= 180);
  for (const desk of MONEY.desks) {
    for (const kase of desk.cases) assert.deepEqual(moneyView(desk, kase, setNow), kase.want, `${desk.name}, ${kase.name}`);
  }
  for (const c of MONEY.counts) assert.equal(countAnswer(c), c.want, JSON.stringify(c));
});

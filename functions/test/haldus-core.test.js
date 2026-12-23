/**
 * Unit tests for functions/lib/haldus-core.js — pure logic, no Firebase.
 * Run: npm test   (node --test functions/test/)
 *
 * Dates below are anchored to September 2026 (2026-09-01 is a Tuesday).
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../lib/haldus-core');

const TODAY = '2026-09-22';
// A check's error comes in every language of keeled.js; its Estonian is word for word the sentence it was before
const errIn = (r, et) => {
  assert.deepEqual(Object.keys(r.error || {}), core.LANGS, JSON.stringify(r));
  assert.equal(r.error.et, et);
  for (const l of core.LANGS) assert.ok(String(r.error[l]).trim(), l);
};

// ------------------------------------------------------------
// Catalogue parity — every user-facing entry has ET and EN
// ------------------------------------------------------------

test('service catalogue: every entry has et+en name and description, a known category, and unique id', () => {
  const ids = new Set();
  for (const s of core.SERVICE_CATALOGUE) {
    assert.ok(s.id, 'id missing');
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`);
    ids.add(s.id);
    assert.ok(s.name?.et && s.name?.en && s.name?.ru, `${s.id}: name et/en/ru`);
    assert.ok(s.description?.et && s.description?.en && s.description?.ru, `${s.id}: description et/en/ru`);
    // priceHint may be empty (a message has no price) but never in one language only
    assert.equal(Boolean(s.priceHint?.et), Boolean(s.priceHint?.en), `${s.id}: priceHint in one language only`);
    assert.equal(Boolean(s.priceHint?.et), Boolean(s.priceHint?.ru), `${s.id}: priceHint ru`);
    assert.ok(core.SERVICE_CATEGORIES[s.category], `${s.id}: unknown category ${s.category}`);
  }
});

test('service categories, time windows, document categories, plans: et+en+ru', () => {
  for (const [k, c] of Object.entries(core.SERVICE_CATEGORIES)) assert.ok(c.et && c.en && c.ru, `category ${k}`);
  for (const [k, w] of Object.entries(core.TIME_WINDOWS)) assert.ok(w.et && w.en && w.ru, `time window ${k}`);
  for (const [k, p] of Object.entries(core.PROVIDER_PLANS)) assert.ok(p.blurb?.et && p.blurb?.en && p.blurb?.ru, `plan ${k}`);
});

test('the desk names the plans as the landing page does, in every language', () => {
  // Decision 13 of docs/plaanid/2026-12-02-500-koduhoidjat.md; one paid plan, Pro, since 10.12.2026
  const html = require('fs').readFileSync(require('path').join(__dirname, '../../index.html'), 'utf8');
  const landing = (key) => {
    const m = html.match(new RegExp(`${key}: \\{ et: '([^']*)', en: '([^']*)', ru: '([^']*)', es: '([^']*)' \\}`));
    assert.ok(m, `${key} not found on the landing page`);
    return { et: m[1], en: m[2], ru: m[3], es: m[4] };
  };
  assert.deepEqual(core.PROVIDER_PLANS.free.names, landing('planFree'));
  assert.deepEqual(core.PROVIDER_PLANS.pro.names, landing('planPro'));
  assert.deepEqual(core.SELF_SERVE_PLANS, ['free', 'pro']);
  for (const p of Object.values(core.PROVIDER_PLANS)) assert.equal(p.name, p.names.et, `${p.id}: the e-mails' name is the Estonian one`);
  // The price and the free homes are written into the pages as text: they follow PROVIDER_PLANS, so a price change moves them all
  const { free, pro } = core.PROVIDER_PLANS;
  assert.match(html, new RegExp(`<p class="w-price">${pro.price} € <small`), 'landing Pro price');
  for (const l of ['et', 'en', 'ru']) assert.match(landing('planFreeHomes')[l], new RegExp(`\\b${free.homes}\\b`), `landing free homes ${l}`);
  const desk = require('fs').readFileSync(require('path').join(__dirname, '../../haldus.html'), 'utf8');
  const deskRu = require('fs').readFileSync(require('path').join(__dirname, '../../assets/js/haldus-ru.js'), 'utf8');
  assert.match(desk, new RegExp(`planPickPro: \\{ et: 'Pro · ${pro.price} € kuus', en: 'Pro · ${pro.price} € a month' \\}`));
  assert.match(deskRu, new RegExp(`planPickPro: 'Pro · ${pro.price} € в месяц'`));
  assert.match(desk, new RegExp(`signupPricing: \\{ et: '[^']*[^0-9]${pro.price} €[^']*', en: '[^']*[^0-9]${pro.price} €`));
  assert.equal(core.REFERRAL_CREDIT_CENTS, pro.price * 100, 'the colleague month is worth one Pro month');
});

test('planCards gives the desk every language and keeps the Estonian fields an older page reads', () => {
  const cards = core.planCards();
  assert.deepEqual(cards.map((c) => c.id), core.SELF_SERVE_PLANS);
  for (const c of cards) {
    const p = core.PROVIDER_PLANS[c.id];
    assert.deepEqual(c.names, p.names);
    assert.deepEqual(c.blurbs, p.blurb);
    assert.equal(c.name, p.name);
    assert.equal(c.blurb, p.blurb.et);
    assert.equal(c.price, p.price);
    assert.equal(c.homes, p.homes);
  }
});

test('ru is present on every et+en text, and blank only when et is blank', () => {
  const walk = (obj, trail) => {
    if (!obj || typeof obj !== 'object') return;
    if (typeof obj.et === 'string' && typeof obj.en === 'string') {
      assert.equal(typeof obj.ru, 'string', `${trail}: ru missing`);
      if (obj.et.trim() || obj.en.trim()) assert.ok(obj.ru.trim(), `${trail}: ru is empty`);
      return;
    }
    for (const [k, v] of Object.entries(obj)) walk(v, `${trail}.${k}`);
  };
  walk(core.SERVICE_CATEGORIES, 'SERVICE_CATEGORIES');
  walk(core.SERVICE_CATALOGUE, 'SERVICE_CATALOGUE');
  walk(core.MAINTENANCE_CATALOGUE, 'MAINTENANCE_CATALOGUE');
  walk(core.TIME_WINDOWS, 'TIME_WINDOWS');
  walk(core.PROVIDER_PLANS, 'PROVIDER_PLANS');
});

test('maintenance catalogue: et+en, valid interval, serviceId exists in the service catalogue', () => {
  for (const m of core.MAINTENANCE_CATALOGUE) {
    assert.ok(m.name?.et && m.name?.en && m.name?.ru, `${m.id}: name`);
    assert.ok(m.hint?.et && m.hint?.en && m.hint?.ru, `${m.id}: hint`);
    assert.ok(core.MAINTENANCE_INTERVALS.includes(m.intervalMonths), `${m.id}: interval ${m.intervalMonths}`);
    assert.ok(core.getService(m.serviceId), `${m.id}: serviceId ${m.serviceId} not in catalogue`);
    for (const t of m.homeTypes) assert.ok(core.HOME_TYPES.includes(t), `${m.id}: home type ${t}`);
  }
});

test('langOf keeps et, en and ru; anything else is Estonian', () => {
  assert.equal(core.langOf({ lang: 'et' }), 'et');
  assert.equal(core.langOf({ lang: 'en' }), 'en');
  assert.equal(core.langOf({ lang: 'ru' }), 'ru');
  assert.equal(core.langOf({ lang: 'de' }), 'et');
  assert.equal(core.langOf({ lang: '' }), 'et');
  assert.equal(core.langOf({}), 'et');
  assert.equal(core.langOf(null), 'et');
  assert.equal(core.langOf('ru'), 'ru');
  assert.equal(core.langOf('EN'), 'et', 'codes are lowercase');
});

test('esHour: Spanish says one o\'clock in the singular, and only the 12-hour clock writes it as 1', () => {
  assert.deepEqual(['1:00\u00A0PM', '1:30\u00A0AM', '10:00\u00A0AM', '12:00\u00A0PM', '2:00\u00A0PM', '13:00', '01:00'].map((x) => core.esHour(x).split(' ')[1]),
    ['la', 'la', 'las', 'las', 'las', 'las', 'las']);
});

test('ruWeekdayOrdinal agrees with the weekday’s gender', () => {
  assert.equal(core.ruWeekdayOrdinal(2, 3), '2-я');
  assert.equal(core.ruWeekdayOrdinal(2, 5), '2-я');
  assert.equal(core.ruWeekdayOrdinal(2, 6), '2-я');
  assert.equal(core.ruWeekdayOrdinal(2, 0), '2-е');
  assert.equal(core.ruWeekdayOrdinal(1, 1), '1-й');
  assert.equal(core.ruWeekdayOrdinal(4, 2), '4-й');
  assert.equal(core.ruWeekdayOrdinal(5, 4), '5-й');
  assert.equal(core.ruWeekdayOrdinal(0, 3), '');
});

test('ruPlural follows Russian count forms', () => {
  assert.equal(core.ruPlural(1, 'дом', 'дома', 'домов'), 'дом');
  assert.equal(core.ruPlural(21, 'дело', 'дела', 'дел'), 'дело');
  assert.equal(core.ruPlural(2, 'дело', 'дела', 'дел'), 'дела');
  assert.equal(core.ruPlural(4, 'дело', 'дела', 'дел'), 'дела');
  assert.equal(core.ruPlural(5, 'дело', 'дела', 'дел'), 'дел');
  assert.equal(core.ruPlural(11, 'дом', 'дома', 'домов'), 'домов');
  assert.equal(core.ruPlural(12, 'дом', 'дома', 'домов'), 'домов');
  assert.equal(core.ruPlural(0, 'дело', 'дела', 'дел'), 'дел');
});

test('catalogue money keeps the euro sign after the amount, and the housekeeper is not a maid', () => {
  for (const s of core.SERVICE_CATALOGUE) {
    for (const lang of core.LANGS) {
      const hint = s.priceHint?.[lang] || '';
      assert.equal(/€\d/.test(hint), false, `${s.id} ${lang}: ${hint}`);
    }
  }
  const blob = JSON.stringify(core.SERVICE_CATALOGUE);
  assert.equal(/домработ/i.test(blob), false);
  assert.equal(core.getService('cleaning-note').name.ru, 'Сообщение специалисту по дому');
});

test('pick returns the asked language and falls back to et', () => {
  const text = { et: 'Tere', en: 'Hello', ru: 'Здравствуйте' };
  assert.equal(core.pick(text, 'et'), 'Tere');
  assert.equal(core.pick(text, 'en'), 'Hello');
  assert.equal(core.pick(text, 'ru'), 'Здравствуйте');
  assert.equal(core.pick(text, 'fr'), 'Tere');
  assert.equal(core.pick(text, null), 'Tere');
  assert.equal(core.pick({ et: 'Tere', en: 'Hello', ru: '  ' }, 'ru'), 'Tere', 'blank ru must not hide et');
  assert.equal(core.pick({ et: 'Tere', en: 'Hello' }, 'ru'), 'Tere');
  assert.equal(core.pick({ et: 'Tere', en: '', ru: 'Здравствуйте' }, 'en'), 'Tere', 'blank en falls back to et');
  assert.equal(core.pick({ et: '', en: '', ru: '' }, 'ru'), '');
  const fns = { et: (n) => `et ${n}`, en: (n) => `en ${n}`, ru: (n) => `ru ${n}` };
  assert.equal(core.pick(fns, 'ru')('Mari'), 'ru Mari');
  assert.equal(core.pick(null, 'en'), undefined);
  assert.equal(core.pick('Tere', 'ru'), undefined);
});

test('serviceKind defaults to visit; question/issue kinds are explicit', () => {
  assert.equal(core.serviceKind('extra-clean'), 'visit');
  assert.equal(core.serviceKind('home-manual'), 'question');
  assert.equal(core.serviceKind('warranty-claim'), 'issue');
  assert.equal(core.serviceKind('does-not-exist'), 'visit');
  assert.equal(core.serviceName('flowers', 'en'), 'Fresh flowers');
  assert.equal(core.serviceName('flowers', 'ru'), 'Свежие цветы');
  assert.equal(core.serviceName('flowers', 'xx'), 'Värsked lilled', 'unknown lang falls back to et');
  assert.equal(core.categoryLabel('cleaning', 'ru'), 'Уборка');
  assert.equal(core.timeWindowLabel('morning', 'ru'), 'Утро (9–12)');
  assert.equal(core.windowStartTime('morning'), '09:00');
  assert.equal(core.windowStartTime('afternoon'), '12:00');
  assert.equal(core.windowStartTime('any'), '09:00');
  assert.equal(core.windowStartTime('with-visit'), '');
  assert.equal(core.parseClock('15:00'), '15:00');
  assert.equal(core.parseClock('9:00'), '');
  assert.equal(core.parseClock('15:00–17:00'), '');
  assert.equal(core.windowForClock('15:00'), 'afternoon');
  assert.equal(core.windowForClock('09:30'), 'morning');
  assert.equal(core.windowForClock('18:00'), 'any');
  assert.equal(core.visitCanMove({ status: 'scheduled' }), true);
  assert.equal(core.visitCanMove({ status: 'confirmed' }), true);
  assert.equal(core.visitCanMove({ status: 'cancelled', heldForReschedule: true }), true);
  assert.equal(core.visitCanMove({ status: 'cancelled' }), false);
  assert.equal(core.visitCanMove({ status: 'completed', heldForReschedule: true }), false);
  assert.equal(core.visitCanMove(null), false);
  assert.equal(core.interestSummary({ serviceName: 'Pisiremont', note: 'Kraan tilgub', when: '19. november, pärastlõuna' }), 'Soovib teenust „Pisiremont“. Soovitud aeg: 19. november, pärastlõuna. Kraan tilgub');
  assert.equal(core.interestSummary({ serviceName: 'Aknad ja rõdu' }), 'Soovib teenust „Aknad ja rõdu“.');
  assert.equal(core.requestedTimeLabel('15:00', 'any', 'et'), '15:00');
  assert.equal(core.requestedTimeLabel('', 'morning', 'et'), 'Hommik (9–12)');
  // The US reads 12 hours; the other countries as before
  assert.equal(core.requestedTimeLabel('15:00', 'any', 'en', 'US'), '3:00\u00a0PM');
  assert.equal(core.requestedTimeLabel('15:00', 'any', 'en', 'GB'), '15:00');
  assert.equal(core.timeWindowLabel('morning', 'en', 'US'), 'Morning (9\u00a0AM–12\u00a0PM)');
  assert.equal(core.timeWindowLabel('afternoon', 'es', 'US'), 'Tarde (12\u00a0PM–5\u00a0PM)');
  assert.equal(core.timeWindowLabel('any', 'en', 'US'), 'Any time');
  assert.equal(core.providerBroughtHome({ createdBy: 'provider:kristi' }), true);
  assert.equal(core.providerBroughtHome({ createdBy: 'invite:card1' }), true);
  assert.equal(core.providerBroughtHome({ inviteCardId: 'card1' }), true);
  assert.equal(core.providerBroughtHome({ ownerKind: 'provider-invited', brand: { name: 'Arco Vara' } }), true);
  assert.equal(core.providerBroughtHome({ ownerKind: 'developer', createdBy: 'provider:kristi' }), false);
  assert.equal(core.providerBroughtHome({ createdBy: 'welcome:SK', brand: { name: 'Arco Vara' } }), false);
  assert.equal(core.providerBroughtHome({ billing: 'provider', source: 'manual' }), true);
  assert.equal(core.providerBroughtHome({ source: 'stripe', providerName: 'Kristi Kask' }), false);
  assert.equal(core.providerBroughtHome(null), false);
});

test('parseEuroCents reads a typed price and leaves a range or an agreement alone', () => {
  assert.equal(core.parseEuroCents('45 €'), 4500);
  assert.equal(core.parseEuroCents('45'), 4500);
  assert.equal(core.parseEuroCents('45,50 €'), 4550);
  assert.equal(core.parseEuroCents('45.5'), 4550);
  assert.equal(core.parseEuroCents('alates 45 €'), null);
  assert.equal(core.parseEuroCents('kokkuleppel'), null);
  assert.equal(core.parseEuroCents('hinnas sees'), null);
  assert.equal(core.parseEuroCents(''), null);
});

test('a month in dollars or pounds adds up her typed prices; a euro desk reads prices as before', () => {
  const rows = ['$120', '135.50', '1,200', '45 €', 'by the hour'].map((price, i) => (
    { id: `v${i}`, orderId: 'o1', customerName: 'Emma', status: 'completed', price, scheduledAt: '2026-12-03T16:00:00.000Z' }));
  const sum = (currency) => core.invoiceSummary(rows, { currency }).months[0];
  assert.deepEqual([sum('USD').cents, sum('USD').homes[0].unpriced], [145550, 2]);
  assert.deepEqual(sum('USD').homes[0].lines.map((l) => l.price), ['$120', '135.50', '1,200', null, null]);
  assert.equal(core.deskCurrency({ country: 'US' }), 'USD');
  assert.equal(core.deskCurrency({ timeZone: 'Europe/London' }), 'GBP');
  for (const p of [{}, { country: 'EE' }, { timeZone: 'Europe/Madrid', country: 'ES' }, { country: '' }]) assert.equal(core.deskCurrency(p), 'EUR');
  // No currency given is euros: the same answer as before this rule
  assert.deepEqual(sum(undefined), sum('EUR'));
  assert.deepEqual([sum('EUR').cents, sum('EUR').homes[0].unpriced], [13550 + 4500, 3]);
});

test('invoiceSummary groups finished own-client work and keeps app payments out', () => {
  const summary = core.invoiceSummary([
    { id: 'a', orderId: 'home-1', customerName: 'Mari', serviceName: 'Aknad ja rõdu', kind: 'extra', price: '45 €', status: 'completed', scheduledAt: '2026-10-14T07:00:00.000Z' },
    { id: 'b', orderId: 'home-1', customerName: 'Mari', serviceName: '', kind: 'regular', price: null, status: 'completed', scheduledAt: '2026-10-20T07:00:00.000Z' },
    { id: 'c', orderId: 'home-2', customerName: 'Jaan', serviceName: 'Pisiremont', kind: 'extra', price: '60 €', status: 'completed', scheduledAt: '2026-11-02T08:00:00.000Z' },
    { id: 'd', orderId: 'home-2', customerName: 'Jaan', serviceName: 'Aknad', kind: 'extra', price: '25 €', status: 'scheduled', scheduledAt: '2026-11-03T08:00:00.000Z' },
    { id: 'e', orderId: 'home-3', customerName: 'Stripe', serviceName: 'Koristus', kind: 'extra', price: '80 €', status: 'completed', scheduledAt: '2026-10-10T07:00:00.000Z', paymentCents: 5600 },
  ], { months: ['2026-10', '2026-11'] });
  assert.equal(summary.months.length, 2);
  assert.equal(summary.months[0].month, '2026-10');
  assert.equal(summary.months[0].cents, 4500);
  assert.equal(summary.months[0].homes[0].unpriced, 1);
  assert.equal(summary.months[0].homes[0].lines[0].name, 'Aknad ja rõdu');
  assert.equal(summary.months[1].cents, 6000);
  assert.equal(summary.months[1].homes[0].customerName, 'Jaan');
  assert.equal(summary.months[1].homes[0].lines.length, 1);
});

// ------------------------------------------------------------
// Dates
// ------------------------------------------------------------

test('parseDateStr accepts only real YYYY-MM-DD dates', () => {
  assert.ok(core.parseDateStr('2026-02-28'));
  assert.equal(core.parseDateStr('2026-02-30'), null);
  assert.equal(core.parseDateStr('2026-13-01'), null);
  assert.equal(core.parseDateStr('22.09.2026'), null);
  assert.equal(core.parseDateStr(null), null);
  assert.equal(core.toDateStr(core.parseDateStr('2026-09-22')), '2026-09-22');
});

test('addMonths clamps to the last day of the target month', () => {
  assert.equal(core.toDateStr(core.addMonths(core.parseDateStr('2026-08-31'), 3)), '2026-11-30');
  assert.equal(core.toDateStr(core.addMonths(core.parseDateStr('2026-01-31'), 1)), '2026-02-28');
  assert.equal(core.toDateStr(core.addMonths(core.parseDateStr('2028-01-31'), 1)), '2028-02-29', 'leap year');
});

// ------------------------------------------------------------
// Schedule → occurrences
// ------------------------------------------------------------

test('sanitizeSchedule validates and derives weekday from the anchor', () => {
  const ok = core.sanitizeSchedule({ frequency: 'biweekly', anchorDate: '2026-09-01', time: '09:30', durationMin: 180, note: 'x' });
  assert.equal(ok.error, undefined);
  assert.equal(ok.schedule.weekday, 2, '2026-09-01 is a Tuesday');
  assert.equal(ok.schedule.active, true);

  errIn(core.sanitizeSchedule(null), 'Graafik on täitmata');
  errIn(core.sanitizeSchedule({ frequency: 'daily', anchorDate: '2026-09-01', time: '09:00', durationMin: 120 }), 'Vali koristuse sagedus');
  errIn(core.sanitizeSchedule({ frequency: 'weekly', anchorDate: '2026-09-31', time: '09:00', durationMin: 120 }), 'Vali esimese koristuse kuupäev');
  errIn(core.sanitizeSchedule({ frequency: 'weekly', anchorDate: '2026-09-01', time: '9:00', durationMin: 120 }), 'Vali kellaaeg');
  errIn(core.sanitizeSchedule({ frequency: 'weekly', anchorDate: '2026-09-01', time: '09:00', durationMin: 20 }), 'Kestus peab olema 30 kuni 600 minutit');
  errIn(core.sanitizeSchedule({ frequency: 'weekly', anchorDate: '2026-09-01', time: '09:00', durationMin: 601 }), 'Kestus peab olema 30 kuni 600 minutit');
  assert.deepEqual(core.sanitizeSchedule({ active: false }).schedule, { active: false });
});

test('weekly occurrences keep the anchor weekday inside the window', () => {
  const s = { active: true, frequency: 'weekly', anchorDate: '2026-09-01' };
  assert.deepEqual(core.generateOccurrences(s, '2026-09-10', '2026-09-30'), ['2026-09-15', '2026-09-22', '2026-09-29']);
});

test('biweekly occurrences keep parity with the anchor', () => {
  const s = { active: true, frequency: 'biweekly', anchorDate: '2026-09-01' };
  assert.deepEqual(core.generateOccurrences(s, '2026-09-02', '2026-10-01'), ['2026-09-15', '2026-09-29']);
  assert.deepEqual(core.generateOccurrences(s, '2026-09-01', '2026-09-01'), ['2026-09-01'], 'anchor day itself is included');
});

test('monthly occurrences use the nth weekday of the anchor', () => {
  const s = { active: true, frequency: 'monthly', anchorDate: '2026-09-01' }; // 1st Tuesday
  assert.deepEqual(core.generateOccurrences(s, '2026-10-01', '2026-12-31'), ['2026-10-06', '2026-11-03', '2026-12-01']);
});

test('occurrences: inactive schedule, inverted window and dates before the anchor give nothing', () => {
  const s = { active: true, frequency: 'weekly', anchorDate: '2026-09-01' };
  assert.deepEqual(core.generateOccurrences({ ...s, active: false }, '2026-09-01', '2026-09-30'), []);
  assert.deepEqual(core.generateOccurrences(s, '2026-09-30', '2026-09-01'), []);
  assert.deepEqual(core.generateOccurrences(s, '2026-08-01', '2026-08-31'), [], 'nothing before the anchor');
});

test('scheduleReadFrom goes back one horizon from the first date the sync may create', () => {
  assert.equal(core.scheduleReadFrom('2026-12-04', 45), '2026-10-20');
  assert.equal(core.scheduleReadFrom('2027-01-10', 45), '2026-11-26', 'across the year end');
  assert.equal(core.scheduleReadFrom('2028-04-14', 45), '2028-02-29', 'leap day');
  assert.equal(core.scheduleReadFrom('2026-02-30', 45), null);
  assert.equal(core.scheduleReadFrom('2026-12-04'), null, 'no horizon, no window');
  assert.equal(core.scheduleReadFrom('2026-12-04', -1), null, 'negative horizon');
});

test('a generated visit moved as early as allowed stays in the read window of every later sync', () => {
  const H = 45;
  const day = (s, n) => core.toDateStr(core.addDays(core.parseDateStr(s), n));
  for (const created of ['2026-12-03', '2027-03-28', '2028-02-15']) {
    // The sync on `created` makes dates up to created + H; that farthest visit is moved to `created` itself.
    const date = day(created, H);
    // Every later sync whose window (tomorrow .. today + H) holds `date` must still read the moved visit.
    for (let k = 1; k <= H; k += 1) {
      const today = day(date, -k);
      assert.ok(created >= core.scheduleReadFrom(day(today, 1), H), `${date} seen from ${today}`);
    }
  }
});

test('nthWeekdayOfMonth falls back to the last such weekday when the month has no 5th', () => {
  // 5th Tuesday of September 2026 does not exist (Tuesdays: 1, 8, 15, 22, 29 — it does) → use October: Tuesdays 6, 13, 20, 27
  assert.equal(core.toDateStr(core.nthWeekdayOfMonth(2026, 9, 2, 5)), '2026-10-27');
});

// ------------------------------------------------------------
// Holidays
// ------------------------------------------------------------

test('Estonian holidays 2026 include fixed and moving days', () => {
  const h = core.estonianHolidays(2026);
  assert.equal(h['2026-06-24'], 'Jaanipäev');
  assert.equal(h['2026-04-03'], 'Suur reede', 'Easter 2026 is 5 April');
  assert.equal(h['2026-04-05'], 'Ülestõusmispühade 1. püha');
  assert.equal(h['2026-05-24'], 'Nelipühade 1. püha');
  assert.equal(core.holidayName('2026-12-24'), 'Jõululaupäev');
  assert.equal(core.holidayName('2026-09-22'), null);
});

// ------------------------------------------------------------
// Time zone and country (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 2)
// ------------------------------------------------------------

test('a 10:00 visit in Madrid is the right moment in winter and summer, and the .ics names it in Tallinn time', () => {
  assert.equal(core.localDateTimeToIso('2026-12-15', '10:00', 'Europe/Madrid'), '2026-12-15T09:00:00.000Z');
  assert.equal(core.localDateTimeToIso('2026-07-15', '10:00', 'Europe/Madrid'), '2026-07-15T08:00:00.000Z');
  // The calendar file keeps its Tallinn VTIMEZONE: 11:00 in Tallinn is 10:00 in Madrid, so the phone shows 10:00 there
  const at = new Date(core.localDateTimeToIso('2026-12-15', '10:00', 'Europe/Madrid'));
  assert.equal(`DTSTART;TZID=Europe/Tallinn:${core.icsLocalTime(at)}`, 'DTSTART;TZID=Europe/Tallinn:20261215T110000');
  assert.equal(core.icsLocalTime(at, 'Europe/Madrid'), '20261215T100000');
  const index = require('node:fs').readFileSync(require('node:path').join(__dirname, '../index.js'), 'utf8');
  assert.match(index, /const fmtLocalICS = \(d\) => haldusCore\.icsLocalTime\(d\);/);
  assert.match(index, /`DTSTART;TZID=\$\{TALLINN_TIME_ZONE\}:\$\{fmtLocalICS\(startDate\)\}`/);
});

test('today turns at the local midnight in São Paulo and New York, not at Tallinn\'s', () => {
  const day = (iso, zone) => core.localTodayStr(zone, 0, new Date(iso));
  assert.equal(day('2026-12-15T02:59:00Z', 'America/Sao_Paulo'), '2026-12-14');
  assert.equal(day('2026-12-15T03:00:00Z', 'America/Sao_Paulo'), '2026-12-15');
  assert.equal(day('2026-12-15T04:59:00Z', 'America/New_York'), '2026-12-14');
  assert.equal(day('2026-12-15T05:00:00Z', 'America/New_York'), '2026-12-15');
  assert.equal(day('2026-12-14T22:00:00Z', 'Europe/Tallinn'), '2026-12-15', 'Tallinn is already the next day');
  assert.equal(day('2026-12-14T22:00:00Z'), '2026-12-15', 'no zone is Tallinn');
  assert.equal(core.localTodayStr('America/New_York', 1, new Date('2026-12-31T12:00:00Z')), '2027-01-01');
  assert.equal(core.localDateStr(new Date('2026-12-15T02:00:00Z'), 'America/Sao_Paulo'), '2026-12-14');
  // New York's clock skips 02:00–03:00 on 8.03 and passes 01:00–02:00 twice on 1.11: the same answers as Tallinn's switch days
  assert.throws(() => core.localDateTimeToIso('2026-03-08', '02:30', 'America/New_York'));
  assert.throws(() => core.localDateTimeToIso('2026-03-29', '03:30'));
  assert.equal(core.localDateTimeToIso('2026-11-01', '01:30', 'America/New_York'), '2026-11-01T05:30:00.000Z', 'the first of the two');
  assert.equal(core.localDateTimeToIso('2026-10-25', '03:30'), '2026-10-25T00:30:00.000Z', 'the first of the two');
  assert.equal(core.localDateTimeToIso('2026-03-08', '03:00', 'America/New_York'), '2026-03-08T07:00:00.000Z');
});

test('Tallinn answers stay exactly as the old helpers gave them, every day and every half hour of 2026', () => {
  const old = require('./fixtures/old-tallinn-time.js');
  // Exact on the two switch days, where a clock is skipped or passed twice and the rule decides
  for (const ds of ['2026-03-29', '2026-10-25']) {
    for (let m = 0; m < 1440; m += 30) {
      const ts = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const run = (f) => { try { return f(ds, ts); } catch { return 'throws'; } };
      assert.equal(run(core.localDateTimeToIso), run(old.tallinnLocalDateTimeToISOString), `${ds} ${ts}`);
    }
  }
  // Every other clock exists once, so the one right moment is the one whose old Tallinn parts read that clock.
  // (The old helper builds its formatters on every call: running it 17 520 times takes seconds, its parts do not.)
  for (let day = 0; day < 365; day += 1) {
    const ds = new Date(Date.UTC(2026, 0, 1 + day, 12)).toISOString().slice(0, 10);
    for (let m = 0; m < 1440; m += 30) {
      const ts = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
      const at = new Date(Date.UTC(2026, 0, 1 + day, 0, m));
      assert.deepEqual(core.zoneParts(at), old.tallinnParts(at), at.toISOString());
      if (ds === '2026-03-29' || ds === '2026-10-25') continue;
      const p = old.tallinnParts(new Date(core.localDateTimeToIso(ds, ts)));
      assert.equal(`${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`, `${ds} ${ts}`);
    }
  }
  assert.equal(core.monthKey('2026-11-30T22:30:00Z'), '2026-12', 'Tallinn month by default');
  assert.equal(core.monthKey('2026-11-30T22:30:00Z', 'Europe/Madrid'), '2026-11');
});

test('a day starts at its first moment, also where the clock skips midnight; in Tallinn that is 00:00 as before', () => {
  // 29.3.2026 in the Azores (Portugal): 00:00 does not exist, the clock goes from 23:59 on the 28th to 01:00
  assert.throws(() => core.localDateTimeToIso('2026-03-29', '00:00', 'Atlantic/Azores'));
  assert.equal(core.localDayStartIso('2026-03-29', 'Atlantic/Azores'), '2026-03-29T01:00:00.000Z');
  assert.equal(core.localDayStartIso('2026-03-30', 'Atlantic/Azores'), '2026-03-30T00:00:00.000Z');
  assert.equal(core.localDayStartIso('2026-09-06', 'America/Santiago'), '2026-09-06T04:00:00.000Z');
  assert.equal(core.localDayStartIso('2026-12-15', 'Europe/Madrid'), '2026-12-14T23:00:00.000Z');
  assert.throws(() => core.localDayStartIso('2026-02-30', 'Europe/Madrid'));
  const old = require('./fixtures/old-tallinn-time.js');
  for (let day = 0; day < 365; day += 1) {
    const ds = new Date(Date.UTC(2026, 0, 1 + day, 12)).toISOString().slice(0, 10);
    assert.equal(core.localDayStartIso(ds), old.tallinnLocalDateTimeToISOString(ds, '00:00'), ds);
  }
});

test('an Estonian holiday is skipped only in an Estonian home', () => {
  const ee = {};
  const es = { timeZone: 'Europe/Madrid', country: 'ES' };
  assert.equal(core.holidayName('2026-12-24', core.homeCountry(ee)), 'Jõululaupäev', 'a home from before is Estonian');
  assert.equal(core.holidayName('2026-12-24', 'EE'), 'Jõululaupäev');
  assert.equal(core.holidayName('2026-12-24', core.homeCountry(es)), null);
  assert.equal(core.holidayName('2026-12-24', ''), null, 'a country we do not know has no holidays we know');
  const base = { preferredDate: '2026-12-24', timeWindow: 'morning', todayStr: '2026-12-01', availability: { days: [1, 2, 3, 4, 5], hours: { start: '08:00', end: '18:00' }, leadDays: 0 }, awayPeriods: [] };
  assert.equal(core.canAutoPlaceVisit(base), false, 'Estonia when no country is given');
  assert.equal(core.canAutoPlaceVisit({ ...base, country: 'EE' }), false);
  assert.equal(core.canAutoPlaceVisit({ ...base, country: 'ES' }), true);
});

test('a time zone is an IANA name Intl knows, and a country follows the stored field, else the zone, else Estonia', () => {
  assert.equal(core.isTimeZone('Europe/Madrid'), true);
  assert.equal(core.isTimeZone('America/Argentina/Buenos_Aires'), true);
  for (const z of ['Mars/Base', '', '+02:00', null, undefined, 42, 'Europe/Madrid; drop']) assert.equal(core.isTimeZone(z), false, String(z));
  // Signup keeps only a zone that names a place: a browser hiding its zone says UTC
  assert.equal(core.isTimeZone('UTC'), true);
  for (const z of ['UTC', 'Etc/UTC', 'Etc/GMT-2', 'GMT', 'Mars/Base']) assert.equal(core.isPlaceZone(z), false, z);
  for (const z of ['Europe/Tallinn', 'America/Sao_Paulo', 'Asia/Tokyo']) assert.equal(core.isPlaceZone(z), true, z);
  assert.equal(core.countryOfZone('Europe/Madrid'), 'ES');
  assert.equal(core.countryOfZone('Europe/Kiev'), 'UA');
  assert.equal(core.countryOfZone('Asia/Tokyo'), '');
  assert.equal(core.countryOf({}), 'EE', 'nothing stored is Estonia');
  assert.equal(core.countryOf(null), 'EE');
  assert.equal(core.countryOf({ country: '' }), '', 'a stored empty country stays empty');
  assert.equal(core.countryOf({ timeZone: 'Europe/Madrid' }), 'ES');
  assert.equal(core.countryOf({ timeZone: 'Asia/Tokyo' }), '');
  assert.equal(core.countryOf({ timeZone: 'Europe/Madrid', country: 'PT' }), 'PT', 'the stored country wins');
  assert.equal(core.homeZone({}), 'Europe/Tallinn');
  assert.equal(core.homeZone({ timeZone: 'America/Sao_Paulo' }), 'America/Sao_Paulo');
  assert.equal(core.homeZone({ timeZone: 'Mars/Base' }), 'Europe/Tallinn');
  assert.equal(core.zoneOf({ timeZone: 'Europe/Madrid' }), 'Europe/Madrid');
});

test('a home takes its zone from the desk that brings it, and an Estonian home never moves to another zone', () => {
  const madrid = { id: 'm1', timeZone: 'Europe/Madrid', country: 'ES' };
  assert.deepEqual(core.homeZonePatch({}, madrid), { timeZone: 'Europe/Madrid', country: 'ES' }, 'a new home');
  assert.deepEqual(core.homeZonePatch({ providerId: null, status: 'paid' }, madrid), { timeZone: 'Europe/Madrid', country: 'ES' }, 'a home with no desk yet');
  assert.deepEqual(core.homeZonePatch({ providerId: 'ee1' }, { ...madrid, services: ['handyman'] }), {}, 'an Estonian home with its cleaner gets nothing from a handyman in Madrid');
  assert.deepEqual(core.homeZonePatch({ petcareId: 'ee2' }, madrid), {}, 'a desk in any role counts');
  assert.deepEqual(core.homeZonePatch({ timeZone: 'Europe/Lisbon' }, madrid), {}, 'a zone already stored is never written over');
  assert.deepEqual(core.homeZonePatch({}, { id: 'ee3' }), {}, 'a desk from before has no zone to give');
  assert.deepEqual(core.homeZonePatch({}, { id: 'x', timeZone: 'Mars/Base' }), {});
  assert.deepEqual(core.homeZonePatch({}, { id: 'tk', timeZone: 'Asia/Tokyo' }), { timeZone: 'Asia/Tokyo', country: '' });
});

test('every place haldus.js ties a desk to a home also hands the home its zone', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  // The object literal a write sits in, by counting braces outwards from it
  const literalAround = (at) => {
    let open = at; let depth = 0;
    for (; open > 0; open -= 1) { if (src[open] === '}') depth += 1; if (src[open] === '{') { if (depth === 0) break; depth -= 1; } }
    let close = at; depth = 0;
    for (; close < src.length; close += 1) { if (src[close] === '{') depth += 1; if (src[close] === '}') { if (depth === 0) break; depth -= 1; } }
    return src.slice(open, close + 1);
  };
  const writes = [...src.matchAll(/\[(?:catDef\.)?(?:orderField|field)\]: (?:provider \? )?provider(?:\.id|Id)\b|providerId: role === 'cleaning' \? provider\.id/g)];
  assert.ok(writes.length >= 7, `the guard finds the writes (${writes.length})`);
  for (const w of writes) {
    const line = src.slice(0, w.index).split('\n').length;
    assert.match(literalAround(w.index), /\.\.\.(?:zonePatch|core\.homeZonePatch\()/, `haldus.js:${line} ties a desk to a home without homeZonePatch`);
  }
  // …and each patch is taken from the home as it was before the tie
  for (const m of src.matchAll(/core\.homeZonePatch\(([^,]+),/g)) assert.doesNotMatch(m[1], /updated|merged/, m[0]);
  // …and every zonePatch a write spreads is the shared rule's answer, not an empty stand-in
  const declared = [...src.matchAll(/const zonePatch = ([^;]+);/g)].map((m) => m[1]);
  assert.ok(declared.length >= 4, `the guard finds the patches (${declared.length})`);
  for (const d of declared) assert.match(d, /^(provider \? )?core\.homeZonePatch\(/, `const zonePatch = ${d}`);
  // The resident app gets the home's zone and country, and a resident's new time is read in the home's zone
  const index = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  assert.match(index, /timeZone: haldusCore\.homeZone\(order\),\s*country: haldusCore\.homeCountry\(order\),/);
  assert.match(index, /tallinnLocalDateTimeToISOString\(newDate, newLocalTime, haldusCore\.homeZone\(order\)\)/);
});

test('haldus.js makes a day or a moment without a zone no more often than it did at lõik 2 (the count may only fall)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  // Calls with fewer arguments than the zone's place; the declarations themselves are skipped
  const zoneless = (name, zoneArg) => {
    const lines = [];
    for (const m of src.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, 'g'))) {
      const lineStart = src.lastIndexOf('\n', m.index) + 1;
      if (/^\s*(async\s+)?function\s/.test(src.slice(lineStart, m.index))) continue;
      let depth = 0; let args = 1; let j = m.index + name.length;
      for (; j < src.length; j += 1) {
        const c = src[j];
        if ('([{'.includes(c)) depth += 1;
        else if (')]}'.includes(c)) { depth -= 1; if (depth === 0) break; } else if (c === ',' && depth === 1) args += 1;
      }
      if (src.slice(m.index + name.length + 1, j).trim() === '') args = 0;
      if (args < zoneArg) lines.push(src.slice(0, m.index).split('\n').length);
    }
    return lines;
  };
  // What is left: the flower orders and the maintenance reminders (crons that stay on Tallinn's clock, lõik 3) and
  // plain dates (a wished day, a contract date, a maintenance date at noon UTC), which are the same calendar day in
  // every zone of the plan. A home's „today“ (its terms, gifts, upkeep and quote) is the home's own, like every other
  // day of it, and the morning push counts the desk's own day (lõik 3).
  const ceiling = { tallinnLocalDateTimeToISOString: [3, 0], todayTallinnStr: [2, 2], tallinnDateStr: [2, 1], formatTime: [3, 0], formatWhen: [3, 11] };
  for (const [name, [zoneArg, most]] of Object.entries(ceiling)) {
    const lines = zoneless(name, zoneArg);
    assert.ok(lines.length <= most, `${name} without a zone (formatTime: or a country) at haldus.js:${lines.join(', ')} — pass core.homeZone(order) or core.zoneOf(provider), and the reader's country`);
  }
});

test('an upkeep reminder goes to a US home on its own Monday at 8, to everyone else with the Monday job', () => {
  const turn = (country, zone, hourly, iso) => core.upkeepTurn({ country, zone, hourly, nowMs: Date.parse(iso) });
  const job = '2026-12-14T06:00:00Z'; // Monday 08:00 in Tallinn, 01:00 in New York
  assert.deepEqual([turn('EE', 'Europe/Tallinn', false, job), turn('ES', 'Europe/Madrid', false, job), turn('US', 'America/New_York', false, job)], [true, true, false]);
  const ny = '2026-12-14T13:00:00Z'; // Monday 08:00 in New York, 07:00 in Chicago
  assert.deepEqual([turn('US', 'America/New_York', true, ny), turn('US', 'America/Chicago', true, ny), turn('EE', 'Europe/Tallinn', true, ny)], [true, false, false]);
  assert.equal(turn('US', 'America/New_York', true, '2026-12-15T13:00:00Z'), false, 'Tuesday');
  // The hourly run reads the homes only while it is Monday 08:00 somewhere in the US: New York to Honolulu
  const hours = Array.from({ length: 168 }, (_, h) => Date.parse('2026-12-14T00:00:00Z') + h * 3600000).filter(core.usUpkeepHour).map((ms) => new Date(ms).toISOString().slice(0, 13));
  assert.deepEqual([hours[0], hours.at(-1), hours.length], ['2026-12-14T12', '2026-12-14T18', 7]);
});

test('morning push is one line per provider, counting homes, with no access note', () => {
  const today = '2026-09-24';
  const visits = [
    { id: 'a', providerId: 'cristelle', orderId: 'home-1', status: 'scheduled', date: today, access: '1234#' },
    { id: 'b', providerId: 'cristelle', orderId: 'home-2', status: 'confirmed', date: today },
    { id: 'c', providerId: 'cristelle', orderId: 'home-1', status: 'scheduled', date: today },
    { id: 'd', providerId: 'kalle', orderId: 'home-3', status: 'scheduled', date: today },
    { id: 'e', providerId: 'cristelle', orderId: 'home-9', status: 'cancelled', date: today },
    { id: 'f', providerId: 'cristelle', orderId: 'home-8', status: 'completed', date: today },
    { id: 'g', providerId: 'cristelle', orderId: 'home-7', status: 'scheduled', date: '2026-09-25' },
    { id: 'h', providerId: '', orderId: 'home-4', status: 'scheduled', date: today },
    { id: 'i', providerId: 'kalle', status: 'scheduled', date: today },
  ];
  const rows = core.morningRecipients(visits, today);
  assert.deepEqual(rows, [
    { providerId: 'cristelle', count: 2 },
    { providerId: 'kalle', count: 2 },
  ]);
  assert.equal(JSON.stringify(rows).includes('1234'), false);
  assert.equal(Object.keys(rows[0]).join(','), 'providerId,count');
  assert.deepEqual(core.morningRecipients(null, today), []);
});

test('the morning cron sends the push to the provider in its own 07:00 hour and does not put a door code in it', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const start = src.indexOf('async function sendMorningPushes');
  const end = src.indexOf('const sendFlowerOrdersJob');
  assert.ok(start > 0 && end > start);
  const job = src.slice(start, end);
  assert.equal(job.split("push.send('morning'").length - 1, 1);
  assert.match(job, /sendMorningPushes\(providerCache, nowMs\)/);
  assert.match(job, /audience: 'provider'/);
  assert.doesNotMatch(job, /access|uksekood|homeProfile/i);
  // The provider's own day: due in its 07:00 hour, its visits dated in its zone
  const push = job.slice(0, job.indexOf('const generateScheduledVisits'));
  assert.match(push, /const zone = core\.zoneOf\(provider\);\s*if \(!core\.morningDue\(\{ zone, morningPushFor: provider\.morningPushFor, nowMs \}\)\) continue;/);
  assert.match(push, /tallinnDateStr\(when, zone\)/);
  assert.ok(push.indexOf('core.morningDue(') < push.indexOf("push.send('morning'"));
});

// The cron's reads and order need Firestore, so the source shape is pinned here and the run is /verify's.
test('07:00 cron reads only visits that can still block a date and does not make the push wait for the loop', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const cut = (from, to) => {
    const a = src.indexOf(from);
    const b = src.indexOf(to, a);
    assert.ok(a > 0 && b > a, `${from} … ${to}`);
    return src.slice(a, b);
  };
  const sync = cut('async function syncSchedule', 'async function rescheduleVisit');
  // The home's own midnight, not UTC (Tallinn for every home without a zone), also on a day that skips midnight
  assert.match(sync, /const zone = core\.homeZone\(order\);/);
  assert.match(sync, /core\.localDayStartIso\(core\.scheduleReadFrom\(from, SCHEDULE_HORIZON_DAYS\), zone\)/, 'the home\'s midnight, not UTC');
  assert.match(sync, /\.where\('orderId', '==', orderId\)\s*\.where\('scheduledAt', '>=',/);
  assert.doesNotMatch(sync, /\.where\('orderId', '==', orderId\)\.get\(\)/, 'the whole history of the home');
  assert.doesNotMatch(sync, /'scheduledAt', '<=?'/, 'a visit moved past the window still holds its date');
  // The bound holds only because a visit moves forward: every provider move goes through rescheduleVisit, which refuses a past time.
  assert.match(cut('async function rescheduleVisit', 'async function releaseVisitForNewTime'), /if \(start < new Date\(\)\) return/);
  // ...and because the horizon never shrinks: a shorter one would leave visits created with the longer one below the bound.
  assert.ok(Number((src.match(/const SCHEDULE_HORIZON_DAYS = (\d+);/) || [])[1]) >= 45, 'the horizon is only ever raised');
  const cron = cut('const generateScheduledVisits = functions', 'const sendFlowerOrdersJob');
  assert.match(cron, /timeoutSeconds: 540/);
  assert.match(cron, /\.pubsub\.schedule\('0 \* \* \* \*'\)\s*\.timeZone\(/, 'every hour, with the chain the test stub expects');
  assert.match(cron, /const morning = sendMorningPushes\(providerCache, nowMs\)\s*\.catch\(/, 'started, not awaited, and caught');
  const push = cron.indexOf('sendMorningPushes(providerCache, nowMs)');
  assert.ok(push > 0 && push < cron.indexOf("db.collection('orders')"), 'the push starts before the homes are read');
  const digestAt = cron.indexOf('Object.entries(digest)');
  assert.ok(digestAt > 0 && cron.indexOf('await morning') > digestAt, 'the push is awaited only after the digest');
  // The list is read a page at a time with only the fields that say whether a home is due
  const list = cron.slice(cron.indexOf("db.collection('orders')"), digestAt);
  assert.match(list, /\.orderBy\('__name__'\)\s*\.select\('status', 'pausedAt', 'timeZone', 'scheduleRunFor', 'providerId', 'schedule\.providerId'\)\s*\.limit\(SCHEDULE_PAGE\)/);
  assert.match(list, /q\.startAfter\(last\)/);
  assert.match(list, /core\.scheduleDue\(\{ zone: core\.homeZone\(/, 'the home\'s own zone, the same rule as its letters');
  assert.match(list, /core\.runGroups\(core\.scheduleGroups\(due\), topUp, \{ concurrency: SCHEDULE_DESKS_AT_ONCE, stopAtMs \}\)/);
  // 540 s lets a long loop reach a home minutes after the list was read: a schedule saved or switched off meanwhile must win.
  const loop = cron.slice(cron.indexOf('const topUp = async'), cron.indexOf('let last = null'));
  const reread = loop.indexOf('await tx.get(doc.ref)');
  assert.ok(reread > 0 && reread < loop.indexOf('syncSchedule('), 'each home is read again right before its sync');
  assert.doesNotMatch(loop, /doc\.data\(\)|doc\.get\(/, 'not the home as it was when the list was read');
  // The home is taken for its today in the same transaction, before anything is created or sent, without updatedAt;
  // a failure puts the marker back so the next hour tries again
  const take = loop.indexOf('tx.update(doc.ref, { scheduleRunFor: today });');
  assert.ok(take > reread && take < loop.indexOf('syncSchedule(') && take < loop.indexOf('notifyOrder('));
  assert.match(loop, /String\(o\.scheduleRunFor\) >= today\)\) return null;/, 'a home already taken today is left alone');
  const failed = loop.slice(loop.indexOf('} catch (e) {'));
  assert.match(failed, /scheduleRunFor: taken\.before == null \? FieldValue\.delete\(\) : taken\.before/);
});

// ------------------------------------------------------------
// Hourly night jobs in each home's own time (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 3)
// ------------------------------------------------------------

// The four zones of the plan's tests, with the UTC moment of 08:00 local on 9.12.2026 and of a 10:00 visit on 10.12
const ZONES = {
  'Europe/Tallinn': { eight: '2026-12-09T06:00:00Z', visit: '2026-12-10T08:00:00Z' },
  'Europe/Madrid': { eight: '2026-12-09T07:00:00Z', visit: '2026-12-10T09:00:00Z' },
  'America/Sao_Paulo': { eight: '2026-12-09T11:00:00Z', visit: '2026-12-10T13:00:00Z' },
  'America/New_York': { eight: '2026-12-09T13:00:00Z', visit: '2026-12-10T15:00:00Z' },
};
const hoursAfter = (iso, h) => Date.parse(iso) + h * 3600000;

test('a reminder is due on the home\'s day before, from its own 08:00 to 20:59: Tallinn, Madrid, São Paulo, New York', () => {
  const armedMs = Date.parse('2026-12-01T12:00:00Z');
  for (const [zone, { eight, visit }] of Object.entries(ZONES)) {
    const due = (nowMs, visitIso = visit) => core.reminderDue({ visitMs: Date.parse(visitIso), zone, nowMs, armedMs });
    assert.equal(due(hoursAfter(eight, -1 / 60)), false, `${zone} 07:59`);
    assert.equal(due(hoursAfter(eight, 0)), true, `${zone} 08:00`);
    assert.equal(due(hoursAfter(eight, 12 + 59 / 60)), true, `${zone} 20:59`);
    assert.equal(due(hoursAfter(eight, 13)), false, `${zone} 21:00`);
    assert.equal(due(hoursAfter(eight, 0), new Date(hoursAfter(visit, 24)).toISOString()), false, `${zone}: the day after tomorrow waits`);
    assert.equal(due(hoursAfter(eight, 0), new Date(hoursAfter(visit, -24)).toISOString()), false, `${zone}: today's visit is not reminded`);
  }
  // A home without a zone is Tallinn
  assert.equal(core.reminderDue({ visitMs: Date.parse(ZONES['Europe/Tallinn'].visit), nowMs: Date.parse('2026-12-09T06:00:00Z'), armedMs }), true);
});

test('a visit before 08:00 in Tallinn is reminded the day before at 08:00, not two days ahead', () => {
  const visitMs = Date.parse('2026-12-10T05:00:00Z'); // 07:00 on 10.12 in Tallinn
  const armedMs = Date.parse('2026-12-01T12:00:00Z');
  assert.equal(core.reminderDue({ visitMs, nowMs: Date.parse('2026-12-08T06:00:00Z'), armedMs }), false, 'not on the 8th');
  assert.equal(core.reminderDue({ visitMs, nowMs: Date.parse('2026-12-09T06:00:00Z'), armedMs }), true, 'on the 9th at 08:00');
});

test('a visit added, moved or brought back after 08:00 waits for Marko\'s answer to question 1; before 08:00 it is reminded', () => {
  const zone = 'Europe/Madrid';
  const visitMs = Date.parse(ZONES[zone].visit);
  const at = (h) => hoursAfter(ZONES[zone].eight, h);
  assert.equal(core.REMINDER_LATE, false, 'until Marko answers, as before');
  assert.equal(core.reminderDue({ visitMs, zone, nowMs: at(2), armedMs: at(1.5) }), false, 'armed at 09:30');
  assert.equal(core.reminderDue({ visitMs, zone, nowMs: at(2), armedMs: at(1.5), late: true }), true, 'yes to question 1');
  assert.equal(core.reminderDue({ visitMs, zone, nowMs: at(13), armedMs: at(1.5), late: true }), false, 'but not after 20:59');
  assert.equal(core.reminderDue({ visitMs, zone, nowMs: at(2), armedMs: at(-0.5) }), true, 'armed at 07:30: a run that timed out at 08:00 is finished at 09:00');
  // A visit from before reminderArmedAt has its last move, else its creation; one with neither is old
  const stamp = (h) => ({ toMillis: () => at(h) });
  assert.equal(core.reminderArmedMs({ reminderArmedAt: stamp(1), rescheduledAt: stamp(-30), createdAt: stamp(-60) }), at(1));
  assert.equal(core.reminderArmedMs({ rescheduledAt: stamp(1.5), createdAt: stamp(-60) }), at(1.5));
  assert.equal(core.reminderArmedMs({ createdAt: new Date(at(-60)) }), at(-60));
  assert.equal(core.reminderArmedMs({}), null);
  assert.equal(core.reminderDue({ visitMs, zone, nowMs: at(2), armedMs: core.reminderArmedMs({}) }), true);
});

test('a home tops up its schedule once a day from its own 07:00; São Paulo\'s day is its own when Tallinn\'s has turned', () => {
  const tallinn = (iso, lastRunFor) => core.scheduleDue({ zone: 'Europe/Tallinn', lastRunFor, nowMs: Date.parse(iso) });
  assert.equal(tallinn('2026-12-09T04:59:00Z'), false, '06:59');
  assert.equal(tallinn('2026-12-09T05:00:00Z'), true, '07:00');
  assert.equal(tallinn('2026-12-09T05:00:00Z', '2026-12-08'), true, 'yesterday\'s run');
  assert.equal(tallinn('2026-12-09T09:00:00Z', '2026-12-09'), false, 'a second time the same day');
  assert.equal(core.scheduleDue({ lastRunFor: '2026-12-09', nowMs: Date.parse('2026-12-09T21:00:00Z') }), false, 'no zone is Tallinn');
  // 01:00 on 10.12 in Tallinn is 20:00 on 9.12 in São Paulo
  const now = Date.parse('2026-12-09T23:00:00Z');
  assert.equal(core.scheduleDue({ zone: 'America/Sao_Paulo', lastRunFor: '2026-12-08', nowMs: now }), true);
  assert.equal(core.scheduleDue({ zone: 'America/Sao_Paulo', lastRunFor: '2026-12-09', nowMs: now }), false);
  assert.equal(core.scheduleDue({ zone: 'Europe/Madrid', nowMs: Date.parse('2026-12-09T05:59:00Z') }), false, '06:59 in Madrid');
  assert.equal(core.scheduleDue({ zone: 'America/New_York', nowMs: Date.parse('2026-12-09T12:00:00Z') }), true, '07:00 in New York');
});

test('a desk\'s morning push is due only in its own 07:00 hour, once a day', () => {
  const due = (iso, morningPushFor, zone = 'Europe/Madrid') => core.morningDue({ zone, morningPushFor, nowMs: Date.parse(iso) });
  assert.equal(due('2026-12-09T05:59:00Z'), false, '06:59');
  assert.equal(due('2026-12-09T06:00:00Z'), true, '07:00');
  assert.equal(due('2026-12-09T06:59:00Z'), true, '07:59');
  assert.equal(due('2026-12-09T07:00:00Z'), false, '08:00: a visit added later in the morning brings no push');
  assert.equal(due('2026-12-09T06:30:00Z', '2026-12-09'), false, 'a second time the same day');
  assert.equal(due('2026-12-09T05:00:00Z', '2026-12-08', 'Europe/Tallinn'), true, '07:00 in Tallinn, as before');
  assert.equal(core.morningDue({ nowMs: Date.parse('2026-12-09T05:00:00Z') }), true, 'no zone is Tallinn');
  assert.equal(due('2026-12-09T10:00:00Z', undefined, 'America/Sao_Paulo'), true, '07:00 in São Paulo');
});

test('one desk\'s homes are one group and go one after another; a home without a desk is a group of its own', () => {
  const groups = core.scheduleGroups([
    { id: 'a', providerId: 'p1' }, { id: 'b', providerId: 'p2' }, { id: 'c', providerId: 'p1' },
    { id: 'd', providerId: '' }, { id: 'e' }, { id: 'f', providerId: 'p2' },
  ]);
  assert.deepEqual(groups.map((g) => g.map((h) => h.id)), [['a', 'c'], ['b', 'f'], ['d'], ['e']]);
  assert.deepEqual(core.scheduleGroups(null), []);
});

test('a run that runs out of time after 400 of 1 000 homes is finished by the next hour, and every home is done once', async () => {
  // 1 000 homes of 250 desks in four zones; the run's clock passes its budget after 400 top-ups
  const zones = Object.keys(ZONES);
  const homes = Array.from({ length: 1000 }, (_, i) => ({ id: `h${String(i).padStart(4, '0')}`, providerId: `p${i % 250}`, zone: zones[i % 4], lastRunFor: '2026-12-08' }));
  const done = new Map();
  const hour = async (iso, budget) => {
    const nowMs = Date.parse(iso);
    const due = homes.filter((h) => core.scheduleDue({ zone: h.zone, lastRunFor: h.lastRunFor, nowMs }));
    let work = 0;
    const running = new Set();
    const r = await core.runGroups(core.scheduleGroups(due), async (h) => {
      // One desk's homes never run side by side
      assert.ok(!running.has(h.providerId), `${h.providerId} twice at once`);
      running.add(h.providerId);
      await new Promise((resolve) => setImmediate(resolve));
      running.delete(h.providerId);
      work += 1;
      done.set(h.id, (done.get(h.id) || 0) + 1);
      h.lastRunFor = core.localTodayStr(h.zone, 0, new Date(nowMs));
    }, { concurrency: 5, stopAtMs: budget, clock: () => work });
    return r;
  };
  // At 13:00 UTC every zone is past its 07:00
  const first = await hour('2026-12-09T13:00:00Z', 400);
  // The homes the other four lanes had already started still finish; nothing new starts after the budget
  assert.ok(first.done >= 400 && first.done < 405, `${first.done}`);
  assert.equal(first.done + first.left, 1000);
  const second = await hour('2026-12-09T14:00:00Z', Infinity);
  assert.deepEqual([second.done, second.left], [first.left, 0]);
  const third = await hour('2026-12-09T15:00:00Z', Infinity);
  assert.deepEqual([third.done, third.left], [0, 0]);
  assert.equal(done.size, 1000);
  assert.ok([...done.values()].every((n) => n === 1), 'each home once');
});

test('a failing home is counted and the rest of its desk\'s homes go on', async () => {
  const seen = [];
  const r = await core.runGroups([[1, 2, 3]], async (n) => { seen.push(n); if (n === 2) throw new Error('boom'); });
  assert.deepEqual([r.done, r.failed, r.left, seen], [2, 1, 0, [1, 2, 3]]);
});

test('a letter is sent again only when Resend did not take it: 429 always, a 5xx only with an Idempotency-Key', () => {
  assert.equal(core.mailRetry({ status: 429 }), true);
  assert.equal(core.mailRetry({ status: 500 }), false, 'it may have gone out');
  assert.equal(core.mailRetry({ status: 503, idempotent: true }), true);
  assert.equal(core.mailRetry({ status: 422 }), false);
  assert.equal(core.mailRetry({ status: 403, idempotent: true }), false);
  assert.equal(core.mailRetry({}), false);
  assert.deepEqual(core.MAIL_RETRY_DELAYS_MS, [1000, 3000], 'two more tries');
});

// The jobs' reads and order need Firestore, so their source shape is pinned here; the runs are in billing-handlers.test.js
test('both hourly jobs run every hour for up to 540 s, and a reminder is taken before anything is sent', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const haldus = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const index = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const cut = (src, from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a > 0 && b > a, `${from} … ${to}`); return src.slice(a, b); };
  const job = cut(index, 'exports.sendVisitReminders = functions', '.onRun(');
  assert.match(job, /timeoutSeconds: 540/);
  assert.match(job, /\.pubsub\.schedule\('0 \* \* \* \*'\)\s*\.timeZone\(/);
  assert.match(cut(index, 'exports.sendVisitReminders = functions', 'LUXURY EMAIL'), /slack\.watchJob\('sendVisitReminders', \(\) => haldus\.sendVisitReminders\(\)\)/);
  const remind = cut(haldus, 'async function sendVisitReminders', '\n  }\n');
  const take = remind.indexOf('reminderSent: true');
  assert.ok(take > 0 && take < remind.indexOf('db.runTransaction') + 600 && remind.indexOf('db.runTransaction') < take, 'taken in the transaction');
  assert.ok(take < remind.indexOf("sendVisitNotification('reminder'"), 'taken before the letter');
  assert.doesNotMatch(remind, /reminderSent: false/, 'a failure after the take keeps the marker');
  assert.match(remind, /core\.reminderDue\(\{ visitMs, zone: core\.homeZone\(order\)/, 'the home\'s own zone, the same rule as its letters');
  // Every write that puts a visit back to waiting for its reminder says when
  for (const [name, src] of [['haldus.js', haldus], ['index.js', index]]) {
    const writes = [...src.matchAll(/reminderSent: false/g)];
    assert.ok(writes.length >= 3, `${name}: ${writes.length}`);
    for (const m of writes) {
      const around = src.slice(m.index, m.index + 260);
      assert.match(around, /reminderArmedAt: (admin\.firestore\.)?FieldValue\.serverTimestamp\(\)/, `${name}:${src.slice(0, m.index).split('\n').length}`);
    }
  }
  // A letter Resend refused with 429 is tried again, and a failed one is kept with its number of tries
  const send = cut(index, 'async function sendEmail', '\n}\n');
  assert.match(send, /haldusCore\.mailRetry\(\{ status, idempotent: false \}\)/);
  assert.equal(send.split('attempts,').length - 1, 2);
  // A move re-arms the reminder also within 48 h, where reminderSent stays: a visit moved to tomorrow after 08:00
  // waits like a new one instead of being reminded by the next hour on its creation time
  for (const [src, from, to] of [[haldus, 'async function rescheduleVisit', 'const updated ='], [index, 'exports.clientReschedule', 'Household contacts']]) {
    const move = cut(src, from, to);
    assert.match(move, /^\s*reminderArmedAt: (admin\.firestore\.)?FieldValue\.serverTimestamp\(\),$/m, `${from}: on every move`);
    assert.doesNotMatch(move, /\?\s*\{[^}]*reminderArmedAt/, `${from}: not only when the reminder is reset`);
  }
});

// index.js loads Firebase and Stripe, so its sendEmail runs here on its own with a fake Resend
test('a letter Resend refused with 429 goes again after 1 and 3 seconds; a 5xx or another refusal is kept after one try', async () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const from = src.indexOf('async function sendEmail(');
  const to = src.indexOf('\n}\n', from);
  assert.ok(from > 0 && to > from);
  const run = async (answers) => {
    const tries = []; const waits = []; const kept = [];
    const sandbox = {
      haldusCore: core,
      EMAIL_FROM: 'SUKODA <tere@sukoda.ee>',
      console: { log() {}, error() {} },
      setTimeout: (fn, ms) => { waits.push(ms); fn(); },
      getResend: () => ({ emails: { send: async (m) => { tries.push(m.to); return answers[Math.min(tries.length, answers.length) - 1]; } } }),
      db: { collection: () => ({ add: async (row) => { kept.push(row.attempts); } }) },
      admin: { firestore: { FieldValue: { serverTimestamp: () => null } } },
      // A kept letter alerts #häired (lib/slack.js); hairet.test.js checks that wiring
      slack: { mailFailed: async () => {} },
    };
    vm.createContext(sandbox);
    vm.runInContext(`${src.slice(from, to + 2)}\nthis.sendEmail = sendEmail;`, sandbox);
    const sent = await sandbox.sendEmail({ to: 'kati@example.com', subject: 'Homme', html: '<p>Homme</p>' });
    return { sent, tries: tries.length, waits, kept };
  };
  const busy = { data: null, error: { statusCode: 429, name: 'rate_limit_exceeded', message: 'Too many requests' } };
  assert.deepEqual(await run([busy, { data: { id: 'm1' }, error: null }]), { sent: true, tries: 2, waits: [1000], kept: [] });
  assert.deepEqual(await run([busy]), { sent: false, tries: 3, waits: [1000, 3000], kept: [3] });
  assert.deepEqual(await run([{ data: null, error: { statusCode: 500, name: 'internal_server_error', message: 'x' } }]), { sent: false, tries: 1, waits: [], kept: [1] });
  assert.deepEqual(await run([{ data: null, error: { statusCode: 422, name: 'validation_error', message: 'x' } }]), { sent: false, tries: 1, waits: [], kept: [1] });
});

// ------------------------------------------------------------
// Away periods
// ------------------------------------------------------------

test('sanitizeAwayPeriod rejects past, inverted, too long and overlapping periods', () => {
  assert.ok(core.sanitizeAwayPeriod({ from: '2026-09-01', to: '2026-09-10' }, TODAY).error, 'already over');
  assert.ok(core.sanitizeAwayPeriod({ from: '2026-10-10', to: '2026-10-01' }, TODAY).error, 'end before start');
  assert.ok(core.sanitizeAwayPeriod({ from: '2026-10-01', to: '2027-04-30' }, TODAY).error, 'longer than 180 days');
  const existing = [{ from: '2026-10-01', to: '2026-10-10' }];
  assert.ok(core.sanitizeAwayPeriod({ from: '2026-10-05', to: '2026-10-12' }, TODAY, existing).error, 'overlap');
  const ok = core.sanitizeAwayPeriod({ from: '2026-10-11', to: '2026-10-12', note: 'reis' }, TODAY, existing);
  assert.equal(ok.error, undefined);
  assert.equal(ok.period.note, 'reis');
  assert.ok(ok.period.id);
});

test('every away period error reads in et, en and ru, and the Estonian stays as it was', () => {
  // Slice 2a, decision 4 (docs/plaanid/2026-12-03-uhtne-stiil.md): the desk shows the provider's language
  const existing = [{ from: '2026-10-01', to: '2026-10-10' }];
  const live = Array.from({ length: 6 }, (_, i) => ({ from: `2026-11-0${i + 1}`, to: `2026-11-0${i + 1}` }));
  const cases = [
    [null, [], 'Vali algus- ja lõppkuupäev'],
    [{ from: 'eile' }, [], 'Vali algus- ja lõppkuupäev'],
    [{ from: '2026-10-10', to: '2026-10-01' }, [], 'Lõppkuupäev ei saa olla enne algust'],
    [{ from: '2026-09-01', to: '2026-09-10' }, [], 'See aeg on juba möödas'],
    [{ from: '2026-10-01', to: '2027-04-30' }, [], 'Eemalolek võib kesta kuni 180 päeva'],
    [{ from: '2026-12-01' }, live, 'Korraga võib kirjas olla kuni 6 eemalolekut'],
    [{ from: '2026-10-05', to: '2026-10-12' }, existing, 'See aeg kattub teise eemalolekuga'],
  ];
  for (const [input, list, et] of cases) {
    const { error } = core.sanitizeAwayPeriod(input, TODAY, list);
    assert.equal(error?.et, et);
    assert.ok(error.en && error.ru, `${et}: en and ru`);
    assert.ok(error.en !== et && error.ru !== et && error.en !== error.ru, `${et}: en and ru are their own sentences`);
  }
});

test('sanitizeAwayPeriod caps live periods at MAX_AWAY_PERIODS but ignores ended ones', () => {
  const ended = Array.from({ length: 6 }, (_, i) => ({ from: `2026-01-0${i + 1}`, to: `2026-01-0${i + 1}` }));
  assert.equal(core.sanitizeAwayPeriod({ from: '2026-10-01' }, TODAY, ended).error, undefined, 'ended periods do not count');
  const live = Array.from({ length: 6 }, (_, i) => ({ from: `2026-11-0${i + 1}`, to: `2026-11-0${i + 1}` }));
  assert.ok(core.sanitizeAwayPeriod({ from: '2026-12-01' }, TODAY, live).error);
});

test('isDateAway and liveAwayPeriods', () => {
  const periods = [{ from: '2026-10-01', to: '2026-10-10' }, { from: '2026-09-01', to: '2026-09-05' }];
  assert.equal(core.isDateAway(periods, '2026-10-10'), true, 'inclusive end');
  assert.equal(core.isDateAway(periods, '2026-10-11'), false);
  assert.deepEqual(core.liveAwayPeriods(periods, TODAY).map((p) => p.from), ['2026-10-01']);
});

test('a provider away moves visits to the day after, and two homes at one time do not share it', () => {
  const moves = core.postponeVisits([
    { id: 'a', orderId: 'h1', date: '2026-10-02', time: '10:00', status: 'scheduled' },
    { id: 'b', orderId: 'h2', date: '2026-10-03', time: '10:00', status: 'confirmed' },
    { id: 'c', orderId: 'h1', date: '2026-10-09', time: '14:00', status: 'scheduled' },
    { id: 'd', orderId: 'h3', date: '2026-10-02', time: '10:00', status: 'completed' },
  ], '2026-10-01', '2026-10-03');
  assert.deepEqual(moves.map((m) => [m.id, m.to, m.time]), [
    ['a', '2026-10-04', '10:00'],
    ['b', '2026-10-05', '10:00'],
  ]);
});

test('extras go with their clean out of an away window, and do not push another home a day on', () => {
  const row = (id, orderId, extra = {}) => ({ id, orderId, date: '2026-10-02', time: '10:00', status: 'scheduled', kind: 'regular', providerId: 'p1', ...extra });
  const moves = core.postponeVisits([
    row('early-flowers', 'h1', { kind: 'extra', serviceId: 'flowers', time: '09:00' }),
    row('clean', 'h1'),
    row('windows', 'h1', { kind: 'extra', serviceId: 'windows' }),
    row('afternoon', 'h1', { kind: 'extra', serviceId: 'handyman', time: '15:00' }),
    row('neighbour', 'h2'),
    row('extra-clean', 'h3', { kind: 'extra', serviceId: 'extra-clean', time: '12:00', requestId: 'r1' }),
    row('its-flowers', 'h3', { kind: 'extra', serviceId: 'flowers', time: '12:00', requestId: 'r1' }),
  ], '2026-10-01', '2026-10-03');
  assert.deepEqual(moves.map((m) => [m.id, m.to, m.time, m.with]), [
    ['early-flowers', '2026-10-04', '09:00', 'clean'],
    ['clean', '2026-10-04', '10:00', undefined],
    ['windows', '2026-10-04', '10:00', 'clean'],
    ['neighbour', '2026-10-05', '10:00', undefined],
    ['extra-clean', '2026-10-04', '12:00', undefined],
    ['its-flowers', '2026-10-04', '12:00', 'extra-clean'],
    ['afternoon', '2026-10-04', '15:00', undefined],
  ]);
});

// ------------------------------------------------------------
// Kodu rütm — maintenance
// ------------------------------------------------------------

test('sanitizeMaintenanceItem from catalogue rolls the due date forward from lastDoneAt', () => {
  const r = core.sanitizeMaintenanceItem({ catalogId: 'washer-service', lastDoneAt: '2026-08-31', doneBy: 'provider' }, TODAY);
  assert.equal(r.error, undefined);
  assert.equal(r.item.intervalMonths, 3);
  assert.equal(r.item.nextDueAt, '2026-11-30');
  assert.equal(r.item.doneBy, 'provider');
  assert.equal(r.item.serviceId, 'appliance-care');
  assert.equal(r.item.name, null, 'catalogue items carry no custom name');
});

test('residentRhythm keeps weekly, every other week, monthly and once', () => {
  assert.equal(core.residentRhythm('weekly'), 'weekly');
  assert.equal(core.residentRhythm('biweekly'), 'biweekly');
  assert.equal(core.residentRhythm('monthly'), 'monthly');
  assert.equal(core.residentRhythm('once'), 'once');
  assert.equal(core.residentRhythm('daily'), null);
  assert.equal(core.residentRhythm(''), null);
});

test('sanitizeMaintenanceItem without lastDoneAt is due today so the rhythm starts clean', () => {
  const r = core.sanitizeMaintenanceItem({ catalogId: 'vent-filters' }, TODAY);
  assert.equal(r.item.nextDueAt, TODAY);
  assert.equal(r.item.doneBy, 'home');
});

test('sanitizeMaintenanceItem startsAt sets the first due date without claiming it was done', () => {
  const r = core.sanitizeMaintenanceItem({ catalogId: 'windows', startsAt: '2027-03-22', doneBy: 'provider' }, TODAY);
  assert.equal(r.error, undefined);
  assert.equal(r.item.nextDueAt, '2027-03-22');
  assert.equal(r.item.lastDoneAt, null);
  assert.equal(r.item.doneBy, 'provider');
  errIn(core.sanitizeMaintenanceItem({ catalogId: 'windows', startsAt: '2026-01-01' }, TODAY), 'Alguskuupäev ei saa olla minevikus');
  errIn(core.sanitizeMaintenanceItem({ catalogId: 'windows', startsAt: '2027-02-30' }, TODAY), 'Kuupäev ei ole õige');
  const rolled = core.sanitizeMaintenanceItem({ catalogId: 'windows', lastDoneAt: '2026-08-31', startsAt: '2027-03-22' }, TODAY);
  assert.equal(rolled.item.nextDueAt, '2027-02-28', 'a known last date wins over startsAt');
});

test('sanitizeMaintenanceItem validation', () => {
  errIn(core.sanitizeMaintenanceItem(null, TODAY), 'Kirjuta töö nimi');
  errIn(core.sanitizeMaintenanceItem({ catalogId: 'nope' }, TODAY), 'Sellist tööd ei ole nimekirjas');
  errIn(core.sanitizeMaintenanceItem({ name: 'A' }, TODAY), 'Kirjuta töö nimi');
  errIn(core.sanitizeMaintenanceItem({ name: 'Ahi', intervalMonths: 5 }, TODAY), 'Vali, kui tihti töö tuleb teha');
  errIn(core.sanitizeMaintenanceItem({ name: 'Ahi', lastDoneAt: '2026-10-01' }, TODAY), 'Kuupäev ei saa olla tulevikus');
  errIn(core.sanitizeMaintenanceItem({ name: 'Ahi', lastDoneAt: '2026-02-30' }, TODAY), 'Kuupäev ei ole õige');
  const custom = core.sanitizeMaintenanceItem({ name: 'Ahi puhastus', intervalMonths: 6, note: 'x'.repeat(300) }, TODAY);
  assert.equal(custom.item.name, 'Ahi puhastus');
  assert.equal(custom.item.note.length, 200, 'note capped');
});

test('completeMaintenanceItem rolls forward and clears the reminder marker', () => {
  const { item } = core.sanitizeMaintenanceItem({ catalogId: 'dishwasher-filter' }, TODAY); // 1 month
  const done = core.completeMaintenanceItem({ ...item, remindedFor: TODAY }, TODAY, TODAY);
  assert.equal(done.item.lastDoneAt, TODAY);
  assert.equal(done.item.nextDueAt, '2026-10-22');
  assert.equal(done.item.remindedFor, null);
  errIn(core.completeMaintenanceItem(item, '2026-10-01', TODAY), 'Kuupäev ei saa olla tulevikus');
  const defaulted = core.completeMaintenanceItem(item, 'garbage', TODAY);
  assert.equal(defaulted.item.lastDoneAt, TODAY, 'invalid date defaults to today');
});

test('maintenanceState: overdue / due within 14 days / ok; maintenanceNextDue picks the earliest', () => {
  assert.equal(core.maintenanceState({ nextDueAt: '2026-09-21' }, TODAY), 'overdue');
  assert.equal(core.maintenanceState({ nextDueAt: '2026-10-06' }, TODAY), 'due', '14th day is still due');
  assert.equal(core.maintenanceState({ nextDueAt: '2026-10-07' }, TODAY), 'ok');
  assert.equal(core.maintenanceNextDue([{ nextDueAt: '2026-12-01' }, { nextDueAt: '2026-10-01' }]), '2026-10-01');
  assert.equal(core.maintenanceNextDue([]), null);
  assert.equal(core.maintenanceName({ catalogId: 'hood-filter' }, 'en'), 'Range hood filter');
  assert.equal(core.maintenanceName({ name: 'Ahi' }, 'en'), 'Ahi');
});

// ------------------------------------------------------------
// Contacts and recipients
// ------------------------------------------------------------

test('sanitizeContacts normalises, dedupes and caps', () => {
  const r = core.sanitizeContacts([
    { name: 'Anna', email: ' Anna@Example.com ', phone: '555' },
    { name: 'Anna again', email: 'anna@example.com' },
    { name: '', email: '' },
    { email: 'x@y.ee', notify: false },
  ]);
  assert.equal(r.error, undefined);
  assert.equal(r.contacts.length, 2);
  assert.equal(r.contacts[0].email, 'anna@example.com');
  assert.equal(r.contacts[0].notify, true);
  assert.equal(r.contacts[1].name, 'x@y.ee', 'name falls back to email');
  assert.equal(r.contacts[1].notify, false);
  const badEmail = core.sanitizeContacts([{ name: 'B', email: 'Not-An-Email' }]);
  errIn(badEmail, 'E-posti aadress ei ole õige: not-an-email');
  for (const l of core.LANGS) assert.ok(badEmail.error[l].endsWith(': not-an-email'), `the address the reader typed, in ${l}`);
  errIn(core.sanitizeContacts(Array.from({ length: 7 }, (_, i) => ({ name: `C${i}` }))), 'Kuni 6 kontakti');
  errIn(core.sanitizeContacts({ name: 'B' }), 'Kontaktide nimekiri ei ole õiges kujus');
  assert.deepEqual(core.sanitizeContacts(null), { contacts: [] });
  assert.equal(core.sanitizeContacts([{ name: 'Mari', email: 'mari@kodu.ee', role: 'tenant' }]).contacts[0].role, 'tenant');
  assert.equal(core.sanitizeContacts([{ name: 'Mari', email: 'mari@kodu.ee', role: 'owner' }]).contacts[0].role, 'household');
});

test('a tenant does not see ownership documents; other roles do', () => {
  const order = {
    customer: { email: 'omanik@kodu.ee', address: 'Iili 8-14' },
    contacts: [{ email: 'uur@kodu.ee', role: 'tenant' }, { email: 'pere@kodu.ee', role: 'household' }],
    documents: [{ id: 'a', category: 'ownership', title: 'Müügileping' }, { id: 'b', category: 'appliances', title: 'Pliit' }],
    buildingDocuments: [{ id: 'c', category: 'ownership', title: 'Maa' }],
  };
  assert.equal(core.viewerRole(order, 'omanik@kodu.ee'), 'owner');
  assert.equal(core.viewerRole(order, 'uur@kodu.ee'), 'tenant');
  assert.equal(core.viewerRole(order, 'pere@kodu.ee'), 'member');
  const hidden = core.withoutOwnership(order);
  assert.deepEqual(hidden.documents.map((d) => d.id), ['b']);
  assert.deepEqual(hidden.buildingDocuments, []);
  assert.equal(order.documents.length, 2);
});

test('one e-mail lists each paid home it can open', () => {
  const rows = [
    { id: 'h1', status: 'paid', type: 'subscription', customer: { email: 'anna@kodu.ee', address: 'Iili 8-14' } },
    { id: 'h2', status: 'paid', type: 'subscription', customer: { email: 'muu@kodu.ee', address: 'Spordi 3' }, contacts: [{ email: 'anna@kodu.ee', role: 'tenant' }] },
    { id: 'h3', status: 'paid', type: 'gift', customer: { email: 'anna@kodu.ee' } },
    { id: 'h4', status: 'cancelled', customer: { email: 'anna@kodu.ee', address: 'Vana' } },
  ];
  assert.deepEqual(core.homesForEmail(rows, 'Anna@kodu.ee'), [
    { id: 'h1', address: 'Iili 8-14', role: 'owner' },
    { id: 'h2', address: 'Spordi 3', role: 'tenant' },
  ]);
});

test('selling a home keeps the address and drops the door note and contacts', () => {
  const sale = core.saleCustomer({
    customer: { name: 'Vana', email: 'vana@kodu.ee', address: 'Iili 8-14', phone: '555' },
    homeProfile: { access: '1408#', pets: 'Ei' },
    contacts: [{ email: 'pere@kodu.ee' }],
    documents: [{ id: 'b' }],
  }, { name: ' Uus Omanik ', email: 'Uus@Kodu.ee' });
  assert.equal(sale.customer.email, 'uus@kodu.ee');
  assert.equal(sale.customer.address, 'Iili 8-14');
  assert.equal(sale.customer.phone, '');
  assert.equal(sale.homeProfile.access, '');
  assert.equal(sale.homeProfile.pets, 'Ei');
  assert.deepEqual(sale.contacts, []);
  assert.equal(core.saleCustomer({ customer: {} }, { name: 'A', email: 'uus@kodu.ee' }).error, 'name');
  assert.equal(core.saleCustomer({ customer: {} }, { name: 'Uus', email: 'ei' }).error, 'email');
});

test('resolveRecipients: primary customer or gift recipient plus notifying contacts, deduped', () => {
  const order = {
    customer: { email: 'Marko@sukoda.ee', name: 'Marko' },
    contacts: [
      { email: 'marko@sukoda.ee', name: 'dup', notify: true },
      { email: 'pere@sukoda.ee', name: 'Pere', notify: true },
      { email: 'vait@sukoda.ee', name: 'Vait', notify: false },
      { email: 'bad', name: 'Bad', notify: true },
    ],
  };
  assert.deepEqual(core.resolveRecipients(order).map((r) => r.email), ['marko@sukoda.ee', 'pere@sukoda.ee']);
  const gift = { type: 'gift', recipient: { email: 'saaja@sukoda.ee', name: 'Saaja' }, customer: { email: 'ostja@sukoda.ee' } };
  assert.deepEqual(core.resolveRecipients(gift).map((r) => r.email), ['saaja@sukoda.ee'], 'gift goes to the recipient, not the buyer');
  assert.deepEqual(core.resolveRecipients(null), []);
});

// ------------------------------------------------------------
// Provider plans
// ------------------------------------------------------------

test('effectivePlan: an admin-made desk is a free desk; paid plan counts only while Stripe says alive', () => {
  assert.equal(core.effectivePlan({ createdBy: 'admin' }), 'free');
  assert.equal(core.effectivePlan({ plan: 'enterprise' }), 'free');
  assert.equal(core.effectivePlan({ plan: 'pro', planStatus: 'active' }), 'pro');
  assert.equal(core.effectivePlan({ plan: 'pro', planStatus: 'past_due' }), 'pro');
  assert.equal(core.effectivePlan({ plan: 'pro', planStatus: 'canceled' }), 'free');
  assert.equal(core.effectivePlan({ plan: 'weird' }), 'free');
  assert.equal(core.effectivePlan(null), 'free');
  assert.equal(core.planLimit('free'), 5);
  assert.equal(core.planLimit('pro'), Infinity);
  assert.equal(core.planLimit('studio'), 5, 'a plan that is not sold counts as Free');
  assert.equal(core.planByLookupKey('sukoda_provider_pro9_monthly').id, 'pro');
  assert.equal(core.planByLookupKey('nope'), null);
});

// ------------------------------------------------------------
// Misc
// ------------------------------------------------------------

test('overlaps is half-open on both ends', () => {
  assert.equal(core.overlaps(9, 12, 12, 15), false, 'touching intervals do not overlap');
  assert.equal(core.overlaps(9, 12, 11, 15), true);
  assert.equal(core.overlaps(9, 12, 8, 9), false);
});

test('isValidEmail and normalizeEmail', () => {
  assert.equal(core.isValidEmail(' A@B.ee '), true);
  assert.equal(core.isValidEmail('a@b'), false);
  assert.equal(core.isValidEmail(''), false);
  assert.equal(core.normalizeEmail(' X@Y.EE '), 'x@y.ee');
});

test('login code is six digits, expires, and rejects a wrong or locked code', () => {
  assert.equal(core.generateLoginCode(7), '000007');
  assert.equal(core.generateLoginCode(999999), '999999');
  assert.equal(core.generateLoginCode(1000000), null);
  assert.equal(core.generateLoginCode(1.5), null);
  const email = 'kristi@sukoda.ee';
  const code = core.generateLoginCode(42);
  const now = new Date('2026-09-23T12:00:00Z');
  const record = {
    codeHash: core.hashLoginCode(email, code),
    expiresAt: core.loginCodeExpiresAt(now),
    attempts: 0,
  };
  assert.notEqual(record.codeHash, code);
  assert.equal(core.checkLoginCode({ email, code, record, now: new Date(now.getTime() + 1000) }).ok, true);
  assert.equal(core.checkLoginCode({ email: 'Kristi@SUKODA.ee', code: '000042', record, now }).ok, true);
  assert.equal(core.checkLoginCode({ email, code: '000043', record, now }).reason, 'mismatch');
  assert.equal(core.checkLoginCode({ email, code, record, now: core.loginCodeExpiresAt(now) }).reason, 'expired');
  assert.equal(core.checkLoginCode({ email, code, record: { ...record, attempts: 5 }, now }).reason, 'locked');
  assert.equal(core.checkLoginCode({ email, code, record: null, now }).reason, 'missing');
  const session = core.sessionExpiresAt(now);
  assert.equal(session.toISOString(), '2026-12-22T12:00:00.000Z');
  const extended = core.sessionExpiresAt(new Date('2026-10-01T08:00:00Z'));
  assert.equal(extended.toISOString(), '2026-12-30T08:00:00.000Z');
});

// ── Home sessions per device (docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2) ──
const NOW = new Date('2026-12-10T12:00:00Z');
const LATER = new Date('2027-01-10T12:00:00Z');
const homeOrder = (extra = {}) => ({
  status: 'paid', type: 'subscription', customer: { email: 'kati@kodu.ee', name: 'Kati' },
  contacts: [{ email: 'jaan@kodu.ee', name: 'Jaan' }, { email: 'uur@kodu.ee', role: 'tenant' }],
  contactEmails: ['jaan@kodu.ee', 'uur@kodu.ee'], ...extra,
});

test('an owner device session gives the owner\'s view while its address owns the home, also on a gift home', () => {
  const owner = { orderId: 'o1', owner: true, email: 'kati@kodu.ee', expiresAt: LATER };
  const view = { email: 'kati@kodu.ee', name: 'Kati', primary: true, role: 'owner' };
  assert.deepEqual(core.portalViewer(owner, homeOrder(), NOW), view);
  assert.deepEqual(core.portalViewer({ ...owner, email: 'Kati@Kodu.ee' }, homeOrder(), NOW), view);
  // No status is asked, as the order's single slot asked none
  assert.deepEqual(core.portalViewer(owner, homeOrder({ status: 'cancelled' }), NOW), view);
  // The home changed owner or the desk corrected its e-mail: the old address's sessions end
  assert.equal(core.portalViewer(owner, homeOrder({ customer: { email: 'uus@kodu.ee', name: 'Uus' } }), NOW), null);
  assert.equal(core.portalViewer({ ...owner, email: undefined }, homeOrder(), NOW), null);
  assert.equal(core.portalViewer(owner, homeOrder({ customer: { name: 'Kati' } }), NOW), null, 'a home with no owner address has no owner session');
  // A gift's owner is its recipient; the view is the order's, as the slot gave it
  const gift = homeOrder({ type: 'gift', status: 'redeemed', recipient: { email: 'saaja@kodu.ee' }, contactEmails: [] });
  assert.deepEqual(core.portalViewer({ ...owner, email: 'saaja@kodu.ee' }, gift, NOW), view);
  assert.equal(core.portalViewer(owner, gift, NOW), null, 'the buyer is not the owner of a gift');
  // Firestore hands a Timestamp; a session without an end lives on, as the slot did
  assert.equal(core.portalViewer({ ...owner, expiresAt: { toMillis: () => LATER.getTime() } }, homeOrder(), NOW).primary, true);
  assert.equal(core.portalViewer({ ...owner, expiresAt: undefined }, homeOrder(), NOW).primary, true);
  assert.equal(core.ownerEmail(gift), 'saaja@kodu.ee');
  assert.equal(core.ownerEmail(homeOrder({ type: 'gift' })), 'kati@kodu.ee', 'a gift not yet given is the buyer\'s');
});

test('a member session needs the person listed and a paid or cancelling home', () => {
  const jaan = { orderId: 'o1', email: 'jaan@kodu.ee', name: 'Jaan', expiresAt: LATER };
  assert.deepEqual(core.portalViewer(jaan, homeOrder(), NOW), { email: 'jaan@kodu.ee', name: 'Jaan', primary: false, role: 'member' });
  assert.equal(core.portalViewer({ ...jaan, email: 'uur@kodu.ee' }, homeOrder(), NOW).role, 'tenant');
  assert.equal(core.portalViewer(jaan, homeOrder({ status: 'cancelling' }), NOW).primary, false);
  assert.equal(core.portalViewer(jaan, homeOrder({ status: 'cancelled' }), NOW), null);
  assert.equal(core.portalViewer(jaan, homeOrder({ contactEmails: ['uur@kodu.ee'] }), NOW), null, 'removed from the household');
  // owner must be exactly true: any other value is a member session
  assert.equal(core.portalViewer({ ...jaan, owner: 'yes' }, homeOrder(), NOW).primary, false);
});

test('an expired session gives no view', () => {
  const past = new Date('2026-12-01T00:00:00Z');
  assert.equal(core.portalViewer({ orderId: 'o1', owner: true, email: 'kati@kodu.ee', expiresAt: past }, homeOrder(), NOW), null);
  assert.equal(core.portalViewer({ orderId: 'o1', email: 'jaan@kodu.ee', expiresAt: past }, homeOrder(), NOW), null);
  assert.equal(core.portalViewer(null, homeOrder(), NOW), null);
  assert.equal(core.portalViewer({ orderId: 'o1', owner: true, email: 'kati@kodu.ee', expiresAt: LATER }, null, NOW), null);
});

test('the review code answers only the listed addresses and only six digits', () => {
  const cfg = { emails: 'Arvustus@Sukoda.ee, kodu-arvustus@sukoda.ee', code: '482915' };
  assert.equal(core.reviewCode('arvustus@sukoda.ee', cfg), '482915');
  assert.equal(core.reviewCode(' KODU-arvustus@sukoda.ee ', cfg), '482915');
  assert.equal(core.reviewCode('kati@kodu.ee', cfg), null);
  assert.equal(core.reviewCode('', cfg), null);
  assert.equal(core.reviewCode('arvustus@sukoda.ee', { ...cfg, code: '12345' }), null);
  assert.equal(core.reviewCode('arvustus@sukoda.ee', { ...cfg, code: '12345a' }), null);
  assert.equal(core.reviewCode('arvustus@sukoda.ee', { emails: '', code: '482915' }), null);
  assert.equal(core.reviewCode('arvustus@sukoda.ee', undefined), null, 'not set up: nothing changes');
});

test('the plan limit mail is due once a day', () => {
  const now = NOW.getTime();
  assert.equal(core.planCapMailDue(undefined, now), true);
  assert.equal(core.planCapMailDue(null, now), true);
  assert.equal(core.planCapMailDue(new Date(now - 23 * 3600e3), now), false);
  assert.equal(core.planCapMailDue({ toMillis: () => now - 60e3 }, now), false);
  assert.equal(core.planCapMailDue(new Date(now - 24 * 3600e3), now), true);
});

test('visit split never charges and keeps sponsor, resident and provider in balance', () => {
  const gift = core.splitVisitPayment({ priceCents: 4500, sponsorCentsAvailable: 4500, ownerKind: 'developer' });
  assert.equal(gift.charged, false);
  assert.equal(gift.cardRequired, false);
  assert.equal(gift.residentCents, 0);
  assert.equal(gift.sponsorCents, 4500);
  assert.equal(gift.feeCents, 1350);
  assert.equal(gift.providerCents, 3150);
  assert.equal(gift.stripeCents, 0);

  const part = core.splitVisitPayment({ priceCents: 8000, sponsorCentsAvailable: 3000, ownerKind: 'sukoda' });
  assert.equal(part.sponsorCents + part.residentCents, 8000);
  assert.equal(part.cardRequired, true);
  assert.equal(part.charged, false);
  assert.ok(part.stripeCents <= part.feeCents);
  assert.equal(part.providerCents, 8000 - part.feeCents);

  const own = core.splitVisitPayment({ priceCents: 4500, sponsorCentsAvailable: 0, ownerKind: 'provider-invited' });
  assert.equal(own.feeCents, 0);
  assert.equal(own.providerCents, 4500 - own.stripeCents);
  assert.equal(own.charged, false);

  assert.equal(core.sponsorRemainingCents({ budgetCents: 10000, usedCents: 2500, validUntil: '2026-12-01' }, '2026-09-23'), 7500);
  assert.equal(core.sponsorRemainingCents({ budgetCents: 10000, usedCents: 0, validUntil: '2026-01-01' }, '2026-09-23'), 0);
  assert.equal(core.earnedCents([{ providerCents: 3150 }, { providerCents: 1000 }, {}]), 4150);
  assert.equal(core.earliestBookableDate('2026-09-23', 14), '2026-10-07');
  assert.equal(core.warrantyUntilDate('2026-11-01'), '2028-11-01');
  const avail = core.sanitizeAvailability({ days: [1, 1, 8], leadDays: 14, maxPerDay: 3, districts: ['Kristiine'] });
  assert.deepEqual(avail.days, [1]);
  assert.equal(avail.leadDays, 14);
  assert.equal(avail.districts[0], 'Kristiine');
  assert.equal(core.guidePriceCents('alates 89 €'), 8900);
  assert.equal(core.guidePriceCents('hind kokkuleppel'), null);
  assert.equal(core.guidePriceCents('Garantii korras'), null);
  const wish = core.orderQuote({
    serviceId: 'extra-clean',
    addonIds: ['flowers', 'linens', 'nope', 'flowers'],
    sponsorCentsAvailable: 0,
    ownerKind: 'sukoda',
    today: '2026-09-23',
    leadDays: 14,
    lang: 'et',
  });
  assert.deepEqual(wish.lines.map((l) => l.id), ['extra-clean', 'flowers', 'linens']);
  assert.equal(wish.unpriced, false);
  assert.equal(wish.charged, false);
  assert.equal(wish.payLater, true);
  assert.equal(wish.earliest, '2026-10-07');
  assert.equal(wish.lines.find((l) => l.id === 'extra-clean').cents, 14000);
  assert.equal(wish.lines.find((l) => l.id === 'flowers').cents, 3500);
  // Flowers stay with the cleaner: shown with their guide price, not in the card payment
  assert.equal(wish.lines.find((l) => l.id === 'flowers').withCleaner, true);
  assert.equal(wish.residentCents, 16000);
  const once = core.orderQuote({
    serviceId: 'extra-clean', addonIds: [], sponsorCentsAvailable: 0, ownerKind: 'developer',
    today: '2026-09-23', leadDays: 14, lang: 'et',
  });
  assert.equal(once.unpriced, false);
  assert.equal(once.cardRequired, true);
  assert.equal(once.residentCents, 14000);
  const gifted = core.orderQuote({
    serviceId: 'extra-clean',
    addonIds: ['flowers'],
    coveredIds: ['extra-clean'],
    sponsorCentsAvailable: 0,
    ownerKind: 'developer',
    today: '2026-09-23',
    leadDays: 14,
    lang: 'et',
  });
  assert.equal(gifted.unpriced, false);
  // A gifted clean with flowers asks for no card: the flowers are settled with the cleaner
  assert.equal(gifted.cardRequired, false);
  assert.equal(gifted.residentCents, 0);
  assert.equal(gifted.lines.find((l) => l.id === 'extra-clean').covered, true);
  assert.equal(core.giftSpent('extra-clean', []), false);
  assert.equal(core.giftSpent('extra-clean', ['extra-clean']), true);
  assert.equal(core.giftSpent('regular', ['extra-clean']), true);
  assert.equal(core.giftSpent('windows', ['extra-clean']), false);
  assert.equal(core.giftSpent('small-repairs', []), false);
  assert.equal(core.giftSpent('small-repairs', ['hang-mount']), true);
  assert.equal(core.giftSpent('flowers', ['extra-clean']), false);
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'visit', unpriced: false, cardRequired: true, residentCents: 3500 }), true);
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'visit', unpriced: false, cardRequired: false, residentCents: 0 }), false);
  assert.equal(core.chargeBeforeDispatch({ ownClient: true, kind: 'visit', unpriced: false, cardRequired: true, residentCents: 3500 }), false);
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'issue', unpriced: true, cardRequired: false, residentCents: 0 }), false);
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'visit', unpriced: true, cardRequired: true, residentCents: 3500 }), false);
  assert.equal(core.homePaymentReady({ payment_status: 'paid', currency: 'eur', amount_total: 3500 }, { residentCents: 3500 }), true);
  assert.equal(core.homePaymentReady({ payment_status: 'unpaid', currency: 'eur', amount_total: 3500 }, { residentCents: 3500 }), false);
  assert.equal(core.homePaymentReady({ payment_status: 'no_payment_required', currency: 'eur', amount_total: 0 }, { residentCents: 3500 }), false);
  assert.equal(core.homePaymentReady({ payment_status: 'paid', currency: 'eur', amount_total: 1000 }, { residentCents: 3500 }), false);
  assert.equal(core.homePaymentReady({ currency: 'eur', amount_total: 3500 }, { residentCents: 3500 }), false);
  assert.equal(core.homePaymentReady({ payment_status: 'paid', currency: 'usd', amount_total: 3500 }, { residentCents: 3500 }), false);
  const covered = core.orderQuote({
    serviceId: 'windows',
    addonIds: [],
    sponsorCentsAvailable: 4500,
    ownerKind: 'developer',
    today: '2026-09-23',
    leadDays: 14,
  });
  assert.equal(covered.unpriced, false);
  assert.equal(covered.cardRequired, false);
  assert.equal(covered.payLater, false);
  assert.equal(covered.residentCents, 0);
  const code = core.handoverCode(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.equal(code.length, 8);
  assert.equal(/[01OI]/.test(code), false);
  const start = '2026-09-23T10:00:00.000Z';
  assert.equal(core.visitWindowOpen(start, '2026-09-23T12:00:00.000Z', '2026-09-23T09:00:00.000Z'), true);
  assert.equal(core.visitWindowOpen(start, '2026-09-23T12:00:00.000Z', '2026-09-23T06:00:00.000Z'), false);
});

test('auto-place only on a free working day inside notice and hours', () => {
  const base = {
    preferredDate: '2026-10-13', // Tuesday
    timeWindow: 'morning',
    todayStr: '2026-09-25',
    availability: { days: [1, 2, 3, 4, 5], hours: { start: '08:00', end: '17:00' }, leadDays: 14 },
    awayPeriods: [],
  };
  assert.equal(core.canAutoPlaceVisit(base), true);
  assert.equal(core.canAutoPlaceVisit({ ...base, preferredDate: '2026-10-10' }), false); // Saturday
  assert.equal(core.canAutoPlaceVisit({ ...base, preferredDate: '2026-10-06' }), false); // inside 14-day notice
  assert.equal(core.canAutoPlaceVisit({ ...base, awayPeriods: [{ from: '2026-10-12', to: '2026-10-16' }] }), false);
  assert.equal(core.canAutoPlaceVisit({ ...base, timeWindow: 'with-visit' }), false);
  assert.equal(core.weekdayOfDateStr('2026-10-13'), 2);
});

test('122 home previews stay balanced and uncharged', () => {
  for (let i = 0; i < 122; i++) {
    const split = core.splitVisitPayment({
      priceCents: 4500 + i,
      sponsorCentsAvailable: i % 5 === 0 ? 4500 : 0,
      ownerKind: i % 2 ? 'developer' : 'provider-invited',
    });
    assert.equal(split.charged, false);
    assert.equal(split.sponsorCents + split.residentCents, split.priceCents);
    assert.ok(split.providerCents >= 0);
    assert.ok(split.providerCents <= split.priceCents);
  }
});

test('a priced visit tells the cleaner only after Stripe has taken the money', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const chargeAt = src.indexOf('if (charge) {');
  const freeFinish = src.indexOf("await finishRequest({ order, orderId, provider, svc, kind, ref, request, lang, price: svc.id === 'flowers' ? flowerPrice : null })");
  assert.ok(chargeAt > 0 && freeFinish > chargeAt);
  const chargeBlock = src.slice(chargeAt, freeFinish);
  assert.match(chargeBlock, /capture_method: 'automatic'/);
  assert.match(chargeBlock, /checkoutUrl: session\.url/);
  assert.doesNotMatch(chargeBlock, /finishRequest|createVisit|sendEmail/);
  const pay = src.slice(src.indexOf('async function completeHomePayment'), src.indexOf('const portalHandlers'));
  assert.match(pay, /homePaymentReady/);
  assert.match(pay, /finishRequest/);
  assert.doesNotMatch(pay, /no_payment_required/);
  const copy = fs.readFileSync(path.join(__dirname, '../../assets/js/minu/telli.js'), 'utf8');
  for (const key of ['confirmPay', 'paidBack', 'payCancelled', 'noPrice']) {
    const at = copy.indexOf(`${key}:`);
    assert.ok(at > 0, key);
    const block = copy.slice(at, at + 420);
    assert.match(block, /et:/);
    assert.match(block, /en:/);
    assert.match(block, /ru:/);
  }
  assert.equal(copy.includes('cardLater'), false);
  assert.doesNotMatch(copy, /praegu raha ei liigu|kaart ühendatakse|kaardilt kohe|charge later/i);
});

test('sanitizeSchedule preserves optional visit price so recurring cleans carry their price', () => {
  const withPrice = core.sanitizeSchedule({ frequency: 'biweekly', anchorDate: '2026-09-01', time: '10:00', durationMin: 180, price: ' 65 € ' });
  assert.equal(withPrice.error, undefined);
  assert.equal(withPrice.schedule.price, '65 €');
  const withoutPrice = core.sanitizeSchedule({ frequency: 'weekly', anchorDate: '2026-09-01', time: '10:00', durationMin: 120 });
  assert.equal(withoutPrice.schedule.price, undefined);
});

test('cleaner extras, custom extra prices, flower fallback routing and with-visit notice bypass', () => {
  const def = core.sanitizeAvailability({});
  assert.deepEqual(def.offeredExtras, core.CLEANER_EXTRA_IDS);
  assert.deepEqual(def.extraPrices, {});
  assert.equal(core.cleanerOffersExtra(null, 'windows'), true);
  assert.equal(core.cleanerExtraPrice(null, 'windows'), '');

  const custom = core.sanitizeAvailability({
    offeredExtras: ['windows', 'fridge-oven', 'unknown', 'windows'],
    extraPrices: { windows: ' 45 € ', 'fridge-oven': '35 €', nope: '99 €', empty: '   ' },
  });
  assert.deepEqual(custom.offeredExtras, ['windows', 'fridge-oven']);
  assert.deepEqual(custom.extraPrices, { windows: '45 €', 'fridge-oven': '35 €' });
  assert.equal(core.cleanerOffersExtra(custom, 'windows'), true);
  assert.equal(core.cleanerOffersExtra(custom, 'flowers'), false);
  assert.equal(core.cleanerExtraPrice(custom, 'windows'), '45 €');
  assert.equal(core.cleanerExtraPrice(custom, 'deep-clean'), '');

  // Flower routing: the home's cleaner brings them when she offers flowers; a shop left on an old home gets nothing
  const ownOrder = { providerId: 'cristelle' };
  assert.equal(core.resolveServiceRoutes(ownOrder, { id: 'cristelle' }).flowers, 'cristelle');
  assert.equal(core.resolveServiceRoutes(ownOrder, { id: 'cristelle', availability: custom }).flowers, null, 'cleaner unchecked flowers');
  const oldTie = { providerId: 'cristelle', floristId: 'shop-1', flowers: { auto: true } };
  assert.equal(core.resolveServiceRoutes(oldTie, { id: 'cristelle' }).flowers, 'cristelle');
  assert.equal(core.resolveServiceRoutes(oldTie, { id: 'cristelle', availability: custom }).flowers, null);
  assert.equal(core.resolveServiceRoutes({ floristId: 'shop-1' }, null).flowers, null, 'no housekeeper: nobody takes the wish');
  assert.equal(core.resolveServiceRoutes({}, null).flowers, null);
  assert.equal(core.resolveServiceRoutes({ handymanId: 'h1' }, null).handyman, 'h1', 'the other categories still read their field');
  // The resident's catalogue offers flowers only when somebody takes the wish
  const haldusSrc = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  assert.match(haldusSrc, /if \(s\.id === 'flowers' && routes\.flowers\) return true;/);
  assert.doesNotMatch(haldusSrc, /s\.id === 'flowers' && order\.floristId\) return true/);

  // Notice window: new standalone clean respects leadDays, but with-visit or existing visit day is allowed
  assert.equal(core.isDateAllowedForRequest({
    preferredDate: '2026-09-25', timeWindow: 'morning', todayStr: '2026-09-22', leadDays: 14, category: 'cleaning', kind: 'visit',
  }), false);
  assert.equal(core.isDateAllowedForRequest({
    preferredDate: '2026-09-25', timeWindow: 'with-visit', todayStr: '2026-09-22', leadDays: 14, category: 'cleaning', kind: 'visit',
  }), true);
  assert.equal(core.isDateAllowedForRequest({
    preferredDate: '2026-09-25', timeWindow: 'morning', todayStr: '2026-09-22', leadDays: 14, category: 'cleaning', kind: 'visit', upcomingVisitDates: ['2026-09-25'],
  }), true);
  assert.equal(core.isDateAllowedForRequest({
    preferredDate: '2026-09-20', timeWindow: 'with-visit', todayStr: '2026-09-22', leadDays: 14, category: 'cleaning', kind: 'visit',
  }), false, 'past date never allowed');
});

test('included extras: offered rows only, never the clean or flowers; the typed price stays stored but is hidden', () => {
  // A provider doc from before the field: nothing is included and every typed price still shows
  const legacy = core.sanitizeAvailability({ extraPrices: { linens: '20 €' } });
  assert.deepEqual(legacy.includedExtras, []);
  assert.equal(core.cleanerExtraPrice(legacy, 'linens'), '20 €');

  const av = core.sanitizeAvailability({
    offeredExtras: ['linens', 'windows', 'flowers', 'extra-clean', 'ironing'],
    includedExtras: ['linens', 'windows', 'flowers', 'extra-clean', 'rugs', 'unknown', 'linens'],
    extraPrices: { linens: '20 €', windows: '45 €', 'extra-clean': '90 €' },
  });
  assert.deepEqual(av.includedExtras, ['linens', 'windows'], 'offered rows only, without the clean and flowers, no duplicates');
  assert.equal(av.extraPrices.linens, '20 €', 'the tick never deletes the typed price');
  assert.equal(core.cleanerExtraPrice(av, 'linens'), '');
  assert.equal(core.cleanerExtraPrice(av, 'windows'), '');
  assert.equal(core.cleanerExtraPrice(av, 'extra-clean'), '90 €');
  const unticked = core.sanitizeAvailability({ ...av, includedExtras: ['windows'] });
  assert.equal(core.cleanerExtraPrice(unticked, 'linens'), '20 €', 'removing the tick brings the price back');

  // A provider doc stored before the field, read raw by the desk, the quote and the request
  const stored = { offeredExtras: ['linens'], extraPrices: { linens: '20 €' } };
  assert.equal(core.cleanerExtraPrice(stored, 'linens'), '20 €');
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'provider-invited' }, stored, 'linens'), false);

  // Marko 2.12.2026: every row but the clean and the flowers can be ticked
  assert.deepEqual(core.sanitizeAvailability({ includedExtras: core.CLEANER_EXTRA_IDS }).includedExtras,
    core.CLEANER_EXTRA_IDS.filter((id) => id !== 'extra-clean' && id !== 'flowers'));
  for (const bad of ['linens', { 0: 'linens' }, 42, null]) {
    assert.deepEqual(core.sanitizeAvailability({ offeredExtras: ['linens'], includedExtras: bad }).includedExtras, [], 'not a list');
  }
  assert.deepEqual(core.sanitizeAvailability({ offeredExtras: ['linens'], includedExtras: [null, 42, {}, 'linens'] }).includedExtras, ['linens']);
});

test('the desk save keeps stored ticks for a page without the field; a body with the field decides', () => {
  const stored = core.sanitizeAvailability({ offeredExtras: ['linens', 'windows'], includedExtras: ['linens'], extraPrices: { linens: '25 €' } });
  const body = { offeredExtras: ['linens', 'windows'], extraPrices: { linens: '25 €' } };
  assert.deepEqual(core.availabilityUpdate(stored, body).includedExtras, ['linens'], 'a cached page without the field keeps the ticks');
  const cleared = core.availabilityUpdate(stored, { ...body, includedExtras: [] });
  assert.deepEqual(cleared.includedExtras, [], 'unticking the last row clears it');
  assert.equal(core.cleanerExtraPrice(cleared, 'linens'), '25 €', 'and its typed price shows again');
  assert.deepEqual(core.availabilityUpdate(stored, { offeredExtras: ['windows'] }).includedExtras, [], 'a removed row loses its tick');
  assert.deepEqual(core.availabilityUpdate(undefined, body).includedExtras, [], 'a cleaner who never saved');
});

test('the resident sees "Hinnas sees" in their language only where the tick counts, and never the hidden price', () => {
  const av = core.sanitizeAvailability({ offeredExtras: ['linens', 'windows'], includedExtras: ['linens'], extraPrices: { linens: '25 €', windows: '45 €' } });
  const own = { ownerKind: 'provider-invited' };
  assert.deepEqual(core.cleanerIncludedLabel(own, av, 'linens', 'et'), { text: 'Hinnas sees', included: true });
  assert.deepEqual(core.cleanerIncludedLabel(own, av, 'linens', 'en'), { text: 'Included', included: true });
  assert.deepEqual(core.cleanerIncludedLabel(own, av, 'linens', 'ru'), { text: 'Включено в цену', included: true });
  assert.equal(core.cleanerIncludedLabel({ ownerKind: 'sukoda' }, av, 'linens', 'et'), null, 'a SUKODA home gets the guide price, never the hidden 25 €');
  assert.equal(core.cleanerIncludedLabel(own, av, 'windows', 'et'), null, 'an unticked row keeps her price');
  assert.deepEqual(core.residentExtraPrices(av), { windows: '45 €' });
  assert.deepEqual(core.residentExtraPrices(undefined), {});

  // A ticked add-on is free in her own client's quote, next to a priced clean
  const q = core.orderQuote({ serviceId: 'extra-clean', addonIds: ['linens'], coveredIds: ['linens'], sponsorCentsAvailable: 0, ownerKind: 'provider-invited', today: TODAY, leadDays: 14, lang: 'et' });
  const linens = q.lines.find((l) => l.id === 'linens');
  assert.equal(linens.covered, true);
  assert.equal(linens.cents, 0);
  assert.equal(q.priceCents, q.lines.find((l) => l.id === 'extra-clean').cents);
  assert.equal(core.orderQuote({ serviceId: 'linens', addonIds: [], coveredIds: ['linens'], sponsorCentsAvailable: 0, ownerKind: 'provider-invited', today: TODAY, leadDays: 14, lang: 'et' }).priced, false);
});

test('cleanerIncludedFor holds only in a home the cleaner brought', () => {
  const av = core.sanitizeAvailability({ offeredExtras: ['linens', 'ironing'], includedExtras: ['linens'] });
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'provider-invited' }, av, 'linens'), true);
  assert.equal(core.cleanerIncludedFor({ createdBy: 'invite:abc' }, av, 'linens'), true);
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'sukoda' }, av, 'linens'), false, 'a SUKODA home pays the guide price by card');
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'developer' }, av, 'linens'), false);
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'provider-invited' }, av, 'ironing'), false, 'not ticked');
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'provider-invited' }, null, 'linens'), false);
  assert.equal(core.cleanerIncludedFor({ ownerKind: 'provider-invited' }, av, null), false);
  assert.equal(core.cleanerIncludedFor(null, av, 'linens'), false);
});

test('resolveRequestRecipients includes notifying household members and the submitting family member', () => {
  const order = {
    customer: { email: 'marko@kodu.ee', name: 'Marko' },
    contacts: [
      { email: 'mari@kodu.ee', name: 'Mari', notify: true },
      { email: 'vaikne@kodu.ee', name: 'Vaikne', notify: false },
    ],
  };
  const recs = core.resolveRequestRecipients(order, { submittedBy: { email: 'vaikne@kodu.ee', name: 'Vaikne' } });
  assert.deepEqual(recs.map((r) => r.email), ['marko@kodu.ee', 'mari@kodu.ee', 'vaikne@kodu.ee']);
  // Removed from the home since: the letters carry its address and times
  const gone = core.resolveRequestRecipients({ ...order, contacts: [order.contacts[0]] }, { submittedBy: { email: 'vaikne@kodu.ee', name: 'Vaikne' } });
  assert.deepEqual(gone.map((r) => r.email), ['marko@kodu.ee', 'mari@kodu.ee']);
});

test('primaryTrade, providerInviteCode and toggleInvoicedHome support all trades and self-serve invoicing', () => {
  assert.equal(core.primaryTrade(null), 'cleaning');
  assert.equal(core.primaryTrade({ services: [] }), 'cleaning');
  assert.equal(core.primaryTrade({ services: ['handyman', 'cleaning'] }), 'cleaning');
  assert.equal(core.primaryTrade({ services: ['handyman', 'garden'] }), 'handyman');
  assert.equal(core.primaryTrade({ services: ['garden'] }), 'garden');
  assert.equal(core.primaryTrade({ services: ['unknown'] }), 'cleaning');

  const code = core.providerInviteCode(Buffer.from([0, 1, 2, 3, 4, 5, 6, 7]));
  assert.match(code, /^SK-[A-Z2-9]{8}$/);
  assert.equal(/[01OI]/.test(code), false);
  assert.equal(core.providerInviteCode(Buffer.from([1, 2])), null);

  const step1 = core.toggleInvoicedHome(null, '2026-11', 'home-1');
  assert.equal(step1.invoiced, true);
  assert.deepEqual(step1.invoicedMonths, { '2026-11': ['home-1'] });
  const step2 = core.toggleInvoicedHome(step1.invoicedMonths, '2026-11', 'home-2');
  assert.deepEqual(step2.invoicedMonths['2026-11'], ['home-1', 'home-2']);
  const step3 = core.toggleInvoicedHome(step2.invoicedMonths, '2026-11', 'home-1');
  assert.equal(step3.invoiced, false);
  assert.deepEqual(step3.invoicedMonths, { '2026-11': ['home-2'] });
  const step4 = core.toggleInvoicedHome(step3.invoicedMonths, '2026-11', 'home-2');
  assert.deepEqual(step4.invoicedMonths, {});
  assert.equal(core.toggleInvoicedHome({}, 'bad', 'home-1').error, 'invalid');
  assert.equal(core.toggleInvoicedHome({}, '2026-13', 'home-1').error, 'invalid');
  assert.equal(core.toggleInvoicedHome({}, '2026-11', '').error, 'invalid');
  // The app sends invoiced: true (mobile plan osa 5c): a repeat keeps the mark, where a toggle would take it off
  const once = core.toggleInvoicedHome(null, '2026-11', 'home-1', true);
  const twice = core.toggleInvoicedHome(once.invoicedMonths, '2026-11', 'home-1', true);
  assert.equal(twice.invoiced, true);
  assert.deepEqual(twice.invoicedMonths, { '2026-11': ['home-1'] });
  assert.deepEqual(core.toggleInvoicedHome(twice.invoicedMonths, '2026-11', 'home-1', false).invoicedMonths, {});

  // Childcare & pet care categories + safe public directory card
  assert.equal(core.primaryTrade({ services: ['childcare'] }), 'childcare');
  assert.equal(core.primaryTrade({ services: ['pets'] }), 'pets');
  assert.equal(core.getService('babysitting').category, 'childcare');
  assert.equal(core.getService('dog-walk').category, 'pets');

  assert.equal(core.publicProviderCard({ id: 'p1', name: 'Liisa', services: ['childcare'], availability: { openForNewClients: false } }), null);
  const card = core.publicProviderCard({
    id: 'p1',
    name: 'Liisa Tamm',
    businessName: 'Hoid OÜ',
    email: 'secret@hoid.ee',
    phone: '+372555',
    sessionTokenHash: 'hash',
    city: 'Tallinn',
    services: ['childcare', 'pets'],
    availability: { openForNewClients: true, districts: ['Kalamaja', 'Tallinn'], bio: 'Rahulik hoidja, 6 a kogemust.', priceNote: '15 €/h' },
  }, { activeHomes: 7, completedVisits: 84 });
  assert.equal(card.name, 'Liisa Tamm');
  assert.deepEqual(card.services, ['childcare', 'pets']);
  assert.equal(card.area, 'Tallinn, Kalamaja');
  assert.equal(card.activeHomes, 7);
  assert.equal(card.completedVisits, 84);
  assert.equal(JSON.stringify(card).includes('secret@hoid.ee'), false);
  assert.equal(JSON.stringify(card).includes('555'), false);
});

test('colleague invite: a free desk gets Pro for 30 days, counted on from a month it already has', () => {
  const now = new Date('2026-11-23T10:00:00Z');
  const first = core.referralReward({ plan: 'free' }, now);
  assert.deepEqual(first, { kind: 'grant', planGrant: { plan: 'pro', until: '2026-12-23' } });
  const desk = { plan: 'free', planGrant: first.planGrant };
  assert.equal(core.effectivePlan(desk, now), 'pro');
  assert.equal(core.effectivePlan(desk, new Date('2026-12-23T20:00:00Z')), 'pro');
  assert.equal(core.effectivePlan(desk, new Date('2026-12-24T08:00:00Z')), 'free');
  assert.equal(core.referralReward(desk, now).planGrant.until, '2027-01-22');
  assert.equal(core.grantUntil({ planGrant: { plan: 'nope', until: '2030-01-01' } }, now), null);
});

test('colleague invite: a paying desk gets one Pro month as Stripe credit, never a lower plan', () => {
  const now = new Date('2026-11-23T10:00:00Z');
  const paying = { plan: 'pro', planStatus: 'active', stripeCustomerId: 'cus_1', planGrant: { plan: 'pro', until: '2026-12-30' } };
  assert.deepEqual(core.referralReward(paying, now), { kind: 'credit', cents: core.PROVIDER_PLANS.pro.price * 100 });
  assert.equal(core.effectivePlan(paying, now), 'pro');
  assert.equal(core.referralReward({ plan: 'pro', planStatus: 'canceled', stripeCustomerId: 'cus_1' }, now).kind, 'grant');
});

test('colleague invite: nobody invites themselves or from a closed desk', () => {
  assert.equal(core.referralInviter({ id: 'a', email: 'Kristi@x.ee' }, 'kristi@x.ee'), null);
  assert.equal(core.referralInviter({ id: 'a', email: 'kristi@x.ee', status: 'disabled' }, 'mari@x.ee'), null);
  assert.equal(core.referralInviter({ id: 'a', email: 'kristi@x.ee' }, 'mari@x.ee'), 'a');
  assert.equal(core.referralInviter(null, 'mari@x.ee'), null);
});

test('flowers are settled with the cleaner: the turned amount is her price line, never a card charge', () => {
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'visit', unpriced: false, cardRequired: true, residentCents: 3500, serviceId: 'flowers' }), false);
  assert.equal(core.flowerPrice(35), '35 €');
  assert.equal(core.flowerPrice(40), '40 €');
  assert.equal(core.flowerPrice('35'), '35 €');
  assert.equal(core.flowerPrice(0), null);
  assert.equal(core.flowerPrice(4), null);
  assert.equal(core.flowerPrice(501), null);
  assert.equal(core.flowerPrice(35.5), null);
  assert.equal(core.flowerPrice(undefined), null);
  assert.equal(core.parseEuroCents(core.flowerPrice(35)), 3500);
});

test('the cleaner is reminded to buy the bouquet two days ahead, not three', () => {
  assert.equal(core.FLOWER_REMINDER_DAYS, 2);
  assert.equal(core.flowerReminderDue('2026-11-26', '2026-11-23'), false);
  assert.equal(core.flowerReminderDue('2026-11-25', '2026-11-23'), true);
  assert.equal(core.flowerReminderDue('2026-11-24', '2026-11-23'), true);
  assert.equal(core.flowerReminderDue('2026-11-23', '2026-11-23'), true);
  assert.equal(core.flowerReminderDue('2026-11-22', '2026-11-23'), false);
  assert.equal(core.flowerReminderDue('', '2026-11-23'), false);
});

test('a cleaner can name her own services with a price; anything malformed is dropped', () => {
  const av = core.sanitizeAvailability({ ownServices: [
    { id: 'own-ab12cd', name: '  Triikimine ', price: '15 €' },
    { id: 'own-ab12cd', name: 'Duplikaat', price: '1 €' },
    { id: 'windows', name: 'Not own', price: '' },
    { id: 'own-zz99zz', name: '', price: '5 €' },
    { id: 'own-xy34xy', name: 'Rõdu pesu' },
  ] });
  assert.deepEqual(av.ownServices, [
    { id: 'own-ab12cd', name: 'Triikimine', price: '15 €' },
    { id: 'own-xy34xy', name: 'Rõdu pesu', price: '' },
  ]);
  assert.deepEqual(core.sanitizeAvailability({}).ownServices, []);
});

test('an included service says nothing about its price in any language; elsewhere the price sentence stays', () => {
  const ironing = core.getService('ironing');
  assert.equal(core.serviceDescription(ironing, 'et', false), 'Koristuse ajal või eraldi ajal. Hind tunni järgi.');
  assert.equal(core.serviceDescription(ironing, 'et', true), 'Koristuse ajal või eraldi ajal.');
  assert.equal(core.serviceDescription(ironing, 'en', true), 'During a clean or at a separate time.');
  assert.equal(core.serviceDescription(ironing, 'ru', true), 'Во время уборки или отдельно.');
  assert.equal(core.serviceDescription(core.getService('laundry'), 'ru', false), 'Стирка, сушка и складывание. Цена за час.');
  assert.equal(core.serviceDescription(core.getService('rugs'), 'en', false), 'Rug cleaning. The price depends on size and material.');
  assert.equal(core.serviceDescription(core.getService('rugs'), 'et', true), 'Vaiba puhastus.');
  // A service without a price sentence reads the same either way; an unknown language falls back to Estonian
  const linens = core.getService('linens');
  assert.equal(core.serviceDescription(linens, 'et', true), core.serviceDescription(linens, 'et', false));
  assert.equal(core.serviceDescription(ironing, 'fi', false), 'Koristuse ajal või eraldi ajal. Hind tunni järgi.');
  // No description carries a price sentence of its own any more, and every price sentence is in three languages
  for (const svc of core.SERVICE_CATALOGUE) {
    for (const lang of core.LANGS) assert.doesNotMatch(svc.description[lang], /Hind |Priced|price depends|Цена /, svc.id);
    if (svc.priceSentence) assert.ok(svc.priceSentence.et && svc.priceSentence.en && svc.priceSentence.ru, svc.id);
  }
});

test('the "Hinnas sees" tick on her own service is kept only as true, and the price stays stored', () => {
  const av = core.sanitizeAvailability({ ownServices: [
    { id: 'own-ab12cd', name: 'Triikimine', price: '15 €', included: true },
    { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €', included: 'yes' },
    { id: 'own-qq11qq', name: 'Lillede kastmine', included: false },
  ] });
  assert.deepEqual(av.ownServices, [
    { id: 'own-ab12cd', name: 'Triikimine', price: '15 €', included: true },
    { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' },
    { id: 'own-qq11qq', name: 'Lillede kastmine', price: '' },
  ]);
  // The desk's save sends the rows it loaded, so a second save keeps the tick; removing it brings the price back
  assert.deepEqual(core.availabilityUpdate(av, { ownServices: av.ownServices }).ownServices[0], { id: 'own-ab12cd', name: 'Triikimine', price: '15 €', included: true });
  assert.deepEqual(core.availabilityUpdate(av, { ownServices: [{ ...av.ownServices[0], included: false }] }).ownServices, [{ id: 'own-ab12cd', name: 'Triikimine', price: '15 €' }]);
});

test('her prices reach only a home she brought; a ticked own service never sends its hidden price', () => {
  const av = core.sanitizeAvailability({
    priceNote: '1–2 tuba 45 €', offeredExtras: ['linens', 'windows', 'ironing'], includedExtras: ['linens'],
    extraPrices: { linens: '25 €', windows: '45 €', ironing: '30 €/h' },
    ownServices: [{ id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true }, { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' }, { id: 'own-qq11qq', name: 'Lillede kastmine' }],
  });
  const own = { ownerKind: 'provider-invited' };
  assert.deepEqual(core.residentProviderPrices(own, av, 'et'), {
    priceNote: '1–2 tuba 45 €',
    extraPrices: { windows: '45 €', ironing: '30 €/h' },
    ownServices: [
      { id: 'own-ab12cd', name: 'Triikimine kodus', price: '', priceLabel: { text: 'Hinnas sees', included: true } },
      { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' },
      { id: 'own-qq11qq', name: 'Lillede kastmine', price: '' },
    ],
  });
  assert.equal(core.residentProviderPrices(own, av, 'en').ownServices[0].priceLabel.text, 'Included');
  assert.equal(core.residentProviderPrices(own, av, 'ru').ownServices[0].priceLabel.text, 'Включено в цену');
  assert.doesNotMatch(JSON.stringify(core.residentProviderPrices(own, av, 'et')), /15 €|25 €/, 'a hidden price never leaves the desk');
  // A home that came through SUKODA or a developer pays the SUKODA price by card: none of her prices go there
  for (const order of [{ ownerKind: 'sukoda' }, { ownerKind: 'developer' }, { brand: { name: 'Arco' }, billing: 'provider', source: 'manual' }, {}]) {
    const out = core.residentProviderPrices(order, av, 'et');
    assert.deepEqual(out, { priceNote: '', extraPrices: {}, ownServices: [] }, 'the services she named cannot be ordered there, so they are not listed');
    assert.doesNotMatch(JSON.stringify(out), /€/);
  }
  // A provider document from before these fields
  assert.deepEqual(core.residentProviderPrices(own, null, 'et'), { priceNote: '', extraPrices: {}, ownServices: [] });
  assert.deepEqual(core.residentProviderPrices(own, { extraPrices: { windows: '45 €' } }, 'et'), { priceNote: '', extraPrices: { windows: '45 €' }, ownServices: [] });
});

test('her typed price for a catalogue row counts only in a home she brought; elsewhere the guide price stands', () => {
  const av = core.sanitizeAvailability({ offeredExtras: ['linens', 'ironing'], includedExtras: ['linens'], extraPrices: { linens: '25 €', ironing: '30 €/h' } });
  assert.equal(core.cleanerPriceFor({ ownerKind: 'provider-invited' }, av, 'ironing'), '30 €/h');
  assert.equal(core.cleanerPriceFor({ createdBy: 'provider:p1' }, av, 'ironing'), '30 €/h');
  assert.equal(core.cleanerPriceFor({ ownerKind: 'sukoda' }, av, 'ironing'), '', 'the card charges the guide price there');
  assert.equal(core.cleanerPriceFor({ ownerKind: 'developer' }, av, 'ironing'), '');
  assert.equal(core.cleanerPriceFor({ ownerKind: 'provider-invited' }, av, 'linens'), '', 'a ticked row shows no price');
  assert.equal(core.cleanerPriceFor({ ownerKind: 'provider-invited' }, av, 'windows'), '');
  assert.equal(core.cleanerPriceFor({ ownerKind: 'provider-invited' }, null, 'ironing'), '');
  assert.equal(core.cleanerPriceFor(null, av, 'ironing'), '');
  // Flowers are hers everywhere: she buys them and the resident settles with her, never by card
  const fl = core.sanitizeAvailability({ offeredExtras: ['flowers', 'ironing'], extraPrices: { flowers: '40 €', ironing: '30 €/h' } });
  assert.equal(core.cleanerPriceFor({ ownerKind: 'sukoda' }, fl, 'flowers'), '40 €');
  assert.equal(core.chargeBeforeDispatch({ ownClient: false, kind: 'visit', unpriced: false, cardRequired: true, residentCents: 4000, serviceId: 'flowers' }), false, 'which is why her flower price stands');
  assert.deepEqual(core.residentProviderPrices({ ownerKind: 'sukoda' }, fl, 'et').extraPrices, { flowers: '40 €' });
});

test('beside a catalogue row a SUKODA home reads the guide price in its language, her own client reads her price', () => {
  const av = core.sanitizeAvailability({ offeredExtras: ['linens', 'ironing', 'windows'], includedExtras: ['linens'], extraPrices: { linens: '25 €', ironing: '30 €/h' } });
  const ironing = core.getService('ironing');
  for (const order of [{ ownerKind: 'sukoda' }, { ownerKind: 'developer' }, { ownerKind: 'sukoda', inviteCardId: 'card1' }]) {
    assert.equal(core.residentPriceHint(order, av, ironing, 'et', true), '25 €/h');
    assert.equal(core.residentPriceHint(order, av, ironing, 'ru', true), '25 €/ч');
    assert.equal(core.residentPriceHint(order, av, ironing, 'en', true), '25 €/h');
  }
  const own = { ownerKind: 'provider-invited' };
  assert.equal(core.residentPriceHint(own, av, ironing, 'et', false), '30 €/h');
  assert.equal(core.residentPriceHint(own, av, core.getService('windows'), 'et', false), null, 'no price of hers and no guide price for her own client');
  assert.equal(core.residentPriceHint(own, av, core.getService('linens'), 'et', false), null, 'a ticked row');
  // A home that is not hers and is shown no guide prices reads nothing, never her price
  assert.equal(core.residentPriceHint({ ownerKind: 'developer', billing: 'provider' }, av, ironing, 'et', false), null);
});

test('a wish for her own service carries her price only in a home she brought and only when the row is not ticked', () => {
  const priced = { id: 'own-xy34xy', name: 'Rõdu pesu', price: '20 €' };
  const ticked = { id: 'own-ab12cd', name: 'Triikimine kodus', price: '15 €', included: true };
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'provider-invited' }, priced), '20 €');
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'provider-invited' }, ticked), '');
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'sukoda' }, priced), '');
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'developer' }, priced), '');
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'provider-invited' }, { id: 'own-qq11qq', name: 'Kastmine', price: '' }), '');
  assert.equal(core.ownServiceRequestPrice({ ownerKind: 'provider-invited' }, null), '');
});

test('an offered time must be a real day ahead with a clock time; duration is optional', () => {
  const ok = core.sanitizeProposal({ date: '2026-12-11', time: '14:00', durationMin: 120, force: true }, '2026-11-23');
  assert.deepEqual(ok.proposal, { date: '2026-12-11', time: '14:00', durationMin: 120, price: '', force: true, by: 'provider' });
  assert.equal(core.sanitizeProposal({ date: '2026-12-11', time: '14:00', price: ' 45 € ' }, '2026-11-23').proposal.price, '45 €');
  assert.equal(core.sanitizeProposal({ date: '2026-12-11', time: '14:00' }, '2026-11-23').proposal.durationMin, null);
  assert.equal(core.sanitizeProposal({ date: '2026-12-11', time: '14:00', force: 'yes' }, '2026-11-23').proposal.force, false);
  assert.ok(core.sanitizeProposal({ date: '2026-11-23', time: '14:00' }, '2026-11-23').proposal, 'today is allowed, the handler checks the clock');
  assert.ok(core.sanitizeProposal({ date: '2026-11-22', time: '14:00' }, '2026-11-23').error, 'a day that has passed is refused');
  assert.ok(core.sanitizeProposal({ date: '2026-02-30', time: '14:00' }, '2026-11-23').error, 'not a calendar day');
  assert.ok(core.sanitizeProposal({ date: '2026-12-11', time: '14' }, '2026-11-23').error, 'not a clock time');
  assert.ok(core.sanitizeProposal(null, '2026-11-23').error);
  assert.ok(core.sanitizeProposal({ date: '2026-11-22', time: '14:00' }, '2026-11-23').error.ru, 'the refusal is in three languages');
});

test('an offer waits for the client until its start, then lapses; a closed or legacy wish has none', () => {
  const now = Date.parse('2026-12-01T10:00:00Z');
  const proposal = { date: '2026-12-11', time: '14:00', startAt: '2026-12-11T12:00:00.000Z', by: 'provider' };
  assert.equal(core.proposalState({ status: 'requested', proposal }, now), 'waiting-client');
  assert.equal(core.proposalState({ status: 'requested', proposal }, Date.parse('2026-12-11T12:00:00Z')), 'expired');
  assert.equal(core.proposalState({ status: 'requested', proposal }, Date.parse('2026-12-12T00:00:00Z')), 'expired');
  for (const status of ['confirmed', 'completed', 'declined', 'cancelled', 'answered', 'awaiting_payment']) {
    assert.equal(core.proposalState({ status, proposal }, now), 'none', status);
  }
  assert.equal(core.proposalState({ status: 'requested' }, now), 'none', 'a wish from before the field existed');
  assert.equal(core.proposalState({ status: 'requested', proposal: { date: '2026-12-11', time: '14:00' } }, now), 'none', 'no start instant');
  assert.equal(core.proposalState(null, now), 'none');
});

test('a visit made by accepting an offer keeps a price: paid amount first, then the offer, then the wish', () => {
  assert.equal(core.acceptedPrice({ payment: { status: 'paid' }, price: '35 €', proposal: { price: '40 €' } }, '29 €'), '29 €');
  assert.equal(core.acceptedPrice({ payment: { status: 'pending' }, proposal: { price: '40 €' } }, '29 €'), '40 €');
  assert.equal(core.acceptedPrice({ price: '35 €', proposal: { price: '' } }, ''), '35 €');
  assert.equal(core.acceptedPrice({ proposal: { price: '' } }, ''), null, 'included in the home terms: no invented price');
  assert.equal(core.acceptedPrice(null, ''), null);
});

test('one paid plan per provider: checkout takes over a live subscription and reuses an open payment page', () => {
  const plan = (id, status, kind = 'provider_plan') => ({ id, status, metadata: { kind, plan: 'pro' } });
  assert.equal(core.livePlanSubscription([plan('a', 'canceled'), plan('b', 'active'), plan('c', 'active')]).id, 'b');
  assert.equal(core.livePlanSubscription([plan('a', 'trialing')]).id, 'a');
  assert.equal(core.livePlanSubscription([plan('a', 'past_due')]).id, 'a');
  assert.equal(core.livePlanSubscription([plan('a', 'canceled'), plan('b', 'incomplete'), plan('c', 'active', 'other')]), null);
  assert.equal(core.livePlanSubscription(undefined), null);
  const page = (id, planId, status = 'open', kind = 'provider_plan', terms = 't') => ({ id, status, url: 'https://pay/' + id, metadata: { kind, plan: planId, terms } });
  const open = core.openPlanCheckouts([page('s1', 'team'), page('s2', 'pro'), page('s3', 'pro', 'complete'), page('s4', 'pro', 'open', 'gift'), page('s5', 'pro', 'open', 'provider_plan', 'old')], 'pro', 't');
  assert.equal(open.reuse.id, 's2');
  assert.deepEqual(open.expire.map((s) => s.id), ['s1', 's5'], 'a page opened with other terms is closed, not reused');
  assert.deepEqual(core.openPlanCheckouts([], 'pro'), { reuse: null, expire: [] });
});

test('only the subscription the provider is on can end the plan', () => {
  assert.equal(core.subscriptionEndsPlan({ planSubscriptionId: 'a' }, { id: 'a', status: 'canceled' }), true);
  assert.equal(core.subscriptionEndsPlan({ planSubscriptionId: 'a' }, { id: 'b', status: 'canceled' }), false, 'a duplicate being cancelled leaves the plan');
  assert.equal(core.subscriptionEndsPlan({ planSubscriptionId: null }, { id: 'b', status: 'unpaid' }), true);
  assert.equal(core.subscriptionEndsPlan({ planSubscriptionId: 'a' }, { id: 'a', status: 'active' }), false);
});

test('the resident API takes her prices only through the home-aware helpers', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  const cut = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a > 0 && b > a, `${from} … ${to}`); return src.slice(a, b); };
  const extras = cut("'GET /api/me/extras'", "'POST /api/me/maintenance'");
  assert.match(extras, /\.\.\.core\.residentProviderPrices\(order, avail, lang\)/);
  assert.match(extras, /description: core\.serviceDescription\(s, lang, priceLabel\.included === true\)/);
  assert.match(extras, /priceHint: core\.residentPriceHint\(order, avail, s, lang, showPrices\)/);
  assert.doesNotMatch(extras, /cleanerExtraPrice|residentExtraPrices|avail\.priceNote|avail\.ownServices/);
  const label = cut('function priceLabelFor', 'function effectiveCategory');
  assert.match(label, /core\.cleanerPriceFor\(order, availability, svc\.id\)/);
  assert.doesNotMatch(label, /cleanerExtraPrice/);
  // A wish for her own service carries her price only through the helper that knows whose home it is
  const wish = cut("'POST /api/me/requests'", "'POST /api/me/requests/reschedule'");
  assert.match(wish, /core\.ownServiceRequestPrice\(order, ownService\)/);
  assert.doesNotMatch(wish, /ownService\.price/);
});

test('a visit she places carries her typed price only in her own client\'s home; a SUKODA home says what the card took', () => {
  const own = { ownerKind: 'provider-invited' };
  const suk = { ownerKind: 'sukoda' };
  const paid = { serviceId: 'windows', payment: { status: 'paid', residentCents: 4500 } };
  // Her own client: what she typed, or nothing
  assert.equal(core.placedPrice(own, { serviceId: 'windows' }, ' 47 € ', ''), '47 €');
  assert.equal(core.placedPrice(own, { serviceId: 'windows' }, '', ''), null);
  assert.equal(core.placedPrice({ createdBy: 'provider:p1' }, { serviceId: 'other' }, '20 €', ''), '20 €', 'a home from before ownerKind');
  // A home that came through SUKODA or a developer: never her typed price
  assert.equal(core.placedPrice(suk, { serviceId: 'windows' }, '47 €', ''), null);
  assert.equal(core.placedPrice({ ownerKind: 'developer' }, { serviceId: 'windows' }, '47 €', ''), null);
  assert.equal(core.placedPrice({}, null, '47 €', ''), null);
  // A wish the card paid for says the paid amount, whatever a stale desk page sent
  assert.equal(core.placedPrice(suk, paid, '47 €', '45 €'), '45 €');
  assert.equal(core.placedPrice(suk, paid, '', '45 €'), '45 €');
  assert.equal(core.placedPrice(suk, { ...paid, payment: { status: 'pending', residentCents: 4500 } }, '47 €', '45 €'), null, 'an unpaid checkout is not a price');
  // Flowers are hers in every home: she buys and bills them, the card never takes them
  assert.equal(core.placedPrice(suk, { serviceId: 'flowers' }, '40 €', ''), '40 €');
  // A partner of another trade keeps what they type, as before; the rule is about the cleaner's price list
  assert.equal(core.placedPrice(suk, { serviceId: 'small-repairs' }, '135 €', '', 'handyman'), '135 €');
  assert.equal(core.placedPrice(suk, paid, '135 €', '45 €', 'garden'), '135 €');
  assert.equal(core.placedPrice(suk, { serviceId: 'windows' }, '47 €', '', 'cleaning'), null);
  // The standing schedule asks the same question with no wish
  assert.equal(core.placedPrice(suk, null, '65 €', ''), null);
  assert.equal(core.placedPrice(own, null, '65 €', ''), '65 €');
});

test('the desk handlers store a price only through placedPrice', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  const cut = (from, to) => { const a = src.indexOf(from); const b = src.indexOf(to, a); assert.ok(a > 0 && b > a, `${from} … ${to}`); return src.slice(a, b); };
  const visit = cut("'POST /api/haldus/visits'", "'POST /api/haldus/visits/");
  assert.match(visit, /const price = core\.placedPrice\(order, \{ serviceId \}, str\(b\.price, 60\), '', acc\.role\);/);
  assert.match(visit, /serviceId, price, included: core\.visitIncluded\(order, provider, \{ serviceId \}, price\),/);
  const confirm = cut("'POST /api/haldus/requests/confirm'", "'POST /api/haldus/requests/propose'");
  assert.match(confirm, /price: core\.placedPrice\(order, claim\.request, str\(b\.price, 60\), claim\.request\.payment\?\.residentCents \? euroLabel\(claim\.request\.payment\.residentCents\) : '', acc\.role\)/);
  const propose = cut("'POST /api/haldus/requests/propose'", "'POST /api/haldus/requests/message'");
  assert.match(propose, /price: core\.placedPrice\(order, request, clean\.proposal\.price, '', acc\.role\) \|\| ''/);
  // The standing schedule is the fourth place a typed price is stored
  const schedule = cut("'POST /api/haldus/schedule'", 'const defaultServiceId');
  assert.match(schedule, /if \(s\.schedule\.price && !core\.placedPrice\(order, null, s\.schedule\.price, '', acc\.role\)\) delete s\.schedule\.price;/);
  for (const part of [visit, confirm, propose]) assert.doesNotMatch(part, /price: str\(b\.price/);
});

// ------------------------------------------------------------
// „Hinnas sees“ in the month summary (docs/plaanid/2026-12-02-hinnas-sees.md, lõik 2)
// ------------------------------------------------------------

test('a visit for a service she ticked is "included": only her own home, only without a price, only her own tick', () => {
  const own = { providerId: 'p1', ownerKind: 'provider-invited' };
  const suk = { providerId: 'p1', ownerKind: 'sukoda' };
  const liis = { id: 'p1', availability: { includedExtras: ['ironing'], ownServices: [{ id: 'own-aaaaaa', name: 'Rõdu pesu', price: '23 €', included: true }, { id: 'own-bbbbbb', name: 'Koer', price: '10 €' }] } };
  assert.equal(core.visitIncluded(own, liis, { serviceId: 'ironing' }, null), true);
  assert.equal(core.visitIncluded(own, liis, { serviceId: 'windows' }, null), false, 'a row without the tick');
  assert.equal(core.visitIncluded(own, liis, { serviceId: 'ironing' }, '31 €/h'), false, 'the price the client saw when ordering wins');
  assert.equal(core.visitIncluded(suk, liis, { serviceId: 'ironing' }, null), false, 'a home that came through SUKODA pays the SUKODA price');
  assert.equal(core.visitIncluded(own, liis, { serviceId: 'other', ownService: { id: 'own-aaaaaa' } }, null), true);
  assert.equal(core.visitIncluded(own, liis, { serviceId: 'other', ownService: { id: 'own-bbbbbb' } }, null), false);
  assert.equal(core.visitIncluded(suk, liis, { serviceId: 'other', ownService: { id: 'own-aaaaaa' } }, null), false);
  // A partner of another trade in her home is not the one who ticked
  assert.equal(core.visitIncluded(own, { id: 'p9', availability: { includedExtras: ['ironing'] } }, { serviceId: 'ironing' }, null), false);
  assert.equal(core.visitIncluded(own, null, { serviceId: 'ironing' }, null), false);
  // Her own service was deleted from the list after the wish was made: nothing says it is in the price
  assert.equal(core.visitIncluded(own, { id: 'p1', availability: {} }, { serviceId: 'other', ownService: { id: 'own-aaaaaa' } }, null), false);
});

test('the month summary says an included visit is included, not a price still to agree', () => {
  const row = (id, over) => ({ id, orderId: 'home-1', customerName: 'Mari', serviceName: 'Triikimine', kind: 'extra', price: null, status: 'completed', scheduledAt: `2026-12-0${id}T08:00:00.000Z`, ...over });
  const { months } = core.invoiceSummary([row(1, { included: true }), row(2, {}), row(3, { price: '45 €', included: true }), { ...row(4, { included: true }), orderId: 'home-2', customerName: 'Jaan' }], { months: ['2026-12'] });
  const [jaan, mari] = months[0].homes;
  assert.deepEqual(mari.lines.map((l) => [l.included, l.cents]), [[true, null], [false, null], [false, 4500]]);
  assert.deepEqual([mari.cents, mari.unpriced, mari.included], [4500, 1, 1]);
  assert.deepEqual([jaan.cents, jaan.unpriced, jaan.included], [0, 0, 1], 'a home with only included visits has nothing left to agree');
  assert.equal(months[0].cents, 4500);
});

test('the handlers mark the visit and hand the mark to the month summary', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  assert.match(src, /\.\.\.\(included && !price \? \{ included: true \} : \{\}\),/, 'createVisit stores the mark only on a visit without a price');
  assert.match(src, /title: request\.ownService\?\.name \|\| '',\n\s+included: core\.visitIncluded\(order, provider, request, price\),/, 'confirming a wish and accepting an offer');
  assert.match(src, /price: b\.price \|\| null,\n\s+included: b\.included === true,/, 'the month rows');
  // The flowers line added to a clean carries the amount the client chose: it is never passed the mark
  assert.match(src, /serviceId: 'flowers', price: request\.flowerPrice, requestId: reqRef\.id,\n\s+\}\);/);
});

// ------------------------------------------------------------
// The schedule's mail
// ------------------------------------------------------------

test('the schedule reply says whether a mail went out', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  const b = src.indexOf("'POST /api/haldus/schedule'");
  const schedule = src.slice(b, src.indexOf("'POST /api/haldus/visits'", b));
  assert.match(schedule, /if \(all\.length\) \{\n\s+await notifyOrder\([^\n]+\n\s+notified = true;/);
  assert.match(schedule, /removed,\n\s+notified,/);
});

test('the resident reply carries no cards of other specialists: the search is not open (PLATVORMIPLAAN §3, decided 2.12.2026)', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  const a = src.indexOf("'GET /api/me/extras'");
  const extras = src.slice(a, src.indexOf("'POST /api/me/", a));
  assert.ok(extras.length > 2000, 'handler not read');
  assert.doesNotMatch(extras, /directory|publicProviderCard/);
});

test('flowers are a wish the housekeeper brings: no shop is ordered from, tied or shown', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../haldus.js'), 'utf8');
  for (const gone of ['standingFlowers', 'flowerSupplierOnly', 'homeFlowers']) assert.equal(core[gone], undefined, gone);
  assert.equal(core.providerLeavePatch({ providerId: 'c1', floristId: 'shop-1', flowers: { auto: true } }, 'shop-1').patch['flowers.auto'], undefined);
  // A provider reaches a home through every category except flowers: floristId on an old home opens nothing
  assert.deepEqual(core.HELD_CATEGORIES.map(([cat]) => cat), Object.keys(core.SERVICE_CATEGORIES).filter((cat) => cat !== 'flowers'));
  assert.match(src, /async function loadProviderOrders\(providerId\) \{\n\s+const cats = core\.HELD_CATEGORIES;/);
  assert.match(src, /for \(const \[cat, def\] of core\.HELD_CATEGORIES\) \{\n\s+if \(order\[def\.orderField\] === provider\.id\) return \{ ref, order, role: cat \};/);

  // The daily job only reminds the housekeeper of a bouquet a resident asked for
  const job = src.slice(src.indexOf('async function sendFlowerOrders()'), src.indexOf('function providerMailLang('));
  assert.ok(job.length > 500 && job.length < 4000, 'job not read');
  assert.match(job, /if \(b\.serviceId !== 'flowers' \|\| b\.flowerReminderSentAt \|\| !b\.orderId\) continue;/);
  assert.match(job, /cleanerFlowersReminderEmail\(\{ provider, items \}\)/);
  assert.match(job, /\(core\.FLOWER_REMINDER_DAYS \+ 1\) \* 86400000/);
  assert.equal((job.match(/sendEmail\(/g) || []).length, 1, 'one mail: the reminder');
  assert.doesNotMatch(job, /florist|flowerOrder|'cancelled'/);
  for (const gone of ['floristOrderEmail', 'partnerFlowersPickupEmail', 'flowersOrderedEmail', 'floristCancelEmail', 'flowerSettings', 'flowerReadyBy', 'flowerLabel',
    'floristIdFor', 'FLOWER_LEAD_DAYS', 'FLOWER_PICKUP', 'ownClients', 'accessClient', 'defaultFloristId', 'flowersOrdered', 'flowers.auto', '/api/haldus/customers/flowers']) {
    assert.ok(!src.includes(gone), gone);
  }
  // The scheduled function keeps its name, so a deploy neither deletes nor creates a job
  assert.match(src, /sendFlowerOrders: sendFlowerOrdersJob,/);

  // The desk asks for no shops
  const me = src.slice(src.indexOf("'GET /api/haldus/me': async"), src.indexOf("'POST /api/haldus/customers': async"));
  assert.ok(me.length > 2000, 'handler not read');
  assert.doesNotMatch(me, /florist|array-contains/);
  // The resident: no shop in the answer, no flowers row among the people, and flowers are nobody's to connect or remove
  const extras = src.slice(src.indexOf("'GET /api/me/extras'"), src.indexOf("'POST /api/me/", src.indexOf("'GET /api/me/extras'")));
  assert.ok(extras.length > 2000, 'handler not read');
  assert.doesNotMatch(extras, /florist/);
  assert.match(extras, /const partners = Object\.entries\(partnerDocs\)\.filter\(\(\[cat, p\]\) => p && cat !== 'flowers'\)\.map\(/);
  assert.match(extras, /if \(s\.id === 'flowers' && routes\.flowers\) return true;/);
  for (const key of ['connect', 'disconnect']) {
    const at = src.indexOf(`'POST /api/me/providers/${key}': async`);
    assert.ok(at > 0, key);
    assert.match(src.slice(at, at + 900), /if \(!catDef \|\| category === 'warranty' \|\| category === 'building' \|\| category === 'flowers'\) \{\n\s+return res\.status\(400\)\.json\(\{ error: 'Invalid category' \}\);/, key);
  }
  // A shop deleting its account still takes its name off the homes it was tied to, though the tie gives no access
  assert.match(src, /async function deleteDeskAccount\(provider\) \{[\s\S]{0,600}where\('floristId', '==', provider\.id\)[\s\S]{0,300}core\.providerLeavePatch\(order, provider\.id\)/);
  // The reminder goes to the home's housekeeper only, never to a shop that still holds an old line
  assert.match(job, /if \(b\.providerId && b\.providerId !== order\.providerId\) continue;\n\s+const provider = await providerFor\(order\.providerId\);/);
});

// docs/plaanid/2026-12-08-lilled-ilma-poeta.md lõik 2: a flower shop is no longer a kind of provider
test('a flower shop cannot become a provider: not at signup, by invite, by the resident or from admin', () => {
  // Nobody holds a home through flowers; every other category stays
  assert.deepEqual(Object.keys(core.SERVICE_CATEGORIES).filter((c) => !core.canHoldCategory(c)), ['flowers']);
  assert.equal(core.canHoldCategory('unknown'), false);
  // primaryTrade skips flowers
  assert.equal(core.primaryTrade({ services: ['flowers', 'garden'] }), 'garden');
  assert.equal(core.primaryTrade({ services: ['flowers'] }), 'cleaning');
  // The public card lists only what a provider can hold, and a shop has no card
  const open = { availability: { openForNewClients: true } };
  assert.equal(core.publicProviderCard({ id: 'f', name: 'Lill', services: ['flowers'], ...open }), null);
  assert.deepEqual(core.publicProviderCard({ id: 'g', name: 'Aed', services: ['flowers', 'garden'], ...open }).services, ['garden']);

  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const handler = (key, len = 2500) => { const at = src.indexOf(`'${key}': async`); assert.ok(at > 0, key); return src.slice(at, at + len); };
  // Signup, profile and admin keep only services a provider can hold
  const openDesk = src.slice(src.indexOf('async function openDesk('), src.indexOf('async function openDesk(') + 2500);
  assert.match(openDesk, /\.filter\(\(s\) => core\.canHoldCategory\(s\)\)/);
  assert.match(handler('POST /api/haldus/profile', 4000), /b\.services\.filter\(\(s\) => core\.canHoldCategory\(s\) && s !== 'warranty' && s !== 'building'\)/);
  assert.match(handler('POST /api/admin/providers'), /b\.services\.filter\(\(s\) => core\.canHoldCategory\(s\) \|\| s === 'other'\)/);
  assert.match(handler('POST /api/admin/providers/update'), /b\.services\.filter\(\(s\) => core\.canHoldCategory\(s\) \|\| s === 'other'\)/);
  // An invite's role is one a provider can hold, else cleaning, so a flowers role makes nobody a shop
  assert.match(handler('POST /api/haldus/invite-partner'), /const role = core\.canHoldCategory\(b\.role\) && b\.role !== 'warranty' && b\.role !== 'building' \? b\.role : 'cleaning';/);
  // The operator sets only the housekeeper, as a support step; no other trade and no terms are set by hand per home
  assert.match(handler('POST /api/admin/assign-provider'), /const role = 'cleaning';\n\s+const field = 'providerId';\n\s+const nameField = 'providerName';/);
  assert.equal(src.includes("'POST /api/admin/home-terms'"), false);
  assert.equal(fs.readFileSync(path.join(__dirname, '../../firebase.json'), 'utf8').includes('/api/admin/home-terms'), false);
  // An invite with the flowers role ties nothing
  const claim = src.slice(src.indexOf('async function claimPartnerInvites('), src.indexOf('async function claimPartnerInvites(') + 2000);
  assert.match(claim, /if \(inv\.role === 'flowers'\) \{\n\s+await invDoc\.ref\.update\(\{ claimedAt: FieldValue\.serverTimestamp\(\) \}\);\n\s+continue;/);
  // The admin count reads no shop tie
  assert.doesNotMatch(handler('GET /api/admin/providers'), /floristId/);

  // The pages offer no flower shop: desk signup and profile, admin assignment and new partner
  const desk = fs.readFileSync(path.join(__dirname, '../../haldus.html'), 'utf8');
  assert.doesNotMatch(src, /flowerShopOnly|Lillepoe kontoga/, 'there are no old shop accounts to guard against');
  assert.doesNotMatch(desk, /svcSignFlowers|roleFlowers|\{ id: 'flowers', key:/);
  // The profile form holds only what its chips show, so a saved flowers service cannot keep the last chip switched off
  assert.ok(desk.includes("services: (() => { const s = (d.provider.services || []).filter((id) => this.editableServices.some((e) => e.id === id)); return s.length ? s : ['cleaning']; })(),"));
  const admin = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
  assert.doesNotMatch(admin, /Lillepood|floristId|<option value="flowers">/);
  // The home card sets only the housekeeper; the per-category partners and the terms form are gone
  assert.doesNotMatch(admin, /partnerCategories|termsCategories|termsForm|saveTerms|home-terms/);
  assert.ok(admin.includes('body: JSON.stringify({ orderId: order.id, providerId: providerId || null, notify })'));
  // The terms no longer name a florist or relay orders to a third party, and their cross-reference follows the renumbering
  const terms = fs.readFileSync(path.join(__dirname, '../../tingimused.html'), 'utf8');
  assert.doesNotMatch(terms, /florist|Soovide ja tellimuste edastamine|lillede kohaletoomist|flower delivery/i);
  const heads = [...terms.matchAll(/x-text="lang === 'et' \? '(\d+)\. /g)].map((m) => Number(m[1]));
  assert.deepEqual(heads, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.ok(terms.includes('Erand on punktis 6 kirjeldatud') && terms.includes('described in section 6,') && /'6\. Kui SUKODA müüb ise/.test(terms));
});

test('a housekeeper change hands the schedule to the new one without the old price and moves only her own and unassigned visits', () => {
  const order = { providerId: 'old', schedule: { active: true, providerId: 'old', price: '40 €' } };
  const { patch, movesVisit } = core.housekeeperChange(order, 'new');
  assert.deepEqual(patch, { 'schedule.providerId': 'new', 'schedule.price': null });
  assert.equal(movesVisit({ providerId: 'old' }), true);
  assert.equal(movesVisit({ providerId: null }), true);
  assert.equal(movesVisit({ providerId: 'gardener' }), false);
  // A schedule saved without an owner falls to the housekeeper, so it is hers too; with nobody new it stops
  assert.deepEqual(core.housekeeperChange({ providerId: 'old', schedule: { active: true } }, null).patch, { 'schedule.active': false });
  assert.equal(core.housekeeperChange({ providerId: 'old', schedule: { active: true } }, 'new').patch['schedule.providerId'], 'new');
  // Another trade's schedule, the same housekeeper again, or a home that had none: the schedule stays
  assert.deepEqual(core.housekeeperChange({ providerId: 'old', schedule: { active: true, providerId: 'gardener' } }, 'new').patch, {});
  assert.deepEqual(core.housekeeperChange(order, 'old').patch, {});
  assert.deepEqual(core.housekeeperChange({ providerId: null, schedule: { active: true } }, 'new').patch, {});
});

test('the admin housekeeper change uses housekeeperChange for the schedule and the visits it moves', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'haldus.js'), 'utf8');
  const handler = src.slice(src.indexOf("'POST /api/admin/assign-provider'"), src.indexOf("'POST /api/admin/assign-provider'") + 3000);
  assert.match(handler, /core\.housekeeperChange\(orderDoc\.data\(\), provider \? provider\.id : null\)/);
  assert.match(handler, /\.\.\.change\.patch/);
  assert.match(handler, /\.filter\(change\.movesVisit\)/);
});

test('the operator sees the payment state from Stripe and the free month date', () => {
  const now = new Date('2026-12-08T10:00:00Z');
  assert.deepEqual(core.adminPlanState({ plan: 'pro', planStatus: 'active' }, now), { plan: 'pro', state: 'paying', until: null });
  assert.deepEqual(core.adminPlanState({ plan: 'pro', planStatus: 'trialing' }, now), { plan: 'pro', state: 'trial', until: null });
  assert.deepEqual(core.adminPlanState({ plan: 'pro', planStatus: 'past_due' }, now), { plan: 'pro', state: 'late', until: null });
  assert.deepEqual(core.adminPlanState({ plan: 'pro', planStatus: 'canceled' }, now), { plan: 'free', state: 'free', until: null });
  assert.deepEqual(core.adminPlanState({ planGrant: { plan: 'pro', until: '2027-01-05' } }, now), { plan: 'pro', state: 'grant', until: '2027-01-05' });
  assert.deepEqual(core.adminPlanState({ planGrant: { plan: 'pro', until: '2026-12-01' } }, now), { plan: 'free', state: 'free', until: null });
  assert.deepEqual(core.adminPlanState({}, now), { plan: 'free', state: 'free', until: null });
});

test('a home row is found by address, name, e-mail and code and counts every provider tied to it', () => {
  const row = core.adminHomeRow('ord123', {
    status: 'paid',
    customer: { name: 'Anna Tamm', email: 'Anna@Example.test', address: 'Pärnu mnt 12, Tallinn' },
    contactEmails: ['mart@example.test'],
    providerId: 'hk1', providerName: 'Kristi Kask', gardenerId: 'g1', handymanId: 'hk1', floristId: 'shop',
    sessionTokenHash: 'secret',
  });
  assert.equal(row.address, 'Pärnu mnt 12, Tallinn');
  assert.equal(row.name, 'Anna Tamm');
  assert.equal(row.housekeeperId, 'hk1');
  assert.equal(row.housekeeperName, 'Kristi Kask');
  assert.deepEqual(row.holderIds, ['hk1', 'g1']);
  for (const q of ['parnu mnt', 'ANNA TAMM', 'anna@example.test', 'mart@example', 'ord123', 'kristi']) {
    assert.ok(row.search.includes(core.adminFold(q)), q);
  }
  assert.ok(!JSON.stringify(row).includes('secret'));
  const counts = core.adminHomeCounts([row, core.adminHomeRow('o2', { gardenerId: 'g1' })]);
  assert.deepEqual(counts, { hk1: 1, g1: 2 });
});

test('the operator desk reads only listed fields, never spreads an order, and ends a home at once without mail', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const block = (key) => { const at = src.indexOf(`'${key}': async`); assert.ok(at > 0, key); const end = src.indexOf("\n    },\n", at); return src.slice(at, end); };
  const list = block('GET /api/admin/providers');
  assert.match(list, /db\.collection\('providers'\)[\s\S]*?\.select\(/);
  assert.match(list, /db\.collection\('orders'\)[\s\S]*?\.select\(/);
  assert.match(list, /core\.adminPlanState\(raw, now\)/);
  assert.doesNotMatch(list, /\.limit\(200\)/);
  // A printed gift card is a paid order with no home, so it never counts as one
  assert.match(list, /\.filter\(\(d\) => d\.data\(\)\.type !== 'gift'\)/);
  const home = block('GET /api/admin/home');
  assert.doesNotMatch(home, /\.\.\.o\b|\.\.\.doc\.data\(\)|homeProfile|stripe|Token/);
  const end = block('POST /api/admin/home/end');
  assert.match(end, /status: 'cancelled', subscriptionStatus: 'cancelled'/);
  assert.match(end, /'schedule\.active': false/);
  assert.doesNotMatch(end, /sendEmail|notifyOrder|getStripe/);
  // A repeat keeps the first reason; open wishes and away periods cannot bring visits back to an ended home
  assert.match(end, /status === 'cancelled'\) return res\.status\(200\)/);
  assert.match(end, /collection\('serviceRequests'\)\.where\('orderId', '==', ref\.id\)/);
  assert.match(end, /awayPeriods: \[\]/);
  const firebase = JSON.parse(fs.readFileSync(path.join(__dirname, '../../firebase.json'), 'utf8'));
  const to = (s) => firebase.hosting.rewrites.find((r) => r.source === s)?.function?.functionId;
  assert.equal(to('/api/admin/home'), 'adminProvidersApi');
  assert.equal(to('/api/admin/home/**'), 'adminProvidersApi');
  const admin = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
  assert.doesNotMatch(admin, /generate-gift-cards|providers\/cards|\/api\/admin\/(orders|bookings|followups|cancel-order|book|log-visit|reschedule|slots)\b/);
  // The page never puts an e-mail or a phone number in a URL, and shows no raw technical error
  assert.match(admin, /\/\^\[A-Za-z0-9_-\]\{12,\}\$\/\.test\(q\)/);
  assert.doesNotMatch(admin, /alert\('Viga: ' \+ e\.message\)/);
});

test('the old SUKODA-sells admin functions and the printed cards are gone, and an invite code still opens a home', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const index = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const haldus = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
  const gone = ['getAdminFollowups', 'markVisitComplete', 'cancelVisit', 'getAdminSlots', 'rescheduleVisit', 'adminBookVisit', 'adminLogVisit', 'adminCancelBooking', 'updateOrderFlag', 'getAdminOrders', 'getAdminBookings', 'getOrderBookings', 'generatePhysicalGiftCards', 'cancelOrder'];
  for (const name of gone) assert.doesNotMatch(index, new RegExp(`exports\\.${name}\\b`), name);
  const firebase = JSON.parse(fs.readFileSync(path.join(__dirname, '../../firebase.json'), 'utf8'));
  const ids = firebase.hosting.rewrites.map((r) => r.function?.functionId).filter(Boolean);
  for (const name of gone) assert.ok(!ids.includes(name), name);
  // Every rewrite still points at a function that exists
  const exported = new Set([...index.matchAll(/^exports\.([A-Za-z]+)\s*=/gm)].map((m) => m[1]));
  for (const id of ids) assert.ok(exported.has(id), `rewrite to missing function ${id}`);
  // A printed card code no longer redeems; the provider's own invite code is the only code /lunasta knows
  assert.doesNotMatch(haldus, /physicalCard|findCardByCode|providers\/cards|v\.found|reusable/);
  assert.match(haldus, /async function validateCard\(code\) \{\n {4}const provider = await findProviderByInviteCode\(code\);/);
  const lunasta = fs.readFileSync(path.join(__dirname, '../../lunasta.html'), 'utf8');
  assert.doesNotMatch(lunasta, /'unassigned'|'legacy'|legacyTitle|unassignedTitle|usedTitle/);
  const desk = fs.readFileSync(path.join(__dirname, '../../haldus.html'), 'utf8');
  assert.doesNotMatch(desk, /inviteCards|inviteSummary|noInvites/);
  // The provider's mail about a new home uses the desk's words: the invite link, and the client under her homes
  assert.doesNotMatch(haldus, /kutsekaar/i);
  assert.match(haldus, /Uus kodu kutselingiga/);
  assert.ok(desk.includes('tema kodu ilmub sinu kodude nimekirja') && haldus.includes('on nüüd sinu kodude nimekirjas'));
});

test('the limiter key is counted from the end of X-Forwarded-For, where a visitor cannot write', () => {
  assert.equal(core.clientAddress('203.0.113.7', 1), '203.0.113.7');
  // Whatever the visitor sent stays in front; the address the front end appended is at the end
  assert.equal(core.clientAddress('1.1.1.1, 2.2.2.2, 203.0.113.7', 1), '203.0.113.7');
  assert.equal(core.clientAddress('1.1.1.1,203.0.113.7,  35.191.0.9 ', 2), '203.0.113.7');
  assert.equal(core.clientAddress(' 203.0.113.7 , ', 1), '203.0.113.7');
  for (const [header, hops] of [['', 1], [undefined, 1], ['203.0.113.7', 2], ['203.0.113.7', 0], ['203.0.113.7', 1.5]]) {
    assert.equal(core.clientAddress(header, hops), 'unknown', `${header} ${hops}`);
  }
  // The limiter goes through it once the count is measured (plan question 2); until then the key is the whole header
  const fs = require('node:fs');
  const path = require('node:path');
  const config = fs.readFileSync(path.join(__dirname, '../lib/config.js'), 'utf8');
  assert.match(config, /const ip = FORWARDED_HOPS \? core\.clientAddress\(forwardedFor, FORWARDED_HOPS\) : \(forwardedFor \|\| req\.ip \|\| 'unknown'\);/);
  assert.doesNotMatch(config, /console\.log\([^)]*forwardedFor/, 'the measurement logs the count, never the addresses');
});

test('the household page mails nothing: it shares a desk link built from its own address (Marko 9.12.2026)', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const page = fs.readFileSync(path.join(__dirname, '../../koduomanikule.html'), 'utf8');
  assert.doesNotMatch(page, /fetch\(|type="email"/);
  assert.match(page, /location\.origin \+ '\/haldus\?alusta&role=cleaning&lang=' \+ this\.lang \+ '&utm_source=koduomanikule'/);
  assert.match(page, /navigator\.share\(\{ text: this\.t\('shareText'\), url: this\.shareUrl \}\)/);
  assert.match(page, /readonly :value="shareUrl"/, 'the link stays on screen');
  // The text in the markup, seen before the script runs, says the same as the dictionary
  assert.doesNotMatch(page, /e-post/i);
});

test('„Logi välja“ ends this device\'s session on the server; a 401 only clears the browser', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const desk = fs.readFileSync(path.join(__dirname, '../../haldus.html'), 'utf8');
  assert.deepEqual(desk.match(/@click="logout\([^)]*\)"/g), ['@click="logout(true)"']);
  assert.match(desk, /logout\(endSession = false\) \{\s*if \(endSession && this\.token\) fetch\('\/api\/haldus\/logout', \{ method: 'POST', keepalive: true,/);
  // Every other caller is a 401 answer: nothing is left on the server to end
  assert.equal((desk.match(/this\.logout\(true\)/g) || []).length, 0);
  assert.ok((desk.match(/this\.logout\(\)/g) || []).length >= 9);
});

// ------------------------------------------------------------
// Local fit outside Estonia (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 5)
// ------------------------------------------------------------

// The cases are a fixture, so the store app's copy (mobile/lib/address.dart, mobile/test/address_test.dart) answers the same
const SHORT_ADDRESS = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'fixtures/short-address.json'), 'utf8')).cases;

test('a short address keeps the house number that Spain and Brazil write after a comma or before a neighbourhood; an Estonian one reads as before', () => {
  assert.ok(SHORT_ADDRESS.length >= 20);
  for (const c of SHORT_ADDRESS) assert.equal(core.shortAddress(c.address), c.want, c.why || String(c.address));
});

test('the Nordic upkeep and the new-build warranty are offered in Estonia only; an Estonian home keeps every item', () => {
  const nordic = ['warranty-inspection', 'floor-heating', 'sealant-check', 'heat-pump', 'gutters', 'chimney'];
  assert.deepEqual(core.maintenanceCatalogueFor('EE'), core.MAINTENANCE_CATALOGUE, 'Estonia sees what it saw before');
  assert.deepEqual(core.maintenanceCatalogueFor(core.homeCountry({})), core.MAINTENANCE_CATALOGUE, 'a home from before is Estonian');
  for (const country of ['ES', 'BR', '']) {
    const ids = core.maintenanceCatalogueFor(country).map((m) => m.id);
    assert.deepEqual(ids, core.MAINTENANCE_CATALOGUE.map((m) => m.id).filter((id) => !nordic.includes(id)), country || 'no country');
  }
  assert.ok(core.maintenanceCatalogueFor('ES').some((m) => m.id === 'smoke-detector'), 'the rest stays');
});

test('a branded sender keeps its name only on the mail domain of lib/site.js', async () => {
  const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
  const site = require('../lib/site');
  const src = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const from = src.indexOf('async function sendEmail('); const to = src.indexOf('\n}\n', from);
  const send = async (fromHeader) => {
    const sent = [];
    const sandbox = { haldusCore: core, EMAIL_FROM: `SUKODA <${site.MAIL_FROM_ADDRESS}>`, MAIL_FROM_ADDRESS: site.MAIL_FROM_ADDRESS, console: { log() {}, error() {} }, setTimeout: (fn) => fn(),
      getResend: () => ({ emails: { send: async (m) => { sent.push(m.from); return { data: { id: 'm1' }, error: null }; } } }) };
    vm.createContext(sandbox);
    vm.runInContext(`${src.slice(from, to + 2)}\nthis.sendEmail = sendEmail;`, sandbox);
    await sandbox.sendEmail({ to: 'kati@example.com', subject: 'x', html: '<p>x</p>', from: fromHeader });
    return sent[0];
  };
  const brand = `Arco Vara garantiimeeskond <${site.MAIL_FROM_ADDRESS}>`;
  assert.equal(await send(brand), brand);
  assert.equal(await send('Arco Vara <info@arcovara.ee>'), `SUKODA <${site.MAIL_FROM_ADDRESS}>`);
  assert.equal(await send(undefined), `SUKODA <${site.MAIL_FROM_ADDRESS}>`);
});

test('a statement line carries the names of a catalogue service in every language, and none for a name she wrote', () => {
  const names = { et: 'Aknad ja rõdu', en: 'Windows and balcony' };
  const { months } = core.invoiceSummary([
    { id: 'a', orderId: 'h', customerName: 'Mari', serviceName: 'Aknad ja rõdu', serviceNames: names, kind: 'extra', status: 'completed', scheduledAt: '2026-10-14T07:00:00.000Z' },
    { id: 'b', orderId: 'h', customerName: 'Mari', serviceName: 'Kardinad', kind: 'extra', status: 'completed', scheduledAt: '2026-10-15T07:00:00.000Z' },
  ], { months: ['2026-10'] });
  assert.deepEqual(months[0].homes[0].lines.map((l) => l.names), [names, null]);
});

test('a sign-in code: a minute between two, ten after five in an hour, and the hour starts over', () => {
  const T0 = Date.parse('2026-12-10T10:00:00Z');
  const stamp = (ms) => ({ toMillis: () => ms });
  let row = {}; let sent = 0;
  const ask = (s) => {
    const turn = core.loginCodeSend(row, new Date(T0 + s * 1000));
    if (turn.send) { sent += 1; row = { lastSent: stamp(T0 + s * 1000), inHour: turn.inHour, hourFrom: stamp(turn.hourFrom.getTime()) }; }
    return turn.send;
  };
  assert.deepEqual([ask(0), ask(30), ask(60), ask(120), ask(180), ask(240)], [true, false, true, true, true, true]);
  assert.equal(sent, 5);
  assert.deepEqual([ask(310), ask(800), ask(841)], [false, false, true], 'the sixth waits ten minutes');
  assert.equal(ask(3661), true);
  assert.equal(row.inHour, 1, 'a new hour');
  // A record from before this rule has only lastSent
  assert.deepEqual([core.loginCodeSend({ lastSent: stamp(T0) }, T0 + 59000).send, core.loginCodeSend({ lastSent: stamp(T0) }, T0 + 61000).send, core.loginCodeSend(undefined, T0).send], [false, true, true]);
});

test('Apple\'s hidden address is told from a real one', () => {
  assert.deepEqual(['X7@PrivateRelay.AppleID.com ', 'x7@private.icloud.com', 'a@privaterelay.appleid.com.ee', 'a@notprivate.icloud.com', 'mari@icloud.com', undefined].map(core.isHiddenEmail), [true, true, false, false, false, false]);
  const desk = { email: 'x7_k2@icloud.com', emailHidden: true };
  assert.deepEqual([core.hidesEmail(desk, 'X7_k2@icloud.com'), core.hidesEmail(desk, 'mari@example.com'), core.hidesEmail({ email: 'mari@icloud.com' }, 'mari@icloud.com'), core.hidesEmail(null, '')], [true, false, false, false]);
});

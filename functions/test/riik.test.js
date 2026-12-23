/** functions/lib/riik.js: what a country changes on the screen. Plan: docs/plaanid/2026-12-23-usa-valmis.md */
const test = require('node:test');
const assert = require('node:assert/strict');
const riik = require('../lib/riik');
const CASES = require('./fixtures/riik.json');

const NB = '\u00A0';

test('every zone of the United States and the United Kingdom names its country', () => {
  const us = ['America/New_York', 'America/Chicago', 'America/Puerto_Rico', 'America/Juneau', 'America/Kentucky/Louisville', 'America/Louisville', 'America/Indiana/Knox', 'America/North_Dakota/Center'];
  for (const z of us) assert.equal(riik.countryOfZone(z), 'US', z);
  for (const z of ['Europe/London', 'Europe/Belfast']) assert.equal(riik.countryOfZone(z), 'GB', z);
  for (const z of ['America/Toronto', 'America/Mexico_City', 'UTC', '', undefined]) assert.equal(riik.countryOfZone(z), '', String(z));
  // A name Intl does not know would never match a browser's zone
  for (const z of Object.keys(riik.ZONE_COUNTRY)) assert.doesNotThrow(() => new Intl.DateTimeFormat('en', { timeZone: z }), z);
});

test('dollars in the US, pounds in the UK, euros everywhere else, an account without a country included', () => {
  for (const [country, want] of CASES.currency) assert.equal(riik.currencyOf(country), want, String(country));
  assert.equal(riik.currencyOf(undefined), 'EUR');
});

test('a euro sum is written exactly as the desk wrote it before', () => {
  // haldus.html euroShort and euroLabel as they stood on 23.12.2026
  const short = (cents) => { const n = (Number(cents) || 0) / 100; return (Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',')).replace(/\B(?=(\d{3})+(?!\d))/g, NB) + ' €'; };
  const label = (cents) => ((Number(cents) || 0) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, NB) + ' €';
  for (let c = 0; c <= 200000; c += 1) {
    if (riik.moneyText(c, 'EUR') !== short(c) || riik.moneyText(c, 'EUR', { cents: true }) !== label(c)) assert.fail(String(c));
  }
  for (const odd of [null, undefined, '', 'x', 123456789]) assert.equal(riik.moneyText(odd), short(odd));
  assert.equal(riik.moneyText(120000), `1${NB}200 €`);
});

test('a sum: the euro as before, a dollar or pound with its sign in front, a comma in thousands and a point before the cents', () => {
  for (const [value, currency, cents, want] of CASES.money) assert.equal(riik.moneyText(value, currency, { cents }), want, `${value} ${currency}`);
});

test('a typed dollar or pound price is read when it is one plain sum, and left out of the month when it is not', () => {
  for (const [text, currency, want] of CASES.typed) assert.equal(riik.foreignCents(text, currency), want, `${currency} ${text}`);
  assert.equal(riik.foreignCents(null, 'USD'), null);
});

test('the US reads a 12-hour clock, everyone else the time as it is stored', () => {
  for (const [time, country, want] of CASES.clock) assert.equal(riik.clockText(time, country), want, `${country} ${time}`);
  assert.equal(riik.clockText(undefined, 'US'), undefined);
});

test('a US week starts on Sunday, and a comma parts a US day that ends in a number from its clock; everyone else keeps the shape they had', () => {
  for (const [day, clock, country, want] of CASES.dayAndClock) assert.equal(riik.dayAndClock(day, clock, country), want, `${country} ${day}`);
  for (const [country, want] of CASES.weekOrder) assert.deepEqual(riik.weekOrder([1, 2, 3, 4, 5, 6, 7], country), want, String(country));
  for (const [weekday, country, want] of CASES.cellsBefore) assert.equal(riik.cellsBefore(weekday, country), want, `${country} ${weekday}`);
});

test('English puts the month first in the US and nowhere else; the other languages keep their locale there too', () => {
  assert.equal(riik.countryLocale('en-GB', 'US'), 'en-US');
  for (const locale of ['et-EE', 'ru-RU', 'es-ES']) assert.equal(riik.countryLocale(locale, 'US'), locale);
  for (const country of ['EE', 'GB', 'ES', '', undefined, null]) assert.equal(riik.countryLocale('en-GB', country), 'en-GB', String(country));
});

test('the letters\' own formatTime (index.js) writes the clock of the reader\'s country', () => {
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../index.js'), 'utf8');
  const at = src.indexOf('function formatTime(');
  const formatTime = new Function('haldusCore', 'TALLINN_TIME_ZONE', `return ${src.slice(at, src.indexOf('\n}', at) + 2)};`)(require('../lib/haldus-core'), 'Europe/Tallinn');
  const visit = new Date('2026-12-17T20:30:00Z');
  assert.deepEqual([formatTime(visit), formatTime(visit, 'Europe/London', 'GB'), formatTime(visit, 'America/Chicago', 'US'), formatTime(new Date('2026-12-17T06:00:00Z'), 'America/Chicago', 'US')],
    ['22:30', '20:30', `2:30${NB}PM`, `12:00${NB}AM`]);
});

test('a time control shows the country\'s clock and keeps HH:MM as its value; the client\'s language row picks', () => {
  const page = (name) => require('fs').readFileSync(require('path').join(__dirname, '..', '..', name), 'utf8');
  const desk = page('haldus.html'), home = page('minu.html');
  assert.equal((desk.match(/<option :value="tm" x-text="clock\(tm\)">/g) || []).length, 3);
  assert.match(desk, /@click="customerModal\.form\.time = tm"[^>]*x-text="clock\(tm\)"/);
  assert.match(desk, /@click="propose\.time = c;[^>]*x-text="clock\(c\)"/);
  assert.match(home, /@click="rescheduleTime = time"[^>]*x-text="clock\(time\)"/);
  assert.equal((home.match(/<small x-text="bigClock\((?:nextCleanVisit|homeVisit\(\))\)\[1\]"><\/small>/g) || []).length, 2);
  assert.match(desk, /<div x-show="customerModal\.form\.lang">[\s\S]{0,500}@click="customerModal\.form\.lang = l\.code"/);
});

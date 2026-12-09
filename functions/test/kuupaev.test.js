/**
 * The two date shapes every screen uses (portal-html.mdc "Dates"): assets/js/kuupaev.mjs, as the browser loads it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../assets/js/kuupaev.mjs')).href);
const NOW = new Date('2026-12-03T10:00:00Z'); // Thursday 12:00 in Tallinn

test('an upcoming time reads täna, homme, then weekday, day and month, written as inside a sentence, in et, en and ru', async () => {
  const { formatUpcoming } = await load();
  const up = (v, lang, opts) => formatUpcoming(v, lang, { now: NOW, ...opts });
  assert.equal(up('2026-12-03T08:00:00Z', 'et'), 'täna 10:00');
  assert.equal(up('2026-12-04T12:00:00Z', 'et'), 'homme 14:00');
  assert.equal(up('2026-12-11T12:00:00Z', 'et'), 'R 11. detsember 14:00');
  assert.equal(up('2026-12-03T08:00:00Z', 'en'), 'today 10:00');
  assert.equal(up('2026-12-04T12:00:00Z', 'en'), 'tomorrow 14:00');
  assert.equal(up('2026-12-11T12:00:00Z', 'en'), 'Fri 11 December 14:00');
  assert.equal(up('2026-12-03T08:00:00Z', 'ru'), 'сегодня 10:00');
  assert.equal(up('2026-12-04T12:00:00Z', 'ru'), 'завтра 14:00');
  assert.equal(up('2026-12-11T12:00:00Z', 'ru'), 'пт 11 декабря 14:00');
});

test('the year shows only when it is not this year, and a bare day has no clock unless one is given', async () => {
  const { formatUpcoming } = await load();
  const up = (v, lang, opts) => formatUpcoming(v, lang, { now: NOW, ...opts });
  assert.equal(up('2027-01-08T08:00:00Z', 'et'), 'R 8. jaanuar 2027 10:00');
  assert.equal(up('2027-01-08T08:00:00Z', 'ru'), 'пт 8 января 2027 10:00');
  assert.equal(up('2026-12-11', 'et'), 'R 11. detsember');
  assert.equal(up('2026-12-11', 'et', { time: '09:30' }), 'R 11. detsember 09:30');
  assert.equal(up('2026-12-04', 'en'), 'tomorrow');
  assert.equal(up('2026-12-11T12:00:00Z', 'et', { time: false }), 'R 11. detsember');
  assert.equal(up('2026-12-11', 'et', { time: 'hommik' }), 'R 11. detsember', 'only a clock time is a time');
  assert.equal(up('2027-01-08T08:00:00Z', 'en'), 'Fri 8 January 2027 10:00');
  // 31 December 22:30 UTC is already next year in Tallinn
  assert.equal(formatUpcoming('2027-01-08T08:00:00Z', 'et', { now: new Date('2026-12-31T22:30:00Z') }), 'R 8. jaanuar 10:00');
  assert.equal(up('', 'et'), '');
  assert.equal(up('not a date', 'et'), '');
  assert.equal(up('2026-12-11T12:00:00Z', 'fi'), 'R 11. detsember 14:00', 'an unknown language is Estonian');
});

test('today and tomorrow follow the Tallinn day, not the UTC day', async () => {
  const { formatUpcoming } = await load();
  // 22:30 UTC on the 3rd is 00:30 on the 4th in Tallinn
  const lateNow = new Date('2026-12-03T22:30:00Z');
  assert.equal(formatUpcoming('2026-12-04T08:00:00Z', 'et', { now: lateNow }), 'täna 10:00');
  assert.equal(formatUpcoming('2026-12-04T22:30:00Z', 'et', { now: lateNow }), 'homme 00:30');
  // Summer time: 21:30 UTC is already the next day
  assert.equal(formatUpcoming('2026-07-01T21:30:00Z', 'et', { now: new Date('2026-07-01T10:00:00Z') }), 'homme 00:30');
});

test('a record reads day, month and year in each language', async () => {
  const { formatRecord } = await load();
  assert.equal(formatRecord('2026-03-14', 'et'), '14. märts 2026');
  assert.equal(formatRecord('2026-03-14', 'en'), '14 March 2026');
  assert.equal(formatRecord('2026-03-14', 'ru'), '14 марта 2026 г.');
  assert.equal(formatRecord('2026-03-14T22:30:00Z', 'et'), '15. märts 2026', 'Tallinn time');
  assert.equal(formatRecord('', 'et'), '');
  // A past moment in a list: no year in this year, the clock when the value has one
  const past = (v, lang) => formatRecord(v, lang, { year: 'auto', clock: true, now: NOW });
  assert.equal(past('2026-12-02T12:32:00Z', 'et'), '2. detsember 14:32');
  assert.equal(past('2026-12-02T12:32:00Z', 'en'), '2 December 14:32');
  assert.equal(past('2026-12-02T12:32:00Z', 'ru'), '2 декабря 14:32');
  assert.equal(past('2025-03-14T10:00:00Z', 'et'), '14. märts 2025 12:00');
  assert.equal(past('2026-12-02', 'et'), '2. detsember');
});

test('the same moment reads in the page\'s own zone: Madrid and New York (lõik 2)', async () => {
  const { formatUpcoming, formatRecord } = await load();
  // 22:30 UTC on the 3rd: already 00:30 on the 4th in Tallinn, still the 3rd in Madrid (23:30) and New York (17:30)
  const at = '2026-12-03T22:30:00Z';
  const now = new Date('2026-12-03T20:00:00Z');
  assert.equal(formatUpcoming(at, 'et', { now }), 'homme 00:30', 'Tallinn when no zone is given');
  assert.equal(formatUpcoming(at, 'et', { now, timeZone: 'Europe/Madrid' }), 'täna 23:30');
  assert.equal(formatUpcoming(at, 'en', { now, timeZone: 'America/New_York' }), 'today 17:30');
  assert.equal(formatUpcoming('2026-12-11T09:00:00Z', 'et', { now: NOW, timeZone: 'Europe/Madrid' }), 'R 11. detsember 10:00');
  assert.equal(formatUpcoming('2026-12-11', 'en', { now: NOW, timeZone: 'America/New_York' }), 'Fri 11 December', 'a bare day stays its own day');
  assert.equal(formatRecord(at, 'et', { clock: true }), '4. detsember 2026 00:30');
  assert.equal(formatRecord(at, 'et', { clock: true, timeZone: 'Europe/Madrid' }), '3. detsember 2026 23:30');
  assert.equal(formatRecord(at, 'en', { clock: true, timeZone: 'America/New_York' }), '3 December 2026 17:30');
  assert.equal(formatRecord('2026-03-14', 'en', { timeZone: 'America/Sao_Paulo' }), '14 March 2026');
});

test('a language added to the list later writes the day by its own Intl pattern: es-ES and pt-BR (lõik 5.4)', async () => {
  const { dayLabel } = await load();
  // es and pt are not in the list yet (functions/lib/keeled.js), so the helper is called with the locale itself
  const fri = new Date('2026-12-11T12:00:00Z');
  assert.equal(dayLabel(fri, 'es-ES', 'Europe/Madrid'), 'vie, 11 de diciembre');
  assert.equal(dayLabel(fri, 'pt-BR', 'America/Sao_Paulo'), 'sex., 11 de dezembro');
  assert.equal(dayLabel(new Date('2027-01-08T09:00:00Z'), 'es-ES', 'Europe/Madrid', true), 'vie, 8 de enero de 2027');
  // 01:30 UTC on 12.12 is still the 11th in São Paulo
  assert.equal(dayLabel(new Date('2026-12-12T01:30:00Z'), 'pt-BR', 'America/Sao_Paulo'), 'sex., 11 de dezembro');
});

test('once a language is on the list, an upcoming day takes its Intl pattern; et, en and ru keep theirs', async () => {
  const { formatUpcoming } = await load();
  // The row a new language will be (functions/lib/keeled.js), added here for this test only
  const { LANGUAGES } = require('../lib/keeled');
  LANGUAGES.push({ code: 'es', name: 'Español', locale: 'es-ES' });
  try {
    const up = (v, opts) => formatUpcoming(v, 'es', { now: NOW, timeZone: 'Europe/Madrid', ...opts });
    assert.equal(up('2026-12-11T12:00:00Z'), 'vie, 11 de diciembre 13:00');
    assert.equal(up('2027-01-08T09:00:00Z'), 'vie, 8 de enero de 2027 10:00');
    assert.equal(up('2026-12-04T09:00:00Z'), 'mañana 10:00');
    assert.equal(formatUpcoming('2026-12-11T12:00:00Z', 'en', { now: NOW }), 'Fri 11 December 14:00');
  } finally { LANGUAGES.pop(); }
});

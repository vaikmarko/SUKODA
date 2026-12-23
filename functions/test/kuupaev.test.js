/**
 * The two date shapes every screen uses (portal-html.mdc "Dates"): assets/js/kuupaev.mjs, as the browser loads it.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

const load = () => import(pathToFileURL(path.join(__dirname, '../../assets/js/kuupaev.mjs')).href);
const NOW = new Date('2026-12-03T10:00:00Z'); // Thursday 12:00 in Tallinn
// The cases are a fixture, so the store app's copy (mobile/lib/dates.dart, mobile/test/dates_test.dart) answers the same
const DATES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/dates.json'), 'utf8'));
/** A case's options as kuupaev.mjs takes them; a case without `now` does not depend on it */
const options = (c) => ({
  ...(c.now ? { now: new Date(c.now) } : {}), ...(c.timeZone ? { timeZone: c.timeZone } : {}), ...(c.country ? { country: c.country } : {}),
  ...('time' in c ? { time: c.time } : {}), ...(c.year ? { year: c.year } : {}), ...(c.clock ? { clock: c.clock } : {}),
});

test('an upcoming time reads täna, homme, then weekday, day and month, the year only in another year, in the page\'s zone, in et, en and ru', async () => {
  const { formatUpcoming } = await load();
  assert.ok(DATES.upcoming.length >= 60);
  for (const c of DATES.upcoming) assert.equal(formatUpcoming(c.at, c.lang, options(c)), c.want, c.why || JSON.stringify(c));
});

test('a record reads day, month and year in each language; a past moment in a list leaves this year out and keeps its clock', async () => {
  const { formatRecord } = await load();
  assert.ok(DATES.record.length >= 50);
  for (const c of DATES.record) assert.equal(formatRecord(c.at, c.lang, options(c)), c.want, c.why || JSON.stringify(c));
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

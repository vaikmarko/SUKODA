// Growth foundation, slice 1 (docs/plaanid/2026-12-10-kasvu-vundament.md): where a desk came from, and the
// nightly counts behind the day-28 gate.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../lib/haldus-core');

const DAY = 24 * 60 * 60 * 1000;

test('providerSource: a household invite and a colleague link are known on the server and win over the link tag', () => {
  assert.equal(core.providerSource({ kutse: 'Ab12Cd34Ef56Gh78Ij90', referredBy: 'p1', utm: 'fb-es' }), 'pere-kutse');
  assert.equal(core.providerSource({ referredBy: 'p1', utm: 'fb-es' }), 'kolleeg');
  assert.equal(core.providerSource({ utm: 'fb-es' }), 'fb-es');
  assert.equal(core.providerSource({}), 'otse');
});

test('providerSource: the link tag is lower-cased and kept only when it is a plain short name', () => {
  assert.equal(core.providerSource({ utm: '  KoduOmanikule ' }), 'koduomanikule');
  assert.equal(core.providerSource({ utm: 'google.ads_es-1' }), 'google.ads_es-1');
  assert.equal(core.providerSource({ utm: 'a'.repeat(40) }), 'a'.repeat(40));
  assert.equal(core.providerSource({ utm: 'a'.repeat(41) }), 'otse');
  assert.equal(core.providerSource({ utm: '<script>' }), 'otse');
  assert.equal(core.providerSource({ utm: 'fb es' }), 'otse');
  assert.equal(core.providerSource({ utm: '' }), 'otse');
  assert.equal(core.providerSource({ utm: { a: 1 } }), 'otse');
});

test('providerSource: a link cannot pose as a source the server sets', () => {
  for (const name of ['pere-kutse', 'kolleeg', 'otse', 'teadmata', 'admin', 'ADMIN']) {
    assert.equal(core.providerSource({ utm: name }), 'otse', name);
  }
});

test('providerSource and tallyBySource: an object key or a Firestore-reserved name cannot be a source', () => {
  for (const name of ['__proto__', '__x__', '_a', '.a', '-a']) assert.equal(core.providerSource({ utm: name }), 'otse', name);
  // A plain word that an object already has as a key is counted like any other
  const t = core.tallyBySource([{ source: 'constructor', passed: true }, { source: 'tostring' }]);
  assert.deepEqual(t.bySource.constructor, { total: 1, passed: 1 });
  assert.equal(t.total, 2);
  assert.equal(({}).total, undefined, 'nothing leaks onto every object');
  const c = core.cohortTally([{ source: 'constructor' }], { total: 1, bySource: { constructor: 1 } });
  assert.deepEqual(c.bySource.constructor, { total: 1, passed: 0 });
});

test('providerSourceGroup: a desk from before the tag is teadmata, one the admin made is admin', () => {
  assert.equal(core.providerSourceGroup({ source: 'fb-es', createdBy: 'self' }), 'fb-es');
  assert.equal(core.providerSourceGroup({ createdBy: 'admin' }), 'admin');
  assert.equal(core.providerSourceGroup({ createdBy: 'self' }), 'teadmata');
  assert.equal(core.providerSourceGroup({}), 'teadmata');
});

test('growthWindows: the days are Tallinn days, also across the spring clock change', () => {
  const w = core.growthWindows('2026-03-30');
  assert.equal(w.day.day, '2026-03-30');
  // Summer time began on 29.03: midnight on 30.03 is 21:00 UTC the day before, and the day is 24 hours
  assert.equal(new Date(w.day.startMs).toISOString(), '2026-03-29T21:00:00.000Z');
  assert.equal(w.day.endMs - w.day.startMs, DAY);
  assert.equal(w.cohort7.day, '2026-03-23');
  assert.equal(w.cohort28.day, '2026-03-02');
  assert.equal(new Date(w.cohort28.startMs).toISOString(), '2026-03-01T22:00:00.000Z');
  // The day the clocks moved is 23 hours long
  const change = core.growthWindows('2026-03-29').day;
  assert.equal(change.endMs - change.startMs, 23 * 60 * 60 * 1000);
  // The autumn change: 25.10 is 25 hours long
  const back = core.growthWindows('2026-10-25').day;
  assert.equal(back.endMs - back.startMs, 25 * 60 * 60 * 1000);
  assert.equal(core.growthWindows('2026-02-30'), null);
});

test('homeTally: a home counts when a real desk holds it, never a demo home, a gift card or a test desk\'s home', () => {
  assert.equal(core.mailboxOf(' Marko+Demo@Example.com '), 'marko@example.com');
  assert.equal(core.mailboxOf(''), '');
  const day = { startMs: 1000, endMs: 2000 };
  const t = core.homeTally([
    { type: 'subscription', deskIds: ['cris'], createdAtMs: 999, seenAtMs: 1000 },
    { type: 'subscription', deskIds: ['cris', 'demo'], createdAtMs: 1000, seenAtMs: 2000 }, // a real desk holds it too
    { type: 'subscription', deskIds: ['liis'], createdAtMs: 1999, seenAtMs: 1500, own: true }, // the operator opened their own home
    { type: 'subscription', deskIds: [], createdAtMs: 1500, seenAtMs: 1500 }, // the demo home: nobody tends it
    { type: 'gift', giftRedeemed: true, deskIds: [], createdAtMs: 1500 },
    { type: 'gift', deskIds: ['cris'], createdAtMs: 1500 }, // a card with a desk named but nobody behind it yet
    { type: 'subscription', deskIds: ['demo'], createdAtMs: 1500, seenAtMs: 1500 },
  ], ['demo'], day);
  assert.deepEqual(t, { homesActive: 3, homesNew: 2, desksActive: 2, familiesSeen: 1 });
  assert.deepEqual(core.homeTally(), { homesActive: 0, homesNew: 0, desksActive: 0, familiesSeen: 0 });
});

test('growthRow: only active homes count, and a family opening counts only after the desk was born', () => {
  const createdAtMs = Date.parse('2026-11-01T10:00:00Z');
  const row = core.growthRow({
    createdAtMs,
    homes: [
      { status: 'paid', residentSeenAtMs: createdAtMs - 1000 },
      { status: 'cancelling' },
      { status: 'cancelled', residentSeenAtMs: createdAtMs + 1000 },
      { status: 'pending' },
    ],
  });
  assert.equal(row.homes, 2);
  assert.equal(row.familySeen, false, 'a home opened before the desk existed, or one no longer active, proves nothing');
  const seen = core.growthRow({ createdAtMs, homes: [{ status: 'paid', residentSeenAtMs: createdAtMs }] });
  assert.equal(seen.familySeen, true);
  assert.equal(core.growthRow({ createdAtMs, homes: [{ status: 'paid', residentSeenAtMs: null }] }).familySeen, false);
});

// The definitions are those of docs/plaanid/2026-12-09-kasv-masinatega.md: a visit added within the week, and in
// week 4 a visit marked done. Both read the moment it happened, so a later run reads the same answer.
test('growthRow: week 1 is a visit added in the first week and not cancelled, week 4 a visit marked done in week 4', () => {
  const c = Date.parse('2026-11-01T10:00:00Z');
  const added = (days, status = 'scheduled') => ({ createdAtMs: c + days * DAY, status });
  const done = (days) => ({ createdAtMs: c, completedAtMs: c + days * DAY, status: 'completed' });
  const row = (bookings) => core.growthRow({ createdAtMs: c, homes: [], bookings });
  assert.equal(row([added(0)]).week1, true);
  assert.equal(row([added(6.99)]).week1, true);
  assert.equal(row([added(7)]).week1, false);
  assert.equal(row([added(-0.01)]).week1, false);
  assert.equal(row([added(3, 'cancelled')]).week1, false);
  assert.equal(row([{ ...added(2), scheduledAtMs: c + 40 * DAY }]).week1, true, 'a visit added in week 1 for a later day counts');
  assert.equal(row([done(21)]).week4Done, true);
  assert.equal(row([done(27.99)]).week4Done, true);
  assert.equal(row([done(28)]).week4Done, false, 'a week-4 visit marked done after the week does not pass');
  assert.equal(row([done(20.99)]).week4Done, false);
  assert.equal(row([{ createdAtMs: c, status: 'scheduled' }]).week4Done, false, 'a visit not marked done does not pass');
  assert.equal(row([{ ...done(24), status: 'cancelled' }]).week4Done, false);
  assert.deepEqual(row([]), { homes: 0, familySeen: false, week1: false, week4Done: false });
});

test('keepCohortSnapshot: a repeat keeps the larger count per source, so a desk deleted since still counts', () => {
  const prev = { total: 3, bySource: { 'fb-es': 2, admin: 1 } };
  const fresh = { total: 2, bySource: { 'fb-es': 1, otse: 1 } };
  assert.deepEqual(core.keepCohortSnapshot(prev, fresh), { total: 4, bySource: { 'fb-es': 2, otse: 1, admin: 1 } });
  assert.deepEqual(core.keepCohortSnapshot(null, fresh), fresh);
  assert.deepEqual(core.keepCohortSnapshot({ bySource: { x: 'nan' } }, { total: 0, bySource: {} }), { total: 0, bySource: {} });
});

test('activated and gatePassed: one home and a first-week visit; three homes, a family that looked and a visit done in week 4', () => {
  assert.equal(core.activated({ homes: 1, week1: true }), true);
  assert.equal(core.activated({ homes: 0, week1: true }), false);
  assert.equal(core.activated({ homes: 3, week1: false }), false);
  const pass = { homes: 3, familySeen: true, week4Done: true };
  assert.equal(core.gatePassed(pass), true);
  assert.equal(core.gatePassed({ ...pass, homes: 2 }), false);
  assert.equal(core.gatePassed({ ...pass, familySeen: false }), false);
  assert.equal(core.gatePassed({ ...pass, week4Done: false }), false);
});

test('tallyBySource and cohortTally: a missing source is teadmata, and a deleted desk stays in the snapshot as failed', () => {
  const rows = [{ source: 'otse', passed: true }, { source: 'otse', passed: false }, { passed: true }];
  assert.deepEqual(core.tallyBySource(rows), {
    total: 3, passed: 2, bySource: { otse: { total: 2, passed: 1 }, teadmata: { total: 1, passed: 1 } },
  });
  assert.deepEqual(core.cohortTally(rows, null), { ...core.tallyBySource(rows), denominator: 'live' });
  // Four desks were born that day; one of the otse desks was deleted since
  const snapshot = { total: 4, bySource: { otse: 3, teadmata: 1 } };
  assert.deepEqual(core.cohortTally(rows, snapshot), {
    total: 4, passed: 2, denominator: 'snapshot',
    bySource: { otse: { total: 3, passed: 1 }, teadmata: { total: 1, passed: 1 } },
  });
  assert.deepEqual(core.cohortTally([], { total: 0, bySource: {} }), { total: 0, passed: 0, bySource: {}, denominator: 'snapshot' });
});

// Wiring: the handlers use the helpers above (read from the files, like the share-link test in haldus-core.test.js)
const read = (rel) => fs.readFileSync(path.join(__dirname, rel), 'utf8');

test('signup writes the source on a new desk only, from the server-side facts and the link tag', () => {
  const haldus = read('../haldus.js');
  const signup = haldus.slice(haldus.indexOf("'POST /api/haldus/signup'"), haldus.indexOf("'POST /api/haldus/signup'") + 6000);
  assert.match(signup, /source: core\.providerSource\(\{ kutse: invited, referredBy, utm: b\.source \}\)/);
  assert.ok(signup.indexOf('core.providerSource(') > signup.indexOf('const referredBy'), 'the referrer is known before the source is decided');
});

test('the family view marks when a home was last opened, in GET /api/me only', () => {
  const index = read('../index.js');
  const me = index.slice(index.indexOf('exports.getClientProfile'), index.indexOf('exports.getClientProfile') + 2500);
  // Every open marks it, owner or household; sessions refresh in haldus.findHomeSession, not on the order
  assert.match(me, /try \{\s+await db\.collection\('orders'\)\.doc\(orderId\)\.update\(\{ residentSeenAt: admin\.firestore\.FieldValue\.serverTimestamp\(\) \}\)/);
  assert.doesNotMatch(me, /sessionTokenExpiresAt/);
  assert.equal((index.match(/residentSeenAt/g) || []).length, (me.match(/residentSeenAt/g) || []).length, 'no other path writes it');
  assert.match(index, /exports\.computeGrowthStats = haldus\.functions\.computeGrowthStats;/);
});

test('the growth counts run every night at 04:30 Tallinn time for yesterday, and haldus.js hands the job out', () => {
  const haldus = read('../haldus.js');
  assert.match(haldus, /\.pubsub\.schedule\('30 4 \* \* \*'\)\s+\.timeZone\('Europe\/Tallinn'\)\s+\.onRun\(slack\.watchJob\('computeGrowthStats', \(\) => growthStatsFor\(core\.localTodayStr\('Europe\/Tallinn', -1\)\)\)\);/);
  assert.match(haldus, /\n\s+computeGrowthStats: computeGrowthStatsJob,\n/);
});

test('the desk signup sends the link tag, and the household page share link carries its own', () => {
  const desk = read('../../haldus.html');
  assert.match(desk, /this\.signupForm\.source = /);
  assert.match(desk, /body: JSON\.stringify\(\{ \.\.\.this\.signupForm,/, 'the signup sends the whole form, the tag included');
  const home = read('../../koduomanikule.html');
  assert.match(home, /'&utm_source=koduomanikule'/);
});

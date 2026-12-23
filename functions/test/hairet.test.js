// Growth foundation, slice 2 (docs/plaanid/2026-12-10-kasvu-vundament.md): the morning counts in #hommik and the
// alerts in #häired. Nothing here talks to the network: Slack and Firestore are fakes.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../lib/haldus-core');
const { createSlack, CHANNELS } = require('../lib/slack');

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 10, 5, 30);

test('alertDocId: a handler key or a job name becomes one safe Firestore id', () => {
  assert.equal(core.alertDocId('api:POST /api/haldus/visits/:id/done'), 'api-post-api-haldus-visits-id-done');
  assert.equal(core.alertDocId('job:generateScheduledVisits'), 'job-generatescheduledvisits');
  assert.equal(core.alertDocId('__proto__'), 'proto');
  assert.equal(core.alertDocId(''), 'alert');
  assert.equal(core.alertDocId('a'.repeat(300)).length, 100);
});

test('alertBucketId: one document per key and clock hour (UTC)', () => {
  assert.equal(core.alertBucketId('api:getClientProfile', NOW), 'api-getclientprofile-2026121005');
  assert.equal(core.alertBucketId('api:getClientProfile', NOW + 29 * 60 * 1000), 'api-getclientprofile-2026121005');
  assert.equal(core.alertBucketId('api:getClientProfile', NOW + 30 * 60 * 1000), 'api-getclientprofile-2026121006');
});

test('errorKind: the name and code reach Slack, the message never does', () => {
  const e = new TypeError('No customer for mari.maasikas@example.com');
  assert.equal(core.errorKind(e), 'TypeError');
  const f = Object.assign(new Error('Deadline for order of Mari'), { code: 4 });
  assert.equal(core.errorKind(f), 'Error 4');
  const s = Object.assign(new Error('x'), { name: 'StripeInvalidRequestError', code: 'resource_missing' });
  assert.equal(core.errorKind(s), 'StripeInvalidRequestError resource_missing');
  // Resend's error carries a statusCode
  assert.equal(core.errorKind({ name: 'rate_limit_exceeded', message: 'Too many', statusCode: 429 }), 'rate_limit_exceeded 429');
  // A code with markup or spaces is cut to plain characters
  assert.equal(core.errorKind({ name: '<!channel> x', code: 'auth/user not found' }), 'channelx auth/usernotfound');
  assert.equal(core.errorKind('a thrown string'), 'Error');
  assert.equal(core.errorKind(null), 'Error');
});

test('staleJobs: each job against its own rhythm; a job without a heartbeat or unknown to the table is not judged', () => {
  const beats = {
    sendVisitReminders: NOW - 3 * HOUR, // exactly at the limit: fine
    generateScheduledVisits: NOW - 3 * HOUR - 1, // past it
    computeGrowthStats: NOW - 3 * HOUR, // 04:30 run, checked at 07:30
    sendFlowerOrders: NOW - 23.5 * HOUR, // yesterday 09:00, across the autumn clock change
    sendMaintenanceReminders: NOW - (7 * 24 + 0.5) * HOUR, // last Monday 08:00, checked on Monday 07:30 after the spring change
    somethingElse: NOW - 1000 * HOUR,
  };
  assert.deepEqual(core.staleJobs(beats, NOW), [{ name: 'generateScheduledVisits', hours: 3 }]);
  assert.deepEqual(core.staleJobs({}, NOW), []);
  // One missed 04:30 run is 26 h old at the next 07:30 check on the spring clock-change Sunday, and still caught
  assert.deepEqual(core.staleJobs({ computeGrowthStats: NOW - 26 * HOUR }, NOW), [{ name: 'computeGrowthStats', hours: 26 }]);
  // A missed Monday shows on Tuesday at 07:30 (191.5 h)
  assert.deepEqual(core.staleJobs({ sendMaintenanceReminders: NOW - 191.5 * HOUR }, NOW), [{ name: 'sendMaintenanceReminders', hours: 191 }]);
});

test('morningStatsText: only what happened, then the totals, in Estonian', () => {
  const full = {
    newProviders: { total: 3, bySource: { otse: 1, 'pere-kutse': 2, kolleeg: 0 } },
    activated7: { cohortDay: '2026-12-02', total: 4, passed: 1 },
    gate28: { cohortDay: '2026-11-11', total: 2, passed: 0 },
    homesActive: 57, homesNew: 2, desksActive: 12, visitsDone: 6, familiesSeen: 3, errors: 0,
  };
  assert.equal(core.morningStatsText(full, '2026-12-09'), [
    '*Eile, 9. detsembril*',
    'Uusi koduhoidjaid: 3 (`pere-kutse` 2, `otse` 1)',
    'Uusi kodusid: 2',
    'Tehtud visiite: 6',
    'Peresid, kes avasid oma kodu lehe: 3',
    'Nädal tagasi liitunud koduhoidjaid: 4, kodu ja visiidi lisas neist 1',
    'Neli nädalat tagasi liitunud koduhoidjaid: 2, päriselt kasutab neist 0',
    'Kokku: 57 kodu ja 12 koduhoidjat',
  ].join('\n'));
  // A line with nothing in it is left out
  assert.equal(core.morningStatsText({ homesActive: 2, desksActive: 1, visitsDone: 1 }, '2026-12-09'),
    '*Eile, 9. detsembril*\nTehtud visiite: 1\nKokku: 2 kodu ja 1 koduhoidja');
  // Only the five largest link tags by name, the rest as one number
  const many = { a: 9, b: 8, c: 7, d: 6, e: 5, f: 2, g: 1 };
  assert.match(core.morningStatsText({ newProviders: { total: 38, bySource: many } }, '2026-12-09'), /\nUusi koduhoidjaid: 38 \(`a` 9, `b` 8, `c` 7, `d` 6, `e` 5, muud 3\)\n/);
  // Desks that failed to load and a night without numbers are always said
  assert.match(core.morningStatsText({ errors: 2 }, '2026-03-02'), /^\*Eile, 2\. märtsil\*\nTöölaudu, mille arvud jäid lugemata: 2\n/);
  assert.equal(core.morningStatsText(null, '2026-09-30'), '*Eile, 30. septembril*\nArve pole: öine arvutus ei jõudnud lõpuni.');
});

test('morningStatsText: a quiet day sends nothing, except on Monday, when the totals show the post still runs', () => {
  const quiet = {
    newProviders: { total: 0, bySource: {} }, activated7: { total: 0, passed: 0 }, gate28: { total: 0, passed: 0 },
    homesActive: 2, homesNew: 0, desksActive: 1, visitsDone: 0, familiesSeen: 0, errors: 0,
  };
  // 21.12.2026 is a Monday: Tuesday to Sunday mornings report Monday to Saturday
  for (const d of [21, 22, 23, 24, 25, 26]) assert.equal(core.morningStatsText(quiet, `2026-12-${d}`), null, `day ${d}`);
  assert.equal(core.morningStatsText(quiet, '2026-12-27'), '*Eile, 27. detsembril*\nUut ei olnud.\nKokku: 2 kodu ja 1 koduhoidja');
});

// An in-memory Firestore with what slack.js uses: doc get/set/create, a collection read and a count
function makeDb(seed = {}) {
  const cols = {};
  for (const [name, rows] of Object.entries(seed)) cols[name] = new Map(Object.entries(rows));
  const col = (name) => (cols[name] = cols[name] || new Map());
  const snap = (m, id) => ({ id, exists: m.has(id), data: () => m.get(id) });
  const db = {
    cols,
    collection: (name) => ({
      doc: (id) => ({
        id,
        _col: name,
        get: async () => snap(col(name), id),
        set: async (v) => { col(name).set(id, v); },
        create: async (v) => {
          if (db.failCreate) throw db.failCreate;
          if (col(name).has(id)) throw Object.assign(new Error('6 ALREADY_EXISTS: Document already exists'), { code: 6 });
          col(name).set(id, v);
        },
      }),
      get: async () => ({ forEach: (fn) => [...col(name).keys()].forEach((id) => fn(snap(col(name), id))) }),
      where: (f, op, v) => ({
        count: () => ({ get: async () => ({ data: () => ({ count: [...col(name).values()].filter((r) => r[f] === v).length }) }) }),
      }),
    }),
  };
  return db;
}

function fakeFetch({ ok = true, fail = null } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    if (fail) throw fail;
    return { status: 200, json: async () => (ok ? { ok: true } : { ok: false, error: 'not_in_channel' }) };
  };
  fn.calls = calls;
  return fn;
}

const ENV = { SLACK_BOT_TOKEN: ' xoxb-test \n' };

test('post: the bot token as a Bearer header, the channel, and never a throw when Slack fails', async () => {
  const f = fakeFetch();
  const slack = createSlack({ db: makeDb(), fetchImpl: f, env: ENV });
  assert.equal(await slack.post(CHANNELS.hommik, 'tere'), true);
  assert.equal(f.calls[0].url, 'https://slack.com/api/chat.postMessage');
  assert.equal(f.calls[0].init.headers.Authorization, 'Bearer xoxb-test');
  assert.deepEqual(f.calls[0].body, { channel: 'C0CR4NCEKJR', text: 'tere', unfurl_links: false, unfurl_media: false });
  assert.equal(await createSlack({ db: makeDb(), fetchImpl: fakeFetch({ ok: false }), env: ENV }).post('C', 'x'), false);
  const timeout = Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });
  assert.equal(await createSlack({ db: makeDb(), fetchImpl: fakeFetch({ fail: timeout }), env: ENV }).post('C', 'x'), false);
  // Without a token (the emulator, the tests of haldus.js) nothing is sent
  const quiet = fakeFetch();
  assert.equal(await createSlack({ db: makeDb(), fetchImpl: quiet, env: {} }).post('C', 'x'), false);
  assert.equal(quiet.calls.length, 0);
});

test('alert: one message per key and hour, across instances, in #häired with the log link', async () => {
  let t = NOW;
  const db = makeDb();
  const f = fakeFetch();
  const a = createSlack({ db, fetchImpl: f, env: ENV, now: () => t });
  const b = createSlack({ db, fetchImpl: f, env: ENV, now: () => t });
  await a.serverError('getClientProfile', new TypeError('mari@example.com'));
  await a.serverError('getClientProfile', new TypeError('again'));
  await b.serverError('getClientProfile', new TypeError('other instance'));
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].body.channel, 'C0CR9RNA5A6');
  assert.match(f.calls[0].body.text, /^Server vastas veaga: getClientProfile \(TypeError\)\.\nLogi: <https:\/\/console\.cloud\.google\.com\/logs\/query;[^|]+\|viimase tunni vead>$/);
  assert.doesNotMatch(f.calls[0].body.text, /mari/);
  // Another key is its own alert; the same key again after an hour
  await b.serverError('POST /api/haldus/signup', new Error('x'));
  t += HOUR;
  await b.serverError('getClientProfile', new TypeError('later'));
  assert.equal(f.calls.length, 3);
  assert.ok(db.cols.alerts.has('api-getclientprofile-2026121005'));
});

test('alert: a Firestore failure still sends, at most once an hour from this instance', async () => {
  const db = makeDb();
  db.failCreate = Object.assign(new Error('14 UNAVAILABLE'), { code: 14 });
  const f = fakeFetch();
  const slack = createSlack({ db, fetchImpl: f, env: ENV, now: () => NOW });
  await slack.serverError('waitlist', new Error('x'));
  await slack.serverError('waitlist', new Error('x'));
  assert.equal(f.calls.length, 1);
});

test('watchJob: a finished run writes its heartbeat; a failed one alerts, writes none and fails as before', async () => {
  const db = makeDb();
  const f = fakeFetch();
  const slack = createSlack({ db, fetchImpl: f, env: ENV, now: () => NOW });
  assert.equal(await slack.watchJob('sendFlowerOrders', async () => 'done')(), null);
  assert.equal(db.cols.heartbeats.get('sendFlowerOrders').lastOkAt.getTime(), NOW);
  const boom = new RangeError('Invalid time value for Mari');
  await assert.rejects(slack.watchJob('generateScheduledVisits', async () => { throw boom; })(), boom);
  assert.equal(db.cols.heartbeats.has('generateScheduledVisits'), false);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].body.text.split('\n')[0], 'Töö generateScheduledVisits katkes: RangeError.');
});

test('itemFailed and mailFailed: one part of a job, and a letter Resend refused', async () => {
  const f = fakeFetch();
  const slack = createSlack({ db: makeDb(), fetchImpl: f, env: ENV, now: () => NOW });
  await slack.itemFailed('sendVisitReminders', new TypeError('home of Mari'));
  await slack.itemFailed('sendVisitReminders', new TypeError('another home'));
  await slack.mailFailed({ name: 'validation_error', message: 'Invalid `to` field: mari@example', statusCode: 422 });
  assert.deepEqual(f.calls.map((c) => c.body.text.split('\n')[0]), [
    'Töö sendVisitReminders jättis osa tegemata: TypeError.',
    'E-kiri jäi saatmata: validation_error 422. Kiri on kogus mail.',
  ]);
});

test('stripeAlert: the event type and the error kind, never the event id or its contents', async () => {
  const f = fakeFetch();
  const slack = createSlack({ db: makeDb(), fetchImpl: f, env: ENV, now: () => NOW });
  await slack.stripeAlert('process', { type: 'invoice.paid', error: Object.assign(new Error('evt_123 for mari@example.com'), { name: 'StripeInvalidRequestError' }) });
  await slack.stripeAlert('signature');
  await slack.stripeAlert('secret');
  await slack.stripeAlert('queue', { error: new Error('x') });
  const lines = f.calls.map((c) => c.body.text.split('\n')[0]);
  assert.deepEqual(lines, [
    'Stripe\'i sündmus invoice.paid jäi töötlemata (StripeInvalidRequestError). Kirje on kogus stripeWebhookEvents olekuga failed.',
    'Stripe\'i webhooki allkiri ei klapi. Kui see kordub, kontrolli saladust STRIPE_WEBHOOK_SECRET.',
    'Stripe\'i webhookil puudub saladus STRIPE_WEBHOOK_SECRET. Maksete teated jäävad vastu võtmata.',
    'Stripe\'i sündmust ei saanud järjekorda panna (Error). Stripe saadab selle uuesti.',
  ]);
  assert.doesNotMatch(f.calls.map((c) => c.body.text).join(' '), /evt_|mari/);
});

test('morningReport: the counts to #hommik, each stopped job to #häired once', async () => {
  const stamp = (ms) => ({ toMillis: () => ms });
  const db = makeDb({
    stats: { '2026-12-09': { newProviders: { total: 1, bySource: { otse: 1 } }, homesActive: 57 } },
    heartbeats: {
      generateScheduledVisits: { lastOkAt: stamp(NOW - 5 * HOUR) },
      sendVisitReminders: { lastOkAt: stamp(NOW - HOUR) },
    },
    stripeWebhookEvents: { e1: { status: 'failed' }, e2: { status: 'processed' }, e3: { status: 'failed' } },
  });
  const f = fakeFetch();
  const slack = createSlack({ db, fetchImpl: f, env: ENV, now: () => NOW });
  await slack.morningReport('2026-12-09');
  assert.equal(f.calls.length, 3);
  assert.equal(f.calls[0].body.channel, 'C0CR4NCEKJR');
  assert.match(f.calls[0].body.text, /^\*Eile, 9\. detsembril\*\nUusi koduhoidjaid: 1 \(`otse` 1\)/);
  assert.equal(f.calls[1].body.channel, 'C0CR9RNA5A6');
  assert.equal(f.calls[1].body.text.split('\n')[0], 'Töö generateScheduledVisits jõudis viimati lõpuni 5 tundi tagasi.');
  assert.equal(f.calls[2].body.text.split('\n')[0], 'Töötlemata Stripe\'i sündmusi: 2 (kogus stripeWebhookEvents olekuga failed).');
  // No numbers that night: the morning post says so
  const g = fakeFetch();
  await createSlack({ db: makeDb(), fetchImpl: g, env: ENV, now: () => NOW }).morningReport('2026-12-09');
  assert.match(g.calls[0].body.text, /Arve pole/);
  // A quiet day keeps #hommik silent, and a stopped job is still an alert
  const q = fakeFetch();
  const quietDb = makeDb({
    stats: { '2026-12-09': { homesActive: 2, desksActive: 1 } },
    heartbeats: { sendVisitReminders: { lastOkAt: stamp(NOW - 5 * HOUR) } },
  });
  await createSlack({ db: quietDb, fetchImpl: q, env: ENV, now: () => NOW }).morningReport('2026-12-09');
  assert.deepEqual(q.calls.map((c) => c.body.channel), ['C0CR9RNA5A6']);
});

// The wiring, read from the files as haldus-core.test.js does
const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');

test('every scheduled job is watched, and the morning post runs at 07:30 Tallinn time with the Slack token', () => {
  const haldus = read('../haldus.js');
  const index = read('../index.js');
  for (const name of ['generateScheduledVisits', 'sendFlowerOrders', 'sendMaintenanceReminders', 'computeGrowthStats', 'postMorningStats']) {
    assert.match(haldus, new RegExp(`\\.onRun\\(slack\\.watchJob\\('${name}', `), name);
  }
  assert.match(index, /\.onRun\(slack\.watchJob\('sendVisitReminders', \(\) => haldus\.sendVisitReminders\(\)\)\);/);
  // Every pubsub job in both files goes through watchJob
  const onRuns = (src) => (src.match(/\.pubsub\.schedule\([^)]*\)\s*\.timeZone\([^)]*\)\s*\.onRun\(([a-zA-Z.]+)/g) || []);
  for (const run of [...onRuns(haldus), ...onRuns(index)]) assert.match(run, /\.onRun\(slack\.watchJob$/, run);
  assert.equal(onRuns(haldus).length + onRuns(index).length, Object.keys(core.JOB_MAX_AGE_HOURS).length + 1);
  assert.match(haldus, /postMorningStatsJob = functions\s+\.runWith\(\{ secrets: \['SLACK_BOT_TOKEN'\] \}\)\.region\('europe-west1'\)\s+\.pubsub\.schedule\('30 7 \* \* \*'\)\s+\.timeZone\('Europe\/Tallinn'\)\s+\.onRun\(slack\.watchJob\('postMorningStats', \(\) => slack\.morningReport\(core\.localTodayStr\('Europe\/Tallinn', -1\)\)\)\);/);
  assert.match(haldus, /computeGrowthStatsJob = functions\s+\.runWith\(\{ secrets: \['SLACK_BOT_TOKEN'\], timeoutSeconds: 300 \}\)/);
  assert.match(haldus, /\n\s+postMorningStats: postMorningStatsJob,\n/);
  assert.match(index, /exports\.postMorningStats = haldus\.functions\.postMorningStats;/);
  assert.match(read('../lib/config.js'), /'SLACK_BOT_TOKEN',\n\];/);
});

test('a 500 waits for its alert before the answer, keyed by function or handler key, never by the raw path', () => {
  const haldus = read('../haldus.js');
  const index = read('../index.js');
  assert.match(haldus, /console\.error\(`haldus \$\{req\.method\} \$\{path\} failed:`, error\);\n[^\n]*\n\s+await slack\.serverError\(visitId != null \? 'POST \/api\/haldus\/visits\/:id\/done' : `\$\{req\.method\} \$\{path\}`, error\);\n\s+if \(!res\.headersSent\) res\.status\(500\)/);
  // In index.js every 500 alerts on the line before it
  const lines = index.split('\n');
  const answers = lines.map((l, i) => [l, i]).filter(([l]) => /^\s+(return )?res\.status\(500\)/.test(l));
  assert.equal(answers.length, 14);
  for (const [, i] of answers) assert.match(lines[i - 1], /^\s+await slack\.(serverError\('[A-Za-z]+', (error|calErr)\)|stripeAlert\('(secret|queue)'(, \{ error \})?\));$/, lines[i]);
  assert.match(index, /console\.error\('Cal\.com booking creation failed:', calErr\);\n\s+await slack\.serverError\('clientReschedule', calErr\);\n\s+return res\.status\(500\)/);
  // The explicit 500s of haldus.js that are not a letter (a letter alerts in sendEmail)
  for (const where of ['login verify', 'account delete', 'handover mail', 'home checkout']) {
    assert.match(haldus, new RegExp(`\\n\\s+await slack\\.serverError\\('${where}', (e|err)\\);\\n`), where);
  }
  // The Stripe webhook: no secret, a wrong signature from a request that has the header, the queue, a first failure
  assert.ok(index.includes("await slack.stripeAlert('secret');"));
  assert.ok(index.includes("if (sig) await slack.stripeAlert('signature');"));
  assert.ok(index.includes("await slack.stripeAlert('queue', { error });"));
  assert.match(index, /const before = await snap\.ref\.get\(\)\.then\(\(d\) => d\.get\('status'\)\)\.catch\(\(\) => null\);\n\s+if \(before !== 'failed'\) await slack\.stripeAlert\('process', \{ type: eventType, error \}\);\n\s+await snap\.ref\.update\(\{\n\s+status: 'failed'/);
});

test('a letter that fails and a part of a job that fails both reach #häired', () => {
  const haldus = read('../haldus.js');
  const index = read('../index.js');
  const send = index.slice(index.indexOf('async function sendEmail'), index.indexOf('\n}\n', index.indexOf('async function sendEmail')));
  assert.equal((send.match(/await slack\.mailFailed\(error\);/g) || []).length, 2);
  for (const job of ['generateScheduledVisits', 'sendVisitReminders', 'sendFlowerOrders']) {
    assert.equal((haldus.match(new RegExp(`await slack\\.itemFailed\\('${job}', e\\)`, 'g')) || []).length, 1, job);
  }
  assert.equal((haldus.match(/await slack\.itemFailed\('sendMaintenanceReminders', e\)/g) || []).length, 3);
});

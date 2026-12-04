// The provider's holiday digest (providerDigestEmail): which skipped schedule dates she was told about, why each
// was skipped, and in which language. docs/plaanid/2026-12-03-pyhade-kiri.md
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../lib/haldus-core');

const TODAY = '2026-12-03';
const xmasA = { date: '2026-12-24', time: '10:00', orderId: 'homeA', reason: 'holiday', holiday: 'Jõululaupäev', customerName: 'Maie Tamm' };
const xmasB = { ...xmasA, orderId: 'homeB', customerName: 'Jaan Kask' };
const takenA = { date: '2026-12-09', time: '11:00', orderId: 'homeA', reason: 'taken', customerName: 'Maie Tamm' };

test('a date the schedule save mailed is not mailed again by the 07:00 run', () => {
  const sent = core.skipNoticesAfter([], [xmasA, takenA], TODAY);
  assert.deepEqual(core.unsentSkips([xmasA, takenA], sent), []);
});

test("another home's date is still mailed after one home's notice", () => {
  const sent = core.skipNoticesAfter([], [xmasA], TODAY);
  assert.deepEqual(core.unsentSkips([xmasA, xmasB], sent), [xmasB]);
});

test('a date without a home is mailed but never remembered', () => {
  const lost = { ...xmasA, orderId: undefined };
  assert.deepEqual(core.unsentSkips([lost], []), [lost]);
  assert.deepEqual(core.skipNoticesAfter([], [lost], TODAY), []);
});

test('a bare date written before this change covers no home and is dropped', () => {
  // Marko 3.12.2026: the first 07:00 run after the deploy sends one corrected digest
  const boxing = { ...xmasA, date: '2026-12-26' };
  assert.deepEqual(core.unsentSkips([xmasA, xmasB, boxing], ['2026-12-24', '2026-12-26']), [xmasA, xmasB, boxing]);
  assert.deepEqual(core.skipNoticesAfter(['2026-12-24', '2026-12-26'], [], TODAY), []);
});

test('the remembered list keeps today and later, once each', () => {
  const sent = ['2026-11-30|homeA', '2026-12-02', '2026-12-03|homeC', '2026-12-24'];
  const next = core.skipNoticesAfter(sent, [xmasA, xmasA, { ...xmasA, date: '2027-01-01' }], TODAY);
  assert.deepEqual(next, ['2026-12-03|homeC', '2026-12-24|homeA', '2027-01-01|homeA']);
  assert.deepEqual(core.skipNoticesAfter(next, [xmasA], TODAY), next, 'telling her again adds nothing');
  assert.deepEqual(core.skipNoticesAfter(undefined, undefined, TODAY), []);
  const many = Array.from({ length: 60 }, (_, i) => ({ ...xmasA, orderId: `home${i}` }));
  assert.equal(core.skipNoticesAfter([], many, TODAY).length, 60, 'no cap: a key cut off would mail its date again');
  assert.deepEqual(core.skipNoticesAfter(['x', 5, null, 'later', '2026-12-24|homeA'], [], TODAY), ['2026-12-24|homeA'], 'only date keys stay');
});

test("one run lists each home's date once", () => {
  assert.deepEqual(core.unsentSkips([xmasA, { ...xmasA }, takenA], []), [xmasA, takenA]);
  assert.deepEqual(core.unsentSkips(undefined, undefined), []);
});

test('a taken time is never grouped as a holiday', () => {
  const later = { date: '2026-12-16', time: '09:00', orderId: 'homeC', reason: 'taken', customerName: 'Olga' };
  const early = { ...xmasB, time: '09:00', customerName: 'Zoe' };
  const groups = core.skipsByReason([later, xmasA, takenA, xmasB, early]);
  assert.deepEqual(groups.holiday.map((s) => s.customerName), ['Zoe', 'Jaan Kask', 'Maie Tamm'], 'by date, time, then name');
  assert.deepEqual(groups.taken.map((s) => s.date), ['2026-12-09', '2026-12-16']);
  assert.deepEqual(core.skipsByReason(undefined), { holiday: [], taken: [] });
});

// The handler and the cron need Firestore, so their shape is pinned here and the run is /verify's.
const src = fs.readFileSync(path.join(__dirname, '../haldus.js'), 'utf8');
const cut = (from, to) => {
  const a = src.indexOf(from);
  const b = src.indexOf(to, a);
  assert.ok(a > 0 && b > a, `${from} … ${to}`);
  return src.slice(a, b);
};

test('syncSchedule says why it left a date out', () => {
  const sync = cut('async function syncSchedule', 'async function rescheduleVisit');
  assert.match(sync, /reason: 'holiday'/);
  assert.match(sync, /reason: 'taken'/);
  assert.match(sync, /if \(busy\.length\) \{ skipped\.push\(\{ orderId, [^}]*reason: 'taken' \}\); continue; \}/, 'the busy branch is the taken one');
  assert.match(sync, /if \(holiday\) \{ skipped\.push\(\{ orderId, [^}]*reason: 'holiday', holiday \}\); continue; \}/, 'the holiday branch is the holiday one');
  assert.equal(sync.split('skipped.push({ orderId, ').length - 1, 2, 'both skips name their home, or every key would be date|undefined');
  assert.doesNotMatch(sync, /aeg on juba võetud/, 'a reason is data, not an Estonian sentence');
});

test('every holiday notice is mailed and remembered in one place', () => {
  assert.equal(src.split('providerDigestEmail(').length - 1, 2, 'the template and its one caller');
  const send = cut('async function sendHolidayDigest', '\n  }\n');
  assert.match(send, /providerDigestEmail\(/);
  assert.match(send, /core\.unsentSkips\(/);
  assert.match(send, /core\.skipNoticesAfter\(/);
  assert.ok(send.indexOf('sendEmail(') > 0 && send.indexOf('sendEmail(') < send.indexOf('runTransaction('), 'remembered only after the mail went');
  assert.match(send, /const sent = await sendEmail\(/);
  assert.match(send, /if \(sent === false\) \{\s*console\.error\([^;]*;\s*return 0;\s*\}/, 'a mail that did not go is not remembered, so the next 07:00 run tries again');
  assert.ok(send.indexOf('if (sent === false)') < send.indexOf('runTransaction('), 'the gate comes before the write');
  assert.equal((send.match(/if \(!\w+\.exists\) return/g) || []).length, 2, 'a deleted provider gets no mail and no write');
  assert.match(send, /tx\.update\(/);
  assert.match(send, /\n    await db\.runTransaction\(/, 'every path remembers, not only the 07:00 run');
  assert.match(send, /core\.skipNoticesAfter\(doc\.data\(\)\.holidayNoticesSent, fresh, todayTallinnStr\(\)\)/, 'merged into the list as stored now');
  assert.match(send, /fresh = core\.unsentSkips\(items, current\.holidayNoticesSent\)/, 'checked against the fresh doc');
  assert.doesNotMatch(send, /\.set\(|merge/, 'update only, so a deleted provider doc is never recreated');
  assert.match(cut("'POST /api/haldus/schedule'", "'POST /api/haldus/visits'"), /try \{\s*await sendHolidayDigest\(provider, [^\n]*\n\s*\} catch \(e\) \{\s*console\.error\(/, 'a failed digest leaves the saved schedule saved');
  assert.match(cut('const generateScheduledVisits = functions', 'const sendFlowerOrdersJob'), /sendHolidayDigest\([^;]*onlyUnsent: true/);
});

test('sendEmail says whether the mail went', () => {
  const index = fs.readFileSync(path.join(__dirname, '../index.js'), 'utf8');
  const a = index.indexOf('async function sendEmail(');
  assert.ok(a > 0, 'sendEmail is in index.js');
  const fn = index.slice(a, index.indexOf('\n}\n', a));
  assert.doesNotMatch(fn, /return;/, 'every exit says true or false');
  assert.match(fn, /includes\('@'\)\) \{[^}]*return false;/, 'no recipient: false');
  // Cut to its own block: a lazy match over the whole function would reach the success branch's return true
  const noKey = fn.slice(fn.indexOf('if (!getResend())'), fn.indexOf('\n  try {'));
  assert.ok(noKey.startsWith('if (!getResend())'), 'the no-key branch comes before the Resend try');
  assert.match(noKey, /return true;\s*\}\s*$/, 'kept in mail where Resend is not configured: true');
  assert.match(fn, /if \(error\) \{[\s\S]*?return false;\s*\} else \{[\s\S]*?return true;\s*\}/, 'Resend rejected: false, accepted: true');
  assert.match(fn, /\} catch \(error\) \{[\s\S]*?return false;\s*\}$/, 'a send that threw: false');
});

test("one provider's failed digest does not stop the others", () => {
  const cron = cut('const generateScheduledVisits = functions', 'const sendFlowerOrdersJob');
  const loop = cron.slice(cron.indexOf('Object.entries(digest)'));
  const body = loop.slice(0, loop.indexOf('\n      }\n'));
  assert.match(body, /try \{[^}]*await sendHolidayDigest\(/);
  assert.match(body, /\} catch \(e\) \{\s*console\.error\(`generateScheduledVisits: holiday digest failed for \$\{providerId\}`, e\);/);
  assert.doesNotMatch(body, /\bthrow\b|\bbreak\b|\breturn\b/, 'the loop goes on to the next provider');
});

test("the holiday digest is written in the provider's language", () => {
  const mail = cut('function providerDigestEmail', '\n  }\n');
  assert.match(mail, /const lang = core\.langOf\(provider\)/);
  assert.match(mail, /core\.skipsByReason\(/);
  assert.match(mail, /formatWhen\(/, 'the shared formatDate falls back to Estonian for ru');
  assert.doesNotMatch(mail, /'et'\)/, 'no frame or date pinned to Estonian');
  const texts = mail.split('\n').filter((line) => /\bet: '/.test(line));
  assert.equal(texts.length, 8, 'subject, title, intro, two labels, two next steps and the button');
  assert.match(mail, /group\(holiday, core\.pick\(\{ et: 'Riigipüha'/, 'holidays under the holiday label');
  assert.match(mail, /group\(taken, core\.pick\(\{ et: 'Aeg on juba võetud'/, 'taken times under their own label');
  assert.match(mail, /t\(lang\)\.hello\(/, 'the greeting too');
  assert.doesNotMatch(mail, /\.holiday\b/, 'the row names no holiday: the names exist only in Estonian (decision 2)');
  assert.match(mail, /\blang,?\s*\),\s*\};\s*$/, 'the frame and its footer get her language');
  assert.match(cut('function providerWrap(', '\n  }\n'), /,\s*lang,?\s*\);\s*$/, 'providerWrap passes the language on');
  for (const line of texts) assert.match(line, /\ben: '.+', ru: '.+'/, line.trim());
});

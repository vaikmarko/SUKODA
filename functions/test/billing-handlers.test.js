/**
 * The provider plan handlers and Stripe callbacks of functions/haldus.js, run as they are against an in-memory
 * Firestore and a fake Stripe: one paid plan per provider, a switch only on a confirmed request. Also the household's
 * invite link, which ties a home to a desk only after that desk has signed in, and the desk's sessions, one per device.
 * Nothing here talks to the network.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const crypto = require('crypto');
const TREE = path.join(__dirname, '..');

// CI runs the tests without the functions' node_modules (.github/workflows/ci.yml), so the one package haldus.js
// loads at start is replaced there by the few values these handlers write. Locally the real package is used.
try { require.resolve('firebase-admin/firestore', { paths: [TREE] }); } catch (_) {
  const Module = require('module');
  const load = Module._load;
  const stamp = (ms) => ({ toMillis: () => ms, toDate: () => new Date(ms) });
  Module._load = function (request, ...rest) {
    if (request !== 'firebase-admin/firestore') return load.call(this, request, ...rest);
    return {
      Timestamp: { fromMillis: stamp, fromDate: (d) => stamp(d.getTime()), now: () => stamp(Date.now()) },
      FieldValue: { serverTimestamp: () => stamp(Date.now()), delete: () => undefined, increment: (n) => n, arrayUnion: (...elements) => ({ methodName: 'FieldValue.arrayUnion', elements }) },
    };
  };
}
const createHaldus = require(path.join(TREE, 'haldus.js'));
// A field patched with FieldValue.delete() leaves the stored row, as in Firestore
const { FieldValue: FV } = require('firebase-admin/firestore');
const deletes = (v) => v === undefined || (v && typeof v.isEqual === 'function' && v.isEqual(FV.delete()));
// FieldValue.arrayUnion() adds to the stored array, as in Firestore, so a request's thread can be read back
const unionOf = (v) => (v && v.methodName === 'FieldValue.arrayUnion' && Array.isArray(v.elements) ? v.elements : null);

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const HOME = 'real home lookup';
const TOKEN = 'x'.repeat(40);

function makeDb(seed) {
  const cols = { providers: new Map(Object.entries(seed)) };
  const col = (name) => {
    if (!cols[name]) cols[name] = new Map();
    const m = cols[name];
    const newId = () => crypto.randomBytes(15).toString('base64').replace(/[^A-Za-z0-9]/g, 'a').slice(0, 20);
    const docRef = (id = newId()) => ({
      id,
      path: `${name}/${id}`,
      async get() { return { exists: m.has(id), id, ref: docRef(id), data: () => m.get(id) }; },
      async update(patch) {
        const row = { ...m.get(id), ...patch };
        for (const [k, v] of Object.entries(patch)) {
          if (deletes(v)) delete row[k];
          else if (unionOf(v)) row[k] = [...((m.get(id) || {})[k] || []), ...unionOf(v)];
        }
        m.set(id, row);
      },
      async set(v, opts) {
        if (opts && opts.merge) { if (!m.has(id)) m.set(id, {}); await this.update(v); } else m.set(id, v);
      },
      async delete() { m.delete(id); },
    });
    // A dotted field reads a nested value, and 'in' and 'array-contains' match as in Firestore (findLoginTarget uses both).
    // A range compares moments, so the night jobs' windows read what Firestore would.
    const field = (d, f) => f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), d);
    const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : v);
    const RANGE = { '>=': (a, b) => a >= b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '<': (a, b) => a < b };
    const matches = (d, [f, op, v]) => {
      if (RANGE[op]) { const a = ms(field(d, f)); return a != null && RANGE[op](a, ms(v)); }
      return op === 'in' ? v.includes(field(d, f)) : op === 'array-contains' ? (field(d, f) || []).includes(v) : field(d, f) === v;
    };
    // select() hands back only the named paths, as Firestore does, so a field missing from the list shows in a test
    const pickFields = (d, fields) => {
      const out = {};
      for (const f of fields) {
        const v = field(d, f);
        if (v === undefined) continue;
        const keys = f.split('.');
        const last = keys.pop();
        keys.reduce((o, k) => (o[k] = o[k] || {}), out)[last] = v;
      }
      return out;
    };
    // orderBy('__name__'), startAfter(doc) and limit(n) page as Firestore does; other orders keep the stored order
    const query = (preds, opts = {}) => ({
      where(f, op, v) { return query([...preds, [f, op, v]], opts); },
      limit(n) { return query(preds, { ...opts, limit: n }); },
      orderBy(f) { return f === '__name__' ? query(preds, { ...opts, byId: true }) : this; },
      startAfter(doc) { return query(preds, { ...opts, after: doc.id }); },
      select(...fields) { return query(preds, { ...opts, fields }); },
      // count() as an aggregate query answers it: the number of matching documents (the growth counts read three)
      count() { const q = this; return { async get() { const snap = await q.get(); return { data: () => ({ count: snap.size }) }; } }; },
      async get() {
        let rows = [...m.entries()].filter(([, d]) => preds.every((p) => matches(d, p)));
        if (opts.byId) rows.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
        if (opts.after != null) rows = rows.filter(([id]) => id > opts.after);
        if (opts.limit != null) rows = rows.slice(0, opts.limit);
        const docs = rows.map(([id, d]) => ({ id, data: () => (opts.fields ? pickFields(d, opts.fields) : d), get: (f) => field(d, f), ref: docRef(id) }));
        return { empty: !docs.length, size: docs.length, docs };
      },
    });
    const add = async (v) => { const id = newId(); m.set(id, v); return docRef(id); };
    return { doc: docRef, where: (f, op, v) => query([[f, op, v]]), select: (...fields) => query([], { fields }), add };
  };
  // A transaction reads and writes straight through: one request at a time, so nothing interleaves here
  // One at a time, as Firestore's own end up when they meet on the same document
  let turn = Promise.resolve();
  const runTransaction = (fn) => (turn = turn.catch(() => {}).then(() => fn({ get: (ref) => ref.get(), update: (ref, patch) => ref.update(patch), set: (ref, v, opts) => ref.set(v, opts), delete: (ref) => ref.delete() })));
  const batch = () => { const ops = []; return { delete(ref) { ops.push(() => ref.delete()); }, update(ref, patch) { ops.push(() => ref.update(patch)); }, async commit() { for (const op of ops) await op(); } }; };
  return { collection: col, runTransaction, batch, _cols: cols };
}

function makeStripe(log) {
  let n = 0;
  const subs = new Map();
  return {
    _subs: subs,
    prices: { async list({ lookup_keys }) { return { data: [{ id: 'price_' + lookup_keys[0], lookup_key: lookup_keys[0] }] }; } },
    customers: { async create() { log.push('customers.create'); return { id: 'cus_1' }; } },
    checkout: { sessions: { _all: [], async create(params, opts) {
      n += 1;
      log.push(`sessions.create #${n} plan=${params.metadata.plan}`);
      const cs = { id: 'cs_' + n, status: 'open', url: 'https://checkout.stripe.test/cs_' + n, metadata: params.metadata };
      this._all.push(cs); return cs;
    }, async list() { log.push('sessions.list'); return { data: this._all.filter((c) => c.status === 'open') }; },
       async expire(id) { log.push('sessions.expire ' + id); if (this._failExpire) throw new Error('This session is being paid'); this._all.find((c) => c.id === id).status = 'expired'; } } },
    subscriptions: {
      async retrieve(id) { return subs.get(id); },
      async update(id, patch) {
        log.push(`subscriptions.update ${id} ${JSON.stringify(patch)}`);
        const s = subs.get(id);
        if (patch.items) s.items.data[0].price = { id: patch.items[0].price, lookup_key: patch.items[0].price.replace(/^price_/, '') };
        if ('cancel_at_period_end' in patch) s.cancel_at_period_end = patch.cancel_at_period_end;
        return s;
      },
      async list() { log.push('subscriptions.list'); return { data: [...subs.values()] }; },
      async cancel(id) { log.push('subscriptions.cancel ' + id); subs.get(id).status = 'canceled'; return subs.get(id); },
    },
  };
}

const onReq = { https: { onRequest: (f) => f }, pubsub: { schedule: () => ({ timeZone: () => ({ onRun: (f) => f }) }) }, firestore: { document: () => ({ onCreate: (f) => f, onWrite: (f) => f, onUpdate: (f) => f }) } };
const functions = { runWith: () => ({ region: () => onReq }) };

function boot(provider, { client = null, orders = {}, deps = {} } = {}) {
  const log = [];
  const mails = [];
  const db = makeDb({ p1: { email: 'mari@example.com', name: 'Mari', sessionTokenHash: sha256(TOKEN), ...provider } });
  db._cols.orders = new Map(Object.entries(orders));
  const stripe = makeStripe(log);
  const haldus = createHaldus({
    functions, admin: {}, db, cors: (req, res, next) => next(), SECRETS: [], checkRateLimit: () => true,
    // client HOME runs the real home lookup (haldus.authenticateHome), any other value is what the stub signs in
    authenticateAdmin: async () => null, authenticateClient: client === HOME ? (req) => haldus.authenticateHome(req) : async () => client,
    sendEmail: async (m) => { log.push('mail: ' + m.subject); mails.push(m); }, sendClientMagicLink: async () => {},
    getStripe: () => stripe, formatDate: () => '', formatTime: () => '', tallinnLocalDateTimeToISOString: () => '', tallinnParts: () => ({}),
    escapeHtml: (s) => String(s), NOTIFICATION_EMAIL: 'x@example.com',
    ...deps,
  });
  async function call(pathname, body, headers = {}, fn = 'haldusApi', method = 'POST') {
    const out = {};
    const res = { headersSent: false, status(c) { out.status = c; return this; }, json(b) { out.body = b; this.headersSent = true; return this; } };
    await new Promise((resolve) => {
      const r = haldus.functions[fn]({ method, path: pathname, body, headers: { authorization: 'Bearer ' + TOKEN, ...headers } }, res);
      // the router resolves inside cors(); poll for the answer
      const t = setInterval(() => { if (res.headersSent) { clearInterval(t); resolve(r); } }, 2);
    });
    return out;
  }
  const row = () => { const p = db._cols.providers.get('p1'); return { plan: p.plan, planSubscriptionId: p.planSubscriptionId, planStatus: p.planStatus }; };
  return { haldus, stripe, db, log, mails, call, row };
}

const newSub = (stripe, id, lookup, status = 'active') => {
  const s = { id, status, cancel_at_period_end: false, current_period_end: 1800000000, metadata: { kind: 'provider_plan', providerId: 'p1', plan: lookup === otherKey ? 'team' : 'pro' }, items: { data: [{ id: 'si_' + id, price: { id: 'price_' + lookup, lookup_key: lookup } }] } };
  stripe._subs.set(id, s);
  return s;
};

const core = require('../lib/haldus-core.js');
const proKey = core.PROVIDER_PLANS.pro.lookupKey;
// One paid plan is sold (Marko 9.12.2026). A paid plan that is not Pro stands for a row Stripe set some other way
const otherKey = 'sukoda_provider_team_monthly';
const oldProKey = 'sukoda_provider_pro_monthly';
const checkout = (b, body) => b.call('/api/haldus/billing/checkout', body);
const count = (b, word) => b.log.filter((l) => l.startsWith(word)).length;

test('a second press opens the same payment page; a page opened with other terms is closed before a new one opens', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  const first = await checkout(b, { plan: 'pro' });
  const again = await checkout(b, { plan: 'pro' });
  assert.equal(again.body.url, first.body.url);
  assert.equal(count(b, 'sessions.create'), 1);
  // One paid plan since 10.12.2026: a page from before a price change is the "other" page now
  b.stripe.checkout.sessions._all[0].metadata.terms = 'old';
  const other = await checkout(b, { plan: 'pro' });
  assert.notEqual(other.body.url, first.body.url);
  assert.deepEqual(b.stripe.checkout.sessions._all.map((c) => c.status), ['expired', 'open']);
});

test('a page that cannot be closed may be the one being paid, so no second page opens next to it', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  await checkout(b, { plan: 'pro' });
  b.stripe.checkout.sessions._failExpire = true;
  b.stripe.checkout.sessions._all[0].metadata.terms = 'old';
  const r = await checkout(b, { plan: 'pro' });
  assert.equal(r.status, 409);
  assert.deepEqual(Object.keys(r.body.error), core.LANGS);
  assert.equal(count(b, 'sessions.create'), 1);
});

test('a plan already paid at Stripe is taken over before the webhook lands: no second payment page, no second subscription', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  await checkout(b, { plan: 'pro' });
  newSub(b.stripe, 'sub_A', proKey);
  b.stripe.checkout.sessions._all[0].status = 'complete';
  const r = await checkout(b, { plan: 'pro' });
  assert.deepEqual(r.body, { success: true, active: true, plan: 'pro' });
  assert.deepEqual(b.row(), { plan: 'pro', planSubscriptionId: 'sub_A', planStatus: 'active' });
  assert.equal(count(b, 'sessions.create'), 1);
  // Past due is taken over too, but the desk is not told the payment went through
  const late = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  newSub(late.stripe, 'sub_A', proKey, 'past_due');
  assert.equal((await checkout(late, { plan: 'pro' })).body.active, false);
});

test('a paid plan is switched only on a confirmed request, and nothing is written at Stripe before the yes', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'team', planSubscriptionId: 'sub_A', planStatus: 'active' });
  newSub(b.stripe, 'sub_A', otherKey);
  for (const body of [{ plan: 'pro' }, { plan: 'pro', confirm: 'true' }]) {
    const r = await checkout(b, body);
    assert.deepEqual([r.status, r.body.code], [409, 'CONFIRM_SWITCH']);
  }
  assert.equal(count(b, 'subscriptions.update'), 0);
  assert.equal(b.row().plan, 'team');
  const yes = await checkout(b, { plan: 'pro', confirm: true });
  assert.deepEqual([yes.body.switched, b.row().plan, count(b, 'subscriptions.update')], [true, 'pro', 1]);
  // Taken over and then another paid plan asked without a yes: the same question
  const stale = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  newSub(stale.stripe, 'sub_A', otherKey);
  assert.equal((await checkout(stale, { plan: 'pro' })).body.code, 'CONFIRM_SWITCH');
});

test('only the subscription the provider is on moves the plan; a second live one keeps the plan when the first ends', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'pro', planSubscriptionId: 'sub_A', planStatus: 'active' });
  newSub(b.stripe, 'sub_A', proKey);
  await b.haldus.billing.onSubscriptionUpdate({ id: 'sub_OLD', status: 'canceled', metadata: { providerId: 'p1' } });
  await b.haldus.billing.onSubscriptionUpdate({ ...newSub(b.stripe, 'sub_B', otherKey), status: 'active' });
  assert.deepEqual(b.row(), { plan: 'pro', planSubscriptionId: 'sub_A', planStatus: 'active' }, 'news about another subscription changes nothing');
  // The followed one ends while sub_B still bills: the row follows sub_B, no „plan ended“ mail
  b.stripe._subs.get('sub_A').status = 'canceled';
  await b.haldus.billing.onSubscriptionUpdate(b.stripe._subs.get('sub_A'));
  assert.deepEqual(b.row(), { plan: 'team', planSubscriptionId: 'sub_B', planStatus: 'active' });
  assert.equal(count(b, 'mail:'), 0);
  // The last one ends: Free, and the mail goes out
  b.stripe._subs.get('sub_B').status = 'canceled';
  await b.haldus.billing.onSubscriptionUpdate(b.stripe._subs.get('sub_B'));
  assert.deepEqual([b.row().plan, b.row().planSubscriptionId, count(b, 'mail:')], ['free', null, 1]);
  // A row that waits on an unfinished subscription is not handed a foreign ended one
  const waiting = boot({ stripeCustomerId: 'cus_1', plan: 'free', planSubscriptionId: 'sub_X', planStatus: 'incomplete' });
  await waiting.haldus.billing.onSubscriptionUpdate({ id: 'sub_Y', status: 'canceled', metadata: { providerId: 'p1', plan: 'team' } });
  assert.equal(waiting.row().planSubscriptionId, 'sub_X');
});

test('the plan errors read in three languages', async () => {
  const b = boot({ plan: 'free' });
  for (const r of [await b.call('/api/haldus/billing/resume', {}), await checkout(b, { plan: 'gold' })]) {
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.error), core.LANGS);
  }
});

test('a desk on the old 19 € Pro price still reads as Pro and moves to the 9 € price without a question', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  newSub(b.stripe, 'sub_A', oldProKey);
  const r = await checkout(b, { plan: 'pro' });
  assert.deepEqual([r.status, b.row().plan], [200, 'pro']);
  const again = await checkout(b, { plan: 'pro' });
  assert.equal(again.body.switched, true);
  assert.equal(b.stripe._subs.get('sub_A').items.data[0].price.lookup_key, proKey);
  assert.equal(count(b, 'sessions.create'), 0);
});

// ── The household's invite link ──
const home = () => ({ status: 'paid', customer: { email: 'kati@example.com', name: 'Kati' } });
const owner = (order) => ({ orderId: 'o1', order, viewer: { primary: true, email: 'kati@example.com' } });
const invites = (b) => [...(b.db._cols.partnerInvites || new Map()).entries()];

test('the home\'s owner gets one link per role in their language; nobody else gets one, and no mail goes out', async () => {
  const order = home();
  const b = boot({ status: 'disabled' }, { client: owner(order), orders: { o1: order } });
  const first = await b.call('/api/haldus/invite-partner', { role: 'pets', lang: 'ru' });
  assert.match(first.body.url, /\?alusta&kutse=[A-Za-z0-9]{20}&role=pets&lang=ru$/);
  const again = await b.call('/api/haldus/invite-partner', { role: 'pets', lang: 'ru' });
  assert.equal(again.body.url, first.body.url, 'pressing again shares the same link');
  assert.equal(invites(b).length, 1);
  const [, inv] = invites(b)[0];
  assert.deepEqual([inv.via, inv.orderId, inv.partnerEmail, inv.role], ['link', 'o1', '', 'pets']);
  assert.equal(count(b, 'mail:'), 0);
  // A member of the household is not the owner: a sentence in three languages, no link
  const member = boot({ status: 'disabled' }, { client: { orderId: 'o1', order, viewer: { primary: false, email: 'jaan@example.com' } } });
  const no = await member.call('/api/haldus/invite-partner', { role: 'pets' });
  assert.equal(no.status, 403);
  assert.deepEqual(Object.keys(no.body.error), core.LANGS);
  assert.equal(invites(member).length, 0);
});

test('a signed-in desk takes the link once; a typed e-mail at signup takes nothing', async () => {
  const order = home();
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  const url = (await b.call('/api/haldus/invite-partner', { role: 'cleaning', lang: 'et' })).body.url;
  const kutse = url.match(/kutse=([A-Za-z0-9]{20})/)[1];
  // Signup only carries the code on to the sign-in link
  const signup = await b.call('/api/haldus/signup', { email: 'vale@example.com', name: 'Vale', kutse, services: ['cleaning'] });
  assert.equal(signup.status, 200, JSON.stringify(signup.body));
  assert.equal(b.db._cols.partnerInvites.get(kutse).partnerEmail, '', 'a typed e-mail does not take the invite');
  // Mari signs in on her desk and opens the link
  const r = await b.call('/api/haldus/invites/claim', { kutse });
  assert.deepEqual(r.body, { linked: true });
  assert.deepEqual([order.providerId, order.providerName], [undefined, undefined], 'the seed object is not the stored row');
  const row = b.db._cols.orders.get('o1');
  assert.deepEqual([row.providerId, row.providerName], ['p1', 'Mari']);
  assert.equal(b.db._cols.partnerInvites.get(kutse).partnerEmail, 'mari@example.com');
  // A taken link ties nothing more, even once the home has nobody in that role again
  b.db._cols.orders.set('o1', { ...row, providerId: '' });
  assert.deepEqual((await b.call('/api/haldus/invites/claim', { kutse })).body, { linked: false });
  assert.equal(b.db._cols.orders.get('o1').providerId, '');
});

test('an invite link older than 30 days, already taken or not a link ties nothing', async () => {
  const now = new Date('2026-12-09T10:00:00Z');
  const at = (days) => ({ toMillis: () => now.getTime() - days * 86400000 });
  const inv = { via: 'link', verifiedOwner: true, orderId: 'o1', partnerEmail: '', createdAt: at(10) };
  assert.equal(core.linkInviteOpen(inv, now), true);
  assert.equal(core.linkInviteOpen({ ...inv, createdAt: at(31) }, now), false);
  assert.equal(core.linkInviteOpen({ ...inv, claimedAt: at(1) }, now), false);
  assert.equal(core.linkInviteOpen({ ...inv, partnerEmail: 'x@example.com' }, now), false);
  assert.equal(core.linkInviteOpen({ ...inv, via: 'email' }, now), false);
  assert.equal(core.linkInviteOpen({ ...inv, createdAt: null }, now), false);
});

test('the invite route mails nobody: no sign-in gets 401, the owner gets the link even with an e-mail typed (Marko 9.12.2026)', async () => {
  const b = boot({});
  const stranger = await b.call('/api/haldus/invite-partner', { partnerEmail: 'tiina@example.com', email: 'kati@example.com', name: 'Kati', lang: 'et' }, { authorization: '' });
  assert.equal(stranger.status, 401);
  assert.deepEqual([b.mails.length, invites(b).length], [0, 0]);
  // An old cached page of the owner's app may still send an address: the link comes back and nothing is mailed
  const order = home();
  const o = boot({}, { client: owner(order), orders: { o1: order } });
  const r = await o.call('/api/haldus/invite-partner', { partnerEmail: 'tiina@example.com', role: 'cleaning', lang: 'en' });
  assert.match(r.body.url, /\?alusta&kutse=[A-Za-z0-9]{20}&role=cleaning&lang=en$/);
  assert.equal(o.mails.length, 0);
  assert.deepEqual(invites(o).map(([, inv]) => inv.partnerEmail), ['']);
});

test('a household\'s link ties its home even to a desk that already has five homes (Marko 9.12.2026)', async () => {
  const order = home();
  const five = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [`h${n}`, { status: 'paid', providerId: 'p1', customer: { email: `h${n}@example.com` } }]));
  const b = boot({ plan: 'free' }, { client: owner(order), orders: { o1: order, ...five } });
  const kutse = (await b.call('/api/haldus/invite-partner', { role: 'cleaning', lang: 'et' })).body.url.match(/kutse=([A-Za-z0-9]{20})/)[1];
  assert.deepEqual((await b.call('/api/haldus/invites/claim', { kutse })).body, { linked: true });
  assert.equal(b.db._cols.orders.get('o1').providerId, 'p1');
});

test('a home handed over to a new owner drops the old owner\'s unused links', async () => {
  const order = home();
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  const url = (await b.call('/api/haldus/invite-partner', { role: 'pets', lang: 'et' })).body.url;
  const kutse = url.match(/kutse=([A-Za-z0-9]{20})/)[1];
  const r = await b.call('/api/me/handover', { confirm: true, name: 'Uus Omanik', email: 'uus@example.com' }, {}, 'portalExtrasApi');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(b.db._cols.partnerInvites.has(kutse), false);
  assert.deepEqual((await b.call('/api/haldus/invites/claim', { kutse })).body, { linked: false });
  assert.equal(b.db._cols.orders.get('o1').petcareId, undefined);
});

// ── The desk's sessions: one per device (Marko 9.12.2026) ──
const bearer = (tok) => ({ authorization: 'Bearer ' + tok });
// Every desk route answers 401 to a token that is not signed in; this one changes nothing for an empty body
const signedIn = async (b, tok) => (await b.call('/api/haldus/invites/claim', {}, bearer(tok))).status === 200;
const sessions = (b) => [...(b.db._cols.providerSessions || new Map()).keys()];
async function codeSignIn(b, email = 'mari@example.com') {
  await b.db.collection('loginCodes').doc(sha256(email)).set({ codeHash: core.hashLoginCode(email, '123456'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'desk' });
  const r = await b.call('/api/haldus/login/verify', { email, code: '123456', app: 'desk' }, { authorization: '' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}

test('two devices sign in with a code and both stay signed in, next to the session from before', async () => {
  const b = boot({});
  const phone = await codeSignIn(b);
  const laptop = await codeSignIn(b);
  assert.deepEqual(sessions(b).sort(), [phone, laptop, TOKEN].map(sha256).sort(), 'each sign-in made its own session');
  for (const tok of [phone, laptop, TOKEN]) assert.equal(await signedIn(b, tok), true);
  // Transition for one release: the old field holds the newest token, for code from before this release
  assert.equal(b.db._cols.providers.get('p1').sessionTokenHash, sha256(laptop));
});

test('a sign-in link from the mail is its own session and opening it extends only that one', async () => {
  const b = boot({});
  const laptop = await codeSignIn(b);
  const before = b.db._cols.providerSessions.get(sha256(laptop)).expiresAt.toMillis();
  await b.call('/api/haldus/magic-link', { email: 'mari@example.com' }, { authorization: '' });
  const link = b.mails.at(-1).html.match(/token=([0-9a-f]{64})/)[1];
  const day = 86400000;
  b.db._cols.providerSessions.get(sha256(link)).expiresAt = new Date(Date.now() + day);
  const r = await b.call('/api/haldus/auth/validate', { token: link }, { authorization: '' });
  assert.deepEqual([r.status, r.body.token, r.body.provider.id], [200, link, 'p1']);
  assert.ok(b.db._cols.providerSessions.get(sha256(link)).expiresAt.toMillis() > Date.now() + 80 * day, 'the link\'s own session runs 90 days again');
  assert.equal(await signedIn(b, laptop), true);
  assert.equal(b.db._cols.providerSessions.get(sha256(laptop)).expiresAt.toMillis(), before);
});

test('a device session past its date, or of a desk suspended outside the admin, lets nobody in', async () => {
  const b = boot({});
  const phone = await codeSignIn(b);
  const laptop = await codeSignIn(b);
  b.db._cols.providerSessions.get(sha256(phone)).expiresAt = new Date(Date.now() - 1000);
  assert.equal(await signedIn(b, phone), false);
  assert.equal((await b.call('/api/haldus/auth/validate', { token: phone }, { authorization: '' })).status, 401);
  assert.equal(await signedIn(b, laptop), true);
  // The status alone closes every device, even with its session still stored
  b.db._cols.providers.set('p1', { ...b.db._cols.providers.get('p1'), status: 'disabled' });
  assert.ok(b.db._cols.providerSessions.has(sha256(laptop)));
  assert.equal(await signedIn(b, laptop), false);
});

test('signing up with an e-mail that already has a desk sends only the sign-in code and touches no session', async () => {
  const b = boot({ lang: 'ru' });
  const laptop = await codeSignIn(b);
  const row = { ...b.db._cols.providers.get('p1') };
  const held = sessions(b);
  const r = await b.call('/api/haldus/signup', { email: 'Mari@Example.com', name: 'Mari', lang: 'et', kutse: 'A'.repeat(20) }, { authorization: '' });
  assert.deepEqual(r.body, { sent: true, codeSent: true, existing: true });
  assert.deepEqual(b.db._cols.providers.get('p1'), row, 'the desk is not written');
  assert.equal(b.db._cols.providers.size, 1);
  assert.deepEqual(sessions(b), held);
  for (const tok of [laptop, TOKEN]) assert.equal(await signedIn(b, tok), true);
  assert.equal(b.mails.length, 1);
  assert.match(b.mails[0].subject, /Код для входа/, 'in the desk\'s own language');
  assert.doesNotMatch(b.mails[0].html, /token=/);
  assert.equal(b.db._cols.loginCodes.get(sha256('mari@example.com')).audience, 'desk');
});

test('the code from signing up opens the desk, also for an e-mail that has a paid home too', async () => {
  // The mail carries only the code now, so the code is the one way in: it opens the door it was made for
  const b = boot({}, { orders: { h1: { status: 'paid', type: 'subscription', customer: { email: 'mari@example.com' }, paidAt: new Date() } } });
  await b.call('/api/haldus/signup', { email: 'mari@example.com', name: 'Mari', lang: 'et' }, { authorization: '' });
  const code = b.mails.at(-1).html.match(/letter-spacing:0\.12em;">(\d{6})</)[1];
  const r = await b.call('/api/haldus/login/verify', { email: 'mari@example.com', code, app: 'desk' }, { authorization: '' });
  assert.deepEqual([r.status, r.body.desk], [200, true], JSON.stringify(r.body));
  assert.equal(await signedIn(b, r.body.token), true);
  // A code asked at the home's door still opens the home, as before
  const home = boot({}, { orders: { h1: { status: 'paid', type: 'subscription', customer: { email: 'mari@example.com' }, paidAt: new Date() } } });
  await home.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  assert.equal(home.db._cols.loginCodes.get(sha256('mari@example.com')).audience, 'home');
});

test('logging out one device keeps the others, and the old field cannot bring that session back', async () => {
  const b = boot({});
  const phone = await codeSignIn(b);
  const laptop = await codeSignIn(b);
  assert.equal((await b.call('/api/haldus/logout', {}, bearer(laptop))).status, 200);
  assert.equal(await signedIn(b, laptop), false);
  assert.equal(b.db._cols.providers.get('p1').sessionTokenHash, undefined);
  for (const tok of [phone, TOKEN]) assert.equal(await signedIn(b, tok), true);
  assert.equal((await b.call('/api/haldus/logout', {}, bearer(laptop))).status, 401);
});

test('logout-all, a suspension and a deleted account end every session of the desk', async () => {
  const all = boot({});
  const phone = await codeSignIn(all);
  assert.equal((await all.call('/api/haldus/logout-all', {}, bearer(phone))).status, 200);
  for (const tok of [phone, TOKEN]) assert.equal(await signedIn(all, tok), false);
  assert.deepEqual(sessions(all), []);

  // Suspended in the admin and opened again: no old device comes back
  const held = boot({});
  const tablet = await codeSignIn(held);
  const admin = (body) => held.call('/api/admin/providers/update', { providerId: 'p1', ...body }, {}, 'adminProvidersApi');
  assert.equal((await admin({ status: 'disabled' })).status, 200);
  assert.deepEqual(sessions(held), []);
  await admin({ status: 'active' });
  for (const tok of [tablet, TOKEN]) assert.equal(await signedIn(held, tok), false);

  const gone = boot({});
  const laptop = await codeSignIn(gone);
  await gone.db.collection('loginCodes').doc(sha256('delete:mari@example.com')).set({ codeHash: core.hashLoginCode('mari@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  assert.equal((await gone.call('/api/haldus/account/delete', { code: '654321' }, bearer(laptop))).status, 200);
  assert.deepEqual([gone.db._cols.providers.has('p1'), sessions(gone)], [false, []]);
});

test('a token from before sessions per device keeps working and moves over on first use; an expired one does not', async () => {
  const b = boot({ sessionTokenExpiresAt: new Date(Date.now() + 86400000) });
  assert.deepEqual(sessions(b), []);
  assert.equal(await signedIn(b, TOKEN), true);
  assert.deepEqual(sessions(b), [sha256(TOKEN)]);
  assert.equal(b.db._cols.providerSessions.get(sha256(TOKEN)).providerId, 'p1');
  // The same token is found in the new collection once the old field holds another device
  b.db._cols.providers.set('p1', { ...b.db._cols.providers.get('p1'), sessionTokenHash: sha256('y'.repeat(40)) });
  assert.equal(await signedIn(b, TOKEN), true);
  const old = boot({ sessionTokenExpiresAt: new Date(Date.now() - 1000) });
  assert.equal(await signedIn(old, TOKEN), false);
  assert.deepEqual(sessions(old), []);
});

test('only issueProviderToken writes the old session field; the old slots are read only by the two lookups', () => {
  const src = require('fs').readFileSync(path.join(TREE, 'haldus.js'), 'utf8');
  const body = (name) => { const at = src.indexOf(`async function ${name}(`); return src.slice(at, src.indexOf('\n  }\n', at)); };
  assert.equal(src.match(/\.update\(\{ sessionTokenHash: hash/g).length, 1, 'the desk only: a home gets a device session (plan 2026-12-10-mobiilirakendus, lõik 2)');
  assert.match(body('issueProviderToken'), /providerRef\.update\(\{ sessionTokenHash: hash/);
  assert.equal(src.match(/collection\('providers'\)\.where\('sessionTokenHash'/g).length, 1);
  assert.match(body('findProviderSession'), /collection\('providers'\)\.where\('sessionTokenHash'/);
  // The home's old slot is read in one place, which moves it into a device session; index.js reads no session itself
  assert.equal(src.match(/collection\('orders'\)\.where\('sessionTokenHash'/g).length, 2);
  assert.equal(body('moveOwnerSlot').match(/collection\('orders'\)\.where\('sessionTokenHash'/g).length, 2);
  const index = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  assert.equal((index.match(/where\('sessionTokenHash'/g) || []).length, 0);
  assert.equal((index.match(/portalSessions'\)\.doc\([^)]*\)\.set\(/g) || []).length, 1, 'index.js writes a member session; an owner session is haldus.issueOwnerSession');
});

// ── Time zone and country of a desk and its homes (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 2) ──
const providerByEmail = (b, email) => [...b.db._cols.providers.values()].find((p) => p.email === email);

test('a new desk keeps the browser\'s time zone and the country it names; an unknown zone writes nothing', async () => {
  const b = boot({});
  const madrid = await b.call('/api/haldus/signup', { email: 'lucia@example.com', name: 'Lucía', lang: 'en', timeZone: 'Europe/Madrid' }, { authorization: '' });
  assert.equal(madrid.status, 200, JSON.stringify(madrid.body));
  const lucia = providerByEmail(b, 'lucia@example.com');
  assert.deepEqual([lucia.timeZone, lucia.country], ['Europe/Madrid', 'ES']);
  await b.call('/api/haldus/signup', { email: 'mars@example.com', name: 'Mars', lang: 'en', timeZone: 'Mars/Base' }, { authorization: '' });
  const mars = providerByEmail(b, 'mars@example.com');
  assert.ok(mars, 'the desk is made');
  assert.deepEqual(['timeZone' in mars, 'country' in mars], [false, false], 'nothing stored is Tallinn and Estonia');
  // A browser that hides its zone (Firefox with fingerprinting protection, Tor) says UTC from Tallinn: no zone is written
  await b.call('/api/haldus/signup', { email: 'hidden@example.com', name: 'Hidden', lang: 'et', timeZone: 'UTC' }, { authorization: '' });
  const hidden = providerByEmail(b, 'hidden@example.com');
  assert.deepEqual([!!hidden, 'timeZone' in hidden, 'country' in hidden], [true, false, false]);
  // An e-mail that already has a desk is not written, zone or not
  const before = { ...b.db._cols.providers.get('p1') };
  await b.call('/api/haldus/signup', { email: 'mari@example.com', name: 'Mari', timeZone: 'America/New_York' }, { authorization: '' });
  assert.deepEqual(b.db._cols.providers.get('p1'), before);
});

test('a Madrid desk\'s home lives in Madrid: 10:00 is 09:00 UTC on Christmas Eve; an Estonian home skips the holiday', async (t) => {
  // Thursday 24.12.2026 is Jõululaupäev; the schedule's horizon starts tomorrow, so „today“ is fixed here
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const schedule = { frequency: 'weekly', anchorDate: '2026-12-24', time: '10:00', durationMin: 120 };
  const add = async (desk) => {
    const b = boot(desk, { deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
    const r = await b.call('/api/haldus/customers', { name: 'Ana', email: 'ana@example.com', address: 'Calle de Alcalá 45', schedule, sendWelcome: false });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [order] = [...b.db._cols.orders.values()];
    const visits = [...(b.db._cols.bookings || new Map()).values()].map((v) => v.scheduledAt.toDate().toISOString()).sort();
    return { order, visits, skipped: r.body.skippedHolidays.map((x) => x.date), customer: r.body.customer };
  };
  const es = await add({ timeZone: 'Europe/Madrid', country: 'ES' });
  assert.deepEqual([es.order.timeZone, es.order.country, es.customer.country], ['Europe/Madrid', 'ES', 'ES']);
  assert.equal(es.visits[0], '2026-12-24T09:00:00.000Z', 'the holiday is an ordinary day in Spain');
  assert.deepEqual(es.skipped, []);
  const ee = await add({});
  assert.deepEqual(['timeZone' in ee.order, 'country' in ee.order, ee.customer.country], [false, false, 'EE'], 'a desk from before leaves its home as it was');
  assert.deepEqual(ee.skipped, ['2026-12-24']);
  assert.equal(ee.visits[0], '2026-12-31T08:00:00.000Z', '10:00 in Tallinn, as before');
});

test('a home the desk adds without a language speaks the desk\'s outside Estonia and Estonian in Estonia (Marko 9.12.2026)', async () => {
  const add = async (desk, extra = {}) => {
    const b = boot(desk);
    const r = await b.call('/api/haldus/customers', { name: 'Ana', email: 'ana@example.com', address: 'Calle de Alcalá 45', sendWelcome: false, ...extra });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return [...b.db._cols.orders.values()][0].lang;
  };
  assert.equal(await add({ timeZone: 'Europe/Madrid', country: 'ES', lang: 'en' }), 'en', 'a Madrid desk read in English writes to its families in English');
  assert.equal(await add({ timeZone: 'Europe/Madrid', country: 'ES', lang: 'ru' }), 'ru');
  assert.equal(await add({ lang: 'ru' }), 'et', 'an Estonian desk read in Russian still writes to its families in Estonian');
  assert.equal(await add({ timeZone: 'Europe/Madrid', country: 'ES', lang: 'en' }, { lang: 'ru' }), 'ru', 'a language the form sends wins');
  assert.equal(await add({ timeZone: 'Europe/Madrid', country: 'ES', lang: 'es' }), 'es');
  // In the US and the UK the family hears English unless the form says otherwise (Marko 23.12.2026)
  assert.equal(await add({ timeZone: 'America/Chicago', country: 'US', lang: 'es' }), 'en');
  assert.equal(await add({ timeZone: 'Europe/London', country: 'GB', lang: 'es' }), 'en');
  assert.equal(await add({ timeZone: 'America/Chicago', country: 'US', lang: 'es' }, { lang: 'es' }), 'es');
  assert.equal(await add({}, { lang: 'et' }), 'et', 'the Estonian form sends what it opened with');
});

test('the link to a home opens the page in the home\'s language; an Estonian home\'s link is as it was', async () => {
  const link = async (desk, extra = {}) => {
    const b = boot(desk);
    const r = await b.call('/api/haldus/customers', { name: 'Emma', email: 'emma@example.com', address: '1200 Main St', sendWelcome: true, ...extra });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const url = r.body.inviteUrl.replace(/token=[a-f0-9]{64}/, 'token=T');
    assert.ok(b.mails.some((m) => m.html.includes(r.body.inviteUrl) || m.html.includes(r.body.inviteUrl.replace(/&/g, '&amp;'))), 'the welcome mail carries the same link');
    return url.slice(url.indexOf('?'));
  };
  assert.equal(await link({}), '?token=T&kutse=1');
  assert.equal(await link({}, { lang: 'et' }), '?token=T&kutse=1');
  assert.equal(await link({}, { lang: 'ru' }), '?token=T&kutse=1&lang=ru');
  assert.equal(await link({ timeZone: 'America/Chicago', country: 'US', lang: 'es' }), '?token=T&kutse=1&lang=en');
  // Outside Estonia the client's browser is seldom Estonian, so the link says it
  assert.equal(await link({ timeZone: 'America/Chicago', country: 'US', lang: 'es' }, { lang: 'et' }), '?token=T&kutse=1&lang=et');
  const src = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  assert.match(src, /const portalUrl = `\$\{SITE_URL\}\/minu\?token=\$\{rawToken\}\$\{haldusCore\.langParam\(order\)\}`;/, 'the sign-in mail too');
});

test('a Spanish home hears its first visit as a Spanish date, in the home\'s zone', async () => {
  // et and en dates come from index.js formatDate; every later language of the list from Intl in its own locale
  const b = boot({ timeZone: 'Europe/Madrid', country: 'ES', lang: 'es' }, { deps: { tallinnLocalDateTimeToISOString: (d, t) => `${d}T${t}:00.000Z`, formatTime: () => '11:00' } });
  const r = await b.call('/api/haldus/customers', { name: 'Ana', email: 'ana@example.com', address: 'Calle de Alcalá 45', sendWelcome: true, oneOffVisit: { date: '2030-02-01', time: '10:00' } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(b.mails.map((m) => m.html).join(''), /Primera visita: viernes, 1 de febrero de 2030, 11:00\./);
});

test('the household\'s link gives a home with no desk its desk\'s zone, and never moves an Estonian home that has one', async () => {
  const lone = home();
  const b = boot({ timeZone: 'America/Sao_Paulo', country: 'BR' }, { client: owner(lone), orders: { o1: lone } });
  const kutse = (await b.call('/api/haldus/invite-partner', { role: 'cleaning', lang: 'en' })).body.url.match(/kutse=([A-Za-z0-9]{20})/)[1];
  assert.deepEqual((await b.call('/api/haldus/invites/claim', { kutse })).body, { linked: true });
  const row = b.db._cols.orders.get('o1');
  assert.deepEqual([row.providerId, row.timeZone, row.country], ['p1', 'America/Sao_Paulo', 'BR']);
  // A home that already has its Estonian housekeeper takes a pet sitter from São Paulo and stays on Tallinn
  const kept = { ...home(), providerId: 'ee1', providerName: 'Kati' };
  const k = boot({ timeZone: 'America/Sao_Paulo', country: 'BR', services: ['pets'] }, { client: owner(kept), orders: { o1: kept } });
  const code = (await k.call('/api/haldus/invite-partner', { role: 'pets', lang: 'et' })).body.url.match(/kutse=([A-Za-z0-9]{20})/)[1];
  assert.deepEqual((await k.call('/api/haldus/invites/claim', { kutse: code })).body, { linked: true });
  const after = k.db._cols.orders.get('o1');
  assert.deepEqual([after.petcareId, 'timeZone' in after, 'country' in after], ['p1', false, false]);
});

test('the desk is told its zone and country; a desk from before is Tallinn and Estonia', async () => {
  // The same serializeProvider answers /api/haldus/me
  const me = async (desk) => {
    const r = await boot(desk).call('/api/haldus/auth/validate', { token: TOKEN }, { authorization: '' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.provider;
  };
  const old = await me({});
  assert.deepEqual([old.timeZone, old.country], ['Europe/Tallinn', 'EE']);
  const ny = await me({ timeZone: 'America/New_York', country: 'US' });
  assert.deepEqual([ny.timeZone, ny.country], ['America/New_York', 'US']);
  assert.deepEqual([old.clientLang, (await me({ lang: 'ru' })).clientLang, ny.clientLang], ['et', 'et', 'en']);
  assert.deepEqual([old.currency, ny.currency], ['EUR', 'USD']);
});

test('a visit is „future“ and its extras share its day by the home\'s own calendar: New York at 20:00', async (t) => {
  // 01:00 UTC on 4.12 is 20:00 on 3.12 in New York and already 03:00 on 4.12 in Tallinn
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-04T01:00:00Z') });
  const at = (iso) => ({ toDate: () => new Date(iso), toMillis: () => Date.parse(iso) });
  const visit = (iso, extra = {}) => ({ orderId: 'o1', providerId: 'p1', status: 'scheduled', scheduledAt: at(iso), ...extra });
  const run = async (zone) => {
    const order = { ...home(), providerId: 'p1', ...zone };
    const b = boot(zone, { orders: { o1: order } });
    b.db._cols.bookings = new Map(Object.entries({
      tomorrow: visit('2026-12-04T14:00:00Z'), // 09:00 on 4.12 in New York, 16:00 on 4.12 in Tallinn
      evening: visit('2026-12-03T23:00:00Z'), // 18:00 on 3.12 in New York, 01:00 on 4.12 in Tallinn
      flowers: visit('2026-12-03T21:30:00Z', { kind: 'extra', serviceId: 'flowers' }), // 16:30 on 3.12 in New York, 23:30 on 3.12 in Tallinn
    }));
    const tomorrow = await b.call('/api/haldus/visits/tomorrow/done', {});
    const evening = await b.call('/api/haldus/visits/evening/done', {});
    assert.equal(evening.status, 200, JSON.stringify(evening.body));
    return { tomorrow: tomorrow.status, flowers: b.db._cols.bookings.get('flowers').status };
  };
  assert.deepEqual(await run({ timeZone: 'America/New_York', country: 'US' }), { tomorrow: 400, flowers: 'completed' });
  // An Estonian home keeps Tallinn's days, as before: 4.12 is today there, and 23:30 on 3.12 is another day
  assert.deepEqual(await run({}), { tomorrow: 200, flowers: 'scheduled' });
});

test('a day whose midnight the clock skips still has a start: an Azores desk adds a home and goes away from that day', async (t) => {
  // On 29.3.2026 the Azores clock jumps from 00:00 to 01:00. On 12.5 the schedule reads visits from 29.3 (45 days
  // before tomorrow), and a desk's range or away period can start on it too.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-05-12T12:00:00Z') });
  const desk = { timeZone: 'Atlantic/Azores', country: 'PT' };
  const b = boot(desk, { deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const schedule = { frequency: 'weekly', anchorDate: '2026-05-14', time: '10:00', durationMin: 120 };
  const r = await b.call('/api/haldus/customers', { name: 'Inês', email: 'ines@example.com', address: 'Rua do Mercado 3', schedule, sendWelcome: false });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const visits = [...(b.db._cols.bookings || new Map()).values()].map((v) => v.scheduledAt.toDate().toISOString()).sort();
  assert.equal(visits[0], '2026-05-14T10:00:00.000Z', '10:00 in the Azores is 10:00 UTC in summer');
  // An away period that began on 29.3 and still runs
  const away = await b.call('/api/haldus/away', { from: '2026-03-29', to: '2026-05-20' });
  assert.equal(away.status, 200, JSON.stringify(away.body));
});

test('the household\'s letters show the home\'s own clock and day: 10:00 in Madrid, 11:00 for the same moment in Tallinn', () => {
  // The two formatters index.js hands over, written out here: the clock and the day in the zone they are given
  const formatTime = (d, zone = 'Europe/Tallinn') => new Date(d).toLocaleTimeString('et-EE', { timeZone: zone, hour: '2-digit', minute: '2-digit', hour12: false });
  const formatDate = (d, lang, zone = 'Europe/Tallinn') => { const p = core.zoneParts(d, zone); return `${p.day}/${p.month + 1}/${p.year}`; };
  const { haldus } = boot({}, { deps: { formatTime, formatDate } });
  const madrid = { ...home(), timeZone: 'Europe/Madrid', country: 'ES' };
  const tallinn = home();
  // 09:00 UTC on 15.12 is 10:00 in Madrid and 11:00 in Tallinn; 22:30 UTC on 3.12 is still the 3rd in Madrid
  const booking = { scheduledAt: new Date('2026-12-15T09:00:00Z'), endTime: new Date('2026-12-15T11:00:00Z'), address: 'Calle de Alcalá 45' };
  const reminder = (order) => haldus.emails.visitEmail({ kind: 'reminder', order, booking, providerName: 'Lucía', lang: 'en' });
  assert.match(reminder(madrid).html, /10:00/);
  assert.doesNotMatch(reminder(madrid).html, /11:00/);
  assert.match(reminder(madrid).push.body, /10:00/, 'the push says the same clock as the letter');
  assert.match(reminder(tallinn).html, /11:00/, 'a home from before is Tallinn, as before');
  const late = { scheduledAt: new Date('2026-12-03T22:30:00Z'), address: 'Calle de Alcalá 45' };
  const list = (order) => haldus.emails.scheduleEmail({ order, bookings: [late], providerName: 'Lucía', lang: 'en' }).html;
  assert.match(list(madrid), /3\/12\/2026[\s\S]*23:30/);
  assert.match(list(tallinn), /4\/12\/2026[\s\S]*00:30/);
});

test('the desk asks for its days in its own zone: New York at 18:30 on 3.12 is still the 3rd', async (t) => {
  // 23:30 UTC on 3.12 is 18:30 on 3.12 in New York and already 01:30 on 4.12 in Tallinn
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-03T23:30:00Z') });
  const range = async (desk, query = {}) => {
    const b = boot(desk, { deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
    const out = {};
    const res = { headersSent: false, status(c) { out.status = c; return this; }, json(v) { out.body = v; this.headersSent = true; return this; } };
    b.haldus.functions.haldusApi({ method: 'GET', path: '/api/haldus/me', query, body: {}, headers: { authorization: 'Bearer ' + TOKEN } }, res);
    await new Promise((resolve) => { const i = setInterval(() => { if (res.headersSent) { clearInterval(i); resolve(); } }, 2); });
    assert.equal(out.status, 200, JSON.stringify(out.body));
    return out.body.range;
  };
  assert.deepEqual(await range({ timeZone: 'America/New_York', country: 'US' }), { from: '2026-10-29', to: '2027-02-11' });
  assert.deepEqual(await range({}), { from: '2026-10-30', to: '2027-02-12' }, 'a desk from before counts Tallinn days, as before');
  // A range that starts on a day whose midnight the clock skips (the Azores on 29.3) still loads
  assert.deepEqual(await range({ timeZone: 'Atlantic/Azores', country: 'PT' }, { from: '2026-03-29', to: '2026-04-30' }), { from: '2026-03-29', to: '2026-04-30' });
});

test('a home\'s „today“ for its booking notice is its own: 22:00 on 3.12 in São Paulo is still the 3rd', async (t) => {
  // 01:00 UTC on 4.12 is 22:00 on 3.12 in São Paulo and already 03:00 on 4.12 in Tallinn
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-04T01:00:00Z') });
  const ask = async (zone) => {
    const order = { ...home(), providerId: 'p1', ...zone };
    const b = boot({ availability: { leadDays: 1 } }, { client: owner(order), orders: { o1: order } });
    return (await b.call('/api/me/requests', { serviceId: 'windows', preferredDate: '2026-12-04' }, {}, 'portalExtrasApi')).status;
  };
  assert.equal(await ask({ timeZone: 'America/Sao_Paulo', country: 'BR' }), 200, 'tomorrow there');
  assert.equal(await ask({}), 400, 'an Estonian home counts Tallinn\'s day, as before');
});

// ------------------------------------------------------------
// Hourly night jobs in each home's own time (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 3)
// ------------------------------------------------------------

const { Timestamp: TS } = require('firebase-admin/firestore');
const stampAt = (iso) => TS.fromMillis(Date.parse(iso));
const reminderVisit = (orderId, iso, extra = {}) => ({
  orderId, status: 'scheduled', reminderSent: false, scheduledAt: stampAt(iso),
  endTime: TS.fromMillis(Date.parse(iso) + 2 * 3600000), createdAt: stampAt('2026-12-02T10:00:00Z'), ...extra,
});
const homeIn = (email, zone = {}) => ({ status: 'paid', customer: { email, name: email.split('@')[0] }, ...zone });

test('the day-before reminder comes in each home\'s own morning, once per visit; a visit before 08:00 is reminded the day before', async (t) => {
  const b = boot({}, { orders: {
    ee: homeIn('kati@example.com'),
    es: homeIn('ana@example.com', { timeZone: 'Europe/Madrid', country: 'ES' }),
    br: homeIn('bia@example.com', { timeZone: 'America/Sao_Paulo', country: 'BR' }),
    us: homeIn('joe@example.com', { timeZone: 'America/New_York', country: 'US' }),
  } });
  b.db._cols.bookings = new Map(Object.entries({
    early: reminderVisit('ee', '2026-12-10T05:00:00Z'), // 07:00 on 10.12 in Tallinn
    later: reminderVisit('ee', '2026-12-11T05:00:00Z'), // 07:00 on 11.12 in Tallinn: the 08:00 job reminded it two days ahead
    madrid: reminderVisit('es', '2026-12-10T09:00:00Z'), // 10:00 on 10.12 in Madrid
    rio: reminderVisit('br', '2026-12-10T13:00:00Z'), // 10:00 on 10.12 in São Paulo
    ny: reminderVisit('us', '2026-12-10T15:00:00Z'), // 10:00 on 10.12 in New York
    // Added at 09:30 Tallinn for tomorrow: no reminder until Marko answers question 1, as before
    added: reminderVisit('ee', '2026-12-10T10:00:00Z', { reminderArmedAt: stampAt('2026-12-09T07:30:00Z') }),
  }));
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T05:00:00Z') });
  const hour = async (iso) => { t.mock.timers.setTime(Date.parse(iso)); await b.haldus.sendVisitReminders(); };
  const sent = () => b.mails.map((m) => m.to).sort();
  await hour('2026-12-09T05:00:00Z'); // 07:00 in Tallinn
  assert.deepEqual(sent(), []);
  await hour('2026-12-09T06:00:00Z'); // 08:00 in Tallinn, 07:00 in Madrid
  assert.deepEqual(sent(), ['kati@example.com']);
  await hour('2026-12-09T06:00:00Z'); // Pub/Sub may start the same hour twice
  await hour('2026-12-09T07:00:00Z'); // 08:00 in Madrid
  assert.deepEqual(sent(), ['ana@example.com', 'kati@example.com']);
  for (let h = 8; h <= 23; h += 1) await hour(`2026-12-09T${String(h).padStart(2, '0')}:00:00Z`);
  assert.deepEqual(sent(), ['ana@example.com', 'bia@example.com', 'joe@example.com', 'kati@example.com'], 'one letter each');
  const row = (id) => b.db._cols.bookings.get(id);
  assert.deepEqual(['early', 'madrid', 'rio', 'ny', 'later', 'added'].map((id) => row(id).reminderSent), [true, true, true, true, false, false]);
  // 11.12 in Tallinn is tomorrow on the 10th: its reminder comes then, once
  await hour('2026-12-10T06:00:00Z');
  await hour('2026-12-10T07:00:00Z');
  assert.equal(b.mails.filter((m) => m.to === 'kati@example.com').length, 2);
  assert.equal(row('later').reminderSent, true);
});

test('a reminder run that runs out of time leaves the rest to the next hour, and every visit still gets one letter', async (t) => {
  const b = boot({}, { orders: { ee: homeIn('kati@example.com') } });
  b.db._cols.bookings = new Map(['10', '11', '12', '13', '14'].map((h) => [`v${h}`, reminderVisit('ee', `2026-12-10T${String(h - 2).padStart(2, '0')}:00:00Z`)]));
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T06:00:00Z') });
  // Each letter takes 200 s here: the 480 s budget is spent after the third
  const clock = () => Date.parse('2026-12-09T06:00:00Z') + b.mails.length * 200000;
  assert.deepEqual(await b.haldus.sendVisitReminders({ clock }), { sent: 3, left: 2 });
  t.mock.timers.setTime(Date.parse('2026-12-09T07:00:00Z'));
  assert.deepEqual(await b.haldus.sendVisitReminders(), { sent: 2, left: 0 });
  assert.deepEqual(await b.haldus.sendVisitReminders(), { sent: 0, left: 0 });
  assert.equal(b.mails.length, 5);
  assert.ok([...b.db._cols.bookings.values()].every((v) => v.reminderSent === true));
});

test('the schedule is topped up once a day in each home\'s own 07:00 hour, page by page, and a second run sends nothing', async (t) => {
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-10', time: '10:00', durationMin: 120 };
  const orders = {
    ee: { ...homeIn('kati@example.com'), providerId: 'p1', schedule },
    es: { ...homeIn('ana@example.com', { timeZone: 'Europe/Madrid', country: 'ES' }), schedule },
    br: { ...homeIn('bia@example.com', { timeZone: 'America/Sao_Paulo', country: 'BR' }), schedule },
  };
  // Homes that are not due fill the first page, so the three are found on the second
  for (let i = 0; i < 205; i += 1) orders[`a${String(i).padStart(3, '0')}`] = { status: 'cancelled', schedule };
  const b = boot({}, { orders, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const run = b.haldus.functions.generateScheduledVisits;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T04:00:00Z') });
  const hour = async (iso) => { t.mock.timers.setTime(Date.parse(iso)); await run(); };
  const visits = (id) => [...(b.db._cols.bookings || new Map()).values()].filter((v) => v.orderId === id).length;
  const ranFor = (id) => b.db._cols.orders.get(id).scheduleRunFor;
  const sent = () => b.mails.map((m) => m.to).sort();
  await hour('2026-12-09T04:00:00Z'); // 06:00 in Tallinn: nobody yet
  assert.deepEqual([visits('ee'), visits('es'), visits('br'), sent()], [0, 0, 0, []]);
  await hour('2026-12-09T05:00:00Z'); // 07:00 in Tallinn, 06:00 in Madrid, 02:00 in São Paulo
  assert.ok(visits('ee') > 0);
  // Mari (p1) hears once that Christmas Eve, an Estonian holiday, was left out of the Tallinn home's Thursdays
  assert.deepEqual([ranFor('ee'), visits('es'), visits('br'), sent()], ['2026-12-09', 0, 0, ['kati@example.com', 'mari@example.com']]);
  const eeVisits = visits('ee');
  await hour('2026-12-09T05:00:00Z'); // the same hour again
  await hour('2026-12-09T06:00:00Z'); // 07:00 in Madrid
  assert.deepEqual([visits('ee'), ranFor('es'), sent()], [eeVisits, '2026-12-09', ['ana@example.com', 'kati@example.com', 'mari@example.com']]);
  // 10:00 in Madrid on Thursdays is 09:00 UTC in winter
  assert.ok([...b.db._cols.bookings.values()].filter((v) => v.orderId === 'es').every((v) => v.scheduledAt.toDate().toISOString().endsWith('T09:00:00.000Z')));
  // 22:00 UTC is already 00:00 on 10.12 in Tallinn and 19:00 on 9.12 in São Paulo, whose 07:00 came at 10:00 UTC
  await hour('2026-12-09T10:00:00Z');
  await hour('2026-12-09T22:00:00Z');
  assert.deepEqual([ranFor('ee'), ranFor('es'), ranFor('br')], ['2026-12-09', '2026-12-09', '2026-12-09']);
  assert.deepEqual(sent(), ['ana@example.com', 'bia@example.com', 'kati@example.com', 'mari@example.com'], 'one letter per home, the holiday only in Tallinn');
  // The next day's 07:00 marks the home again; its dates exist, so nothing new is sent
  await hour('2026-12-10T05:00:00Z');
  assert.deepEqual([ranFor('ee'), visits('ee'), b.mails.length], ['2026-12-10', eeVisits, 4]);
  assert.equal(ranFor('a000'), undefined, 'a home that is not paid is not touched');
});

test('a home whose top-up fails gets its marker back and is topped up in the next hour, once', async (t) => {
  let fail = true;
  const local = (...args) => { if (fail) throw new Error('boom'); return core.localDateTimeToIso(...args); };
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-10', time: '10:00', durationMin: 120 };
  const b = boot({}, { orders: { ee: { ...homeIn('kati@example.com'), providerId: 'p1', schedule, scheduleRunFor: '2026-12-08' } }, deps: { tallinnLocalDateTimeToISOString: local } });
  const run = b.haldus.functions.generateScheduledVisits;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T05:00:00Z') });
  await run();
  assert.equal(b.db._cols.orders.get('ee').scheduleRunFor, '2026-12-08', 'the marker went back');
  assert.equal((b.db._cols.bookings || new Map()).size, 0);
  fail = false;
  t.mock.timers.setTime(Date.parse('2026-12-09T06:00:00Z'));
  await run();
  await run();
  assert.equal(b.db._cols.orders.get('ee').scheduleRunFor, '2026-12-09');
  assert.equal(b.mails.filter((m) => m.to === 'kati@example.com').length, 1);
});

test('a visit another run took, the desk moved or cancelled after this run listed it gets no letter from this run', async (t) => {
  const b = boot({}, { orders: { ee: homeIn('kati@example.com') } });
  const rows = new Map(Object.entries({
    taken: reminderVisit('ee', '2026-12-10T08:00:00Z'),
    moved: reminderVisit('ee', '2026-12-10T09:00:00Z'),
    cancelled: reminderVisit('ee', '2026-12-10T10:00:00Z'),
  }));
  b.db._cols.bookings = rows;
  // The home is read after the list and before the take: a second run and the desk act in between
  const homes = b.db._cols.orders;
  const read = homes.get.bind(homes);
  let between = true;
  homes.get = (id) => {
    if (between) {
      between = false;
      rows.set('taken', { ...rows.get('taken'), reminderSent: true });
      rows.set('moved', { ...rows.get('moved'), scheduledAt: stampAt('2026-12-10T12:00:00Z') });
      rows.set('cancelled', { ...rows.get('cancelled'), status: 'cancelled' });
    }
    return read(id);
  };
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T06:00:00Z') }); // 08:00 in Tallinn
  assert.deepEqual(await b.haldus.sendVisitReminders(), { sent: 0, left: 0 });
  assert.equal(b.mails.length, 0);
  assert.deepEqual(['moved', 'cancelled'].map((id) => rows.get(id).reminderSent), [false, false], 'nothing taken for a time or a visit that changed');
});

test('the 08:00 run reminds the whole of tomorrow, also on the 25-hour day the clock turns back', async (t) => {
  const b = boot({}, { orders: { ee: homeIn('kati@example.com') } });
  // 23:30 on 25.10.2026 in Tallinn is 40.5 hours after 08:00 on the 24th
  b.db._cols.bookings = new Map([['late', reminderVisit('ee', '2026-10-25T21:30:00Z', { createdAt: stampAt('2026-10-01T10:00:00Z') })]]);
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-10-24T05:00:00Z') }); // 08:00 on 24.10 in Tallinn
  assert.deepEqual(await b.haldus.sendVisitReminders(), { sent: 1, left: 0 });
  assert.deepEqual(b.mails.map((m) => m.to), ['kati@example.com']);
});

test('a home is marked with its own day: São Paulo topped up at its 20:00, when Tallinn has turned, is due again at its next 07:00', async (t) => {
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-10', time: '10:00', durationMin: 120 };
  const b = boot({}, { orders: { br: { ...homeIn('bia@example.com', { timeZone: 'America/Sao_Paulo', country: 'BR' }), schedule } }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const run = b.haldus.functions.generateScheduledVisits;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T23:00:00Z') }); // 20:00 on 9.12 in São Paulo, 01:00 on 10.12 in Tallinn
  await run();
  assert.equal(b.db._cols.orders.get('br').scheduleRunFor, '2026-12-09');
  t.mock.timers.setTime(Date.parse('2026-12-10T09:00:00Z')); // 06:00 in São Paulo
  await run();
  assert.equal(b.db._cols.orders.get('br').scheduleRunFor, '2026-12-09');
  t.mock.timers.setTime(Date.parse('2026-12-10T10:00:00Z')); // 07:00 in São Paulo
  await run();
  assert.equal(b.db._cols.orders.get('br').scheduleRunFor, '2026-12-10');
});

test('each desk gets one morning push in its own 07:00 hour, counting the homes of its own today', async (t) => {
  const pushes = [];
  t.mock.method(require('../push'), 'send', async (type, opts) => { pushes.push([type, opts.vars.count, new Date().toISOString().slice(0, 13)]); return { sent: true, dead: [phone('a')] }; });
  const b = boot({ pushTokens: [{ token: phone('a'), platform: 'ios' }, { token: phone('b'), platform: 'ios' }] });
  b.db._cols.providers.set('p2', { email: 'bia@example.com', name: 'Bia', timeZone: 'America/Sao_Paulo', country: 'BR' });
  const visit = (providerId, orderId, iso, status = 'scheduled') => ({ providerId, orderId, status, scheduledAt: stampAt(iso) });
  b.db._cols.bookings = new Map(Object.entries({
    // Mari (Tallinn, no zone stored) on 9.12: 07:00 and 15:00 in two homes; 00:30 on 10.12 is tomorrow
    early: visit('p1', 'ee1', '2026-12-09T05:00:00Z'),
    later: visit('p1', 'ee2', '2026-12-09T13:00:00Z', 'confirmed'),
    tomorrow: visit('p1', 'ee3', '2026-12-09T22:30:00Z'),
    // Bia in São Paulo: 22:00 on 9.12 is already 10.12 in Tallinn; 08:00 on 10.12 is her tomorrow
    night: visit('p2', 'br1', '2026-12-10T01:00:00Z'),
    next: visit('p2', 'br2', '2026-12-10T11:00:00Z'),
    gone: visit('p2', 'br3', '2026-12-09T15:00:00Z', 'cancelled'),
  }));
  const run = b.haldus.functions.generateScheduledVisits;
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T00:00:05Z') });
  // Each run starts a few seconds after the hour
  for (let h = 0; h < 24; h += 1) {
    t.mock.timers.setTime(Date.parse(`2026-12-09T${String(h).padStart(2, '0')}:00:05Z`));
    await run();
    if (h === 5) await run(); // Pub/Sub may start the same hour twice
  }
  assert.deepEqual(pushes, [['morning', 2, '2026-12-09T05'], ['morning', 1, '2026-12-09T10']]);
  assert.deepEqual(tokensOn(b, 'providers', 'p1'), [phone('b')], 'a dead phone leaves the desk after the morning notice');
  assert.deepEqual([b.db._cols.providers.get('p1').morningPushFor, b.db._cols.providers.get('p2').morningPushFor], ['2026-12-09', '2026-12-09']);
});

// ---- The housekeeper's mails and pushes in her desk's language; the resident's errors in the home's ----

const EST_WORDS = /[õäöüšžÕÄÖÜŠŽ]|\b(Tere|Klient|kell|Ava|töölaud|Sinu|soov|Visiit|Aadress|Kontakt|Märkus|Teenus|Kodu|pakett|Kutsekood|Lilled|Makse|Kiirus|Teade|Küsimus)\b/;
const CYRILLIC = /[А-Яа-яЁё]/;
const mailText = (m) => [m.subject, String(m.html).replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' '), m.push ? `${m.push.title} ${m.push.body}` : ''].join(' ');

function providerMails(lang, country, deps = {}) {
  const E = boot({}, { deps }).haldus.emails;
  const provider = { id: 'p1', name: 'Kodukord', contactName: 'Anna', email: 'anna@example.com', ...(lang ? { lang } : {}), ...(country ? { country } : {}) };
  const order = { customer: { name: 'Mari Kask', email: 'kati@example.com', address: 'Pikk 1', phone: '+372 5555 5555' }, providerId: 'p1', inviteCode: 'AB12CD', ...(country ? { country } : {}) };
  const start = new Date('2026-12-15T08:00:00Z');
  // Templates that take the desk's language directly get it as deskVoice would pass it
  const L = lang || 'et';
  return {
    away: E.awayProviderEmail({ provider, order, period: { from: '2026-12-20', to: '2026-12-27', note: 'Key next door' }, cancelled: [{ scheduledAt: start }] }),
    awayRemoved: E.awayProviderEmail({ provider, order, period: { from: '2026-12-20', to: '2026-12-27' }, removed: true }),
    flowersOne: E.cleanerFlowersReminderEmail({ provider, items: [{ order, booking: { scheduledAt: start, price: '35 €' }, wish: '' }] }),
    flowersTwo: E.cleanerFlowersReminderEmail({ provider, items: [{ order, booking: { scheduledAt: start } }, { order, booking: { scheduledAt: start } }] }),
    signIn: E.providerMagicLinkEmail('https://sukoda.ee/haldus?token=x', L, country),
    wish: E.providerNewRequestEmail({ lang: L, country, order, request: { serviceId: 'windows', preferredDate: '2026-12-18', timeWindow: 'morning', note: 'Please' } }),
    placed: E.providerNewRequestEmail({ lang: L, country, order, request: { serviceId: 'windows' } }),
    question: E.providerNewRequestEmail({ lang: L, country, order, request: { serviceId: 'cleaning-note', note: 'Where is the fuse box?' } }),
    reschedule: E.providerNewRequestEmail({ lang: L, country, order, request: { type: 'reschedule', targetScheduledAt: start } }),
    digest: E.providerDigestEmail({ provider, skipped: [{ customerName: 'Mari Kask', date: '2026-12-31', taken: true }] }),
    message: E.requestMessageEmail({ toSide: 'provider', order, request: { serviceId: 'deep-clean' }, fromName: 'Mari', text: 'Hi', lang: L, country }),
    cancelled: E.requestCancelledProviderEmail({ lang: L, country, request: { serviceId: 'deep-clean', customerName: 'Mari Kask' } }),
    visitOff: E.visitCancelledProviderEmail({ lang: L, country, order, booking: { scheduledAt: start, endTime: new Date(start.getTime() + 7200000) }, extras: [{ serviceId: 'flowers', scheduledAt: start }], note: 'Hi' }),
    accepted: E.proposalAcceptedProviderEmail({ provider, order, request: { serviceId: 'deep-clean' }, fromName: 'Mari', start }),
    plan: E.planActivatedEmail({ provider, plan: 'pro' }),
    planEnded: E.planEndedEmail({ provider }),
    capReached: E.planCapEmail({ provider, limit: 5 }),
    invoice: E.planInvoiceEmail({ provider, invoice: { amount_paid: 900, number: 'A-1', invoice_pdf: 'https://x/pdf', hosted_invoice_url: 'https://x/h' } }),
    invite: E.inviteProviderEmail({ provider, order }),
  };
}

test('every mail and push to the housekeeper is in her desk language, and a desk with none stays Estonian', () => {
  for (const L of ['en', 'ru']) {
    for (const [name, m] of Object.entries(providerMails(L))) {
      const text = mailText(m);
      assert.equal(text.match(EST_WORDS), null, `${L} ${name} carries Estonian: ${(text.match(EST_WORDS) || [])[0]}`);
      if (L === 'en') assert.ok(!CYRILLIC.test(text), `en ${name} carries Cyrillic`);
      if (L === 'ru') assert.ok(CYRILLIC.test(m.subject) && CYRILLIC.test(String(m.html)), `ru ${name} is not Russian`);
      if (m.push) assert.equal(m.push.lang, L, `${L} ${name} push`);
    }
  }
  const et = providerMails(undefined);
  for (const [name, m] of Object.entries(et)) {
    assert.ok(!CYRILLIC.test(mailText(m)), `et ${name} carries Cyrillic`);
    if (m.push) assert.equal(m.push.lang, 'et', `et ${name} push`);
  }
  assert.match(et.wish.html, /Ava töölaud/);
  // The away dates in a subject: Estonian writes „20.–27. dets“, the other languages their own range („20–27 Dec“)
  assert.match(et.away.subject, /20\.–27\./);
  for (const L of ['en', 'ru']) assert.doesNotMatch(providerMails(L).away.subject, /\d\.–/, `${L} away subject`);
  assert.equal(et.digest.html.includes('(aeg on juba võetud)'), true);
  assert.equal(et.invoice.subject, 'SUKODA | Arve A-1 · 9,00 €');
  assert.equal(providerMails('en').invoice.subject, 'SUKODA | Invoice A-1 · 9.00 €');
});

/** Every mail a household gets, in `lang`, for a home in `country` */
function familyMails(lang, country, deps = {}) {
  const E = boot({}, { deps }).haldus.emails;
  const provider = { id: 'p1', name: 'The Clean Team', email: 'anna@example.com', ...(country ? { country } : {}) };
  const order = { customer: { name: 'Mari Kask', email: 'kati@example.com', address: 'Flat 3, 12 Pikk' }, lang, providerId: 'p1', billing: 'provider', source: 'manual', ...(country ? { country } : {}) };
  const booking = { scheduledAt: new Date('2026-12-15T15:00:00Z'), endTime: new Date('2026-12-15T17:00:00Z'), address: 'Flat 3, 12 Pikk', serviceId: 'deep-clean', price: '$45' };
  const base = { order, provider, providerName: provider.name, lang };
  const request = { serviceId: 'deep-clean', note: 'Oven too', preferredDate: '2026-12-18' };
  const period = { from: '2026-12-20', to: '2026-12-27' };
  const items = [{ id: 'm1', catalogId: 'washer-service', nextDueAt: '2026-12-20', lastDoneAt: '2026-12-10' }, { id: 'm2', catalogId: 'dishwasher-filter', nextDueAt: '2026-12-21' }, { id: 'm3', name: 'Tick the flat cupboards', nextDueAt: '2026-12-22' }];
  return {
    ...Object.fromEntries(['confirmed', 'rescheduled', 'cancelled', 'reminder'].map((kind) => [kind, E.visitEmail({ ...base, kind, booking, oldStart: booking.scheduledAt, reason: 'I am ill' })])),
    regular: E.visitEmail({ ...base, kind: 'reminder', booking: { ...booking, serviceId: null } }),
    schedule: E.scheduleEmail({ ...base, bookings: [booking] }),
    welcome: E.welcomeEmail({ ...base, portalUrl: 'https://sukoda.ee/minu' }),
    welcomePartner: E.welcomeEmail({ ...base, portalUrl: 'https://sukoda.ee/minu', role: 'handyman' }),
    join: E.joinHomeEmail({ ...base, url: 'https://sukoda.ee/lunasta' }),
    away: E.awayCustomerEmail({ ...base, period, cancelled: [booking], by: 'customer' }),
    received: E.requestReceivedEmail({ ...base, request }),
    question: E.requestReceivedEmail({ ...base, request: { ...request, serviceId: 'cleaning-note' } }),
    reschedule: E.requestReceivedEmail({ ...base, request: { ...request, type: 'reschedule' } }),
    declined: E.requestDeclinedEmail({ ...base, request, message: 'A clean on Monday?' }),
    answered: E.requestAnsweredEmail({ ...base, request, message: 'Yes' }),
    completed: E.requestCompletedEmail({ ...base, request, note: 'Ok' }),
    message: E.requestMessageEmail({ toSide: 'client', ...base, request, fromName: provider.name, text: 'Hi' }),
    providerAway: E.providerAwayMail({ ...base, period, moves: [{ from: '2026-12-21', to: '2026-12-28', time: '10:00' }], country }),
    noEntry: E.noEntryMail({ ...base, when: 'Monday, December 28, 2026', note: 'ok', country }),
    left: E.providerLeftEmail(base),
    ended: E.scheduleEndedEmail({ ...base, cancelled: [booking] }),
    done: E.visitDoneEmail({ ...base, note: 'ok', items }),
    upkeepDone: E.maintenanceDoneEmail({ ...base, item: items[0] }),
    upkeep: E.maintenanceReminderEmail({ ...base, items }),
  };
}

/** A word only the US table says, in `lang`: none of SUKODA's own texts has it, so outside the US it is a leak */
function usOnly(lang) {
  const { US_WORDS } = require('../lib/us-sonad');
  // The texts without comments, names in the code and Stripe's own 'canceled'
  const ours = ['haldus.js', 'index.js', 'lib/haldus-core.js'].map((f) => require('fs').readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n').replace(/^\s*(\/\/|\/?\*).*$| \/\/ .*$|'\w+'|[\w.]+\.\w+/gm, '');
  const alone = (text) => new RegExp(`(?<![\\p{L}\\p{N}])(${text})(?![\\p{L}\\p{N}])`, 'iu');
  const words = US_WORDS[lang].filter(([, , whole]) => !whole).map(([, to]) => to.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).filter((to) => !alone(to).test(ours));
  assert.ok(words.length > 20, `${lang}: ${words.length} words of the US alone`);
  return alone([...words, 'Dec 20\\s–\\s27'].join('|'));
}
const timesIn = (text, part) => text.split(part).length;

test('no mail or push to a US home or a US desk keeps a British or a Spain Spanish word, none elsewhere has a US one, and what a person wrote stays', () => {
  const { countryWords } = require('../lib/us-sonad');
  const deps = { formatDate: (d) => d.toISOString().slice(0, 10), formatTime: () => '10:00' };
  const theirs = ['The Clean Team', 'Flat 3, 12 Pikk', 'Tick the flat cupboards', 'I am ill', 'A clean on Monday?', 'Where is the fuse box?'];
  let changed = 0;
  for (const mails of [familyMails, providerMails]) {
    for (const L of ['en', 'es']) {
      const [us, ee, es, none] = ['US', 'EE', 'ES', undefined].map((c) => mails(L, c, deps));
      const leak = usOnly(L);
      for (const [name, m] of Object.entries(us)) {
        assert.equal(countryWords(mailText(m), L, 'US', theirs), mailText(m), `${L} ${name}`);
        assert.deepEqual([ee[name], es[name]], [none[name], none[name]], `${L} ${name} outside the US`);
        assert.doesNotMatch(mailText(none[name]), leak, `${L} ${name} outside the US`);
        for (const own of theirs) assert.equal(timesIn(mailText(m), own), timesIn(mailText(none[name]), own), `${L} ${name}: ${own}`);
        if (mailText(m) !== mailText(none[name])) changed += 1;
      }
    }
  }
  assert.ok(changed > 40, `${changed} mails read differently in the US`);
  const us = familyMails('en', 'US', deps);
  assert.match(us.cancelled.html, /The Clean Team has canceled this visit\.[\s\S]*I am ill/);
  assert.match(us.confirmed.html, /Deep cleaning/);
  assert.match(us.upkeep.html, /Flat 3, 12 Pikk: the upkeep below [\s\S]*check it off in the app/);
  assert.match(us.upkeep.html, />Washer care [\s\S]*>Tick the flat cupboards /);
  assert.match(familyMails('es', 'US', deps).schedule.html, /agrégalas/);
  assert.match(familyMails('en', 'US', deps).providerAway.html, /The Clean Team is away Dec 20\s–\s27\./);
  assert.match(familyMails('en', 'GB', deps).providerAway.html, /The Clean Team is away 20\s?–\s?27 Dec\./);
});

test('a question to a Russian desk reaches her in Russian, and SUKODA gets no copy', async () => {
  const order = { status: 'paid', providerId: 'p1', lang: 'en', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const b = boot({ lang: 'ru', name: 'Nadežda' }, { client: owner(order), orders: { o1: order } });
  const r = await b.call('/api/me/requests', { serviceId: 'cleaning-note', note: 'Where is the fuse box?' }, {}, 'portalExtrasApi');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const toHer = b.mails.find((m) => m.to === 'mari@example.com');
  assert.match(toHer.subject, /Вопрос/);
  assert.equal(mailText(toHer).match(EST_WORDS), null);
  assert.equal(b.mails.some((m) => m.to === 'x@example.com'), false);
});

test('a Russian home hears the request and upkeep errors in Russian, an Estonian one as before', async () => {
  const ru = { status: 'cancelled', lang: 'ru', customer: { name: 'Kati', email: 'kati@example.com' }, maintenance: [] };
  const b = boot({}, { client: owner(ru), orders: { o1: ru } });
  const inactive = await b.call('/api/me/requests', { serviceId: 'windows' }, {}, 'portalExtrasApi');
  assert.equal(inactive.body.error, 'Ваш дом сейчас не активен. Напишите на tere@sukoda.ee.');
  const missing = await b.call('/api/me/maintenance', { action: 'done', itemId: 'nope' }, {}, 'portalExtrasApi');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body.error, { et: 'Tööd ei leitud', en: 'Job not found', ru: 'Работа не найдена', es: 'No se ha encontrado la tarea' });
  // The away dates and a message on a wish answer in the home's language too
  assert.equal((await b.call('/api/me/away', { from: '2026-12-20', to: '2026-12-27' }, {}, 'portalExtrasApi')).body.error, 'Ваш дом сейчас не активен. Напишите на tere@sukoda.ee.');
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows' }]]);
  assert.equal((await b.call('/api/me/requests/message', { requestId: 'r1', text: 'x' }, {}, 'portalExtrasApi')).body.error, 'Напишите сообщение');
  const et = { ...ru, lang: 'et' };
  const e = boot({}, { client: owner(et), orders: { o1: et } });
  assert.equal((await e.call('/api/me/requests', { serviceId: 'windows' }, {}, 'portalExtrasApi')).body.error, 'Sinu kodu ei ole praegu aktiivne. Kirjuta tere@sukoda.ee.');
});

test('a declined wish can be put away by the family without a letter; a confirmed one cannot', async () => {
  const order = { status: 'paid', providerId: 'p1', lang: 'et', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const put = async (status) => {
    const b = boot({}, { client: owner(order), orders: { o1: order } });
    b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status, serviceId: 'windows', customerName: 'Kati' }]]);
    const r = await b.call('/api/me/requests/cancel', { requestId: 'r1' }, {}, 'portalExtrasApi');
    return [r.status, b.db._cols.serviceRequests.get('r1').status, b.mails.length];
  };
  assert.deepEqual(await put('declined'), [200, 'cancelled', 0]);
  assert.deepEqual(await put('requested'), [200, 'cancelled', 1]);
  assert.deepEqual(await put('confirmed'), [400, 'confirmed', 0]);
});

test('a housekeeper with no address of her own: the notice reaches SUKODA\'s inbox in Estonian, whatever her desk\'s language', async () => {
  const order = { status: 'paid', providerId: 'p1', lang: 'en', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const cancel = async (desk) => {
    const b = boot(desk, { client: owner(order), orders: { o1: order } });
    b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati' }]]);
    assert.equal((await b.call('/api/me/requests/cancel', { requestId: 'r1' }, {}, 'portalExtrasApi')).status, 200);
    return b.mails.map((m) => [m.to, m.subject]);
  };
  assert.deepEqual(await cancel({ lang: 'ru' }), [['mari@example.com', 'SUKODA | Заявка отменена: Окна и балкон — Kati']]);
  assert.deepEqual(await cancel({ lang: 'ru', email: '' }), [['x@example.com', 'SUKODA | Soov tühistatud: Aknad ja rõdu — Kati (suunamata — SUKODA käsitleb)']]);
});

test('the time the housekeeper confirms is written into the family\'s thread in the family\'s language', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const thread = async (lang) => {
    const order = { status: 'paid', providerId: 'p1', lang, customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
    const b = boot({}, { orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
    b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati' }]]);
    const r = await b.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-15', time: '10:00' });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return (b.db._cols.serviceRequests.get('r1').messages || []).map((m) => m.text.split(':')[0]);
  };
  assert.deepEqual(await thread('ru'), ['Время подтверждено']);
  assert.deepEqual(await thread('en'), ['Time confirmed']);
  assert.deepEqual(await thread(undefined), ['Aeg kinnitatud'], 'a home with no language reads Estonian, as before');
});

test('an upkeep error reaches the desk in every language, so it shows the one the desk is read in', async () => {
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com' }, maintenance: [] };
  const b = boot({ lang: 'ru' }, { orders: { o1: order } });
  const r = await b.call('/api/haldus/customers/maintenance', { orderId: 'o1', action: 'done', itemId: 'nope' });
  assert.equal(r.status, 404);
  assert.deepEqual(r.body.error, { et: 'Tööd ei leitud', en: 'Job not found', ru: 'Работа не найдена', es: 'No se ha encontrado la tarea' });
});

test('the family\'s sign-in link mail (functions/index.js) is in the home\'s language, Russian too', () => {
  const src = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  const start = src.indexOf('async function sendClientMagicLink(');
  const fn = src.slice(start, src.indexOf('emailFooter(lang)', start));
  assert.ok(start > 0 && fn.length > 500, 'sendClientMagicLink not found');
  assert.doesNotMatch(fn, /lang === 'et' \?/);
  for (const ru of ['SUKODA | Ваша ссылка для входа', 'Нажмите кнопку, чтобы открыть приложение вашего дома.', 'Открыть приложение', 'Ссылка действует 30 дней.']) {
    assert.ok(fn.includes(ru), ru);
  }
});

// ------------------------------------------------------------
// Local fit outside Estonia (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 5.1)
// ------------------------------------------------------------

const NORDIC = ['warranty-inspection', 'floor-heating', 'sealant-check', 'heat-pump', 'gutters', 'chimney'];

/** A GET as the router gets it; `call` sends POST */
async function getAs(b, pathname, fn) {
  const out = {};
  const res = { headersSent: false, status(c) { out.status = c; return this; }, json(v) { out.body = v; this.headersSent = true; return this; } };
  b.haldus.functions[fn]({ method: 'GET', path: pathname, query: {}, body: {}, headers: { authorization: 'Bearer ' + TOKEN } }, res);
  await new Promise((resolve) => { const i = setInterval(() => { if (res.headersSent) { clearInterval(i); resolve(); } }, 2); });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  return out.body;
}

test('a home outside Estonia is offered no flowers and no Nordic upkeep; an Estonian home is offered both, as before', async () => {
  const extras = async (zone, providerId = 'p1') => {
    const order = { ...home(), providerId, homeProfile: { homeType: 'house' }, ...zone };
    const b = boot({}, { client: owner(order), orders: { o1: order } });
    const body = await getAs(b, '/api/me/extras', 'portalExtrasApi');
    return { services: body.catalogue.map((s) => s.id), upkeep: body.maintenance.suggestions.map((m) => m.id) };
  };
  const ee = await extras({});
  const es = await extras({ timeZone: 'Europe/Madrid', country: 'ES' });
  assert.ok(ee.services.includes('flowers'), 'the Estonian home keeps its flowers (the Kodu row and the add-on read them)');
  assert.deepEqual(es.services, ee.services.filter((id) => id !== 'flowers'));
  assert.ok(['heat-pump', 'gutters', 'chimney'].every((id) => ee.upkeep.includes(id)));
  assert.ok(!['warranty-inspection', 'sealant-check'].some((id) => ee.upkeep.includes(id)), 'a developer\'s warranty jobs are offered to nobody');
  assert.deepEqual(es.upkeep, ee.upkeep.filter((id) => !NORDIC.includes(id)));
  // A home with no housekeeper yet gets the whole catalogue, flowers only in Estonia
  assert.ok((await extras({}, null)).services.includes('flowers'));
  assert.ok(!(await extras({ timeZone: 'America/Sao_Paulo', country: 'BR' }, null)).services.includes('flowers'));
});

test('a desk outside Estonia gets no flower visit and no Nordic upkeep to offer; an Estonian desk gets both, as before', async () => {
  const desk = async (fields) => {
    const b = boot({ services: ['cleaning'], ...fields }, { deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
    const body = await getAs(b, '/api/haldus/me', 'haldusApi');
    return { services: body.catalogue.map((s) => s.id), upkeep: body.maintenanceCatalogue.map((m) => m.id) };
  };
  const ee = await desk({});
  const es = await desk({ timeZone: 'Europe/Madrid', country: 'ES' });
  assert.ok(ee.services.includes('flowers'));
  assert.deepEqual(es.services, ee.services.filter((id) => id !== 'flowers'));
  assert.deepEqual(ee.upkeep, core.MAINTENANCE_CATALOGUE.map((m) => m.id).filter((id) => !['warranty-inspection', 'sealant-check'].includes(id)), 'an Estonian desk sees every item but a developer\'s warranty jobs');
  assert.deepEqual(es.upkeep, ee.upkeep.filter((id) => !NORDIC.includes(id)));
  assert.deepEqual((await desk({ timeZone: 'Europe/Tallinn', country: 'EE' })).services, ee.services, 'a new Tallinn desk is an Estonian desk');
});

// ── Growth foundation, slice 1 (docs/plaanid/2026-12-10-kasvu-vundament.md) ──

test('a new desk records where it came from; the server-side facts win and an existing desk is not written', async () => {
  const b = boot({});
  await b.call('/api/haldus/signup', { email: 'ana@example.com', name: 'Ana', lang: 'es', source: 'FB-ES' }, { authorization: '' });
  assert.equal(providerByEmail(b, 'ana@example.com').source, 'fb-es');
  await b.call('/api/haldus/signup', { email: 'eve@example.com', name: 'Eve', source: 'admin' }, { authorization: '' });
  assert.equal(providerByEmail(b, 'eve@example.com').source, 'otse', 'a link cannot pose as a source the server sets');
  // A household invite counts only when it is one the server issued: a made-up code falls back to the link tag
  b.db._cols.partnerInvites = new Map([['B'.repeat(20), { orderId: 'o1', claimedBy: null }]]);
  await b.call('/api/haldus/signup', { email: 'kai@example.com', name: 'Kai', kutse: 'B'.repeat(20), source: 'fb-es' }, { authorization: '' });
  assert.equal(providerByEmail(b, 'kai@example.com').source, 'pere-kutse');
  await b.call('/api/haldus/signup', { email: 'udo@example.com', name: 'Udo', kutse: 'A'.repeat(20), source: 'fb-es' }, { authorization: '' });
  assert.equal(providerByEmail(b, 'udo@example.com').source, 'fb-es');
  const before = { ...b.db._cols.providers.get('p1') };
  await b.call('/api/haldus/signup', { email: 'mari@example.com', name: 'Mari', source: 'fb-es' }, { authorization: '' });
  assert.deepEqual(b.db._cols.providers.get('p1'), before);
});

test('the nightly growth counts: new desks by source, the 7-day and 28-day cohorts, and the day totals', async () => {
  const at = (iso) => TS.fromMillis(Date.parse(iso));
  const DAYS = (n) => n * 24 * 60 * 60 * 1000;
  const b = boot({});
  const P = b.db._cols.providers;
  // Day D is 9.12.2026 in Tallinn: 8.12 22:00 UTC to 9.12 22:00 UTC
  P.set('n1', { source: 'fb-es', createdBy: 'self', createdAt: at('2026-12-09T08:00:00Z') });
  P.set('n2', { createdBy: 'admin', createdAt: at('2026-12-09T21:30:00Z') });
  P.set('n3', { source: 'fb-es', createdAt: at('2026-12-09T22:10:00Z') }); // 10.12 00:10 in Tallinn
  // The 7-day cohort (2.12): a1 has a home and a first-week visit, a2 has nothing
  const a1At = Date.parse('2026-12-02T09:00:00Z');
  P.set('a1', { source: 'otse', createdAt: TS.fromMillis(a1At) });
  P.set('a2', { source: 'otse', createdAt: at('2026-12-02T12:00:00Z') });
  // The 28-day cohort (11.11): g1 passes the gate, g2 has no visit marked done in week 4; a third desk was deleted
  const g1At = Date.parse('2026-11-11T08:00:00Z');
  const g2At = Date.parse('2026-11-11T09:00:00Z');
  P.set('g1', { source: 'kolleeg', createdAt: TS.fromMillis(g1At) });
  P.set('g2', { source: 'kolleeg', createdAt: TS.fromMillis(g2At) });
  b.db._cols.stats = new Map([['2026-11-11', { newProviders: { total: 3, bySource: { kolleeg: 3 } } }]]);
  const O = b.db._cols.orders;
  O.set('h1', { providerId: 'g1', status: 'paid', residentSeenAt: TS.fromMillis(g1At + DAYS(9)) });
  O.set('h2', { providerId: 'g1', status: 'paid' });
  O.set('h3', { providerId: 'g1', status: 'cancelling' });
  O.set('h4', { providerId: 'g2', status: 'paid', residentSeenAt: TS.fromMillis(g2At - DAYS(1)) });
  O.set('h5', { providerId: 'g2', status: 'paid', residentSeenAt: at('2026-12-09T12:00:00Z') });
  O.set('h6', { providerId: 'g2', status: 'paid' });
  O.set('h7', { providerId: 'a1', status: 'paid' });
  O.set('h8', { providerId: 'a2', status: 'cancelled', residentSeenAt: at('2026-12-09T13:00:00Z') });
  O.set('h9', { providerId: 'g2', status: 'paid', residentSeenAt: at('2026-12-09T22:30:00Z') }); // 10.12 00:30 in Tallinn
  O.set('h10', { providerId: 'g1', status: 'paid', createdAt: at('2026-12-09T09:00:00Z') });
  // The operator's own home on a real desk is a home; opening it is not a family opening theirs
  O.set('h11', { providerId: 'g1', status: 'paid', customer: { email: 'X@example.com' }, residentSeenAt: at('2026-12-09T10:00:00Z') });
  // Not counted: gift cards and the demo home, which no desk holds, and all of the operator's test desks, born on D or before
  P.set('own', { email: 'X+demo@example.com', createdAt: at('2026-10-01T08:00:00Z') });
  P.set('own2', { email: 'x+uus@example.com', source: 'otse', createdAt: at('2026-12-09T08:00:00Z') });
  P.set('own3', { email: 'x+nadal@example.com', source: 'otse', createdAt: at('2026-12-02T08:00:00Z') });
  O.set('k1', { type: 'gift', status: 'paid' });
  O.set('k2', { type: 'gift', status: 'paid', giftRedeemed: true });
  O.set('k3', { type: 'subscription', status: 'paid', customer: { email: 'demo@example.org' }, createdAt: at('2026-12-09T09:00:00Z') });
  O.set('t1', { providerId: 'own', status: 'paid', createdAt: at('2026-12-09T09:00:00Z'), residentSeenAt: at('2026-12-09T09:30:00Z') });
  b.db._cols.bookings = new Map(Object.entries({
    // g1 marks a visit done in week 4; g2 has one planned in week 4 and one marked done a day after the week
    v1: { providerId: 'g1', status: 'completed', createdAt: TS.fromMillis(g1At + DAYS(1)), scheduledAt: TS.fromMillis(g1At + DAYS(22)), completedAt: TS.fromMillis(g1At + DAYS(22.1)) },
    v2: { providerId: 'g2', status: 'scheduled', createdAt: TS.fromMillis(g2At + DAYS(1)), scheduledAt: TS.fromMillis(g2At + DAYS(22)) },
    v2b: { providerId: 'g2', status: 'completed', createdAt: TS.fromMillis(g2At + DAYS(1)), scheduledAt: TS.fromMillis(g2At + DAYS(27.5)), completedAt: TS.fromMillis(g2At + DAYS(28.2)) },
    // a1 adds in week 1 a visit for week 2; a2's only visit was cancelled
    v3: { providerId: 'a1', status: 'scheduled', createdAt: TS.fromMillis(a1At + DAYS(2)), scheduledAt: TS.fromMillis(a1At + DAYS(10)) },
    v4: { providerId: 'a2', status: 'cancelled', createdAt: at('2026-12-02T13:00:00Z'), scheduledAt: at('2026-12-03T09:00:00Z') },
    // Day 9.12: one visit marked done that day; one marked done the day before; one planned that day, not done;
    // one planned that day and marked done the next morning
    v5: { providerId: 'x', status: 'completed', scheduledAt: at('2026-12-09T08:00:00Z'), completedAt: at('2026-12-09T10:00:00Z') },
    v6: { providerId: 'x', status: 'completed', scheduledAt: at('2026-12-08T08:00:00Z'), completedAt: at('2026-12-08T10:00:00Z') },
    v7: { providerId: 'x', status: 'scheduled', scheduledAt: at('2026-12-09T09:00:00Z') },
    v8: { providerId: 'x', status: 'completed', scheduledAt: at('2026-12-09T15:00:00Z'), completedAt: at('2026-12-10T07:00:00Z') },
    // On a test desk, and one from before desks existed
    v9: { providerId: 'own', status: 'completed', completedAt: at('2026-12-09T10:00:00Z') },
    v10: { status: 'completed', completedAt: at('2026-12-09T10:00:00Z') },
  }));
  const stats = await b.haldus.growthStatsFor('2026-12-09');
  const { computedAt, ...rest } = b.db._cols.stats.get('2026-12-09');
  assert.ok(computedAt, 'the night stamps when it ran');
  assert.deepEqual(rest, {
    day: '2026-12-09', zone: 'Europe/Tallinn', errors: 0,
    newProviders: { total: 2, bySource: { 'fb-es': 1, admin: 1 } },
    activated7: { cohortDay: '2026-12-02', total: 2, passed: 1, denominator: 'live', bySource: { otse: { total: 2, passed: 1 } } },
    gate28: { cohortDay: '2026-11-11', total: 3, passed: 1, denominator: 'snapshot', bySource: { kolleeg: { total: 3, passed: 1 } } },
    // v5, and g2's visit marked done on 9.12 just after its week 4 (too late for the gate, a visit done that day)
    homesActive: 10, homesNew: 1, desksActive: 3, visitsDone: 2, familiesSeen: 1,
  });
  assert.equal(stats.gate28.passed, 1);
  // A repeat for the same day writes the same counts, also after a desk born that day was deleted
  P.delete('n2');
  await b.haldus.growthStatsFor('2026-12-09');
  const { computedAt: again, ...repeat } = b.db._cols.stats.get('2026-12-09');
  assert.deepEqual(repeat, rest);
});

test('the nightly growth counts: a desk that fails to load is logged by id and counted as not passed', async (t) => {
  const b = boot({});
  b.db._cols.providers.set('bad', { source: 'otse', createdAt: TS.fromMillis(Date.parse('2026-11-11T08:00:00Z')) });
  const collection = b.db.collection;
  b.db.collection = (name) => {
    const c = collection(name);
    if (name !== 'bookings') return c;
    return { ...c, where: (f, op, v) => { if (f === 'providerId' && v === 'bad') throw new Error('boom'); return c.where(f, op, v); } };
  };
  const logged = t.mock.method(console, 'error', () => {});
  const stats = await b.haldus.growthStatsFor('2026-12-09');
  assert.equal(stats.errors, 1);
  assert.deepEqual([stats.gate28.total, stats.gate28.passed], [1, 0]);
  assert.ok(logged.mock.calls.some((c) => c.arguments.includes('bad')), 'the desk id is in the log');
});

// ── The plan limit in the app comes by mail, once a day (docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2) ──
test('two 402s in a row from the app send one mail, and the web sends none', async () => {
  const orders = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`h${i}`, { status: 'paid', providerId: 'p1', customer: { email: `k${i}@example.com` } }]));
  const b = boot({ lang: 'en', notifyEmail: 'too@example.com' }, { orders });
  const add = { name: 'Uus', email: 'uus@example.com', address: 'Tee 1' };
  const web = await b.call('/api/haldus/customers', add);
  assert.deepEqual([web.status, web.body.upgrade], [402, true]);
  assert.equal(b.mails.length, 0, 'the web answer offers Pro itself');
  const app = { 'x-sukoda-app': 'ios' };
  const first = await b.call('/api/haldus/customers', add, app);
  const second = await b.call('/api/haldus/customers', add, app);
  assert.deepEqual([first.status, second.status, first.body.upgrade], [402, 402, false]);
  assert.equal(b.mails.length, 1);
  assert.equal(b.mails[0].to, 'too@example.com', 'the desk\'s own mail address');
  assert.match(b.mails[0].subject, /Choose Pro/);
  assert.match(b.mails[0].html, /\?tab=account&pakett=1/);
  assert.doesNotMatch(b.mails[0].html, /€/, 'no price in the mail');
  // A day later the next try mails again
  b.db._cols.providers.get('p1').planCapMailAt = new Date(Date.now() - 25 * 3600e3);
  await b.call('/api/haldus/customers', add, { 'x-sukoda-app': 'android' });
  assert.equal(b.mails.length, 2);
});

test('a failed plan limit mail still answers 402', async () => {
  const orders = Object.fromEntries([1, 2, 3, 4, 5].map((i) => [`h${i}`, { status: 'paid', providerId: 'p1' }]));
  const b = boot({}, { orders, deps: { sendEmail: async () => { throw new Error('resend down'); } } });
  const orig = console.error;
  console.error = () => {};
  try {
    const r = await b.call('/api/haldus/customers', { name: 'Uus', email: 'uus@example.com', address: 'Tee 1' }, { 'x-sukoda-app': 'ios' });
    assert.equal(r.status, 402);
    assert.ok(b.db._cols.providers.get('p1').planCapMailAt, 'stamped before the mail: a failed mail is not retried on every tap');
  } finally {
    console.error = orig;
  }
});

// ── Store review sign-in: listed addresses, one fixed code, no mail (docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2) ──
const REVIEW = { emails: 'arvustus@example.com, mari@example.com', code: '482915' };
const reviewCodeRow = (b, id) => (b.db._cols.loginCodes || new Map()).get(id);

test('the review address gets the fixed code at once and again, with no mail', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const ask = () => b.call('/api/haldus/login/code', { email: 'Mari@example.com' }, { authorization: '' });
  const verify = () => b.call('/api/haldus/login/verify', { email: 'mari@example.com', code: '482915', app: 'desk' }, { authorization: '' });
  assert.equal((await ask()).status, 200);
  const first = await verify();
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.ok(first.body.token);
  // Signed out and straight back in: the ten-minute quiet period is not for this address
  assert.equal((await ask()).status, 200);
  assert.equal((await verify()).status, 200);
  assert.equal(b.mails.length, 0);
  // Everyone else still gets a code by mail
  const other = boot({ email: 'teine@example.com' }, { deps: { reviewLogin: REVIEW } });
  await other.call('/api/haldus/login/code', { email: 'teine@example.com' }, { authorization: '' });
  assert.equal(other.mails.length, 1);
  // Not set up: the listed address is an ordinary one
  const off = boot({}, {});
  await off.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  assert.equal(off.mails.length, 1);
});

test('a locked review code stays locked until it expires', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const id = sha256('mari@example.com');
  const ask = () => b.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  const verify = () => b.call('/api/haldus/login/verify', { email: 'mari@example.com', code: '482915', app: 'desk' }, { authorization: '' });
  await ask();
  reviewCodeRow(b, id).attempts = 5; // five wrong tries
  await ask();
  assert.equal(reviewCodeRow(b, id).attempts, 5, 'asking again does not reset the tries');
  assert.equal((await verify()).status, 401);
  reviewCodeRow(b, id).expiresAt = new Date(Date.now() - 1000);
  await ask();
  assert.equal((await verify()).status, 200, 'after ten minutes a fresh code');
});

test('the review address gets the same code to delete the account, with no mail', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const r = await b.call('/api/haldus/account/delete-code', {});
  assert.deepEqual([r.status, r.body.email], [200, 'mari@example.com']);
  assert.equal(reviewCodeRow(b, sha256('delete:mari@example.com')).codeHash, core.hashLoginCode('mari@example.com', '482915'));
  assert.equal(b.mails.length, 0);
  const off = boot({}, {});
  await off.call('/api/haldus/account/delete-code', {});
  assert.equal(off.mails.length, 1);
});

test('four wrong tries and a new code request leave one try', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const id = sha256('mari@example.com');
  const ask = () => b.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  await ask();
  reviewCodeRow(b, id).attempts = 4;
  await ask();
  assert.equal(reviewCodeRow(b, id).attempts, 4, 'asking again adds no tries');
});

test('signing up with a review address keeps the fixed code: no mail, no new desk', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const id = sha256('mari@example.com');
  const signup = (email) => b.call('/api/haldus/signup', { email, name: 'Proov', lang: 'en' }, { authorization: '' });
  const verify = () => b.call('/api/haldus/login/verify', { email: 'mari@example.com', code: '482915', app: 'desk' }, { authorization: '' });
  // With no code yet the form itself gives the fixed one
  const r = await signup('Mari@example.com');
  assert.deepEqual([r.status, r.body], [200, { sent: true, codeSent: true, existing: true }]);
  assert.equal((await verify()).status, 200);
  // A code still valid stays, its tries included
  await b.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  reviewCodeRow(b, id).attempts = 4;
  await signup('mari@example.com');
  assert.equal(reviewCodeRow(b, id).attempts, 4);
  assert.equal((await verify()).status, 200);
  // A listed address with no desk or home: the same answer, and nothing is made
  assert.deepEqual((await signup('arvustus@example.com')).body, { sent: true, codeSent: true, existing: true });
  assert.equal(b.db._cols.providers.size, 1);
  assert.equal(reviewCodeRow(b, sha256('arvustus@example.com')), undefined);
  assert.equal(b.mails.length, 0);
  // Everyone else signs up as before
  await signup('uus@example.com');
  assert.equal(b.db._cols.providers.size, 2);
  assert.ok(b.mails.some((m) => m.to === 'uus@example.com'));
});

// ── A home's sessions, one per device (docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2), with the real lookup ──
const deskHome = (extra = {}) => ({
  status: 'paid', type: 'subscription', source: 'manual', providerId: 'p1', createdBy: 'provider:p1', lang: 'et',
  customer: { email: 'kati@example.com', name: 'Kati' },
  contacts: [{ email: 'jaan@example.com', name: 'Jaan' }], contactEmails: ['jaan@example.com'], ...extra,
});
const ownerView = { email: 'kati@example.com', name: 'Kati', primary: true, role: 'owner' };
const viewerOf = async (b, tok) => (await b.haldus.findHomeSession(tok))?.viewer || null;
async function homeSignIn(b, email) {
  await b.db.collection('loginCodes').doc(sha256(email)).set({ codeHash: core.hashLoginCode(email, '123456'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'home' });
  const r = await b.call('/api/haldus/login/verify', { email, code: '123456', app: 'home' }, { authorization: '' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.token;
}

test('two code sign-ins of the owner keep both devices signed in', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome() } });
  const phone = await homeSignIn(b, 'kati@example.com');
  const laptop = await homeSignIn(b, 'kati@example.com');
  assert.notEqual(phone, laptop);
  assert.deepEqual(await viewerOf(b, phone), ownerView);
  assert.deepEqual(await viewerOf(b, laptop), ownerView);
  assert.equal(b.db._cols.orders.get('o1').sessionTokenHash, undefined, 'the order holds no session');
  const jaan = await homeSignIn(b, 'jaan@example.com');
  assert.deepEqual(await viewerOf(b, jaan), { email: 'jaan@example.com', name: 'Jaan', primary: false, role: 'member' });
  assert.equal(await viewerOf(b, 'short'), null);
});

test('an old slot token moves into a device session on first use and stays signed in', async () => {
  const SLOT = 'a'.repeat(64);
  const b = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  assert.deepEqual(await viewerOf(b, SLOT), ownerView);
  const moved = b.db._cols.portalSessions.get(sha256(SLOT));
  assert.deepEqual([moved.orderId, moved.owner, moved.email], ['o1', true, 'kati@example.com']);
  assert.equal(b.db._cols.orders.get('o1').sessionTokenHash, undefined);
  assert.deepEqual(await viewerOf(b, SLOT), ownerView, 'still signed in');
  // A gift's slot moves with its recipient's address
  const gift = boot({}, { client: HOME, orders: { g1: deskHome({ type: 'gift', status: 'redeemed', recipient: { email: 'saaja@example.com' }, sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  assert.equal((await viewerOf(gift, SLOT)).primary, true);
  assert.equal(gift.db._cols.portalSessions.get(sha256(SLOT)).email, 'saaja@example.com');
  // An expired slot signs no one in and moves nowhere
  const old = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() - 1000) }) } });
  assert.equal(await viewerOf(old, SLOT), null);
  assert.equal((old.db._cols.portalSessions || new Map()).size, 0);
});

test('a welcome link resent and homes/open add a device and sign no one out', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome() } });
  const phone = await homeSignIn(b, 'kati@example.com');
  const r = await b.call('/api/haldus/customers/resend-portal', { orderId: 'o1' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const link = r.body.inviteUrl.match(/token=([a-f0-9]{64})/)[1];
  assert.deepEqual(await viewerOf(b, link), ownerView);
  assert.deepEqual(await viewerOf(b, phone), ownerView, 'the phone stays signed in');
  const open = await b.call('/api/me/homes/open', { orderId: 'o1' }, bearer(phone), 'portalExtrasApi');
  assert.equal(open.status, 200, JSON.stringify(open.body));
  for (const tok of [phone, link, open.body.token]) assert.deepEqual(await viewerOf(b, tok), ownerView);
});

test('an owner session ends when the desk changes the home\'s e-mail', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome() } });
  const phone = await homeSignIn(b, 'kati@example.com');
  const r = await b.call('/api/haldus/customers/update', { orderId: 'o1', email: 'kadi@example.com' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(await viewerOf(b, phone), null);
  const fresh = await homeSignIn(b, 'kadi@example.com');
  assert.equal((await viewerOf(b, fresh)).email, 'kadi@example.com');
  // A link from before sessions per device ends too, rather than moving over to the new address
  const SLOT = 'c'.repeat(64);
  const old = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  await old.call('/api/haldus/customers/update', { orderId: 'o1', email: 'kadi@example.com' });
  assert.equal(await viewerOf(old, SLOT), null);
  // A name change alone signs no one out
  const same = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  await same.call('/api/haldus/customers/update', { orderId: 'o1', name: 'Kati Kask', email: 'KATI@example.com' });
  assert.equal((await viewerOf(same, SLOT)).primary, true);
});

test('handover ends every device of the old home and gives the new owner one', async () => {
  const SLOT = 'd'.repeat(64);
  const b = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  const phone = await homeSignIn(b, 'kati@example.com');
  const laptop = await homeSignIn(b, 'kati@example.com');
  const jaan = await homeSignIn(b, 'jaan@example.com');
  const r = await b.call('/api/me/handover', { confirm: true, name: 'Uus Omanik', email: 'uus@example.com' }, bearer(phone), 'portalExtrasApi');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  for (const tok of [phone, laptop, jaan, SLOT]) assert.equal(await viewerOf(b, tok), null, 'an old welcome link of the old owner too');
  const link = b.mails.find((m) => m.to === 'uus@example.com').html.match(/token=([a-f0-9]{64})/)[1];
  assert.deepEqual(await viewerOf(b, link), { email: 'uus@example.com', name: 'Uus Omanik', primary: true, role: 'owner' });
  assert.deepEqual([...b.db._cols.portalSessions.keys()], [sha256(link)], 'the old home\'s sessions are gone');
  assert.equal((await b.haldus.findHomeSession(link)).verified, false, 'a mailed handover link opens only this home (decision 7)');
});

test('logout with a home token ends only that device', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome() } });
  const phone = await homeSignIn(b, 'kati@example.com');
  const laptop = await homeSignIn(b, 'kati@example.com');
  assert.equal((await b.call('/api/haldus/logout', {}, bearer(phone))).status, 200);
  assert.equal(await viewerOf(b, phone), null);
  assert.deepEqual(await viewerOf(b, laptop), ownerView);
  assert.equal((await b.call('/api/haldus/logout', {}, bearer(phone))).status, 401);
  assert.equal(await signedIn(b, TOKEN), true, 'the desk is not touched');
});

test('using a home session extends it', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome() } });
  const phone = await homeSignIn(b, 'kati@example.com');
  b.db._cols.portalSessions.get(sha256(phone)).expiresAt = new Date(Date.now() + 86400e3);
  await viewerOf(b, phone);
  const exp = b.db._cols.portalSessions.get(sha256(phone)).expiresAt;
  assert.ok(exp.toMillis() > Date.now() + 80 * 86400e3);
});

test('a valid review delete code is left as it is, its tries included', async () => {
  const b = boot({}, { deps: { reviewLogin: REVIEW } });
  const id = sha256('delete:mari@example.com');
  await b.call('/api/haldus/account/delete-code', {});
  const row = reviewCodeRow(b, id);
  row.attempts = 4;
  row.createdAt = new Date(Date.now() - 120e3); // past the one-minute quiet period
  await b.call('/api/haldus/account/delete-code', {});
  assert.equal(reviewCodeRow(b, id).attempts, 4);
});

test('index.js signs homes in and issues owner sessions only through haldus.js', () => {
  const index = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  const fn = (name) => { const at = index.indexOf(`async function ${name}(`); return index.slice(at, index.indexOf('\n}\n', at)); };
  assert.match(fn('authenticateClient'), /^async function authenticateClient\(req\) \{\n\s+return haldus\.authenticateHome\(req\);$/);
  const validate = index.slice(index.indexOf('exports.validatePortalToken'), index.indexOf('exports.validatePortalToken') + 1500);
  assert.match(validate, /const s = await haldus\.findHomeSession\(token\);/);
  assert.match(fn('sendClientMagicLink'), /haldus\.issueOwnerSession\(orderDoc\.id, normalizedEmail, tokenExpiry, \{ token: \{ raw: rawToken, hash: tokenHash \}, verified: true \}\)/);
  assert.match(fn('sendClientMagicLink'), /name: contact\?\.name \|\| '', verified: true,/, 'the mailed link proves the mailbox for a member too');
  // logout-all ends every session of the home, the owner's devices included
  const all = index.slice(index.indexOf('exports.logoutAllDevices'), index.indexOf('exports.logoutAllDevices') + 2000);
  assert.match(all, /collection\('portalSessions'\)\.where\('orderId', '==', orderId\)\.get\(\);\n\s+await Promise\.all\(sessions\.docs\.map\(\(d\) => d\.ref\.delete\(\)\)\);/);
});

test('a welcome link opens only its own home; a code sign-in opens every home of the address', async () => {
  // Another desk's client: the desk below types her address for a home of its own (decision 7)
  const theirs = { status: 'paid', type: 'subscription', providerId: 'p2', customer: { email: 'ohver@example.com', name: 'Ohver' }, contacts: [], contactEmails: [] };
  const b = boot({}, { client: HOME, orders: { v1: theirs } });
  const add = await b.call('/api/haldus/customers', { name: 'Ohver', email: 'ohver@example.com', address: 'Tee 1', force: true });
  assert.equal(add.status, 200, JSON.stringify(add.body));
  const link = add.body.inviteUrl.match(/token=([a-f0-9]{64})/)[1];
  const listed = await b.call('/api/me/homes', undefined, bearer(link), 'portalExtrasApi', 'GET');
  assert.deepEqual(listed.body.homes.map((h) => h.current), [true], 'only the home the link is for; her other home is not listed');
  assert.equal((await b.call('/api/me/homes/open', { orderId: 'v1' }, bearer(link), 'portalExtrasApi')).status, 404);
  // She signs in with a code: both homes, and the other one opens with the same reach
  const own = await homeSignIn(b, 'ohver@example.com');
  const all = await b.call('/api/me/homes', undefined, bearer(own), 'portalExtrasApi', 'GET');
  assert.equal(all.body.homes.length, 2);
  const open = await b.call('/api/me/homes/open', { orderId: 'v1' }, bearer(own), 'portalExtrasApi');
  assert.equal(open.status, 200, JSON.stringify(open.body));
  assert.equal((await b.haldus.findHomeSession(open.body.token)).verified, true);
  // A link reopening its own home stays a link
  const again = await b.call('/api/me/homes/open', { orderId: listed.body.homes[0].id }, bearer(link), 'portalExtrasApi');
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal((await b.haldus.findHomeSession(again.body.token)).verified, false);
  // An old slot is a link of unknown origin: its own home only
  const SLOT = 'e'.repeat(64);
  const old = boot({}, { client: HOME, orders: { o1: deskHome({ sessionTokenHash: sha256(SLOT), sessionTokenExpiresAt: new Date(Date.now() + 86400e3) }) } });
  assert.equal((await old.haldus.findHomeSession(SLOT)).verified, false);
});

test('a household member signed in with a code opens every home of the address, verified', async () => {
  const b = boot({}, { client: HOME, orders: { o1: deskHome(), o2: deskHome({ providerId: 'p2', customer: { email: 'mari@example.com', name: 'Mari' } }) } });
  const jaan = await homeSignIn(b, 'jaan@example.com');
  assert.equal((await b.haldus.findHomeSession(jaan)).verified, true);
  const other = (await b.haldus.findHomeSession(jaan)).orderId === 'o1' ? 'o2' : 'o1';
  const open = await b.call('/api/me/homes/open', { orderId: other }, bearer(jaan), 'portalExtrasApi');
  assert.equal(open.status, 200, JSON.stringify(open.body));
  const s = await b.haldus.findHomeSession(open.body.token);
  assert.deepEqual([s.orderId, s.verified, s.viewer.role], [other, true, 'member']);
});

test('a gift recipient signed in with a code sees no home of the buyer', async () => {
  const gift = deskHome({ type: 'gift', status: 'paid', giftRedeemed: true, recipient: { email: 'saaja@example.com', name: 'Saaja' }, customer: { email: 'ostja@example.com', name: 'Ostja' }, contacts: [], contactEmails: [] });
  const buyers = deskHome({ providerId: 'p2', customer: { email: 'ostja@example.com', name: 'Ostja' }, contacts: [], contactEmails: [] });
  const b = boot({}, { client: HOME, orders: { g1: gift, b1: buyers } });
  const tok = await homeSignIn(b, 'saaja@example.com');
  assert.equal((await b.haldus.findHomeSession(tok)).orderId, 'g1');
  const listed = await b.call('/api/me/homes', undefined, bearer(tok), 'portalExtrasApi', 'GET');
  assert.equal(listed.body.homes.some((h) => h.id === 'b1'), false, 'the buyer\'s own home is not listed');
  assert.equal((await b.call('/api/me/homes/open', { orderId: 'b1' }, bearer(tok), 'portalExtrasApi')).status, 404);
});

test('a Russian home still hears its first visit as a Russian date; a Spanish one in the home\'s zone', async () => {
  const visit = async (lang, time) => {
    const b = boot({ timeZone: 'Europe/Madrid', country: 'ES', lang }, { deps: { tallinnLocalDateTimeToISOString: (d, t) => `${d}T${t}:00.000Z`, formatTime: () => '11:00' } });
    const r = await b.call('/api/haldus/customers', { name: 'Ana', email: 'ana@example.com', address: 'Calle de Alcalá 45', sendWelcome: true, oneOffVisit: { date: '2030-02-01', time } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return b.mails.map((m) => m.html).join('');
  };
  assert.match(await visit('ru', '10:00'), /Первый визит — пятница, 1 февраля 2030 г\., 11:00\./);
  // 22:30 UTC is 23:30 on the 1st in Madrid and already 00:30 on the 2nd in Tallinn
  assert.match(await visit('es', '22:30'), /Primera visita: viernes, 1 de febrero de 2030, 11:00\./);
});

test('the desk gets every catalogue field in its own language, and a family request names its service in each', async () => {
  const b = boot({ services: ['cleaning', 'windows', 'maintenance', 'handyman'] }, { deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const body = await getAs(b, '/api/haldus/me', 'haldusApi');
  const s = body.catalogue[0];
  const src = core.SERVICE_CATALOGUE.find((x) => x.id === s.id);
  assert.deepEqual([s.name, s.nameEn, s.nameRu, s.nameEs], [src.name.et, src.name.en, src.name.ru, src.name.es]);
  assert.equal(s.priceHintEs, src.priceHint.es);
  const m = body.maintenanceCatalogue[0];
  const msrc = core.MAINTENANCE_CATALOGUE.find((x) => x.id === m.id);
  assert.deepEqual([m.name, m.nameEn, m.nameRu, m.nameEs, m.hintEs], [msrc.name.et, msrc.name.en, msrc.name.ru, msrc.name.es, msrc.hint.es]);
});

test('a family request carries its service name in every language of the list', async () => {
  const order = { ...home(), providerId: 'p1', lang: 'es' };
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows' }], ['r2', { orderId: 'o1', providerId: 'p1', status: 'requested', type: 'reschedule' }]]);
  const body = await getAs(b, '/api/me/extras', 'portalExtrasApi');
  const byId = Object.fromEntries(body.requests.map((r) => [r.id, r]));
  assert.deepEqual(byId.r1.serviceNames, Object.fromEntries(core.LANGS.map((l) => [l, core.serviceName('windows', l)])));
  assert.equal(byId.r2.serviceNames.es, 'Cambio de hora de la visita');
  assert.equal(byId.r2.serviceNames.ru, 'Перенос визита');
});

test('the price the housekeeper types is the price that is kept: a visit, a confirmed wish, an offered time and the rhythm', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const kept = async (price) => {
    const b = boot({}, { orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
    const wish = { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati' };
    b.db._cols.serviceRequests = new Map([['r1', { ...wish }], ['r2', { ...wish }]]);
    const ok = async (path, body) => { const r = await b.call(path, body); assert.equal(r.status, 200, JSON.stringify(r.body)); };
    await ok('/api/haldus/visits', { orderId: 'o1', date: '2026-12-14', time: '10:00', serviceId: 'windows', price });
    await ok('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-15', time: '10:00', price });
    await ok('/api/haldus/requests/propose', { requestId: 'r2', date: '2026-12-16', time: '10:00', price });
    const visits = [...b.db._cols.bookings.values()].map((x) => x.price);
    await ok('/api/haldus/schedule', { orderId: 'o1', schedule: { frequency: 'weekly', anchorDate: '2026-12-17', time: '10:00', durationMin: 120, price } });
    return [visits, b.db._cols.serviceRequests.get('r2').proposal.price, b.db._cols.orders.get('o1').schedule.price];
  };
  assert.deepEqual(await kept(' 47 € '), [['47 €', '47 €'], '47 €', '47 €']);
  assert.deepEqual(await kept(''), [[null, null], '', undefined]);
});

test('a family reads „Hinnas sees“ for an extra her visit price covers, and the housekeeper\'s own price for the others', async () => {
  const order = { ...home(), providerId: 'p1' };
  const availability = { offeredExtras: ['linens', 'windows'], includedExtras: ['linens'], extraPrices: { linens: '25 €', windows: '45 €' } };
  const b = boot({ availability }, { client: owner(order), orders: { o1: order } });
  const body = await getAs(b, '/api/me/extras', 'portalExtrasApi');
  const label = (id) => body.catalogue.find((s) => s.id === id)?.priceLabel;
  assert.deepEqual([label('linens'), label('windows')], [{ text: 'Hinnas sees', included: true }, { text: '45 €', included: false }]);
});

test('every home on the desk still carries ownHome: the phone app 1.2.1 reads its price field and month from it', async () => {
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com' } };
  const b = boot({}, { orders: { o1: order, o2: { ...order, source: 'manual' } }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const { customers } = await getAs(b, '/api/haldus/me', 'haldusApi');
  assert.deepEqual(customers.map((c) => c.ownHome), [true, true]);
});

test('an apartment nobody works in is offered no garden jobs, so its empty Telli shows the invite', async () => {
  const garden = async (order, providers = {}) => {
    const b = boot({}, { client: owner(order), orders: { o1: order } });
    for (const [id, p] of Object.entries(providers)) b.db._cols.providers.set(id, p);
    const body = await getAs(b, '/api/me/extras', 'portalExtrasApi');
    assert.ok(body.catalogue.some((s) => s.id === 'small-repairs'), 'the catalogue was read');
    return [body.categories.some((c) => c.id === 'garden'), body.catalogue.some((s) => s.category === 'garden')];
  };
  const flat = (more) => ({ ...home(), providerId: null, homeProfile: { homeType: 'apartment' }, ...more });
  assert.deepEqual(await garden(flat()), [false, false]);
  // Marko's own flat (23.12.2026): a housekeeper comes, no gardener does, and Telli listed the terrace and paving wash
  assert.deepEqual(await garden(flat({ providerId: 'p1' })), [false, false]);
  assert.deepEqual(await garden(flat({ gardenerId: 'g1' }), { g1: { name: 'Aed', category: 'garden', services: ['garden'], status: 'active' } }), [true, true]);
  assert.deepEqual(await garden(flat({ homeProfile: { homeType: 'house' } })), [true, true]);
});

test('a desk answering a wish hears what went wrong in every language, so a Spanish desk reads Spanish', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const b = boot({ lang: 'es' }, { orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', type: 'reschedule', customerName: 'Kati' }]]);
  // Today, two hours ago in Tallinn: the day is open, the hour is gone
  const past = await b.call('/api/haldus/requests/propose', { requestId: 'r1', date: '2026-12-10', time: '08:00' });
  assert.equal(past.status, 400, JSON.stringify(past.body));
  assert.deepEqual(Object.keys(past.body.error), core.LANGS, JSON.stringify(past.body));
  assert.equal(past.body.error.es, 'Esa hora ya ha pasado. Elige una hora futura.');
  assert.equal(past.body.error.et, 'See aeg on juba möödas. Vali aeg tulevikus.', 'the Estonian stays as it was');
  const gone = await b.call('/api/haldus/requests/decline', { requestId: 'nope', message: 'x' });
  assert.deepEqual([gone.status, Object.keys(gone.body.error)], [404, core.LANGS]);
});

test('a visit for a catalogue service carries its name in every language; a title she wrote carries only itself', async () => {
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const b = boot({}, { orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  b.db._cols.bookings = new Map([
    ['v1', { orderId: 'o1', providerId: 'p1', status: 'scheduled', serviceId: 'windows', scheduledAt: new Date(Date.now() + 864e5) }],
    ['v2', { orderId: 'o1', providerId: 'p1', status: 'scheduled', serviceId: 'own-1', title: 'Kardinad', scheduledAt: new Date(Date.now() + 2 * 864e5) }],
  ]);
  const body = await getAs(b, '/api/haldus/me', 'haldusApi');
  const byId = Object.fromEntries((body.bookings || []).map((x) => [x.id, x]));
  assert.ok(byId.v1 && byId.v2, 'the desk lists both visits: ' + Object.keys(byId));
  assert.deepEqual(byId.v1.serviceNames, Object.fromEntries(core.LANGS.map((l) => [l, core.serviceName('windows', l)])));
  assert.equal(byId.v2.serviceNames, null);
  assert.equal(byId.v2.serviceName, 'Kardinad');
});

// Every language of functions/lib/keeled.js, and the Estonian word for word as it was before it became an object
const inEvery = (r, et) => {
  assert.equal(typeof r.body.error, 'object', JSON.stringify(r.body));
  assert.deepEqual(Object.keys(r.body.error || {}), core.LANGS, JSON.stringify(r.body));
  assert.equal(r.body.error.et, et);
  for (const l of core.LANGS) assert.ok(String(r.body.error[l]).trim(), l);
};

test('a family that types a wrong e-mail on the invite link reads the error in its own language', async () => {
  const b = boot({ inviteCode: 'SKKUTSE', services: ['cleaning'] });
  const redeem = (over) => b.call('/api/lunasta/redeem', { code: 'SKKUTSE', consent: true, name: 'Ana', email: 'ana@example.com', address: 'Calle de Alcalá 45', lang: 'es', ...over }, {}, 'lunastaApi');
  const bad = await redeem({ email: 'ana@gmail' });
  assert.equal(bad.status, 400);
  inEvery(bad, 'E-posti aadress ei ole õige');
  inEvery(await redeem({ contact2: { name: 'Luis', email: 'luis@' } }), 'Teise pereliikme e-posti aadress ei ole õige');
  inEvery(await redeem({ consent: false }), 'Nõustu tingimustega, et jätkata');
  inEvery(await b.call('/api/lunasta/validate', { code: '' }, {}, 'lunastaApi'), 'Sisesta kood');
});

test('the desk\'s client, visit and sign-in errors read in every language', async () => {
  const order = { status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' } };
  const b = boot({ lang: 'es', services: ['cleaning'] }, { orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  b.db._cols.bookings = new Map([['v1', { orderId: 'o1', providerId: 'p1', status: 'completed', scheduledAt: new Date(Date.now() - 864e5) }]]);
  // A new client without a name (createHome)
  const noName = await b.call('/api/haldus/customers', { name: '', email: 'ana@example.com', address: 'Calle 1' });
  assert.equal(noName.status, 400);
  inEvery(noName, 'Nimi on kohustuslik');
  // The shared contact, schedule and upkeep checks (haldus-core) reach the desk as they are, through every handler that runs them
  inEvery(await b.call('/api/haldus/customers', { name: 'Ana', email: 'ana@example.com', address: 'Calle 1', contacts: [{ name: 'B', email: 'x@' }] }), 'E-posti aadress ei ole õige: x@');
  inEvery(await b.call('/api/haldus/schedule', { orderId: 'o1', schedule: { frequency: 'weekly' } }), 'Vali esimese koristuse kuupäev');
  inEvery(await b.call('/api/haldus/customers/maintenance', { orderId: 'o1', action: 'add', name: 'A' }), 'Kirjuta töö nimi');
  // A client that is not hers, and a visit that is not hers
  const noClient = await b.call('/api/haldus/customers/update', { orderId: 'nope', name: 'X' });
  assert.equal(noClient.status, 404);
  inEvery(noClient, 'Klienti ei leitud');
  inEvery(await b.call('/api/haldus/visits/cancel', { bookingId: 'nope' }), 'Visiiti ei leitud');
  // A visit in the past without „tehtud“, and a done visit moved (rescheduleVisit)
  inEvery(await b.call('/api/haldus/visits', { orderId: 'o1', date: '2020-01-06', time: '10:00' }), 'See aeg on juba möödas. Möödunud visiidi saad lisada märkega „tehtud“.');
  inEvery(await b.call('/api/haldus/visits/reschedule', { bookingId: 'v1', date: '2030-01-07', time: '10:00' }), 'Seda visiiti ei saa enam muuta');
  // Signing in, and a month the invoice list does not know
  inEvery(await b.call('/api/haldus/magic-link', { email: 'mari@' }), 'E-posti aadress ei ole õige');
  inEvery(await b.call('/api/haldus/auth/validate', { token: 'short' }), 'Link ei kehti. Küsi uus sisenemislink.');
  inEvery(await b.call('/api/haldus/invoices/mark', { month: 'x', orderId: 'o1' }), 'Vigased andmed');
  inEvery(await b.call('/api/haldus/visits/complete', { bookingId: 'nope' }), 'Visiiti ei leitud');
  inEvery(await b.call('/api/haldus/customers/archive', { orderId: 'nope' }), 'Klienti ei leitud');
  // Her own visit elsewhere at the same time (conflictError), and a wish to move a visit that is gone (placeRequest)
  const at = new Date(core.localDateTimeToIso('2030-01-07', '10:00', 'Europe/Tallinn'));
  b.db._cols.bookings.set('v2', { orderId: 'o9', providerId: 'p1', status: 'scheduled', customerName: 'Other', scheduledAt: at, endTime: new Date(at.getTime() + 3 * 3600e3) });
  const clash = await b.call('/api/haldus/visits', { orderId: 'o1', date: '2030-01-07', time: '10:00' });
  assert.deepEqual([clash.status, clash.body.code], [409, 'CONFLICT']);
  inEvery(clash, 'Sul on samal ajal teine visiit');
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', type: 'reschedule', targetBookingId: 'nope', serviceId: 'windows' }]]);
  inEvery(await b.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2030-01-08', time: '10:00' }), 'Algset visiiti ei leitud. Visiit võib olla tühistatud.');
  // The rows under the clash warning name her calendar and the other visit in every language; the Estonian `label` keeps its prefix
  assert.equal(clash.body.conflicts[0].label, 'Sinu kalender · Other');
  assert.deepEqual(clash.body.conflicts[0].labels, { et: 'Sinu kalender · Other', en: 'Your calendar · Other', ru: 'Ваш календарь · Other', es: 'Tu calendario · Other' });
  b.db._cols.bookings.set('v3', { orderId: 'o1', providerId: 'p2', providerName: 'Jaan', serviceId: 'windows', status: 'scheduled', scheduledAt: at, endTime: new Date(at.getTime() + 3600e3) });
  b.db._cols.bookings.set('v4', { orderId: 'o1', providerId: 'p3', status: 'scheduled', scheduledAt: at, endTime: new Date(at.getTime() + 3600e3) });
  b.db._cols.bookings.set('v5', { orderId: 'o1', providerId: 'p4', providerName: 'Mari', serviceId: 'own-1', title: 'IKEA kapp', status: 'scheduled', scheduledAt: at, endTime: new Date(at.getTime() + 3600e3) });
  const both = await b.call('/api/haldus/visits', { orderId: 'o1', date: '2030-01-07', time: '10:00' });
  inEvery(both, 'See aeg kattub sinu kalendriga ja selle kodu teise visiidiga');
  const rows = Object.fromEntries(both.body.conflicts.map((c) => [c.id, c]));
  assert.deepEqual(Object.keys(rows.v3.labels), core.LANGS);
  const lower = (x, l) => x.charAt(0).toLocaleLowerCase(l) + x.slice(1);
  assert.deepEqual([rows.v3.label, rows.v3.labels.es], ['Selles kodus · Jaan · ' + lower(core.serviceName('windows', 'et'), 'et'), 'En esta casa · Jaan · ' + lower(core.serviceName('windows', 'es'), 'es')]);
  assert.match(rows.v3.labels.en, /^At this home · Jaan · [a-z]/);
  assert.equal(rows.v4.label, 'Selles kodus · teine spetsialist · koristus');
  assert.deepEqual(rows.v4.labels, { et: 'Selles kodus · teine spetsialist · koristus', en: 'At this home · another specialist · cleaning', ru: 'В этом доме · другой специалист · уборка', es: 'En esta casa · otro profesional · limpieza' });
  // A name the provider typed stays as she typed it
  assert.deepEqual([rows.v5.labels.et, rows.v5.labels.en], ['Selles kodus · Mari · IKEA kapp', 'At this home · Mari · IKEA kapp']);
  // The client is away that day
  order.awayPeriods = [{ id: 'a1', from: '2030-01-10', to: '2030-01-10' }];
  const away = await b.call('/api/haldus/visits', { orderId: 'o1', date: '2030-01-10', time: '10:00' });
  assert.deepEqual([away.status, away.body.code], [409, 'AWAY']);
  inEvery(away, 'Klient on sel päeval eemal. Vali teine päev või salvesta siiski.');
});

test('a family removing an away period that is gone reads it in its own language', async () => {
  const order = { ...home(), providerId: 'p1', lang: 'es', awayPeriods: [] };
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  const r = await b.call('/api/me/away/remove', { periodId: 'nope' }, {}, 'portalExtrasApi');
  assert.equal(r.status, 404);
  inEvery(r, 'Eemalolekut ei leitud');
});

test('no error in haldus.js, index.js or the haldus-core checks that a desk or a family can read is left as one sentence in one language', () => {
  const fs = require('fs');
  const full = fs.readFileSync(path.join(TREE, 'haldus.js'), 'utf8');
  // The operator's own page (admin.html) reads a plain string and is Estonian only, so its handlers keep theirs
  const admin = full.match(/\n  const adminHandlers = \{[\s\S]*?\n  \};\n/);
  assert.ok(admin && admin[0].includes("'POST /api/admin/assign-provider'") && !admin[0].includes('adminProvidersApi'), 'the cut is the admin block and nothing after it');
  const haldus = full.replace(admin[0], '\n');
  const index = fs.readFileSync(path.join(TREE, 'index.js'), 'utf8');
  // The only plain strings left: technical English the pages replace with their own sentence (errText, failText),
  // and the family's accept-proposal answer, picked in the home's language before it is sent.
  const TECHNICAL = new Set(['Active subscription', 'Booking not found', 'Failed to queue webhook event', 'Forbidden',
    'Inactive home', 'Invalid category', 'Invalid email', 'Invalid home profile data', 'Invalid or expired token', 'Invalid preferredDate',
    'Invalid token', 'Method not allowed', 'Not found',
    'Server error', 'Unauthorized', 'Unknown action',
    'Unknown home type', 'Unknown service', 'Webhook not configured', 'confirm', 'mail', '${core.pick(taken, lang)} ${core.pick(next, lang, core.homeCountry(order))}']);
  // haldus-core's codes no page shows: saleCustomer's 'name' and 'email' (minu.html says its own handoverFail) and
  // toggleInvoicedHome's 'invalid' (invoices/mark answers with its own sentence)
  const coreSrc = fs.readFileSync(path.join(TREE, 'lib', 'haldus-core.js'), 'utf8');
  const CODES = new Set(['name', 'email', 'invalid']);
  const plain = [];
  for (const [file, src, ok] of [['haldus.js', haldus, TECHNICAL], ['index.js', index, TECHNICAL], ['haldus-core.js', coreSrc, CODES]]) {
    for (const m of src.matchAll(/(?:[{,]|^)\s*error:\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/gm)) if (!ok.has(m[2])) plain.push(`${file}: ${m[2]}`);
  }
  // The checks' table holds every sentence as an object or a function returning one
  const table = coreSrc.match(/\nconst CHECK_ERR = \{([\s\S]*?)\n\};/);
  assert.ok(table, 'CHECK_ERR is where it was');
  for (const line of table[1].split('\n')) if (/^\s+\w+:/.test(line) && !/^\s+\w+: (\(\w+\) => \()?\{ et: /.test(line)) plain.push(`CHECK_ERR: ${line.trim()}`);
  // The clash sentence of a 409 is an error too, though it is returned from a helper
  const clash = haldus.match(/function conflictError[\s\S]*?\n  }/);
  assert.ok(clash, 'conflictError is where it was');
  for (const m of clash[0].matchAll(/return\s*(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) plain.push(`conflictError: ${m[2]}`);
  assert.deepEqual(plain, []);
});

// /lunasta is open to anyone who holds a desk's public invite code, so the address typed there proves nothing:
// the desk joins an existing home only when its owner confirms the mailed link (Marko 10.12.2026)
const herHome = (extra = {}) => ({ status: 'paid', type: 'subscription', source: 'manual', providerId: 'p2', createdBy: 'provider:p2', lang: 'ru',
  customer: { email: 'ohver@example.com', name: 'Ohver', address: 'Saladuse 7', phone: '+372 5555 0000' }, contacts: [], contactEmails: [], ...extra });
const handyDesk = { services: ['handyman'], inviteCode: 'SK-KOODABCD' };
const redeem = (b, email = 'ohver@example.com') => b.call('/api/lunasta/redeem', { code: 'SK-KOODABCD', name: 'Keegi', email, address: 'Tee 1', consent: true }, { authorization: '' }, 'lunastaApi');
const toHer = (b) => b.mails.filter((m) => m.to === 'ohver@example.com');
const joinToken = (b) => (toHer(b).map((m) => m.html).join('').match(/kinnita=([a-f0-9]{64})/) || [])[1];
const joinCall = (b, token, confirm) => b.call('/api/lunasta/join', { token, ...(confirm ? { confirm: true } : {}) }, { authorization: '' }, 'lunastaApi');

test('a desk\'s invite code does not attach the desk to a home of the address someone typed', async () => {
  const b = boot(handyDesk, { orders: { v1: herHome() } });
  const r = await redeem(b);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(b.db._cols.orders.get('v1').handymanId, undefined, 'her home does not get the desk');
  assert.equal([...(b.db._cols.portalSessions || new Map()).values()].some((s) => s.orderId === 'v1'), false, 'nobody gets a session for her home');
  const fresh = await redeem(boot(handyDesk), 'uus@example.com');
  assert.deepEqual([r.status, Object.keys(r.body).sort()], [fresh.status, Object.keys(fresh.body).sort()], 'the answer is the one an address without a home gets');
  const toDesk = b.mails.filter((m) => m.to === 'mari@example.com').map((m) => m.html).join('');
  assert.doesNotMatch(toDesk, /Saladuse 7|5555 0000/, 'the desk is not mailed her address or phone');
  // One letter to her, in her home's language, with a confirm link and no sign-in link; a reply reaches SUKODA
  const mail = toHer(b);
  assert.equal(mail.length, 1);
  assert.match(mail[0].html, /\/lunasta\?kinnita=[a-f0-9]{64}&lang=ru"/);
  assert.match(mail[0].subject, /Подтвердите нового специалиста/);
  assert.doesNotMatch(mail[0].html, /token=/);
  assert.equal(mail[0].replyTo, undefined);
});

test('the home\'s owner adds the desk with the mailed link, once', async () => {
  const b = boot(handyDesk, { orders: { v1: herHome() } });
  await redeem(b);
  const token = joinToken(b);
  const peek = await joinCall(b, token);
  assert.equal(peek.status, 200, JSON.stringify(peek.body));
  assert.deepEqual([peek.body.state, peek.body.provider.name, peek.body.address], ['join', 'Mari', 'Saladuse 7']);
  assert.equal(b.db._cols.orders.get('v1').handymanId, undefined, 'opening the link writes nothing');
  const ok = await joinCall(b, token, true);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const home = b.db._cols.orders.get('v1');
  assert.deepEqual([home.handymanId, home.handymanName, home.providerId], ['p1', 'Mari', 'p2']);
  assert.equal(b.mails.filter((m) => m.to === 'mari@example.com').length, 1, 'the desk hears once, after the confirm');
  assert.equal(b.db._cols.homeJoins.size, 0, 'a used link is gone');
  // A lunasta session opens only its own home (decision 7)
  const s = await b.haldus.findHomeSession(ok.body.url.match(/token=([a-f0-9]{64})/)[1]);
  assert.deepEqual([s.orderId, s.viewer.role, s.verified], ['v1', 'owner', false]);
  // Once: also after the desk has left the home again
  b.db._cols.orders.get('v1').handymanId = null;
  assert.deepEqual([(await joinCall(b, token, true)).body.state, (await joinCall(b, token)).body.state], ['joinGone', 'joinGone'], 'the link works once');
  assert.equal(b.db._cols.orders.get('v1').handymanId, null);
});

test('a mailed join link stops when the slot was taken, the desk is off or changed trade, the home closed, its e-mail changed or it expired', async () => {
  const cases = {
    taken: (b) => { b.db._cols.orders.get('v1').handymanId = 'p3'; },
    off: (b) => { b.db._cols.providers.get('p1').status = 'disabled'; },
    retrade: (b) => { b.db._cols.providers.get('p1').services = ['cleaning']; },
    closed: (b) => { b.db._cols.orders.get('v1').status = 'cancelled'; },
    moved: (b) => { b.db._cols.orders.get('v1').customer.email = 'uus@example.com'; },
    expired: (b) => { for (const j of b.db._cols.homeJoins.values()) j.expiresAt = new Date(Date.now() - 1000); },
  };
  for (const confirm of [false, true]) {
    for (const [name, change] of Object.entries(cases)) {
      const b = boot(handyDesk, { orders: { v1: herHome() } });
      await redeem(b);
      const token = joinToken(b);
      change(b);
      const r = await joinCall(b, token, confirm);
      assert.deepEqual([r.status, r.body.state, r.body.address], [404, 'joinGone', undefined], `${name}, confirm ${confirm}`);
      const home = b.db._cols.orders.get('v1');
      assert.deepEqual([home.handymanId === 'p1', home.providerId], [false, 'p2'], `${name}, confirm ${confirm}`);
      assert.equal(b.db._cols.homeJoins.size, 0, `${name}, confirm ${confirm}: the link is gone`);
    }
  }
  assert.equal((await joinCall(boot(handyDesk), 'nonsense', true)).body.state, 'joinGone');
});

test('a full desk keeps the mailed link for later and joins no home', async () => {
  const full = Object.fromEntries(Array.from({ length: core.planLimit('free') }, (_, i) => [`h${i}`, { status: 'paid', type: 'subscription', handymanId: 'p1', customer: { email: `k${i}@example.com` } }]));
  const b = boot(handyDesk, { orders: { v1: herHome() } });
  await redeem(b);
  for (const [id, o] of Object.entries(full)) b.db._cols.orders.set(id, o);
  const r = await joinCall(b, joinToken(b), true);
  assert.deepEqual([r.status, r.body.state, b.db._cols.homeJoins.size], [409, 'provider_full', 1]);
  assert.equal(b.db._cols.orders.get('v1').handymanId, undefined);
});

test('a second redeem within a day mails the owner no second link; a day later, or another desk, does', async () => {
  const b = boot(handyDesk, { orders: { v1: herHome() } });
  await redeem(b);
  const again = await redeem(b);
  assert.equal(again.status, 200, JSON.stringify(again.body));
  assert.equal(toHer(b).length, 1);
  assert.equal(b.db._cols.homeJoins.size, 1);
  for (const j of b.db._cols.homeJoins.values()) j.createdAt = new Date(Date.now() - 25 * 3600000);
  await redeem(b);
  assert.equal(toHer(b).length, 2, 'a day later');
  for (const j of b.db._cols.homeJoins.values()) j.providerId = 'p9';
  await redeem(b);
  assert.equal(toHer(b).length, 3, 'another desk\'s link holds nothing back');
});

test('a join link whose mail failed holds no new link back', async () => {
  const b = boot(handyDesk, { orders: { v1: herHome() }, deps: { sendEmail: async (m) => { if (m.to === 'ohver@example.com') throw new Error('Resend down'); } } });
  const r = await redeem(b);
  assert.deepEqual([r.status, r.body.welcomeSent, b.db._cols.homeJoins.size], [200, false, 0]);
});

test('a deleted resident leaves no open join link', async () => {
  const emptied = [];
  const bucket = { deleteFiles: async ({ prefix }) => { emptied.push(prefix); }, file: () => ({ delete: async () => {} }) };
  const b = boot(handyDesk, { client: HOME, orders: { v1: herHome() }, deps: { admin: { storage: () => ({ bucket: () => bucket }) } } });
  await redeem(b);
  assert.equal(b.db._cols.homeJoins.size, 1);
  const tok = await homeSignIn(b, 'ohver@example.com');
  await b.db.collection('loginCodes').doc(sha256('delete:ohver@example.com')).set({ codeHash: core.hashLoginCode('ohver@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  const r = await b.call('/api/haldus/account/delete', { code: '654321' }, bearer(tok));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(b.db._cols.homeJoins.size, 0);
  assert.equal(b.db._cols.orders.has('v1'), false, 'the home goes with its owner');
  assert.deepEqual(emptied, ['homes/v1/'], 'and so do all of its files');
});

test('invoices/mark with invoiced: true twice keeps the mark, as the app sends it again after a lost answer; the web\'s press without it toggles', async () => {
  const b = boot({});
  for (let i = 0; i < 2; i++) {
    const r = await b.call('/api/haldus/invoices/mark', { month: '2026-11', orderId: 'o1', invoiced: true });
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.invoicedMonths, { '2026-11': ['o1'] });
  }
  assert.deepEqual(b.db._cols.providers.get('p1').invoicedMonths, { '2026-11': ['o1'] });
  assert.equal((await b.call('/api/haldus/invoices/mark', { month: '2026-11', orderId: 'o1' })).body.invoiced, false);
  assert.deepEqual(b.db._cols.providers.get('p1').invoicedMonths, {});
});

test('account/delete answers as the app reads it: a wrong code is 401 with a sentence and the session stays, no session is 401 Unauthorized, and the family gets one mail (mobile plan osa 5d)', async () => {
  const home = { status: 'paid', type: 'subscription', source: 'manual', providerId: 'p1', createdBy: 'provider:p1', lang: 'et',
    customer: { email: 'pere@example.com', name: 'Pere', address: 'Tee 1', phone: '+372 5555 0001' }, contacts: [], contactEmails: [] };
  const b = boot({ services: ['cleaning'] }, { orders: { h1: home } });
  const tok = await codeSignIn(b);
  const id = sha256('delete:mari@example.com');
  await b.db.collection('loginCodes').doc(id).set({ codeHash: core.hashLoginCode('mari@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  const left = () => b.mails.filter((m) => m.subject.includes('ei käi enam')).length;

  const wrong = await b.call('/api/haldus/account/delete', { code: '111111' }, bearer(tok));
  assert.equal(wrong.status, 401);
  assert.deepEqual(Object.keys(wrong.body.error), core.LANGS, 'a sentence in every language: the app keeps the session');
  // One more try counted, the code row kept: with functions/node_modules the fake keeps FieldValue.increment as it is,
  // without them (CI installs only the root) the stub stores the number
  const { attempts } = reviewCodeRow(b, id);
  assert.equal(attempts?.operand ?? attempts, 1);
  assert.equal(await signedIn(b, tok), true);
  const none = await b.call('/api/haldus/account/delete', { code: '654321' }, { authorization: '' });
  assert.deepEqual([none.status, none.body.error], [401, 'Unauthorized']);

  assert.equal((await b.call('/api/haldus/account/delete', { code: '654321' }, bearer(tok))).status, 200);
  assert.deepEqual(b.mails.filter((m) => m.subject.includes('ei käi enam')).map((m) => String(m.to)), ['pere@example.com']);
  // The app's press after a lost answer: the session is gone, the plain 401 the app reads as the deletion, no second mail
  const again = await b.call('/api/haldus/account/delete', { code: '654321' }, bearer(tok));
  assert.deepEqual([again.status, again.body.error], [401, 'Unauthorized']);
  assert.equal(left(), 1);
});

// ── Phones that get notices (docs/plaanid/2026-12-10-mobiilirakendus.md osa 8c) ──
const phone = (c) => c.repeat(140);
const pushHome = (extra = {}) => ({ status: 'paid', type: 'subscription', source: 'manual', providerId: 'p1', lang: 'et',
  customer: { email: 'kati@example.com', name: 'Kati', address: 'Tee 1' }, contacts: [{ email: 'uku@example.com', name: 'Uku', role: 'member' }], contactEmails: ['uku@example.com'], ...extra });
const ownerOf = (b, email = 'kati@example.com') => b.haldus.issueOwnerSession('o1', email, new Date(Date.now() + 86400000));
const tokensOn = (b, col = 'orders', id = 'o1') => (b.db._cols[col].get(id).pushTokens || []).map((t) => t.token);

test('a phone registers with its session\'s own e-mail, never the body\'s, and logout with its token takes it off the list', async () => {
  const b = boot({}, { client: HOME, orders: { o1: pushHome() } });
  const tok = await ownerOf(b);
  assert.equal((await b.call('/api/haldus/push', { token: phone('a'), platform: 'ios', email: 'keegi@example.com' }, bearer(tok))).status, 200);
  assert.equal((await b.call('/api/haldus/push', { token: phone('b'), platform: 'android' }, bearer(tok))).status, 200);
  assert.deepEqual(b.db._cols.orders.get('o1').pushTokens.map((t) => [t.token[0], t.email]), [['a', 'kati@example.com'], ['b', 'kati@example.com']]);
  assert.equal((await b.call('/api/haldus/logout', { pushToken: phone('a') }, bearer(tok))).status, 200);
  assert.deepEqual(tokensOn(b), [phone('b')]);
  assert.equal((await b.call('/api/haldus/push', { token: phone('a'), platform: 'ios' }, bearer(tok))).status, 401, 'the session is over');

  // A gift home's owner is its recipient: the phone is the recipient's, so it outlives the buyer's account
  const gift = { ...pushHome(), type: 'gift', recipient: { email: 'saaja@example.com', name: 'Saaja' }, contacts: [], contactEmails: [] };
  const g = boot({}, { client: HOME, orders: { o1: gift } });
  assert.equal((await g.call('/api/haldus/push', { token: phone('g'), platform: 'ios' }, bearer(await ownerOf(g, 'saaja@example.com')))).status, 200);
  assert.deepEqual(g.db._cols.orders.get('o1').pushTokens.map((t) => t.email), ['saaja@example.com']);

  // The desk the same way
  const d = boot({});
  const desk = await codeSignIn(d);
  assert.equal((await d.call('/api/haldus/push', { token: phone('c'), platform: 'ios' }, bearer(desk))).status, 200);
  assert.deepEqual(tokensOn(d, 'providers', 'p1'), [phone('c')]);
  assert.equal((await d.call('/api/haldus/logout', { pushToken: phone('c') }, bearer(desk))).status, 200);
  assert.deepEqual(tokensOn(d, 'providers', 'p1'), []);
  assert.equal(await signedIn(d, desk), false);
});

test('a phone whose session ends while it registers does not come back into the emptied list', async () => {
  for (const desk of [true, false]) {
    const b = boot({}, { client: HOME, orders: { o1: pushHome() } });
    const tok = desk ? await codeSignIn(b) : await ownerOf(b);
    const run = b.db.runTransaction;
    b.db.runTransaction = async (fn) => { b.db._cols[desk ? 'providerSessions' : 'portalSessions'].delete(sha256(tok)); return run(fn); };
    assert.equal((await b.call('/api/haldus/push', { token: phone('a'), platform: 'ios' }, bearer(tok))).status, 401);
    assert.deepEqual(tokensOn(b, ...(desk ? ['providers', 'p1'] : [])), []);
  }
});

test('a handover leaves nothing of the old family: not on the home, its visits or its wishes; the new owner\'s name is on every visit', async () => {
  const order = pushHome({ customer: { email: 'kati@example.com', name: 'Kati', phone: '+372 5555 0001', address: 'Tee 1' },
    homeProfile: { access: '8821#', pets: 'Koer', allergies: 'Lateks', specialRequests: 'Vaikselt', homeType: 'house' },
    awayPeriods: [{ id: 'a1', from: '2099-07-01', to: '2099-07-20', note: 'Kreekas' }] });
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  const visit = (orderId, status) => ({ orderId, status, customerName: 'Kati', customerEmail: 'kati@example.com', customerPhone: '+372 5555 0001', address: 'Tee 1' });
  b.db._cols.bookings = new Map([['next', visit('o1', 'scheduled')], ['done', visit('o1', 'completed')], ['other', visit('o9', 'scheduled')]]);
  const mine = (orderId) => ({ orderId, serviceId: 'babysitting', customerName: 'Kati' });
  b.db._cols.serviceRequests = new Map([['r1', mine('o1')], ['r9', mine('o9')]]);
  b.db._cols.serviceInterests = new Map([['i1', mine('o1')], ['i9', mine('o9')]]);
  assert.equal((await b.call('/api/me/handover', { confirm: true, name: 'Uus Omanik', email: 'uus@example.com' }, {}, 'portalExtrasApi')).status, 200);
  const home = b.db._cols.orders.get('o1');
  assert.deepEqual([home.homeProfile, home.awayPeriods, home.contacts], [{ homeType: 'house' }, [], []]);
  const who = (id) => { const v = b.db._cols.bookings.get(id); return [v.customerName, v.customerEmail, v.customerPhone, v.address, v.status]; };
  assert.deepEqual(who('next'), ['Uus Omanik', 'uus@example.com', '', 'Tee 1', 'scheduled']);
  assert.deepEqual(who('done'), ['Uus Omanik', 'uus@example.com', '', 'Tee 1', 'completed']);
  assert.deepEqual(who('other'), ['Kati', 'kati@example.com', '+372 5555 0001', 'Tee 1', 'scheduled']);
  assert.deepEqual([[...b.db._cols.serviceRequests.keys()], [...b.db._cols.serviceInterests.keys()]], [['r9'], ['i9']]);
});

test('an owner who deletes the account takes the home\'s wishes and noted interests along, another home keeps its own', async () => {
  const bucket = { deleteFiles: async () => {}, file: () => ({ delete: async () => {} }) };
  const b = boot({}, { client: owner(pushHome()), orders: { o1: pushHome() }, deps: { admin: { storage: () => ({ bucket: () => bucket }) } } });
  const token = 'pere'.padEnd(64, '0');
  await b.db.collection('portalSessions').doc(sha256(token)).set({ orderId: 'o1', email: 'kati@example.com', expiresAt: new Date(Date.now() + 86400000) });
  await b.db.collection('loginCodes').doc(sha256('delete:kati@example.com')).set({ codeHash: core.hashLoginCode('kati@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  const mine = (orderId) => ({ orderId, serviceId: 'babysitting', customerName: 'Kati' });
  b.db._cols.serviceRequests = new Map([['r1', mine('o1')], ['r9', mine('o9')]]);
  b.db._cols.serviceInterests = new Map([['i1', mine('o1')], ['i9', mine('o9')]]);
  const r = await b.call('/api/haldus/account/delete', { code: '654321' }, bearer(token));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(b.db._cols.orders.has('o1'), false);
  assert.deepEqual([[...b.db._cols.serviceRequests.keys()], [...b.db._cols.serviceInterests.keys()]], [['r9'], ['i9']]);
});

test('logout-all, a suspension and a handover leave no phone on the list', async () => {
  const devices = { pushTokens: [{ token: phone('a'), platform: 'ios' }], pushSubscriptions: [{ endpoint: 'https://push.example.com/1', keys: { p256dh: 'x', auth: 'y' } }] };
  const left = (row) => [row.pushTokens, row.pushSubscriptions];
  const all = boot(devices);
  assert.equal((await all.call('/api/haldus/logout-all', {})).status, 200);
  assert.deepEqual(left(all.db._cols.providers.get('p1')), [[], []]);
  const held = boot(devices);
  assert.equal((await held.call('/api/admin/providers/update', { providerId: 'p1', status: 'disabled' }, {}, 'adminProvidersApi')).status, 200);
  assert.deepEqual(left(held.db._cols.providers.get('p1')), [[], []]);
  const order = pushHome(devices);
  const b = boot({}, { client: owner(order), orders: { o1: order } });
  assert.equal((await b.call('/api/me/handover', { confirm: true, name: 'Uus Omanik', email: 'uus@example.com' }, {}, 'portalExtrasApi')).status, 200);
  assert.deepEqual(left(b.db._cols.orders.get('o1')), [[], []]);
  // The home's own „Logi välja kõikjalt“ is in index.js: the lists go after the sessions
  const index = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  const at = index.indexOf('exports.logoutAllDevices');
  assert.match(index.slice(at, at + 2500), /sessions\.docs\.map\(\(d\) => d\.ref\.delete\(\)\)\);[\s\S]{0,200}update\(\{ pushTokens: \[\], pushSubscriptions: \[\] \}\)/);
});

test('a notice goes to the home\'s present people only, and a dead token leaves the home\'s and the desk\'s list', async (t) => {
  const push = require('../push.js');
  const asked = [];
  t.mock.method(push, 'deliver', async (note, to) => { asked.push(to.tokens.map((x) => x.token || x)); return { sent: false, dead: [phone('a')] }; });
  const order = pushHome({ pushTokens: [
    { token: phone('a'), platform: 'ios', email: 'kati@example.com' }, { token: phone('b'), platform: 'ios', email: 'uku@example.com' }, { token: phone('c'), platform: 'ios', email: 'endine@example.com' }] });
  const b = boot({ services: ['cleaning'], pushTokens: [{ token: phone('a'), platform: 'ios' }, { token: phone('d'), platform: 'ios' }] }, { client: HOME, orders: { o1: order } });
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', messages: [] }]]);
  // The desk writes: the home hears. The home asks for another time: the desk hears.
  const said = await b.call('/api/haldus/requests/message', { requestId: 'r1', text: 'Tere' }, bearer(TOKEN));
  assert.equal(said.status, 200, JSON.stringify(said.body));
  assert.deepEqual(asked[0].map((x) => x[0]), ['a', 'b'], 'a removed member\'s phone stays silent');
  assert.deepEqual(tokensOn(b), [phone('b'), phone('c')]);
  const day = (n) => new Date(Date.now() + n * 86400000);
  b.db._cols.bookings = new Map([['v1', { orderId: 'o1', providerId: 'p1', status: 'scheduled', kind: 'regular', scheduledAt: { toDate: () => day(5), toMillis: () => day(5).getTime() }, endTime: { toDate: () => day(5.1), toMillis: () => day(5.1).getTime() } }]]);
  const wrote = await b.call('/api/me/requests/reschedule', { bookingId: 'v1', preferredDate: day(9).toISOString().slice(0, 10), preferredTime: '10:00' }, bearer(await ownerOf(b)), 'portalExtrasApi');
  assert.equal(wrote.status, 200, JSON.stringify(wrote.body));
  assert.deepEqual(tokensOn(b, 'providers', 'p1'), [phone('d')]);

  // The day-before reminder reads its homes itself: a dead phone leaves there too
  const r = boot({}, { orders: { o1: pushHome({ pushTokens: order.pushTokens }) } });
  r.db._cols.bookings = new Map([['v1', reminderVisit('o1', '2026-12-10T10:00:00Z')]]);
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T07:00:00Z') });
  assert.equal((await r.haldus.sendVisitReminders()).sent, 1);
  assert.deepEqual(tokensOn(r), [phone('b'), phone('c')]);
});

// ---- A code that comes, a visit that stays in view, extras that follow their clean ----

test('a second code comes a minute after the first, at once after signing in, and after a letter that failed', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const mail = { ok: true, codes: [] };
  const b = boot({}, { deps: { sendEmail: async (m) => { if (!mail.ok) return false; mail.codes.push(m.html.match(/letter-spacing:0\.12em;">(\d{6})</)[1]); return true; } } });
  const ask = () => b.call('/api/haldus/login/code', { email: 'mari@example.com' }, { authorization: '' });
  const later = (s) => t.mock.timers.tick(s * 1000);
  await ask();
  assert.equal((await ask()).status, 200, 'the second press is told the same');
  assert.equal(mail.codes.length, 1, 'a double press sends one letter');
  later(61);
  await ask();
  assert.equal(mail.codes.length, 2);
  const signed = await b.call('/api/haldus/login/verify', { email: 'mari@example.com', code: mail.codes[1], app: 'desk' }, { authorization: '' });
  assert.equal(signed.status, 200, JSON.stringify(signed.body));
  await ask();
  assert.equal(mail.codes.length, 3, 'signed out and in again within the minute');
  later(61);
  mail.ok = false;
  const failed = await ask();
  assert.equal(failed.status, 500);
  assert.deepEqual(Object.keys(failed.body.error), core.LANGS);
  mail.ok = true;
  assert.equal((await ask()).status, 200);
  assert.equal(mail.codes.length, 4, 'the next press sends at once');
});

test('the home sees its next visit, however many cancelled ones a saved schedule left ahead of it', async () => {
  const b = boot({});
  const now = new Date('2026-12-10T10:00:00Z');
  const visit = (iso, status, extra = {}) => ({ orderId: 'o1', status, scheduledAt: stampAt(iso), ...extra });
  const rows = [];
  for (let i = 1; i <= 30; i += 1) rows.push([`off${i}`, visit(new Date(now.getTime() + (i + 20) * 86400000).toISOString(), 'cancelled', { scheduleSuperseded: true })]);
  rows.push(['next', visit('2026-12-15T08:00:00Z', 'scheduled')], ['then', visit('2026-12-22T08:00:00Z', 'confirmed')]);
  rows.push(['last', visit('2026-12-08T08:00:00Z', 'completed')], ['old', visit('2026-12-01T08:00:00Z', 'cancelled', { scheduleSuperseded: true })]);
  rows.push(['other', { ...visit('2026-12-12T08:00:00Z', 'scheduled'), orderId: 'o2' }]);
  b.db._cols.bookings = new Map(rows);
  assert.deepEqual((await b.haldus.homeVisits('o1', now)).map((d) => d.id), ['then', 'next', 'last']);
  assert.match(require('node:fs').readFileSync(require.resolve('../index.js'), 'utf8'), /const bookings = \(await haldus\.homeVisits\(orderId\)\)/, 'GET /api/me reads them so');
});

const cleanAt = (iso, extra = {}) => ({ orderId: 'o1', providerId: 'p1', status: 'scheduled', kind: 'regular', scheduledAt: stampAt(iso), endTime: TS.fromMillis(Date.parse(iso) + 2 * 3600000), reminderSent: false, ...extra });
const cleanHome = (extra = {}) => ({ status: 'paid', providerId: 'p1', customer: { name: 'Kati', email: 'kati@example.com', address: 'Pikk 1' }, ...extra });
// index.js's formatters, with the words Intl gives: the letters' dates are read below
const wordDate = (date, lang, zone) => { const w = new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : 'et-EE', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone || 'Europe/Tallinn' }).format(date); return w.charAt(0).toUpperCase() + w.slice(1); };
const clock = (date, zone, country) => core.clockText(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone || 'Europe/Tallinn' }).format(date), country);
const deskOf = (orders, bookings, provider = {}, deps = {}) => {
  const b = boot({ services: ['cleaning'], ...provider }, { orders, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock, ...deps } });
  b.db._cols.bookings = new Map(Object.entries(bookings));
  return b;
};
const at = (b, id) => b.db._cols.bookings.get(id).scheduledAt.toDate().toISOString();

test('the flowers and the windows booked onto a clean move with it; another day\'s extra stays, and one letter goes out', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const visits = () => ({
    clean: cleanAt('2026-12-15T08:00:00Z', { reminderSent: true }),
    flowers: cleanAt('2026-12-15T07:00:00Z', { kind: 'extra', serviceId: 'flowers' }),
    windows: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'windows' }),
    evening: cleanAt('2026-12-15T15:00:00Z', { kind: 'extra', serviceId: 'windows' }),
    other: cleanAt('2026-12-16T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }),
  });
  const moved = { clean: '2026-12-17T10:00:00.000Z', flowers: '2026-12-17T09:00:00.000Z', windows: '2026-12-17T10:00:00.000Z', evening: '2026-12-15T15:00:00.000Z', other: '2026-12-16T08:00:00.000Z' };
  const where = (b) => Object.fromEntries(Object.keys(moved).map((id) => [id, at(b, id)]));
  const b = deskOf({ o1: cleanHome() }, visits());
  const r = await b.call('/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-17', time: '12:00' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(where(b), moved);
  assert.equal(b.mails.length, 1);
  assert.equal(b.db._cols.bookings.get('clean').reminderSent, false);
  // The family asked for the new time and the desk confirms it
  const c = deskOf({ o1: cleanHome() }, visits());
  c.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', type: 'reschedule', targetBookingId: 'clean', status: 'requested', customerName: 'Kati' }]]);
  const ok = await c.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-17', time: '12:00' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.deepEqual(where(c), moved);
  // Reminded this morning and moved a day on: reminded again before the new time
  t.mock.timers.setTime(Date.parse('2026-12-14T10:00:00Z'));
  const eve = deskOf({ o1: cleanHome() }, visits());
  assert.equal((await eve.call('/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-16', time: '12:00' })).status, 200);
  assert.equal(eve.db._cols.bookings.get('clean').reminderSent, false);
  // An extra moved by itself takes nothing along
  const alone = deskOf({ o1: cleanHome() }, visits());
  await alone.call('/api/haldus/visits/reschedule', { bookingId: 'windows', date: '2026-12-17', time: '12:00' });
  assert.deepEqual([at(alone, 'clean'), at(alone, 'flowers')], ['2026-12-15T08:00:00.000Z', '2026-12-15T07:00:00.000Z']);
});

// What rides with the clean of 15.12 and what does not, each extra from its own wish
const cleanDay = () => ({
  clean: cleanAt('2026-12-15T08:00:00Z', { source: 'schedule', scheduleOccurrence: '2026-12-15' }),
  flowers: cleanAt('2026-12-15T07:00:00Z', { kind: 'extra', serviceId: 'flowers', source: 'request', requestId: 'rf' }),
  windows: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'windows', source: 'request', requestId: 'rw' }),
  evening: cleanAt('2026-12-15T15:00:00Z', { kind: 'extra', serviceId: 'windows', source: 'request', requestId: 're' }),
  other: cleanAt('2026-12-16T08:00:00Z', { kind: 'extra', serviceId: 'flowers', source: 'request', requestId: 'ro' }),
});
const cleanWishes = () => new Map(['rf', 'rw', 're', 'ro'].map((id) => [id, { orderId: 'o1', providerId: 'p1', status: 'confirmed', serviceId: id === 'rf' || id === 'ro' ? 'flowers' : 'windows', customerName: 'Kati' }]));
const states = (b, col, ids) => Object.fromEntries(ids.map((id) => [id, b.db._cols[col].get(id).status]));
const VISITS = ['clean', 'flowers', 'windows', 'evening', 'other'];
const WISHES = ['rf', 'rw', 're', 'ro'];

test('a clean the desk cancels takes its flowers and windows with it: one letter, one push, and each wish opens again with the reason', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push([note.type, note.title, note.body]); return { sent: true, dead: [] }; });
  const b = deskOf({ o1: cleanHome() }, cleanDay());
  b.db._cols.serviceRequests = cleanWishes();
  const r = await b.call('/api/haldus/visits/cancel', { bookingId: 'clean', reason: 'Olen haige.' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(states(b, 'bookings', VISITS), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'requested', rw: 'requested', re: 'confirmed', ro: 'confirmed' });
  assert.equal(b.db._cols.serviceRequests.get('rf').messages[0].text, 'Aeg tühistatud: Olen haige.');
  assert.equal(b.mails.length, 1);
  assert.deepEqual(pushed, [['visit_time', 'Visiit jääb ära', 'Teisipäev, 15. detsember, 10:00']]);
  // A wish the family has withdrawn does not open again
  const gone = deskOf({ o1: cleanHome() }, { ...cleanDay(), flowers: { ...cleanDay().flowers, status: 'cancelled' } });
  gone.db._cols.serviceRequests = cleanWishes();
  gone.db._cols.serviceRequests.get('rf').status = 'cancelled';
  await gone.call('/api/haldus/visits/cancel', { bookingId: 'clean' });
  assert.equal(gone.db._cols.serviceRequests.get('rf').status, 'cancelled');
  // An extra cancelled by itself leaves the clean and the other extras
  const alone = deskOf({ o1: cleanHome() }, cleanDay());
  alone.db._cols.serviceRequests = cleanWishes();
  await alone.call('/api/haldus/visits/cancel', { bookingId: 'flowers' });
  assert.deepEqual(states(alone, 'bookings', VISITS), { clean: 'scheduled', flowers: 'cancelled', windows: 'scheduled', evening: 'scheduled', other: 'scheduled' });
  // Flowers ordered with an extra clean share its wish: it opens once, with one line
  const pair = deskOf({ o1: cleanHome() }, { extra: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'extra-clean', requestId: 'r1' }), flowers: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'flowers', requestId: 'r1' }) });
  pair.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'confirmed', serviceId: 'extra-clean' }]]);
  await pair.call('/api/haldus/visits/cancel', { bookingId: 'extra' });
  assert.deepEqual(states(pair, 'bookings', ['extra', 'flowers']), { extra: 'cancelled', flowers: 'cancelled' });
  assert.equal(pair.db._cols.serviceRequests.get('r1').messages.length, 1);
});

test('a new schedule keeps the flowers and windows with the day\'s clean at its new hour, and drops them from a day that loses its clean', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const change = async (schedule) => {
    const b = deskOf({ o1: cleanHome() }, cleanDay());
    b.db._cols.serviceRequests = cleanWishes();
    const r = await b.call('/api/haldus/schedule', { orderId: 'o1', schedule });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const cleans = [...b.db._cols.bookings.values()].filter((v) => v.kind === 'regular' && v.status === 'scheduled').map((v) => v.scheduledAt.toDate().toISOString()).sort();
    return { b, cleans };
  };
  // Tuesdays at 12:00 instead of 10:00: the flowers used to stand for the clean, and 15.12 was left without one
  const later = await change({ frequency: 'weekly', anchorDate: '2026-12-15', time: '12:00', durationMin: 120 });
  assert.equal(later.cleans[0], '2026-12-15T10:00:00.000Z');
  assert.deepEqual([at(later.b, 'flowers'), at(later.b, 'windows'), at(later.b, 'evening')], ['2026-12-15T09:00:00.000Z', '2026-12-15T10:00:00.000Z', '2026-12-15T15:00:00.000Z']);
  assert.deepEqual(states(later.b, 'serviceRequests', WISHES), { rf: 'confirmed', rw: 'confirmed', re: 'confirmed', ro: 'confirmed' });
  // An hour later or earlier: the windows still stand at 10:00 and cross the new clean until they follow it
  for (const [time, clean, flowers] of [['11:00', '09:00', '08:00'], ['09:00', '07:00', '06:00']]) {
    const near = await change({ frequency: 'weekly', anchorDate: '2026-12-15', time, durationMin: 120 });
    assert.equal(near.cleans[0], `2026-12-15T${clean}:00.000Z`);
    assert.deepEqual([at(near.b, 'flowers'), at(near.b, 'windows')], [`2026-12-15T${flowers}:00.000Z`, `2026-12-15T${clean}:00.000Z`]);
    assert.deepEqual(states(near.b, 'serviceRequests', WISHES), { rf: 'confirmed', rw: 'confirmed', re: 'confirmed', ro: 'confirmed' });
  }
  // Thursdays: nobody comes on 15.12
  const other = await change({ frequency: 'weekly', anchorDate: '2026-12-17', time: '10:00', durationMin: 120 });
  assert.equal(other.cleans[0], '2026-12-17T08:00:00.000Z');
  assert.deepEqual(states(other.b, 'bookings', VISITS), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(other.b, 'serviceRequests', WISHES), { rf: 'requested', rw: 'requested', re: 'confirmed', ro: 'confirmed' });
});

test('a family that goes away loses the clean with its extras, and gets both back when the dates are removed', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push(note.title); return { sent: true, dead: [] }; });
  const order = cleanHome();
  const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
  b.db._cols.bookings = new Map(Object.entries(cleanDay()));
  b.db._cols.serviceRequests = cleanWishes();
  const r = await b.call('/api/me/away', { from: '2026-12-15', to: '2026-12-15' }, {}, 'portalExtrasApi');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(states(b, 'bookings', VISITS), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'cancelled', rw: 'cancelled', re: 'confirmed', ro: 'confirmed' });
  const id = b.db._cols.orders.get('o1').awayPeriods[0].id;
  Object.assign(order, b.db._cols.orders.get('o1'));
  const back = await b.call('/api/me/away/remove', { periodId: id }, {}, 'portalExtrasApi');
  assert.equal(back.status, 200, JSON.stringify(back.body));
  assert.deepEqual(states(b, 'bookings', VISITS), { clean: 'scheduled', flowers: 'scheduled', windows: 'scheduled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'confirmed', rw: 'confirmed', re: 'confirmed', ro: 'confirmed' });
  assert.deepEqual(pushed, [], 'the family did it itself');
});

test('a family cancels one clean itself: its extras and their wishes go with it, the housekeeper alone is told once, and the rhythm leaves the day empty', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push([note.type, note.audience, note.title, note.body]); return { sent: true, dead: [] }; });
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-15', time: '10:00', durationMin: 120, providerId: 'p1' };
  const order = cleanHome({ schedule });
  const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order, o2: cleanHome() }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
  b.db._cols.bookings = new Map(Object.entries({ ...cleanDay(), past: cleanAt('2026-12-08T08:00:00Z'), // Her other home's visit is on another day: at the same start it would hold 15.12 as taken and hide a visit written again
    theirs: { ...cleanAt('2026-12-18T08:00:00Z'), orderId: 'o2' } }));
  b.db._cols.serviceRequests = cleanWishes();
  const cancel = (bookingId, note) => b.call('/api/me/requests/cancel-visit', { bookingId, note }, {}, 'portalExtrasApi');
  assert.equal((await cancel(undefined)).status, 404, 'no visit named');
  assert.equal((await cancel('theirs')).status, 404, 'another home\'s visit');
  assert.equal((await cancel('past')).status, 400, 'a visit already behind');
  assert.equal(b.mails.length, 0);

  const r = await cancel('clean', 'Oleme reisil');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.cancelled.sort(), ['clean', 'flowers', 'windows']);
  assert.deepEqual(states(b, 'bookings', [...VISITS, 'past', 'theirs']), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled', past: 'scheduled', theirs: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'cancelled', rw: 'cancelled', re: 'confirmed', ro: 'confirmed' });
  for (const id of ['clean', 'flowers', 'windows']) {
    const v = b.db._cols.bookings.get(id);
    assert.deepEqual([v.cancelledBy, v.cancelReason], ['client', 'Pere tühistas visiidi'], id);
    // Marked as none of these, the rhythm does not write the day again and removing an away period does not bring it back
    assert.deepEqual([v.heldForReschedule, v.scheduleSuperseded, v.awayPeriodId], [undefined, undefined, undefined], id);
  }
  assert.equal(b.db._cols.bookings.get('clean').scheduleOccurrence, '2026-12-15');
  assert.equal(b.db._cols.serviceRequests.get('rf').cancelledBy, 'client');
  // One letter and one push, to her and not to the family
  assert.deepEqual(b.mails.map((m) => m.to), ['mari@example.com']);
  assert.equal(b.mails[0].subject, 'SUKODA | Visiit tühistatud — Kati');
  const said = b.mails[0].html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(said, /Kati tühistas visiidi: teisipäev, 15\. detsember, 10:00\. .*Jääb ära 10:00 Teisipäev, 15\. detsember.*Aadress: Pikk 1 .*Värsked lilled: Teisipäev, 15\. detsember, 09:00 .*Aknad ja rõdu: Teisipäev, 15\. detsember, 10:00 .*Märkus: Oleme reisil .*Sul pole vaja midagi teha\. Teised ajad jäävad samaks\./);
  assert.deepEqual(pushed, [['visit_time', 'provider', 'Visiit tühistatud', 'Kati tühistas visiidi: teisipäev, 15. detsember, 10:00.']]);

  const again = await cancel('clean');
  assert.equal(again.status, 400, 'a second press');
  assert.equal(again.body.error, 'Seda visiiti ei saa enam tühistada. Visiit on alanud, tehtud või tühistatud.');
  assert.equal(b.mails.length, 1);

  // The nightly top-up fills the weeks after it and leaves 15.12 alone
  t.mock.timers.setTime(Date.parse('2026-12-11T05:00:00Z')); // 07:00 in Tallinn
  await b.haldus.functions.generateScheduledVisits();
  const live = [...b.db._cols.bookings.values()].filter((v) => v.orderId === 'o1' && v.source === 'schedule' && v.status !== 'cancelled').map((v) => v.scheduledAt.toDate().toISOString().slice(0, 10)).sort();
  assert.deepEqual(live.slice(0, 2), ['2026-12-22', '2026-12-29']);
  assert.ok(!live.includes('2026-12-15'), 'the cancelled day is not written again');
  assert.equal(b.db._cols.bookings.get('clean').status, 'cancelled');
});

const cancelDesk = (t, { bookings, wishes = cleanWishes(), order = cleanHome(), deps = {} }) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push([note.title, note.body]); return { sent: true, dead: [] }; });
  const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock, ...deps } });
  b.db._cols.bookings = new Map(Object.entries(bookings));
  b.db._cols.serviceRequests = wishes;
  return { b, pushed, cancel: (bookingId, note) => b.call('/api/me/requests/cancel-visit', { bookingId, note }, {}, 'portalExtrasApi') };
};

test('a family cancels only the windows: the clean stays, and her letter and push name the windows, not the visit', async (t) => {
  const { b, pushed, cancel } = cancelDesk(t, { bookings: cleanDay() });
  const r = await cancel('windows');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.cancelled, ['windows']);
  assert.deepEqual(states(b, 'bookings', VISITS), { clean: 'scheduled', flowers: 'scheduled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'confirmed', rw: 'cancelled', re: 'confirmed', ro: 'confirmed' });
  assert.equal(b.mails[0].subject, 'SUKODA | Teenus tühistatud: Aknad ja rõdu — Kati');
  const said = b.mails[0].html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(said, /Teenus tühistatud .*Kati tühistas teenuse „Aknad ja rõdu“: teisipäev, 15\. detsember, 10:00\. Koristus jääb samaks\. .*Sul pole vaja midagi teha\. Teised ajad jäävad samaks\./);
  assert.doesNotMatch(said + b.mails[0].subject, /[Vv]isii/, 'the visit itself is not off');
  assert.deepEqual(pushed, [['Teenus tühistatud', 'Kati tühistas teenuse „Aknad ja rõdu“: teisipäev, 15. detsember, 10:00. Koristus jääb samaks.']]);

  // Flowers on a day without a clean: nothing is said about a clean
  assert.equal((await cancel('other')).status, 200);
  assert.deepEqual(pushed[1], ['Teenus tühistatud', 'Kati tühistas teenuse „Värsked lilled“: kolmapäev, 16. detsember, 10:00.']);
  assert.doesNotMatch(b.mails[1].html, /Koristus jääb samaks/);
});

test('her letter about a cancelled service names it in every language, and says the clean stays only when one does', () => {
  const b = boot({});
  const { visitCancelledProviderEmail } = b.haldus.emails;
  const booking = cleanDay().windows;
  for (const [lang, subject, body, stays] of [
    ['et', 'SUKODA | Teenus tühistatud: Aknad ja rõdu — Kati', /^Kati tühistas teenuse „Aknad ja rõdu“: /, ' Koristus jääb samaks.'],
    ['en', 'SUKODA | Service cancelled: Windows and balcony — Kati', /^Kati cancelled a service: Windows and balcony, /, ' The clean stays as planned.'],
    ['ru', 'SUKODA | Услуга отменена: Окна и балкон — Kati', /^Kati: услуга «Окна и балкон» отменена \(/, ' Уборка остаётся в силе.'],
    ['es', 'SUKODA | Servicio cancelado: Ventanas y balcón — Kati', /^Kati ha cancelado un servicio: Ventanas y balcón, /, ' La limpieza sigue igual.'],
  ]) {
    const mail = visitCancelledProviderEmail({ order: cleanHome(), booking, lang, zone: 'Europe/Tallinn', cleanStays: true });
    assert.equal(mail.subject, subject, lang);
    assert.match(mail.push.body, body, lang);
    assert.ok(mail.push.body.endsWith(stays), `${lang}: ${mail.push.body}`);
    const alone = visitCancelledProviderEmail({ order: cleanHome(), booking, lang, zone: 'Europe/Tallinn' });
    assert.ok(!alone.push.body.includes(stays.trim()), `${lang}: ${alone.push.body}`);
  }
});

test('flowers cancelled off an ordered clean leave the wish they share with it; the clean cancelled after them closes it', async (t) => {
  const { b, cancel } = cancelDesk(t, {
    bookings: {
      extra: cleanAt('2026-12-17T12:00:00Z', { kind: 'extra', serviceId: 'extra-clean', source: 'request', requestId: 'r1' }),
      fl: cleanAt('2026-12-17T12:00:00Z', { kind: 'extra', serviceId: 'flowers', source: 'request', requestId: 'r1' }),
    },
    wishes: new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'confirmed', serviceId: 'extra-clean', addons: ['flowers'], customerName: 'Kati' }]]),
  });
  assert.deepEqual((await cancel('fl')).body.cancelled, ['fl']);
  assert.deepEqual(states(b, 'bookings', ['extra', 'fl']), { extra: 'scheduled', fl: 'cancelled' });
  assert.equal(b.db._cols.serviceRequests.get('r1').status, 'confirmed', 'the clean it was ordered for is still coming');
  assert.equal((await cancel('extra')).status, 200);
  assert.deepEqual([b.db._cols.serviceRequests.get('r1').status, b.db._cols.serviceRequests.get('r1').cancelledBy], ['cancelled', 'client']);
});

test('a clean that stood in for a rhythm day and was cancelled by the family is not written again by the nightly top-up', async (t) => {
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-15', time: '10:00', durationMin: 120, providerId: 'p1' };
  const { b, cancel } = cancelDesk(t, {
    order: cleanHome({ schedule }),
    // Added by hand on a rhythm day, and one on a day the rhythm does not have
    bookings: { hand: cleanAt('2026-12-22T10:00:00Z', { source: 'manual' }), off: cleanAt('2026-12-23T10:00:00Z', { source: 'manual' }) },
  });
  assert.equal((await cancel('hand')).status, 200);
  assert.equal((await cancel('off')).status, 200);
  assert.equal(b.db._cols.bookings.get('hand').scheduleOccurrence, '2026-12-22');
  assert.equal(b.db._cols.bookings.get('off').scheduleOccurrence, undefined, 'not a day of the rhythm');
  t.mock.timers.setTime(Date.parse('2026-12-11T05:00:00Z')); // 07:00 in Tallinn
  await b.haldus.functions.generateScheduledVisits();
  const live = [...b.db._cols.bookings.values()].filter((v) => v.orderId === 'o1' && v.status !== 'cancelled').map((v) => v.scheduledAt.toDate().toISOString().slice(0, 10)).sort();
  assert.deepEqual(live.slice(0, 2), ['2026-12-15', '2026-12-29']);
});

test('two presses of „Tühista visiit“ at once: one cancels and tells her, the other hears the visit is already off', async (t) => {
  const { b, cancel } = cancelDesk(t, { bookings: cleanDay() });
  const both = await Promise.all([cancel('clean'), cancel('clean')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 400]);
  assert.equal(both.find((r) => r.status === 400).body.error, 'Seda visiiti ei saa enam tühistada. Visiit on alanud, tehtud või tühistatud.');
  assert.equal(b.mails.length, 1);
});

test('a letter that cannot be sent does not undo the cancel', async (t) => {
  const { b, cancel } = cancelDesk(t, { bookings: cleanDay(), deps: { sendEmail: async () => { throw new Error('resend down'); } } });
  t.mock.method(console, 'error', () => {});
  const r = await cancel('clean');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(states(b, 'bookings', ['clean', 'flowers', 'windows']), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled' });
});

test('a family that gives up on a new time leaves no flowers on the day of the released clean', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const order = cleanHome();
  const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order }, deps: { formatDate: wordDate, formatTime: clock } });
  b.db._cols.bookings = new Map(Object.entries({ ...cleanDay(), clean: { ...cleanDay().clean, status: 'cancelled', heldForReschedule: true } }));
  b.db._cols.serviceRequests = new Map([...cleanWishes(), ['r1', { orderId: 'o1', providerId: 'p1', type: 'reschedule', targetBookingId: 'clean', status: 'requested', customerName: 'Kati' }]]);
  assert.equal((await b.call('/api/me/requests/cancel', { requestId: 'r1' }, {}, 'portalExtrasApi')).status, 200);
  assert.deepEqual(states(b, 'bookings', VISITS), { clean: 'cancelled', flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled', other: 'scheduled' });
  assert.deepEqual(states(b, 'serviceRequests', WISHES), { rf: 'cancelled', rw: 'cancelled', re: 'confirmed', ro: 'confirmed' });
  // She has confirmed the flowers, so her letter names what goes with the wish
  assert.equal(b.mails.length, 1);
  assert.match(b.mails[0].html, /Jääb ära[\s\S]*Värsked lilled · Teisipäev, 15\. detsember, 09:00[\s\S]*Aknad ja rõdu · Teisipäev, 15\. detsember, 10:00/);
});

test('a declined new time put away: the extras of a day without a clean go and she is told; on a day with a new clean they stay', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const putAway = async (more) => {
    const order = cleanHome();
    const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order }, deps: { formatDate: wordDate, formatTime: clock } });
    b.db._cols.bookings = new Map(Object.entries({ ...cleanDay(), clean: { ...cleanDay().clean, status: 'cancelled', heldForReschedule: true }, ...more }));
    b.db._cols.serviceRequests = new Map([...cleanWishes(), ['r1', { orderId: 'o1', providerId: 'p1', type: 'reschedule', targetBookingId: 'clean', status: 'declined', customerName: 'Kati' }]]);
    b.db._cols.serviceRequests.delete('rw'); // a wish that is gone stops nothing
    assert.equal((await b.call('/api/me/requests/cancel', { requestId: 'r1' }, {}, 'portalExtrasApi')).status, 200);
    return b;
  };
  const gone = await putAway({});
  assert.deepEqual(states(gone, 'bookings', ['flowers', 'windows', 'evening']), { flowers: 'cancelled', windows: 'cancelled', evening: 'scheduled' });
  assert.equal(gone.mails.length, 1);
  assert.match(gone.mails[0].html, /Värsked lilled/);
  const live = await putAway({ clean: cleanDay().clean });
  assert.deepEqual(states(live, 'bookings', VISITS), { clean: 'scheduled', flowers: 'scheduled', windows: 'scheduled', evening: 'scheduled', other: 'scheduled' }, 'the clean itself stands');
  const again = await putAway({ clean2: cleanAt('2026-12-15T08:00:00Z') });
  assert.deepEqual(states(again, 'bookings', ['clean2', 'flowers', 'windows']), { clean2: 'scheduled', flowers: 'scheduled', windows: 'scheduled' });
  assert.equal(again.mails.length, 0, 'nothing changed for her');
});

test('two cleans on one day: flowers ordered with the afternoon one stay with it when the morning one is dropped', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const day = () => ({
    clean: cleanAt('2026-12-15T06:00:00Z', { source: 'schedule', scheduleOccurrence: '2026-12-15' }),
    extra: cleanAt('2026-12-15T12:00:00Z', { kind: 'extra', serviceId: 'extra-clean', requestId: 'r1' }),
    flowers: cleanAt('2026-12-15T12:00:00Z', { kind: 'extra', serviceId: 'flowers', requestId: 'r1' }),
  });
  const wish = () => new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'confirmed', serviceId: 'extra-clean', bookingId: 'extra' }]]);
  const same = (b) => {
    assert.deepEqual(states(b, 'bookings', ['clean', 'extra', 'flowers']), { clean: 'cancelled', extra: 'scheduled', flowers: 'scheduled' });
    assert.equal(b.db._cols.serviceRequests.get('r1').status, 'confirmed');
    assert.equal(at(b, 'flowers'), '2026-12-15T12:00:00.000Z');
  };
  for (const [path, body] of [
    ['/api/haldus/visits/cancel', { bookingId: 'clean' }],
    ['/api/haldus/schedule', { orderId: 'o1', schedule: { frequency: 'weekly', anchorDate: '2026-12-17', time: '10:00', durationMin: 120 } }],
  ]) {
    const b = deskOf({ o1: cleanHome() }, day());
    b.db._cols.serviceRequests = wish();
    assert.equal((await b.call(path, body)).status, 200, path);
    same(b);
  }
  const order = cleanHome();
  const b = boot({ services: ['cleaning'] }, { client: owner(order), orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
  b.db._cols.bookings = new Map(Object.entries(day()));
  b.db._cols.serviceRequests = wish();
  assert.equal((await b.call('/api/me/away', { from: '2026-12-15', to: '2026-12-15' }, {}, 'portalExtrasApi')).status, 200);
  same(b);
});

test('the nightly top-up writes a letter and leaves the phone quiet; a deep clean covers its day, and a visit in the way is told to her', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T05:00:00Z') }); // 07:00 in Tallinn
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push(note.type); return { sent: true, dead: [] }; });
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-10', time: '10:00', durationMin: 120, providerId: 'p1' };
  const b = deskOf({ o1: cleanHome({ schedule }) }, {
    deep: cleanAt('2026-12-10T08:00:00Z', { kind: 'extra', serviceId: 'deep-clean' }),
    windows: cleanAt('2026-12-17T09:00:00Z', { kind: 'extra', serviceId: 'windows' }), // 11:00, across the clean at 10:00
    flowers: cleanAt('2026-12-31T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }),
  });
  await b.haldus.functions.generateScheduledVisits();
  const days = [...b.db._cols.bookings.values()].filter((v) => v.source === 'schedule').map((v) => v.scheduledAt.toDate().toISOString().slice(0, 10)).sort();
  assert.deepEqual(days.slice(0, 2), ['2026-12-31', '2027-01-07'], 'deep clean 10.12, windows 17.12, holiday 24.12');
  assert.deepEqual(pushed, []);
  assert.ok(b.mails.some((m) => m.to === 'kati@example.com'), 'the family gets the letter');
  const told = b.mails.filter((m) => m.to === 'mari@example.com').map((m) => m.html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ')).join(' | ');
  assert.match(told, /17\. detsember/);
});

test('every time the housekeeper sets, moves or drops rings in the family\'s phone in its language; notify off is silent', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push([note.type, note.title, note.body]); return { sent: true, dead: [] }; });
  const run = async (path, body, home = {}, visits = { clean: cleanAt('2026-12-15T08:00:00Z') }) => {
    pushed.length = 0;
    const b = deskOf({ o1: cleanHome(home) }, visits);
    const r = await b.call(path, body);
    assert.equal(r.status, 200, path + JSON.stringify(r.body));
    return pushed.slice();
  };
  assert.deepEqual(await run('/api/haldus/visits', { orderId: 'o1', date: '2026-12-18', time: '10:00' }), [['visit_time', 'Sinu aeg on kinnitatud', 'Reede, 18. detsember, 10:00']]);
  assert.deepEqual(await run('/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-17', time: '12:00' }, { lang: 'en' }), [['visit_time', 'Your visit time changed', 'Thursday 17 December, 12:00']]);
  assert.deepEqual(await run('/api/haldus/visits/cancel', { bookingId: 'clean' }), [['visit_time', 'Visiit jääb ära', 'Teisipäev, 15. detsember, 10:00']]);
  const [missed] = await run('/api/haldus/visits/missed', { bookingId: 'clean' }, {}, { clean: cleanAt('2026-12-10T08:00:00Z') });
  assert.deepEqual(missed.slice(0, 2), ['visit_time', 'Ei saanud sisse']);
  assert.match(missed[2], /Uus aeg: reede, 11\. detsember, 10:00\./);
  const [away] = await run('/api/haldus/away', { from: '2026-12-14', to: '2026-12-16' });
  assert.deepEqual(away.slice(0, 2), ['visit_time', 'Visiidi aeg muutus']);
  const [schedule] = await run('/api/haldus/schedule', { orderId: 'o1', schedule: { frequency: 'weekly', anchorDate: '2026-12-17', time: '10:00', durationMin: 120 } }, {}, {});
  assert.deepEqual(schedule, ['visit_time', 'Sinu järgmised koristusajad', 'Neljapäev, 17. detsember, 10:00']);
  assert.deepEqual(await run('/api/haldus/customers/away', { orderId: 'o1', from: '2026-12-15', to: '2026-12-15' }), [['visit_time', 'Eemalolek on kirjas', 'Mari märkis, et oled eemal. Sel ajal visiite ei toimu.']]);
  const period = { awayPeriods: [{ id: 'a1', from: '2026-12-15', to: '2026-12-15', createdBy: 'provider' }] };
  assert.deepEqual(await run('/api/haldus/customers/away/remove', { orderId: 'o1', periodId: 'a1' }, period), [['visit_time', 'Eemalolek on eemaldatud', 'Mari teab, et oled siiski kodus. Visiidid jätkuvad tavapäraselt.']]);
  const weekly = { orderId: 'o1', schedule: { frequency: 'weekly', anchorDate: '2026-12-17', time: '10:00', durationMin: 120 } };
  for (const [path, body] of [['/api/haldus/visits', { orderId: 'o1', date: '2026-12-18', time: '10:00' }], ['/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-17', time: '12:00' }], ['/api/haldus/visits/cancel', { bookingId: 'clean' }], ['/api/haldus/schedule', weekly]]) {
    assert.deepEqual(await run(path, { ...body, notify: false }), [], path);
  }
});

test('ending the repeating visits tells the family once what drops out, flowers included; a visit that stays gets the usual letter', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push([note.type, note.title, note.body]); return { sent: true, dead: [] }; });
  const schedule = { active: true, frequency: 'weekly', anchorDate: '2026-12-15', time: '10:00', durationMin: 120, providerId: 'p1' };
  const end = async (more = {}, body = {}) => {
    pushed.length = 0;
    const b = deskOf({ o1: cleanHome({ schedule, source: 'manual', billing: 'provider', createdBy: 'provider:p1' }) }, {
      clean: cleanAt('2026-12-15T08:00:00Z', { source: 'schedule', scheduleOccurrence: '2026-12-15' }),
      flowers: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }),
      ...more,
    });
    const r = await b.call('/api/haldus/schedule', { orderId: 'o1', schedule: { active: false }, ...body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const letters = b.mails.filter((m) => m.to === 'kati@example.com').map((m) => ({ subject: m.subject, text: m.html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ') }));
    return { b, r, letters, pushed: pushed.slice() };
  };
  const ended = await end();
  assert.equal(ended.r.body.notified, true);
  assert.equal(ended.b.db._cols.bookings.get('flowers').status, 'cancelled');
  assert.deepEqual(ended.letters.map((m) => m.subject), ['SUKODA | Korduvad visiidid on lõpetatud']);
  assert.match(ended.letters[0].text, /Ära jäävad visiidid Teisipäev, 15\. detsember, 10:00 .*Lilled · Teisipäev, 15\. detsember, 10:00/i);
  assert.deepEqual(ended.pushed, [['visit_time', 'Korduvad visiidid on lõpetatud', 'Mari lõpetas sinu korduvad visiidid.']]);

  const stays = await end({ own: cleanAt('2026-12-18T08:00:00Z') });
  assert.deepEqual(stays.letters.map((m) => m.subject), ['SUKODA | Sinu järgmised koristusajad']);
  // A handyman's visit is not hers: it neither hides the ending nor drops out
  const other = await end({ fix: cleanAt('2026-12-18T08:00:00Z', { providerId: 'p2', serviceId: 'small-repairs' }) });
  assert.deepEqual(other.letters.map((m) => m.subject), ['SUKODA | Korduvad visiidid on lõpetatud']);
  assert.doesNotMatch(other.letters[0].text, /18\. detsember/);
  const quiet = await end({}, { notify: false });
  assert.deepEqual([quiet.letters, quiet.pushed, quiet.r.body.notified], [[], [], false]);
});

test('repeating visits ended while the family is away: they hear it, and coming home early brings back neither the clean nor its flowers', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const schedule = { active: true, frequency: 'monthly', anchorDate: '2026-12-15', time: '10:00', durationMin: 120, providerId: 'p1' };
  const away = { status: 'cancelled', cancelReason: 'Klient eemal', awayPeriodId: 'a1' };
  const b = deskOf({ o1: cleanHome({ schedule, awayPeriods: [{ id: 'a1', from: '2026-12-14', to: '2026-12-20', createdBy: 'provider' }] }) }, {
    clean: cleanAt('2026-12-15T08:00:00Z', { source: 'schedule', scheduleOccurrence: '2026-12-15', ...away }),
    flowers: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'flowers', ...away }),
    own: cleanAt('2026-12-18T08:00:00Z', { kind: 'extra', serviceId: 'windows', ...away }),
  });
  assert.equal((await b.call('/api/haldus/schedule', { orderId: 'o1', schedule: { active: false } })).status, 200);
  assert.deepEqual(b.mails.filter((m) => m.to === 'kati@example.com').map((m) => m.subject), ['SUKODA | Korduvad visiidid on lõpetatud']);
  assert.equal((await b.call('/api/haldus/schedule', { orderId: 'o1', schedule: { active: false } })).body.notified, false, 'saved again, it says nothing');
  assert.equal((await b.call('/api/haldus/customers/away/remove', { orderId: 'o1', periodId: 'a1' })).status, 200);
  assert.deepEqual(['clean', 'flowers', 'own'].map((id) => b.db._cols.bookings.get(id).status), ['cancelled', 'cancelled', 'scheduled']);
});

test('a family\'s wish goes to its housekeeper and SUKODA gets no copy; a question from a home with no housekeeper reaches SUKODA', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const ask = async (home, body, desk = {}) => {
    const b = boot({ services: ['cleaning'], ...desk }, { client: HOME, orders: { o1: cleanHome(home) }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
    const r = await b.call('/api/me/requests', body, bearer(await ownerOf(b)), 'portalExtrasApi');
    assert.equal(r.status, 200, JSON.stringify(r.body));
    named = r.body.providerName;
    return b.mails;
  };
  let named;
  const to = (mails) => mails.map((m) => m.to).sort();
  const toKati = (mails) => mails.find((m) => m.to === 'kati@example.com').html;
  const clean = { serviceId: 'extra-clean', preferredDate: '2026-12-29', timeWindow: 'morning' };
  const hers = await ask({}, clean);
  assert.deepEqual([to(hers), named], [['kati@example.com', 'mari@example.com'], 'Mari']);
  assert.match(toKati(hers), /Mari sai sinu soovi kätte/);
  // Her desk is suspended, or has no address: she cannot answer, so SUKODA does, and the family is not promised her
  for (const desk of [{ status: 'disabled' }, { email: '' }]) {
    const mails = await ask({}, clean, desk);
    assert.deepEqual([to(mails), named], [['kati@example.com', 'x@example.com'], null], JSON.stringify(desk));
    assert.match(toKati(mails), /Sinu soov on kirjas/);
    assert.doesNotMatch(toKati(mails), /Mari/);
  }
  const alone = await ask({ providerId: null, lang: 'ru' }, { serviceId: 'cleaning-note', note: 'Kas keegi saab tulla?', access: 'Võti matt' });
  assert.deepEqual(to(alone), ['kati@example.com', 'x@example.com']);
  const ours = alone.find((m) => m.to === 'x@example.com');
  assert.match(ours.subject, /suunamata/);
  assert.ok(!CYRILLIC.test(ours.subject));
  assert.doesNotMatch(ours.html, /Võti matt/, 'the way in is for a housekeeper only');
});

test('what a family does later goes where its wish goes: to the desk, or to SUKODA when nobody can answer there', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const wish = (more) => ({ orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati', messages: [], ...more });
  const does = {
    message: ['/api/me/requests/message', { requestId: 'r1', text: 'Kas tuled homme?' }],
    cancel: ['/api/me/requests/cancel', { requestId: 'r1' }],
    'new time': ['/api/me/requests/reschedule', { bookingId: 'v1', preferredDate: '2026-12-17', preferredTime: '10:00' }],
    // Asked before SUKODA let the old time go at once: opening the page lets it go and tells the desk
    'old time let go': ['/api/me/extras', undefined],
    'offer taken': ['/api/me/requests/accept-proposal', { requestId: 'r1' }],
    'offered new time taken': ['/api/me/requests/accept-proposal', { requestId: 'r1' }],
    away: ['/api/me/away', { from: '2026-12-15', to: '2026-12-16' }],
    'home after all': ['/api/me/away/remove', { periodId: 'a1' }],
  };
  // Letters that tell the family who knows or who set the time
  const naming = ['offer taken', 'offered new time taken', 'away', 'home after all'];
  const moved = { type: 'reschedule', targetBookingId: 'v1', preferredDate: '2026-12-17' };
  const proposal = { date: '2026-12-17', time: '10:00', startAt: '2026-12-17T08:00:00.000Z', durationMin: 120, by: 'provider' };
  const asked = { 'old time let go': moved, 'offer taken': { proposal }, 'offered new time taken': { ...moved, proposal } };
  for (const [what, [path, body]] of Object.entries(does)) {
    const run = async (desk) => {
      const b = boot({ services: ['cleaning'], lang: 'ru', ...desk }, { client: HOME, orders: { o1: cleanHome(what === 'home after all' ? { awayPeriods: [{ id: 'a1', from: '2026-12-15', to: '2026-12-16' }] } : {}) }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
      b.db._cols.bookings = new Map([['v1', { ...cleanAt('2026-12-15T08:00:00Z'), orderId: 'o1', providerId: 'p1' }]]);
      b.db._cols.serviceRequests = new Map([['r1', wish(asked[what])]]);
      const r = await b.call(path, body, bearer(await ownerOf(b)), 'portalExtrasApi', body ? 'POST' : 'GET');
      assert.equal(r.status, 200, `${what}: ${JSON.stringify(r.body)}`);
      family = b.mails.find((m) => m.to === 'kati@example.com');
      return b.mails.filter((m) => m.to !== 'kati@example.com');
    };
    let family;
    const hers = await run({});
    if (naming.includes(what)) assert.match(family.html, /Mari/, what);
    assert.deepEqual(hers.map((m) => m.to), ['mari@example.com'], what);
    assert.match(hers[0].subject, CYRILLIC, `${what}: in her language`);
    if (what === 'message') assert.doesNotMatch(hers[0].html, /Pikk 1|kati@example\.com/, 'she answers on her desk');
    for (const desk of [{ status: 'disabled' }, { email: '' }, { status: 'disabled', country: 'US' }]) {
      const news = await run(desk);
      const where = `${what} ${JSON.stringify(desk)}`;
      assert.deepEqual(news.map((m) => m.to), ['x@example.com'], where);
      assert.match(news[0].subject, /suunamata — SUKODA käsitleb/, where);
      assert.doesNotMatch(news[0].subject + news[0].html, CYRILLIC, where);
      // SUKODA has no desk to answer on: its letter says whose home it is and how to reach them
      assert.match(news[0].html, /Pikk 1[\s\S]*kati@example\.com/, where);
      assert.doesNotMatch(news[0].html, /Vasta töölaual|Tere, |sinu kalendris|\d [AP]M/, where);
      if (naming.includes(what)) {
        assert.doesNotMatch(family.html, /Mari/, `${where}: the family is not told she knows`);
        assert.notEqual(family.replyTo, 'mari@example.com', where);
      }
      if (/taken/.test(what)) assert.match(news[0].html, /17\. detsember, 10:00[\s\S]*Mari/, `${where}: whose time it was`);
    }
  }
});

test('flowers ordered with an extra clean go where it goes and close with it, and the wish shows the new time', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const b = deskOf({ o1: cleanHome() }, {});
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'extra-clean', addons: ['flowers'], flowerPrice: '45 €', customerName: 'Kati' }]]);
  assert.equal((await b.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-15', time: '10:00' })).status, 200);
  const idOf = (serviceId) => [...b.db._cols.bookings.entries()].find(([, v]) => v.serviceId === serviceId)[0];
  const [clean, flowers] = [idOf('extra-clean'), idOf('flowers')];
  await b.db.collection('bookings').doc(flowers).update({ flowerReminderSentAt: stampAt('2026-12-13T07:00:00Z') });
  assert.equal((await b.call('/api/haldus/visits/reschedule', { bookingId: clean, date: '2026-12-17', time: '10:00' })).status, 200);
  assert.deepEqual([at(b, clean), at(b, flowers)], ['2026-12-17T08:00:00.000Z', '2026-12-17T08:00:00.000Z']);
  assert.equal(b.db._cols.bookings.get(flowers).flowerReminderSentAt, undefined, 'she is reminded of the bouquet before its new day');
  assert.equal(b.db._cols.serviceRequests.get('r1').scheduledAt.toDate().toISOString(), '2026-12-17T08:00:00.000Z');
  t.mock.timers.setTime(Date.parse('2026-12-17T10:00:00Z'));
  assert.equal((await b.call(`/api/haldus/visits/${clean}/done`, {})).status, 200);
  assert.equal(b.db._cols.bookings.get(flowers).status, 'completed');
});

test('a clean moved within its day does not clash with its own flowers, but does with another home', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const day = { clean: cleanAt('2026-12-15T08:00:00Z'), flowers: cleanAt('2026-12-15T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }) };
  const b = deskOf({ o1: cleanHome() }, day);
  assert.equal((await b.call('/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-15', time: '09:00' })).status, 200);
  assert.deepEqual([at(b, 'clean'), at(b, 'flowers')], ['2026-12-15T07:00:00.000Z', '2026-12-15T07:00:00.000Z']);
  const busy = deskOf({ o1: cleanHome() }, { ...day, other: cleanAt('2026-12-15T06:00:00Z', { orderId: 'o2', customerName: 'Mart' }) });
  const no = await busy.call('/api/haldus/visits/reschedule', { bookingId: 'clean', date: '2026-12-15', time: '09:00' });
  assert.deepEqual([no.status, no.body.conflicts.map((c) => c.id)], [409, ['other']]);
  assert.equal(at(busy, 'flowers'), '2026-12-15T08:00:00.000Z', 'nothing moves until it is settled');
});

test('the desk is away: a clean, its flowers and its windows land on one day, and the letter names that day once', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T10:00:00Z') });
  const b = deskOf({ o1: cleanHome() }, {
    clean: cleanAt('2026-12-08T08:00:00Z'),
    flowers: cleanAt('2026-12-08T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }),
    windows: cleanAt('2026-12-08T08:00:00Z', { kind: 'extra', serviceId: 'windows' }),
  });
  const r = await b.call('/api/haldus/away', { from: '2026-12-07', to: '2026-12-09' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(['clean', 'flowers', 'windows'].map((id) => at(b, id)), Array(3).fill('2026-12-10T08:00:00.000Z'));
  assert.equal(b.mails.length, 1);
  assert.equal(b.mails[0].html.match(/→/g).length, 1);
});

test('a refused code letter is said at once, in signup and in deleting the account, and the next press sends again', async () => {
  const mail = { ok: false, sent: 0 };
  const b = boot({}, { deps: { sendEmail: async () => { if (!mail.ok) return false; mail.sent += 1; return true; } } });
  const del = () => b.call('/api/haldus/account/delete-code', {});
  const signup = (email) => b.call('/api/haldus/signup', { email, name: 'Ana', lang: 'et' }, { authorization: '' });
  for (const ask of [del, () => signup('mari@example.com'), () => signup('uus@example.com')]) {
    mail.ok = false; mail.sent = 0;
    const failed = await ask();
    assert.equal(failed.status, 500);
    assert.deepEqual(Object.keys(failed.body.error), core.LANGS);
    mail.ok = true;
    assert.equal((await ask()).status, 200);
    assert.equal(mail.sent, 1);
  }
});

test('„Ei saanud sisse“ moves the clean and its flowers to the next day, and the family reads the new day and her note', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const b = deskOf({ o1: cleanHome() }, { clean: cleanAt('2026-12-10T08:00:00Z'), flowers: cleanAt('2026-12-10T08:00:00Z', { kind: 'extra', serviceId: 'flowers' }) });
  const r = await b.call('/api/haldus/visits/missed', { bookingId: 'clean', note: 'Uksekood ei töötanud' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([at(b, 'clean'), at(b, 'flowers')], ['2026-12-11T08:00:00.000Z', '2026-12-11T08:00:00.000Z']);
  assert.equal(b.mails.length, 1);
  const text = mailText(b.mails[0]);
  assert.match(text, /Uus aeg: reede, 11\. detsember, 10:00\./);
  assert.match(text, /Uksekood ei töötanud/);
  assert.doesNotMatch(text, /2026-12-11/);
});

test('a desk going away is marked away first, and a home that fails keeps no other home from moving and hearing', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T10:00:00Z') });
  t.mock.method(console, 'error', () => {});
  const orders = { o1: cleanHome(), o2: cleanHome({ customer: { name: 'Uku', email: 'uku@example.com' }, lang: 'en' }) };
  const b = deskOf(orders, { a: cleanAt('2026-12-08T08:00:00Z'), b: { ...cleanAt('2026-12-08T12:00:00Z'), orderId: 'o2' }, c: { ...cleanAt('2026-12-09T12:00:00Z'), orderId: 'o2' } });
  const homes = b.db._cols.orders;
  const read = homes.get.bind(homes);
  let awayWhenMoving = null;
  homes.get = (id) => {
    if (awayWhenMoving === null) awayWhenMoving = (b.db._cols.providers.get('p1').awayPeriods || []).length;
    if (id === 'o1') throw new Error('boom');
    return read(id);
  };
  const r = await b.call('/api/haldus/away', { from: '2026-12-07', to: '2026-12-09' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(awayWhenMoving, 1);
  assert.deepEqual([r.body.moved, r.body.homes], [2, 1]);
  assert.equal(at(b, 'a'), '2026-12-08T08:00:00.000Z');
  assert.ok(at(b, 'b') >= '2026-12-10');
  assert.deepEqual(b.mails.map((m) => m.to), ['uku@example.com'], 'one letter for its two visits');
  assert.match(mailText(b.mails[0]), /Tuesday,? 8 December → /);
  assert.doesNotMatch(mailText(b.mails[0]), /2026-12-0/);
});

test('the time a wish got is pushed with its day and clock, and so is a visit the desk adds itself', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const b = deskOf({ o1: cleanHome({ lang: 'en' }) }, {});
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push(note); return { sent: true, dead: [] }; });
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati' }]]);
  assert.equal((await b.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-15', time: '10:00' })).status, 200);
  assert.equal(pushed[0].type, 'visit_time');
  assert.match(pushed[0].body, /^Window.* · Tuesday,? 15 December, 10:00$/);
  const own = await b.call('/api/haldus/visits', { orderId: 'o1', date: '2026-12-18', time: '10:00', notify: true });
  assert.equal(own.status, 200, JSON.stringify(own.body));
  assert.deepEqual([b.mails.length, pushed.length], [2, 2]);
  assert.match(pushed[1].body, /^Friday,? 18 December, 10:00$/);
});

test('a new time the desk confirms reaches the member who asked, letters off or not, and is pushed; a time the family took itself is not', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note) => { pushed.push(/\/haldus/.test(note.url) ? 'desk' : 'family'); return { sent: true, dead: [] }; });
  const home = cleanHome({ contacts: [{ email: 'uku@example.com', name: 'Uku', role: 'member', notify: false }] });
  const b = deskOf({ o1: home }, { clean: cleanAt('2026-12-15T08:00:00Z') });
  b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', type: 'reschedule', targetBookingId: 'clean', status: 'requested', customerName: 'Kati', submittedBy: { email: 'uku@example.com', name: 'Uku' } }]]);
  assert.equal((await b.call('/api/haldus/requests/confirm', { requestId: 'r1', date: '2026-12-17', time: '12:00' })).status, 200);
  assert.deepEqual(b.mails.flatMap((m) => m.to).sort(), ['kati@example.com', 'uku@example.com']);
  assert.deepEqual(pushed, ['family']);

  const accept = async (visits, desk) => {
    pushed.length = 0;
    const a = boot({ services: ['cleaning'], ...desk }, { client: owner(cleanHome()), orders: { o1: cleanHome() }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
    a.db._cols.bookings = new Map(Object.entries(visits));
    a.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status: 'requested', serviceId: 'windows', customerName: 'Kati', proposal: { date: '2026-12-15', time: '10:00', startAt: '2026-12-15T08:00:00.000Z', durationMin: 120, by: 'provider' } }]]);
    const r = await a.call('/api/me/requests/accept-proposal', { requestId: 'r1' }, {}, 'portalExtrasApi');
    return { ...r, thread: (a.db._cols.serviceRequests.get('r1').messages || []).map((m) => [m.text, m.deskText]) };
  };
  const taken = await accept({}, {});
  assert.equal(taken.status, 200, JSON.stringify(taken.body));
  assert.deepEqual(pushed, ['desk'], 'the family pressed it itself');
  const full = await accept({ other: cleanAt('2026-12-15T08:00:00Z', { orderId: 'o2' }) }, { lang: 'ru' });
  assert.deepEqual([full.status, full.body.code], [409, 'PROPOSAL_GONE']);
  assert.deepEqual(full.thread, [['See aeg läks vahepeal täis.', 'Это время уже занято.']]);
});

test('one home whose upkeep cannot be marked keeps neither the next home nor the desk from hearing', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T07:00:00Z') });
  t.mock.method(console, 'error', () => {});
  const upkeep = (doneBy) => [{ id: 'm1', name: 'Filtrid', nextDueAt: '2026-12-12', doneBy }];
  const orders = {
    o1: cleanHome({ maintenanceNextDue: '2026-12-12', maintenance: [...upkeep('home'), { ...upkeep('provider')[0], id: 'm2' }] }),
    o2: cleanHome({ customer: { name: 'Uku', email: 'uku@example.com' }, maintenanceNextDue: '2026-12-12', maintenance: upkeep('home') }),
  };
  const b = deskOf(orders, {});
  const homes = b.db._cols.orders;
  const write = homes.set.bind(homes);
  homes.set = (id, v) => { if (id === 'o1') throw new Error('boom'); return write(id, v); };
  await b.haldus.functions.sendMaintenanceReminders();
  assert.deepEqual(b.mails.flatMap((m) => m.to).sort(), ['kati@example.com', 'mari@example.com', 'uku@example.com']);
  assert.equal(homes.get('o2').maintenance[0].remindedFor, '2026-12-12');
});

test('„homme“ is not shown after the visit has started, nor the morning count on the next day', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-09T07:00:00Z') });
  const push = require('../push.js');
  const notes = [];
  t.mock.method(push, 'deliver', async (note) => { notes.push(note); return { sent: true, dead: [] }; });
  const r = boot({}, { orders: { o1: pushHome({ pushTokens: [{ token: phone('a'), platform: 'ios', email: 'kati@example.com' }] }) } });
  r.db._cols.bookings = new Map([['v1', reminderVisit('o1', '2026-12-10T10:00:00Z')]]);
  await r.haldus.sendVisitReminders();
  assert.equal(new Date(notes[0].expiresAt).toISOString(), '2026-12-10T10:00:00.000Z');
  const asked = [];
  t.mock.method(push, 'send', async (type, opts) => { asked.push(new Date(opts.expiresAt).toISOString()); return { sent: true, dead: [] }; });
  const d = deskOf({ o1: cleanHome() }, { clean: cleanAt('2026-12-10T08:00:00Z') }, { pushTokens: [{ token: phone('a'), platform: 'ios' }] });
  t.mock.timers.setTime(Date.parse('2026-12-10T05:00:00Z'));
  await d.haldus.functions.generateScheduledVisits();
  assert.deepEqual(asked, ['2026-12-10T22:00:00.000Z'], 'midnight in Tallinn');
});

test('a US home reads a visit in 12 hours and is saved in its own zone; an Estonian home reads 14:30 as before', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:00:00Z') });
  const us = { timeZone: 'America/Chicago', country: 'US', lang: 'en' };
  const moved = async (home, desk) => {
    const b = deskOf({ o1: cleanHome(home) }, { v1: cleanAt('2026-12-15T16:00:00Z') }, desk);
    const r = await b.call('/api/haldus/visits/reschedule', { bookingId: 'v1', date: '2026-12-17', time: '14:30', notify: true });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { at: at(b, 'v1'), html: b.mails.map((m) => m.html).join('') };
  };
  const houston = await moved(us, us);
  assert.equal(houston.at, '2026-12-17T20:30:00.000Z');
  assert.match(houston.html, />2:30\u00a0PM</);
  assert.match(houston.html, /10:00\u00a0AM<\/s>/, 'the old time too');
  assert.doesNotMatch(houston.html, /14:30/);
  const tallinn = await moved({}, {});
  assert.equal(tallinn.at, '2026-12-17T12:30:00.000Z');
  assert.match(tallinn.html, />14:30</);
  assert.doesNotMatch(tallinn.html, /[AP]M</);
  // The desk away: the family reads its visit's clock in the home's country
  const b = deskOf({ o1: cleanHome(us) }, { v1: cleanAt('2026-12-15T20:30:00Z') }, us);
  const r = await b.call('/api/haldus/away', { from: '2026-12-15', to: '2026-12-15' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(b.mails.map((m) => m.html).join(''), /, 2:30\u00a0PM/);
});

test('upkeep reminders: a US home and a US desk hear on their own Monday at 8 and once; Tallinn hears with the Monday job', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-14T06:00:00Z') });
  const item = (id, doneBy) => ({ id, name: 'Filter', everyMonths: 6, nextDueAt: '2026-12-20', doneBy });
  const home = (email, more = {}) => ({ status: 'paid', providerId: 'p1', customer: { name: 'Kati', email, address: 'Pikk 1' }, maintenance: [item('m1', 'home'), item('m2', 'provider')], maintenanceNextDue: '2026-12-20', ...more });
  const run = async (desk) => {
    const b = boot({ services: ['cleaning'], ...desk }, { orders: { ee: home('ee@example.com'), us: home('us@example.com', { timeZone: 'America/New_York', country: 'US', lang: 'en' }) } });
    const heard = async (iso, job) => { t.mock.timers.setTime(Date.parse(iso)); b.mails.length = 0; await b.haldus.functions[job](); return b.mails.map((m) => m.to).sort(); };
    return {
      monday: await heard('2026-12-14T06:00:00Z', 'sendMaintenanceReminders'), // 08:00 in Tallinn, 01:00 in New York
      early: await heard('2026-12-14T12:00:00Z', 'generateScheduledVisits'),
      eight: await heard('2026-12-14T13:00:00Z', 'generateScheduledVisits'), // 08:00 in New York
      again: await heard('2026-12-14T13:00:00Z', 'generateScheduledVisits'),
      next: await heard('2026-12-21T13:00:00Z', 'generateScheduledVisits'),
    };
  };
  assert.deepEqual(await run({}), { monday: ['ee@example.com', 'mari@example.com'], early: [], eight: ['us@example.com'], again: [], next: [] });
  assert.deepEqual(await run({ timeZone: 'America/New_York', country: 'US' }), { monday: ['ee@example.com'], early: [], eight: ['mari@example.com', 'us@example.com'], again: [], next: [] });
});

test('what the desk\'s buttons write into a family\'s thread is in the family\'s language', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const said = async (path, body, lang, status = 'confirmed') => {
    const b = deskOf({ o1: cleanHome({ lang }) }, { v1: cleanAt('2026-12-10T08:00:00Z', { requestId: 'r1', kind: 'extra', serviceId: 'windows' }) });
    b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status, serviceId: 'windows', bookingId: 'v1', customerName: 'Kati' }]]);
    const r = await b.call(path, body);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return (b.db._cols.serviceRequests.get('r1').messages || []).map((m) => m.text).join(' ');
  };
  for (const [lang, done, off, no] of [['ru', /^Сделано\.$/, /^Визит отменён\./, /время/], ['en', /^Done\.$/, /^Visit cancelled\./, /time/], [undefined, /^Tehtud\.$/, /^Aeg tühistatud\./, /aeg/]]) {
    assert.match(await said('/api/haldus/visits/complete', { bookingId: 'v1' }, lang), done);
    assert.match(await said('/api/haldus/visits/cancel', { bookingId: 'v1' }, lang), off);
    assert.match(await said('/api/haldus/requests/decline', { requestId: 'r1' }, lang, 'requested'), no);
  }
});

test('the server\'s own line in a thread is kept in both languages: the family reads theirs, the desk its own, and what she typed stays as typed', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T10:00:00Z') });
  const stored = async (path, body, desk, status = 'requested') => {
    const b = deskOf({ o1: cleanHome({ lang: 'es' }) }, { v1: cleanAt('2026-12-10T08:00:00Z', { requestId: 'r1', kind: 'extra', serviceId: 'windows' }) }, desk);
    b.db._cols.serviceRequests = new Map([['r1', { orderId: 'o1', providerId: 'p1', status, serviceId: 'windows', bookingId: 'v1', customerName: 'Kati' }]]);
    const r = await b.call(path, { requestId: 'r1', bookingId: 'v1', ...body });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const [m] = b.db._cols.serviceRequests.get('r1').messages;
    const loaded = (await getAs(b, '/api/haldus/me', 'haldusApi')).requests.find((x) => x.id === 'r1');
    assert.deepEqual(loaded.messages.map((x) => [x.text, x.deskText]), [[m.deskText || m.text, undefined]], 'and so after every load');
    return [m.text, m.deskText, (r.body.request?.messages || []).map((x) => [x.text, x.deskText])];
  };
  const time = { date: '2026-12-15', time: '12:00' };
  const ok = await stored('/api/haldus/requests/confirm', time, { lang: 'ru' });
  assert.match(ok[0], /^Hora confirmada: martes, 15 de diciembre/);
  assert.match(ok[1], /^Время подтверждено: вторник, 15 декабря/);
  const offer = await stored('/api/haldus/requests/propose', { ...time, message: 'Sobib?' }, { lang: 'et' });
  assert.match(offer[0], /^Propongo otra hora: .*\nSobib\?$/);
  assert.match(offer[1], /^Pakun uut aega: teisipäev, 15\. detsember.*\nSobib\?$/);
  assert.deepEqual(offer[2], [[offer[1], undefined]], 'the desk gets its own line and nothing twice');
  assert.match((await stored('/api/haldus/visits/complete', {}, { lang: 'en' }, 'confirmed'))[1], /^Done\.$/);
  assert.match((await stored('/api/haldus/visits/cancel', { reason: 'haige' }, { lang: 'et' }, 'confirmed'))[1], /^Aeg tühistatud: haige$/);
  assert.match((await stored('/api/haldus/requests/decline', {}, { lang: 'et' }))[1], /^Soovitud aeg ei sobi\./);
  assert.deepEqual((await stored('/api/haldus/requests/decline', { message: 'No puedo' }, { lang: 'et' })).slice(0, 2), ['No puedo', undefined]);
  assert.equal((await stored('/api/haldus/requests/confirm', time, { lang: 'es' }))[1], undefined, 'one language, one line');
});

test('a name with an apostrophe reads as written in the push and stays escaped in the letter', () => {
  const E = boot({}, { deps: { escapeHtml: (s) => String(s).replace(/&/g, '&amp;').replace(/'/g, '&#39;') } }).haldus.emails;
  const m = E.providerNewRequestEmail({ lang: 'en', order: { customer: { name: "Ann O'Brien", email: 'a@example.com' } }, request: { serviceId: 'windows' } });
  assert.match(m.push.body, /Ann O'Brien/);
  assert.match(m.html, /Ann O&#39;Brien/);
});

test('upkeep due: one job is named in the desk\'s push, more are counted', () => {
  const E = boot({}).haldus.emails;
  const row = (name) => ({ order: cleanHome(), item: { name, nextDueAt: '2026-12-20' } });
  const mail = (...entries) => E.providerMaintenanceReminderEmail({ provider: { name: 'Mari', email: 'mari@example.com' }, entries });
  const one = mail(row('Aknad'));
  const two = mail(row('Aknad'), row('Filtrid'));
  assert.match(one.push.body, /Aknad/);
  assert.equal(two.push.body, '2 töö tähtaeg saabub kahe nädala jooksul. Ava töölaud ja vaata, mis tööd need on.');
});

test('each letter takes its reader\'s clock: a US home under an Estonian desk reads PM, the desk 24 hours', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:00:00Z') });
  const us = { timeZone: 'America/Chicago', country: 'US', lang: 'en' };
  const b = boot({ services: ['cleaning'] }, { client: HOME, orders: { o1: cleanHome({ ...us, source: 'manual', billing: 'provider', createdBy: 'provider:p1' }) }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
  b.db._cols.bookings = new Map([['v1', cleanAt('2026-12-15T20:30:00Z')]]);
  const home = bearer(await ownerOf(b));
  const read = (to) => b.mails.filter((m) => m.to === to).map((m) => m.html).join('');
  // Which of the two got a mail; each mail read so far has its reader's clock
  const check = (what) => {
    const family = read('kati@example.com'), desk = read('mari@example.com');
    if (family) { assert.match(family, /[AP]M/, what); assert.doesNotMatch(family, /14:30|15:00|16:00/, what); }
    if (desk) assert.doesNotMatch(desk, /\d\u00a0[AP]M/, what);
    b.mails.length = 0;
    return [!!family, !!desk];
  };
  const ok = (r) => assert.equal(r.status, 200, JSON.stringify(r.body));
  ok(await b.call('/api/me/requests/reschedule', { bookingId: 'v1', preferredDate: '2026-12-17', preferredTime: '14:30' }, home, 'portalExtrasApi'));
  assert.deepEqual(check('the family asks'), [true, true]);
  const [id] = [...b.db._cols.serviceRequests.keys()];
  ok(await b.call('/api/haldus/requests/propose', { requestId: id, date: '2026-12-18', time: '15:00' }, bearer(TOKEN)));
  assert.deepEqual(check('the desk proposes'), [true, false]);
  ok(await b.call('/api/me/requests/accept-proposal', { requestId: id }, home, 'portalExtrasApi'));
  check('the family accepts');
  assert.match(b.db._cols.serviceRequests.get(id).messages.at(-1).text, /[AP]M/);
  ok(await b.call('/api/me/requests', { serviceId: 'extra-clean', preferredDate: '2026-12-29', timeWindow: 'morning' }, home, 'portalExtrasApi'));
  assert.match(read('kati@example.com'), /9\u00a0AM/);
  assert.match(read('mari@example.com'), /\(9–12\)/);
  b.mails.length = 0;
  const extras = (await b.call('/api/me/extras', undefined, home, 'portalExtrasApi', 'GET')).body;
  assert.match(extras.timeWindows.find((w) => w.id === 'morning').label, /AM/);
  assert.match(extras.requests.find((r) => r.timeWindow === 'morning').timeWindowLabel, /AM/);
  b.db._cols.bookings = new Map([['v2', reminderVisit('o1', '2026-12-11T20:30:00Z', { providerId: 'p1' })]]);
  await b.haldus.sendVisitReminders({ clock: () => Date.now() });
  assert.deepEqual(check('the reminder'), [true, false]);
  b.db._cols.bookings = new Map([['v3', cleanAt('2026-12-10T14:30:00Z')]]);
  ok(await b.call('/api/haldus/visits/missed', { bookingId: 'v3' }, bearer(TOKEN)));
  check('no entry');
});

test('a US home under an English desk in Estonia, and the other way round: each mail has its reader\'s words', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:00:00Z') });
  const US = { timeZone: 'America/Chicago', country: 'US' };
  const says = { US: [/deep cleaning/i, /deep clean(?!ing)/i], EE: [/deep clean(?!ing)/i, /deep cleaning/i] };
  for (const [homeIs, deskIs] of [['US', 'EE'], ['EE', 'US']]) {
    const order = cleanHome({ ...(homeIs === 'US' ? US : {}), lang: 'en', source: 'manual', billing: 'provider', createdBy: 'provider:p1', schedule: { frequency: 'weekly', time: '10:00' } });
    const b = boot({ services: ['cleaning'], lang: 'en', ...(deskIs === 'US' ? US : {}) }, { client: HOME, orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
    const deep = (iso) => cleanAt(iso, { serviceId: 'deep-clean', kind: 'extra' });
    b.db._cols.bookings = new Map([['v1', deep('2026-12-15T16:00:00Z')], ['v2', deep('2026-12-10T14:30:00Z')], ['v3', deep('2026-12-21T16:00:00Z')]]);
    const home = bearer(await ownerOf(b));
    const ok = (r) => assert.equal(r.status, 200, JSON.stringify(r.body));
    const read = (to, country, what) => {
      const text = b.mails.filter((m) => m.to === to).map((m) => `${m.subject}\n${m.html}`).join('\n');
      assert.ok(text, `${what}: no mail to ${to}`);
      assert.doesNotMatch(text, says[country][1], `${what}, a ${country} reader`);
      return text;
    };
    ok(await b.call('/api/me/requests', { serviceId: 'deep-clean', preferredDate: '2026-12-29' }, home, 'portalExtrasApi'));
    const [requestId] = [...b.db._cols.serviceRequests.keys()];
    assert.match(read('kati@example.com', homeIs, 'the wish'), says[homeIs][0]);
    assert.match(read('mari@example.com', deskIs, 'the wish'), says[deskIs][0]);
    b.mails.length = 0;
    ok(await b.call('/api/me/requests/message', { requestId, text: 'Hello' }, home, 'portalExtrasApi'));
    assert.match(read('mari@example.com', deskIs, 'the family writes'), says[deskIs][0]);
    b.mails.length = 0;
    ok(await b.call('/api/haldus/requests/message', { requestId, text: 'Hello' }, bearer(TOKEN)));
    assert.match(read('kati@example.com', homeIs, 'the desk writes'), says[homeIs][0]);
    b.mails.length = 0;
    // „Dec 20 – 22“ in the US, „20–22 Dec“ elsewhere
    ok(await b.call('/api/haldus/away', { from: '2026-12-20', to: '2026-12-22' }));
    const away = b.mails.filter((m) => m.to === 'kati@example.com').map((m) => m.html).join('\n');
    assert.match(away, homeIs === 'US' ? /Dec 20\s–\s22/ : /20\s?–\s?22 Dec/, 'the desk is away');
  }
});

test('a US home and a US desk get the catalogue, the answers and the thread in US words; an Estonian pair reads English as before', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:00:00Z') });
  const run = async (zone) => {
    const order = cleanHome({ ...zone, lang: 'en', source: 'manual', billing: 'provider', createdBy: 'provider:p1', maintenance: [{ id: 'm1', catalogId: 'washer-service', intervalMonths: 12, nextDueAt: '2027-01-10' }, { id: 'm2', name: 'Oil the cupboards', intervalMonths: 12, nextDueAt: '2027-01-11' }] });
    const b = boot({ services: ['cleaning'], inviteCode: 'SKKUTSE', lang: 'en', ...zone }, { client: owner(order), orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso, formatDate: wordDate, formatTime: clock } });
    const wish = (more) => ({ orderId: 'o1', providerId: 'p1', serviceId: 'deep-clean', category: 'cleaning', status: 'requested', createdAt: stampAt('2026-12-09T10:00:00Z'), messages: [], ...more });
    b.db._cols.serviceRequests = new Map([['off', wish({ status: 'cancelled' })], ['open', wish()], ['own', wish({ serviceId: null, ownService: { id: 'x', name: 'Flat deep clean' } })], ['visit', wish({ status: 'confirmed', bookingId: 'v1' })]]);
    b.db._cols.bookings = new Map([['v1', cleanAt('2026-12-15T16:00:00Z', { serviceId: 'deep-clean', kind: 'extra', requestId: 'visit' })], ['v2', cleanAt('2026-12-16T16:00:00Z', { serviceId: 'deep-clean', title: 'Flat deep clean' })], ['v3', cleanAt('2026-12-17T16:00:00Z', { serviceId: 'deep-clean', providerId: 'p9', providerName: 'Lee' })]]);
    const extras = await getAs(b, '/api/me/extras', 'portalExtrasApi');
    const desk = await getAs(b, '/api/haldus/me', 'haldusApi');
    const named = (list, id) => list.find((x) => x.id === id);
    const clash = await b.call('/api/haldus/visits', { orderId: 'o1', date: '2026-12-17', time: core.zoneParts(new Date('2026-12-17T16:00:00Z'), core.homeZone(order)).hour + ':00' });
    const saidOff = await b.call('/api/me/requests/message', { requestId: 'off', text: 'Hello' }, {}, 'portalExtrasApi');
    const gone = await b.call('/api/me/requests/accept-proposal', { requestId: 'open' }, {}, 'portalExtrasApi');
    await b.call('/api/haldus/visits/cancel', { bookingId: 'v1', reason: 'I am ill' });
    const card = await b.call('/api/lunasta/validate', { code: 'SKKUTSE' }, {}, 'lunastaApi');
    return {
      family: [named(extras.catalogue, 'deep-clean').name, named(extras.catalogue, 'deep-clean').description, extras.maintenance.items.map((i) => i.name), extras.maintenance.suggestions.find((m) => m.id === 'deep-clean').name, extras.maintenance.suggestions.find((m) => m.id === 'mattress').hint, named(extras.maintenance.items, 'm1').hint,
        named(extras.requests, 'open').serviceName, named(extras.requests, 'open').serviceNames.en, named(extras.requests, 'own').serviceNames.en],
      desk: [named(desk.catalogue, 'deep-clean').nameEn, named(desk.catalogue, 'deep-clean').name, named(desk.maintenanceCatalogue, 'washer-service').nameEn, named(desk.bookings, 'v1').serviceNames.en, named(desk.bookings, 'v2').serviceName, named(desk.requests, 'open').serviceNames.es],
      clash: clash.body.conflicts.map((c) => c.labels.en),
      answers: [saidOff.body.error, gone.body.error],
      thread: b.db._cols.serviceRequests.get('visit').messages.at(-1).text,
      country: card.body.provider.country,
    };
  };
  assert.deepEqual(await run({ timeZone: 'America/Chicago', country: 'US' }), {
    family: ['Deep cleaning', 'Inside cabinets, radiators, baseboards and tile grout.', ['Washer care', 'Oil the cupboards'], 'Deep cleaning', 'Rotate the mattress when you change the linens.', 'Clean the filter and seal, run an empty hot cycle.', 'Deep cleaning', 'Deep cleaning', 'Flat deep clean'],
    desk: ['Deep cleaning', 'Süvapuhastus', 'Washer care', 'Deep cleaning', 'Flat deep clean', 'Limpieza profunda'],
    clash: ['At this home · Lee · deep cleaning'],
    answers: ['This request is canceled. You cannot send a message anymore.', 'This suggested time is no longer available. Send a message on the request to say which time works for you.'],
    thread: 'Visit canceled: I am ill',
    country: 'US',
  });
  assert.deepEqual(await run({}), {
    family: ['Deep clean', 'Inside cupboards, radiators, skirting boards and tile grout.', ['Washing machine service', 'Oil the cupboards'], 'Deep clean', 'Turn the mattress when you change the linen.', 'Clean the filter and seal, run an empty 90° cycle.', 'Deep clean', 'Deep clean', 'Flat deep clean'],
    desk: ['Deep clean', 'Süvapuhastus', 'Washing machine service', 'Deep clean', 'Flat deep clean', 'Limpieza a fondo'],
    clash: ['At this home · Lee · deep clean'],
    answers: ['This request is cancelled. You cannot send a message any more.', 'This suggested time is no longer available. Send a message on the request to say which time suits you.'],
    thread: 'Visit cancelled: I am ill',
    country: 'EE',
  });
});

test('a dollar desk: no euro guide price, and the month adds up its dollar prices', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-10T16:00:00Z') });
  const desk = async (p) => {
    const b = deskOf({ o1: cleanHome({ source: 'manual', billing: 'provider', createdBy: 'provider:p1' }) }, { v1: cleanAt('2026-12-03T16:00:00Z', { status: 'completed', price: '$120' }) }, p);
    const d = await getAs(b, '/api/haldus/me', 'haldusApi');
    return [d.catalogue.some((s) => s.priceHint), d.invoice.months[0]?.cents || 0];
  };
  assert.deepEqual(await desk({ timeZone: 'America/Chicago', country: 'US' }), [false, 12000]);
  assert.deepEqual(await desk({}), [true, 0]);
});

// ── Apple's and Google's sign-in (docs/plaanid/2026-12-23-apple-google-sisenemine.md, lõik 1) ──
const { press, appSignIn, NONCE } = require('./fixtures/identity.js');
const withButtons = (provider, opts = {}) => {
  const outside = appSignIn();
  return Object.assign(boot(provider, { ...opts, deps: { identityLogin: outside.config, ...opts.deps } }), { outside });
};
const button = (b, body) => b.call('/api/haldus/login/identity', body, { authorization: '' });
const identities = (b) => [...(b.db._cols.identities || new Map()).values()];
const desks = (b) => [...b.db._cols.providers.values()];
const HIDDEN = 'x7k2@privaterelay.appleid.com';
const gmail = (email = 'mari@gmail.com', extra = {}) => ({ sub: 'g-' + email, email, email_verified: true, ...extra });
const apple = (email = 'mari@example.com', extra = {}) => ({ sub: 'a-' + email, email, email_verified: 'true', ...extra });
/** A code for this address, as login/code and signup write it */
const codeFor = (b, email, audience) => b.db.collection('loginCodes').doc(sha256(email)).set({ codeHash: core.hashLoginCode(email, '123456'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience });
const verifyWith = (b, email, identity) => b.call('/api/haldus/login/verify', { email, code: '123456', identity }, { authorization: '' });

test('an Apple token opens the desk the same address already has, and no second desk', async () => {
  const b = withButtons({});
  const r = await button(b, press('apple', apple(), { code: 'once', signup: { name: 'Keegi Teine' } }));
  assert.deepEqual([r.status, r.body.desk, r.body.existing, r.body.email], [200, true, true, 'mari@example.com'], JSON.stringify(r.body));
  assert.equal(await signedIn(b, r.body.token), true);
  assert.equal(await signedIn(b, TOKEN), true, 'the other device stays signed in');
  assert.deepEqual([desks(b).length, desks(b)[0].name], [1, 'Mari'], 'the desk is not written');
  assert.equal(b.mails.length, 0);
  // Apple's lasting token is kept for giving it back when the account goes; the newest one, because the one before is
  // dead for a person who removed SUKODA in Apple's settings and came back
  assert.deepEqual(identities(b)[0].apple, { clientId: 'ee.sukoda.app', refreshToken: 'refresh-once' });
  await button(b, press('apple', apple(), { code: 'twice' }));
  assert.deepEqual([identities(b).length, identities(b)[0].apple.refreshToken], [1, 'refresh-twice']);
});

test('a token that fails its check signs nobody in, and a provider that is not set up is 404', async () => {
  const b = withButtons({});
  for (const bad of [press('apple', apple(), { nonce: 'x'.repeat(32) }), press('apple', apple('mari@example.com', { aud: 'com.other.app' })), { provider: 'apple', idToken: 'abc', nonce: NONCE }]) {
    const r = await button(b, bad);
    assert.equal(r.status, 401);
    assert.deepEqual(Object.keys(r.body.error), core.LANGS);
  }
  assert.equal(identities(b).length, 0);
  assert.equal((await button(b, { ...press('google', gmail()), provider: 'facebook' })).status, 404);
  assert.equal((await button(boot({}), press('apple', apple()))).status, 404, 'no client ids: the button is off');
});

test('a home owner linked by code opens a desk on the same address, and the button still opens the home', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  const id = press('apple', apple(HIDDEN));
  assert.equal((await button(b, id)).body.unknown, true);
  await codeFor(b, 'kati@example.com', 'home');
  assert.equal((await verifyWith(b, 'kati@example.com', id)).status, 200);
  const home = await button(b, id);
  assert.deepEqual([home.body.desk, home.body.email], [false, 'kati@example.com']);
  assert.deepEqual(await viewerOf(b, home.body.token), ownerView);
  const desk = await button(b, { ...id, signup: { name: 'Kati' } });
  assert.deepEqual([desk.body.desk, desk.body.existing, desk.body.email], [true, false, 'kati@example.com']);
  assert.ok(providerByEmail(b, 'kati@example.com'));
  assert.equal((await button(b, id)).body.desk, false, 'the home comes first, as with a code');
  assert.equal((await button(b, { ...id, app: 'desk' })).body.desk, true);
});

test('a new housekeeper\'s desk carries the same fields as the form\'s signup', async () => {
  const form = { name: 'Lucía', phone: '+34 600', businessName: 'Casa', city: 'Madrid', services: ['cleaning', 'flowers', 'garden'], lang: 'es', timeZone: 'Europe/Madrid', kolleeg: 'mari2345', source: 'fb-es' };
  const stored = async (go) => {
    const b = withButtons({ inviteCode: 'MARI2345' });
    const r = await go(b);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const { createdAt, updatedAt, inviteCode, sessionTokenHash, sessionTokenExpiresAt, ...row } = providerByEmail(b, 'lucia@gmail.com');
    assert.ok(createdAt && updatedAt && inviteCode);
    return { row, b, r };
  };
  const viaForm = await stored((b) => b.call('/api/haldus/signup', { ...form, email: 'lucia@gmail.com' }, { authorization: '' }));
  const viaButton = await stored((b) => button(b, press('google', gmail('lucia@gmail.com'), { signup: form })));
  assert.deepEqual(viaButton.row, viaForm.row);
  assert.deepEqual([viaButton.row.country, viaButton.row.referredBy, viaButton.row.services], ['ES', 'p1', ['cleaning', 'garden']]);
  // In at once; one letter with a sign-in link in her language, and the operator's note
  const { b, r } = viaButton;
  assert.deepEqual([r.body.desk, r.body.existing], [true, false]);
  assert.equal(await signedIn(b, r.body.token), true);
  const hers = b.mails.filter((m) => m.to === 'lucia@gmail.com');
  assert.equal(hers.length, 1);
  assert.equal(await signedIn(b, hers[0].html.match(/token=([0-9a-f]{64})/)[1]), true);
  assert.equal(b.mails.filter((m) => m.to === 'x@example.com').length, 1);
});

test('the name comes from the form, then from the token; with neither no desk opens', async () => {
  const b = withButtons({});
  const none = await button(b, press('apple', apple(HIDDEN), { signup: {} }));
  assert.equal(none.status, 400);
  assert.deepEqual(Object.keys(none.body.error), core.LANGS);
  assert.deepEqual([desks(b).length, identities(b).length], [1, 0]);
  await button(b, press('google', gmail('eve@gmail.com', { name: 'Eve Tamm' }), { signup: {} }));
  assert.equal(providerByEmail(b, 'eve@gmail.com').name, 'Eve Tamm');
});

test('a desk opened with the button opens with the e-mail code too', async () => {
  const b = withButtons({});
  await button(b, press('google', gmail('eve@gmail.com'), { signup: { name: 'Eve' } }));
  await b.call('/api/haldus/login/code', { email: 'eve@gmail.com' }, { authorization: '' });
  const code = b.mails.at(-1).html.match(/>(\d{6})</)[1];
  const r = await b.call('/api/haldus/login/verify', { email: 'eve@gmail.com', code }, { authorization: '' });
  assert.deepEqual([r.status, r.body.desk], [200, true]);
});

test('pressing twice opens one desk', async () => {
  const b = withButtons({});
  const go = () => button(b, press('google', gmail('eve@gmail.com'), { signup: { name: 'Eve' } }));
  const [first, second] = [await go(), await go()];
  assert.deepEqual([first.body.existing, second.body.existing], [false, true]);
  assert.equal(desks(b).length, 2, 'Mari and one Eve');
  assert.equal(b.mails.filter((m) => m.to === 'eve@gmail.com').length, 1);
});

test('a suspended desk\'s address opens no new desk', async () => {
  const b = withButtons({ email: 'mari@gmail.com', status: 'disabled' });
  const r = await button(b, press('google', gmail(), { signup: { name: 'Mari' } }));
  assert.deepEqual([r.status, Object.keys(r.body.error)], [401, core.LANGS]);
  assert.deepEqual([desks(b).length, identities(b).length, b.mails.length], [1, 0, 0]);
});

test('an unknown person gets no desk, no session and no stored identity', async () => {
  const b = withButtons({});
  const before = sessions(b);
  const r = await button(b, press('google', gmail('uus@gmail.com', { name: 'Uus Inimene' }), { code: 'x' }));
  assert.deepEqual(r.body, { unknown: true, email: 'uus@gmail.com', name: 'Uus Inimene', trusted: true, hidden: false });
  assert.deepEqual([desks(b).length, identities(b).length, sessions(b), b.mails.length], [1, 0, before, 0]);
});

test('a Google address outside Gmail and Workspace asks for the e-mail code once', async () => {
  const b = withButtons({ email: 'mari@mail.ee' });
  const id = press('google', gmail('mari@mail.ee'));
  assert.deepEqual((await button(b, id)).body, { needCode: true, email: 'mari@mail.ee' });
  assert.equal(identities(b).length, 0);
  await codeFor(b, 'mari@mail.ee', 'desk');
  assert.equal((await verifyWith(b, 'mari@mail.ee', id)).status, 200);
  assert.equal((await button(b, id)).body.desk, true);
});

test('a new housekeeper with a non-Gmail Google address opens her desk through the form and its code, and the button works next time', async () => {
  const b = withButtons({});
  const id = press('google', gmail('uus@mail.ee'));
  const r = await button(b, { ...id, signup: { name: 'Uus' } });
  assert.deepEqual([r.body.unknown, r.body.trusted, desks(b).length], [true, false, 1], 'the address is not proven, so no desk opens');
  await b.call('/api/haldus/signup', { email: 'uus@mail.ee', name: 'Uus' }, { authorization: '' });
  const code = b.mails.at(-1).html.match(/>(\d{6})</)[1];
  assert.equal((await b.call('/api/haldus/login/verify', { email: 'uus@mail.ee', code, identity: id }, { authorization: '' })).status, 200);
  assert.deepEqual([(await button(b, id)).body.desk, desks(b).length], [true, 2]);
});

test('a hidden address linked by one code opens the same home next time; signing out everywhere asks for a code again', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  const id = press('apple', apple(HIDDEN));
  await codeFor(b, 'kati@example.com', 'home');
  await verifyWith(b, 'kati@example.com', id);
  assert.deepEqual([identities(b)[0].email, identities(b).length], ['kati@example.com', 1]);
  assert.equal((await button(b, id)).body.desk, false);
  await b.haldus.unlinkIdentities(core.homePeople(b.db._cols.orders.get('o1')));
  assert.equal((await button(b, id)).body.unknown, true);
  // The desk's „Logi välja kõigist seadmetest“ does the same
  await codeFor(b, 'mari@example.com', 'desk');
  await verifyWith(b, 'mari@example.com', id);
  await b.call('/api/haldus/logout-all', {});
  assert.equal((await button(b, id)).body.unknown, true);
});

test('an account linked by code needs a code again after 90 days without a press: the address may be someone else\'s by then', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  const id = press('google', gmail('jaan@mail.ee'));
  await codeFor(b, 'kati@example.com', 'home');
  await verifyWith(b, 'kati@example.com', id);
  const [ref] = [...b.db._cols.identities.keys()];
  const pressed = async (days) => {
    await b.db.collection('identities').doc(ref).update({ usedAt: new Date(Date.now() - days * 86400000) });
    return (await button(b, id)).body;
  };
  assert.equal((await pressed(89)).desk, false);
  assert.ok(identities(b)[0].usedAt.toDate() > new Date(Date.now() - 86400000), 'a press starts the 90 days anew');
  assert.deepEqual([(await pressed(91)).unknown, (await pressed(91)).token], [true, undefined]);
  // The account's own proven address needs no link, however long ago it was pressed
  const own = withButtons({});
  await button(own, press('apple', apple()));
  await own.db.collection('identities').doc([...own.db._cols.identities.keys()][0]).update({ usedAt: new Date(0) });
  assert.equal((await button(own, press('apple', apple()))).body.desk, true);
});

test('an account linked to a home opens the desk on its own address, and no second one', async () => {
  const b = withButtons({ email: 'mari@gmail.com' }, { client: HOME, orders: { o1: deskHome() } });
  const id = press('google', gmail());
  await codeFor(b, 'kati@example.com', 'home');
  await verifyWith(b, 'kati@example.com', id);
  assert.equal((await button(b, id)).body.desk, false, 'the linked home');
  const r = await button(b, { ...id, signup: { name: 'Mari' } });
  assert.deepEqual([r.body.desk, r.body.existing, r.body.email, desks(b).length], [true, true, 'mari@gmail.com', 1]);
});

test('a broken identity in login/verify still signs in', async () => {
  for (const identity of [{ provider: 'apple', idToken: 'abc', nonce: NONCE }, { provider: 'none' }, 'x', press('apple', apple(HIDDEN), { nonce: 'y'.repeat(32) })]) {
    const b = withButtons({});
    await codeFor(b, 'mari@example.com', 'desk');
    const r = await verifyWith(b, 'mari@example.com', identity);
    assert.deepEqual([r.status, await signedIn(b, r.body.token), identities(b).length], [200, true, 0]);
  }
});

test('an Apple timeout keeps nobody out and loses no earlier token', async () => {
  const b = withButtons({});
  b.outside.fail = true;
  assert.equal((await button(b, press('apple', apple(), { code: 'once' }))).status, 200);
  assert.equal('apple' in identities(b)[0], false);
  b.outside.fail = false;
  await button(b, press('apple', apple(), { code: 'later' }));
  b.outside.fail = true;
  await button(b, press('apple', apple(), { code: 'again' }));
  assert.equal(identities(b)[0].apple.refreshToken, 'refresh-later');
});

test('a removed household member\'s linked account opens nothing', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  const id = press('google', gmail('jaan@mail.ee'));
  await codeFor(b, 'jaan@example.com', 'home');
  await verifyWith(b, 'jaan@example.com', id);
  assert.equal((await button(b, id)).body.desk, false);
  await b.db.collection('orders').doc('o1').update({ contacts: [], contactEmails: [] });
  const r = await button(b, id);
  assert.deepEqual([r.body.unknown, r.body.token, r.body.email], [true, undefined, 'jaan@mail.ee']);
});

test('families never see or reply to a hidden address', async () => {
  const run = async (email) => {
    const order = { ...deskHome(), contacts: [], contactEmails: [] };
    const b = withButtons({ email, notifyEmail: email, services: ['cleaning'] }, { client: owner(order), orders: { o1: order } });
    const seen = (await b.call('/api/me/extras', undefined, {}, 'portalExtrasApi', 'GET')).body;
    assert.equal((await b.call('/api/haldus/customers/resend-portal', { orderId: 'o1' })).status, 200);
    return [seen.provider.email, seen.partners[0].email, b.mails.find((m) => m.to === 'kati@example.com').replyTo];
  };
  assert.deepEqual(await run('mari@example.com'), ['mari@example.com', 'mari@example.com', 'mari@example.com']);
  assert.deepEqual(await run(HIDDEN), ['', '', undefined]);
  // An @icloud.com address Apple made up looks like any other: only the desk opened with it knows
  const b = withButtons({});
  await button(b, press('apple', apple('x7_k2@icloud.com', { is_private_email: 'true' }), { signup: { name: 'Eve' } }));
  await button(b, press('apple', apple('eve@icloud.com'), { signup: { name: 'Eva' } }));
  const made = ['x7_k2@icloud.com', 'eve@icloud.com'].map((e) => providerByEmail(b, e));
  assert.deepEqual(made.map((p) => [p.emailHidden, core.hidesEmail(p, p.notifyEmail), core.hidesEmail(p, 'eve@example.com')]), [[true, true, false], [undefined, false, false]]);
  // GET /api/me is in index.js; no other place there or here gives the desk's address to a family
  const index = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  assert.match(index, /provider: provider \? \{ name: provider\.name, .* email: haldusCore\.hidesEmail\(provider, provider\.email\) \? '' : provider\.email \} : null/);
  const src = require('fs').readFileSync(path.join(TREE, 'haldus.js'), 'utf8');
  assert.doesNotMatch(src, /replyTo: providerReplyTo\(/);
});

test('a hidden address still gets the new wish, the message and the accepted offer', async (t) => {
  const pushed = [];
  t.mock.method(require('../push.js'), 'deliver', async (note, to) => { if (to.tokens.length) pushed.push(note); return { sent: true, dead: [] }; });
  const order = { ...deskHome(), contacts: [], contactEmails: [] };
  const b = withButtons({ email: HIDDEN, notifyEmail: HIDDEN, services: ['cleaning'], lang: 'et', pushTokens: [{ token: phone('a'), platform: 'ios' }] }, { client: owner(order), orders: { o1: order }, deps: { tallinnLocalDateTimeToISOString: core.localDateTimeToIso } });
  const got = () => [b.mails.filter((m) => m.to === HIDDEN).length, pushed.length];
  const day = new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10);
  assert.equal((await b.call('/api/me/requests', { serviceId: 'extra-clean', preferredDate: day, timeWindow: 'morning' }, {}, 'portalExtrasApi')).status, 200);
  assert.deepEqual(got(), [1, 1]);
  const [id] = [...b.db._cols.serviceRequests.keys()];
  // A message comes by mail alone, as to every desk
  assert.equal((await b.call('/api/me/requests/message', { requestId: id, text: 'Tere' }, {}, 'portalExtrasApi')).status, 200);
  assert.deepEqual(got(), [2, 1]);
  const p = await b.call('/api/haldus/requests/propose', { requestId: id, date: day, time: '15:00' });
  assert.equal(p.status, 200, JSON.stringify(p.body));
  const before = got();
  const a = await b.call('/api/me/requests/accept-proposal', { requestId: id }, {}, 'portalExtrasApi');
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.deepEqual(got(), [before[0] + 1, before[1] + 1]);
});

const deleteDesk = async (b, email = 'mari@example.com') => {
  await b.db.collection('loginCodes').doc(sha256(`delete:${email}`)).set({ codeHash: core.hashLoginCode(email, '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  return b.call('/api/haldus/account/delete', { code: '654321' });
};

test('deleting the account revokes Apple and removes the identities; an Apple failure still deletes the account', async () => {
  const b = withButtons({});
  await button(b, press('apple', apple(), { code: 'once' }));
  await codeFor(b, 'mari@example.com', 'desk');
  await verifyWith(b, 'mari@example.com', press('google', gmail('mari@mail.ee')));
  assert.equal(identities(b).length, 2);
  assert.deepEqual((await deleteDesk(b)).body, { deleted: true });
  assert.deepEqual(b.outside.revoked, ['refresh-once']);
  assert.deepEqual([identities(b).length, desks(b).length], [0, 0]);
  // Apple does not answer, or its token was never fetched: the person removes SUKODA in Apple's settings
  for (const code of ['once', undefined]) {
    const f = withButtons({});
    await button(f, press('apple', apple(), { code }));
    f.outside.fail = true;
    assert.deepEqual((await deleteDesk(f)).body, { deleted: true, appleManual: true });
    assert.deepEqual([identities(f).length, desks(f).length], [0, 0]);
  }
  // Signing out everywhere breaks the links, not the token: it is still given back
  const o = withButtons({});
  const { token } = (await button(o, press('apple', apple(), { code: 'once' }))).body;
  await o.call('/api/haldus/logout-all', {}, bearer(token));
  await codeFor(o, 'mari@example.com', 'desk');
  const again = (await verifyWith(o, 'mari@example.com')).body.token;
  await o.db.collection('loginCodes').doc(sha256('delete:mari@example.com')).set({ codeHash: core.hashLoginCode('mari@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  assert.deepEqual((await o.call('/api/haldus/account/delete', { code: '654321' }, bearer(again))).body, { deleted: true });
  assert.deepEqual([o.outside.revoked, identities(o).length], [['refresh-once'], 0]);
  // Google keeps nothing of ours to give back
  const g = withButtons({ email: 'mari@gmail.com' });
  await button(g, press('google', gmail()));
  assert.deepEqual((await deleteDesk(g, 'mari@gmail.com')).body, { deleted: true });
});

test('deleting the desk keeps the button for a home on the same address', async () => {
  const b = withButtons({}, { orders: { h1: { status: 'paid', type: 'subscription', customer: { email: 'mari@example.com', name: 'Mari' } } } });
  await button(b, press('apple', apple(), { code: 'once', app: 'desk' }));
  assert.deepEqual((await deleteDesk(b)).body, { deleted: true });
  assert.deepEqual([b.outside.revoked, identities(b).length, desks(b).length], [[], 1, 0]);
  assert.equal((await button(b, press('apple', apple()))).body.desk, false);
});

test('the Apple key is a secret of haldusApi alone', () => {
  const secrets = {};
  const recording = { runWith: (o) => ({ region: () => ({ ...onReq, https: { onRequest: (f) => Object.assign(f, { opts: o }) } }) }) };
  const b = boot({}, { deps: { functions: recording } });
  for (const [name, f] of Object.entries(b.haldus.functions)) if (f.opts?.secrets?.includes('APPLE_SIGNIN_KEY')) secrets[name] = true;
  assert.deepEqual(Object.keys(secrets), ['haldusApi']);
});

test('a wrong code links no account', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  await codeFor(b, 'kati@example.com', 'home');
  const r = await b.call('/api/haldus/login/verify', { email: 'kati@example.com', code: '000000', identity: press('apple', apple(HIDDEN)) }, { authorization: '' });
  assert.deepEqual([r.status, identities(b).length], [401, 0]);
});

test('a desk opened with the Apple button keeps Apple\'s lasting token', async () => {
  const b = withButtons({});
  await button(b, press('apple', apple(HIDDEN), { code: 'once', signup: { name: 'Eve' } }));
  assert.deepEqual([identities(b)[0]?.email, identities(b)[0]?.apple], [HIDDEN, { clientId: 'ee.sukoda.app', refreshToken: 'refresh-once' }]);
});

test('Apple answering „no“ to a deletion is not a success', async () => {
  const b = withButtons({});
  await button(b, press('apple', apple(), { code: 'once' }));
  b.outside.status = 400;
  assert.deepEqual((await deleteDesk(b)).body, { deleted: true, appleManual: true });
});

test('an account linked by code keeps Apple\'s lasting token', async () => {
  const b = withButtons({});
  await codeFor(b, 'mari@example.com', 'desk');
  await verifyWith(b, 'mari@example.com', press('apple', apple(HIDDEN), { code: 'once' }));
  assert.equal(identities(b)[0].apple?.refreshToken, 'refresh-once');
});

test('signing in with the button ties the household invite waiting for the address', async () => {
  const b = withButtons({}, { orders: { o1: { ...deskHome(), cleanerId: undefined, providerId: null } } });
  await b.db.collection('partnerInvites').doc('i1').set({ partnerEmail: 'mari@example.com', verifiedOwner: true, orderId: 'o1', role: 'cleaning' });
  await button(b, press('apple', apple()));
  assert.ok(b.db._cols.partnerInvites.get('i1').claimedAt, 'claimed');
});

test('with the key lists down the code still signs in and the button does not', async () => {
  const b = withButtons({});
  b.outside.keysDown = true;
  await codeFor(b, 'mari@example.com', 'desk');
  assert.equal((await verifyWith(b, 'mari@example.com', press('apple', apple()))).status, 200);
  assert.equal((await button(b, press('apple', apple()))).status, 401);
});

test('a household member deleting the account gives back Apple and removes the link', async () => {
  const b = withButtons({}, { client: HOME, orders: { o1: deskHome() } });
  const id = press('apple', apple(HIDDEN), { code: 'once' });
  await codeFor(b, 'jaan@example.com', 'home');
  const t = (await verifyWith(b, 'jaan@example.com', id)).body.token;
  await b.db.collection('loginCodes').doc(sha256('delete:jaan@example.com')).set({ codeHash: core.hashLoginCode('jaan@example.com', '654321'), expiresAt: new Date(Date.now() + 600000), attempts: 0, audience: 'delete' });
  const r = await b.call('/api/haldus/account/delete', { code: '654321' }, { authorization: 'Bearer ' + t });
  assert.deepEqual([r.body, b.outside.revoked, identities(b).length], [{ deleted: true }, ['refresh-once'], 0]);
});

test('two presses at once open one desk and send one letter', async () => {
  const b = withButtons({});
  const go = () => button(b, press('google', gmail('eve@gmail.com'), { signup: { name: 'Eve' } }));
  const both = await Promise.all([go(), go()]);
  assert.deepEqual([both.map((r) => r.body.existing).sort(), desks(b).length, b.mails.filter((m) => m.to === 'eve@gmail.com').length], [[false, true], 2, 1]);
});

test('the form\'s name stands over the token\'s', async () => {
  const b = withButtons({});
  await button(b, press('google', gmail('eve@gmail.com', { name: 'Google Name' }), { signup: { name: 'Eve' } }));
  assert.equal(providerByEmail(b, 'eve@gmail.com').name, 'Eve');
});

test('a failure while removing the links still deletes the account', async () => {
  const b = withButtons({});
  const real = b.db.collection;
  b.db.collection = (n) => { const c = real(n); return n === 'identities' ? { ...c, where: () => { throw new Error('down'); } } : c; };
  assert.deepEqual((await deleteDesk(b)).body, { deleted: true });
});

test('Apple and Google are asked at their own addresses, with a time limit', async () => {
  const b = withButtons({});
  await button(b, press('apple', apple(), { code: 'once' }));
  await button(b, press('google', gmail('x@gmail.com')));
  await deleteDesk(b);
  assert.deepEqual(b.outside.calls, ['https://appleid.apple.com/auth/keys', 'https://appleid.apple.com/auth/token', 'https://www.googleapis.com/oauth2/v3/certs', 'https://appleid.apple.com/auth/revoke']);
});

test('the home\'s „Logi välja kõigist seadmetest“ breaks the links too', () => {
  const index = require('fs').readFileSync(path.join(TREE, 'index.js'), 'utf8');
  assert.match(index, /await haldus\.unlinkIdentities\(haldusCore\.homePeople\(order\)\)/);
});

test('a desk opened with the button ties the household invite waiting for its address', async () => {
  const b = withButtons({}, { orders: { o1: { ...deskHome(), providerId: null } } });
  await b.db.collection('partnerInvites').doc('i1').set({ partnerEmail: 'eve@gmail.com', verifiedOwner: true, orderId: 'o1', role: 'cleaning' });
  await button(b, press('google', gmail('eve@gmail.com'), { signup: { name: 'Eve' } }));
  assert.ok(b.db._cols.partnerInvites.get('i1').claimedAt);
});

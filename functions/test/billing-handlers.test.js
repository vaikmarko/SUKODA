/**
 * The provider plan handlers and Stripe callbacks of functions/haldus.js, run as they are against an in-memory
 * Firestore and a fake Stripe: one paid plan per provider, a switch only on a confirmed request.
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
      FieldValue: { serverTimestamp: () => stamp(Date.now()), delete: () => undefined, increment: (n) => n },
    };
  };
}
const createHaldus = require(path.join(TREE, 'haldus.js'));

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const TOKEN = 'x'.repeat(40);

function makeDb(seed) {
  const cols = { providers: new Map(Object.entries(seed)) };
  const col = (name) => {
    if (!cols[name]) cols[name] = new Map();
    const m = cols[name];
    const docRef = (id) => ({
      id,
      async get() { return { exists: m.has(id), id, data: () => m.get(id) }; },
      async update(patch) { m.set(id, { ...m.get(id), ...patch }); },
      async set(v) { m.set(id, v); },
    });
    const query = (preds) => ({
      where(f, op, v) { return query([...preds, [f, v]]); },
      limit() { return this; },
      async get() {
        const docs = [...m.entries()].filter(([, d]) => preds.every(([f, v]) => d[f] === v)).map(([id, d]) => ({ id, data: () => d, ref: docRef(id) }));
        return { empty: !docs.length, docs };
      },
    });
    return { doc: docRef, where: (f, op, v) => query([[f, v]]) };
  };
  return { collection: col, _cols: cols };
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

function boot(provider) {
  const log = [];
  const db = makeDb({ p1: { email: 'mari@example.com', name: 'Mari', sessionTokenHash: sha256(TOKEN), ...provider } });
  const stripe = makeStripe(log);
  const haldus = createHaldus({
    functions, admin: {}, db, cors: (req, res, next) => next(), SECRETS: [], checkRateLimit: () => true,
    authenticateAdmin: async () => null, authenticateClient: async () => null,
    sendEmail: async (m) => { log.push('mail: ' + m.subject); }, sendClientMagicLink: async () => {},
    getStripe: () => stripe, formatDate: () => '', formatTime: () => '', tallinnLocalDateTimeToISOString: () => '', tallinnParts: () => ({}),
    escapeHtml: (s) => String(s), calService: {}, NOTIFICATION_EMAIL: 'x@example.com',
  });
  async function call(pathname, body, headers = {}) {
    const out = {};
    const res = { headersSent: false, status(c) { out.status = c; return this; }, json(b) { out.body = b; this.headersSent = true; return this; } };
    await new Promise((resolve) => {
      const r = haldus.functions.haldusApi({ method: 'POST', path: pathname, body, headers: { authorization: 'Bearer ' + TOKEN, ...headers } }, res);
      // the router resolves inside cors(); poll for the answer
      const t = setInterval(() => { if (res.headersSent) { clearInterval(t); resolve(r); } }, 2);
    });
    return out;
  }
  const row = () => { const p = db._cols.providers.get('p1'); return { plan: p.plan, planSubscriptionId: p.planSubscriptionId, planStatus: p.planStatus }; };
  return { haldus, stripe, db, log, call, row };
}

const newSub = (stripe, id, lookup, status = 'active') => {
  const s = { id, status, cancel_at_period_end: false, current_period_end: 1800000000, metadata: { kind: 'provider_plan', providerId: 'p1', plan: lookup.includes('studio') ? 'studio' : 'pro' }, items: { data: [{ id: 'si_' + id, price: { id: 'price_' + lookup, lookup_key: lookup } }] } };
  stripe._subs.set(id, s);
  return s;
};

const core = require('../lib/haldus-core.js');
const studioKey = core.PROVIDER_PLANS.studio.lookupKey;
const proKey = core.PROVIDER_PLANS.pro.lookupKey;
const checkout = (b, body) => b.call('/api/haldus/billing/checkout', body);
const count = (b, word) => b.log.filter((l) => l.startsWith(word)).length;

test('a second press opens the same payment page; another plan closes the first page before opening its own', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  const first = await checkout(b, { plan: 'pro' });
  const again = await checkout(b, { plan: 'pro' });
  assert.equal(again.body.url, first.body.url);
  assert.equal(count(b, 'sessions.create'), 1);
  const other = await checkout(b, { plan: 'studio' });
  assert.notEqual(other.body.url, first.body.url);
  assert.deepEqual(b.stripe.checkout.sessions._all.map((c) => c.status), ['expired', 'open']);
});

test('a page that cannot be closed may be the one being paid, so no second page opens next to it', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  await checkout(b, { plan: 'pro' });
  b.stripe.checkout.sessions._failExpire = true;
  const r = await checkout(b, { plan: 'studio' });
  assert.equal(r.status, 409);
  assert.deepEqual(Object.keys(r.body.error), ['et', 'en', 'ru']);
  assert.equal(count(b, 'sessions.create'), 1);
});

test('a plan already paid at Stripe is taken over before the webhook lands: no second payment page, no second subscription', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  await checkout(b, { plan: 'studio' });
  newSub(b.stripe, 'sub_A', studioKey);
  b.stripe.checkout.sessions._all[0].status = 'complete';
  const r = await checkout(b, { plan: 'studio' });
  assert.deepEqual(r.body, { success: true, active: true, plan: 'studio' });
  assert.deepEqual(b.row(), { plan: 'studio', planSubscriptionId: 'sub_A', planStatus: 'active' });
  assert.equal(count(b, 'sessions.create'), 1);
  // Past due is taken over too, but the desk is not told the payment went through
  const late = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  newSub(late.stripe, 'sub_A', proKey, 'past_due');
  assert.equal((await checkout(late, { plan: 'pro' })).body.active, false);
});

test('a paid plan is switched only on a confirmed request, and nothing is written at Stripe before the yes', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'studio', planSubscriptionId: 'sub_A', planStatus: 'active' });
  newSub(b.stripe, 'sub_A', studioKey);
  for (const body of [{ plan: 'pro' }, { plan: 'pro', confirm: 'true' }]) {
    const r = await checkout(b, body);
    assert.deepEqual([r.status, r.body.code], [409, 'CONFIRM_SWITCH']);
  }
  assert.equal(count(b, 'subscriptions.update'), 0);
  assert.equal(b.row().plan, 'studio');
  const yes = await checkout(b, { plan: 'pro', confirm: true });
  assert.deepEqual([yes.body.switched, b.row().plan, count(b, 'subscriptions.update')], [true, 'pro', 1]);
  // Taken over and then another paid plan asked without a yes: the same question
  const stale = boot({ stripeCustomerId: 'cus_1', plan: 'free' });
  newSub(stale.stripe, 'sub_A', studioKey);
  assert.equal((await checkout(stale, { plan: 'pro' })).body.code, 'CONFIRM_SWITCH');
});

test('only the subscription the provider is on moves the plan; a second live one keeps the plan when the first ends', async () => {
  const b = boot({ stripeCustomerId: 'cus_1', plan: 'pro', planSubscriptionId: 'sub_A', planStatus: 'active' });
  newSub(b.stripe, 'sub_A', proKey);
  await b.haldus.billing.onSubscriptionUpdate({ id: 'sub_OLD', status: 'canceled', metadata: { providerId: 'p1' } });
  await b.haldus.billing.onSubscriptionUpdate({ ...newSub(b.stripe, 'sub_B', studioKey), status: 'active' });
  assert.deepEqual(b.row(), { plan: 'pro', planSubscriptionId: 'sub_A', planStatus: 'active' }, 'news about another subscription changes nothing');
  // The followed one ends while sub_B still bills: the row follows sub_B, no „plan ended“ mail
  b.stripe._subs.get('sub_A').status = 'canceled';
  await b.haldus.billing.onSubscriptionUpdate(b.stripe._subs.get('sub_A'));
  assert.deepEqual(b.row(), { plan: 'studio', planSubscriptionId: 'sub_B', planStatus: 'active' });
  assert.equal(count(b, 'mail:'), 0);
  // The last one ends: Free, and the mail goes out
  b.stripe._subs.get('sub_B').status = 'canceled';
  await b.haldus.billing.onSubscriptionUpdate(b.stripe._subs.get('sub_B'));
  assert.deepEqual([b.row().plan, b.row().planSubscriptionId, count(b, 'mail:')], ['free', null, 1]);
  // A row that waits on an unfinished subscription is not handed a foreign ended one
  const waiting = boot({ stripeCustomerId: 'cus_1', plan: 'free', planSubscriptionId: 'sub_X', planStatus: 'incomplete' });
  await waiting.haldus.billing.onSubscriptionUpdate({ id: 'sub_Y', status: 'canceled', metadata: { providerId: 'p1', plan: 'studio' } });
  assert.equal(waiting.row().planSubscriptionId, 'sub_X');
});

test('the plan errors read in three languages', async () => {
  const b = boot({ plan: 'free' });
  for (const r of [await b.call('/api/haldus/billing/resume', {}), await checkout(b, { plan: 'gold' })]) {
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.error), ['et', 'en', 'ru']);
  }
});

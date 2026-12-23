/** Whose Apple or Google token it is, checked without a package (functions/lib/identiteet.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { checkIdentity, publicKeys, createIdentity } = require('../lib/identiteet');
const { token, press, appSignIn, NONCE, KID, jwk, stranger, ec } = require('./fixtures/identity.js');

const keys = async (provider, kid) => (kid === KID ? jwk : null);
const check = (provider, idToken, more = {}) => checkIdentity({ provider, idToken, nonce: NONCE, keys, clientIds: ['ee.sukoda.app', 'server.example', 'ios.example'], now: new Date(), ...more });
const mari = { sub: 's1', email: 'Mari@Example.com', email_verified: true };

test('a token with a wrong signature, audience, issuer, nonce, algorithm or a past exp signs nobody in', async () => {
  const past = Math.floor(Date.now() / 1000) - 1;
  const good = token('apple', mari);
  const [head, , sig] = good.split('.');
  const swapped = `${head}.${token('apple', { ...mari, sub: 's2' }).split('.')[1]}.${sig}`;
  const unsigned = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${good.split('.')[1]}.`;
  const cases = [
    ['signature', token('apple', mari, { key: stranger.privateKey })],
    ['signature', swapped],
    ['algorithm', unsigned],
    ['algorithm', token('apple', mari, { head: { alg: 'HS256' } })],
    ['key', token('apple', mari, { head: { kid: 'other' } })],
    ['audience', token('apple', { ...mari, aud: 'com.other.app' })],
    ['audience', token('apple', { ...mari, aud: ['ee.sukoda.app'] })],
    ['issuer', token('apple', { ...mari, iss: 'https://accounts.google.com' })],
    ['expired', token('apple', { ...mari, exp: past })],
    ['expired', token('apple', { ...mari, exp: undefined })],
    ['nonce', token('apple', { ...mari, nonce: undefined })],
    ['nonce', token('apple', { ...mari, nonce: NONCE })],
    ['sub', token('apple', { ...mari, sub: '' })],
    ['shape', 'a.b'], ['shape', 'a.b.c'], ['shape', undefined], ['shape', { a: 1 }],
  ];
  for (const [reason, idToken] of cases) assert.deepEqual(await check('apple', idToken), { ok: false, reason }, String(idToken).slice(0, 40));
  assert.deepEqual(await check('facebook', good), { ok: false, reason: 'provider' });
  assert.deepEqual(await check('apple', good, { nonce: undefined }), { ok: false, reason: 'nonce' });
  // Apple's token is not Google's, even with our own client id on both lists
  assert.deepEqual(await check('google', good), { ok: false, reason: 'issuer' });
});

test('a good token says whose it is; the address is written as every other address', async () => {
  const who = await check('apple', token('apple', { ...mari, email_verified: 'true' }));
  assert.deepEqual(who, { ok: true, provider: 'apple', sub: 's1', clientId: 'ee.sukoda.app', email: 'mari@example.com', trusted: true, hidden: false, name: '' });
  assert.equal((await check('google', token('google', { ...mari, iss: 'accounts.google.com', name: ' Mari Maasikas ' }))).name, 'Mari Maasikas');
});

test('Apple\'s checked address needs no code; Google\'s does unless it is Gmail or Workspace', async () => {
  const of = async (provider, claims) => { const { trusted, hidden } = await check(provider, token(provider, { ...mari, ...claims })); return [trusted, hidden]; };
  assert.deepEqual(await of('apple', { email: 'mari@mail.ee' }), [true, false]);
  assert.deepEqual(await of('apple', { email: 'x7k2@privaterelay.appleid.com' }), [true, true]);
  // The other two domains Apple's relay uses; the last looks like any iCloud address, so only the claim tells
  assert.deepEqual(await of('apple', { email: 'x7k2@private.icloud.com' }), [true, true]);
  assert.deepEqual(await of('apple', { email: 'x7k2@icloud.com', is_private_email: 'true' }), [true, true]);
  assert.deepEqual(await of('apple', { email: 'mari@icloud.com', is_private_email: false }), [true, false]);
  assert.deepEqual(await of('apple', { email_verified: 'false' }), [false, false]);
  assert.deepEqual(await of('apple', { email: undefined }), [false, false]);
  assert.deepEqual(await of('google', { email: 'mari@gmail.com' }), [true, false]);
  assert.deepEqual(await of('google', { email: 'mari@firma.ee', hd: 'firma.ee' }), [true, false]);
  assert.deepEqual(await of('google', { email: 'mari@mail.ee' }), [false, false]);
  assert.deepEqual(await of('google', { email: 'mari@notgmail.com' }), [false, false]);
  assert.deepEqual(await of('google', { email: 'mari@gmail.com', email_verified: false }), [false, false]);
});

test('the public keys are kept for an hour, and an unknown key asks again once a minute at most', async () => {
  let asked = 0;
  let at = 0;
  let list = [{ kid: 'old' }];
  const get = publicKeys({ fetch: async () => { asked += 1; return { ok: true, json: async () => ({ keys: list }) }; }, now: () => new Date(at) });
  assert.equal((await get('apple', 'old')).kid, 'old');
  await get('apple', 'old');
  assert.equal(asked, 1);
  assert.equal(await get('apple', 'new'), null, 'a made-up key does not reach Apple each time');
  assert.equal(asked, 1);
  list = [{ kid: 'new' }];
  at = 61 * 1000;
  assert.equal((await get('apple', 'new')).kid, 'new');
  assert.equal(asked, 2);
  at += 61 * 60 * 1000;
  await get('apple', 'new');
  assert.equal(asked, 3, 'after an hour the list is read again');
  await get('google', 'new');
  assert.equal(asked, 4, 'each provider has its own list');
});

test('Apple gets our proof signed with the sign-in key, for the app the token was made for', async () => {
  const outside = appSignIn();
  const identity = createIdentity(outside.config);
  assert.equal(await identity.appleToken({ code: 'abc', clientId: 'ee.sukoda.app' }), 'refresh-abc');
  assert.deepEqual([outside.sent.client_id, outside.sent.grant_type, outside.sent.code], ['ee.sukoda.app', 'authorization_code', 'abc']);
  const [head, claims, sig] = outside.sent.client_secret.split('.');
  const read = (p) => JSON.parse(Buffer.from(p, 'base64url'));
  assert.deepEqual(read(head), { alg: 'ES256', kid: 'KEY' });
  const { iat, exp, ...rest } = read(claims);
  assert.deepEqual([rest, exp - iat], [{ iss: 'TEAM', aud: 'https://appleid.apple.com', sub: 'ee.sukoda.app' }, 300]);
  assert.ok(crypto.verify('sha256', Buffer.from(`${head}.${claims}`), { key: ec.publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')));
  await identity.revokeApple({ refreshToken: 'r1', clientId: 'ee.sukoda.app' });
  assert.deepEqual([outside.revoked, outside.sent.token_type_hint], [['r1'], 'refresh_token']);
});

test('a provider without a client id is off, and only a known name is on', () => {
  const some = createIdentity({ clientIds: { google: ' g1 , ' } });
  assert.deepEqual(['google', 'apple', 'constructor', undefined, ['google']].map(some.on), [true, false, false, false, false]);
  assert.equal(createIdentity().on('apple'), false);
});

test('the service checks a press end to end', async () => {
  const identity = createIdentity(appSignIn().config);
  assert.equal((await identity.check(press('google', mari))).sub, 's1');
});

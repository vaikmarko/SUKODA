/**
 * Apple and Google as the sign-in tests see them: tokens signed with a key made here, and a `fetch` that answers for
 * the two key lists and Apple's token and revoke addresses. Nothing talks to the network.
 */
const crypto = require('crypto');

const rsa = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const KID = 'key-1';
const NONCE = 'n'.repeat(32);
const ISSUER = { apple: 'https://appleid.apple.com', google: 'https://accounts.google.com' };
const CLIENTS = { apple: 'ee.sukoda.app', google: 'server.example, ios.example' };
const AUDIENCE = { apple: 'ee.sukoda.app', google: 'ios.example' };

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const jwk = { ...rsa.publicKey.export({ format: 'jwk' }), kid: KID, alg: 'RS256', use: 'sig' };

/** A token as the provider signs it; `claims` and `head` override single fields */
function token(provider, claims = {}, { head = {}, key = rsa.privateKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'RS256', kid: KID, ...head })}.${b64({ iss: ISSUER[provider], aud: AUDIENCE[provider], iat: now, exp: now + 600, nonce: sha256(NONCE), sub: 'sub-1', ...claims })}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
}

/** What the app sends after the button: the token, the raw nonce, and `extra` (code, app, signup) */
const press = (provider, claims, extra = {}) => ({ provider, idToken: token(provider, claims), nonce: NONCE, ...extra });

/** The settings index.js gives createHaldus, with the outside world in memory. `fail`: Apple does not answer; `status`: it answers with
 *  this error; `keysDown`: neither key list opens. */
function appSignIn() {
  const outside = { fail: false, calls: [], revoked: [] };
  outside.fetch = async (url, opts = {}) => {
    outside.calls.push(url);
    if (outside.keysDown) throw new Error('keys down');
    if (!opts.signal) throw new Error('no time limit');
    if (/\/keys$|\/certs$/.test(url)) return { ok: true, json: async () => ({ keys: [jwk] }) };
    if (outside.fail) throw new Error('timeout');
    if (outside.status) return { ok: false, status: outside.status, json: async () => ({ error: 'invalid_client' }) };
    const sent = Object.fromEntries(opts.body);
    outside.sent = sent;
    if (url.endsWith('/auth/token')) return { ok: true, json: async () => ({ refresh_token: `refresh-${sent.code}` }) };
    outside.revoked.push(sent.token);
    return { ok: true, json: async () => ({}) };
  };
  outside.config = {
    clientIds: CLIENTS,
    apple: { teamId: 'TEAM', keyId: 'KEY', privateKey: () => ec.privateKey.export({ type: 'pkcs8', format: 'pem' }) },
    fetch: outside.fetch,
  };
  return outside;
}

module.exports = { token, press, appSignIn, NONCE, KID, jwk, stranger, ec };

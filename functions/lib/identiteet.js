/**
 * Sign-in with Apple or Google (docs/plaanid/2026-12-23-apple-google-sisenemine.md): the server checks the token
 * itself and says whose it is. No npm package: everything here is Node's crypto and two public key lists.
 * Nothing here reads or writes Firestore; the handlers in haldus.js decide who gets in.
 */
const crypto = require('crypto');
const core = require('./haldus-core');

const PROVIDERS = {
  apple: { issuers: ['https://appleid.apple.com'], keys: 'https://appleid.apple.com/auth/keys' },
  google: { issuers: ['accounts.google.com', 'https://accounts.google.com'], keys: 'https://www.googleapis.com/oauth2/v3/certs' },
};
const KEYS_MS = 60 * 60 * 1000;
const KEYS_RETRY_MS = 60 * 1000;
const TIMEOUT_MS = 5000;

const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
const b64 = (v) => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
const readPart = (part) => {
  try { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')); } catch (_) { return null; }
};

/**
 * { ok: true, provider, sub, clientId, email, trusted, hidden, name } or { ok: false, reason }.
 * `keys(provider, kid)` gives the provider's public key (JWK) or null. `nonce` is what the app made for this sign-in;
 * the token carries its sha256, so a token caught elsewhere opens nothing.
 * `trusted`: the address needs no e-mail code. Apple checks every address itself; Google answers only for Gmail and
 * Workspace (`hd`), any other address may have changed hands since the Google account was made.
 */
async function checkIdentity({ provider, idToken, nonce, keys, clientIds, now }) {
  const no = (reason) => ({ ok: false, reason });
  const conf = Object.hasOwn(PROVIDERS, provider) ? PROVIDERS[provider] : null;
  if (!conf) return no('provider');
  const parts = typeof idToken === 'string' && idToken.length < 10000 ? idToken.split('.') : [];
  if (parts.length !== 3) return no('shape');
  const head = readPart(parts[0]);
  const claims = readPart(parts[1]);
  if (!head || !claims) return no('shape');
  if (head.alg !== 'RS256') return no('algorithm');
  const jwk = typeof head.kid === 'string' ? await keys(provider, head.kid) : null;
  if (!jwk) return no('key');
  let signed = false;
  try {
    signed = crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
  } catch (_) { signed = false; }
  if (!signed) return no('signature');
  if (!conf.issuers.includes(claims.iss)) return no('issuer');
  if (typeof claims.aud !== 'string' || !clientIds.includes(claims.aud)) return no('audience');
  if (!(Number(claims.exp) * 1000 > now.getTime())) return no('expired');
  if (typeof nonce !== 'string' || nonce.length < 16 || claims.nonce !== sha256(nonce)) return no('nonce');
  if (typeof claims.sub !== 'string' || !claims.sub) return no('sub');
  const email = typeof claims.email === 'string' ? core.normalizeEmail(claims.email) : '';
  const verified = claims.email_verified === true || claims.email_verified === 'true';
  return {
    ok: true,
    provider,
    sub: claims.sub,
    clientId: claims.aud,
    email,
    trusted: Boolean(email && verified && (provider === 'apple' || email.endsWith('@gmail.com') || claims.hd)),
    // Apple's claim covers its made-up @icloud.com addresses too; some tokens come without it
    hidden: core.isHiddenEmail(email) || claims.is_private_email === true || claims.is_private_email === 'true',
    name: typeof claims.name === 'string' ? claims.name.trim().slice(0, 120) : '',
  };
}

/** The provider's public keys, kept for an hour. An unknown `kid` asks again, once a minute at most. */
function publicKeys({ fetch, now }) {
  const kept = {};
  return async function keys(provider, kid) {
    const cur = kept[provider];
    const age = cur ? now().getTime() - cur.at : Infinity;
    const found = cur && cur.list.find((k) => k.kid === kid);
    if (found && age < KEYS_MS) return found;
    if (cur && !found && age < KEYS_RETRY_MS) return null;
    const r = await fetch(PROVIDERS[provider].keys, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!r.ok) throw new Error(`${provider} keys answered ${r.status}`);
    const list = (await r.json()).keys || [];
    kept[provider] = { list, at: now().getTime() };
    return list.find((k) => k.kid === kid) || null;
  };
}

/** Our own proof to Apple for the two calls below: a token signed with the sign-in key, valid for 5 minutes. */
function appleSecret({ teamId, keyId, clientId, privateKey, now }) {
  const iat = Math.floor(now.getTime() / 1000);
  const body = `${b64({ alg: 'ES256', kid: keyId })}.${b64({ iss: teamId, iat, exp: iat + 300, aud: PROVIDERS.apple.issuers[0], sub: clientId })}`;
  return `${body}.${crypto.sign('sha256', Buffer.from(body), { key: privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

/**
 * The configured service. `clientIds`: { apple: 'a,b', google: 'c,d' }, a provider without any is off.
 * `apple`: { teamId, keyId, privateKey() }; the key is read at the call, because a secret is not there while the code loads.
 */
function createIdentity({ clientIds = {}, apple = {}, fetch = globalThis.fetch, now = () => new Date() } = {}) {
  const ids = (provider) => String((typeof provider === 'string' && Object.hasOwn(PROVIDERS, provider) && clientIds[provider]) || '').split(',').map((s) => s.trim()).filter(Boolean);
  const keys = publicKeys({ fetch: (...a) => fetch(...a), now });
  const askApple = async (path, clientId, fields) => {
    const secret = appleSecret({ teamId: apple.teamId, keyId: apple.keyId, clientId, privateKey: String(apple.privateKey()).trim(), now: now() });
    const r = await fetch(`${PROVIDERS.apple.issuers[0]}${path}`, {
      method: 'POST', body: new URLSearchParams({ client_id: clientId, client_secret: secret, ...fields }), signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) throw new Error(`Apple ${path} answered ${r.status}`);
    return r;
  };
  return {
    on: (provider) => ids(provider).length > 0,
    check: ({ provider, idToken, nonce }) => checkIdentity({ provider, idToken, nonce, keys, clientIds: ids(provider), now: now() }),
    /** Apple's one-time code (valid 5 minutes) for the lasting token that a deleted account gives back */
    async appleToken({ code, clientId }) {
      const r = await askApple('/auth/token', clientId, { code, grant_type: 'authorization_code' });
      return (await r.json()).refresh_token || '';
    },
    async revokeApple({ refreshToken, clientId }) {
      await askApple('/auth/revoke', clientId, { token: refreshToken, token_type_hint: 'refresh_token' });
    },
  };
}

module.exports = { checkIdentity, publicKeys, appleSecret, createIdentity };

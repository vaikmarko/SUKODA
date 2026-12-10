const functions = require('firebase-functions');
const admin = require('firebase-admin');
const { Resend } = require('resend');
const core = require('./haldus-core');

// sukoda.app is allowed before it serves pages, so the move (lib/site.js) needs no change here
const ALLOWED_ORIGINS = [
  'https://sukoda.ee',
  'https://www.sukoda.ee',
  'https://sukoda.app',
  'https://www.sukoda.app',
];
if (process.env.FUNCTIONS_EMULATOR === 'true') {
  ALLOWED_ORIGINS.push('http://localhost:5000', 'http://localhost:5173', 'http://127.0.0.1:5173');
}
const cors = require('cors')({ origin: ALLOWED_ORIGINS });

const SECRETS = [
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'CAL_API_KEY',
  'CAL_WEBHOOK_SECRET',
  'ADMIN_PASSWORD',
  // The #häired alerts and the #hommik counts (lib/slack.js)
  'SLACK_BOT_TOKEN',
];

if (!admin.apps.length) admin.initializeApp();
const db = admin.firestore();

let _stripe;
function getStripe() {
  // Secrets pasted with a trailing newline break the Authorization header — always trim
  if (!_stripe) _stripe = require('stripe')((process.env.STRIPE_SECRET_KEY || '').trim());
  return _stripe;
}

let _resend;
function getResend() {
  if (!_resend) {
    const key = process.env.RESEND_API_KEY;
    if (key) _resend = new Resend(key);
  }
  return _resend;
}

const NOTIFICATION_EMAIL = process.env.NOTIFICATION_EMAIL || 'tere@sukoda.ee';
const MIN_BOOKING_LEAD_HOURS = 24;
const LAUNCH_DATE = '2026-02-25';

function authenticateAdmin(req) {
  const adminPassword = (process.env.ADMIN_PASSWORD || '').trim();
  if (!adminPassword) return false;
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) return authHeader.slice(7) === adminPassword;
  return false;
}

const rateLimitStore = {};
function rateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  if (!rateLimitStore[key]) {
    rateLimitStore[key] = { count: 1, resetAt: now + windowMs };
    return true;
  }
  if (now > rateLimitStore[key].resetAt) {
    rateLimitStore[key] = { count: 1, resetAt: now + windowMs };
    return true;
  }
  rateLimitStore[key].count++;
  return rateLimitStore[key].count <= maxRequests;
}

// The limiter counts per visitor address. A visitor can write anything at the start of X-Forwarded-For, so the key is
// the address Google's front end appended, counted from the end of the header (core.clientAddress). How far from the
// end depends on the path: through the Firebase Hosting rewrite the last entry can be Hosting's own address, and keying
// on it would put every visitor in one counter and block sign-in for all. FORWARDED_HOPS is set only after the count is
// measured on both paths (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, question 2); while it is 0 the whole
// header stays the key, as before.
const FORWARDED_HOPS = 0;

// Temporary, for that measurement: once per instance and shape, how many addresses the header carries and which path
// the request took. Never the addresses themselves.
const forwardShapes = new Set();
function noteForwardShape(req, forwardedFor) {
  const count = String(forwardedFor || '').split(',').filter((s) => s.trim()).length;
  const shape = `${count} ${req.headers['x-forwarded-host'] ? 'hosting' : 'direct'} ${String(req.headers.host || '').slice(0, 80)}`;
  if (forwardShapes.size >= 8 || forwardShapes.has(shape)) return;
  forwardShapes.add(shape);
  console.log('x-forwarded-for shape', shape);
}

function checkRateLimit(req, res, limitName, maxRequests, windowMs) {
  const forwardedFor = req.headers['x-forwarded-for'];
  noteForwardShape(req, forwardedFor);
  const ip = FORWARDED_HOPS ? core.clientAddress(forwardedFor, FORWARDED_HOPS) : (forwardedFor || req.ip || 'unknown');
  const key = `${limitName}:${ip}`;
  if (!rateLimit(key, maxRequests, windowMs)) {
    res.status(429).json({ error: 'Too many requests. Please try again later.' });
    return false;
  }
  return true;
}

module.exports = {
  functions,
  admin,
  cors,
  db,
  SECRETS,
  getStripe,
  getResend,
  NOTIFICATION_EMAIL,
  MIN_BOOKING_LEAD_HOURS,
  LAUNCH_DATE,
  authenticateAdmin,
  checkRateLimit,
};

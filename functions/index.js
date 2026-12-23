/**
 * SUKODA Firebase Cloud Functions
 *
 * Shared config extracted to ./lib/config.js
 */

const {
  functions, admin, cors, db, SECRETS,
  getStripe, getResend, NOTIFICATION_EMAIL,
  authenticateAdmin, checkRateLimit,
} = require('./lib/config');
const haldusCore = require('./lib/haldus-core');
const emailUi = require('./lib/email-ui');
// Alerts and the morning counts in Slack (docs/plaanid/2026-12-10-kasvu-vundament.md, lõik 2)
const slack = require('./lib/slack').createSlack({ db });
// Provider portal module — initialised at the bottom of this file once shared helpers exist
let haldus;

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ============================================================
// I18N — Email translations (ET / EN)
// ============================================================

const EMAIL_TEXTS = {
  et: {
    days: ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'],
    months: ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'],
  },
  en: {
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  },
};

/** Get translation texts for a language */
function tx(lang) {
  return EMAIL_TEXTS[lang] || EMAIL_TEXTS['et'];
}

const TALLINN_TIME_ZONE = 'Europe/Tallinn';

// The time helpers live in lib/haldus-core.js with their tests. These names stay because haldus.js receives them as
// dependencies (and the handler tests stub them by name); the zone defaults to Tallinn, so a caller without one is unchanged.
function tallinnLocalDateTimeToISOString(dateStr, timeStr, zone = TALLINN_TIME_ZONE) {
  return haldusCore.localDateTimeToIso(dateStr, timeStr, zone);
}

/** Parse a date into its components in `zone` (Europe/Tallinn unless the home has its own) */
function tallinnParts(date, zone = TALLINN_TIME_ZONE) {
  return haldusCore.zoneParts(date, zone);
}

/** Format date in the correct language, in `zone` (Europe/Tallinn unless the home has its own) */
function formatDate(date, lang, zone = TALLINN_TIME_ZONE) {
  const p = tallinnParts(date, zone);
  const t = tx(lang);
  if (lang === 'en') {
    return `${t.days[p.weekday]}, ${t.months[p.month]} ${p.day}, ${p.year}`;
  }
  return `${t.days[p.weekday]}, ${p.day}. ${t.months[p.month]} ${p.year}`;
}

/** Format time in `zone` (Europe/Tallinn unless the home has its own), as `country` reads a clock: „2:30 PM“ in the US */
function formatTime(date, zone = TALLINN_TIME_ZONE, country = '') {
  const d = date instanceof Date ? date : date.toDate ? date.toDate() : new Date(date);
  return haldusCore.clockText(d.toLocaleTimeString('et-EE', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }), country);
}

/**
 * Stripe Webhook Handler
 */
exports.stripeWebhook = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const sig = req.headers['stripe-signature'];
    const webhookSecret = (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
    if (!webhookSecret) {
      console.error('Missing STRIPE_WEBHOOK_SECRET in function environment');
      await slack.stripeAlert('secret');
      return res.status(500).json({ error: 'Webhook not configured' });
    }

    let event;

    try {
      event = getStripe().webhooks.constructEvent(req.rawBody, sig, webhookSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      // Only a request that carries Stripe's header: a scanner without one is not news
      if (sig) await slack.stripeAlert('signature');
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    const eventRef = db.collection('stripeWebhookEvents').doc(event.id);
    try {
      await eventRef.create({
        type: event.type,
        dataObject: event.data.object,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
        stripeCreated: event.created || null,
        livemode: !!event.livemode,
        status: 'pending',
      });
    } catch (error) {
      if (isFirestoreAlreadyExistsError(error)) {
        console.log('Duplicate webhook event received, already queued:', event.id);
        return res.status(200).json({ received: true, duplicate: true });
      }
      console.error('Failed to queue Stripe webhook event:', event.id, error);
      await slack.stripeAlert('queue', { error });
      return res.status(500).json({ error: 'Failed to queue webhook event' });
    }

    return res.status(200).json({ received: true });
  });

exports.processStripeWebhookEvent = functions
  .runWith({ secrets: SECRETS, failurePolicy: true }).region('europe-west1')
  .firestore.document('stripeWebhookEvents/{eventId}')
  .onCreate(async (snap, context) => {
    const eventId = context.params.eventId;
    const data = snap.data() || {};
    const eventType = data.type;
    const payload = data.dataObject;

    try {
      switch (eventType) {
        case 'checkout.session.completed':
          await handleCheckoutComplete(payload);
          break;
        case 'invoice.paid':
          await handleInvoicePaid(payload);
          break;
        case 'customer.subscription.updated':
          await handleSubscriptionUpdate(payload);
          break;
        case 'customer.subscription.deleted':
          await handleSubscriptionCancelled(payload);
          break;
        default:
          console.log(`Unhandled event type: ${eventType}`);
      }

      await snap.ref.update({
        status: 'processed',
        processedAt: admin.firestore.FieldValue.serverTimestamp(),
        lastError: admin.firestore.FieldValue.delete(),
      });
    } catch (error) {
      console.error('Failed processing Stripe webhook event:', eventId, error);
      // Stripe retries a failed event for days (failurePolicy): its first failure alerts, the morning check counts it after
      const before = await snap.ref.get().then((d) => d.get('status')).catch(() => null);
      if (before !== 'failed') await slack.stripeAlert('process', { type: eventType, error });
      await snap.ref.update({
        status: 'failed',
        lastError: String(error && error.message ? error.message : error),
        failedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      throw error;
    }

    return null;
  });

function isFirestoreAlreadyExistsError(error) {
  const msg = String((error && error.message) || '').toLowerCase();
  return error && (error.code === 6 || error.code === 'already-exists' || msg.includes('already exists'));
}

/**
 * Handle successful checkout
 */
async function handleCheckoutComplete(session) {
  if (session.metadata?.kind === 'provider_plan') return haldus.billing.onCheckoutComplete(session);
  // The old purchase flow (subscription and gift checkout) is archived: tag arhiiv/vana-tellimisvoog
  console.warn('Checkout without a known kind, ignored:', session.id);
}

async function handleInvoicePaid(invoice) {
  await haldus.billing.onInvoicePaid(invoice);
}

async function handleSubscriptionUpdate(subscription) {
  if (subscription.metadata?.kind === 'provider_plan') return haldus.billing.onSubscriptionUpdate(subscription);
}

async function handleSubscriptionCancelled(subscription) {
  if (subscription.metadata?.kind === 'provider_plan') return haldus.billing.onSubscriptionUpdate(subscription);
}


const { SITE_URL, MAIL_FROM_ADDRESS } = require('./lib/site');
const EMAIL_FROM = `SUKODA <${MAIL_FROM_ADDRESS}>`;

/** Never throws. False: the letter did not go out and is kept in `mail` with the reason. */
async function sendEmail({ to, subject, html, replyTo }) {
  // Validate recipient email
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    console.error('sendEmail: invalid or missing recipient:', to);
    return false;
  }

  if (!getResend()) {
    console.log('Resend not configured, saving to Firestore instead');
    await db.collection('mail').add({
      to,
      message: { subject, html },
      replyTo: replyTo || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return true;
  }

  let attempts = 0;
  try {
    // The sending domain (lib/site.js) must be verified in Resend
    let data; let error;
    for (;;) {
      attempts += 1;
      ({ data, error } = await getResend().emails.send({
        from: EMAIL_FROM,
        to,
        subject,
        html,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }));
      // Only a 429 is sent again (haldusCore.mailRetry): resend@2.1.0 cannot add an Idempotency-Key without
      // replacing its own headers, so a 5xx, which may have gone out, is not repeated.
      const delay = haldusCore.MAIL_RETRY_DELAYS_MS[attempts - 1];
      const status = error && (error.statusCode || (error.name === 'rate_limit_exceeded' ? 429 : 0));
      if (!error || delay == null || !haldusCore.mailRetry({ status, idempotent: false })) break;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    if (error) {
      console.error('Resend error:', error);
      await slack.mailFailed(error);
      await db.collection('mail').add({
        to,
        message: { subject, html },
        replyTo: replyTo || null,
        error: error.message,
        attempts,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      return false;
    }
    console.log('Email sent:', data?.id);
    return true;
  } catch (error) {
    console.error('Email send error:', error);
    await slack.mailFailed(error);
    // Save to Firestore as backup
    await db.collection('mail').add({
      to,
      message: { subject, html },
      replyTo: replyTo || null,
      error: error.message,
      attempts,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return false;
  }
}

// ============================================================
// REMINDER FUNCTION (every hour; each home in its own morning)
// ============================================================

/**
 * The day-before reminder, every hour: each visit is reminded on the day before it, from 08:00 in its home's own
 * time zone (haldus.sendVisitReminders, docs/plaanid/2026-12-09-rahvusvaheline-vundament.md lõik 3). A full hour is
 * the same moment in every whole-hour zone, so the job's Tallinn zone only names when it starts.
 */
exports.sendVisitReminders = functions
  .runWith({ secrets: SECRETS, timeoutSeconds: 540 }).region('europe-west1')
  .pubsub.schedule('0 * * * *')
  .timeZone('Europe/Tallinn')
  .onRun(slack.watchJob('sendVisitReminders', () => haldus.sendVisitReminders()));

// ============================================================
// LUXURY EMAIL TEMPLATES
// ============================================================

/** The frame of every letter lives in lib/email-ui.js, shared with haldus.js. */
function emailHeader() {
  return emailUi.header();
}
function emailFooter(lang) {
  return emailUi.footer(lang);
}

/* formatDate() and formatTime() are defined above, near the EMAIL_TEXTS block */

/**
 * Calendar event download (.ics)
 * Serves an iCalendar file for Apple Calendar, Outlook etc.
 * GET /api/calendar?title=...&start=...&end=...&description=...&location=...
 */
exports.calendarEvent = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, () => {
      const { title, start, end, description, location } = req.query;

      if (!start || !end) {
        return res.status(400).send('Missing start or end parameter');
      }

      const startDate = new Date(start);
      const endDate = new Date(end);

      if (isNaN(startDate.getTime()) || isNaN(endDate.getTime())) {
        return res.status(400).send('Invalid date format');
      }

      const fmtICS = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      // The file names the moment in Tallinn time with its VTIMEZONE, so a phone anywhere shows it in its own local time
      const fmtLocalICS = (d) => haldusCore.icsLocalTime(d);
      const escapeICS = (value) => String(value || '')
        .replace(/\\/g, '\\\\')
        .replace(/\r?\n/g, '\\n')
        .replace(/,/g, '\\,')
        .replace(/;/g, '\\;');
      const uid = `sukoda-${startDate.getTime()}@sukoda.ee`;
      const now = fmtICS(new Date());

      const icsContent = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//SUKODA//Calendar//ET',
        'CALSCALE:GREGORIAN',
        'METHOD:PUBLISH',
        'X-WR-CALNAME:SUKODA',
        `X-WR-TIMEZONE:${TALLINN_TIME_ZONE}`,
        'BEGIN:VTIMEZONE',
        `TZID:${TALLINN_TIME_ZONE}`,
        'X-LIC-LOCATION:Europe/Tallinn',
        'BEGIN:DAYLIGHT',
        'TZOFFSETFROM:+0200',
        'TZOFFSETTO:+0300',
        'TZNAME:EEST',
        'DTSTART:19700329T030000',
        'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU',
        'END:DAYLIGHT',
        'BEGIN:STANDARD',
        'TZOFFSETFROM:+0300',
        'TZOFFSETTO:+0200',
        'TZNAME:EET',
        'DTSTART:19701025T040000',
        'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU',
        'END:STANDARD',
        'END:VTIMEZONE',
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${now}`,
        `DTSTART;TZID=${TALLINN_TIME_ZONE}:${fmtLocalICS(startDate)}`,
        `DTEND;TZID=${TALLINN_TIME_ZONE}:${fmtLocalICS(endDate)}`,
        `SUMMARY:${escapeICS(title || 'SUKODA koduhoolitsus')}`,
        `DESCRIPTION:${escapeICS(description || '')}`,
        `LOCATION:${escapeICS(location || '')}`,
        'STATUS:CONFIRMED',
        'BEGIN:VALARM',
        'TRIGGER:-PT1H',
        'ACTION:DISPLAY',
        'DESCRIPTION:SUKODA koduhoolitsus 1h parast',
        'END:VALARM',
        'END:VEVENT',
        'END:VCALENDAR',
      ].join('\r\n');

      res.set('Content-Type', 'text/calendar; charset=utf-8; method=PUBLISH');
      res.set('Content-Disposition', 'attachment; filename="sukoda-visit.ics"');
      return res.status(200).send(icsContent);
    });
  });

// ============================================================
// CLIENT PORTAL — Authentication & API
// ============================================================

/**
 * Authenticate a client portal request by its session token: { orderId, order, viewer } or null.
 * The lookup is haldus.findHomeSession (one session per device, docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2);
 * it runs at request time, after haldus is made below.
 */
async function authenticateClient(req) {
  return haldus.authenticateHome(req);
}

// --- POST /api/auth/validate ---
exports.validatePortalToken = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal-auth', 20, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const { token } = req.body;
        if (!token || token.length < 32) {
          return res.status(400).json({ error: 'Invalid token' });
        }

        const s = await haldus.findHomeSession(token);
        if (!s) return res.status(401).json({ error: 'Invalid or expired token' });
        res.status(200).json({ token, orderId: s.orderId, name: s.viewer.name || s.order.customer?.name || '', viewer: s.viewer });
      } catch (error) {
        console.error('Token validation error:', error);
        await slack.serverError('validatePortalToken', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/magic-link ---
/**
 * Send the household portal link to an e-mail that belongs to a home (owner, gift recipient or household member).
 * Returns false when no home matches — the caller decides what to reveal.
 */
async function sendClientMagicLink(normalizedEmail) {
    const crypto = require('crypto');
    // customer.email + status uses an existing index. Do not add type/paidAt here —
    // that composite index was never deployed and /api/magic-link returned 500.
    const byEmail = await db.collection('orders')
      .where('customer.email', '==', normalizedEmail)
      .where('status', 'in', ['paid', 'cancelling'])
      .limit(10)
      .get();
    const paidAtMs = (d) => {
      const v = d.data().paidAt;
      if (!v) return 0;
      if (typeof v.toMillis === 'function') return v.toMillis();
      const dt = v.toDate?.();
      return dt ? dt.getTime() : 0;
    };
    const subscriptionDoc = byEmail.docs
      .filter((d) => (d.data().type || 'subscription') === 'subscription')
      .sort((a, b) => paidAtMs(b) - paidAtMs(a))[0] || null;

    let orderDoc = subscriptionDoc;
    let memberOf = null;

    if (!orderDoc) {
      const giftSnap = await db.collection('orders')
        .where('recipient.email', '==', normalizedEmail)
        .where('type', '==', 'gift')
        .where('giftRedeemed', '==', true)
        .limit(1)
        .get();
      if (!giftSnap.empty) orderDoc = giftSnap.docs[0];
    }

    if (!orderDoc) {
      const memberSnap = await db.collection('orders').where('contactEmails', 'array-contains', normalizedEmail).limit(5).get();
      memberOf = memberSnap.docs.find((d) => ['paid', 'cancelling'].includes(d.data().status)) || null;
      orderDoc = memberOf;
    }

    if (!orderDoc) return false;
    const order = orderDoc.data();
    const lang = order.lang || 'et';

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const tokenExpiry = new Date();
    tokenExpiry.setDate(tokenExpiry.getDate() + 30);

    if (memberOf) {
      const contact = (order.contacts || []).find((c) => (c.email || '').toLowerCase() === normalizedEmail);
      await db.collection('portalSessions').doc(tokenHash).set({
        // verified: the link went to this mailbox, so the address's other homes open too (decision 7)
        orderId: orderDoc.id, email: normalizedEmail, name: contact?.name || '', verified: true,
        expiresAt: admin.firestore.Timestamp.fromDate(tokenExpiry), createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      // The owner's session for this one device; their other devices stay signed in (plan 2026-12-10-mobiilirakendus, lõik 2)
      await haldus.issueOwnerSession(orderDoc.id, normalizedEmail, tokenExpiry, { token: { raw: rawToken, hash: tokenHash }, verified: true });
    }

    const portalUrl = `${SITE_URL}/minu?token=${rawToken}${haldusCore.langParam(order)}`;
    await sendEmail({
      to: normalizedEmail,
      subject: haldusCore.pick({ et: 'SUKODA | Sinu sisenemislink', en: 'SUKODA | Your sign-in link', ru: 'SUKODA | Ваша ссылка для входа', es: 'SUKODA | Tu enlace de acceso' }, lang),
      html: `
        <!DOCTYPE html>
        <html>
        ${emailUi.HEAD}
        <body style="margin: 0; padding: 0; background: #FAF8F5; font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">
          <div style="max-width: 560px; margin: 0 auto; background: #FAF8F5;">
            ${emailHeader()}
            <div style="padding: 44px 40px; ">
              <h2 style="color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; font-size: 32px; margin: 0 0 20px 0;">
                ${haldusCore.pick({ et: 'Sinu sisenemislink', en: 'Your sign-in link', ru: 'Ваша ссылка для входа', es: 'Tu enlace de acceso' }, lang)}
              </h2>
              <p style="color: #5F5A54; line-height: 1.7; margin: 0 0 32px 0; font-size: 15px;">
                ${haldusCore.pick({ et: 'Vajuta nuppu ja ava oma kodu rakendus.', en: 'Press the button to open your home app.', ru: 'Нажмите кнопку, чтобы открыть приложение вашего дома.', es: 'Pulsa el botón para abrir la app de tu casa.' }, lang, haldusCore.homeCountry(order))}
              </p>
              <a href="${portalUrl}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">
                ${haldusCore.pick({ et: 'Ava rakendus', en: 'Open the app', ru: 'Открыть приложение', es: 'Abrir la app' }, lang)}
              </a>
              <p style="color: #5F5A54; font-size: 12px; margin: 24px 0 0 0;">
                ${haldusCore.pick({ et: 'Link kehtib 30 päeva.', en: 'This link is valid for 30 days.', ru: 'Ссылка действует 30 дней.', es: 'El enlace es válido durante 30 días.' }, lang)}
              </p>
            </div>
            ${emailFooter(lang)}
          </div>
        </body>
        </html>
      `,
    });

    return true;
}

exports.sendMagicLink = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'magic-link', 3, 300000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const { email } = req.body;
        if (!email || !email.includes('@')) {
          return res.status(400).json({ error: 'Invalid email' });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Per-email rate limit: max 1 per hour
        const crypto = require('crypto');
        const emailHash = crypto.createHash('sha256').update(normalizedEmail).digest('hex');
        const rateLimitRef = db.collection('rateLimits').doc(`magic_${emailHash}`);
        const rateLimitDoc = await rateLimitRef.get();
        if (rateLimitDoc.exists) {
          const data = rateLimitDoc.data();
          const lastSent = data.lastSent?.toDate?.() || new Date(0);
          const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
          if (lastSent > hourAgo) {
            return res.status(200).json({ sent: true });
          }
        }

        const sentToHome = await sendClientMagicLink(normalizedEmail);
        if (!sentToHome) {
          // Not a home — but maybe a provider who came in through the homepage. Same link, right door.
          const provSnap = await db.collection('providers').where('email', '==', normalizedEmail).limit(1).get();
          if (!provSnap.empty && provSnap.docs[0].data().status !== 'disabled') {
            await haldus.sendProviderMagicLink(provSnap.docs[0]);
            await rateLimitRef.set({ lastSent: admin.firestore.FieldValue.serverTimestamp(), count: admin.firestore.FieldValue.increment(1) }, { merge: true });
            return res.status(200).json({ sent: true, desk: true });
          }
          // Always return success (don't reveal if email exists)
          return res.status(200).json({ sent: true });
        }

        await rateLimitRef.set({
          lastSent: admin.firestore.FieldValue.serverTimestamp(),
          count: admin.firestore.FieldValue.increment(1),
        }, { merge: true });

        res.status(200).json({ sent: true });
      } catch (error) {
        console.error('Magic link error:', error);
        await slack.serverError('sendMagicLink', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- GET /api/me ---
// Kept warm like haldusApi: the resident's app and /minu wait for this answer before the first screen
exports.getClientProfile = functions
  .runWith({ secrets: SECRETS, minInstances: 1 }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 60, 60000)) return;
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;

        // Sessions refresh in haldus.findHomeSession. residentSeenAt: the home's view was opened (web or app), read
        // only by the nightly growth counts (docs/plaanid/2026-12-10-kasvu-vundament.md); failing never fails the view
        try {
          await db.collection('orders').doc(orderId).update({ residentSeenAt: admin.firestore.FieldValue.serverTimestamp() });
        } catch (e) {
          console.error('getClientProfile: residentSeenAt not written', orderId, e.message);
        }

        const lang = haldusCore.langOf(order);
        const bookings = (await haldus.homeVisits(orderId)).map(doc => {
          const b = doc.data();
          const svc = b.serviceId ? haldusCore.getService(b.serviceId) : null;
          return {
            id: doc.id,
            status: b.status,
            scheduledAt: b.scheduledAt?.toDate?.()?.toISOString(),
            endTime: b.endTime?.toDate?.()?.toISOString(),
            kind: b.kind || (b.serviceId ? 'extra' : 'regular'),
            serviceId: b.serviceId || null,
            serviceName: svc ? haldusCore.pick(svc.name, lang, haldusCore.homeCountry(order)) : null,
            price: b.price || null,
            customerNote: b.customerNote || '',
            completedNote: b.completedNote || '',
            providerName: b.providerName || order.providerName || null,
          };
        });

        const provider = order.providerId ? await haldus.loadProvider(order.providerId) : null;

        res.status(200).json({
          viewer: auth.viewer || null,
          order: {
            id: orderId,
            package: order.package,
            size: order.size,
            status: order.status,
            subscriptionStatus: order.subscriptionStatus,
            source: order.source || 'stripe',
            customerName: order.type === 'gift' ? (order.recipient?.name || order.customer?.name) : order.customer?.name,
            customerEmail: order.type === 'gift' ? (order.recipient?.email || order.customer?.email) : order.customer?.email,
            customerPhone: order.customer?.phone,
            customerAddress: order.type === 'gift' ? (order.recipient?.address || order.customer?.address) : order.customer?.address,
            homeProfile: order.homeProfile || null,
            contacts: Array.isArray(order.contacts) ? order.contacts : [],
            schedule: order.schedule ? { ...order.schedule, updatedAt: order.schedule.updatedAt?.toDate?.()?.toISOString() || null } : null,
            provider: provider ? { name: provider.name, businessName: provider.businessName || '', phone: provider.phone || '', email: haldusCore.hidesEmail(provider, provider.email) ? '' : provider.email } : null,
            // The app shows every time in the home's zone and marks holidays of the home's country
            timeZone: haldusCore.homeZone(order),
            country: haldusCore.homeCountry(order),
            paidAt: order.paidAt?.toDate?.()?.toISOString() || null,
            referralCode: order.referralCode || null,
          },
          bookings,
        });
      } catch (error) {
        console.error('Get client profile error:', error);
        await slack.serverError('getClientProfile', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/me/home-profile ---
exports.updateHomeProfile = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 30, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId } = auth;
        const { homeProfile } = req.body;

        if (!homeProfile || typeof homeProfile !== 'object') {
          return res.status(400).json({ error: 'Invalid home profile data' });
        }

        const sanitized = {
          access: String(homeProfile.access || '').slice(0, 500),
          pets: String(homeProfile.pets || '').slice(0, 300),
          allergies: String(homeProfile.allergies || '').slice(0, 300),
          flowerPreference: String(homeProfile.flowerPreference || '').slice(0, 300),
          linens: String(homeProfile.linens || '').slice(0, 300),
          towels: String(homeProfile.towels || '').slice(0, 300),
          specialRequests: String(homeProfile.specialRequests || '').slice(0, 500),
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        };
        // homeType is set separately (POST /api/me/home-type) — keep it across profile saves
        if (['apartment', 'house', 'summer'].includes(homeProfile.homeType)) sanitized.homeType = homeProfile.homeType;

        await db.collection('orders').doc(orderId).update({
          homeProfile: sanitized,
        });

        res.status(200).json({ success: true });
      } catch (error) {
        console.error('Update home profile error:', error);
        await slack.serverError('updateHomeProfile', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/me/logout-all ---
exports.logoutAllDevices = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 10, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;
        const crypto = require('crypto');
        const newToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(newToken).digest('hex');
        const tokenExpiry = new Date();
        tokenExpiry.setDate(tokenExpiry.getDate() + 30);

        await db.collection('orders').doc(orderId).update({
          sessionTokenHash: tokenHash,
          sessionTokenExpiresAt: admin.firestore.Timestamp.fromDate(tokenExpiry),
        });
        // Household member sessions too
        const sessions = await db.collection('portalSessions').where('orderId', '==', orderId).get();
        await Promise.all(sessions.docs.map((d) => d.ref.delete()));
        // After the sessions: a signed-out phone or browser gets no more notices, and none registers in between
        await db.collection('orders').doc(orderId).update({ pushTokens: [], pushSubscriptions: [] });
        await haldus.unlinkIdentities(haldusCore.homePeople(order));

        res.status(200).json({ success: true });
      } catch (error) {
        console.error('Logout all devices error:', error);
        await slack.serverError('logoutAllDevices', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// ============================================================
// HALDUS — provider portal, client portal extras, admin providers, schedule cron
// ============================================================

haldus = require('./haldus')({
  functions,
  admin,
  db,
  cors,
  SECRETS,
  checkRateLimit,
  authenticateAdmin,
  authenticateClient,
  sendEmail,
  sendClientMagicLink,
  getStripe,
  formatDate,
  formatTime,
  tallinnLocalDateTimeToISOString,
  escapeHtml,
  NOTIFICATION_EMAIL,
  // Store review sign-in (docs/plaanid/2026-12-10-mobiilirakendus.md, lõik 2): functions/.env, not in git; unset → off
  reviewLogin: { emails: process.env.APP_REVIEW_EMAILS || '', code: process.env.APP_REVIEW_CODE || '' },
  // Apple's and Google's sign-in (docs/plaanid/2026-12-23-apple-google-sisenemine.md): functions/.env; unset → off.
  // The key is a secret of haldusApi alone and is read when Apple is called
  identityLogin: {
    clientIds: { apple: process.env.APPLE_CLIENT_IDS, google: process.env.GOOGLE_CLIENT_IDS },
    apple: { teamId: process.env.APPLE_TEAM_ID, keyId: process.env.APPLE_SIGNIN_KEY_ID, privateKey: () => process.env.APPLE_SIGNIN_KEY || '' },
  },
});

exports.haldusApi = haldus.functions.haldusApi;
exports.portalExtrasApi = haldus.functions.portalExtrasApi;
exports.adminProvidersApi = haldus.functions.adminProvidersApi;
exports.lunastaApi = haldus.functions.lunastaApi;
exports.generateScheduledVisits = haldus.functions.generateScheduledVisits;
exports.sendFlowerOrders = haldus.functions.sendFlowerOrders;
exports.sendMaintenanceReminders = haldus.functions.sendMaintenanceReminders;
exports.computeGrowthStats = haldus.functions.computeGrowthStats;
exports.postMorningStats = haldus.functions.postMorningStats;

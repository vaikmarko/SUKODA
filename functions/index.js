/**
 * SUKODA Firebase Cloud Functions
 *
 * Shared config extracted to ./lib/config.js
 */

const {
  functions, admin, cors, db, SECRETS,
  getStripe, getResend, NOTIFICATION_EMAIL,
  MIN_BOOKING_LEAD_HOURS, LAUNCH_DATE,
  authenticateAdmin, checkRateLimit,
} = require('./lib/config');
const calService = require('./cal-service');
const { waitlistSchema, estateInquirySchema, validate } = require('./lib/schemas');
const haldusCore = require('./lib/haldus-core');
const emailUi = require('./lib/email-ui');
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

function parseOffsetMinutes(offsetLabel) {
  const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(offsetLabel || '');
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  const hours = Number(match[2]);
  const minutes = Number(match[3] || '0');
  return sign * ((hours * 60) + minutes);
}

function getTimeZoneOffsetMinutes(date, timeZone = TALLINN_TIME_ZONE) {
  const d = date instanceof Date ? date : new Date(date);
  const offsetFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const offsetLabel = offsetFormatter.formatToParts(d).find((part) => part.type === 'timeZoneName')?.value;
  const parsedOffset = parseOffsetMinutes(offsetLabel);
  if (parsedOffset !== null) return parsedOffset;

  const parts = tallinnParts(d);
  const asUtcMs = Date.UTC(parts.year, parts.month, parts.day, parts.hour, parts.minute, 0);
  return Math.round((asUtcMs - d.getTime()) / 60000);
}

function tallinnLocalDateTimeToISOString(dateStr, timeStr) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr || '');
  if (!dateMatch || !timeMatch) {
    throw new Error('Invalid Tallinn date/time');
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const wallClockUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);

  let resolvedMs = wallClockUtcMs;
  for (let i = 0; i < 4; i += 1) {
    const offsetMinutes = getTimeZoneOffsetMinutes(new Date(resolvedMs), TALLINN_TIME_ZONE);
    const nextMs = wallClockUtcMs - (offsetMinutes * 60 * 1000);
    if (nextMs === resolvedMs) break;
    resolvedMs = nextMs;
  }

  const candidates = Array.from(new Set([
    resolvedMs,
    resolvedMs - (60 * 60 * 1000),
    resolvedMs + (60 * 60 * 1000),
  ])).filter((candidateMs) => {
    const p = tallinnParts(new Date(candidateMs));
    return (
      p.year === year &&
      p.month === month - 1 &&
      p.day === day &&
      p.hour === hour &&
      p.minute === minute
    );
  }).sort((a, b) => a - b);

  if (candidates.length === 0) {
    throw new Error('Invalid Tallinn local time');
  }

  return new Date(candidates[0]).toISOString();
}

/** Parse a date into its Europe/Tallinn components */
function tallinnParts(date) {
  const d = date instanceof Date ? date : date.toDate ? date.toDate() : new Date(date);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Tallinn',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', weekday: 'short',
    hour12: false,
  });
  const parts = {};
  for (const { type, value } of fmt.formatToParts(d)) {
    parts[type] = value;
  }
  const wdMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    year: parseInt(parts.year),
    month: parseInt(parts.month) - 1,
    day: parseInt(parts.day),
    weekday: wdMap[parts.weekday] ?? d.getDay(),
    hour: parseInt(parts.hour === '24' ? '0' : parts.hour),
    minute: parseInt(parts.minute),
  };
}

/** Format date in the correct language (Europe/Tallinn timezone) */
function formatDate(date, lang) {
  const p = tallinnParts(date);
  const t = tx(lang);
  if (lang === 'en') {
    return `${t.days[p.weekday]}, ${t.months[p.month]} ${p.day}, ${p.year}`;
  }
  return `${t.days[p.weekday]}, ${p.day}. ${t.months[p.month]} ${p.year}`;
}

/** Format time in Europe/Tallinn timezone */
function formatTime(date) {
  const d = date instanceof Date ? date : date.toDate ? date.toDate() : new Date(date);
  return d.toLocaleTimeString('et-EE', {
    timeZone: 'Europe/Tallinn',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

const SIZE_NAMES = {
  small: '1-2 tuba',
  medium: '3 tuba',
  large: '4 tuba',
};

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
      return res.status(500).json({ error: 'Webhook not configured' });
    }

    let event;

    try {
      event = getStripe().webhooks.constructEvent(req.rawBody, sig, webhookSecret);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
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
  if (session.metadata?.kind === 'home_service') return haldus.completeHomePayment(session);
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


const EMAIL_FROM = 'SUKODA <tere@sukoda.ee>';

async function sendEmail({ to, subject, html, replyTo, from }) {
  // Validate recipient email
  if (!to || typeof to !== 'string' || !to.includes('@')) {
    console.error('sendEmail: invalid or missing recipient:', to);
    return;
  }
  // White-label sender name (e.g. "Arco Vara järelteenindus <tere@sukoda.ee>") — the address stays on our verified domain
  const fromHeader = from && /<tere@sukoda\.ee>$/.test(from) ? from : EMAIL_FROM;

  if (!getResend()) {
    console.log('Resend not configured, saving to Firestore instead');
    await db.collection('mail').add({
      to,
      message: { subject, html },
      replyTo: replyTo || null,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    return;
  }

  try {
    // Domain sukoda.ee is verified in Resend - DNS records configured in Zone.ee
    const { data, error } = await getResend().emails.send({
      from: fromHeader,
      to,
      subject,
      html,
      ...(replyTo ? { reply_to: replyTo } : {}),
    });

    if (error) {
      console.error('Resend error:', error);
      await db.collection('mail').add({
        to,
        message: { subject, html },
        replyTo: replyTo || null,
        error: error.message,
        createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      console.log('Email sent:', data?.id);
    }
  } catch (error) {
    console.error('Email send error:', error);
    // Save to Firestore as backup
    await db.collection('mail').add({
      to,
      message: { subject, html },
      replyTo: replyTo || null,
      error: error.message,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
}


/**
 * Generate admin notification email for new BOOKING (not order — this is when someone actually picks a time)
 * Always in Estonian since admin is Estonian-speaking.
 */
function generateAdminBookingEmail({ customerName, customerEmail, customerPhone, address, scheduledAt, size, type, orderId, giftCode, additionalInfo }) {
  const dt = new Date(scheduledAt);
  const dateStr = dt.toLocaleDateString('et-EE', {
    timeZone: 'Europe/Tallinn',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeStr = dt.toLocaleTimeString('et-EE', {
    timeZone: 'Europe/Tallinn',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const sizeName = SIZE_NAMES[size] || size;
  const typeLabel = type === 'gift' ? 'Kinkekaart' : 'Püsitellimus';

  return `
    <div style="font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
      <h1 style="color: #141312; border-bottom: 2px solid #D1C9BF; padding-bottom: 10px; font-weight: 400; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif;">
        🗓️ Uus broneering
      </h1>

      <div style="background: #FFFFFF; padding: 20px; margin: 20px 0; border: 1px solid #E6E0D8; border-radius: 20px;">
        <p style="margin: 0 0 8px; font-size: 22px; color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif;">
          ${dateStr}
        </p>
        <p style="margin: 0; font-size: 28px; color: #5F5A54; font-weight: bold;">
          kell ${timeStr}
        </p>
      </div>

      <table style="width: 100%; border-collapse: collapse; margin: 20px 0;">
        <tr style="background: #FAF8F5;">
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Klient</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${escapeHtml(customerName || '-')}</td>
        </tr>
        <tr>
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>E-post</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${escapeHtml(customerEmail || '-')}</td>
        </tr>
        <tr style="background: #FAF8F5;">
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Telefon</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${escapeHtml(customerPhone || '-')}</td>
        </tr>
        <tr>
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Aadress</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${escapeHtml(address || '-')}</td>
        </tr>
        <tr style="background: #FAF8F5;">
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Suurus</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${sizeName}</td>
        </tr>
        <tr>
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Tüüp</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${typeLabel}</td>
        </tr>
        ${giftCode ? `
        <tr style="background: #FAF8F5;">
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Kinkekaardi kood</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8; font-family: monospace; color: #5F5A54;">${giftCode}</td>
        </tr>
        ` : ''}
        ${additionalInfo ? `
        <tr>
          <td style="padding: 12px; border: 1px solid #E6E0D8;"><strong>Lisainfo</strong></td>
          <td style="padding: 12px; border: 1px solid #E6E0D8;">${escapeHtml(additionalInfo)}</td>
        </tr>
        ` : ''}
      </table>

      ${orderId ? `
      <p style="margin-top: 20px; padding: 15px; background: #FFFFFF; border: 1px solid #E6E0D8; border-radius: 20px;">
        <a href="https://console.firebase.google.com/project/sukoda-77b52/firestore/data/~2Forders~2F${orderId}" 
           style="color: #141312;">Vaata tellimust Firebase'is →</a>
      </p>
      ` : ''}

      <p style="color: #5F5A54; font-size: 12px; margin-top: 30px;">
        ⚡ Korraldage koduhoidja: ${dateStr} kell ${timeStr} · ${escapeHtml(address || 'aadress puudub')} · ${sizeName}
      </p>
    </div>
  `;
}

/**
 * Send admin notification about a new booking (reusable helper)
 */
async function sendAdminBookingNotification({ customerName, customerEmail, customerPhone, address, scheduledAt, size, type, orderId, giftCode, additionalInfo }) {
  try {
    const dt = new Date(scheduledAt);
    const dateStr = dt.toLocaleDateString('et-EE', {
      timeZone: 'Europe/Tallinn',
      day: 'numeric',
      month: 'short',
    });
    const timeStr = dt.toLocaleTimeString('et-EE', {
      timeZone: 'Europe/Tallinn',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const typeLabel = type === 'gift' ? 'kinkekaart' : 'tellimus';

    await sendEmail({
      to: NOTIFICATION_EMAIL,
      subject: `SUKODA | 🗓️ Uus broneering: ${customerName || 'Klient'} · ${dateStr} kell ${timeStr} (${typeLabel})`,
      html: generateAdminBookingEmail({ customerName, customerEmail, customerPhone, address, scheduledAt, size, type, orderId, giftCode, additionalInfo }),
    });
    console.log('Admin booking notification sent for:', scheduledAt);
  } catch (err) {
    // Non-fatal — don't break the booking flow
    console.error('Failed to send admin booking notification (non-fatal):', err);
  }
}


// ============================================================
// CAL.COM WEBHOOK HANDLER
// ============================================================

/**
 * Cal.com Webhook Handler
 * Receives booking events from Cal.com and syncs to Firestore
 * 
 * Setup: Register webhook at Cal.com Settings > Webhooks
 * URL: https://europe-west1-sukoda-77b52.cloudfunctions.net/calWebhook
 * Triggers: BOOKING_CREATED, BOOKING_CANCELLED, BOOKING_RESCHEDULED
 */
exports.calWebhook = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest(async (req, res) => {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Method not allowed' });
    }

    const calWebhookSecret = (process.env.CAL_WEBHOOK_SECRET || '').trim();
    if (calWebhookSecret) {
      const crypto = require('crypto');
      const signature = req.headers['x-cal-signature-256'] || req.headers['cal-signature'] || '';
      const body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
      const expected = crypto.createHmac('sha256', calWebhookSecret).update(body).digest('hex');
      if (signature !== expected) {
        console.error('Cal.com webhook signature mismatch');
        return res.status(401).json({ error: 'Invalid signature' });
      }
    }

    try {
      const payload = req.body;
      const triggerEvent = payload.triggerEvent;

      console.log('Cal.com webhook received:', triggerEvent);

      switch (triggerEvent) {
        case 'BOOKING_CREATED':
          await handleCalBookingCreated(payload.payload);
          break;
        case 'BOOKING_CANCELLED':
          await handleCalBookingCancelled(payload.payload);
          break;
        case 'BOOKING_RESCHEDULED':
          await handleCalBookingRescheduled(payload.payload);
          break;
        default:
          console.log('Unhandled Cal.com event:', triggerEvent);
      }

      res.status(200).json({ received: true });
    } catch (error) {
      console.error('Cal.com webhook error:', error);
      res.status(500).json({ error: error.message });
    }
  });

/**
 * Handle new booking from Cal.com
 */
async function handleCalBookingCreated(booking) {
  // Real customer details are in metadata (Cal.eu attendee email is
  // rerouted to tere@sukoda.ee to suppress Cal.eu's built-in emails)
  const realEmail = booking.metadata?.realEmail || booking.attendees?.[0]?.email;
  const realName = booking.metadata?.realName || booking.attendees?.[0]?.name;
  const realPhone = booking.metadata?.realPhone || booking.responses?.phone || '';

  if (!realEmail) {
    console.error('No customer email in Cal.com booking (checked metadata + attendees)');
    return;
  }

  // Check for duplicate — booking already created by admin reschedule
  if (booking.uid) {
    const existingBookings = await db.collection('bookings')
      .where('calBookingUid', '==', booking.uid)
      .limit(1)
      .get();
    if (!existingBookings.empty) {
      console.log('Booking already exists in Firestore (admin-created), skipping:', booking.uid);
      return;
    }
  }

  // Reschedule flows (client/provider) pass the Firestore bookingId in metadata and
  // update calBookingUid themselves. If the webhook wins the race, attach instead of duplicating.
  if (booking.metadata?.bookingId) {
    const existingRef = db.collection('bookings').doc(String(booking.metadata.bookingId));
    const existingDoc = await existingRef.get();
    if (existingDoc.exists) {
      await existingRef.update({
        calBookingUid: booking.uid || null,
        calBookingId: booking.id || null,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      });
      console.log('Attached Cal booking to existing Firestore booking:', booking.metadata.bookingId);
      return;
    }
  }

  // Find the matching order by customer email
  let orderId = booking.metadata?.orderId || null;
  let orderData = null;

  if (orderId) {
    const orderDoc = await db.collection('orders').doc(orderId).get();
    if (orderDoc.exists) {
      orderData = orderDoc.data();
    } else {
      orderId = null;
    }
  }

  if (!orderId) {
    const ordersSnapshot = await db.collection('orders')
      .where('customer.email', '==', realEmail)
      .where('status', '==', 'paid')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (!ordersSnapshot.empty) {
      orderId = ordersSnapshot.docs[0].id;
      orderData = ordersSnapshot.docs[0].data();
    }
  }

  // If not found by customer email, check gift orders by recipient email
  if (!orderId) {
    const giftOrdersSnapshot = await db.collection('orders')
      .where('recipient.email', '==', realEmail)
      .where('type', '==', 'gift')
      .where('status', '==', 'paid')
      .orderBy('createdAt', 'desc')
      .limit(1)
      .get();

    if (!giftOrdersSnapshot.empty) {
      orderId = giftOrdersSnapshot.docs[0].id;
      orderData = giftOrdersSnapshot.docs[0].data();
    }
  }

  // Determine size from event type slug
  const eventTypeSlug = booking.eventType?.slug || '';
  let size = 'medium';
  if (eventTypeSlug.includes('50')) size = 'small';
  else if (eventTypeSlug.includes('90')) size = 'medium';
  else if (eventTypeSlug.includes('120')) size = 'large';

  // Create booking record in Firestore
  const bookingRef = await db.collection('bookings').add({
    orderId: orderId,
    calBookingId: booking.id || null,
    calBookingUid: booking.uid || null,
    customerEmail: realEmail,
    customerName: realName || orderData?.customer?.name || '',
    customerPhone: realPhone || orderData?.customer?.phone || '',
    address: booking.responses?.location?.optionValue || booking.responses?.address || orderData?.customer?.address || '',
    scheduledAt: admin.firestore.Timestamp.fromDate(new Date(booking.startTime)),
    endTime: admin.firestore.Timestamp.fromDate(new Date(booking.endTime)),
    eventTypeSlug: eventTypeSlug,
    size: size,
    status: 'scheduled',
    isAutoScheduled: booking.metadata?.source === 'sukoda-auto-scheduler',
    reminderSent: false,
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });

  console.log('Booking saved to Firestore:', bookingRef.id);

  // Notify admin about the new booking (skip auto-scheduled — admin already knows about those)
  const isAutoScheduled = booking.metadata?.source === 'sukoda-auto-scheduler';
  if (!isAutoScheduled) {
    await sendAdminBookingNotification({
      customerName: realName || orderData?.customer?.name || '',
      customerEmail: realEmail,
      customerPhone: realPhone || orderData?.customer?.phone || '',
      address: booking.responses?.location?.optionValue || booking.responses?.address || orderData?.customer?.address || '',
      scheduledAt: booking.startTime,
      size: size,
      type: orderData?.type || 'unknown',
      orderId: orderId,
      giftCode: orderData?.giftCode || '',
    });
  }

  // Update the order with visit tracking and learn preferences
  if (orderId && orderData) {
    const scheduledDate = new Date(booking.startTime);
    const rhythm = orderData.package;
    const intervalDays = calService.RHYTHM_INTERVALS[rhythm] || 14;

    const nextVisitDue = new Date(scheduledDate);
    nextVisitDue.setDate(nextVisitDue.getDate() + intervalDays);

    const tp = tallinnParts(scheduledDate);
    const updateData = {
      lastVisitAt: admin.firestore.Timestamp.fromDate(scheduledDate),
      nextVisitDue: admin.firestore.Timestamp.fromDate(nextVisitDue),
      totalVisits: admin.firestore.FieldValue.increment(1),
      preferredDay: tp.weekday,
      preferredTime: `${tp.hour.toString().padStart(2, '0')}:${tp.minute.toString().padStart(2, '0')}`,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    };

    await db.collection('orders').doc(orderId).update(updateData);
    console.log('Order updated with visit tracking:', orderId);
  }
}

/**
 * Handle cancelled booking from Cal.com
 */
async function handleCalBookingCancelled(booking) {
  const bookingUid = booking.uid;

  if (!bookingUid) return;

  // Find and update the booking in Firestore
  const bookingsSnapshot = await db.collection('bookings')
    .where('calBookingUid', '==', bookingUid)
    .limit(1)
    .get();

  if (!bookingsSnapshot.empty) {
    const existingBooking = bookingsSnapshot.docs[0].data();
    // Skip if already processed (cancelled by admin, or rescheduled)
    if (existingBooking.status !== 'scheduled') {
      console.log('Booking already processed (status:', existingBooking.status, '), skipping:', bookingUid);
      return;
    }
    await bookingsSnapshot.docs[0].ref.update({
      status: 'cancelled',
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    console.log('Booking cancelled in Firestore:', bookingUid);
  }
}

/**
 * Handle rescheduled booking from Cal.com
 */
async function handleCalBookingRescheduled(booking) {
  const bookingUid = booking.uid;

  if (!bookingUid) return;

  // Find and update the booking in Firestore
  const bookingsSnapshot = await db.collection('bookings')
    .where('calBookingUid', '==', bookingUid)
    .limit(1)
    .get();

  if (!bookingsSnapshot.empty) {
    const bookingDoc = bookingsSnapshot.docs[0];

    await bookingDoc.ref.update({
      scheduledAt: admin.firestore.Timestamp.fromDate(new Date(booking.startTime)),
      endTime: admin.firestore.Timestamp.fromDate(new Date(booking.endTime)),
      status: 'scheduled',
      reminderSent: false, // Reset reminder for new time
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });

    // Update order preferences with new time
    const bookingData = bookingDoc.data();
    if (bookingData.orderId) {
      const scheduledDate = new Date(booking.startTime);
      const orderDoc = await db.collection('orders').doc(bookingData.orderId).get();
      if (orderDoc.exists) {
        const orderData = orderDoc.data();
        const rhythm = orderData.package;
        const intervalDays = calService.RHYTHM_INTERVALS[rhythm] || 14;
        const nextVisitDue = new Date(scheduledDate);
        nextVisitDue.setDate(nextVisitDue.getDate() + intervalDays);

        const tpR = tallinnParts(scheduledDate);
        await db.collection('orders').doc(bookingData.orderId).update({
          lastVisitAt: admin.firestore.Timestamp.fromDate(scheduledDate),
          nextVisitDue: admin.firestore.Timestamp.fromDate(nextVisitDue),
          preferredDay: tpR.weekday,
          preferredTime: `${tpR.hour.toString().padStart(2, '0')}:${tpR.minute.toString().padStart(2, '0')}`,
          updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        });
      }
    }

    console.log('Booking rescheduled in Firestore:', bookingUid);
  }
}

// ============================================================
// REMINDER FUNCTION (runs daily at 08:00 EET)
// ============================================================

/**
 * Send reminder emails 24-48h before scheduled visits
 * Runs daily at 08:00 Europe/Tallinn time
 */
exports.sendVisitReminders = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .pubsub.schedule('0 8 * * *')
  .timeZone('Europe/Tallinn')
  .onRun(async (context) => {
    console.log('Reminder function started');

    try {
      const now = new Date();
      const tomorrow = new Date(now);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dayAfter = new Date(now);
      dayAfter.setDate(dayAfter.getDate() + 2);

      // Find bookings in the next 24-48h that haven't been reminded
      const bookingsSnapshot = await db.collection('bookings')
        .where('status', '==', 'scheduled')
        .where('reminderSent', '==', false)
        .where('scheduledAt', '>=', admin.firestore.Timestamp.fromDate(tomorrow))
        .where('scheduledAt', '<=', admin.firestore.Timestamp.fromDate(dayAfter))
        .get();

      if (bookingsSnapshot.empty) {
        console.log('No reminders to send');
        return null;
      }

      console.log(`Sending ${bookingsSnapshot.size} reminders`);

      for (const bookingDoc of bookingsSnapshot.docs) {
        const booking = bookingDoc.data();

        try {
          // Every reminder goes to the home's contacts through the provider platform (letter + push).
          // A visit with no home has nobody to remind: it is marked so the cron does not pick it again.
          const orderDoc = booking.orderId ? await db.collection('orders').doc(booking.orderId).get() : null;
          if (orderDoc && orderDoc.exists) {
            await haldus.sendVisitNotification('reminder', { order: orderDoc.data(), booking });
          } else {
            console.warn('Reminder skipped, visit has no home:', bookingDoc.id);
          }

          await bookingDoc.ref.update({
            reminderSent: true,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          });

          console.log('Reminder handled for booking:', bookingDoc.id);
        } catch (error) {
          console.error('Failed to send reminder:', error);
        }
      }

      console.log('Reminder function completed');
      return null;
    } catch (error) {
      console.error('Reminder function error:', error);
      return null;
    }
  });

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

// ============================================================
// WAITLIST — Capture interest from non-Tallinn areas
// ============================================================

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
      const fmtLocalICS = (d) => {
        const p = tallinnParts(d);
        return `${String(p.year).padStart(4, '0')}${String(p.month + 1).padStart(2, '0')}${String(p.day).padStart(2, '0')}T${String(p.hour).padStart(2, '0')}${String(p.minute).padStart(2, '0')}00`;
      };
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

/**
 * Estate inquiry — bespoke 5+ room / house requests
 * Body: { name, email, phone?, additionalInfo?, selectedRhythm, lang }
 */
exports.estateInquiry = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'estateInquiry', 5, 60000)) return;
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
      }

      const eiv = validate(estateInquirySchema, req.body);
      if (!eiv.ok) {
        return res.status(400).json({ error: eiv.error });
      }
      const { name, email, phone, additionalInfo, selectedRhythm, lang } = eiv.data;

      try {
        await db.collection('estate_inquiries').add({
          name,
          email,
          phone: phone || null,
          additionalInfo: additionalInfo || null,
          selectedRhythm: selectedRhythm || null,
          lang: lang || 'et',
          status: 'new',
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        await sendEmail({
          to: NOTIFICATION_EMAIL,
          subject: `SUKODA | Rätseplahendus — ${name}`,
          html: `
            <div style="font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; max-width: 500px; padding: 20px;">
              <h2 style="color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; border-bottom: 1px solid #D1C9BF; padding-bottom: 10px;">Uus rätseplahenduse päring</h2>
              <table style="width: 100%; margin: 16px 0;">
                <tr><td style="padding: 6px 0; color: #5F5A54;">Nimi:</td><td style="padding: 6px 0;"><strong>${escapeHtml(name)}</strong></td></tr>
                <tr><td style="padding: 6px 0; color: #5F5A54;">E-post:</td><td style="padding: 6px 0;"><strong>${escapeHtml(email)}</strong></td></tr>
                ${phone ? `<tr><td style="padding: 6px 0; color: #5F5A54;">Telefon:</td><td style="padding: 6px 0;">${escapeHtml(phone)}</td></tr>` : ''}
                ${selectedRhythm ? `<tr><td style="padding: 6px 0; color: #5F5A54;">Rütm:</td><td style="padding: 6px 0;">${escapeHtml(selectedRhythm)}</td></tr>` : ''}
                ${additionalInfo ? `<tr><td style="padding: 6px 0; color: #5F5A54;">Lisainfo:</td><td style="padding: 6px 0;">${escapeHtml(additionalInfo)}</td></tr>` : ''}
              </table>
              <p style="color: #5F5A54; font-size: 13px; font-style: italic;">Palun vasta 24 tunni jooksul.</p>
            </div>
          `,
        });

        await sendEmail({
          to: email,
          subject: lang === 'en' ? 'SUKODA | Your inquiry has been received' : 'SUKODA | Sinu päring on vastu võetud',
          html: `
            <div style="font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; max-width: 500px; padding: 20px;">
              <h2 style="color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; border-bottom: 1px solid #D1C9BF; padding-bottom: 10px;">
                ${lang === 'en' ? 'Thank you for your inquiry' : 'Täname päringu eest'}
              </h2>
              <p style="color: #5F5A54; line-height: 1.6;">
                ${lang === 'en'
                  ? `Dear ${escapeHtml(name)}, we have received your bespoke home care inquiry. A member of our team will be in touch within 24 hours to discuss your needs.`
                  : `${escapeHtml(name)}, oleme sinu rätseplahenduse päringu kätte saanud. Võtame sinuga ühendust 24 tunni jooksul, et arutada sinu soove.`
                }
              </p>
              <p style="color: #5F5A54; font-size: 13px; margin-top: 20px;">SUKODA — tere@sukoda.ee</p>
            </div>
          `,
        });

        console.log('Estate inquiry saved:', email);
        res.status(200).json({ success: true });

      } catch (error) {
        console.error('Estate inquiry error:', error);
        res.status(500).json({ error: error.message });
      }
    });
  });

// ============================================================

/**
 * Save waitlist entry for expansion planning
 * Body: { email, name, city, address, lang }
 */
exports.waitlist = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'waitlist', 5, 60000)) return;
      if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
      }

      const wv = validate(waitlistSchema, req.body);
      if (!wv.ok) {
        return res.status(400).json({ error: wv.error });
      }

      try {
        const { email, name, city, address, lang } = wv.data;

        if (!city) {
          return res.status(400).json({ error: 'Missing city' });
        }

        // Save to Firestore
        await db.collection('waitlist').add({
          email,
          name: name || null,
          city: city.trim(),
          address: address || null,
          lang: lang || 'et',
          source: 'website',
          createdAt: admin.firestore.FieldValue.serverTimestamp(),
        });

        // Notify admin
        await sendEmail({
          to: NOTIFICATION_EMAIL,
          subject: `SUKODA | Ootejärjekord: ${city}`,
          html: `
            <div style="font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; max-width: 500px; padding: 20px;">
              <h2 style="color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; border-bottom: 1px solid #D1C9BF; padding-bottom: 10px;">Uus huviline väljastpoolt Tallinna</h2>
              <table style="width: 100%; margin: 16px 0;">
                <tr><td style="padding: 6px 0; color: #5F5A54;">Nimi:</td><td style="padding: 6px 0;"><strong>${escapeHtml(name || '-')}</strong></td></tr>
                <tr><td style="padding: 6px 0; color: #5F5A54;">E-post:</td><td style="padding: 6px 0;"><strong>${escapeHtml(email)}</strong></td></tr>
                <tr><td style="padding: 6px 0; color: #5F5A54;">Linn:</td><td style="padding: 6px 0;"><strong style="color: #5F5A54;">${escapeHtml(city)}</strong></td></tr>
                ${address ? `<tr><td style="padding: 6px 0; color: #5F5A54;">Aadress:</td><td style="padding: 6px 0;">${escapeHtml(address)}</td></tr>` : ''}
              </table>
              <p style="color: #5F5A54; font-size: 13px; margin-top: 20px;">
                <a href="https://console.firebase.google.com/project/sukoda-77b52/firestore/data/~2Fwaitlist" style="color: #141312;">Vaata kõiki ootejärjekorras →</a>
              </p>
            </div>
          `,
        });

        console.log('Waitlist entry saved:', city, email);
        res.status(200).json({ success: true });

      } catch (error) {
        console.error('Waitlist error:', error);
        res.status(500).json({ error: error.message });
      }
    });
  });

// ============================================================
// PUBLIC BOOKING
// ============================================================

/**
 * Get available time slots for public booking
 * GET /api/slots?size=medium&month=2026-02
 */
exports.getPublicSlots = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      const size = req.query.size || 'medium';
      const month = req.query.month; // e.g. '2026-02'

      const slug = calService.EVENT_TYPE_SLUGS[size];
      if (!slug) {
        return res.status(400).json({ error: 'Invalid size' });
      }

      try {
        // Calculate date range: current month or specified month, up to 4 weeks ahead
        let startDate, endDate;
        const launchStartDate = LAUNCH_DATE || null;

        if (month) {
          startDate = `${month}-01`;
          // If launch date is later than month start, use launch date
          if (launchStartDate && launchStartDate > startDate) {
            startDate = launchStartDate;
          }
          // End of month + some buffer
          const d = new Date(`${month}-01`);
          d.setMonth(d.getMonth() + 1);
          d.setDate(d.getDate() + 7); // 1 week into next month
          endDate = d.toISOString().split('T')[0];
        } else {
          const now = new Date();
          startDate = now.toISOString().split('T')[0];
          // If launch date is later, use it
          if (launchStartDate && launchStartDate > startDate) {
            startDate = launchStartDate;
          }
          const end = new Date(now);
          end.setDate(end.getDate() + 28);
          endDate = end.toISOString().split('T')[0];
        }

        const allSlots = await calService.getAvailableSlots(slug, startDate, endDate);

        // Minimum lead time: only show slots at least MIN_BOOKING_LEAD_HOURS ahead
        const minBookingTime = new Date(Date.now() + MIN_BOOKING_LEAD_HOURS * 60 * 60 * 1000);

        // Launch date: don't show slots before the launch date
        const launchMinTime = LAUNCH_DATE ? new Date(LAUNCH_DATE + 'T00:00:00+02:00') : null;
        const effectiveMinTime = launchMinTime && launchMinTime > minBookingTime ? launchMinTime : minBookingTime;

        // Group slots by date and extract just the time
        const grouped = {};
        for (const slot of allSlots) {
          const dt = new Date(slot.time);
          // Filter out slots that are too soon or before launch date
          if (dt < effectiveMinTime) continue;

          const date = slot.date || slot.time.split('T')[0];
          if (!grouped[date]) grouped[date] = [];
          // Convert to HH:MM in Tallinn timezone
          const timeStr = dt.toLocaleTimeString('et-EE', { 
            timeZone: 'Europe/Tallinn', 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: false,
          });
          grouped[date].push(timeStr);
        }

        // Sort times within each date
        for (const date of Object.keys(grouped)) {
          grouped[date].sort();
        }

        res.status(200).json({ slots: grouped });

      } catch (error) {
        console.error('Get slots error:', error);
        res.status(500).json({ error: error.message });
      }
    });
  });


// ============================================================
// CLIENT PORTAL — Authentication & API
// ============================================================

/**
 * Authenticate client portal request via session token.
 * Returns { orderId, order } or null.
 */
async function authenticateClient(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;

  const token = authHeader.slice(7);
  if (!token || token.length < 32) return null;

  const crypto = require('crypto');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

  let ordersSnapshot = await db.collection('orders')
    .where('sessionTokenHash', '==', tokenHash)
    .where('type', '==', 'subscription')
    .limit(1)
    .get();

  if (ordersSnapshot.empty) {
    ordersSnapshot = await db.collection('orders')
      .where('sessionTokenHash', '==', tokenHash)
      .where('type', '==', 'gift')
      .limit(1)
      .get();
  }

  if (ordersSnapshot.empty) {
    // Household member session (contacts log in with their own e-mail; see portalSessions)
    const s = await resolvePortalSession(tokenHash);
    if (!s) return null;
    return { orderId: s.orderId, order: s.order, viewer: s.viewer };
  }

  const orderDoc = ordersSnapshot.docs[0];
  const order = orderDoc.data();

  const expiresAt = order.sessionTokenExpiresAt?.toDate?.();
  if (expiresAt && expiresAt < new Date()) return null;

  return { orderId: orderDoc.id, order, viewer: { email: order.customer?.email || null, name: order.customer?.name || '', primary: true, role: 'owner' } };
}

/**
 * Sessions for household contacts live in portalSessions/{tokenHash}: { orderId, email, name, expiresAt }.
 * The order's own sessionTokenHash stays the primary customer's session (welcome links, resend, etc.).
 * Returns { orderId, order, viewer } or null; refreshes expiry on use.
 */
async function resolvePortalSession(tokenHash) {
  const doc = await db.collection('portalSessions').doc(tokenHash).get();
  if (!doc.exists) return null;
  const s = doc.data();
  const exp = s.expiresAt?.toDate?.();
  if (exp && exp < new Date()) return null;
  const orderDoc = await db.collection('orders').doc(s.orderId).get();
  if (!orderDoc.exists) return null;
  const order = orderDoc.data();
  const stillMember = (order.contactEmails || []).includes(s.email) || order.customer?.email === s.email;
  if (!stillMember || !['paid', 'cancelling'].includes(order.status)) return null;
  const newExpiry = haldusCore.sessionExpiresAt(new Date());
  await doc.ref.update({ expiresAt: admin.firestore.Timestamp.fromDate(newExpiry), lastSeenAt: admin.firestore.FieldValue.serverTimestamp() });
  const role = haldusCore.viewerRole(order, s.email);
  return { orderId: orderDoc.id, order, viewer: { email: s.email, name: s.name || '', primary: false, role } };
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

        const crypto = require('crypto');
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');

        let ordersSnapshot = await db.collection('orders')
          .where('sessionTokenHash', '==', tokenHash)
          .where('type', '==', 'subscription')
          .limit(1)
          .get();

        if (ordersSnapshot.empty) {
          ordersSnapshot = await db.collection('orders')
            .where('sessionTokenHash', '==', tokenHash)
            .where('type', '==', 'gift')
            .limit(1)
            .get();
        }

        if (ordersSnapshot.empty) {
          const s = await resolvePortalSession(tokenHash);
          if (!s) return res.status(401).json({ error: 'Invalid or expired token' });
          return res.status(200).json({ token, orderId: s.orderId, name: s.viewer.name || s.order.customer?.name || '', viewer: s.viewer });
        }

        const orderDoc = ordersSnapshot.docs[0];
        const order = orderDoc.data();

        const expiresAt = order.sessionTokenExpiresAt?.toDate?.();
        if (expiresAt && expiresAt < new Date()) {
          return res.status(401).json({ error: 'Token expired' });
        }

        // Refresh token expiry on use (90 days from this visit)
        const newExpiry = haldusCore.sessionExpiresAt(new Date());
        await orderDoc.ref.update({
          sessionTokenExpiresAt: admin.firestore.Timestamp.fromDate(newExpiry),
        });

        res.status(200).json({
          token,
          orderId: orderDoc.id,
          name: order.customer?.name || '',
          viewer: { email: order.customer?.email || null, name: order.customer?.name || '', primary: true, role: 'owner' },
        });
      } catch (error) {
        console.error('Token validation error:', error);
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
        orderId: orderDoc.id, email: normalizedEmail, name: contact?.name || '',
        expiresAt: admin.firestore.Timestamp.fromDate(tokenExpiry), createdAt: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      await orderDoc.ref.update({
        sessionTokenHash: tokenHash,
        sessionTokenExpiresAt: admin.firestore.Timestamp.fromDate(tokenExpiry),
      });
    }

    const portalUrl = `https://sukoda.ee/minu?token=${rawToken}`;
    await sendEmail({
      to: normalizedEmail,
      subject: lang === 'et' ? 'SUKODA | Sinu sisenemislink' : 'SUKODA | Your sign-in link',
      html: `
        <!DOCTYPE html>
        <html>
        ${emailUi.HEAD}
        <body style="margin: 0; padding: 0; background: #FAF8F5; font-family: Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;">
          <div style="max-width: 560px; margin: 0 auto; background: #FAF8F5;">
            ${emailHeader()}
            <div style="padding: 44px 40px; ">
              <h2 style="color: #141312; font-family: 'Cormorant Garamond', Georgia, 'Times New Roman', serif; font-weight: 400; font-size: 32px; margin: 0 0 20px 0;">
                ${lang === 'et' ? 'Sinu sisenemislink' : 'Your sign-in link'}
              </h2>
              <p style="color: #5F5A54; line-height: 1.7; margin: 0 0 32px 0; font-size: 15px;">
                ${lang === 'et' ? 'Vajuta nuppu ja ava oma kodu rakendus.' : 'Press the button to open your home app.'}
              </p>
              <a href="${portalUrl}" style="display:inline-block;background:#141312;color:#FAF8F5;padding:16px 32px;border-radius:16px;text-decoration:none;font-family:Inter, -apple-system, 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;font-size:16px;font-weight:600;line-height:1.2;">
                ${lang === 'et' ? 'Ava rakendus' : 'Open the app'}
              </a>
              <p style="color: #5F5A54; font-size: 12px; margin: 24px 0 0 0;">
                ${lang === 'et' ? 'Link kehtib 30 päeva.' : 'This link is valid for 30 days.'}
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
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- GET /api/me ---
exports.getClientProfile = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 60, 60000)) return;
      if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;

        // Refresh token expiry on use (same as validatePortalToken); member sessions refresh in resolvePortalSession
        if (auth.viewer?.primary !== false) {
          const newExpiry = haldusCore.sessionExpiresAt(new Date());
          await db.collection('orders').doc(orderId).update({
            sessionTokenExpiresAt: admin.firestore.Timestamp.fromDate(newExpiry),
          });
        }

        const bookingsSnapshot = await db.collection('bookings')
          .where('orderId', '==', orderId)
          .orderBy('scheduledAt', 'desc')
          .limit(20)
          .get();

        const lang = haldusCore.langOf(order);
        const bookings = bookingsSnapshot.docs.map(doc => {
          const b = doc.data();
          const svc = b.serviceId ? haldusCore.getService(b.serviceId) : null;
          return {
            id: doc.id,
            status: b.status,
            scheduledAt: b.scheduledAt?.toDate?.()?.toISOString(),
            endTime: b.endTime?.toDate?.()?.toISOString(),
            kind: b.kind || (b.serviceId ? 'extra' : 'regular'),
            serviceId: b.serviceId || null,
            serviceName: svc ? (svc.name[lang] || svc.name.et) : null,
            price: b.price || null,
            customerNote: b.customerNote || '',
            completedNote: b.completedNote || '',
            providerName: b.providerName || order.providerName || null,
            hasCal: Boolean(b.calBookingUid),
            canReschedule: Boolean(b.calBookingUid) || b.source === 'schedule' || b.source === 'provider',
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
            provider: provider ? { name: provider.name, businessName: provider.businessName || '', phone: provider.phone || '', email: provider.email } : null,
            pausedAt: order.pausedAt?.toDate?.()?.toISOString() || null,
            pauseExpiresAt: order.pauseExpiresAt?.toDate?.()?.toISOString() || null,
            pauseReason: order.pauseReason || null,
            paidAt: order.paidAt?.toDate?.()?.toISOString() || null,
            referralCode: order.referralCode || null,
            // Developer after-sales white label (name + project); UI only
            brand: order.brand && order.brand.name ? { name: String(order.brand.name), project: String(order.brand.project || ''), tagline: String(order.brand.tagline || ''), warrantyUntil: String(order.brand.warrantyUntil || '') } : null,
          },
          bookings,
        });
      } catch (error) {
        console.error('Get client profile error:', error);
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
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/me/pause ---
exports.pauseSubscription = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 10, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;

        if (order.status !== 'paid' || order.subscriptionStatus !== 'active') {
          return res.status(400).json({ error: 'Subscription is not active' });
        }

        if (order.pausedAt) {
          return res.status(400).json({ error: 'Subscription is already paused' });
        }

        const reason = String(req.body.reason || '').slice(0, 300);
        const now = new Date();
        const pauseExpiry = new Date(now);
        pauseExpiry.setDate(pauseExpiry.getDate() + 30);

        await db.collection('orders').doc(orderId).update({
          pausedAt: admin.firestore.Timestamp.fromDate(now),
          pauseExpiresAt: admin.firestore.Timestamp.fromDate(pauseExpiry),
          pauseReason: reason || null,
        });

        if (order.stripeSubscriptionId) {
          try {
            await getStripe().subscriptions.update(order.stripeSubscriptionId, {
              pause_collection: {
                behavior: 'mark_uncollectible',
                resumes_at: Math.floor(pauseExpiry.getTime() / 1000),
              },
            });
          } catch (stripeErr) {
            console.error('Stripe pause failed (non-fatal):', stripeErr);
          }
        }

        // Cancel upcoming bookings (Cal.com visits are 'scheduled', manual ones may be 'confirmed')
        const upcomingBookings = await db.collection('bookings')
          .where('orderId', '==', orderId)
          .where('status', 'in', ['scheduled', 'confirmed'])
          .where('scheduledAt', '>', admin.firestore.Timestamp.fromDate(now))
          .get();

        for (const bookingDoc of upcomingBookings.docs) {
          const booking = bookingDoc.data();
          if (booking.calBookingUid) {
            try {
              await calService.cancelBooking(booking.calBookingUid, 'Subscription paused by client');
            } catch (calErr) {
              console.error('Cal.com cancel failed during pause:', calErr);
            }
          }
          await bookingDoc.ref.update({
            status: 'cancelled',
            cancelReason: 'Tellimus pausil',
            cancelledAt: admin.firestore.FieldValue.serverTimestamp(),
          });
        }

        await sendEmail({
          to: NOTIFICATION_EMAIL,
          subject: `SUKODA | Tellimus pausil: ${order.customer?.name || orderId}`,
          html: `<p>${order.customer?.name} (${order.customer?.email}) pani oma tellimuse pausile.</p><p>Põhjus: ${reason || 'Pole märgitud'}</p><p>Paus lõpeb: ${pauseExpiry.toLocaleDateString('et-EE')}</p>`,
        });

        res.status(200).json({
          success: true,
          pauseExpiresAt: pauseExpiry.toISOString(),
        });
      } catch (error) {
        console.error('Pause subscription error:', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/me/resume ---
exports.resumeSubscription = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 10, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;

        if (!order.pausedAt) {
          return res.status(400).json({ error: 'Subscription is not paused' });
        }

        await db.collection('orders').doc(orderId).update({
          pausedAt: admin.firestore.FieldValue.delete(),
          pauseExpiresAt: admin.firestore.FieldValue.delete(),
          pauseReason: admin.firestore.FieldValue.delete(),
        });

        if (order.stripeSubscriptionId) {
          try {
            await getStripe().subscriptions.update(order.stripeSubscriptionId, {
              pause_collection: '',
            });
          } catch (stripeErr) {
            console.error('Stripe resume failed (non-fatal):', stripeErr);
          }
        }

        await sendEmail({
          to: NOTIFICATION_EMAIL,
          subject: `SUKODA | Tellimus jätkub: ${order.customer?.name || orderId}`,
          html: `<p>${order.customer?.name} (${order.customer?.email}) jätkab oma tellimust.</p>`,
        });

        res.status(200).json({ success: true });
      } catch (error) {
        console.error('Resume subscription error:', error);
        res.status(500).json({ error: 'Server error' });
      }
    });
  });

// --- POST /api/me/reschedule ---
exports.clientReschedule = functions
  .runWith({ secrets: SECRETS }).region('europe-west1')
  .https.onRequest((req, res) => {
    cors(req, res, async () => {
      if (!checkRateLimit(req, res, 'portal', 10, 60000)) return;
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      try {
        const auth = await authenticateClient(req);
        if (!auth) return res.status(401).json({ error: 'Unauthorized' });

        const { orderId, order } = auth;
        const { bookingId, newStartTime, newDate, newTime: newLocalTime } = req.body;
        const bookingStartTime = (newDate && newLocalTime) ? tallinnLocalDateTimeToISOString(newDate, newLocalTime) : newStartTime;

        if (!bookingId || !bookingStartTime) {
          return res.status(400).json({ error: 'Missing bookingId or newStartTime' });
        }

        const bookingRef = db.collection('bookings').doc(bookingId);
        const bookingDoc = await bookingRef.get();

        if (!bookingDoc.exists || bookingDoc.data().orderId !== orderId) {
          return res.status(404).json({ error: 'Booking not found' });
        }

        const booking = bookingDoc.data();

        const newTime = new Date(bookingStartTime);
        const minTime = new Date();
        minTime.setHours(minTime.getHours() + MIN_BOOKING_LEAD_HOURS);
        if (newTime < minTime) {
          return res.status(400).json({
            error: `Uut aega saab valida vähemalt ${MIN_BOOKING_LEAD_HOURS}h ette`,
          });
        }

        if (booking.calBookingUid) {
          try {
            await calService.cancelBooking(booking.calBookingUid, 'Rescheduled by client');
          } catch (calErr) {
            console.error('Cal.com cancel failed during reschedule:', calErr);
          }
        }

        const eventTypeSlug = booking.eventTypeSlug || calService.EVENT_TYPE_SLUGS[booking.size] || 'koristus-90';
        let newCalBooking = null;

        // Only create Cal.com booking if original had one (real Cal.com bookings). Demo/manual bookings skip Cal.com.
        if (booking.calBookingUid) {
          try {
            newCalBooking = await calService.createBooking(
              eventTypeSlug,
              bookingStartTime,
              {
                name: booking.customerName || order.customer?.name,
                email: booking.customerEmail || order.customer?.email,
              },
              { orderId, bookingId: bookingDoc.id }
            );
          } catch (calErr) {
            console.error('Cal.com booking creation failed:', calErr);
            return res.status(500).json({ error: 'Failed to create new booking' });
          }
        }

        const oldScheduledAt = booking.scheduledAt;
        const oldStartDate = oldScheduledAt?.toDate?.() || null;
        const oldEndDate = booking.endTime?.toDate?.() || null;
        const durationMs = oldStartDate && oldEndDate ? (oldEndDate - oldStartDate) : 2 * 60 * 60 * 1000;
        const newEnd = new Date(newTime.getTime() + durationMs);
        await bookingRef.update({
          scheduledAt: admin.firestore.Timestamp.fromDate(newTime),
          endTime: admin.firestore.Timestamp.fromDate(newEnd),
          calBookingUid: newCalBooking?.uid ?? null,
          calBookingId: newCalBooking?.id ?? null,
          rescheduledAt: admin.firestore.FieldValue.serverTimestamp(),
          rescheduledBy: 'client',
          previousScheduledAt: oldScheduledAt,
          ...(newTime.getTime() - Date.now() > 48 * 60 * 60 * 1000 ? { reminderSent: false } : {}),
        });

        // Household contacts + assigned provider learn about the change
        try {
          const hasContacts = Array.isArray(order.contacts) && order.contacts.some((c) => c && c.notify !== false && c.email);
          if (hasContacts || booking.providerId || order.providerId) {
            await haldus.sendVisitNotification('rescheduled', {
              order,
              booking: { ...booking, scheduledAt: newTime, endTime: newEnd },
              oldStart: oldStartDate,
            });
          }
          const provider = await haldus.loadProvider(booking.providerId || order.providerId);
          if (provider?.email) {
            await sendEmail({
              to: provider.notifyEmail || provider.email,
              subject: `SUKODA | Klient muutis aega: ${order.customer?.name || ''}`,
              html: `<p>${escapeHtml(order.customer?.name || 'Klient')} muutis oma visiidi aega.</p><p>Eelmine: ${oldStartDate ? escapeHtml(formatDate(oldStartDate, 'et') + ', ' + formatTime(oldStartDate)) : '-'}<br>Uus: ${escapeHtml(formatDate(newTime, 'et') + ', ' + formatTime(newTime))}</p><p><a href="https://sukoda.ee/haldus">Ava haldus</a></p>`,
            });
          }
        } catch (notifyErr) {
          console.error('Reschedule notifications failed (non-fatal):', notifyErr);
        }

        res.status(200).json({
          success: true,
          newTime: newTime.toISOString(),
        });
      } catch (error) {
        console.error('Client reschedule error:', error);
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

        const { orderId } = auth;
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

        res.status(200).json({ success: true });
      } catch (error) {
        console.error('Logout all devices error:', error);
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
  tallinnParts,
  escapeHtml,
  calService,
  NOTIFICATION_EMAIL,
});

exports.haldusApi = haldus.functions.haldusApi;
exports.portalExtrasApi = haldus.functions.portalExtrasApi;
exports.adminProvidersApi = haldus.functions.adminProvidersApi;
exports.lunastaApi = haldus.functions.lunastaApi;
exports.generateScheduledVisits = haldus.functions.generateScheduledVisits;
exports.sendFlowerOrders = haldus.functions.sendFlowerOrders;
exports.sendMaintenanceReminders = haldus.functions.sendMaintenanceReminders;

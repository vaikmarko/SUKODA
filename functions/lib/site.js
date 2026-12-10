/**
 * The site's address and the domain mail is sent from, in one place. Moving to sukoda.app is these two lines, once
 * Resend has verified sukoda.app (plan 2026-12-10-hispaania-keel.md). sukoda.ee keeps working after the move: links
 * in mail already sent and texts that name sukoda.ee still open the site.
 * Pure, so email-ui.js and the tests can read it without Firebase.
 */
const SITE_URL = 'https://sukoda.ee';
const MAIL_DOMAIN = 'sukoda.ee';

// tere@ is the sender and the address people write to; ei-vasta@ is the reply-to of letters nobody should answer
const MAIL_FROM_ADDRESS = `tere@${MAIL_DOMAIN}`;
const NO_REPLY_ADDRESS = `ei-vasta@${MAIL_DOMAIN}`;

module.exports = { SITE_URL, MAIL_DOMAIN, MAIL_FROM_ADDRESS, NO_REPLY_ADDRESS };

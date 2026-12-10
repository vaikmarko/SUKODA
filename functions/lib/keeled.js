/**
 * The one list of languages SUKODA speaks: the server (haldus-core LANGS, langOf, pick), every page
 * (assets/js/main.js sets window.SUKODA_LANGS and window.SUKODA_FIRST_LANG) and the date shapes (kuupaev.mjs).
 * CommonJS for the functions and the tests; vite.config.js turns it into a module for the browser, like qr.js.
 *
 * A new language is one row here and one dictionary per surface, each written natively (portal-html.mdc):
 *   - the desk: assets/js/haldus-<code>.js shaped like haldus-ru.js, loaded in haldus.html next to it;
 *   - the resident app: the <code> key in assets/js/minu/*.js and public/assets/js/minu/kodu.js;
 *   - the web pages: the <code> key in the T of index.html, koduomanikule.html, lunasta.html and 404.html;
 *   - the e-mails and pushes to residents and providers: T.<code> in functions/haldus.js;
 *   - the catalogues in functions/lib/haldus-core.js;
 *   - the copy in public/app.js and the buttons of public/app.html and public/too.html (they skip Vite).
 *   - the notification card in public/push.js;
 *   - Stripe Checkout opens in the code itself (haldus.js), so the code must be a Checkout locale;
 *   - the store app: the <code> key in mobile/assets/texts.json and a row in mobile/lib/languages.dart.
 * functions/test/keeled.test.js names whatever is still missing.
 */

const LANGUAGES = [
  { code: 'et', name: 'Eesti', locale: 'et-EE' },
  { code: 'en', name: 'English', locale: 'en-GB' },
  { code: 'ru', name: 'Русский', locale: 'ru-RU' },
  { code: 'es', name: 'Español', locale: 'es-ES' },
];

const CODES = LANGUAGES.map((l) => l.code);

/** Intl locale of a code; anything outside the list is Estonian, as langOf is. */
function localeOf(code) {
  return (LANGUAGES.find((l) => l.code === code) || LANGUAGES[0]).locale;
}

/**
 * The first language a visitor sees: the one chosen before, then the link's ?lang, then Estonian in the Tallinn
 * zone (so a visitor in Estonia sees the page as before, whatever the browser says: plan lõik 4, küsimus 3), then
 * the first browser language in the list, then English.
 * `browser` is navigator.languages (or one tag); `timeZone` is the browser's own.
 */
function firstLanguage({ stored, url, browser, timeZone } = {}) {
  if (CODES.includes(stored)) return stored;
  if (CODES.includes(url)) return url;
  if (timeZone === 'Europe/Tallinn') return 'et';
  for (const tag of [].concat(browser || [])) {
    const code = String(tag || '').toLowerCase().split('-')[0];
    if (CODES.includes(code)) return code;
  }
  return 'en';
}

/** firstLanguage with what this browser holds (`win` is window): the pages call it, the tests pass a stand-in. */
function browserLanguage(win) {
  let stored = null;
  try { stored = win.localStorage.getItem('sukoda_lang'); } catch (e) { /* private mode */ }
  let timeZone = '';
  try { timeZone = win.Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { /* no zone */ }
  const nav = win.navigator || {};
  return firstLanguage({
    stored,
    url: new URLSearchParams((win.location && win.location.search) || '').get('lang'),
    browser: nav.languages && nav.languages.length ? nav.languages : nav.language,
    timeZone,
  });
}

module.exports = { LANGUAGES, CODES, localeOf, firstLanguage, browserLanguage };

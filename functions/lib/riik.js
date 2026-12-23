/**
 * What a country changes on the screen: the country of a time zone, its currency, its clock, its week and its words.
 * Its own small file so the server, both pages and the tests read the same rules (vite.config.js CJS_FOR_BROWSER);
 * haldus-core.js passes it on and mobile/lib/riik.dart mirrors it. Plan: docs/plaanid/2026-12-23-usa-valmis.md.
 *
 * Everything not named here is as in Estonia: euros, the 24-hour clock, the week from Monday, the texts as written.
 */

// The plan's markets (docs/plaanid/2026-12-09-kasv-masinatega.md). A zone outside them names no country.
// Browsers name Kyiv, Louisville and Indianapolis either way, depending on their time zone data.
const ZONE_COUNTRY = {
  'Europe/Tallinn': 'EE', 'Europe/Riga': 'LV', 'Europe/Helsinki': 'FI',
  'Europe/Madrid': 'ES', 'Atlantic/Canary': 'ES', 'Africa/Ceuta': 'ES',
  'Europe/Lisbon': 'PT', 'Atlantic/Madeira': 'PT', 'Atlantic/Azores': 'PT',
  'America/Sao_Paulo': 'BR', 'America/Bahia': 'BR', 'America/Fortaleza': 'BR', 'America/Recife': 'BR', 'America/Belem': 'BR',
  'America/Maceio': 'BR', 'America/Manaus': 'BR', 'America/Cuiaba': 'BR', 'America/Campo_Grande': 'BR', 'America/Porto_Velho': 'BR',
  'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US', 'America/Phoenix': 'US', 'America/Los_Angeles': 'US',
  'America/Anchorage': 'US', 'Pacific/Honolulu': 'US', 'America/Detroit': 'US', 'America/Boise': 'US', 'America/Puerto_Rico': 'US',
  'America/Juneau': 'US', 'America/Sitka': 'US', 'America/Metlakatla': 'US', 'America/Yakutat': 'US', 'America/Nome': 'US', 'America/Adak': 'US',
  'America/Menominee': 'US', 'America/Louisville': 'US', 'America/Kentucky/Louisville': 'US', 'America/Kentucky/Monticello': 'US',
  'America/Indianapolis': 'US', 'America/Indiana/Indianapolis': 'US', 'America/Indiana/Knox': 'US', 'America/Indiana/Marengo': 'US',
  'America/Indiana/Petersburg': 'US', 'America/Indiana/Tell_City': 'US', 'America/Indiana/Vevay': 'US', 'America/Indiana/Vincennes': 'US',
  'America/Indiana/Winamac': 'US', 'America/North_Dakota/Beulah': 'US', 'America/North_Dakota/Center': 'US', 'America/North_Dakota/New_Salem': 'US',
  'Europe/Warsaw': 'PL', 'Europe/Berlin': 'DE', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/London': 'GB', 'Europe/Belfast': 'GB',
};
function countryOfZone(zone) {
  return ZONE_COUNTRY[zone] || '';
}

/** The currency a housekeeper in `country` charges in. SUKODA's own prices and card payments are always in euros */
function currencyOf(country) {
  if (country === 'US') return 'USD';
  return country === 'GB' ? 'GBP' : 'EUR';
}

/**
 * A sum as the desk writes it: „1 200 €“, „$1,200“, „£45.50“. `cents: true` always shows the cents („45,00 €“).
 * The euro shape is the one the desk has always had.
 */
function moneyText(value, currency, { cents = false } = {}) {
  const n = (Number(value) || 0) / 100;
  const digits = !cents && Number.isInteger(n) ? String(n) : n.toFixed(2);
  const sign = { USD: '$', GBP: '£' }[currency];
  const grouped = (text, by) => text.replace(/\B(?=(\d{3})+(?!\d))/g, by);
  if (!sign) return `${grouped(digits.replace('.', ','), '\u00A0')} €`;
  const [whole, rest] = digits.split('.');
  return sign + grouped(whole, ',') + (rest ? `.${rest}` : '');
}

/**
 * A typed price in dollars or pounds as cents, or null when it is not one plain sum („from $45“, „45/h“, „$45-60“,
 * „45 €“) or is over 10 000. A comma before three digits groups thousands; a dot or a comma before one or two last
 * digits starts the cents. A euro price keeps its own reader (parseEuroCents).
 */
function foreignCents(text, currency) {
  // „$45 USD“ and „USD 45“ too: the word and the sign, each once
  const [word, sign] = { USD: [/^usd|usd$/i, /^(?:us)?\$|\$$/i], GBP: [/^gbp|gbp$/i, /^£|£$/] }[currency] || [];
  if (!sign) return null;
  const bare = String(text || '').trim().replace(word, '').trim().replace(sign, '').trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:[.,]\d{1,2})?$/.test(bare)) return null;
  const n = Number(bare.replace(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.'));
  return n > 0 && n <= 10000 ? Math.round(n * 100) : null;
}

/** „14:30“ as the country reads it: „2:30 PM“ in the US, unchanged elsewhere. The stored and compared time stays „14:30“ */
function clockText(time, country) {
  const m = /^(\d{2}):(\d{2})$/.exec(String(time || ''));
  if (country !== 'US' || !m) return time;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]}\u00A0${h < 12 ? 'AM' : 'PM'}`;
}

/** An Intl locale as the country writes its days: English puts the month first in the US. Spanish is the same in Spain and there */
function countryLocale(locale, country) {
  return country === 'US' && locale === 'en-GB' ? 'en-US' : locale;
}

/** A day and its clock, both as the country writes them. A comma parts „December 11“ from „2:30 PM“ in the US, where the day ends in a number */
function dayAndClock(day, clock, country) {
  return `${day}${country === 'US' && /\d$/.test(day) ? ',' : ''} ${clock}`;
}

/** Seven weekdays given from Monday, in the order the country's calendar shows them: from Sunday in the US */
function weekOrder(days, country) {
  return country === 'US' ? [days[6], ...days.slice(0, 6)] : days;
}

/** How many empty cells stand before a month whose first day is `weekday` (0 Sunday … 6 Saturday, as Date has it) */
function cellsBefore(weekday, country) {
  return country === 'US' ? weekday : (weekday + 6) % 7;
}

module.exports = { ZONE_COUNTRY, countryOfZone, currencyOf, moneyText, foreignCents, clockText, countryLocale, dayAndClock, weekOrder, cellsBefore };

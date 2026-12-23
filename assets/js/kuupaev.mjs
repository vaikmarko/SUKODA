/**
 * The two date shapes of the app (portal-html.mdc "Dates"), in et, en and ru, in the page's time zone (`timeZone`,
 * the desk's or the home's; Tallinn when not given) and as its `country` writes a day and a clock („Fri, December 11,
 * 2:30 PM“ in the US).
 * Pure: no DOM and no page state, so functions/test/kuupaev.test.js runs it as it is.
 */
import { localeOf } from '../../functions/lib/keeled.js';
import { clockText, countryLocale, dayAndClock } from '../../functions/lib/riik.js';

const TZ = 'Europe/Tallinn';
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
// Noon UTC is the same calendar day in every zone from UTC−11 to UTC+11, so in Tallinn and every market of the plan
const asDate = (v) => (v instanceof Date ? v : new Date(isDay(v) ? `${v}T12:00:00Z` : v));
const dayKey = (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const clockOf = (d, tz) => new Intl.DateTimeFormat('et-EE', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);
// et, en and ru keep the shape written for them; a language added to the list later writes the day as Intl does (dayLabel)
const HAND_BUILT = ['et-EE', 'en-GB', 'ru-RU'];

const withClock = (day, clock, country) => (clock ? dayAndClock(day, clockText(clock, country), country) : day);

/**
 * A day as the language itself writes it, from Intl's own pattern: es-ES „vie, 11 de diciembre“, pt-BR „sex., 11 de
 * dezembro“; with `withYear` „vie, 8 de enero de 2027“. Plan 2026-12-09-rahvusvaheline-vundament.md, lõik 5.4.
 */
export function dayLabel(date, locale, timeZone = TZ, withYear = false) {
  return new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short', day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(date);
}

/**
 * Upcoming: „täna 10:00“, „homme 10:00“, then „R 11. detsember 14:00“; the year only when it is not this year.
 * The text is written as the language writes it inside a sentence; the caller capitalises it at the start of a line.
 * A YYYY-MM-DD day has no clock unless `time` gives one as HH:MM (a wish can carry a word like „hommik“ instead);
 * `time: false` leaves the clock out.
 */
export function formatUpcoming(dateLike, lang, { time, now = new Date(), timeZone = TZ, country = '' } = {}) {
  if (!dateLike) return '';
  const d = asDate(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  const locale = countryLocale(localeOf(lang), country);
  const key = dayKey(d, timeZone);
  const nowKey = dayKey(asDate(now), timeZone);
  const ahead = dayNumber(key) - dayNumber(nowKey);
  let day;
  if (ahead === 0 || ahead === 1) {
    day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(ahead, 'day');
  } else if (!HAND_BUILT.includes(locale)) {
    day = dayLabel(d, locale, timeZone, key.slice(0, 4) !== nowKey.slice(0, 4));
  } else {
    const parts = {};
    new Intl.DateTimeFormat(locale, { timeZone, weekday: 'short', day: 'numeric', month: 'long' }).formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
    const year = key.slice(0, 4) === nowKey.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`;
    day = `${parts.weekday} ${parts.day}${locale === localeOf('et') ? '.' : ''} ${parts.month}${year}`;
  }
  const clock = time === false ? '' : typeof time === 'string' ? (/^\d\d:\d\d$/.test(time) ? time : '')
    : isDay(dateLike) ? '' : clockOf(d, timeZone);
  return withClock(day, clock, country);
}

/**
 * Records (history, documents, the month statement): „14. märts 2026“.
 * A past moment in a list passes `year: 'auto'`, a message stamp also `clock: true`:
 * „2. detsember 14:32“, the year only when it is not this year.
 */
export function formatRecord(dateLike, lang, { year, clock, now = new Date(), timeZone = TZ, country = '' } = {}) {
  if (!dateLike) return '';
  const d = asDate(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  const withYear = year !== 'auto' || dayKey(d, timeZone).slice(0, 4) !== dayKey(asDate(now), timeZone).slice(0, 4);
  const day = new Intl.DateTimeFormat(countryLocale(localeOf(lang), country), { timeZone, day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(d);
  return withClock(day, clock && !isDay(dateLike) ? clockOf(d, timeZone) : '', country);
}

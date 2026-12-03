/**
 * The two date shapes of the app (portal-html.mdc "Dates"), in Tallinn time and in et, en and ru.
 * Pure: no DOM and no page state, so functions/test/kuupaev.test.js runs it as it is.
 */
const TZ = 'Europe/Tallinn';
const LOCALES = { et: 'et-EE', en: 'en-GB', ru: 'ru-RU' };
const localeOf = (lang) => LOCALES[lang] || LOCALES.et;
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
// Noon UTC is the same calendar day in Tallinn the whole year
const asDate = (v) => (v instanceof Date ? v : new Date(isDay(v) ? `${v}T12:00:00Z` : v));
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const dayNumber = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const clockOf = (d) => new Intl.DateTimeFormat('et-EE', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

/**
 * Upcoming: „täna 10:00“, „homme 10:00“, then „R 11. detsember 14:00“; the year only when it is not this year.
 * The text is written as the language writes it inside a sentence; the caller capitalises it at the start of a line.
 * A YYYY-MM-DD day has no clock unless `time` gives one as HH:MM (a wish can carry a word like „hommik“ instead);
 * `time: false` leaves the clock out.
 */
export function formatUpcoming(dateLike, lang, { time, now = new Date() } = {}) {
  if (!dateLike) return '';
  const d = asDate(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  const locale = localeOf(lang);
  const key = dayKey(d);
  const nowKey = dayKey(asDate(now));
  const ahead = dayNumber(key) - dayNumber(nowKey);
  let day;
  if (ahead === 0 || ahead === 1) {
    day = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(ahead, 'day');
  } else {
    const parts = {};
    new Intl.DateTimeFormat(locale, { timeZone: TZ, weekday: 'short', day: 'numeric', month: 'long' }).formatToParts(d).forEach((p) => { parts[p.type] = p.value; });
    const year = key.slice(0, 4) === nowKey.slice(0, 4) ? '' : ` ${key.slice(0, 4)}`;
    day = `${parts.weekday} ${parts.day}${locale === LOCALES.et ? '.' : ''} ${parts.month}${year}`;
  }
  const clock = time === false ? '' : typeof time === 'string' ? (/^\d\d:\d\d$/.test(time) ? time : '')
    : isDay(dateLike) ? '' : clockOf(d);
  return day + (clock ? ` ${clock}` : '');
}

/**
 * Records (history, documents, the month statement): „14. märts 2026“.
 * A past moment in a list passes `year: 'auto'`, a message stamp also `clock: true`:
 * „2. detsember 14:32“, the year only when it is not this year.
 */
export function formatRecord(dateLike, lang, { year, clock, now = new Date() } = {}) {
  if (!dateLike) return '';
  const d = asDate(dateLike);
  if (Number.isNaN(d.getTime())) return '';
  const withYear = year !== 'auto' || dayKey(d).slice(0, 4) !== dayKey(asDate(now)).slice(0, 4);
  const day = new Intl.DateTimeFormat(localeOf(lang), { timeZone: TZ, day: 'numeric', month: 'long', ...(withYear ? { year: 'numeric' } : {}) }).format(d);
  return day + (clock && !isDay(dateLike) ? ` ${clockOf(d)}` : '');
}

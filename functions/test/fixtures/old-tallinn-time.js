/**
 * The Tallinn time helpers of functions/index.js as they were before time zones (git 05ab41c), frozen: the oracle that
 * proves lib/haldus-core.js gives Tallinn the same answers. Never edit this file to make a test pass.
 */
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

module.exports = { tallinnParts, tallinnLocalDateTimeToISOString };

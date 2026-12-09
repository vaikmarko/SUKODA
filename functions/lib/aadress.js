/**
 * The short form of an address that names a home on the desk and in the resident app.
 * Its own small file so the browser loads it as it is (vite.config.js CJS_FOR_BROWSER); haldus-core.js passes it on.
 * Plan: docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 5.3.
 */

// A house number standing alone: „45“, „12B“, „5-3“, „12/2“. Five digits are a postal code („12618 Tallinn“, „01310-100“).
const HOUSE_NUMBER = /^\d{1,4}[A-Za-z]?(?:[-/]\d{1,4}[A-Za-z]?)?$/;

/**
 * The part before the first comma, as the desk has always shown it. Where that part has no number and the next part is
 * only the house number, as Spain and Brazil write it („Calle de Alcalá, 45, 2º“), the number stays with the street.
 */
function shortAddress(address) {
  const parts = String(address || '').split(',').map((s) => s.trim());
  // Brazil writes the neighbourhood after a spaced dash in the same part: „Rua Augusta, 1200 - Consolação“
  const number = parts.length > 1 ? parts[1].split(/\s+-\s+/)[0] : '';
  if (!/\d/.test(parts[0]) && HOUSE_NUMBER.test(number)) return `${parts[0]}, ${number}`;
  return parts[0];
}

module.exports = { shortAddress };

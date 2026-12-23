/**
 * The words a US desk and a US home read in place of the British English and the Spanish of Spain that SUKODA is
 * written in: „baseboards“ for „skirting boards“, „zócalos“ for „rodapiés“. The texts themselves stay as they are; the
 * page, the server and the app pass them through countryWords when they show them, as they do a clock (lib/riik.js).
 * Its own small file for the browser too (vite.config.js CJS_FOR_BROWSER); mobile/lib/us_words.dart is a copy that
 * us-sonad.test.js holds equal. Plan: docs/plaanid/2026-12-23-usa-sonad.md. Wording: /keelekontroll.
 */

// [as written, as said in the US]. A word or a phrase inside a text; the longest wins, and the first letter keeps its
// case. 'whole': only when it is the whole text, for a word that means something else in a sentence („flat rate“).
const US_WORDS = {
  en: [
    ['cancelled', 'canceled'],
    ['cancelling', 'canceling'],
    ['neighbour', 'neighbor'],
    ['suits you', 'works for you'],
    ['suit you', 'work for you'],
    ['suits me', 'works for me'],
    ['not suit,', 'not work for you,'],
    ['not suit.', 'not work.'],
    ['when it suits', 'when convenient'],
    ['agree a', 'agree on a'],
    ['agree the time and the price between them', 'agree on the time and the price between themselves'],
    ['a clean', 'a cleaning'],
    ['the clean', 'the cleaning'],
    ['this clean', 'this cleaning'],
    ['one clean', 'one cleaning'],
    ['no clean', 'no cleaning'],
    ['next clean', 'next cleaning'],
    ['regular clean', 'regular cleaning'],
    ['standing clean', 'recurring cleaning'],
    ['extra clean', 'extra cleaning'],
    ['deep clean', 'deep cleaning'],
    ['one-off clean', 'one-time cleaning'],
    ['cleans', 'cleanings'],
    ['one-off', 'one-time'],
    ['tick', 'check'],
    ['public holiday', 'holiday'],
    ['holiday or away', 'vacation or away'],
    ['I am ill', 'I am sick'],
    ['charged pro rata', 'prorated'],
    ['1–2 rooms {a}', '1 bedroom {a}'],
    ['1–2 rooms', 'Studio or 1 bedroom'],
    ['3 rooms', '2 bedrooms'],
    ['4+ rooms', '3+ bedrooms'],
    ['flat', 'apartment', 'whole'],
    ['street, building, flat, city', 'street address, apartment, city, state'],
    ['city or district', 'city or neighborhood'],
    ['districts', 'neighborhoods'],
    ['washing machine', 'washer'],
    ['washing-machine', 'washer'],
    ['90° cycle', 'hot cycle'],
    ['hob', 'cooktop'],
    ['cooker hood', 'range hood'],
    ['the salt and rinse aid', 'the rinse aid'],
    ['kitchen tap', 'kitchen faucet'],
    ['anode and taps', 'anode and faucets'],
    ['limescale on taps', 'mineral buildup on faucets'],
    ['limescale', 'mineral buildup'],
    ['stopcock', 'water shutoff valve'],
    ['cupboards', 'cabinets'],
    ['cupboard', 'cabinet'],
    ['skirting boards', 'baseboards'],
    ['the bedroom rail and the curtains, which are in the cupboard', 'the bedroom curtain rod and the curtains, which are in the closet'],
    ['curtain rail', 'curtain rod'],
    ['curtain rails', 'curtain rods'],
    ['bed linen is', 'bed linens are'],
    ['bed linen', 'bed linens'],
    ['used linen into the machine', 'used linens into the washer'],
    ['mattress turning', 'mattress rotation'],
    ['turn the mattress when you change the linen', 'rotate the mattress when you change the linens'],
    ['carpet washing', 'carpet cleaning'],
    ['a stove', 'a wood stove'],
    ['post, airing', 'mail, airing out'],
    ['post on the table', 'mail on the table'],
    ['nursery', 'daycare'],
    ['spring and autumn', 'spring and fall'],
    ['spring & autumn garden clean-up', 'spring & fall yard cleanup'],
    ['garden and outdoors', 'yard and outdoors'],
    ['garden furniture', 'patio furniture'],
    ['snow clearing', 'snow removal'],
    ['terrace & paving', 'patio & walkway'],
    ['terrace and paving', 'patio and walkway'],
    ['downpipes', 'downspouts'],
    ['3–12 October 2026', 'October 3–12, 2026'],
    ['18:00–22:00', '6–10 PM'],
    ['not before 10:00', 'not before 10:00 AM'],
    ['2 × 3 m', '6 × 9 ft'],
    ['same working day', 'same business day'],
    ['straight away', 'right away'],
    ['damp, noise', 'moisture, noise'],
    ['reported a fault', 'reported a problem'],
    ['this fault', 'this problem'],
    ['2 working days', '2 business days'],
    ['a message any more', 'a message anymore'],
    ['your regular clean', 'your recurring cleaning'],
    ['when does an inspection suit you', 'when is a good time for an inspection'],
    ['garden and yard', 'yard and outdoors'],
    ['garden', 'yard', 'whole'],
    ['extra sockets', 'extra outlets'],
    ['extra works', 'extra work'],
    ['the balcony glazed', 'the balcony enclosed in glass'],
    ['balcony glazing', 'balcony glass enclosure'],
    ['a blocked drain', 'a clogged drain'],
    ['pick-up', 'pickup'],
    ['carries on', 'continues'],
    ['your report is in', 'we have your report'],
    ['your question is in', 'we have your question'],
    ['a crack, a joint', 'a crack, grout or caulk'],
    ['leaves, beds', 'leaves, flower beds'],
    ['bring the cylinder yourself', 'supply the cylinder yourself'],
    ['hob or hood', 'stove or range hood'],
    ['mowing, edges', 'mowing, edging'],
    ['washing machine service', 'washer care'],
    ['new cylinder', 'new lock cylinder'],
    ['door cylinder', 'door lock cylinder'],
  ],
  es: [
    ['añadir', 'agregar'],
    ['añadiendo', 'agregando'],
    ['añade', 'agrega'],
    ['añado', 'agrego'],
    ['añada', 'agregue'],
    ['añádelas', 'agrégalas'],
    ['añadió', 'agregó'],
    ['añadirá', 'agregará'],
    ['añadido', 'agregado'],
    ['añadida', 'agregada'],
    ['pulsa', 'presiona'],
    ['pulses', 'presiones'],
    ['pulsado', 'presionado'],
    ['rellenar', 'completar'],
    ['móvil', 'celular'],
    ['importe', 'monto'],
    ['importes', 'montos'],
    ['plan de pago', 'plan pagado'],
    ['hueco libre', 'horario disponible'],
    ['antelación', 'anticipación'],
    ['festivo', 'feriado'],
    ['barrio', 'vecindario'],
    ['barrios', 'vecindarios'],
    ['piso', 'apartamento', 'whole'],
    ['calle, número, piso, ciudad', 'calle y número, apartamento, ciudad, estado'],
    ['suelo', 'piso'],
    ['del salón', 'de la sala'],
    ['limpieza puntual', 'limpieza de una sola vez'],
    ['limpieza a fondo', 'limpieza profunda'],
    ['armario', 'gabinete'],
    ['armarios', 'gabinetes'],
    ['están en el armario', 'están en el clóset'],
    ['rodapiés', 'zócalos'],
    ['alféizares', 'repisas'],
    ['nevera', 'refrigerador'],
    ['lavavajillas', 'lavaplatos'],
    ['la sal y el abrillantador', 'el abrillantador'],
    ['la placa', 'la estufa'],
    ['cal y desagües', 'sarro y desagües'],
    ['el grifo', 'la llave'],
    ['los grifos', 'las llaves de agua'],
    ['un programa en vacío a 90°', 'un ciclo sin ropa con agua caliente'],
    ['dos lavadoras de ropa', 'dos cargas de ropa'],
    ['manilla', 'manija'],
    ['montaje de muebles', 'armado de muebles'],
    ['montamos', 'armamos'],
    ['retirada', 'retiro'],
    ['canalones limpios', 'canaletas limpias'],
    ['parterres', 'jardineras'],
    ['2 × 3 m', '6 × 9 pies'],
    ['de 18:00 a 22:00', 'de 6:00 PM a 10:00 PM'],
    ['L,M,X,J,V,S,D', 'L,M,M,J,V,S,D'],
    ['la cal en los grifos', 'el sarro en las llaves de agua'],
    ['el presupuesto', 'la cotización'],
    ['un presupuesto', 'una cotización'],
    ['presupuesto', 'cotización'],
    ['dar la vuelta al colchón', 'girar el colchón'],
    ['dale la vuelta al colchón', 'gira el colchón'],
    ['antes de las 10:00 no', 'antes de las 10:00 AM no'],
    ['cambio del cilindro de la puerta de entrada', 'cambio del cilindro de la cerradura de la puerta de entrada'],
    ['comunicar una incidencia', 'reportar un problema'],
    ['ha comunicado una incidencia. Propón en tu agenda una hora para revisarla', 'ha reportado un problema. Propón en tu agenda una hora para revisarlo'],
    ['tu incidencia y suele proponer una hora para revisarla', 'tu reporte y suele proponer una hora para revisar el problema'],
    ['tu incidencia. Solemos proponer una hora para revisarla', 'tu reporte. Solemos proponer una hora para revisar el problema'],
    ['nueva incidencia', 'nuevo reporte'],
    ['incidencia enviada', 'reporte enviado'],
    ['incidencia anotada', 'reporte anotado'],
    ['incidencia', 'reporte'],
    ['servicio de pago', 'servicio con costo'],
    ['trabajo de pago', 'trabajo con costo'],
    ['mando del garaje', 'control del garaje'],
    ['trastero', 'cuarto de almacenamiento'],
    ['enchufes', 'tomacorrientes'],
    ['canalones', 'canaletas'],
    ['cuando lo confirmas', 'cuando la confirmas'],
    ['bombillas', 'focos'],
    ['la bombilla', 'el foco'],
    ['atascado', 'tapado'],
    ['arañazos', 'rayones'],
    ['de los restos de hierba', 'del pasto cortado'],
    ['cerramiento del balcón', 'cerrar el balcón con vidrio'],
    ['acristalar el balcón', 'cerrar el balcón con vidrio'],
    ['garaje, trastero', 'estacionamiento, cuarto de almacenamiento'],
    ['normas de la comunidad', 'reglamento del edificio'],
    ['el defecto que describes', 'el problema que describes'],
    ['día laborable', 'día hábil'],
    ['días laborables', 'días hábiles'],
    ['viene bien', 'queda bien'],
    ['venga bien', 'quede bien'],
    ['tienes estufa, chimenea', 'tienes estufa de leña, chimenea'],
  ],
};

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const tables = {};
function tableOf(lang) {
  if (!tables[lang]) {
    const rows = US_WORDS[lang].map(([from, to, whole]) => [from.toLowerCase(), to, whole]);
    const inside = rows.filter((r) => !r[2]).map((r) => r[0]).sort((a, b) => b.length - a.length);
    tables[lang] = {
      to: new Map(rows),
      // No lookbehind: Safari learned it only in 16.4. A word beside an @ is a part of somebody's e-mail address
      inside: new RegExp(`(^|[^\\p{L}\\p{N}@])(${inside.map(escaped).join('|')})(?![\\p{L}\\p{N}@])`, 'giu'),
      seen: new Map(),
    };
  }
  return tables[lang];
}

function reworded(text, lang) {
  const table = tableOf(lang);
  const said = (hit) => {
    const to = table.to.get(hit.toLowerCase());
    return hit[0] === hit[0].toLowerCase() ? to : to[0].toUpperCase() + to.slice(1);
  };
  return table.to.has(text.toLowerCase()) ? said(text) : text.replace(table.inside, (_, before, hit) => before + said(hit));
}

/**
 * `text` in the words of `country`; everywhere but the US, and in et and ru, the text itself. `own`: what a person wrote
 * into it (a name, an address, a reason), which stays as they wrote it: „The Clean Team“ is not „The Cleaning Team“.
 * A dictionary text goes in before its {placeholders} are filled and needs no `own`.
 */
function countryWords(text, lang, country, own) {
  if (country !== 'US' || !US_WORDS[lang] || typeof text !== 'string' || !text) return text;
  const theirs = (own || []).filter((s) => typeof s === 'string' && s).sort((a, b) => b.length - a.length);
  if (!theirs.length) {
    const { seen } = tableOf(lang);
    if (!seen.has(text)) seen.set(text, reworded(text, lang));
    return seen.get(text);
  }
  // A short name inside another word („Al“ in „Always“) is not the name
  const inWord = (a, b) => /[\p{L}\p{N}]/u.test(a) && /[\p{L}\p{N}]/u.test(b);
  let out = '';
  let at = 0;
  for (const m of text.matchAll(new RegExp(theirs.map(escaped).join('|'), 'g'))) {
    const end = m.index + m[0].length;
    if (inWord(text.charAt(m.index - 1), m[0][0]) || inWord(m[0].slice(-1), text.charAt(end))) continue;
    out += reworded(text.slice(at, m.index), lang) + m[0];
    at = end;
  }
  return out + reworded(text.slice(at), lang);
}

module.exports = { US_WORDS, countryWords };

/**
 * SUKODA haldus core — pure helpers shared by the provider portal (/haldus),
 * the client portal extras (/minu) and the scheduling cron.
 *
 * No Firebase or network dependencies so this file can be unit-tested directly.
 */

const { CODES: LANGS } = require('./keeled');
const { shortAddress } = require('./aadress');
const { ZONE_COUNTRY, countryOfZone, currencyOf, foreignCents, clockText } = require('./riik');

const TALLINN_TIME_ZONE = 'Europe/Tallinn';

/**
 * Language carried on an order or a provider (`.lang`) or a raw code.
 * Missing, empty and anything outside the list in lib/keeled.js → et.
 */
function langOf(source) {
  const lang = source && typeof source === 'object' ? source.lang : source;
  return LANGS.includes(lang) ? lang : 'et';
}

/** The end of a link that opens the resident page in the home's language; an Estonian-language home's link in Estonia stays as it was */
function langParam(order) {
  const lang = langOf(order);
  return lang === 'et' && homeCountry(order) === 'EE' ? '' : `&lang=${lang}`;
}

/** „a las 10:00“, „a las 2:00 PM“, but „a la 1:00 PM“: Spanish takes the singular for one o'clock */
function esHour(time) {
  return `${/^1:/.test(time) ? 'a la' : 'a las'} ${time}`;
}

/**
 * One value from `{ et, en, ru }`. A missing key or a blank string falls back to `et`,
 * so an empty `ru` cannot hide the Estonian text. Functions are returned as stored
 * when the chosen language has one. Anything that is not a text object returns undefined.
 */
function pick(obj, lang) {
  if (obj == null || typeof obj !== 'object') return undefined;
  const v = obj[langOf(lang)];
  if (typeof v === 'string') {
    if (v.trim()) return v;
  } else if (v != null) {
    return v;
  }
  return obj.et;
}

/**
 * Nominative ordinal in front of a Russian weekday: «2-я среда», «2-е воскресенье», «2-й понедельник».
 * weekday is Date.getUTCDay() (0 Sunday … 6 Saturday). A month has at most five of one weekday.
 * Sunday is neuter, Wednesday, Friday and Saturday are feminine, the rest masculine.
 */
function ruWeekdayOrdinal(nth, weekday) {
  const n = Math.trunc(Number(nth));
  const day = Math.trunc(Number(weekday));
  if (!Number.isFinite(n) || n < 1) return '';
  const suffix = day === 0 ? 'е' : (day === 3 || day === 5 || day === 6) ? 'я' : 'й';
  return `${n}-${suffix}`;
}

/** Russian noun after a count: 1 дом, 2 дома, 5 домов, 11 домов, 21 дом. */
function ruPlural(n, one, few, many) {
  const value = Math.abs(Math.trunc(Number(n)));
  if (!Number.isFinite(value)) return many;
  const n10 = value % 10;
  const n100 = value % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

// ------------------------------------------------------------
// Service catalogue (lisateenused) shown in /minu
// ------------------------------------------------------------

/**
 * category → which provider on the order handles it:
 *   'cleaning' → order.providerId   (koristus)
 *   'flowers'  → order.floristId    (lilled)
 *   'handyman' → order.handymanId   (remondimees: pildid, filtrid, väiksed remonditööd)
 *   'garden'   → order.gardenerId   (aed & õu)
 * Anything without a matching partner is routed to the SUKODA operator, who finds one.
 */
const SERVICE_CATEGORIES = {
  cleaning: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка', es: 'Limpieza', orderField: 'providerId', nameField: 'providerName' },
  // Developer after-sales: the builder's warranty team handles defects, inspections and "how does this work"
  warranty: { et: 'Garantii ja maja', en: 'Warranty & building', ru: 'Гарантия и дом', es: 'Garantía y vivienda', orderField: 'warrantyId', nameField: 'warrantyName' },
  flowers: { et: 'Lilled', en: 'Flowers', ru: 'Цветы', es: 'Flores', orderField: 'floristId', nameField: 'floristName' },
  handyman: { et: 'Remondimees', en: 'Handyman', ru: 'Мастер', es: 'Reparaciones', orderField: 'handymanId', nameField: 'handymanName' },
  childcare: { et: 'Lapsehoid', en: 'Childcare', ru: 'Няня', es: 'Cuidado de niños', orderField: 'childcareId', nameField: 'childcareName' },
  pets: { et: 'Lemmikloomad', en: 'Pet care', ru: 'Питомцы', es: 'Mascotas', orderField: 'petcareId', nameField: 'petcareName' },
  building: { et: 'Maja ja haldur', en: 'Building & manager', ru: 'Дом и управляющий', es: 'Edificio y administrador', orderField: 'managerId', nameField: 'managerName' },
  garden: { et: 'Aed ja õu', en: 'Garden and outdoors', ru: 'Сад и двор', es: 'Jardín y exterior', orderField: 'gardenerId', nameField: 'gardenerName' },
};

function categoryLabel(category, lang) {
  const c = SERVICE_CATEGORIES[category];
  if (!c) return category || '';
  return pick(c, lang);
}

const SERVICE_CATALOGUE = [
  {
    id: 'extra-clean',
    category: 'cleaning',
    name: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка', es: 'Limpieza' },
    description: {
      et: 'Ühekordne koristus lisaks tavalisele graafikule.',
      en: 'A one-off clean, in addition to your regular schedule.', ru: 'Разовая уборка помимо обычного графика.', es: 'Una limpieza puntual, además de las habituales.',
    },
    priceHint: { et: '140 €', en: '140 €', ru: '140 €', es: '140 €' },
    durationMin: 180,
  },
  {
    id: 'deep-clean',
    category: 'cleaning',
    name: { et: 'Süvapuhastus', en: 'Deep clean', ru: 'Генеральная уборка', es: 'Limpieza a fondo' },
    description: {
      et: 'Kapid seest, radiaatorid, liistud ja plaadivahed.',
      en: 'Inside cupboards, radiators, skirting boards and tile grout.', ru: 'Шкафы внутри, радиаторы, плинтусы и швы плитки.', es: 'Armarios por dentro, radiadores, rodapiés y juntas de los azulejos.',
    },
    priceHint: { et: 'alates 89 €', en: 'from 89 €', ru: 'от 89 €', es: 'desde 89 €' },
    durationMin: 240,
  },
  {
    id: 'windows',
    category: 'cleaning',
    name: { et: 'Aknad ja rõdu', en: 'Windows and balcony', ru: 'Окна и балкон', es: 'Ventanas y balcón' },
    description: {
      et: 'Aknad seest, raamid ja aknalauad, rõdu põrand ja äravool.',
      en: 'Windows from inside, frames and sills, balcony floor and drain.', ru: 'Окна изнутри, рамы и подоконники, пол и слив балкона.', es: 'Ventanas por dentro, marcos y alféizares, suelo y desagüe del balcón.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 120,
  },
  {
    id: 'fridge-oven',
    category: 'cleaning',
    name: { et: 'Külmkapp ja ahi', en: 'Fridge & oven', ru: 'Холодильник и духовка', es: 'Nevera y horno' },
    description: {
      et: 'Külmkapp ja ahi seest ja väljast puhtaks.',
      en: 'Fridge and oven cleaned inside and out.', ru: 'Холодильник и духовка внутри и снаружи.', es: 'Nevera y horno limpios por dentro y por fuera.',
    },
    priceHint: { et: 'alates 35 €', en: 'from 35 €', ru: 'от 35 €', es: 'desde 35 €' },
    durationMin: 90,
  },
  {
    id: 'ironing',
    category: 'cleaning',
    name: { et: 'Triikimine', en: 'Ironing', ru: 'Глажка', es: 'Planchado' },
    description: {
      et: 'Koristuse ajal või eraldi ajal.',
      en: 'During a clean or at a separate time.', ru: 'Во время уборки или отдельно.', es: 'Durante la limpieza o en otro momento.',
    },
    priceSentence: { et: 'Hind tunni järgi.', en: 'Priced by the hour.', ru: 'Цена за час.', es: 'Precio por hora.' },
    priceHint: { et: '25 €/h', en: '25 €/h', ru: '25 €/ч', es: '25 €/h' },
    durationMin: 60,
  },
  {
    id: 'laundry',
    category: 'cleaning',
    name: { et: 'Pesupesemine', en: 'Laundry', ru: 'Стирка', es: 'Lavado de ropa' },
    description: {
      et: 'Pesemine, kuivatamine ja voltimine.',
      en: 'Washing, drying and folding.', ru: 'Стирка, сушка и складывание.', es: 'Lavado, secado y doblado.',
    },
    priceSentence: { et: 'Hind tunni järgi.', en: 'Priced by the hour.', ru: 'Цена за час.', es: 'Precio por hora.' },
    priceHint: { et: '25 €/h', en: '25 €/h', ru: '25 €/ч', es: '25 €/h' },
    durationMin: 60,
  },
  {
    id: 'rugs',
    category: 'cleaning',
    name: { et: 'Vaibad', en: 'Rugs', ru: 'Ковры', es: 'Alfombras' },
    description: {
      et: 'Vaiba puhastus.',
      en: 'Rug cleaning.', ru: 'Чистка ковра.', es: 'Limpieza de alfombras.',
    },
    priceSentence: { et: 'Hind sõltub suurusest ja materjalist.', en: 'The price depends on size and material.', ru: 'Цена зависит от размера и материала.', es: 'El precio depende del tamaño y del material.' },
    priceHint: { et: 'hind kokkuleppel', en: 'price on request', ru: 'цена по договорённости', es: 'precio a convenir' },
    durationMin: 60,
  },
  {
    id: 'linens',
    category: 'cleaning',
    name: { et: 'Voodipesu vahetus', en: 'Linen change', ru: 'Смена постельного белья', es: 'Cambio de sábanas' },
    description: {
      et: 'Puhas voodipesu ja rätikud, kasutatud pesu masinasse.',
      en: 'Fresh bed linen and towels, used linen into the machine.', ru: 'Чистое постельное бельё и полотенца, использованное в машину.', es: 'Sábanas y toallas limpias, y las usadas, a la lavadora.',
    },
    priceHint: { et: 'alates 20 €', en: 'from 20 €', ru: 'от 20 €', es: 'desde 20 €' },
    durationMin: 30,
  },
  {
    id: 'appliance-care',
    category: 'cleaning',
    kind: 'visit',
    name: { et: 'Kodumasinate hooldus', en: 'Appliance care', ru: 'Уход за бытовой техникой', es: 'Mantenimiento de electrodomésticos' },
    description: {
      et: 'Pesumasina, nõudepesumasina ja pliidikubu filtrid, katlakivi ja äravoolud.',
      en: 'Washing-machine, dishwasher and hood filters, limescale and drains.', ru: 'Фильтры стиральной и посудомоечной машин и вытяжки, накипь и сливы.', es: 'Filtros de la lavadora, el lavavajillas y la campana, cal y desagües.',
    },
    priceHint: { et: 'alates 25 €', en: 'from 25 €', ru: 'от 25 €', es: 'desde 25 €' },
    durationMin: 45,
  },
  {
    id: 'away-care',
    category: 'cleaning',
    name: { et: 'Kodu hoidmine reisi ajal', en: 'Looking after the home while you travel', ru: 'Присмотр за домом во время поездки', es: 'Cuidado de la casa mientras viajas' },
    description: {
      et: 'Taimede kastmine, post, tuulutamine ja pilk peale.',
      en: 'Watering plants, post, airing and a look around.', ru: 'Полив растений, почта, проветривание и присмотр.', es: 'Regar las plantas, recoger el correo, ventilar y echar un vistazo.',
    },
    priceHint: { et: '15 €/visiit', en: '15 €/visit', ru: '15 €/визит', es: '15 €/visita' },
    durationMin: 30,
  },
  {
    id: 'flowers',
    category: 'flowers',
    name: { et: 'Värsked lilled', en: 'Fresh flowers', ru: 'Свежие цветы', es: 'Flores frescas' },
    description: {
      et: 'Kimp sinu soovi järgi. Koduhoidja toob koristusega kaasa.',
      en: 'A bouquet to your taste. The housekeeper brings it along with the clean.', ru: 'Букет по вашему вкусу. Специалист по дому принесёт его с уборкой.', es: 'Un ramo a tu gusto. Tu limpiadora lo trae el día de la limpieza.',
    },
    priceHint: { et: 'alates 35 €', en: 'from 35 €', ru: 'от 35 €', es: 'desde 35 €' },
    durationMin: 0,
  },
  // — Garantii ja maja (arendaja järelteenindus) —
  {
    id: 'warranty-claim',
    kind: 'issue', // a defect: description first, an inspection time is optional
    category: 'warranty',
    name: { et: 'Garantiiviga', en: 'Warranty claim', ru: 'Гарантийный случай', es: 'Defecto en garantía' },
    description: {
      et: 'Pragu, vuuk, uks või aken, niiskus, müra. Kahtluse korral küsi ikka.',
      en: 'A crack, a joint, a door or window, damp, noise. If in doubt, ask anyway.', ru: 'Трещина, шов, дверь или окно, сырость, шум. Если сомневаетесь, всё равно спросите.', es: 'Una grieta, una junta, una puerta o ventana, humedad, ruido. Si tienes dudas, pregunta igualmente.',
    },
    priceHint: { et: 'Garantii korras', en: 'Under warranty', ru: 'По гарантии', es: 'Cubierto por la garantía' },
    durationMin: 60,
  },
  {
    id: 'warranty-inspection',
    category: 'warranty',
    name: { et: 'Garantiiülevaatus', en: 'Warranty inspection', ru: 'Гарантийный осмотр', es: 'Revisión de garantía' },
    description: {
      et: 'Garantiimeeskond käib kodu üle 1. ja 2. aasta lõpus.',
      en: 'The warranty team walks through the home at the end of year 1 and year 2.', ru: 'Гарантийная команда осматривает дом в конце 1-го и 2-го года.', es: 'El equipo de garantía revisa la casa al final del primer y del segundo año.',
    },
    priceHint: { et: 'Garantii korras', en: 'Under warranty', ru: 'По гарантии', es: 'Cubierto por la garantía' },
    durationMin: 90,
  },
  {
    id: 'systems-tuning',
    category: 'warranty',
    name: { et: 'Kütte ja ventilatsiooni seadistus', en: 'Heating and ventilation setup', ru: 'Настройка отопления и вентиляции', es: 'Ajuste de calefacción y ventilación' },
    description: {
      et: 'Ventilatsiooni režiimid ja põrandakütte ajakavad sinu elurütmi järgi.',
      en: 'Ventilation modes and floor-heating schedules set to your routine.', ru: 'Режимы вентиляции и расписание тёплого пола под ваш ритм.', es: 'Modos de la ventilación y horarios del suelo radiante, según tu rutina.',
    },
    priceHint: { et: 'Garantii korras', en: 'Under warranty', ru: 'По гарантии', es: 'Cubierto por la garantía' },
    durationMin: 60,
  },
  {
    id: 'home-manual',
    kind: 'question', // answered in writing — no visit, no time
    category: 'warranty',
    name: { et: 'Küsimus kodu kohta', en: 'A question about the home', ru: 'Вопрос о доме', es: 'Pregunta sobre la casa' },
    description: {
      et: 'Ventilatsioon, peakraan, seadmete garantii. Vastame kirjalikult.',
      en: 'Ventilation, the stopcock, appliance warranties. We reply in writing.', ru: 'Вентиляция, главный кран, гарантия на технику. Ответим письменно.', es: 'Ventilación, llave de paso general, garantía de los electrodomésticos. Respondemos por escrito.',
    },
    priceHint: { et: 'Tasuta', en: 'Free', ru: 'Бесплатно', es: 'Gratis' },
    durationMin: 30,
  },
  {
    id: 'building-question',
    kind: 'question', // answered in writing — no visit, no time
    category: 'building',
    name: { et: 'Küsimus maja ja ühistu kohta', en: 'A question about the building and the association', ru: 'Вопрос о доме и товариществе', es: 'Pregunta sobre el edificio y la comunidad' },
    description: {
      et: 'Parkimine, panipaik, võtmed, kodukord, arved. Haldur vastab kirjalikult.',
      en: 'Parking, storage, keys, house rules, bills. The manager replies in writing.', ru: 'Парковка, кладовая, ключи, правила дома, счета. Управляющий ответит письменно.', es: 'Garaje, trastero, llaves, normas de la comunidad, recibos. El administrador responde por escrito.',
    },
    priceHint: { et: 'Tasuta', en: 'Free', ru: 'Бесплатно', es: 'Gratis' },
    durationMin: 30,
  },
  {
    id: 'extra-works',
    kind: 'question', // a quote first — the builder's team replies in writing, the work is agreed from there
    pricing: 'quote', // not free: the price label shows the hint, not “Tasuta”
    category: 'warranty',
    name: { et: 'Lisatööd ehitajalt', en: 'Extra works from the builder', ru: 'Дополнительные работы от застройщика', es: 'Trabajos adicionales de la constructora' },
    description: {
      et: 'Rõdu klaasimine, jahutus, lisapistikud. Ehitaja saadab enne hinnapakkumise.',
      en: 'Balcony glazing, cooling, extra sockets. The builder sends a quote first.', ru: 'Остекление балкона, охлаждение, розетки. Застройщик сначала пришлёт смету.', es: 'Cerramiento del balcón, aire acondicionado, enchufes extra. La constructora te envía antes un presupuesto.',
    },
    priceHint: { et: 'Hinnapakkumine', en: 'Quote', ru: 'Смета', es: 'Presupuesto' },
    durationMin: 30,
  },
  // — Remondimees —
  {
    id: 'hang-mount',
    category: 'handyman',
    name: { et: 'Piltide ja riiulite paigaldus', en: 'Hanging pictures & shelves', ru: 'Установка картин и полок', es: 'Colgar cuadros y estantes' },
    description: {
      et: 'Pildid, peeglid, riiulid, kardinapuud ja teler seinale.',
      en: 'Pictures, mirrors, shelves, curtain rails and a TV on the wall.', ru: 'Картины, зеркала, полки, карнизы и телевизор на стену.', es: 'Cuadros, espejos, estantes, barras de cortina y la tele en la pared.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 90,
  },
  {
    id: 'vent-filters',
    category: 'handyman',
    name: { et: 'Ventilatsiooni filtrid ja kütte kontroll', en: 'Ventilation filters and heating check', ru: 'Фильтры вентиляции и проверка отопления', es: 'Filtros de ventilación y revisión de la calefacción' },
    description: {
      et: 'Filtrite vahetus ja põrandakütte kontroll kevadel ja enne kütteperioodi.',
      en: 'Filter change and floor-heating check in spring and before the heating season.', ru: 'Замена фильтров и проверка тёплого пола весной и перед отопительным сезоном.', es: 'Cambio de filtros y revisión del suelo radiante en primavera y antes de la temporada de calefacción.',
    },
    priceHint: { et: 'alates 55 €', en: 'from 55 €', ru: 'от 55 €', es: 'desde 55 €' },
    durationMin: 60,
  },
  {
    id: 'small-repairs',
    category: 'handyman',
    name: { et: 'Pisiremont', en: 'Small repairs', ru: 'Мелкий ремонт', es: 'Pequeñas reparaciones' },
    description: {
      et: 'Pirnid, ummistus, lahtine käepide, kriimud. Kõik, mis ei ole garantiiviga.',
      en: 'Bulbs, a blocked drain, a loose handle, scratches. Anything that is not a warranty claim.', ru: 'Лампочки, засор, ручка, царапины. Всё, что не гарантийный случай.', es: 'Bombillas, un desagüe atascado, una manilla suelta, arañazos. Todo lo que no sea un defecto en garantía.',
    },
    priceHint: { et: 'alates 45 €/h', en: 'from 45 €/h', ru: 'от 45 €/ч', es: 'desde 45 €/h' },
    durationMin: 90,
  },
  {
    id: 'assembly',
    category: 'handyman',
    name: { et: 'Mööbli kokkupanek', en: 'Furniture assembly', ru: 'Сборка мебели', es: 'Montaje de muebles' },
    description: {
      et: 'Uue mööbli kokkupanek ja paigaldus, pakend viime ära.',
      en: 'New furniture assembled and placed, packaging taken away.', ru: 'Сборка и установка новой мебели, упаковку увозим.', es: 'Montamos y colocamos los muebles nuevos, y nos llevamos el embalaje.',
    },
    priceHint: { et: 'alates 45 €/h', en: 'from 45 €/h', ru: 'от 45 €/ч', es: 'desde 45 €/h' },
    durationMin: 120,
  },
  {
    id: 'curtains',
    category: 'handyman',
    name: { et: 'Kardinad', en: 'Curtains', ru: 'Шторы', es: 'Cortinas' },
    description: {
      et: 'Kardinapuu seina ja kardinad üles. Mõõdud võtame kohapeal.',
      en: 'A curtain rail on the wall and the curtains hung. We measure on site.', ru: 'Карниз на стену и шторы на место. Размеры снимем на месте.', es: 'La barra en la pared y las cortinas colgadas. Tomamos las medidas en tu casa.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 90,
  },
  {
    id: 'lock',
    category: 'handyman',
    name: { et: 'Lukuvahetus', en: 'Lock change', ru: 'Замена замка', es: 'Cambio de cerradura' },
    description: {
      et: 'Välisukse lukusüdamiku vahetus. Südamiku võid tuua ise.',
      en: 'A new cylinder in the front door. You can bring the cylinder yourself.', ru: 'Замена личинки замка входной двери. Личинку можете купить сами.', es: 'Cambio del cilindro de la puerta de entrada. Puedes comprar tú el cilindro.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 45,
  },
  {
    id: 'appliance-install',
    category: 'handyman',
    name: { et: 'Kodumasina paigaldus', en: 'Appliance installation', ru: 'Установка бытовой техники', es: 'Instalación de electrodomésticos' },
    description: {
      et: 'Pesumasin, nõudepesumasin, pliit või õhupuhasti paika ja ühendatud.',
      en: 'A washing machine, dishwasher, hob or hood set in place and connected.', ru: 'Стиральная или посудомоечная машина, плита или вытяжка установлены и подключены.', es: 'Colocamos y conectamos la lavadora, el lavavajillas, la placa o la campana.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 90,
  },
  // — Aed & õu —
  {
    id: 'lawn',
    category: 'garden',
    name: { et: 'Muru niitmine', en: 'Lawn mowing', ru: 'Стрижка газона', es: 'Corte de césped' },
    description: {
      et: 'Niitmine, servad ja niite äravedu. Ühe korra või kogu hooajaks.',
      en: 'Mowing, edges and clippings taken away. One-off or for the season.', ru: 'Кошение, края и вывоз травы. Разово или на весь сезон.', es: 'Corte, bordes y retirada de los restos de hierba. Una vez o toda la temporada.',
    },
    priceHint: { et: 'alates 45 €', en: 'from 45 €', ru: 'от 45 €', es: 'desde 45 €' },
    durationMin: 90,
  },
  {
    id: 'hedge',
    category: 'garden',
    name: { et: 'Heki ja põõsaste lõikus', en: 'Hedge & shrub trimming', ru: 'Стрижка живой изгороди и кустов', es: 'Poda de setos y arbustos' },
    description: {
      et: 'Hekk, põõsad ja viljapuud lõigatud, oksad viime ära.',
      en: 'Hedges, shrubs and fruit trees trimmed, branches taken away.', ru: 'Изгородь, кусты и плодовые деревья подстрижены, ветки увозим.', es: 'Podamos el seto, los arbustos y los frutales, y nos llevamos las ramas.',
    },
    priceHint: { et: 'alates 65 €', en: 'from 65 €', ru: 'от 65 €', es: 'desde 65 €' },
    durationMin: 120,
  },
  {
    id: 'outdoor-wash',
    category: 'garden',
    name: { et: 'Terrassi ja tänavakivide pesu', en: 'Terrace & paving wash', ru: 'Мойка террасы и брусчатки', es: 'Limpieza de terraza y adoquines' },
    description: {
      et: 'Terrassi ja tänavakivide survepesu, vihmaveerennid puhtaks.',
      en: 'Pressure wash for the terrace and paving, gutters cleared.', ru: 'Мойка террасы и брусчатки под давлением, чистка водостоков.', es: 'Terraza y adoquines con agua a presión, y canalones limpios.',
    },
    priceHint: { et: 'alates 95 €', en: 'from 95 €', ru: 'от 95 €', es: 'desde 95 €' },
    durationMin: 180,
  },
  {
    id: 'seasonal-garden',
    category: 'garden',
    name: { et: 'Kevad- ja sügiskoristus õues', en: 'Spring & autumn garden clean-up', ru: 'Весенняя и осенняя уборка двора', es: 'Limpieza del jardín en primavera y otoño' },
    description: {
      et: 'Lehed, peenrad, aiamööbel hooaja järgi, lumelükkamine talvel.',
      en: 'Leaves, beds, garden furniture by season, snow clearing in winter.', ru: 'Листья, грядки, садовая мебель по сезону, уборка снега зимой.', es: 'Hojas, parterres y muebles de jardín según la temporada; en invierno, retirada de nieve.',
    },
    priceHint: { et: 'hind kokkuleppel', en: 'price on request', ru: 'цена по договорённости', es: 'precio a convenir' },
    durationMin: 180,
  },
  // — Lapsehoid —
  {
    id: 'babysitting',
    category: 'childcare',
    name: { et: 'Lapsehoid', en: 'Babysitting', ru: 'Няня для ребёнка', es: 'Niñera' },
    description: {
      et: 'Lapsehoid sinu kodus kokkulepitud ajal — päeval, õhtul või regulaarse rütmiga.',
      en: 'Childcare in your home at the agreed time — daytime, evening or on a regular schedule.', ru: 'Присмотр за ребёнком у вас дома в согласованное время — днём, вечером или по графику.', es: 'Cuidado de los niños en tu casa a la hora acordada: de día, por la noche o con un horario fijo.',
    },
    priceHint: { et: 'alates 15 €/h', en: 'from 15 €/h', ru: 'от 15 €/ч', es: 'desde 15 €/h' },
    durationMin: 180,
  },
  {
    id: 'after-school',
    category: 'childcare',
    name: { et: 'Lasteaiast või koolist toomine', en: 'Pick-up from nursery or school', ru: 'Встретить из садика или школы', es: 'Recogida en la guardería o la escuela' },
    description: {
      et: 'Lapse turvaline koju toomine ja hoidmine kuni vanemate saabumiseni.',
      en: 'Safe pick-up and care at home until parents arrive.', ru: 'Безопасное сопровождение ребёнка домой и присмотр до прихода родителей.', es: 'Recogida segura y cuidado en casa hasta que lleguen los padres.',
    },
    priceHint: { et: 'alates 15 €/h', en: 'from 15 €/h', ru: 'от 15 €/ч', es: 'desde 15 €/h' },
    durationMin: 120,
  },
  // — Lemmikloomad —
  {
    id: 'dog-walk',
    category: 'pets',
    name: { et: 'Koera jalutamine', en: 'Dog walking', ru: 'Выгул собаки', es: 'Paseo del perro' },
    description: {
      et: 'Jalutuskäik sinu koeraga kokkulepitud ajal — ühekordselt või kindla nädalapäeva rütmiga.',
      en: 'A walk with your dog at the agreed time — one-off or on a weekly schedule.', ru: 'Прогулка с вашей собакой в согласованное время — разово или по еженедельному графику.', es: 'Un paseo con tu perro a la hora acordada: una sola vez o el mismo día cada semana.',
    },
    priceHint: { et: 'alates 15 €/kord', en: 'from 15 €/walk', ru: 'от 15 €/раз', es: 'desde 15 €/paseo' },
    durationMin: 60,
  },
  {
    id: 'pet-sitting',
    category: 'pets',
    name: { et: 'Lemmiklooma hoid kodus', en: 'In-home pet sitting', ru: 'Присмотр за питомцем дома', es: 'Cuidado de mascotas en casa' },
    description: {
      et: 'Toitmine, värske vesi, jalutamine ja selts sinu lemmikule reisi või pika tööpäeva ajal.',
      en: 'Feeding, fresh water, walks and company for your pet while you travel or work late.', ru: 'Кормление, свежая вода, прогулки и компания для питомца во время отъезда или долгого дня.', es: 'Comida, agua fresca, paseos y compañía para tu mascota mientras viajas o en un día largo de trabajo.',
    },
    priceHint: { et: 'alates 20 €/visiit', en: 'from 20 €/visit', ru: 'от 20 €/визит', es: 'desde 20 €/visita' },
    durationMin: 60,
  },
  {
    id: 'cleaning-note',
    kind: 'question', // a written message to the housekeeper — no visit, no time; the reply comes in writing
    category: 'cleaning',
    name: { et: 'Sõnum koduhoidjale', en: 'Message to the housekeeper', ru: 'Сообщение специалисту по дому', es: 'Mensaje a tu limpiadora' },
    description: {
      et: 'Kirjuta, kui midagi on vaja muuta või tähele panna. Koduhoidja vastab siin.',
      en: 'Write if something needs changing or attention. The housekeeper replies here.', ru: 'Напишите, если нужно что-то изменить или учесть. Специалист по дому ответит здесь.', es: 'Escribe si hay que cambiar algo o tener algo en cuenta. Tu limpiadora te responde aquí.',
    },
    priceHint: { et: '', en: '', ru: '', es: '' },
    durationMin: 0,
  },
  {
    id: 'other',
    category: 'cleaning',
    name: { et: 'Muu soov', en: 'Something else', ru: 'Другое пожелание', es: 'Otra solicitud' },
    description: {
      et: 'Kirjelda, mida vajad. Koduhoidja või partner vaatab soovi üle ja vastab.',
      en: 'Describe what you need. Your housekeeper or partner reviews the request and replies.', ru: 'Опишите, что нужно. Ваш специалист рассмотрит пожелание и ответит.', es: 'Describe lo que necesitas. Tu limpiadora u otro profesional revisa la solicitud y te responde.',
    },
    priceHint: { et: 'hind kokkuleppel', en: 'price on request', ru: 'цена по договорённости', es: 'precio a convenir' },
    durationMin: 60,
  },
];

const SERVICE_BY_ID = Object.fromEntries(SERVICE_CATALOGUE.map((s) => [s.id, s]));

function getService(serviceId) {
  return SERVICE_BY_ID[serviceId] || null;
}

/** 'visit' (needs a time) · 'issue' (defect, time optional) · 'question' (answered in writing) */
function serviceKind(serviceId) {
  const s = getService(serviceId);
  return (s && s.kind) || 'visit';
}

function serviceName(serviceId, lang) {
  const s = getService(serviceId);
  if (!s) return serviceId || '';
  return pick(s.name, lang);
}

// Preferred time windows a customer can pick when requesting a service
const TIME_WINDOWS = {
  morning: { et: 'Hommik (9–12)', en: 'Morning (9–12)', ru: 'Утро (9–12)', es: 'Mañana (9–12)', from: '09:00', to: '12:00' },
  afternoon: { et: 'Pärastlõuna (12–17)', en: 'Afternoon (12–17)', ru: 'День (12–17)', es: 'Tarde (12–17)', from: '12:00', to: '17:00' },
  any: { et: 'Sobib iga aeg', en: 'Any time', ru: 'Любое время', es: 'Cualquier hora', from: '09:00', to: '17:00' },
  'with-visit': { et: 'Koos järgmise koristusega', en: 'With the next cleaning visit', ru: 'Вместе со следующей уборкой', es: 'Con la próxima limpieza', from: null, to: null },
};

/** `country`: whose clock reads it, „Morning (9 AM–12 PM)“ in the US */
function timeWindowLabel(key, lang, country) {
  const w = TIME_WINDOWS[key];
  if (!w) return '';
  const hour = (h) => clockText(`${h.padStart(2, '0')}:00`, country).replace(':00', '');
  return country === 'US' ? pick(w, lang).replace(/(\d+)–(\d+)/, (_, from, to) => `${hour(from)}–${hour(to)}`) : pick(w, lang);
}

/** Clock we place on the calendar when the resident picks a window. Empty when the window has no hour. */
function windowStartTime(key) {
  const w = TIME_WINDOWS[key];
  return (w && w.from) || '';
}

/** '15:00' or ''. Rejects ranges and loose text so a reschedule is one clock time. */
function parseClock(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(value || '').trim());
  return match ? `${match[1]}:${match[2]}` : '';
}

/** Bucket a concrete time into a window, for readers that still store a window. */
function windowForClock(clock) {
  const time = parseClock(clock);
  if (!time) return '';
  const minutes = Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  if (minutes < 12 * 60) return 'morning';
  if (minutes < 17 * 60) return 'afternoon';
  return 'any';
}

/**
 * A live visit can be moved. A visit the resident already released, while a new
 * time waits for confirmation, can be moved too. A visit cancelled for any other
 * reason cannot.
 */
function visitCanMove(booking) {
  if (!booking) return false;
  if (booking.status === 'scheduled' || booking.status === 'confirmed') return true;
  return booking.status === 'cancelled' && booking.heldForReschedule === true;
}

/**
 * "Paku teist aega": the specialist offers one day and clock time on a wish and the client accepts
 * it in the app. The wish stays `requested`, so every reader of open wishes behaves as before; the
 * offer lives in `request.proposal` and lapses on its own when its start passes.
 * `todayStr` is the Tallinn date (YYYY-MM-DD). The handler adds `startAt`, the instant in Tallinn time.
 * `price` is the label the desk would send on confirm, so a visit made by the client's accept is priced
 * exactly like one the specialist confirms.
 */
function sanitizeProposal(input, todayStr) {
  const b = input || {};
  const day = parseDateStr(b.date);
  const time = parseClock(b.time);
  if (!day || !time) return { error: { et: 'Vali päev ja kellaaeg', en: 'Choose a day and a time', ru: 'Выберите день и время', es: 'Elige el día y la hora' } };
  const date = toDateStr(day);
  if (date < String(todayStr || '')) return { error: { et: 'See päev on juba möödas. Vali päev tulevikus.', en: 'That day has passed. Choose a day ahead.', ru: 'Этот день уже прошёл. Выберите день в будущем.', es: 'Ese día ya ha pasado. Elige otro a partir de hoy.' } };
  const n = Number(b.durationMin);
  const durationMin = Number.isInteger(n) && n >= 15 ? Math.min(600, n) : null;
  const price = String(b.price || '').trim().slice(0, 60);
  return { proposal: { date, time, durationMin, price, force: b.force === true, by: 'provider' } };
}

/** 'waiting-client' while an offer can still be accepted, 'expired' once its start has passed, else 'none'. */
function proposalState(request, nowMs) {
  const p = request && request.proposal;
  if (!p || request.status !== 'requested') return 'none';
  const start = Date.parse(p.startAt || '');
  if (!parseDateStr(p.date) || !parseClock(p.time) || Number.isNaN(start)) return 'none';
  return start > nowMs ? 'waiting-client' : 'expired';
}

/** The price label of the visit an accepted offer makes: what was paid, else what the offer said, else the wish's own. */
function acceptedPrice(request, paidLabel) {
  const r = request || {};
  if (r.payment && r.payment.status === 'paid' && paidLabel) return paidLabel;
  return (r.proposal && r.proposal.price) || r.price || null;
}

/** One sentence for the desk: which service, which day, what they wrote. */
function interestSummary({ serviceName, note, when }) {
  const name = String(serviceName || '').trim();
  const bits = [`Soovib teenust „${name}“.`];
  const day = String(when || '').trim();
  if (day) bits.push(`Soovitud aeg: ${day}.`);
  const text = String(note || '').trim();
  if (text) bits.push(text);
  return bits.join(' ');
}

/** The time a resident asked for: the clock if they set one, otherwise the window label. */
function requestedTimeLabel(preferredTime, timeWindow, lang, country) {
  const clock = parseClock(preferredTime);
  if (clock) return clockText(clock, country);
  return timeWindowLabel(timeWindow, lang, country);
}

/**
 * The resident sees the person who brought them. A developer or SUKODA home
 * stays one service; we do not replace the provider the household already has.
 */
function providerBroughtHome(order) {
  if (!order || typeof order !== 'object') return false;
  const kind = order.ownerKind;
  if (kind === 'provider-invited') return true;
  if (kind === 'sukoda' || kind === 'developer') return false;
  const by = String(order.createdBy || '');
  if (by.startsWith('provider:') || by.startsWith('invite:') || order.inviteCardId) return true;
  if ((order.brand && order.brand.name) || order.source === 'welcome' || by.startsWith('welcome:')) return false;
  return order.billing === 'provider' && (order.source === 'manual' || order.source === 'provider');
}

// ------------------------------------------------------------
// Contacts + notification recipients
// ------------------------------------------------------------

const MAX_CONTACTS = 6;

function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const e = normalizeEmail(email);
  return e.length >= 5 && e.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

/** Apple's „Hide My Email“ address: Apple passes on our letters only, so a family cannot write to it. */
function isHiddenEmail(email) {
  return /@(privaterelay\.appleid|private\.icloud)\.com$/.test(normalizeEmail(email));
}

/** The same for a desk's address; `emailHidden`: Apple said it of the one the desk was opened with. */
function hidesEmail(provider, email) {
  return isHiddenEmail(email) || Boolean(provider?.emailHidden && normalizeEmail(email) === normalizeEmail(provider.email));
}

// What the contact, schedule and upkeep checks answer, in every language of keeled.js: the handlers pass it on as it is,
// and the desk and the family app's upkeep (errText) show the reader's own. One table, so a sentence reads the same in each check.
const CHECK_ERR = {
  contactsShape: { et: 'Kontaktide nimekiri ei ole õiges kujus', en: 'The contact list is not in the right format', ru: 'Список контактов в неверном формате', es: 'La lista de contactos no tiene el formato correcto' },
  contactsMax: { et: `Kuni ${MAX_CONTACTS} kontakti`, en: `Up to ${MAX_CONTACTS} contacts`, ru: `Не больше ${MAX_CONTACTS} контактов`, es: `Como máximo, ${MAX_CONTACTS} contactos` },
  contactEmail: (email) => ({ et: `E-posti aadress ei ole õige: ${email}`, en: `The e-mail address is not valid: ${email}`, ru: `Адрес эл. почты указан неверно: ${email}`, es: `La dirección de correo no es válida: ${email}` }),
  schedule: { et: 'Graafik on täitmata', en: 'The schedule is not filled in', ru: 'График не заполнен', es: 'Falta rellenar el horario' },
  frequency: { et: 'Vali koristuse sagedus', en: 'Choose how often the visits repeat', ru: 'Выберите, как часто повторяются визиты', es: 'Elige cada cuánto se repiten las visitas' },
  anchor: { et: 'Vali esimese koristuse kuupäev', en: 'Pick the date of the first visit', ru: 'Выберите дату первого визита', es: 'Elige la fecha de la primera visita' },
  time: { et: 'Vali kellaaeg', en: 'Pick a time', ru: 'Выберите время', es: 'Elige la hora' },
  duration: { et: 'Kestus peab olema 30 kuni 600 minutit', en: 'The duration must be 30 to 600 minutes', ru: 'Длительность должна быть от 30 до 600 минут', es: 'La duración debe ser de 30 a 600 minutos' },
  jobName: { et: 'Kirjuta töö nimi', en: 'Enter the name of the job', ru: 'Впишите название работы', es: 'Escribe el nombre del trabajo' },
  jobUnknown: { et: 'Sellist tööd ei ole nimekirjas', en: 'There is no such job on the list', ru: 'Такой работы нет в списке', es: 'Ese trabajo no está en la lista' },
  // The same words as applyMaintenanceAction in haldus.js gives when the interval is changed later
  interval: { et: 'Vali, kui tihti töö tuleb teha', en: 'Choose how often the job repeats', ru: 'Выберите, как часто делать эту работу', es: 'Elige cada cuánto hay que hacer el trabajo' },
  date: { et: 'Kuupäev ei ole õige', en: 'The date is not valid', ru: 'Дата указана неверно', es: 'La fecha no es válida' },
  future: { et: 'Kuupäev ei saa olla tulevikus', en: 'The date cannot be in the future', ru: 'Дата не может быть в будущем', es: 'La fecha no puede ser futura' },
  past: { et: 'Alguskuupäev ei saa olla minevikus', en: 'The start date cannot be in the past', ru: 'Дата начала не может быть в прошлом', es: 'La fecha de inicio no puede ser anterior a hoy' },
};

/**
 * Sanitize an incoming contacts array. Drops entries without a name,
 * normalizes emails, caps the count. Returns { contacts, error }.
 */
function sanitizeContacts(input) {
  if (input == null) return { contacts: [] };
  if (!Array.isArray(input)) return { error: CHECK_ERR.contactsShape };
  if (input.length > MAX_CONTACTS) return { error: CHECK_ERR.contactsMax };

  const contacts = [];
  const seenEmails = new Set();
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const name = String(raw.name || '').trim().slice(0, 120);
    const email = normalizeEmail(raw.email).slice(0, 320);
    const phone = String(raw.phone || '').trim().slice(0, 40);
    if (!name && !email) continue;
    if (email && !isValidEmail(email)) return { error: CHECK_ERR.contactEmail(email) };
    if (email && seenEmails.has(email)) continue;
    if (email) seenEmails.add(email);
    contacts.push({
      id: String(raw.id || '').slice(0, 40) || randomId(),
      name: name || email,
      email,
      phone,
      notify: raw.notify !== false,
      role: raw.role === 'tenant' ? 'tenant' : 'household',
    });
  }
  return { contacts };
}

function randomId() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** The home owner's address: a gift's recipient, otherwise the customer. */
function ownerEmail(order) {
  if (!order) return '';
  return normalizeEmail(order.type === 'gift' ? (order.recipient?.email || order.customer?.email) : order.customer?.email);
}

/** Everyone whose session opens the home, as portalViewer reads them: its notices go to their devices only. */
function homePeople(order) {
  return [...new Set([ownerEmail(order), order?.customer?.email, ...(order?.contactEmails || [])].map(normalizeEmail).filter(Boolean))];
}

/** Owner of the home, a tenant on it, or another household contact. */
function viewerRole(order, email) {
  const e = normalizeEmail(email);
  if (!e) return 'owner';
  if (normalizeEmail(order?.customer?.email) === e) return 'owner';
  const hit = (order?.contacts || []).find((c) => normalizeEmail(c?.email) === e);
  return hit?.role === 'tenant' ? 'tenant' : 'member';
}

/** A tenant sees the rhythm and the folder, not ownership papers. */
function withoutOwnership(order) {
  const drop = (list) => (Array.isArray(list) ? list.filter((d) => d && d.category !== 'ownership') : []);
  return { ...(order || {}), documents: drop(order?.documents), buildingDocuments: drop(order?.buildingDocuments) };
}

/**
 * Paid homes this e-mail can open. Same address book, one row per home.
 * rows: [{ id, status, type, customer, contacts, contactEmails }]
 */
function homesForEmail(rows, email) {
  const e = normalizeEmail(email);
  if (!e) return [];
  const out = [];
  const seen = new Set();
  for (const row of rows || []) {
    if (!row || seen.has(row.id)) continue;
    if (!['paid', 'cancelling'].includes(row.status)) continue;
    if ((row.type || 'subscription') === 'gift') continue;
    const owner = normalizeEmail(row.customer?.email) === e;
    const contact = (row.contacts || []).find((c) => normalizeEmail(c?.email) === e);
    const listed = owner || contact || (row.contactEmails || []).includes(e);
    if (!listed) continue;
    seen.add(row.id);
    const role = owner ? 'owner' : (contact?.role === 'tenant' ? 'tenant' : 'member');
    out.push({
      id: row.id,
      address: String(row.customer?.address || row.address || '').trim(),
      role,
    });
  }
  return out;
}

/**
 * Hand the same home to a new owner. Documents, rhythm and visit history stay.
 * Contacts and the door note go. Payment ids stay on the order; this does not call Stripe.
 */
function saleCustomer(order, input) {
  const name = String(input?.name || '').trim().slice(0, 120);
  const email = normalizeEmail(input?.email);
  if (name.length < 2) return { error: 'name' };
  if (!isValidEmail(email)) return { error: 'email' };
  const prev = order?.customer && typeof order.customer === 'object' ? order.customer : {};
  const homeProfile = { ...(order?.homeProfile || {}) };
  if (Object.prototype.hasOwnProperty.call(homeProfile, 'access')) homeProfile.access = '';
  return {
    customer: { ...prev, name, email, phone: '' },
    contacts: [],
    contactEmails: [],
    homeProfile,
  };
}

/**
 * Everyone who should receive visit notifications for an order:
 * the primary customer (or gift recipient) plus every contact with notify=true.
 * Deduplicated, lowercased, invalid addresses dropped.
 */
function resolveRecipients(order) {
  const out = [];
  const seen = new Set();
  const push = (email, name) => {
    const e = normalizeEmail(email);
    if (!isValidEmail(e) || seen.has(e)) return;
    seen.add(e);
    out.push({ email: e, name: String(name || '').trim() });
  };

  if (!order) return out;
  if (order.type === 'gift') {
    push(order.recipient?.email, order.recipient?.name);
  } else {
    push(order.customer?.email, order.customer?.name);
  }
  for (const c of order.contacts || []) {
    if (c && c.notify !== false) push(c.email, c.name);
  }
  return out;
}

/**
 * Everyone who should hear about a request update: all household notifying
 * recipients plus the specific family member who submitted the request (even if
 * their routine visit notifications are turned off).
 */
function resolveRequestRecipients(order, request) {
  const out = resolveRecipients(order);
  const seen = new Set(out.map((r) => r.email));
  const extraEmail = normalizeEmail(request?.submittedBy?.email || request?.authorEmail || '');
  // Someone removed from the home since hears nothing more about it: the letters carry its address and times
  const atHome = homePeople(order).includes(extraEmail) || (order?.contacts || []).some((c) => normalizeEmail(c?.email) === extraEmail);
  if (extraEmail && isValidEmail(extraEmail) && atHome && !seen.has(extraEmail)) {
    out.push({ email: extraEmail, name: String(request?.submittedBy?.name || '').trim() });
  }
  return out;
}

// ------------------------------------------------------------
// Recurring schedule → occurrences
// ------------------------------------------------------------

const FREQUENCIES = ['weekly', 'biweekly', 'monthly'];

/** Map a schedule frequency to the legacy `order.package` rhythm label */
const FREQUENCY_TO_PACKAGE = { weekly: 'weekly', biweekly: 'twice', monthly: 'once' };

function parseDateStr(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12, 0, 0));
  if (Number.isNaN(d.getTime())) return null;
  if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
  return d;
}

function toDateStr(d) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function addDays(d, n) {
  const x = new Date(d.getTime());
  x.setUTCDate(x.getUTCDate() + n);
  return x;
}

/** Validate + normalize a schedule rule coming from the provider UI */
function sanitizeSchedule(input) {
  if (!input || typeof input !== 'object') return { error: CHECK_ERR.schedule };
  if (input.active === false) return { schedule: { active: false } };

  const frequency = String(input.frequency || '');
  if (!FREQUENCIES.includes(frequency)) return { error: CHECK_ERR.frequency };

  const anchor = parseDateStr(input.anchorDate);
  if (!anchor) return { error: CHECK_ERR.anchor };

  const time = String(input.time || '');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: CHECK_ERR.time };

  const durationMin = Number(input.durationMin);
  if (!Number.isInteger(durationMin) || durationMin < 30 || durationMin > 600) {
    return { error: CHECK_ERR.duration };
  }

  const price = String(input.price || '').trim().slice(0, 60);
  return {
    schedule: {
      active: true,
      frequency,
      anchorDate: toDateStr(anchor),
      weekday: anchor.getUTCDay(),
      time,
      durationMin,
      note: String(input.note || '').slice(0, 300),
      ...(price ? { price } : {}),
    },
  };
}

/**
 * Generate occurrence dates (YYYY-MM-DD) for a schedule between fromDateStr and
 * toDateStr (both inclusive). Anchor date defines weekday, biweekly parity and
 * the "nth weekday of month" for monthly rules.
 */
function generateOccurrences(schedule, fromDateStr, toDateStr_) {
  if (!schedule || schedule.active === false) return [];
  const anchor = parseDateStr(schedule.anchorDate);
  const from = parseDateStr(fromDateStr);
  const to = parseDateStr(toDateStr_);
  if (!anchor || !from || !to || to < from) return [];

  const out = [];

  if (schedule.frequency === 'weekly' || schedule.frequency === 'biweekly') {
    const step = schedule.frequency === 'weekly' ? 7 : 14;
    // First occurrence >= from that keeps parity with the anchor
    const diffDays = Math.round((from.getTime() - anchor.getTime()) / 86400000);
    let k = Math.ceil(diffDays / step);
    if (k < 0) k = 0;
    let cur = addDays(anchor, k * step);
    while (cur <= to) {
      if (cur >= from) out.push(toDateStr(cur));
      cur = addDays(cur, step);
    }
    return out;
  }

  if (schedule.frequency === 'monthly') {
    const weekday = anchor.getUTCDay();
    const nth = Math.ceil(anchor.getUTCDate() / 7); // 1..5
    let y = from.getUTCFullYear();
    let m = from.getUTCMonth();
    const endY = to.getUTCFullYear();
    const endM = to.getUTCMonth();
    while (y < endY || (y === endY && m <= endM)) {
      const d = nthWeekdayOfMonth(y, m, weekday, nth);
      if (d && d >= from && d <= to && d >= anchor) out.push(toDateStr(d));
      m += 1;
      if (m > 11) { m = 0; y += 1; }
    }
    return out;
  }

  return out;
}

/**
 * First date whose visits a schedule sync must read when it creates dates from `fromDateStr` on.
 * A generated visit exists at most `horizonDays` before its date and can only move to a future time,
 * so a visit that starts earlier can neither stand for a date in the window nor be a live visit on one.
 * `horizonDays` must be the longest horizon any existing visit was created with.
 */
function scheduleReadFrom(fromDateStr, horizonDays) {
  const from = parseDateStr(fromDateStr);
  if (!from || !Number.isInteger(horizonDays) || horizonDays < 0) return null;
  return toDateStr(addDays(from, -horizonDays));
}

/** nth (1..5) weekday (0=Sun) of a month; falls back to the last one if the month has no 5th */
function nthWeekdayOfMonth(year, month, weekday, nth) {
  const first = new Date(Date.UTC(year, month, 1, 12));
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  let day = 1 + offset + (nth - 1) * 7;
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0, 12)).getUTCDate();
  while (day > daysInMonth) day -= 7;
  if (day < 1) return null;
  return new Date(Date.UTC(year, month, day, 12));
}

// ------------------------------------------------------------
// Estonian public holidays (riigipühad)
// ------------------------------------------------------------

/** Anonymous Gregorian algorithm → Easter Sunday as UTC noon date */
function easterSunday(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31) - 1;
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month, day, 12));
}

function estonianHolidays(year) {
  const easter = easterSunday(year);
  const fixed = [
    [`${year}-01-01`, 'Uusaasta'],
    [`${year}-02-24`, 'Iseseisvuspäev'],
    [`${year}-05-01`, 'Kevadpüha'],
    [`${year}-06-23`, 'Võidupüha'],
    [`${year}-06-24`, 'Jaanipäev'],
    [`${year}-08-20`, 'Taasiseseisvumispäev'],
    [`${year}-12-24`, 'Jõululaupäev'],
    [`${year}-12-25`, 'Esimene jõulupüha'],
    [`${year}-12-26`, 'Teine jõulupüha'],
  ];
  const moving = [
    [toDateStr(addDays(easter, -2)), 'Suur reede'],
    [toDateStr(easter), 'Ülestõusmispühade 1. püha'],
    [toDateStr(addDays(easter, 49)), 'Nelipühade 1. püha'],
  ];
  return Object.fromEntries([...fixed, ...moving]);
}

const holidayCache = {};
/**
 * Only Estonian holidays are known yet (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 2): a home in another
 * country, or one whose country is unknown (''), gets none. A missing country is Estonia, so every home from before keeps them.
 */
function holidayName(dateStr, country) {
  if (country != null && country !== 'EE') return null;
  const year = Number(String(dateStr).slice(0, 4));
  if (!year) return null;
  if (!holidayCache[year]) holidayCache[year] = estonianHolidays(year);
  return holidayCache[year][dateStr] || null;
}

// ------------------------------------------------------------
// Time zone and country of a desk and a home (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 2).
// Nothing stored means Europe/Tallinn and EE, so every account and home from before stays exactly as it was.
// ------------------------------------------------------------

// Building an Intl formatter is the slow part and a cron formats hundreds of dates: one per zone, built on first use.
const partsFormatters = new Map();
function partsFormatter(zone) {
  let f = partsFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', weekday: 'short',
      hour12: false,
    });
    partsFormatters.set(zone, f);
  }
  return f;
}

// An IANA name only: Intl also takes an offset such as „+02:00“, which has no summer time and names no country
const ZONE_SHAPE = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+){0,2}$/;
/** Whether Intl knows this IANA time zone (the browser's own `resolvedOptions().timeZone`) */
function isTimeZone(zone) {
  if (typeof zone !== 'string' || zone.length > 64 || !ZONE_SHAPE.test(zone)) return false;
  try { partsFormatter(zone); return true; } catch { return false; }
}

/** A zone that names a place. `UTC` and `Etc/…` say nothing about where someone lives: Firefox with fingerprinting protection and Tor report `UTC` from Tallinn */
function isPlaceZone(zone) {
  return isTimeZone(zone) && zone.includes('/') && !zone.startsWith('Etc/');
}

/** A moment's calendar parts in `zone`; month is 0-based and weekday 0 is Sunday, as Date has them */
function zoneParts(date, zone = TALLINN_TIME_ZONE) {
  const d = date instanceof Date ? date : date.toDate ? date.toDate() : new Date(date);
  const parts = {};
  for (const { type, value } of partsFormatter(zone).formatToParts(d)) parts[type] = value;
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

function parseOffsetMinutes(offsetLabel) {
  const match = /^GMT([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(offsetLabel || '');
  if (!match) return null;
  const sign = match[1] === '-' ? -1 : 1;
  return sign * ((Number(match[2]) * 60) + Number(match[3] || '0'));
}

const offsetFormatters = new Map();
function zoneOffsetMinutes(date, zone) {
  let f = offsetFormatters.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    offsetFormatters.set(zone, f);
  }
  const parsed = parseOffsetMinutes(f.formatToParts(date).find((part) => part.type === 'timeZoneName')?.value);
  if (parsed !== null) return parsed;
  // „GMT“ alone (London, Lisbon in winter) carries no number: read the offset off the wall clock
  const p = zoneParts(date, zone);
  return Math.round((Date.UTC(p.year, p.month, p.day, p.hour, p.minute, 0) - date.getTime()) / 60000);
}

/**
 * The ISO moment of a wall-clock date and time in `zone`. A time the clock skips in spring throws; a time it passes
 * twice in autumn is the first of the two. The same rules as the Tallinn helper this replaces.
 */
function localDateTimeToIso(dateStr, timeStr, zone = TALLINN_TIME_ZONE) {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr || '');
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr || '');
  if (!dateMatch || !timeMatch) throw new Error('Invalid local date/time');
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const wallClockUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);

  let resolvedMs = wallClockUtcMs;
  for (let i = 0; i < 4; i += 1) {
    const nextMs = wallClockUtcMs - (zoneOffsetMinutes(new Date(resolvedMs), zone) * 60 * 1000);
    if (nextMs === resolvedMs) break;
    resolvedMs = nextMs;
  }
  const candidates = Array.from(new Set([resolvedMs, resolvedMs - 3600000, resolvedMs + 3600000]))
    .filter((ms) => {
      const p = zoneParts(new Date(ms), zone);
      return p.year === year && p.month === month - 1 && p.day === day && p.hour === hour && p.minute === minute;
    })
    .sort((a, b) => a - b);
  if (candidates.length === 0) throw new Error('Invalid local time');
  return new Date(candidates[0]).toISOString();
}

/**
 * The first moment of a local day, for the lower bound of a query. Some zones skip midnight itself on their spring day
 * (Atlantic/Azores on 29.3.2026, also Cairo, Havana, Santiago and Beirut): that day starts when the clock jumps, the
 * minute after the day before ends. In Tallinn midnight always exists, so this is its 00:00.
 */
function localDayStartIso(dateStr, zone = TALLINN_TIME_ZONE) {
  try {
    return localDateTimeToIso(dateStr, '00:00', zone);
  } catch (e) {
    const day = parseDateStr(dateStr);
    if (!day) throw e;
    return new Date(Date.parse(localDateTimeToIso(toDateStr(addDays(day, -1)), '23:59', zone)) + 60000).toISOString();
  }
}

/** YYYY-MM-DD of a moment in `zone` */
function localDateStr(date, zone = TALLINN_TIME_ZONE) {
  const p = zoneParts(date, zone);
  return `${p.year}-${String(p.month + 1).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/** Today in `zone`, moved by `offsetDays`, as YYYY-MM-DD */
function localTodayStr(zone = TALLINN_TIME_ZONE, offsetDays = 0, now = new Date()) {
  const p = zoneParts(now, zone);
  return toDateStr(addDays(new Date(Date.UTC(p.year, p.month, p.day, 12)), offsetDays));
}

/** „20261215T110000“: the wall clock of a moment for an .ics DTSTART;TZID line */
function icsLocalTime(date, zone = TALLINN_TIME_ZONE) {
  const p = zoneParts(date, zone);
  const pad = (n) => String(n).padStart(2, '0');
  return `${String(p.year).padStart(4, '0')}${pad(p.month + 1)}${pad(p.day)}T${pad(p.hour)}${pad(p.minute)}00`;
}

/** The time zone of a desk or a home: its own when it has a valid one, else Europe/Tallinn */
function zoneOf(x) {
  return x && isTimeZone(x.timeZone) ? x.timeZone : TALLINN_TIME_ZONE;
}

/** A stored country wins, '' included; nothing stored at all is Estonia; a zone alone names the country it is in */
function countryOf(x) {
  if (x && typeof x.country === 'string' && /^([A-Z]{2})?$/.test(x.country)) return x.country;
  if (!x || !x.timeZone) return 'EE';
  return countryOfZone(x.timeZone);
}

/**
 * The home's own zone, never its desk's: mail, the resident app and the night jobs must all count the same day.
 * A desk shows its homes in its own zone, which is the home's zone whenever the desk brought the home.
 */
const homeZone = (order) => zoneOf(order);
const homeCountry = (order) => countryOf(order);

/**
 * The language a new client's mail comes in until the desk picks another: Estonian in Estonia, English in the US and
 * the UK, where most families speak it whatever their housekeeper speaks, elsewhere the desk's own (Marko 9. and 23.12.2026).
 */
function clientLang(provider) {
  const country = countryOf(provider);
  if (country === 'EE') return 'et';
  return country === 'US' || country === 'GB' ? 'en' : langOf(provider);
}

/**
 * Zone and country a home takes from a desk: only a home that has none yet and no desk in any role, from a desk that has
 * a zone. An Estonian home from before (no fields) is never moved to another zone by a desk from abroad joining it.
 * Evaluate it on the home as it was before this desk is tied.
 */
function homeZonePatch(order, provider) {
  const o = order || {};
  if (o.timeZone) return {};
  if (Object.values(SERVICE_CATEGORIES).some((def) => o[def.orderField])) return {};
  if (!provider || !isTimeZone(provider.timeZone)) return {};
  return { timeZone: provider.timeZone, country: countryOf(provider) };
}

const LIVE_VISIT = new Set(['scheduled', 'confirmed']);

/**
 * One morning push per provider who has a live visit on `today` (YYYY-MM-DD).
 * `count` is distinct homes. A visit without an order still counts as its own
 * home. The result is only provider id and count — no access note, no address.
 */
function morningRecipients(visits, today) {
  const day = String(today || '');
  const homes = new Map();
  let loose = 0;
  for (const v of Array.isArray(visits) ? visits : []) {
    if (!v || !LIVE_VISIT.has(v.status)) continue;
    const providerId = String(v.providerId || '').trim();
    if (!providerId || v.date !== day) continue;
    const orderId = String(v.orderId || '').trim();
    const id = String(v.id || '').trim();
    let home = orderId;
    if (!home && id) home = `visit:${id}`;
    if (!home) {
      loose += 1;
      home = `visit:#${loose}`;
    }
    if (!homes.has(providerId)) homes.set(providerId, new Set());
    homes.get(providerId).add(home);
  }
  return [...homes.entries()]
    .map(([providerId, set]) => ({ providerId, count: set.size }))
    .sort((a, b) => (a.providerId < b.providerId ? -1 : a.providerId > b.providerId ? 1 : 0));
}

// ------------------------------------------------------------
// Hourly night jobs in each home's and desk's own time (docs/plaanid/2026-12-09-rahvusvaheline-vundament.md, lõik 3).
// Every job runs each hour and these say what is due in this hour. A run that hits its time limit leaves the rest
// unmarked, so the next hour finishes it, and a marker (reminderSent, scheduleRunFor, morningPushFor) keeps a second
// run from sending anything again.
// ------------------------------------------------------------

/**
 * Marko's question 1: a visit added or moved to tomorrow after 08:00 also gets its reminder, until 21:00. Until he
 * answers it is no, so the same visits are reminded as before the hourly job.
 */
const REMINDER_LATE = false;
const REMINDER_FROM_HOUR = 8;
const REMINDER_UNTIL_HOUR = 21;
const SCHEDULE_FROM_HOUR = 7;
const MORNING_HOUR = 7;

function msOf(v) {
  if (v == null) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  const ms = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * When a visit started waiting for its reminder. A visit from before reminderArmedAt existed has its last move or
 * its creation; one with neither is old and counts as waiting long ago.
 */
function reminderArmedMs(booking) {
  const b = booking || {};
  return msOf(b.reminderArmedAt) ?? msOf(b.rescheduledAt) ?? msOf(b.createdAt);
}

/**
 * The day-before reminder is due when the visit is on the home's tomorrow and the home's clock is between 08:00 and
 * 20:59. The reminder letter says „homme“, so a visit before 08:00 is reminded the day before too, not two days ahead.
 * A visit that started waiting after today's 08:00 waits for `late` (question 1); one that waited at 08:00 is still
 * due at 09:00 when the 08:00 run ran out of time.
 */
function reminderDue({ visitMs, zone, nowMs, armedMs, late = REMINDER_LATE }) {
  const z = zone || TALLINN_TIME_ZONE;
  const now = new Date(nowMs);
  const clock = zoneParts(now, z);
  if (clock.hour < REMINDER_FROM_HOUR || clock.hour >= REMINDER_UNTIL_HOUR) return false;
  if (!Number.isFinite(visitMs) || localDateStr(new Date(visitMs), z) !== localTodayStr(z, 1, now)) return false;
  if (late || armedMs == null) return true;
  const armed = zoneParts(new Date(armedMs), z);
  const armedDay = localDateStr(new Date(armedMs), z);
  const today = localTodayStr(z, 0, now);
  return armedDay < today || (armedDay === today && armed.hour < REMINDER_FROM_HOUR);
}

/** A home tops up its schedule once a day, in the first hourly run at or after its own 07:00 */
function scheduleDue({ zone, lastRunFor, nowMs }) {
  const z = zone || TALLINN_TIME_ZONE;
  const now = new Date(nowMs);
  if (zoneParts(now, z).hour < SCHEDULE_FROM_HOUR) return false;
  return !(lastRunFor && String(lastRunFor) >= localTodayStr(z, 0, now));
}

/**
 * A desk's morning push goes only in its own 07:00 hour, as it did at 07:00 Tallinn: a later hour would also push a
 * desk whose first visit of the day was added later in the morning.
 */
function morningDue({ zone, morningPushFor, nowMs }) {
  const z = zone || TALLINN_TIME_ZONE;
  const now = new Date(nowMs);
  return zoneParts(now, z).hour === MORNING_HOUR && morningPushFor !== localTodayStr(z, 0, now);
}

/**
 * Whether an upkeep reminder to a home or a desk goes in this run. The Monday job runs at 08:00 Tallinn, the middle of
 * the night in the US, so a US home or desk is left to the hourly run (`hourly`) that meets its own Monday 08:00.
 */
function upkeepTurn({ country, zone, hourly, nowMs }) {
  if (country !== 'US') return !hourly;
  if (!hourly) return false;
  const p = zoneParts(new Date(nowMs), zone);
  return p.weekday === 1 && p.hour === 8;
}

/** Whether it is Monday 08:00 anywhere in the US: the hourly run reads the homes' upkeep only then */
const US_ZONES = Object.keys(ZONE_COUNTRY).filter((z) => ZONE_COUNTRY[z] === 'US');
function usUpkeepHour(nowMs) {
  return US_ZONES.some((zone) => upkeepTurn({ country: 'US', zone, hourly: true, nowMs }));
}

/**
 * Homes grouped by the desk that runs their schedule, in the order given. One desk's homes run one after another:
 * two of them at once could both find the same free hour (findConflicts) and both take it. A home without a desk is
 * a group of its own.
 */
function scheduleGroups(homes) {
  const groups = new Map();
  for (const h of Array.isArray(homes) ? homes : []) {
    const key = String(h && h.providerId || '').trim() || `home:${h && h.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(h);
  }
  return [...groups.values()];
}

/**
 * Runs `work` over every item of every group: at most `concurrency` groups at once, a group's items one after
 * another, and nothing new started once `clock()` reaches `stopAtMs`. What was not started is left for the next hour.
 * A failing item is counted and the rest go on.
 */
async function runGroups(groups, work, { concurrency = 1, stopAtMs = Infinity, clock = Date.now } = {}) {
  const list = Array.isArray(groups) ? groups : [];
  let next = 0; let done = 0; let failed = 0; let left = 0;
  const lane = async () => {
    while (next < list.length) {
      const group = list[next];
      next += 1;
      for (let i = 0; i < group.length; i += 1) {
        if (clock() >= stopAtMs) { left += group.length - i; break; }
        try { await work(group[i]); done += 1; } catch (e) { failed += 1; }
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, list.length)) }, lane));
  return { done, failed, left };
}

// Resend answers 429 when a letter was not taken, so it is safe to send again. A 5xx may have sent it already: only a
// request with an Idempotency-Key can be repeated then. Any other 4xx will fail the same way again.
const MAIL_RETRY_DELAYS_MS = [1000, 3000];
function mailRetry({ status, idempotent = false } = {}) {
  const s = Number(status);
  if (s === 429) return true;
  return s >= 500 && s < 600 && Boolean(idempotent);
}

// ------------------------------------------------------------
// Misc
// ------------------------------------------------------------

const ORDER_SIZES = ['small', 'medium', 'large'];
const SIZE_DEFAULT_DURATION = { small: 120, medium: 180, large: 240 };

function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && bStart < aEnd;
}

// ------------------------------------------------------------
// Away periods ("oleme eemal") — customer is not home, no visits
// ------------------------------------------------------------

const MAX_AWAY_PERIODS = 6;
const MAX_AWAY_DAYS = 180;

/**
 * Validate an away period. `todayStr` is the Tallinn date (YYYY-MM-DD).
 * Returns { period } or { error }.
 */
function sanitizeAwayPeriod(input, todayStr, existing = []) {
  // The error is { et, en, ru }: the desk and the resident app each show the reader's language
  const noDates = { error: { et: 'Vali algus- ja lõppkuupäev', en: 'Choose the start and end date', ru: 'Выберите дату начала и окончания', es: 'Elige la fecha de inicio y la de fin' } };
  if (!input || typeof input !== 'object') return noDates;
  const from = String(input.from || '');
  const to = String(input.to || from);
  const f = parseDateStr(from);
  const tt = parseDateStr(to);
  if (!f || !tt) return noDates;
  if (to < from) return { error: { et: 'Lõppkuupäev ei saa olla enne algust', en: 'The end date cannot be before the start', ru: 'Дата окончания не может быть раньше начала', es: 'La fecha de fin no puede ser anterior a la de inicio' } };
  if (to < todayStr) return { error: { et: 'See aeg on juba möödas', en: 'This time has already passed', ru: 'Это время уже прошло', es: 'Esas fechas ya han pasado' } };
  if ((tt - f) / 86400000 > MAX_AWAY_DAYS) return { error: { et: `Eemalolek võib kesta kuni ${MAX_AWAY_DAYS} päeva`, en: `An away period can last up to ${MAX_AWAY_DAYS} days`, ru: `Отсутствие может длиться до ${MAX_AWAY_DAYS} дней`, es: `Una ausencia puede durar hasta ${MAX_AWAY_DAYS} días` } };
  const live = (existing || []).filter((p) => p.to >= todayStr);
  if (live.length >= MAX_AWAY_PERIODS) return { error: { et: `Korraga võib kirjas olla kuni ${MAX_AWAY_PERIODS} eemalolekut`, en: `You can have up to ${MAX_AWAY_PERIODS} away periods at a time`, ru: `Одновременно можно указать до ${MAX_AWAY_PERIODS} периодов отсутствия`, es: `Puedes tener hasta ${MAX_AWAY_PERIODS} ausencias anotadas a la vez` } };
  if (live.some((p) => p.from <= to && from <= p.to)) return { error: { et: 'See aeg kattub teise eemalolekuga', en: 'This time overlaps another away period', ru: 'Это время пересекается с другим периодом отсутствия', es: 'Esas fechas coinciden con otra ausencia' } };
  return {
    period: {
      id: randomId(),
      from,
      to,
      note: String(input.note || '').trim().slice(0, 300),
    },
  };
}

function isDateAway(awayPeriods, dateStr) {
  return (awayPeriods || []).some((p) => p.from <= dateStr && dateStr <= p.to);
}

/** Periods that have not ended yet, soonest first */
function liveAwayPeriods(awayPeriods, todayStr) {
  return (awayPeriods || []).filter((p) => p.to >= todayStr).sort((a, b) => (a.from < b.from ? -1 : 1));
}

/**
 * Does this extra go together with that visit, on one card with one „Tehtud“? On a clean: that day's flowers (the
 * cleaner buys them) and any extra at the same start, e.g. windows. On an ordered extra: only the flowers ordered
 * with it. `date` and `time` are the home's own calendar.
 */
function ridesWith(extra, visit) {
  if (!extra || !visit || extra.id === visit.id || extra.kind !== 'extra') return false;
  if (extra.orderId !== visit.orderId || extra.providerId !== visit.providerId || extra.date !== visit.date) return false;
  const flowers = extra.serviceId === 'flowers';
  if (visit.kind === 'extra') return flowers && visit.serviceId !== 'flowers' && Boolean(extra.requestId) && extra.requestId === visit.requestId;
  return flowers || extra.time === visit.time;
}

/**
 * Move live visits that fall inside an away window to the first day after it.
 * Same clock time. Two homes at the same time land on different days. An extra lands on the day of the visit it goes
 * with (`with` names it), whatever is free.
 * visits: [{ id, orderId, date, time, status, kind, serviceId, requestId, providerId }]
 */
function postponeVisits(visits, from, to) {
  const end = parseDateStr(to);
  const start = parseDateStr(from);
  if (!start || !end || to < from) return [];
  const firstBack = toDateStr(addDays(end, 1));
  const taken = new Set();
  const inside = (visits || [])
    .filter((v) => v && v.date >= from && v.date <= to && ['scheduled', 'confirmed'].includes(v.status || 'scheduled'))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.time || '').localeCompare(String(b.time || ''))));
  // The clean before an ordered extra: flowers on a day with both go with the clean
  const hostOf = (v) => inside.find((o) => o.kind !== 'extra' && ridesWith(v, o)) || inside.find((o) => ridesWith(v, o));
  const dayOf = new Map();
  for (const v of inside.filter((o) => !hostOf(o))) {
    const time = String(v.time || '');
    let date = firstBack;
    let guard = 0;
    while (taken.has(`${date}|${time}`) && guard < 30) {
      date = toDateStr(addDays(parseDateStr(date), 1));
      guard += 1;
    }
    taken.add(`${date}|${time}`);
    dayOf.set(v, date);
  }
  return inside.map((v) => {
    const host = hostOf(v);
    return {
      id: String(v.id || ''),
      orderId: String(v.orderId || ''),
      from: v.date,
      to: dayOf.get(host || v),
      time: String(v.time || ''),
      ...(host ? { with: String(host.id || '') } : {}),
    };
  });
}

// ============================================================
// Kodu hooldusrütm — recurring upkeep the household should not have to remember
// ============================================================

/**
 * Suggested upkeep items. `serviceId` links to the catalogue entry that gets it done when the
 * household would rather order than DIY; `homeTypes` narrows suggestions (house-only items).
 * `countries` keeps an item to the countries it belongs to: floor heating, heat pumps, gutters, the chimney sweep and
 * the new-build warranty are Nordic upkeep (plan 2026-12-09-rahvusvaheline-vundament.md, lõik 5.1).
 */
const MAINTENANCE_CATALOGUE = [
  { id: 'vent-filters', name: { et: 'Ventilatsiooni filtrid', en: 'Ventilation filters', ru: 'Фильтры вентиляции', es: 'Filtros de ventilación' }, hint: { et: 'Vaheta või pese filtrid. Must filter annab kehva õhu ja suurema elektriarve.', en: 'Replace or wash the filters. A dirty filter means poor air and a higher electricity bill.', ru: 'Замените или промойте фильтры. Грязный фильтр даёт плохой воздух и больший счёт за электричество.', es: 'Cambia o lava los filtros. Un filtro sucio empeora el aire y sube la factura de electricidad.' }, intervalMonths: 6, serviceId: 'vent-filters', homeTypes: ['apartment', 'house'], byProvider: false },
  // New-build home: what the developer's after-sales team wants the owner to keep an eye on
  { id: 'warranty-inspection', name: { et: 'Garantiiülevaatus', en: 'Warranty inspection', ru: 'Гарантийный осмотр', es: 'Revisión de garantía' }, hint: { et: 'Enne 1. ja 2. aasta lõppu. Kõik puudused lähevad ühte akti.', en: 'Before the end of year 1 and year 2. All defects go into one report.', ru: 'До конца 1-го и 2-го года. Все недостатки попадают в один акт.', es: 'Antes de que terminen el primer y el segundo año. Todos los defectos van en un solo informe.' }, intervalMonths: 12, serviceId: 'warranty-inspection', homeTypes: ['apartment', 'house'], countries: ['EE'] },
  { id: 'floor-heating', name: { et: 'Põrandakütte termostaadid', en: 'Floor-heating thermostats', ru: 'Термостаты тёплого пола', es: 'Termostatos del suelo radiante' }, hint: { et: 'Vaata enne kütteperioodi režiimid ja ajakavad üle. Tehnik teeb koos filtritega.', en: 'Check the modes and schedules before the heating season. The technician does it together with the filters.', ru: 'Проверьте режимы и расписание перед отопительным сезоном. Техник делает это вместе с фильтрами.', es: 'Revisa los modos y los horarios antes de la temporada de calefacción. El técnico lo hace junto con los filtros.' }, intervalMonths: 12, serviceId: 'vent-filters', homeTypes: ['apartment', 'house'], countries: ['EE'] },
  { id: 'sealant-check', name: { et: 'Silikoonvuukide kontroll', en: 'Silicone seal check', ru: 'Проверка силиконовых швов', es: 'Revisión de las juntas de silicona' }, hint: { et: 'Vannituba ja köök: pragunenud vuuk laseb vett läbi. Garantiiajal parandab ehitaja, hiljem tehnik.', en: 'Bathroom and kitchen: a cracked seal lets water through. The builder fixes it under warranty, the technician after that.', ru: 'Ванная и кухня: треснувший шов пропускает воду. По гарантии чинит застройщик, после гарантии техник.', es: 'Baño y cocina: una junta agrietada deja pasar el agua. Durante la garantía la repara la constructora; después, un técnico.' }, intervalMonths: 12, serviceId: 'warranty-claim', homeTypes: ['apartment', 'house', 'summer'], countries: ['EE'] },
  { id: 'washer-service', name: { et: 'Pesumasina hooldus', en: 'Washing machine service', ru: 'Обслуживание стиральной машины', es: 'Mantenimiento de la lavadora' }, hint: { et: 'Puhasta filter ja tihend, käivita tühi 90° programm.', en: 'Clean the filter and seal, run an empty 90° cycle.', ru: 'Очистите фильтр и уплотнитель, запустите пустую программу 90°.', es: 'Limpia el filtro y la goma de la puerta, y pon un programa en vacío a 90°.' }, intervalMonths: 3, serviceId: 'appliance-care', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'dishwasher-filter', name: { et: 'Nõudepesumasina filter', en: 'Dishwasher filter', ru: 'Фильтр посудомоечной машины', es: 'Filtro del lavavajillas' }, hint: { et: 'Loputa filter ja pihustid, kontrolli soola ja loputusvahendit.', en: 'Rinse the filter and spray arms, check the salt and rinse aid.', ru: 'Промойте фильтр и разбрызгиватели, проверьте соль и ополаскиватель.', es: 'Enjuaga el filtro y los brazos aspersores, y revisa la sal y el abrillantador.' }, intervalMonths: 1, serviceId: 'appliance-care', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'hood-filter', name: { et: 'Pliidikubu filter', en: 'Range hood filter', ru: 'Фильтр вытяжки', es: 'Filtro de la campana' }, hint: { et: 'Pese metallfilter nõudepesumasinas, vaheta süsinikfilter.', en: 'Wash the metal filter in the dishwasher, replace the carbon filter.', ru: 'Промойте металлический фильтр в посудомоечной машине, замените угольный фильтр.', es: 'Lava el filtro metálico en el lavavajillas y cambia el filtro de carbón.' }, intervalMonths: 3, serviceId: 'appliance-care', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'mattress', name: { et: 'Madratsi pööramine', en: 'Mattress turning', ru: 'Переворот матраса', es: 'Dar la vuelta al colchón' }, hint: { et: 'Pööra madrats koos voodipesu vahetusega.', en: 'Turn the mattress when you change the linen.', ru: 'Переверните матрас при смене белья.', es: 'Dale la vuelta al colchón cuando cambies las sábanas.' }, intervalMonths: 6, serviceId: 'linens', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'smoke-detector', name: { et: 'Suitsuanduri kontroll', en: 'Smoke detector check', ru: 'Проверка дымового датчика', es: 'Revisión del detector de humo' }, hint: { et: 'Vajuta testnuppu ja vaheta patarei. Anduri enda vaheta iga 10 aasta järel.', en: 'Press the test button and replace the battery. Replace the detector itself every 10 years.', ru: 'Нажмите кнопку теста и замените батарейку. Сам датчик меняйте каждые 10 лет.', es: 'Pulsa el botón de prueba y cambia la pila. El detector, cámbialo cada 10 años.' }, intervalMonths: 12, serviceId: 'small-repairs', homeTypes: ['apartment', 'house', 'summer'] },
  { id: 'heat-pump', name: { et: 'Soojuspumba filtrid', en: 'Heat pump filters', ru: 'Фильтры теплового насоса', es: 'Filtros de la bomba de calor' }, hint: { et: 'Pese siseosa filtrid, puhasta välisosa lehtedest.', en: 'Wash the indoor unit filters, clear the outdoor unit of leaves.', ru: 'Промойте фильтры внутреннего блока, очистите наружный блок от листьев.', es: 'Lava los filtros de la unidad interior y quita las hojas de la unidad exterior.' }, intervalMonths: 3, serviceId: 'small-repairs', homeTypes: ['house', 'summer'], countries: ['EE'] },
  { id: 'boiler', name: { et: 'Boileri ja veesüsteemi kontroll', en: 'Water heater and plumbing check', ru: 'Проверка бойлера и водопровода', es: 'Revisión del calentador de agua y las tuberías' }, hint: { et: 'Kontrolli kaitseklappi, anoodi, lekkeid ja segisteid.', en: 'Check the safety valve, anode, leaks and taps.', ru: 'Проверьте предохранительный клапан, анод, протечки и смесители.', es: 'Revisa la válvula de seguridad, el ánodo, las fugas y los grifos.' }, intervalMonths: 24, serviceId: 'small-repairs', homeTypes: ['house', 'summer'] },
  { id: 'deep-clean', name: { et: 'Süvapuhastus', en: 'Deep clean', ru: 'Генеральная уборка', es: 'Limpieza a fondo' }, hint: { et: 'Mööbli alt, vaibad, radiaatorid, lambid. Kõik, mida tavakoristus ei kata.', en: 'Under furniture, rugs, radiators, lamps. Everything a regular clean does not cover.', ru: 'Под мебелью, ковры, радиаторы, лампы. Всё, что не входит в обычную уборку.', es: 'Debajo de los muebles, alfombras, radiadores, lámparas. Todo lo que no cubre la limpieza habitual.' }, intervalMonths: 6, serviceId: 'deep-clean', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'windows', name: { et: 'Aknad ja rõdu', en: 'Windows and balcony', ru: 'Окна и балкон', es: 'Ventanas y balcón' }, hint: { et: 'Kevadel ja sügisel: aknad seest, rõdu põrand ja klaasid, rõdu äravool puhtaks.', en: 'In spring and autumn: windows from inside, balcony floor and glass, balcony drain cleared.', ru: 'Весной и осенью: окна изнутри, пол и стёкла балкона, чистый слив балкона.', es: 'En primavera y otoño: ventanas por dentro, suelo y cristales del balcón, y su desagüe limpio.' }, intervalMonths: 6, serviceId: 'windows', homeTypes: ['apartment', 'house', 'summer'], byProvider: true },
  { id: 'gutters', name: { et: 'Vihmaveerennid', en: 'Gutters', ru: 'Водостоки', es: 'Canalones' }, hint: { et: 'Võta lehed välja enne külmi ja kontrolli äravoolu.', en: 'Take the leaves out before the frost and check the downpipes.', ru: 'Уберите листья до морозов и проверьте водосточные трубы.', es: 'Saca las hojas antes de las heladas y revisa el desagüe.' }, intervalMonths: 12, serviceId: 'seasonal-garden', homeTypes: ['house', 'summer'], countries: ['EE'] },
  { id: 'chimney', name: { et: 'Korstnapühkija', en: 'Chimney sweep', ru: 'Трубочист', es: 'Deshollinador' }, hint: { et: 'Kord aastas, kui on ahi, kamin või katel.', en: 'Once a year if you have a stove, fireplace or boiler.', ru: 'Раз в год, если есть печь, камин или котёл.', es: 'Una vez al año si tienes estufa, chimenea o caldera.' }, intervalMonths: 12, serviceId: 'other', homeTypes: ['house', 'summer'], countries: ['EE'] },
];
const MAINTENANCE_BY_ID = Object.fromEntries(MAINTENANCE_CATALOGUE.map((m) => [m.id, m]));

/** The upkeep offered in `country` (homeCountry or countryOf): a home or desk from before is 'EE' and gets every item */
function maintenanceCatalogueFor(country) {
  return MAINTENANCE_CATALOGUE.filter((m) => !m.countries || m.countries.includes(country));
}
const MAX_MAINTENANCE_ITEMS = 30;
const MAINTENANCE_INTERVALS = [1, 2, 3, 6, 12, 24];
const HOME_TYPES = ['apartment', 'house', 'summer'];

function addMonths(d, n) {
  const x = new Date(d.getTime());
  const day = x.getUTCDate();
  x.setUTCDate(1);
  x.setUTCMonth(x.getUTCMonth() + n);
  const last = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate();
  x.setUTCDate(Math.min(day, last));
  return x;
}

/**
 * Build a maintenance item from user input. Either `catalogId` (suggestion) or a custom `name`.
 * `lastDoneAt` is optional: with it the next due date rolls forward by the interval; without a known
 * last date the item is due today, so the household ticks it off once and the rhythm starts clean.
 * `startsAt` (YYYY-MM-DD, today or later) sets the first due date when nothing has been done yet —
 * used when a housekeeper adds a service at the moment she brings a home on, so it does not land as overdue.
 * Returns { item } or { error }.
 */
function sanitizeMaintenanceItem(input, todayStr) {
  if (!input || typeof input !== 'object') return { error: CHECK_ERR.jobName };
  const cat = input.catalogId ? MAINTENANCE_BY_ID[String(input.catalogId)] : null;
  if (input.catalogId && !cat) return { error: CHECK_ERR.jobUnknown };
  const name = String(input.name || '').trim().slice(0, 80);
  if (!cat && name.length < 2) return { error: CHECK_ERR.jobName };
  const intervalMonths = Number(input.intervalMonths || cat?.intervalMonths || 6);
  if (!MAINTENANCE_INTERVALS.includes(intervalMonths)) return { error: CHECK_ERR.interval };
  let lastDoneAt = null;
  if (input.lastDoneAt) {
    const d = parseDateStr(input.lastDoneAt);
    if (!d) return { error: CHECK_ERR.date };
    if (input.lastDoneAt > todayStr) return { error: CHECK_ERR.future };
    lastDoneAt = input.lastDoneAt;
  }
  let nextDueAt = todayStr;
  if (lastDoneAt) {
    nextDueAt = toDateStr(addMonths(parseDateStr(lastDoneAt), intervalMonths));
  } else if (input.startsAt) {
    const start = parseDateStr(input.startsAt);
    if (!start) return { error: CHECK_ERR.date };
    if (input.startsAt < todayStr) return { error: CHECK_ERR.past };
    nextDueAt = input.startsAt;
  }
  return {
    item: {
      id: randomId(),
      catalogId: cat ? cat.id : null,
      name: cat ? null : name,
      intervalMonths,
      lastDoneAt,
      nextDueAt,
      serviceId: cat ? cat.serviceId : (input.serviceId && String(input.serviceId)) || null,
      note: String(input.note || '').trim().slice(0, 200),
      // 'home' = the household does it and gets the reminder; 'provider' = the housekeeper does it as part of
      // her service, she gets the reminder and the household gets told when it is done
      doneBy: input.doneBy === 'provider' ? 'provider' : 'home',
      remindedFor: null,
    },
  };
}

/** Mark done on `dateStr` (defaults to today) → next due rolls forward from that date */
function completeMaintenanceItem(item, dateStr, todayStr) {
  const when = dateStr && parseDateStr(dateStr) ? dateStr : todayStr;
  if (when > todayStr) return { error: CHECK_ERR.future };
  return { item: { ...item, lastDoneAt: when, nextDueAt: toDateStr(addMonths(parseDateStr(when), item.intervalMonths)), remindedFor: null } };
}

function maintenanceName(item, lang) {
  const cat = item.catalogId ? MAINTENANCE_BY_ID[item.catalogId] : null;
  return cat ? pick(cat.name, lang) : (item.name || '');
}

/** 'overdue' | 'due' (within 14 days) | 'ok' */
function maintenanceState(item, todayStr) {
  if (item.nextDueAt < todayStr) return 'overdue';
  const soon = toDateStr(addDays(parseDateStr(todayStr), 14));
  return item.nextDueAt <= soon ? 'due' : 'ok';
}

/** Earliest due date across items, for the daily reminder query (flat field on the order) */
function maintenanceNextDue(items) {
  return (items || []).reduce((m, it) => (m === null || it.nextDueAt < m ? it.nextDueAt : m), null);
}

// ============================================================
// Provider plans — what the desk costs, stated up front
// ============================================================

/**
 * Month to month, cancel any time, the household never pays. `homes` = active homes on the desk (null = no cap).
 * Paid plans are Stripe subscriptions created on demand by lookup key, so no dashboard setup is needed.
 */
const PROVIDER_PLANS = {
  free: { id: 'free', name: 'Tasuta', names: { et: 'Tasuta', en: 'Free', ru: 'Бесплатно', es: 'Gratis' }, price: 0, homes: 5, lookupKey: null, blurb: { et: 'Kuni 5 kodu. Kõik võimalused, ajapiiranguta.', en: 'Up to 5 homes. Every feature, no time limit.', ru: 'До 5 домов. Все возможности, без ограничения по времени.', es: 'Hasta 5 casas. Todas las funciones, sin límite de tiempo.' } },
  // A new lookup key (Marko 9.12.2026): Stripe still holds the old 19 € price under the old key, and checkout would find it
  pro: { id: 'pro', name: 'Pro', names: { et: 'Pro', en: 'Pro', ru: 'Pro', es: 'Pro' }, price: 9, homes: null, lookupKey: 'sukoda_provider_pro9_monthly', blurb: { et: 'Piiramatult kodusid. Lõpeta igal ajal.', en: 'Unlimited homes. Cancel any time.', ru: 'Без ограничения числа домов. Отмена в любое время.', es: 'Casas ilimitadas. Cancela cuando quieras.' } },
};
const PLAN_ACTIVE_STATUSES = ['active', 'trialing', 'past_due'];

/** Plans a provider can pick on the desk */
const SELF_SERVE_PLANS = ['free', 'pro'];

/**
 * The plan cards the desk shows. The desk picks its language from `names` and `blurbs` (decision 13 of
 * docs/plaanid/2026-12-02-500-koduhoidjat.md); `name` and `blurb` stay Estonian for a page loaded before that.
 */
function planCards() {
  return SELF_SERVE_PLANS.map((id) => PROVIDER_PLANS[id]).map((p) => ({ id: p.id, name: p.name, names: p.names, price: p.price, homes: p.homes, blurb: p.blurb.et, blurbs: p.blurb }));
}

/**
 * One paid plan per provider. The desk can ask for a payment page again before Stripe's webhook has reached us
 * (a second tab, or back from the payment page), so checkout looks at Stripe first:
 * a live plan subscription on the customer is taken over instead of buying a second one.
 */
function livePlanSubscription(subscriptions) {
  return (subscriptions || []).find((s) => s && s.metadata && s.metadata.kind === 'provider_plan' && PLAN_ACTIVE_STATUSES.includes(s.status)) || null;
}

/** Open payment pages for a plan: the one for the same plan and terms is used again, the others are closed before a new one opens */
function openPlanCheckouts(sessions, planId, terms) {
  const open = (sessions || []).filter((s) => s && s.status === 'open' && s.metadata && s.metadata.kind === 'provider_plan');
  // `terms` is the price and the free month the page was opened with: a page with other terms would charge the wrong thing
  const reuse = open.find((s) => s.metadata.plan === planId && s.metadata.terms === terms && s.url) || null;
  return { reuse, expire: open.filter((s) => s !== reuse) };
}

function subscriptionEnded(sub) { return ['canceled', 'incomplete_expired', 'unpaid'].includes(sub && sub.status); }

/**
 * A change on a subscription the provider's row does not point at must not end the plan: a duplicate that is
 * cancelled at Stripe would otherwise put the desk on Free while the real one still bills.
 */
function subscriptionEndsPlan(provider, sub) {
  if (!subscriptionEnded(sub)) return false;
  return !provider.planSubscriptionId || provider.planSubscriptionId === sub.id;
}

/** The plan that counts right now: a paid plan only while Stripe says the subscription is alive */
function paidPlan(provider) {
  const p = provider?.plan && PROVIDER_PLANS[provider.plan] ? provider.plan : 'free';
  if (p === 'free') return 'free';
  return PLAN_ACTIVE_STATUSES.includes(provider.planStatus) ? p : 'free';
}

/** A free month won by inviting a colleague: the date it lasts to, while it lasts. */
function grantUntil(provider, now = new Date()) {
  const g = provider?.planGrant;
  if (!g || !PROVIDER_PLANS[g.plan] || !parseDateStr(g.until)) return null;
  return g.until >= toDateStr(now) ? g.until : null;
}

/** A free month lifts a free desk; it never lowers a paid plan. */
function effectivePlan(provider, now = new Date()) {
  const paid = paidPlan(provider);
  if (paid !== 'free') return paid;
  return grantUntil(provider, now) ? provider.planGrant.plan : 'free';
}

// One free month of Pro for both sides of a colleague invite (Marko 23.11.2026)
const REFERRAL_PLAN = 'pro';
const REFERRAL_DAYS = 30;
const REFERRAL_CREDIT_CENTS = 900;

/**
 * What one free month means for this desk. A paying desk gets the month as Stripe credit against its next invoice;
 * any other desk gets Pro for 30 days, counted on from a month it already has.
 */
function referralReward(provider, now = new Date()) {
  if (paidPlan(provider) !== 'free' && provider?.stripeCustomerId) return { kind: 'credit', cents: REFERRAL_CREDIT_CENTS };
  const from = parseDateStr(grantUntil(provider, now)) || parseDateStr(toDateStr(now));
  return { kind: 'grant', planGrant: { plan: REFERRAL_PLAN, until: toDateStr(addDays(from, REFERRAL_DAYS)) } };
}

/** The colleague link carries the inviter's invite code. Only a different, active desk can be the inviter. */
function referralInviter(inviter, newEmail) {
  if (!inviter || inviter.status === 'disabled') return null;
  if (normalizeEmail(inviter.email) === normalizeEmail(newEmail)) return null;
  return inviter.id || null;
}
// A household's invite link (Marko 9.12.2026): one person may take it, within 30 days
const INVITE_LINK_DAYS = 30;

/** Whether an invite link can still tie a desk to its home: made by the home's owner, untaken, not older than 30 days */
function linkInviteOpen(inv, now = new Date()) {
  if (!inv || inv.via !== 'link' || !inv.verifiedOwner || !inv.orderId || inv.claimedAt || inv.partnerEmail) return false;
  const made = inv.createdAt && typeof inv.createdAt.toMillis === 'function' ? inv.createdAt.toMillis() : 0;
  return made > 0 && now.getTime() - made <= INVITE_LINK_DAYS * 86400000;
}

function planLimit(planId) {
  const p = PROVIDER_PLANS[planId] || PROVIDER_PLANS.free;
  return p.homes === null ? Infinity : p.homes;
}
/**
 * A request from the App Store or Google Play app (header `X-Sukoda-App: ios|android`). Store rules keep
 * buying a plan out of the app: the app shows the plan and its limit, never a price or a buy button.
 */
function storeApp(value) {
  return ['ios', 'android'].includes(String(value || '').trim().toLowerCase());
}

/** What the desk says at the plan's home limit. On the web it points to a bigger plan, in a store app it only states the limit. */
function planCapMessage(planName, limit, inStore) {
  const base = {
    et: `Paketis „${planName}“ on kuni ${limit} kodu.`,
    // en and ru leave the plan name out, as written when the names were Estonian only; PROVIDER_PLANS has them in every language now
    en: `Your plan includes up to ${limit} homes.`,
    ru: `В вашем тарифе до ${limit} домов.`,
    es: `Tu plan incluye hasta ${limit} casas.`,
  };
  if (inStore) return { error: base, upgrade: false };
  return {
    error: {
      et: `${base.et} Vali Pro, et lisada rohkem.`,
      en: `${base.en} Choose Pro to add more.`,
      ru: `${base.ru} Чтобы добавить ещё, выберите тариф Pro.`,
      es: `${base.es} Elige Pro para añadir más.`,
    },
    upgrade: true,
  };
}

function planByLookupKey(key) {
  return Object.values(PROVIDER_PLANS).find((p) => p.lookupKey && p.lookupKey === key) || null;
}

/** In-app sign-in: a 6-digit code lives 10 minutes; the session lives 90 days and is refreshed on use. */
const SESSION_DAYS = 90;
const LOGIN_CODE_TTL_MS = 10 * 60 * 1000;
const LOGIN_CODE_MAX_ATTEMPTS = 5;

function generateLoginCode(randomInt) {
  const n = Number(randomInt);
  if (!Number.isInteger(n) || n < 0 || n > 999999) return null;
  return String(n).padStart(6, '0');
}

function hashLoginCode(email, code) {
  const crypto = require('crypto');
  const key = `${normalizeEmail(email)}\n${String(code ?? '').trim()}`;
  return crypto.createHash('sha256').update(key).digest('hex');
}

/**
 * Whether a sign-in code may be mailed now. A minute between two mails, so a double press sends one; after five in an
 * hour, ten minutes, as long as the last code is valid. The old fixed ten minutes left a person who had just signed
 * out, or used up their tries, waiting for a mail that never went out. A used code clears `lastSent` (login/verify).
 */
function loginCodeSend(record, now) {
  const ms = (v) => (v && typeof v.toMillis === 'function' ? v.toMillis() : v instanceof Date ? v.getTime() : 0);
  const nowMs = new Date(now).getTime();
  const sameHour = nowMs - ms(record?.hourFrom) < 3600000;
  const inHour = sameHour ? Number(record?.inHour) || 0 : 0;
  const quietMs = inHour >= 5 ? LOGIN_CODE_TTL_MS : 60000;
  if (nowMs - ms(record?.lastSent) < quietMs) return { send: false };
  return { send: true, inHour: inHour + 1, hourFrom: sameHour ? new Date(ms(record.hourFrom)) : new Date(nowMs) };
}

function loginCodeExpiresAt(now, ttlMs = LOGIN_CODE_TTL_MS) {
  return new Date(new Date(now).getTime() + ttlMs);
}

function sessionExpiresAt(now, days = SESSION_DAYS) {
  const d = new Date(now);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

/**
 * The visitor's address for the request limiter: the `hops`-th entry counted from the end of X-Forwarded-For.
 * Whatever a visitor sends in the header stays at its start and every front end appends after it, so only the
 * end cannot be forged; the first entry is anything the visitor wrote. 'unknown' when the header is too short.
 */
function clientAddress(forwardedFor, hops) {
  const list = String(forwardedFor || '').split(',').map((s) => s.trim()).filter(Boolean);
  const n = Number(hops);
  if (!Number.isInteger(n) || n < 1 || list.length < n) return 'unknown';
  return list[list.length - n];
}

/**
 * Check a stored code. `record.expiresAt` is a Date or ISO string.
 * Never returns the code. Reasons: missing, expired, locked, mismatch.
 */
function checkLoginCode({ email, code, record, now }) {
  if (!record || typeof record.codeHash !== 'string' || !record.codeHash) return { ok: false, reason: 'missing' };
  const exp = record.expiresAt instanceof Date ? record.expiresAt : new Date(record.expiresAt);
  if (!Number.isFinite(exp.getTime()) || exp.getTime() <= new Date(now).getTime()) return { ok: false, reason: 'expired' };
  const attempts = Number(record.attempts) || 0;
  if (attempts >= LOGIN_CODE_MAX_ATTEMPTS) return { ok: false, reason: 'locked' };
  const codeStr = String(code ?? '').trim();
  if (!/^\d{6}$/.test(codeStr)) return { ok: false, reason: 'mismatch' };
  if (hashLoginCode(email, codeStr) !== record.codeHash) return { ok: false, reason: 'mismatch' };
  return { ok: true };
}

/**
 * Who a home device session (portalSessions/{hash}) signs in, or null (docs/plaanid/2026-12-10-mobiilirakendus.md,
 * lõik 2). An owner session (owner: true) holds while its address is still the home's owner: a handover, a corrected
 * e-mail or a deleted account ends it with no path having to find it (decision 6). It then gives exactly what the
 * order's single slot gave before: the customer's view, no status asked. A household member must still be listed
 * and the home paid or cancelling.
 */
function portalViewer(session, order, now) {
  if (!session || !order) return null;
  const exp = msOf(session.expiresAt);
  if (exp != null && exp < new Date(now).getTime()) return null;
  if (session.owner === true) {
    const owner = ownerEmail(order);
    if (!owner || normalizeEmail(session.email) !== owner) return null;
    return { email: order.customer?.email || null, name: order.customer?.name || '', primary: true, role: 'owner' };
  }
  const stillMember = (order.contactEmails || []).includes(session.email) || order.customer?.email === session.email;
  if (!stillMember || !['paid', 'cancelling'].includes(order.status)) return null;
  return { email: session.email, name: session.name || '', primary: false, role: viewerRole(order, session.email) };
}

/**
 * App Store and Google Play review: the listed addresses sign in with one fixed code from functions/.env
 * (APP_REVIEW_EMAILS, APP_REVIEW_CODE), no mail. Not set up, or not exactly six digits: null, nothing changes.
 */
function reviewCode(email, cfg) {
  const code = String(cfg?.code || '').trim();
  if (!/^\d{6}$/.test(code)) return null;
  const e = normalizeEmail(email);
  if (!e) return null;
  const list = String(cfg?.emails || '').split(',').map((x) => normalizeEmail(x)).filter(Boolean);
  return list.includes(e) ? code : null;
}

/** The desk's plan-limit mail from the app goes at most once a day: due with no stamp or one 24 h old. */
const PLAN_CAP_MAIL_MS = 24 * 60 * 60 * 1000;
function planCapMailDue(lastAt, nowMs) {
  const last = msOf(lastAt);
  return last == null || nowMs - last >= PLAN_CAP_MAIL_MS;
}

const COMMISSION_RATE = 0.3;
const STRIPE_PERCENT = 0.015;
const STRIPE_FIXED_CENTS = 25;

function ownerKindOf(order) {
  const kind = order?.ownerKind;
  if (kind === 'provider-invited' || kind === 'sukoda' || kind === 'developer') return kind;
  if (order?.source === 'provider' || order?.source === 'invite') return 'provider-invited';
  if (order?.brand?.name || order?.source === 'developer') return 'developer';
  return 'sukoda';
}

function sponsorRemainingCents(sponsor, todayStr) {
  if (!sponsor || typeof sponsor !== 'object') return 0;
  if (sponsor.validUntil && todayStr && String(sponsor.validUntil) < String(todayStr)) return 0;
  const budget = Math.max(0, Math.round(Number(sponsor.budgetCents) || 0));
  const used = Math.max(0, Math.round(Number(sponsor.usedCents) || 0));
  return Math.max(0, budget - used);
}

/**
 * Preview a visit split. Never charges. Stripe's fee comes out of SUKODA's 30% on sent work.
 * A provider's own client pays no commission; if they pay in the app, the card fee comes off the price.
 */
function splitVisitPayment({ priceCents, sponsorCentsAvailable = 0, ownerKind, payInApp = true }) {
  const price = Math.max(0, Math.min(200000, Math.round(Number(priceCents) || 0)));
  const pool = Math.max(0, Math.round(Number(sponsorCentsAvailable) || 0));
  const sponsorCents = Math.min(price, pool);
  const residentCents = price - sponsorCents;
  const invited = ownerKind === 'provider-invited';
  let feeCents = 0;
  let stripeCents = 0;
  if (payInApp && residentCents > 0) {
    stripeCents = Math.round(residentCents * STRIPE_PERCENT) + STRIPE_FIXED_CENTS;
  }
  if (invited) {
    if (stripeCents > price) stripeCents = price;
    return {
      priceCents: price, sponsorCents, residentCents, feeCents: 0, stripeCents,
      providerCents: price - stripeCents, cardRequired: residentCents > 0, charged: false,
    };
  }
  feeCents = Math.round(price * COMMISSION_RATE);
  if (stripeCents > feeCents) stripeCents = feeCents;
  return {
    priceCents: price, sponsorCents, residentCents, feeCents, stripeCents,
    providerCents: price - feeCents, cardRequired: residentCents > 0, charged: false,
  };
}

function earnedCents(rows) {
  return (rows || []).reduce((sum, row) => sum + Math.max(0, Math.round(Number(row?.providerCents) || 0)), 0);
}

/** A price the cleaner typed, such as "45 €" or "45,50". A range or "kokkuleppel" is not a sum. */
function parseEuroCents(value) {
  const text = String(value || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!text) return null;
  if (/alates|from|от|kokkulep|договор|hinnas|included|вцене|в цене/.test(text)) return null;
  const cleaned = text.replace(/€/g, '').replace(/eur$/, '');
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(cleaned)) return null;
  const n = Number(cleaned.replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 10000) return null;
  return Math.round(n * 100);
}

/** What her clients pay her in: dollars in the US, pounds in the UK, euros elsewhere. Pro and card payments stay in euros */
const deskCurrency = (provider) => currencyOf(countryOf(provider));

/** YYYY-MM of a moment in the desk's time zone */
function monthKey(iso, zone = TALLINN_TIME_ZONE) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit' }).format(d).slice(0, 7);
}

function shiftMonthKey(month, delta) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!m) return '';
  const date = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + Number(delta || 0), 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Finished work the cleaner bills herself, grouped by month and home.
 * A typed price adds to the sum. A visit without one stays on the list as agreed.
 * Rows already paid in the app (paymentCents) stay out, so the two money paths do not mix.
 */
function invoiceSummary(rows, options) {
  const months = Array.isArray(options?.months) ? options.months.filter(Boolean) : null;
  const byMonth = new Map();
  const currency = options?.currency || 'EUR';
  for (const row of rows || []) {
    if (!row || row.status !== 'completed') continue;
    if (Number(row.paymentCents) > 0) continue;
    const month = monthKey(row.scheduledAt, options?.zone);
    if (!month) continue;
    if (months && !months.includes(month)) continue;
    const cents = currency === 'EUR' ? parseEuroCents(row.price) : foreignCents(row.price, currency);
    if (!byMonth.has(month)) byMonth.set(month, new Map());
    const homes = byMonth.get(month);
    const key = row.orderId || row.customerName || 'home';
    if (!homes.has(key)) {
      homes.set(key, { orderId: row.orderId || null, customerName: row.customerName || '', lines: [], cents: 0, unpriced: 0, included: 0 });
    }
    const home = homes.get(key);
    if (row.customerName) home.customerName = row.customerName;
    home.lines.push({
      id: row.id || null,
      at: row.scheduledAt,
      name: row.serviceName || '',
      // The same name in every language when it is a catalogue service (haldus.js namesOf), else null
      names: row.serviceNames || null,
      serviceId: row.serviceId || null,
      kind: row.kind || 'regular',
      cents: cents || null,
      price: cents ? String(row.price).trim() : null,
      // A visit for a service she ticked "Hinnas sees" has no price to agree on: it is not an unpriced line
      included: !cents && row.included === true,
    });
    if (cents) home.cents += cents;
    else if (row.included === true) home.included += 1;
    else home.unpriced += 1;
  }
  const order = months || [...byMonth.keys()].sort();
  const out = [];
  for (const month of order) {
    const homes = byMonth.get(month);
    if (!homes) continue;
    const list = [...homes.values()].map((h) => {
      h.lines.sort((a, b) => String(a.at).localeCompare(String(b.at)));
      return h;
    }).sort((a, b) => a.customerName.localeCompare(b.customerName, 'et'));
    out.push({ month, cents: list.reduce((s, h) => s + h.cents, 0), homes: list });
  }
  return { months: out };
}

const RESIDENT_RHYTHMS = new Set(['once', 'weekly', 'biweekly', 'monthly']);

/** A standing clean the resident asked for. Anything else is not a rhythm. */
function residentRhythm(value) {
  return RESIDENT_RHYTHMS.has(value) ? value : null;
}

function earliestBookableDate(todayStr, leadDays) {
  const n = Number(leadDays);
  const days = Number.isInteger(n) && n >= 0 && n <= 60 ? n : 14;
  const today = parseDateStr(todayStr);
  if (!today) return null;
  return toDateStr(addDays(today, days));
}

/** ISO weekday 1–7 for a YYYY-MM-DD string, or 0 if the date is not valid. */
function weekdayOfDateStr(dateStr) {
  const d = parseDateStr(dateStr);
  if (!d) return 0;
  const js = d.getUTCDay();
  return js === 0 ? 7 : js;
}

/**
 * Whether finishRequest may place a visit on preferredDate without the
 * cleaner confirming. Same rules as a manual confirm: working day, hours,
 * notice, not away, not a public holiday.
 */
function canAutoPlaceVisit({ preferredDate, timeWindow, todayStr, availability, awayPeriods, country }) {
  if (!preferredDate || !windowStartTime(timeWindow)) return false;
  const avail = sanitizeAvailability(availability || {});
  const weekday = weekdayOfDateStr(preferredDate);
  if (!weekday || !avail.days.includes(weekday)) return false;
  if (isDateAway(awayPeriods, preferredDate)) return false;
  if (holidayName(preferredDate, country)) return false;
  const earliest = earliestBookableDate(todayStr, avail.leadDays);
  if (earliest && preferredDate < earliest) return false;
  const start = windowStartTime(timeWindow);
  if (start < avail.hours.start || start >= avail.hours.end) return false;
  return true;
}

/** Extra services a cleaner can offer (and price) for her homes. */
const CLEANER_EXTRA_IDS = [
  'windows',
  'deep-clean',
  'fridge-oven',
  'appliance-care',
  'linens',
  'ironing',
  'laundry',
  'rugs',
  'away-care',
  'flowers',
  'extra-clean',
];

function sanitizeAvailability(input) {
  const rawDays = Array.isArray(input?.days) ? input.days : [1, 2, 3, 4, 5];
  const days = [...new Set(rawDays.map((d) => Number(d)).filter((d) => d >= 1 && d <= 7))].sort((a, b) => a - b);
  const lead = Number(input?.leadDays);
  const max = Number(input?.maxPerDay);
  const start = /^\d{2}:\d{2}$/.test(String(input?.hours?.start || '')) ? String(input.hours.start) : '08:00';
  const end = /^\d{2}:\d{2}$/.test(String(input?.hours?.end || '')) ? String(input.hours.end) : '17:00';
  const districts = (Array.isArray(input?.districts) ? input.districts : [])
    .map((s) => String(s || '').trim()).filter(Boolean).slice(0, 12);
  const offeredExtras = Array.isArray(input?.offeredExtras)
    ? [...new Set(input.offeredExtras.map((id) => String(id || '')).filter((id) => CLEANER_EXTRA_IDS.includes(id)))]
    : [...CLEANER_EXTRA_IDS];
  const extraPrices = {};
  if (input?.extraPrices && typeof input.extraPrices === 'object') {
    for (const id of CLEANER_EXTRA_IDS) {
      const val = String(input.extraPrices[id] || '').trim().slice(0, 40);
      if (val) extraPrices[id] = val;
    }
  }
  // "Hinnas sees" rows: offered ones only. The clean is the visit itself and the client picks the flower amount.
  const includedExtras = Array.isArray(input?.includedExtras)
    ? [...new Set(input.includedExtras.map((id) => String(id || '')).filter((id) => offeredExtras.includes(id) && id !== 'extra-clean' && id !== 'flowers'))]
    : [];
  // Services the cleaner names herself ("Triikimine", "Akende pesu rõdult"): own id, name and price
  const ownServices = [];
  for (const row of Array.isArray(input?.ownServices) ? input.ownServices : []) {
    const id = String(row?.id || '');
    const name = String(row?.name || '').trim().slice(0, 60);
    if (!/^own-[a-z0-9]{4,16}$/.test(id) || !name || ownServices.some((x) => x.id === id)) continue;
    // "Hinnas sees" on her own row: the typed price stays stored and hidden, as on a catalogue row
    ownServices.push({ id, name, price: String(row?.price || '').trim().slice(0, 40), ...(row?.included === true ? { included: true } : {}) });
    if (ownServices.length >= 12) break;
  }
  return {
    days: days.length ? days : [1, 2, 3, 4, 5],
    hours: { start, end },
    leadDays: Number.isInteger(lead) ? Math.min(60, Math.max(0, lead)) : 14,
    maxPerDay: Number.isInteger(max) ? Math.min(12, Math.max(1, max)) : 4,
    districts,
    priceNote: String(input?.priceNote || '').trim().slice(0, 240),
    bio: String(input?.bio || '').trim().slice(0, 240),
    openForNewClients: input?.openForNewClients === true,
    offeredExtras,
    extraPrices,
    includedExtras,
    ownServices,
  };
}

/**
 * Safe public directory card for a provider who opted into `openForNewClients`.
 * Exposes objective retention stats (`activeHomes`, `completedVisits`) and never leaks
 * private contact details, tokens or client names before a household connects.
 */
function publicProviderCard(provider, stats = {}) {
  if (!provider || provider.status === 'disabled') return null;
  const avail = sanitizeAvailability(provider.availability || {});
  if (!avail.openForNewClients) return null;
  const services = (Array.isArray(provider.services) && provider.services.length ? provider.services : ['cleaning'])
    .filter((s) => canHoldCategory(s) && s !== 'warranty' && s !== 'building');
  if (!services.length) return null;
  const area = [...new Set([String(provider.city || '').trim(), ...avail.districts].filter(Boolean))].join(', ');
  return {
    id: String(provider.id || ''),
    name: String(provider.name || '').trim(),
    businessName: String(provider.businessName || '').trim(),
    services,
    area,
    bio: avail.bio,
    priceNote: avail.priceNote,
    activeHomes: Math.max(0, Math.trunc(Number(stats.activeHomes) || 0)),
    completedVisits: Math.max(0, Math.trunc(Number(stats.completedVisits) || 0)),
  };
}

function cleanerOffersExtra(availability, serviceId) {
  const id = String(serviceId || '');
  if (!CLEANER_EXTRA_IDS.includes(id)) return true;
  if (!Array.isArray(availability?.offeredExtras)) return true;
  return availability.offeredExtras.includes(id);
}

function cleanerExtraPrice(availability, serviceId) {
  const id = String(serviceId || '');
  if (!availability?.extraPrices || typeof availability.extraPrices !== 'object') return '';
  // A "Hinnas sees" row keeps its typed price stored, so it returns when the tick is removed, but shows none
  if (Array.isArray(availability.includedExtras) && availability.includedExtras.includes(id)) return '';
  return String(availability.extraPrices[id] || '').trim();
}

/** "Hinnas sees" counts only in a home the cleaner brought: she bills it herself and SUKODA charges no card there. */
function cleanerIncludedFor(order, availability, serviceId) {
  if (!serviceId || !providerBroughtHome(order)) return false;
  return Array.isArray(availability?.includedExtras) && availability.includedExtras.includes(String(serviceId));
}

/** The desk's save: a page cached from before "Hinnas sees" sends no includedExtras, so the stored ticks stay instead of being cleared */
function availabilityUpdate(stored, body) {
  return sanitizeAvailability({ includedExtras: stored?.includedExtras, ...(body || {}) });
}

/** The resident's label for a service in the price: the same words for the home's terms and the cleaner's own tick */
const INCLUDED_LABEL = { et: 'Hinnas sees', en: 'Included', ru: 'Включено в цену', es: 'Incluido en el precio' };

/** The cleaner's own "Hinnas sees" for this service in this home, in the resident's language, or null where it does not count */
function cleanerIncludedLabel(order, availability, serviceId, lang) {
  return cleanerIncludedFor(order, availability, serviceId) ? { text: pick(INCLUDED_LABEL, lang), included: true } : null;
}

/** The cleaner's typed prices a resident may receive: a "Hinnas sees" row's hidden price never leaves the desk */
function residentExtraPrices(availability) {
  const out = {};
  for (const id of Object.keys(availability?.extraPrices || {})) {
    const price = cleanerExtraPrice(availability, id);
    if (price) out[id] = price;
  }
  return out;
}

/**
 * Her typed price for a catalogue row, where it counts: a home she brought, which she bills herself.
 * A home that came through SUKODA or a developer pays the guide price by card, so it is shown the guide price (Marko 3.12.2026).
 * Flowers are hers in every home: she buys them and the resident settles with her, never by card (chargeBeforeDispatch).
 */
function cleanerPriceFor(order, availability, serviceId) {
  return serviceId === 'flowers' || providerBroughtHome(order) ? cleanerExtraPrice(availability, serviceId) : '';
}

/** The price a resident reads beside a catalogue row: her price where it counts, else the guide price where this home is shown one */
function residentPriceHint(order, availability, svc, lang, showPrices) {
  return cleanerPriceFor(order, availability, svc?.id) || (showPrices ? pick(svc?.priceHint, lang) || null : null);
}

/**
 * What a resident receives of the cleaner's own pricing: her price line, her catalogue prices and the services she named.
 * Only a home she brought gets prices; a ticked own service gets the "Hinnas sees" label instead of its stored price.
 * The services she named are hers to sell to her own clients: a home that came through SUKODA cannot order them, so it is not shown them.
 */
function residentProviderPrices(order, availability, lang) {
  const mine = providerBroughtHome(order);
  const rows = Array.isArray(availability?.ownServices) ? availability.ownServices : [];
  return {
    priceNote: mine ? String(availability?.priceNote || '') : '',
    extraPrices: Object.fromEntries(Object.keys(residentExtraPrices(availability)).map((id) => [id, cleanerPriceFor(order, availability, id)]).filter(([, price]) => price)),
    ownServices: !mine ? [] : rows.map((o) => (o.included === true
      ? { id: o.id, name: o.name, price: '', priceLabel: { text: pick(INCLUDED_LABEL, lang), included: true } }
      : { id: o.id, name: o.name, price: String(o.price || '') })),
  };
}

/**
 * The price a visit carries when the cleaner places it (confirm, „Lisa visiit“, an offer, the standing schedule). What she
 * typed counts in her own client's home, and for flowers anywhere, because she buys and bills them herself. In a home that
 * came through SUKODA the card took SUKODA's price, so the visit says what was paid and never a second price.
 * A partner of another trade (handyman, garden…) keeps what they type, as before: their final price is not decided here.
 */
function placedPrice(order, request, typed, paidLabel, role = 'cleaning') {
  const r = request || {};
  if (role !== 'cleaning' || providerBroughtHome(order) || r.serviceId === 'flowers') return String(typed || '').trim() || null;
  return r.payment && r.payment.status === 'paid' && paidLabel ? paidLabel : null;
}

/** The price a wish for her own service carries: hers, in a home she brought, unless the row is "Hinnas sees" */
function ownServiceRequestPrice(order, row) {
  if (!row || row.included === true || !providerBroughtHome(order)) return '';
  return String(row.price || '').trim();
}

/**
 * A visit for a wish the home's own cleaner does inside her price: the row she ticked "Hinnas sees", or her own
 * service with the tick. Such a visit carries no price and the month summary says "Hinnas sees" instead of
 * "hind kokkuleppel". A visit with a price is never one: the price the client saw when ordering wins.
 */
function visitIncluded(order, provider, request, price) {
  if (price || !order || !provider || !provider.id || order.providerId !== provider.id) return false;
  const r = request || {};
  if (r.ownService) {
    if (!providerBroughtHome(order)) return false;
    const row = sanitizeAvailability(provider.availability || {}).ownServices.find((x) => x.id === String(r.ownService.id || ''));
    return !!row && row.included === true;
  }
  return cleanerIncludedFor(order, provider.availability, r.serviceId);
}

/** A catalogue description as the resident reads it: the sentence about the price is left out where the service is in the price */
function serviceDescription(svc, lang, included) {
  const text = pick(svc?.description, lang) || '';
  const price = included ? '' : pick(svc?.priceSentence, lang) || '';
  return [text, price].filter(Boolean).join(' ');
}

/**
 * The categories through which a provider holds a home. Flowers are not one: the housekeeper brings them, and a
 * floristId left on an old home gives a shop no access and no wish (docs/plaanid/2026-12-08-lilled-ilma-poeta.md).
 */
const HELD_CATEGORIES = Object.entries(SERVICE_CATEGORIES).filter(([cat]) => cat !== 'flowers');

/** Lower case without diacritics, so the operator's „parnu“ finds „Pärnu“ */
function adminFold(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** What the operator sees of a desk's plan: the plan that counts now and whether Stripe is paid, trying or late */
function adminPlanState(provider, now = new Date()) {
  const paid = paidPlan(provider);
  if (paid !== 'free') {
    const state = { active: 'paying', trialing: 'trial', past_due: 'late' }[provider.planStatus] || 'paying';
    return { plan: paid, state, until: null };
  }
  const until = grantUntil(provider, now);
  return until ? { plan: provider.planGrant.plan, state: 'grant', until } : { plan: 'free', state: 'free', until: null };
}

/**
 * One home in the operator's list, with nothing secret in it. The search text holds what Marko types to find a
 * home (address, names, e-mails, the order id), and holderIds every provider the home counts for, as the plan limit does.
 */
function adminHomeRow(id, order) {
  const o = order || {};
  const holderIds = [...new Set(HELD_CATEGORIES.map(([, def]) => o[def.orderField]).filter(Boolean))];
  const emails = [o.customer?.email, ...(o.contactEmails || [])].filter(Boolean);
  const row = {
    id,
    address: o.customer?.address || '',
    name: o.customer?.name || '',
    housekeeperId: o.providerId || null,
    housekeeperName: o.providerName || '',
    holderIds,
    status: o.status || '',
  };
  row.search = adminFold([id, row.address, row.name, ...emails, row.housekeeperName].join(' '));
  return row;
}

/** How many homes each provider holds in the operator's list */
function adminHomeCounts(rows) {
  const counts = {};
  for (const r of rows) for (const pid of r.holderIds) counts[pid] = (counts[pid] || 0) + 1;
  return counts;
}

/** Whether a provider can be tied to a home through this category: every category except flowers */
function canHoldCategory(cat) {
  return HELD_CATEGORIES.some(([c]) => c === cat);
}

/**
 * Category → providerId for a home. A flower wish goes to the home's cleaner whenever she offers flowers;
 * otherwise nobody takes it.
 */
function resolveServiceRoutes(order, provider) {
  const out = {};
  for (const [cat, def] of Object.entries(SERVICE_CATEGORIES)) {
    out[cat] = cat === 'flowers' ? null : (order && order[def.orderField]) || null;
  }
  if (order?.providerId && cleanerOffersExtra(provider?.availability, 'flowers')) out.flowers = order.providerId;
  return out;
}

/**
 * Whether a requested visit date is allowed. Attaching an extra to an already
 * scheduled visit (`with-visit` or matching an upcoming visit date on the home)
 * bypasses the new-booking notice window (`leadDays`), because the cleaner is
 * already coming to this home on that day.
 */
function isDateAllowedForRequest({ preferredDate, timeWindow, todayStr, leadDays, category, kind, urgent, upcomingVisitDates }) {
  if (!preferredDate || (kind || 'visit') !== 'visit' || urgent) return true;
  if (todayStr && preferredDate < todayStr) return false;
  if (timeWindow === 'with-visit') return true;
  if (Array.isArray(upcomingVisitDates) && upcomingVisitDates.includes(preferredDate)) return true;
  if (category === 'cleaning') {
    const earliest = earliestBookableDate(todayStr, leadDays);
    if (earliest && preferredDate < earliest) return false;
  }
  return true;
}

function visitWindowOpen(scheduledAt, endTime, now, windowMs = 2 * 60 * 60 * 1000) {
  const start = new Date(scheduledAt).getTime();
  const end = new Date(endTime || scheduledAt).getTime();
  if (!Number.isFinite(start)) return false;
  const t = new Date(now).getTime();
  if (!Number.isFinite(t)) return false;
  const close = Number.isFinite(end) ? Math.max(end, start) : start;
  return t >= start - windowMs && t <= close + windowMs;
}

function warrantyUntilDate(handoverAt, months = 24) {
  const start = parseDateStr(handoverAt);
  if (!start) return null;
  const n = Number(months);
  const span = Number.isInteger(n) && n > 0 && n <= 60 ? n : 24;
  return toDateStr(addMonths(start, span));
}

const HANDYMAN_GIFT_IDS = ['small-repairs', 'hang-mount', 'assembly', 'curtains', 'appliance-install'];

/** The spoken gift is one clean and one handyman visit. A later wish of the same kind is not covered. */
function giftSpent(serviceId, usedIds) {
  const used = new Set(Array.isArray(usedIds) ? usedIds.map(String) : []);
  const id = String(serviceId || '');
  if (id === 'extra-clean' || id === 'regular') return used.has('extra-clean') || used.has('regular');
  if (HANDYMAN_GIFT_IDS.includes(id)) return HANDYMAN_GIFT_IDS.some((key) => used.has(key));
  return false;
}

/** A priced visit is written, and the cleaner is told, only after the card charge has succeeded. */
function chargeBeforeDispatch({ ownClient, kind, unpriced, cardRequired, residentCents, serviceId }) {
  if (ownClient) return false;
  // The cleaner buys the flowers herself and the resident settles with her (decided Nov 2026), never by card here.
  if (serviceId === 'flowers') return false;
  if (kind !== 'visit') return false;
  if (unpriced) return false;
  return cardRequired === true && Math.round(Number(residentCents) || 0) >= 50;
}

/**
 * The flower amount the resident turned on the Lilled screen, as the price line the cleaner bills.
 * Whole euros, 5 to 500; anything else is no amount, so the cleaner sets it herself.
 */
function flowerPrice(amount) {
  const n = Number(amount);
  if (!Number.isInteger(n) || n < 5 || n > 500) return null;
  return `${n} €`;
}

/** The cleaner hears about a bouquet she buys herself this many days before the visit (Marko, Nov 2026: 3 is too early). */
const FLOWER_REMINDER_DAYS = 2;

/** True from FLOWER_REMINDER_DAYS before the visit day up to the day itself; dates are YYYY-MM-DD in Tallinn. */
function flowerReminderDue(visitDate, today) {
  const v = parseDateStr(visitDate);
  const t = parseDateStr(today);
  if (!v || !t) return false;
  const days = Math.round((v - t) / 86400000);
  return days >= 0 && days <= FLOWER_REMINDER_DAYS;
}

/** Money is in hand: Stripe says paid, in euros, for the full amount. A hold or a later capture does not count. */
function homePaymentReady(session, payment) {
  if (!session || session.payment_status !== 'paid') return false;
  if (String(session.currency || '').toLowerCase() !== 'eur') return false;
  const due = Math.round(Number(payment?.residentCents) || 0);
  const paid = Math.round(Number(session.amount_total));
  return due >= 50 && Number.isFinite(paid) && paid >= due;
}

/** "alates 89 €" → 8900. A sentence without a number, or "kokkuleppel", has no guide price. */
function guidePriceCents(hint) {
  const text = String(hint || '');
  if (/kokkuleppel|on request|договор/i.test(text)) return null;
  const m = text.match(/(\d+(?:[.,]\d{1,2})?)/);
  if (!m) return null;
  const n = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 2000) return null;
  return Math.round(n * 100);
}

const HANDOVER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Eight characters a printed card can carry. `bytes` must be at least 8 random bytes. */
function handoverCode(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 8) return null;
  let out = '';
  for (let i = 0; i < 8; i++) out += HANDOVER_ALPHABET[bytes[i] % HANDOVER_ALPHABET.length];
  return out;
}

/** Reusable personal invite code for a provider (`SK-XXXXXXXX`), unambiguous characters only. */
function providerInviteCode(bytes) {
  const base = handoverCode(bytes);
  return base ? `SK-${base}` : null;
}

/** Main category a provider manages when adding a home (`cleaning` wins if offered). */
function primaryTrade(provider) {
  const raw = Array.isArray(provider?.services) ? provider.services : [];
  const valid = raw.map((s) => String(s || '')).filter((s) => canHoldCategory(s));
  if (!valid.length || valid.includes('cleaning')) return 'cleaning';
  return valid[0];
}

/**
 * Toggle whether a provider has sent their invoice for `orderId` in `month` (`YYYY-MM`).
 * Keeps up to 18 recent months and 300 homes per month.
 */
function toggleInvoicedHome(invoicedMonths, month, orderId, explicitState) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || '').trim());
  const id = String(orderId || '').trim().slice(0, 80);
  if (!m || !id) return { error: 'invalid' };
  const monthNum = Number(m[2]);
  if (monthNum < 1 || monthNum > 12) return { error: 'invalid' };
  const key = `${m[1]}-${m[2]}`;
  const src = invoicedMonths && typeof invoicedMonths === 'object' ? invoicedMonths : {};
  const next = {};
  for (const [k, list] of Object.entries(src)) {
    if (!/^\d{4}-\d{2}$/.test(k) || !Array.isArray(list)) continue;
    const clean = [...new Set(list.map((v) => String(v || '').trim().slice(0, 80)).filter(Boolean))].slice(0, 300);
    if (clean.length) next[k] = clean;
  }
  const cur = new Set(next[key] || []);
  const shouldHave = typeof explicitState === 'boolean' ? explicitState : !cur.has(id);
  if (shouldHave) cur.add(id);
  else cur.delete(id);
  if (cur.size) next[key] = [...cur].slice(0, 300);
  else delete next[key];
  const keys = Object.keys(next).sort();
  while (keys.length > 18) {
    const drop = keys.shift();
    delete next[drop];
  }
  return { invoicedMonths: next, invoiced: shouldHave };
}

/** Extras on the resident order card. Unknown ids are dropped. */
const TELLI_ADDONS = ['flowers', 'linens', 'windows', 'appliance-care'];

function telliAddons(ids) {
  const out = [];
  const seen = new Set();
  for (const id of Array.isArray(ids) ? ids : []) {
    const key = String(id || '');
    if (!TELLI_ADDONS.includes(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * Price a cleaning wish before anyone confirms it. Never charges.
 * A line without a number (price on request) marks the quote unpriced.
 */
function orderQuote({ serviceId, addonIds, sponsorCentsAvailable, ownerKind, today, leadDays, lang, coveredIds }) {
  const extras = telliAddons(addonIds);
  const main = getService(serviceId) ? String(serviceId) : 'extra-clean';
  const ids = [main].concat(extras.filter((id) => id !== main));
  const covered = new Set(Array.isArray(coveredIds) ? coveredIds.map(String) : []);
  const lines = [];
  let total = 0;
  let unpriced = false;
  for (const id of ids) {
    const svc = getService(id);
    if (!svc) continue;
    const hint = pick(svc.priceHint, lang || 'et');
    if (covered.has(id)) {
      lines.push({ id, cents: 0, hint: '', covered: true });
      continue;
    }
    const cents = guidePriceCents(hint);
    // Flowers are bought by the cleaner and settled with her, never in the card payment (decided Nov 2026)
    if (id === 'flowers') {
      lines.push({ id, cents, hint, covered: false, withCleaner: true });
      continue;
    }
    if (cents == null) unpriced = true;
    else total += cents;
    lines.push({ id, cents, hint, covered: false });
  }
  const split = splitVisitPayment({
    priceCents: total,
    sponsorCentsAvailable,
    ownerKind,
    payInApp: true,
  });
  const payLater = unpriced || split.cardRequired;
  return {
    ...split,
    lines,
    unpriced,
    priced: lines.length > 0 && !unpriced && total > 0,
    payLater,
    earliest: earliestBookableDate(today, leadDays),
    charged: false,
  };
}

/* ── Account deletion (App Store 5.1.1(v)): the person goes, the work record stays without them ── */

const OPEN_REQUEST_DONE = new Set(['completed', 'cancelled', 'declined']);

/** A visit row of a deleted resident: no name, contact, address or notes. A future live visit is cancelled. */
function residentVisitPatch(visit, nowMs) {
  const patch = {
    customerName: '', customerEmail: '', customerPhone: '', address: '',
    customerNote: '', note: '', anonymized: true,
  };
  if (LIVE_VISIT.has(visit?.status) && Number(visit?.scheduledAtMs) > Number(nowMs)) {
    patch.status = 'cancelled';
    patch.cancelReason = 'home-deleted';
  }
  return patch;
}

/** A visit row of a deleted specialist: the link to them goes. A future live visit is cancelled. */
function providerVisitPatch(visit, nowMs) {
  const patch = { providerId: null, providerName: null };
  if (LIVE_VISIT.has(visit?.status) && Number(visit?.scheduledAtMs) > Number(nowMs)) {
    patch.status = 'cancelled';
    patch.cancelReason = 'provider-deleted';
  }
  return patch;
}

/** A request still waiting on a deleted specialist is closed, so the home does not wait forever. */
function providerRequestPatch(request) {
  if (!request || OPEN_REQUEST_DONE.has(request.status)) return null;
  return { status: 'cancelled', cancelReason: 'provider-deleted', providerId: null };
}

/**
 * The home keeps everything except the deleted specialist. Every category they held is emptied, and a
 * standing schedule that would bring them stops, so the 07:00 cron does not book visits for nobody.
 */
function providerLeavePatch(order, providerId) {
  const patch = {};
  const categories = [];
  if (!order || !providerId) return { patch, categories };
  for (const [cat, def] of Object.entries(SERVICE_CATEGORIES)) {
    if (order[def.orderField] !== providerId) continue;
    patch[def.orderField] = null;
    patch[def.nameField] = null;
    categories.push(cat);
  }
  const sched = order.schedule;
  if (sched && sched.active) {
    const schedProvider = sched.providerId || order.providerId || null;
    if (schedProvider === providerId) patch['schedule.active'] = false;
  }
  return { patch, categories };
}

/**
 * When the operator changes a home's housekeeper, only what the old one held moves: her upcoming visits,
 * unassigned ones and her standing schedule, so the home keeps its rhythm and the 07:00 cron books the new one.
 * The old housekeeper's own price stays behind (Marko, 8.12.2026). With nobody new the schedule stops.
 */
function housekeeperChange(order, nextId) {
  const prevId = order?.providerId || null;
  const next = nextId || null;
  const patch = {};
  const sched = order?.schedule;
  if (prevId && prevId !== next && sched && (sched.providerId || prevId) === prevId) {
    if (next) {
      patch['schedule.providerId'] = next;
      patch['schedule.price'] = null;
    } else if (sched.active) {
      patch['schedule.active'] = false;
    }
  }
  return { patch, movesVisit: (b) => !b.providerId || b.providerId === prevId };
}

/**
 * How a deleted person relates to a home: the owner takes the home with them, a member only leaves it,
 * and the buyer of a gift only takes their own name and contact off it, so the gifted home stays.
 */
function deletionRole(order, email) {
  const e = normalizeEmail(email);
  if (!order || !e) return null;
  if (order.type === 'gift') {
    if (normalizeEmail(order.recipient?.email) === e) return 'owner';
    if (normalizeEmail(order.customer?.email) === e) return 'buyer';
  } else if (normalizeEmail(order.customer?.email) === e) {
    return 'owner';
  }
  const listed = (order.contacts || []).some((c) => normalizeEmail(c?.email) === e) || (order.contactEmails || []).includes(e);
  return listed ? 'member' : null;
}

/** The home's phones and browsers without those the deleted person registered. */
function devicesWithout(order, email) {
  const e = normalizeEmail(email);
  const rest = (list) => (Array.isArray(list) ? list : []).filter((d) => !d?.email || normalizeEmail(d.email) !== e);
  return { pushTokens: rest(order?.pushTokens), pushSubscriptions: rest(order?.pushSubscriptions) };
}

/** The home without the deleted member: the contacts and the member's devices. */
function withoutMember(order, email) {
  const e = normalizeEmail(email);
  const contacts = (order?.contacts || []).filter((c) => normalizeEmail(c?.email) !== e);
  const contactEmails = (order?.contactEmails || []).filter((x) => normalizeEmail(x) !== e);
  return { contacts, contactEmails, ...devicesWithout(order, email) };
}

/**
 * A developer's apartment outlives its buyer: the record stays for the next owner, the buyer's own data
 * goes. Every other home is removed. Files the developer or the building added stay with a kept home.
 */
function keepsHomeRecord(order) {
  return ownerKindOf(order) === 'developer';
}
function residentFilesToDelete(order) {
  const docs = Array.isArray(order?.documents) ? order.documents : [];
  return docs
    .filter((d) => d && d.file && d.file.path && (!keepsHomeRecord(order) || (d.source || 'home') === 'home'))
    .map((d) => d.file.path);
}
function residentRecordPatch(order) {
  const keep = (order?.documents || []).filter((d) => d && (d.source || 'home') !== 'home');
  const address = String(order?.customer?.address || order?.recipient?.address || '').trim();
  return {
    customer: address ? { address, city: String(order?.customer?.city || '').trim() } : {},
    recipient: null,
    contacts: [],
    contactEmails: [],
    homeProfile: {},
    documents: keep,
    pushSubscriptions: [],
    pushTokens: [],
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    residentSeenAt: null,
  };
}

// ------------------------------------------------------------
// Growth: where a desk came from, and the nightly counts behind the day-28 gate
// (docs/plaanid/2026-12-10-kasvu-vundament.md). Only counts leave this: no names, no addresses.
// ------------------------------------------------------------

// Sources the server sets itself; a link's utm_source cannot pose as one of them
const RESERVED_SOURCES = new Set(['pere-kutse', 'kolleeg', 'otse', 'teadmata', 'admin']);

/** Where a new desk came from: a household's invite and a colleague's link are known on the server and win over the link's tag */
function providerSource({ kutse, referredBy, utm } = {}) {
  if (kutse) return 'pere-kutse';
  if (referredBy) return 'kolleeg';
  const tag = typeof utm === 'string' ? utm.trim().toLowerCase() : '';
  // It starts with a letter or a digit, so it is never __proto__ nor a name Firestore keeps for itself (__x__)
  return /^[a-z0-9][a-z0-9._-]{0,39}$/.test(tag) && !RESERVED_SOURCES.has(tag) ? tag : 'otse';
}

/** The group a desk is counted in: desks from before the tag existed are 'teadmata' (not backfilled) */
function providerSourceGroup(provider) {
  if (provider?.source) return provider.source;
  return provider?.createdBy === 'admin' ? 'admin' : 'teadmata';
}

const GROWTH_DAY_MS = 24 * 60 * 60 * 1000;

/** The Tallinn day D and the two cohorts read on its night: desks born 7 and 28 days before */
function growthWindows(day, zone = TALLINN_TIME_ZONE) {
  const d = parseDateStr(day);
  if (!d) return null;
  const span = (back) => {
    const date = toDateStr(addDays(d, -back));
    return {
      day: date,
      startMs: Date.parse(localDayStartIso(date, zone)),
      endMs: Date.parse(localDayStartIso(toDateStr(addDays(d, -back + 1)), zone)),
    };
  };
  return { day: span(0), cohort7: span(7), cohort28: span(28) };
}

/** One desk's facts for the gates, from its homes ({ status, residentSeenAtMs }) and its visits ({ scheduledAtMs, status }) */
function growthRow({ createdAtMs, homes = [], bookings = [] } = {}) {
  const active = homes.filter((h) => ['paid', 'cancelling'].includes(h.status));
  const inDays = (ms, fromDay, toDay) => ms >= createdAtMs + fromDay * GROWTH_DAY_MS && ms < createdAtMs + toDay * GROWTH_DAY_MS;
  // The definitions of docs/plaanid/2026-12-09-kasv-masinatega.md. Each reads the moment it happened (added,
  // marked done), never the visit's own day, so a run a day later reads the same answer.
  return {
    homes: active.length,
    // A home a household invited may have been opened before the desk existed: only an opening since counts
    familySeen: active.some((h) => Number(h.residentSeenAtMs) >= createdAtMs),
    // A visit added within the first week, for any day
    week1: bookings.some((b) => b.status !== 'cancelled' && inDays(b.createdAtMs, 0, 7)),
    // In week 4 a visit was marked done
    week4Done: bookings.some((b) => b.status === 'completed' && inDays(b.completedAtMs, 21, 28)),
  };
}

/** A mailbox without its +tag. The operator's test desks all sit on plus-addresses of the operator's own mail. */
function mailboxOf(email) {
  return normalizeEmail(email).replace(/\+[^@]*@/, '@');
}

/**
 * The home counts of the #hommik post, from the active orders ({ type, giftRedeemed, deskIds, createdAtMs, seenAtMs, own }).
 * A home counts when a real desk holds it: the demo home and a gift card have no desk, and a test desk is the operator's.
 * `own` is the operator's own household: a home like any other, but opening it is not a family opening theirs.
 */
function homeTally(homes = [], testDeskIds = [], { startMs, endMs } = {}) {
  const test = new Set(testDeskIds);
  const onDay = (ms) => ms >= startMs && ms < endMs;
  const desks = new Set();
  const t = { homesActive: 0, homesNew: 0, desksActive: 0, familiesSeen: 0 };
  for (const h of homes) {
    const real = (h.deskIds || []).filter((id) => !test.has(id));
    // A printed card can name a desk before anybody has used it
    if (!real.length || (h.type === 'gift' && !h.giftRedeemed)) continue;
    t.homesActive += 1;
    if (onDay(h.createdAtMs)) t.homesNew += 1;
    if (onDay(h.seenAtMs) && !h.own) t.familiesSeen += 1;
    real.forEach((id) => desks.add(id));
  }
  t.desksActive = desks.size;
  return t;
}

/** Activation: within the first week a home and a visit were added */
function activated(row) {
  return row.homes >= 1 && row.week1;
}

/** The day-28 gate of the growth plan: three homes, a family that opened its view, a visit marked done in week 4 */
function gatePassed(row) {
  return row.homes >= 3 && row.familySeen && row.week4Done;
}

/** rows: [{ source, passed }] → { total, passed, bySource: { [source]: { total, passed } } } */
function tallyBySource(rows = []) {
  const out = { total: 0, passed: 0, bySource: {} };
  for (const r of rows) {
    const src = r.source || 'teadmata';
    // Own keys only: a source named like an object's key (constructor) is counted like any other
    const t = Object.hasOwn(out.bySource, src) ? out.bySource[src] : (out.bySource[src] = { total: 0, passed: 0 });
    t.total += 1;
    out.total += 1;
    if (r.passed) { t.passed += 1; out.passed += 1; }
  }
  return out;
}

/**
 * A cohort's count. The desks born that day come from that night's snapshot, so a desk deleted since stays in the
 * denominator and counts as failed. Without a snapshot (the first 28 days) the living desks are the denominator.
 */
function cohortTally(rows, snapshot) {
  const live = tallyBySource(rows);
  if (!snapshot || !snapshot.bySource) return { ...live, denominator: 'live' };
  const bySource = {};
  for (const [src, n] of Object.entries(snapshot.bySource)) bySource[src] = { total: Number(n) || 0, passed: 0 };
  for (const [src, t] of Object.entries(live.bySource)) {
    bySource[src] = { total: Math.max(Object.hasOwn(bySource, src) ? bySource[src].total : 0, t.total), passed: t.passed };
  }
  return { total: Math.max(Number(snapshot.total) || 0, live.total), passed: live.passed, bySource, denominator: 'snapshot' };
}

/**
 * The desks born on a day, kept when that day is run again: per source the larger count, so a desk deleted since
 * still counts in its cohort's denominator (as failed). `prev` is the stored newProviders, `fresh` this run's.
 */
function keepCohortSnapshot(prev, fresh) {
  const bySource = { ...(fresh?.bySource || {}) };
  for (const [src, n] of Object.entries(prev?.bySource || {})) {
    if (Number.isFinite(n)) bySource[src] = Math.max(Object.hasOwn(bySource, src) ? bySource[src] : 0, n);
  }
  return { total: Object.values(bySource).reduce((sum, n) => sum + n, 0), bySource };
}

// ============================================================
// Slack for Marko (docs/plaanid/2026-12-10-kasvu-vundament.md, lõik 2): alerts and the morning counts
// ============================================================

const HOUR_MS = 60 * 60 * 1000;

/** A Firestore id for an alert key. Keys are job names and handler keys, never what a visitor typed. */
function alertDocId(key) {
  return String(key || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'alert';
}

/** The alert's document for this clock hour (UTC): one create() per key and hour wins, so instances agree without a read */
function alertBucketId(key, nowMs) {
  return `${alertDocId(key)}-${new Date(nowMs).toISOString().slice(0, 13).replace(/[-T]/g, '')}`;
}

/** The kind of an error for Slack: its name and code. The message can carry an e-mail or a name, so it is never read. */
function errorKind(error) {
  const clean = (v) => String(v ?? '').replace(/[^A-Za-z0-9_./-]/g, '').slice(0, 40);
  return [clean(error?.name), clean(error?.code ?? error?.statusCode)].filter(Boolean).join(' ') || 'Error';
}

/** How long a scheduled job may go without a finished run before the 07:30 check says it stopped */
const JOB_MAX_AGE_HOURS = {
  sendVisitReminders: 3, // every hour
  generateScheduledVisits: 3, // every hour
  // Normally at most 23.5 h old at 07:30; a missed run is at least 26 h old, also across the spring clock change
  computeGrowthStats: 25, // 04:30
  sendFlowerOrders: 25, // 09:00, normally 22.5 h old at 07:30
  sendMaintenanceReminders: 7 * 24 + 3, // Mondays 08:00: 167.5 h old on a Monday at 07:30, a missed week shows on Tuesday
};

/**
 * heartbeats: { [job]: lastOkAtMs } → [{ name, hours }] for the jobs that stopped. A job with no heartbeat yet is not
 * judged: right after a deploy the weekly job has none for days, and a false alarm every morning teaches to ignore it.
 */
function staleJobs(heartbeats = {}, nowMs) {
  const out = [];
  for (const [name, maxHours] of Object.entries(JOB_MAX_AGE_HOURS)) {
    const last = Object.hasOwn(heartbeats, name) ? heartbeats[name] : NaN;
    if (Number.isFinite(last) && nowMs - last > maxHours * HOUR_MS) out.push({ name, hours: Math.floor((nowMs - last) / HOUR_MS) });
  }
  return out;
}

const ET_MONTHS_ON = ['jaanuaril', 'veebruaril', 'märtsil', 'aprillil', 'mail', 'juunil', 'juulil', 'augustil', 'septembril', 'oktoobril', 'novembril', 'detsembril'];

/**
 * The #hommik post: what happened on day D (stats/{D}) and the totals. A quiet day gives null and nothing is posted: the
 * same numbers every morning teach to ignore the channel (Marko 23.12.2026). Monday's post, about Sunday, always comes,
 * so a silent channel never hides a job that stopped. Only Marko reads it, so it is in Estonian alone.
 */
function morningStatsText(stats, day) {
  const d = parseDateStr(day);
  const n = (v) => (Number.isFinite(v) ? v : 0);
  const title = `*Eile, ${d ? `${d.getUTCDate()}. ${ET_MONTHS_ON[d.getUTCMonth()]}` : '?'}*`;
  if (!stats) return `${title}\nArve pole: öine arvutus ei jõudnud lõpuni.`;
  // Sources are link tags a visitor chose: the five largest, each as code so Slack makes no link of `evil.example`,
  // and the rest as one number, so the post stays short
  const all = Object.entries(stats.newProviders?.bySource || {}).filter(([, c]) => n(c) > 0).sort((a, b) => b[1] - a[1]);
  const shown = all.slice(0, 5).map(([src, c]) => `\`${src}\` ${c}`);
  if (all.length > 5) shown.push(`muud ${all.slice(5).reduce((sum, [, c]) => sum + c, 0)}`);
  const sources = shown.join(', ');
  const news = [
    [stats.newProviders?.total, (c) => `Uusi koduhoidjaid: ${c}${sources ? ` (${sources})` : ''}`],
    [stats.homesNew, (c) => `Uusi kodusid: ${c}`],
    [stats.visitsDone, (c) => `Tehtud visiite: ${c}`],
    [stats.familiesSeen, (c) => `Peresid, kes avasid oma kodu lehe: ${c}`],
    [stats.activated7?.total, (c) => `Nädal tagasi liitunud koduhoidjaid: ${c}, kodu ja visiidi lisas neist ${n(stats.activated7.passed)}`],
    [stats.gate28?.total, (c) => `Neli nädalat tagasi liitunud koduhoidjaid: ${c}, päriselt kasutab neist ${n(stats.gate28.passed)}`],
    [stats.errors, (c) => `Töölaudu, mille arvud jäid lugemata: ${c}`],
  ].filter(([c]) => n(c) > 0).map(([c, line]) => line(c));
  if (!news.length) {
    if (d?.getUTCDay() !== 0) return null;
    news.push('Uut ei olnud.');
  }
  const desks = n(stats.desksActive);
  return [title, ...news, `Kokku: ${n(stats.homesActive)} kodu ja ${desks} ${desks === 1 ? 'koduhoidja' : 'koduhoidjat'}`].join('\n');
}

module.exports = {
  providerSource,
  providerSourceGroup,
  growthWindows,
  growthRow,
  mailboxOf,
  homeTally,
  activated,
  gatePassed,
  tallyBySource,
  cohortTally,
  keepCohortSnapshot,
  alertDocId,
  alertBucketId,
  errorKind,
  JOB_MAX_AGE_HOURS,
  staleJobs,
  morningStatsText,
  LANGS,
  langOf,
  langParam,
  esHour,
  pick,
  ruWeekdayOrdinal,
  ruPlural,
  PROVIDER_PLANS,
  PLAN_ACTIVE_STATUSES,
  SELF_SERVE_PLANS,
  planCards,
  livePlanSubscription,
  openPlanCheckouts,
  subscriptionEndsPlan,
  subscriptionEnded,
  effectivePlan,
  adminFold,
  adminPlanState,
  adminHomeRow,
  adminHomeCounts,
  grantUntil,
  referralReward,
  referralInviter,
  REFERRAL_CREDIT_CENTS,
  planLimit,
  linkInviteOpen,
  INVITE_LINK_DAYS,
  planByLookupKey,
  storeApp,
  planCapMessage,
  SESSION_DAYS,
  LOGIN_CODE_TTL_MS,
  LOGIN_CODE_MAX_ATTEMPTS,
  generateLoginCode,
  hashLoginCode,
  loginCodeExpiresAt,
  loginCodeSend,
  sessionExpiresAt,
  clientAddress,
  checkLoginCode,
  portalViewer,
  reviewCode,
  planCapMailDue,
  ownerKindOf,
  residentVisitPatch,
  providerVisitPatch,
  providerRequestPatch,
  providerLeavePatch,
  housekeeperChange,
  deletionRole,
  withoutMember,
  devicesWithout,
  keepsHomeRecord,
  residentFilesToDelete,
  residentRecordPatch,
  sponsorRemainingCents,
  splitVisitPayment,
  earnedCents,
  parseEuroCents,
  deskCurrency,
  monthKey,
  shiftMonthKey,
  invoiceSummary,
  RESIDENT_RHYTHMS,
  residentRhythm,
  earliestBookableDate,
  weekdayOfDateStr,
  canAutoPlaceVisit,
  CLEANER_EXTRA_IDS,
  sanitizeAvailability,
  publicProviderCard,
  cleanerOffersExtra,
  cleanerExtraPrice,
  cleanerIncludedFor,
  availabilityUpdate,
  INCLUDED_LABEL,
  cleanerPriceFor,
  residentPriceHint,
  residentProviderPrices,
  ownServiceRequestPrice,
  visitIncluded,
  placedPrice,
  serviceDescription,
  cleanerIncludedLabel,
  residentExtraPrices,
  resolveServiceRoutes,
  HELD_CATEGORIES,
  isDateAllowedForRequest,
  visitWindowOpen,
  warrantyUntilDate,
  giftSpent,
  chargeBeforeDispatch,
  flowerPrice,
  FLOWER_REMINDER_DAYS,
  flowerReminderDue,
  homePaymentReady,
  guidePriceCents,
  TELLI_ADDONS,
  telliAddons,
  orderQuote,
  handoverCode,
  providerInviteCode,
  primaryTrade,
  toggleInvoicedHome,
  MAINTENANCE_CATALOGUE,
  maintenanceCatalogueFor,
  MAINTENANCE_INTERVALS,
  MAX_MAINTENANCE_ITEMS,
  HOME_TYPES,
  addMonths,
  sanitizeMaintenanceItem,
  completeMaintenanceItem,
  maintenanceName,
  maintenanceState,
  maintenanceNextDue,
  TALLINN_TIME_ZONE,
  MAX_AWAY_PERIODS,
  MAX_AWAY_DAYS,
  sanitizeAwayPeriod,
  isDateAway,
  liveAwayPeriods,
  postponeVisits,
  ridesWith,
  SERVICE_CATALOGUE,
  SERVICE_CATEGORIES,
  canHoldCategory,
  categoryLabel,
  getService,
  serviceKind,
  serviceName,
  TIME_WINDOWS,
  timeWindowLabel,
  windowStartTime,
  parseClock,
  windowForClock,
  requestedTimeLabel,
  visitCanMove,
  sanitizeProposal,
  acceptedPrice,
  proposalState,
  interestSummary,
  providerBroughtHome,
  MAX_CONTACTS,
  normalizeEmail,
  isHiddenEmail,
  hidesEmail,
  isValidEmail,
  sanitizeContacts,
  resolveRecipients,
  resolveRequestRecipients,
  viewerRole,
  ownerEmail,
  homePeople,
  withoutOwnership,
  homesForEmail,
  saleCustomer,
  FREQUENCIES,
  FREQUENCY_TO_PACKAGE,
  parseDateStr,
  toDateStr,
  addDays,
  sanitizeSchedule,
  generateOccurrences,
  scheduleReadFrom,
  nthWeekdayOfMonth,
  estonianHolidays,
  holidayName,
  isTimeZone,
  isPlaceZone,
  zoneParts,
  localDateTimeToIso,
  localDayStartIso,
  localDateStr,
  localTodayStr,
  icsLocalTime,
  countryOfZone,
  clockText,
  zoneOf,
  countryOf,
  homeZone,
  homeCountry,
  clientLang,
  homeZonePatch,
  shortAddress,
  morningRecipients,
  REMINDER_LATE,
  reminderArmedMs,
  reminderDue,
  scheduleDue,
  morningDue,
  upkeepTurn,
  usUpkeepHour,
  scheduleGroups,
  runGroups,
  MAIL_RETRY_DELAYS_MS,
  mailRetry,
  ORDER_SIZES,
  SIZE_DEFAULT_DURATION,
  overlaps,
  randomId,
};

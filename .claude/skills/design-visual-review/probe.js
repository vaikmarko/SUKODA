// /design-visual-review probe. Browser only, not a Node module: paste the whole file into the
// browser pane's javascript_tool on a settled screen; it returns one JSON object for that screen.
// Read-only: it adds one hidden copy per portal class combination to read what main.css (or
// app-shell.css on /app and /too) defines, compares the real elements with it, and removes it. The
// only thing it keeps is this screen's visible strings in sessionStorage (this tab only, never a
// server), so the capture of the same screen in another language can name what was never translated.
await (async () => {
  await document.fonts.ready;
  // The desk and the entry screens title with .p-sub-title and act with .p-go, .p-go-2, .p-link and
  // .p-icon-btn ("One look" in portal-html.mdc). The retired .p-btn and .p-btn-2 are measured until
  // lint:ui counts them down to zero
  const CLASSES = ['p-h', 'p-sub-title', 'eyebrow', 'p-btn', 'p-btn-2', 'p-go', 'p-go-2', 'p-link', 'p-icon-btn', 'p-chip', 'p-seg'];
  const TYPE = ['fontFamily', 'fontSize', 'fontWeight', 'letterSpacing', 'textTransform'];
  // The box is part of the voice for these (.p-btn is 44 px by design); .p-seg and .p-link only set a min-height
  const BOX = { 'p-btn': 'height', 'p-btn-2': 'height', 'p-go': 'height', 'p-go-2': 'height', 'p-icon-btn': 'height', 'p-chip': 'height', 'p-seg': 'minHeight', 'p-link': 'minHeight' };
  const FIXED = '.p-btn, .p-btn-2, .p-go, .p-go-2, .p-icon-btn, .p-chip'; // a fixed height: a label that wraps spills out
  const CAP = 20;
  const LANGS = ['et', 'en', 'ru'];
  let stored = null;
  try { stored = localStorage.getItem('sukoda_lang'); } catch (e) { /* storage blocked */ }
  const htmlLang = document.documentElement.lang;
  // Classify by the chosen language; html[lang] is checked against it on its own (langMismatch)
  const lang = LANGS.includes(stored) ? stored : htmlLang;
  const num = (w) => (w === 'normal' ? 400 : w === 'bold' ? 700 : Number(w));
  const first = (f) => f.split(',')[0].replace(/["']/g, '').trim();
  // The output reaches the chat and maybe a public brief: no e-mail addresses, no phone numbers or codes
  const scrub = (t) => t.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, '<e-mail>').replace(/\+?\d[\d\s-]{2,}\d/g, '<digits>');
  const words = (el) => scrub((el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ')).slice(0, 40);
  const who = (el) => `${el.tagName.toLowerCase()}${[...el.classList].map((c) => '.' + c).join('')}`.slice(0, 120);
  const tiny = (el) => { const r = el.getBoundingClientRect(); return r.width <= 1 || r.height <= 1; }; // .sr-only
  const shown = (el) => {
    if (!el || !el.getClientRects().length) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && Number(s.opacity) > 0;
  };
  const texts = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.textContent.trim();
    if (t && shown(n.parentElement)) texts.push([t, n.parentElement]);
  }
  const attrs = [];
  for (const el of document.querySelectorAll('[placeholder], [aria-label], [title]')) {
    if (!shown(el)) continue;
    for (const a of ['placeholder', 'aria-label', 'title']) {
      const t = (el.getAttribute(a) || '').trim();
      if (t) attrs.push([t, `${who(el)}[${a}]`]);
    }
  }

  // 1 · Class drift: each visible portal element against a clean copy with only its portal classes.
  // A difference means a utility class, an inline style or a context rule overrides the voice.
  const expected = {};
  const drift = {};
  const box = document.createElement('div');
  box.setAttribute('aria-hidden', 'true');
  box.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;pointer-events:none';
  document.body.appendChild(box);
  let black = '';
  try {
    const ink = document.createElement('span');
    ink.style.color = 'var(--color-black)';
    box.appendChild(ink);
    black = getComputedStyle(ink).color; // the CSS decides what black is, never this file
    for (const el of document.querySelectorAll(CLASSES.map((c) => '.' + c).join(','))) {
      if (!shown(el)) continue;
      // The is-* modifiers are variants main.css defines on purpose (.p-go.is-sm, .p-chip.is-on): the copy carries them
      const own = [...el.classList].filter((c) => c === 'eyebrow' || c.startsWith('is-') || c.startsWith('p-')).sort();
      const key = `${el.tagName.toLowerCase()}.${own.join('.')}`;
      if (!expected[key]) {
        // .p-btn-wrap and the .is-sm pair grow with a label that wraps: only their min-height is the voice
        const grows = el.classList.contains('p-btn-wrap') || el.classList.contains('is-sm');
        const boxProp = grows ? 'minHeight' : BOX[own.find((c) => BOX[c])];
        const copy = document.createElement(el.tagName);
        copy.className = own.join(' ');
        copy.textContent = 'Aa';
        box.appendChild(copy);
        const s = getComputedStyle(copy);
        expected[key] = Object.fromEntries(TYPE.map((p) => [p, p === 'fontFamily' ? first(s[p]) : s[p]]));
        if (boxProp) expected[key][boxProp] = s[boxProp];
      }
      const s = getComputedStyle(el);
      const diffs = {};
      for (const [p, want] of Object.entries(expected[key])) {
        const got = p === 'fontFamily' ? first(s[p]) : s[p];
        if (got !== want) diffs[p] = `${got} (class: ${want})`;
      }
      if (!Object.keys(diffs).length) continue;
      const g = `${who(el)} ${JSON.stringify(diffs)}`;
      drift[g] = drift[g] || { element: who(el), diffs, count: 0, sample: words(el) };
      drift[g].count += 1;
    }
  } finally {
    box.remove();
  }

  // 2 · Cyrillic: each family, weight and style that draws Cyrillic here, drawn again on a canvas,
  // which matches fonts like the page. A run that measures the same as in plain monospace was drawn
  // by the fallback. A unicode-range proves nothing alone: a face without one claims every letter,
  // and its Latin file still has none of the Cyrillic ones.
  const SAMPLE = 'ЖжЩщЯяЫыЮю';
  const ctx = document.createElement('canvas').getContext('2d');
  const webFonts = new Set([...document.fonts].map((f) => f.family.replace(/["']/g, '')));
  const used = new Map();
  for (const [t, el] of texts) {
    if (!/[Ѐ-ӿ]/.test(t)) continue;
    const s = getComputedStyle(el);
    const k = `${first(s.fontFamily)}|${num(s.fontWeight)}|${s.fontStyle}`;
    if (!used.has(k)) used.set(k, { sample: scrub(t).slice(0, 30), element: who(el) });
  }
  const cyrillic = [];
  for (const [k, at] of used) {
    const [family, weight, style] = k.split('|');
    if (!webFonts.has(family)) {
      cyrillic.push({ family, weight, style, ...at, result: 'not a web font: the system draws it' });
      continue;
    }
    const font = `${style} ${weight} 40px "${family}"`;
    try { await document.fonts.load(font, SAMPLE); } catch (e) { /* a face that failed shows in fontErrors */ }
    ctx.font = `${font}, monospace`;
    const own = ctx.measureText(SAMPLE).width;
    ctx.font = `${style} ${weight} 40px monospace`;
    const result = Math.abs(own - ctx.measureText(SAMPLE).width) < 0.5
      ? `FALLBACK: no face of ${family} ${weight} ${style} draws Cyrillic; the next font in the stack does`
      : 'ok';
    cyrillic.push({ family, weight, style, ...at, result });
  }
  const fontErrors = [...document.fonts].filter((f) => f.status === 'error')
    .map((f) => `${f.family.replace(/["']/g, '')} ${f.weight} ${f.style}`);

  // 3 · Cut off: text wider than its box while clipped, ellipsed, nowrap or a leaf; a label taller
  // than a fixed-height control; a portal control wider than its parent; anything that makes the page
  // scroll sideways (an element inside a box that clips or scrolls sideways cannot)
  const cut = [];
  const offscreen = [];
  const scroller = (s) => s.overflowX === 'auto' || s.overflowX === 'scroll';
  const clipping = new Set();
  const inside = (el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (clipping.has(p)) return true;
    return false;
  };
  for (const el of document.body.querySelectorAll('*')) {
    if (!shown(el)) continue;
    const s = getComputedStyle(el);
    if (s.overflowX !== 'visible') clipping.add(el);
    if (s.display === 'inline' || s.display === 'contents' || scroller(s)) continue;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) continue; // visually hidden (.sr-only)
    const ellipsis = s.textOverflow === 'ellipsis';
    const clips = s.overflowX === 'hidden' || s.overflowX === 'clip' || ellipsis;
    if (el.scrollWidth > el.clientWidth + 1 && (clips || !el.children.length || s.whiteSpace === 'nowrap') && words(el)) {
      cut.push({ element: who(el), text: words(el), box: el.clientWidth, content: el.scrollWidth, ...(ellipsis ? { ellipsis: true } : {}) });
    }
    if (el.matches(FIXED) && el.scrollHeight > el.clientHeight + 1) {
      cut.push({ element: who(el), text: words(el), note: 'taller than its fixed height', box: el.clientHeight, content: el.scrollHeight });
    }
    if (el.matches('.p-btn, .p-btn-2, .p-go, .p-go-2, .p-link, .p-icon-btn, .p-chip, .p-seg, .p-cta') && !scroller(getComputedStyle(el.parentElement))) {
      const p = el.parentElement.getBoundingClientRect();
      if (r.right > p.right + 1 || r.left < p.left - 1) cut.push({ element: who(el), text: words(el), note: 'wider than its parent' });
    }
    if ((r.right > innerWidth + 1 || r.left < -1) && !inside(el)) {
      offscreen.push({ element: who(el), text: words(el), left: Math.round(r.left), right: Math.round(r.right) });
    }
  }
  const sideways = document.documentElement.scrollWidth > innerWidth + 1;

  // 4 · Language leaks in visible text, placeholders, aria-labels and titles
  const KEEP = /^(ET|EN|RU|Eesti|English|Русский|SUKODA|EUR|€)$/;
  // Names and formats every language keeps (the gift code's placeholder): add one when a capture
  // shows a false leak
  const NAMES = /Epic Ship OÜ|SUKODA|Stripe|Google|Apple|Android|iPhone|iOS|PDF|QR|SK-X+/g;
  const EN = /\b(the|and|your|you|with|for|this|next|save|cancel|back|add|open|send|today|tomorrow|please)\b/i;
  const bare = (t) => scrub(t).replace(/<e-mail>|<digits>/g, ' ').replace(NAMES, ' ').replace(/\s+/g, ' ').trim();
  const leaks = [];
  const check = (raw, where) => {
    const t = bare(raw);
    if (!t || KEEP.test(t) || !/\p{L}{2}/u.test(t)) return;
    const why = /^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(t) ? 'raw T key: t() found no entry'
      : lang !== 'et' && /[õäöüÕÄÖÜ]/.test(t) ? 'Estonian letters'
        : lang !== 'ru' && /[Ѐ-ӿ]/.test(t) ? 'Cyrillic'
          : lang === 'ru' && /[A-Za-z]{2}/.test(t) && !/[Ѐ-ӿ]/.test(t) ? 'Latin letters only'
            : lang === 'et' && EN.test(t) && !/[õäöüÕÄÖÜ]/.test(t) ? 'English words'
              : '';
    if (why && leaks.length < CAP) leaks.push({ why, text: scrub(raw).slice(0, 60), where });
  };
  for (const [t, el] of texts) check(t, who(el));
  for (const [t, where] of attrs) check(t, where);

  // 5 · Untranslated: strings identical to the capture of this page at this width in another
  // language ('Salvesta' on the en screen has no letter that gives it away)
  let same = null;
  try {
    const mine = [...new Set([...texts, ...attrs].map(([t]) => bare(t)))]
      .filter((t) => /\p{L}{2}/u.test(t) && !KEEP.test(t));
    const key = (l) => `dvr|${location.pathname}${location.search}|${innerWidth}|${l}`;
    sessionStorage.setItem(key(lang), JSON.stringify(mine));
    for (const l of LANGS.filter((x) => x !== lang)) {
      const other = JSON.parse(sessionStorage.getItem(key(l)) || 'null');
      if (other) (same = same || {})[l] = mine.filter((t) => other.includes(t)).slice(0, CAP).map((t) => t.slice(0, 60));
    }
  } catch (e) { /* storage blocked: compare the captures by eye */ }

  // 6 · Voice: font sizes and text colours besides black on this screen (the standard: ≤ 3 and ≤ 2)
  const sizes = {};
  const colours = {};
  for (const [, el] of texts) {
    if (tiny(el)) continue;
    const s = getComputedStyle(el);
    sizes[s.fontSize] = (sizes[s.fontSize] || 0) + 1;
    if (s.color !== black) colours[s.color] = (colours[s.color] || 0) + 1;
  }
  const ranked = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`);

  // 7 · Touch targets under 44 px on a phone (portal-html.mdc); a link inside a sentence is exempt
  const smallTargets = [];
  if (innerWidth < 768) {
    for (const el of document.querySelectorAll('button, a[href], [role="button"], select, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])')) {
      if (!shown(el) || tiny(el)) continue;
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p')) continue;
      const r = el.getBoundingClientRect();
      if (Math.min(r.width, r.height) < 44 && smallTargets.length < CAP) {
        smallTargets.push({ element: who(el), text: words(el), size: `${Math.round(r.width)}×${Math.round(r.height)}` });
      }
    }
  }

  return {
    page: location.pathname + location.search,
    width: innerWidth,
    lang,
    htmlLang,
    langMismatch: htmlLang !== lang,
    stored,
    expected,
    drift: Object.values(drift).slice(0, CAP),
    cyrillic,
    fontErrors,
    cut: cut.slice(0, CAP),
    sideways,
    offscreen: sideways ? offscreen.slice(0, CAP) : [],
    leaks,
    same,
    voice: { black, sizes: ranked(sizes), colours: ranked(colours) },
    smallTargets,
  };
})();

/* /app on elaniku kest, /too on töölaua kest.
   Kumbki loeb ainult oma võtit ega kustuta teist, et mõlemad mahuksid ühte telefoni.
   Ilma sessioonita: e-post → 6-kohaline kood siin.
   Install-vihje üks kord, ja ainult siis, kui sessioon on olemas. */
(function () {
  'use strict';

  var HINT = 'sukoda_install_hint';
  var ORDER = 'sukoda_portal_token';
  var DESK = 'sukoda_haldus_token';
  var LANG_KEY = 'sukoda_lang';
  var PENDING = 'sukoda_login_email';
  // A copy of functions/lib/keeled.js, because this shell skips Vite; functions/test/keeled.test.js keeps them the same
  var LANGUAGES = [
    { code: 'et', name: 'Eesti', locale: 'et-EE' },
    { code: 'en', name: 'English', locale: 'en-GB' },
    { code: 'ru', name: 'Русский', locale: 'ru-RU' },
    { code: 'es', name: 'Español', locale: 'es-ES' },
  ];
  var LANGS = LANGUAGES.map(function (l) { return l.code; });
  var LANG_NAMES = {};
  LANGUAGES.forEach(function (l) { LANG_NAMES[l.code] = l.name; });

  var T = {
    hintTitle: {
      et: 'Lisa avaekraanile',
      en: 'Add to your home screen',
      ru: 'Добавьте на экран «Домой»',
      es: 'Añadir a la pantalla de inicio',
    },
    ios: {
      et: 'Vajuta Jaga, siis Lisa avakuvale.',
      en: 'Tap Share, then Add to Home Screen.',
      ru: 'Нажмите «Поделиться», затем «На экран „Домой“».',
      es: 'Toca «Compartir» y luego «Añadir a pantalla de inicio».',
    },
    thenApp: {
      et: 'Siis avaneb SUKODA ikoonist.',
      en: 'SUKODA then opens from the icon.',
      ru: 'Тогда SUKODA откроется с иконки.',
      es: 'Así, SUKODA se abrirá desde el icono.',
    },
    thenDesk: {
      et: 'Siis avaneb Töölaud ikoonist.',
      en: 'Töölaud then opens from the icon.',
      ru: 'Тогда Töölaud откроется с иконки.',
      es: 'Así, tu agenda se abrirá desde el icono.',
    },
    manual: {
      et: 'Ava see leht telefonis ja lisa avaekraanile.',
      en: 'Open this page on your phone and add it to the home screen.',
      ru: 'Откройте эту страницу на телефоне и добавьте её на экран «Домой».',
      es: 'Abre esta página en tu teléfono y añádela a la pantalla de inicio.',
    },
    install: {
      et: 'Lisa avaekraanile',
      en: 'Add to home screen',
      ru: 'На экран «Домой»',
      es: 'Añadir a la pantalla de inicio',
    },
    later: { et: 'Hiljem', en: 'Not now', ru: 'Позже', es: 'Más tarde' },
    ok: { et: 'Selge', en: 'Got it', ru: 'Понятно', es: 'Entendido' },
    langLabel: { et: 'Keel', en: 'Language', ru: 'Язык', es: 'Idioma' },
    signTitle: { et: 'Sisene', en: 'Sign in', ru: 'Войти', es: 'Iniciar sesión' },
    signLead: {
      et: 'Kirjuta oma e-posti aadress. Saadame sulle kuuekohalise koodi.',
      en: 'Enter your e-mail address. We will send you a six-digit code.',
      ru: 'Укажите свою эл. почту. Мы отправим вам шестизначный код.',
      es: 'Escribe tu correo. Te enviamos un código de seis dígitos.',
    },
    signReady: {
      et: 'Saadame kuuekohalise koodi aadressile {email}.',
      en: 'We will send a six-digit code to {email}.',
      ru: 'Мы отправим шестизначный код на {email}.',
      es: 'Te enviaremos un código de seis dígitos a {email}.',
    },
    emailLabel: { et: 'E-post', en: 'E-mail', ru: 'Эл. почта', es: 'Correo electrónico' },
    sendCode: { et: 'Saada kood', en: 'Send the code', ru: 'Отправить код', es: 'Enviar código' },
    codeTitle: { et: 'Sisesta kood', en: 'Enter the code', ru: 'Введите код', es: 'Escribe el código' },
    codeWhere: {
      et: 'Saatsime koodi aadressile {email}.',
      en: 'We sent the code to {email}.',
      ru: 'Мы отправили код на {email}.',
      es: 'Hemos enviado el código a {email}.',
    },
    newCode: {
      et: 'Saada uus kood',
      en: 'Send a new code',
      ru: 'Отправить новый код',
      es: 'Enviar un código nuevo',
    },
    codeLabel: { et: 'Kood', en: 'Code', ru: 'Код', es: 'Código' },
    stay: {
      et: 'Jääd selles seadmes sisse logituks.',
      en: 'You stay signed in on this device.',
      ru: 'На этом устройстве вы останетесь в системе.',
      es: 'Seguirás con la sesión iniciada en este dispositivo.',
    },
    enter: { et: 'Sisene', en: 'Sign in', ru: 'Войти', es: 'Entrar' },
    cardLine: {
      et: 'Sul on kutsekood?',
      en: 'Have an invite code?',
      ru: 'Есть код приглашения?',
      es: '¿Tienes un código de invitación?',
    },
    cardLink: { et: 'Ava see siin', en: 'Open it here', ru: 'Откройте его здесь', es: 'Ábrelo aquí' },
    deskSignupLine: {
      et: 'Oled koduhoidja?',
      en: 'Are you a housekeeper?',
      ru: 'Вы специалист по дому?',
      es: '¿Limpias casas?',
    },
    deskSignupLink: {
      et: 'Ava tasuta töölaud',
      en: 'Open a free desk',
      ru: 'Открыть рабочий стол бесплатно',
      es: 'Abre tu agenda gratis',
    },
    sending: { et: 'Saadan…', en: 'Sending…', ru: 'Отправка…', es: 'Enviando…' },
    checking: { et: 'Kontrollin…', en: 'Checking…', ru: 'Проверка…', es: 'Comprobando…' },
    emailFail: {
      et: 'Kirjuta oma e-posti aadress.',
      en: 'Enter your e-mail address.',
      ru: 'Укажите адрес эл. почты.',
      es: 'Escribe tu correo electrónico.',
    },
    mailFail: {
      et: 'Kirja ei õnnestunud saata. Proovi uuesti.',
      en: 'The e-mail could not be sent. Try again.',
      ru: 'Письмо не удалось отправить. Попробуйте снова.',
      es: 'No se ha podido enviar el correo. Inténtalo de nuevo.',
    },
    codeFail: {
      et: 'Kood ei sobi. Kontrolli kirja või küsi uus.',
      en: 'That code does not work. Check the e-mail or ask for a new one.',
      ru: 'Код не подошёл. Проверьте письмо или запросите новый.',
      es: 'El código no es válido. Revisa el correo o pide otro código.',
    },
    errMany: {
      et: 'Liiga palju katseid. Proovi mõne minuti pärast uuesti.',
      en: 'Too many attempts. Try again in a few minutes.',
      ru: 'Слишком много попыток. Попробуйте через несколько минут.',
      es: 'Demasiados intentos. Inténtalo de nuevo en unos minutos.',
    },
    netFail: {
      et: 'Ühendust ei ole. Kontrolli võrku ja proovi uuesti.',
      en: 'No connection. Check the network and try again.',
      ru: 'Нет соединения. Проверьте сеть и попробуйте снова.',
      es: 'Sin conexión. Revisa la red e inténtalo de nuevo.',
    },
  };

  var deferred = null;
  var manual = false;
  var left = false;
  var mode = 'hint';
  var email = '';
  var busy = false;

  function storeGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function storeSet(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  function token(key) {
    var value = storeGet(key);
    return value && String(value).trim() ? String(value).trim() : '';
  }

  // firstLanguage of functions/lib/keeled.js: chosen before, the link's ?lang, Estonian in the Tallinn zone, the browser's, English
  function firstLanguage(o) {
    if (LANGS.indexOf(o.stored) !== -1) return o.stored;
    if (LANGS.indexOf(o.url) !== -1) return o.url;
    if (o.timeZone === 'Europe/Tallinn') return 'et';
    var tags = [].concat(o.browser || []);
    for (var i = 0; i < tags.length; i++) {
      var code = String(tags[i] || '').toLowerCase().split('-')[0];
      if (LANGS.indexOf(code) !== -1) return code;
    }
    return 'en';
  }

  function lang() {
    var zone = '';
    try { zone = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) {}
    return firstLanguage({
      stored: storeGet(LANG_KEY),
      url: new URLSearchParams(location.search).get('lang'),
      browser: navigator.languages && navigator.languages.length ? navigator.languages : navigator.language,
      timeZone: zone,
    });
  }

  function t(key) {
    var row = T[key] || {};
    return row[lang()] || row.et || '';
  }

  function installed() {
    return window.matchMedia('(display-mode: standalone)').matches
      || window.matchMedia('(display-mode: fullscreen)').matches
      || window.navigator.standalone === true;
  }

  function onIos() {
    var ua = window.navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua)
      || (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  }

  function isDesk() {
    return document.documentElement.getAttribute('data-app') === 'desk';
  }

  function hintKey() {
    return isDesk() ? 'sukoda_install_hint_desk' : HINT;
  }

  function hasSession() {
    return isDesk() ? !!token(DESK) : !!token(ORDER);
  }

  function destination() {
    return isDesk() ? '/haldus' : '/minu';
  }

  function onPhone() {
    var ua = window.navigator.userAgent || '';
    return onIos() || /Android/i.test(ua);
  }

  function showHint() {
    if (!hasSession()) return false;
    if (!onPhone()) return false;
    if (installed()) return false;
    if (storeGet(hintKey()) === '1') return false;
    return true;
  }

  function leave(dest) {
    if (left) return;
    left = true;
    window.location.replace(dest);
  }

  function dismiss() {
    storeSet(hintKey(), '1');
    leave(destination());
  }

  function onPrimary() {
    if (deferred && !manual) {
      var promptEvent = deferred;
      deferred = null;
      var button = document.getElementById('primary');
      button.disabled = true;
      promptEvent.prompt();
      promptEvent.userChoice.then(dismiss, dismiss);
      return;
    }
    if (!onIos() && !manual && !deferred) {
      manual = true;
      render();
      return;
    }
    dismiss();
  }

  function showError(message) {
    var el = document.getElementById('login-error');
    if (!message) {
      el.hidden = true;
      el.textContent = '';
      return;
    }
    el.hidden = false;
    el.textContent = message;
  }

function render() {
    var current = lang();
    document.documentElement.lang = current;
    document.getElementById('langs').setAttribute('aria-label', t('langLabel'));
    // An old cached shell has no #lang-btn and keeps its three buttons open.
    var langBtn = document.getElementById('lang-btn');
    if (langBtn) {
      document.getElementById('lang-name').textContent = LANG_NAMES[current];
      langBtn.setAttribute('aria-label', t('langLabel') + ': ' + LANG_NAMES[current]);
    }
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang]'), function (button) {
      var on = button.getAttribute('data-lang') === current;
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    var title = document.getElementById('title');
    var lead = document.getElementById('lead');
    var primary = document.getElementById('primary');
    var later = document.getElementById('later');
    var login = document.getElementById('login');
    var field = document.getElementById('field');
    var signing = mode === 'email' || mode === 'code';
    login.hidden = !signing;
    var stay = document.getElementById('stay');
    // An old cached shell has no #stay; the sign-in must still render.
    if (stay) {
      stay.textContent = t('stay');
      stay.hidden = mode !== 'code';
    }
    primary.disabled = busy;
    // Code step: six drawn cells over the one field, and "new code" is a link under them (Kood.html).
    // An old cached shell has no #cells and keeps the plain field.
    var cells = document.getElementById('cells');
    var coded = mode === 'code' && !!cells;
    if (cells) cells.hidden = !coded;
    field.classList.toggle('is-code', coded);
    later.className = coded ? 'p-link' : 'p-go-2';
    if (coded) { if (later.parentNode !== login) login.appendChild(later); }
    else if (later.nextElementSibling !== primary) primary.parentNode.insertBefore(later, primary);
    paintCells();
    if (!signing) {
      title.textContent = t('hintTitle');
      if (onIos()) {
        lead.textContent = t('ios');
        primary.textContent = t('ok');
        later.hidden = true;
      } else if (manual) {
        lead.textContent = t('manual');
        primary.textContent = t('ok');
        later.hidden = true;
      } else {
        lead.textContent = isDesk() ? t('thenDesk') : t('thenApp');
        primary.textContent = t('install');
        later.hidden = false;
        later.textContent = t('later');
      }
      return;
    }

    later.hidden = true;
    var cardLinkEl = document.getElementById('card-link');
    document.getElementById('card-text').textContent = isDesk() ? t('deskSignupLine') : t('cardLine');
    cardLinkEl.textContent = isDesk() ? t('deskSignupLink') : t('cardLink');
    cardLinkEl.setAttribute('href', isDesk() ? '/haldus?alusta' : '/lunasta');
    document.getElementById('card-line').hidden = mode !== 'email';
    if (mode === 'email') {
      title.textContent = t('signTitle');
      lead.textContent = email ? t('signReady').replace('{email}', email) : t('signLead');
      document.getElementById('field-label').textContent = t('emailLabel');
      field.type = 'email';
      field.inputMode = 'email';
      field.autocomplete = 'username';
      field.maxLength = 120;
      primary.textContent = busy ? t('sending') : t('sendCode');
      return;
    }
    title.textContent = t('codeTitle');
    lead.textContent = t('codeWhere').replace('{email}', email);
    later.hidden = false;
    later.textContent = t('newCode');
    document.getElementById('field-label').textContent = t('codeLabel');
    field.type = 'text';
    field.inputMode = 'numeric';
    field.autocomplete = 'one-time-code';
    // Room for a pasted code with a stray space; paintCells keeps six digits
    field.maxLength = cells ? 12 : 6;
    primary.textContent = busy ? t('checking') : t('enter');
  }

  function paintCells() {
    var cells = document.getElementById('cells');
    var field = document.getElementById('field');
    if (!cells || mode !== 'code') return;
    var digits = String(field.value || '').replace(/\D/g, '').slice(0, 6);
    if (field.value !== digits) field.value = digits;
    Array.prototype.forEach.call(cells.children, function (cell, i) {
      cell.textContent = digits.charAt(i);
      cell.classList.toggle('is-on', Math.min(digits.length, 5) === i);
    });
  }

  // The server's own sentence comes in three languages. Its rate limit answers 429 with one English
  // line, which is never shown: the screen says it in the reader's language.
  function errorText(res, fallback) {
    var err = res.data && res.data.error;
    if (err && typeof err === 'object') return err[lang()] || err.et || fallback;
    return res.status === 429 ? t('errMany') : fallback;
  }

  function postJson(url, body) {
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { ok: res.ok, status: res.status, data: data };
      });
    });
  }

  function onLogin() {
    if (busy) return;
    var field = document.getElementById('field');
    var value = String(field.value || '').trim();
    showError('');
    if (mode === 'email') {
      if (value.indexOf('@') < 1) {
        showError(t('emailFail'));
        field.focus();
        return;
      }
      email = value;
      busy = true;
      render();
      postJson('/api/haldus/login/code', { email: email }).then(function (res) {
        busy = false;
        if (!res.ok) {
          showError(errorText(res, t('mailFail')));
          render();
          return;
        }
        mode = 'code';
        storeSet(PENDING, email);
        field.value = '';
        render();
        field.focus();
      }).catch(function () {
        busy = false;
        showError(t('netFail'));
        render();
      });
      return;
    }
    if (!/^\d{6}$/.test(value)) {
      showError(t('codeFail'));
      field.focus();
      return;
    }
    busy = true;
    render();
    postJson('/api/haldus/login/verify', { email: email, code: value, app: isDesk() ? 'desk' : 'home' }).then(function (res) {
      busy = false;
      if (!res.ok || !res.data || !res.data.token) {
        showError(errorText(res, t('codeFail')));
        render();
        return;
      }
      storeSet(isDesk() ? DESK : ORDER, res.data.token);
      try { localStorage.removeItem(PENDING); } catch (e) {}
      mode = 'hint';
      if (!showHint()) {
        registerWorker();
        leave(destination());
        return;
      }
      registerWorker();
      reveal();
    }).catch(function () {
      busy = false;
      showError(t('netFail'));
      render();
    });
  }

  function reveal() {
    render();
    document.documentElement.classList.add('stay');
    var primary = document.getElementById('primary');
    if (primary) primary.focus();
  }

  function registerWorker() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(function () {});
  }

  function boot() {
    document.getElementById('primary').addEventListener('click', function () {
      if (mode === 'email' || mode === 'code') onLogin();
      else onPrimary();
    });
    document.getElementById('login').addEventListener('submit', function (event) {
      event.preventDefault();
      onLogin();
    });
    document.getElementById('field').addEventListener('input', paintCells);
    document.getElementById('field').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') {
        event.preventDefault();
        onLogin();
      }
    });
    document.getElementById('later').addEventListener('click', function () {
      if (mode === 'code') {
        mode = 'email';
        showError('');
        reveal();
        var field = document.getElementById('field');
        field.value = email;
        field.focus();
        return;
      }
      dismiss();
    });
    var langBtn = document.getElementById('lang-btn');
    var langRows = document.getElementById('langs');
    function openLangs(open) {
      langRows.hidden = !open;
      langBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      // The rows open under the control, behind the bar that holds the primary action: bring them into view.
      if (open) window.scrollTo(0, document.documentElement.scrollHeight);
    }
    if (langBtn) langBtn.addEventListener('click', function () { openLangs(langRows.hidden); });
    Array.prototype.forEach.call(document.querySelectorAll('[data-lang]'), function (button) {
      button.addEventListener('click', function () {
        var next = button.getAttribute('data-lang');
        if (LANGS.indexOf(next) === -1) return;
        storeSet(LANG_KEY, next);
        if (langBtn) { openLangs(false); langBtn.focus(); }
        if (document.documentElement.classList.contains('stay')) render();
      });
    });
    window.addEventListener('beforeinstallprompt', function (event) {
      if (!showHint()) return;
      event.preventDefault();
      deferred = event;
      if (document.documentElement.classList.contains('stay') && !manual && mode === 'hint') render();
    });
    window.addEventListener('appinstalled', dismiss);

    registerWorker();
    var fromLink = '';
    try { fromLink = new URLSearchParams(location.search).get('email') || ''; } catch (e) {}
    var sent = '';
    try { sent = new URLSearchParams(location.search).get('sent') || ''; } catch (e) {}
    if (fromLink) {
      email = fromLink;
      mode = sent === '1' ? 'code' : 'email';
      reveal();
      var linked = document.getElementById('field');
      if (mode === 'email') linked.value = email;
      linked.focus();
      return;
    }
    if (!hasSession()) {
      var pending = storeGet(PENDING) || '';
      email = pending;
      mode = email ? 'code' : 'email';
      reveal();
      var field = document.getElementById('field');
      if (mode === 'email' && email) field.value = email;
      field.focus();
      return;
    }
    if (!showHint()) {
      leave(destination());
      return;
    }
    reveal();
  }

  boot();
})();

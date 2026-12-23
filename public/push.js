/* Teavituse luba ja telefoni võti. Elanikul pärast kinnitatud visiiti, töölaual kui töölaud on lahti. */
(function () {
  'use strict';

  var PUBLIC = 'BPWbsCMuk8K01yI1Ue8OMpIdE7_GTTo9GwJL13T8CNbpdR2sYpr83ny2g-6FkKS3Z7Visxt_1juoH135QWoErzk';
  var ASKED = { home: 'sukoda_push_asked_home_v2', desk: 'sukoda_push_asked_desk_v2' };
  var T = {
    label: { et: 'Teavitused', en: 'Notifications', ru: 'Уведомления', es: 'Avisos' },
    homeLead: {
      et: 'Saad teate, kui sinu soovile vastatakse, ja meeldetuletuse päev enne visiiti.',
      en: 'You are notified when your request is answered and reminded the day before a visit.',
      ru: 'Сообщим, когда ответят на вашу заявку, и напомним за день до визита.',
      es: 'Te avisaremos cuando respondan a tu solicitud y te recordaremos la visita el día antes.',
    },
    deskLead: {
      et: 'Saad teate kohe, kui klient saadab soovi. Hommikul saad teada, mitu kodu sind täna ootab.',
      en: 'You are notified as soon as a client sends a request. In the morning you see how many homes you have that day.',
      ru: 'Сообщим сразу, когда клиент отправит заявку. Утром напомним, сколько домов у вас сегодня.',
      es: 'Te avisaremos en cuanto un cliente envíe una solicitud. Por la mañana sabrás cuántas casas tienes ese día.',
    },
    allow: { et: 'Luba teavitused', en: 'Allow notifications', ru: 'Разрешить уведомления', es: 'Activar avisos' },
    later: { et: 'Hiljem', en: 'Not now', ru: 'Позже', es: 'Más tarde' },
  };
  var bound = false;
  var current = null;

  // Every language this card has texts for (functions/lib/keeled.js); anything else reads Estonian
  function langOf(lang) {
    return T.label[lang] ? lang : 'et';
  }

  function t(key, lang) {
    var row = T[key] || {};
    return row[langOf(lang)] || row.et || '';
  }

  function supported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }

  function asked(audience) {
    try { return localStorage.getItem(ASKED[audience] || ASKED.home) === '1'; } catch (e) { return false; }
  }

  function mark(audience) {
    try { localStorage.setItem(ASKED[audience] || ASKED.home, '1'); } catch (e) {}
  }

  // Per session, not per tab: „Logi välja kõikjalt“ empties the server's list, and a new sign-in in the same tab
  // has to register the browser again
  function synced(opts) {
    try { return sessionStorage.getItem('sukoda_push_synced_' + opts.audience) === opts.token; } catch (e) { return false; }
  }

  function markSynced(opts) {
    try { sessionStorage.setItem('sukoda_push_synced_' + opts.audience, opts.token); } catch (e) {}
  }

  function hide() {
    var el = document.getElementById('push-offer');
    if (el) el.hidden = true;
  }

  function fill(opts) {
    var el = document.getElementById('push-offer');
    if (!el) return;
    var label = el.querySelector('[data-push-label]');
    var lead = el.querySelector('[data-push-lead]');
    var allow = el.querySelector('[data-push-allow]');
    var later = el.querySelector('[data-push-later]');
    if (label) label.textContent = t('label', opts.lang);
    if (lead) lead.textContent = t(opts.audience === 'desk' ? 'deskLead' : 'homeLead', opts.lang);
    if (allow) allow.textContent = t('allow', opts.lang);
    if (later) later.textContent = t('later', opts.lang);
    el.hidden = false;
  }

  function keyBytes(base64String) {
    var padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function subscribe(opts) {
    if (synced(opts)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function (reg) {
        return reg.pushManager.getSubscription().then(function (existing) {
          if (existing) return existing;
          return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC) });
        });
      })
      .then(function (sub) {
        var json = sub.toJSON();
        return fetch('/api/haldus/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + opts.token },
          body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
        });
      })
      .then(function (res) {
        if (res && res.ok) {
          mark(opts.audience);
          markSynced(opts);
        }
        hide();
      })
      .catch(function () { hide(); });
  }

  function bind() {
    if (bound) return;
    var el = document.getElementById('push-offer');
    if (!el) return;
    bound = true;
    var allow = el.querySelector('[data-push-allow]');
    var later = el.querySelector('[data-push-later]');
    if (allow) {
      allow.addEventListener('click', function () {
        if (!current) return;
        var opts = current;
        Notification.requestPermission().then(function (perm) {
          if (perm === 'granted') subscribe(opts);
          else { mark(opts.audience); hide(); }
        }).catch(function () { mark(opts.audience); hide(); });
      });
    }
    if (later) {
      later.addEventListener('click', function () {
        if (current) mark(current.audience);
        hide();
      });
    }
  }

  function offer(opts) {
    if (!opts || !opts.token || !opts.when) return;
    if (!supported()) return;
    current = opts;
    bind();
    if (Notification.permission === 'granted') {
      subscribe(opts);
      return;
    }
    if (Notification.permission !== 'default') return;
    if (asked(opts.audience)) return;
    fill(opts);
  }

  window.SUKODA_PUSH = { offer: offer };
})();

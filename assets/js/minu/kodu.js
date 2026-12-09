/* Kodu view. Classic script (script src), not a Vite module. */
(function (root) {
  var bucket = root.SUKODA_MINU = root.SUKODA_MINU || {};
  var dict = bucket.dict = bucket.dict || {};
Object.assign(dict, {
  tabKodu: { et: 'Kodu', en: 'Home', ru: 'Главная' },
  tabServices: { et: 'Telli', en: 'Book', ru: 'Услуги' },
  tabMine: { et: 'Konto', en: 'Account', ru: 'Профиль' },
  tabHome: { et: 'Kaust', en: 'Folder', ru: 'Папка' },
  tabCalendar: { et: 'Ajad', en: 'Times', ru: 'Время' },
  hello: { et: 'Tere, ', en: 'Hello, ', ru: 'Здравствуйте, ' },
  logOut: { et: 'Logi välja', en: 'Log out', ru: 'Выйти' },
  warrantyUntil: { et: 'Garantii kuni {date}', en: 'Warranty until {date}', ru: 'Гарантия до {date}' },
  nextEyebrow: { et: 'Järgmine', en: 'Next', ru: 'Дальше' },
  unpaidPendingTitle: { et: 'Makse on veel tegemata', en: 'The payment is not done yet', ru: 'Оплата ещё не поступила' },
  unpaidPendingBody: { et: 'Koristuse aeg kinnitub pärast makset. Kui oled juba maksnud, kontrolli uuesti.', en: 'The cleaning time is confirmed after payment. If you have already paid, check again.', ru: 'Время уборки подтвердится после оплаты. Если вы уже оплатили, проверьте снова.' },
  unpaidFailedTitle: { et: 'Makse ei läinud läbi', en: 'The payment did not go through', ru: 'Оплата не прошла' },
  unpaidFailedBody: { et: 'Pank ei kinnitanud makset. Kui oled makse uuesti teinud, kontrolli siin.', en: 'The bank did not confirm the payment. If you have paid again, check here.', ru: 'Банк не подтвердил оплату. Если вы оплатили снова, проверьте здесь.' },
  checkAgain: { et: 'Kontrolli uuesti', en: 'Check again', ru: 'Проверить снова' },
  notCoveredBody: { et: 'Probleem ei kuulu garantiisse. Ava vastus ja otsusta, mida edasi teha.', en: 'The problem is not under warranty. Open the reply and decide what to do next.', ru: 'Проблема не входит в гарантию. Откройте ответ и решите, что делать дальше.' },
  needsNewTime: { et: 'Pakutud aeg ei sobinud. Paku teist aega.', en: 'The suggested time did not work. Suggest another time.', ru: 'Предложенное время не подошло. Предложите другое время.' },
  openReply: { et: 'Ava vastus', en: 'Open the reply', ru: 'Открыть ответ' },
  openIt: { et: 'Ava', en: 'Open', ru: 'Открыть' },
  suggestDay: { et: 'Paku teist aega', en: 'Suggest another time', ru: 'Предложить другое время' },
  proposalEyebrow: { et: '{name} pakub aega', en: '{name} suggests a time', ru: '{name} предлагает время' },
  proposalEyebrowAny: { et: 'Sulle pakutakse aega', en: 'A time is suggested for you', ru: 'Вам предлагают время' },
  proposalFits: { et: 'Sobib', en: 'That works', ru: 'Подходит' },
  proposalOther: { et: 'Paku teist aega', en: 'Suggest another time', ru: 'Предложить другое время' },
  proposalFailed: { et: 'Aega ei saanud kinnitada. Proovi uuesti.', en: 'The time could not be confirmed. Try again.', ru: 'Не удалось подтвердить время. Повторите попытку.' },
  proposalOtherPh: { et: 'Kirjuta, mis päev ja kell sulle sobib', en: 'Write which day and time suits you', ru: 'Напишите, какой день и время вам подходят' },
  waitingReply: { et: 'Vastus on veel tulemata. Kui tahad midagi lisada, ava ja kirjuta juurde.', en: 'The reply has not come yet. To add something, open it and write below.', ru: 'Ответ ещё не пришёл. Чтобы что-то добавить, откройте и напишите ниже.' },
  replyReadyBody: { et: 'Vastus on kirjas. Ava ja loe.', en: 'The reply is here. Open it and read.', ru: 'Ответ пришёл. Откройте, чтобы прочитать.' },
  alsoWaiting: { et: 'Vastus on veel tulemata: {name}.', en: 'Still waiting for a reply: {name}.', ru: 'Ответ ещё не пришёл: {name}.' },
  pendingTitle: { et: 'Uus aeg on kinnitamisel', en: 'A new time is waiting for confirmation', ru: 'Новое время ждёт подтверждения' },
  pendingDropped: { et: '{asked}. Senine aeg jääb ära.', en: '{asked}. The previous time is cancelled.', ru: '{asked}. Прежнее время отменяется.' },
  pendingDroppedShort: { et: 'Senine aeg jääb ära.', en: 'The previous time is cancelled.', ru: 'Прежнее время отменяется.' },
  dropsAway: { et: ' jääb ära.', en: ' is cancelled.', ru: ' отменяется.' },
  seeCalendar: { et: 'Ava kalender', en: 'Open the calendar', ru: 'Открыть календарь' },
  reschedule: { et: 'Muuda aega', en: 'Change the time', ru: 'Изменить время' },
  visitDo: { et: 'Kui aeg ei sobi, muuda aega.', en: 'If the time does not suit, change the time.', ru: 'Если время не подходит, измените его.' },
  visitAway: { et: 'Visiidi päeval oled eemal.', en: 'You are away on the visit day.', ru: 'В день визита вас нет дома.' },
  thenVisit: { et: 'Järgmine visiit on {when} kell {time}.', en: 'The next visit is {when} at {time}.', ru: 'Следующий визит {when} в {time}.' },
  awayTitle: { et: 'Oled eemal', en: 'You are away', ru: 'Вы в отъезде' },
  awayBody: { et: '{range}. Kui plaan muutub, muuda kuupäevi.', en: '{range}. If the plan changes, change the dates.', ru: '{range}. Если планы изменились, измените даты.' },
  editAway: { et: 'Muuda eemalolekut', en: 'Change the away dates', ru: 'Изменить даты отъезда' },
  firstOpenTitle: { et: 'Kolm asja enne esimest visiiti', en: 'Three things before the first visit', ru: 'Три вещи до первого визита' },
  firstOpenBody: { et: 'Kirjuta, kus on voodipesu, milliseid lilli eelistad ja kuidas koduhoidja sisse saab. Koduhoidja näeb vastuseid igal visiidil.', en: 'Write where the linens are, which flowers you prefer and how the housekeeper gets in. The housekeeper sees these answers on every visit.', ru: 'Напишите, где лежит постельное бельё, какие цветы вы предпочитаете и как специалист по дому попадёт внутрь. Он видит эти ответы при каждом визите.' },
  firstOpenAction: { et: 'Täida', en: 'Fill in', ru: 'Заполнить' },
  upcomingTitle: { et: 'Järgmised visiidid', en: 'Upcoming visits', ru: 'Ближайшие визиты' },
  upcomingEmpty: { et: 'Kinnitatud aega veel ei ole. Telli koristus, kui soovid.', en: 'No time is confirmed yet. Order a clean if you wish.', ru: 'Подтверждённого времени пока нет. Закажите уборку, если хотите.' },
  orderCleanBtn: { et: 'Telli koristus', en: 'Order a clean', ru: 'Заказать уборку' },
  pastTitle: { et: 'Tehtud visiidid', en: 'Past visits', ru: 'Прошедшие визиты' },
  lastVisitLabel: { et: 'Viimane visiit', en: 'Last visit', ru: 'Последний визит' },
  greetTitle: { et: '{name} kutsus sind', en: '{name} invited you', ru: '{name} приглашает вас' },
  greetTitleAny: { et: 'Tere tulemast', en: 'Welcome', ru: 'Добро пожаловать' },
  greetBody: { et: 'Siin näed oma aegu, saad aega muuta ja {to} soove saata. Sulle on see tasuta.', en: 'Here you can see your visits, change a time and send requests to {name}. It is free for you.', ru: 'Здесь видны ваши визиты, можно перенести время и отправить пожелание. Для вас это бесплатно.' },
  greetBodyAny: { et: 'Siin näed oma aegu, saad aega muuta ja soove saata. Sulle on see tasuta.', en: 'Here you can see your visits, change a time and send requests. It is free for you.', ru: 'Здесь видны ваши визиты, можно перенести время и отправить пожелание. Для вас это бесплатно.' },
  greetOpen: { et: 'Ava oma kodu', en: 'Open your home', ru: 'Открыть свой дом' },
  nextVisitEyebrow: { et: 'Järgmine visiit', en: 'Next visit', ru: 'Следующий визит' },
  feedbackShort: { et: 'Jäta tagasiside', en: 'Leave feedback', ru: 'Оставить отзыв' },
  writeTo: { et: 'Kirjuta {name}', en: 'Message {name}', ru: 'Написать {name}' },
  doneOn: { et: 'Tehtud {date}', en: 'Done {date}', ru: 'Сделано {date}' },
  feedbackAction: { et: 'Jäta tagasiside või märkus', en: 'Leave feedback or a note', ru: 'Оставить отзыв или заметку' },
  leaveFeedback: { et: 'Tagasiside', en: 'Feedback', ru: 'Отзыв' },
  writeCleaner: { et: 'Kirjuta koduhoidjale', en: 'Write to the housekeeper', ru: 'Написать специалисту по дому' },
  standingTitle: { et: 'Püsikoristus', en: 'Standing clean', ru: 'Регулярная уборка' },
  allClearTitle: { et: 'Järgmist visiiti ei ole plaanis', en: 'No visit is planned', ru: 'Визитов пока не запланировано' },
  allClearOrderBody: { et: 'Kui vajad koristust või remondimeest, ava Telli.', en: 'If you need a clean or a handyman, open Book.', ru: 'Если нужна уборка или мастер, откройте «Услуги».' },
  orderService: { et: 'Telli teenus', en: 'Order a service', ru: 'Заказать услугу' },
  reportProblem: { et: 'Teata probleemist', en: 'Report a problem', ru: 'Сообщить о проблеме' },
  loadingTitle: { et: 'Vaatan, mis sind ootab', en: 'Checking what is waiting', ru: 'Проверяем, что вас ждёт' },
  loadingBody: { et: 'Üks hetk.', en: 'One moment.', ru: 'Одну секунду.' },
  emergency: { et: 'Avarii 24h', en: 'Emergency 24h', ru: 'Аварийная служба 24 ч' },
  cleaning: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка' },
  flowers: { et: 'Lilled', en: 'Flowers', ru: 'Цветы' },
  replyTitle: { et: 'Vastus', en: 'Reply', ru: 'Ответ' },
  sentOn: { et: 'Saadetud {date}', en: 'Sent {date}', ru: 'Отправлено {date}' },
  newTimePending: { et: 'Uus aeg ootel: {what}', en: 'New time pending: {what}', ru: 'Новое время ждёт: {what}' },
  pending: { et: 'Ootel', en: 'Pending', ru: 'Ждёт' },
  overdue: { et: 'Üle aja', en: 'Overdue', ru: 'Срок прошёл' },
  dueSoon: { et: 'Peagi', en: 'Due', ru: 'Скоро' },
  overdueOn: { et: 'Aeg möödas · {date}', en: 'Overdue · {date}', ru: 'Срок прошёл · {date}' },
  dueOn: { et: 'Peagi · {date}', en: 'Soon · {date}', ru: 'Скоро · {date}' },
  orderDoer: { et: 'telli: {name}', en: 'order: {name}', ru: 'закажите: {name}' },
  statusRequested: { et: 'Ootab vastust', en: 'Awaiting reply', ru: 'Ждёт ответа' },
  statusConfirmed: { et: 'Kinnitatud', en: 'Confirmed', ru: 'Подтверждено' },
  statusCompleted: { et: 'Tehtud', en: 'Done', ru: 'Сделано' },
  statusAnswered: { et: 'Vastatud', en: 'Answered', ru: 'Ответ дан' },
  statusDeclined: { et: 'Vajab uut aega', en: 'Needs a new time', ru: 'Нужно новое время' },
  statusCancelled: { et: 'Tühistatud', en: 'Cancelled', ru: 'Отменено' },
  statusReviewed: { et: 'Vaadatud üle', en: 'Reviewed', ru: 'Просмотрено' },
  notedOpen: { et: 'Panime soovi kirja. Kui see teenus sinu kodule avaneb, anname ise teada.', en: 'We noted your wish. If this service opens for your home, we will let you know.', ru: 'Мы записали ваше пожелание. Если эта услуга откроется для вашего дома, мы сообщим.' },
  questionIn: { et: 'Küsimus on kirjas. Vastus tuleb siia.', en: 'The question is noted. The reply comes here.', ru: 'Вопрос записан. Ответ придёт сюда.' },
  issueIn: { et: 'Probleem on kirjas. Vastus tuleb siia.', en: 'The problem is noted. The reply comes here.', ru: 'Проблема записана. Ответ придёт сюда.' },
  visitIn: { et: 'Soov on kirjas. Kui aeg on kinnitatud, näed aega Kodu vaates.', en: 'The request is noted. Once the time is confirmed, you will see it on the Home tab.', ru: 'Заявка записана. Когда время подтвердят, вы увидите его на вкладке «Главная».' },
  questionNamed: { et: '{name} vastab kirjalikult. Vastus tuleb siia.', en: '{name} answers in writing. The reply comes here.', ru: '{name} ответит письменно. Ответ придёт сюда.' },
  issueNamed: { et: '{name} vaatab probleemi üle. Vastus tuleb siia.', en: '{name} reviews the problem. The reply comes here.', ru: '{name} рассмотрит проблему. Ответ придёт сюда.' },
  visitNamed: { et: '{name} kinnitab aja. Kinnitus tuleb siia.', en: '{name} confirms the time. The confirmation comes here.', ru: '{name} подтвердит время. Подтверждение придёт сюда.' },
  proposeQuiet: { et: 'Uus aeg on kinnitamisel. Senine aeg jääb ära.', en: 'The new time is waiting for confirmation. The previous time is cancelled.', ru: 'Новое время ждёт подтверждения. Прежнее время отменяется.' },
  proposeNamed: { et: 'Uus aeg on kinnitamisel. Senine aeg jääb ära.', en: 'The new time is waiting for confirmation. The previous time is cancelled.', ru: 'Новое время ждёт подтверждения. Прежнее время отменяется.' },
});

const FAILED_SUB = new Set(['past_due', 'unpaid', 'incomplete', 'incomplete_expired']);

function unpaidKind(order) {
  if (!order) return '';
  if (FAILED_SUB.has(order.subscriptionStatus)) return 'failed';
  if (order.status === 'pending') return 'pending';
  return '';
}

function dayOf(iso) {
  return iso ? String(iso).slice(0, 10) : '';
}

function awayCovers(away, day) {
  if (!day) return false;
  return (away || []).some((p) => p && p.from && p.from <= day && day <= (p.to || p.from));
}

function awayRange(vm) {
  const list = (vm.extras && vm.extras.away) || [];
  return list.map((p) => vm.awayRange(p)).join(' · ');
}

/** A card title starts its line, so the weekday gets its capital (portal-html.mdc, Dates) */
const capFirst = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function reqTitle(vm, r) {
  if (!r) return vm.t('replyTitle');
  if (vm.lang === 'et') return r.serviceName || vm.t('replyTitle');
  return r.serviceNameEn || r.serviceName || vm.t('replyTitle');
}

function askedWhen(vm, request) {
  if (!request || !request.preferredDate) return '';
  const raw = String(request.preferredDate);
  const iso = raw.length === 10 ? raw + 'T12:00:00' : raw;
  const date = vm.formatDate(iso);
  return request.preferredTime ? date + ' ' + request.preferredTime : date;
}

function thenVisit(vm) {
  const visit = (vm.upcomingBookings || [])[0];
  if (!visit) return '';
  return vm.t('thenVisit', { when: vm.formatDate(visit.scheduledAt), time: vm.formatTime(visit.scheduledAt) });
}

function waitingQuestion(requests) {
  return (requests || []).find((r) => r.status === 'requested' && (r.kind === 'question' || r.kind === 'issue'));
}

/**
 * One card. Money first, then a reply the resident must act on,
 * then the next visit, then a question still waiting, then away, then calm.
 */
function pickNextThing(vm) {
  const t = (key, vars) => vm.t(key, vars);
  const requests = (vm.extras && vm.extras.requests) || [];
  const upcoming = vm.upcomingBookings || [];
  const pay = unpaidKind(vm.order);

  if (pay) {
    const failed = pay === 'failed';
    return {
      kind: 'unpaid',
      refId: '',
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: t(failed ? 'unpaidFailedTitle' : 'unpaidPendingTitle'),
      body: t(failed ? 'unpaidFailedBody' : 'unpaidPendingBody'),
      action: t('checkAgain'),
      action2: '',
      thenLine: thenVisit(vm),
    };
  }

  // The specialist offered a time. It comes before a pending new time, because the offer may be the
  // answer to exactly that; an offer whose start has passed is no longer a card.
  const offered = vm.extrasLoaded && requests.find((r) => r.status === 'requested' && r.proposal && Date.parse(r.proposal.startAt) > (vm.nowMs || Date.now()));
  if (offered) {
    const who = String(offered.providerName || '').trim().split(' ')[0];
    return {
      kind: 'proposal',
      refId: offered.id,
      pending: false,
      eyebrow: who ? t('proposalEyebrow', { name: who }) : t('proposalEyebrowAny'),
      title: capFirst(vm.formatDate(offered.proposal.startAt)) + ', ' + vm.formatTime(offered.proposal.startAt),
      body: [reqTitle(vm, offered), offered.proposal.price || offered.price].filter(Boolean).join(' · '),
      action: t('proposalFits'),
      action2: t('proposalOther'),
      kind2: 'proposalOther',
      thenLine: '',
    };
  }

  const pendingReq = vm.extrasLoaded && requests.find((r) => r.type === 'reschedule' && r.status === 'requested');
  const pendingId = (pendingReq && pendingReq.targetBookingId) || ((vm.pendingRescheduleIds || [])[0] || '');
  if (pendingReq || pendingId) {
    const asked = pendingReq ? askedWhen(vm, pendingReq) : '';
    return {
      kind: 'visit',
      refId: pendingId,
      pending: true,
      eyebrow: t('nextEyebrow'),
      title: t('pendingTitle'),
      body: asked ? t('pendingDropped', { asked }) : t('pendingDroppedShort'),
      action: t('seeCalendar'),
      thenLine: '',
    };
  }

  const declined = vm.extrasLoaded && requests.find((r) => r.status === 'declined');
  if (declined) {
    const notCovered = typeof vm.isNotCovered === 'function' && vm.isNotCovered(declined);
    return {
      kind: 'request',
      refId: declined.id,
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: reqTitle(vm, declined),
      body: notCovered ? t('notCoveredBody') : t('needsNewTime'),
      action: notCovered ? t('openReply') : t('suggestDay'),
      thenLine: thenVisit(vm),
    };
  }

  const visit = upcoming[0];
  if (visit) {
    const whenBits = [vm.formatTime(visit.scheduledAt), vm.visitLabel(visit), vm.showProvider ? (visit.providerName || (vm.order && vm.order.provider && vm.order.provider.name) || '') : ''].filter(Boolean).join(' · ');
    const away = awayCovers(vm.extras && vm.extras.away, dayOf(visit.scheduledAt));
    let body = whenBits ? whenBits + '. ' + t('visitDo') : t('visitDo');
    if (away) body += ' ' + t('visitAway');
    const waiting = vm.extrasLoaded && waitingQuestion(requests);
    return {
      kind: 'visit',
      refId: visit.id,
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: capFirst(vm.formatDate(visit.scheduledAt)),
      body,
      away,
      action: t('reschedule'),
      thenLine: waiting ? t('alsoWaiting', { name: reqTitle(vm, waiting) }) : '',
    };
  }

  const answer = vm.extrasLoaded && requests.find((r) => r.status === 'answered');
  if (answer) {
    return {
      kind: 'request',
      refId: answer.id,
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: reqTitle(vm, answer),
      body: t('replyReadyBody'),
      action: t('openReply'),
      thenLine: '',
    };
  }

  const waiting = vm.extrasLoaded && waitingQuestion(requests);
  if (waiting) {
    return {
      kind: 'request',
      refId: waiting.id,
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: reqTitle(vm, waiting),
      body: t('waitingReply'),
      action: t('openIt'),
      thenLine: '',
    };
  }

  if (vm.extrasLoaded && (vm.extras.away || []).length) {
    return {
      kind: 'away',
      refId: '',
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: t('awayTitle'),
      body: t('awayBody', { range: awayRange(vm) }),
      action: t('editAway'),
      thenLine: '',
    };
  }

  if (!vm.extrasLoaded) {
    return {
      kind: 'loading',
      refId: '',
      pending: false,
      eyebrow: t('nextEyebrow'),
      title: t('loadingTitle'),
      body: t('loadingBody'),
      action: '',
      thenLine: '',
    };
  }

  const hp = vm.homeProfile;
  const wantsCleanSetup = vm.hasCleaner !== false && !(vm.showProvider && vm.order && vm.order.source === 'manual' && vm.order.schedule === null);
  if (hp && typeof hp === 'object' && wantsCleanSetup) {
    // A home outside Estonia has no flower field to fill (minu.html homeInEstonia, lõik 5.1), so it is not asked for
    const fields = vm.homeInEstonia === false ? ['linens', 'access'] : ['linens', 'flowerPreference', 'access'];
    const missing = fields.filter((k) => !String(hp[k] || '').trim());
    if (missing.length) {
      return {
        kind: 'profile',
        refId: '',
        pending: false,
        eyebrow: t('nextEyebrow'),
        title: t('firstOpenTitle'),
        body: t('firstOpenBody'),
        action: t('firstOpenAction'),
        thenLine: '',
      };
    }
  }

  return {
    kind: 'calm',
    refId: '',
    pending: false,
    eyebrow: t('nextEyebrow'),
    title: t('allClearTitle'),
    body: t('allClearOrderBody'),
    action: t('orderService'),
    thenLine: '',
  };
}
  bucket.pickNextThing = pickNextThing;
})(typeof globalThis !== 'undefined' ? globalThis : this);

/* Kodu view. Classic script (script src), not a Vite module. */
(function (root) {
  var bucket = root.SUKODA_MINU = root.SUKODA_MINU || {};
  var dict = bucket.dict = bucket.dict || {};
Object.assign(dict, {
  tabKodu: { et: 'Kodu', en: 'Home', ru: 'Главная', es: 'Casa' },
  tabServices: { et: 'Telli', en: 'Book', ru: 'Услуги', es: 'Servicios' },
  tabMine: { et: 'Konto', en: 'Account', ru: 'Аккаунт', es: 'Cuenta' },
  tabHome: { et: 'Kaust', en: 'Folder', ru: 'Папка', es: 'Carpeta' },
  tabCalendar: { et: 'Ajad', en: 'Visits', ru: 'Визиты', es: 'Visitas' },
  hello: { et: 'Tere, ', en: 'Hello, ', ru: 'Здравствуйте, ', es: 'Hola, ' },
  logOut: { et: 'Logi välja', en: 'Sign out', ru: 'Выйти', es: 'Cerrar sesión' },
  warrantyUntil: { et: 'Garantii kuni {date}', en: 'Warranty until {date}', ru: 'Гарантия до {date}', es: 'Garantía hasta el {date}' },
  nextEyebrow: { et: 'Järgmine', en: 'Next', ru: 'Дальше', es: 'Lo siguiente' },
  unpaidPendingTitle: { et: 'Makse on veel tegemata', en: 'The payment has not been made yet', ru: 'Оплата ещё не поступила', es: 'El pago aún está pendiente' },
  unpaidPendingBody: { et: 'Koristuse aeg kinnitub pärast makset. Kui oled juba maksnud, kontrolli uuesti.', en: 'The cleaning time is confirmed after payment. If you have already paid, check again.', ru: 'Время уборки подтвердится после оплаты. Если вы уже оплатили, проверьте снова.', es: 'La hora de la limpieza se confirma después del pago. Si ya has pagado, vuelve a comprobarlo.' },
  unpaidFailedTitle: { et: 'Makse ei läinud läbi', en: 'The payment did not go through', ru: 'Оплата не прошла', es: 'El pago no se ha completado' },
  unpaidFailedBody: { et: 'Pank ei kinnitanud makset. Kui oled makse uuesti teinud, kontrolli siin.', en: 'The bank did not confirm the payment. If you have paid again, check here.', ru: 'Банк не подтвердил оплату. Если вы оплатили снова, проверьте здесь.', es: 'El banco no ha confirmado el pago. Si ya has vuelto a pagar, compruébalo aquí.' },
  checkAgain: { et: 'Kontrolli uuesti', en: 'Check again', ru: 'Проверить снова', es: 'Volver a comprobar' },
  notCoveredBody: { et: 'Probleem ei kuulu garantii alla. Ava vastus ja otsusta, mida edasi teha.', en: 'The problem is not covered by the warranty. Open the reply and decide what to do next.', ru: 'Гарантия на эту проблему не распространяется. Откройте ответ и решите, что делать дальше.', es: 'El problema no entra en la garantía. Abre la respuesta y decide qué hacer.' },
  needsNewTime: { et: 'Pakutud aeg ei sobinud. Paku teist aega.', en: 'The suggested time did not work. Suggest another time.', ru: 'Предложенное время не подошло. Предложите другое время.', es: 'La hora que pediste no está disponible. Propón otra.' },
  openReply: { et: 'Ava vastus', en: 'Open the reply', ru: 'Открыть ответ', es: 'Abrir respuesta' },
  openIt: { et: 'Ava', en: 'Open', ru: 'Открыть', es: 'Abrir' },
  suggestDay: { et: 'Paku teist aega', en: 'Suggest another time', ru: 'Предложить другое время', es: 'Proponer otra hora' },
  proposalEyebrow: { et: '{name} pakub aega', en: '{name} suggests a time', ru: '{name} предлагает время', es: '{name} propone una hora' },
  proposalEyebrowAny: { et: 'Sulle pakutakse aega', en: 'A time has been suggested', ru: 'Вам предлагают время', es: 'Te proponen una hora' },
  proposalFits: { et: 'Sobib', en: 'That works', ru: 'Подходит', es: 'Me viene bien' },
  proposalOther: { et: 'Paku teist aega', en: 'Suggest another time', ru: 'Предложить другое время', es: 'Proponer otra hora' },
  proposalFailed: { et: 'Aega ei saanud kinnitada. Proovi uuesti.', en: 'The time could not be confirmed. Try again.', ru: 'Не удалось подтвердить время. Попробуйте снова.', es: 'No se ha podido confirmar la hora. Inténtalo de nuevo.' },
  proposalOtherPh: { et: 'Kirjuta, mis päev ja kell sulle sobib', en: 'Write which day and time suit you', ru: 'Напишите, какой день и время вам подходят', es: 'Escribe qué día y a qué hora te viene bien' },
  waitingReply: { et: 'Vastus on veel tulemata. Kui tahad midagi lisada, ava ja kirjuta juurde.', en: 'The reply has not come yet. To add something, open the request and send a message.', ru: 'Ответ ещё не пришёл. Чтобы что-то добавить, откройте переписку и напишите.', es: 'Aún no hay respuesta. Si quieres añadir algo, toca «Abrir» y escríbelo debajo.' },
  replyReadyBody: { et: 'Sulle on vastatud. Ava ja loe.', en: 'You have a reply. Open it to read it.', ru: 'Ответ пришёл. Откройте, чтобы прочитать.', es: 'Ya hay respuesta. Ábrela para leerla.' },
  alsoWaiting: { et: 'Vastus on veel tulemata: {name}.', en: 'Still waiting for a reply: {name}.', ru: 'Ответ ещё не пришёл: {name}.', es: 'Aún sin respuesta: {name}.' },
  pendingTitle: { et: 'Uus aeg ootab kinnitust', en: 'A new time is waiting for confirmation', ru: 'Новое время ждёт подтверждения', es: 'La nueva hora está pendiente de confirmación' },
  pendingDropped: { et: '{asked}. Senine aeg jääb ära.', en: '{asked}. The previous time is cancelled.', ru: '{asked}. Прежнее время отменяется.', es: '{asked}. La hora anterior se cancela.' },
  pendingDroppedShort: { et: 'Senine aeg jääb ära.', en: 'The previous time is cancelled.', ru: 'Прежнее время отменяется.', es: 'La hora anterior se cancela.' },
  dropsAway: { et: ' jääb ära.', en: ' is cancelled.', ru: ' — это время отменяется.', es: ' se cancela.' },
  seeCalendar: { et: 'Vaata aegu', en: 'See visits', ru: 'Посмотреть визиты', es: 'Ver visitas' },
  reschedule: { et: 'Muuda aega', en: 'Change the time', ru: 'Изменить время', es: 'Cambiar hora' },
  visitDo: { et: 'Kui aeg ei sobi, muuda aega.', en: 'If the time does not suit, change the time.', ru: 'Если время не подходит, измените его.', es: 'Si la hora no te viene bien, cámbiala.' },
  visitAway: { et: 'Visiidi päeval oled eemal.', en: 'You are away on the day of the visit.', ru: 'В день визита вас не будет дома.', es: 'El día de la visita estás fuera.' },
  thenVisit: { et: 'Järgmine visiit: {when} kell {time}.', en: 'Next visit: {when} at {time}.', ru: 'Следующий визит: {when} в {time}.', es: 'Próxima visita: {when}, {time}.' },
  awayTitle: { et: 'Oled eemal', en: 'You are away', ru: 'Вы в отъезде', es: 'Estás fuera' },
  awayBody: { et: '{range}. Kui plaan muutub, muuda kuupäevi.', en: '{range}. If the plan changes, change the dates.', ru: '{range}. Если планы изменились, измените даты.', es: '{range}. Si cambian tus planes, cambia las fechas.' },
  editAway: { et: 'Muuda eemalolekut', en: 'Change the away dates', ru: 'Изменить даты отъезда', es: 'Cambiar ausencia' },
  firstOpenTitle: { et: 'Kolm asja enne esimest visiiti', en: 'Three things before the first visit', ru: 'Три вещи до первого визита', es: 'Tres cosas antes de la primera visita' },
  firstOpenTitleTwo: { et: 'Kaks asja enne esimest visiiti', en: 'Two things before the first visit', ru: 'Две вещи до первого визита', es: 'Dos cosas antes de la primera visita' },
  firstOpenBodyTwo: { et: 'Kirjuta, kus on voodipesu ja kuidas koduhoidja sisse saab. Koduhoidja näeb vastuseid igal visiidil.', en: 'Write where the bed linen is and how the housekeeper gets in. The housekeeper sees these answers on every visit.', ru: 'Напишите, где лежит постельное бельё и как специалист по дому попадёт внутрь. Он видит эти ответы при каждом визите.', es: 'Escribe dónde está la ropa de cama y cómo entra tu limpiadora. Verá estas respuestas en cada visita.' },
  firstOpenBody: { et: 'Kirjuta, kus on voodipesu, milliseid lilli eelistad ja kuidas koduhoidja sisse saab. Koduhoidja näeb vastuseid igal visiidil.', en: 'Write where the bed linen is, which flowers you prefer and how the housekeeper gets in. The housekeeper sees these answers on every visit.', ru: 'Напишите, где лежит постельное бельё, какие цветы вы предпочитаете и как специалист по дому попадёт внутрь. Он видит эти ответы при каждом визите.', es: 'Escribe dónde está la ropa de cama, qué flores prefieres y cómo entra tu limpiadora. Verá estas respuestas en cada visita.' },
  firstOpenAction: { et: 'Täida', en: 'Fill in', ru: 'Заполнить', es: 'Completar' },
  upcomingTitle: { et: 'Järgmised visiidid', en: 'Upcoming visits', ru: 'Ближайшие визиты', es: 'Próximas visitas' },
  upcomingEmpty: { et: 'Kinnitatud aega veel ei ole. Telli koristus, kui soovid.', en: 'No time is confirmed yet. Book a clean if you need one.', ru: 'Подтверждённого времени пока нет. Закажите уборку, если хотите.', es: 'Aún no hay ninguna hora confirmada. Solicita una limpieza si quieres.' },
  orderCleanBtn: { et: 'Telli koristus', en: 'Book a clean', ru: 'Заказать уборку', es: 'Solicitar limpieza' },
  pastTitle: { et: 'Tehtud visiidid', en: 'Past visits', ru: 'Прошедшие визиты', es: 'Visitas realizadas' },
  lastVisitLabel: { et: 'Viimane visiit', en: 'Last visit', ru: 'Последний визит', es: 'Última visita' },
  greetTitle: { et: '{name} kutsus sind', en: '{name} invited you', ru: '{name} приглашает вас', es: '{name} te ha invitado' },
  greetTitleAny: { et: 'Tere tulemast', en: 'Welcome', ru: 'Добро пожаловать', es: 'Te damos la bienvenida' },
  greetBody: { et: 'Siin näed oma aegu, saad aega muuta ja {to} soove saata. Sulle on see tasuta.', en: 'Here you can see your visits, change a time and send requests to {name}. It is free for you.', ru: 'Здесь видны ваши визиты, можно перенести время и отправить пожелание. Для вас это бесплатно.', es: 'Aquí ves tus visitas, puedes cambiar una hora y enviar solicitudes a {to}. Para ti es gratis.' },
  greetBodyAny: { et: 'Siin näed oma aegu, saad aega muuta ja soove saata. Sulle on see tasuta.', en: 'Here you can see your visits, change a time and send requests. It is free for you.', ru: 'Здесь видны ваши визиты, можно перенести время и отправить пожелание. Для вас это бесплатно.', es: 'Aquí ves tus visitas, puedes cambiar una hora y enviar solicitudes. Para ti es gratis.' },
  greetOpen: { et: 'Ava oma kodu', en: 'Open your home', ru: 'Открыть свой дом', es: 'Abrir tu casa' },
  nextVisitEyebrow: { et: 'Järgmine visiit', en: 'Next visit', ru: 'Следующий визит', es: 'Próxima visita' },
  feedbackShort: { et: 'Jäta tagasiside', en: 'Leave feedback', ru: 'Оставить отзыв', es: 'Dejar comentario' },
  writeTo: { et: 'Kirjuta {name}', en: 'Message {name}', ru: 'Написать: {name}', es: 'Escribir a {name}' },
  doneOn: { et: 'Tehtud {date}', en: 'Done {date}', ru: 'Сделано {date}', es: 'Hecho el {date}' },
  feedbackAction: { et: 'Jäta tagasiside või märkus', en: 'Leave feedback or a note', ru: 'Оставить отзыв или заметку', es: 'Dejar un comentario o una nota' },
  leaveFeedback: { et: 'Tagasiside', en: 'Feedback', ru: 'Отзыв', es: 'Comentar' },
  writeCleaner: { et: 'Kirjuta koduhoidjale', en: 'Write to the housekeeper', ru: 'Написать специалисту по дому', es: 'Escribir a tu limpiadora' },
  standingTitle: { et: 'Püsikoristus', en: 'Standing clean', ru: 'Регулярная уборка', es: 'Limpieza periódica' },
  allClearTitle: { et: 'Järgmist visiiti ei ole plaanis', en: 'No visit is planned', ru: 'Визитов пока не запланировано', es: 'No hay ninguna visita prevista' },
  allClearOrderBody: { et: 'Kui vajad koristust või remondimeest, ava Telli.', en: 'If you need a clean or a handyman, open the Book tab.', ru: 'Если нужна уборка или мастер, откройте «Услуги».', es: 'Si necesitas una limpieza o una reparación, abre Servicios.' },
  orderService: { et: 'Telli teenus', en: 'Book a service', ru: 'Заказать услугу', es: 'Solicitar servicio' },
  reportProblem: { et: 'Teata probleemist', en: 'Report a problem', ru: 'Сообщить о проблеме', es: 'Comunicar una incidencia' },
  loadingTitle: { et: 'Vaatan, mis sind ootab', en: 'Checking what is waiting for you', ru: 'Проверяем, что вас ждёт', es: 'Comprobando qué te espera' },
  loadingBody: { et: 'Üks hetk.', en: 'One moment.', ru: 'Одну секунду.', es: 'Un momento.' },
  emergency: { et: 'Avarii 24h', en: 'Emergency 24h', ru: 'Аварийная служба 24 ч', es: 'Urgencias 24 h' },
  cleaning: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка', es: 'Limpieza' },
  flowers: { et: 'Lilled', en: 'Flowers', ru: 'Цветы', es: 'Flores' },
  replyTitle: { et: 'Vastus', en: 'Reply', ru: 'Ответ', es: 'Respuesta' },
  sentOn: { et: 'Saadetud {date}', en: 'Sent {date}', ru: 'Отправлено {date}', es: 'Enviado el {date}' },
  newTimePending: { et: 'Uus aeg ootel: {what}', en: 'New time pending: {what}', ru: 'Новое время ждёт: {what}', es: 'Nueva hora pendiente: {what}' },
  pending: { et: 'Ootel', en: 'Pending', ru: 'Ждёт', es: 'Pendiente' },
  overdue: { et: 'Üle aja', en: 'Overdue', ru: 'Срок прошёл', es: 'Con retraso' },
  dueSoon: { et: 'Peagi', en: 'Due', ru: 'Скоро', es: 'Pronto' },
  overdueOn: { et: 'Tähtaeg möödas · {date}', en: 'Overdue · {date}', ru: 'Срок прошёл · {date}', es: 'Plazo vencido · {date}' },
  dueOn: { et: 'Peagi · {date}', en: 'Soon · {date}', ru: 'Скоро · {date}', es: 'Pronto · {date}' },
  orderDoer: { et: 'telli: {name}', en: 'order: {name}', ru: 'закажите: {name}', es: 'solicítalo a {name}' },
  statusRequested: { et: 'Ootab vastust', en: 'Awaiting reply', ru: 'Ждёт ответа', es: 'Esperando respuesta' },
  statusConfirmed: { et: 'Kinnitatud', en: 'Confirmed', ru: 'Подтверждено', es: 'Confirmada' },
  statusCompleted: { et: 'Tehtud', en: 'Done', ru: 'Сделано', es: 'Hecha' },
  statusAnswered: { et: 'Vastatud', en: 'Answered', ru: 'Есть ответ', es: 'Respondida' },
  statusDeclined: { et: 'Vajab uut aega', en: 'Needs a new time', ru: 'Нужно новое время', es: 'Necesita otra hora' },
  statusCancelled: { et: 'Tühistatud', en: 'Cancelled', ru: 'Отменено', es: 'Cancelada' },
  statusReviewed: { et: 'Üle vaadatud', en: 'Reviewed', ru: 'Рассмотрено', es: 'Revisada' },
  notedOpen: { et: 'Panime soovi kirja. Kui see teenus sinu kodule avaneb, anname ise teada.', en: 'We noted your request. If this service opens for your home, we will let you know.', ru: 'Мы записали ваше пожелание. Если эта услуга откроется для вашего дома, мы сообщим.', es: 'Hemos anotado tu solicitud. Si este servicio llega a estar disponible para tu casa, te avisaremos.' },
  questionIn: { et: 'Küsimus on kirjas. Vastus tuleb siia.', en: 'Your question has been received. The reply comes here.', ru: 'Вопрос записан. Ответ придёт сюда.', es: 'Hemos recibido tu pregunta. La respuesta te llega aquí.' },
  issueIn: { et: 'Probleem on kirjas. Vastus tuleb siia.', en: 'The problem is noted. The reply comes here.', ru: 'Проблема записана. Ответ придёт сюда.', es: 'Incidencia anotada. La respuesta te llega aquí.' },
  visitIn: { et: 'Soov on kirjas. Kui aeg on kinnitatud, näed aega Kodu vaates.', en: 'The request is noted. Once the time is confirmed, you will see it on the Home tab.', ru: 'Заявка записана. Когда время подтвердят, вы увидите его на вкладке «Главная».', es: 'Solicitud anotada. Cuando se confirme la hora, la verás en la pestaña Casa.' },
  questionNamed: { et: '{name} vastab kirjalikult. Vastus tuleb siia.', en: '{name} answers in writing. The reply comes here.', ru: '{name} ответит письменно. Ответ придёт сюда.', es: '{name} te responde por escrito. La respuesta te llega aquí.' },
  issueNamed: { et: '{name} vaatab probleemi üle. Vastus tuleb siia.', en: '{name} reviews the problem. The reply comes here.', ru: '{name} рассмотрит проблему. Ответ придёт сюда.', es: '{name} revisa el problema. La respuesta te llega aquí.' },
  visitNamed: { et: '{name} kinnitab aja. Kinnitus tuleb siia.', en: '{name} confirms the time. The confirmation comes here.', ru: '{name} подтвердит время. Подтверждение придёт сюда.', es: '{name} confirma la hora. La confirmación te llega aquí.' },
  proposeQuiet: { et: 'Uus aeg ootab kinnitust. Senine aeg jääb ära.', en: 'The new time is waiting for confirmation. The previous time is cancelled.', ru: 'Новое время ждёт подтверждения. Прежнее время отменяется.', es: 'La nueva hora está pendiente de confirmación. La hora anterior se cancela.' },
  proposeNamed: { et: 'Uus aeg ootab kinnitust. Senine aeg jääb ära.', en: 'The new time is waiting for confirmation. The previous time is cancelled.', ru: 'Новое время ждёт подтверждения. Прежнее время отменяется.', es: 'La nueva hora está pendiente de confirmación. La hora anterior se cancela.' },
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
  return (r.serviceNames && r.serviceNames[vm.lang]) || r.serviceName || vm.t('replyTitle');
}

function askedWhen(vm, request) {
  if (!request || !request.preferredDate) return '';
  const raw = String(request.preferredDate);
  const iso = raw.length === 10 ? raw + 'T12:00:00' : raw;
  const date = vm.formatDate(iso);
  return request.preferredTime ? date + ' ' + vm.clock(request.preferredTime) : date;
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
    const asked = pendingReq ? capFirst(askedWhen(vm, pendingReq)) : '';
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
        // Two questions where the flower field is not shown, three where it is
        title: t(fields.length === 2 ? 'firstOpenTitleTwo' : 'firstOpenTitle'),
        body: t(fields.length === 2 ? 'firstOpenBodyTwo' : 'firstOpenBody'),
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

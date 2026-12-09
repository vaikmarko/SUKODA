import { add } from './dict.js';

add({
  tabServices: { et: 'Telli', en: 'Book', ru: 'Услуги' },
  yoursEmpty: { et: 'Kinnitatud aega veel ei ole. Vali allpool teenus.', en: 'No time is confirmed yet. Choose a service below.', ru: 'Подтверждённого времени пока нет. Выберите услугу ниже.' },
  orderClean: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка' },
  extraCleanRow: { et: 'Lisakoristus', en: 'Extra clean', ru: 'Дополнительная уборка' },
  orderFix: { et: 'Remondimees', en: 'Handyman', ru: 'Мастер' },
  orderDay: { et: 'Päev', en: 'Day', ru: 'День' },
  orderTime: { et: 'Kellaaeg', en: 'Time of day', ru: 'Время дня' },
  orderMorning: { et: 'Hommik', en: 'Morning', ru: 'Утро' },
  orderAfternoon: { et: 'Pärastlõuna', en: 'Afternoon', ru: 'После обеда' },
  orderAny: { et: 'Kogu päev', en: 'All day', ru: 'Весь день' },
  withNextVisitBtn: { et: 'Järgmise koristusega · {date}', en: 'With next clean · {date}', ru: 'Со следующей уборкой · {date}' },
  pickSeparateDay: { et: 'Eraldi päeval', en: 'Separate day', ru: 'В другой день' },
  moreExtrasShow: { et: 'Rohkem lisateenuseid', en: 'More extra services', ru: 'Ещё допуслуги' },
  moreExtrasHide: { et: 'Peida muud lisateenused', en: 'Hide extra services', ru: 'Скрыть допуслуги' },
  noteSentCleaner: { et: 'Sõnum on saadetud. Vastus tuleb siia, Sinu teenuste alla.', en: 'Your message is sent. The reply comes here, under Your services.', ru: 'Сообщение отправлено. Ответ придёт сюда, в раздел «Ваши услуги».' },
  addonFlowers: { et: 'Lilled', en: 'Flowers', ru: 'Цветы' },
  addonWindows: { et: 'Aknapesu', en: 'Window washing', ru: 'Мытьё окон' },
  addonLinens: { et: 'Voodipesu vahetus', en: 'Linen change', ru: 'Смена постельного белья' },
  addonAppliance: { et: 'Kodumasinate hooldus', en: 'Appliance care', ru: 'Уход за бытовой техникой' },
  addonSeason: { et: 'Hooajaline kimp', en: 'Seasonal bouquet', ru: 'Сезонный букет' },
  addonTone: { et: 'Oma valik', en: 'Your choice', ru: 'Свой выбор' },
  flowerTonePh: { et: 'nt valged tulbid, mitte liiliaid', en: 'e.g. white tulips, no lilies', ru: 'напр. белые тюльпаны, без лилий' },
  flowerLine: { et: 'Lilled: {choice}.', en: 'Flowers: {choice}.', ru: 'Цветы: {choice}.' },
  rhythmLabel: { et: 'Kui tihti', en: 'How often', ru: 'Как часто' },
  rhythmOnce: { et: 'Üks kord', en: 'Once', ru: 'Один раз' },
  rhythmWeek: { et: 'Igal nädalal', en: 'Every week', ru: 'Каждую неделю' },
  rhythmTwo: { et: 'Üle nädala', en: 'Every other week', ru: 'Раз в две недели' },
  rhythmMonth: { et: 'Kord kuus', en: 'Once a month', ru: 'Раз в месяц' },
  rhythmHint: { et: 'Esimene koristus on valitud päeval. Edasi käib koristus sama rütmiga.', en: 'The first clean is on the day you pick. After that the cleans follow the same rhythm.', ru: 'Первая уборка — в выбранный день. Дальше уборки идут в том же ритме.' },
  rhythmNote: { et: 'Edaspidi {rhythm}.', en: 'After that, {rhythm}.', ru: 'Дальше — {rhythm}.' },
  monthPrev: { et: 'Eelmine', en: 'Previous', ru: 'Назад' },
  monthNext: { et: 'Järgmine', en: 'Next', ru: 'Вперёд' },
  weekDays: { et: 'E T K N R L P', en: 'Mo Tu We Th Fr Sa Su', ru: 'Пн Вт Ср Чт Пт Сб Вс' },
  cleanOnce: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка' },
  orderNote: { et: 'Kirjeldus', en: 'Description', ru: 'Описание' },
  orderNotePhFix: { et: 'nt köögi kraan tilgub ja esiku lamp ei põle', en: 'e.g. the kitchen tap drips and the hall light does not work', ru: 'напр. капает кран на кухне и не горит лампа в прихожей' },
  confirmPay: { et: 'Maksa {amount}', en: 'Pay {amount}', ru: 'Оплатить {amount}' },
  confirmOrder: { et: 'Telli', en: 'Order', ru: 'Заказать' },
  giftCovers: { et: 'Selle koristuse eest maksma ei pea.', en: 'You do not pay for this clean.', ru: 'За эту уборку платить не нужно.' },
  telliSent: { et: 'Soov on saadetud. Kui aeg on kinnitatud, näed aega Sinu teenuste all.', en: 'Your request is sent. Once the time is confirmed, you will see it under Your services.', ru: 'Заявка отправлена. Когда время подтвердят, вы увидите его в разделе «Ваши услуги».' },
  telliSentNamed: { et: '{name} kinnitab aja ja hinna. Arve tuleb temalt.', en: '{name} confirms the time and the price. The invoice comes from them.', ru: '{name} подтвердит время и цену. Счёт выставит специалист.' },
  telliSending: { et: 'Saadan…', en: 'Sending…', ru: 'Отправка…' },
  telliFailed: { et: 'Saatmine ei õnnestunud. Proovi uuesti.', en: 'Sending did not work. Try again.', ru: 'Отправить не удалось. Попробуйте снова.' },
  telliNoteOnce: { et: 'Üks koristus.', en: 'One clean.', ru: 'Одна уборка.' },
  telliNoteExtras: { et: 'Lisad: {list}.', en: 'Extras: {list}.', ru: 'Дополнительно: {list}.' },
  telliHome: { et: 'Olen sel ajal kodus.', en: 'I will be home.', ru: 'Я буду дома.' },
  orderPast: { et: 'Varasemad', en: 'Earlier', ru: 'Ранее' },
  noted: { et: 'Huvi on kirjas. Seda teenust veel ei ole. Anname teada, kui see avaneb.', en: 'Your interest is noted. This service is not here yet. We will tell you when it opens.', ru: 'Интерес записан. Этой услуги пока нет. Мы сообщим, когда она появится.' },
  gatherLead: { et: 'Seda teenust veel ei ole. Kui soovid, paneme huvi kirja.', en: 'This service is not here yet. If you want it, we note your interest.', ru: 'Этой услуги пока нет. Если она вам нужна, мы запишем интерес.' },
  wantIt: { et: 'Soovin', en: 'I want this', ru: 'Хочу' },
  inviteLead: { et: 'Saada kutse inimesele, kes seda sinu kodus teeb. Kui ta liitub, saad selle siin kohe tellida. Talle on alustamine tasuta.', en: 'Send an invite to the person who does this in your home. Once they join, you can book it here right away. Starting is free for them.', ru: 'Отправьте приглашение человеку, который делает это у вас дома. Когда человек присоединится, это можно будет сразу заказать здесь. Начать можно бесплатно.' },
  inviteSend: { et: 'Saada kutse', en: 'Send the invite', ru: 'Отправить приглашение' },
  inviteShareText: { et: 'Meie kodu on nüüd SUKODA-s. Seal on meie ajad ja soovid ühes kohas. Sulle on alustamine tasuta:', en: 'Our home is on SUKODA now. Our times and requests are in one place there. Starting is free for you:', ru: 'Наш дом теперь в SUKODA. Там все наши визиты и просьбы в одном месте. Начать можно бесплатно:' },
  noPrice: { et: 'Sellel teenusel ei ole veel hinda, seepärast ei saa seda praegu tellida.', en: 'This service has no price yet, so it cannot be ordered right now.', ru: 'У этой услуги пока нет цены, поэтому заказать её сейчас нельзя.' },
  paidBack: { et: 'Makse õnnestus. Aeg on näha Kodu vaates.', en: 'Payment done. The time is shown on the Home tab.', ru: 'Оплата прошла. Время видно на вкладке «Главная».' },
  payCancelled: { et: 'Makse jäi pooleli. Koristust ei tellitud, proovi uuesti.', en: 'The payment was not completed. The clean was not ordered, try again.', ru: 'Оплата не завершена. Уборка не заказана, попробуйте снова.' },
  includedShort: {
    et: 'Voodipesu, rätikud ja masinate hooldus on sees.',
    en: 'Bed linen, towels and appliance care are included.',
    ru: 'Постельное бельё, полотенца и уход за техникой входят в стоимость.',
  },
  inProgress: { et: 'Töös', en: 'In progress', ru: 'В работе' },
  offersBy: { et: '{name} pakub', en: '{name} offers', ru: '{name} предлагает' },
  offersPlain: { et: 'Saad tellida', en: 'You can book', ru: 'Можно заказать' },
  blurbClean: { et: 'Üks kord või kindla rütmiga', en: 'Once, or on a set rhythm', ru: 'Один раз или по графику' },
  blurbWindows: { et: 'Koos koristusega või eraldi päeval', en: 'With a clean, or on its own day', ru: 'Вместе с уборкой или в другой день' },
  blurbFlowers: { et: 'Hooajaline kimp või oma valik', en: 'A seasonal bouquet, or your own choice', ru: 'Сезонный букет или свой выбор' },
  blurbOther: { et: 'Kirjuta {name}, mida vajad', en: 'Write to {name} what you need', ru: 'Напишите {name}, что вам нужно' },
  blurbOtherPlain: { et: 'Kirjuta, mida vajad', en: 'Write what you need', ru: 'Напишите, что вам нужно' },
  otherWish: { et: 'Muu soov', en: 'Another wish', ru: 'Другое пожелание' },
  otherDay: { et: 'Muu päev', en: 'Another day', ru: 'Другой день' },
  confirmTime: { et: 'Kinnita aeg', en: 'Confirm the time', ru: 'Подтвердить время' },
  confirmsTime: { et: '{name} kinnitab aja', en: '{name} confirms the time', ru: '{name} подтвердит время' },
  confirmsFlowers: { et: '{name} kinnitab ja toob kimbu kaasa.', en: '{name} confirms and brings the bouquet.', ru: '{name} подтвердит и принесёт букет.' },
  bouquet: { et: 'Kimp', en: 'Bouquet', ru: 'Букет' },
  amountWord: { et: 'Summa', en: 'Amount', ru: 'Сумма' },
  whenWord: { et: 'Millal', en: 'When', ru: 'Когда' },
  addonsLabel: { et: 'Lisad', en: 'Extras', ru: 'Дополнительно' },
  orderFlowersPriced: { et: 'Telli lilled · {amount}', en: 'Order flowers · {amount}', ru: 'Заказать цветы · {amount}' },
  amountLess: { et: 'Vähenda summat', en: 'Lower the amount', ru: 'Уменьшить сумму' },
  amountMore: { et: 'Suurenda summat', en: 'Raise the amount', ru: 'Увеличить сумму' },
});

const chev = `<svg class="p-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>`;
const backIcon = `<svg class="p-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg>`;

const choiceButtons = `
<div class="grid grid-cols-2 gap-2 mt-2.5">
    <button type="button" @click="flowerMode = 'season'" :class="flowerMode === 'season' ? 'is-on' : ''" :aria-pressed="flowerMode === 'season'" class="p-seg" x-text="t('addonSeason')"></button>
    <button type="button" @click="flowerMode = 'tone'" :class="flowerMode === 'tone' ? 'is-on' : ''" :aria-pressed="flowerMode === 'tone'" class="p-seg" x-text="t('addonTone')"></button>
</div>
<input x-show="flowerMode === 'tone'" x-cloak type="text" x-model="flowerTone" maxlength="200" :placeholder="t('flowerTonePh')" :aria-label="t('addonTone')" class="p-field">`;

function dayFields() {
  return `
<div class="mt-5">
    <div class="flex items-baseline justify-between gap-3 -mt-3 -mb-2">
        <p class="eyebrow" x-text="t('orderDay')"></p>
        <button type="button" class="p-link" :aria-expanded="telliCalOpen" @click="telliCalOpen = !telliCalOpen" x-text="t('otherDay')"></button>
    </div>
    <div class="grid grid-cols-5 gap-2 mt-2.5">
        <template x-for="day in telliSoonDays" :key="day.key">
            <button type="button" class="p-day" :class="day.iso === telliDate ? 'is-on' : ''" :aria-pressed="day.iso === telliDate" @click="pickTelliDay(day)">
                <small x-text="day.letter"></small>
                <b x-text="day.label"></b>
            </button>
        </template>
    </div>
    <p class="text-sm mt-2" x-show="telliDate && telliSoonDays.every(day => day.iso !== telliDate)" x-cloak x-text="whenLine(telliDate, false)"></p>
    <div class="mt-4" x-show="telliCalOpen" x-cloak>
        <div class="flex items-center justify-between gap-3">
            <button type="button" class="p-stepper-btn" @click="shiftTelliMonth(-1)" :aria-label="t('monthPrev')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg></button>
            <p class="text-sm" aria-live="polite" x-text="telliMonthLabel"></p>
            <button type="button" class="p-stepper-btn" @click="shiftTelliMonth(1)" :aria-label="t('monthNext')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg></button>
        </div>
        <div class="grid grid-cols-7 gap-1 mt-3">
            <template x-for="name in telliWeekdays" :key="name">
                <span class="text-center eyebrow" x-text="name"></span>
            </template>
            <template x-for="cell in telliMonthCells" :key="cell.key">
                <button type="button" class="p-day p-day-sm" :disabled="cell.disabled" @click="pickTelliDay(cell)" :class="cell.pad ? 'is-pad' : (cell.iso === telliDate ? 'is-on' : '')" :aria-pressed="!cell.pad && cell.iso === telliDate"><b x-text="cell.label"></b></button>
            </template>
        </div>
    </div>
</div>
<div class="mt-5">
    <p class="eyebrow" x-text="t('orderTime')"></p>
    <div class="grid grid-cols-3 gap-2 mt-2.5">
        <button type="button" @click="telliWindow = 'morning'" :class="telliWindow === 'morning' ? 'is-on' : ''" :aria-pressed="telliWindow === 'morning'" class="p-seg" x-text="t('orderMorning')"></button>
        <button type="button" @click="telliWindow = 'afternoon'" :class="telliWindow === 'afternoon' ? 'is-on' : ''" :aria-pressed="telliWindow === 'afternoon'" class="p-seg" x-text="t('orderAfternoon')"></button>
        <button type="button" @click="telliWindow = 'any'" :class="telliWindow === 'any' ? 'is-on' : ''" :aria-pressed="telliWindow === 'any'" class="p-seg" x-text="t('orderAny')"></button>
    </div>
</div>`;
}

const whenFields = `<div x-show="!telliGathering">${dayFields()}</div>`;
const extraWhenFields = `
<div x-show="!telliGathering">
    <div x-show="canAttachToNextClean" class="grid grid-cols-2 gap-2 mt-2.5">
        <button type="button" @click="selectTelliWithVisit()" :class="telliTiming === 'next' ? 'is-on' : ''" :aria-pressed="telliTiming === 'next'" class="p-seg" x-text="t('withNextVisitBtn', { date: nextCleanShort })"></button>
        <button type="button" @click="selectTelliSeparateDay()" :class="telliTiming === 'pick' ? 'is-on' : ''" :aria-pressed="telliTiming === 'pick'" class="p-seg" x-text="t('pickSeparateDay')"></button>
    </div>
    <div x-show="!canAttachToNextClean || telliTiming === 'pick'">${dayFields()}</div>
</div>`;
// The invite link stays on screen with its copy button once it exists: a share sheet the browser refuses after the
// wait for the server loses nothing. The same box sits under Konto › Inimesed (minu.js)
const inviteBox = `<div class="p-sheet mt-3.5 py-1.5 pl-5 pr-1.5 flex items-center justify-between gap-3" x-show="inviteUrls[inviteRole]" x-cloak>
                        <span class="min-w-0 truncate" x-text="inviteUrls[inviteRole]"></span>
                        <button type="button" class="p-go-2 shrink-0" @click="copyHomeInvite(inviteRole)" x-text="inviteDidCopy ? t('copiedWord') : t('copyWord')"></button>
                    </div>
                    <p x-show="inviteError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="inviteError"></p>`;

// A service nobody holds yet: the household sends its own person a link that ties them to this home (Marko 9.12.2026)
const gatherLead = `<div x-show="telliGathering && telliInvitable" x-cloak class="mt-4">
                    <p class="text-sm text-muted" x-text="t('inviteLead')"></p>
                    <button type="button" class="p-go is-wide mt-6" :disabled="!!inviteBusy" @click="sendHomeInvite(telliInviteRole)" x-text="inviteBusy ? t('telliSending') : t('inviteSend')"></button>
                    ${inviteBox}
                </div>
                <p x-show="telliGathering && !telliInvitable && !telliNoted" x-cloak class="text-sm text-muted mt-4" x-text="t('gatherLead')"></p>`;
const gatherDone = `<p x-show="telliNoted && !telliInvitable" x-cloak class="text-sm mt-4" x-text="t('noted')"></p>`;

function offerRows(listExpr) {
  return `
<template x-for="svc in ${listExpr}" :key="svc.id">
    <button type="button" class="p-row" :id="'telli-row-' + svc.id" @click="setTelliOpen(svc.id)">
        <span class="min-w-0">
            <span class="p-row-name" x-text="svc.name"></span>
            <span class="p-row-meta" x-text="offerBlurb(svc.id)"></span>
        </span>
        <span class="p-row-side"><span x-show="addonPrice(svc.id)" x-text="addonPrice(svc.id)"></span>${chev}</span>
    </button>
</template>`;
}

export const telliHtml = `<div x-show="activeTab === 'extras'" x-transition:enter="transition ease-out duration-300" x-transition:enter-start="opacity-0 translate-y-2" x-transition:enter-end="opacity-100 translate-y-0">
    <div class="max-w-xl min-w-0">
        <div x-show="!telliOpen">
            <h1 class="p-home-title" x-text="t('tabServices')"></h1>
            <p x-show="extrasLoaded && !serviceRows.length" class="text-sm text-muted mt-4" x-text="t('yoursEmpty')"></p>

            <div x-show="serviceRows.length" class="mt-6">
                <p class="eyebrow" x-text="t('inProgress')"></p>
                <div class="p-rows mt-2.5">
                    <template x-for="row in serviceRows" :key="row.id">
                        <button type="button" class="p-row" @click="row.open === 'thread' && openServiceRow(row)">
                            <span class="min-w-0">
                                <span class="p-row-name" x-text="row.name"></span>
                                <span class="p-row-meta" x-show="row.meta" x-text="row.meta"></span>
                            </span>
                            <span class="p-pill" x-text="row.status"></span>
                        </button>
                    </template>
                </div>
            </div>

            <p class="eyebrow mt-6" x-text="providerFirstName ? t('offersBy', { name: providerFirstName }) : t('offersPlain')"></p>
            <p x-show="extras.provider && extras.provider.priceNote" x-cloak class="text-sm text-muted mt-2" x-text="extras.provider && extras.provider.priceNote"></p>
            <div class="p-rows mt-2.5">
                <template x-if="canOrderCleanRow">
                    <button type="button" class="p-row" id="telli-row-clean" @click="openPaidClean()">
                        <span class="min-w-0">
                            <span class="p-row-name" x-text="nextCleanVisit ? t('extraCleanRow') : t('cleanOnce')"></span>
                            <span class="p-row-meta" x-text="offerBlurb('extra-clean')"></span>
                        </span>
                        <span class="p-row-side"><span x-show="cleanRowPrice" x-text="cleanRowPrice"></span>${chev}</span>
                    </button>
                </template>
                ${offerRows('telliPrimaryExtras')}
                ${offerRows('telliConnectedPartnerServices')}
                <template x-if="!showProvider || isOrderable(serviceById('small-repairs'))">
                    <button type="button" class="p-row" id="telli-row-fix" @click="setTelliOpen('fix')">
                        <span class="min-w-0">
                            <span class="p-row-name" x-text="t('orderFix')"></span>
                            <span class="p-row-meta" x-text="offerBlurb('small-repairs')"></span>
                        </span>
                        <span class="p-row-side"><span x-show="addonPrice('small-repairs')" x-text="addonPrice('small-repairs')"></span>${chev}</span>
                    </button>
                </template>
                <template x-if="hasCleaner">
                    <button type="button" class="p-row" id="telli-row-note" @click="setTelliOpen('note')">
                        <span class="min-w-0">
                            <span class="p-row-name" x-text="t('otherWish')"></span>
                            <span class="p-row-meta" x-text="offerBlurb('note')"></span>
                        </span>
                        <span class="p-row-side">${chev}</span>
                    </button>
                </template>
            </div>
            <button type="button" x-show="telliMoreExtras.length" class="p-link mt-2" :aria-expanded="showMoreExtras" @click="showMoreExtras = !showMoreExtras" x-text="showMoreExtras ? t('moreExtrasHide') : t('moreExtrasShow')"></button>
            <div x-show="showMoreExtras && telliMoreExtras.length" x-cloak class="p-rows mt-1">
                ${offerRows('telliMoreExtras')}
            </div>

            <div x-show="pastRequests.length" x-cloak class="mt-8">
                <button type="button" @click="showPastOrders = !showPastOrders" class="p-link" :aria-expanded="showPastOrders" x-text="showPastOrders ? t('hideIt') : t('orderPast')"></button>
                <div x-show="showPastOrders" x-cloak class="p-rows mt-1">
                    <template x-for="r in pastRequests" :key="r.id">
                        <button type="button" class="p-row" @click="openThread(r)">
                            <span class="p-row-name" x-text="r.serviceName"></span>
                            <span class="p-pill" x-text="requestStatusLabel(r.status, r)"></span>
                        </button>
                    </template>
                </div>
            </div>
            <p x-show="telliDone && !telliGathering" x-cloak class="text-sm mt-4" role="status" x-text="telliDone"></p>
            <p x-show="telliError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="telliError"></p>
        </div>

        <div x-show="telliOpen" x-cloak class="p-sub">
            <button type="button" class="p-back" @click="setTelliOpen(telliOpen)">
                ${backIcon}
                <span x-text="t('tabServices')"></span>
            </button>
            <h1 class="p-sub-title" id="telli-title" tabindex="-1" x-text="telliScreenTitle"></h1>
            <p x-show="telliError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="telliError"></p>
            <p x-show="telliDone && !telliGathering" x-cloak class="text-sm mt-3" role="status" x-text="telliDone"></p>
            <p x-show="telliQuote && telliQuote.unpriced && !showProvider && !telliGathering && telliOpen !== 'note'" x-cloak class="text-sm text-muted mt-3" x-text="t('noPrice')"></p>

            <form x-show="telliOpen === 'clean'" x-cloak @submit.prevent="submitTelli()">
                ${gatherLead}
                <div x-show="!telliNoted && !(telliGathering && telliInvitable)">
                    <div class="mt-5" x-show="!telliGathering && telliPay && !includedCleanLine">
                        <p class="eyebrow" x-text="t('rhythmLabel')"></p>
                        <div class="grid grid-cols-2 gap-2 mt-2.5">
                            <p class="p-seg is-on" x-text="t('rhythmOnce')"></p>
                        </div>
                    </div>
                    <p class="eyebrow mt-5" x-show="!telliGathering && !includedCleanLine && !telliPay" x-text="t('rhythmLabel')"></p>
                    <div class="grid grid-cols-2 gap-2 mt-2.5" x-show="!telliGathering && !includedCleanLine && !telliPay">
                        <button type="button" @click="telliRhythm = 'once'" :class="telliRhythm === 'once' ? 'is-on' : ''" :aria-pressed="telliRhythm === 'once'" class="p-seg" x-text="t('rhythmOnce')"></button>
                        <button type="button" @click="telliRhythm = 'weekly'" :class="telliRhythm === 'weekly' ? 'is-on' : ''" :aria-pressed="telliRhythm === 'weekly'" class="p-seg" x-text="t('rhythmWeek')"></button>
                        <button type="button" @click="telliRhythm = 'biweekly'" :class="telliRhythm === 'biweekly' ? 'is-on' : ''" :aria-pressed="telliRhythm === 'biweekly'" class="p-seg" x-text="t('rhythmTwo')"></button>
                        <button type="button" @click="telliRhythm = 'monthly'" :class="telliRhythm === 'monthly' ? 'is-on' : ''" :aria-pressed="telliRhythm === 'monthly'" class="p-seg" x-text="t('rhythmMonth')"></button>
                    </div>
                    <p x-show="!telliGathering && telliQuote && !telliQuote.unpriced && !telliQuote.cardRequired && telliRhythm === 'once'" class="text-sm text-muted mt-3" x-text="t('giftCovers')"></p>
                    <p x-show="!telliGathering && telliRhythm !== 'once' && !telliPay && !includedCleanLine" x-cloak class="text-sm text-muted mt-3" x-text="t('rhythmHint')"></p>
                    ${whenFields}
                    <div class="mt-5" x-show="!telliGathering && visibleTelliAddonRows.length">
                        <p class="eyebrow" x-text="t('addonsLabel')"></p>
                        <template x-for="row in visibleTelliAddonRows" :key="row.id">
                            <button type="button" class="p-line" @click="toggleTelliAddon(row.id)" :aria-pressed="!!telliAddons[row.id]">
                                <span x-text="addonName(row.serviceId)"></span>
                                <span class="p-switch" :class="telliAddons[row.id] ? 'is-on' : ''" aria-hidden="true"><i></i></span>
                            </button>
                        </template>
                    </div>
                    <div x-show="telliAddons.flowers" x-cloak class="mt-4">
                        <p class="eyebrow" x-text="t('bouquet')"></p>
                        ${choiceButtons}
                        <p class="eyebrow mt-5" x-text="t('amountWord')"></p>
                        <div class="p-stepper mt-2.5">
                            <button type="button" class="p-stepper-btn" @click="flowerStep(-5)" :disabled="flowerSum <= 5" :aria-label="t('amountLess')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" d="M6 12h12"/></svg></button>
                            <p class="p-stepper-value" aria-live="polite" x-text="flowerSumText"></p>
                            <button type="button" class="p-stepper-btn" @click="flowerStep(5)" :disabled="flowerSum >= 500" :aria-label="t('amountMore')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" d="M6 12h12M12 6v12"/></svg></button>
                        </div>
                    </div>
                    <p x-show="!telliGathering && telliQuote && !telliQuote.unpriced && !telliQuote.cardRequired" x-cloak class="text-sm text-muted mt-3" x-text="t('giftCovers')"></p>
                    <div class="p-order-bar is-flow">
                        <div class="min-w-0">
                            <p class="p-order-price" x-show="cleanShownPrice" x-text="cleanShownPrice"></p>
                            <p class="text-sm text-muted mt-1" x-show="showProvider && providerFirstName" x-text="t('confirmsTime', { name: providerFirstName })"></p>
                        </div>
                        <button type="submit" class="p-go shrink-0" :disabled="telliBusy || (!telliGathering && (!telliDate || (telliQuote && telliQuote.unpriced && !showProvider) || (telliAddons.flowers && flowerMode === 'tone' && (flowerTone || '').trim().length < 2)))" x-text="cleanButtonText"></button>
                    </div>
                </div>
                ${gatherDone}
            </form>

            <form x-show="telliOpen === 'fix'" x-cloak @submit.prevent="submitTelli()">
                ${gatherLead}
                <div x-show="!telliNoted && !(telliGathering && telliInvitable)">
                    <label class="eyebrow mt-5" for="telli-note-fix" x-text="t('orderNote')"></label>
                    <textarea id="telli-note-fix" x-model="telliNote" rows="4" maxlength="500" :placeholder="t('orderNotePhFix')" class="p-area"></textarea>
                    ${whenFields}
                    <div class="mt-6">
                        <button type="submit" class="p-go is-wide" :disabled="telliBusy || (telliNote || '').trim().length < 5 || (!telliGathering && (!telliDate || (telliQuote && telliQuote.unpriced && !showProvider)))" x-text="telliBusy ? t('telliSending') : (telliGathering ? t('wantIt') : telliButtonLabel)"></button>
                    </div>
                </div>
                ${gatherDone}
            </form>

            <form x-show="telliOpen === 'note'" x-cloak @submit.prevent="submitTelli()">
                <label class="eyebrow mt-5" for="telli-note-cleaner" x-text="t('noteMessage')"></label>
                <textarea id="telli-note-cleaner" x-model="telliNote" rows="4" maxlength="500" :placeholder="t('phCleaningNote')" class="p-area"></textarea>
                <div class="mt-6">
                    <button type="submit" class="p-go is-wide" :disabled="telliBusy || (telliNote || '').trim().length < 5" x-text="telliBusy ? t('telliSending') : t('sendWord')"></button>
                </div>
            </form>

            <form x-show="telliOpen && telliOpen !== 'clean' && telliOpen !== 'fix' && telliOpen !== 'note'" x-cloak @submit.prevent="submitTelli()">
                ${gatherLead}
                <div x-show="!telliNoted && !(telliGathering && telliInvitable)">
                    <div x-show="telliOpen === 'flowers'">
                        <p class="eyebrow mt-5" x-text="t('bouquet')"></p>
                        ${choiceButtons}
                        <p class="eyebrow mt-5" x-text="t('amountWord')"></p>
                        <div class="p-stepper mt-2.5">
                            <button type="button" class="p-stepper-btn" @click="flowerStep(-5)" :disabled="flowerSum <= 5" :aria-label="t('amountLess')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" d="M6 12h12"/></svg></button>
                            <p class="p-stepper-value" aria-live="polite" x-text="flowerSumText"></p>
                            <button type="button" class="p-stepper-btn" @click="flowerStep(5)" :disabled="flowerSum >= 500" :aria-label="t('amountMore')"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" d="M6 12h12M12 6v12"/></svg></button>
                        </div>
                        <p class="eyebrow mt-5" x-text="t('whenWord')"></p>
                        ${extraWhenFields}
                    </div>
                    <div x-show="telliOpen !== 'flowers'">
                        <p class="text-sm text-muted mt-4" x-show="serviceById(telliOpen) && serviceById(telliOpen).description" x-text="serviceById(telliOpen) && serviceById(telliOpen).description"></p>
                        <label class="eyebrow mt-5" for="telli-note-extra" x-text="t(telliOpen === 'other' ? 'noteWhatNeed' : 'detailsLabel')"></label>
                        <textarea id="telli-note-extra" x-model="telliNote" :rows="telliOpen === 'other' ? 4 : 3" maxlength="500" :placeholder="telliExtraPlaceholder(telliOpen)" class="p-area"></textarea>
                        ${extraWhenFields}
                    </div>
                    <!-- Lilled keeps the design's bottom bar, sticky because the tone field shares the screen; the other services end in their button -->
                    <div :class="telliOpen === 'flowers' ? 'p-order-bar is-stack is-flow' : 'mt-6'">
                        <button type="submit" class="p-go is-wide" :disabled="telliBusy || (!telliGathering && (!telliEffectiveDate || (telliOpen === 'other' && (telliNote || '').trim().length < 5) || (telliOpen === 'flowers' && flowerMode === 'tone' && (flowerTone || '').trim().length < 2) || (telliQuote && telliQuote.unpriced && !showProvider)))" x-text="telliOpen === 'flowers' ? flowerButtonText : (telliBusy ? t('telliSending') : (telliGathering ? t('wantIt') : telliButtonLabel))"></button>
                        <p class="text-sm text-muted text-center mt-2.5" x-show="telliOpen === 'flowers' && showProvider && providerFirstName" x-text="t('confirmsFlowers', { name: providerFirstName })"></p>
                    </div>
                </div>
                ${gatherDone}
            </form>
        </div>
    </div>
</div>`;

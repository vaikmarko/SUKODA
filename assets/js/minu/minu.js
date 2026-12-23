import { add } from './dict.js';

add({
  tabMine: { et: 'Konto', en: 'Account', ru: 'Аккаунт', es: 'Cuenta' },
  groupCleaning: { et: 'Koristus', en: 'Cleaning', ru: 'Уборка', es: 'Limpieza' },
  groupApp: { et: 'Rakendus', en: 'App', ru: 'Приложение', es: 'Aplicación' },
  groupHome: { et: 'Kodu', en: 'Home', ru: 'Дом', es: 'Casa' },
  groupAccount: { et: 'Konto', en: 'Account', ru: 'Аккаунт', es: 'Cuenta' },
  langLabel: { et: 'Keel', en: 'Language', ru: 'Язык', es: 'Idioma' },
  accessSaved: { et: 'Juhis on kirjas', en: 'Note saved', ru: 'Инструкция записана', es: 'Indicaciones guardadas' },
  profileTitle: { et: 'Juhised koduhoidjale', en: 'Notes for the housekeeper', ru: 'Инструкции для специалиста по дому', es: 'Indicaciones para tu limpiadora' },
  upkeepLead: { et: 'Kodu regulaarsed hooldustööd ja tähtajad.', en: 'Scheduled home upkeep and due dates.', ru: 'Регулярные работы по дому и сроки.', es: 'Mantenimiento periódico de la casa y sus fechas.' },
  keeperSees: { et: 'Nähtav ainult sinu koduhoidjale.', en: 'Visible only to your housekeeper.', ru: 'Видно только вашему специалисту по дому.', es: 'Solo lo ve tu limpiadora.' },
  edit: { et: 'Muuda', en: 'Edit', ru: 'Изменить', es: 'Editar' },
  save: { et: 'Salvesta', en: 'Save', ru: 'Сохранить', es: 'Guardar' },
  saved: { et: 'Salvestatud', en: 'Saved', ru: 'Сохранено', es: 'Guardado' },
  saveFailed: { et: 'Salvestamine ei õnnestunud. Proovi uuesti.', en: 'Saving did not work. Try again.', ru: 'Сохранить не удалось. Попробуйте снова.', es: 'No se ha podido guardar. Inténtalo de nuevo.' },
  upkeep: { et: 'Hooldus', en: 'Upkeep', ru: 'Уход за домом', es: 'Mantenimiento' },
  dueSuffix: { et: ' ootel', en: ' due', ru: ' к выполнению', es: ' por hacer' },
  youShort: { et: 'Sina', en: 'You', ru: 'Вы', es: 'Tú' },
  markIt: { et: 'Märgi', en: 'Mark', ru: 'Отметить', es: 'Marcar' },
  doneWord: { et: 'Tehtud', en: 'Done', ru: 'Сделано', es: 'Hecho' },
  otherDate: { et: 'Muu kuupäev', en: 'Other date', ru: 'Другая дата', es: 'Otra fecha' },
  wantDoer: { et: 'Soovin tellida', en: 'I would like to book this', ru: 'Хочу заказать', es: 'Quiero solicitarlo' },
  orderVerb: { et: 'Telli', en: 'Book', ru: 'Заказать', es: 'Solicitar' },
  doneByPrefix: { et: 'Teeb ', en: 'Give to ', ru: 'Делает ', es: 'Lo hace ' },
  housekeeper: { et: 'Koduhoidja', en: 'Housekeeper', ru: 'Специалист по дому', es: 'Limpiadora' },
  nextPrefix: { et: 'järgmine ', en: 'next due ', ru: 'следующий раз: ', es: 'próxima vez: ' },
  iDoIt: { et: 'Teen ise', en: 'I do it myself', ru: 'Беру на себя', es: 'Lo hago yo' },
  nothingYet: { et: 'Hooldustöid pole veel kirjas. Vali allpool, mida kodu vajab.', en: 'No upkeep jobs yet. Choose below what the home needs.', ru: 'Работ по уходу пока нет. Выберите ниже, что нужно дому.', es: 'Aún no hay ninguna tarea de mantenimiento. Elige abajo lo que necesita la casa.' },
  hideIt: { et: 'Peida', en: 'Hide', ru: 'Скрыть', es: 'Ocultar' },
  addShort: { et: 'Lisa', en: 'Add', ru: 'Добавить', es: 'Añadir' },
  addOwn: { et: 'Lisa oma töö', en: 'Add your own job', ru: 'Добавить свою работу', es: 'Añadir tu propia tarea' },
  whatLabel: { et: 'Töö', en: 'Job', ru: 'Работа', es: 'Tarea' },
  maintPh: { et: 'nt rõduukse tihendi kontroll', en: 'e.g. balcony door seal check', ru: 'напр. проверка уплотнителя балконной двери', es: 'p. ej., revisar la junta de la puerta del balcón' },
  howOften: { et: 'Kui tihti', en: 'How often', ru: 'Как часто', es: 'Frecuencia' },
  lastDoneField: { et: 'Viimati tehtud', en: 'Last done', ru: 'Последний раз', es: 'Última vez' },
  fromList: { et: 'Vali nimekirjast', en: 'Choose from the list', ru: 'Выбрать из списка', es: 'Elegir de la lista' },
  reminderMail: { et: 'Saada mulle e-postiga hooldustööde meeldetuletus kaks nädalat enne tähtaega.', en: 'Send me an e-mail reminder about home upkeep two weeks before the due date.', ru: 'Присылать мне на эл. почту напоминание об уходе за домом за две недели до срока.', es: 'Enviarme por correo un recordatorio del mantenimiento dos semanas antes de la fecha.' },
  whoNotified: { et: 'Pere', en: 'Household', ru: 'Семья', es: 'Familia' },
  whoElseComes: { et: 'Kes sinu kodus veel käib?', en: 'Who else comes to your home?', ru: 'Кто ещё приходит к вам домой?', es: '¿Quién más viene a tu casa?' },
  invitePeopleLead: { et: 'Vali töö ja saada kutse inimesele, kes seda sinu kodus teeb.', en: 'Choose the work and send an invite to the person who does it in your home.', ru: 'Выберите вид работы и отправьте приглашение человеку, который делает её у вас дома.', es: 'Elige el trabajo y envía una invitación a la persona que lo hace en tu casa.' },
  whoElse: { et: 'Pereliikmed saavad samad kalendrikutsed ja pääsevad oma e-postiga rakendusse.', en: 'Family members get the same calendar invites and sign in with their own e-mail.', ru: 'Члены семьи получают те же приглашения в календарь и входят в приложение по своей эл. почте.', es: 'Tu familia recibe las mismas invitaciones de calendario y entra en la app con su propio correo.' },
  ownerBadge: { et: 'Omanik', en: 'Owner', ru: 'Владелец', es: 'Propietario/a' },
  newPerson: { et: 'Uus inimene', en: 'New person', ru: 'Новый человек', es: 'Persona nueva' },
  sameTimes: { et: 'Saab samad teated', en: 'Gets the same notifications', ru: 'Получает те же уведомления', es: 'Recibe los mismos avisos' },
  household: { et: 'Pere', en: 'Household', ru: 'Семья', es: 'Familia' },
  homesTitle: { et: 'Kodud', en: 'Homes', ru: 'Дома', es: 'Casas' },
  currentHome: { et: 'See kodu', en: 'This home', ru: 'Этот дом', es: 'Esta casa' },
  openThisHome: { et: 'Ava see kodu', en: 'Open this home', ru: 'Открыть этот дом', es: 'Abrir esta casa' },
  makeTenant: { et: 'Märgi üürnikuks', en: 'Mark as tenant', ru: 'Отметить как арендатора', es: 'Marcar como inquilino/a' },
  tenantOn: { et: 'Üürnik', en: 'Tenant', ru: 'Арендатор', es: 'Inquilino/a' },
  tenantHint: { et: 'Üürnik näeb aegu ja saab tellida. Kodu üle anda üürnik ei saa.', en: 'The tenant sees the visits and can book. The tenant cannot hand the home over.', ru: 'Арендатор видит время визитов и может заказывать услуги. Передать дом арендатор не может.', es: 'El inquilino ve las visitas y puede hacer solicitudes. No puede traspasar la casa.' },
  handoverTitle: { et: 'Anna kodu üle', en: 'Hand the home over', ru: 'Передать дом', es: 'Traspasar la casa' },
  handoverBody: { et: 'Uus omanik saab e-kirjaga lingi. Sinu kontaktid, juhised koduhoidjale, soovid ja küsimused kustutatakse. Hooldus ja visiidid jäävad uuele omanikule.', en: 'The new owner gets a link by e-mail. Your contacts, the notes for the housekeeper, your requests and your questions are deleted. The upkeep and the visits pass to the new owner.', ru: 'Новый владелец получит ссылку по электронной почте. Ваши контакты, инструкции для специалиста по дому, заявки и вопросы будут удалены. Уход за домом и визиты перейдут к новому владельцу.', es: 'El nuevo propietario recibe un enlace por correo. Se borran tus contactos, las indicaciones para tu limpiadora, tus solicitudes y tus preguntas. El mantenimiento y las visitas pasan al nuevo propietario.' },
  handoverGo: { et: 'Anna üle', en: 'Hand over', ru: 'Передать', es: 'Traspasar' },
  handingOver: { et: 'Annan üle…', en: 'Handing over…', ru: 'Передача…', es: 'Traspasando…' },
  handoverSent: { et: 'Link on saadetud. See kodu on nüüd uue omaniku käes.', en: 'Link sent. This home is now with the new owner.', ru: 'Ссылка отправлена. Дом теперь у нового владельца.', es: 'Hemos enviado el enlace. Esta casa ya está en manos del nuevo propietario.' },
  handoverFail: { et: 'Link ei läinud teele. Kontrolli aadressi ja proovi uuesti.', en: 'The link did not go out. Check the address and try again.', ru: 'Ссылка не отправилась. Проверьте адрес и попробуйте снова.', es: 'No se ha podido enviar el enlace. Revisa la dirección e inténtalo de nuevo.' },
  deleteTitle: { et: 'Kustuta konto', en: 'Delete the account', ru: 'Удалить аккаунт', es: 'Eliminar la cuenta' },
  deleteOwnerBody: { et: 'Kustutame sinu konto ja kõik, mida oled lisanud: kontaktid, soovid ja pereliikmete ligipääsu. Tulevased visiidid tühistatakse. Tehtud visiidid jäävad spetsialisti arvestusse ilma nime ja aadressita. Seda ei saa tagasi võtta.', en: 'We will delete your account and everything you added: contacts, requests and the household’s access. Upcoming visits will be cancelled. Completed visits stay in the specialist’s records without your name or address. This cannot be undone.', ru: 'Мы удалим ваш аккаунт и всё, что вы добавили: контакты, заявки и доступ членов семьи. Предстоящие визиты будут отменены. Выполненные визиты останутся в учёте специалиста без имени и адреса. Отменить это нельзя.', es: 'Eliminamos tu cuenta y todo lo que has añadido: contactos, solicitudes y el acceso de tu familia. Las próximas visitas se cancelan. Las visitas realizadas se quedan en los registros del profesional, sin tu nombre ni tu dirección. No se puede deshacer.' },
  deleteMemberBody: { et: 'Kustutame sinu ligipääsu ja andmed. Kodu jääb teistele alles. Seda ei saa tagasi võtta.', en: 'We will delete your access and your data. The others keep their access to the home. This cannot be undone.', ru: 'Мы удалим ваш доступ и ваши данные. Дом останется у остальных. Отменить это нельзя.', es: 'Eliminamos tu acceso y tus datos. La casa sigue disponible para los demás. No se puede deshacer.' },
  deleteSendCode: { et: 'Saada kinnituskood', en: 'Send a confirmation code', ru: 'Отправить код подтверждения', es: 'Enviar código de confirmación' },
  deleteCodeSent: { et: 'Saatsime koodi aadressile {email}.', en: 'We sent a code to {email}.', ru: 'Мы отправили код на {email}.', es: 'Hemos enviado un código a {email}.' },
  deleteCodeLabel: { et: 'Kood', en: 'Code', ru: 'Код', es: 'Código' },
  deleteGo: { et: 'Kustuta lõplikult', en: 'Delete for good', ru: 'Удалить окончательно', es: 'Eliminar definitivamente' },
  deleteDone: { et: 'Konto on kustutatud.', en: 'Your account has been deleted.', ru: 'Аккаунт удалён.', es: 'Hemos eliminado la cuenta.' },
  deleteFail: { et: 'Kustutamine ei õnnestunud. Proovi uuesti.', en: 'Deleting did not work. Try again.', ru: 'Удалить не удалось. Попробуйте снова.', es: 'No se ha podido eliminar. Inténtalo de nuevo.' },
  deleting: { et: 'Kustutan…', en: 'Deleting…', ru: 'Удаление…', es: 'Eliminando…' },
  homePeopleTitle: { et: 'Kes sinu kodu eest hoolitseb', en: 'People caring for your home', ru: 'Кто заботится о вашем доме', es: 'Quién cuida tu casa' },
  disconnectAsk: { et: 'Kas lõpetad koostöö selle spetsialistiga? Kõik järgmised visiidid tühistatakse.', en: 'Stop working with this specialist? All upcoming visits with them will be cancelled.', ru: 'Завершить сотрудничество с этим специалистом? Все будущие визиты отменятся.', es: '¿Terminar la colaboración con este profesional? Se cancelan todas las próximas visitas.' },
  nameLabel: { et: 'Nimi', en: 'Name', ru: 'Имя', es: 'Nombre' },
  namePh: { et: 'nt Kristi', en: 'e.g. Anna', ru: 'напр. Анна', es: 'p. ej., Lucía' },
  phoneLabel: { et: 'Telefon', en: 'Phone', ru: 'Телефон', es: 'Teléfono' },
  // Outside et the sample names no Estonian number (lõik 5.2)
  phonePh: { et: '+372 …', en: 'Phone number', ru: 'Номер телефона', es: 'Número de teléfono' },
  emailLabel: { et: 'E-post', en: 'E-mail', ru: 'Эл. почта', es: 'Correo electrónico' },
  addPerson: { et: 'Lisa inimene', en: 'Add a person', ru: 'Добавить человека', es: 'Añadir persona' },
  homeFlat: { et: 'Korter', en: 'Flat', ru: 'Квартира', es: 'Piso' },
  homeHouse: { et: 'Maja', en: 'House', ru: 'Дом', es: 'Casa' },
  homeCottage: { et: 'Suvila', en: 'Cottage', ru: 'Дача', es: 'Casa de campo' },
  pfAccess: { et: 'Sissepääs', en: 'Access', ru: 'Доступ в дом', es: 'Acceso' },
  pfAccessHint: { et: 'nt uksekood 8821#, võti on naabri käes. Seda juhist näeb ainult koduhoidja, remondimees seda ei näe.', en: 'e.g. door code 8821#, the neighbour has the key. Only the housekeeper sees this note. The handyman does not.', ru: 'напр. код двери 8821#, ключ у соседа. Эту инструкцию видит только специалист по дому, мастер её не видит.', es: 'p. ej., código de la puerta 8821#, la llave la tiene el vecino. Solo tu limpiadora ve estas indicaciones; el técnico no las ve.' },
  pfPets: { et: 'Lemmikloomad', en: 'Pets', ru: 'Животные', es: 'Mascotas' },
  pfPetsHint: { et: 'nt kass Luna, sõbralik', en: 'e.g. cat Luna, friendly', ru: 'напр. кошка Луна, дружелюбная', es: 'p. ej., gata Luna, sociable' },
  pfAllergies: { et: 'Allergiad ja vahendid', en: 'Allergies and cleaning products', ru: 'Аллергии и средства', es: 'Alergias y productos' },
  pfAllergiesHint: { et: 'nt looduslikud vahendid, lateksiallergia', en: 'e.g. natural products, latex allergy', ru: 'напр. натуральные средства, аллергия на латекс', es: 'p. ej., productos naturales, alergia al látex' },
  pfFlowerHint: { et: 'nt valged tulbid, mitte liiliad', en: 'e.g. white tulips, no lilies', ru: 'напр. белые тюльпаны, без лилий', es: 'p. ej., tulipanes blancos, sin lirios' },
  pfLinens: { et: 'Voodipesu', en: 'Bed linen', ru: 'Постельное бельё', es: 'Ropa de cama' },
  pfLinensHint: { et: 'nt vahetada iga 2 nädala tagant', en: 'e.g. change every 2 weeks', ru: 'напр. менять каждые 2 недели', es: 'p. ej., cambiar cada 2 semanas' },
  pfTowels: { et: 'Rätikud', en: 'Towels', ru: 'Полотенца', es: 'Toallas' },
  pfTowelsHint: { et: 'nt vahetada igal visiidil', en: 'e.g. change every visit', ru: 'напр. менять при каждом визите', es: 'p. ej., cambiar en cada visita' },
  pfSpecial: { et: 'Erisoovid', en: 'Special requests', ru: 'Особые пожелания', es: 'Peticiones especiales' },
  pfSpecialHint: { et: 'nt köök eriti hoolega, kardinad pooleldi lahti, vannitoas lõhnatud vahendid', en: 'e.g. extra care in the kitchen, curtains half open, unscented products in the bathroom', ru: 'напр. особое внимание кухне; шторы наполовину открыты; в ванной средства без запаха', es: 'p. ej., más atención a la cocina; cortinas medio abiertas; productos sin perfume en el baño' },
  lastDoneOn: { et: 'viimati {date}', en: 'last done {date}', ru: 'в последний раз {date}', es: 'última vez: {date}' },
  intervalMonth: { et: 'iga kuu', en: 'monthly', ru: 'каждый месяц', es: 'cada mes' },
  intervalYear: { et: 'kord aastas', en: 'yearly', ru: 'раз в год', es: 'una vez al año' },
  intervalTwoYears: { et: 'iga 2 aasta tagant', en: 'every 2 years', ru: 'раз в 2 года', es: 'cada 2 años' },
  intervalEvery: { et: 'iga {n} kuu tagant', en: 'every {n} months', ru: 'каждые {n} мес.', es: 'cada {n} meses' },
  maintRemoveAsk: { et: 'Kas eemaldad selle töö hooldusest?', en: 'Remove this job from the upkeep list?', ru: 'Удалить эту работу из списка?', es: '¿Quitar esta tarea del mantenimiento?' },
  maintFailed: { et: 'Muudatus ei salvestunud. Proovi uuesti.', en: 'The change was not saved. Try again.', ru: 'Изменение не сохранилось. Попробуйте снова.', es: 'No se ha podido guardar el cambio. Inténtalo de nuevo.' },
  contactNeedsName: { et: 'Kirjuta inimese nimi või e-posti aadress.', en: 'Enter the person’s name or e-mail address.', ru: 'Укажите имя человека или его эл. почту.', es: 'Escribe el nombre o el correo electrónico de la persona.' },
  contactsSaveFailed: { et: 'Salvestamine ei õnnestunud. Kontrolli e-posti aadresse ja proovi uuesti.', en: 'Saving did not work. Check the e-mail addresses and try again.', ru: 'Сохранить не удалось. Проверьте адреса электронной почты и попробуйте снова.', es: 'No se ha podido guardar. Revisa las direcciones de correo e inténtalo de nuevo.' },
  dealWith: { et: 'Kokkulepe {name}', en: 'Agreement with {name}', ru: 'Договорённость: {name}', es: 'Acuerdo con {name}' },
  dealPlain: { et: 'Kokkulepe', en: 'Agreement', ru: 'Договорённость', es: 'Acuerdo' },
  recommendName: { et: 'Soovita {name}', en: 'Recommend {name}', ru: 'Порекомендовать: {name}', es: 'Recomendar a {name}' },
  recommendPlain: { et: 'Soovita', en: 'Recommend', ru: 'Порекомендовать', es: 'Recomendar' },
  awayRow: { et: 'Olen eemal', en: 'I am away', ru: 'Меня не будет', es: 'Estoy fuera' },
  awayAddDates: { et: 'Lisa kuupäevad', en: 'Add dates', ru: 'Добавить даты', es: 'Añadir fechas' },
  marking: { et: 'Märgin…', en: 'Marking…', ru: 'Отмечаю…', es: 'Marcando…' },
  notifyRow: { et: 'Teavitused', en: 'Notifications', ru: 'Уведомления', es: 'Avisos' },
  notifyOn: { et: 'Sees', en: 'On', ru: 'Включены', es: 'Activados' },
  notifyOff: { et: 'Väljas', en: 'Off', ru: 'Выключены', es: 'Desactivados' },
  priceWord: { et: 'Hind', en: 'Price', ru: 'Цена', es: 'Precio' },
  rhythmWord: { et: 'Rütm', en: 'How often', ru: 'Частота', es: 'Frecuencia' },
  pricePerVisit: { et: '{amount} kord', en: '{amount} a visit', ru: '{amount} за раз', es: '{amount} por visita' },
  alsoEach: { et: 'Igal visiidil lisaks', en: 'With every visit', ru: 'К каждому визиту', es: 'Con cada visita' },
  writeIfChanges: { et: 'Kirjuta {name}, kui midagi muutub', en: 'Message {name} if something changes', ru: 'Написать об изменениях: {name}', es: 'Escribir a {name} si algo cambia' },
  writeIfChangesPlain: { et: 'Kirjuta, kui midagi muutub', en: 'Send a message if something changes', ru: 'Написать об изменениях', es: 'Escribir si algo cambia' },
  recommendLead: { et: '{name} on vabu aegu. Saada link sõbrale või naabrile. Aja ja hinna lepivad nad omavahel kokku.', en: '{name} has times available. Send the link to a friend or a neighbour. They agree the time and the price between them.', ru: '{name} может взять новых клиентов. Отправьте ссылку другу или соседу. Время и цену они согласуют между собой.', es: '{name} tiene horas libres. Envía el enlace a un amigo o a un vecino. La hora y el precio los acuerdan entre ellos.' },
  recommendLeadPlain: { et: 'Saada link sõbrale või naabrile. Aja ja hinna lepivad nad omavahel kokku.', en: 'Send the link to a friend or a neighbour. They agree the time and the price between them.', ru: 'Отправьте ссылку другу или соседу. Время и цену они согласуют между собой.', es: 'Envía el enlace a un amigo o a un vecino. La hora y el precio los acuerdan entre ellos.' },
  friendSees: { et: 'Seda näeb sinu sõber', en: 'This is what your friend sees', ru: 'Это увидит ваш друг', es: 'Así lo verá tu amigo' },
  recommendsLine: { et: 'Soovitab {name}', en: '{name} recommends', ru: 'Рекомендует {name}', es: 'Recomendación de {name}' },
  copyWord: { et: 'Kopeeri', en: 'Copy', ru: 'Копировать', es: 'Copiar' },
  copiedWord: { et: 'Kopeeritud', en: 'Copied', ru: 'Скопировано', es: 'Copiado' },
  shareLink: { et: 'Jaga linki', en: 'Share the link', ru: 'Поделиться ссылкой', es: 'Compartir enlace' },
  noInviteYet: { et: 'Kutselinki veel ei ole.', en: 'There is no invite link yet.', ru: 'Ссылки-приглашения пока нет.', es: 'Aún no hay enlace de invitación.' },
});

const mineChev = `<svg class="p-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M9 6l6 6-6 6"/></svg>`;
const mineBack = `<svg class="p-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M15 6l-6 6 6 6"/></svg>`;

// The same box as under Telli (telli.js): the invite link with its copy button, kept on screen
const inviteBox = `<div class="p-sheet mt-3.5 py-1.5 pl-5 pr-1.5 flex items-center justify-between gap-3" x-show="inviteUrls[inviteRole]" x-cloak>
                                    <span class="min-w-0 truncate" x-text="inviteUrls[inviteRole]"></span>
                                    <button type="button" class="p-go-2 shrink-0" @click="copyHomeInvite(inviteRole)" x-text="inviteDidCopy ? t('copiedWord') : t('copyWord')"></button>
                                </div>
                                <p x-show="inviteError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="inviteError"></p>`;

export const minuHtml = `<div x-show="activeTab === 'mine'" x-transition:enter="transition ease-out duration-300" x-transition:enter-start="opacity-0 translate-y-2" x-transition:enter-end="opacity-100 translate-y-0">
                    <div x-show="!minePane" class="max-w-xl">
                        <h1 class="p-home-title" x-text="t('tabMine')"></h1>
                        <div class="p-sheet mt-5 p-5 flex items-center gap-4">
                            <span class="font-serif text-2xl w-14 h-14 rounded-full bg-cream inline-flex items-center justify-center shrink-0" x-text="(order?.customerName || '?').charAt(0)"></span>
                            <div class="min-w-0">
                                <p class="text-lg font-medium truncate" x-text="order?.customerName"></p>
                                <p class="text-sm text-muted truncate" x-show="order?.customerAddress || order?.address" x-text="order?.customerAddress || order?.address"></p>
                            </div>
                        </div>
                        <!-- Four groups, each under its heading (docs/disain/README.md „Rühmapealkiri“): eleven alike rows in a run are hard to find one in.
                             Every row carries id mine-row-<pane>: closeMine() gives the focus back to the row that opened the screen -->
                        <h2 class="eyebrow mt-6" x-text="t('groupCleaning')"></h2>
                        <div class="p-rows mt-2.5">
                            <button type="button" class="p-row" id="mine-row-deal" x-show="hasCleaner" @click="openMine('deal')">
                                <span class="p-row-name" x-text="nameIn('ga') ? t('dealWith', { name: nameIn('ga') }) : t('dealPlain')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-people" @click="openMine('people')">
                                <span class="p-row-name" x-text="t('whoNotified')"></span>
                                <span class="p-row-side"><span class="text-muted" x-show="peopleRowValue" x-text="peopleRowValue"></span>${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-away" x-show="order?.status === 'paid'" @click="openMine('away')">
                                <span class="p-row-name" x-text="t('awayRow')"></span>
                                <span class="p-row-side"><span class="text-muted" x-text="awayRowValue"></span>${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-notes" @click="openMine('notes')">
                                <span class="p-row-name" x-text="t('profileTitle')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-share" x-show="hasCleaner" @click="openMine('share')">
                                <span class="p-row-name" x-text="nameIn('t') ? t('recommendName', { name: nameIn('t') }) : t('recommendPlain')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                        </div>
                        <h2 class="eyebrow mt-6" x-text="t('groupApp')"></h2>
                        <div class="p-rows mt-2.5">
                            <button type="button" class="p-row" id="mine-row-notify" @click="openMine('notify')">
                                <span class="p-row-name" x-text="t('notifyRow')"></span>
                                <span class="p-row-side"><span class="text-muted" x-text="notifyState"></span>${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-lang" @click="openMine('lang')">
                                <span class="p-row-name" x-text="t('langLabel')"></span>
                                <span class="p-row-side"><span class="text-muted" x-text="langName"></span>${mineChev}</span>
                            </button>
                        </div>
                        <h2 class="eyebrow mt-6" x-show="(partners && partners.length) || (viewer && viewer.primary) || viewer" x-text="t('groupHome')"></h2>
                        <div class="p-rows mt-2.5" x-show="(partners && partners.length) || (viewer && viewer.primary) || viewer">
                            <button type="button" class="p-row" id="mine-row-partners" x-show="partners.length || (viewer && viewer.primary && invitableRoles.length)" @click="openMine('partners')">
                                <span class="p-row-name" x-text="t('homePeopleTitle')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-upkeep" @click="openMine('upkeep')">
                                <span class="p-row-name" x-text="t('upkeep')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                        </div>
                        <!-- Giving the home away and deleting the account stand apart from the everyday rows, and only a named viewer has them -->
                        <h2 class="eyebrow mt-6" x-show="viewer" x-text="t('groupAccount')"></h2>
                        <div class="p-rows mt-2.5" x-show="viewer">
                            <button type="button" class="p-row" id="mine-row-handover" x-show="viewer && viewer.primary" @click="openMine('handover')">
                                <span class="p-row-name" x-text="t('handoverTitle')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                            <button type="button" class="p-row" id="mine-row-delete" x-show="viewer" @click="openMine('delete')">
                                <span class="p-row-name" x-text="t('deleteTitle')"></span>
                                <span class="p-row-side">${mineChev}</span>
                            </button>
                        </div>
                        <div x-show="homes.length > 1" x-cloak class="p-sheet mt-6">
                            <div class="px-5 py-4 border-b border-line">
                                <h2 class="p-h" x-text="t('homesTitle')"></h2>
                            </div>
                            <div class="divide-y divide-line">
                                <template x-for="h in homes" :key="h.id">
                                    <div class="px-5 py-4 flex items-center justify-between gap-4">
                                        <div class="min-w-0">
                                            <p class="truncate" x-text="h.address || t('tabKodu')"></p>
                                            <p class="eyebrow mt-1" x-show="h.current" x-text="t('currentHome')"></p>
                                        </div>
                                        <button type="button" class="p-go-2 is-sm shrink-0" x-show="!h.current" @click="openHome(h.id)" x-text="t('openThisHome')"></button>
                                    </div>
                                </template>
                            </div>
                        </div>
                        <button type="button" class="p-link mt-3" @click="logout()" x-text="t('logOut')"></button>
                    </div>
                    <div x-show="minePane" x-cloak class="max-w-xl p-sub">
                        <button type="button" class="p-back" @click="closeMine()">${mineBack}<span x-text="t('tabMine')"></span></button>
                        <!-- openMine() moves the focus here, so a screen reader starts at the title of the screen that opened -->
                        <h1 class="p-sub-title" id="mine-title" tabindex="-1" x-text="minePaneTitle"></h1>
                        <div x-show="minePane === 'deal'">
                            <div class="p-rows mt-5">
                                <div class="p-line h-pad is-static">
                                    <span class="text-muted" x-text="t('rhythmWord')"></span>
                                    <span class="font-medium text-right" x-text="dealRhythm"></span>
                                </div>
                                <div class="p-line h-pad is-static">
                                    <span class="text-muted" x-text="t('priceWord')"></span>
                                    <span class="font-medium text-right" x-text="dealPrice"></span>
                                </div>
                            </div>
                            <h2 class="eyebrow mt-6" x-show="serviceById('flowers')" x-text="t('alsoEach')"></h2>
                            <div class="p-rows mt-2.5" x-show="serviceById('flowers')">
                                <button type="button" class="p-row" @click="activeTab = 'extras'; openTelli('flowers')">
                                    <span class="p-row-name" x-text="t('addonFlowers')"></span>
                                    <span class="p-row-side"><span class="text-muted" x-text="t('addShort')"></span>${mineChev}</span>
                                </button>
                            </div>
                            <button type="button" class="p-go-2 is-wide mt-5" @click="openVisitFeedback()" x-text="nameIn('le') ? t('writeIfChanges', { name: nameIn('le') }) : t('writeIfChangesPlain')"></button>
                        </div>
                        <div x-show="minePane === 'away'">
                            <p class="text-sm text-muted mt-4" x-text="t('awayLead')"></p>
                            <div x-show="extras.away?.length" x-cloak class="p-rows mt-4">
                                <template x-for="p in extras.away" :key="p.id">
                                    <div class="p-line h-pad is-static">
                                        <span x-text="awayRange(p)"></span>
                                        <button type="button" class="p-link shrink-0" @click="removeAway(p)" :disabled="awayProcessing" x-text="awayRemoving === p.id ? t('removing') : t('docRemove')"></button>
                                    </div>
                                </template>
                            </div>
                            <div class="grid grid-cols-2 gap-2 mt-4">
                                <label class="block"><span class="eyebrow" x-text="t('fromLabel')"></span><input id="konto-away-from" type="date" x-model="awayFrom" :min="todayStr()" class="p-field"></label>
                                <label class="block"><span class="eyebrow" x-text="t('untilLabel')"></span><input id="konto-away-to" type="date" x-model="awayTo" :min="awayFrom || todayStr()" class="p-field"></label>
                            </div>
                            <input type="text" x-model="awayNote" maxlength="300" :placeholder="t('awayNotePh')" :aria-label="t('awayNotePh')" class="p-field">
                            <div class="flex flex-wrap gap-x-5">
                                <button type="button" class="p-link" @click="presetAwayMonth(1)" x-text="t('awayNextMonth')"></button>
                                <button type="button" class="p-link" @click="presetAwayMonth(0)" x-text="t('awayThisMonth')"></button>
                            </div>
                            <p x-show="awayError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="awayError"></p>
                            <p x-show="awayDone" x-cloak class="text-sm mt-3" role="status" x-text="awayDone"></p>
                            <button type="button" class="p-go is-wide mt-5" @click="addAway()" :disabled="awayProcessing || !awayFrom" x-text="awayProcessing && !awayRemoving ? t('marking') : t('awaySave')"></button>
                        </div>
                        <div x-show="minePane === 'share'">
                            <p class="text-sm text-muted mt-3" x-text="nameIn('l') ? t('recommendLead', { name: nameIn('l') }) : t('recommendLeadPlain')"></p>
                            <p class="eyebrow mt-6" x-text="t('friendSees')"></p>
                            <div class="p-sheet mt-2.5 p-5 flex items-center gap-4">
                                <span class="font-serif text-2xl w-14 h-14 rounded-full bg-cream inline-flex items-center justify-center shrink-0" x-text="(providerFirstName || '?').charAt(0)"></span>
                                <div>
                                    <p class="text-lg font-medium" x-text="extras.provider?.name || order?.provider?.name"></p>
                                    <p class="text-sm text-muted" x-text="t('cleaning')"></p>
                                    <p class="text-sm text-accent mt-1.5" x-show="order?.customerName" x-text="t('recommendsLine', { name: order?.customerName })"></p>
                                </div>
                            </div>
                            <div class="p-sheet mt-3.5 py-1.5 pl-5 pr-1.5 flex items-center justify-between gap-3" x-show="extras.provider && extras.provider.inviteUrl">
                                <span class="min-w-0 truncate" x-text="extras.provider && extras.provider.inviteUrl"></span>
                                <button type="button" class="p-go-2 shrink-0" @click="copyCleanerLink()" x-text="linkCopied ? t('copiedWord') : t('copyWord')"></button>
                            </div>
                            <p x-show="!(extras.provider && extras.provider.inviteUrl)" class="text-sm text-muted mt-4" x-text="t('noInviteYet')"></p>
                            <!-- A screen without fields, so the design's bottom bar may stay fixed (docs/disain/ekraanid/Soovita.html) -->
                            <div class="p-order-bar is-stack" x-show="extras.provider && extras.provider.inviteUrl">
                                <button type="button" class="p-go is-wide" @click="shareCleanerLink()" x-text="t('shareLink')"></button>
                            </div>
                        </div>
                        <div x-show="minePane === 'notify'">
                            <label class="flex items-start gap-3 mt-5 text-sm cursor-pointer">
                                <input type="checkbox" class="mt-0.5 accent-black" :checked="maintenance.remindersEnabled !== false" @change="maintenanceAction({ action: 'reminders', enabled: $event.target.checked }, 'reminders')">
                                <span x-text="t('reminderMail')"></span>
                            </label>
                        </div>
                        <!-- Keel: each language named in itself (portal-html.mdc "Language switch"), the tick marks the chosen one -->
                        <div x-show="minePane === 'lang'" class="p-rows mt-5" role="group" :aria-label="t('langLabel')">
                            <template x-for="l in langs" :key="l.code">
                                <button type="button" class="p-row" :lang="l.code" :aria-pressed="lang === l.code" @click="setPortalLang(l.code)">
                                    <span class="p-row-name" x-text="l.name"></span>
                                    <svg x-show="lang === l.code" class="w-5 h-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path stroke-linecap="round" stroke-linejoin="round" d="M5 12.5l4.5 4.5L19 7.5"/></svg>
                                </button>
                            </template>
                        </div>

                        <!-- Juhised koduhoidjale: what the cleaner should know. Read mode first; „Muuda“ opens the form on the same screen -->
                        <div x-show="minePane === 'notes'">
                            <p class="text-sm text-muted mt-3" x-text="t('keeperSees')"></p>
                            <div x-show="!profileEditing">
                                <dl x-show="profileFilled.length" class="p-sheet p-5 mt-5 grid sm:grid-cols-2 gap-x-8 gap-y-4">
                                    <template x-for="f in profileFilled" :key="f.key">
                                        <div :class="f.long ? 'sm:col-span-2' : ''">
                                            <dt class="eyebrow mb-1" x-text="f.label"></dt>
                                            <dd class="text-sm leading-relaxed whitespace-pre-line" x-text="f.key === 'access' ? t('accessSaved') : homeProfile[f.key]"></dd>
                                        </div>
                                    </template>
                                </dl>
                                <p x-show="profileSaved" x-cloak x-transition class="text-sm mt-3" role="status" x-text="t('saved')"></p>
                                <button type="button" class="p-link mt-2" @click="profileEditing = true" x-text="t('edit')"></button>
                            </div>
                            <form x-show="profileEditing" x-cloak @submit.prevent="saveHomeProfile()">
                                <div class="grid grid-cols-3 gap-2 mt-5">
                                    <template x-for="kind in ['apartment', 'house', 'summer']" :key="kind">
                                        <button type="button" class="p-seg" :class="maintenance.homeType === kind ? 'is-on' : ''" :aria-pressed="maintenance.homeType === kind" @click="setHomeType(kind)" x-text="homeTypeLabel(kind)"></button>
                                    </template>
                                </div>
                                <div class="grid sm:grid-cols-2 gap-x-4">
                                    <template x-for="f in profileFields" :key="f.key">
                                        <label class="block mt-5" :class="f.long ? 'sm:col-span-2' : ''">
                                            <span class="eyebrow" x-text="f.label"></span>
                                            <template x-if="f.long"><textarea x-model="homeProfile[f.key]" :placeholder="f.hint" rows="3" maxlength="500" class="p-area"></textarea></template>
                                            <template x-if="!f.long"><input type="text" x-model="homeProfile[f.key]" :placeholder="f.hint" maxlength="300" class="p-field"></template>
                                        </label>
                                    </template>
                                </div>
                                <p x-show="profileError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="profileError"></p>
                                <button type="submit" class="p-go is-wide mt-6" :disabled="profileSaving" x-text="profileSaving ? t('docSaving') : t('save')"></button>
                                <div class="text-center mt-1"><button type="button" class="p-link" @click="profileEditing = false; profileError = ''" x-text="t('docCancel')"></button></div>
                            </form>
                        </div>

                        <!-- Hooldus: openMine('upkeep') sets upkeepOpen, so the screen is open when it is reached -->
                        <div id="hooldus" x-show="minePane === 'upkeep'">
                            <p class="text-sm text-muted mt-3" x-text="maintenanceDue ? (maintenanceDue + t('dueSuffix')) : t('upkeepLead')"></p>
                            <div x-show="upkeepOpen" x-cloak class="mt-6 space-y-8">

                            <div x-show="maintHomeItems.length">
                                <h3 class="font-serif text-2xl font-light mb-2" x-text="t('youShort')"></h3>
                                <div>
                                    <template x-for="item in maintHomeItems" :key="item.id">
                                        <div>
                                            <button type="button" class="p-line" :aria-expanded="maintOpen === item.id" @click="maintOpen = maintOpen === item.id ? null : item.id; if (maintOpen === item.id) $nextTick(() => $el.nextElementSibling && $el.nextElementSibling.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))">
                                                <span x-text="item.name"></span>
                                                <span class="shrink-0 text-sm" :class="item.state === 'overdue' ? 'text-err' : item.state === 'due' ? 'text-accent' : 'text-muted'" x-text="dueLabel(item)"></span>
                                            </button>
                                            <div x-show="maintOpen === item.id" x-cloak x-transition:enter="transition ease-out duration-200" x-transition:enter-start="opacity-0" x-transition:enter-end="opacity-100" class="py-4 border-b border-line">
                                                <p x-show="item.hint" class="text-sm text-muted leading-relaxed" x-text="item.hint"></p>
                                                <p x-show="item.note" class="text-sm leading-relaxed mt-1" x-text="item.note"></p>
                                                <label class="block mt-4">
                                                    <span class="eyebrow" x-text="t('howOften')"></span>
                                                    <select :value="item.intervalMonths" @change="changeInterval(item, $event.target.value)" class="p-field">
                                                        <template x-for="m in maintenance.intervals" :key="m"><option :value="m" :selected="m === item.intervalMonths" x-text="intervalLabel(m)"></option></template>
                                                    </select>
                                                </label>
                                                <p x-show="item.lastDoneAt" class="text-sm text-muted mt-2 first-letter:uppercase" x-text="lastDoneLabel(item)"></p>
                                                <div x-show="maintDoneFor === item.id" x-cloak class="flex items-end gap-2 mt-2">
                                                    <div class="flex-1 min-w-0"><input type="date" x-model="maintDoneDate" :max="maintenance.today" :aria-label="t('otherDate')" class="p-field"></div>
                                                    <button type="button" class="p-go-2 is-sm shrink-0" @click="markMaintenanceDone(item, maintDoneDate)" :disabled="!!maintBusy" x-text="t('markIt')"></button>
                                                </div>
                                                <div class="flex flex-wrap items-center gap-x-4 mt-2">
                                                    <button type="button" class="p-link" @click="markMaintenanceDone(item)" :disabled="!!maintBusy" x-text="t('doneWord')"></button>
                                                    <button type="button" class="p-link" :aria-expanded="maintDoneFor === item.id" @click="maintDoneFor = maintDoneFor === item.id ? null : item.id; maintDoneDate = maintenance.today" x-text="t('otherDate')"></button>
                                                    <button type="button" class="p-link" x-show="item.serviceId" @click="orderMaintenance(item)" x-text="!item.orderable ? (t('wantDoer')) : (t('orderVerb'))"></button>
                                                    <button type="button" class="p-link" x-show="maintenance.provider && item.doer !== 'partner'" @click="assignMaintenance(item, 'provider')" :disabled="!!maintBusy" x-text="(t('doneByPrefix')) + providerFirstName"></button>
                                                    <button type="button" class="p-link" @click="removeMaintenance(item)" x-text="t('docRemove')"></button>
                                                </div>
                                            </div>
                                        </div>
                                    </template>
                                </div>
                            </div>

                            <div x-show="maintProviderItems.length" x-cloak>
                                <h3 class="font-serif text-2xl font-light mb-2" x-text="providerFirstName || (t('housekeeper'))"></h3>
                                <div>
                                    <template x-for="item in maintProviderItems" :key="item.id">
                                        <div>
                                            <button type="button" class="p-line" :aria-expanded="maintOpen === item.id" @click="maintOpen = maintOpen === item.id ? null : item.id; if (maintOpen === item.id) $nextTick(() => $el.nextElementSibling && $el.nextElementSibling.scrollIntoView({ behavior: 'smooth', block: 'nearest' }))">
                                                <span x-text="item.name"></span>
                                                <span class="shrink-0 text-sm text-muted" x-text="intervalLabel(item.intervalMonths)"></span>
                                            </button>
                                            <div x-show="maintOpen === item.id" x-cloak x-transition:enter="transition ease-out duration-200" x-transition:enter-start="opacity-0" x-transition:enter-end="opacity-100" class="py-4 border-b border-line">
                                                <p class="text-sm text-muted first-letter:uppercase" x-text="(item.lastDoneAt ? lastDoneLabel(item) + ' · ' : '') + (t('nextPrefix')) + nextLabel(item)"></p>
                                                <button type="button" class="p-link mt-1" @click="assignMaintenance(item, 'home')" :disabled="!!maintBusy" x-text="t('iDoIt')"></button>
                                            </div>
                                        </div>
                                    </template>
                                </div>
                            </div>

                            <p x-show="!maintenance.items.length && extrasLoaded" class="text-sm text-muted" x-text="t('nothingYet')"></p>

                            <div x-show="upkeepSuggestions.length">
                                <button type="button" class="p-link" x-show="maintenance.items.length" :aria-expanded="maintShowSuggestions" @click="maintShowSuggestions = !maintShowSuggestions" x-text="maintShowSuggestions ? (t('hideIt')) : (t('fromList'))"></button>
                                <div x-show="maintShowSuggestions || !maintenance.items.length" x-cloak>
                                    <template x-for="s in upkeepSuggestions" :key="s.id">
                                        <button type="button" class="p-line disabled:opacity-50" @click="addSuggestion(s)" :disabled="!!maintBusy">
                                            <span x-text="s.name"></span>
                                            <span class="shrink-0 text-sm text-muted" x-text="intervalLabel(s.intervalMonths)"></span>
                                        </button>
                                    </template>
                                </div>
                            </div>

                            <!-- Own row -->
                            <div>
                                <button type="button" class="p-link" x-show="!maintAdding" @click="maintAdding = true" x-text="t('addOwn')"></button>
                                <div x-show="maintAdding" x-cloak class="grid sm:grid-cols-2 gap-x-4">
                                    <label class="block sm:col-span-2"><span class="eyebrow" x-text="t('whatLabel')"></span><input type="text" x-model="maintForm.name" maxlength="80" :placeholder="t('maintPh')" class="p-field"></label>
                                    <label class="block mt-5"><span class="eyebrow" x-text="t('howOften')"></span>
                                        <select x-model.number="maintForm.intervalMonths" class="p-field"><template x-for="m in maintenance.intervals" :key="m"><option :value="m" x-text="intervalLabel(m)"></option></template></select></label>
                                    <label class="block mt-5"><span class="eyebrow" x-text="t('lastDoneField')"></span><input type="date" x-model="maintForm.lastDoneAt" :max="maintenance.today" class="p-field"></label>
                                    <div class="sm:col-span-2 grid grid-cols-2 gap-2 mt-5">
                                        <button type="button" class="p-go is-sm" @click="addCustomMaintenance()" :disabled="!maintForm.name || !!maintBusy" x-text="t('addShort')"></button>
                                        <button type="button" class="p-go-2 is-sm" @click="maintAdding = false" x-text="t('docCancel')"></button>
                                    </div>
                                </div>
                                <p x-show="maintError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="maintError"></p>
                            </div>
                            <label x-show="maintHomeItems.length" class="flex items-start gap-3 pt-5 border-t border-line text-sm text-muted cursor-pointer">
                                <input type="checkbox" :checked="maintenance.remindersEnabled !== false" @change="maintenanceAction({ action: 'reminders', enabled: $event.target.checked }, 'reminders')" class="mt-0.5 accent-black">
                                <span x-text="t('reminderMail')"></span>
                            </label>
                            </div>
                        </div>

                        <!-- Kes sinu kodu eest hoolitseb: the connected specialists, and below them the invite for work nobody holds yet -->
                        <div x-show="minePane === 'partners'" x-cloak>
                            <div x-show="partners.length" class="p-rows mt-5">
                                <template x-for="p in partners" :key="p.category">
                                    <div class="p-line h-pad is-static">
                                        <div class="min-w-0">
                                            <p class="eyebrow" x-text="p.label"></p>
                                            <p class="mt-1 truncate" x-text="p.name + (p.businessName ? ' · ' + p.businessName : '')"></p>
                                            <p class="text-sm text-muted mt-0.5 truncate" x-text="[p.phone, p.email].filter(Boolean).join(' · ')"></p>
                                        </div>
                                        <button type="button" class="p-link shrink-0" x-show="viewer && viewer.primary && p.canDisconnect" @click="disconnectPartner(p)" x-text="t('docRemove')"></button>
                                    </div>
                                </template>
                            </div>
                            <!-- Kes veel käib: an invite link the household sends from its own phone (Marko 9.12.2026) -->
                            <div :class="partners.length ? 'mt-8' : 'mt-5'" x-show="viewer && viewer.primary && invitableRoles.length" x-cloak>
                                <p class="eyebrow" x-text="t('whoElseComes')"></p>
                                <p class="text-sm text-muted mt-2" x-text="t('invitePeopleLead')"></p>
                                <div class="flex flex-wrap gap-x-5 mt-1">
                                    <template x-for="c in invitableRoles" :key="c.id">
                                        <button type="button" class="p-link" :disabled="!!inviteBusy" @click="sendHomeInvite(c.id)" x-text="inviteBusy === c.id ? t('telliSending') : c.label"></button>
                                    </template>
                                </div>
                                ${inviteBox}
                            </div>
                        </div>

                        <!-- Pere: the household's contacts. A card shows its fields while it is edited or new -->
                        <div x-show="minePane === 'people'">
                            <p class="text-sm text-muted mt-3" x-text="t('whoElse')"></p>
                            <div class="p-sheet px-5 py-4 mt-5 flex items-center gap-3">
                                <div class="w-8 h-8 rounded-full bg-black text-paper flex items-center justify-center text-xs shrink-0" x-text="(order?.customerName || '?').charAt(0)"></div>
                                <div class="min-w-0 flex-1">
                                    <p class="truncate" x-text="order?.customerName"></p>
                                    <p class="text-sm text-muted truncate" x-text="order?.customerEmail"></p>
                                </div>
                                <span class="eyebrow shrink-0" x-text="viewer && viewer.primary === false ? t('ownerBadge') : t('youShort')"></span>
                            </div>
                            <template x-for="(c, i) in contacts" :key="c.id || ('new-' + i)">
                                <div class="p-sheet px-5 py-4 mt-3">
                                    <div class="flex items-center gap-3">
                                        <div class="w-8 h-8 rounded-full bg-cream text-black flex items-center justify-center text-xs shrink-0" x-text="(c.name || '?').charAt(0)"></div>
                                        <div class="min-w-0 flex-1">
                                            <p class="truncate" x-text="c.name || (t('newPerson'))"></p>
                                            <p class="text-sm text-muted truncate" x-text="[c.email, c.phone].filter(Boolean).join(' · ') || t('sameTimes')"></p>
                                        </div>
                                        <span class="eyebrow shrink-0" x-text="(viewer && !viewer.primary && c.email && viewer.email && c.email.toLowerCase() === viewer.email.toLowerCase()) ? t('youShort') : (c.role === 'tenant' ? t('tenantOn') : t('household'))"></span>
                                    </div>
                                    <div class="grid sm:grid-cols-2 gap-x-4 mt-4 border-t border-line" x-show="(!viewer || viewer.primary) && (contactsEditing || String(c.id || '').startsWith('new-'))">
                                        <label class="block mt-4">
                                            <span class="eyebrow" x-text="t('nameLabel')"></span>
                                            <input type="text" x-model="c.name" :placeholder="t('namePh')" class="p-field">
                                        </label>
                                        <label class="block mt-4">
                                            <span class="eyebrow" x-text="t('phoneLabel')"></span>
                                            <input type="tel" x-model="c.phone" :placeholder="t('phonePh')" class="p-field">
                                        </label>
                                        <label class="block mt-4 sm:col-span-2">
                                            <span class="eyebrow" x-text="t('emailLabel')"></span>
                                            <input type="email" x-model="c.email" class="p-field">
                                        </label>
                                        <p class="sm:col-span-2 text-sm text-muted mt-3" x-show="c.role === 'tenant'" x-text="t('tenantHint')"></p>
                                        <div class="sm:col-span-2 flex flex-wrap items-center justify-between gap-x-4 mt-1">
                                            <button type="button" class="p-link" @click="c.role = c.role === 'tenant' ? 'household' : 'tenant'" x-text="c.role === 'tenant' ? t('household') : t('makeTenant')"></button>
                                            <button type="button" class="p-link" @click="removeContact(i)" x-text="t('docRemove')"></button>
                                        </div>
                                    </div>
                                </div>
                            </template>
                            <div class="flex flex-wrap items-center justify-between gap-x-4 mt-2" x-show="viewer && viewer.primary">
                                <button type="button" class="p-link" @click="addContact()" :disabled="contacts.length >= (extras.maxContacts || 6)" x-text="t('addPerson')"></button>
                                <button type="button" class="p-link" x-show="contacts.length && !contactsEditing" @click="contactsEditing = true" x-text="t('edit')"></button>
                            </div>
                            <p x-show="contactsError" x-cloak class="text-sm text-err mt-3" role="alert" x-text="contactsError"></p>
                            <p x-show="contactsSaved" x-cloak x-transition class="text-sm mt-3" role="status" x-text="t('saved')"></p>
                            <button type="button" class="p-go is-wide mt-4" x-show="viewer && viewer.primary && contactsEditing" @click="saveContacts()" :disabled="contactsSaving" x-text="contactsSaving ? t('docSaving') : t('save')"></button>
                        </div>

                        <!-- Anna kodu üle: openMine('handover') sets handoverOpen -->
                        <div x-show="minePane === 'handover' && viewer && viewer.primary" x-cloak>
                            <form x-show="handoverOpen" x-cloak @submit.prevent="handOverHome()">
                                <p class="text-sm text-muted leading-relaxed mt-3" x-text="t('handoverBody')"></p>
                                <label class="block mt-5">
                                    <span class="eyebrow" x-text="t('nameLabel')"></span>
                                    <input type="text" x-model="handover.name" maxlength="120" required class="p-field">
                                </label>
                                <label class="block mt-5">
                                    <span class="eyebrow" x-text="t('emailLabel')"></span>
                                    <input type="email" x-model="handover.email" required class="p-field">
                                </label>
                                <p x-show="handover.error" x-cloak class="text-sm text-err mt-3" role="alert" x-text="handover.error"></p>
                                <p x-show="handover.sent" x-cloak class="text-sm mt-3" role="status" x-text="t('handoverSent')"></p>
                                <button type="submit" class="p-go is-wide mt-6" :disabled="handover.busy" x-text="handover.busy ? t('handingOver') : t('handoverGo')"></button>
                            </form>
                        </div>

                        <!-- Kustuta konto: App Store asks for it. openMine('delete') sets deleteOpen -->
                        <div x-show="minePane === 'delete' && viewer" x-cloak>
                            <div x-show="deleteOpen" x-cloak>
                                <p class="text-sm text-muted leading-relaxed mt-3" x-text="viewer && viewer.primary ? t('deleteOwnerBody') : t('deleteMemberBody')"></p>
                                <button type="button" x-show="!del.step" class="p-go is-wide mt-6" :disabled="del.busy" @click="askDeleteCode()" x-text="del.busy ? t('telliSending') : t('deleteSendCode')"></button>
                                <form x-show="del.step === 'code'" x-cloak @submit.prevent="deleteAccount()">
                                    <p class="mt-5" x-text="t('deleteCodeSent', { email: del.email })"></p>
                                    <label class="eyebrow mt-5" for="mine-delete-code" x-text="t('deleteCodeLabel')"></label>
                                    <input id="mine-delete-code" type="text" x-model="del.code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required class="p-field p-code">
                                    <button type="submit" class="p-go is-wide mt-6" :disabled="del.busy || del.code.length !== 6" x-text="del.busy ? t('deleting') : t('deleteGo')"></button>
                                </form>
                                <p x-show="del.step === 'done'" x-cloak class="text-sm mt-5" role="status" x-text="t('deleteDone')"></p>
                                <p x-show="del.error" x-cloak class="text-sm text-err mt-3" role="alert" x-text="del.error"></p>
                            </div>
                        </div>
                    </div>
                </div>`;

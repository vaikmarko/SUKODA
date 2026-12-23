# Vana tellimisvoog ja selle kirjad lähevad arhiivi

## TL;DR
🎯 Koodis ja postkastis on ainult need kirjad, mida tänane SUKODA päriselt saadab.
Selle pärast ei pea Marko enam vahet tegema, milline kiri on vana ja milline uus: vanu kirju enam ei ole.
Mis puudub või on katki: `functions/index.js` hoiab alles vana ostuvoo (püsitellimus ja kingitus Stripe'is), järelkirjad, vana meeldetuletuse ja admin-lehe vanad visiidinupud koos 11 vana kirjamalliga, kuigi ükski leht ostuvoogu enam ei käivita ja andmebaasis ei ole ühtegi vana tüüpi maksvat klienti.
Mida teen: eemaldan vana voo neljas lõigus, ohutumast riskantsemani. Enne esimest lõiku panen git'i sildi `arhiiv/vana-tellimisvoog`, nii et kõik vanad kirjad ja funktsioonid on sealt alati kätte saadavad.
Visuaalne mõju: lõigud 1–2 ei muuda ühtegi ekraani. Lõik 3 eemaldab admin-lehelt vanad visiidinupud ja järelkirjade vaate. Lõik 4 eemaldab kliendi rakendusest vana cal.com-i ajamuutmise vaate, mida näeb ainult demokonto; demokodu saab enne seda koduhoidja.
Mida testida: 1) tegija paketi ost töölaual läheb läbi ja pakett aktiveerub; 2) klient saab meeldetuletuse „Homme on koristus“; 3) kinkekaardi kood avab kodu aadressil `/lunasta`.
🚨 Sinu otsus: kes saab meeldetuletuse pärast lõiku 2, kas admin-lehe vanad visiidinupud võib eemaldada (lõik 3), kas cal.com-i sidumise võib eemaldada (lõik 4), ja pärast igat lõiku Firebase'ist vanade funktsioonide kustutamine.

## Mida kaardistus näitas

Päris andmebaas (30.11.2026): 3 koduhoidja hallatavat kodu (`source: manual`, `providerId` olemas), 1 demokonto (`demo-maria-tamm`), umbes 50 kinkekaarti (`type: gift`). Ühelgi tellimusel ei ole `stripeSubscriptionId` väärtust.

| Vana voo osa | Käivitaja | Seis |
|---|---|---|
| `createCheckoutSession`, `getOrder`, `validateReferral` | ainult avalehe peidetud müügiplokk (`index.html`, `window.SUKODA_SALES = false`, `assets/js/checkout.js`), mida külastaja ei näe | surnud |
| `bookSubscriptionVisit` | ainult `success.html`, kuhu jõuab ainult vana ostuvoo `success_url` | surnud |
| `handleCheckoutComplete` vana haru (`order_id` ilma `kind`-ita), `sendAllEmails`, soovitaja tasu | ainult vana ostuvoo Stripe'i sündmus | surnud |
| `autoScheduleVisits`, `scheduleNextVisit` | cron 09:00, otsib `nextVisitDue` välja, mida `haldus.js` ei kirjuta | ei leia midagi |
| `processFollowups` | cron, loeb `followups`, mille loob ainult admin-lehe „märgi tehtuks“ | sõltub admin-lehest |
| `sendVisitReminders` vana haru | visiit ilma koduhoidjata, mis on tehtud cal.com-i või admin-lehe kaudu (demovisiit päringule ei vasta) | päris andmetes selliseid tulevasi visiite ei ole; kontrollitakse enne lõiku 2 |
| admin-lehe visiidinupud (`adminBookVisit`, `cancelVisit`, `rescheduleVisit`, `adminCancelBooking`, `cancelOrder`, `markVisitComplete`, `adminLogVisit`, `getAdminSlots`, `getAdminFollowups`) | `admin.html` | töötavad, saadavad vana kirja |
| cal.com (`calWebhook`, `getPublicSlots`, `clientReschedule`, `calService` kutsed `haldus.js`-is ja `pauseSubscription`-is) | visiit, millel on `calBookingUid`; `minu.html` näitab vana ajamuutmist ainult siis, kui `booking.hasCal` või demokonto | päris kodudes ei käivitu |

Jääb alles, sest on kasutusel: `stripeWebhook` ja `processStripeWebhookEvent` (`provider_plan`, `home_service`), `sendVisitReminders` (uus haru), `calendarEvent`, `waitlist`, `sendMagicLink`, `validatePortalToken`, `getClientProfile`, `updateHomeProfile`, `pauseSubscription`, `resumeSubscription`, `logoutAllDevices`, `generatePhysicalGiftCards`, `getAdminOrders`, `getAdminBookings`, `getOrderBookings`, `updateOrderFlag` ja kõik `haldus.functions.*`.

## Lõigud

Iga lõik on omaette commit ja omaette deploy. Järgmine lõik ei alga enne, kui eelmine on Marko poolt üle vaadatud.

1. **Ostuvoog, mida ükski leht ei kutsu.** ✅ Ehitatud 30.11.2026, deploy ootab Marko käsku. Ei vaja midagi eelnevat. Eemaldab kirjad „Tellimus vastu võetud“, „Sinu kingitus on teel“, „Keegi liitus sinu soovitusel“ ja operaatori kirja „Uus tellimus“.
2. **Vana ajastatud töö.** ✅ Ehitatud 30.11.2026, deploy ootab Marko käsku. Lugemiskontroll päris andmetes samal päeval: ootel järelkirju 0, koduhoidjata tulevasi visiite 0. Vajas lõiku 1 ja Marko jah-sõna, sest muutub see, kes meeldetuletuse saab. Eemaldab kirjad „Sinu järgmine külastus on kinnitatud“, „Tere tulemast koju“ ja vana „Homme ootab sind puhas kodu“; meeldetuletus läheb kõigile uue kirjana.
3. **Admin-lehe vanad visiidinupud.** Vajab Marko jah-sõna. Eemaldab kirjad „Sinu aeg on kinnitatud“ (vana), „Sinu visiit on tühistatud“, „Sinu visiidi aeg on muudetud“ ja tellimuse tühistamise kirja.
4. **cal.com-i sidumine.** ✅ Eemaldatud ja üles pandud 23.12.2026: veeb ja 16 serveri funktsiooni. Tegemata: cal.com-i konto sulgemine (Marko), kuue vana funktsiooni ja kahe saladuse kustutamine (Marko loal).

## Tehniline plaan

### Arhiiv
- Enne lõiku 1: `git tag arhiiv/vana-tellimisvoog` praegusele `main`-ile (pärast tekstimuudatuste commit'i). Silt läheb `git push origin arhiiv/vana-tellimisvoog` käsuga kaasa samal ajal kui lõik 1.
- `docs/arhiiv/vana-tellimisvoog.md`: üks leht, kus on kirjas sildi nimi, iga lõigu eemaldatud funktsioonid ja kirjad ning käsk vana faili vaatamiseks (`git show arhiiv/vana-tellimisvoog:functions/index.js`). Koodi koopiaid repos ei hoia: surnud kood kaustas tekitaks sama segaduse, mida see töö eemaldab.

### Lõik 1: ostuvoog
Failid: `functions/index.js`, `firebase.json`, `vite.config.js`, `scripts/ui-lint.js` (PAGES-ist `success.html` välja), `scripts/ui-lint.baseline.json` (`success.html` read käsitsi välja, mitte `--update`-iga), `public/robots.txt`, `success.html` (kustutatakse), `stripe-config.js` (kustutatakse, kui grep kinnitab, et keegi ei impordi), `scripts/create-stripe-products.js`, `scripts/stripe-test-product.js` (kustutatakse), `functions/test/shell.test.js` või uus `functions/test/rewrites.test.js`, `docs/arhiiv/vana-tellimisvoog.md`.

- `functions/index.js`, eemaldada: `exports.createCheckoutSession`, `exports.getOrder`, `exports.validateReferral`, `exports.bookSubscriptionVisit`, `sendAllEmails`, `generateAdminEmail`, `generateCustomerEmail`, `processReferralReward`, `generateReferralSuccessEmail`, `generateReferralCode`, ja sõnastikust `EMAIL_TEXTS` (`tx()`) võtmed, mida ainult need kasutasid (`subjectGiftOnWay`, `subjectOrderReceived`, `subjectReferralSuccess` ja nende kehatekstid, et ja en). `generateGiftCode` jääb (`generatePhysicalGiftCards` kasutab seda), samuti `EMAIL_TEXTS`-i `days`, `months`, `packages`, `sizes` (`formatDate` läheb `haldus.js`-ile kaasa). `generateBookingConfirmationEmail` jääb lõiguni 3.
- `handleCheckoutComplete`: jäävad kaks esimest rida (`provider_plan` → `haldus.billing.onCheckoutComplete`, `home_service` → `haldus.completeHomePayment`). Kõik muu asendub ühe logireaga `console.warn('Checkout without a known kind, ignored', session.id)` ja funktsioon tagastab; webhook vastab Stripe'ile endiselt 200.
- `handleInvoicePaid`, `handleSubscriptionUpdate`, `handleSubscriptionCancelled`: jääb `haldus.billing` haru; vana tellimuse haru (otsing `stripeCustomerId` ja `type == 'subscription'` järgi `orders`-ist) eemaldatakse.
- `firebase.json`: eemaldada rewrite'id `/api/create-checkout`, `/api/order`, `/api/validate-referral`, `/api/book-subscription`; lisada ümbersuunamine `/success` → `/` (301), nagu on tehtud `/kingitus`-ega.
- `vite.config.js`: eemaldada sisend `success`.
- Ehitamisel lisandus test „index.js ja haldus.js ei loe ühtegi nime, mida pole deklareeritud“ (acorn): ülevaatus leidis, et koos vana vooga kustus `EMAIL_FROM` ja `node --check` seda ei näinud. See test jääb ka lõikudele 2–4.
- Test (nimi: „iga firebase.json rewrite viitab funktsioonile, mille index.js ekspordib“): loeb `firebase.json`-i ja `functions/index.js`-i tekstina, kontrollib, et iga `functionId` kohta on rida `exports.<id> =`. Teine väide samas failis: „vana ostuvoo funktsioone ei ekspordita“ nelja nime kohta. Kolmas väide, mis kordub igas lõigus: „ükski selles lõigus eemaldatud nimi ei esine enam `functions/*.js`, `functions/lib/*.js` ega `scripts/*.js` tekstis“ (`node --check` ei leia viidet eemaldatud funktsioonile, see test leiab).
- `/verify`: emulaatoris `processStripeWebhookEvent` sündmusega `checkout.session.completed`, `metadata.kind = provider_plan` → pakett aktiveerub; sama sündmus ilma `kind`-ita → logirida, Firestore'i ei kirjutata.
- Plaanidokument `PLATVORMIPLAAN_2026.md`: rida 60 („Stripe: pere püsitellimus, tegija plaanid, kinkekaardid“) → pere püsitellimus välja.

### Lõik 2: vana ajastatud töö
Failid: `functions/index.js`.

- Eemaldada: `exports.autoScheduleVisits`, `scheduleNextVisit`, `generateNextVisitEmail`, `exports.processFollowups`, `generateSubscriberFirstVisitEmail`, `followups` kirjutamine `markVisitComplete`-is. Admin-lehe järelkirjade sakk ja `getAdminFollowups` lähevad lõiku 3, nii et lõik 2 ei muuda ühtegi ekraani.
- Enne ehitamist kaks päringut päris andmebaasi (ainult lugemine): `followups`, kus `status == 'pending'`, ja tulevased `bookings`, kus `providerId` puudub. Kui kumbki ei ole tühi, otsustab Marko enne, mis neist saab.
- `sendVisitReminders`: vana haru (`generateReminderEmail`) eemaldatakse; iga visiit, millel on `order`, läheb `haldus.sendVisitNotification('reminder', …)` kaudu. See muudab saajaid: vana haru saatis ka visiidi enda `customerEmail`-ile, uus saadab ainult kodu kontaktidele (`resolveRecipients(order)`) ja lisab telefoniteavituse. Visiit ilma `order`-ita logitakse ja märgitakse `reminderSent: true`, et cron seda igal hommikul uuesti ei võtaks.
- `followups` kogu Firestore'is jääb puutumata (andmeid ei kustutata).
- Test: puhas osa puudub. Emulaatorit ei saanud käivitada (masinas on Java 8), seega jooksutati `sendVisitReminders` mälus oleva võltsandmebaasiga: homne visiit kodus → kiri „Homme on koristus“ igale kodu kontaktile, visiidi enda vana aadress kirja ei saa, koduta visiit märgitakse ilma kirjata, kordus ei saada midagi.

### Lõik 3: admin-lehe vanad visiidinupud (pärast Marko jah-sõna)
Failid: `functions/index.js`, `admin.html`, `firebase.json`.

- Eemaldada: `adminBookVisit`, `cancelVisit`, `rescheduleVisit`, `adminCancelBooking`, `markVisitComplete`, `adminLogVisit`, `getAdminSlots`, `getAdminFollowups` ja järelkirjade sakk, kirjamallid `generateBookingConfirmationEmail`, `generateCancelEmail`, `generateRescheduleEmail`, `homeProfileBlock`, `generateCalendarLinksHtml`, vastavad nupud ja modaalid `admin.html`-is, rewrite'id.
- `sendAdminBookingNotification` ja `generateAdminBookingEmail` jäävad lõiguni 4, sest `handleCalBookingCreated` kutsub neid.
- „Tühista tellimus“ (`cancelOrder`) on ainus nupp, millega operaator saab kodu või kinkekaardi tühistada. Kas see jääb (ilma vana kirjata) või kaob, on Marko otsus.
- Alles jääb admin-lehel: tellimuste ja visiitide nimekiri (ainult vaatamine), tegijad, kinkekaartide loomine, kodu tingimused, tegija määramine.
- `cancelOrder` puudutab raha (tagasimakse vanale tellimusele): eemaldamine ei tee ühtegi makset, aga nupp kaob. Tagasimakse jääb Stripe'i töölauale.

### Lõik 4: cal.com (eemaldatud 23.12.2026)
Failid: `functions/index.js`, `functions/haldus.js`, `functions/cal-service.js` (kustutatakse), `minu.html`, `firebase.json`, `scripts/setup-cal-events.js`, `scripts/setup-cal-webhooks.js` (kustutatakse).

- Eemaldada: `calWebhook` ja selle kolm käsitlejat, `sendAdminBookingNotification`, `generateAdminBookingEmail`, `getPublicSlots`, `clientReschedule` tervikuna koos rewrite'iga `/api/me/reschedule` (see laseb kliendil visiiti otse nihutada ilma koduhoidja kinnituseta; pärast vaate eemaldamist jääks see avatud, kuid kasutamata uks), `haldus.js`-i neli `calService` kutset, `pauseSubscription`-i cal-kutse, `require('./cal-service')`, `calService` haldus-sõltuvustest (`index.js`, `haldus.js`, `scripts/email-preview.js`), väli `hasCal` `getClientProfile`-ist ja `serializeBooking`-ust, `minu.html`-ist `openReschedule` ja selle kalendrivaade (jääb `/api/me/requests/reschedule`).
- Demokodu: `scripts/seed-demo-account.js` annab demokodule koduhoidja (`providerId`), muidu vastab „Muuda aega“ demos veaga. Lõik ei alga enne. **23.12.2026: tegemata, deploy läks välja ilma selleta.** See kodu on päriskeskkonnas alles ja koduhoidjat tal ei ole. Marko otsustab, kas kodu kustutatakse või saab ta koduhoidja.
- Enne ehitamist: Firestore'i päring `bookings` kogusse, kas mõnel tulevasel visiidil on `calBookingUid`. Kui on, lõik ootab.
- cal.com-i kontot ja webhook'i seal ei puuduta kood; selle sulgeb Marko.
- **Eemaldatud 23.12.2026** koos pausikaardi (`pauseSubscription`, `resumeSubscription`), ootejärjekorra (`waitlist`) ja `functions/lib/schemas.js`-iga. Kontroll enne: ühelgi tuleval visiidil ei ole cal.com-i broneeringut, ükski kodu ei ole pausil, ootejärjekord on tühi. Pärast 23.12.2026 deploy'd on pilves alles kuus funktsiooni, mida koodis enam ei ole ja kuhu ükski leht ei viita: `calWebhook`, `getPublicSlots`, `clientReschedule`, `pauseSubscription`, `resumeSubscription`, `waitlist`. Need ja saladused `CAL_API_KEY` ning `CAL_WEBHOOK_SECRET` kustutatakse eraldi, Marko loal.
- **Lõigu 4 deploy järjekord** (23.12.2026 on tehtud punktid 2 ja 3; 1, 4 ja 5 on tegemata): 1) Marko sulgeb cal.com-i konto, sest privaatsusleht seda enam ei nimeta; 2) `npm run deploy`; 3) nimeliselt kõik funktsioonid, mis loevad ühist saladuste nimekirja: `stripeWebhook`, `processStripeWebhookEvent`, `sendVisitReminders`, `calendarEvent`, `validatePortalToken`, `sendMagicLink`, `getClientProfile`, `updateHomeProfile`, `logoutAllDevices`, `haldusApi`, `portalExtrasApi`, `adminProvidersApi`, `lunastaApi`, `generateScheduledVisits`, `sendFlowerOrders`, `sendMaintenanceReminders`; 4) kuue vana funktsiooni kustutamine; 5) alles siis kaks saladust. Funktsioon, mis jääb uuendamata, on seotud kustutatud saladusega ega pruugi käivituda.
- Reegel `firestore.rules` → `waitlist` jääb praegu alles: reegleid ei muudeta muu töö käigus.

### Deploy (iga lõigu järel, Marko käsul)
Järjekord, et ükski leht ei viitaks hetkekski kustutatud funktsioonile: 1) `npm run deploy` (lehed ja rewrite'id ei viita enam eemaldatavale), 2) `firebase deploy --only functions:<muudetud>` nimeliselt (lõigus 1: `functions:processStripeWebhookEvent,functions:stripeWebhook`; mitte `npm run deploy:functions`, mis küsiks kustutamist ja viiks muudatuse korraga kõigile funktsioonidele), 3) `firebase functions:delete <nimed> --region europe-west1`, 4) logi kontroll funktsioonil, mille käitumine muutus (lõigus 1 `processStripeWebhookEvent`). Pärast lõiku 1: `firebase functions:log --only processStripeWebhookEvent` ja üks proovimakse tegija paketile testrežiimis.

## Otsused
Marko, 30.11.2026:
- **Tekstimuudatused enne:** kirjade tekstid lähevad eraldi commit'i, arhiivisilt tuleb selle peale.
- **Lõik 2:** meeldetuletus läheb ainult kodu kontaktidele uue kirjana koos telefoniteavitusega. Kui andmebaasis on ootel järelkirju või koduhoidjata tulevasi visiite, küsitakse uuesti.
- **Lõik 3:** eemaldada kõik vanad visiidinupud ja järelkirjade vaade; „Tühista tellimus“ jääb, kuid vana kirja enam ei saada.
- **Lõik 4:** cal.com-i sidumine ja kliendi otse-ajamuutmine eemaldatakse; demokodu saab enne koduhoidja. cal.com-i konto sulgeb Marko.
- Tehniline valik (Claude): vanad funktsioonid kustutatakse Firebase'ist pärast iga lõigu deploy'd, mitte ühe korraga lõpus, et vahepeal ei jääks tööle funktsioone, mille koodi enam ei ole.

## Väljaspool skoopi
- Avalehe peidetud müügiplokk, `assets/js/checkout.js`, `TEST_GUIDE.md` ja `SETUP.md` eemaldati 30.11.2026 Marko otsusel eraldi commit'iga. Pärast seda ei kutsu ükski leht aadresse `/api/waitlist` ja `/api/estate-inquiry`; nende funktsioonide saatus on Marko otsus. (23.12.2026: mõlemad on koodist väljas, vt lõik 4.)
- Vanad Stripe'i tooted ja hinnad Stripe'i töölaual.
- `followups`, vanade `orders` ja `bookings` kirjete kustutamine andmebaasist.
- Demokonto (`demo-maria-tamm`) ümbertegemine uut tüüpi koduks.
- `admin.html`-i kujundus.

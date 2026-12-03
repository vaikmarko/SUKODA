# Koduhoidja pühade kiri: iga kuupäev üks kord, õige põhjusega ja tema keeles

**Seis:** lõik 1 on ehitatud ja emulaatoris kontrollitud, otsused on tehtud (3.12.2026). Paigaldamata.

## TL;DR
🎯 Koduhoidja saab graafikust välja jäänud aegade kohta kirja oma keeles ja õige põhjusega. Hommikune töö saadab iga kodu kuupäeva kohta kirja üks kord.
Selle pärast ei pea koduhoidja enam samu kuupäevi teist korda lugema ega mõistatama, miks tavaline tööpäev „langeb riigipühale“.
Mis puudub või on katki:
- graafiku salvestus saadab pühade kirja, kuid ei jäta kuupäevi meelde, nii et järgmise hommiku kokkuvõte saadab need uuesti;
- kiri nimetab riigipühaks ka aja, mis on juba teise visiidiga võetud, ja tuleb alati eesti keeles;
- kui ühe koduhoidja kiri ebaõnnestub, katkeb kogu hommikune töö ja järgmised koduhoidjad jäävad kokkuvõtte ja hommikuse teateta.
Mida teen: graafiku salvestus ja hommikune töö saadavad kirja ühe abifunktsiooni kaudu, mis jätab iga kodu kuupäeva meelde. Kiri jagab ajad kahte rühma, riigipüha ja võetud aeg, ning tuleb koduhoidja keeles. Iga koduhoidja kiri on eraldi `try/catch`-is. Kuupäevad jäävad meelde alles siis, kui kiri läks. Kui Resend kirja tagasi lükkab, saadab järgmine hommik selle uuesti.
Visuaalne mõju: UI ei muutu. Kirjal on uus teema ja kaks rühma, rida on kujul „Maie Tamm — neljapäev, 24. detsember 2026, 10:00“ ja keeli on kolm.
Mida testida:
1. `npm test`.
2. Emulaatoris on ühel koduhoidjal kaks kodu samal kuupäeval. Kodu A salvestus saadab kirja A kohta, hommikune töö saadab kirja ainult B kohta ja teine hommikune töö ei saada midagi.
3. Emulaatoris saavad eesti, inglise ja vene keelt kasutavad koduhoidjad kirja oma keeles ja võetud aeg ei ole kunagi riigipüha all. Kui ühe koduhoidja kiri ebaõnnestub, saavad teised kokkuvõtte ja hommikuse teate ning tema kiri tuleb järgmisel hommikul.
🚨 Sinu otsus: paigaldus. Esimene hommikune töö pärast paigaldust saadab igale koduhoidjale, kellel on 45 päeva jooksul vahele jäänud aegu, ühe parandatud kirja (otsus 3). Koos `haldusApi`-ga lähevad välja ka `main`-is ootavad paketi makse muudatused, kui need pole veel väljas (vt „Paigaldus“).

## Tehniline plaan

**Kes kirja saadab.** `providerDigestEmail` (`haldus.js:1252`) kutsub kaks kohta:
- `POST /api/haldus/schedule` (`haldus.js:4402`) saadab kohe selle salvestuse vahele jäänud kuupäevad, kuid `holidayNoticesSent`-i ei kirjuta;
- `generateScheduledVisits` (`haldus.js:6478`) kogub kõigi kodude vahele jäänud kuupäevad koduhoidja kaupa, jätab välja need, mis on `holidayNoticesSent`-is, saadab kirja ja kirjutab välja üle.

`syncSchedule` tagastab vahele jäänud kuupäevad ka kodu loomisel (`createHome`, `haldus.js:2568`) ja eemaloleku eemaldamisel (`haldus.js:1716`). Need kohad kirja ei saada, nii et kuupäevad jõuavad järgmise hommiku kokkuvõttesse. Väljal `holidayNoticesSent` on ainult need kaks kirjutajat ja lugejat. `index.js` ja seemneskriptid seda ei puuduta. Töölaud jätab vastuse `skippedHolidays` kõrvale (`docs/plaanid/2026-12-02-500-koduhoidjat.md`, P1 punkt 2).

**Viga emulaatoris enne parandust** (`origin/main`, demoprojekt, 3.12.2026):
- koduhoidja salvestab kaks graafikut ja saab kaks kirja: 24.12 (Jõululaupäev) ja 9.12 („aeg on juba võetud“);
- järgmine 07:00 jooks saadab mõlemad kuupäevad uuesti;
- võetud aeg on lause „Need koristusajad langevad riigipühale“ all;
- vene keelt kasutav koduhoidja saab kirja eesti keeles;
- kui kirja salvestamine ühe koduhoidja juures ebaõnnestub, katkeb töö: teine koduhoidja jääb kokkuvõtteta ja hommikune teade jääb saatmata.

**Puhas loogika (`functions/lib/haldus-core.js`, `holidayName`-i järel).**
- Meeldejäetud kuupäev on võti `YYYY-MM-DD|orderId`, üks iga kodu ja kuupäeva kohta. Praegu on võti ainult kuupäev, nii et kodu A 24.12 kirja järel jääb kodu B 24.12 igaveseks teatamata. Kui graafiku salvestus hakkab kuupäevi meelde jätma, juhtuks see sagedamini.
- Kuupäev ilma `orderId`-ta läheb kirja, kuid võtit ei saa. Kui id kuskil kaob, tuleb kiri uuesti ja viga on näha. Muidu jääksid teise kodu kuupäevad vaikselt teatamata.
- `unsentSkips(items, sent)` jätab alles kuupäevad, millest koduhoidja veel ei tea. Iga kodu kuupäev tuleb ühe korra, järjekord jääb samaks.
- `skipNoticesAfter(sent, items, today)` annab välja uue väärtuse: tänased ja hilisemad võtmed jäävad, uued tulevad juurde ning möödunud kuupäevad kaovad, sest `syncSchedule` loob kuupäevi alates homsest. Nimekirjas on seega ainult 45 päeva horisondi kuupäevad ja `.slice(-50)` jääb ära. Kodude arvu kasvades lõikaks see piir alles olevaid võtmeid ja samad kuupäevad tuleksid uuesti.
- `skipsByReason(items)` jagab kuupäevad kahte rühma, `holiday` ja `taken`. Kumbki on sorditud kuupäeva, kellaaja ja nime järgi. Rühma `holiday` läheb ainult `reason: 'holiday'`.
- Vana hommikune töö jätab meelde ainult kuupäeva `YYYY-MM-DD`. 24.–26.12 ja 1.1 jõudsid 45 päeva aknasse 9.–17.11, nii et need on juba meeles igal koduhoidjal, kellel on neil nädalapäevadel klient. Paljas kuupäev ei kata ühtegi kodu ja `skipNoticesAfter` jätab selle välja (otsus 3). Esimene hommikune töö pärast paigaldust saadab igale koduhoidjale, kellel on 45 päeva jooksul vahele jäänud aegu, ühe kirja kõigi nende aegadega, tema keeles ja õige põhjusega.

**`syncSchedule`** (`haldus.js:1508`, `1514`). Vahele jäänud kuupäev saab kodu id, kellaaja ja põhjuse: `{ orderId, date, time, reason: 'holiday', holiday }` või `{ orderId, date, time, reason: 'taken' }`. `orderId` on funktsiooni enda argument, nii et kutsujad ei pea seda lisama. Eestikeelset teksti `'aeg on juba võetud'` andmetes enam pole. Vastus `skippedHolidays` saab samad väljad, töölaud seda ei loe.

**Üks saatja: `sendHolidayDigest(provider, items, { onlyUnsent })`** (`haldus.js`, `providerDigestEmail`-i järel). Mõlemad kutsujad saadavad kirja ainult selle kaudu.
1. Hommikune töö annab `onlyUnsent: true`. Kui `core.unsentSkips` vahemälus oleva nimekirja järgi midagi alles ei jäta, lõpeb funktsioon kohe. Vahemälu ei saa näidata vähem kui Firestore, sest tulevase kuupäeva võti ei kao. Muidu loeb funktsioon koduhoidja dokumendi uuesti, sest graafiku salvestus võis vahepeal kuupäevi lisada. Kui dokumenti enam pole (koduhoidja kustutas konto), lõpeb funktsioon ilma kirja ja kirjutamiseta. Saaja ja keel tulevad värskest dokumendist.
2. Saadab kirja (`providerReplyTo(provider) || provider.email`, nagu praegu). Kui `sendEmail` tagastab `false`, lõpeb funktsioon kuupäevi meelde jätmata, logib `sendHolidayDigest: mail did not go for <providerId>` ja järgmine hommikune töö proovib uuesti, välja arvatud selle hommiku enda kuupäevaga (vt „Piirid, mis jäävad“).
3. Jätab kuupäevad meelde tehingus: `tx.get` ja `tx.update` (`core.skipNoticesAfter`), mitte kunagi `set` ega `merge`, et kustutatud koduhoidja dokument tagasi ei tekiks. Kui dokumenti pole, ei kirjuta tehing midagi. Tehingu sees kirja ei saadeta, sest tehing võib korduda.

Võtmed kirjutatakse pärast saatmist ja ainult siis, kui kiri läks. `sendEmail` (`index.js:499`) tagastab nüüd `true`, kui kiri läks või jäi kogusse `mail`, kus Resendi võtit pole. `false` tuleb siis, kui aadress puudub, Resend lükkas kirja tagasi või saatmine viskas vea. Resendi vea korral jääb koopia koos väljaga `error` nagu praegu kogusse `mail`. Teised kutsujad vastust ei loe, nii et nende käitumine ei muutu. Meelde jätmata jätab ainult selge `false`: kui `sendEmail` kunagi jälle midagi ei tagasta, jäävad kuupäevad meelde nagu enne ja kiri ei hakka igal hommikul kordama. Kui kirja salvestamine kogusse `mail` ebaõnnestub, viskab `sendEmail` vea ja kuupäev jääb samuti meelde jätmata.

Graafiku salvestus saadab nagu praegu kõik selle salvestuse vahele jäänud kuupäevad, sest koduhoidja muutis graafikut ise ja kiri on vastus sellele. Ta jätab need ka meelde, nii et hommikune töö neid ei korda.

**Vigade käsitlus** (`functions.mdc` § Logging).
- Hommikuse töö kokkuvõtte tsüklis on iga koduhoidja eraldi `try/catch`-is. Vea korral tuleb `console.error('generateScheduledVisits: holiday digest failed for <providerId>', e)` ja tsükkel jätkab.
- Graafiku salvestuses on kiri samuti `try/catch`-is. Kirja viga ei muuda juba salvestatud graafikut töölaual veaks. Kuupäev jääb siis meelde jätmata ja hommikune töö saadab selle.
- Ilma selleta katkestab ühe koduhoidja viga kogu töö. `main`-is jääb siis hommikune teade saatmata, PR #5-ga jääb see lõpuni ootamata.

**Kiri (`providerDigestEmail`).**
- Keel tuleb `core.langOf(provider)`-st. Tervitus on olemasolev `t(lang).hello`, nupp on olemasolev „Ava töölaud“ / „Open the desk“ / „Открыть рабочий стол“.
- `providerWrap` saab viienda parameetri `lang`, vaikimisi `'et'`, nii et teised koduhoidja kirjad ei muutu.
- Ülesehitus: pealkiri, tervitus koos ühe lausega, siis rühm „Riigipüha“ ja rühm „Aeg on juba võetud“, kumbki ainult siis, kui sellel on ridu. Igal rühmal on silt, read ja üks lause selle kohta, mida teha. Lõpus on nupp.
- Rida: „Maie Tamm — neljapäev, 24. detsember 2026, 10:00“. Kuupäev tuleb `formatWhen(core.parseDateStr(date), lang)`-ist ja eesti ning vene keeles on esimene täht väike, kellaaeg tuleb graafikust.
- Real püha nime pole ja rühma silt ütleb põhjuse (otsus 2). `holidayName` annab ainult eestikeelse nime, nii et inglise või vene kirjas oleks muidu eestikeelne sõna.
- Teksti piirid:
  - inglise keeles aega ei „offer“-ita (`portal-html.mdc` Words reegel 6, `0d0d30b` test `ui-words.test.js`);
  - teema ja sissejuhatus ei nimeta teenust, sest graafik võib olla ka muul teenusel kui koristus;
  - rühma silt kasutab töölaua sõna: riigipüha / public holiday / государственный праздник (`haldus.html:1585`, `haldus-ru.js:194`);
  - eesti tekst läbib `/kirjuta`.
- Kõik tekstid on `core.pick({ et, en, ru }, lang)` objektid, nagu `providerMaintenanceReminderEmail`-is.

Tekst (otsus 1):

| | et | en | ru |
|---|---|---|---|
| Teema | SUKODA \| Mõni aeg jäi kalendrisse panemata | SUKODA \| Some times were not added to your calendar | SUKODA \| Некоторые визиты не попали в календарь |
| Pealkiri | Vajab sinu otsust | Needs your decision | Нужно ваше решение |
| Sissejuhatus tervituse järel | Mõni graafiku aeg jäi kalendrisse panemata. | Some times from your schedule were not added to your calendar. | Некоторые визиты по графику не попали в календарь. |
| Silt 1 | Riigipüha | Public holiday | Государственный праздник |
| Mida teha 1 | Kui lähed sel päeval siiski kliendi juurde, lisa aeg käsitsi. Muidu lepi kliendiga kokku uus aeg. | If you still go to the client that day, add the time by hand. Otherwise agree a new time with the client. | Если вы всё же поедете к клиенту в этот день, добавьте время вручную. Иначе договоритесь с клиентом о новом времени. |
| Silt 2 | Aeg on juba võetud | Time already taken | Время уже занято |
| Mida teha 2 | Sel ajal on sul teine visiit. Lepi kliendiga kokku uus aeg. | You have another visit at that time. Agree a new time with the client. | В это время у вас другой визит. Договоритесь с клиентом о новом времени. |

**Testid (`functions/test/pyhade-kiri.test.js`, uus fail, 12 testi).** Uus fail ei kattu PR #5 ega commit'i `0d0d30b` testidega, mis lisavad ridu faili `haldus-core.test.js` lõppu.
- „a date the schedule save mailed is not mailed again by the 07:00 run“: `skipNoticesAfter` järel annab `unsentSkips` sama kodu sama kuupäeva kohta tühja tulemuse. See on vea 1 regressioonitest.
- „another home's date is still mailed after one home's notice“.
- „a date without a home is mailed but never remembered“.
- „a bare date written before this change covers no home and is dropped“ (otsus 3).
- „the remembered list keeps today and later, once each“.
- „one run lists each home's date once“.
- „a taken time is never grouped as a holiday“: `skipsByReason`. See on vea 2 regressioonitest.
- Lähtekoodi testid, nagu olemasolev 07:00 test:
  - `syncSchedule` annab mõlemas kohas `orderId`, `reason: 'holiday'` ja `reason: 'taken'` ning teksti `'aeg on juba võetud'` seal pole;
  - „every holiday notice is mailed and remembered in one place“: `providerDigestEmail(` on koodis kaks korda, definitsioon ja `sendHolidayDigest`-i sees. `sendHolidayDigest` saadab kirja enne tehingut, jätab `sent === false` korral meelde jätmata, kontrollib dokumendi olemasolu ja kirjutab `tx.update`-iga, `set` ja `merge` seal puuduvad. Graafiku salvestus kutsub seda `try/catch`-is ja hommikune töö annab `onlyUnsent: true`. See on vea 1 lähtekoodi regressioonitest;
  - „sendEmail says whether the mail went“: `sendEmail` tagastab igal väljumisel `true` või `false`;
  - kokkuvõtte tsükli keha on `try/catch`-is ja logib koduhoidja id (viga 3);
  - kiri kasutab `core.langOf(provider)`-it, mõlemal rühmal on oma silt ja igal tekstil on `et`, `en` ja `ru`.

  Vana koodi (`4bcbf60`) peal on kõik 12 testi punased. Kaheksa mutatsiooni, mis eemaldavad värava `sent === false` või muudavad mõnda `sendEmail`-i tagastust, teevad testi punaseks.

**`/verify` emulaatoris** (lõplik kood `4bcbf60` peal, demoprojekt). Rakend kutsub päris `haldusApi`-t ja `generateScheduledVisits`-i. Ilma Resendi võtmeta jäävad kirjad kogusse `mail`. Resendi jooksus asendab rakend Resendi mooduli mälus ja keelab võrgu väljapoole emulaatorit.
1. Ühel koduhoidjal on kaks kodu neljapäeval. Kodu A salvestus saadab ühe kirja A kohta. Kodu B lisamine ei saada kirja. 07:00 jooks saadab ühe kirja ainult B kohta. Teine 07:00 jooks ei saada midagi.
2. Kodu A uus salvestus saadab A kuupäevad uuesti, nagu ette nähtud.
3. Eesti, inglise ja vene keelt kasutav koduhoidja saab kirja oma keeles (keel on koduhoidja dokumendis). Mõlemad rühmad on olemas ja 10.12 ei ole kunagi riigipüha all.
4. Vana nimekiri `holidayNoticesSent: ['2026-11-26', '2026-12-24']`: esimene jooks saadab 24.12 mõlema kodu kohta ühes kirjas uuesti ja paljad kuupäevad kaovad nimekirjast (otsus 3). Teine jooks ei saada midagi.
5. Ühe koduhoidja kirja salvestamine kogusse `mail` ebaõnnestub. Jooks lõpeb vigadeta, teine koduhoidja saab kokkuvõtte ja hommikuse teate ning esimene saab kirja järgmisel hommikul.
6. Sama viga graafiku salvestamisel: salvestus vastab 200, kuupäev jääb meelde jätmata ja järgmine 07:00 jooks saadab selle üks kord.
7. Resend lükkab ühe koduhoidja kirja tagasi (429) ja teise saatmine katkeb. Kumbki ei jää meelde, logis on koduhoidja id ning järgmine hommik saadab kumbagi kirja üks kord. Graafiku salvestusel tagasi lükatud kiri tuleb järgmisel hommikul üks kord.
8. Koduhoidja kustutab konto jooksu ajal: kirja ei tule ja dokument tagasi ei teki.
9. Stsenaarium, mis näitas viga enne parandust: kaks salvestust saadavad kumbki ühe kirja, 07:00 jooks saadab ainult vene keelt kasutava koduhoidja kirja ja see on vene keeles. Teine jooks ei saada midagi.

**Piirid, mis jäävad.**
- Kokkuvõte kasutab kuupäevi, mille kodu sünkroonimine andis sama jooksu alguses, PR #5-ga kuni mõne minuti eest. Kui koduhoidja salvestab graafiku vahepeal, võib kiri nimetada kuupäeva, mida uues graafikus enam pole. Kui salvestus ja hommikune töö saadavad sama uue kuupäeva samal sekundil, tuleb see kaks korda, sest võti kirjutatakse pärast saatmist.
- Kui Resend võttis kirja vastu, kuid vastus jäi teel kinni, tagastab `sendEmail` `false` ja järgmine hommik saadab kirja teist korda. Kaks kirja on parem kui mitte ühtegi.
- Kiri ei lähe koduhoidjale, kellel pole kehtivat e-posti aadressi. Iga hommik logib siis `mail did not go`, kuni aadress on olemas, ja seejärel tuleb kiri üks kord.
- Kui Resend lükkab aadressi püsivalt tagasi, proovib iga hommik uuesti. Kogusse `mail` tuleb siis iga kord koopia klientide nimede, kuupäevade ja väljaga `error` ning logisse kaks veateadet, kuni aadress on parandatud või kuupäevad on möödas. Kirja ei saa keegi. See on ebatõenäoline, sest `providerReplyTo` kontrollib aadressi enne saatmist.
- Hommikune töö vaatab kuupäevi alates järgmisest päevast (`syncSchedule`, `todayTallinnStr(1)`). Kui kiri ei läinud, ei saada järgmine hommik selle hommiku enda kuupäeva. Näiteks jätab õhtune salvestus homse aja vahele ja kiri ei lähe: homne hommikune töö seda kuupäeva enam ei vaata. Nii oli ka enne seda muudatust.
- Tagasivõtmisel ei tunne vana hommikune töö võtit `date|orderId` ära. See saadab iga sellise kuupäeva veel ühe korra ja lõikab nimekirja 50 peale. Andmed jäävad loetavaks.

**PR #5 kattuvus.** PR #5 ja `0d0d30b` jõudsid töö ajal `main`-i (`9519238`), hiljem ka paketi makse muudatused (`4bcbf60`). Haru on nüüd `4bcbf60` peal ja mõlemad rebase'id läksid konfliktideta.
- PR #5 käivitab hommikuse teate jooksu alguses ja ootab seda pärast kokkuvõtte tsüklit (`await morning`). See muudatus puudutab ainult kokkuvõtte tsükli keha. Kui tsükkel viskaks vea, lõpeks jooks enne, kui hommikune teade on valmis.
- `Object.entries(digest)` ja `await morning`, millele PR #5 test toetub, jäävad samaks. Uutes hommikuse töö ridades pole sõna „access“, sest `haldus-core.test.js` keelab selle.
- `npm test` jookseb koos `0d0d30b` sõnatestiga, mis loeb kõiki `haldus.js` stringe, ja emulaatori jooks kasutab PR #5 koodi.

**Failid.** `functions/haldus.js`, ainult järgmised kohad:
- `providerWrap`-i allkiri;
- `providerDigestEmail` ja uus `sendHolidayDigest`;
- `syncSchedule`-i kaks `skipped.push` rida ja JSDoc;
- graafiku salvestuse kirja plokk;
- hommikuse töö kokkuvõtte rida ja tsükkel.

Lisaks `functions/lib/haldus-core.js` (uus plokk ja eksport), `functions/index.js` (`sendEmail` tagastab `true` või `false`), `functions/test/pyhade-kiri.test.js` ja see plaan. `firestore.rules` ja indeksid jäävad puutumata.

**Paigaldus on Marko otsus.**
- `generateScheduledVisits` (hommikune töö) ja `haldusApi` (graafiku salvestus) peavad minema välja koos. Muidu kirjutab üks vanas ja teine uues vormis: vana hommikune töö saadaks salvestuse uue võtmega kuupäevad uuesti ja kirjutaks nimekirja üle.
- Paigaldus käib ainult `main`-ist pärast selle PR-i liitmist. PR #5 ja `0d0d30b` on haru all juba olemas, nii et nende muudatused lähevad välja koos sellega. Kui need pole veel väljas, tuleb nende kontroll teha samal ajal.
- `main`-is on ka paketi makse muudatused (`2a8b610`, `39d3a73`, `4bcbf60`). Need muudavad `haldus.js`-i, `haldus.html`-i ja makse käsitlejaid, mida `processStripeWebhookEvent` kutsub, ning lähevad `haldusApi`-ga kaasa. Kui need pole veel väljas, peaksid hosting ja `processStripeWebhookEvent` minema samal ajal.
- `sendEmail`-i muudatus jõuab ainult välja minevate funktsioonideni. Teised kutsujad vastust ei loe, nii et vanad ja uued funktsioonid töötavad kõrvuti.
- Ära paigalda Tallinna aja järgi 06:45–07:15, et hommikune töö ei jookseks ühe vana ja ühe uue funktsiooniga.
- Käsk pärast `npm run check`-i: `firebase deploy --only functions:generateScheduledVisits,functions:haldusApi`, vajadusel ka `functions:processStripeWebhookEvent` ja hostingu jaoks `npm run deploy`.
- Pärast paigaldust näitavad `firebase functions:log --only haldusApi` ja `--only generateScheduledVisits` külmkäivitust ilma vigadeta. Pärast järgmist 07:00 jooksu on `generateScheduledVisits`-i logis read `holiday digest <providerId> <n>`: kes sai parandatud kirja ja mitme ajaga. Vead on ridadel `holiday digest failed for` ja `mail did not go`.

**Plaanidokument (`PLATVORMIPLAAN_2026.md`).** EI OLE VAJA: kiri oli juba olemas, muutub tema sisu ja kordumine.

## Otsused

Marko, 3.12.2026:
1. Kirja tekst on nagu tabelis „Kiri“ all. Teema ei nimeta põhjust ega teenust.
2. Real püha nime pole. Põhjuse ütleb rühma silt „Riigipüha“, sest pühade nimed on koodis ainult eesti keeles.
3. Paljas kuupäev ei kata ühtegi kodu. Esimene hommikune töö pärast paigaldust saadab igale koduhoidjale, kellel on 45 päeva jooksul vahele jäänud aegu, ühe parandatud kirja. Edaspidi tuleb iga kodu kuupäev üks kord.

## Väljaspool skoopi
- Plaani §0.6 loetleb viis teavitust, pühade kirja nende hulgas ei ole. Kiri oli koodis olemas enne seda muudatust. Pikemas plaanis võiks töölaud vahele jäänud ajad ise näidata (500 koduhoidja plaani P1 punkt 2) ja kiri võiks siis kaduda. See otsus on Marko oma.
- Graafiku salvestus saadab iga salvestuse järel kirja kõigi selle salvestuse vahele jäänud kuupäevadega, ka nende kohta, millest koduhoidja on juba kirja saanud. See on nii ka praegu. Kas korduv salvestus peaks kirja vahele jätma, on Marko otsus.
- Uue kodu vahele jäänud kuupäevad tulevad alles järgmise hommiku kokkuvõttes, sest `createHome` kirja ei saada.
- Nupp „Ava töölaud“ avab töölaua vaate Täna. Töölaual on juba otselink kalendrisse (`/haldus?tab=calendar`), kuhu koduhoidja aja käsitsi lisab. Kas kiri peaks avama kalendri, on Marko otsus.
- Suletud kontoga koduhoidja (`status: 'disabled'`) saab ka praegu 07:00 kokkuvõtte ja hommikuse teate. Esimene jooks pärast paigaldust saadab ka talle parandatud kirja. Kas suletud konto peaks kirja vahele jätma, on Marko otsus.
- Web-push'i päringul pole ajapiirangut (`push.js`, PR #5 märkus).

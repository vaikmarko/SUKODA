# Hommikune graafikutöö loeb iga kodu kohta sama palju, olgu kodu uus või kaks aastat vana

**Seis:** ehitatud ja emulaatoris kontrollitud 3.12.2026, ootab Marko paigaldust.

## TL;DR
🎯 Kell 07:00 jooksev graafikutöö loeb iga kodu kohta ainult neid visiite, mis saavad veel uue visiidi loomist mõjutada, ja hommikune teade ei oota enam kodude tsükli lõppu.
Selle pärast ei pea koduhoidja enam lootma, et teiste kodude pikk ajalugu mahub minuti sisse: hommikune teade tuleb kell 07:00 ka siis, kui tsükkel venib.
Mis puudub või on katki: `syncSchedule` loeb igal hommikul kodu kõik broneeringud algusest peale, nii et lugemine kasvab iga nädalaga. Funktsioonil on vaikimisi 60 s aega ning hommikune teade ja pühade kokkuvõte tulevad alles tsükli järel, nii et ajalõpu korral jäävad need kõigil koduhoidjatel saamata. Täna kestab töö 2–4 s, see on varutöö, mitte rike.
Mida teen: loen kodu visiite alates 45 päevast enne homset, sest varem alanud visiit ei saa ühtki uut kuupäeva kinni hoida. Annan tööle 540 s aega ning käivitan hommikuse teate tsükliga samal ajal, nii et kumbki ei pea teist ootama. Iga kodu loen vahetult enne sünkimist uuesti, et pika tsükli ajal muudetud graafik kehtiks.
Visuaalne mõju: UI ei muutu. Koduhoidja saab hommikuse teate mõni sekund varem, sisu ja saajad on samad.
Mida testida: 1) `npm test`: lugemisakna testid ja test, et päring on piiratud. 2) Emulaatoris kaks aastat vana kodu: töö loob samad visiidid kui vana kood, topelt visiiti ei teki ja broneeringuid loetakse umbes kümme saja asemel.

## Tehniline plaan

**Milleks tsükkel broneeringuid loeb.** `generateScheduledVisits` (`haldus.js:6445`) kutsub iga makstud ja aktiivse graafikuga kodu kohta `syncSchedule`-i (`haldus.js:1480`). See loob kuupäevad `from` = homme kuni `to` = täna + 45 (`SCHEDULE_HORIZON_DAYS`, 45 päeva alates 3.09.2026) ja jätab vahele kuupäevad, mis on hulgas `have`. Hulk saab kuupäeva kahel viisil:
1. broneeringu `scheduleOccurrence`, ka käsitsi tühistatud visiidil, kuid mitte siis, kui graafiku muutus selle asendas (`scheduleSuperseded`);
2. elava visiidi (`scheduled`, `confirmed`) Tallinna kuupäev `scheduledAt`-i järgi.

Hulka kasutatakse ainult vahemikus `from`…`to`. Muud ülesannet päringul pole: kattuvusi kontrollib `findConflicts` eraldi ja kuupäevaga piiratult, pühade kokkuvõte kasutab tsükli tulemust ja hommikune teade loeb ise tänased visiidid.

**Milline aken piisab.**
- Teine reegel vajab ainult visiite alates `from`-päeva algusest.
- Esimene reegel vajab visiiti, mille `scheduleOccurrence` on aknas. Mitte-null `scheduleOccurrence`-i on kogu ajaloo jooksul kirjutanud ainult `syncSchedule` → `createVisit` (`haldus.js:1523`). Visiit võib olla nihutatud:
  - hilisemaks, ka üle `to` → päringul ei ole ülemist piiri;
  - varasemaks → graafik loob kuupäeva D visiidi kõige varem päeval D − 45 ja visiiti saab nihutada ainult tulevikku:
    - `rescheduleVisit` (`haldus.js:1536`), mille kaudu käivad ka soovid, „ei saanud sisse“ ja koduhoidja eemalolek;
    - `clientReschedule` (`index.js:3323`), vähemalt `MIN_BOOKING_LEAD_HOURS` ette;
    - admin-lehe ajamuutmine (`admin.html:1762` → `index.js:1628`), mis valib Cal.com-i vabade aegade seast ja seob visiidi Cal.com-iga;
    - Cal.com-i webhook (`index.js:920–940`), mis kirjutab Cal.com-i uue aja ainult Cal.com-iga seotud visiidile. Cal.com pakub ainult tulevasi aegu.

    Seega algab kuupäeva D visiit kõige varem päeval D − 45 ≥ `from` − 45.
- Päring on `orderId == kodu` ja `scheduledAt >= from − 45 päeva (Tallinna kesköö)`, ülemise piirita. Kahe aasta vanuse iganädalase kodu kohta tuleb umbes 11 dokumenti umbes 110 asemel ja see arv ei kasva kodu vanusega.
- Indeks `bookings (orderId ASC, scheduledAt ASC)` on nii `firestore.indexes.json`-is kui ka tootmises olekus READY (kontrollitud 3.12 ainult lugedes). Sama kuju kasutavad `findHomeConflicts` ja `upcomingBookingsForOrder`. Uut indeksit ega selle paigaldust pole vaja. Emulaator indekseid ei kontrolli, nii et see tootmise kontroll on ainus tõend.
- Kood näitab, mida saab kirjutada, mitte seda, mis on salvestatud (näiteks konsoolis tehtud parandused). Seda see sessioon tootmises ei kontrolli: see on paigalduse eel üks lugemine, vt „Paigaldus“.

**Puhas loogika (`functions/lib/haldus-core.js`).** `scheduleReadFrom(fromDateStr, horizonDays)` annab `YYYY-MM-DD`, mis on `horizonDays` päeva enne `from`-i; vigase sisendi korral `null`. Kommentaar ütleb, miks piir hoiab ja et `horizonDays` peab olema pikim horisont, millega olemasolevad visiidid loodi. `syncSchedule` annab sisse `todayTallinnStr(1)` ja konstandi 45, nii et `null` ei saa tekkida; kui keegi konstandi rikub, kukub sünkroon valjult läbi, mitte ei loe vaikselt kogu ajalugu.

**`syncSchedule`.** Muutub ainult päring: juurde tuleb `.where('scheduledAt', '>=', …)` piiriga, mis on `scheduleReadFrom(from, SCHEDULE_HORIZON_DAYS)` Tallinna kesköö (`tallinnLocalDateTimeToISOString(…, '00:00')`). `have` loogika jääb samaks. Sama piir kehtib ka teistele kutsujatele (graafiku salvestus, eemaloleku eemaldamine, uus kodu, elaniku ja lunastamise voog), sest aken on neil sama.

**`generateScheduledVisits`.**
- `runWith({ secrets: SECRETS, timeoutSeconds: 540 })`, see on 1. põlvkonna maksimum. Tasu tuleb ainult kasutatud aja eest.
- Järjekord: `providerCache`, siis käivitub `sendMorningPushes(providerCache)` ilma ootamata (`.catch` logib vea), siis tellimuste päring, tsükkel ja kokkuvõte ning lõpuks `await` teatele.
  - Teade loeb ainult tänased elavad visiidid ja tsükkel loob visiite alates homsest, nii et teate sisu ja saajad ei muutu.
  - Aeglane tsükkel ei lükka teadet edasi ja kinni jäänud teate saatmine ei lükka edasi tsüklit (web-push'il pole päringule ajapiirangut, `push.js:392–404`).
  - Pikem ajapiir tähendab, et pikk tsükkel jõuab koduni mitu minutit pärast seda, kui kodud loeti. Kui koduhoidja selle aja sees graafiku muudab või välja lülitab, lõi tsükkel vana graafiku järgi asendatud visiidid uuesti ja saatis elanikule nende kohta kirja (emulaatoris järele proovitud; vana koodiga juhtub sama minuti jooksul). Seepärast loeb tsükkel iga kodu vahetult enne sünkimist uuesti: üks lugemine kodu kohta. Makseta ja peatatud kodud jäävad vahele juba nimekirja järgi.
  - Ühine `providerCache`: kui teade ja tsükkel laadivad sama koduhoidja korraga, kehtib hilisem objekt. Mõlemad sisaldavad samu andmeid ja kirjutavad eri välju (`morningPushFor`, `holidayNoticesSent`), nii et see ei muuda midagi.
- Pühade kokkuvõte jääb tsükli järele, sest see vajab tsükli tulemust. Ajalõpu korral see ei kao: `holidayNoticesSent` kirjutatakse alles pärast saatmist, nii et järgmine hommik saadab sama kuupäeva uuesti, kuni see on aknas. Tsükli ajapiirangut (lõpetada näiteks 7 minuti järel) kaalusin ja jätsin ära: see kaitseks ainult kirja, mis parandab end ise, ning tooks juurde koodiharu, mida ei saa kontrollida.

**Testid (`functions/test/haldus-core.test.js`).**
- „scheduleReadFrom goes back one horizon…“: 2026-12-04 → 2026-10-20, aastavahetus, liigaasta; `'2026-02-30'`, puuduv ja negatiivne horisont → `null`.
- „a generated visit moved as early as allowed stays in the read window of every later sync“: kuupäev D, loomine päeval D − 45, nihe samale päevale; iga päeva T jaoks, mille aknas D on, peab nihutatud päev olema ≥ `scheduleReadFrom`. Kui piir on päevagi hilisem, kukub test läbi (kontrollitud mutatsiooniga).
- Lähtekoodi test nagu olemasolev 07:00 test, kirjutatakse enne koodi ja näidatakse punasena:
  - lõik `async function syncSchedule` … `async function rescheduleVisit`: piir on `tallinnLocalDateTimeToISOString(core.scheduleReadFrom(from, SCHEDULE_HORIZON_DAYS), '00:00')`, päringus on `'scheduledAt', '>='`, pole piiramata `where('orderId', '==', orderId).get()`-i ega ülemist piiri `<` või `<=`;
  - piiri eeldused: `rescheduleVisit` keeldub mineviku ajast ja `SCHEDULE_HORIZON_DAYS` on vähemalt 45;
  - lõik `const generateScheduledVisits = functions` … `const sendFlowerOrdersJob`: `timeoutSeconds: 540`, teade käivitub kujul `const morning = sendMorningPushes(providerCache).catch(…)` enne `db.collection('orders')`-i ja `await morning` on pärast kokkuvõtte tsüklit;
  - tsükkel loeb kodu uuesti (`await doc.ref.get()`) enne `syncSchedule`-it ega kasuta `doc.data()`-t. Enne parandust oli see test punane.
- Ülevaatus proovis 14 mutatsiooni (näiteks UTC kesköö, ülemine piir `<=`, teade ootab tsüklit, mineviku aja kontroll eemaldatud). Iga mutatsiooni korral kukub mõni test läbi.

**/verify (data, emulaator).**
- Firestore'i emulaator demoprojektiga `demo-sukoda` eraldi portidel, Java 17-ga (vaikimisi Java 8 ei käivita emulaatorit). Töö käivitab skript üks kord päris ekspordi kaudu (`generateScheduledVisits.run()`). Skript keeldub töötamast, kui `FIRESTORE_EMULATOR_HOST` puudub, projekt ei alga `demo-`-ga või `RESEND_API_KEY` on seatud; kirjad jäävad emulaatori `mail` kollektsiooni. `push.send` ja `push.deliver` asendab salvestaja, nii et välja ei lähe ühtki teadet.
- Andmed (kuupäevad eeldavad jooksu 3.12.2026, muidu skript keeldub): koduhoidja ja kaks aastat vana iganädalane kodu (neljapäeval kell 10:00, 104 tehtud visiiti), lisaks aknas:
  - 10.12 visiit on täpselt lugemispiiril, 20.10 kell 00:00 Tallinna aja järgi → 10.12 uut visiiti ei teki (UTC kesköö või `>` piir annaks topelt visiidi);
  - 17.12 visiit on nihutatud 4.02.2027-le → uut ei teki;
  - 31.12 visiit on käsitsi tühistatud → uut ei teki;
  - 7.01 visiidi asendas graafiku muutus → uus tekib;
  - 14.01 visiiti pole → uus tekib;
  - 24.12 on püha → koduhoidja saab kokkuvõtte;
  - täna on elav visiit → koduhoidja saab teate (`count` 1).
- Vana kood (`origin/main`) ja uus kood annavad tühjendatud ja uuesti täidetud emulaatoris samad loodud ja vahele jäetud kuupäevad ning samad kirjad. Broneeringute päring loeb vanaga 109 ja uuega 11 dokumenti.
- Kordus: uut visiiti, teist kokkuvõtet ega teist teadet ei teki.
- Sõltumatus: kui teate saatmine võtab 2 s, on visiidid ja kirjad enne seda tehtud; kui iga uue visiidi kirjutamine võtab 2 s, läheb teade välja enne esimest visiiti. Vana koodiga läheb teade mõlemal juhul viimasena.
- Graafik lülitatakse välja pärast seda, kui töö on kodud lugenud (nagu teeb `POST /api/haldus/schedule`): uue koodiga ei teki ühtki visiiti ega kirja. Vana kood lõi kaks asendatud visiiti uuesti ja saatis elanikule kirja.
- Teate päring kukub: üks vealogi, visiidid ja mõlemad kirjad on tehtud ja töö lõpeb vigadeta.

**Failid.** `functions/lib/haldus-core.js`, `functions/haldus.js` (ainult `syncSchedule`-i päring, `SCHEDULE_HORIZON_DAYS`-i kommentaar ja `generateScheduledVisits`), `functions/test/haldus-core.test.js` ja see plaan. `firestore.indexes.json` ja `firestore.rules` jäävad puutumata.

**Paigaldus on Marko otsus.** `syncSchedule` on neljas funktsioonis: `generateScheduledVisits`, `haldusApi`, `portalExtrasApi` ja `lunastaApi`.
- Soovitus: `firebase deploy --only functions:generateScheduledVisits`. Kolm teist saavad sama lugemise oma järgmise paigaldusega; käitumine on sama, nii et eraldi teadet pole vaja.
- Teine võimalus: kõik neli korraga.
- `firebase deploy --only …` ei käivita `npm run check`-i, nii et see käib enne. Pärast paigaldust vaata järgmise hommiku 07:00 järel `firebase functions:log --only generateScheduledVisits`.
- Enne paigaldust soovi korral üks lugemine tootmises (kliendiandmed, seega ainult Marko loal): broneeringud, mille `scheduleOccurrence` on homme või hiljem. Igaühe `scheduledAt` peab olema Timestamp ja selle Tallinna kuupäev vähemalt `scheduleOccurrence` − 45 päeva. Kui mõni ei vasta, jääb see visiit uuest päringust välja ja töö loob selle kuupäeva uuesti.

**Plaanidokument.** EI OLE VAJA: toote käitumine ei muutu.

## Väljaspool skoopi
- Tsükkel käib kodud läbi ükshaaval. Kui kodusid on umbes sada korda rohkem kui täna, ei aita pikem aeg, vaid tsükkel tuleb jagada osadeks või panna kodud paralleelselt käima.
- Pühade kokkuvõtte tsüklis pole koduhoidja kaupa `try/catch`-i (`functions.mdc` § Logging). Kirja saatmise vea püüab `sendEmail` ise kinni, aga kui Firestore'i kirjutamine ühe koduhoidja juures ebaõnnestub, jääb ülejäänute kokkuvõte saatmata. Siis lõpeb töö ka enne, kui hommikuse teate saatmist on lõpuni oodatud; enne seda muudatust ei läinud teade sel juhul üldse välja.
- Web-push'i päringul pole ajapiirangut (`push.js:392–404`).
- Admini ajamuutmine (`index.js:1628`) ei kontrolli serveris, et uus aeg oleks tulevikus. Aeg tuleb Cal.com-i vabade aegade seast ja Cal.com peab broneeringu enne kirjutamist vastu võtma, nii et praegu see probleemi ei tekita.
- Koduhoidja andmed (näiteks eemalolek) loeb töö ühe korra. Kui koduhoidja märgib pika tsükli ajal eemaloleku, mis ulatub 45 päeva kaugusele, võib tsükkel luua sinna visiidi.
- Cronide jälgimine ja alarm (§3.7) puuduvad endiselt.
- Ülevaatusel leitud, selle muudatusega seosetu:
  - pühade kokkuvõte ütleb „langevad riigipühale“ ka siis, kui kuupäev jäi vahele, sest aeg oli juba võetud, ja kiri on ainult eesti keeles;
  - graafiku salvestus saadab koduhoidjale pühade kirja, kuid ei märgi kuupäevi `holidayNoticesSent`-i, nii et järgmise hommiku kokkuvõte kordab samu kuupäevi.

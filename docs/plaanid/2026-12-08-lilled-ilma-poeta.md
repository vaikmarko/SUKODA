# Lilled toob koduhoidja, lillepoode süsteemis ei ole

## TL;DR
🎯 Lilledel on üks viis: elanik küsib lilli koos visiidiga ja koduhoidja toob need. Poode, püsitellimust ja seadistust ei ole.
Selle pärast ei pea koduhoidja enam iga kodu kohta poodi, päevi ja kimpu seadistama ning SUKODA ei pea igas linnas ja riigis lillepoodide nimekirja pidama.
Mis puudub või on katki: püsililled käivad läbi lillepoe konto ja SUKODA käsitsi peetava poodide nimekirja. Uues linnas on nimekiri tühi ja vorm on tupik; poe konto ümber on kogunenud reegleid, mida kasutab null kodu.
Mida teen: võtan ära püsilillede seadistuse kodu kaardil, hommikuse tellimuse poele ja kõik kirjad, mis sellega käivad. Seejärel võtan ära lillepoe kui tegija liigi. Alles jääb see, mis juba töötab: elaniku lillesoov koos summaga, koduhoidja meeldetuletus „Osta kimp“ ja rida „Võta kaasa: lilled“.
Visuaalne mõju: kodu kaardilt kaob rida „Lilled“ ja selle vorm, uue kliendi vormilt valik „Lilled“, registreerumiselt tegija liik „Lilled“, elaniku tegijate nimekirjast lillepoe rida. Uusi ekraane ei tule.
Mida testida: 1) kodu kaardil ei ole rida „Lilled“; 2) elanik küsib äpis lilli, soov tuleb koduhoidjale ja kaks päeva enne tuleb talle meeldetuletus; 3) päeva kaardil on „Võta kaasa: lilled · summa · eelistus“.
Otsused: tehtud 8.12.2026, vt „Otsused“.

## Lõigud

| Lõik | Mis muutub | Mida eelmiselt vajab | Mis läheb üles |
|---|---|---|---|
| **1. Püsililled ja poe tellimus kaovad, server ei loe enam poe sidet** (ehitatud 8.12.2026) | kodu kaardi „Lilled“, uue kliendi valik „Lilled“, hommikune tellimus poele, neli kirja, püsilillede reeglid; lillesoov läheb alati koduhoidjale | — | `haldusApi`, `portalExtrasApi`, `lunastaApi`, `adminProvidersApi`, `sendFlowerOrders`, siis hosting |
| **2. Lillepoodi ei saa enam tegijaks lisada** (ehitatud 8.12.2026) | liik „Lilled“ registreerumisel ja profiilis, „Lillepood“ halduses, lillepoe kutsumine ja sidumine, florist tingimustes | lõik 1 (server poe sidet enam ei loe, nii et uksi saab sulgeda ühekaupa) | `haldusApi`, `portalExtrasApi`, `lunastaApi`, `adminProvidersApi`, siis hosting |

Kumbki lõik on eraldi commit ja eraldi deploy, funktsioonid enne lehti. Lõigu 1 järel töötab kõik ka siis, kui lõiku 2 ei tehta, ühe erandiga: tegija, kelle ainus teenus on lilled, saab lõikude vahel ikka veel ise kodu lisada, aga server seob selle väljaga `floristId` ja ta ei näe seda kodu oma töölaual. Selle ukse sulgeb lõik 2. Vana leht uue serveri vastu ei lähe katki: poodide nimekiri on tühi ja lillede vorm näitab viga.

## Tehniline plaan

### Mis jääb puutumata (see ongi uus lahendus)
- Elaniku lillesoov: eraldi või lülitina koristuse juures, summa 5–500 € (`core.flowerPrice`, `telliAddons`, `minu.html`, `assets/js/minu/telli.js`). Kaardilt lilli ei võeta (`chargeBeforeDispatch`, `orderQuote`).
- Soovist tekib visiidi juurde lillerida (`serviceId: 'flowers'`, `placeRequest`), mis läheb kuu kokkuvõttesse koduhoidja hinnaga (`invoiceSummary`) ja saab koos koristusega „Tehtud“.
- Koduhoidja meeldetuletus „Osta kimp“ kaks päeva enne (`cleanerFlowersReminderEmail`, `flowerReminderDue`, e-kiri ja push) ning päeva kaardi rida „Võta kaasa: lilled · summa · eelistus“ (`bringLine`).
- Elaniku lilleeelistus (`homeProfile.flowerPreference`) ja koduhoidja hind lilledele tema lisade nimekirjas (`cleanerOffersExtra`, `cleanerExtraPrice`).

### Lõik 1: püsililled ja poe tellimus kaovad, server ei loe enam poe sidet

**Ekraan ja käsitleja**
- `haldus.html`, kodu kaart: rida `#detail-row-flowers` ja vaade `detail.view === 'flowers'` koos `flowersForm`, `saveFlowers`, `flowersLabel`, `florists` olekuga. Käsitleja `POST /api/haldus/customers/flowers` kustutatakse.
- `haldus.html`, uus klient: `offerServices` ei paku „Lilled“ ja loomise järel ei tehta lillede päringut.
- `haldus.html`, visiidi read: `bringLine` ja `visitRowMeta` loevad ainult lillerida ja eelistust, mitte `flowersOrdered` ega `customer.flowers.auto`.
- `GET /api/haldus/me`: vastusest kaovad `florists`, `provider.defaultFloristId` ja `customer.flowers`; poodide päringut ei tehta.
- `loadProviderOrders` ja `accessOrder` jätavad kategooria `flowers` vahele: tegija, kes on koduga seotud ainult väljaga `floristId`, ei näe seda kodu ega pääse selle kaardile. `ownClients`, `accessClient` ja `flowerSupplierOnly` kustutatakse, sest see üks reegel katab need.
- `GET /api/me/extras`: vastusest kaovad `flowers` ja `florist`. Tegijate nimekirjas (`partners`) lillede rida ei ole. Kategooriate loendis (`categories`) jääb „Lilled“ alles, sest `minu.html` loeb sealt silti ja tellitavust; nimeks on koduhoidja. `canDisconnect` ei tea enam püsililledest.
- `POST /api/me/providers/connect` ja `/disconnect`: püsilillede keeldumine asendub sellega, et kategooria `flowers` on kehtetu (400 „Invalid category“ nagu `warranty`).
- `assets/js/minu/minu.js`, `minu.html`: `extras.florist` varurida tegijate nimekirjas kaob.

**Marsruut**
- `resolveServiceRoutes` ei loe lillede jaoks `floristId`-d: lillesoov läheb koduhoidjale, kui ta lilli pakub, muidu teed ei ole. Nii ei saa ükski vana side soovi poele saata.

**Hommikune töö** (`sendFlowerOrders`, iga päev 9.00)
- Jääb ainult samm 4 (koduhoidja meeldetuletus). Kaovad sammud 1, 2, 3 ja 5, tühistatud visiitide päring ning mallid `floristOrderEmail`, `partnerFlowersPickupEmail`, `flowersOrderedEmail`, `floristCancelEmail`, abid `flowerSettings`, `flowerReadyBy`, `flowerLabel`, `floristIdFor`, konstandid `FLOWER_LEAD_DAYS`, `FLOWER_PICKUP`.
- Visiitide ajaaken tuleb `core.FLOWER_REMINDER_DAYS + 1` järgi (praegu `FLOWER_LEAD_DAYS` järgi, mis kustutatakse).
- Eksporditud nimi `sendFlowerOrders` jääb samaks, et deploy ei kustutaks ega looks ajastatud tööd. Kommentaar ütleb, et töö ainult tuletab meelde.
- Kes mis kirja enam ei saa: pood ei saa tellimust ega tühistust; koduhoidja ei saa kirja „kimp on poes valmis“; elanik ei saa koopiat „lilled on tellitud poest X“. Koduhoidja meeldetuletus jääb muutmata.

**Reeglid** (`functions/lib/haldus-core.js`, `functions/haldus.js`)
- Kustutatakse `standingFlowers`, `flowerSupplierOnly`, `homeFlowers` ja `providerLeavePatch`-i rida `flowers.auto`.
- Kirjutused `'flowers.auto': false` (koostöö lõpetamine, esimese soovi tagasilükkamine, halduse `assign-provider`) kaovad; `serializeBooking.flowersOrdered` kaob.

**Firestore väljad**
- Enam ei kirjutata ega loeta: `orders.flowers.*`, `providers.defaultFloristId`, `bookings.flowerOrderSentAt`, `flowerOrderTo`, `flowerOrderCancelledAt`.
- `orders.floristId`, `floristName`, `connectedProviders.flowers`: server neid enam ei loe (peale halduse loenduri ja kirjutajate, mille sulgeb lõik 2).
- Vanades dokumentides jäävad kõik need väljad alles; andmeid ei kustutata ega muudeta.
- Muutmata: `bookings.flowerReminderSentAt`, `homeProfile.flowerPreference`, soovi `flowerPrice` ja `price`, `terms.flowers`.

**Sõnastiku võtmed, mis kaovad** (`haldus.html` COPY ja `assets/js/haldus-ru.js`): `flowersTitle`, `flowersAuto`, `florist`, `pickOne`, `flowersOrderWhen`, `daysBefore1`, `daysBefore`, `bouquetLabel`, `bouquetPh`, `floristNote`, `floristNotePh`, `flowersNo`, `flowersYes`, `floristWord`, `flowersOn`, `flowersOff`, ning `flowersWord` ja `svcFlowers`, kui neid pärast eemaldamist keegi ei kasuta. Uusi tekste ei lisandu.

**Testid** (`functions/test/`)
- Uus test `haldus-core.test.js`: „lilled on soov, mille koduhoidja toob: poodi ei tellita, ei seota ega näidata“. Tõestab: töö saadab ainult koduhoidja meeldetuletuse (lähtekoodis ei ole poe malle ega samme 1, 2, 3, 5 ja ajaaken tuleb `FLOWER_REMINDER_DAYS`-ist); `/api/haldus/me` ei küsi poode; käsitlejat `customers/flowers` ei ole; `loadProviderOrders` ja `accessOrder` jätavad `flowers` vahele; `connect` keeldub kategooriast `flowers`.
- Marsruudi test (`haldus-core.test.js` „cleaner extras … flower fallback routing“): kodu, millel on `floristId`, annab lillesoovi koduhoidjale; kui ta lilli ei paku, teed ei ole.
- Uus test `haldus-konto.test.js`: `bringLine` annab rea lillereaga visiidile ja tühja vastuse kodule, millel on vana `flowers.auto`, aga lillerida ei ole.
- Kustutatakse või kirjutatakse ümber: `haldus-core.test.js` testid `homeFlowers`, poe lüliti käsitleja (graafikukirja väited samas testis jäävad alles), `standingFlowers` (sh `flowers.auto` read), `flowerSupplierOnly`; `haldus-konto.test.js` testid, mis loevad `flowersForm`, `saveFlowers`, `flowersLabel`, `florists`, `flowersOrdered` (sh „a visit on the calendar day and the client card is a row in the one look“; kaardi vaadete loend kaotab `'flowers'`).
- `/verify`: emulaatoris päris töö (lillesooviga visiit kahe päeva pärast → üks meeldetuletus koduhoidjale, kordus ei saada midagi; vanade püsilillede väljade ja `floristId`-ga kodu → poele ei lähe ühtegi kirja, lillesoov tuleb koduhoidjale, pood seda kodu oma töölaual ei näe) ja brauseris kodu kaart 390 px juures eesti, inglise ja vene keeles.

**Failid, mida tohib puutuda**: `haldus.html`, `assets/js/haldus-ru.js`, `minu.html`, `assets/js/minu/minu.js`, `functions/haldus.js`, `functions/lib/haldus-core.js`, `functions/test/*.test.js`, see plaan, `PLATVORMIPLAAN_2026.md`.

**Plaanidokument**: `PLATVORMIPLAAN_2026.md` rida 58 („lilled 09:00“) ütleb pärast lõiku 1, et töö tuletab koduhoidjale kimbu ostmist meelde.

### Lõik 2: lillepoodi ei saa enam tegijaks lisada

**Ekraan ja käsitleja**
- `haldus.html`: registreerumise ja profiili valikust kaob „Lilled“ (`signupServices`, `editableServices`, `?role=flowers`, võtmed `svcSignFlowers`, `roleFlowers`).
- `functions/haldus.js`, iga koht, mis võib `floristId` kirjutada, keeldub enne mis tahes varuvalikut „koristus“:
  - `signup`, `profile`, halduse `providers` ja `providers/update`: teenus `flowers` jäetakse kõrvale nagu iga tundmatu väärtus;
  - `invite-partner` ja `assign-provider`: roll `flowers` annab 400;
  - `claimPartnerInvites`: vana kutse rolliga `flowers` märgitakse lunastatuks ilma kodu sidumata;
  - `createHome`, `/api/lunasta/redeem`, `validateCard`: tegija, kelle ainus teenus on `flowers`, ei saa kodu lisada ega kutset lunastada (vastus nagu kehtetu kutse puhul), et temast ei saaks vaikimisi kodu koristajat.
- `admin.html`: teenuse valik „Lilled“, märk `flowers` ja `partnerCategories` rida „Lillepood“ kaovad määramise valikutest. Kodu tingimuste vorm saab oma kategooriate loendi, kus lilled on alles, et salvestamine ei kustutaks `terms.flowers`-i. `GET /api/admin/providers` ei loe enam `floristId` järgi kodusid. `lint:ui` loendid võivad ainult langeda.
- `minu.html`: `partnerDot` kaotab lillede värvi.

**Reeglid** (`functions/lib/haldus-core.js`)
- Ehitamisel muudetud: `SERVICE_CATEGORIES.flowers` jääb nii, nagu on, koos `orderField`-i ja `nameField`-iga. Neid on vaja, et `providerLeavePatch` tühjendaks kustutatud konto korral kodult vanad väljad `floristId` ja `floristName`, ning kodu tingimustes kannavad vanad soovid kategooriat `flowers`. Väljade äravõtmine oleks muutnud kümmet üldist tsüklit ilma nähtava kasuta.
- Uksed sulgeb üks abi: `canHoldCategory(cat)` (iga kategooria peale lillede, `HELD_CATEGORIES` põhjal). Registreerumine, profiil ja haldus jätavad lilled teenustest välja, `primaryTrade` ja `publicProviderCard` loevad ainult neid kategooriaid, kutse ja määramine rolliga `flowers` annavad 400 ning vana kutse rolliga `flowers` ei seo kodu. Vanade lillepoe kontode kaitset ei ole: Marko 8.12.2026, selliseid kontosid ei ole.

**Tekstid**: `tingimused.html` (eesti ja inglise): punkt 6 ja punkti 2 loetelu otsuse 2 järgi; ümber nummerdamisel parandatakse ka viited „punktis 7“ / „section 7“.

Lõik 1 jättis ühe otselugemise: `deleteDeskAccount` otsib kodud ka väljaga `floristId`, et kustutatud poe nimi kaoks kodult. Kui `SERVICE_CATEGORIES.flowers` kaotab `orderField`-i, peab `providerLeavePatch` need väljad ikka tühjendama.

**Firestore**: `orders.floristId`, `floristName`, `connectedProviders.flowers` ja lillepoodide `providers` dokumendid jäävad alles; neid ei loeta. Midagi ei kustutata.

**Testid**: `haldus-core.test.js` uus test „lillepood ei saa tegijaks: ei registreerumisel, kutsega, elaniku sidumisega ega haldusest“; `primaryTrade` juhtum tegijale, kelle ainus teenus on `flowers`; `account-delete.test.js` `floristId` read; `minu-leht.test.js` värvide loend. `/verify`: emulaatoris registreerumine teenusega `flowers` loob konto ilma selle teenuseta; kutse ja määramine rolliga `flowers` keelduvad; ainult lilledega tegija kutse lunastamine keeldub; brauseris registreerumine ja elaniku tegijate nimekiri kolmes keeles.

**Failid, mida tohib puutuda**: lõigu 1 failid ning `admin.html`, `tingimused.html`, `scripts/ui-lint.baseline.json` (ainult langev loend).

**Plaanidokument**: `PLATVORMIPLAAN_2026.md` rida 370 kaotab rolli „lilled (`flowers`)“.

## Otsused

Marko, 8.12.2026:

1. **Lilled jäävad ainult ühekordseks sooviks.** „Lilled igal visiidil“ lülitit ei tule. Põhjus: 23.11.2026 otsus kehtib, püsitellimust ei ole kellelgi ja lüliti oleks uus ehitus, mitte lihtsustus.
2. **Tingimused: kustutada ilma etteteatamiseta.** Punkt 6 kaob, järgmised nummerdatakse ümber, punktist 2 kaob florist ja „lillede kohaletoomine“. Põhjus: andmeid edastatakse vähem, mitte rohkem, seega ei ole see punkti 11 mõttes oluline muudatus.
3. **Live'i andmeid enne ei loeta.** Ehitame Marko sõna peale, et püsitellimust ei ole kellelgi sees. Teadlik risk: kui mõni tulevane visiit on siiski poele juba tellitud, ei saa pood selle kohta tühistuskirja, ja kui mõni lillepood hoiab soovi või visiiti, kaotab ta sellele ligipääsu.

## Väljaspool skoopi
- Lillepoe e-posti väli koduhoidja seadetes (tellimus tema nimel poele). Ehitame ainult siis, kui koduhoidjad seda küsivad.
- Vanade andmete koristus Firestore'is ja lillepoodide kontode sulgemine.
- Vana tellimisvoo paketitekstid „värsked lilled iga kord“ (`functions/index.js`), mis kuuluvad arhiveeritud voogu.
- Kodu ilma koduhoidjata näeb lilli endiselt huvi registreerimisena, nagu iga teenust, millel tegijat ei ole.
- Elaniku visiidi meeldetuletus lillerea kohta ja lillelisa automaatse paigutamise lünk (`finishRequest`): olid nii enne ja ei ole selle muudatuse osa.

# USA koduhoidja näeb dollareid ja oma kella, tema klient saab kirja oma keeles

**Seis 23.12.2026:** kõik neli lõiku on `main`-is. Lõigud 1–3 on üle vaadatud (`/review`, `/keelekontroll`) ja läbi proovitud (`/verify`, vaata lõpust). Lõigu 4 tekstid ja pildid on mõlema poe jaoks valmis. Välja ei ole pandud ega poodidesse saadetud veel midagi. Vastaskontroll tehti plaanile samal päeval ja selle 12 parandust on lõikudes sees. Read on tööpuust 23.12.2026 ja võivad nihkuda, seepärast on juures ka nimed.

## TL;DR
🎯 USA hispaaniakeelne koduhoidja saab SUKODA-t kasutada nii, et tema ingliskeelne klient saab ingliskeelse kirja, hinnad on dollarites ja kell on „2:30 PM“.
Selle pärast ei pea koduhoidja enam klientidele kirja tõlkima ega kuu summat ise kokku arvutama.
Mis puudub või on katki: klient saab väljaspool Eestit kirjad koduhoidja keeles; „$45“ jääb kuu summast välja, sest programm loeb ainult eurosid; kell on kõikjal 24 tunniga.
Mida teen: neli lõiku järjekorras kliendi keel → raha → kell ja esmaspäevane meeldetuletus → poe tekstid. Iga lõik on eraldi commit.
Visuaalne mõju: kliendi lisamise vormis on uus rida „Kliendi keel“, ka Eestis. Kõik muu muutub ainult USA-s ja Suurbritannias.
Mida testida: 1) Eesti töölaud, pere vaade ja kirjad on samad mis enne; 2) USA töölaual lisatud ingliskeelne klient saab ingliskeelse kirja, kus on „2:30 PM“; 3) visiit hinnaga „$1,200“ on kuu summas.

## Eesti jääb samaks

Marko 23.12.2026: Eesti koristaja peab saama kasutada sama hästi kui enne. See on iga lõigu nõue.

- Uus käitumine sõltub ainult riigist (`core.countryOf`). Riigita konto on Eesti oma ja sellele kehtivad euro ja 24 tunni kell.
- Euro hindu loevad igas kohas edasi tänased funktsioonid (serveris `parseEuroCents`, veebis ja äpis `priceCents`). Need erinevad üksteisest väikeste asjade poolest, näiteks „€45“, ja selles plaanis neid ei ühtlustata. Uus kood loeb ainult dollareid ja naelu.
- Tõend: failides `functions/test/fixtures/*.json` on iga ekraani oodatud tekst. Lõikudes 2 ja 3 tohib muutuda ainult nende juhtumite `want`, mille riik on `US` või `GB`. Seda kontrollin iga commiti eel fixture'ite diffist.
- Erandeid on kaks. Üks on hinnavea parandus pere veebis (otsus 3). Teine on lõigus 1: vormis on rida „Kliendi keel“, kus Eestis on ees valitud „Eesti“, ja salvestamisel läheb kaasa `lang: 'et'`. Kirjad jäävad samaks. Kui Eesti koduhoidja valib kliendile vene, inglise või hispaania keele, tulevad kirjad ja avaneb pere vaade veebis selles keeles.

## Lõigud

| # | Mida koduhoidja saab | Vajab |
|---|---|---|
| 1 | Kliendi keele valik, õige riik kõigis USA piirkondades | teise sessiooni commitit |
| 2 | Hinnad ja kuu summa dollarites või naeltes | lõiku 1 (riigid) |
| 3 | 12 tunni kell USA-s, hooldusmeeldetuletus hommikul, mitte öösel | lõiku 1 (riigid) |
| 4 | Poe lehed: „house cleaner“ ja hispaania keel | lõike 2 ja 3 (pildid) |

**Paigaldus:** iga lõik läheb järjekorras functions → hosting → äpp. Veeb ja äpp peavad töötama ka siis, kui server on veel vana: puuduv `clientLang` tähendab, et rida „Kliendi keel“ ei näidata ja `lang` ei saadeta; puuduv `currency` tähendab eurot.

## Lõik 1: kliendi keel

**Reegel.** Uus `core.clientLang(provider)`: Eestis `et`; USA-s ja Suurbritannias `en`; mujal töölaua keel nagu täna. `createHome` kasutab seda siis, kui vorm keelt ei saada (vana äpp), ja saadetud keel võidab nagu praegu. `serializeProvider` annab selle väljana `clientLang`, nii et veeb ja äpp ei arvuta reeglit ise.

**Vorm.** `haldus.html` vormi `customerModal` rida „Kliendi keel“ e-posti järel, `.p-chip` nupud nagu suuruse real, keeled oma nimega nimekirjast `langs`. `blankCustomerForm` paneb ette `provider.clientLang`, `saveCustomer` saadab `lang`, kui server andis `clientLang`. Äpis sama: `ClientForm`, `blankCustomerForm`, `customerBody` ja `pills(...)` failis `add_client_screen.dart`. Uus võti `clientLangLabel` (et, en, ru, es) mõlemas töölaua sõnastikus ja failis `texts.json`.

**Pere äpp avaneb samas keeles.** Tervituskirja link (`issueClientToken`) ja sisenemislingi kiri (`sendClientMagicLink`, `functions/index.js`) saavad lisaks `&lang=<kodu keel>`, kui kodu keel ei ole `et`. Eestikeelse kodu link jääb samaks. `minu.html` võtab parameetri aadressirealt ära, seega salvestab ta selle enne võtmesse `sukoda_lang`, kui seadmes keelt valitud ei ole. Varem valitud keel võidab nagu täna. Poe äpp avaneb telefoni keeles ja seda see plaan ei muuda.

**Riik.** `ZONE_COUNTRY` saab juurde ülejäänud USA ajavööndid (Juneau, Sitka, Metlakatla, Yakutat, Nome, Adak, Menominee, Kentucky, Indiana ja North Dakota vööndid, vanad nimed `America/Louisville` ja `America/Indianapolis`), `America/Puerto_Rico` → `US` ja `Europe/Belfast` → `GB`. Mõjub ainult uutele töölaudadele.

**Testid**
- `clientLang`: Eesti töölaud ükskõik mis keeles → `et`; USA ja Suurbritannia hispaaniakeelne töölaud → `en`; Madridi töölaud → töölaua keel.
- `createHome`: ilma keeleta ja keelega, olemasolev test „a home the desk adds without a language…“ saab USA rea.
- Link: `et` kodul ei ole `&lang=`, `en` kodul on, mõlemas kirjas. Lehe uuesti avamisel jääb keel samaks.
- Vormi keha: `desk-addclient.json` ja `haldus-konto.test.js` saavad välja `lang`; lisandub USA töölaud ja töölaud vana serveri vastusega, mille keha on sama mis enne. Äpi test loeb sama faili.
- Iga uus vöönd annab riigi `US` või `GB`.

## Lõik 2: dollar ja nael

**Uus väike fail `functions/lib/riik.js`** (CommonJS, brauserisse `vite.config.js` loendi `CJS_FOR_BROWSER` kaudu nagu `aadress.js`; äpis sama `mobile/lib/riik.dart`). Seal on kõik, mida riik ekraanil muudab: ajavööndi riik, valuuta ja kell. Lõik 2 kasutab kolme funktsiooni:
- `currencyOf(country)`: `US` → `USD`, `GB` → `GBP`, kõik muu → `EUR`;
- `moneyText(cents, currency, { cents: true })`: kaks kuju, sest töölaual on neid täna kaks. Lühike on „1 200 €“, „$1,200“, „£45“ (`euroShort`), sentidega „45,00 €“, „$45.00“ (`euroLabel`);
- `foreignCents(text, currency)`: loeb ainult `USD` ja `GBP` hindu.
  - Koma kolme numbri ees eraldab tuhandeid; punkt või koma ühe või kahe numbriga lõpus on sendid.
  - Õiged on „45“, „$45“, „45 $“, „45 USD“, „45.50“, „45,50“, „1,200“ ja „$1,200.50“.
  - `null` annavad „1.200“, „1.200,50“, „45 50“, „$45-60“, „from $45“, „desde $45“, „45/h“, võõra valuuta märk ja kõik üle 10 000.

**Kus seda kasutatakse**
- Server: `invoiceSummary` saab töölaua valuuta (kuu summas on mitu kodu, seega loeb töölaud, mitte kodu). `serializeProvider` annab välja `currency`; puuduv väli on `EUR`.
- Veebi töölaud: `priceCents`, `euroShort`, `euroLabel`, `downloadInvoiceCsv`. Äpp: `today.dart` ja `homes.dart` samad funktsioonid, `money.dart` `statement`. `earnedLabel` (kaardimaksed) jääb eurodesse ja saab äpis oma funktsiooni, sest praegu kutsub ta `euroLabel`-it.
- CSV: euro töölaual muutmata. Dollari ja naela puhul on veerud komaga, arvud punktiga, teenuse nimi töölaua keeles (`nameOf(line)`, praegu alati eesti keeles) ja päis uutest võtmetest neljas keeles. Muidu avaneb fail USA Excelis ühe veeruna. Äpi `statement` annab sama teksti.
- Näidised `pricePh` ja `priceNotePh` võtavad summa kohatäitega ja väljund on euro puhul sama mis enne. `cleanPricePh` ja `ownPricePh` kadusid, sest nende asemel piisab võtmest `pricePh`. `euroShort` ja `euroLabel` on nüüd `sumShort` ja `sumLabel`, CSV päis on võti `csvHead`.
- Kataloogi hinnavihjed („alates 45 €“) on Eesti hinnad. Töölauale, mille valuuta ei ole euro, saadab `GET /api/haldus/me` vihje tühjana ja väljal on näidis.
- Pere veebis näitab koristuse vorm (`cleanShownPrice`) SUKODA juhendhinda eurodes ka koduhoidja enda kliendile, äpp seda ei tee. Veeb näitab edaspidi sama mis äpp, ka Eestis (otsus 3).
- Registreerumise rida „Valuuta EUR“ jääb dollari ja naela maades ainult siis, kui inimene valis Pro paketi, sest rida räägib SUKODA arvest. Riigi leiab leht ajavööndist: `ZONE_COUNTRY` kolib faili `riik.js`, mida loevad nii server kui ka leht.
- Reegel „money `229 €` in every language“ failis `portal-html.mdc` saab dollari ja naela erandi samas commitis.

**Ei muutu:** Pro hind, Stripe'i maksed, pere kaardimaksed, sponsori sendid, lillede hind (ainult Eestis), avaleht ja tingimused.

**Testid**
- `riik.test.js` ja `fixtures/riik.json`, mida loeb ka äpi test: iga ülal nimetatud kuju. Mõlemat euro kuju võrreldakse vana funktsiooniga vahemikus 0–2 000 €.
- `invoiceSummary`: „$45“, „45“ ja „$1,200“ USA töölaual annavad 129 000 senti ja null hinnata rida.
- `desk-money.json`, `desk-today.json` ja `desk-homes.json` saavad USA ja Suurbritannia töölaua, äpp loeb samu faile.

## Lõik 3: 12 tunni kell USA-s

**Üks funktsioon** `clockText('14:30', country)` failis `riik.js`: `US` → „2:30 PM“, kõik muu muutmata. Kuju on kõigis keeltes sama. Suurbritannia jääb 24 tunni kellale. Äpis on sama funktsioon failis `riik.dart`.

**Andmed jäävad „HH:MM“.** Salvestatud graafik, päringud, valikute väärtused, võrdlused ja `.ics` ei muutu. Mõnes kohas läheb praegu ekraani tekst tagasi andmeteks ja need saavad enne eraldi 24 tunni funktsiooni: `openVisitModal`, `markNoEntry` ja `cleanClock` (haldus.html), `proposeSame` (minu.html) ning äpis `openVisitModal` (`calendar.dart`), `openConfirmRequest` (`requests.dart`), `noEntryWhen` (`today.dart`), `newTimeStart` ja `isOwnTime` (`kodu.dart`). Muidu salvestaks USA koduhoidja 14:30 visiidi muutmine kellaks 10:00. `formatUpcoming` ja `whenMid` võtavad sisse „HH:MM“ ja muudavad kella alles väljundis.

**Kelle riik loeb:** töölaual ja koduhoidja kirjades töölaua riik, pere vaates, pere kirjades ja soovi lõime salvestatud sõnumis kodu riik.

**Kus**
- Server: `formatTime(date, zone, country)`, `requestedTimeLabel`, `timeWindowLabel` („Morning (9 AM–12 PM)“), ka `GET /api/me/extras` väljal `timeWindows`, ja `providerAwayMail` nähtav kell. Test `haldus-core.test.js` nõuab igalt `formatTime` kutselt riiki; operaatori kirjad on loetletud erandid.
- Veeb: `kuupaev.mjs` `clockOf`, `formatUpcoming`, `formatRecord`; `main.js` riik koos vööndiga (`useZone`); toored „HH:MM“ kohad töölaual ja pere vaates, sh valikute tekstid. `public/assets/js/minu/kodu.js` ei käi läbi Vite'i ja küsib kella lehe meetodilt; seal ei muutunud midagi. Lehe `clock()` võtab riigi töölaualt või kodult endalt, muidu jäid enne laadimist joonistatud kellavalikud 24 tunni kujule (leitud brauseris).
- Äpp: samad kohad. Pere uue aja vaates tuleb kell nimekirjast (`pickFromList`), mis näitab USA-s „2:30 PM“. Varasem `showTimePicker` oleks hispaaniakeelses telefonis näidanud 24 tunni kella.
- Hispaania keel: „a la 1:00 PM“, aga „a las 2:00 PM“. Meeldetuletuse kiri ja teavitus küsivad selle funktsioonist `core.esHour`, mujal on kell lauses ilma artiklita.
- Linkide `&lang=` jääb ära ainult Eesti kodul, mille keel on eesti (`langParam`). USA eestikeelne kodu saab selle kaasa.
- Reegel `portal-html.mdc` jaotises „Dates“ ja `lenses.md` saavad USA erandi samas commitis.

**Ruum.** Pere kaardi suur kell (`.p-clock`, 92 px) on „10:30 PM“ jaoks liiga kitsas, seega on USA-s „PM“ numbri järel väiksemas kirjas. Töölaua kella veerg on USA-s laiem (`clockCol`) ja „Paku teist aega“ kellanupud on seal kolmekaupa reas, sest „10:00 AM“ ei mahtunud 320 px laiusel nuppu. Eestis jäävad kõik samaks. Äpis võib suure tekstiga telefonis kell minna rea kohale, kui selle kõrval murduks sõna; seda ka Eestis.

**Hooldusmeeldetuletus.** `sendMaintenanceReminders` käib esmaspäeval kell 8 Tallinna aja järgi, New Yorgis on siis öö (kell 1). Rahvusvaheline vundament nõuab selle parandamist enne USA-d. USA kodudele ja töölaudadele läheb see esmaspäeval kell 8 kohaliku aja järgi olemasoleva igatunnise töö kaudu. Kõigile teistele jääb aeg samaks. Topeltsaatmise vastu piisab olemasolevast märkest `remindedFor`, uut välja ei tule. Kodud loetakse tunnises töös läbi ainult siis, kui mõnes USA vööndis on esmaspäev kell 8 (`usUpkeepHour`).

**Testid:** `riik.test.js` („00:00“ → „12:00 AM“, „12:00“ → „12:00 PM“, „12:30“, „23:59“); fixture'ite USA juhtumid; visiidi muutmine USA töölaual hoiab kella 14:30 alles veebis ja äpis; hooldusmeeldetuletus läheb New Yorgi töölauale kohaliku esmaspäeva kella 8 käigus üks kord ja Eesti töölauale samal ajal mis enne; kirja- ja teavituse test USA ja Eesti kodule kõrvuti.

**Hispaania näidised.** Telefoni näide „+34 600 000 000“ ja piirkonna näide „Madrid, Chamberí“ on nüüd „Número de teléfono“ ja „Ciudad o barrio“, sest sama hispaania keel on ka USA-s.

**Testide laadija.** `loadPage` failides `toolaud-kopia.test.js` ja `kodu-kopia.test.js` ehitab lehe kindla impordiloendiga ja annab uued raha ja kella funktsioonid ise kaasa (lõigud 2 ja 3).

## Lõik 4: poe tekstid

- Google Play: uued lehed `en-US`, `es-US` ja `es-419`. App Store: `en-US` ja `es-MX`, sest USA poes on hispaania keelest ainult see.
- Neis on „house cleaner“ ja „limpieza de casas“. Olemasolev `en-GB` jääb sõnale „housekeeper“, nagu äpp, kuni sõnade tabel (`2026-12-09-sonad.md`) on kinnitatud.
- Pildid tuleb teha hispaania keeles ja USA hindadega, seega pärast lõike 2 ja 3. Tekstid, pildid ja testi loendid tulevad ühes commitis, sest test nõuab iga keele kohta pilte.
- `pood.test.js` loendid `PLAY` ja `APPLE` saavad uued keeled, nii et pikkused ja piltide suurused on kontrolli all. Hinnakeeld katab ka märgid „$“ ja „£“.
- USA piltide näidistöölaud: `scripts/seed-review.js … en|es --us` (dollarid, USA aadressid ja ajavöönd).

## Kontroll pärast iga lõiku

`npm run check`, `/review` diffi peal, `/verify` (USA ja Eesti töölaud kõrvuti emulaatoris: lisa klient, kiri, visiit, tehtud, kuu summa) ning `/keelekontroll` uute tekstide kohta.

## Otsused

Marko 23.12.2026:
1. **USA-s ja Suurbritannias on kliendi keelena ees valitud inglise keel,** sest sealne klient räägib enamasti inglise keelt. Koduhoidja saab seda ühe vajutusega muuta. Mujal väljaspool Eestit jääb kehtima 9.12.2026 otsus „töölaua keel“.
2. **Pro jääb USA-s proovikatse ajaks 9 € kuus.** Partnereid ja kirju ei ole (Marko 23.12.2026), seega dollarihinnal tähtaega ei ole.
3. **Hinnaviga pere veebis parandatakse ka Eestis:** koduhoidja enda klient näeb koristust tellides koduhoidja hinda või hinda ei näe, nagu äpis.

## Kontrolli tulemus

`/verify` 23.12.2026 oma emulaatoris: Chicago hispaaniakeelne töölaud ja Tallinna töölaud, sama voog lehe enda päringutega.

| Mida tegin | USA | Eesti |
|---|---|---|
| Lisasin kliendi, kell 14:30 | kiri inglise keeles, „2:30 PM“, lingis `lang=en` | kiri eesti keeles, „14:30“, link endine |
| Sama klient teist korda | „juba sinu klient“, visiite sama palju | sama |
| Pere küsib uut aega, töölaud pakub 13:00, pere nõustub | kirjad ja vestlus „1:00 PM“, visiit õigel hetkel | „13:00“ |
| Tehtud visiidid | „$140 USD“ ja „$1,200“ on kuu summas, „from $45“ mitte | „60 €“ ja „45,50 €“ on summas, „alates 45 €“ mitte |
| Meeldetuletus tund enne, kell 8 ja tund hiljem | üks kiri Chicago kell 8 | üks kiri Tallinna kell 8 |
| Püsiaja töö kaks korda | visiidid ühe korra, hind „$140 USD“ | visiidid ühe korra, hind „60 €“ |

Emulaator vajas proovikaustas ühte muudatust (`admin.firestore.FieldValue` loetakse moodulist `firebase-admin/firestore`), projekti koodi see ei puuduta.

Enne paigaldust on vaja vaadata päris andmetest, kas mõni USA või Suurbritannia töölaud on juba olemas ja kas selle hinnad on eurodes. Sellisel töölaual jääksid eurohinnad kuu summast välja.

## Väljaspool skoopi

- Nädala algus pühapäeval, USA pühad ja kliendi keele muutmine pärast lisamist. Pere saab keele oma äpis ise vahetada.
- Töölaua riigi muutmine pärast registreerumist.
- Näidistekstid, kus kell on lause sees („not before 10:00“).
- Apple'i ja Google'iga sisenemine: eraldi töö. 10.12.2026 otsus „alles pärast ülekannet“ põhines sõbra Apple'i kontol, nüüd on konto Epic Ship OÜ oma.
- USA sõnad pere vaates ja suurustes: inglise keeles on „Flat“ ja „1–2 rooms“ (USA-s „Apartment“ ja „1 bedroom“), hispaania keeles „Piso“ (USA-s „Apartamento“). Poe piltidel paistavad veel „Wednesday 23 December“ (USA-s „Wednesday, December 23“), „skirting boards“ (USA-s „baseboards“) ja kolmapäeva täht „X“ (Ladina-Ameerikas „M“). Need tekstid on samad ka Euroopas, nii et see on eraldi muudatus.
- Poe vormide esitamine ja kõik, mis vajab Marko parooli või nõusolekut (`docs/POOD.md`).

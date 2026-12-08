# Haldus on tugilaud: otsing, kodu kaart ja tegijad

## TL;DR
🎯 Halduse leht teeb ainult tugitöö: Marko leiab kodu või tegija, vahetab vajadusel koduhoidja ja näeb, kes maksab.
Selle pärast ei pea Marko enam kümnes riigis vanu nuppe vältima ega 500 viimase tellimuse seast kodu otsima.
Mis puudub või on katki: leht teenib vana mudelit, kus SUKODA ise broneeris ja müüs (seitse vahekaarti, üle 2000 rea), aga tegija paketti ja makseseisu see ei näita.
Mida teen: kirjutan halduse lehe uuesti. Sinna jäävad otsing, kodude ja tegijate loend, kodu kaart koduhoidja vahetuse ja „Lõpeta kodu“ nupuga ning tegija kaart sisenemislingi ja peatamisega. Server annab ühe päringuga tegijad koos paketiga ja kodud ning kodu kaardi jaoks teise päringuga ühe kodu andmed.
Visuaalne mõju: haldus näeb välja nagu töölaud ja „Minu kodu“ (samad read, väljad ja nupud). Vanad vahekaardid, numbririda, kinke- ja kutsekaardid kaovad.
Mida testida: 1) logi haldusse ja otsi aadressi osa või e-posti järgi; 2) ava kodu, vaata tegijaid ja tulevasi külastusi, vaheta koduhoidja; 3) ava tegija ja vaata paketti.

## Lõigud

1. **Uus leht** (see plaan) ✅ ehitatud 8.12.2026, ootab deploy'd: `admin.html`, kolm serveriaadressi `adminProvidersApi` all (`/providers` uue kujuga, `/home`, `/home/end`), puhas loogika `haldus-core.js`-is, kaks uut ümbersuunamist `firebase.json`-is. Vanad serverifunktsioonid jäävad toodangus tööle, aga neid enam ei kutsuta.
2. **Koristus** ✅ koodis tehtud 8.12.2026 (Marko jah-sõna), toodangust kustutamine ja deploy ootavad:
   - Kustutatakse funktsioonid `getAdminFollowups`, `markVisitComplete`, `cancelVisit`, `getAdminSlots`, `rescheduleVisit`, `adminBookVisit`, `adminLogVisit`, `adminCancelBooking`, `updateOrderFlag`, `getAdminOrders`, `getAdminBookings`, `getOrderBookings` ja `generatePhysicalGiftCards` koos ümbersuunamistega.
   - Kaovad kaardiaadressid `/api/admin/providers/cards` ja kaardikoodi lunastamine lehel `/lunasta`.
   - Kustutatakse ka `cancelOrder` koos kirjaga `generateOrderCancelEmail`, sest 1. lõigu järel kodu lõpetab `/api/admin/home/end`.
   - Kustutamine toodangust (`firebase functions:delete`) toimub ainult Marko jah-sõnaga.
   - Koos nendega kadusid abifunktsioonid ja kirjatekstid, mida kasutasid ainult need funktsioonid, töölaua kasutamata kutsekaartide kood ning `/lunasta` kaardi olekud („kasutatud“, „pole aktiivne“, „kinkekaart kehtib“). Trükitud kaardi kood annab nüüd „Koodi ei leitud“. Tegija kutsekood töötab nagu enne. Kaarte tegev skript ja koodide failid kustutati.

## Tehniline plaan

**Server** (`functions/haldus.js`, plokk `adminHandlers`, ainult see plokk):

- `GET /api/admin/providers` jääb sisselogimise kontrolliks ja annab nüüd `{ providers, homes }`:
  - Tegijad tulevad ilma 200 piirita. Igal on `serializeProvider` ja lisaks `planState` (`core.adminPlanState`) ning `homeCount`.
  - Kodud loetakse ühe päringuga `orders where status in [paid, cancelling]`. Iga rida tuleb funktsioonist `core.adminHomeRow(id, order)`: `{ id, address, name, housekeeperId, housekeeperName, holderIds, status, search }`.
  - `homeCount` loeb tegija kõiki rolle (`core.adminHomeCounts(rows)`) samamoodi nagu paketi piirang, mitte ainult koduhoidja välja.
- Uus `GET /api/admin/home?id=` annab `{ home, visits }`:
  - `home` = `{ id, status, address, customer: { name, email, phone }, contacts: [{ name, email, phone }], holders: [{ category, label, providerId, name }] }`.
  - `visits` on kuni 10 tulevast külastust funktsioonist `upcomingBookingsForOrder`: `{ id, at, providerName, status }`.
  - Žetoone, räsisid ega Stripe'i id-sid ei anta välja. Esimene rida kontrollib `authenticateAdmin`.
- `firebase.json`: lisandub `/api/admin/home` → `adminProvidersApi`.

**Puhas loogika** (`functions/lib/haldus-core.js`), iga funktsioonile oma test failis `functions/test/haldus-core.test.js`:

- `adminPlanState(provider, now)` → `{ plan, state, until }`. `state` on üks järgmistest: `paying` (`active`), `trial` (`trialing`), `late` (`past_due`), `grant` (tasuta kuu kehtib kuni `until`) või `free`.
  - Test: „makseseis loetakse Stripe'i olekust ja tasuta kuu kuupäevast“.
- `adminHomeRow(id, order)`:
  - `holderIds` on kõigi `HELD_CATEGORIES` väljade unikaalsed väärtused.
  - `search` on kokku pandud id-st, aadressist, nimedest, e-postidest (`customer.email`, `contactEmails`) ja koduhoidja nimest. Tähed on väikesed ja diakriitikud eemaldatud (`adminFold`), nii et „parnu“ leiab „Pärnu“.
  - Test: „kodu rida leiab aadressi, nime, e-posti ja koodi järgi ning loeb kõik tegijad“.
- `adminHomeCounts(rows)` → `{ providerId: n }`. Test on sama mis eelmisel.
- `adminFold(s)` ühtlustab otsingu teksti. Leht ühtlustab sisestatud otsingu sama ühe reaga.

**Leht** (`admin.html`, kirjutatakse uuesti):

- **Vaated:** `main`, `home` (kodu kaart) ja `provider` (tegija kaart). Lisaks on sisselogimine nagu praegu (`sessionStorage`, Bearer). Sisselogimine kontrollib parooli päringuga `GET /api/admin/providers`.
- **Põhivaade:**
  - `.w-logo` ja `.p-link` „Logi välja“.
  - Üks rida `text-muted`: „N tegijat · M maksab · K kodu“.
  - `.p-field` „Otsi aadressi, nime, e-posti või koodi“.
  - `.p-seg` „Kodud | Tegijad“.
  - Tühja otsinguga on näha valitud loend. Otsinguga on näha mõlemad rühmad (`.p-h`), kummaski kuni 30 rida.
  - Kodu rida: nimi on aadress, meta on „elanik · koduhoidja“ või „elanik · koduhoidjata“, ja kui kodu lõpeb, on külje peal „lõpeb“.
  - Tegija rida: nimi, meta on „e-post · N kodu“, külje peal on pakett koos olekuga.
- **Tegija kaart:**
  - `.p-back` „‹ Haldus“ ja `.p-sub-title` nimi.
  - Read: e-post, telefon, kutsekood, pakett.
  - Tema kodud ridadena; rea vajutus avab kodu kaardi.
  - `.p-go-2` „Saada sisenemislink“ (`/api/admin/providers/invite`).
  - `.p-link` „Peata konto“ või „Taasta konto“ (`/api/admin/providers/update`).
- **Tegija lisamine:** `.p-go-2` „Lisa tegija“ põhivaate tegijate loendi all avab vaate `addProvider`. Väljad on nimi, e-post, telefon ja ettevõte (`.p-field`, sildid `.eyebrow`), päring on `POST /api/admin/providers`. Teenuse valikut ei ole, tegija valib oma teenused ise.
- **Kodu kaart:**
  - `.p-back` „‹ Haldus“ ja `.p-sub-title` aadress.
  - Elanik ja kontaktid ridadena: nimi ja meta „e-post · telefon“.
  - Tegijad ridadena: „Koduhoidja“ või kategooria nimi ning tegija nimi.
  - Tulevased visiidid: `SUKODA_TIME.formatUpcoming` ja tegija nimi.
  - „Koduhoidja“ valik (`select.p-field`). Selle kood ja päring `/api/admin/assign-provider` jäävad samaks.
  - `.p-link` „Lõpeta kodu“ (`POST /api/admin/home/end`, vt otsuseid). Enne küsitakse kinnitust: „Lõpeta kodu „aadress“? Tulevased visiidid tühistatakse. Elanik ja tegijad kirja ei saa.“
- **Kujundus:** ainult `.p-*` klassid ja märgid. Toorest hexi, `text-[Npx]` ja käsitsi eyebrow'sid ei kasutata, nii et `lint:ui` loendurid faili `admin.html` jaoks langevad nullini või selle lähedale. Leht on ainult eesti keeles nagu praegu, tekstid lähevad läbi `/kirjuta`.

**Ülevaatuse järel lisatud:**
- **Väljade valik.** Mõlemad päringud loevad ainult vajalikke välju (`.select()`): tegijalt need, mida `serializeProvider` ja `adminPlanState` vajavad, kodult need, mida `adminHomeRow` vajab. `adminPlanState` saab toore dokumendi, sest serialiseeritud tegijal ei ole välju `planStatus` ega `planGrant`.
- **Mida tegija kohta välja ei anta.** Tegija andmetest jäävad serverisse `availability`, `awayPeriods` ja `invoicedMonths`.
- **`/home` vastus.** See ehitatakse kindlast väljade nimekirjast. Tellimust ei laotata kunagi tervikuna välja, sest seal on ukse koodid (`homeProfile.access`), `additionalInfo`, `stripe*` ja žetoonid. Kontaktidest antakse ainult `{ name, email, phone }`.
- **Tühistatud kodu otsing.** Kui otsingul vasteid ei ole, proovib leht päringut `GET /api/admin/home?id=<otsing>`, nii et tühistatud kodu leiab täpse id järgi.
- **Värskendamine.** Pärast koduhoidja vahetust või tühistamist laaditakse uuesti ainult see üks kodu ja kodude loend, mitte kogu leht.
- **Koduhoidja vahetus.** Funktsioon `assignProvider(order, providerId)` ja selle päringu keha jäävad sõna-sõnalt samaks. Sama jääb ka kinnitusküsimus tutvustuskirja kohta: OK saadab kirja, „Loobu“ määrab vaikselt. Seda kaitseb test `haldus-core.test.js:1495`.
- **Tegija peatamine.** Kinnitusküsimus kasutab nupu sõna: „Peata X konto? Ta ei saa enam töölauale sisse.“ Peatamine võtab ainult sisselogimise. Stripe'i pakett ja graafik jäävad tööle nagu praegu.
- **„Lisa tegija“.** Saadab uuele tegijale sisenemislingi nagu praegu.
- **Kategooriate nimed.** Need tulevad serverist (`holders[].label`), lehel neid ei kaardistata. Nii jäävad testid `haldus-core.test.js:1492` ja `:1494` (ei lillepoodi ega tingimuste vormi) roheliseks.
- **Puutumata koodi kaitsvad testid.** Testid `haldus-core.test.js:1471`, `:1472`, `:1476` ja `:1525-1527` kontrollivad uue tegija ja koduhoidja vahetuse koodi. Need jäävad roheliseks, sest neid käsitlejaid ei muudeta.
- **„M maksab“.** Loetakse ainult olekut `state === 'paying'`.

**Koodi ülevaatuse järel lisatud (8.12.2026):**
- **„Lõpeta kodu“** tühistab ka kodu lahtised ja broneeritud soovid (`serviceRequests`). Need kaovad tegija postkastist, nii et keegi ei broneeri lõpetatud koju visiiti. Kodu eemalolekud kustutatakse, sest eemaloleku eemaldamine taastaks selle tühistatud visiidid ja saadaks elanikule kirja. Teine vajutus ega juba lõpetatud kodu ei muuda põhjust ega kuupäeva.
- **Kinkekaardid.** Trükitud kinkekaardid on andmebaasis makstud tellimused (`type: 'gift'`), millel kodu ei ole. Kodude loendisse ja arvu need ei lähe.
- **Otsing id järgi** saadab serverile ainult id kujuga teksti. E-post või telefoninumber ei satu päringu aadressi ega logidesse.
- **Veateated.** Ekraanile tuleb serveri enda eestikeelne lause või üks lihtne rida („Ühendust ei ole. Kontrolli võrku ja proovi uuesti.“, „Midagi läks valesti. Proovi uuesti.“). Tehnilist teksti ei näidata. „Vale parool“ tuleb ainult vale parooli korral.
- **Ooteolek.** Igal nupul on ooteolek („Sisenen…“, „Saadan…“, „Lõpetan…“, „Lisan…“) ja korduvat vajutust ei saadeta. Kui koduhoidja vahetus ebaõnnestub, näitab valik jälle tegelikku koduhoidjat.
- **Peatatud tegija** ei ole koduhoidja valikus, välja arvatud kodus, mida ta veel hoiab. Tema kaardil ei ole nuppu „Saada sisenemislink“.
- **Sõnad.** „Visiit“ nagu mõlemas rakenduses. Lisamisnupp on „Lisa tegija“ ja selle all on rida „Tegija saab sisenemislingi e-postiga.“ „Lõpeta kodu“ kinnitus ütleb, et elanik ja tegijad kirja ei saa.
- Vaatamisread (elanik, visiidid, tegija andmed) on `.p-line.is-static`, sest neid ei saa vajutada.

**Kirjad ja push:** ei muutu. Koduhoidja vahetus saadab sama, mis enne. „Lõpeta kodu“ ei saada kirja.

**Failid, mida tohib puutuda:** `admin.html`, `functions/haldus.js` (`adminHandlers`), `functions/lib/haldus-core.js`, `functions/test/haldus-core.test.js`, `firebase.json`, `scripts/ui-lint.baseline.json` (ainult langeb), see plaan ja `PLATVORMIPLAAN_2026.md` §2.4.

**Plaanidokument:** §2.4 asendatakse tekstiga failist `docs/arutelud/2026-12-08-haldus-tugilauaks.md`.

## Otsused

- **„Tühista tellimus“ asemel „Lõpeta kodu“ (Marko, 8.12.2026).**
  - Elanik ei maksa SUKODA-le ja Stripe'is on ainult koduhoidjate paketid. Seepärast lõpetab uus `POST /api/admin/home/end` kodu kohe, nagu koduhoidja arhiveerimine (`haldus.js` „customers/archive“): tulevased külastused tühistatakse, `status` ja `subscriptionStatus` saavad väärtuse `cancelled` ja `schedule.active` väärtuse `false`.
  - Kirja ei saadeta ja Stripe'i ei puudutata.
  - Ümbersuunamisi tuleb kaks: `/api/admin/home` ja `/api/admin/home/**` → `adminProvidersApi`.
  - Vana `cancelOrder` koos kirja ja abifunktsioonidega kustutatakse 2. lõigus.

- Suund „tugilaud“, trükitud kutsekaarte pole jagatud ja need kaovad, kingitud kodusid ei ole (Marko, 8.12.2026).
- Otsing käib brauseris kodude ja tegijate ridade peal, mis tulevad ühe päringuga. Eraldi otsinguaadressi ei tehta (Claude). Server loeb kõik aktiivsed kodud niikuinii kodude arvu jaoks. Kümnete tuhandete kodude juures teeb otsingu server.

## Väljaspool skoopi

- Riik, elaniku privaatne tagasiside, konto kustutamine operaatori poolt, väljamaksed ja eksport (vt arutelu).
- 2. lõigu koristus.

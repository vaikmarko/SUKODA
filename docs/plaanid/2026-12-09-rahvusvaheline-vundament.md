# Rahvusvaheline vundament: SUKODA töötab ka väljaspool Eestit

**Seis:** plaan 9.12.2026, koodi pole veel kirjutatud. Agendid ehitavad lõigud selles järjekorras. Ükski lõik ei paigalda, ei muuda `firestore.rules`-i ega saada ega postita midagi Marko nimel. Plaan täpsustab faili `2026-12-09-kasv-masinatega.md` peatükki „Enne hispaania keelt: rahvusvaheline vundament“. Reavahemikud on kontrollitud koodist 9.12.2026. Plaani vastaskontroll tehti samal päeval ja selle parandused on lõikudes sees (vt „Mida vastaskontroll parandas“).

## TL;DR
🎯 Madridi või São Paulo koduhoidja näeb oma visiite õigel kellaajal, saab kirjad oma keeles ja tema töölaud ei eelda Eestit. Eesti koduhoidja ja pere näevad kõike nagu täna. Erandeid on kaks ja need on all nimeliselt kirjas.
Selle pärast ei pea Marko enne hispaania keelt ajavööndi, pühade, öiste tööde ja keelte vigu ükshaaval otsima ja parandama.
Mis puudub või on katki: aeg, pühad, öised tööd, keelte nimekiri ja näidisandmed eeldavad Tallinna ja Eestit, koduhoidja kirjad on eesti keeles, töölaual on üks sessioon konto kohta ja avalik kutseleht vajab uut kuju.
Mida teen: viis lõiku järjekorras turva → aeg → ööd → keel → koht. Iga lõik on eraldi testitav, eraldi paigaldatav ja tagasi pööratav. Kokku umbes kaks nädalat.
Mida testida: 1) kaks seadet on korraga sisse logitud; 2) Madridi kodu 10:00 visiit on kirjas, kalendris ja meeldetuletuses 10:00; 3) Eesti kodu kirjad, ajad ja pühad on samad mis enne. Ainus muutus on see, et enne kella 8 algava visiidi meeldetuletus tuleb eelmisel päeval, mitte kaks päeva varem.

## 0. Marko otsused ja põhimõtted

**Marko otsused 9.12.2026 (siduvad).** Plaanis viitab neile „otsus N“. Lahtised küsimused on plaani lõpus ja neile viitab „küsimus N“.

1. Hind on paigas ja koodis: tasuta kuni 5 kodu, Pro 9 € kuus piiramatult. Stuudio paketti ei ole.
2. Kodu, mille pere toob kutselingiga, võib ületada 5 tasuta kodu piiri, nagu e-posti kutse puhul juba on. Kood teeb seda ka lingi puhul juba praegu: `tieInvitedHome` (`functions/haldus.js:2805`) paketi piiri ei kontrolli. Lõik 1 lisab testi, mis selle käitumise lukustab.
3. Avalik leht `/koduomanikule` ei saada ühtegi kirja. Pere saab lingi, mida ta jagab oma telefonist (WhatsApp, SMS). Võõrale aadressile ei saadeta midagi.
4. Igal seadmel on oma töölaua sessioon. Telefonis sisselogimine ei logi sülearvutit välja. Registreerumine e-postiga, millel on juba töölaud, saadab ainult sisenemiskoodi ega puutu ühtegi sessiooni.
5. Agendid ei postita ega saada midagi Marko nimel. Push, paigaldus ja `firestore.rules`-i muutmine on Marko käik.

**Põhimõtted:**

- **Eesti jääb selliseks nagu täna.** Iga uus käitumine sõltub koduhoidja või kodu riigist ja ajavööndist. Kui väli puudub (kõik tänased kontod ja kodud), kehtivad `Europe/Tallinn` ja `EE`. Iga lõigu testid kontrollivad, et Tallinna väljund ei muutu.
- **Mis Eestis muutub, on siin kirjas.** Kõik muu, mis Eestis muutuks, ootab Marko vastust (küsimused 1, 3, 5 ja 11) ja seni ehitatakse tänane käitumine. Muutuvad ainult need kaks:
  - enne kella 8 algava visiidi meeldetuletus tuleb visiidile eelneval päeval (täna tuleb see kaks päeva varem sõnaga „homme“, lõik 3);
  - inglise- ja venekeelne töölaud näitab telefoni, linnaosa ja piirkonna väljal neutraalset näidist, eestikeelne jääb samaks (lõik 5.2).
- **Kõik on tagasi pööratav.** Uued väljad tulevad olemasolevate kõrvale ja vanu välju loetakse edasi. Ükski migratsioon ei kustuta andmeid. Lõik 1 kirjutab ühe väljalaske jooksul ka vana sessioonivälja, et tagasipööramine ega paigaldamise vahepealne segaseis ei logiks kedagi välja.
- **Paigalduse järjekord** on iga lõigu jaoks eraldi kirjas („Paigaldus“). Iga lõik töötab ka siis, kui järgmist lõiku veel pole.
- **Standard ja §0** (`PLATVORMIPLAAN_2026.md`): uut ekraani ega uut teavituse liiki ei tule. Muutub ainult see, millal ja mis keeles olemasolev teade tuleb.
- **§3.8:** uus ajastuse, keele ja aadressi loogika läheb `functions/lib/haldus-core.js`-i koos testiga. `npm run check` on enne igat commit'i roheline ja `lint:ui` loendurid ainult langevad. Iga uus test peab ilma muudatuseta punaseks minema: ehitaja lõhub muudatuse korra, näeb testi kukkumas ja taastab selle.
- **Avalik hoidla:** turvalõik kirjeldab ainult uut käitumist.
- Iga lõik puudutab auth'i, kirju või ajastust, seega läbib iga lõik `/review` ja `/verify`.

## Mida koodi jälgimine auditist täpsustas

Need parandused on lõikudesse juba sisse kirjutatud.

- **Koduhoidja kirju on eesti keeles 12, mitte 7,** ja lisaks kolm push-teadet, mille tekst on eesti keeles (lõik 4).
- **Kahekeelsed ternaarid on elaniku tekstid, mitte koduhoidja omad.** 13 `haldus.js`-is on pere veateated (`portalHandlers`, read 5234–5802) ja 7 `index.js`-is on pere sisenemislingi kiri (1382–1401) ning vana päringuvormi kiri (993–1003). Need peavad tulema kodu keeles koos vene tekstiga.
- **`.ics`-fail on juba õige.** `calendarEvent` (`functions/index.js:860`) kirjutab hetke Tallinna ajavööndis koos täieliku VTIMEZONE plokiga, nii et telefon näitab seda oma kohalikus ajas. Kalender eksib, sest töölaua kellaaeg „10:00“ muudetakse hetkeks Tallinna aja järgi. Parandus on hetke arvutamises (lõik 2), faili ei muudeta.
- **Meeldetuletuse tekst ütleb „homme“** (`haldus.js:208–213`, push `visit_tomorrow`). Aken „20–48 tundi ette“ saadaks selle kaks päeva varem. Lõik 3 kasutab reeglit „kodu kohalik homne päev, alates kohalikust kella 8-st“. See parandab ka praeguse vea: täna saab enne kella 8 algav visiit meeldetuletuse kaks päeva varem, aga sõnaga „homme“.
- **Meeldetuletus läheb ainult visiidile olekuga `scheduled`** (`index.js:792`). Kinnitatud (`confirmed`) visiit seda ei saa. Plaan seda ei muuda (küsimus 10).
- **`functions/lib/i18n.js` ei impordi keegi.** Selle keelte loendit pole vaja muuta.
- **`mailLang` (`haldus.js:4657`) ei kutsu keegi.** Seda ei tõlgita. Kustutamine on eraldi koristus.
- **Hommikune graafikutöö sai 540 s ajapiiri juba 3.12.2026** (`2026-12-03-graafiku-cron-lugemine.md`). Tõrge suurel arvul tuleb sellest, et kodud käiakse läbi järjest ja ühe korraga. Meeldetuletuste tööl (`index.js:776`) ajapiiri seatud pole, seega kehtib vaikimisi 60 sekundit.
- **Kiri ei viska kunagi viga.** `sendEmail` (`index.js:296–347`) püüab Resendi vea kinni ja kirjutab `mail`-dokumendi. Seetõttu ei käivitu `login/code` haru „kirja ei õnnestunud saata“ (`haldus.js:3283–3287`) kunagi ja ka meeldetuletuse töö ei saa vea järgi otsustada, kas kiri läks. Lõik 3 ei korda seepärast meeldetuletust.
- **Töölaua sisenemislink on ise sessioon.** `sendProviderMagicLink` (`haldus.js:1724`) annab lingiga kaasa sama tokeni, millega töölaud edasi töötab. Lõik 1 hoiab selle kuju, aga iga link saab oma sessiooni.
- **Töölaud kustutab tokeni iga 401 vastuse peale** (`haldus.html:2007`, 2533 jt). Kui uus token kehtiks ainult uues koodis, logiks iga vana koodiga instantsi jõudnud päring seadme välja. Seepärast on lõigus 1 üleminekurida (1.1).
- **Lõik 1 lisab väljalogimise, mis lõpetab sessiooni ka serveris.** Töölaua „Logi välja“ (`haldus.html:2170`) hakkab kutsuma uut teed. `POST /api/haldus/logout-all` jääb alles.
- Sisenemislingi kiri ütleb „Link kehtib 30 päeva“ (`haldus.js:1001`), aga sessioon kehtib 90 päeva (`TOKEN_DAYS`, `haldus.js:47` = `SESSION_DAYS`, `haldus-core.js:1339`). Lõik 4 kirjutab kirja uuesti, nii et seal saab teksti õigeks teha (küsimused 4 ja 11).

## Mida vastaskontroll parandas

- Viited olid kahemõttelised: „Marko otsus 2“ tähendas kord siduvat otsust, kord lahtist küsimust. Nüüd on siduvad „otsus 1–5“ ja lahtised „küsimus 1–12“.
- Otsus 4 oli plaanis kirjas kujul „sisenemiskood ja link“. Olemasoleva e-postiga registreerumine saadab nüüd ainult koodi, ei anna tokenit ega loo sessiooni (1.2).
- Uus token kehtis ainult uues koodis. Tagasipööramine või paigaldamise segaseis oleks seadmed välja loginud. Lõik 1 kirjutab ühe väljalaske jooksul ka vana välja (1.1).
- 401 vastuse järel ei kutsu töölaud serveri väljalogimist. Seda teeb ainult nupp „Logi välja“ (1.1).
- Turvalõigu tekst kirjeldab ainult uut käitumist (1.4 ja auditi loetelu).
- Avaliku lehe link tuleb lehe enda aadressist, mitte kirjutatud domeenist. Sisselogitud omanik saab alati lingi, ka `partnerEmail`-iga päringu peale (1.3).
- Paigalduse järjekord on lõigu kaupa: lõigus 1 on hosting enne funktsioone („Paigaldus“).
- Kodu vöönd ei tule enam koduhoidjalt tagavarana. Muidu oleks välismaa töölaud võinud anda vööndi olemasolevale Eesti kodule ja öine töö oleks arvestanud teise vööndiga kui kiri. Vööndi saab uus kodu või kodu, millel pole veel ühtegi töölauda, ükskõik mis rollis (lõik 2).
- Töölaud arvutab tänase päeva ja kuu uuesti pärast seda, kui vöönd on teada (lõik 2).
- Koduhoidja kirjad, mis näitavad visiidi aega, on lõigu 2 nimekirjas.
- Hommikune teade läheb ainult kohaliku kella 7 käigus. Laiem aken oleks saatnud Eesti koduhoidjale uue teate, kui visiit lisatakse hiljem hommikul (lõik 3).
- Hiljem lisatud või ümber tõstetud visiidi meeldetuletus ootab küsimust 1. Selleks on uus väli `reminderArmedAt`. Kella 8 ajal olemas olnud visiidid saavad meeldetuletuse ka siis, kui käik jõuab ajapiirini (lõik 3).
- Meeldetuletust ei võeta pärast viga tagasi, sest kiri võis juba mõnele saajale minna (lõik 3).
- Graafikus käivad ühe koduhoidja kodud järjest. Paralleelselt käivad kodud võiksid sama koduhoidja tunni kaks korda võtta (lõik 3).
- Meeldetuletused saadetakse järjest, kuni Resendi päringupiir on teada. 5xx vastuse peale korratakse kirja ainult sama `Idempotency-Key`-ga (lõik 3).
- Lõigud 2 ja 3 nimetavad olemasolevad lähtekoodi testid, mis uuenevad, ja hoiavad töödel ahela `.timeZone()`, mida testide asendus ootab.
- Lõigu 4 nimekirjast puudusid pakkumise vastuvõtu teade koduhoidjale, töölaua hooldusvead ja soovi lõime tekst „Aeg kinnitatud“.
- `assets/js/haldus-ru.js` hoiab oma kuju, sest viis testifaili loevad seda (lõik 4).
- Lühike aadress oleks muutnud Eesti aadressi, mille esimeses osas pole numbrit. Nüüd lisatakse teine osa ainult siis, kui see on maja number (5.3).
- Kuupäeva testid kasutasid keelt `es`, mida nimekirjas pole. Nüüd testitakse abifunktsiooni otse lokaadiga (5.4).
- Garantii lause jääb, kuni Marko vastab küsimusele 5 (5.1).

---

## Lõik 1 [turva]: sessioon seadme kohta, registreerumine ei puutu sessiooni, avalik kutse ilma kirjata, piiraja võti

**Seis 9.12.2026:** ehitatud ja testitud, paigaldamata. Plaanist erineb kaks asja. Enne vana välja ülekirjutamist kirjutab `issueProviderToken` seal oleva seadme sessiooni uude kogusse, sest muidu logiks telefonis sisenemine välja sülearvuti, mis pole pärast paigaldust veel ühtegi päringut teinud. Piiraja võti (1.4) on koodis olemas, aga konstant `FORWARDED_HOPS` on 0 ja võti on terve päis nagu täna, kuni ajutine logirida on näidanud aadresside arvu mõlemal teel (küsimus 2).

### Mida koduhoidja ja pere märkavad

- Koduhoidja võib olla telefonis ja sülearvutis korraga sisse logitud. Sisselogimine ühes seadmes ei logi teist välja.
- „Logi välja“ lõpetab selle seadme sessiooni, ka serveris.
- Registreerumine e-postiga, millel on juba töölaud, käib nagu tavaline sisselogimine: postkasti tuleb sisenemiskood ja töölaud avaneb koodiga.
- Lehel `/koduomanikule` on vormi asemel jagamisplokk. „Jaga linki“ avab telefoni jagamisakna (WhatsApp, SMS) ja link jääb ekraanile koos nupuga „Kopeeri“.
- Pärast paigaldust ei pea keegi uuesti sisse logima.

### 1.1 Sessioon seadme kohta

- **Uus kogu** `providerSessions/{sha256(token)}`: `{ providerId, expiresAt, createdAt }`. Kuju on sama mis pere liikmete `portalSessions`-il (`functions/index.js:1228`, `functions/haldus.js:2932`).
- **`issueProviderToken`** (`haldus.js:1705`) loob uue sessioonidokumendi. Seda kutsuvad:
  - `issueLoginSession` (2922), kui sisenetakse koodiga (`POST /api/haldus/login/verify`, 3291, sessioon real 3336; ka äpi kest `public/app.js:400`);
  - `sendProviderMagicLink` (1724), mida kutsuvad `POST /api/haldus/magic-link` (3468), halduse „Saada sisenemislink“ ja uue tegija loomine (5972, 5981) ning avalehe link (`index.js:1448`);
  - `POST /api/haldus/signup` (3542) ainult uue töölaua puhul (1.2).
- **Üleminekurida.** Ühe väljalaske jooksul kirjutab `issueProviderToken` ka vanad väljad `providers.sessionTokenHash` ja `sessionTokenExpiresAt` nagu täna.
  - Uues koodis on vana väli ainult tagavara. Selle ülekirjutamine ei logi kedagi välja, sest iga seade leiab oma `providerSessions`-dokumendi.
  - Vana kood leiab viimati sisse loginud seadme ka siis, kui paigaldamise ajal vastab osa päringutest vana koodiga või kui Marko pöörab lõigu tagasi. Muidu kustutaks töölaud 401 vastuse peale tokeni ja seade logitaks välja.
  - Rea eemaldab eraldi koristus, kui Marko on kinnitanud, et lõiku tagasi ei pöörata.
- **Uus abifunktsioon `findProviderSession(token)`** (`haldus.js`):
  1. Loeb `providerSessions/{hash}` ja koduhoidja dokumendi. Kui sessioon on aegunud, koduhoidjat pole või tema `status` on `disabled`, tuleb `null`.
  2. Kui uut dokumenti pole, loeb vana välja nagu täna (`where('sessionTokenHash', '==', …)`, 1695). Vana sessiooni leides kirjutab ta sama räsiga `providerSessions`-dokumendi vana aegumisajaga. Seade jätkab sama tokeniga ja järgmine päring leiab juba uue dokumendi.
  - Iga töölaua päring loeb nüüd kaks dokumenti (sessioon ja koduhoidja). Täna on see üks päring.
- **`authenticateProvider`** (1690) ja **`POST /api/haldus/auth/validate`** (3658) kasutavad `findProviderSession`-it. Validate pikendab ainult selle seadme sessiooni ja kirjutab koduhoidjale `lastLoginAt`. `deletionAccount` (2991) ja kõik 36 töölaua teed lähevad läbi `authenticateProvider`-i.
- **Uus `POST /api/haldus/logout`** kustutab selle seadme sessiooni. Kui koduhoidja vanas väljas on sama räsi, kustutab ta ka vanad väljad, sest muidu tooks tagavaralugemine sessiooni tagasi.
  - Seda kutsub ainult nupp „Logi välja“ (`haldus.html:705` → `logout()` 2170) `keepalive: true`-ga enne, kui token kohalikust mälust kaob. Võrguviga väljalogimist ei takista.
  - 401 vastuse järel (`haldus.html:2007`, 2533 jt) kustutab töölaud tokeni ainult brauserist nagu täna, sest serveris pole siis midagi lõpetada. Selleks saab `logout()` parameetri või tekib teine väike funktsioon.
- **Üks abifunktsioon `endProviderSessions(providerId)`** kustutab kõik `providerSessions where providerId == …` dokumendid ja vanad väljad. Seda kutsuvad:
  - `POST /api/haldus/logout-all` (3675);
  - konto peatamine halduses `POST /api/admin/providers/update` (5997). Peatamine töötab ka ilma selleta, sest `findProviderSession` kontrollib staatust. Kustutamine hoiab ära, et uuesti avatud konto tooks vanad sessioonid tagasi;
  - konto kustutamine `deleteDeskAccount` (3119) enne koduhoidja dokumendi kustutamist (3143).
- **Kõik lugejad ja kirjutajad** (grep `sessionTokenHash|sessionTokenExpiresAt|issueProviderToken`, 9.12.2026):
  - `haldus.js` read 1695–1709, 2925, 3542, 3661–3670, 3678 ja 5997;
  - `index.js:1448` funktsiooni `sendProviderMagicLink` kaudu;
  - `functions/test/billing-handlers.test.js:95` paneb testikoduhoidjale vana välja ja jääb tagavaralugemise kaudu roheliseks;
  - `scripts/seed-demo-account.js:148` kirjutab sessiooni tellimusele, mitte koduhoidjale; `scripts/` ei kirjuta koduhoidjale sessiooni.
  - Elaniku sessioonid (`orders.sessionTokenHash`, `portalSessions`) jäävad selle lõigu ulatusest välja.
- **`firestore.rules`:** reeglites pole üldist `match /{document=**}`-i, nii et uue kogu dokumente ei saa klient lugeda ega kirjutada. Sama kehtib täna kogudele `providers` ja `portalSessions`. Reeglit muuta pole vaja.
- **Aegunud dokumendid:** neid ei loeta. Kustutamiseks sobib Firestore'i TTL-reegel välja `expiresAt` peal. See on konsooli seadistus ja Marko käik (küsimus 7).
- **Kirjaga saadetud link** on oma sessioon ja kehtib 90 päeva nagu täna. Kuna link ei asenda enam eelmist, võib postkastis olla mitu kehtivat linki. Küsimus 11 küsib, kas avamata link kehtib 30 päeva, nagu kiri ütleb. Seni jääb 90.

### 1.2 Registreerumine olemasoleva e-postiga

- `POST /api/haldus/signup` (3477): kui e-postiga on juba töölaud (`existing`, 3497–3503), ei loo kood uut koduhoidjat ega muuda olemasolevat, ei anna tokenit ega loo sessiooni.
- Kood kirjutab `loginCodes`-dokumendi nagu `login/code` (3275) ja saadab tavalise sisenemiskoodi kirja `loginCodeEmail` (2866) koduhoidja keeles. Kirjas pole linki.
- Vastus jääb samaks (`{ sent: true, codeSent: true, existing: true }`), nii et leht näitab koodivälja nagu täna (`haldus.html:2076`). Sessioon tekib alles siis, kui kood sisestatakse (`login/verify`).
- Kui koodi ei õnnestu teha, vastab käsitleja sama kolmekeelse veaga nagu `login/code` (3273), mitte lingiga.
- Pere kutsekood (`kutse`) liigub sel juhul ainult brauseri kaudu: leht hoiab seda `localStorage`-is (`haldus.html:1964`) ja seob kodu pärast koodiga sisenemist (`afterEntry`, 2113). Kui koduhoidja sisestab koodi teises seadmes, avab ta kutselingi seal uuesti.
- Uue töölaua puhul jääb kõik nagu täna: kirjas on kood ja link tokeniga ning link on uus sessioonidokument.

### 1.3 Avalik kutseleht ilma kirjata

- **`koduomanikule.html:169–193`:** vorm kaob. Asemele tuleb plokk pere äpi mustriga (`inviteBox`, `assets/js/minu/telli.js:150`):
  - nupp „Jaga linki“ kutsub `navigator.share({ text, url })`;
  - kui brauser jagamist ei toeta või jagamine katkeb, jääb link ekraanile koos nupuga „Kopeeri“ (`navigator.clipboard`);
  - link on kogu aeg ekraanil näha;
  - elemendi sees olev eestikeelne algtekst (näiteks `step1Text` real 124) muutub koos sõnastikuga.
- **Link:** `<lehe aadress>/haldus?alusta&role=cleaning&lang=<lehe keel>`. Aadress tuleb `location.origin`-ist, nii et link kolib koos domeeniga. Töölaud loeb neid parameetreid juba (`haldus.html:1886`, 1948, 1967–1970). Lingil pole kutsekoodi, seega ei seo see ühtegi kodu. Koduhoidja avab töölaua ja lisab pere kodu ise, pere saab sisenemislingi nagu täna.
- **Tekstid** (mustand, Marko kinnitab, en ja ru kirjutatakse emakeelselt; test `ru-strings.test.js:24` nõuab igale uuele võtmele vene teksti):
  - `shareTitle`: „Kutsu oma koduhoidja“ (jääb `inviteCta`);
  - `shareLead`: „Saada talle link oma telefonist. Talle on esimesed viis kodu tasuta, sulle alati.“;
  - `shareButton`: „Jaga linki“, `copyWord`: „Kopeeri“, `copiedWord`: „Kopeeritud“;
  - `shareText` (jagatava sõnumi algus): „Pane meie koristusajad SUKODA-sse, siis on need meil mõlemal telefonis. Sulle on esimesed viis kodu tasuta:“;
  - `step1Text` (praegu „Kirjuta tema e-post. Saadame talle tasuta töölaua kutse.“) → „Saada talle link oma telefonist, näiteks WhatsAppis.“
  - Kaovad `keeperEmail`, `yourEmail`, `sendInvite`, `sendingShort`, `sendError`, `sentTitle` ja `sentText`. Neid kasutab ainult see vorm.
- **`POST /api/haldus/invite-partner`** (3565): pärast lehe muutust kutsub seda ainult pere äpp lingi saamiseks (`minu.html:837`, keha `{ role, lang }`, test `minu-leht.test.js:439`). Grep 9.12.2026 leidis kaks kutsujat: `koduomanikule.html:175` ja `minu.html:837`.
  - Ilma sisselogitud kodu omanikuta vastab käsitleja 401 ning ei kirjuta ega saada midagi.
  - Sisselogitud omanik saab alati lingi, ka siis, kui päringus on `partnerEmail` (vahemällu jäänud vana leht). Kirja ei saadeta. Sisselogitud liige saab 403 nagu täna.
  - Kaovad kirjaharu (3588–3640), selle tekstid `M`, kohene sidumine olemasoleva koduhoidjaga ja `partnerInvites`-i e-posti kirje.
  - `claimPartnerInvites` (2839) jääb alles, sest Firestore'is võib olla vanu e-posti kutseid, mis ootavad sisselogimist.
  - Lingiharu (3577–3586) jääb samaks. Lähtekoodi test `haldus-core.test.js:1484` jääb roheliseks, sest rolli rida ei muutu.

### 1.4 Päringute piiraja võti

- `checkRateLimit` (`functions/lib/config.js:69`) võtab külastaja aadressi uue puhta funktsiooni `core.clientAddress(forwardedFor, hops)` kaudu. Funktsioon võtab päisest aadressi, mille lisas Google'i esiserver: `hops`-nda väärtuse päise lõpust. Koodi kommentaar ütleb, miks just see.
- `hops` on üks nimega konstant. API käib läbi Firebase Hostingu ümbersuunamise (`firebase.json`), nii et päise viimane aadress võib olla Hostingu enda oma, mitte külastaja oma. Kui võtta see, satuksid kõik külastajad ühte loendurisse ja sisselogimine jääks piirangu taha kinni.
- Konstant pannakse paika mõõtmise järgi (küsimus 2). Mõõtmine vaatab nii Hostingu kaudu kui ka otse funktsiooni aadressile tulnud päringut. Kui need annavad eri arvu aadresse, ei vali ehitaja konstanti ise ja 1.4 jääb Marko otsuseks.
- Puhas funktsioon on `haldus-core.js`-is, sest `config.js` laadib Firebase'i ja CI ei saa seda testida.
- Loendur jääb instantsi mällu. Kirju saatvatel teedel on lisaks e-posti põhine piirang Firestore'is (`rateLimits`: `login/code` 3263, `signup` 3489, `magic-link` 3455).

### Testid

Uus fail `functions/test/sessioonid.test.js`, mis kasutab sama mälupõhist Firestore'i ja käsitlejaid nagu `billing-handlers.test.js` (`makeDb`, `boot`, `call`):

- kaks seadet logivad koodiga sisse ja mõlema token kehtib;
- registreerumine olemasoleva e-postiga: vana token kehtib, `providerSessions`-isse ei tulnud dokumenti, koduhoidja dokument ei muutunud, koduhoidjate arv ei muutunud ja läks üks kiri sisenemiskoodiga, milles pole linki;
- ühe seadme väljalogimine: teise seadme token kehtib;
- `logout-all`, peatamine ja konto kustutamine lõpetavad kõik sessioonid, ka vana väljaga sessiooni; peatatud ja uuesti avatud konto vana token ei kehti;
- vana `providers.sessionTokenHash` kehtib edasi, kolib esimesel kasutusel uude kogusse sama tokeniga ja aegunud vana token ei kehti;
- üleminekurida: uus sisselogimine kirjutab ka vana välja ja teise seadme sessioon jääb kehtima;
- väljalogimine vana tokeniga ei jäta tagavaralugemisele midagi;
- `invite-partner` ilma sisselogimiseta: 401, ei ühtegi kirja ega dokumenti; sisselogitud omanik `partnerEmail`-iga saab lingi ja kirja ei lähe (asendab testi `billing-handlers.test.js:287`);
- pere kutselink seob kodu ka koduhoidjale, kellel on juba 5 kodu (otsus 2);
- `core.clientAddress`: üks aadress, mitu aadressi, tühikud, tühi päis ja liiga lühike päis (tulemus `unknown`);
- lähtekoodi test: vana välja kirjutab ainult `issueProviderToken` (üleminekurida), mitte ükski teine koht.

`/verify`: emulaatoris kaks brauserit samale töölauale, siis registreerumine sama e-postiga; leht `/koduomanikule` 390 px laiusel kolmes keeles.

### Riskid

- Seade, mis pole 90 päeva töölauda avanud, peab uuesti sisse logima nagu täna. Kolimine toimub esimesel kasutusel.
- Iga sisselogimine lisab ühe väikese dokumendi ja iga töölaua päring loeb ühe dokumendi rohkem. Ilma TTL-reeglita jäävad aegunud dokumendid alles, aga neid ei loeta.
- Vale `hops` teeb piiraja kas liiga lõdvaks või kõigile ühiseks, seepärast ootab 1.4 mõõtmist.
- Funktsioonid paigaldatakse korraga (`npm run deploy:functions`), sest sama koodi kasutavad `haldusApi`, `adminProvidersApi` ja `sendMagicLink` (`index.js`). Üleminekurida hoiab sisselogimise töös ka siis, kui osa neist on paigaldamise ajal veel vana.
- Tagasipööramisel jääb iga töölaua viimati sisse loginud seade sisse ja teised peavad uuesti sisenema nagu täna.

### Mis jääb välja

Elaniku sessioonid, seadmete loend töölaual, loendurite viimine Firestore'i. Väljalogitud seadme push-tellimus jääb alles nagu täna.

---

## Lõik 2 [aeg]: ajavöönd ja riik igal koduhoidjal, pühad riigi järgi

### Mida koduhoidja ja pere märkavad

- Madridi koduhoidja paneb visiidi kella 10:00-ks. Pere näeb äpis, kirjas ja telefoni kalendris samuti 10:00. Täna saab sellest Madridi aja järgi 09:00.
- „Täna“ ja „homme“ vahetuvad kodu kohalikul keskööl.
- Eesti pühi märgitakse ja jäetakse graafikus vahele ainult Eesti kodudes. Mujal pühi esialgu ei märgita.
- Eesti kontodel ja kodudel ei muutu midagi.

### Andmed ja kõik kirjutajad

- **`providers.timeZone`** (IANA, näiteks `Europe/Madrid`) ja **`providers.country`** (ISO-3166 kahetäheline kood või `''`). Kirjutab ainult uue töölaua loomine `POST /api/haldus/signup` (3513):
  - brauser saadab `Intl.DateTimeFormat().resolvedOptions().timeZone` (`haldus.html:2064`);
  - server kontrollib vööndit funktsiooniga `core.isTimeZone`, mis kasutab Intl-i. Vigast vööndit ei kirjutata;
  - riik tuleb funktsioonist `core.countryOfZone(zone)`: väike tabel plaani turgudele (EE, LV, FI, ES, PT, BR, US, PL, DE, UA, GB). Muu vöönd annab `''`.
  - Olemasoleva e-postiga registreerumine ja halduses loodud koduhoidja (5966) neid välju ei kirjuta. Muuta neid praegu ei saa.
- **`orders.timeZone`** ja **`orders.country`**: kodu saab need töölaualt, mis kodu loob või sellega esimesena seotakse, ükskõik mis rollis (koduhoidja, meister, lemmikloomahoidja).
  - Ühine `core.homeZonePatch(order, provider)` annab väljad ainult siis, kui kodul pole veel `timeZone`-i, kodul pole üheski rollis töölauda ja töölaual endal on `timeZone`. Olemasolevat väärtust üle ei kirjutata.
  - Nii ei saa olemasolev Eesti kodu (väljadeta) kunagi teise vööndi, kui sellega seotakse välismaa töölaud.
  - Kohad:
    1. `createHome` (2261, tellimus luuakse real 2363): töölaua „Lisa kodu“ (3851) ja `/lunasta` koodiga kodu (2603);
    2. `/lunasta` seob olemasoleva kodu (2584);
    3. pere kutselink `tieInvitedHome` (2824), tehingu sees andmetest `p`;
    4. pere valib koduhoidja `POST /api/me/providers/connect` (5325);
    5. haldus vahetab koduhoidja `POST /api/admin/assign-provider` (6002);
    6. `invite-partner`-i kirjaharu (3622) kaob lõigus 1.
  - Teisi tellimuse loojaid pole: `createHome` on ainus `orders.add` (grep 9.12.2026) ja `scripts/` ei seo tellimusi töölauaga.
- **Puuduv väli** tähendab `Europe/Tallinn` ja `EE`. Reegel `core.countryOf(x)`: kui `country` on kirjas (ka `''`), kehtib see; kui puudub ka `timeZone`, siis `EE`; muidu tabelist.
- **`core.homeZone(order)`** = `order.timeZone`, muidu `Europe/Tallinn`. **`core.homeCountry(order)`** = `countryOf(order)`. Koduhoidja vöönd kodu vööndit ei asenda. Üks reegel kehtib kirjas, äpis, töölaual ja öistes töödes (lõik 3), nii et kiri ja öine töö ei saa eri vööndit arvestada.

### Server

- **Puhtad ajafunktsioonid kolivad `index.js`-ist (48–165) `haldus-core.js`-i,** et neid saaks testida: `zoneParts(date, zone)`, `localDateTimeToIso(dateStr, timeStr, zone)`, `localDateStr(date, zone)`, `localTodayStr(zone, offsetDays, now)` ja `monthKey(iso, zone)` (praegu `tallinnMonthKey`, `haldus-core.js:1447`). Viimane parameeter on igal pool `zone = 'Europe/Tallinn'`, nii et puutumata kutsujad töötavad nagu enne.
- **`index.js`:** `tallinnParts`, `tallinnLocalDateTimeToISOString`, `formatDate` ja `formatTime` jäävad samade nimedega õhukesteks ümbristeks, mis annavad vööndi edasi. Nimed jäävad, sest need jõuavad `haldus.js`-i sõltuvustena (`index.js:1887`) ja testide asendus (`billing-handlers.test.js:102`) annab neid samade nimedega.
- **`haldus.js`:** `todayTallinnStr` (87) ja `tallinnDateStr` (93) saavad vööndi parameetri. `formatWhen` (496) ja pere kirjad `timeBox` (533), `visitEmail` (597) ning `scheduleEmail` (659) näitavad aega kodu vööndis (`core.homeZone(order)`).
- **Koduhoidja kirjad, mis näitavad visiidi aega,** näitavad seda samuti kodu vööndis: `awayProviderEmail` (743), lillede meeldetuletus (914–920), uus soov (1007, 1034–1036), soovi lõime tekst (1930–1932) ja pakkumise vastuvõtt (5861).
- **Kuupäev ja kellaaeg muutuvad hetkeks kodu vööndis** järgmistes kohtades:
  - `syncSchedule` (1283–1284, 1290, 1302, 1313);
  - eemalolekud (1603–1604, 1633, 1671);
  - `createHome`-i ühekordne visiit (2308);
  - töölaua visiidid (4110, 4157);
  - soovi kinnitamine ja uue aja pakkumine (4296, 4341);
  - soovi automaatne paigutus (4990);
  - pere soovid (5509, 5568);
  - hommikune teade (6062–6064) koduhoidja vööndis;
  - töölaua andmevahemik `GET /api/haldus/me` (3709–3710) koduhoidja vööndis.
- **`.ics`** (`index.js:860`) jääb muutmata, sest fail kirjeldab juba õiget hetke. Google'i kalendri link kasutab UTC-d (`haldus.js:545`).
- **Pühad:** `core.holidayName(dateStr, country)` annab Eesti püha ainult siis, kui riik on `EE` (puuduv riik tähendab `EE`). Kutsujad: `syncSchedule` (1311) kodu riigiga ja `canAutoPlaceVisit` (`haldus-core.js:1546`) uue parameetriga `country`.
- **API:**
  - `serializeProvider` (1731) lisab `timeZone` ja `country`;
  - `GET /api/haldus/me` lisab igale kliendile `country` (lõik 5 vajab seda);
  - pere `GET /api/me` (`index.js:1520`) lisab `order.timeZone` ja `order.country` funktsioonidest `homeZone` ja `homeCountry`.

### Kliendid

- **`assets/js/main.js`:** uus `SUKODA_TIME.useZone(zone)` seab mooduli muutuja. Kõik vaikeväärtused (`getDateString`, `getDateParts`, `getYearMonth`, `formatDate`, `formatTime`, `tallinnDateTimeToIso`) loevad seda. Alguses on see `Europe/Tallinn`.
- **`assets/js/kuupaev.mjs`:** `formatUpcoming` ja `formatRecord` saavad valikulise `timeZone`-i, vaikimisi Tallinn. `main.js` annab neile praeguse vööndi. Päev kujul `YYYY-MM-DD` loetakse keskpäevaks UTC järgi (`asDate`, rida 10). See on sama kalendripäev vööndites UTC−11 kuni UTC+11, seega kõigil plaani turgudel.
- **Töölaud** (`haldus.html`, `loadData` 2000): pärast `/api/haldus/me` vastust `T().useZone(d.provider.timeZone)` ja seejärel arvutatakse uuesti `todayStr` ja `calMonth`, sest `init` seab need enne, kui vöönd on teada (1954–1955). Pühad (1853, 2282) näidatakse ainult siis, kui `provider.country` on `EE` või puudub.
- **Pere äpp** (`minu.html`): pärast `/api/me` vastust `useZone(order.timeZone)`. `todayStr()` (546) kasutab `SUKODA_TIME.getDateString()`.

### Testid (`functions/test/haldus-core.test.js`, `functions/test/kuupaev.test.js`, handler'i test `billing-handlers.test.js`-i rakmes)

- 10:00 Madridis 15.12.2026 on `09:00Z` ja 15.07.2026 on `08:00Z`. `.ics` sellele hetkele annab `DTSTART;TZID=Europe/Tallinn:20261215T110000`, mis on Madridis 10:00.
- `America/Sao_Paulo` ja `America/New_York`: `localTodayStr` vahetub kohalikul keskööl. New Yorgi suveaja vahetused (8.03.2026 ja 1.11.2026) annavad olematu ja kahekordse kellaaja korral sama vastuse nagu Tallinna oma praegu.
- Tallinna väljund ei muutu: vanad `tallinnParts` ja `tallinnLocalDateTimeToISOString` ning uued funktsioonid annavad aasta iga päeva ja iga poole tunni kohta (ka 29.03 ja 25.10) samad vastused.
- Eesti püha jätab vahele ainult Eesti kodu visiidi: 24.12 graafik Eesti kodus jääb vahele, Hispaania kodus tuleb visiit.
- `countryOf`: puuduv väli annab `EE`, `''` jääb `''`, `Europe/Madrid` annab `ES` ja tundmatu vöönd `''`. `isTimeZone`: `Europe/Madrid` sobib, `Mars/Base` ja `''` ei sobi.
- `homeZonePatch`: uus kodu saab Madridi töölaualt vööndi; Eesti kodu, millel on juba koduhoidja, ei saa Madridi meistrilt midagi; vööndita töölaud ei anna midagi.
- Handler'i test: Madridi töölaud lisab kodu (`POST /api/haldus/customers`) ja tellimusel on `timeZone: 'Europe/Madrid'`; Eesti töölaua kodul seda välja pole.
- Lähtekoodi test: iga koht `haldus.js`-is, mis kirjutab tellimusele `providerId`, `[orderField]` või `[catDef.orderField]` töölaua id-ga, kutsub `homeZonePatch`-i.
- Olemasolev lähtekoodi test `haldus-core.test.js:387` kontrollib, et `syncSchedule` loeb visiite alates Tallinna keskööst. See uueneb sama lubadusega kodu vööndis (kodu kohalik kesköö, mitte UTC).
- `kuupaev.test.js`: olemasolevad testid jäävad muutmata, lisandub sama hetk Madridi ja New Yorgi vööndis.
- Lähtekoodi test loeb `haldus.js`-is kohad, kus hetk arvutatakse ilma vööndita. See arv võib ainult langeda.

### Riskid

- Kutsekohti on umbes 30 ja vale vöönd annab tunnise vea. Kaitseb ühine `homeZone`, lähtekoodi loendur ja Tallinna võrdlustest.
- Koduhoidja, kes registreerub reisil olles, saab vale vööndi. Töölaual seda veel muuta ei saa, haldus saab välja Firestore'is parandada.
- Töölaud näitab kõiki aegu koduhoidja vööndis. Kui välismaa töölaud seotakse olemasoleva Eesti koduga, näeb ta selle kodu aegu oma vööndis. Selliseid seoseid täna pole. Aegade näitamine iga kodu enda vööndis jääb välja.

### Mis jääb välja

Öised tööd kohaliku aja järgi (lõik 3), valuuta, nädala algus, 12 tunni kell, vööndi muutmine töölaual, teiste riikide pühad.

---

## Lõik 3 [ood]: öised tööd iga tund, lehekülgede kaupa ja iga kodu kohaliku aja järgi

### Mida koduhoidja ja pere märkavad

- Pere saab meeldetuletuse visiidile eelneval päeval kella 8 paiku kodu kohaliku aja järgi, nagu Eestis täna.
- Enne kella 8 algava visiidi meeldetuletus tuleb visiidile eelneval päeval. Täna tuleb see kaks päeva varem sõnaga „homme“.
- Kui Marko vastab küsimusele 1 jah: visiit, mis lisatakse või tõstetakse homseks pärast kella 8, saab meeldetuletuse järgmise tunni jooksul, kõige hiljem kella 21-ni. Kuni vastuseta jääb selline visiit meeldetuletuseta nagu täna.
- Koduhoidja hommikune teade tuleb tema kohaliku kella 7 käigus nagu täna.
- Graafiku visiidid luuakse iga kodu kohta kord päevas pärast kohalikku kella 7.
- Kui töö jõuab ajapiirini, jätkab järgmise tunni töö sealt. Keegi ei saa sama kirja kaks korda.

### Meeldetuletused: `sendVisitReminders` (`functions/index.js:776`)

- Ajakava `0 * * * *` ja `timeoutSeconds: 540` (täna vaikimisi 60 s). `.timeZone('Europe/Tallinn')` jääb ahelasse: täistund on igas täistunni vööndis sama ja testide asendus (`billing-handlers.test.js:90`) ootab just ahelat `schedule().timeZone().onRun()`.
- Päring: `bookings where status == 'scheduled' and reminderSent == false and scheduledAt in [now, now + 40 h]`. Olemasolev indeks on `status, reminderSent, scheduledAt`. 40 tundi katab iga vööndi homse päeva.
- Uus väli **`bookings.reminderArmedAt`**: hetk, millest alates visiit ootab meeldetuletust. Selle kirjutab iga koht, mis kirjutab `reminderSent: false` (grep 9.12.2026): `createVisit` (`haldus.js:1259`), `rescheduleVisit` (1382), eemaloleku lõpus taastatud visiit (1511), Cal.com-i uus ja ümber tõstetud visiit (`index.js:640`, 737) ja pere ümberajastus (`index.js:1812`). `rescheduleVisit` ja pere ümberajastus kirjutavad selle igal ümbertõstmisel, ka siis, kui `reminderSent` ei muutu (alla 48 tunni, 1368 ja `index.js:1812`). Muidu saaks pärast kella 8 homseks tõstetud visiit, mis polnud veel meeldetuletust saanud, selle täna, kuigi tänane töö seda ei saada. Kahel neist pole täna `rescheduledAt`-i, seepärast ei sobi selleks `createdAt` ega `rescheduledAt`. Enne paigaldust tehtud visiidil välja pole: siis kehtib `rescheduledAt` või `createdAt`, nii et paigalduspäeval pärast kella 8 lisatud visiit ei saa meeldetuletust. Kui pole ka neid, on visiit vana.
- Puhas `core.reminderDue({ visitMs, zone, nowMs, armedMs, late })`:
  - visiidi kohalik kuupäev on kodu kohalik homne päev ja kohalik kell on 8:00–20:59;
  - kui `armedMs` on pärast tänast kohalikku kella 8 ja `late` on `false`, pole visiit ajaline;
  - `late` on üks konstant, Marko vastus küsimusele 1. Kuni vastuseta on see `false` ja meeldetuletuse saavad samad visiidid mis täna;
  - visiit, mis oli kella 8 ajal olemas, saab meeldetuletuse ka siis, kui kella 8 käik jõuab ajapiirini, sest järgmine tund jätkab.
- Vöönd tuleb kodust: tellimus loetakse nagu täna ja vöönd tuleb funktsioonist `homeZone(order)`.
- Järjekord ühe visiidi kohta:
  1. tellimus ja koduhoidja loetakse enne. Lugemisviga jätab visiidi järgmisele tunnile;
  2. visiit võetakse tehinguga: `reminderSent` muutub `false`-st `true`-ks ainult siis, kui visiit on endiselt `scheduled` sama `scheduledAt`-iga. Pub/Sub võib töö harva kaks korda käivitada ja tehing hoiab ära topeltkirja;
  3. alles siis saadetakse kiri ja push.
  - Viga pärast võtmist märget tagasi ei muuda. `notifyOrder` (`haldus.js:1075`) saadab saajatele järjest ja kiri võis mõnele juba minna, nii et kordus teeks teise kirja. Instants, mis sureb võtmise ja saatmise vahel, jätab selle meeldetuletuse saatmata ja logis on rida.
- Visiidid saadetakse järjest. Resendi päringupiir on konto seadistus (Resendi dokumentatsiooni järgi vaikimisi 2 päringut sekundis) ja kodul on 1–3 saajat. Kui Marko on piiri tõstnud (küsimus 12), saab samaaegsuse tõsta ühe konstandiga. Pärast 480 sekundit uusi visiite ei alustata.

### Graafik ja hommikune teade: `generateScheduledVisits` (`functions/haldus.js:6106`)

- Ajakava `0 * * * *`, `.timeZone(...)` jääb ahelasse nagu meeldetuletustel. Nimi jääb, nii et paigaldus ei kustuta ega loo tööd.
- Kodud loetakse lehekülgede kaupa: `orders where schedule.active == true`, `orderBy(documentId)`, 200 kaupa, `.select('status', 'pausedAt', 'timeZone', 'scheduleRunFor', 'providerId', 'schedule.providerId')`.
- Puhas `core.scheduleDue({ zone, lastRunFor, nowMs })`: kodu on ajaline, kui selle kohalik tänane päev on veel tegemata (`scheduleRunFor < localToday`) ja kohalik kell on vähemalt 7. Vöönd on `homeZone(order)`, sama reegel nagu kirjades.
- Iga ajaline kodu loetakse enne sünkimist uuesti (nagu täna, 6124), siis tulevad `syncSchedule`, kiri ja märge `scheduleRunFor = localToday`. Märge ei muuda `updatedAt`-i. Vea korral märget ei tule ja järgmine tund proovib uuesti. Topeltvisiite ei teki, sest `syncSchedule` jätab olemasolevad kuupäevad vahele (`have`, 1295–1303).
- Korraga käib kuni 5 koduhoidjat, ühe koduhoidja kodud käivad järjest (rühmitus `schedule.providerId || providerId` järgi). Muidu võiksid kaks sama koduhoidja kodu samal ajal vaba aega kontrollida (`findConflicts`, 1170) ja mõlemad sama tunni võtta. Pärast 480 sekundit uusi koduhoidjaid ei alustata. Graafiku kirju tuleb harva (ainult uute visiitide kohta) ja Resendi 429 vastuse katab kirja kordus.
- Pühade kokkuvõte läheb käigu lõpus koduhoidjatele, kelle kodusid käik puudutas. `holidayNoticesSent` hoiab ära korduse nagu täna.
- **Hommikune teade** käib samas käigus ja algab enne kodude lugemist nagu täna:
  - päring `bookings where status in [scheduled, confirmed] and scheduledAt in [now − 8 h, now + 17 h]` (olemasolev indeks `status, scheduledAt`);
  - visiidid rühmitatakse koduhoidja kaupa. Iga koduhoidja kohta arvutatakse tema kohalik tänane päev ja visiitide kuupäevad tema vööndis. `core.morningRecipients(visits, today)` jääb samaks koos testiga (`haldus-core.test.js:351`);
  - puhas `core.morningDue({ zone, morningPushFor, nowMs })`: koduhoidja kohalik tund on 7 ja tänast teadet pole veel saadetud. Ainult tund 7, sest laiem aken saadaks teate ka koduhoidjale, kelle esimene tänane visiit lisati hiljem hommikul. Täna seda ei juhtu.
- **Lugemiste hind:** iga tund loetakse kõik aktiivse graafikuga kodud (ainult valitud väljad) ja umbes ööpäev visiite. 1 000 koduhoidjaga on see umbes 350 000 lugemist päevas (alla 0,25 $). 10 000 koduhoidjaga on see umbes 3,5 miljonit (umbes 2 $ päevas). Kui hind hakkab loeb, tuleb väli `scheduleNextRunAt` koos indeksiga. Praegu tähendaks see lisakirjutajat igale graafiku salvestusele (küsimus 9).
- **Olemasolevad lähtekoodi testid** (`haldus-core.test.js:361–405`) uuenevad samade lubadustega: push algab enne kodude lugemist ega oota tsüklit, iga kodu loetakse enne sünkimist uuesti, `syncSchedule` loeb visiite alates kodu kohalikust keskööst ja töö ajapiir on 540 s.

### Muud kindla kellaajaga tööd

- `sendFlowerOrders` (09:00 Tallinna aja järgi, `haldus.js:6155`): pärast lõiku 5 on lilled ainult Eesti kodudes, seega jääb see Tallinna aja peale.
- `sendMaintenanceReminders` (esmaspäeval 08:00 Tallinna aja järgi, 6162) saadab kirja perele ning kirja ja push-teate koduhoidjale. Madridis on see kell 07:00 ja sobib. Ameerikas tuleks push öösel, seega tuleb see töö enne USA-d ja Brasiiliat kohaliku aja peale viia (loetelus „Mis jääb tegemata“, küsimus 8).
- Cal.com-i vana voog (`cal-service.js:183`, `index.js:1098`) on Eesti vana tellimisvoog ja jääb.

### Kirja kordus

- `sendEmail` (`index.js:296`) proovib kirja uuesti, kui Resend vastab 429: kaks lisakatset 1 ja 3 sekundi järel. 429 tähendab, et kirja ei võetud vastu.
- 5xx vastuse korral võis kiri juba minna. Seda korratakse ainult sama `Idempotency-Key` päisega. Paigaldatud SDK on `resend@2.1.0`. Ehitaja kontrollib, kas see võtme edasi annab. Kui ei anna, jääb 5xx kordamata ja SDK uuendus on eraldi töö.
- Pärast katseid kirjutab `sendEmail` `mail`-dokumendi nagu täna ja lisab `attempts`.
- Hilisemat korduskäiku `mail`-dokumentidele ei tule. Sisenemiskood aegub 10 minutiga ja pärast visiiti saabunud meeldetuletus on vale, seega vajaks iga kiri liiki ja tähtaega. Loetelus „Mis jääb tegemata“.

### Indeksid

Uusi liitindekseid pole vaja, sest päringud kasutavad olemasolevaid. Üks võrdsus koos `orderBy(documentId)`-ga töötab üksiku välja indeksiga. Kui emulaator või tootmine siiski indeksit küsib, läheb see faili `firestore.indexes.json` ja paigaldatakse enne funktsioone.

### Testid (`functions/test/haldus-core.test.js`, puhas loogika ja lähtekoodi kuju)

- `reminderDue` Madridis, São Paulos, New Yorgis ja Tallinnas: homme kell 10:00 algav visiit, mis oli kella 8 ajal olemas, on ajaline kohalikust 08:00-st kuni 20:59-ni. Ülehomne ja tänane visiit ei ole ajaline.
- Tallinnas homme 07:00 algav visiit saab meeldetuletuse täna kell 8, mitte eile.
- Pärast kella 8 lisatud, ümber tõstetud või taastatud visiit: `late: false` korral pole ajaline, `late: true` korral on ajaline kuni 20:59-ni. Puuduva `reminderArmedAt`-i asemel kehtib `rescheduledAt` või `createdAt`.
- `scheduleDue`: kohalikul kellal 06:59 ei, 07:00 jah, samal päeval teist korda ei. São Paulo kodu on ajaline ka siis, kui Tallinnas on juba järgmine päev.
- `morningDue`: kohalikul kellal 06:59 ei, 07:00 ja 07:59 jah, 08:00 ei, samal päeval teist korda ei.
- Ajapiir: simulatsioonis on 1 000 kodu ja aeg saab otsa 400 järel. Järgmine tund teeb ülejäänud ja iga kodu tehakse täpselt üks kord. Meeldetuletustega samamoodi: iga visiit saab ühe kirja.
- Rühmitus: ühe koduhoidja kodud on samas rühmas ja käivad järjest.
- Kirja kordus: puhas `core.mailRetry({ status, idempotent })` annab 429 korral jah, 5xx korral ainult võtmega jah ja 4xx korral ei.
- Lähtekoodi test: mõlemal tööl on `timeoutSeconds: 540`, ajakava `0 * * * *` ja `.timeZone(`. Meeldetuletuse tehing kirjutab `reminderSent: true` enne `sendVisitNotification`-it ja ükski haru ei kirjuta pärast seda `reminderSent: false`. Iga `reminderSent: false` kirjutis failides `haldus.js` ja `index.js` kirjutab kõrvale `reminderArmedAt`-i.

`/verify` emulaatoris: Madridi ja Tallinna kodu, kaks järjestikust käiku. Teine käik ei saada midagi. Tallinna kodu meeldetuletuse ja graafiku väljund on sama mis vana töö oma.

### Riskid

- Topeltkäivitus: tehing ja märked (`reminderSent`, `scheduleRunFor`, `morningPushFor`).
- Instants, mis sureb meeldetuletuse võtmise ja saatmise vahel, jätab selle saatmata. Valik on teadlik: pigem üks puuduv kui kaks kirja.
- Resendi piirang: järjest saatmine, kordus 429 vastuse korral.
- Lugemiste hind kasvab kodude arvuga, vt eespool.

### Mis jääb välja

Hoolduse meeldetuletuste töö kohaliku aja järgi, `mail`-dokumentide korduskäik, `scheduleNextRunAt`, samaaegne meeldetuletuste saatmine.

---

## Lõik 4 [keel]: üks keelte nimekiri, keel brauserist, koduhoidja kirjad tema keeles, üks paarsuse test

### Mida koduhoidja ja pere märkavad

- Esimene keel, mida külastaja näeb, tuleb sellises järjekorras: varem valitud keel, siis lingi `?lang`, siis Eesti ajavööndis eesti keel, siis brauseri esimene keel, mis on nimekirjas, ja lõpuks inglise keel. Eestis jääb kõik nagu täna (küsimus 3).
- Koduhoidja saab kõik oma kirjad ja teated oma töölaua keeles, ka vene ja inglise keeles.
- Pere veateated ja sisenemislink tulevad ka vene keeles.
- Hispaania keelt selles lõigus ei lisata.

### Üks keelte nimekiri

- **Uus fail `functions/lib/keeled.js`** (CommonJS nagu `qr.js`):
  - `LANGUAGES = [{ code: 'et', name: 'Eesti', locale: 'et-EE' }, { code: 'en', name: 'English', locale: 'en-GB' }, { code: 'ru', name: 'Русский', locale: 'ru-RU' }]`;
  - `CODES`, `localeOf(code)` ja `firstLanguage({ stored, url, browser, timeZone })`.
  - Faili alguses on kommentaar: uus keel on üks rida siia ja üks sõnastikufail iga pinna kohta. Töölaual on see `assets/js/haldus-<kood>.js` nagu `haldus-ru.js`; lisaks pere äpp, avalehed, kirjade `T` failis `haldus.js` ja kataloogid failis `haldus-core.js`.
- **Server:** `haldus-core.js` `LANGS` (11) tuleb nimekirjast. `langOf` (17) ja `pick` (27) kontrollivad `CODES`-i. Tagavarakeel on endiselt `et`.
- **Lehed:**
  - Vite'i olemasolev teisendus (`vite.config.js`, `qrForBrowser`) laieneb `keeled.js`-ile.
  - `main.js` impordib nimekirja ning seab `window.SUKODA_LANGS` ja `window.SUKODA_FIRST_LANG()` enne `Alpine.start()`-i. Lehtede sisemised skriptid loevad neid siis, kui Alpine komponendi loob.
  - Nimekirja loevad kõik valijad ja lubatud keelte kontrollid: `haldus.html` (1905, 1950, 2731), `minu.html` (44, 46, 375), `lunasta.html` (120–124), `index.html` (319–322), `koduomanikule.html` (257–260), `404.html` (75–78), `assets/js/kaart.js:31`, `privaatsus.html:24` ja `tingimused.html:24`.
  - HTML-i kirjutatud keelenupud (`index.html:92` ja 286, `koduomanikule.html:64` ja 224, `404.html:31`, `kaart.html:41`) tulevad `x-for`-iga nimekirjast.
- **`public/app.js`** (13–14, 148, 474) ning `public/app.html` ja `public/too.html` ei käi läbi Vite'i. Need hoiavad nimekirja koopiat ja test kontrollib, et koopia võrdub `keeled.js`-iga.
- **`kuupaev.mjs`:** `LOCALES` (6) tuleb nimekirjast.
- **Töölaua ühendus** (`haldus.html:1940–1944`) muutub üldiseks: tsükkel üle keelte loeb `window.SUKODA_HALDUS_LANG = { ru: {…} }`.
  - `assets/js/haldus-ru.js` jääb kujule `export const haldusRu = {…}` ja lõpuplokiga `if (typeof window !== 'undefined') {…}`. Lõpuplokk paneb sõnastiku `window.SUKODA_HALDUS_LANG.ru` alla.
  - Kuju jääb, sest viis testifaili loevad seda faili just nii: `ui-words.test.js:21`, `ru-strings.test.js:35` ja 45, `minu-strings.test.js:113`, `haldus-konto.test.js:28` ja `haldus-core.test.js:55`.
- `functions/lib/i18n.js` jääb puutumata, sest keegi ei impordi seda. `hreflang` ja domeen jäävad samuti nagu on.

### Koduhoidja kirjad tema keeles (`core.langOf(provider)`)

Täna on eesti keeles 12 kirja ja 3 push-teadet:

1. `awayProviderEmail` (739);
2. `cleanerFlowersReminderEmail` (910) ja selle push (938). Lilled jäävad Eestisse, aga Eestis on ka venekeelseid koduhoidjaid;
3. `providerMagicLinkEmail` (998);
4. `providerNewRequestEmail` (1005) ja selle push (1028);
5. `providerDigestEmail` (1050) koos põhjusega „aeg on juba võetud“ (1318);
6. `requestMessageEmail` koduhoidja poolel (2042), kutsujad 5789 ja 5862;
7. `planActivatedEmail` (2147);
8. `planEndedEmail` (2160);
9. `planInvoiceEmail` (2172);
10. `inviteProviderEmail` (2514);
11. kiri tühistatud soovi kohta (5806);
12. teade, kui pere võtab pakutud aja vastu (5861–5864): kirja sisu „Aeg sobib: …“ ja push on eesti keeles ning kuupäev on eesti kujul, kuigi push-teate keeleväli on juba koduhoidja oma.

- `providerWrap` (990) saab parameetri `lang` ja nupu teksti selles keeles.
- Töölaua hooldustööde vead tulevad koduhoidja keeles: `applyMaintenanceAction` töölaua poolel (3970) saab `lang: 'et'` asemel `langOf(provider)`.
- Kiri SUKODA-le aadressil tere@sukoda.ee (3530–3537) jääb eesti keelde.
- en ja ru tekstid kirjutatakse emakeelselt (`portal-html.mdc`) ja Marko vaatab need üle.

### Elaniku kahekeelsed tekstid

- Kõik kahekeelsed ja eestikeelsed tekstid, mida pere näeb, saavad kolm keelt ja lähevad kodu keeles (`langOf(order)`):
  - 13 veateadet `haldus.js`-is (5234–5802);
  - `applyMaintenanceAction` (4588) pere poolel (5201). Täna saab venekeelne pere eestikeelse vea, sest `et = lang !== 'en'`;
  - soovi lõime tekst „Aeg kinnitatud: …“ (1932), mis kirjutatakse lõime, kui koduhoidja aja kinnitab, ja mida pere näeb äpis;
  - sisenemislingi kiri `index.js`-is (1382–1401).
- `mailLang` (4657) ei kutsu keegi, seda ei tõlgita.
- Vana päringuvorm `estateInquiry` on eemaldatud (küsimus 6).

### Üks paarsuse test (`functions/test/keeled.test.js`)

- Iga nimekirja keele kohta peale `et` kontrollib test, et võtmed ja `{kohatäited}` on samad:
  - töölaua `COPY` koos failiga `haldus-<kood>.js` (praegu `minu-strings.test.js:104`);
  - pere sõnastik `assets/js/minu/*.js` ja `public/assets/js/minu/kodu.js` (praegu `minu-strings.test.js:63`);
  - lehtede `index.html`, `koduomanikule.html`, `lunasta.html` ja `404.html` sõnastikud (praegu `ru-strings.test.js:24` ainult kahel lehel);
  - kirjade `T` (`ru-strings.test.js:10`);
  - kataloogid `SERVICE_CATALOGUE`, `MAINTENANCE_CATALOGUE`, `DOCUMENT_CATEGORIES`, `TIME_WINDOWS` ja `PROVIDER_PLANS`.
- Vene grammatika testid (`ru-strings.test.js:34`, 51, 58, 72) ja `minu-strings.test.js` muud testid jäävad. Kui uus test asendab vana, kontrollib ta vähemalt sama, mida vana.
- Kui test leiab tänastes tekstides erinevaid kohatäiteid, lähevad need alguses lubatud loetellu, mis võib ainult lüheneda. Tekstiparandused on Marko otsus.
- **`ui-lint` reegel `noRuCore`** (`scripts/ui-lint.js:48`): muster ehitatakse nimekirjast, nii et kataloogi kirjel peab olema iga keel peale `et` ja `en`. Praeguse nimekirjaga on muster sama ja loendurid ei muutu. Nimi jääb, et `ui-lint.baseline.json` ei muutuks.

### Testid

- `firstLanguage` tabel: salvestatud keel võidab lingi oma, link võidab vööndi. Tallinna vööndis tuleb `et` ka inglise brauseriga. `ru-RU` brauser Riias annab `ru`, `es-ES` brauser Madridis `en` ja tühi sisend `en`.
- `langOf('es')` annab `et`, kuni nimekirjas `es`-i pole.
- 12 kirja ja 3 push-teadet: igas keeles on teema ja sisu ilma teise keele sõnadeta.
- `applyMaintenanceAction` vene keeles annab vene vea.

### Riskid

- Lehtede algus sõltub sellest, et `main.js` seab nimekirja enne Alpine'i. Selle kontrolliks on olemas test „Alpine starts after the portal dictionary is merged“ (`minu-strings.test.js:57`), lisandub sama kontroll teistele lehtedele.
- Eesti kasutaja, kes avab lehe esimest korda välismaal uues seadmes, näeb esimesena brauseri keelt või inglise keelt. Keelevalik on igal lehel ja jääb meelde (küsimus 3).
- Kirjade en ja ru tekstid vajavad Marko ülevaatust enne paigaldust.

### Mis jääb välja

Hispaania tekstid, keelekaustad ja `hreflang`, pere kirja keele valimine koduhoidja keelest eraldi (auk 3), sõnade valik igas keeles (kasvuplaani punkt 6).

---

## Lõik 5 [koht]: kontsjerži jäänused peitu väljaspool Eestit, neutraalsed kohahoidjad, maja number jääb, kuupäev keele mustriga

**Seis 9.12.2026:** ehitatud ja testitud, paigaldamata. Plaanist erineb neli asja. Registreerumine näitab ametite kiipe ka siis, kui brauser vööndit ei näita (UTC), sest server ei kirjuta siis vööndit ja töölaud jääb Eesti töölauaks. Kutselink, mis annab rolli ette (`?role=`), seab selle rolli ka väljaspool Eestit, sest rolli valis pere. Töölaua lisateenuste vaikevalik jäi samaks: väljaspool Eestit ei anna server kataloogis lilli, nii et lillerida ei tule ka vaikevalikuga. Hinnanäidised on kolmes võtmes (`pricePh`, `cleanPricePh`, `ownPricePh`), sest eestikeelsed näidised 45 €, 65 € ja 20 € jäävad samaks. Garantii lause jääb kõigile, kuni Marko vastab küsimusele 5.

**Ülevaatus 9.12.2026** parandas kaks asja. Väljaspool Eestit ei jää Kodu ekraan kaardile „Kolm asja enne esimest visiiti“ kinni, kui voodipesu ja sissepääs on kirjas, sest lillevälja seal pole. Brasiilia aadress hoiab maja numbri ka siis, kui linnaosa tuleb samas osas kriipsu järel: „Av. Paulista, 1578 - Bela Vista“ annab „Av. Paulista, 1578“. Lahtised tekstid on küsimuses 13.

### Mida koduhoidja ja pere märkavad

- Väljaspool Eestit ei näe pere lilli, lilleeelistust ega Põhjamaa hooldustöid, ja registreerumine ei küsi ametit.
- Kohahoidjad ja näidised ei ole inglise ja vene keeles Eesti omad.
- Lühike aadress hoiab maja numbri: „Calle de Alcalá, 45“.
- Eesti töölauad ja kodud näevad kõike nagu täna. Erand on inglise- ja venekeelse töölaua näidistekst (5.2).

### 5.1 Kontsjerži jäänused (riik `homeCountry(order)` või `countryOf(provider)` ei ole `EE`)

- **Lilled pere äpis:** server ei pane teenust `flowers` kataloogi, kui kodu riik pole `EE`. Seda teevad `GET /api/me/extras` (5080, lillede tee 5154) ja töölaua kataloog `GET /api/haldus/me` (3786). Siis on `serviceById('flowers')` tühi ja Kodu ekraani lillerida (`assets/js/minu/minu.js:232–238`) kaob ise.
- **Lilleeelistus** kodu andmetes (`minu.html:126`, töölaual `haldus.html:1927`) on peidus, kui kodu riik pole `EE`. Töölaud loeb kodu riigi väljast `customers[].country` (lõik 2). Töölaua lisateenuste vaikevalik (`haldus.html:1881`) ei sisalda väljaspool Eestit `flowers`-it.
- **Garantii lause** sissepääsu vihjes (`minu.js:77`, `pfAccessHint`) on kõigil peredel, ka Eestis. Arco ja garantii on 23.11.2026 otsusega kehtetud. Lause muutub alles Marko vastusega küsimusele 5. Seni jääb see kõigile nagu täna.
- **Põhjamaa hooldustööd** (`haldus-core.js:1091–1106`): `floor-heating`, `heat-pump`, `gutters`, `chimney`, `warranty-inspection` ja `sealant-check` saavad märke `countries: ['EE']`. `core.maintenanceCatalogueFor(country)` filtreerib neid kõigis kohtades, mis kataloogi välja annavad: töölaud (3799) ning pere soovitused (4561).
- **Registreerumine** ei küsi ametit, kui `core.countryOfZone(brauseri vöönd)` pole `EE`. Ametite kiibid (`haldus.html:66–71`) on siis peidus ja `services` on `['cleaning']`. Oma teenuse rida jääb.
- `index.html` ja `koduomanikule.html` jäävad Eesti tekstiga, sest need kolivad koos domeeniga (loetelus „Mis jääb tegemata“).

### 5.2 Kohahoidjad sõnastikust

- **`haldus.html`:**
  - `+372 5555 5555` (968) muutub võtmeks `phonePh`;
  - `Kristiine, Kesklinn` (730) muutub võtmeks `districtsPh`;
  - `areaPh` (1390) on inglise keeles „Tallinn, Viimsi“ ja saab neutraalse teksti; vene variant `haldus-ru.js`-is vaadatakse üle.
  - Hinnad `45 €`, `65 €`, `20 €` (609, 621, 919, 1022, 1191, 1311) ja `priceNotePh` (1822) jäävad, sest valuuta pole selle lõigu teema. Need liiguvad võtmesse `pricePh`, et hispaania keel saaks oma.
- **`assets/js/minu/minu.js:474`:** `+372 …` muutub võtmeks `phonePh`.
- `et` jääb tänaseks. `en` ja `ru` saavad neutraalse teksti, näiteks „Phone number“ ja „Номер телефона“. Seda näeb ka Eesti inglise- ja venekeelne koduhoidja. Mustandid kinnitab Marko.

### 5.3 Lühike aadress

- `core.shortAddress(address)` võtab esimese komaga eraldatud osa nagu täna. Kui esimeses osas pole numbrit ja teine osa on ainult maja number (näiteks „45“ või „12B“), lisab ta selle. Postiindeksiga osa („12618 Tallinn“) ei lisata, nii et Eesti aadressi lühike kuju ei muutu.
- Funktsioon on väikeses failis `functions/lib/aadress.js` (CommonJS), mille `haldus-core.js` edasi ekspordib ja mille brauser saab sama Vite'i teisenduse kaudu.
- Kutsujad: töölaua `streetTitle` (`haldus.html:2763`) ja pere äpi `homeTitle` (`minu.html:1875`). Grep 9.12.2026 teisi kohti ei leidnud.
- Testid: „Calle de Alcalá, 45, 2º“ annab „Calle de Alcalá, 45“, „Rua Augusta, 1200“ jääb samaks, „Pärnu mnt 12, Tallinn“ annab „Pärnu mnt 12“, „Kase 5-3, Viimsi“ annab „Kase 5-3“, „Kesklinn, Tallinn“ annab „Kesklinn“ ja „Mustamäe, 12618 Tallinn“ annab „Mustamäe“ nagu täna.

### 5.4 Kuupäev keele enda mustriga

- `assets/js/kuupaev.mjs`: keeltes `et`, `en` ja `ru` jääb käsitsi ehitatud kuju (36) baitideni samaks.
- Uus puhas abifunktsioon `dayLabel(date, locale, zone)` ehitab teksti Intl-i enda mustrist (`formatToParts` koos vahemärkidega). `formatUpcoming` kasutab seda iga keele jaoks, mis tuleb nimekirja hiljem.
- Testid kutsuvad abifunktsiooni otse lokaadiga, sest `es` ja `pt` pole veel nimekirjas: `es-ES` annab „vie, 11 de diciembre“ ja `pt-BR` „sex., 11 de dezembro“ (Node 22, kontrollitud 9.12.2026). `formatRecord` annab juba praegu „11 de diciembre de 2026“.
- Nädala algus ja 12 tunni kell jäävad tegemata (USA hiljem).

### Testid

- 5.1: Hispaania kodu kataloogis pole `flowers`-it ega Põhjamaa töid, Eesti kodu kataloog on sama mis enne (võrdlustest).
- 5.2: `en` ja `ru` sõnastikus pole `+372`, `Tallinn`, `Viimsi` ega `Kristiine` (test).
- 5.3 ja 5.4 nagu eespool.
- `/verify`: Madridi demokodu ja Tallinna demokodu 390 px laiusel kolmes keeles.

### Riskid

- Lillede peitmine sõltub kodu riigist. Vana kodu ilma väljata on `EE` ja näeb kõike nagu täna.

### Mis jääb välja

Valuuta, nädala algus, 12 tunni kell, Eesti turu lehtede ümberkirjutamine.

---

## Paigaldus

Iga lõik on eraldi paigaldatav. Paigaldab Marko. Indeksid lähevad enne funktsioone (`firebase deploy --only firestore:indexes`), kui ehituse ajal mõni tuleb. `firestore.rules`-i ei puututa.

1. **Lõik 1:** kõigepealt hosting (`npm run deploy`), siis kõik funktsioonid korraga (`npm run deploy:functions`).
   - Uus `/koduomanikule` ei kutsu kirjaharu ja töölaua väljalogimise kutse vanale funktsioonile ei tee midagi. Vastupidises järjekorras näeks vahemällu jäänud vana leht kirja asemel veateadet.
   - Funktsioonid korraga, sest `haldusApi`, `adminProvidersApi`, `portalExtrasApi`, `lunastaApi` ja `sendMagicLink` kasutavad sama koodi.
   - Pärast paigaldust kontrollib `firebase functions:log --only haldusApi`, et funktsioon käivitub vigadeta.
2. **Lõik 2:** funktsioonid, siis hosting. Mõlemas järjekorras jääb vööndita konto Tallinna peale.
3. **Lõik 3:** funktsioonid (`npm run deploy:functions`, sest `haldus.js` on mitmes funktsioonis). Kontroll: `firebase functions:log --only sendVisitReminders,generateScheduledVisits` järgmise täistunni käigust. Paigalduspäeval ei teki topelt: tänased kodud ja meeldetuletused on juba märgitud või `syncSchedule` jätab olemasolevad kuupäevad vahele.
4. **Lõik 4:** funktsioonid ja hosting, järjekord pole oluline. Server langeb tundmatu keele puhul eesti keelele.
5. **Lõik 5:** funktsioonid (kataloog), siis hosting.
6. Soovi korral TTL-reegel `providerSessions.expiresAt` peal Firebase'i konsoolis (küsimus 7).
7. Lõigu 1 üleminekurea eemaldamine on eraldi väike väljalase pärast Marko kinnitust.

Ajakulu hinnang: lõik 1 poolteist päeva, lõik 2 kolm päeva, lõik 3 kaks päeva, lõik 4 kolm päeva, lõik 5 poolteist päeva. Kokku umbes kaks nädalat.

## Mis jääb tegemata

- Nädala algus pühapäeval ja 12 tunni kell (USA, Brasiilia).
- Valuuta ja hind ostujõu järgi.
- `mail`-dokumentide hilisem korduskäik.
- Hoolduse meeldetuletuste töö kohaliku aja järgi (enne Ameerikat).
- Ajavööndi ja riigi muutmine töölaual.
- Teiste riikide pühad.
- Hispaania tekstid, keelekaustad, `hreflang` ja domeen.
- Töölaua seadmete loend ja loendurite viimine Firestore'i.
- `index.html` ja `koduomanikule.html` jäävad Eesti tekstiga kuni domeeni kolimiseni.
- Kasutamata `functions/lib/i18n.js` ja `mailLang` kustutamine (eraldi koristus).
- Lõigu 1 üleminekurea eemaldamine.

## Marko küsimused

1. **Meeldetuletus hiljem lisatud või ümber tõstetud visiidile.** Kui visiit lisatakse või tõstetakse homseks pärast kella 8, tuleb meeldetuletus järgmise tunni jooksul, kõige hiljem kella 21-ni. Täna jääb see saamata. Soovitus: jah, sest pere ootab seda teadet. Teine võimalus: meeldetuletuse saavad ainult visiidid, mis olid kella 8 ajal olemas, nagu täna. Kuni vastuseta ehitatakse teine võimalus ja jah on üks konstant (`late`). Enne kella 8 algava visiidi meeldetuletus tuleb igal juhul visiidile eelneval päeval, sest muidu ütleks kiri „homme“ kaks päeva varem.
2. **Päringute piiraja aadress.** Enne 1.4 paigaldust on vaja teada, mitu aadressi on päises, kui päring tuleb läbi Hostingu ja kui see tuleb otse funktsiooni aadressile. Soovitus: lõigu 1 paigaldusse tuleb ajutine logirida, mis kirjutab ainult aadresside arvu ja tee, mitte aadresse. Ühe päeva pärast pannakse konstant paika ja 1.4 läheb järgmise paigaldusega. Teine võimalus: Hostingu oma päis (`fastly-client-ip`), mis pole ametlikult dokumenteeritud.
3. **Esimese keele järjekord.** Soovitus: Eesti ajavööndis kõigepealt eesti keel ja alles siis brauseri keel. Siis näeb Eesti külastaja inglise brauseriga ka edaspidi eestikeelset lehte. Eesti kasutaja näeb välismaal uues seadmes esimesena brauseri keelt. Teine võimalus: brauseri keel enne vööndit, mis muudaks Eestis inglise brauseriga külastaja esimese keele.
4. **Tekstid.** `/koduomanikule` jagamisploki mustandid (lõik 1.3), koduhoidja 12 kirja en- ja ru-tekstid (lõik 4), neutraalsed kohahoidjad (lõik 5.2) ning sisenemislingi kirja „30 päeva“, kuigi sessioon kehtib 90 päeva (vt ka küsimus 11).
5. **Garantii lause sissepääsu vihjes.** Soovitus: üks lause kõigile ilma garantiita, sest Arco ja garantii on kehtetud ning nii ei teki riigi järgi haru. Teine võimalus: Eestis jääb tänane lause. Kuni vastuseta jääb lause kõigile nagu täna.
6. **Vana päringuvorm `/api/estate-inquiry`.** Sellel pole lehte, see on kontsjerži aja jäänus. Soovitus: eemaldada funktsioon `estateInquiry` ja selle ümbersuunamine `firebase.json`-ist. Tootmisest kustutamine on sinu jah-sõna. **Tehtud (Marko 9.12.2026):** funktsioon ja ümbersuunamine on eemaldatud.
7. **TTL-reegel** `providerSessions.expiresAt` peal: soovitus jah, see on üks seadistus konsoolis.
8. **Hoolduse ja lillede tööd jäävad Tallinna kellaajale,** kuni tuleb USA või Brasiilia. Madridis on see kell 07:00.
9. **Iga tunni lugemiste hind** (umbes 2 $ päevas 10 000 koduhoidja juures). Soovitus: praegu nii, `scheduleNextRunAt` ja indeks alles siis, kui koduhoidjaid on üle 3 000.
10. **Kinnitatud visiit ei saa praegu meeldetuletust** (ainult `scheduled`). Kas see on nii mõeldud? Plaan seda ei muuda.
11. **Kirjaga saadetud sisenemislink.** Iga link on nüüd oma sessioon ega asenda eelmist. Soovitus: avamata link kehtib 30 päeva, nagu kiri ütleb, ja esimene avamine teeb sellest selle seadme 90-päevase sessiooni. Teine võimalus: iga link kehtib 90 päeva nagu täna. Kuni vastuseta jääb 90.
12. **Resendi päringupiir.** Mis on konto piir Resendi konsoolis? Kuni see pole teada, saadavad öised tööd meeldetuletusi järjest.
13. **Lilled kolmes tekstis väljaspool Eestit.** Kodu kaart „Kolm asja enne esimest visiiti“ küsib „milliseid lilli eelistad“. Töölaua teenuste leht ütleb „Lillede summat saab klient tellides muuta“. Kinnitusakna näidis on „Toon lilled koristusega kaasa“. Väljaspool Eestit pole lilli, aga need kolm teksti jäävad kõigile. Soovitus: väljaspool Eestit kaardil „Kaks asja enne esimest visiiti“ ja tekst ilma lilledeta, teenuste lehel lause ilma lilledeta ja kinnitusaknas näidis ilma lilledeta. Mustandid kirjutatakse kolmes keeles ja kinnitab Marko.

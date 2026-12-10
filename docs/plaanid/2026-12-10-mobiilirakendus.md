# SUKODA rakendus App Store'is ja Google Plays

## TL;DR
🎯 Üks rakendus „SUKODA“ iOS-ile ja Androidile. See teeb kõike, mida veeb, ja kasutab sama serverit.
Selle pärast ei pea koduhoidja enam töölauda avaekraanile lisama, e-kirjast linki otsima ega iga 90 päeva järel uuesti sisenema: töölaud on telefonis, sessioon pikeneb iga avamisega ja teade avab õige kaardi.
Mis puudub või on katki: rakendust pole. Serveris puudub ülevaatuskonto ja kiri paketi piiril. Pere omanikul on üks sessioon kodu kohta, nii et iga uus sisenemine või kirjalink logib teised seadmed välja.
Mida teen: ehitan rakenduse üheksas lõigus: kest ja sisenemine, server poodide jaoks, töölaud kolmes osas, pere rakendus kahes osas, teated ja lingid ning lõpuks poed. Iga lõik jõuab `main`'i eraldi ja veeb ei muutu.
Visuaalne mõju: rakendus näeb välja nagu veeb telefonis: samad värvid, Cormorant ja Inter, alumine riba, üks must nupp ekraanil. Veebis ei muutu midagi.
Mida testida: lõik 1 – ava rakendus, sisene e-posti ja koodiga (kaks puudet). Koduhoidja näeb töölauda, pere oma kodu. Pärast sulgemist ja uuesti avamist oled sees, Konto → Keel muudab ka kirjade keele, „Logi välja“ viib sisenemise juurde.
Otsused tegi Marko 10.12.2026, need on jaotises „Otsused“.

## Lähtekoht

- Tehnika ja rakenduste arv otsustati 2.12.2026: Flutter, üks rakendus, roll tuleb sisenemisest (plaani §10.5, `docs/plaanid/2026-12-02-500-koduhoidjat.md`).
- 10.12.2026: App Store'is avaldame sõbra Apple'i arendajakonto alt ja kanname hiljem Epic Ship OÜ kontole üle. Esimene poeversioon teeb kõike, mida veeb. Google Play konto on Epic Ship OÜ organisatsiooni konto, nii et 14 päeva suletud testi pole vaja.
- Plaani §0.8 ja §9 ütlevad veel „ei App Store'i äppi“. §10.5 on hilisem otsus ja kehtib. Märgin selle lõigus 1 mõlemasse kohta.
- §10.5 ütleb „null äriloogika dubleerimist“. Äriloogika (graafik, hinnad, õigused, kirjad) jääb serverisse. Veebis on aga ka kliendi poolel natuke loogikat, mis otsustab, mida ekraan näitab: esimene keel, lühike aadress, pere „järgmine asi“ (`pickNextThing`) ja kuupäevade kuju. Rakendus kopeerib need Darti. Iga koopia jookseb samade juhtumite tabeli vastu kui veebi test (`functions/test/fixtures/<nimi>.json`), nii et koopiad ei saa lahku minna.

## Mida ülekanne nõuab

Ülekanne Epic Shipile saab toimuda alles pärast esimest avaldamist. Et see õnnestuks, peame kinni neljast reeglist:
- **Bundle ID on algusest lõplik:** `ee.sukoda.app` iOS-is ja Androidis. Ülekandel see ei muutu.
- **Rakendus ei kasuta midagi, mis on seotud sõbra meeskonnaga:** iCloud, App Groups, Apple Pay, Wallet ega Apple'iga sisselogimine. Kasutame ainult teateid (APNs) ja universaalseid linke.
- **Ülekande hetkel:** TestFlight on välja lülitatud, ehitused ja testijad eemaldatud, rakendus ei ole ülevaatusel ja Epic Shipi organisatsiooni konto lepingud on kinnitatud.
- **Pärast ülekannet:** uus APNs-võti Firebase'is ja uus Team ID failis `apple-app-site-association`. Mõlemad Team ID-d lisame faili juba enne ülekannet, sest Apple hoiab faili vahemälus. Keychaini tunnus muutub koos Team ID-ga, nii et iga iOS-i kasutaja siseneb pärast ülekannet ühe korra uuesti.

Poes näidatakse müüjana sõpra ja ELis ka tema aadressi, telefoni ja e-posti. Apple'i reegel 5.2.1 ootab, et rakenduse esitab õiguste omanik või see, kellele need on litsentsitud. Enne esimest esitamist on vaja Epic Ship OÜ kirja sõbrale, et ta tohib SUKODA-t avaldada. Apple võib seda küsida (5.2.2). Kui sõbra konto on isiku konto, on veel üks risk: reegel 5.1.1(ix) ootab tundlike andmetega rakenduselt juriidilist isikut, ja uksekoodid võivad selleks lugeda. Epic Shipil on Google Play organisatsiooni konto jaoks D-U-N-S number juba olemas, nii et Epic Shipi Apple'i kontoga saab alustada kohe, paralleelselt.

## Lõigud

| # | Lõik | Vajab | Tulemus |
|---|---|---|---|
| 1 | **Kest ja sisenemine** ✅ 10.12.2026 | – | Kaust `mobile/`, välimus, kolm keelt, API klient päisega `X-Sukoda-App`, e-post → kood → töölaud või kodu, sessioon püsib ja pikeneb, keel serverisse, „Logi välja“, CI-töö |
| 2 | **Server poodide jaoks** | – | Ülevaatuskonto (töölaud ja pere), pere omaniku sessioon seadme kohta ja pere väljalogimine, kiri paketi piiril, surnud push-tokenite eemaldamine |
| 3 | **Töölaud: Tööd ja Soovid** | 1 | Tööd, visiidikaart, Tehtud, Ei saanud sisse, Soovid: kinnita, paku aega, vasta, kirjuta, ütle ära |
| 4 | **Töölaud: Kodud ja Kalender** | 3 | Kodud ja otsing, kodu kaart koos alamekraanidega, kliendi lisamine, visiidi lisamine, ümberpanek ja tühistamine, kutse QR-koodi ja jagamisega, Kalender |
| 5 | **Töölaud: Konto ja liitumine** | 4 | Tööaeg, eemalolek, minu andmed, pakett ilma ostuta ja arved, kolleegi kutse, konto kustutamine, teenused ja hinnad, kuu kokkuvõte, uue koduhoidja liitumine rakenduses |
| 6 | **Pere: Kodu, ajad ja soovid** | 1, 2 | Kodu ja „järgmine asi“, ajad, vestlus, uus aeg, pakkumise vastuvõtt, tagasivõtmine, tagasiside |
| 7 | **Pere: Telli ja Konto** | 6 | Telli koos makse brauseris ja tagasi rakendusse, pere, eemalolek, juhised, soovita, kodu hooldus, inimesed, üleandmine, mitu kodu, konto kustutamine |
| 8 | **Teated, lingid ja telefon** | 2–7 | FCM-teated (iOS APNs kaudu, Android 13 teavituste luba), teate puudutus avab õige kaardi, universaalsed lingid, jagamine, kaart, helistamine, ikoonid, avaekraan, `PrivacyInfo.xcprivacy` |
| 9 | **Poodi** | 8, Team ID, SHA-256 | Poe tekstid kolmes keeles, pildid koduhoidja vaatest, privaatsusvastused ja Play andmeohutuse vorm, kustutamise veebilink, ülevaatuse märkused, TestFlight, Play sisetest, avaldamine, ülekande sammud |

Lõigud 3–5 ja 6–7 ei puutu samu faile ja neid saab ehitada korraga. Lõik 6 eeldab lõiku 2: ilma pere omaniku sessioonita seadme kohta logib iga kirjalink rakenduse välja. Veeb ei muutu üheski lõigus. Server muutub lõikudes 2 ja 8.

## Tehniline plaan

### Üldine (kõik lõigud)

- **Kaust `mobile/`** samas repos: server ja rakendus muutuvad ühes commitis. `flutter create --platforms ios,android --org ee.sukoda`, siis bundle ID ja `applicationId` käsitsi `ee.sukoda.app`. `mobile/web` puudub, nii et Vite seda ei näe.
- **Ainult API, mitte Firestore.** Rakendus kutsub alati `https://sukoda.ee/api/...` (Hosting), mitte `cloudfunctions.net`, nii et piiraja võti ja `FORWARDED_HOPS` on samad mis veebis. Firestore'i SDK-d rakenduses pole.
- **Iga sisselogitud päring kannab** päiseid `X-Sukoda-App: ios|android`, `Authorization: Bearer <token>` ja `Content-Type: application/json` ning 45 sekundi ajapiiri, nagu veebi `api()`. Sisenemise päringud kannavad ainult `X-Sukoda-App`.
- **Üks päring korraga.** Iga nupp on päringu ajal lukus ja näitab oma tegusõna („Saadan…“). Automaattäidetud kood ja nupp kasutavad sama kutset. POST-päringut ei korrata kunagi ise.
- **Vead nagu veebis** (`haldus.html:2697`, `public/app.js:366`, juhtumid `functions/test/kest.test.js:119–200`): `{et, en, ru}` objekt valitud keeles, 429 → `errMany`, kui server ei saatnud oma lauset, võrguviga ja ajapiir → `netFail`, muu → ekraani oma lause. Lühike tehnilise kujuga tekst ega `e.message` ekraanile ei jõua.
- **Ainult 401 kustutab tokeni.** Ajapiir, 429 ja 5xx jätavad tokeni alles ja pakuvad „Proovi uuesti“.
- **Tekstid** on failis `mobile/assets/texts.json` kujul `{ "võti": { "et": …, "en": …, "ru": … } }`. Kus veebis on sama lause, võtab rakendus selle sõna-sõnalt üle koos võtmega. Test valvab, et samanimelise võtme tekst on igas keeles sama mis veebis. `/keelekontroll` loeb ainult võtmeid, mida veebis pole.
- **Keeled** on failis `mobile/lib/languages.dart`, mis on `functions/lib/keeled.js` koopia. Esimene keel valitakse nagu veebis: varem valitud, eesti keel Tallinna vööndis, telefoni keeled, inglise keel. Arvatud keelt serverisse ei saadeta, ainult inimese enda valik.
- **Välimus:** tokenid failist `assets/css/main.css` failis `mobile/lib/theme.dart`. Kirjad on Cormorant Garamond ja Inter staatiliste TTF-failidena kaalude kaupa, kirillitsa eraldi varufondina (`fontFamilyFallback`). OFL-litsents on fontide kõrval ja rakenduse litsentside all. Veebi klassid saavad Dartis sama nime: `PGo`, `PRow`, `PDock`, `PField` jne. `portal-html.mdc` reeglid kehtivad: kõige rohkem üks must nupp ekraanil, kõige rohkem kolm kirjasuurust, nupul ei ole suurtähti.
- **Seis (state)** on ilma lisapaketita: üks `ChangeNotifier` rolli kohta (`DeskState`, `HomeState`). See laadib `GET /api/haldus/me` või `GET /api/me` ja `/api/me/extras` ning laadib uuesti pärast iga muudatust nagu veeb. Andmed on ainult mälus.
- **Paketid:** `http`, `flutter_secure_storage` (token Keychainis ja Keystore'is), `shared_preferences` (keel, koodi ootav e-post ja paigalduse märk), `flutter_timezone` (Tallinna vöönd keele jaoks). Hiljem `intl` ja `timezone` (kodu vööndi ajad), `firebase_messaging`, `app_links`, `share_plus`, `url_launcher`.
- **Avalik repo:** `mobile/.gitignore` jätab välja `key.properties`, `*.jks`, `*.p8`, `google-services.json` ja `GoogleService-Info.plist`.

### Lõik 1: kest ja sisenemine

**Server ei muutu.** Lõik kasutab neid teid:
- `POST /api/haldus/login/code {email}` → `{sent: true}` (`functions/haldus.js:3691`);
- `POST /api/haldus/login/verify {email, code}` **ilma väljata `app`** → `{token, desk}` (`haldus.js:3741–3769`). Väljaga `app` vastaks server 409 tekstiga „see on teine rakendus“. Rakendus valib vaate välja `desk` järgi;
- töölaud: `POST /api/haldus/auth/validate {token}` üks kord iga avamise järel. See kontrollib sessiooni ja pikendab seda 90 päeva võrra (`haldus.js:4048`). Veebitöölaud seda ei tee, nii et rakendus lisab siin päris kasu. 400 vastus loeb nagu 401. Seejärel `GET /api/haldus/me`;
- kodu: `GET /api/me` kontrollib ja pikendab sessiooni ning annab kodu andmed (`functions/index.js:1285`);
- keel: Konto → Keel saadab valiku nagu veeb: töölaud `POST /api/haldus/profile {lang}` (`haldus.html:2755`), kodu `POST /api/me/lang {lang}` (`minu.html:384`). Valik jääb telefoni ka siis, kui päring ei õnnestu. Pereliikme valik muudab kogu kodu kirjade keele, nagu veebis;
- väljalogimine: töölaud `POST /api/haldus/logout` lõpetab selle seadme sessiooni (`haldus.js:4063`). Kodul sellist teed pole ja rakendus kustutab tokeni telefonist, nagu veeb (`minu.html:1668`). Lõik 2 muudab seda. Token kustub ka siis, kui server ei vasta.

**Ekraanid**
1. **Sisene** (`public/app.js:328–349` järgi): e-post → „Saada kood“ → kuus lahtrit ühe väljaga (`AutofillHints.oneTimeCode`, iOS pakub koodi kirjast), „Saada uus kood“, keelevalik. Puuteid kaks: „Saada kood“ ja automaattäidetud kood. Tekstid on samad, mis `app.js` `T`-s.
2. **Töölaud:** alumine riba Tööd / Soovid / Kodud nagu veebi telefonivaates (`haldus.html:166–182`), Konto päise ikoonist. Lõigus 1 näitab iga vaade oma pealkirja. Konto näitab koduhoidja nime, Keel ja Logi välja.
3. **Kodu:** alumine riba Kodu / Telli / Konto (`minu.html:2163–2179`). Lõigus 1 näitab iga vaade oma pealkirja. Konto näitab Keel ja Logi välja. Kodu lühike aadress pealkirjas tuleb lõigus 6.

**Teadaolevad piirid, nagu veebis**
- E-post, millel on nii kodu kui töölaud, avab kodu (`findLoginTarget`, kodu enne, `haldus.js:3308`). Veebis avab `/too` sama e-posti puhul kodu koodi ja töölauale pääseb ainult kirjalingiga.
- Kui `verify` vastus kaob võrgus, on kood juba kasutatud ja uut koodi ei saadeta 10 minutit (`haldus.js:3699`). Rakendus jääb koodi ekraanile ja näitab `netFail`.

**Failid, mida tohib puutuda**
- uus `mobile/` (Flutteri projekt, `lib/`, `assets/`, `test/`, `pubspec.lock` repos);
- uus `functions/test/fixtures/first-language.json`: `keeled.test.js` loeb oma `firstLanguage` tabeli sealt ja Darti test loeb sama faili;
- `functions/test/keeled.test.js`: `texts.json` lisatakse olemasolevasse `parity()` testi (`:229`) ja „eesti näidise“ testi (`:247`); `languages.dart` loend kontrollitakse nagu `app.js` koopia (`:116`); uus test: rakenduse võti, mis on ka töölaual, pere rakenduses või `app.js`-is, on igas keeles sama tekstiga;
- `functions/lib/keeled.js`: kommentaari, kuhu keel lisada, tuleb rida rakenduse kohta;
- `scripts/tekstid.js`: filter laseb läbi ka `mobile/assets/texts.json` ja loeb seda kujul `(<sisu>)`. Kontroll: `node scripts/tekstid.js HEAD .` näitab rakenduse võtmeid, kui fail on `git add`-itud;
- `vite.config.js`: `server.watch.ignored` jätab `mobile/` välja;
- `assets/css/main.css`: `@source not "../../mobile";` olemasolevate `@source not` ridade kõrvale (`:4–8`). Kontroll: `dist` CSS on enne ja pärast baidipealt sama;
- `.github/workflows/mobile.yml`: Flutter 3.50.1 lukus, `flutter analyze`, `flutter test`, `flutter build apk --debug`. Käivitub, kui muutub `mobile/**`, `functions/lib/keeled.js` või `functions/test/fixtures/**`;
- `PLATVORMIPLAAN_2026.md` §0.8, §9 ja §10.5: märge, et rakendus on otsustatud ja kus see plaan on;
- `docs/NATIIVNE-RAKENDUS.md`: sisenemise leping (välja `app` ei saadeta, vaade tuleb väljast `desk`), töölaua `auth/validate` iga avamise järel ja tasuta paketi piir 5 kodu (seal on veel 3).

**Testid (iga väide on testi nimi)**
- Dart, `MockClient`:
  - `every signed-in request carries X-Sukoda-App and the bearer token`;
  - `verify sends no app field and opens the desk when desk is true, the home otherwise`;
  - `one verify in flight: a second tap or the autofill sends nothing`;
  - `error texts follow the web table` (samad juhtumid nagu `kest.test.js`: `{et,en,ru}` keeles, 429 → errMany, 429 serveri lausega jätab lause, võrguviga ja ajapiir → netFail, tehniline string ei jõua ekraanile);
  - `a stored desk session calls auth/validate once and opens the desk`, `a stored home session opens the home`;
  - `a 401 or a validate 400 removes the token and shows sign-in`, `a timeout, 429 or 5xx on start keeps the token and offers retry`;
  - `choosing a language signed in posts it to the role's endpoint`, `the first guess is never posted`;
  - `logout on the desk ends the session on the server and removes the token, also offline`;
  - `the first language follows functions/test/fixtures/first-language.json`;
  - `every t() key used in lib/ exists in texts.json`;
  - `no screen has more than one PGo`;
  - `no screen overflows at 320 and 390 px in et, en and ru`.
- Node: `the app language list is keeled.js`, `every app text has every language with the same placeholders` (olemasolev `parity()`), `an app text with a web key is the web's text in every language`.

**Kontroll (`/verify`)**: `npm run check`, `flutter analyze`, `flutter test`. Seadmes (Androidi emulaator või iOS-i simulaator): sisene koodiga, sulge, ava uuesti, vaheta keel, logi välja. Kui seadet pole, on väravate real `/verify ❌ ei jooksnud seadmes` ja lõik pole valmis enne, kui see on tehtud.

**Seis 10.12.2026: ehitatud.** Ehitamisel muutus plaan nii:
- Ekraanipiltide testi (silt `screens`) ei ole. Ekraanid on kontrollitud Androidi emulaatoris päris fontidega eesti ja vene keeles, ja CI jooksutab kõik testid.
- Androidi põhimanifest sai interneti loa, sest Flutter lisab selle ainult silumisversioonile. Flutter ei arvesta Androidi ega iOS-i reeglit lihtsa `http`-ühenduse kohta, seega kontrollib aadressi rakendus ise (`Api.baseFor`): poeversioon räägib ainult `https` kaudu, silumisversioon võib kasutada kohalikku emulaatorit.
- Mõlemal rollil on üks `AppState`. `DeskState` ja `HomeState` eralduvad, kui vaated saavad oma andmed (lõigud 3 ja 6).
- Kuues number saadab koodi ise. Veebis vajutatakse nuppu, rakenduses logib telefoni pakutud kood sisse ühe puutega.
- Seadmekontroll käis Firebase'i emulaatoriga projektis `demo-sukoda`, mis pilve võtmeid ei loe. Töölaud: sisse, sulge, ava uuesti, keel vene keeleks ja tagasi (server salvestas), välja (seadme sessioon kustus serveris). Pere sisenemine läks läbi, aga emulaator ei täida `GET /api/me` päringut, sest `admin.firestore.Timestamp` puudub emulaatori sees (`functions/index.js:1288`). Rakendus näitas siis „Proovi uuesti“ ja jättis sessiooni alles. Pere vaade on kontrollitud testidega, tootmise demokoduga kontroll jääb Marko käiguks.
- Käivituskuva ja ikoon on veel Flutteri omad, need tulevad lõigus 8.
- `/review` leidis ja parandas:
  - TLS-i viga (hotelli Wi-Fi sisselogimisleht, vale kell telefonis) ei jõudnud `netFail`-ini. Rakendus jäi logoga kinni või nupp jäi „Kontrollin…“ peale. Nüüd on iga ühenduse viga „Ühendust ei ole“ ja nupp vabaneb alati.
  - Token on võtmehoidjas klassiga „ainult see seade“, nii et varukoopiast taastatud uus iPhone ei ava vana telefoni sessiooni.
  - Telefoni enda sõnad (Kleebi, Vali kõik) on rakenduse keeles. Vene nupud on sama paksud kui eesti omad (Inter 600 kirillitsas). Keelevalik koodi ekraanil sulgeb klaviatuuri ja tuleb nähtavale. E-posti väljal on ekraanilugeja jaoks nimi.
  - Kui telefoni võtmehoidja ei loe või ei salvesta, ei jää rakendus kinni: lugemise vea korral avaneb sisenemine. Kirjutamise vea korral kehtib sessioon selle käivituse lõpuni, sest server on koodi juba ära kasutanud.
  - Testid katavad nüüd ka 45 sekundi ajapiiri, salvestuse esimese käivituse, Konto sulgumise väljalogimisel ja töölaua `me` vea pärast õnnestunud `auth/validate`'i. Mööda läinud vajutus kukutab testi (`test/flutter_test_config.dart`).
- **Marko otsustab** (väljaspool lõiku 1, enne poodi):
  - „Proovi uuesti“ ekraanil on ainult see nupp. Kui server vastab sellele kontole pidevalt veaga, ei pääse inimene teise kontoga sisse muud moodi kui rakendus kustutades. Kas sinna tuleb ka link „Logi välja“?
  - Veebi sisenemisel on rida „Sul on kutsekood? Ava see siin“ (`/app`) või „Uus spetsialist? Ava tasuta töölaud“ (`/too`). Rakenduses seda rida ei ole. Tundmatu aadress saab vastuseks „saatsime koodi“, kuigi kirja ei tule. Kas rakendus näitab mõlemat rida, ühte neutraalset rida või mitte midagi, ja kas kutsekood avaneb brauseris või rakenduses?

### Lõik 2: server poodide jaoks (kava, täpsustan enne ehitamist)

- **Ülevaatuskonto** (otsus 7, 2.12): kaks aadressi, demotöölaud ja ühe demokodu omanik, ning üks kood failis `functions/.env` (`APP_REVIEW_EMAILS`, `APP_REVIEW_CODE`), nagu VAPID-võtmed, mitte saladustes. Saladus seotakse iga funktsiooniga ja puuduv saladus nurjaks iga funktsiooni paigalduse.
  - `login/code` kirjutab neile aadressidele tavalise `loginCodes` dokumendi koodi `APP_REVIEW_CODE` räsiga. Kirja ei saadeta ja 10 minuti vaikus ei kehti. `verify` ei muutu: 5 vale koodi järel kood lukustub (`haldus-core.js:1653`), kuni see uuesti seemendatakse.
  - Demoandmed on eraldi demotöölaud ja demokodu, mitte sinu `vaikmarko+demo`. Demokodu on koduhoidja enda klient, nii et pere Telli ei näita kaardimakset.
  - `scripts/seed-review.js` taastab konto ja andmed enne iga esitamist, sest ülevaataja proovib konto kustutamist. Seda jooksutab Marko või Claude sinu jah-sõnaga, sest see kirjutab tootmisesse.
- **Pere omaniku sessioon seadme kohta** (otsus 1): iga koht, mis täna kirjutab `orders.sessionTokenHash`, annab uue `portalSessions` dokumendi ega puutu teisi seadmeid. Need kohad: `issueLoginSession` (`haldus.js:3370`), `issueClientToken` (`:2094`, kutsujad `:2812`, `:3010`, `:4430`, `:6458`), `homes/open` (`:5684`), `index.js:1175`, `index.js:1675`, lunasta. Dokument salvestab sama vaataja (`primary`, `role`), mida tellimuse väli täna annab, ja `resolvePortalSession` tagastab selle (`index.js:1041–1050`). Muidu kaotaks omanik õigused, mis on ainult omanikul: üleandmine (`:5833`), pere (`:5881`), tegija lahtisidumine (`:5792`), tegija kutse (`:4019`) ja konto kustutamine (`:3427`). Iga neist saab testi. Üleandmine (`:5859`) ja `logout-all` lõpetavad kõik seadmed. Tellimuse väljal olevad sessioonid kehtivad aegumiseni. Pere väljalogimine läheb teele `POST /api/haldus/logout`, mis on juba `/api/haldus/**` all, nii et `firebase.json` ei muutu.
- **Kiri paketi piiril** (otsus 8, 2.12): kui `POST /api/haldus/customers` vastab rakendusele 402, saab koduhoidja kirja veebitöölaua lingiga aadressile `notifyEmail || email` (`haldus.js:1392`). Kõige rohkem üks kiri 24 tunni jooksul: tempel `providers.planCapMailAt` kirjutatakse tehingus enne saatmist. Test: `two 402s in a row send one mail`. Rakenduse 402 tekst ei maini kirja ega veebi (Apple 3.1.3).
- **Surnud push-tokenid:** token eemaldatakse ainult vastuste `registration-token-not-registered` ja `invalid-registration-token` peale, mitte `invalid-argument` peale (see tuleb ka vigasest teatest). Eemaldamine käib `FieldValue.arrayRemove`-iga salvestatud objekti kohta, sest `mergeTokens` kirjutab terve massiivi (`push.js:297`) ja vahepeal lisatud token kaoks muidu ära. Veebi `gone` aadressid samamoodi.

### Lõigud 3–9

Iga lõigu tehniline plaan kirjutatakse selle lõigu alguses siia, veebi kaartide järgi:
- töölaud: `haldus.html` vaated ja API kutsed (umbes 470 tekstivõtit, `assets/js/haldus-ru.js`);
- pere: `minu.html`, `assets/js/minu/{kodu,telli,minu,dict}.js`. Lõik 6 kannab `pickNextThing` ja `kuupaev.mjs` Darti. Juhtumid tõstetakse faili `functions/test/fixtures/`, mida loevad nii `kodu.test.mjs` kui ka Darti test;
- teated: `data.type` ja `data.url` (`functions/push.js:444`). Rakendus loeb URL-ist vaate (`/haldus?tab=requests` → Soovid, `/minu?request=<id>` → vestlus).

Juba teada:
- **Universaalsed lingid tulevad lõigus 8**, kui rakendus oskab `/minu?token=` ja `/haldus?token=` linke avada. Lõigus 2 avaksid testijate kirjalingid rakenduse, mis neid veel ei mõista. Failid on `public/well-known/apple-app-site-association.json` ja `assetlinks.json`, Hosting suunab neile aadressilt `/.well-known/…`. Laiend `.json` annab õige `Content-Type`'i ja reegel `ignore: ["**/.*"]` ei muutu. Välja jäävad `/haldus?billing=*` ja paketi piiri kirja link, et veebis ostmise link ei avaks rakendust. Kontroll eelvaate kanalil `curl -I`-ga.
- **Apple'i ostureeglid:** paketi ostu rakenduses pole (päis `X-Sukoda-App`). Töölaud ilma ostuta toetub reeglile 3.1.3(f): tasuta rakendus kui tasulise veebitööriista kaaslane, kui rakenduses pole ostu ega ostule kutsumist. Pere tellimuse makse on väljaspool rakendust tarbitav teenus (3.1.3(e)), see avaneb brauseris ja tuleb tagasi lingiga `/minu?makstud=1|0`. Risk: ülevaataja võib viidata reeglile 3.1.3(b), sest veebis ostetud Pro avab rakenduses piiramatult kodusid. Kaitse on tasuta pakett (5 kodu), mis töötab rakenduses täielikult. Kui Apple siiski keeldub, tuleb otsus, kas pakkuda Pro'd rakendusesisese ostuna.
- **Poe nõuded:** Google Play nõuab veebilinki konto kustutamiseks (töölaud ja pere Konto veebis), uusimat sihttaseme API-t ja Android 13 teavituste luba (`POST_NOTIFICATIONS`). iOS vajab `PrivacyInfo.xcprivacy` ja `ITSAppUsesNonExemptEncryption = NO`.
- **Standard:** `push → Tehtud` on lõigus 8 kõige rohkem 4 puudet, töölaua vaadetes üks must nupp.
- **Veebi vead, mida rakendus kaasa ei võta**, vaid näitab neid sulle: pere „Muuda aega“ vestluses ei ilmu kunagi (`/api/me` broneeringutel pole `requestId`), venekeelne pere võib näha teenuse nime inglise keeles (`kodu.js:131`).
- CSV-kokkuvõte läheb telefoni jagamislehele, mitte allalaadimisse.
- **Lõik 3:** iga päringu 401 läheb ühte kohta, mis logib välja nagu veebitöölaud (`haldus.html:2709`). Täna kontrollib rakendus 401 ainult käivitusel. Taustalt naasmine (`AppLifecycleListener`) pikendab sessiooni nagu külmkäivitus. Kirja alus on enne vaadete ehitamist vaja otsustada: veebiportaalid seavad `html { font-size: 17px }`, nii et nende klassid on umbes 6 % suuremad kui `portal-html.mdc` tabelis. Rakendus kasutab praegu tabeli numbreid, sisenemise kest kasutab mõlemas 16 px.
- **Lõik 8:** kui rakendus saab teate peale taustal käivituda, võib iOS anda enne esimest avamist tühjad eelistused. Paigalduse märgi kontroll kustutaks siis võtmehoidja ja logiks inimese välja. Märk tuleb enne seda viia võtmehoidjasse või kontroll muuta. Käivituskuva katab ka laadimise. Veebis on selle koha peal keerlev ring, rakenduses praegu staatiline logo.

## Otsused

Marko 10.12.2026:
1. **Pere omaniku sessioon seadme kohta: jah, nagu töölaual.** Rakendus ja veeb jäävad korraga sisse, omaniku õigused jäävad samaks ja „Logi välja“ lõpetab ainult selle seadme sessiooni. Ehitatakse lõigus 2 ja see on lõigu 6 eeldus.
2. **Apple'i ja Google'iga sisselogimine: alles pärast ülekannet.** Esimeses poeversioonis sisenetakse e-posti koodiga. Apple'iga sisselogimine oleks seotud sõbra kontoga ja teeks ülekande keerulisemaks.
3. **Võrguta: „Võrku pole“ ja „Proovi uuesti“.** Andmed on ainult mälus ning uksekoodid ja aadressid ei jää telefoni kettale.
4. **Android SDK ja emulaator:** paigaldatakse Homebrew'ga ja Marko nõustus Google'i SDK litsentsidega. Xcode'i paigaldab Marko App Store'ist.

## Väljaspool skoopi

- Paketi ost rakenduses (Apple'i ja Google'i rakendusesisene makse). Pakett ostetakse veebis.
- Tahvelarvuti ja horisontaalvaade: ainult telefon, püstine.
- Veebi muutmine (välja arvatud CSS-i ja Vite'i välistus lõigus 1).

# Koduhoidja ja pere sisenevad Apple'i või Google'i kontoga

## TL;DR
🎯 „Jätka Apple'iga“ ja „Jätka Google'iga“ sisenemisel ja liitumisel. E-posti kood jääb alles.
Selle pärast ei pea koduhoidja enam nime ja e-posti trükkima ega kirjast koodi otsima: uus koduhoidja jõuab oma töölauale ühe nupu ja telefoni kinnitusega.
Mis puudub: praegu sisenetakse ainult koodiga. Kiri võib hilineda või rämpsposti sattuda ja iga uus seade tähendab uut koodi.
Mida teen: server kontrollib Apple'i või Google'i kinnitust ise, leiab selle aadressi järgi olemasoleva töölaua või kodu ja annab sama seansi, mille annab praegu kood. Uuele koduhoidjale avab ta töölaua samade andmetega, mis liitumisvorm.
Visuaalne mõju: rakenduse sisenemise ja liitumise ekraanile tulevad valged nupud ja rida „või e-postiga“. iPhone'is on Apple ja Google, Androidis Google.
Mida testida (lõik 2, aadressiga, millel ei ole kodu ega töölauda): vajuta „Uus spetsialist?“ → „Jätka Google'iga“ ja oled töölaual. Logi välja, vajuta sama nuppu ja jõuad samale töölauale. Sisene sama aadressiga koodi abil ja näed sama töölauda.
🚨 Sinu otsus: tehtud 23.12.2026, vaata jaotist „Otsused“. Sammud 1–6 on tehtud. Enne poodi saatmist jäävad Google'i nimekontroll (samm 4) ja samm 7.

**Seis 23.12.2026:** server (lõik 1) ja privaatsusleht on väljas alates kella 18:47-st, Marko sõnal ja `main`-ist (`9b3d949`). Päris server küsib võtmed Apple'ilt ja Google'ilt ise ja lükkab võltsitud tõendi tagasi. Rakendus (lõik 2) on versioonis 1.2.0 samal päeval saadetud TestFlighti (ehitus 3) ja Google Play sisemisele testrajale. Avalikus poes seda ei ole. Pooleli on proov päris Apple'i ja Google'i kontoga (samm 8).

## Lähtekoht

- 10.12.2026 otsus „alles pärast ülekannet“ tulenes sõbra Apple'i kontost. Alates 23.12.2026 on konto Epic Ship OÜ oma ja see põhjus on kadunud.
- `PLATVORMIPLAAN_2026.md` §3.1: Apple ja Google on lisanupp, „ukse põhi neist ei sõltu“. See jääb kehtima.
- Pere ise ei liitu. Kodu loob koduhoidja või avab kutsekood, seega saab pere nupuga ainult siseneda.
- **Apple'i reegel 4.8** (loetud 23.12.2026): kui rakenduses saab siseneda Google'iga, peab kõrval olema teenus, mis küsib ainult nime ja e-posti, laseb aadressi peita ega kogu andmeid reklaami jaoks. Meie kood aadressi ei peida, seega on Google iPhone'is lubatud ainult koos Apple'iga. Apple üksi on lubatud.
- **Google'i juhend:** Google vastutab aadressi eest ainult siis, kui see lõpeb `@gmail.com` või on Google Workspace'i oma (`hd`). Muu aadressi (näiteks `mail.ee`) omanik võib olla vahetunud, seega küsime sel juhul koodi.
- **Apple'i kinnitatud aadressi** usaldame ilma koodita, ka töö- ja `mail.ee` aadressi, sest Apple kontrollib seda ise.
- **Konto kustutamine Apple'i juhendis:** kustutamisel tühistame Apple'i loa. Selleks vahetame sisenemisel Apple'i ühekordse koodi (kehtib 5 minutit) püsiva loa vastu ja hoiame selle alles.

## Lõigud

| Lõik | Mis | Mida vajab |
|---|---|---|
| 1 | **Server.** Kinnituse kontroll, sisenemine, liitumine, sidumine, konto kustutamine. Ekraanil ei muutu midagi | USA lõigud ja Apple'i sessiooni töö `main`-is. Haru läheb `main`-i alles siis, kui Marko sammud 1–6 on tehtud |
| 2 | **Rakendus.** iPhone'is Apple ja Google, Androidis Google. Sisenemise ekraan on üks, seega saavad nupud korraga koduhoidja ja pere. Privaatsusleht ja poe vormid | lõik 1 väljas, Marko samm 7 |
| 3 | **Veeb.** `/too`, `/haldus?alusta` ja `/app`, mõlemad nupud. Oma plaan enne ehitamist | lõik 2 |

Rakendus on enne veebi, sest telefon kinnitab seal ühe puutega. Facebooki sisemises brauseris, kust USA koduhoidjad lingi avavad, Google'i sisenemine eeldatavasti ei tööta, sest Google lubab ainult päris brauserit. See jääb lõigu 3 kontrollida.

## Tehniline plaan

### Lõik 1: server

**Uus fail `functions/lib/identiteet.js`** (uut npm-i paketti ei tule, kõik käib Node'i `crypto`-ga). `fetch`, kell ja võtmed antakse ette, et test ei vajaks võrku.
- `checkIdentity({ provider, idToken, nonce, keys, clientIds, now })` → `{ ok, reason }` või `{ ok, sub, email, trusted, hidden, name }`. Lubatud on ainult algoritm `RS256`. Kontrollid: allkiri võtmega, mille `kid` on tokeni päises; `iss` (`https://appleid.apple.com`; Google'il `accounts.google.com` või `https://accounts.google.com`); `aud` on meie nimekirjas; `exp` on tulevikus; `nonce` on `sha256(saadetud nonce)` kuueteistkümnendkujul; `sub` on olemas.
- `email` läbib `core.normalizeEmail`-i. `trusted`: Apple'il `email_verified` (`true` või `"true"`), Google'il `email_verified` ja kas `@gmail.com` või `hd`. `hidden`: aadress lõpeb `@privaterelay.appleid.com` või `@private.icloud.com` või tokenis on `is_private_email`, sest Apple teeb peidetud aadresse ka lõpuga `@icloud.com` ja see näeb välja nagu tavaline.
- Avalikud võtmed: `https://appleid.apple.com/auth/keys` ja `https://www.googleapis.com/oauth2/v3/certs`, mälus üks tund. Tundmatu `kid` laadib need uuesti kõige rohkem kord minutis.
- `appleSecret(...)` (ES256, kehtib 5 minutit). `createIdentity(seaded)` annab `on`, `check`, `appleToken` (ühekordne kood → püsiv luba) ja `revokeApple`.
- Server ei nõua, et `nonce` oleks ühekordne: Apple'i pakk teeb uue igal vajutusel, Google'i oma ühe rakenduse käivituse kohta.

**Uus kogu `identities/{sha256("<provider>:<sub>")}`:** `{ provider, email, createdAt, usedAt, apple?: { clientId, refreshToken } }`. See ei ole kasutaja: seansid, õigused ja andmed jäävad sinna, kus nad on. Dokument ütleb ainult, millise aadressiga see Apple'i või Google'i konto siseneb. Kirjutatakse `merge`-iga ja ainult siis, kui inimene sai sisse, seega ei jää tundmatutest inimestest midagi alles. Google'i lube ei hoita. Firestore'i reegleid ei muudeta: nimetamata kogu on klientidele suletud.

**Uus handler `POST /api/haldus/login/identity`**, keha `{ provider, idToken, nonce, code?, app?, signup? }`:
1. Piirang 20 päringut 5 minuti kohta. Kui teenuse kliendi ID puudub, vastus 404.
2. `checkIdentity`. Vea korral 401 ühe lausega neljas keeles; põhjus läheb logisse ilma tokeni ja aadressita.
3. Aadress: `identities` dokumendi oma, kui sellel on kodu **või** töölaud ja nuppu on 90 päeva jooksul kasutatud (nii kaua kehtib ka seanss; aadressi omanik võib vahetuda). Muidu tokeni aadress. Kui `door` on `desk`, dokumendi aadressil töölauda ei ole ja tokeni aadressil on, siis see töölaud.
4. `findLoginTarget(email, door)`, kus `door` on `'desk'`, kui `app` on `desk` või keha sisaldab `signup`. Leitud ja aadress on dokumendist või `trusted`: kirjuta `identities`, seo ootel kutsed (`claimPartnerInvites`, nagu `login/verify`), anna seanss (`issueLoginSession`) → `{ token, desk, existing: true, email }`.
5. Leitud, kuid aadress ei ole `trusted`: `{ needCode: true, email }`. Rakendus küsib `login/code`-iga koodi ja aadress on ees.
6. Ei leitud, `signup` ja aadress on dokumendist või `trusted`: ava töölaud samale aadressile → `{ token, desk: true, existing: false, email }`.
7. Muidu `{ unknown: true, email, name, trusted, hidden }`. Midagi ei looda. Kui aadress ei ole `trusted`, läheb liitumine tavalise vormi kaudu: nimi ja e-post on ees, `signup` saadab koodi ja `login/verify` seob konto. `login/code` siia ei sobi, sest tundmatule aadressile vastab see „saadetud“, aga kirja ei saada.

**Apple'i `code`** vahetatakse püsiva loa vastu sammudes 4 ja 6 ning `login/verify`-s. Alles jääb viimane luba: kui inimene eemaldas SUKODA Apple'i seadetes ja tuli tagasi, on eelmine surnud. Vahetus on enne tehingut. Kui Apple ei vasta 5 sekundiga, pääseb inimene ikka sisse ja viga läheb logisse.

**`POST /api/haldus/login/verify`** võtab juurde valikulise `identity`-välja sama kujuga. Kui kood oli õige ja kinnitus kehtib, kirjutatakse `identities` selle aadressiga. Nii piisab peidetud või `mail.ee` aadressi puhul koodist üks kord ja järgmine kord avab nupp õige koha (kuni nupp on 90 päeva kasutamata). Vigane `identity` sisenemist ei takista.

**Liitumine.** Töölaua loomine (kutsekood, kolleegi link, allikas, keel, ajavöönd, riik, teenused) tõstetakse `POST /api/haldus/signup` seest funktsiooni `openDesk(...)` ja mõlemad teed kasutavad seda. Väljad ei muutu.
- Tehing loeb kõigepealt `identities` dokumendi, siis töölaua aadressi järgi, ja loob mõlemad koos. Topeltvajutus põrkub samal dokumendil ja annab ühe töölaua. Kiri `NOTIFICATION_EMAIL`-ile läheb pärast tehingut.
- Uus koduhoidja saab ühe kirja sisenemislingiga (olemasolev `providerMagicLinkEmail`, uut teksti ei tule). Sealt avab ta töölaua arvutis, ka siis, kui aadress on peidetud.
- Peatatud töölaua (`disabled`) aadress uut töölauda ei ava: vastus 401 sama lausega.
- Nimi tuleb `signup.name`-ist, selle puudumisel tokenist. Kui kumbagi ei ole, vastus 400 „Nimi on kohustuslik“, sest pered näevad seda nime. Apple annab nime ainult esimesel korral ja rakendusele, mitte tokenis.

**Peidetud aadress.** Apple'i vahendaja võtab kirju vastu ainult registreeritud saatjalt, seega pere vastus koduhoidjale jääks kohale jõudmata.
- Töölaud, mis avati peidetud aadressiga, saab välja `emailHidden: true`. Uus `core.isHiddenEmail(email)`, `core.hidesEmail(provider, email)` ja `familyReplyTo(provider)`, mis jätab peidetud aadressi ära. Seda kasutavad kuus kohta failis `functions/haldus.js`, kus koduhoidja on vastuse saaja (`replyTo: familyReplyTo(provider)`).
- `providerReplyTo` ei muutu. See on ka kirja saaja (uus soov, sõnum, vastu võetud pakkumine) ja ilma selleta jääks peidetud aadressiga koduhoidja teadetest ilma.
- Pere vastustes on `email` tühi: `functions/haldus.js` `partners` ja `provider` ning `functions/index.js` `GET /api/me` `provider`. Telefon ja sõnumid jäävad.

**Konto kustutamine** (`POST /api/haldus/account/delete`): pärast õnnestunud kustutamist kontrollitakse `findLoginTarget(email)`. Kui samal aadressil on veel kodu või töölaud, jäävad `identities` ja Apple'i luba alles, sest nupp avab selle edasi. Muidu tühistatakse Apple'i luba ja kustutatakse dokumendid. Kõik on omaette `try/catch`-is: viga läheb Slacki (`slack.serverError`) ja vastus on ikka `deleted: true`. Kui luba ei olnud või Apple ei vastanud, on vastuses `appleManual: true` ja ekraan ütleb, kust inimene seose Apple'i seadetes eemaldab.

**„Logi välja kõigist seadmetest“** (`POST /api/haldus/logout-all` ja `logoutAllDevices` failis `functions/index.js`) katkestab ka selle aadressi seosed (`unlinkIdentities` tühjendab `usedAt`; dokument jääb, sest selles on Apple'i luba, mille kustutamine tagasi annab). Muidu pääseks koodiga seotud võõras Apple'i või Google'i konto pärast väljalogimist nupuga tagasi. Kelle konto aadress on kodu või töölaua oma, siseneb nupuga nagu enne; kes sidus koodiga, sisestab koodi veel ühe korra.

**Poe ülevaataja.** `login/code`, `signup` ja `account/delete-code` ülevaatuse haru ei muutu, kindel kood töötab edasi.

**Seadistus.** `functions/.env`: `APPLE_CLIENT_IDS`, `GOOGLE_CLIENT_IDS` (komadega, serveri ja iPhone'i klient, sest kumb neist iPhone'i tokeni `aud`-is on, selgub esimesel sisenemisel simulaatoris), `APPLE_TEAM_ID`, `APPLE_SIGNIN_KEY_ID`; `functions/index.js` annab need `createHaldus`-ele. Kliendi ID-d ei ole saladused, need on igas rakenduses näha. Saladus `APPLE_SIGNIN_KEY` on ainult funktsioonil `haldusApi`, selleks saab `router()` lisasaladuste argumendi. Puuduv saladus peatab kogu `deploy:functions`-i, sellepärast on Marko sammud enne `main`-i.

**Testid** (`functions/test/identiteet.test.js` oma RSA-võtmega ja `billing-handlers.test.js` handleritele):
- `a token with a wrong signature, audience, issuer, nonce, algorithm or a past exp signs nobody in`
- `a Google address outside Gmail and Workspace asks for the e-mail code once`
- `a new housekeeper with a non-Gmail Google address opens her desk through the form and its code, and the button works next time`
- `an Apple token opens the desk the same address already has, and no second desk`
- `a home owner linked by code opens a desk on the same address, and the button still opens the home`
- `a new housekeeper's desk carries the same fields as the form's signup` (keel, ajavöönd, riik, allikas, kolleeg)
- `a desk opened with the button opens with the e-mail code too`
- `two presses at once open one desk and send one letter` · `a suspended desk's address opens no new desk`
- `an unknown person gets no desk, no session and no stored identity`
- `a hidden address linked by one code opens the same home next time`
- `an account linked by code needs a code again after 90 days without a press`
- `an account linked to a home opens the desk on its own address, and no second one`
- `a broken identity in login/verify still signs in` · `an Apple timeout keeps the earlier token`
- `a removed household member's linked account opens nothing`
- `families never see or reply to a hidden address`
- `a hidden address still gets the new wish, the message and the accepted offer` (soov ja vastu võetud pakkumine ka teavitusena, sõnum ainult kirjaga, nagu igale töölauale)
- `deleting the account revokes Apple and removes the identities; an Apple failure still deletes the account`
- `deleting the desk keeps the button for a home on the same address`
- `the reviewer's fixed code still works` (olemasolevad testid, muutmata)

Testid, mis loevad `signup`-i lähtekoodi (`kasv.test.js`, `haldus-core.test.js`), hakkavad lugema `openDesk`-i. `billing-handlers.test.js` võltsandmebaas saab juurde ilma ID-ta `doc()`, `set(…, { merge: true })` ja `batch.update`. Topeltvajutust kontrollib päris tehinguga `/verify` emulaatoris.

**Failid:** `functions/lib/identiteet.js`, `functions/lib/haldus-core.js` (`isHiddenEmail`, `hidesEmail`), `functions/haldus.js` (sisenemise, liitumise ja kustutamise plokk, `router()`, kuus vastuse aadressi, pere vastused), `functions/index.js` (seadistus ja `GET /api/me`), testid, `docs/NATIIVNE-RAKENDUS.md` (sisenemise leping), `PLATVORMIPLAAN_2026.md` §3.1 (üks lause: Google ja Apple ei ole enam „kui keegi küsib“).

**Väljapanek** (Marko sõnaga): `haldusApi`, `portalExtrasApi`, `adminProvidersApi`, `lunastaApi`, `getClientProfile`, `logoutAllDevices`, põhikaustast, sest `functions/.env` on seal.

### Lõik 2: rakendus

- Paketid `google_sign_in` 7.2 ja `sign_in_with_apple` 8.2, mõlemad võtavad vastu `nonce`-i. Uus `mobile/lib/identity.dart` liidese taga nagu `push.dart`, testis on võlts.
- **Nupud** `sign_in.dart`-is: iPhone'is Apple ja selle all Google, Androidis Google. Ühesuurused, valged, äärejoonega, tootja logo muutmata, sama kõrged kui „Saada kood“. Must nupp jääb ekraani ainsaks põhinupuks. Kaks võrdset nuppu on erand reeglist „Never two equal buttons side by side“ (`portal-html.mdc`), sest Apple ega Google ei luba oma nuppu teisest väiksemaks teha.
- iPhone'is ei ole Google'it kunagi ilma Apple'ita (reegel 4.8).
- **Sisenemine:** nupp → telefoni kinnitus → töölaud või kodu. `needCode`: rakendus küsib koodi ise ja avab koodi sammu.
- **Tundmatu konto:** ekraan ütleb, et selle kontoga ei ole veel kodu ega töölauda, ja küsib, kes inimene on. „Olen koduhoidja“ avab töölaua, ka peidetud aadressiga. „Mul on juba kodu või töölaud“ küsib e-posti ja koodi; koodiga läheb kaasa `identity` ja järgmine kord piisab nupust.
- **Liitumine:** nupud on vormi alguses (Eestis valdkondade all, sest valik läheb kaasa), siis „või e-postiga“, nimi, e-post ja piirkond. Nupp avab töölaua kohe, piirkonna saab lisada hiljem. Kui `existing` on `false` ja valitud on koristus, kirjutab rakendus vastuse `email`-i `signupKey` alla enne töölaua avamist, et hinnasamm tuleks nagu praegu.
- Kinnitus on ainult mälus ja kaob, kui rakendus suletakse. „Logi välja“ logib välja ka Google'i pakist, et järgmine kord saaks valida teise konto.
- iOS: õigus `com.apple.developer.applesignin`, `Info.plist`-is Google'i tagasipöördumise skeem. Kliendi ID-d on koodis (`mobile/lib/identity.dart`), sest need ei ole saladused ja ehituse lisaseadet ei saa nii unustada. `PrivacyInfo.xcprivacy` saab juurde `NSPrivacyCollectedDataTypeUserID`.
- **Tekstid** et, en, ru, es võtmetega `app.*` (`shell.*` võti peab olema ka `public/app.js`-is; sinna lähevad tekstid lõigus 3). Apple'i nupul on lubatud ainult Apple'i enda kolm teksti ja nende tõlked, meie kasutame „Continue with Apple“. Kõik läbi `/keelekontroll`.
- **`privaatsus.html`:** Apple ja Google sisenemisel, mida neilt saame (nimi, e-post, konto tunnus) ja mis konto kustutamisel juhtub. **`docs/POOD.md`** vormid: rida „Apple'i või Google'i konto tunnus“ (Apple: User ID; Play: User IDs; rakenduse töö), Play küsimuses konto loomise viiside kohta ka „OAuth“, ülevaatuse märkustes üks lause nuppude kohta.
- Testid: nupud platvormi järgi, iPhone'is mitte kunagi Google ilma Apple'ita, sisenemine, liitumine, hinnasamm, `needCode`, tundmatu konto, katkestatud kinnitus (vaikus, viga ei näidata), ühenduseta, ülevoolu maatriks neljas keeles.
- `/verify`: iPhone'i simulaator ja Androidi emulaator Google'i kontoga. Päris Apple'i kinnitust saab proovida TestFlightis Marko telefonis.

## Marko sammud

Võtmeid ega nende sisu Claude ei loe. Firebase'i projekt on `sukoda-77b52`, konsoolis konto `/u/1/`.

**Enne kui lõik 1 läheb `main`-i**
1. ✅ 23.12.2026: rakendusel `ee.sukoda.app` on „Sign in with Apple“ sees (primary App ID). Järgmine iPhone'i ehitus teeb profiili ise uuesti.
2. ✅ 23.12.2026: võti „SUKODA sisenemine“, Key ID `5KC77QKZ66`, fail `~/.sukoda/SignInWithApple_5KC77QKZ66.p8`. Apple annab faili ainult üks kord; teine eksemplar on Firebase'i saladuses (samm 5).
3. ✅ 23.12.2026: Services → „Sign in with Apple for Email Communication“, domeenid `sukoda.ee` ja `send.sukoda.ee` on registreeritud. Kui kirjad hakkavad minema `sukoda.app` domeenilt, lisa ka see, muidu peidetud aadressiga inimene kirju ei saa.
4. ✅ 23.12.2026: Google Auth Platform (projekt `sukoda-77b52`), avaldatud kõigile Google'i kontodele.
   - Nimi SUKODA, avaleht `https://sukoda.ee`, privaatsus `https://sukoda.ee/privaatsus`, tingimused `https://sukoda.ee/tingimused`, domeen `sukoda.ee`. Logo on tühi. Rakendus küsib ainult õigusi `openid`, `email` ja `profile`.
   - Toe aadress on `sukoda@googlegroups.com`, tasuta Google'i grupp Marko kontol. `hello@sukoda.app` ei sobinud: Google lubab toeks ainult sisselogitud konto aadressi või grupi, mida see konto haldab.
   - Kliendid: „SUKODA server“ (Web), `1009340030516-5f66kqb8qmtnjk1jqrs59gn2rd59hce5.apps.googleusercontent.com`; „SUKODA iOS“, `1009340030516-e7eh66t11upq1ie8jvle190bn535nfth.apps.googleusercontent.com`; neli Androidi oma: Marko Maci arendusvõti ja Play kolm allkirjavõtit (praegune, varasem ja kvantkindel). Serveri kliendi salajast võtit SUKODA ei kasuta.
   - Domeen `sukoda.ee` on 23.12.2026 Search Console'is kinnitatud (konto `/u/1/`, TXT-kirje Cloudflare'is; kirje peab alles jääma). Pooleli: alates 24.12.2026 õhtust vajuta Branding lehel „View issues“ → „I have fixed the issues“, sest Google palub pärast kinnitust ööpäeva oodata. Sisenemist see ei takista: iPhone'i simulaatoris näitas Google'i leht 23.12.2026 nime SUKODA ja meie privaatsuse ja tingimuste linke.
5. ✅ 23.12.2026: saladus `APPLE_SIGNIN_KEY` on Firebase'is, versioon 1.
6. ✅ 23.12.2026: `functions/.env`-is põhikaustas on `APPLE_CLIENT_IDS`, `APPLE_TEAM_ID`, `APPLE_SIGNIN_KEY_ID` ja `GOOGLE_CLIENT_IDS` („SUKODA server“ ja iOS-i kliendi ID).

**Enne lõigu 2 poodi saatmist**

7. Play Console → „Data safety“ ja App Store Connect → „App Privacy“: uus rida failist `docs/POOD.md`.
8. Proovi oma telefonis TestFlighti ja Play testraja ehitust: siseneda, välja logida, uuesti siseneda. Kui Androidis Google'i leht sulgub ja midagi ei juhtu, on vale allkirjavõti Google'i kliendi küljes, mitte sinu vajutus: pakk ei oska neid kahte eristada.

## Otsused

Marko, 23.12.2026:
1. **Kes ja kus:** kõigepealt rakendus, koduhoidja ja pere korraga. Sisenemise ekraan on üks, seega lisatööd ei ole. Liituda saab nupuga ainult koduhoidja. Veeb tuleb pärast oma plaaniga.
2. **Nupud:** iPhone'is Apple ja Google, Androidis Google, e-posti kohal. Soovitus oli igas telefonis üks nupp; Marko valis iPhone'i mõlemad. Nii saab nupuga siseneda ka see, kelle töölaud või kodu on Gmaili aadressil, aga Apple'i konto teisel.
3. **Tundmatu konto:** ekraan küsib, kes inimene on. Koduhoidja avab uue töölaua, ka peidetud aadressiga. Kellel on juba kodu või töölaud, kinnitab selle üks kord e-posti koodiga ja edaspidi piisab nupust.
4. **Liitumine:** töölaud avaneb kohe ja piirkonna saab lisada hiljem. Meilile tuleb üks kiri sisenemislingiga, et töölaua saaks avada ka arvutis.

## Väljaspool skoopi

- Aegunud seoste koristamine: kelle aadressil enam kodu ega töölauda ei ole ja kes kontot ise ei kustutanud, selle `identities` dokument jääb alles, nagu ka aegunud seansid. Sisse see ei lase.
- Kellel on samal `mail.ee`-taolisel Google'i aadressil nii kodu kui ka töölaud ja kes vajutab nuppu liitumisvormis, jõuab koodiga koju, mitte töölauale. Harv ja midagi ei lähe kaotsi.
- Kui töölaud avanes, aga vastus jäi võrgu tõttu tulemata, viib teine vajutus otse töölauale ja hinnasamm jääb vahele. Hinnad saab lisada Kontos.
- Apple Androidis: vajab veebi suunamist. Kes vahetab iPhone'i Androidi vastu ja sisenes Apple'iga, siseneb e-posti koodiga; peidetud aadressiga koduhoidja näeb oma aadressi Konto lehel.
- Veebi nupud: lõik 3 oma plaaniga.
- Apple'i serveriteated (inimene tühistab loa Apple'i seadetes): Apple nõuab neid Lõuna-Koreas, mujal soovitab. SUKODA seanss kehtib kuni 90 päeva või „Logi välja“-ni.
- Kahe olemasoleva konto ühendamine.
- Töölaua sisenemise e-posti muutmine: seda ei saa ka praegu.

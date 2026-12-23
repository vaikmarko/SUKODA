# Rakenduse panek poodidesse

Plaan on failis `docs/plaanid/2026-12-10-mobiilirakendus.md`, lõik 9. Siin on järjekord, vormide vastused ja see, mida saab teha ainult Marko. Aadresse, koode ega võtmeid siia faili ei kirjutata, sest repo on avalik.

## 1. Enne esimest esitamist

1. **Ülevaatuse aadressid.** Igal poel on kaks päris postkasti: koduhoidja ja pere. Nelja aadressi ja ühe kuuekohalise koodi lisab Marko faili `functions/.env` (`APP_REVIEW_EMAILS`, komadega, ja `APP_REVIEW_CODE`).
2. **Server.** Funktsioonid ja Hosting pannakse välja enne rakendust, sest teavitused, ülevaatuse kood ja kustutamise link on seal.
3. **Näidistöölaud.** `node scripts/seed-review.js apple … --production` ja sama `google` jaoks. Vajab `gcloud auth application-default login`. Skript jookseb uuesti enne iga esitamist ja siis, kui ülevaataja on konto kustutanud, alati tööpäeval: riigipühal on tänane päev tühi. Näidiskodude kirjad lähevad käsureal antud omaniku aadressile kujul `nimi+apple1@…`, nii et postkast peab plussmärgiga aadresse vastu võtma (Gmail võtab).
4. **Kontroll.** Mõlema aadressiga sisse, üks koduhoidja ja üks pere vaade.

## 2. Google Play

Play Console'i vormid (seis 23.12.2026):
- **Salvestatud:** privaatsuse link `https://sukoda.ee/privaatsus`, „Ads“ ja „Advertising ID“ (ei), „Content ratings“, „Government apps“, „Financial features“ ja „Health“ (ei).
- **Mustand:** „Data safety“ koos konto kustutamise lingiga `https://sukoda.ee/privaatsus#konto-kustutamine`. Esitada saab selle pärast vormi „Target audience“ ja see avaneb pärast vormi „Sign in details“.
- **Mustand:** poe leht kuues keeles (`en-US` on põhikeel, lisaks `en-GB`, `et`, `ru-RU`, `es-419` ja `es-US`): tekstid, ikoon, kaanepilt ja kuus ekraanipilti, samad mis kaustas `mobile/fastlane/metadata/android`. Viimane samm „Review“ küsib, kas pildid on tehtud tehisaruga („AI asset declaration“). See on firma kinnitus ja vastuse annab Marko.

Teenusekontol `play-release` on alates 23.12.2026 ka õigused „Manage store presence“ ja „Manage policy declarations“, ainult rakendusele SUKODA.

Marko teeb Play Console'is:
- „Sign in details“: ülevaatuse aadressid, kood ja märkused failist `mobile/fastlane/metadata/ios/review_information/notes.txt`;
- kaupleja staatus („trader status“) ja selle tingimused.

Pärast seda: „Target audience“ (18 ja vanemad), „Data safety“ esitamine, kategooria „Business“ ja kontakt tere@sukoda.ee.

Järjekord:
1. Silt `app-vX.Y.Z` saadab ehituse sisemisele testrajale.
2. Poe tekstid ja pildid. Enne rakenduse avaldamist käsitsi: Play Console → Store listings → Default store listing → „Save as draft“. GitHubi töövoog (Actions → Release → Run workflow, linnuke „texts“) sai 23.12.2026 vastuse „The caller does not have permission“ ka pärast õiguste andmist ja põhilehe salvestamist. Põhjus on teadmata, nii et pärast avaldamist tuleb seda uuesti proovida. Kui rakendus on avalik, vaatab Google muudetud teksti üle ja avaldab selle ise.
3. Play Console'is sisemiselt rajalt avaldamisele („Promote release → Production“).

## 3. App Store

Rakendus on Epic Ship OÜ enda Apple'i arendajakontol. Seis 23.12.2026: App ID `ee.sukoda.app` koos teavitustega, rakenduse kirje SUKODA (põhikeel English (U.K.)), App Store Connecti API võti ja APNs-võti on tehtud. Versioon 1.2.3 on saadetud TestFlighti (ehitus 6) ja Google Play sisemisele testrajale (silt `app-v1.2.3`): pere saab visiidi ise tühistada ja Konto read on rühmades. Versioonis 1.2.2 tulid Apple'i ja Google'i sisenemine, kaardimakse on välja võetud ning USA koduhoidja ja tema klient näevad oma sõnu ja kuupäevi. TestFlightis on sisemine testijate rühm, kus on Marko; rühm saab iga uue ehituse ise.

Arendaja nimi: Google Plays on see alates 23.12.2026 „SUKODA“ (Google vaatab nime üle, seni on näha „Epic Ship“). Apple'is on „Epic Ship OÜ“. Apple laseb nime valida ainult esimese rakenduse lisamisel, seepärast läks 23.12.2026 Marko sõnal Apple'i toele palve panna nimeks „SUKODA“ või vähemalt „Epic Ship“. Vastus tuleb konto omaniku e-postile.

Marko teeb:
- laeb APNs-võtme (`.p8`) Firebase'i (Project settings → Cloud Messaging → APNs Authentication Key), nii arenduse kui ka toodangu reale;
- määrab App Store Connectis jaotises Business kaupleja staatuse (EU Digital Services Act). Ilma selleta rakendus ELi poodides nähtav ei ole.

Väljalase käib Marko Macist. Võtmed on seal kaustas `~/.sukoda` ja Apple annab `.p8` faili alla laadida ainult üks kord, nii et kaustast peab olema varukoopia. Fail `ios.env` samas kaustas annab `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH`, `APPLE_TEAM_ID` ja `FCM_CONFIG_PATH`. Tekstide jaoks on vaja ka `REVIEW_DESK_EMAIL`, `REVIEW_FAMILY_EMAIL` ja `REVIEW_CODE`. Fastlane tuleb Homebrew Rubyga: kaustas `mobile/` üks kord `bundle install`. Seejärel samas kaustas:
1. `source ~/.sukoda/ios.env`. Kui kest ei ole Marko enda terminal, siis enne ka `export PATH="/opt/homebrew/opt/ruby/bin:$PATH" LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8`: süsteemi Rubyga `bundle` ei käivitu ja ilma UTF-8-ta katkeb ehitus veaga „invalid byte sequence in US-ASCII“.
2. `bundle exec fastlane ios testflight_build version:1.1.0` saadab ehituse TestFlighti. Versioon on sama mis Androidi sildil.
3. `bundle exec fastlane ios texts version:1.1.0` saadab tekstid, pildid, ülevaatuse märkused ja ülevaatuse sisselogimise.
4. App Store Connectis: tasuta hind, kategooria Business, privaatsuse ja vanusepiiri vormid (vastused on jaotises „Vastused vormidele“), ehituse valimine, kontaktisik (nimi, telefon, e-post), „Submit for Review“.

## 4. Poe lehtede keeled

| Pood | Lehed | Kellele |
|---|---|---|
| Google Play | `et`, `en-GB`, `ru-RU` | Eesti ja Euroopa |
| Google Play | `en-US`, `es-US`, `es-419` | USA; `es-419` on Play ühine leht Ladina-Ameerika hispaania keele jaoks |
| App Store | `en-GB`, `ru` | Euroopa (eesti keelt App Store ei toeta) |
| App Store | `en-US`, `es-MX` | USA; muud hispaania keelt Apple USA poes ei näita |

- USA lehtedel on „house cleaner“ ja „limpieza de casas“, sest nii otsitakse. `en-GB` jääb sõnale „housekeeper“, nagu rakendus ise.
- `es-US` ja `es-419` failid on ühesugused. Kui üks muutub, muutub ka teine.
- USA lehtede pildid tehakse USA näidistöölaual: `node scripts/seed-review.js google … en --us` ja sama `es` jaoks, emulaatoris. Seal on dollarid ja kell „2:30 PM“.

## 5. Vastused vormidele

Samad andmed on kirjas failis `mobile/ios/Runner/PrivacyInfo.xcprivacy`. Kui üks muutub, muutuvad ka teised.

| Andmed | Apple | Google Play | Milleks |
|---|---|---|---|
| Nimi, e-post, telefon, aadress | Contact Info | Personal info | rakenduse töö |
| Soovid, sõnumid, märkmed, kodu juhised | Other User Content | Messages → Other in-app messages; App activity → Other user-generated content | rakenduse töö |
| Visiitide hinnad ja kuu kokkuvõte | Other Financial Info | Financial info → Other financial info | rakenduse töö |
| Apple'i või Google'i konto tunnus, kui inimene siseneb nupuga | User ID | Personal info → User IDs | rakenduse töö |
| Teavituste aadress | Device ID | Device or other IDs | rakenduse töö |
| Millal kodu viimati avati | Product Interaction | App activity → App interactions | analüüs |

Kõigi ridade kohta: seotud inimesega, jälgimiseks ei kasutata, kolmandatele ei müüda. Play küsimused: andmeid kogutakse, ühendus on krüpteeritud, kasutaja saab andmed kustutada. Konto loomise viisid: „Username and other authentication“ (e-posti kood) ja „OAuth“ (Apple'i ja Google'i nupp). Teenusepakkujad (Firebase, Resend), kes töötlevad andmeid SUKODA nimel, ei ole Play mõistes jagamine.

- **Vanusepiir:** vägivalda, hasartmänge ega täiskasvanute sisu ei ole. Küsimusele sõnumite kohta on vastus „jah“: koduhoidja ja pere kirjutavad omavahel. Avalikku sisu ega võõrastega suhtlemist ei ole.
- **Krüpteerimine:** ainult tavaline HTTPS, `ITSAppUsesNonExemptEncryption = NO` on rakenduses kirjas.
- **Ostud:** rakenduses ei osteta ega maksta midagi. Pere maksab koduhoidjale otse (Marko 23.12.2026). Kui ülevaataja küsib Pro paketi kohta: rakendus on veebitööriista tasuta kaaslane (reegel 3.1.3(f)).
- **Link „Tingimused“:** sisselogimise vaates ja Kontos avaneb veebis tingimuste leht, kus on ka Pro paketi hind. Kui Apple peab seda viiteks ostule väljaspool rakendust (3.1.3(f)), võtame lingi rakendusest välja ja esitame uuesti.

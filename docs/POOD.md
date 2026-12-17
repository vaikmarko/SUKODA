# Rakenduse panek poodidesse

Plaan on failis `docs/plaanid/2026-12-10-mobiilirakendus.md`, lõik 9. Siin on järjekord, vormide vastused ja see, mida saab teha ainult Marko. Aadresse, koode ega võtmeid siia faili ei kirjutata, sest repo on avalik.

## 1. Enne esimest esitamist

1. **Ülevaatuse aadressid.** Igal poel on kaks päris postkasti: koduhoidja ja pere. Nelja aadressi ja ühe kuuekohalise koodi lisab Marko faili `functions/.env` (`APP_REVIEW_EMAILS`, komadega, ja `APP_REVIEW_CODE`).
2. **Server.** Funktsioonid ja Hosting pannakse välja enne rakendust, sest teavitused, ülevaatuse kood ja kustutamise link on seal.
3. **Näidistöölaud.** `node scripts/seed-review.js apple … --production` ja sama `google` jaoks. Vajab `gcloud auth application-default login`. Skript jookseb uuesti enne iga esitamist ja siis, kui ülevaataja on konto kustutanud, alati tööpäeval: riigipühal on tänane päev tühi. Näidiskodude kirjad lähevad käsureal antud omaniku aadressile kujul `nimi+apple1@…`, nii et postkast peab plussmärgiga aadresse vastu võtma (Gmail võtab).
4. **Kontroll.** Mõlema aadressiga sisse, üks koduhoidja ja üks pere vaade.

## 2. Google Play

Marko teeb Play Console'is:
- teenusekontole `play-release` lisaõigus „Manage store presence“, muidu poe tekstide saatmine ei õnnestu;
- „App access“: ülevaatuse aadressid, kood ja märkused failist `mobile/fastlane/metadata/ios/review_information/notes.txt`;
- „Data safety“, „Content rating“, „Target audience“ (18 ja vanemad), „Ads“ (reklaame ei ole), kategooria „Business“, kontakt tere@sukoda.ee;
- konto kustutamise link `https://sukoda.ee/privaatsus#konto-kustutamine`, privaatsuse link `https://sukoda.ee/privaatsus`.

Järjekord:
1. Silt `app-vX.Y.Z` saadab ehituse sisemisele testrajale.
2. GitHubis Actions → Release → Run workflow, linnuke „texts“: tekstid ja pildid lähevad Playsse. Kui rakendus on juba avalik, vaatab Google muudetud teksti üle ja avaldab selle ise.
3. Play Console'is sisemiselt rajalt avaldamisele („Promote release → Production“).

## 3. App Store

Marko annab või teeb:
- Apple Developeri konto Team ID;
- App Store Connecti API võtme rolliga Admin (Key ID, Issuer ID ja `.p8` fail). Võti jääb Marko arvutisse;
- APNs-võtme (`.p8`) ja selle üleslaadimise Firebase'i (Project settings → Cloud Messaging);
- rakenduse kirje App Store Connectis: nimi SUKODA, `ee.sukoda.app`, põhikeel English (U.K.), tasuta, kategooria Business;
- kui konto kuulub kellelegi teisele kui Epic Ship OÜ, konto omaniku kirjaliku nõusoleku, et rakendus avaldatakse tema konto alt.

Väljalase käib Marko Macist, sest allkirjastamist ei ole veel saanud proovida. Kui esimene üleslaadimine on õnnestunud, saab sama rea lisada GitHubi töövoogu. Mac vajab fastlane'i (`brew install fastlane`). Kaustast `mobile/`, keskkonnas `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH`, `APPLE_TEAM_ID` ja `FCM_CONFIG_PATH` (mõlemad failiteed täispikad), tekstide jaoks ka `REVIEW_DESK_EMAIL`, `REVIEW_FAMILY_EMAIL` ja `REVIEW_CODE`:
1. `fastlane ios testflight_build version:1.0.0` saadab ehituse TestFlighti.
2. `fastlane ios texts version:1.0.0` saadab tekstid, pildid, ülevaatuse märkused ja ülevaatuse sisselogimise.
3. App Store Connectis: ehituse valimine, kontaktisik (nimi, telefon, e-post), „Submit for Review“.

## 4. Vastused vormidele

Samad andmed on kirjas failis `mobile/ios/Runner/PrivacyInfo.xcprivacy`. Kui üks muutub, muutuvad ka teised.

| Andmed | Apple | Google Play | Milleks |
|---|---|---|---|
| Nimi, e-post, telefon, aadress | Contact Info | Personal info | rakenduse töö |
| Soovid, sõnumid, märkmed, kodu juhised | Other User Content | Messages → Other in-app messages; App activity → Other user-generated content | rakenduse töö |
| Visiitide hinnad ja kuu kokkuvõte | Other Financial Info | Financial info → Other financial info | rakenduse töö |
| Teavituste aadress | Device ID | Device or other IDs | rakenduse töö |
| Millal kodu viimati avati | Product Interaction | App activity → App interactions | analüüs |

Kõigi ridade kohta: seotud inimesega, jälgimiseks ei kasutata, kolmandatele ei müüda. Play küsimused: andmeid kogutakse, ühendus on krüpteeritud, kasutaja saab andmed kustutada. Teenusepakkujad (Firebase, Resend), kes töötlevad andmeid SUKODA nimel, ei ole Play mõistes jagamine.

- **Vanusepiir:** vägivalda, hasartmänge ega täiskasvanute sisu ei ole. Küsimusele sõnumite kohta on vastus „jah“: koduhoidja ja pere kirjutavad omavahel. Avalikku sisu ega võõrastega suhtlemist ei ole.
- **Krüpteerimine:** ainult tavaline HTTPS, `ITSAppUsesNonExemptEncryption = NO` on rakenduses kirjas.
- **Ostud:** rakenduses ostetavat ei ole. Kui ülevaataja küsib Pro paketi kohta: rakendus on veebitööriista tasuta kaaslane (reegel 3.1.3(f)), pere tellitud töö tehakse päriselt kodus (3.1.3(e)).

## 5. Ülekanne teisele kontole

1. **Apple:** vana konto omanik valib App Store Connectis „Transfer App“, uus konto võtab vastu. Pärast ülekannet teeb uus konto uue APNs-võtme ja laeb selle Firebase'i, muidu iPhone'i teavitused lõpevad. Team ID ja API võti vahetuvad.
2. **Google:** rakendus on juba Epic Ship OÜ kontol, ülekannet ei ole vaja.
3. Pärast Team ID muutumist logib esimene uuendus iPhone'i kasutajad tõenäoliselt ühe korra välja, sest võtmehoidja on seotud kontoga.

# Natiivne rakendus (App Store ja Google Play): mida server juba ootab

Rakendus kasutab samu API-sid mis veeb (`/api/me/*`, `/api/haldus/*`) ja sama 6-kohalist sisenemiskoodi. Allpool on neli asja, mis on poodide jaoks serveris valmis. Rakendus on kaustas `mobile/`, plaan on failis `docs/plaanid/2026-12-10-mobiilirakendus.md`.

## 1. Päis igal päringul

`X-Sukoda-App: ios` või `X-Sukoda-App: android`

Selle päisega ei näita töölaud paketi hinda ega ostunuppu (`billing.plans` on tühi, `billing.purchase` on `false`), kodude piiril ei soovitata suuremat paketti ja `billing/checkout` ning `billing/resume` vastavad 403. Paketti ostetakse veebis. Tasuta pakett (kuni 5 kodu) töötab rakenduses tavapäraselt.

Kodude piiril vastab `POST /api/haldus/customers` koodiga 402: `{ error: { et, en, ru }, upgrade, plan, limit, homes }`. Päisega on `upgrade` `false` ja tekst ütleb ainult piiri. Rakendus näitab `error[keel]` ega paku suuremat paketti.

Kui rakendus kasutab veebilehti (WebView), peab päise saatma ka leht. Töölaua `api()` seda praegu ei tee.

## 2. Push (FCM, iOS-il APNs kaudu)

- Pärast sisenemist ja teavituste lubamist: `POST /api/haldus/push` kehaga `{ "token": "<FCM token>", "platform": "ios" | "android" }`. Sama päring tokeni uuenemisel.
- Enne väljalogimist: `POST /api/haldus/push/remove` kehaga `{ "token": "<FCM token>" }`.
- Mõlemad töötavad nii elaniku kui tegija sessiooniga (`Authorization: Bearer <token>`).
- Teatel on `data.type` (üks viiest: `morning`, `new_request`, `visit_tomorrow`, `rhythm_due`, `request_status`) ja `data.url`, kuhu teate puudutus viib.
- Veebi (PWA) teavitused jäävad tööle; sama inimene saab teate mõlemasse.

Markol on vaja Firebase'i konsoolis: Project settings → Cloud Messaging → Apple app configuration → lae üles APNs Auth Key (.p8, Apple Developeri kontolt). Androidil eraldi võtit ei ole.

## 3. Konto kustutamine

1. `POST /api/haldus/account/delete-code` saadab konto e-postile 6-kohalise koodi. Vastus `{ sent: true, email }`.
2. `POST /api/haldus/account/delete` kehaga `{ "code": "123456" }` kustutab kohe. Vastus `{ deleted: true }`; rakendus kustutab seejärel oma tokeni. Kui inimene sisenes Apple'iga ja Apple luba tagasi ei võtnud, on vastuses ka `appleManual: true`: rakendus ütleb, kust ta SUKODA Apple'i seadetes ise eemaldab.

Partnerilepinguga töölaud (Arco järelteenindus) saab 403 ja juhise kirjutada tere@sukoda.ee.

## 4. Sisenemine ja sessioon

1. `POST /api/haldus/login/code` kehaga `{ "email": "…" }` saadab 6-kohalise koodi. Tundmatu aadress saab samuti vastuse `{ sent: true }`, kuigi kirja ei saadeta. Vigane aadress saab 400, liiga palju katseid 429 ja kirja nurjumine 500.
2. `POST /api/haldus/login/verify` kehaga `{ "email": "…", "code": "123456" }` **ilma väljata `app`**. Vastus `{ token, desk }`: kui `desk` on `true`, avab rakendus töölaua, muidu kodu. Väli `app` on veebi kahe eraldi lehe jaoks: sellega vastaks server 409, kui aadress kuulub teisele vaatele.
3. Töölaud kutsub iga avamise järel üks kord `POST /api/haldus/auth/validate` kehaga `{ "token": "…" }`. See kontrollib selle seadme sessiooni ja pikendab seda 90 päeva võrra. Seejärel `GET /api/haldus/me`.
4. Kodu kutsub `GET /api/me`, mis kontrollib ja pikendab sessiooni ning annab kodu andmed.
5. Ainult vastus 401 (ja `auth/validate` vastus 400) tähendab, et sessioon on läbi. Ajapiir, 429 ja serveri viga jätavad sessiooni alles ja rakendus pakub „Proovi uuesti“.
6. „Logi välja“: nii töölaud kui ka kodu saadavad `POST /api/haldus/logout`, mis lõpetab ainult selle seadme sessiooni. Teised seadmed jäävad sisse, ka kodu omaniku omad: igal seadmel on oma sessioon. Token kustub telefonist ka siis, kui server ei vasta.
7. Poe ülevaatus: failis `functions/.env` (see ei ole git'is) on `APP_REVIEW_EMAILS` ja `APP_REVIEW_CODE`. Loetletud aadressid saavad `login/code` ja `account/delete-code` peale kirja asemel selle kindla koodi. Kehtivat koodi ei kirjutata üle, nii et 5 vale katse järel on kood lukus, kuni see aegub (10 minutit). Kui väärtusi pole, ei muutu midagi. Funktsioonid pannakse välja põhikaustast, sest `.env` ei ole git'is.
8. „Jätka Apple'iga“ ja „Jätka Google'iga“: `POST /api/haldus/login/identity` kehaga `{ "provider": "apple" | "google", "idToken": "…", "nonce": "…", "code": "…" }`. Rakendus teeb juhusliku `nonce`-i (vähemalt 16 märki; Apple'il iga vajutuse, Google'il iga käivituse kohta), annab telefonile selle `sha256` ja serverile algse. `code` on Apple'i ühekordne kood, Google'il seda ei ole. Liitumisel lisandub `"signup": { … }` samade väljadega, mis `POST /api/haldus/signup` kehas. Kellel on samal aadressil nii kodu kui ka töölaud, jõuab koju; `"app": "desk"` avab töölaua. Vastused:
   - `{ token, desk, existing, email }`: sees, nagu `login/verify` järel. `existing: false` tähendab, et töölaud avati praegu.
   - `{ needCode: true, email }`: sellel aadressil on kodu või töölaud, aga Google ei vastuta aadressi eest. Rakendus küsib `login/code`-iga koodi ja saadab `login/verify` kehas kaasa `"identity": { provider, idToken, nonce, code }`. Järgmine kord piisab nupust.
   - `{ unknown: true, email, name, trusted, hidden }`: kodu ega töölauda ei ole ja midagi ei loodud. Kui `trusted` on `false`, käib liitumine vormi ja koodiga.
   - Ühe lausega neljas keeles: 401, kui kinnitus ei kehti või töölaud on peatatud; 404, kui seda nuppu ei ole serveris seadistatud; 400, kui liitujal puudub nimi.

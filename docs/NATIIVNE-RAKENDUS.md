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
2. `POST /api/haldus/account/delete` kehaga `{ "code": "123456" }` kustutab kohe. Vastus `{ deleted: true }`; rakendus kustutab seejärel oma tokeni.

Partnerilepinguga töölaud (Arco järelteenindus) saab 403 ja juhise kirjutada tere@sukoda.ee.

## 4. Sisenemine ja sessioon

1. `POST /api/haldus/login/code` kehaga `{ "email": "…" }` saadab 6-kohalise koodi. Tundmatu aadress saab samuti vastuse `{ sent: true }`, kuigi kirja ei saadeta. Vigane aadress saab 400, liiga palju katseid 429 ja kirja nurjumine 500.
2. `POST /api/haldus/login/verify` kehaga `{ "email": "…", "code": "123456" }` **ilma väljata `app`**. Vastus `{ token, desk }`: kui `desk` on `true`, avab rakendus töölaua, muidu kodu. Väli `app` on veebi kahe eraldi lehe jaoks: sellega vastaks server 409, kui aadress kuulub teisele vaatele.
3. Töölaud kutsub iga avamise järel üks kord `POST /api/haldus/auth/validate` kehaga `{ "token": "…" }`. See kontrollib selle seadme sessiooni ja pikendab seda 90 päeva võrra. Seejärel `GET /api/haldus/me`.
4. Kodu kutsub `GET /api/me`, mis kontrollib ja pikendab sessiooni ning annab kodu andmed.
5. Ainult vastus 401 (ja `auth/validate` vastus 400) tähendab, et sessioon on läbi. Ajapiir, 429 ja serveri viga jätavad sessiooni alles ja rakendus pakub „Proovi uuesti“.
6. „Logi välja“: töölaud saadab `POST /api/haldus/logout`, mis lõpetab ainult selle seadme sessiooni. Kodul sellist teed veel pole, rakendus kustutab tokeni telefonist (lõik 2 muudab seda). Token kustub telefonist ka siis, kui server ei vasta.

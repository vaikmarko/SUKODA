# Võõra aadressiga ei pääse kellegi koju: olemasoleva koduga seob kutsekoodi alles omaniku kinnitus

## TL;DR
🎯 Kutsekood seob spetsialisti olemasoleva koduga alles siis, kui kodu omanik on seda kirjas olevast lingist kinnitanud.
Selle pärast ei pea elanik enam muretsema, et keegi tema e-posti sisestades tema koju pääseb: ilma tema vajutuseta ei näe spetsialist kodu.
Mis puudub või on katki: spetsialisti kutsekood on avalik. Lunasta lehel võis sisestada ükskõik kelle e-posti ja kui sellel aadressil oli kodu vaba kohaga, seoti spetsialist kohe sellega. Spetsialist nägi kodu ja sai kirja aadressi ja telefoniga. Koristaja nägi ka uksekoodi ja sai töölaualt „saada link uuesti“ kaudu omaniku sisenemislingi.
Mida teen: kui aadressil on juba kodu, saadab server sellele aadressile kirja nupuga „Kinnita“. Lingist avaneb lunasta leht, kus on spetsialisti nimi ja kodu aadress. Alles nupuvajutus seob spetsialisti, saadab talle teate ja avab elanikule tema kodu.
Visuaalne mõju: lunasta lehel on kaks uut olekut: kinnitus ühe nupuga ja „see link ei kehti enam“. Ekraani „Sinu kodu on portaalis“ tekst juhatab nüüd kirja juurde. Elanikule läheb uus kiri.
Mida testida: 1) ava spetsialisti kutselink ja sisesta e-post, millel on juba kodu; 2) kiri tuleb, töölaual kodu veel ei ole; 3) vajuta kirjas „Kinnita“ ja siis lehel „Kinnita“: kodu avaneb ja spetsialist näeb seda töölaual.

## Tehniline plaan

**Teekond.** `lunasta.html` `redeem()` → `POST /api/lunasta/redeem` (`lunastaHandlers`, `functions/haldus.js`). Haru `attachable` (kodu, mille `type` on `subscription`, olek `paid` või `cancelling` ja ameti väli tühi) kirjutas varem kohe `orders/{id}` ameti välja (`providerId`, `handymanId` jne `core.SERVICE_CATEGORIES[role].orderField`).

**Kõik ameti välja kirjutajad** (`functions/haldus.js`): `createHome` (uus kodu), lunasta seos (see auk), `tieInvitedHome` (omaniku enda kutse, `verifiedOwner`), `POST /api/me/providers/connect` (pere sessioon), lahtiühendamised ja arhiveerimine (`null`), admin. `functions/index.js` ja `scripts/` ameti välju ei kirjuta. Ainult lunasta seos usaldas võõra sisestatud aadressi.

**Uus kogu `homeJoins/{sha256(token)}`**: `{ orderId, providerId, role, code, email, expiresAt, createdAt }`. `email` on kodu omaniku aadress (`primaryEmail`). Link kehtib 7 päeva (`JOIN_DAYS`) ja ühe korra. `firestore.rules`-il pole metamärgiga reeglit, nii et klient ei pääse sellele ligi. Reegleid ei muudeta.

**Redeem, haru `attachable`**:
- Kodu ei muudeta ja sisenemislinki ei anta.
- Kui sama kodu ja sama spetsialisti kohta on alla 24 tunni vana `homeJoins`, kirja uuesti ei saadeta. Avalik kood ei saa nii kodu omanikku kirjadega üle ujutada.
- Muul juhul kirjutatakse `homeJoins` ja aadressile läheb kiri `joinHomeEmail` lingiga `https://sukoda.ee/lunasta?kinnita=<token>&lang=<kodu keel>`. Kui `sendEmail` viskab vea, kustutatakse rida kohe, et see järgmist kirja kinni ei hoiaks. Resendi vea püüab `sendEmail` ise kinni (Slack, `mail` kogu) ega viska; siis jääb rida alles ja uus kiri läheb päeva pärast, nagu uue kodu tervituskirjagi puhul.
- Kiri ütleb, mis juhtus: „Sinu e-posti aadressiga vastati kutsele, mille saatis {nimi}. Kui see olid sina, kinnita…“. Nii ei paista võõra sisestus kutsena.
- Kiri on kodu keeles (`langOf(order)`), mitte sisestaja lehe keeles.
- Kiri kannab spetsialisti nime `provider.name`, mitte `faceOf` (see peidab nime kodudel, mida spetsialist ei toonud) ja kodu brändi nagu kodu teisedki kirjad.
- Kirjal pole spetsialisti `replyTo`-d. Vastus läheb aadressile tere@sukoda.ee, sest kiri võib olla saadetud võõra sisestuse peale.
- Vastus on sama kuju kui uue kodu puhul: `{ state: 'done', success, provider, welcomeSent, email }`. Väli `attached` kaob.

**Mis jääb sisestajale teada.** Vastus ja ekraan on mõlemal juhul samad. Kolm märki jäävad:
- olek `already`: aadressil on kodu juba selle sama spetsialisti juures;
- vastuse aeg: uue kodu puhul läheb kolm kirja, kinnituse puhul üks;
- spetsialisti enda nimekiri: kui uut kodu ei tekkinud, on aadressil kodu vaba kohaga;
- teine sisestus sama aadressiga: kodu vaba kohaga annab kaks korda `done`, muu aadress teisel korral `already`, sest esimene sisestus lõi kodu.
Ligipääsu ükski neist ei anna. Sama teadmise annab ka töölaua „Lisa klient“ (`EXISTING_ORDER`), nii et see ei ole uus.

**Uus `POST /api/lunasta/join` `{ token, confirm }`**:
- Vale kujuga token, puuduv või aegunud `homeJoins` annab 404 `{ state: 'joinGone' }`. Aegunud dokument kustutatakse.
- `validateCard(join.code)`:
  - `provider_full` annab 409 `{ state: 'provider_full', provider }` ja dokument jääb alles, nii et omanik saab hiljem uuesti proovida;
  - iga teine olek peale `invite`, teine `providerDoc.id` või `primaryTrade(provider) !== join.role` annab `joinGone` ja dokument kustutatakse.
- Ilma `confirm`-ita on vastus `{ state: 'join', provider, address }` ja midagi ei kirjutata. Leht näitab, kes ja millisesse koju tuleb. Kirja eelvaade või turvaskanner, mis avab GET-lingi, ei seo midagi.
- `confirm: true` käivitab tehingu, mis loeb kõigepealt `homeJoins` ja kodu ning kirjutab siis:
  - seos tehakse ainult siis, kui kodu on endiselt `paid` või `cancelling`, `primaryEmail(order) === join.email` (omanik ei ole vahetunud) ja ameti väli on tühi;
  - siis kirjutatakse ameti väli, nimi ja `homeZonePatch` tehingus loetud kodu pealt ning `homeJoins` kustutatakse;
  - muul juhul kustutatakse `homeJoins` ja vastus on `joinGone`.
- Pärast seost kasutavad `inviteProviderEmail` ja `issueClientToken` tehingus loetud ja muudetud kodu, mitte redeem'i aegset. Vastus on `{ state: 'joined', url }`. Tervituskirja ei saadeta, sest inimene on juba lehel.
- Sessioon ei ole `verified`: otsuse 7 järgi avab lunasta ainult oma kodu.
- Teine vajutus vastab `joinGone`. Seepärast ütleb `joinGoneText`, et link on kasutatud või aegunud, ja nupp viib rakendusse: kui spetsialist on juba lisatud, näeb ta seda seal.

**Konto kustutamine** (`deleteResidentAccount`) kustutab omaniku kodude `homeJoins` read `orderId` järgi, nagu `partnerInvites`. Kustutatud spetsialisti rida aegub iseenesest, sest `validateCard` vastab siis `notfound`.

**Leht `lunasta.html`**:
- `init()` loeb `?kinnita=`, hoiab tokenit mälus ja kutsub kohe `history.replaceState({}, '', '/lunasta')`. Token ei jää aadressiribale ega lähe Refereriga tingimuste lehe kaudu analüütikasse.
- Seejärel küsib leht `join` eelvaate.
- Uued olekud:
  - `peeking`: „Kontrollin…“. Võrgu- või serverivea korral jääb token mällu ja nupp „Proovi uuesti“ küsib uuesti.
  - `join` ja `joining`: pealkiri, spetsialisti täisnimi, kodu aadress, üks lause ja `.p-go` „Kinnita“. Kinnitamise ajal on nupul „Kinnitan…“ ja vea korral jääb leht samaks koos veateatega.
  - `joinGone`: ainult siis, kui server vastab `joinGone`. `outcome()` kaart, `.p-go` viib aadressile `/app` olemasoleva sildiga `login`.
  - `provider_full` lingilt: nupp viib aadressile `/app`, mitte koodi sisestama.
- `doneInviteText` peab olema tõene mõlemal juhul: „Saatsime aadressile {email} kirja. Ava selles olev link…“.
- `T` uued võtmed et/en/ru/es: `joinTitle`, `joinText`, `joinGo`, `joinGoneTitle`, `joinGoneText`, `confirming`, `retry`.

**Kiri.** `joinHomeEmail({ order, providerName, url, lang })`. Kuju on sama kui `welcomeEmail`-il: H2, tervitus ja üks lause, `ui.BTN`, väike lause. Sõnastiku `t(lang)` võtmed `subjJoin`, `joinTitle`, `joinIntro`, `joinBtn`, `joinIgnore` on neljas keeles (et, en, ru, es).

**Testid** (`functions/test/billing-handlers.test.js`):
- `a desk's invite code does not attach the desk to a home of the address someone typed`:
  - kodu ei muutu ja kodule ei teki `portalSessions` rida;
  - vastuse olek ja võtmed on samad mis uue aadressi korral;
  - spetsialistile ei lähe aadressi ega telefoni;
  - kodu omanikule läheb kodu keeles kinnituslink ilma `replyTo`-ta.
- `the home's owner adds the desk with the mailed link, once`:
  - eelvaade ei kirjuta ja näitab nime ja aadressi;
  - kinnitus seob ja spetsialist saab teate;
  - sessioon avab ainult selle kodu ja ei ole `verified`;
  - teine vajutus vastab `joinGone`.
- `a mailed join link stops when the slot was taken, the desk is off or changed trade, the home closed, its e-mail changed or it expired`: eelvaade ja kinnitus.
- `a full desk keeps the mailed link for later and joins no home`.
- `a second redeem within a day mails the owner no second link; a day later, or another desk, does`.
- `a join link whose mail failed holds no new link back`.
- `a deleted resident leaves no open join link`.
- Testide harjutus jookseb tehingu läbi ilma Firestore'i reegliteta („kõik lugemised enne kirjutusi“, tagasipööramine). Seda kontrollib `/verify` emulaatoris.

**Väravad:**
- `npm run check`;
- `/review` diff-režiimis;
- `/keelekontroll` lehe `T` võtmetele, kirja võtmetele ja muudetud `doneInviteText`-ile neljas keeles;
- `/verify` emulaatoris (Resendita, kirjad jõuavad kogusse `mail`):
  - olemasoleva aadressi redeem jätab kodu samaks ja kirjutab ühe `homeJoins` rea;
  - link telefoni laiusel et/en/ru keeles;
  - eelvaade, kinnitus, kodu spetsialisti nimekirjas ja portaal avab ainult selle kodu.

**Failid:** `functions/haldus.js` (lunasta plokk, kirja mall ja sõnastik, `deleteResidentAccount`), `lunasta.html`, `functions/test/billing-handlers.test.js`, see plaan, `PLATVORMIPLAAN_2026.md` §1 rida lunasta kohta.

## Otsused

1. **Kinnitus kirjaga** (Marko 10.12.2026). Valikud olid: kinnitus kirjaga, alati eraldi kodu või kood samal ekraanil. Kinnitus kirjaga hoiab kõik teenused ühes kodus ja ekraan ei reeda kodu olemasolu. Elanikul tuleb juurde üks vajutus.

## Deploy

Hosting enne `functions:lunastaApi`-t või koos sellega. Kui funktsioon läheb enne, avavad juba saadetud lingid vana lunasta lehe, mis `?kinnita`-t ei tunne.

## Väljaspool skoopi

- Aegunud `homeJoins`, `portalSessions` ja `loginCodes` jäävad Firestore'i alles, kuni keegi neid loeb. Firestore TTL reegel `expiresAt` väljale kustutaks need ise. See on Marko samm Google Cloudi konsoolis.
- Olek `already` ütleb koodi hoidjale, et aadress on selle spetsialisti klient. Spetsialist teab seda niikuinii. Koodi võib aga hoida ka keegi teine.
- Kodusid, mis on varem võõra sisestusega seotud, ei saa teistest eristada. Neid ei otsita.
- Koristaja töölaud saab koju, kus ta on koristaja, „saada link uuesti“ kaudu omaniku lingi (`canManageHome`). See kehtib ka pere enda kutse ja kataloogi kaudu ühendatud koristaja kohta. Pärast seda muudatust jõuab sinna ainult omaniku kinnitusega.
- `sendEmail` ei ütle kutsujale, kas Resend kirja vastu võttis. Kui seda muuta, tuleb muuta kõiki kirju korraga, mitte ainult seda.
- Ekraanil „Sinu kodu on portaalis“ on nupp „Sisene portaali“. Kinnituse puhul viib see koju, kus uut spetsialisti veel pole. Tekst juhatab kirja juurde ja nupp jäi alles.

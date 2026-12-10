# Kasvu vundament: Marko näeb iga päev, kust koduhoidjad tulevad ja kas nad jäävad

10.12.2026. Valitud suund ja agentide plaan on failis `docs/arutelud/2026-12-10-agentide-armee.md` (Marko: „Jah, võta nii“).

## TL;DR
🎯 Enne agente peavad olemas olema arvud: kust iga uus koduhoidja tuli, kas ta esimese nädalaga alustas ja kas ta 28. päeval programmi päriselt kasutab.
Selle pärast ei pea Marko enam arvama, milline kanal töötab, sest iga päeva arvud on allikate kaupa kirjas.
Mis puudub või on katki: registreerumine ei salvesta, kust koduhoidja tuli, pere vaate avamist ei märgita kuskile ja 28. päeva väravaarvu ei arvuta keegi.
Mida teen: lõik 1 salvestab igale uuele töölauale allika, märgib kodule pere viimase avamise ja öine töö kirjutab iga päeva kohta ühe koondarvude dokumendi. Lõigud 2–4 viivad arvud ja häired Slacki ning seavad paika väljalaske poodi ja tugiposti.
Visuaalne mõju: UI ei muutu. /koduomanikule lehe jagataval lingil on lõpus allika märge.
Mida testida: (1) emulaatoris /haldus?alusta&utm_source=proov kaudu loodud töölaual on `source: "proov"`; (2) pere vaate avamine kirjutab kodule `residentSeenAt`; (3) `growthStatsFor(päev)` käsitsi käivitamine kirjutab dokumendi `stats/<päev>`, kus kohortide arvud klapivad seemnega.

## Lõigud

1. **Allikas ja päeva arvud** (see lõik). Puudutab funktsioone ja kahte HTML-lehte, eelmisi lõike ei vaja. **Ehitatud ja üles läinud 10.12.2026.** Privaatsusleht ütleb nüüd, et töölaud hoiab oma allikat ja kodu viimase avamise aega ning et neist tehakse koondarve.
2. **Slack: hommik ja häired.** Vajab lõigu 1 dokumenti `stats/{päev}` ja kolme kanali webhooki saladustena. **Tööruum SUKODA ja kanalid #hommik, #järjekord ja #häired on loodud 10.12.2026, tasuta paketis.**
   - `functions/lib/slack.js` (üks fail iga välise süsteemi kohta, `functions.mdc`).
   - Kell 07:30 postitab bot #hommik kanalisse eilsed arvud.
   - #häired saab nelja liiki teateid. Öise töö viga. Vahele jäänud käivitus: iga öine töö kirjutab südamelöögi ja valvur kontrollib, et see pole vana. API 5xx-viga, sama viga kuni korra tunnis. Stripe'i webhooki viga.
   - Privaatsuslehele lisanduvad töötlejatena Anthropic ja Slack. Leht on eesti ja inglise keeles, mõlemad läbivad /keelekontrolli.
3. **Väljalase ühe käsuga ja Crashlytics.** Tehakse mobiiliplaani (`docs/plaanid/2026-12-10-mobiilirakendus.md`) lõigu 9 sees, et kaks plaani ei muudaks korraga kausta `mobile/`. Nõuded:
   - Fastlane GitHub Actionsis: uus silt saadab äpi TestFlighti ja Play sisemisele rajale.
   - Avalikuks teeb versiooni Marko klõps.
   - Poe tekstid on failidena hoidlas.
   - Crashlyticsi uus tõsine krahh jõuab #häired kanalisse (vajab lõiku 2).
4. **Post ja domeen.** Koodi ei ole, kõik on Marko klõpsud:
   - Cloudflare Email Routing parandab `sukoda.ee` MX-i ja suunab tere@ gmaili. **Tehtud 10.12.2026.**
   - Ostetakse `sukoda.app` ja `getsukoda.com`, viimane suunab esimesele. **`sukoda.app` on ostetud ja suunab Firebase'i kaudu `sukoda.ee`-le. `getsukoda.com` jäi ostmata, see pole vajalik.**
   - `hello@sukoda.app` suunatakse samamoodi. **Tehtud 10.12.2026.**
   - Gmailis saab tugipost sildi „SUKODA tugi“.

## Tehniline plaan (lõik 1)

### Kust koduhoidja tuli

- `haldus-core.js`: `providerSource({ kutse, referredBy, utm })` tagastab ühe neist väärtustest:
  - `'pere-kutse'`, kui registreerumisel oli kaasas pere kutse ja server on selle kutse ise välja andnud (`partnerInvites/{kutse}` on olemas);
  - `'kolleeg'`, kui `referredBy` on olemas;
  - puhastatud `utm_source`: väiketähtedega, ainult `a-z 0-9 . _ -`, kuni 40 märki ja algab tähe või numbriga, nii et `__proto__` ja Firestore'i reserveeritud nimed ei pääse läbi;
  - muul juhul `'otse'`.

  Reserveeritud nimed (`pere-kutse`, `kolleeg`, `otse`, `teadmata`, `admin`) annavad `utm_source`-ist tulles `'otse'`. Nii ei saa lingiga serveri allikat võltsida.
- `POST /api/haldus/signup` (`haldus.js`): uue töölaua dokumendile kirjutatakse `source: core.providerSource(…)`. Olemasoleva e-postiga registreerumine ei muuda töölauas midagi.
- `haldus.html`: `signupForm.source` tuleb aadressi `utm_source` parameetrist. Kui seda pole, loetakse sessionStorage'i võtit `sukoda_utm`, aga ainult küpsiste nõusolekuga (`sukoda_consent=accepted`). Seda võtit kirjutab `assets/js/tracking.js` avalehel ja /koduomanikule lehel.
  - Teadaolev piir: nõusolekuta külastaja allikas jääb alles ainult siis, kui link viib otse aadressile `/haldus?alusta&utm_source=…`. Reklaamid ja agendid lingivad seepärast otse töölaua registreerumisele.
- `koduomanikule.html`: jagatava lingi lõppu lisandub `&utm_source=koduomanikule`. Lingi kuju testis (`haldus-core.test.js`) muutub sama rida.
- Rühmad, mis pole linkidest:
  - admini loodud töölaud on rühmas `'admin'` (`createdBy`);
  - enne deploy'd loodud töölaud on rühmas `'teadmata'`.

  Tagantjärele allikat ei täideta.

### Pere avas oma vaate

- `residentSeenAt` kirjutab ainult `getClientProfile` (`GET /api/me`). Seda kutsuvad nii minu.html kui ka äpp alati, kui kodu avatakse.
  - Omaniku sessioon: väli lisandub olemasolevasse oodatud `update`-i, nii et uut kirjutust ei tule.
  - Pereliikme sessioon: üks oodatud `update({ residentSeenAt })` `try/catch`-iga. Viga logitakse ja vastus läheb edasi.
- `authenticateClient`-i, `resolvePortalSession`-it ja `validatePortalToken`-it ei muudeta, seega auth ja sessioonid jäävad samaks.
- Töölaud `residentSeenAt`-i ei näe, sest `serializeCustomer` loetleb väljad ükshaaval.
- Kui elanik kustutab konto ja arendaja kodu kirje jääb alles, kustutab `residentRecordPatch` ka `residentSeenAt`-i.
- Teadaolev piir: koduhoidja saab kodu lingi ise avada (haldus.html näitab seda kopeerimiseks). Selline avamine läheb arvesse pere avamisena.

### Öine töö `computeGrowthStats`

- Asub `haldus.js` teiste öiste tööde kõrval: `'30 4 * * *'`, `Europe/Tallinn`, `timeoutSeconds: 300`, saladusi ei kasuta. Eksport tuleb `index.js` teiste öiste tööde juurde.
- Töö sisu on funktsioonis `growthStatsFor(day)`, mida saab `functions:shell`-is käsitsi käivitada.
- Päev D on eile Tallinna aja järgi.
- Puhtad funktsioonid `haldus-core.js`-is, igaühel oma testid:
  - `growthWindows(D)`: päeva D, 7. päeva kohordi (D−7) ja 28. päeva kohordi (D−28) algus ja lõpp, arvutatud `localDayStartIso` abil.
  - `growthRow({ createdAtMs, homes, bookings })` annab `{ homes, familySeen, week1, week4Done }`. Reeglid:
    - aktiivne kodu on `paid` või `cancelling`;
    - pere avamine loeb, kui `residentSeenAt >= createdAt`, sest pere kutsel tulnud kodu võis olla avatud juba enne töölaua sündi;
    - määratlused on plaanist „Kasv masinatega“ (`docs/plaanid/2026-12-09-kasv-masinatega.md`): „nädalaga on lisatud üks kodu ja üks visiit“ ning „4. nädalal on vähemalt üks visiit märgitud tehtuks“;
    - 1. nädal: visiidi `createdAt` on vahemikus [createdAt; +7 p) ja visiit pole `cancelled`. Visiidi enda kuupäev võib olla hiljem;
    - 4. nädal: visiit on `completed` ja selle `completedAt` on vahemikus [+21 p; +28 p);
    - mõlemad loevad hetke, mil asi juhtus, mitte visiidi päeva, nii et hilisem jooks annab sama vastuse. Iga kirjutaja, kes visiidi tehtuks märgib, kirjutab ka `completedAt`-i.
  - `activated(row)`: `homes >= 1 && week1`.
  - `gatePassed(row)`: `homes >= 3 && familySeen && week4Done` (värav plaanist „Kasv masinatega“).
  - `tallyBySource(rows)` ja `cohortTally(rows, snapshot)`. Kohordi nimetaja tuleb selle päeva dokumendist `stats/{kohordi päev}.newProviders`, nii et kustutatud töölaud jääb nimetajasse ja loetakse läbikukkunuks. Kui dokumenti pole (esimesed 28 päeva), loetakse elavaid töölaudu ja märgitakse `denominator: 'live'`.
- Päringud:
  - **Uued ja kohordi töölauad:** `providers`, `createdAt` päeva vahemikus.
  - **Kodud:** `loadProviderOrders`.
  - **Visiidid:** üks päring töölaua kohta, `providerId ==` koos `select('status', 'createdAt', 'completedAt')`. Kuni 28 päeva vanal töölaual on neid vähe. Indeksifaili ei muudeta.
  - **Kokku `count()`-iga:**
    - `homesActive`: `status in [paid, cancelling]`;
    - `visitsDone`: `completedAt` päeval D (ühe välja indeks);
    - `familiesSeen`: `residentSeenAt` päeval D. Väli hoiab ainult viimast avamist, nii et hilisem jooks võib lugeda vähem.
- Töölaud loetakse `core.runGroups` abil (`concurrency` 5). Kui töölaua lugemine ebaõnnestub, logitakse selle id, töölaud jääb kohorti läbikukkununa ja läheb dokumendi välja `errors`. Nii ei tõsta viga kunagi määra.
- Töö kirjutab `stats/{D}` käsuga `set()`. Kordus hoiab päeva töölaudade arvu (`core.keepCohortSnapshot`: allika kaupa suurem arv), nii et vahepeal kustutatud töölaud jääb nimetajasse. `homesActive` on jooksu hetke arv.
- Kordusjooksu öö ise ei tee. Kui öö jääb vahele, saab päeva käsitsi uuesti käivitada (`growthStatsFor(päev)`); vahele jäänud öise töö häire tuleb lõigus 2.
- Dokumendis on ainult koondarvud. Firestore'i reeglites `stats`-kollektsiooni ei ole, nii et klient seda ei loe. Reegleid ei muudeta.
- Kulu: igal ööl loetakse kahte kohorti. Töölaua kohta on umbes 9 päringut, nii et ka 10 000 töölaua juures on lugemisi mõni tuhat.

```
stats/2026-12-10 {
  day, zone, computedAt, errors,
  newProviders: { total, bySource: { otse: 2, 'pere-kutse': 1 } },
  activated7:   { cohortDay, total, passed, denominator, bySource: { otse: { total, passed } } },
  gate28:       { cohortDay, total, passed, denominator, bySource: { … } },
  homesActive, visitsDone, familiesSeen
}
```

### Kuidas iga kriteeriumi tõestan

- `functions/test/kasv.test.js` (uus):
  - `providerSource`:
    - pere kutse on tähtsam kui kolleegi link ja `utm_source`;
    - `utm_source` puhastatakse ja muudetakse väiketähtedeks;
    - reserveeritud nimi annab `'otse'`;
    - vigane või tühi väärtus annab `'otse'`.
  - `growthWindows`: päev 2026-03-30 algab Tallinna aja keskööl, kuigi suveaeg algas 29.03, ja 28. päeva kohort on 2026-03-02.
  - `growthRow`:
    - tühistatud või aktiivsuseta kodu ei loe;
    - enne töölaua sündi avatud kodu ei loe;
    - visiidiakende piirid: päev 6,99, päev 7, päev 21, päev 27,99;
    - tühistatud ja 4. nädalal tehtuks märkimata visiit ei loe.
  - `activated` ja `gatePassed`: 2 või 3 kodu, pere ja visiidi puudumine.
  - `tallyBySource` ja `cohortTally`:
    - puuduv allikas läheb rühma `'teadmata'`;
    - nimetaja tuleb hetktõmmisest;
    - ilma hetktõmmiseta on nimetaja `'live'`.
- Ühendustestid loevad faile, nagu `haldus-core.test.js` juba teeb:
  - registreerumine kirjutab `source: core.providerSource(` uue töölaua dokumendile;
  - `getClientProfile` kirjutab `residentSeenAt`;
  - haldus.html saadab `source`-i;
  - /koduomanikule link kannab `utm_source=koduomanikule`.
- `npm run check` (lint:ui, süntaks, testid).
- `/verify` emulaatoris:
  1. registreerumine aadressil `?alusta&utm_source=proov` annab `source: "proov"`;
  2. `/api/me` kirjutab `residentSeenAt`;
  3. seemneskript loob töölauad, mille `createdAt` on päeval D−7 ja D−28, koos kodude ja visiitidega;
  4. `growthStatsFor(D)` käivitatakse `functions:shell`-is ja kontrollitakse kõiki arve.

### Failid, mida tohib puutuda

- `functions/lib/haldus-core.js`
- `functions/test/kasv.test.js` (uus)
- `functions/test/haldus-core.test.js` (lingi kuju)
- `functions/haldus.js`: registreerumise plokk, uus öine töö ja selle tagastus
- `functions/index.js`: `getClientProfile` ja eksport
- `haldus.html`: `signupForm` ja aadressi parameetrite plokk
- `koduomanikule.html`: `shareUrl` rida

`PLATVORMIPLAAN_2026.md` ei vaja muutmist (seda muudab praegu teine sessioon). Plaanis „Kasv masinatega“ märgitakse päritolumärke auk suletuks pärast deploy'd.

### Deploy (Marko käsul)

Hosting, `haldusApi`, `getClientProfile` ja `computeGrowthStats`.

## Otsused

Otsused tegin mina, sest need on mõõtmise definitsioonid ja neid saab hiljem muuta:
- kustutatud töölaud loetakse läbikukkunuks;
- ka töölaud, kuhu kunagi sisse ei logitud, läheb nimetajasse;
- aktiveerumiseks loeb esimesel nädalal lisatud iga tühistamata visiit (plaani „Kasv masinatega“ sõnastus; esimene mustand luges visiidi päeva, ülevaatus parandas selle).

Marko otsustas 10.12.2026: privaatsusleht ütleb, et SUKODA märgib töölaua päritolu ja kodu viimase avamise aja. Read lisati lõiku 1, et need läheksid üles koos andmete kogumisega.

## Väljaspool skoopi

- Agendid ise (eraldi plaan pärast lõiku 2).
- Kodude allikas.
- Vanade töölaudade allika taastamine.
- Analüütikateenus äpis.
- Arvude ekraan halduses: arvud loeb Marko Slackist.

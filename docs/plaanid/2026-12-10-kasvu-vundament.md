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
2. **Slack: hommik ja häired.** Vajab lõigu 1 dokumenti `stats/{päev}` ja kolme kanali webhooki saladustena. **Tööruum SUKODA ja kanalid #hommik, #järjekord ja #häired on loodud 10.12.2026, tasuta paketis.** **Üles läinud 10.12.2026: kõik funktsioonid koos uue tööga `postMorningStats`. Esimene postitus jõudis #hommik kanalisse samal päeval kell 14:07.**
   - `functions/lib/slack.js` (üks fail iga välise süsteemi kohta, `functions.mdc`).
   - Kell 07:30 postitab bot #hommik kanalisse, mis eile juhtus, ja lõppu kodude ja koduhoidjate koguarvu. Vaiksel päeval teadet ei tule. Esmaspäeval tuleb see alati, et vaikus ei varjaks seiskunud tööd (Marko 23.12.2026).
   - #häired saab nelja liiki teateid. Öise töö viga. Vahele jäänud käivitus: iga öine töö kirjutab südamelöögi ja valvur kontrollib, et see pole vana. API 5xx-viga, sama viga kuni korra tunnis. Stripe'i webhooki viga.
   - Privaatsusleht ei muutu: Slacki ei lähe isikuandmeid. Anthropic ja Slack nimetatakse töötlejana koos agentidega (Marko 10.12.2026).
3. **Väljalase ühe käsuga ja Crashlytics.** Androidi väljalase tehakse kohe (Marko 10.12.2026), vt „Tehniline plaan (lõik 3: Android)“. **Androidi osa on valmis (10.12.2026). Rakendus SUKODA (`ee.sukoda.app`) on Play Console'is. Versioon 1.0.0 läks Console'i kaudu üles, 1.0.1 viis silt `app-v1.0.1` ise sisemisele testrajale (ehitusnumber 2). Väljalaske ehitus avaneb Androidi emulaatoris ja sisselogimine töötab. Play poe kaudu paigaldamist pole proovitud, sest Androidi telefoni pole.** iOS, poe tekstid ja Crashlytics tehakse mobiiliplaani (`docs/plaanid/2026-12-10-mobiilirakendus.md`) lõigu 9 sees, et kaks plaani ei muudaks korraga kausta `mobile/`. Nõuded:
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
  - **Kodud ja visiidid** (Marko 23.12.2026: igal hommikul tulid samad arvud, „4 aktiivset kodu“ sisaldas näidiskodu ja kasutatud kinkekaarti):
    - `homesActive`: `status in [paid, cancelling]` ja kodu hoiab vähemalt üks päris koduhoidja. Näidiskodul ja kinkekaardil koduhoidjat pole, seega neid ei loeta. Marko enda aadressiga töölauad on testtöölauad ja neist ei loeta midagi: ei uute töölaudade, kohortide, kodude ega visiitide hulka;
    - `homesNew`: neist need, mille `createdAt` on päeval D;
    - `desksActive`: mitu päris koduhoidjat neid kodusid hoiab;
    - `familiesSeen`: neist need, mille `residentSeenAt` on päeval D. Marko enda kodu avamist ei loeta. Väli hoiab ainult viimast avamist, nii et hilisem jooks võib lugeda vähem;
    - `visitsDone`: päris koduhoidja visiidid, mille `completedAt` on päeval D (ühe välja indeks). Teadaolev piir: Cal.com-i kaudu tulnud visiidil koduhoidjat kirjas pole ja seda ei loeta.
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
  homesActive, homesNew, desksActive, visitsDone, familiesSeen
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

## Tehniline plaan (lõik 2)

Slacki lähevad ainult koondarvud, tööde ja aadresside nimed ning vea liik (`TypeError`, `resource_missing`). Veateksti, id-sid ja isikuandmeid ei saadeta (`docs/arutelud/2026-12-10-agentide-armee.md`: „Slacki lähevad koondarvud ja lingid“). Iga teate lõpus on link viimase tunni vigadele Cloud Loggingus.

### Fail `functions/lib/slack.js`

- `createSlack({ db, fetchImpl, env })` tagastab `post`, `alert`, `watchJob`, `serverError`, `itemFailed`, `mailFailed`, `stripeAlert` ja `morningReport`. See on tehas, sest testid jooksevad CI-s ilma `node_modules`-ita ning annavad sisse võlts-Firestore'i ja võlts-`fetch`-i. `index.js` ja `haldus.js` loovad kumbki oma eksemplari, nii et `haldus.js`-i sõltuvused ja selle testid ei muutu.
- `post(channel, text)`: `chat.postMessage` boti võtmega `SLACK_BOT_TOKEN`, 3-sekundilise ajapiiriga. Ei viska kunagi: Slacki rike logitakse ja töö või päring läheb edasi. Võtmeta (emulaator, testid) jätab saatmise vahele.
- Kanalid on koodis: #hommik `C0CR4NCEKJR`, #häired `C0CR9RNA5A6`. Id pole saladus, ilma võtmeta sinna kirjutada ei saa.
- `alert(key, text)` saadab #häired kanalisse sama võtmega teate kuni korra kellatunnis:
  - kõigepealt instantsi mälu, siis `create()` dokumendile `alerts/{võti-tund}` (`core.alertBucketId`). Võidab esimene, kes dokumendi loob, ja teised jätavad saatmata. Lugemist ega lukku pole, nii et vigade tulv ei tekita tehingute tüli;
  - kui Firestore ise ei vasta, läheb teade ikkagi välja, aga sellest instantsist kuni korra tunnis;
  - see oodatakse ära enne vastust, sest 1. põlvkonna funktsioon pidurdatakse pärast vastust.
- `watchJob(name, run)` ümbritseb ajastatud tööd: õnnestumisel kirjutab `heartbeats/{name}.lastOkAt`, veal saadab häire, logib ja viskab vea edasi.
- `morningReport(day)` loeb `stats/{day}`, `heartbeats` ja töötlemata Stripe'i sündmuste arvu (`count()`). Eilsed sündmused lähevad #hommik kanalisse (`core.morningStatsText`, vaiksel päeval `null` ja teadet ei saadeta), vanad südamelöögid ja töötlemata sündmused #häired kanalisse. Kui `stats/{day}` puudub, ütleb #hommik, et arve pole.

### Puhtad funktsioonid `haldus-core.js`-is

- `alertDocId(key)`: väiketähed, muu kui `a-z0-9` asendub kriipsuga, kuni 100 märki.
- `alertBucketId(key, nowMs)`: `alertDocId` ja kellatund UTC järgi (`…-2026121005`).
- `errorKind(error)`: `name` ja `code` (või `statusCode`), ainult `A-Za-z0-9_./-`, kumbki kuni 40 märki. Veateksti (`message`) ei loe kunagi.
- `JOB_MAX_AGE_HOURS` ja `staleJobs(heartbeats, nowMs)`: tunnised tööd 3 h, päevased 25 h (vahele jäänud öö on ka kevadisel kellakeeramisel vähemalt 26 h vana), nädalane 7 × 24 + 3 h (vahele jäänud esmaspäev paistab teisipäeval). Tööd, millel südamelööki veel pole, ei loeta vanaks (vt piirid).
- `morningStatsText(stats, day)`: pealkiri „Eile, 9. detsembril“, read ainult selle kohta, mida eile oli (uued koduhoidjad ja kodud, tehtud visiidid, pere avamised, 7. ja 28. päeva kohort, lugemata töölauad), ja lõpus „Kokku: 2 kodu ja 1 koduhoidja“. Nulliga rida jääb ära. Kui ühtegi rida pole, on vastus `null`, ainult pühapäeva kohta (esmaspäevane teade) „Uut ei olnud.“ koos koguarvuga. Allikaid on kuni viis suurimat, ülejäänud on üks arv („muud 3“).

### Mis saadab mida

| Liik | Koht | Võti |
|---|---|---|
| Töö katkes | `watchJob` viiel tööl: `sendVisitReminders` (`index.js`), `generateScheduledVisits`, `sendFlowerOrders`, `sendMaintenanceReminders`, `computeGrowthStats` (`haldus.js`) | `job:<nimi>` |
| Töö jäi vahele | uus töö `postMorningStats`, `'30 7 * * *'` Tallinna aja järgi, `morningReport(eile)` | `stale:<nimi>` |
| Töö osa jäi tegemata | iga töö sees ühe kodu, visiidi või kirja `catch` (`generateScheduledVisits`, `sendVisitReminders`, `sendFlowerOrders`, `sendMaintenanceReminders` kahes kohas) | `items:<nimi>` |
| Serveri viga | `haldus.js` `router`-i `catch` (neli API-t, võtmeks käsitleja võti, mitte aadress), neli `haldus.js`-i käsitlejat, mis vastavad ise 500-ga (`login verify`, `account delete`, `handover mail`, `home checkout`), ja `index.js`-i 12 kohta, mis vastavad 500-ga | `api:<koht>` |
| Kiri jäi saatmata | `sendEmail` (`index.js`), kui Resend keeldub või ei vasta. See katab ka sisenemiskoodi kirja | `mail` |
| Stripe | `stripeWebhook`: saladus puudub; allkiri ei klapi (ainult siis, kui päis `stripe-signature` on olemas, nii et skänneritest häiret ei tule); järjekorda ei saanud. `processStripeWebhookEvent`: sündmus jäi töötlemata, ainult esimesel korral, sest Stripe proovib uuesti kuni 7 päeva. Hommikune kontroll loeb ülejäänud | `stripe:<mis>` |

- `sendVisitReminders`-i oma `try/catch` asendub `watchJob`-iga, nii et viga jõuab häireni.
- `SLACK_BOT_TOKEN` lisandub `config.js`-i `SECRETS`-i loendisse. `computeGrowthStats` ja `postMorningStats` saavad selle eraldi (`secrets: ['SLACK_BOT_TOKEN']`).
- Uued kogud `alerts` ja `heartbeats` on ainult serveri omad. Firestore'i reeglid keelavad kõik, mida seal pole, nii et reegleid ei muudeta.

### Piirid

- Tunnise töö vahelejäämist kontrollitakse kord päevas kell 07:30. Viga ise jõuab #häired kanalisse kohe. Kui tunnine töö ületab iga kord 540 sekundit, näeb seda alles hommikune kontroll.
- Töö, mis pärast deploy'd pole kordagi õnnestunud, pole valve all enne esimest õnnestumist. Teadmata nimega südamelööki ei loeta.
- `alerts`-kogusse jääb üks väike dokument iga häire võtme ja tunni kohta. Neid on vähe ja neid ei kustutata.
- Tund märgitakse enne saatmist. Kui Slack ise ei vasta või bot pole kanalis, jääb selle tunni teade saatmata ja alles on ainult logi. Nii ei oota iga veaga päring Slacki rikke ajal 3 sekundit.
- #hommik näitab allika nimesid, mille valis lingi tegija (`utm_source`). Need on koodina, nii et Slack ei tee neist linke, ja `<`, `@` ning `!` ei pääse allikasse.
- Kui `postMorningStats` ise ei käivitu, jääb tulemata ka esmaspäevane teade ja see ongi märk. Nädala sees võib vaikus tähendada lihtsalt vaikset päeva.

### Kuidas tõestan

- `functions/test/hairet.test.js` (uus):
  - `alertDocId`, `alertBucketId` (kellatunni piir), `errorKind` (e-posti aadressiga veatekst ei jõua tulemusse), `staleJobs` (piirid koos kellakeeramisega, puuduv ja tundmatu töö), `morningStatsText` (allikad ja „muud“, `errors`, kuupäev eesti keeles);
  - `createSlack` võlts-`fetch`-i ja võlts-Firestore'iga: päis `Bearer`, kanal, `ok: false` ja ajapiir ei viska, võtmeta saatmist pole, sama võti tunni sees saadab kahe instantsi peale ühe teate, Firestore'i rike saadab ikkagi ühe, `watchJob` kirjutab südamelöögi ja veal saadab häire ning viskab edasi, `itemFailed` ja `mailFailed`, `morningReport` postitab arvud, vana töö ja töötlemata Stripe'i sündmused;
  - ühendus: kõik ajastatud tööd on `watchJob`-is, `router`-i `catch` ja `index.js`-i 500-vastused ootavad häire ära enne vastust, neli `haldus.js`-i käsitlejat, `sendEmail` kaks rikkekohta, töö osade `catch`-id, Stripe'i neli kohta, `SECRETS` sisaldab võtit, uus töö on eksporditud.
- `npm run check`; `/verify` võlts-Slackiga: `functions:shell`-is `postMorningStats` ja üks visatud viga.

### Failid, mida tohib puutuda

`functions/lib/slack.js` (uus), `functions/lib/haldus-core.js`, `functions/lib/config.js` (`SECRETS`), `functions/haldus.js` (`router`-i `catch`, nelja töö `onRun` ja nende osade `catch`-id, neli käsitlejat, uus töö ja tagastus), `functions/index.js` (`slack`-i loomine, `sendEmail`, Stripe'i kaks käsitlejat, 12 kohta 500-ga, `sendVisitReminders`, eksport), `functions/test/hairet.test.js` (uus), `functions/test/kasv.test.js` ja `functions/test/haldus-core.test.js` (kolm rida, mis lukustasid vana kuju).

### Järjekord ja Marko käigud

Kui see haru on `main`-is, ei lähe ükski funktsioonide deploy läbi enne, kui saladus `SLACK_BOT_TOKEN` on olemas. See kehtib ka mobiilisessiooni deploy'de kohta. Seepärast:

1. Slacki rakendus SUKODA õigusega `chat:write`: tehtud 10.12.2026 (rakendus A0CR4V7P093). Slacki manifestileht pakub ainult nuppu „Create and Install“, seega rakendus on tööruumis juba paigaldatud.
2. `firebase functions:secrets:set SLACK_BOT_TOKEN`. Väärtus on „Bot User OAuth Token“ (`xoxb-…`) lehel https://app.slack.com/app-settings/T0CR9R2VDR8/A0CR4V7P093/oauth. Selle teeb Marko, sest võti ei käi Claude'i kaudu.
3. Bot kutsutakse kanalitesse #hommik ja #häired: tehtud 10.12.2026.
4. Mobiilirakenduse lõik 2 läheb `main`-i enne. See haru tehakse selle peale uuesti (`index.js`-is ja `haldus.js`-is on samad failid) ja läheb `main`-i alles pärast sammu 2.
5. Deploy: kõik funktsioonid (`npm run deploy:functions`), sest `SECRETS` muutub kõigil. Ka võtme vahetus tähendab kõigi funktsioonide uut deploy'd.

## Tehniline plaan (lõik 3: Android)

Marko otsustas 10.12.2026, et Androidi väljalase tehakse kohe. iOS vajab sõbra konto Team ID-d, Crashlytics vajab Firebase'i rakenduse seadistust, mis tuleb mobiiliplaani lõigus 8, ja poe tekstid kirjutatakse siis, kui rakendus on valmis. Need kolm jäävad lõiku 9.

Selle pärast ei pea Marko iga mobiililõigu järel äppi kaabli või APK-failiga telefoni panema: uus silt viib ehituse Play sisemisele testrajale ja telefon uuendab rakenduse ise.

### Kuidas see töötab

- Silt `app-v1.2.3` käivitab töövoo `.github/workflows/release.yml`. See ehitab allkirjastatud AAB-i ja saadab selle Play sisemisele testrajale (`internal`) olekuga `completed`, nii et testijad saavad selle kohe. Avalikuks teeb versiooni Marko klõps Play Console'is.
- Käsitsi käivitatud töövoog (`workflow_dispatch`) ainult ehitab ja jätab AAB-i üheks päevaks GitHubi artefaktiks. Selle AAB-iga tehakse esimene üleslaadimine, sest uue rakenduse esimese ehituse võtab Play vastu ainult Console'is.
- Versiooni nimi tuleb sildist (`app-v1.2.3` → `1.2.3`). Versioonikood on ühe võrra suurem kui suurim kood Play radadel (`google_play_track_version_codes`), nii et seda ei pea keegi meeles pidama.

### Failid

- `mobile/android/app/build.gradle.kts`: `release` allkirjastatakse üleslaadimisvõtmega failist `android/key.properties`, kui see on olemas. Kui faili pole, jääb tänane silumisvõti, nii et `flutter run --release` töötab edasi. `key.properties`, `*.jks` ja `*.keystore` on juba failis `mobile/android/.gitignore`.
- `mobile/Gemfile` ja `mobile/Gemfile.lock`: Fastlane kindla versiooniga (2.242.0, vajab Ruby 3.2 või uuemat).
- `mobile/fastlane/Appfile` ja `mobile/fastlane/Fastfile`: rajad `android aab` (ehitab) ja `android internal` (ehitab ja saadab). Kui Play jätab väljalaske ülevaatuse ootele, katkeb töövoog veaga ega jää roheliseks, kuigi testijad midagi ei saanud. Fastlane'i kasutusandmete saatmine on välja lülitatud. Lõigus 9 lisanduvad samasse faili `ios`-i rajad ja poe tekstid kausta `mobile/fastlane/metadata`.
- `mobile/.gitignore`: Fastlane'i jäljed (`report.xml`, loodud `README.md`, `vendor/bundle`).
- `.github/workflows/release.yml`: käivitub ainult sildi ja käsitsi käivitusega, õigusega `contents: read`. Kaks välist actionit on lukustatud kindla commiti külge, sest töö hoiab allkirjavõtit ja Play võtit. Saladused on `ANDROID_UPLOAD_KEYSTORE` (base64), `ANDROID_UPLOAD_PASSWORD` ja `PLAY_SERVICE_ACCOUNT_JSON`. Töövoog kirjutab need jooksja ajutisse kausta, logisse need ei jõua. Käsitsi käivitus vajab kahte võtme saladust, silt lisaks JSON-võtit. Kui mõni puudub, peatub töövoog selge veaga ega ehita silumisvõtmega.

Mobiilisessioon ei muuda neid faile. See lepitakse temaga kokku enne ehitamist.

### Kuidas tõestan

- Kohapeal Homebrew Ruby'ga (`/opt/homebrew/opt/ruby/bin`, süsteemi Ruby 2.6 on Fastlane'i jaoks liiga vana): `bundle exec fastlane lanes` näitab mõlemat rada. Rada `android aab` ehitab ilma võtmeta AAB-i silumisvõtmega ja ajutise testvõtmega AAB-i, mille allkirjastaja on testvõti ning versioon ja kood tulevad rajale antud väärtustest. Testvõtme paroolis on kaldkriips, nii et töövoo paojärjestus saab ka kontrollitud. Testvõti ja `key.properties` kustutatakse kohe.
- Töövoo YAML parsitakse.
- Pärast Marko käike 2 ja 3 ehitab käsitsi käivitus AAB-i, mille allkirjastaja on üleslaadimisvõti. Pärast käike 4–6 jõuab silt sisemisele rajale ja Marko telefon pakub uuendust.

### Marko käigud

0. See haru on `main`-is, sest GitHub lubab töövoogu käsitsi käivitada alles siis, kui see on põhiharus. Selle teeb Claude.
1. Play Console'is (Epic Ship OÜ) luuakse tasuta rakendus SUKODA. Paketi nime vorm ei küsi: esimene üleslaaditud ehitus seob nime `ee.sukoda.app` rakendusega jäädavalt.
2. Üleslaadimisvõti tehakse terminalis. Käsk küsib parooli kaks korda, sama parool kehtib ka võtmele. Nime ja organisatsiooni vastused võivad olla ükskõik mis, Play neid ei kontrolli. Parool läheb paroolihaldurisse ja fail `~/sukoda-upload.jks` varukoopiasse.
   ```bash
   keytool -genkeypair -v -keystore ~/sukoda-upload.jks -storetype PKCS12 -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
3. Võti ja parool lähevad GitHubi saladusteks. Teine käsk küsib parooli ise, nii et see ei jää käsuajalukku. Seejärel käivitab Claude töövoo käsitsi ja annab AAB-i.
   ```bash
   base64 -i ~/sukoda-upload.jks | gh secret set ANDROID_UPLOAD_KEYSTORE
   gh secret set ANDROID_UPLOAD_PASSWORD
   ```
4. Play Console'is: sisemine testimine, uus väljalase.
   - Kui Play küsib rakenduse allkirjavõtit, jääb vaikimisi valik: Google'i loodud võti (Play App Signing).
   - AAB laaditakse üles, testijaks lisatakse Google'i konto, mis on telefoni Play poes, ja väljalase lastakse välja.
   - Testija nõusolekulink avatakse selle kontoga.
   - Kui telefonis on kaabliga paigaldatud SUKODA, eemaldatakse see enne, sest Play ei saa teise võtmega allkirjastatud rakendust üle uuendada.
5. Google Cloudis lülitatakse sisse Play API ning tehakse teenusekonto ja selle JSON-võti:
   ```bash
   gcloud services enable androidpublisher.googleapis.com --project sukoda-77b52
   gcloud iam service-accounts create play-release --display-name "Play release" --project sukoda-77b52
   gcloud iam service-accounts keys create ~/sukoda-play.json --iam-account play-release@sukoda-77b52.iam.gserviceaccount.com
   ```
   Play Console'is, jaotises „Users and permissions“, kutsutakse aadress `play-release@sukoda-77b52.iam.gserviceaccount.com` ja antakse rakendusele SUKODA õigused „View app information (read-only)“ ja „Release apps to testing tracks“.
6. JSON-võti läheb GitHubi saladuseks ja fail kustutatakse kettalt:
   ```bash
   gh secret set PLAY_SERVICE_ACCOUNT_JSON < ~/sukoda-play.json && rm ~/sukoda-play.json
   ```
7. Esimese sildi paneb Claude Marko sõnaga.

### Piirid

- Uue rakenduse esimese ehituse võtab Play vastu ainult Console'is (käik 4). Kui esimene silt annab vea „Only releases with status draft may be created on draft app“, lõpetatakse käigu 4 väljalase Console'is ja pannakse järgmine silt. Versioonikood on siis veel vaba, sest Play ei salvestanud midagi.
- Versioonikood loetakse nelja raja praegustest väljalasetest. Kui Play'l on suurem kood mujal, näiteks eraldi suletud rajal või Console'is üles laaditud ja ära visatud ehitusel, annab iga silt vea „already used“. Siis tuleb Fastfile'is koodile alampiir panna.
- Kaks silti järjest lähevad järjekorras. Kolmas ootav silt tühistab teise ootava.
- Rakenduse allkirjavõti on Google'i käes (Play App Signing). Universaalsete linkide SHA-256 (mobiiliplaani lõigud 8 ja 9) võetakse Console'i lehelt „App integrity“, mitte meie AAB-ist.
- Silt `app-v*` viib ehituse testijate telefoni. Selle paneb ainult Marko või keegi tema sõnaga, nagu deploy.
- Kaotatud üleslaadimisvõtme saab Play toe kaudu vahetada, aga see võtab päevi. Seepärast läheb see varukoopiasse.
- Kuni poe leht pole täidetud ja Play pole rakendust üle vaadanud, näevad testijad ajutist nime „ee.sukoda.app (unreviewed)“. Poe leht tuleb mobiiliplaani lõigus 9.

## Otsused

Otsused tegin mina, sest need on mõõtmise definitsioonid ja neid saab hiljem muuta:
- kustutatud töölaud loetakse läbikukkunuks;
- ka töölaud, kuhu kunagi sisse ei logitud, läheb nimetajasse;
- aktiveerumiseks loeb esimesel nädalal lisatud iga tühistamata visiit (plaani „Kasv masinatega“ sõnastus; esimene mustand luges visiidi päeva, ülevaatus parandas selle).

Marko otsustas 10.12.2026 (lõik 2): privaatsusleht ei muutu enne agente, sest Slacki lähevad ainult koondarvud, nimed ja vea liik. Slack ja Anthropic nimetatakse töötlejana siis, kui agendid hakkavad tugikirju lugema.

Marko otsustas 10.12.2026: privaatsusleht ütleb, et SUKODA märgib töölaua päritolu ja kodu viimase avamise aja. Read lisati lõiku 1, et need läheksid üles koos andmete kogumisega.

## Väljaspool skoopi

- Agendid ise (eraldi plaan pärast lõiku 2).
- Kodude allikas.
- Vanade töölaudade allika taastamine.
- Analüütikateenus äpis.
- Arvude ekraan halduses: arvud loeb Marko Slackist.

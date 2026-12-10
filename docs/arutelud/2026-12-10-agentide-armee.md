# Agentide armee ja kasvu vundament

10.12.2026. Töömärkmed /brainstorm arutelust. Suund on valitud (vt „Otsused“), midagi pole veel ehitatud. Täiendab plaani `docs/plaanid/2026-12-09-kasv-masinatega.md`.

## Otsused (Marko 10.12.2026: „Jah, võta nii“)

- Otsus: kõigepealt vundament ilma tehisaruta (päritolumärge ja päeva arvud, häired Slacki, väljalase ühe käsuga, Slack ja tugipostkast), siis agendid kolmes laines. · Miks: ilma arvude ja häireteta töötavad agendid pimesi ja nende kasu ei saa mõõta. · Kaalutud ja kõrvale jäetud: agendid kohe, analüütika SDK äpis. · Vaatame uuesti, kui: vundament on valmis.
- Otsus: agendid alustavad Claude Code'i pilveülesannetena Marko tellimusel (A). · Miks: agent on tekst ja ajakava, lisaraha ei kulu. · Kaalutud ja kõrvale jäetud: hallatud agendid kohe (B), kõik Firebase'is (C). · Vaatame uuesti, kui: kvoot saab otsa või agente on üle kümne, siis kolime B-sse.
- Otsus: SUKODA Slack. Tööruumi loob Marko, kanalid ja boti teeb Claude. · Miks: üks koht telefonis kokkuvõtte, järjekorra ja häirete jaoks. · Kaalutud ja kõrvale jäetud: järjekorra leht haldusvaates (rohkem koodi). · Vaatame uuesti, kui: kopeerimine Slackist hakkab segama.
- Otsus: pilves loetakse ainult avalikke allikaid, Facebooki gruppe vaatab Marko ise vähemalt 28. päeva väravani. · Miks: Meta tingimused keelavad ka automaatse kogumise ja risk jääks Marko kontole. · Kaalutud ja kõrvale jäetud: luuraja Marko Chrome'is. · Vaatame uuesti, kui: värav on läbitud.
- Otsus: privaatsuslehel nimetatakse Anthropic ja Slack töötlejana. · Miks: tugikirju loeb Anthropic ja kaardid on Slackis. · Vaatame uuesti, kui: lisandub uus töötleja.
- Otsus: osta `sukoda.app` (ost on Marko käik).

## Eesmärk

Üks inimene ja kümme agenti viivad SUKODA 100 000 kasutajani. Agendid loevad, arvutavad ja kirjutavad mustandeid. Maailma läheb ainult see, mille Marko kinnitab. Markol kulub selleks kuni 20 minutit päevas.

## Seis 10.12.2026

- Olemas: pere ja kolleegi kutse seovad inimesed (`functions/haldus.js` partnerInvites, `providers.referredBy`), FCM saatmine serveris, GA4 ainult avalehel.
- Puudu: lingi päritolumärge (auk 5), sündmused ja 28. päeva arv, krahhide ja vigade häired, väljalase poodi (CI ehitab ainult debug-APK-d, Android allkirjastab debug-võtmega), kokkuvõte Markole, tugikirjade vastuvõtt (tere@ on ainult mailto), Slack, ükski tehisaru kutse funktsioonides.
- `sukoda.app` on vaba (Google'i registri RDAP 404, 10.12.2026).

## Vundament ilma tehisaruta (Firebase ja GitHub)

1. **Päritolumärge ja päeva arvud.** Igal lingil märge, registreerumine salvestab allika. Öine töö arvutab Firestore'ist 28. päeva väravaarvu ja hommiku viis arvu. Analüütika SDK-d pole vaja. Agendid näevad ainult koondarve.
2. **Häired Slacki.** Crashlytics (Flutter), serverivead, vahele jäänud öine töö, Stripe'i webhooki vead → #häired.
3. **Väljalase ühe käsuga.** Fastlane GitHub Actionsis: silt → TestFlight ja Play sisemine rada. Avalikuks teeb Marko klõps. Poe tekstid failidena hoidlas. EAS ei sobi, see on React Native'i jaoks.
4. **Slack:** SUKODA tööruum, kanalid #hommik, #järjekord, #häired, bot.
5. **Tugipostkast:** tere@ kirjad postkasti, mida tugiagent loeb.

Hinnang: 1,5–2 nädalat.

## Agendid

| Agent | Millal | Loeb | Annab Markole | Laine |
|---|---|---|---|---|
| Staabiülem | iga päev 07:15 | päeva arvud, teiste agentide töö | #hommik: 5 arvu, muutus, ≤3 otsust; hoiab #järjekorra ≤15 kaardi piires | 1 |
| Tugi | iga tund | tere@ kirjad | Gmaili mustand kirja keeles + kaart | 1 |
| Koodivalvur | iga päev | krahhid, vead, korduvad tugiküsimused | parandus koos testiga PR-ina | 1 |
| Tõlkija | iga uue teksti järel | muutunud tekstid | /keelekontroll, PR | 1 |
| Poe valvur | iga päev, kui äpp on poes | arvustused | vastuse mustand; ✓ saadab poodi | 1 |
| Lehtede ehitaja | iga nädal | hindade andmefail, otsingu tulemused | tööriista-, juhendi- ja hinnalehed PR-ina | 2 |
| Luuraja ja kirjutaja | iga päev, riigi kaupa | avalikud vestlused | ≤10 vastuse mustandit, grupi reeglid kontrollitud | 2 |
| Poe agent | iga kuu | märksõnad, konkurendid | poe tekstid igas keeles PR-ina | 2 |
| Reklaamianalüütik | iga nädal | reklaami arvud | jätka või katkesta, 3 uut reklaami | 3 |
| Partnerite otsija | iga nädal | koolitajad, kanalid | kirjade mustandid Gmailis | 3 |

Laine 1 jaanuaris, laine 2 siis, kui domeen ja hispaania keel on valmis, laine 3 pärast 28. päeva väravat. Iga agendi lingil on tema päritolumärge, nii et iga agenti mõõdetakse sama arvuga: mitu tema kaudu tulnud koduhoidjat kasutab programmi 28. päeval.

## Kus agendid jooksevad

- **A. Claude Code'i pilveülesanded (soovitus alguseks).** Agent on tekst ja ajakava. Kasutab Marko tellimust. Slack ja Gmail on Marko ühendused, seega tegutseb agent tema nimel. Kõige tihedamini kord tunnis. Puudused: jagab kvooti arendustööga, sõltub Marko isiklikust kontost. Allikas: https://code.claude.com/docs/en/routines.md
- **B. Claude'i hallatud agendid (Managed Agents).** Ajakava on cron koos IANA ajavööndiga. Igal agendil on kõva eelarvelagi ja oma identiteet, agentidel on ühine mälu. Hinnang Opus 5.5 hindadega: 200–300 $ kuus ühe riigiga, iga lisariik umbes +50 $. Lisandub tööaja tasu 0,08 $ tunnis. Kolime siia, kui kvoot saab otsa või agente on üle kümne. Agendid on tekstid, seega ümberkirjutamist ei ole.
- **C. Kõik Firebase'is.** Odavaim, aga iga agent on kood ja deploy. Pikad tööd ei mahu funktsiooni ajapiiri. See variant jääb ainult vundamendile.

## Piirid

- Agendid ei postita, ei saada, ei laigi ega liitu gruppidega (Marko 9.12.2026, Facebooki tingimused).
- Paroole ega sisselogimist agendid ei saa. Suletud Facebooki gruppe pilvest ei loeta.
- Slacki lähevad koondarvud ja lingid. Isikuandmed ja kirjade sisu jäävad Gmaili.
- Deploy, reeglid, raha ja kirja saaja on Marko otsused.
- Järjekorras on kuni 15 kaarti päevas ja iga kaart otsustatakse ühe vajutusega.
- Automaatvastus mingile tüübile alles pärast seda, kui Marko on selle tüübi mustandit umbes 30 korda muutmata saatnud ja tüübi ise sisse lülitanud.

## Marko otsused (lahtised)

1. Kus agendid alustavad: A ja hiljem B. Kulu on Marko otsus.
2. SUKODA Slack: tööruumi loomine ja boti paigaldus on Marko klõpsud.
3. Facebooki gruppide lugemine: soovitus on, et pilves loetakse ainult avalikke allikaid ja grupid käib läbi Marko. Teine võimalus on luuraja Marko Chrome'is, aga see tähendab riski tema kontole.
4. Privaatsusleht: Anthropic ja Slack tuleb nimetada töötlejana.
5. Domeen `sukoda.app`: ost on Marko käik.

## Post ja domeen (leitud 10.12.2026)

- `sukoda.ee` DNS on Cloudflare'is, aga juur-MX on `smtp.google.com`, mitte Cloudflare Email Routingu oma (`route*.mx.cloudflare.net`). Google Workspace'i pole, seega lükatakse kirjad aadressile tere@sukoda.ee tõenäoliselt tagasi. Marko kontrollib proovikirjaga.
- Saatmist see ei mõjuta: Resend saadab alamdomeenilt `send.sukoda.ee`, millel on oma MX ja SPF.
- Soovitus: Cloudflare Email Routing (tasuta) parandab MX-i ja suunab tere@ Marko gmaili. Gmailis on silt „SUKODA tugi“ ja tugiagent loeb ainult seda. `sukoda.app` ja `getsukoda.com` ostetakse samuti Cloudflare'ist, hello@sukoda.app suunatakse samamoodi. Google Workspace tuleb alles siis, kui on vaja eraldi postkasti.
- Slack tehakse esialgu gmaili aadressiga. Aadressi saab Slacki seadetes hiljem vahetada.
- Domeenid 10.12.2026: `sukoda.com` on võetud (teine bränd), `sukoda.app` ja `getsukoda.com` on vabad. Soovitus: põhidomeen `sukoda.app`, `getsukoda.com` suunab sinna.
- **Tehtud 10.12.2026:**
  - `sukoda.app` on ostetud Namecheapist ja selle DNS on Cloudflare'is.
  - Cloudflare Email Routing suunab aadressid tere@sukoda.ee ja hello@sukoda.app Marko gmaili.
  - `sukoda.ee` vana Google'i MX-kirje on eemaldatud.
  - Firebase Hosting suunab `sukoda.app` ja `www.sukoda.app` aadressile `sukoda.ee`. Kui `sukoda.app` saab põhidomeeniks, lülitatakse suunamine välja.
  - Tegemata: `getsukoda.com` ei ole ostetud ja Namecheapis on automaatne pikendamine väljas.

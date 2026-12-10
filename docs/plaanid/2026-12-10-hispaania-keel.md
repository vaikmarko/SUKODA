# Hispaania keel ja kirjade kolimise ettevalmistus

10. detsember 2026. Marko: „Jah, alusta“ (hispaania keel esimesena, kirjade kolimine sukoda.app peale ette valmis).

## Lühidalt

1. **Hispaania keel (`es`) tuleb keelte nimekirja** (`functions/lib/keeled.js`, lokaat `es-ES`). Töölaud, pere äpp, veebilehed, kirjad, teated, veateated ja kataloogid saavad hispaania teksti.
2. **Sõnad** on sõnade tabeli (`2026-12-09-sonad.md`) hispaania veerust: limpiadora, Agenda, familia, cliente, visita, casa. Pöördumine on „tú“. Nupud on infinitiivis („Enviar invitación“, „Abrir agenda“), üleskutse „Empieza gratis“.
3. **Kuupäevad** kirjutab hispaania keel oma mustri järgi (Intl, `es-ES`): „vie, 11 de diciembre“. Serveri kirjade kuupäev saab sama reegli.
4. **Kõik hispaaniakeelsed tekstid läbivad `/keelekontrolli`**: toimetaja ja eraldi kontrollija. Marko sõnastust ei kinnita.
5. **Kirjade kolimine:** saidi aadress ja saatja aadress on koodis ühes kohas. Täna jäävad need `sukoda.ee` peale. Kolimine on üks rida, kui Marko on `sukoda.app` Resendis kinnitanud.

## Kirjade kolimine sukoda.app peale

Kõik, mida server kirjutab (kirjade lingid, saatja, vastuse aadress, kirjade fondid ja jalus), võtab aadressi failist `functions/lib/site.js`. Test `functions/test/email-ui.test.js` ei lase uut otse kirjutatud `https://sukoda.ee` linki serverisse. `sukoda.app` on päringute jaoks (CORS) juba lubatud.

Järjekord:

1. Marko lisab Resendis domeeni `sukoda.app` ja paneb Cloudflare'i tema antud DNS-kirjed (SPF, DKIM). Resend näitab domeeni rohelisena.
2. Firebase Hosting annab `sukoda.app` aadressile sertifikaadi ja leht avaneb.
3. `site.js` kaks rida: `SITE_URL = 'https://sukoda.app'`, `MAIL_DOMAIN = 'sukoda.app'`. Siis deploy: kõigepealt funktsioonid, siis hosting.
4. Esimese päeva kirjad vaatame Resendis üle (kohale jõudnud, rämpsposti ei läinud).

Enne 3. sammu otsustab Marko üht asja. Sisselogimine on brauseris aadressi küljes. Kui `site.js` näitab `sukoda.app` peale, aga inimene on sisse logitud `sukoda.ee` all, siis kirja link, teavituse puudutus ja Stripe'i makselt tagasitulek viivad ta `sukoda.app` lehele. Seal ta ei ole sisse logitud. Raha sellega kaduma ei lähe, sest pakett lülitub Stripe'i teate peale sisse. Valikud on:

- **`sukoda.ee` suunab `sukoda.app` peale** (soovitus). Kõik logivad korra uuesti sisse ja edasi on üks aadress. Telefoni pandud äpi ikoon tuleb ka korra uuesti lisada.
- **Mõlemad jäävad tööle.** Siis peab kirjade ja teavituste link minema samale aadressile, kust inimene tuli. See on lisatöö.

Koos kolimisega vaatame üle ka need kohad, kus `sukoda.ee` on veel otse kirjas. Ükski neist ei takista täna kirjade kohalejõudmist:

- teavituste aadress (`functions/lib/config.js`, `NOTIFICATION_EMAIL`);
- Cal.eu ümbersuunamine (`functions/cal-service.js`);
- poe äpi serveri aadress (`mobile/lib/api.dart`);
- kutsekaardi aadress (`assets/js/kaart.js`, `REDEEM`);
- kasutamata `functions/lib/i18n.js`.

Alles jäävad teadlikult: kalendrikutse püsiv tunnus (`…@sukoda.ee`, muutmine tekitaks kalendrisse topeltkirjeid), sissetuleva posti suunamine Cal.eu-st ja tekstid, mis nimetavad `tere@sukoda.ee` või `sukoda.ee/app`. Need aadressid töötavad ka pärast kolimist edasi.

## Deploy järjekord (see muudatus)

Kõigepealt funktsioonid, kohe seejärel hosting. Vastupidi tehes pakuvad uued lehed hispaania keelt, aga vana server ei tunne `es` koodi ja salvestab inimese keeleks eesti keele. Sellel inimesel jäävad kirjad ja teavitused eestikeelseks ka pärast funktsioonide uuendamist.

Server saadab ühe väljalaske jooksul pere äpile teenuse nime ka vanal kujul (`serviceNameEn`). Nii näeb vana leht uue serveriga õiget nime. Järgmises muudatuses selle välja saab eemaldada.

## Kuidas kontrollime

- `functions/test/keeled.test.js` nimetab iga puuduva teksti ja kohatäite. Töö on valmis, kui see on roheline.
- `npm run check` ja `npm run lint:ui` rohelised.
- Brauseris: töölaud, pere äpp ja avaleht hispaania keeles 390 ja 1280 px laiusel, midagi ei lõigu ära ja ükski rida pole teises keeles.

## Mis jääb hiljemaks

- Riigipõhine hind (näiteks Brasiilia) on rahaotsus ja Marko otsus.
- USA hispaania erandid tulevad siis, kui USA turg avaneb.
- Umbes 50 vana veateadet serveris on ainult eesti keeles, ka kutselehel vale e-posti aadressi teade. Need kõik vajavad nelja keelt. Soovidele vastamise teated on juba tõlgitud.
- Lehe pealkiri brauseri vahekaardil, töölaua ikooni nimi „Töölaud“ ja töölaua CSV päis on kõigis keeltes eesti keeles.
- Kolm kirja näitavad kuupäeva kujul `2026-12-14`: koduhoidja äraolek, „ei pääsenud sisse“ ja varaseima päeva veateade.
- Töölaud laadib iga kasutaja jaoks kõik keelefailid. Iga uus keel lisab umbes 8 KB. Hiljem laeb töölaud ainult valitud keele faili.
- Poe äpi testid käivad läbi kolm keelt. Need peavad käima läbi kogu keelte nimekirja.

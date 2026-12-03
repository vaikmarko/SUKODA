# Koduhoidja märgib hinnakirjas, mis on visiidi hinnas sees

## TL;DR
🎯 Koduhoidja saab hinnakirja real hinna asemel märkida „Hinnas sees“, ja tema enda kliendid näevad seda oma keeles.
Selle pärast ei pea koduhoidja enam voodipesu vahetusele hinda välja mõtlema ega rida hinnakirjast eemaldama: klient näeb, et see kuulub visiidi hinda.
Mis puudub: „Hinnas sees“ tuleb praegu ainult admini seatud kodu tingimustest; koduhoidja saab hinna kirjutada või rea eemaldada.
Mida teen: hinnakirja ridadele tuleb linnuke „Hinnas sees“, koristuse ja lillede real seda pole. Märgitud teenuse juures näeb koduhoidja enda klient hinna asemel „Hinnas sees“ ega saa selle teenuse eest maksekutset. Töölaual on soovi kinnitamisel hinna kohal sama.
Visuaalne mõju: hinnakirja real on nime all linnuke, märgitud real hinnalahtrit pole. Elaniku äpis on teenuse juures „Hinnas sees“, „Included“ või „Включено в цену“.
Mida testida: 1) Töölaud → Konto → Teenused ja hinnad: voodipesu vahetuse real „Hinnas sees“, salvesta. 2) Demo-töölaua testkodu äpis on voodipesu vahetuse juures „Hinnas sees“, vene keeles „Включено в цену“. 3) Võta linnuke ära ja salvesta: hinnalahter tuleb tagasi koos endise hinnaga.
🚨 Sinu otsus: linnukese koht reas, millistel ridadel see on, kolm teksti ja Konto lehe ühtlustamine.

## Lõigud
1. **Hinnakiri ja elaniku silt** (ehitatud ja emulaatoris kontrollitud 3.12.2026): väli, puhastus, elaniku silt ja hinnapakkumine, töölaua hinnakiri ja soovi kinnitamine.
2. **Kuu kokkuvõte** (hiljem, Marko otsusel): kui märgitud teenus on eraldi visiit, on selle rida kuu kokkuvõttes „hind kokkuleppel“. Lõik 2 kirjutab sinna „Hinnas sees“:
   - visiit saab välja `included`;
   - `invoiceSummary` ei loe seda hinnata reaks;
   - töölaua rida ja CSV näitavad `t('includedPrice')`.

   Lõik 1 ei vaja lõiku 2.
3. **Lahtised asjad lõigu 1 ülevaatusest** (Marko otsused 5–7, 3.12.2026): hinnalause ja soovi akna jalus, linnuke oma teenustel koos juhtlausega ning SUKODA kodu hind. Punkt 7 on raha: läbib `/review` ja `/verify` data-režiimis. Tuleb pärast ühtse stiili lõiku 1.

## Tehniline plaan (lõik 1)

**Väli.** `providers/{id}.availability.includedExtras` on teenuste id-de massiiv. Seda kirjutab ainult `POST /api/haldus/availability` (`functions/haldus.js:3968`) läbi `core.sanitizeAvailability`. Seemneskriptid, cron'id ja `functions/index.js` availability't ei kirjuta. Vanas dokumendis välja pole, ja puhastus annab `[]`.

**Puhastus ja hind (`functions/lib/haldus-core.js`).**
- `sanitizeAvailability` jätab `includedExtras`-isse ainult id-d, mis on `offeredExtras`-is. `extra-clean` jääb välja, sest koristus on visiit ise, ja `flowers`, sest lillesumma valib klient. Kas veel ridu jääb välja, otsustab Marko (otsus 2).
- Linnuke ei muuda `extraPrices`-it. Märgitud rea hind jääb salvestatuks ja peidetuks ning tuleb tagasi, kui linnuke maha võtta. Kui muudatus tagasi pöörata, näeb klient jälle koduhoidja hinda. Andmeid ei kustutata.
- `cleanerExtraPrice` annab märgitud id-le `''`. Selle lugejad järgivad seda ilma oma muudatuseta: töölaua kataloog (`:4073`), `priceLabelFor` (`:4825`) ja elaniku kataloog (`:5500`).
- Uus funktsioon `cleanerIncludedFor(order, availability, serviceId)` on tõene ainult siis, kui `providerBroughtHome(order)` kehtib ja id on `includedExtras`-is.

**Kus märge kehtib.** Ainult koduhoidja toodud kodus (`providerBroughtHome`). Sellest kodust SUKODA kaardimakset ei võta (`chargeBeforeDispatch`, `ownClient`), koduhoidja arveldab ise. SUKODA ja arendaja kodus maksab elanik SUKODA hinnakirja järgi. Seal näeb ta märgitud teenuse juures SUKODA juhthinda, mitte koduhoidja peidetud hinda. Kodu, mis oli SUKODA kodu juba enne koduhoidja tulekut, „Hinnas sees“ silti ei näe.

**Server (`functions/haldus.js`).**
- `POST /api/haldus/availability` hoiab salvestatud loendi alles, kui päringus `includedExtras` võtit pole: `core.availabilityUpdate(provider.availability, req.body)`. Nii ei kustuta vahemälus vana töölaud linnukesi, kui seal vajutatakse näiteks „Võtan uusi kliente“.
- `priceLabelFor`: uus haru `{ text, included: true }` tuleb pärast kehtiva kodu tingimuse haru, aegunud tingimuse ja koduhoidja hinna harude ette. Aegunud tingimuse ette sellepärast, et pakkumine ja töölaud loevad märgitud teenuse seal juba hinnas olevaks. Haru on `core.cleanerIncludedLabel`. Kolmekeelne tekst on `core.INCLUDED_LABEL`, mida kasutab ka kodu tingimuse haru.
- `GET /api/me/extras`: `provider.extraPrices` tuleb `core.residentExtraPrices`-ist ilma märgitud id-deta (`:5473`), et peidetud hind elaniku vastusesse ei jõuaks.
- `quoteForOrder` (`:5265`) saab koduhoidja `availability` ja lisab `coveredIds`-i id-d, mille puhul `cleanerIncludedFor` kehtib.
  - Kutsujad on `POST /api/me/requests/quote` (`:5826`), kus koduhoidja dokument on juba loetud, ja `POST /api/me/requests` (`:5927`, `homeProvider`).
  - Märgitud teenusel on pakkumine `priced: false`. Soovi aknas pole siis „Enne tööd maksta … €“, ja koristuse maksenupu summast jääb see teenus välja.
  - Kaardilt võetav summa ei muutu, sest koduhoidja toodud kodust kaardimakset ei võeta.
- `serializeCustomer` (`:1975`) saab välja `ownHome: core.providerBroughtHome(o)`, et töölaud kasutaks sama reeglit nagu server.

**Töölaud (`haldus.html`).**
- Hinnakirja rida (`:577`):
  - nime all on `<label class="flex items-start gap-2 py-3 text-sm text-muted">` ja linnuke `availForm.includedExtras` järgi. Linnukesel on `mt-1` nagu uute klientide linnukesel: inglise ja vene keeles murdub silt kahele reale ja linnuke jääb esimese rea kõrgusele;
  - igal linnukesel on oma nimi: `:aria-label="svcName(ex) + ': ' + t('includedPrice')"`;
  - märgitud real peidab `x-show` hinnalahtri;
  - sama vorm on ka liitumise hinnasammul;
  - linnukese kuju ja koha otsustab Marko (otsus 1).
- `availForm.includedExtras` on vaikimisi `[]`. See laetakse `av.includedExtras`-ist ja `saveAvailability` saadab selle serverisse. `toggleOfferedExtra` võtab eemaldatud rea linnukese maha.
- Pärast õnnestunud salvestust kopeeritakse vastuse `availability` `provider.availability`-sse, enne vaikse salvestuse `return`-i. Nii järgib töölaud seda, mida klient päriselt näeb.
- Uus `priceIncluded(r)` on tõene, kui `termsIncluded(r)` kehtib, või kui `customerOf(r)?.ownHome` on tõene ja `provider.availability.includedExtras` sisaldab `r.serviceId`-d.
  - See asendab `termsIncluded`-i neljas kohas: kinnitusakna hinnalahter ja „Hinnas sees“ rida (`:1352`, `:1357`), `requestPriceShown` ja `requestPriceSent` (`:3425`).
  - Nii järgivad seda ka kinnitamine ja aja pakkumine (`:3456`, `:3493`).
  - Märgitud teenusel näitab kinnitusaken „Hinnas sees“ ega saada hinda, nagu kodu tingimuste puhul.
- „Lisa visiit“ (`:927`) ja `requestPriceShown` ei täida märgitud teenuse hinda ette ka SUKODA kodus, kus linnuke ei kehti. Koduhoidja ei näe seda hinda enam oma hinnakirjas ja elanik nägi juhthinda.

**Tekstid.** Uusi võtmeid pole. Töölaud kasutab olemasolevat `includedPrice` võtit („Hinnas sees“, „Included in the price“, „Включено в цену“), elanik serveri teksti. Juhtlause, soovi akna lause ja Kokkulepe paani silt muutuvad ainult Marko otsusel (otsus 3), kõik kolmes keeles.

**Testid (`functions/test/haldus-core.test.js`).**
- „includedExtras jätab alles ainult pakutud teenused, ilma koristuse ja lilledeta; vana dokument annab tühja massiivi“.
- „märgitud teenuse hind jääb salvestatuks, aga cleanerExtraPrice annab tühja; linnukese mahavõtmine toob hinna tagasi“.
- „cleanerIncludedFor kehtib ainult koduhoidja toodud kodus“:
  - tõene on `ownerKind: 'provider-invited'` ja `createdBy: 'invite:…'`;
  - väär on `sukoda`, `developer`, märkimata teenus, `null` availability ja `null` teenus.
- „töölaua salvestus jätab linnukesed alles, kui väli puudub; väljaga päring otsustab“ (`availabilityUpdate`).
- „elanik näeb „Hinnas sees“ oma keeles ainult seal, kus linnuke kehtib, ja peidetud hinda mitte kunagi“ (`cleanerIncludedLabel`, `residentExtraPrices` ja märgitud lisateenus `orderQuote`-is).
- Enne seda välja salvestatud dokument, mida töölaud, pakkumine ja soov loevad puhastamata, ning puhastuse piirjuhud: massiivi asemel muu väärtus, kõik lubatud read ja vigased id-d.
- Iga test kukub läbi, kui vastav rida koodist välja võtta. Üheksa sellist muudatust kontrolliti 3.12.2026 koopias ja iga kord kukkus läbi oodatud test.

**/verify (data ja ui, ainult emulaatoris).**
- `scripts/seed-demo-account.js` kirjutab alati tootmisse (`firestore.googleapis.com`), seega seda ei kasutata. Emulaatorisse kirjutab skript, mis ilma `FIRESTORE_EMULATOR_HOST`-ita keeldub. Skript loob koduhoidja, tema enda kodu (`ownerKind: 'provider-invited'`, `billing: 'provider'`) ja SUKODA kodu, igaühele testsessiooni.
- Andmed:
  - linnuke voodipesu vahetusel → `GET /api/me/extras?lang=et|en|ru` annab koduhoidja kodus „Hinnas sees“, „Included“ ja „Включено в цену“, `priceHint` on `null` ja `provider.extraPrices`-is pole voodipesu;
  - SUKODA kodus on juhthind;
  - pakkumine: koduhoidja kodus `priced: false`, SUKODA kodus `priceCents: 2000`;
  - kinnitus sama kehaga, mida töölaud saadab: soovil ja visiidil pole hinda, kordus annab 400 ja teist visiiti ei teki;
  - linnukese mahavõtmine toob „20 €“ tagasi;
  - päring ilma `includedExtras`-ita jätab loendi alles.
- UI:
  - kõigepealt `npm run build`, siis `firebase emulators:start --only hosting,functions,firestore`, sest `npm run dev` suunab `/api` päringud sukoda.ee-sse;
  - hinnakiri 390 px laiusel, elaniku tellimisvaade („+ Rohkem lisateenuseid“) ja soovi aken, kõik kolmes keeles.

**Failid.**
- `functions/lib/haldus-core.js`, `functions/test/haldus-core.test.js`, `functions/haldus.js`, `haldus.html`.
- `PLATVORMIPLAAN_2026.md`: §3.2 üks rida.
- `assets/js/haldus-ru.js` (juhtlause vene keeles) ja `minu.html` (`requestPriceBlurb`), Marko otsuse 3 järgi.

**Deploy, Marko jah-sõnaga.** Enne `npm run check`, sest otse `firebase deploy` seda ei käivita. Siis `firebase deploy --only functions:haldusApi,functions:portalExtrasApi` ühe käsuga, sest elaniku pool (`/api/me/**`) jookseb `portalExtrasApi`-s. Siis `functions:log` mõlemale ja seejärel hosting. Kui hosting läheb enne, kaotab vana server uue töölaua linnukesed.

**Tagasipööramine** käib samuti koos: kõigepealt functions eelmisest commit'ist, siis hosting. Kui pöörata tagasi ainult hosting, jäävad linnukesed kehtima, aga vana töölaud ei näita neid ega saa neid maha võtta, ja soovi kinnitamisel täidab see peidetud hinna.

**Plaanidokument.** §3.2 `providers` real saab `availability` juurde väljad `offeredExtras`, `extraPrices` ja `includedExtras`. `pricing {bySize, extras}` jääb, sest §2 Konto rida räägib endiselt hindadest suuruse järgi.

## Otsused
Marko, 2.12.2026:
1. **Linnuke on nime all.** Kõik read jäävad ühte nimekirja nagu praegu.
2. **Valik on kõigil ridadel peale koristuse ja lillede.** Koduhoidja teab ise, mis tema visiidi hinnas on, ja tema kliendid maksavad talle otse.
3. **Kaks teksti muutuvad.**
   - Töölaua juhtlause lõppu tuleb „Kui teed midagi igal visiidil, märgi see „Hinnas sees“.“ (en „If you do something at every visit, mark it “Included in the price”.“, ru „Если вы делаете что-то при каждом визите, отметьте «Включено в цену».“).
   - Elaniku soovi aknas pole „Hinnas sees“ all enam lauset „Hinna ütleme enne tööd…“. See kehtib ka admini tingimustega kodus: `minu.html` `requestPriceBlurb` annab hinnas sees teenusele tühja.
   - Kokkulepe paani silt jääb, nagu on.
4. **Konto lehe ühtlustamise asemel tuleb ühtne stiil kogu rakenduses.** Lingid, menüüd, read ja nuppude tekstid peavad olema igal lehel sama loogikaga, ja selle jaoks on vaja kindlaid reegleid. See on eraldi töö, mitte selle plaani lõik (`2026-12-03-uhtne-stiil.md`).

Marko, 3.12.2026, lõigu 1 ülevaatuse kolm lahtist asja (kõik soovitatud kujul):
5. **Hinnalause kaob seal, kus teenus on hinnas sees.** Triikimise ja pesupesemise „Hind tunni järgi.“ ning vaipade „Hind sõltub suurusest ja materjalist.“ ei ole „Hinnas sees“ teenuse juures. Soovi akna all on hinnas sees teenusel „Lõplik aeg kinnitatakse vastuses. Vastus tuleb siia.“.
6. **Linnuke tuleb ka koduhoidja oma teenustele** (`ownServices`). Töölaua juhtlause lõppu tuleb „See kehtib sinu enda klientidele.“.
7. **SUKODA kaudu tulnud kodus näeb elanik SUKODA hinda, mille kaart võtab**, mitte koduhoidja kirjutatud hinda. Koduhoidja enda hind kehtib tema enda klientidele.

## Väljaspool skoopi
- Koduhoidja enda kliendid näevad praegu iga hinnaga teenuse juures „Enne tööd maksta … €“ ja koristuse ekraanil maksenuppu, kuigi kaardimakset ei võeta (`minu.html:631`, `:890`). See on vastuolus §3.3-ga. See lõik parandab selle ainult märgitud teenustel. Üldine parandus on eraldi töö.
- /verify skill käivitab emulaatori kõrval `scripts/seed-demo-account.js`-i, mis kirjutab tootmisse (`.claude/skills/verify/SKILL.md:52`).
- `minu.html` `cardPriceLabel` kirjutab vene keeles inglise teksti, aga seda funktsiooni ei kutsu keegi.
- Konto lehe ühtlustamine on eraldi töö pärast seda lõiku.
- Oma teenuste linnuke, SUKODA kodu hind ja juhtlause täpsustus on nüüd lõik 3 (otsused 5–7).

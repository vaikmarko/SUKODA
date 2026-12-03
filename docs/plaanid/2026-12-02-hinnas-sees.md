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
2. **Kuu kokkuvõte** ✅ Ehitatud 3.12.2026 („Lõik 2 ehitatud“ allpool): kui märgitud teenus on eraldi visiit, on selle rida kuu kokkuvõttes „hind kokkuleppel“. Lõik 2 kirjutab sinna „Hinnas sees“:
   - visiit saab välja `included`, nii märgitud hinnakirja rea kui märgitud oma teenuse puhul;
   - `invoiceSummary` ei loe seda hinnata reaks;
   - töölaua rida ja CSV näitavad `t('includedPrice')`.

   Lõik 1 ei vaja lõiku 2.
3. **Lahtised asjad lõigu 1 ülevaatusest** ✅ Ehitatud 3.12.2026, plaan allpool („Lõik 3“) (Marko otsused 5–7, 3.12.2026): hinnalause ja soovi akna jalus, linnuke oma teenustel koos juhtlausega ning SUKODA kodu hind. Punkt 7 on raha: läbib `/review` ja `/verify` data-režiimis. Tuleb pärast ühtse stiili lõiku 1.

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

## Lõik 3: hinnalause, oma teenuste linnuke ja SUKODA kodu hind

### TL;DR
🎯 Koduhoidja saab „Hinnas sees“ märkida ka enda nimetatud teenusele, hinnas sees teenuse juures ei räägita enam hinnast, ja SUKODA kaudu tulnud kodu näeb SUKODA hinda, mitte koduhoidja oma.
Selle pärast ei pea SUKODA kodu elanik enam imestama, miks kaardilt läks 25 €, kui äpis seisis 30 €/h: ta näeb hinda, mille kaart võtab.
Mis puudub või on katki: SUKODA kodu elanik näeb koduhoidja kirjutatud hinda, aga kaart võtab SUKODA hinna. Oma teenusel linnukest pole. Hinnas sees triikimise all seisab endiselt „Hind tunni järgi.“.
Mida teen: kolm hinnalauset tulevad kirjeldusest eraldi väljale ja jäävad hinnas sees teenusel ära. Oma teenuse rida saab sama linnukese mis hinnakirja rida. Koduhoidja hinnad (hinnakirja hind, oma teenuse hind ja hinnarida „Hinnad (klient näeb)“) lähevad ainult tema enda toodud kodule.
Visuaalne mõju: töölaual on oma teenuse nime all linnuke „Hinnas sees“ ja märgitud real hinnalahtrit pole. Elaniku äpis on SUKODA kodus teenuse juures SUKODA hind.
Mida testida: 1) Töölaud → Konto → Teenused ja hinnad: lisa oma teenus, märgi „Hinnas sees“, salvesta; enda kliendi äpis on selle juures „Hinnas sees“. 2) SUKODA kodu äpis on triikimise juures „25 €/h“, kuigi koduhoidja hinnakirjas on „30 €/h“. 3) Enda kliendi äpis on hinnas sees triikimise kirjeldus ilma lauseta „Hind tunni järgi.“.

### Kus koduhoidja hind kehtib
Üks reegel: `core.providerBroughtHome(order)`. See on sama reegel, mille järgi server otsustab, kas kaardilt võetakse raha (`ownClient`), ja mille järgi kehtib lõigu 1 linnuke. Kodus, kus see on väär, ei näe elanik koduhoidja hinda. Juhthinda näeb ta seal, kus seda näidati ka enne (`showPrices`); seda reeglit see lõik ei muuda.

Erand on lilled: need ostab ja arveldab koduhoidja ise igas kodus ja kaardilt neid ei võeta (`chargeBeforeDispatch`), seega jääb lillede juurde tema hind igal pool, nagu enne.

### Server (`functions/lib/haldus-core.js`, `functions/haldus.js`)
- **Hinnalause (otsus 5).** Kataloogis saavad `ironing`, `laundry` ja `rugs` välja `priceSentence` (et, en, ru) ja lause läheb `description`-ist välja. `serviceDescription(svc, lang, included)` paneb need kokku; hinnas sees teenusel ilma lauseta. Kirjeldust loeb ainult `GET /api/me/extras` (`haldus.js:5567`).
- **Oma teenuse linnuke (otsus 6).** `sanitizeAvailability` jätab oma teenuse reale `included: true`, kui see on märgitud. Hind jääb salvestatuks nagu hinnakirja real ja tuleb tagasi, kui linnuke maha võtta. Vana vahemälus töölaud saadab laetud read tagasi koos kõigi väljadega, nii et linnuke ei kao.
- **Mida elanik saab (otsused 6 ja 7).** `residentProviderPrices(order, availability, lang)` annab `priceNote`, `extraPrices` ja `ownServices`:
  - koduhoidja toodud kodus hinnarida, hinnad ilma märgitud ridadeta ja oma teenused; märgitud oma teenusel on hinna asemel `priceLabel: { text: „Hinnas sees“, included: true }` lugeja keeles ja peidetud hinda vastuses ei ole;
  - muus kodus tühi hinnarida, tühjad hinnad ja oma teenused ilma hinnata.
- `cleanerPriceFor(order, availability, serviceId)` on koduhoidja hind ainult tema toodud kodus (lilledel igas kodus). Seda kasutavad `priceLabelFor` (haru „koduhoidja hind“) ja `residentPriceHint`, mis paneb kokku kataloogi `priceHint`-i: koduhoidja hind seal, kus see kehtib, muidu juhthind.
- **Soov oma teenusele** (`POST /api/me/requests`): `ownServiceRequestPrice(order, row)` annab soovile hinna ainult koduhoidja toodud kodus ja ainult märkimata real. Märgitud oma teenuse soovil hinda pole, nagu lõigus 1 märgitud hinnakirja real.
- Kaardilt võetav summa ei muutu: pakkumine (`quoteForOrder`) loeb ainult juhthinda ja jääb puutumata.

### Töölaud (`haldus.html`, `assets/js/haldus-ru.js`)
- Oma teenuse rida saab nime alla sama linnukese mis hinnakirja rida (`x-model="own.included"`), märgitud real on hinnalahter peidus.
- `priceIncluded(r)` kehtib ka oma teenuse soovil: `r.ownService`, klient on `ownHome`, rida on salvestatud hinnakirjas märgitud ja soovil endal hinda pole. Enne linnukest tehtud soov näitab kinnitusaknas hinnalahtrit selle hinnaga, mida klient tellides nägi.
- `listPriceFor(b, serviceId)` on hinnakirja hind seal, kus see kehtib: tema enda kliendi juures ja lilledel igas kodus. Soovi kinnitamine ja „Lisa visiit“ täidavad hinna ette ainult selle järgi; SUKODA kodus jääb hinnalahter tühjaks. „Lisa visiit“ arvutab uuesti nii teenuse kui kliendi vahetamisel (`syncVisitPrice`): hinnakirjast tulnud hind ei lähe kaasa, kui klient vahetub SUKODA kodu vastu.
- Juhtlause `servicesLead` lõppu: „See kehtib sinu enda klientidele.“ (en „This applies to your own clients.“, ru «Это действует для ваших собственных клиентов.»).

### Elaniku äpp (`minu.html`, `assets/js/minu/dict.js`)
- `ownServiceRows` võtab serveri `priceLabel`-i, kui see on.
- Soovi akna jalus on getter `requestFootKey`: hinnas sees visiidil uus võti `footVisitIncluded` „Lõplik aeg kinnitatakse vastuses. Vastus tuleb siia.“ (en „The final time is confirmed in the reply. The reply comes here.“, ru vastavalt), muidu `footVisit`. Küsimus, puudus, märkus koduhoidjale ja teenus, mida veel keegi ei paku, jäävad oma lause juurde.

### Testid (`functions/test/haldus-core.test.js`, `functions/test/minu-leht.test.js`, `functions/test/haldus-konto.test.js`)
- „hinnas sees teenuse kirjelduses pole hinnalauset üheski keeles; muidu on lause alles“.
- „oma teenuse linnuke jääb alles ainult tõese väärtusena ja hind jääb salvestatuks“.
- „elanik saab koduhoidja hinnad ainult tema toodud kodus; märgitud oma teenuse peidetud hind ei lähe kunagi välja“.
- „SUKODA ja arendaja kodus on koduhoidja hind tühi ja jääb juhthind“ (`cleanerPriceFor`).
- „oma teenuse soov saab hinna ainult koduhoidja toodud kodus ja märkimata real“.
- Töölaud: märgitud oma teenuse soov on „Hinnas sees“ ja hinda ei saadeta; SUKODA kodus hinda ette ei täideta. Elanik: jalus ja `ownServiceRows`.

### /verify (data ja ui, ainult emulaatoris)
Demo-koduhoidja `p-2a`, tema kodu `o-2a-1` ja üks SUKODA kodu: `GET /api/me/extras` kolmes keeles enne ja pärast linnukest; oma teenuse soov mõlemas kodus; kordus ja linnukese mahavõtmine.

### Deploy ja tagasipööramine
**Deploy, Marko jah-sõnaga.** `npm run check`, siis `firebase deploy --only functions:haldusApi,functions:portalExtrasApi` ühe käsuga, `functions:log` mõlemale, ja kohe seejärel hosting. Kui hosting läheb enne, kustutab vana server oma teenuse linnukese salvestamisel.

Ühtse stiili lõik 3 (`2026-12-03-uhtne-stiil.md`) tahtis hostingut enne, sest vana elaniku leht näitab uue serveri eemaloleku vea asemel objekti. Kui mõlemad lähevad koos, lähevad functions enne ja hosting kohe järel: paari minuti jooksul võib vana leht eemaloleku vea asemel näidata „[object Object]“, mis on väiksem kahju kui vaikselt kaduv linnuke.

**Tagasipööramine:** functions ja hosting koos. Firestore'i jääb oma teenuse ridadele `included: true`. Vana kood seda ei loe: koduhoidja enda klient näeb märgitud rea peidetud hinda uuesti, uus soov saab selle hinna, ja esimene salvestus töölaualt kustutab linnukesed. SUKODA kodud näevad jälle koduhoidja hinda. Olemasolevaid visiite, soove ja pakkumisi ei muudeta.

### Otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. Koduhoidja hinnarida „Hinnad (klient näeb)“ ei lähe SUKODA koju, sest see on tema kirjutatud hind.
2. Koduhoidja oma teenus jääb SUKODA kodus nimekirja ilma hinnata; tellida seda seal ei saa, nagu ei saanud ka enne.
3. SUKODA kodus jääb soovi kinnitamisel ja „Lisa visiit“ aknas hinnalahter tühjaks (enne täitis töölaud koduhoidja oma hinna, mida elanik nägi visiidi juures, kuigi kaart võttis juhthinna).
4. Lillede juures jääb koduhoidja hind igas kodus, sest lilled arveldab ta ise ja kaardilt neid ei võeta.
5. Enne linnukest tehtud soov hoiab hinda, mida klient tellides nägi.
6. Inglis- ja venekeelsed laused on Claude'i kirjutatud.

### Lahti, Marko otsustada (plaani ülevaatus 3.12.2026)
1. Koduhoidja oma teenust ei saa SUKODA kodus tellida (hinda pole, nupp on hall). Kas (a) SUKODA kodu neid ridu ei näe, (b) rida jääb ilma hinnata nagu praegu, või (c) selle saab saata hinnata soovina?
2. Kas koduhoidja võib SUKODA kodus soovi kinnitades ja „Lisa visiit“ aknas ise hinna kirjutada? Elanik näeb seda visiidi juures ja kirjas, kuigi kaart võttis SUKODA hinna. (a) Ei: seal hinnalahtrit pole ja makstud soovil on „Makstud 25 €“; (b) jah, lahter on tühi ja ta võib kirjutada (praegune kuju). Sama küsimuse teine pool: kaardiga makstud soov, mille ta otse kinnitab, saab praegu hinnata visiidi, aga sama soov „Paku teist aega“ kaudu saab visiidile makstud summa. Kas otse kinnitades peaks visiidile minema samuti kaardilt võetud summa?
3. Kodu, millel on arendaja või SUKODA silt, aga arveldus „koduhoidja“ (vanad tervituskaardi kodud): elanik ei näe seal praegu ühtegi hinda, kuigi kaart võtab SUKODA hinna. Kas seal peaks näitama (a) SUKODA juhthinda või (b) jääb nii? Enne tasub andmetest vaadata, kas selliseid kodusid on.
4. Töölaua tekstid „Klient näeb neid koos hinnaga“ ja „Hinnad (klient näeb)“ lubavad rohkem, kui kehtib. Kas juhtlause peaks ütlema „Hinnad ja „Hinnas sees“ kehtivad sinu enda klientidele; SUKODA kaudu tulnud klient näeb SUKODA hinda“?
5. Töölaual on kaks „enda kliendi“ reeglit kõrvuti: vihje „Hind läheb kuu kokkuvõttesse“ käib arvelduse järgi (`ownClientOrder`), eeltäide ja kuu kokkuvõte `ownHome` järgi. Ühtlustamine on eraldi töö.
6. Lõik 2 (kuu kokkuvõte) peab arvestama ka märgitud oma teenust: praegu on selle visiit kokkuvõttes „hind kokkuleppel“.

### Lõigu 3 ülevaatus (3.12.2026)
Plaani vaatas üle üks vastaspoole agent, koodi kolm läätse (õigsus ja andmed, raha ja ligipääs, testid) koos 38 mutatsiooniga koodi koopial.
- **Parandatud koodis:** lillede hind jääb koduhoidja omaks igas kodus (kaart lilli ei võta); soov, mis tehti enne linnukest, hoiab oma hinna ja kinnitamise aken näitab hinnalahtrit; „Lisa visiit“ eeltäide järgib nii teenuse kui ka kliendi valikut; kinnitamise aken ei viska enam viga, kui ühtki soovi pole valitud (`priceIncluded(null)`).
- **Lisatud testid:** elaniku API võtab koduhoidja hinnad ainult kodu tundvate abifunktsioonide kaudu (viis käsitleja rida, mille tagasipööramist ükski test varem ei märganud); salvestus saadab oma teenuse rea koos linnukesega; märkimata ja hinnata oma teenus ei ole „Hinnas sees“.
- **Raha:** `quoteForOrder`, `core.orderQuote`, `splitVisitPayment`, `chargeBeforeDispatch` ja Stripe'i osa on muutmata ning nende sisendid samuti. Koduhoidja hind on näha täpselt seal, kus kaarti ei võeta.
- **Jäi Markole:** kõik punktid eespool jaotises „Lahti, Marko otsustada“.

### Lõigu 3 järeltöö (3.12.2026, Marko: „tee kõik korda“, soovitatud variandid)
Jaotise „Lahti, Marko otsustada“ punktid 1–5 on lahendatud nii:
1. **Koduhoidja oma teenust SUKODA kodu ei näe.** Seda ei saanud seal tellida; `core.residentProviderPrices` saadab oma teenused ainult tema enda kliendi kodule. Samal põhjusel jääb SUKODA kodus, kus on koduhoidja, välja kataloogi rida „Muu soov“ (hinnata soovi server kaardiga maksvalt kodult vastu ei võta); kirjalik „Muu soov“ koduhoidjale jääb.
2. **SUKODA kodu visiidile koduhoidja kirjutatud hind ei lähe.** Uus `core.placedPrice(order, request, typed, paidLabel)`: tema enda kliendi kodus ja lillede puhul läheb visiidile see, mis ta kirjutas; SUKODA kodus läheb kaardiga makstud soovi visiidile makstud summa ja muul juhul hinda ei ole. Seda kasutavad soovi kinnitamine, „Lisa visiit“ ja aja pakkumine. Töölaud ei näita SUKODA kodus hinnalahtrit (`priceApplies`).
3. **Vanu tervituskaardi kodusid ei ole.** Tootmisandmetest (ainult lugedes) selgus, et kõik käsitsi loodud kodud on koduhoidja enda kliendid. Koodi ei muudetud.
4. **Töölaua tekstid** ütlevad nüüd, kelle kohta hind käib: juhtlause lõpp „Hinnad ja „Hinnas sees“ kehtivad sinu enda klientidele.“, tühi seis „Sinu enda klient näeb neid koos hinnaga.“, silt „Hinnad (sinu klient näeb)“; inglise ja vene keeles sama.
5. **Töölaual on üks „enda kliendi“ reegel:** vihje „Hind läheb kuu kokkuvõttesse“, silt „Sinu klient“ ja Kuu rida käivad kõik serveri välja `ownHome` järgi.

Ülevaatus (üks lugeja, 28 mutatsiooni) lisas kolm asja, kõik parandatud:
- **Graafiku hind visiidi kohta** on neljas koht, kuhu koduhoidja hinna kirjutab; see käib nüüd sama reegli järgi (SUKODA kodus välja ei näidata ja server hinda ei salvesta).
- **„Tehtud“ ekraani rida „Kuu kokkuvõttesse +… €“** loeb ainult tema enda kliendi visiite; SUKODA kodu visiidi hind on see, mille kaart juba võttis.
- **Teise ala partner** (remondimees, aednik jt) kirjutab oma hinna nagu enne. Reegel käib koduhoidja hinnakirja kohta; partneri lõpphinna küsimus SUKODA kodus on Marko otsus.

Lahti Markole: kuidas öeldakse elanikule partneri lõpphind SUKODA kodus, kui kaart võttis „alates“ hinna.

Kontroll: `npm run check`; emulaatoris kinnitas töölaud soovi ja lisas visiidi mõlemas kodus (oma kodu sai „47 €“, SUKODA kodu makstud soov „45 €“, lisatud visiit hinnata, lilled „41 €“, korduv kinnitamine keeldus) ja kõik pandi tagasi. Punkt 6 (kuu kokkuvõte) on lõik 2.

### Lõik 2 ehitatud (3.12.2026, Marko: „tee korda kõik“)

- **Visiit kannab märget `included`.** Kui koduhoidja kinnitab soovi või lisab visiidi teenusele, mille ta on märkinud „Hinnas sees“ (hinnakirja rida või oma teenus), ja visiidil hinda ei ole, salvestab server visiidile `included: true` (`core.visitIncluded`). See kehtib ainult tema enda kliendi kodus ja ainult kodu koduhoidja enda linnukese kohta. Hinnaga visiit märget ei saa: enne linnukest tehtud soov hoiab hinda, mida klient tellides nägi (otsus 5).
- **Kuu kokkuvõte.** `invoiceSummary` annab reale `included` ja ei loe seda hinnata reaks (`unpriced`). Töölaua rida, kliendi kaardi kuu ja CSV ütlevad „Hinnas sees“. Kodu summa kohal on „Hinnas sees“ ainult siis, kui kõik selle kuu read on hinnas sees; muidu jääb „hind kokkuleppel“.
- Enne seda muudatust tehtud visiidid märget ei saa ja jäävad kokkuvõttes „hind kokkuleppel“.

Kontroll: `npm run check`; emulaatoris kinnitas töölaud kolm soovi (märgitud rida, märgitud oma teenus, hinnaga aknapesu) ja lisas tehtud visiidi mõlemas kodus. Oma kodu visiit sai märke ja kuu rea „2. detsember · Triikimine · Hinnas sees“, SUKODA kodu visiit märget ei saanud, korduv kinnitamine keeldus ja kõik pandi tagasi.

„Väljaspool skoopi“ kaks punkti on sama päeva järeltöös lahendatud: koduhoidja enda klient ei näe enam kaardimakse nuppu ega rida „Enne tööd maksta“, ja elaniku äpi spetsialistide kataloog on eemaldatud (`2026-12-03-uhtne-stiil.md`, „Järeltöö 2“).

Ülevaatusest jäi kirja: märge loetakse kinnitamise hetke linnukese järgi. Kui koduhoidja võtab linnukese maha pärast soovi tegemist ja enne kinnitamist, ei saa visiit märget; vastupidi (linnuke lisati hiljem) saab. Kodu tingimustega (`order.terms`) hinnas sees teenus jääb kokkuvõttes „hind kokkuleppel“, sest see lõik käsitleb ainult koduhoidja enda linnukest.

### Failid
`functions/lib/haldus-core.js`, `functions/haldus.js`, `functions/test/haldus-core.test.js`, `haldus.html`, `assets/js/haldus-ru.js`, `minu.html`, `assets/js/minu/dict.js`, `functions/test/minu-leht.test.js`, `functions/test/haldus-konto.test.js`. `PLATVORMIPLAAN_2026.md` §3.2: oma teenuse real väli `included`.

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
- Elaniku äpi kataloogi nimekiri ei saa kunagi tekkida: `minu.html` filtreerib kaarte välja `categories` järgi, aga server saadab välja `services`. Kaardid (koos hinnareaga) lähevad JSON-is siiski igale kodule.
- Tavaline „Muu soov“ SUKODA kodus saab koodi järgi sama keeldumise nagu koduhoidja oma teenus (hinda pole). Emulaatoris kontrollimata.

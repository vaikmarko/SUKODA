# Pere saab visiidi ise tühistada, Telli näitab ainult oma kodu tegijaid ja Konto read on rühmades

## TL;DR
🎯 Elanik saab kokkulepitud visiidi ära jätta ilma uut aega välja mõtlemata.
Selle pärast ei pea pere enam pakkuma kellaaega, mida ta ei tea, ega märkima end üheks päevaks eemal olevaks: visiidi juures on „Tühista visiit“.
Mis puudub või on katki: „Muuda aega“ nõuab uut päeva ja kellaaega; korteris, kus käib koduhoidja, aga aednikku ei ole, näitas Telli aiatöid; Konto lehel on 11 ühesugust rida ilma ühegi pealkirjata.
Mida teen: lisan tühistamise veebi ja rakendusse, võtan aiatööd korteri kataloogist ära ja panen Konto ridade kohale rühmapealkirjad sama elemendiga, mis on juba lehtedel Täna ja Telli.
Visuaalne mõju: „Muuda aega“ aknas on nuppude all link „Tühista visiit“; Konto lehel on neli pealkirjaga rühma.
Mida testida: ava visiidi juurest „Muuda aega“ → „Tühista visiit“ → kinnita; visiit kaob ja koduhoidja saab kirja.

## Lõigud
1. **Telli ilma aiatöödeta korteris.** Tehtud 23.12.2026. Ei sõltu teistest.
2. **Tühista visiit.** Tehtud 23.12.2026. Server, veeb, rakendus. Ei sõltu teistest.
3. **Konto rühmad.** Tehtud 23.12.2026. Veeb, rakendus, kujunduse dokument. Ei sõltu teistest.
4. **Huvi kirjapanek koodist välja.** Hiljem: pärast lõiku 1 jõuab selleni ainult kodu, kus ei tööta kedagi. Puudutab privaatsuslehte ja ühist testandmestikku, seepärast eraldi.

## Tehniline plaan

### Lõik 1
`GET /api/me/extras` (`functions/haldus.js`): kataloogist jäävad aiateenused välja alati, kui kodu on korter ja aednikku ei ole (`noGarden`), mitte ainult siis, kui kodus ei tööta kedagi. `categories` ei muutu, sest „Kes sinu kodus veel käib?“ loeb sealt. Koduhoidja lisateenuste vaikimisi nimekiri ei muutu. Test: `billing-handlers.test.js`, „an apartment nobody works in…“, uus rida koduhoidjaga korteri kohta.

### Lõik 2
- **Handler** `POST /api/me/requests/cancel-visit` (`portalHandlers`; tee jääb olemasoleva rewrite'i `/api/me/requests/**` alla). Keha `{ bookingId, note }`.
  Järjekord: rate limit `portal-requests` → `authenticateClient` → visiit kuulub sellele kodule → `core.visitCanCancel(booking, now)` (uus: staatus `scheduled` või `confirmed` ja aeg tulevikus) → `extrasWith` → visiit ja kaasa käivad lisad: `status: 'cancelled', cancelledBy: 'client', cancelReason: 'Pere tühistas visiidi', cancelledAt, updatedAt`; nendega seotud soovid (`requestId`) samade väljadega `cancelled` → kiri ja push koduhoidjale → vastus `{ success, cancelled: [id…] }`.
  `heldForReschedule`, `scheduleSuperseded` ja `awayPeriodId` jäävad seadmata: nii ei loo rütm seda korda uuesti (`syncSchedule`, `scheduleOccurrence` jääb alles) ja eemaloleku eemaldamine ei too seda tagasi.
- **Kiri koduhoidjale** `visitCancelledProviderEmail`: klient, aadress, ärajäänud aeg (ja lisad ridadena nagu `requestCancelledProviderEmail`), pere märkus, lause „Sul pole vaja midagi teha.“ Tekstid neljas keeles koduhoidja kirjade plokkides. Push `deliverMailPush('providers', …)`, sest töölaud tühistatud visiiti ei näita. Perele kirja ei lähe: ta tegi seda ise ja ekraan kinnitab.
- **Veeb** (`minu.html`, `assets/js/minu/dict.js`): „Muuda aega“ aknas nuppude all `.p-link` „Tühista visiit“ → `confirm()` nagu teised jah/ei küsimused → `cancelVisit()` → sama akna õnnestumise vaade („Visiit on tühistatud“) → `loadProfile` uuesti. Märkus läheb kaasa olemasolevalt väljalt. Uut akent ei tule (test loeb kolm akent).
- **Rakendus** (`new_time_screen.dart`, `home_state.dart`, `kodu.dart`, `texts.json`): `PLink` „Tühista visiit“ nuppude all → `AlertDialog.adaptive` nagu `thread_screen.dart` `_withdraw` → `home.cancelVisit` → õnnestumise vaade.
- **Sõnad**: `portal-html.mdc` tabeli järgi „Tühista visiit“ / „Cancel visit“ / «Отменить визит»; kinnituse loobumine „Loobu“ / „Keep the visit“ / «Оставить визит». `POST /api/me/requests/cancel` lause „koduhoidja tühistab aja“ läheb vastavusse.
- **Testid**: `haldus-core.test.js` `visitCanCancel`; `billing-handlers.test.js`: pere tühistab koristuse → visiit, lisad ja soovid on `cancelled`, koduhoidja saab ühe kirja ja push'i, öine rütmi täitmine ei loo seda korda uuesti, teine vajutus saab 400, võõra kodu visiit 404, möödunud visiit 400; rakenduses `home_state_test.dart` ja `screens_test.dart`.
- **Plaanidokument**: `PLATVORMIPLAAN_2026.md` teavituste rida saab tegija teavituse „pere tühistas visiidi“.

### Lõik 3
- **Element**: olemasolev `.eyebrow` ridade kohal, vahed 24 px üleval ja 10 px all (`mt-6` / `mt-2.5`). Samad vahed on nüüd kõigil ridade kohal seisvatel pealkirjadel: Konto, Telli, Kokkulepe ja Tööd („Hiljem täna“, „Homme“), veebis ja rakenduses. Värv jääb halliks nagu kõigil pealkirjadel; pronksi ei lisa (test keelab pealkirja eraldi värvida ja üks leht ei tohi teistest erineda). Rakenduses uus `PGroup(title, children)` failis `widgets.dart` = `Eyebrow` + 10 + `PRows`; olemasolevad „Eyebrow + PRows“ kohad lähevad sellele üle.
- **Elaniku Konto** (`assets/js/minu/minu.js`, `konto_screen.dart`): rühmad „Koristus“ (kokkulepe, pere, eemal, juhised, soovita), „Rakendus“ (teavitused, keel), „Kodu“ (kes hoolitseb, hooldus), „Konto“ (anna kodu üle, kustuta konto; tingimus `viewer`). Kodude kaart jääb pärast viimast rühma.
- **Koduhoidja Konto** (`haldus.html`, `shells.dart` `DeskAccount`): sama element kahele rühmale, „Töö“ (kuu kokkuvõte, teenused ja hinnad, tööaeg) ja „Konto“ (ülejäänud read).
- **Dokument**: `docs/disain/README.md` saab rea „Rühmapealkiri“ ja parandatud Minu / TegijaKonto kirjelduse; näidised `Minu.html` ja `TegijaKonto.html`; `portal-html.mdc` „One look“ tabel saab reegli.
- **Testid**: `kodu-kopia.test.js:170` regex, `screens_test.dart` `PRows` arvud (3 → 4), uued võtmed neljas keeles (`keeled.test.js`, `texts_test.dart`).

## Otsused
- Marko 23.12.2026: tühistamise valik „Muuda aega“ juurde; koduhoidja saab teate; Telli ainult oma kodu tegijatega; Konto rühmapealkirjad ja ohtlikud read eraldi; ühised elemendid ja kirjeldus dokumendis; „tee kõik ise“.
- Claude: nupu sõna on reeglitabeli „Tühista visiit“, mitte uus „Jäta see kord ära“. Pealkiri jääb halliks.

## Väljaspool skoopi
- Hilise tühistamise reegel ja tasu (plaan, sprint 2).
- Koduhoidja lisateenuste vaikimisi nimekiri.
- Pronks kõigile pealkirjadele korraga.

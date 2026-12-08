# Üks välimus kogu äpis: igal ekraanil samad nupud, lingid, read ja sõnad

## TL;DR
🎯 Elanik ja koduhoidja näevad igal ekraanil sama nuppu, sama linki, sama menüürida ja sama tegevuse jaoks alati sama sõna.
Selle pärast ei pea elanik ega koduhoidja enam igal ekraanil uuesti välja mõtlema, mis on nupp, mis on link ja mida sõna tähendab.
Mis puudub või on katki: 23.11.2026 kinnitatud kujundus (`docs/disain/`) on koodis pooleli. Uued ekraanid on uue välimusega: Kodu, Telli, Teenused ja hinnad ning Konto ülemine osa. Vanad ekraanid kasutavad veel suurtähtedes nuppe ja linke: Konto alumine osa, dialoogid, kliendi kaart ja elaniku Minu. Reeglifail `portal-html.mdc` kirjeldab endiselt vana välimust, nii et iga uus ekraan rikub reeglit ja iga vana järgib seda. Lint ei loe faile `assets/js/minu/*.js`, kus on pool elaniku äpist.
Mida teen: kirjutan reeglid kinnitatud kujunduse järgi ümber. Lint saab vanade klasside loendurid, mis võivad ainult langeda, ja uus test hoiab mõlemas äpis sama sõna. Seejärel viin ekraanid üle neljas lõigus: töölaua Konto, ülejäänud töölaud, elaniku äpp ning lõpuks lunasta ja äpi kestad.
Visuaalne mõju: suurtähtedes harvendatud nupud ja lingid kaovad. Igal pool on must ümar põhinupp, valge teisene nupp, allajoonitud vaikne link ja noolega read. Töölaua Konto kuus lahtikäivat plokki saavad eraldi vaadeteks, nagu kujunduses on „Teenused ja hinnad“.
Mida testida: ava töölaua Konto telefonis (390 px) kolmes keeles. Iga rida avab oma vaate, „‹ Konto“ viib tagasi ja „Salvesta“ salvestab.
🚨 Sinu otsus: reeglid koos muutuvate ja uute tekstidega, kuupäevade kuju ning kas stiili lõik 1 tuleb enne 2.12 järjekorra P2 parandusi.

## Audit 3.12.2026

Loendatud klassinimede järgi (`class="…"`) 3.12.2026.

| Fail | Vanad nupud `.p-btn` `.p-btn-2` `.p-btn-sm` | Vanad lingid `.h-link` `.h-link-accent` | Käsitsi allajoonitud link | Uued nupud `.p-go` `.p-sheet-btn` | Lahtikäiv plokk vana menüüna |
|---|---|---|---|---|---|
| `haldus.html` | 49 | 33 | 8 | 20 | 6 (Konto) |
| `minu.html` | 17 | 0 | 5 | 2 | 1 |
| `assets/js/minu/minu.js` | 20 | 0 | 2 | 4 | 1 |
| `assets/js/minu/telli.js` | 0 | 0 | 2 | 8 | 0 |
| `lunasta.html` | 0 | 0 | 8 | 3 | 0 |
| `public/app.html`, `public/too.html` | 4 | 0 | 0 | 0 | 0 |

Muud leiud:
- **Keelevalik on kuuel kujul.** Töölaua sisselogimisel on täisnimed, laiekraani päises „ET EN RU“ 12 px kirjaga ja Kontos „ET EN RU“ 16 px kirjaga. Elaniku päises on „ET EN RU“, lunastamisel täisnimed ja äpi kestas „ET EN RU“. Kujunduses on kaks kuju: sisenemisel üks keelenupp ja äpis Konto rida „Keel · Eesti ›“.
- **Logo on viiel kujul.** `.w-logo` on kolmes kohas. Elaniku äpis on neli käsitsi seatud serif-logo (`minu.html:2304, 2319, 2399, 3007`).
- **Kuupäevi vormindab töölaual seitse ja elanikul kolm abifunktsiooni, nimed on vastupidised.** Töölaua `fmtDateLong` annab „neljapäev, 4. detsember“, elaniku `formatDateLong` annab „4. dets 2026“. Reeglifail nõuab kuju „12.03.2026“, kujundus näitab „R 11. detsember 14:00“ ja „Täna · 10:00–13:00“. Töölaua päeva pealkiri on 2.12 commitist `4328f0a` alates „Kolmapäev, 2. detsember“.
- **Sama tegevus kannab eri sõnu.** „Paku teist aega“, „Paku uus aeg“ ja „Paku uus päev“ tähendavad sama. Inglise keeles on kõrvuti „Offer another time“ ja „Suggest another time“. Salvestusnupud on „Salvesta graafik“, „Salvesta saajad“, „Salvesta märkmed“ ja „Salvesta tööaeg ja teenused“. Pärast hindade salvestamist ja lülitit „Võtan uusi kliente“ tuleb teade „Tööaeg on salvestatud.“. Töölaua „Tehtud“ nupu töötav olek on vene keeles „Сохранение…“, kuigi eesti keeles on see „Märgin…“. Töölaua jaluses on tõlkimata „SUKODA Töölaud“.
- **Ilma võrguta näitab töölaud brauseri ingliskeelset viga.** `e.message` jõuab ekraanile 21 kohas: `haldus.html:2218, 2569, 2694, 2892, 3065, 3112, 3122, 3132, 3156, 3165, 3208, 3354, 3363, 3389, 3399, 3409, 3418, 3427, 3437, 3482, 3520`. Serveri vead tulevad `okJson` → `errText` kaudu õiges keeles. Lekib katkenud ühenduse `TypeError` („Load failed“).
- **Ikoonnupud.** Töölaua sulgemisnupp on 44 px. Elanikul on seitse 40 px nuppu (`minu.html`, ka kuu nooled `:2954, 2958`). Reegel nõuab vähemalt 44 px.
- **Kaks nime ühele asjale.** `.h-dock`, `.h-dock-btn` ja `.h-has-dock` on igas omaduses samad mis `.p-dock`, `.p-dock-btn` ja `.p-has-dock` (`main.css:233–277` ja `316–372`). Töölaua väljad `.h-input` ja `.h-label` (`haldus.html:27–31`, Konto plokis 33 kasutust) on teised kui kujunduse kastiga väljad (`LisaKlient`).
- **Vene keel.** Rea paremal olev väärtus ei murdu (`.p-row-side { white-space: nowrap }`) ja surub nime kokku.

## Reeglid

See tekst asendab faili `.cursor/rules/portal-html.mdc` jaotise „Voice“ (read 24–33). Lisaks muutuvad samas failis read 48 ja 92 (vanad klassinimed) ja rida 53 („the desk is et + en now“, kuigi `minu-strings.test.js:120–128` nõuab töölaual juba vene keelt). Esipäise `globs` saab juurde `public/*.html,public/app-shell.css,assets/js/minu/*.js`. Sama vana lause on failis `.cursor/rules/sukoda.mdc:47–48`. Kuupäevade lõik oleneb sinu vastusest.

```markdown
## One look: the approved design

How the app looks is decided in `docs/disain/` (approved 23.11.2026; the canvas wins over the
folder). This section turns it into classes. It covers the app: `minu.html` and `assets/js/minu/*`,
`haldus.html`, `lunasta.html`, `public/app.html`, `public/too.html`. The web pages (`index.html`,
`koduomanikule.html`, `kaart.html`) keep their own web voice.

**Screens.** A main screen (a dock target) has a big serif title and the dock, no back link. A
sub-screen has `.p-back` top left naming the screen it returns to („‹ Konto“, never „Tagasi“), a
`.p-sub-title` and no dock. A form with more than one field is a sub-screen, never a block that
opens in place. Its primary button ends the form; it is not pinned to the bottom, where the iOS
keyboard covers it.

| Role | Class | Look |
|---|---|---|
| Primary action, one per screen or sheet | `.p-go`, `.is-wide` at the end of a form | black, 56 px, radius 16, 16 px semibold |
| Secondary action | `.p-go-2`, `.is-wide` | white, `line-strong` border, 48 px, radius 14, 15 px |
| Two actions side by side | `.p-go.is-sm` first, `.p-go-2.is-sm` second (design `Soovid`) | both at least 48 px, radius 14, 15 px; a long label wraps inside |
| Quiet action („Ei saanud sisse“, „Saada uus kood“) | `.p-link` | black, underlined, 15 px, 44 px tall |
| Link inside a sentence | `.p-text-link` | underlined, no minimum height |
| Back | `.p-back` | 15 px with a chevron, top left |
| Anything to open or set: menus, Konto, clients, services | `.p-rows` > `.p-row` with `.p-row-name`, `.p-row-meta`, `.p-row-side`, `.p-chev` | white card, radius 20; name 16 px, meta 14 px muted, value 15 px muted |
| A choice | `.p-seg`, `.p-day`, `.p-chip`, `.p-switch`, an `accent-black` checkbox | the chosen one is filled black |
| Text input | `.p-field`, `.p-area`, labelled with `.eyebrow` | boxed, 52 px, radius 14 |
| Icon-only button (close, account) | `.p-icon-btn` | 44 px cream circle, `aria-label` in three languages |
| Dock, both apps | `.p-dock` > `.p-dock-btn`, page padding `.p-has-dock` | cream, the active one black |
| Titles and labels | `.p-home-title` on a main screen, `.p-sub-title` on a sub-screen, `.p-h` for a section, `.eyebrow` for a label | |
| Logo | `.w-logo` | |

1. No caps on a button or a link. Caps belong to `.eyebrow` and the dock label.
2. One `.p-go` per screen or sheet. Everything else is `.p-go-2`, `.p-link` or a row.
3. A row's side value wraps inside the row and shares it with the name, so neither is cut off.
   (The design's `.r` does not wrap; Russian needs it.)
4. A switch that belongs to a row sits on its right. A tick sits on its own line under the name,
   at the row's text size.
5. A dialog (sheet) holds one short task: a title, at most one field, then the action and
   „Loobu“. A form with more fields is a sub-screen.
6. Retired and counted by `npm run lint:ui` (the count may only fall, then the class is deleted):
   `.p-btn`, `.p-btn-2`, `.p-btn-sm`, `.p-cta`, `.h-link`, `.h-link-accent`, `.h-wish-btn`,
   `.p-sheet-btn`, `.h-dock`, `.h-dock-btn`, `.h-has-dock`, `.h-account` (now `.p-icon-btn`),
   `.h-label`, `.h-input`, `.h-select`, hand-rolled links (`underline underline-offset-4`),
   hand-set logos (`tracking-[0.08em]`), 40 px icon buttons (`w-10 h-10`).

## Words: one word per action, in both apps

| Action | et | en | ru |
|---|---|---|---|
| Save a form | Salvesta | Save | Сохранить |
| While saving | Salvestan… | Saving… | Сохранение… |
| The toast after any save | Salvestatud | Saved | Сохранено |
| Leave without saving | Loobu | Cancel | Отмена |
| Close something read-only | Sulge | Close | Закрыть |
| Finish a step | Valmis | Done | Готово |
| The provider confirms a wish | Kinnita | Confirm | Подтвердить |
| The resident accepts a suggested time | Sobib | That works | Подходит |
| Suggest another time | Paku teist aega | Suggest another time | Предложить другое время |
| Edit | Muuda | Edit | Изменить |
| Add | Lisa <noun> | Add <noun> | Добавить <noun> |
| Remove from a list | Eemalda | Remove | Удалить |
| Delete for good | Kustuta | Delete | Удалить |
| Cancel a visit or an order | Tühista; its dialog „Tühista visiit“ | Cancel; its dialog „Cancel visit“ | Отменить; its dialog «Отменить визит» |
| Send | Saada | Send | Отправить |
| Copy a link | Kopeeri | Copy | Копировать |

1. A button is a verb and at most one noun. The title says what is saved: „Salvesta“, never
   „Salvesta tööaeg ja teenused“.
2. „Tühista“ only cancels a visit or an order. A dialog is left with „Loobu“ and its own action
   names the object („Tühista visiit“), so no dialog offers two buttons with the same word.
3. A busy button says its own verb in progress („Salvestan…“, „Kustutan…“, „Märgin…“), never „…“
   alone, and keeps its width.
4. An error says what failed and what to do next („Salvestamine ei õnnestunud. Proovi uuesti.“).
   Never `e.message`: a lost connection says „Ühendust ei ole. Kontrolli võrku ja proovi uuesti.“
   (`netFail`, in both apps).
5. `functions/test/ui-words.test.js` keeps these words the same in the desk and the resident app
   and in all three languages.

## Language

- A language is always named in itself: Eesti, English, Русский.
- Entry screens (Sisene, Kood, lunasta, the app shells) have one language control that shows the
  current language and opens the three. Inside the app the language is the Konto row
  „Keel · Eesti ›“, which opens the three as rows.
```

**Kuupäevad (sinu vastus otsustab).** Soovitan kujundust: tulevased ajad „Täna 10:00“, „Homme 10:00“ ja „R 11. detsember 14:00“, aasta ainult siis, kui see ei ole käesolev; ajalugu, dokumendid ja kuu kokkuvõte kujul „14. märts 2026“. Mõlemad tulevad `SUKODA_TIME` (`assets/js/main.js:134`) kahest abifunktsioonist, mitte lehe enda valikutest. Teine võimalus on jätta praegune reegel „12.03.2026“ kõikjale.

## Järjekord 500 koduhoidja plaaniga

Sinu 2.12 järjekorras (`docs/plaanid/2026-12-02-500-koduhoidjat.md:206–210`) on järgmine samm P2 kiired parandused, „Saada uus kood“ (otsus 12) ja paketi nimed inglise ja vene keeles (otsus 13). Lõik 1 ehitab ümber samad Konto plokid: Kustuta konto (`haldus.html:878–895`) ja Pakett (`:811–851`). Et samu ridu ei muudetaks kaks korda, võtab lõik 1 endasse lingi „Saada uus kood“. Link kutsub uuesti `askDeleteCode()`, ja server teeb minuti jooksul uue koodi asemel sama vastuse (`functions/haldus.js:3697`), nii et serverit muuta ei ole vaja. Paketi nimed tulevad serverist (`functions/haldus.js:2306` saadab ainult `blurb.et`) ja jäävad P2 juurde.

## Lõigud

1. **Reeglid, ühised klassid, kontroll ja töölaua Konto.** ✅ Ehitatud 3.12.2026. Reeglid ja lint tulevad enne ekraane, sest muidu saab vana klassi tagasi lisada. Konto on esimene, sest seal on uus ja vana välimus kõige teravamalt kõrvuti.
2. **Ülejäänud töölaud**, kolmes osas, iga osa on oma commit. Vajab lõigust 1 klasse ja `netFail` võtit.
   - **2a: Konto lõpuni.** ✅ Ehitatud 3.12.2026. Lõigu 1 ülevaatuse otsused töölaual ja serveris (1, 2, 3, 4, 5, 8, 9 ja 10) ning live-kontrolli kolm leidu. Plaan allpool.
   - **2b: Täna, Soovid, visiit ja vormid.** ✅ Ehitatud 3.12.2026. Plaan allpool. Siia tulevad kuupäevade abifunktsioonid ja nende ekraanide `e.message` kohad.
   - **2c: Kodud, kliendi kaart ja sisenemine.** Kliendi kutselink ja QR saavad kujunduse järgi Kodude alla oma ekraani „Kutselink“. Laiekraani päise keelevalik (`haldus.html:140–144`) kaob, kui Konto rida on kasutusel. Sisenemise kolm päringut saavad 429 korral `errMany`. Kliendi kaardi eemaloleku vead saavad inglise ja vene teksti: praegu tulevad need ainult eesti keeles, sest sama vastust näeb elanik, kelle eemaloleku vead muutuvad lõigus 3. Siia tulevad ka ülejäänud `e.message` kohad.
3. **Elaniku äpp** ✅ Ehitatud 3.12.2026: Kodu, Telli, Minu, dialoogid, sisenemine, logo ja 44 px ikoonnupud. Plaan allpool („Lõik 3: elaniku äpp“). Siia kuuluvad ka sõnade ühtlustamine („Paku uus aeg“ → „Paku teist aega“), sisenemise keelenupp ning lõigu 1 ülevaatuse otsuste 3, 4 ja 5 elaniku osa.
4. **Lunasta, äpi kestad ja lõpp** ✅ Ehitatud 3.12.2026 (`public/app.html`, `public/too.html`, `public/app-shell.css`, ka `kaart.html:35` ja `404.html:33, 47`, mis kasutavad `.p-btn`-i, ning `public/app.js:257`, mis paneb klassi `.p-btn-2` skriptis ja jääb seetõttu lindi loendurist välja). Plaan allpool („Lõik 4“). Kui loendurid on nullis, kustutan vanad definitsioonid kolmest kohast: `main.css`, `haldus.html` `<style>` plokk (`:27–37`) ja `public/app-shell.css:227–268`. Seejärel on loendurid kõvad nullid.

Iga lõik on oma commit. Iga lõik läbib `npm run check`, `/review` ja `/verify` ui-režiimis: 390 px ja laiekraan, et, en ja ru.

## Tehniline plaan (lõik 1)

**Reeglid.** `.cursor/rules/portal-html.mdc` saab ülaltoodud teksti, `.cursor/rules/sukoda.mdc:47–48` uued klassinimed ja töölaua kolm keelt. Samas commitis muutuvad oskuste read, mis nimetavad vanu klasse: `.claude/skills/review/lenses.md:97, 107`, `.claude/skills/design-review/SKILL.md:15, 50`, `.claude/skills/brainstorm/SKILL.md:85`. Rida `.claude/skills/kirjuta/SKILL.md:98` muutub kuupäevaotsuse järgi. Haru `claude/wizardly-mendel-e12847` (PR #2) neid faile ei puuduta.

**Klassid** (`assets/css/main.css`, uued plokid `.p-go` kõrval):
- `.p-go-2`: valge taust, `--color-line-strong` raam, 3rem, raadius 14px, 0.9375rem / 500. Sama `display`, `cursor` ja `:disabled` nagu `.p-go`.
- `.p-go.is-sm`, `.p-go-2.is-sm`: `min-height: 3rem`, `height: auto`, `white-space: normal`, raadius 14px, 0.9375rem, et vene tekst murduks nupu sees. Asendab `.h-wish-btn` mõõdud.
- `.p-link`: `inline-flex`, `min-height: 2.75rem`, 0.9375rem, must, `text-decoration: underline`, `text-underline-offset: 4px`, `:disabled` opacity 0.45. `.p-text-link`: ainult allajoon ja 4px vahe.
- `.h-account` (`main.css:361–371`) on juba 44 px kreemjas ring. See saab nimeks `.p-icon-btn` (`haldus.html:146, 155`), uut klassi ei tule.
- `.p-row-side`: `white-space: normal`, `text-align: right`, `flex-shrink: 0` ja `max-width: 65%`. Väärtus hoiab oma laiuse, nii et hind („45 €“, „от 45 €“) ei murdu pika kirjelduse kõrval. Kui väärtus on laiem kui 65 % reast, murdub see rea sees, ja pikk venekeelne tekst vajab just seda. Piir on 65 %, sest kujunduse enda väärtus „Tasuta · kuni 3 kodu“ võtab telefonis üle poole rea, ja nimele jääb ülejäänud osa. Üldist sõnamurdmist nimele ei tule, sest see murdis vene „Пригласить“ keset sõna; ainult kolleegi nimi saab `break-words`, et väga pikk nimi ei jookseks väärtuse alla. Ilma `flex-shrink: 0`-ta murdus Telli hind vene keeles kahele reale, „45“ ja „€“ eri ridadele (kontrollimisel leitud). Kõik praegused külgväärtused on tekst ja nool, lülitit ega välja seal ei ole (`haldus.html:603–640`, `minu.js:140–227`, `telli.js:179–234`).
- `.h-dock`, `.h-dock-btn` ja `.h-has-dock` kaovad. Töölaud kasutab `.p-dock`, `.p-dock-btn` ja `.p-has-dock` (`haldus.html:131, 174`).

**Lint** (`scripts/ui-lint.js`). Uued kontrollid loevad ainult klassi väärtusi (`class="…"`, `:class="…"` ja JS-i mallide `class="…"`), mitte kogu teksti, sest muidu loeb `oldControl` kaasa `haldus.html` `<style>` ploki (`:32–37`) ega jõua kunagi nulli. Failid on `minu.html`, `haldus.html`, `lunasta.html`, `assets/js/minu/*.js` (`readdirSync`, sest `CHECKS.files` on staatiline loend), `public/app.html`, `public/too.html`, `kaart.html` ja `404.html`.
- `oldControl`: `\b(p-btn-2|p-btn-sm|p-btn|p-cta|h-link-accent|h-link|h-wish-btn|p-sheet-btn|h-dock-btn|h-has-dock|h-dock|h-account)\b`;
- `oldField`: `\b(h-label|h-input|h-select)\b`;
- `handLink`: `underline underline-offset-4` väljaspool `.p-link` ja `.p-text-link`;
- `handLogo`: `tracking-\[0\.08em\]`;
- `smallIcon`: `<button` koos `w-10 h-10`.

Uus võti, mida baseline'is pole, kukutab buildi (`ui-lint.js:91–104`), ja iga langus kirjutab faili kohe üle (`:119`). Seepärast mõõdan tänased arvud enne `haldus.html` muutmist ja kirjutan need käsitsi uute võtmete alla. Olemasolevad võtmed ei muutu ja `--update` ei jookse. Ülevaatuse simulatsioon andis: `oldControl` haldus 96, minu.html 18, minu.js 22, telli.js 2, app.html 2, too.html 2; `oldField` haldus 118; `handLink` haldus 14, minu.html 6, minu.js 3, telli.js 2, lunasta 8; `handLogo` minu.html 4, haldus 1; `smallIcon` minu.html 7. Pärast lõiku 1 peab `haldus.html` arv `oldControl`, `oldField` ja `handLink` all langema.

**Sõnade test** (`functions/test/ui-words.test.js`) laadib sõnastikud nagu `minu-strings.test.js` (`:63–78` elanik, `:104–118` töölaud ja `haldus-ru.js`). Sama tegevus kannab eri võtit ja sama võti võib tähendada eri asja (`proposeTitle` on töölaual „Paku teist aega“, elanikul „Paku uus aeg“), seepärast võrdleb test paaride tabelit:

| Tegevus | Töölaud | Elanik |
|---|---|---|
| Salvesta | `save` | `save` |
| Salvestan… | `savingProfile` | `docSaving` |
| Salvestatud | `saved` | `saved` |
| Loobu | `cancel` | `docCancel` |
| Sulge | `close` | `docClose` |
| Kinnita | `confirmShort`, `confirmNotify` | `confirmWord` |
| Paku teist aega | `proposeTime`, `proposeTitle` | `proposalOther` |
| Muuda | `edit` | `edit` |
| Lisa | `add`, `addRow` | `addShort`, `telliOff` |
| Eemalda | `remove` | `docRemove` |
| Tühista | `cancelVisitShort` | – |
| Saada | `send` | `sendWord` |
| Kopeeri | `copyWord` | `copyWord` |

„Valmis“ (`doneClose`), „Märgin…“ ja „Kustutan…“ on ainult töölaual, „Sobib“ (`proposalFits`) ainult elanikul; neid võrdleb test reegli tabeliga. Testi nimi ütleb väite: „the same action carries the same word in both apps and all three languages“. Inglise „Offer another time“ (`proposeTime`, `proposeTitle`) sai lõigus 1 sõnaks „Suggest another time“ (otsus 1). Teine test käivitab töölaua enda `saveAvailability()` ja kontrollib nupu sõnu „Salvesta“ ja „Salvestan…“, teadet „Salvestatud“ ning katkenud ühenduse lauset. Kolmas test hoiab loendit võtmetest, mis nimetavad veel salvestatavat asja või ütlevad „Paku uus“: kliendi kaart (lõik 2) ja elaniku aja pakkumine (lõik 3). Loend tohib ainult lüheneda.

**Töölaua Konto** (`haldus.html`, Konto plokk umbes read 620–900, Teenused ja hinnad 573–616):
- Kuus lahtikäivat plokki (`accountOpen`: work, away, profile, plan, colleague, delete) saavad alamekraanideks. Olek jääb muutujasse `accountOpen`, nagu elaniku äpis `minePane` (`minu.html:2436`): `activeTab` jääb väärtusele `'account'`, Konto loendil on `x-show="!accountOpen"` ja igal alamekraanil `x-show="accountOpen === 'work'"` jne. Nii jääb dokk peidetuks (`:174`), arved ja teenitud summa laaditakse nagu praegu (`:2049`, `:2104`), laiekraanil jääb Konto sakk aktiivseks (`:165`) ja paketi piiri nupp „Vaata pakette“ (`:1089`) avab Paketi vaate ilma muudatuseta. Väljaspool Konto plokki muutub kaks asja. Iga Konto avamine (`:146`, `:155`, `:165`, „‹ Konto“ `:507` ja `:573`) paneb `accountOpen = ''`. `afterEntry` (`:2209`, `:2218`) paneb `accountOpen = 'plan'`, et pakett ja `billingError` (`:840`) oleksid nähtavad. Rida avab vaate käsuga `accountOpen = 'work'; window.scrollTo({ top: 0 })`. Fookus läheb alamekraani pealkirjale (`tabindex="-1"`) ja „‹ Konto“ viib fookuse tagasi reale, millelt alustati.
- Igal alamekraanil on `.p-back` „‹ Konto“ ja pealkiri `.p-sub-title` olemasoleva võtmega (`workTitle`, `awayTitle`, `myDetails`, `planLabel`, `colleagueTitle`, `deleteTitle`, `langLabel`). Väljad on `.p-field`, sildid `.eyebrow`, nagu kujunduses `LisaKlient`. Põhinupp on vormi lõpus (`.p-go is-wide mt-6`).

| Vaade | Põhinupp | Muu |
|---|---|---|
| Tööajad | „Salvesta“, `saveAvailability()` | tööpäevad on seitse `.p-day.p-day-sm` nuppu ühes reas nagu elaniku kalendris (`telli.js:144`), sest `.p-chip`-id murdusid telefonis kahele reale |
| Puhkus või eemalolek | „Märgi eemalolek“, `saveProviderAway()` (liigutab visiidid ja teatab klientidele, seega jääb oma tekst) | perioodi „Eemalda“ on `.p-link` |
| Minu andmed | „Salvesta“, `saveProfile()` | |
| Pakett | ühtegi `.p-go`-d ei ole: iga paketi „Vali“ on `.p-go-2 is-wide` (paketid on ühes veerus), praegune pakett ilma nuputa | poe rakenduses ostunuppe ei ole (`billing.plans` on tühi, `functions/haldus.js:2304–2306`) |
| Kutsu kolleeg | „Jaga linki“ (kujundus `KutsuKolleeg`) | juhtlause, must kingikaart (`colleagueGift`), lingirida nupuga „Kopeeri“, kolleegide read olekuga, QR-koodi ei ole |
| Kustuta konto | „Saada kinnituskood“, siis „Kustuta lõplikult“ | koodi sammus `.p-link` „Saada uus kood“, töötav nupp ütleb „Kustutan…“ |
| Keel | ühtegi nuppu ei ole | kolm rida keelte enda nimedega, valitud real `aria-pressed`, valik kutsub sama `setLang()` |

- Konto loend jääb kujunduse `TegijaKonto` järjekorda. Read, mida kujunduses pole („Puhkus või eemalolek“, „Minu andmed“, „Kustuta konto“), lähevad teise kaardi lõppu nagu elaniku Minu reas „Olen eemal“, „Kustuta konto“ viimasena enne „Logi välja“. „Teenitud“ kaart (`:681–684`, tehtud visiitide summa) saab reaks „Teenitud · 120 €“, nagu „Novembri kokkuvõte“.
- Kliendi kutselink ja QR-kood (`:660–679`) jäävad lõigus 1 Kontosse ja vahetavad ainult klassid: `.p-go` „Jaga kutselinki“, `.p-go-2` „Näita QR-koodi“, kood `.p-row-meta` kirjaga.
- Teenused ja hinnad: `.p-sheet-btn` → `.p-go-2 is-wide`, vahelejätmise link (`:615`) → `.p-link`. „Hinnas sees“ linnuke jääb nime alla (sinu otsus 1, 2.12) ja saab reegli 4 järgi rea kirja suuruse 16 px.
- Võrgu viga: üks abifunktsioon (`caughtText`) muudab `TypeError`-i tekstiks `t('netFail')` kuues lõigu 1 kohas (`:2218, 2694, 3156, 3165, 3354, 3363`). `netFail` oli mõlemas äpis juba olemas („Ühendust ei ole. Kontrolli võrku ja proovi uuesti.“), seega jääb see tekst ja reegel 4 viitab nüüd sellele (ehitamisel leitud).
- Uued nähtavad tekstid: „Kopeeri“ (`copyWord`, sama nimi nagu elanikul), kolleegi lingi kopeerimise teade (`colleagueCopied`), „Kustutan…“ (`deleting`) ja „Saada uus kood“ (`resendCode`). Praegune teade `copied` (`:1618`) ütleb „Saada link kliendile“ ka kolleegi lingi puhul, seepärast tuleb kolleegile oma teade. Kasutuseta jäävad võtmed `saveAvail`, `availSaved` ja `colleagueShareShort` kustutan nii `haldus.html`-ist kui ka `haldus-ru.js`-ist. `hideQr` jääb, sest QR-koodi nupp jääb lõigus 1 Kontosse.
- Ehitamisel lisandus reeglite järgi: „Märgi eemalolek“ ütleb töötades „Märgin…“ (reegel 3, olemasolev võti `saving`), Minu andmete salvestus näitab teadet „Salvestatud“ nagu teised vaated (sõnade tabel) ja koodi uuesti saatmise ajal ütleb link „Saadan…“, mitte kustutamisnupp „Kustutan…“ (`del.busy` nimetab käimasoleva sammu). Fookus ootab järgmist kaadrit, sest `x-show` näitab vaadet alles siis.
- Ülevaatusel lisandus: lüliti „Võtan uusi kliente“ pöördub tagasi, kui salvestus ebaõnnestub, ja teade ütleb põhjuse. „Saada uus kood“ on pärast saatmist minut lukus, sest server saadab uue koodi alles minuti pärast, ja vana sisestatud kood kustub. Puhkuse „Eemalda“ on eemaldamise ajal lukus ja vana salvestamise rida kaob. Tööpäevade nupud ütlevad ekraanilugejale päeva täisnime, sest „T“ on nii teisipäev kui ka neljapäev. Serveri ingliskeelsete vaikelausete („Server error“, „Too many requests…“) asemel näeb tegija lauset oma keeles. Kolleegi pikk nimi murdub teisele reale. Lüliti puutepind on nähtamatu servaga 44 px.

**Andmed ja server.** Firestore'i välju, käsitlejaid, kirju ega tõukeid see lõik ei muuda. Server muutub ainult uue testi võrra.

**Failid, mida lõik 1 tohib puutuda:** `.cursor/rules/portal-html.mdc`, `.cursor/rules/sukoda.mdc`, kolm oskuse faili ülal, `assets/css/main.css`, `scripts/ui-lint.js`, `scripts/ui-lint.baseline.json`, `functions/test/ui-words.test.js`, `haldus.html` (Konto, Teenused ja hinnad, `:131, 146, 155, 165, 174, 507, 573, 1089, 2209, 2218`, `<style>` plokk), `assets/js/haldus-ru.js` (uued ja kustutatud võtmed), see plaan.

**Kuidas kontrollin:**
- `npm run check`: kõik testid ja lint on rohelised, `haldus.html` arv langeb `oldControl`, `oldField` ja `handLink` all.
- `/verify` ui: töölaua Konto 390 px ja 1280 px laiusel et, en ja ru keeles. Iga rida avab alamekraani, „‹ Konto“ viib tagasi, „Salvesta“ salvestab sama päringuga nagu enne (võrgupäringu keha on sama), vene rida ei suru nime kokku. `.p-row-side` on ühine, seega vaatan vene keeles 390 px laiusel üle ka elaniku Telli ja Minu read.
- 390 px: üheski Konto alamekraanis pole dokki, laiekraanil jääb Konto sakk aktiivseks.
- Lisa klient paketi piiril (402) → „Vaata pakette“ avab Paketi vaate ja arved.
- `?tab=account&billing=success` avab Konto loendi ja teate.
- Poe päisega (`X-Sukoda-App: ios`) pole Paketi vaates ostunuppe.
- Võrk maas: Tööaja, Minu andmete ja Paketi salvestus näitab `netFail` teksti.
- Fookus: avamisel on fookus pealkirjal, tagasi tulles real. Escape ei ole siin nõue, sest alamekraan ei ole dialoog.
- Võtan uusi kliente: lüliti salvestab kohe. Võrk maas: lüliti pöördub tagasi ja teade ütleb `netFail` teksti.
- Puhkus: periood lisandub ja kaob nupuga „Eemalda“, eemaldamise ajal on nupp lukus. Vaadet uuesti avades vana salvestamise rida ei ole. Võrk maas: lisamine näitab `netFail` teksti.
- Kustuta konto emulaatoris visatava kontoga: kood tuleb kirjaga, „Saada uus kood“ on minut lukus, vale kood annab vea ja õige kood kustutab konto.
- Kutsu kolleeg: „Kopeeri“ annab teate, lingi rida valib puudutusega kogu lingi ja pikk nimi murdub.
- Keel: kolm rida keelte enda nimedega, valik vahetab kogu töölaua keele kohe.
- `/verify` data: üks salvestus emulaatoris enne ja pärast. Dokument `providers/{id}.availability` muutub samamoodi nagu vana vormiga.

## Lõik 2a: Konto lõpuni

### TL;DR
🎯 Töölaua Konto käitub igas vaates ühtemoodi ja räägib koduhoidja keeles, ka paketi ja makse juures.
Selle pärast ei pea koduhoidja enam arvama, kas maksenupp töötab, ega kartma, et lüliti salvestab muudatused, millest ta loobus.
Mis puudub või on katki: lõigu 1 ülevaatuse kaheksa otsust on töölaual tegemata. Live-kontroll leidis veel kolm viga: „‹ Konto“ ei vii fookust reale tagasi, kui koduhoidja tuleb vaatest „Teenused ja hinnad“ või kuu kokkuvõttest, vene keeles on „3 / 3 домов“ ning paketi nimi on inglise ja vene vaates eesti keeles („Tasuta“). Plaani ülevaatus leidis lisaks, et lüliti võib pooleli jäänud salvestuse tagasi pöörata ja et Konto serveri veateated on ainult eesti keeles.
Mida teen: ainult vajutatud paketinupp ütleb, mida ta teeb, ja kõik paketinupud on lukus, kuni makseleht avaneb. Konto paketi real on näha, kui makse ei õnnestunud. Inglise keeles pakutakse aega sõnaga „Suggest“. Veateated, visiidi tühistamise aken ja „Eemaldan…“ on reegli järgi. Tööaja või teenuste vaatest lahkudes jäävad salvestamata muudatused kõrvale. Kui salvestus on lahkudes veel pooleli, jääb kehtima selle tulemus. Paketi nimed ja kirjeldused tulevad serverist kolmes keeles.
Visuaalne mõju: välimus jääb samaks. Muutuvad nuppude töötavad sõnad, Konto paketi rida makse ebaõnnestumisel, mõni ingliskeelne lause ning paketi nimed inglise ja vene keeles.
Mida testida: (1) Konto → Pakett → tasuline pakett: „Avan…“ on ainult sellel nupul ja ükski paketinupp ei ole vajutatav, kuni makseleht avaneb; makselehelt tagasi tulles saab nuppe jälle vajutada, ka iPhone'i kodukuva äpis. (2) Muuda tööaega, vajuta „‹ Konto“ ja lülita „Võtan uusi kliente“: real on salvestatud tööaeg ja salvestub ainult lüliti. (3) Vene keeles on Konto paketi real „Бесплатно · 3 / 3 дома“.
🚨 Sinu otsus: tekstid kolmes keeles (tabel „Tekstid“), makseveaga paketirea kuju, kas „Teenused ja hinnad“ jätab salvestamata muudatused kõrvale nagu Tööaeg ja kas Konto serveri veateated saavad kohe inglise ja vene teksti.

### Tehniline plaan (lõik 2a)

Failid: `haldus.html`, `assets/js/haldus-ru.js`, `functions/lib/haldus-core.js`, `functions/haldus.js`, `functions/push.js`, uus `functions/test/haldus-konto.test.js` (töölaua meetodid), `functions/test/ui-words.test.js` (sõnad), `functions/test/haldus-core.test.js`, `.cursor/rules/portal-html.mdc` (reegel 3) ja see plaan. Server ja leht ei sõltu teineteisest: vanad väljad jäävad alles, nii et pole vahet, kumb enne välja läheb.

1. **Paketinupud (otsus 1).** `billingBusy` on `''`, paketi id või `'resume'`. `planButton(p)` annab töötava sõna ainult siis, kui `billingBusy === p.id`: makselehe avamisel „Avan…“ (`opening`, sama võti mis sisenemise nupul), tellimuse vahetamisel ja tasuta paketile minekul „Vahetan…“ (`switching`). Jätkamise nupp ütleb „Jätkan…“ (`resuming`). Kõik paketinupud on `:disabled="!!billingBusy"` ja `resumePlan` saab sama kaitse kui `choosePlan`. Kui `location.href` on makselehele seatud, jäävad nupud lukku. Lukk avaneb kahel moel. Kui brauser taastab makselehelt tagasi tulles lehe, tuleb `pageshow` ja see avab luku (`<body @pageshow.window="billingBusy = ''">`). iPhone'i kodukuva äpp (`public/manifest-desk.webmanifest`, `display: standalone`) avab makselehe töölaua peal eraldi aknas ja töölaud jääb alles, nii et `pageshow` ei tule: siis avab luku 15 sekundi pärast taimer, kui sama nupp on veel lukus. Test: töötav sõna on ainult vajutatud kaardil; makselehe URL jätab luku alles ja 15 sekundi pärast on see lahti; viga avab luku kohe.
2. **Konto paketi rida (otsus 2).** Uus `planRowText()`: kui makse ei õnnestunud (`past_due`), on real ainult „Makse ei õnnestunud, proovime uuesti“ (`capFirst(t('pastDue'))`). Muul ajal on real nimi ja kodude arv. Värv jääb halliks nagu iga rea väärtusel (`.p-row-side`). Test: mõlemad olekud.
3. **Paketi nimed ja kirjeldused (leid 3; 500 koduhoidja plaani otsus 13).** `PROVIDER_PLANS` saab `names: { et, en, ru }` nagu avalehel (`index.html:514–519`). Eestikeelne `name` jääb kirjade, Stripe'i toote nime ja `planCapMessage` jaoks. Uus `core.planCards()` annab kaardid, kus on `names` ja `blurbs` kolmes keeles ning vanad väljad `name` ja `blurb` eesti keeles. Nii töötab ka enne hostingut laaditud leht. `billingView` saadab `planNames` ja `plans: inStore ? [] : core.planCards()`. Töölaud valib keele uue abifunktsiooniga `inLang(texts, fallback)`. Seda kasutavad Konto rida, Paketi vaade, kaardi nimi ja kirjeldus ning vahetamise küsimus ja teade. Vene `planSwitchAsk` saab kuju «Перейти на тариф «{name}», …», sest «на Студия» oleks vales käändes. Test (`haldus-core.test.js`): nimed on kolmes keeles samad mis avalehel; kaardil on kolm keelt ja vanad väljad eesti keeles.
4. **Vene arvsõna (leid 2).** `planHomes()` kasutab `countWord(n, 'home')`, mis valib sõna viimase arvu järgi: „3 / 3 дома“, „3 / 20 домов“, Stuudios „21 дом“. Võti `homesWord` kaob COPY-st ja failist `haldus-ru.js`. Test: et, en ja ru piiriga ja ilma.
5. **„Suggest“ (otsus 3).** Tekstid on tabelis allpool: kuus töölaua võtit ja neli serveri lauset (`functions/haldus.js:343` elaniku kiri pärast puudusest teatamist, `:4668` sõnum kliendile, `:6168` `PROPOSAL_GONE`, `functions/push.js:95`). Uus test „in English a time is suggested, never offered“ loeb töölaua ja elaniku ingliskeelseid tekste ning serveri stringe. „Offer“ on lubatud ainult teenuste kohta (`servicesEmpty`, elaniku `offersBy`). Elaniku kaks pealkirja (`proposalEyebrow`, `proposalEyebrowAny`) on lõigu 3 nimekirjas, mis võib ainult lüheneda.
6. **Veateated (otsused 4 ja 9).** `saveFailed` saab reegli inglise ja vene lause. Uus `errMany` võtab sõnad lunastamise lehelt. Uus `failText(res, d, fallback)` annab 429 korral `errText(d, t('errMany'))`, muidu `errText(d, fallback)`: serveri piirang vastab inglise keeles ja `errText` jätab selle välja, aga serveri enda kolmekeelne lause jääb. `failText`-i kasutavad `okJson` ja kolm Konto päringut, mis `okJson`-it ei kasuta: kustutamise kood (piirang on viis korda viie minuti jooksul), konto kustutamine ja eemaloleku märkimine. Neis kolmes vahetub ainult `errText` → `failText`. Sõnade testi tulevad read `saveFailed` (töölaud ja elanik), `netFail` ja `errMany` (töölaud). Test: `okJson` ja `askDeleteCode` annavad 429 korral `errMany`.
7. **Visiidi tühistamise aken (otsus 5, reegel 2).** `openMsgModal` saab parameetrid `dismiss` (vaikimisi `cancel`) ja `busy` (vaikimisi `sending`), aken näitab neid. `cancelVisit` annab `keepVisit` ja `cancellingVisit`. Teised aknad (vastus, sõnum, keeldumine) jäävad „Loobu“ ja „Saadan…“ juurde. Akna viga tuleb `caughtText`-ist, mitte `e.message`-ist. `cancelVisitTitle` saab inglise keeles reegli tabeli kuju „Cancel visit“ ja tuleb sõnade testi. Test: `cancelVisit` annab aknale need sõnad (`openMsgModal` asemel on test-asendus); `openMsgModal` võetakse lehelt abifunktsiooniga, mis lubab lahtivõetud parameetrit, ja ühenduse katkemisel on akna viga `netFail`.
8. **Lüliti ja vormid (otsus 8).** Reegel: väljaspool Tööaega ja „Teenused ja hinnad“ on `availForm` alati viimane salvestatud seis, vaate sees on see koduhoidja mustand. Server asendab salvestamisel kogu `availability` (`haldus-core.js:1599–1601`), nii et parandus on kliendis.
   - `loadData` vormi täitmine liigub meetodisse `availFormFrom(av)`. Ilma salvestatud seisuta annab see samad vaikeväärtused nagu praegu.
   - Uus getter `availFormOpen` ütleb, kas Tööaeg või „Teenused ja hinnad“ on lahti. `init` jälgib seda `$watch`-iga ja kutsub `resetAvailDraft()`: kui vaade on kinni ja salvestus ei käi, täitub `availForm` salvestatud seisust. Nii on iga lahkumise tee sama: „‹ Konto“, dokk, päise nupp ja hinnasammu „Jäta vahele“.
   - `saveAvailability` jätab meelde, kas see algas vaates. Kui vaade suleti salvestuse ajal, täidab see lõpus vormi uue salvestatud seisuga. Kui salvestus ebaõnnestus, näitab see vea teatena, sest vaate vearida on peidus.
   - Lüliti ja liitumise vaikne salvestus algavad väljaspool vaadet ja töötavad nagu praegu.
   - Alpine 3.15 kutsub jälgijat ainult siis, kui tõeväärtus muutub. `init` jookseb kaks korda (vt „Ei ole selles osas“), aga `resetAvailDraft` annab mõlemal korral sama tulemuse.
   Test: `resetAvailDraft` kolmes olekus (kinni ja vaba → salvestatud seis; lahti → mustand jääb; salvestus käib → mustand jääb); salvestus, mille ajal vaade suleti, lõpeb vastuse seisuga ja lüliti saadab uue tööaja; ebaõnnestunud salvestus pärast sulgemist annab teate ja salvestatud seisu; `availFormFrom` salvestatud seisust ja tühjast.
9. **„Eemaldan…“ (otsus 10).** `providerAway.removing` on eemaldatava perioodi id ja „Eemaldan…“ on ainult selle rea nupul. Lisamine ja eemaldamine kirjutavad serveris sama nimekirja ilma tehinguta, nii et kumbki ootab teist: „Eemalda“ ja „Märgi eemalolek“ on lukus, kui `providerAway.busy || providerAway.removing`. Test: päringu ajal on `removing` selle perioodi id, pärast tühi; mõlemad nupud kontrollivad mõlemat olekut.
10. **Fookus (leid 1).** Uued `openView(tab)` ja `backToAccount(tab)` teevad vaadetega sama, mida `openAccount` ja `closeAccount` paneelidega: rida viib fookuse vaate pealkirjale ja „‹ Konto“ viib fookuse reale tagasi. Kuu rida jätab alles `monthIndex = -1`, nii et rida avab alati jooksva kuu. Read saavad id-d `acc-row-month` ja `acc-row-services`, pealkirjad `acc-month-title` ja `acc-services-title` koos `tabindex="-1"`. Test: mõlemad tagasilingid kutsuvad `backToAccount`, kuu rida nullib `monthIndex` ja id-d on olemas.
11. **Reegel.** `portal-html.mdc` reegli 3 loetellu tulevad „Avan…“, „Vahetan…“, „Jätkan…“ ja „Tühistan…“. Testi `WORDS` saab kõik uued töötavad sõnad kolmes keeles, nagu „Märgin…“ ja „Kustutan…“.
12. **Konto serveri veateated kolmes keeles (lõigu 2a otsus 4).** `sanitizeAwayPeriod` annab vea kujul `{ et, en, ru }`. `applyProviderAway` saadab selle töölauale edasi, `addAwayPeriod` saadab ainult `.et`, nii et elaniku vaade jääb lõiguni 3 samaks. Profiili kaks viga saavad kuju `{ et, en, ru }`. Töölaud loeb neid juba (`errText`). Tekstid on teises tabelis. Test (`haldus-core.test.js`): iga eemaloleku viga on kolmes keeles.

**Tekstid** (🚨 sinu otsus; kursiivis olemasolev):

| Kus | et | en | ru |
|---|---|---|---|
| Makselehe avamine | *Avan…* | *Opening…* | *Открытие…* |
| Paketi vahetamine | Vahetan… | Switching… | Смена тарифа… |
| Tasuta paketile minek (lõpeb perioodi lõpus) | Vahetan… | Switching… | Смена тарифа… |
| Paketi jätkamine | Jätkan… | Resuming… | Возобновление… |
| Eemaldamine | Eemaldan… | Removing… | Удаление… |
| Visiidi tühistamine | Tühistan… | Cancelling… | Отмена визита… |
| Tühistamise akna loobumine (reegel 2) | *Loobu* | Keep the visit | Оставить визит |
| Tühistamise akna pealkiri ja nupp (reegli tabel) | *Tühista visiit* | Cancel visit | *Отменить визит* |
| 429 (reegli tabel) | Liiga palju katseid. Proovi mõne minuti pärast uuesti. | Too many attempts. Try again in a few minutes. | Слишком много попыток. Попробуйте через несколько минут. |
| Konto paketi rida, `past_due` | *Makse ei õnnestunud, proovime uuesti* | *Payment failed, we will try again* | *Оплата не прошла, повторим попытку* |
| Paketi nimed (otsus 13) | *Tasuta, Standard, Stuudio* | Free, Standard, Studio | Бесплатно, Стандарт, Студия |
| Paketi vahetamise küsimus | *ei muutu* | *ei muutu* | Перейти на тариф «{name}», {price} €/мес.? Разница за текущий период пересчитается пропорционально. |
| `proposeSend`, `proposeAnyway`, `proposedLine` (reegel 6) | *ei muutu* | Suggest: {when} · Suggest anyway · Suggested: {when} | *ei muutu* |
| `proposedToast` | *ei muutu* | The suggestion is sent. The client was notified. | *ei muutu* |
| `proposeEdit` | *ei muutu* | Change the suggestion | *ei muutu* |
| `cancelVisitPh` | *ei muutu* | I am ill. I will suggest a new time tomorrow. | *ei muutu* |
| Kiri pärast puudusest teatamist | *ei muutu* | … usually suggests an inspection time within 2 working days. · We usually suggest an inspection time within 2 working days. | *ei muutu* |
| Sõnum kliendile uue aja kohta | *ei muutu* | I suggest a new time: {when} | *ei muutu* |
| Aeg ei kehti enam (`PROPOSAL_GONE`) | *ei muutu* | This suggested time is no longer open. Write on the request which time suits you. | *ei muutu* |
| Tõuge koduhoidjale puudusest | *ei muutu* | {name} described a defect. Suggest an inspection time on the desk or reply in writing. | *ei muutu* |

**Konto serveri veateated** (punkt 12; eesti tekst ei muutu):

| et | en | ru |
|---|---|---|
| Vali algus- ja lõppkuupäev | Choose the start and end date | Выберите дату начала и окончания |
| Lõppkuupäev ei saa olla enne algust | The end date cannot be before the start | Дата окончания не может быть раньше начала |
| See aeg on juba möödas | This time has already passed | Это время уже прошло |
| Eemalolek võib kesta kuni 180 päeva | An away period can last up to 180 days | Отсутствие может длиться до 180 дней |
| Korraga võib kirjas olla kuni 6 eemalolekut | You can have up to 6 away periods at a time | Одновременно можно указать до 6 периодов отсутствия |
| See aeg kattub teise eemalolekuga | This time overlaps another away period | Это время пересекается с другим периодом отсутствия |
| Nimi on kohustuslik | Name is required | Укажите имя |
| Teavituste e-posti aadress ei ole õige | The notification e-mail address is not valid | Адрес почты для уведомлений указан неверно |

**Deploy** (`/shipit` ajal, sinu jah-sõnaga): `functions:haldusApi` (paketi nimed, sõnum kliendile, punkt 12) ja `functions:portalExtrasApi` (`PROPOSAL_GONE` ja kiri pärast puudusest teatamist), siis hosting. Faili `push.js` tekst läheb mõlemaga kaasa, aga praegu ükski kutsuja seda ei saada: `push.message` saab pealkirja ja sisu kaasa. `processStripeWebhookEvent` kasutab sama kirja ainult tasulise soovi korral, puudusest teatamine sinna ei jõua.

**`/verify`:** ui 390 px ja laiekraanil, et/en/ru, demokontoga emulaatoris: paketinupud (töötav sõna, lukk, `pageshow` ja taimer), Konto paketi rida `past_due` andmetega, aeglase võrguga „Salvesta“ → kohe „‹ Konto“ → lüliti (päringus on uus tööaeg), lüliti pärast loobutud muudatust, tühistamise aken, „Eemaldan…“ koos lisamise lukuga, 429 kustutamise koodil ja fookus. data: `GET /api/haldus/me` vastuses on `planNames` ja `plans[].names` kolmes keeles ning vanad väljad. iPhone'i kodukuva äpi makseakent ei saa ma siin proovida: see on sinu telefoni test.

**Ei ole selles osas:** sisenemise 429 (osa 2c), dialoogide `text-red-500` (osa 2b), elaniku „offer“ (lõik 3). Eemaloleku lisamine ja eemaldamine vajavad serveris tehingut (praegu kaitseb ainult töölaua lukk); see on eraldi parandus. `init` jookseb kaks korda, sest Alpine kutsub selle ise ja `<body x-init="init()">` kutsub uuesti: laadimisel tuleb kaks `/api/haldus/me` päringut ja jälgijad registreeritakse kaks korda. See on eraldi parandus, sest muudab kogu töölaua käivitumist.

### Lõigu 2a ülevaatus

`/review` leidis neli viga. Kõik on parandatud ja igaühel on test:
- Kui lüliti „Võtan uusi kliente“ salvestus veel käis ja koduhoidja muutis samal ajal tööaega ning lahkus vaatest, jäi loobutud muudatus vormi alles ja järgmine lülitus salvestas selle. Nüüd jääb pärast salvestust vormi salvestatud seis.
- Vaatest lahkudes jäi alles veateade muudatuse kohta, millest koduhoidja loobus. Nüüd kaob viga koos mustandiga.
- Visiidi tühistamise akna sai sulgeda, kui tühistamine veel käis. Nüüd on „Loobu“, sulgemise nupp, Escape ja klõps akna kõrvale lukus, kuni server vastab.
- Konto vaate pealkiri sai fookusega rõnga, kuigi see ei ole nupp. Nüüd on pealkiri ilma rõngata.

Teine `/review` enne väljasaatmist (3.12.2026) leidis veel neli viga. Kõik on parandatud ja igaühel on test:
- Vene keeles ei mahtunud visiidi tühistamise akna kaks nuppu telefonis ühele reale ja «Отменить визит» jooksis üle ääre. Nüüd läheb teine nupp järgmisele reale, kui nupud kõrvuti ei mahu. Akna päris kuju tuleb osas 2b.
- Andmete uuesti laadimine („Uuenda“ või käivitumise teine päring) kirjutas lahtise Tööaja või „Teenused ja hinnad“ mustandi üle ja võis liitumisel kustutada äsja sisestatud oma teenuse. Nüüd jätab uuesti laadimine lahtise mustandi ja käimasoleva salvestuse rahule.
- Paketinupu 15 sekundi taimer võis avada sama paketi järgmise vajutuse luku. Nüüd tühistab uus vajutus eelmise taimeri.
- Visiidi tühistamise, vastuse, sõnumi ja keeldumise aken jäi lukku ka selleks ajaks, kui töölaud pärast serveri vastust andmeid uuesti laadis. Nüüd avaneb aken kohe, kui server on vastanud.

Tegemata jäi: kui päring ise jääb rippuma, on aken lukus, kuni brauser päringu katkestab (töölaua päringutel ei ole ajapiiri). Käivitumise topeltpäring võib endiselt ühes kitsas järjekorras oma teenuse kaotada; selle lõpetab ainult `init` topeltkutse eemaldamine (vt „Ei ole selles osas“).

**Marko otsus 3.12.2026: küsimused 1, 5 ja 6 ning päringute ajapiir parandatakse soovitatud kujul.**
- Üks tasuline pakett koduhoidja kohta: enne makselehe avamist küsib server Stripe'ist, kas tellimus on juba olemas, ja võtab selle üle. Sama paketi lahtist makselehte kasutatakse uuesti, teise paketi oma suletakse.
- Tasulise paketi vahetab server ainult kinnitatud päringuga (`confirm: true`). Vananenud seisuga töölaud saab vastuse `CONFIRM_SWITCH` ja küsib siis hinnaküsimuse.
- Teise tellimuse lõppemine ei vii koduhoidjat enam tasuta paketile.
- Paketi veateated on kolmes keeles. Töölaua päring katkeb 20 sekundi pärast ja ütleb „Ühendust ei ole…“.

**Lahtised küsimused Markole** (raha ja tekstid, küsimused 2–4 on koodis muutmata):
1. Kas server keeldub uuest makselehest, kui eelmine on veel lahti või makse on tehtud? Praegu saab koduhoidja pärast maksmist teise makselehe avada, kui Stripe'i kinnitus pole veel kohale jõudnud, sest Paketi vaade uueneb alles lehe laadimisel.
2. Kas makseveaga Paketi rida viib kaardi uuendamiseni (Stripe'i kliendiportaal) või piisab lausest „proovime uuesti“?
3. Kas makseleht avaneb koduhoidja keeles? Praegu on see alati eesti keeles.
4. Kas kodude piiri teade nimetab inglise ja vene keeles paketti nagu eesti keeles?
5. Kas server küsib tasulise paketi vahetamisel kinnitust ise? Praegu küsib ainult töölaud, ja vananenud seisuga töölaud (teine vaheleht) vahetab paketi küsimata.
6. Kas paketi jätkamise veateade „Sul ei ole praegu tasulist paketti“ saab inglise ja vene teksti?

## Lõik 2b: Täna, Soovid, visiit ja vormid

### TL;DR
🎯 Koduhoidja päev, soovid ja visiidi vormid on sama välimusega nagu Konto ning iga kuupäev on kirjutatud ühtemoodi.
Selle pärast ei pea koduhoidja enam ära arvama, kas „11. dets“, „reede, 11. detsember“ ja „R, 11. detsember 14:00“ on sama päev, ega lugema veateadet brauseri inglise keeles.
Mis puudub või on katki: Täna, Soovid, Kalender ja kolm akent kasutavad vanu nuppe, linke ja välju; kuupäevi teeb kaheksa eri abifunktsiooni; visiidi salvestamisel võib ekraanile jõuda brauseri veatekst ja liiga paljude katsete korral jääb õige lause ütlemata.
Mida teen: kaks kuupäeva abifunktsiooni lähevad `SUKODA_TIME`-i ja töölaud kasutab neid; Täna, Visiit, Tehtud, Kalender, Soovid ja „Paku aega“ saavad reegli klassid; visiidi vorm ja soovi kinnitamine muutuvad akna asemel alamekraaniks; vead lähevad läbi `failText` ja `caughtText`.
Visuaalne mõju: nupud ja lingid on nagu Kontol, väljad on kastis, visiidi lisamine ja soovi kinnitamine avanevad telefonis terve ekraanina.
Mida testida: lisa Tänasest visiit; kinnita Soovides üks soov; ava Kalender vene keeles 390 px laiuselt.
🚨 Sinu otsus: vormide kuju, skoop ja tekstid (allpool „Küsimused“).

### Skoop
Sees: päise „Uuenda“, teavituste pakkumise plokk (`#push-offer`), Täna, Visiit, Tehtud, Kalender koos visiidikaardiga (`visitCard`, mida näitab ka kliendi kaart), Soovid, „Paku aega“, visiidi vorm (`visitModal`), soovi kinnitamine (`confirmModal`) ja sõnumi aken (`msgModal`).
Väljas: „Lisa klient“ (`customerModal`) läheb osasse 2c, sest see avaneb Kodudest ja selle kujundus on `LisaKlient.html`; kliendi kaart on 2c.

### Kuupäevad
Uus fail `assets/js/kuupaev.mjs` (puhas, ilma DOM-ita; `.mjs`, et CommonJS-test saaks selle `import()`-iga laadida), mille `assets/js/main.js` paneb `SUKODA_TIME` külge:
- `formatUpcoming(dateLike, lang, { time, now })`: samal Tallinna päeval „Täna 10:00“, järgmisel „Homme 10:00“, muidu „R 11. detsember 14:00“; aasta lisandub ainult siis, kui see ei ole käesolev. Ainult kuupäeva (`YYYY-MM-DD`) korral jääb kell ära, kui `time` seda ei anna. Sõnad „Täna“ ja „Homme“ tulevad `Intl.RelativeTimeFormat`-ist, osad `formatToParts`-ist, nii et koma ei teki.
- `formatRecord(dateLike, lang)`: „14. märts 2026“.

Töölaual on kaks õhukest meetodit: `whenLine(v, time)` annab tulevase aja kuju, möödunud aja kohta ajaloo kuju (kellaga, kui see on olemas); `recordDate(v)` annab ajaloo kuju. Neid kasutavad: märkimata visiidid, visiidi silt (`visitEyebrow`), Tehtud „Järgmine kord“, soovi kuupäev ja soovitud aeg, pakutud aeg, vastatud soovide aeg ja sõnumite ajatempel, „Paku aega“ nupp ja soovirida, visiidi vormi „praegu“ rida, visiidi tühistamise akna alapealkiri, visiidikaart, kokkuleppe rida (`termsLine`). `fmtOffer`, `fmtStamp` ja `fmtDateFull` kaovad; `fmtDateShort` jääb kõigele, mis ei ole 2b ekraan.
Päeva pealkiri („reede, 11. detsember“ Tänases `todayHeading`-us ja Kalendri valitud päeval `fmtDateLong`-is) ning soovilaused „Klient soovib …“ ja „{nimi} soovis: …“ (`PakuAega.html:38`) jäävad pikale kujule: kujunduses `Toolaud.html` on see kolmas kuju ja reegel seda ei keela.

### Ekraanid
| Koht | Praegu | Pärast |
|---|---|---|
| Päise „Uuenda“, Täna „Lisa visiit“, „Kalender“, Visiidi „Töö foto“, „Korruseplaan“, „Ei saanud sisse“, Tehtud „Tagasi päeva juurde“, Soovide „Vasta“, „Keeldu“, „Muuda pakkumist“ | `.h-link` või käsitsi allajoonitud link | `.p-link` |
| Märkimata visiidid | nimi ja kaks linki ühel real, nimi lõigatakse | nimi omal real, „Tehtud“ ja „Jäi ära“ selle all `.p-link`-idena |
| „Helista“, „Juhata kohale“, „Jaga kutset“, tühja päeva „Ava kalender“, vastatud soovi „Kirjuta kliendile“ | `.p-sheet-btn`, `.p-btn-2` | `.p-go-2` (`.is-sm` paaris, `.is-wide` üksi) |
| Soovi „Kinnita“ ja „Paku teist aega“ | `.h-wish-btn` | `.p-go.is-sm` ja `.p-go-2.is-sm`; klass `.h-wish-btn` kustub `main.css`-ist |
| Tehtud | nupud lehe sees | kujunduse alumine riba `.p-order-bar.is-stack` (väljadeta ekraan, otsus 6) |
| Kalender | kuu nooled käsitsi, „Lisa visiit“ `.p-btn-2`, püha punane tekst, kaardi lingid `.h-link` | `.p-stepper-btn`, `.p-go-2.is-sm`, `text-err`, `.p-link` |
| Teavituste pakkumine | `.p-btn`, `.p-btn-2` | `.p-go.is-sm`, `.p-go-2.is-sm` |
| Visiidi vorm, soovi kinnitamine | aken kaheksa ja viie väljaga | alamekraan: telefonis terve ekraan, üleval `.p-back` selle koha nimega, kust tuldi („‹ Täna“, „‹ Kalender“, „‹ Soovid“, kliendi kaardilt kliendi nimi), `.p-sub-title`, sildid `.eyebrow`, väljad `.p-field`, lõpus üks `.p-go.is-wide`; „Loobu“ nuppu ei ole, sest tagasi viib `.p-back`. Laial ekraanil sama sisu keskel paneelis. Olek (`visitModal`, `confirmModal`) ja päringud jäävad samaks. |
| Sõnumi aken | `.h-input`, `.p-btn`, punane tekst | `.p-area`, `.p-go` ja `.p-go-2`, sulgemine `.p-icon-btn`, viga `text-err` ja `role="alert"`. Testi `haldus-konto.test.js:224–228` kinnitatud atribuutide järjekord jääb. |

### Vead
- `saveVisit`: `res.json()` saab `.catch`-i (praegu jõuab JSON-ita vastuse korral ekraanile `SyntaxError`-i tekst), 401 logib välja, muu viga läheb läbi `failText`.
- `confirmRequest` ja `sendProposal`: `failText`, nii et 429 ütleb `errMany`.
- `completeVisit` ja `markNoEntry`: kadunud ühendus ütleb `netFail` (praegu `saveFailed`), 429 `errMany`.
- Vormide ja akna vead: `text-err` ja `role="alert"`.

### Tekstid
| Koht | Praegu | Uus (et / en / ru) |
|---|---|---|
| „Paku aega“ nupp töö ajal | Saadan… | Pakun… / Suggesting… / Предлагаю… |
| Tulevane aeg | 11. dets 14:00; R, 11. detsember 14:00 | Täna 10:00 · Homme 10:00 · R 11. detsember 14:00 / Today 10:00 · Tomorrow 10:00 · Fri 11 December 14:00 / Сегодня 10:00 · Завтра 10:00 · Пт 11 декабря 14:00 |
| Möödunud aeg | 11. dets | 2. detsember 14:32, varasem aasta 14. märts 2025 / 2 December 14:32 / 2 декабря 14:32 |

### Testid
- `functions/test/kuupaev.test.js`: täna, homme, muu päev, teine aasta ja ainult kuupäev kolmes keeles; Tallinna kesköö piir (22:30 UTC on Tallinnas juba järgmine päev); `formatRecord`.
- `functions/test/haldus-konto.test.js`: JSON-ita vastus visiidi salvestamisel annab `saveFailed`, mitte brauseri teksti; 429 soovi kinnitamisel ja aja pakkumisel annab `errMany`; kadunud ühendus „Tehtud“ vajutusel annab `netFail`; „Paku aega“ nupp ütleb töö ajal „Pakun…“; tühistamise akna test saab uue kuupäevameetodi.
- `npm run lint:ui`: `haldus.html` loendurid langevad (vana nupp, vana väli, käsitsi link); lint kirjutab madalama baasjoone ise, `--update` ei kasuta.
- `/verify` ui-režiimis: Täna, Visiit, Tehtud, Kalender, Soovid, „Paku aega“, visiidi vorm ja soovi kinnitamine 390 px ja 1280 px, et, en ja ru; visiidi lisamine ja soovi kinnitamine emulaatoris, seis enne ja pärast.

### Failid
`haldus.html`, `assets/js/kuupaev.mjs` (uus), `assets/js/main.js`, `assets/js/haldus-ru.js`, `assets/css/main.css` (ainult `.h-wish-btn` kustutamine), `functions/test/kuupaev.test.js` (uus), `functions/test/haldus-konto.test.js`, `scripts/ui-lint.baseline.json`. Serverit ei muudeta. `PLATVORMIPLAAN_2026.md`: EI OLE VAJA.

### Plaani ülevaatus 3.12.2026
Ülevaataja leidis üheksa lünka; tehnilised on plaani sisse võetud:
- **Suur algustäht.** `formatUpcoming` annab teksti nii, nagu keel seda lause sees kirjutab („homme 10:00“, „пт 11 декабря“). Töölaua `whenLine` teeb algustähe suureks ainult rea alguses (visiidikaart, „Järgmine kord“, vastatud soovi rida, tühistamise akna alapealkiri); `whenMid` jätab väikeseks sõna või kooloni järel („Paku: homme 10:00“, „praegu täna 10:00“).
- **Abifunktsiooni täpsustused.** `YYYY-MM-DD` on kalendripäev (UTC keskpäev), mitte seadme kohalik aeg; täna ja homme on Tallinna päevade vahe, aasta võrreldakse Tallinna järgi; `time` loeb ainult kujul `HH:MM` (soovi aeg võib olla sõna „hommik“); mineviku ja tuleviku piir tuleb samast hetkest, mitte laadimisel pandud `todayStr`-ist, sest üle öö lahti jäänud töölaud ütleks muidu eilse kohta „Täna“.
- **Aknad.** Visiidi vorm on kliendi kaardi kohal (`z-[105]`) ja sõnumi akna all. Escape, kõrvale vajutus ja `.p-back` sulgevad ainult selle vormi ja mitte salvestamise ajal; kliendi kaardi Escape ei tee midagi, kuni vorm või sõnumi aken on lahti. Fookus läheb pealkirjale ja tuleb sulgemisel tagasi avajale. Väljad ja päringu sisu ei muutu: linnuke „Teavita klienti“, mõlemad „Salvesta ikkagi“, eemaloleku plokk, püha rida ja hinnavihjed jäävad; `/verify` võrdleb POST-i sisu enne ja pärast.
- **Tehtud.** Riba on `.p-order-bar.is-stack` keskele joondatud lingiga; kui järgmist kodu ei ole, on ribal ainult link. Lehe alla jääb riba kõrguse jagu ruumi.
- **Vead.** `globalError` saab `role="alert"`; kui kliendi kaart on lahti ja rida selle all peidus, tuleb sama lause ka teatena. Sõnumi akna tegevusnupp on alati `.p-go` (nagu „Kustuta lõplikult“), kasutamata `danger` kaob.
- **Testid.** Tühistamise akna kaks testi (`haldus-konto.test.js:203, 545`) saavad `whenLine`-i; kommentaar `MESSAGE MODAL` ja kahe sulgemisnupu arv jäävad. Uus võti `proposing` läheb `COPY`-sse, faili `haldus-ru.js`, sõnade testi (`ui-words.test.js`) ja reegli 3 loetellu (`portal-html.mdc`).

### Lõigu 2b otsused
Marko vastas 3.12.2026 kõigile neljale küsimusele soovitatud variandiga:
1. **Visiidi vorm ja soovi kinnitamine on alamekraanid.** Telefonis terve ekraan, üleval tagasilink selle koha nimega, kust tuldi, lõpus üks must nupp; „Loobu“ nuppu ei ole. Põhjus: reegel 5 ja kaheksa välja ei mahu aknasse.
2. **Möödunud aeg on käesoleval aastal aastata** („2. detsember 14:32“, varasema kohta „14. märts 2025“) **ja kuupäev algab suure tähega ainult rea alguses** („Homme 10:00“, aga „Paku: homme 10:00“). Soovilaused jäävad pikale kujule nagu kujunduses; vene tulevases ajas ei ole «г.». Reegel `portal-html.mdc` „Dates“ sai need kaks rida juurde.
3. **„Paku aega“ nupp ütleb töö ajal „Pakun…“** (en „Suggesting…“, ru «Предлагаю…»); märkimata visiidi **„Jäi ära“ jääb**, sest möödunud visiidi kohta on see loomulikum kui „Tühista“.
4. **Skoop ja ekraanide tabel on kinnitatud:** Kalender, Tehtud ja teavituste pakkumine on 2b-s, „Lisa klient“ läheb 2c-sse; märkimata visiidil on nimi omal real, Tehtud ekraanil on alumine riba, visiidi tühistamise nupp on must ja kliendi kaardilt avatud vormi tagasilink kannab kliendi nime.

### Lõigu 2b ülevaatus
Kaks ülevaatajat (õigsus ja testid; välimus ja keeled) teravaid vigu ei leidnud. Parandatud: visiidikaardil ja sõnumi ajatemplil on kuupäev rea sees väikese tähega; pärast salvestamist läheb fookus tagasi avajale; kalendri püha täpp on sama punane mis püha nimi; „Paku siiski“ linnuke on must; pakkumise kellaaeg jääb alles ka pärast selle päeva möödumist. Juurde tulid testid töölaua kuupäevameetoditele, „Pakun…“ nupule ja vormide sulgemisele.
Lahti jäi: „Ei saanud sisse“ vajutusel ütleb must „Tehtud“ nupp „Märgin…“ (oli nii ka enne; vajab oma töösõna); alumine riba on laial ekraanil sisust 40 px vasakul nagu Kuu ja Teenuste ekraanil; Täna, Kalendri ja Soovide kandilised kaardid ja `h-chip` märgid ei ole reegli keelatud klassid ja jäid puutumata; teade „Klient sai kinnituse“ ilmub ka siis, kui teavitamise linnuke on maas.

## Lõik 2c: Kodud, kliendi kaart ja sisenemine

Kolm osa, iga osa on oma commit; pushi ja deploy küsin pärast iga osa.

1. **Kodud, Kutselink ja „Lisa klient“.** ✅ Ehitatud 3.12.2026. Plaan allpool.
2. **Kliendi kaart** ✅ Ehitatud 3.12.2026. Alamekraanina: „‹ Kodud“, read nagu kujunduses `TegijaKodu.html`; Graafik, Lilled, Kodu rütm, Eemalolek, Teavituste saajad ja Märkmed on read, mis avavad oma vormiekraani. Midagi ei kao ja päringud ei muutu. Siia tulevad eemaloleku vead kolmes keeles ja ülejäänud `e.message` kohad.
3. **Sisenemine** ✅ Ehitatud 3.12.2026. Vorm saadab endiselt lingi; reegli klassid, üks keelevalik, 429 korral `errMany`, laiekraani päise keelenupud kaovad. Koodiga sisenemine on eraldi töö.

### Lõigu 2c otsused (Marko 3.12.2026)
- **Kliendi kaart:** alamekraan, kõik jääb alles.
- **Kodud:** nagu kujunduses: ridade nimekiri, „Lisa klient“ nimekirja all, Kutselink omaette ekraanina Kodude all (Kontolt kaob); real on aadress ja järgmine visiit või rütm, eemalolek jääb näha.
- **Sisenemine:** ainult välimus ja vead.
- **Rütm:** push ja deploy iga osa järel.

### Osa 1: Kodud, Kutselink ja „Lisa klient“

#### TL;DR
🎯 Koduhoidja kodude nimekiri, kutselink ja kliendi lisamine on sama välimusega nagu Konto ja kujundus.
Selle pärast ei pea koduhoidja enam otsima kutselinki ja QR-koodi Konto alt ega lugema kliendi lisamise viga eesti keeles, kui tema töölaud on inglise või vene keeles.
Mis puudub või on katki: Kodud on vanade nuppude ja kaartide võrguga; kutselink on Konto all peidus ja QR tuleb eraldi avada; „Lisa klient“ on pooleldi vanas välimuses, selle saab sulgeda salvestamise ajal ning JSON-ita vastus, 401 ja 429 jäävad õige lauseta.
Mida teen: Kodud saab otsinguvälja, ridade nimekirja ja selle alla „Lisa klient“ ning lingi „Jaga kutselinki või QR-koodi“; Kutselink on Kodude alamekraan (QR kohe näha, link ja „Kopeeri“, „Jaga linki“); „Lisa klient“ saab reegli klassid ja vead lähevad läbi `failText` ja `caughtText`.
Visuaalne mõju: Kodud on üks valge ridade kast nagu Konto; kutselingi plokk kaob Kontolt; „Lisa klient“ väljad ja valikud on nagu visiidi vormis.
Mida testida: ava Kodud ja otsi nime järgi; ava „Jaga kutselinki või QR-koodi“ ja kopeeri link; lisa demokontol klient ja vaata lõpuekraani.
🚨 Sinu otsus: uued tekstid ja kolm väikest muudatust (allpool „Küsimused“).

#### Kodud (`activeTab === 'customers'`, `haldus.html:393–420`)
- Veerg `max-w-xl`. Otsing on `.p-field` (`aria-label` jääb), näha siis, kui kodusid on.
- Nimekiri on `.p-rows`, iga kodu `.p-row` nupp (`openCustomerDetail(c)` ei muutu): `.p-row-name` nimi, `.p-row-meta` aadress, teine `.p-row-meta` ainult siis, kui `homeWhen(c)` midagi ütleb, paremal `.p-chev`.
- `homeWhen(c)` osad, vahel „ · “: tegija roll, kui kodu pole koristuse oma; järgmine visiit `whenLine` kujul rea alguses ja `whenMid` kujul rolli järel (sõna „Järgmine“ jääb ära); kui laetud vahemikus visiiti pole, aga graafik kehtib (`c.schedule && c.schedule.active !== false`), siis rütm samast võtmekaardist, mida kasutab `scheduleLabel` (praegu ütles rida sel juhul ekslikult „Graafik puudub“); muidu `needsTime`; „arhiivis“; `awayLabel(c)`. `awayLabel` on kliendi kaardiga ühine ja jääb lühikese kuupäevaga osani 2.
- Otsing on näha `customers.length` järgi, mitte filtri järgi, muidu kaoks ta tulemuseta otsingul. „Lisa klient“ ja `#homes-invite-link` on kirjas üks kord, nimekirja all ja tühja seisu harudest väljas.
- Allika silt (`clientSource`) ja lisateenuste rida (`serviceLine`) jäävad nimekirjast välja, sest kujunduses on real nimi ja üks metarida; mõlemad on kliendi kaardil. Meetod `serviceLine` kustub (ainus kasutaja oli see rida).
- Nimekirja all `.p-go.is-wide` „Lisa klient“ ja keskel `.p-link` „Jaga kutselinki või QR-koodi“ (`id="homes-invite-link"`, näha, kui `provider.inviteUrl` on olemas) → `openView('invite')`.
- Tühi seis on üks lause (`homesEmpty` või otsingu korral `homesNoMatch`) ja samad kaks tegevust; võti `homesEmptyAdd` kustub. Kaks tegevust tühjas seisus järgib kinnitatud kujundust `TegijaTyhi.html`.

#### Kutselink (`activeTab === 'invite'`, uus)
- Sama muster nagu Kuu ja Teenused: `openView('invite')` viib fookuse pealkirjale `#acc-invite-title`; `.p-back` „Kodud“ viib tagasi (`activeTab = 'customers'`, fookus lingile `#homes-invite-link`). `'invite'` läheb doki `is-away` loendisse, surnud `'addClient'` tuleb sealt ära.
- `.p-sub-title` „Kutselink“, lause, `.p-sheet` QR-koodiga (`inviteQrSvg()`, kohe näha) ja vihjega, `.p-sheet` rida lingi ja `.p-go-2` „Kopeeri“ nupuga (`copyInvite`), `.p-go.is-wide` „Jaga linki“ (`shareInvite`) sisu voos, mitte alumisel ribal: kuju on sama mis juba ehitatud „Kutsu kolleeg“ ekraanil (`haldus.html:836–847`). Kutsekood jääb lingi alla ühe väikese reana, sest elanik võib selle käsitsi sisestada.
- Tagasi minnes kasutab fookus sama `$nextTick` + `requestAnimationFrame` järjekorda nagu `backToAccount`.
- Tänase esimese päeva kaardi „Jaga kutselinki“ (`haldus.html:214`) avab sama ekraani (`openView('invite')`), nagu kujunduses `TegijaTyhi.html`.
- Konto plokk (`683–702`) kustub koos olekuga `showInviteQr`. `COPY`-st ja `haldus-ru.js`-ist kustuvad samas commitis (`ru-strings.test.js:43`): `digitalInviteTitle`, `digitalInviteLead`, `showQr`, `hideQr`, `quickInviteBanner`, `homesEmptyAdd`. „Jaga linki“ on üks võti: `colleagueShare` saab nimeks `shareLink` ja seda kasutavad mõlemad ekraanid.

#### „Lisa klient“ (`customerModal`, `951–1079`)
- Pealkiri saab `tabindex="-1"`; `openCustomerModal()` lõpeb `focusForm('add-client-title')` kutsega; taust, `.p-back` (`:disabled="customerModal.saving"`) ja „Valmis“ kutsuvad `closeForm('customerModal')`; Escape on `if (customerModal.open) { $event.preventDefault(); closeForm('customerModal'); }`. Pärast salvestamist läheb fookus pealkirjale, mis ütleb nüüd „{name} on lisatud“. Salvestusnupp jääb olemasolevale kleepuvale ribale. Tagasinupu silt tuleb meetodist `clientBack()`: „Täna“, kui `activeTab === 'today'`, muidu „Kodud“.
- Lõpuekraani kuupäev (`done.when`) läheb `whenMid` kaudu; `firstVisitLine` jääb pika nädalapäevaga lauseks nagu soovide laused lõigus 2b.
- Klassid: sildid `.eyebrow`, kuupäev ja hind `.p-field`, suurus, nädalapäev, kell ja lisateenused `.p-chip` + `is-on` (ka nädalapäev: `.p-day` on kalendripäeva kast), „Rohkem valikuid“, „Lisa teine pereliige“ ja „Eemalda“ `.p-link`, märkeruut `accent-black`, viga `text-err`, „Vaata pakette“ `.p-go-2`. Lõpuekraan: `.eyebrow` „Kliendi link“ (`appLink`), link `.p-sheet` real koos „Kopeeri“ nupuga (`copyWord`), „Valmis“ (`doneClose`) on `.p-go.is-wide`.
- Kutselingi riba vormi alguses kaob (kujunduses seda pole; link on Kodude all).
- `saveCustomer`: nimi ja aadress saadetakse tühikuteta servadega; `res.json().catch(() => ({}))`; 401 → `logout()`; 409 `EXISTING_ORDER` ja `ALREADY_MINE` saavad teksti töölaua sõnastikust koodi järgi ning `ALREADY_MINE` laeb nimekirja uuesti; 400, mille `error` on sõne, näitab `clientCheck` lauset, mitte serveri teksti, sest selle tee kõik 400-vastused on ainult eesti keeles (`haldus.js:2482–2525`, `haldus-core.js:638–649`, `803–817`; serverit ei muudeta); muu viga `failText(res, d)`; rida `res.status === 402) { … m.upgrade = !!d.upgrade` jääb sõna-sõnalt (test `minu-strings.test.js:237`). Päringu keha ei muutu.
- Töösõna nupul on „Lisan…“.

#### Tekstid (et / en / ru)
| Võti | et | en | ru |
|---|---|---|---|
| `inviteRow` | Jaga kutselinki või QR-koodi | Share the invite link or QR code | Поделиться ссылкой или QR-кодом |
| `inviteTitle` | Kutselink | Invite link | Ссылка-приглашение |
| `inviteLead` | Klient avab lingi, kirjutab oma andmed ja ilmub sinu kodude alla. | The client opens the link, fills in their details and appears under your homes. | Клиент открывает ссылку, вводит свои данные и появляется в списке ваших домов. |
| `scanQrHint` (muutub) | Näita seda kliendile telefoni ekraanilt. | Show this to the client on your phone screen. | Покажите это клиенту с экрана телефона. |
| `shareLink` (endine `colleagueShare`) | Jaga linki | Share the link | Поделиться ссылкой |
| `adding` | Lisan… | Adding… | Добавляю… |
| `clientExists` | Selle e-posti aadressiga kodu on SUKODA-s juba olemas. Kui see on uus klient, märgi „Jah, lisa uue kliendina“ ja vajuta uuesti „Lisa klient“. | A home with this e-mail address is already in SUKODA. If this is a new client, tick “Yes, add as a new client” and press “Add a client” again. | Дом с такой эл. почтой уже есть в SUKODA. Если это новый клиент, отметьте «Да, добавить как нового клиента» и нажмите «Добавить клиента» ещё раз. |
| `clientCheck` | Kontrolli nime, e-posti aadressi ja aadressi. | Check the name, e-mail address and address. | Проверьте имя, эл. почту и адрес. |
| `clientMine` | See klient on juba sinu kodude all. | This client is already under your homes. | Этот клиент уже есть в списке ваших домов. |

Eestikeelsed neli esimest tulevad kinnitatud kujundusest. „Lisan…“ läheb `portal-html.mdc` reegli 3 loendisse ja `ui-words.test.js` tabelisse.

#### Testid
- `haldus-konto.test.js`: `saveCustomer` JSON-ita vastusega annab `saveFailed`; 429 annab `errMany`; 401 kutsub `logout`; `EXISTING_ORDER` paneb `existingWarning` töölaua keeles; `ALREADY_MINE` annab `clientMine` ja kutsub `loadData`; 400 eestikeelse sõnega annab inglise töölaual `clientCheck`; 402 paneb endiselt `m.upgrade`; `clientBack()` ütleb „Täna“ või „Kodud“; `done.when` on `whenMid` kujul; märgistuses on `id="add-client-title" tabindex="-1"`, Escape algab `if (customerModal.open)`, doki loendis on `'invite'` ja pole `'addClient'`, `id="homes-invite-link"` esineb üks kord; `closeForm('customerModal')` ei sulge salvestamise ajal; `homeWhen` näitab järgmist visiiti `whenMid` kujul, rütmi, kui visiiti pole, ja eemalolekut; märgistuses on Kutselink Kodude all ja Kontol seda pole; nupp ütleb töö ajal „Lisan…“.
- `ui-words.test.js`: rida „Lisan…“.
- `npm run lint:ui`: `haldus.html` vana nupu ja vana välja loendurid langevad.
- `/verify` ui: Kodud, Kutselink ja „Lisa klient“ 390 ja 1280 px, et, en, ru; emulaatoris kliendi lisamine demokontol, seis enne ja pärast, kordus sama e-postiga annab hoiatuse.

#### Plaani ülevaatus 3.12.2026
Sõltumatu ülevaataja leidis üheksa lünka; kõik on ülal sisse kirjutatud: eestikeelsed 400-vastused, rea rütmi allikas ja ekslik „Graafik puudub“, kustuvate võtmete vene read, fookus ja Escape „Lisa klient“ vormil, lõpuekraani kuupäev, „Jaga linki“ üks võti, puuduvad testid.

#### Osa 1 otsused (Marko 3.12.2026)
Tekstid sobivad nii, nagu tabelis. Kodu real on järgmine visiit ilma sõnata „Järgmine“. Allika silt ja lisateenuste rida jäävad nimekirjast välja. Kutselingi riba kaob vormist ja Tänase „Jaga kutselinki“ avab Kutselingi ekraani.

#### Osa 1 ülevaatus
Kaks ülevaatajat (õigsus ja testid; välimus ja keeled). Parandatud: lõpuekraani „Valmis“ vastab kohe, mitte alles pärast nimekirja laadimist; fookus ei kao, kui avanud nupp on vahepeal peidetud (esimese kliendi kaart); lõppenud koostööga kodu ei näita rütmi; QR-koodil on nimi ekraanilugejale; „Jaga linki“ on sõnade tabelis; test hoiab kogu päringu keha paigal. Uus salvestuskatse võtab maha eelmise katse „Vaata pakette“ nupu.
Pärast Chrome'i testi (Marko 3.12.2026): „Lisa klient“ veateade kerib nähtavale, kui vorm saadeti ülaosast; teavituste pakkumise plokk on näha ainult kolmel põhivahelehel, mitte alamekraani tagasinupu kohal.
Lahti jäi: iga 400-vastus ütleb „Kontrolli nime, e-posti aadressi ja aadressi“, ka siis, kui viga on teise pereliikme e-postis; eemaloleku kuupäev real on lühikujul kuni osani 2.

#### Failid
`haldus.html`, `assets/js/haldus-ru.js`, `functions/test/haldus-konto.test.js`, `functions/test/ui-words.test.js`, `.cursor/rules/portal-html.mdc` (ainult „Lisan…“), `scripts/ui-lint.baseline.json` (lint kirjutab ise). Serverit ei muudeta. `PLATVORMIPLAAN_2026.md`: EI OLE VAJA.

### Osa 2: kliendi kaart

#### TL;DR
🎯 Kliendi kaart on Kodude alamekraan samas välimuses nagu Konto: read, mis avavad oma vormi.
Selle pärast ei pea koduhoidja enam kerima pikka kaarti, kus kuus vormi on korraga lahti: ta näeb ühe pilguga, mis selle kodu kohta kirjas on, ja avab ainult selle, mida muudab.
Mis puudus: kaart oli vanades klassides (`h-label`, `h-input`, `h-link`), vormid avanesid kaardi sees „Muuda“ lingist ja märkmete või saajate salvestamise viga ilmus hetkeks teatena.
Mida teen: kaart saab tagasinupu „‹ Kodud“, pealkirja ja kuus rida (Korduv graafik, Lilled, Kodu rütm, Klient on eemal, Kes saab teated, Märkmed endale); iga rida avab oma vormiekraani tagasinupuga „‹ kliendi nimi“. Midagi ei kao, server ei muutu.
Visuaalne mõju: kaart näeb välja nagu Konto; telefonis täisekraan, laual keskel aken.
Mida testida: ava Kodude alt kodu, ava „Märkmed endale“, kirjuta rida, salvesta; rida ilmub kaardile.

#### Ekraan
- Katte muster on sama mis „Lisa klient“ vormil (`fixed inset-0 z-[100]`, sees `bg-paper`, laual `sm:max-w-xl`). Seis `detail.view`: tühi on kaart, muidu `schedule`, `flowers`, `rhythm`, `away`, `contacts` või `notes`.
- Kaart: `.p-back` „Kodud“, `.p-sub-title#detail-title`, aadress, allika `.eyebrow`, kontakti ja kodu profiili `.p-line` read, `.p-rows` kuue reaga (`#detail-row-<view>`, all hall rida sellega, mis on kirjas), arvete plokk, järgmised visiidid ja `.p-link` „Lisa visiit“, `.p-go-2.is-wide` „Saada kliendile link uuesti“ lingireaga ja `.p-link` „Lõpeta koostöö“.
- Vormiekraan: `.p-back` kliendi nimega, `.p-sub-title#detail-view-<view>`, väljad `.eyebrow` + `.p-field`, viga vormi all (`text-err`, `role="alert"`), üks `.p-go.is-wide` „Salvesta“ / „Salvestan…“.
- Tagasi, Escape ja klõps kõrvale astuvad ühe sammu: vormiekraanilt kaardile, kaardilt Kodudesse; salvestamise ajal ei astu. Fookus liigub ekraani pealkirjale, tagasi tulles reale, kust ekraan avati, ja kaardi sulgudes Kodude reale.
- Vorm täidetakse iga kord salvestatud seisust: pooleli jäänud mustand ei jää alles. Kodu, millel graafikut või lilli ei ole, avaneb linnukeseta; vaikimisi väärtused ootavad linnukese taga.
- Töötav nupp ütleb oma tegusõna (`detail.busy`): „Eemaldan…“ real, mida vajutati, „Lisan…“ rütmi nupul, „Salvestan…“ ainult oma vajutuse peale.
- Pärast salvestamist näitab kaart kohe serveri vastust ja on vaba; nimekiri laadib taustal.
- Kuupäevad: eemalolek ja rütmi „viimati tehtud“ on kujul „1. märts 2027“ (`recordDate`); arve rida, rütmi tähtaeg ja graafiku eelvaade kujul „3. detsember“ (`listDate`, aasta ainult siis, kui see ei ole tänavune). Kodude real on käimasolev või 14 päeva jooksul algav eemalolek vahemikuna: „Eemal 15. detsember – 20. detsember“, ühe päeva korral „Eemal 15. detsember“; päeva piir on Tallinna aja järgi.

#### Meetodid
`openCustomerDetail(c)` jätab meelde avaja ja viib fookuse pealkirjale. Uued: `openDetailView(view)`, `closeDetailView()`, `leaveDetailView()` (ka pärast salvestamist), `detailBack()`, `focusShown(id)`, `rhythmLine`, `awayLine`, `contactsLine`, `listDate`. Kustuvad `startEditSchedule` ja `startEditFlowers`. `saveContacts` ja `saveNotes` näitavad viga vormil, mitte teatena. Päringud ja nende kehad on samad mis enne. Serveris muutub üks rida: `addAwayPeriod` annab koduhoidjale vea kolmes keeles (`by === 'provider' ? s.error : s.error.et`); elanik saab eestikeelse sõne lõiguni 3.

#### Tekstid
Uusi võtmeid ei ole. Muutuvad: `clientAwayTitle` „Eemalolek“ / „Away“ / «Отъезд» (enne „Klient on eemal“, mille all seisis „Klient ei ole eemal.“), `awayUntil` ja `awaySoon` asendab üks võti `awayRange` „Eemal {range}“ / „Away {range}“ / «В отъезде {range}», `flowersYes` saab `{when}`, et ühe päeva korral oleks „1 päev enne visiiti“. Kustuvad mõlemast failist: `contactsSaved`, `notesSaved`, `saveSchedule`, `saveContacts`, `saveNotes`, `edit`, `turnOn`, `addPeriod`, `copyLink`. Üks eestikeelne lause muutub: graafiku eelvaade ütleb „…, esimene visiit 10. detsember“ (enne „alates 10. dets.“), sest pikk kuu nimi ei käändu sõna „alates“ järel õigesti.

#### Testid
- `haldus-konto.test.js`: vorm avaneb salvestatud seisust ja mustand kaob; tagasi ja Escape astuvad ühe sammu ja salvestamise ajal mitte; kolm vormi saadavad sama keha mis enne, ütlevad „Salvestatud“ ja jätavad võrguvea vormile; fookus liigub pealkirjale, reale ja pärast eemaloleku lisamist tagasi pealkirjale; kaardi märgistuses ei ole vanu klasse ega `fmtDateShort` ja igal osal on rida ning ekraan.
- `ui-words.test.js`: erandite nimekirjast kaob töölaua „Muuda“.
- `npm run lint:ui`: `haldus.html` vana välja loendur on null, vana nupu loendur langeb.
- `/verify` ui: kaart ja kuus ekraani 375 ja 1280 px, et, en, ru; emulaatoris märkme salvestamine ja eemaloleku lisamine ning eemaldamine testkodul, seis taastatud.

#### Osa 2 otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. Nupp on igal vormil „Salvesta“ / „Salvestan…“ ja teade „Salvestatud“ (enne „Salvesta graafik“, „Salvesta saajad“, „Salvesta märkmed“ ja „Saajad on salvestatud.“, „Märkmed on salvestatud.“). Graafiku, lillede ja eemaloleku teated on samad mis enne.
2. Lingid „Muuda“, „Lülita sisse“ ja „Lisa periood“ kaovad, sest rida ise avab vormi. „Kopeeri link“ on „Kopeeri“, nagu Kutselingi ekraanil.
3. Saajate ja märkmete salvestamise viga jääb vormi alla seisma, mitte ei vilksata teatena.
4. Avatud vorm, millest lahkutakse salvestamata, alustab järgmisel korral salvestatud seisust.
5. Kodu rütmi lisamise vorm on oma ekraanil kohe lahti; märge „teen mina“ / „klient ise“ on hall tekst, mitte silt.
6. Graafiku eelvaate lause „esimene visiit 10. detsember“ (vt Tekstid).
7. Kolm kinnitust (rütmi rea eemaldamine, eemaloleku eemaldamine, koostöö lõpetamine) jäävad brauseri kinnitusaknaks; oma kujundusega kinnitus on eraldi töö.
8. Lillede ja graafiku vorm avaneb salvestatud seisust: kodul, kus neid ei ole, on linnuke maas. Enne oli lillede link „Lülita sisse“; nüüd on rida, ja üks „Salvesta“ ei tohi kogemata alustada tellimusi lillepoele ega luua visiite. Sisse lülitamiseks tuleb linnuke panna. Kui linnuke on maas ja kodul graafikut või lilli ei olnudki, ei saada „Salvesta“ midagi: server seoks muidu kodu lillepoega ka tühja linnukese korral ja graafiku teade räägiks kirjast, mida ei saadetud.
9. Rida ja ekraan on „Eemalolek“ (enne „Klient on eemal“), nagu lõigu 2c otsustes.
10. Kodude real on eemalolek kuupäeva või vahemikuna pika kuu nimega; „kuni“ ja „alates“ kaovad, sest pika kuu nimega ei käändu need õigesti.
11. Eemaloleku vead tulevad kaardil inglise ja vene keeles (üks rida serveris); see vajab `haldusApi` deploy'd.

#### Osa 2 ülevaatus
Brauseris leitud ja parandatud: pärast salvestamist ja eemaloleku lisamist ei kao fookus; märkuse ja märkmete välja vahe on sama mis teistel väljadel (`.p-field` ja `.p-area` oma ülaveeris on tugevam kui `mt-*`, vahe tuleb ümbritsevast `div`-ist).
Kolm ülevaatajat (õigsus ja eemaldused; välimus ja keeled; testid, 42 mutatsiooni). Parandatud: kaart näitab pärast salvestamist kohe uut seisu ega jää nimekirja laadimise ajaks lukku; rütmi pooleli rida kaob tagasi minnes ja jääb alles, kui lisamine ebaõnnestub; töötav nupp ütleb oma tegusõna; rea vaikiv märgistus (`items-start`, `cursor-default`, `text-muted` klassidel `.p-line` ja `.p-chip`) on asendatud muutjatega `is-top`, `is-static`, `is-quiet`, `is-wrap`, nii et pikk rütmi nimi murdub telefonis kahele reale; koostöö lõpetamine sulgeb kaardi nagu tagasinupp; lehe oma stiiliplokist kustusid klassid, mille viimane kasutus kadus; testid katavad nüüd kõik kuus ekraani, fookuse, kuupäevad ja nuppude ühenduse.
Teine ring (paranduste ülevaatus): nimekirja laadimist ei oodata, et ühe salvestuse lõpp ei vabastaks järgmist poolelt; tühi vorm ei saada midagi; Kodude rea eemalolek on alati vahemik.
Lahti jäi: eemaloleku teade ütleb ka nulli korral „0 visiiti tühistatud“ (tekst on vana, muutmata); server kirjutab lillede salvestamisel kodule lillepoe ka siis, kui linnuke on maas, nii et lillede väljalülitamine jätab kodu poe töölauale (Marko otsus); graafiku väljalülitamise teade ütleb „klient sai teate“ ka siis, kui kirja ei läinud; tühjaks tehtud „Märkus poele“ ei salvestu (server hoiab vana); kaardi järgmised visiidid on veel vana visiidikaardi kujul (`visitCard`, nurgeline raam ja `h-chip`), sest sama kaarti kasutab Kalender; viiel väljal (saaja nimi ja e-post, eemaloleku märkus, oma rütmi rida, märkmed) on kohatäitetekst ilma sildita, nagu mujal töölaual; rütmi lisamise real on valik 4 px kõrgem kui nupp „Lisa“; 404-vastus „Klienti ei leitud“ on ainult eesti keeles.

#### Failid
`haldus.html`, `assets/js/haldus-ru.js`, `assets/css/main.css` (neli muutjat), `functions/haldus.js` (üks rida), `functions/test/haldus-konto.test.js`, `functions/test/ui-words.test.js`, `scripts/ui-lint.baseline.json` (lint kirjutab ise). `PLATVORMIPLAAN_2026.md`: EI OLE VAJA.

### Osa 3: sisenemine

#### TL;DR
🎯 Töölaua sisenemise ekraanil on üks keelevalik ja liiga paljude katsete korral selge teade.
Selle pärast ei pea koduhoidja enam arvama, miks link ei tulnud: kui ta proovis liiga palju kordi, ütleb ekraan seda ja mitte „Kontrolli e-posti“.
Mis puudus: sisenemise all oli kolm keelenuppu reas ja laia ekraani päises veel kolm; 429-vastus näitas tavalist veateadet; kaks linki ja päise logo olid käsitsi kujundatud.
Mida teen: üks nupp „🌐 Eesti“, mis avab kolm keelt ridadena; päisest kaovad keelenupud (keel on Konto rida); kolm sisenemise päringut ütlevad 429 korral „Liiga palju katseid…“; lingid ja logo saavad ühised klassid; jaluse kaks eestikeelset juppi lähevad sõnastikku.
Visuaalne mõju: sisenemise all on üks keelenupp kolme asemel; laia ekraani päises on ainult „Uuenda“ ja konto nupp.
Mida testida: ava /haldus?alusta, vajuta „Mul on juba ligipääs. Logi sisse“, siis „Eesti“ ja vali English: ekraan läheb inglise keelde ja valik sulgub. (Ilma lingita /haldus viib välja logitud inimese äpi kestale /too, mis on lõigu 4 töö.)

#### Mis muutub
- Sisenemine (`haldus.html` LOGIN plokk): keelenupp `.p-lang` (uus klass failis `main.css`, kujundusest `Sisene.html`: gloobus ja keele nimi, 44 px) avab `.p-rows` kolme reaga nagu Konto keelevalik; valik sulgeb ridu. Ekraanilugejale „Keel: Eesti“. Olek `langOpen`, abifunktsioon `langName()`.
- Vorm saadab endiselt lingi; sammud ja päringud ei muutu. Koodiga sisenemine on eraldi töö.
- `sendMagicLink`, `signup`, `verifySignupCode`: 429 korral `errMany`; muidu sama lause mis enne.
- „Uus siin? Ava oma töölaud“ on `.p-link`, „tere@sukoda.ee“ lause sees `.p-text-link`; kuu väljavõtte „Märgi arve saadetuks“ on `.p-link`. Laia ekraani logo on `.w-logo`.
- Laia ekraani päisest kaovad ET, EN ja RU.
- Jalus: „Töölaud“ tuleb võtmest `deskWord`, uus võti `footReg` („Registrikood 14713548“ / „Registry code 14713548“ / «Регистрационный код 14713548», sama mis avalehel).
- `npm run lint:ui`: `haldus.html` on kõigis loendurites null.

#### Testid
`haldus-konto.test.js`: kolm sisenemise päringut ütlevad 429 korral `errMany`, 500 korral oma lause ja serveri lause jääb peale; sisenemisel on täpselt üks keelenupp, mis avab kolm rida, ja päises ei ole ühtegi; keele nimi on alati oma keeles; märgistuses ei ole käsitsi linki, käsitsi logo ega eestikeelset jalust.

#### Osa 3 otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. Keelevalik avaneb sama ekraani sees ridadena, mitte eraldi ekraanina nagu kujunduse joonisel: üks samm vähem ja tagasinuppu pole vaja.
2. Jaluse registrikoodi rida on inglise ja vene keeles sama mis avalehel.
3. Telefonis kerib leht keeleridade avamisel lõppu, et read jääksid nupuriba kohale. Teine võimalus oleks tõsta keelenupp e-posti välja alla nagu joonisel.
4. Pärast keele valimist läheb fookus tagasi keelenupule.

#### Osa 3 ülevaatus (3.12.2026)
Ülevaataja leidis kaks viga (keeleread jäid telefonis nupuriba alla; fookus kadus pärast keele valimist) ja viis testide auku; kõik on parandatud. Lahti jäi:
- Vene keeles jääb kuu väljavõtte real nimele 375 px laiuse juures 49 px, sest „Märgi arve saadetuks“ on nüüd ühise lingi suuruses. Midagi ei lõigata ära. Kas link läheb nime alla omaette reale, on Marko otsus.
- Äpi kest `/too` näitab veel kolme keelenuppu ja ei tunne 429 vastust: lõik 4.

#### Failid
`haldus.html`, `assets/js/haldus-ru.js`, `assets/css/main.css` (`.p-lang`), `functions/test/haldus-konto.test.js`, `scripts/ui-lint.baseline.json`. Serverit ei muudeta. `PLATVORMIPLAAN_2026.md`: EI OLE VAJA.

## Lõik 3: elaniku äpp

Kaks osa ühes commitis, sest need jagavad sõnastikku ja eemaloleku vormi: osa 1 on leht ise (`minu.html`: sisenemine, Kodu, Ajad, neli dialoogi, ühised sõnad, vead ja kuupäevad), osa 2 on Konto ja Telli (`assets/js/minu/minu.js`, `telli.js`).

### Osa 1: sisenemine, Kodu, Ajad ja dialoogid

#### TL;DR
🎯 Elaniku äpp näeb välja ja räägib nagu töölaud: samad nupud, väljad, sõnad, kuupäevad ja veateated.
Selle pärast ei pea elanik enam ära arvama, mis on nupp ja mis tekst, ega lugema inglisekeelset veateadet.
Mis puudus: sisenemisel oli kolm keelenuppu ET/EN/RU ja kaks logo, dialoogides vanad nupud ja allajoonitud väljad, kuupäevad kolmel eri kujul, serveri tekst jõudis ekraanile nii, nagu tuli.
Mida teen: sisenemise ekraan on sama mis töölaual, Kodu, Ajad ja neli dialoogi kasutavad ühiseid klasse, kuupäevad tulevad kahest ühisest kujust, vead käivad läbi ühe abilise.
Visuaalne mõju: suur. Nupud on ümarad ja 44 px kõrged, väljad kastis, dialoogi sulgemisnupp ühesugune, punane tekst on asendatud vea tooniga.
Mida testida: ava /minu vigase lingiga (`/minu?token=x`), vali keeleks English; logi sisse, vajuta Kodus „Muuda aega“ ja „Kirjuta …“; ava Ajad ja vaata eemaloleku vormi.

#### Mis muutub
- **Sisenemine** (`Sisene.html`): üks logo, pealkiri, e-posti väli kastis, „Saada link“ nupuribal, töö ajal „Saadan…“. Üks keelenupp „Eesti“ avab kolm rida. 429 vastus ütleb „Liiga palju katseid…“. Päis kolme keelenupuga kadus. Vorm saadab endiselt lingi.
- **Kodu**: „Muuda aega“ on teine nupp kaardi all. Pakkumise kaardil on „Sobib“ ja „Paku teist aega“ kõrvuti nagu töölaua soovikaardil. „Ava kalender“ on link.
- **Ajad**: tulevad visiidid kujul „Homme 10:00“ ja „R 11. detsember 14:00“, tehtud visiidid „2. detsember“. Eemaloleku ja pausi vormid kasutavad ühiseid välju; nupp ütleb töö ajal oma tegusõna („Märgin…“, „Peatan…“, „Jätkan…“).
- **Dialoogid** (soov, vestlus, „Paku teist aega“, aja muutmine): sulgemisnupp 44 px, valikud ühiste klassidega, väljad kastis, viga vea tooniga ja `role="alert"`. Avamisel läheb fookus pealkirjale ja sulgemisel tagasi sinna, kust dialoog avati. Aja muutmise „Kinnita“ ütleb töö ajal „Kinnitan…“, ketast enam ei ole.
- **Sõnad**: „Paku uus aeg“ → „Paku teist aega“, „Paku uus päev“ → „Paku teine päev“; inglise keeles aega soovitatakse („suggests a time“), ei pakuta; `netFail` on inglise keeles sama mis töölaual; uus `errMany`.
- **Vead**: `errText`, `failText` ja `caughtText` nagu töölaual. Serveri tekst tuleb lugeja keeles, tehniline või ingliskeelne vaikimisi vastus asendub lehe oma lausega, brauseri „Load failed“ ei jõua ekraanile. Vastus, mis ei ole JSON, ei ütle enam „Ühendust ei ole“.
- **Eemaloleku viga** tuleb serverist kolmes keeles ka elanikule (`addAwayPeriod`), leht valib keele. Järjekord live'i minnes: enne hosting, siis `functions:portalExtrasApi` (elaniku `/api/me/away`) ja `functions:haldusApi` (töölaua kaart); vastupidi näeks vana leht teksti asemel objekti.
- **Kuupäevad**: `whenLine`, `whenMid`, `listDate`, `recordDate`, `awayRange` nagu töölaual. Kodu kaart ja soovi lause jätavad pika nädalapäeva („teisipäev, 8. detsember“), aasta ainult siis, kui see ei ole tänavune.
- **Kood**: neli kasutamata abilist, kus keel oli käsitsi valitud (`cardPriceLabel`, `requestRhythmChange`, `getSizeName`, `getStatusLabel`), on kustutatud. Kaks korda defineeritud `partners` on üks: jõus oli alati teine definitsioon.

#### Testid
`functions/test/minu-leht.test.js`: leht ehitatakse nii, nagu Alpine selle ehitab, ja meetodid jooksevad võltsakna peal.
- Iga väli ja meetod on defineeritud üks kord (leidis kohe `partners` ja minu enda `langName` kordused).
- `errText`, `failText`, `caughtText`: objekt lugeja keeles, tehniline string asendub, 429 on `errMany`, `TypeError` on `netFail`, muu brauseri viga ei jõua ekraanile.
- Sisenemine 429, 500, ühenduseta ja õnnestumisel; eemaloleku viga kolmes keeles ja vastus, mis ei ole JSON.
- Kuupäevad päris `kuupaev.mjs` peal et, en ja ru.
- Üks keelenupp, keele nimi oma keeles, fookus tagasi nupule; dialoogide fookus sinna ja tagasi; Konto ja Telli alamekraani fookus.
- Lehel ei ole vana nuppu, käsitsi linki, 40 px ikoonnuppu, toorest värvi ega ketast nupu sees; iga viga on `text-err` ja `role="alert"`.
`functions/test/ui-words.test.js`: „Paku uus“ ja „offer“ erandite nimekirjad on tühjad, elaniku `netFail` ja `errMany` on sõnade tabelis. `haldus-konto.test.js`: eemaloleku viga on mõlemale objekt.

#### Osa 1 otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. „Paku uus päev“ → „Paku teine päev“ / "Suggest another day"; lause „Pakutud aeg ei sobinud. Paku teine päev.“
2. Inglise keeles „{name} suggests a time“ ja „A time is suggested for you“.
3. Sisenemise töö ajal on nupul „Saadan…“ (enne oli ketas ilma tekstita).
4. Kodu kaart ja soovi lause jätavad pika nädalapäeva nagu joonisel `Main.html`; nimekirjad kasutavad reegli lühikest kuju.
5. Soovi dialoogis on selgitav lause nupu kohal ja nupp terve laiusega (enne olid kõrvuti).
6. Ligipääsu kolm valikut on ümarad valikunupud (`.p-chip.is-wrap`), kiireloomulisus ja kellaaeg `.p-seg`.
7. Eemaloleku vormis on „alates“ ja „kuni“ üksteise all: kõrvuti lõikas 375 px laius kuupäeva ära. „Järgmine kuu“ ja „See kuu“ on lingid nagu Konto all, sest need täidavad kuupäevad ega ole valik, mis jääb sisse.
8. Käsitöölise täpp on hall (`muted`) ja „muu“ täpp helehall, sest nende toonide jaoks märki ei ole. Lillepoe roosa jäi.
9. Jaluse ja päise logo on ühine `.w-logo` (jaluses varasemast veidi suurem).
10. Menüüde nimi ekraanilugejale on kolmes keeles („Peamenüü“), enne oli ainult inglise keeles.

#### Failid
`minu.html`, `assets/js/minu/dict.js`, `assets/js/minu/kodu.js` ja selle koopia `public/assets/js/minu/kodu.js`, `assets/js/minu/kodu.test.mjs`, `functions/haldus.js` (üks rida `addAwayPeriod`-is), `functions/lib/haldus-core.js` (kommentaar), `functions/test/minu-leht.test.js` (uus), `functions/test/ui-words.test.js`, `functions/test/haldus-konto.test.js`, `scripts/ui-lint.baseline.json`. `PLATVORMIPLAAN_2026.md`: EI OLE VAJA.

### Osa 2: Konto ja Telli

#### TL;DR
🎯 Konto ja Telli näevad välja nagu töölaua Konto: read, kastis väljad, ühised nupud ja lingid.
Selle pärast ei pea elanik enam otsima, kus on nupp: iga ekraan lõpeb ühe musta nupuga ja kõrvaltegevused on allajoonitud lingid.
Mis puudus: Konto alamekraanidel olid vanad kandilised kaardid teise pealkirjaga, 22 vana nuppu ja kolm käsitsi linki; Telli vormides olid tekstinupud ilma puutealata ja punane tekst vea asemel.
Mida teen: kõik nupud, lingid, väljad ja valikud saavad ühised klassid; „‹ Konto“ ja „‹ Telli“ viivad fookuse tagasi reale, kust tuldi; tekstikastiga vormide nupp on vormi lõpus, mitte ekraani alaserva kinnitatud.
Visuaalne mõju: suur. Konto alamekraanid on üheveerulised ka laiekraanil.
Mida testida: ava Konto → Hooldus ja vajuta rida; Konto → Juhised koduhoidjale → „Muuda“; Telli → mõni lisateenus → „Eraldi päeval“ → „Muu päev“.

#### Mis muutub
- **Konto nimekiri**: „Keel“ näitab keelt selle enda nimega. „Ava see kodu“ on valge nupp, „Logi välja“ on link.
- **Kokkulepe**: Rütm ja Hind on read, mida ei saa vajutada. „Kirjuta {nimi}, kui midagi muutub“ on valge nupp.
- **Olen eemal**: perioodid on read lingiga „Eemalda“, mis ütleb töö ajal „Eemaldan…“; lisamise nupp ütleb „Märgin…“.
- **Keel**: kolm rida (Eesti, English, Русский), valitul on linnuke.
- **Juhised koduhoidjale**: vaade on kaart lingiga „Muuda“; vormis on kastis väljad, lai „Salvesta“ ja link „Loobu“. „Salvestatud“ on nüüd näha (enne oli see vormi sees, mille salvestamine peitis).
- **Hooldus**: avaneb kohe, ilma „Ava/Peida“ nuputa. Rea all on valik „Kui tihti“ ja lingid „Tehtud“, „Muu kuupäev“, „Telli“, „Teeb {nimi}“, „Eemalda“. Hilinenud tähtaeg on vea tooniga.
- **Pere**: omanik ja liikmed on kaardid kastis väljadega; „Lisa inimene“ ja „Muuda“ on lingid, „Salvesta“ on lai must nupp.
- **Anna kodu üle** ja **Kustuta konto** avanevad kohe; nupud ütlevad „Saadan…“ ja „Kustutan…“; kood on suur keskel väli.
- **Telli**: „Rohkem lisateenuseid“, „Lisa teine teenus sinu kodule“ ja „Varasemad“ on lingid (plussmärk kadus). „Muu päev“ on 44 px link, kuu nooled on 48 px ikoonnupud. Iga valik ütleb ekraanilugejale, kas see on valitud.
- **Alumine riba**: Remondimees, „Muu soov“ ja tekstikastiga lisateenused lõpevad oma nupuga (lõigu 1 otsus 6). Lilled ja Koristus jätavad kujunduse alumise riba.

#### Testid
`functions/test/minu-konto-telli.test.js` (14 testi) ehitab mõlemad mallid nii, nagu brauser neid näeb, ja loeb silte: vanu klasse ega käsitsi linke ei ole (lindi enda `run()`), iga nupp kannab ühist klassi, iga valik `aria-pressed`-i, väljad on kastis, `mine-row-<pane>` ja `telli-row-<id>` on olemas, töötav nupp ütleb oma tegusõna, tekstikastiga vormis ei ole kinnitatud riba, viga on `text-err` ja `role="alert"`. `minu-leht.test.js`: eemaloleku eemaldamine märgib töötavaks ainult selle rea.

#### Osa 2 otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. Kõik Konto ja Telli veateated on vea tooniga (enne pruunid), kinnitused jäävad mustaks.
2. Tekstid: „+ Rohkem lisateenuseid“ → „Rohkem lisateenuseid“, „+ Lisa teine teenus sinu kodule“ → „Lisa teine teenus sinu kodule“, „+ Lisa oma rida“ → „Lisa oma rida“, „+ Lisa inimene“ → „Lisa inimene“. Link ei vaja plussi.
3. Uued töötavad sõnad töölaua järgi: „Kustutan…“, „Märgin…“, „Eemaldan…“.
4. Konto alamekraanid on üheveerulised ka laiekraanil (enne oli osa paane kitsas parempoolses veerus).
5. Soovitamise ekraanil on „Kopeeri“ valge nupp nagu töölaual.
6. Juhiste, Hoolduse ja Pere selgitav rida on 14 px nagu teistel Konto ekraanidel (enne 12 px).
7. Spetsialisti ühendamise vormis on must „Ühenda koduga ja saada“ esimene ja valge „Loobu“ teine.

#### Failid
`assets/js/minu/minu.js`, `assets/js/minu/telli.js`, `functions/test/minu-konto-telli.test.js` (uus); `minu.html` ja `dict.js` saavad `awayRemoving` ja sõna „Eemaldan…“.

### Lõigu 3 ülevaatus (3.12.2026)
Kolm ülevaatajat (korrektsus ja andmed; kujundus ja keeled; testid ja live'i minek). Tõsist viga ei leitud. Parandatud:
- Aja muutmise aken ei näita enam abifunktsiooni ingliskeelset veateadet; vigane kuupäev jätab koha tühjaks ega võta kaarti maha; hoolduse kuu on Tallinna kuu, olgu telefon mis ajavööndis tahes.
- Kolmes dialoogis (soovi vestlus, „Paku teist aega“, aja muutmine) on must nupp ees ja valge taga, nagu töölaual ja Kodu kaardil. Aja muutmise aken tõuseb telefonis alt nagu teised kolm.
- „Terve järgmine kuu“ ja „Selle kuu lõpuni“ on mõlemal ekraanil lingid (otsus 7).
- Kodu kaardi pealkiri algab suure tähega („Teisipäev, 8. detsember“).
- Teavituste pakkumine ei ole enam alamekraanil tagasinupu kohal (sama mis töölaual).
- Pere e-posti väljal pole eestikeelset näidist.
- Kodu üleandmine, pere salvestamine ja pakutud ajaga nõustumine ütlevad katkenud ühenduse korral „Ühendust ei ole…“.
- Testid: 429 kolmes käsitsi kirjutatud kohas, serveri oma lause 429 vastuses, tänane päev kuupäeva kujus, eemaloleku eemaldamise keeldumine lugeja keeles, elaniku eemaloleku marsruut on testis nimega kinni.

Lahti (Marko):
- Lilled ja Koristus (lilledega) hoiavad alumist kinnitatud riba, kuigi ekraanil võib olla tooni tekstiväli. Reegel ütleb, et väljadega ekraanil riba kinnitatud ei ole.
- Ajad ekraanil võib korraga olla kaks või kolm musta nuppu („Telli koristus“, „Märgi eemalolek“, „Jätka“); Telli ekraanil kaks, kui spetsialisti vorm on lahti.
- „Anna üle“ ütleb töö ajal „Saadan…“; „Paku teine päev“ ja „Paku teist aega“ on eri käändes; inglise keeles on eemaloleku nupp „Save the away dates“, töö ajal „Marking…“.
- Jaluse logo on nüüd 30 px (telefonis 24 px), enne 18 px.
- Serveri viis ingliskeelset vaikelauset („Inactive home“, „Invalid category“, „Unknown service“, „Invalid preferredDate“, „Unknown action“) pääsevad veel ekraanile; need olid nii ka enne.

## Lõik 4: lunasta, äpi kestad ja vanade klasside lõpp

### TL;DR
🎯 Sisenemine näeb igal pool välja ühtemoodi ja vanu nuppe ei ole enam üheski failis.
Selle pärast ei pea koduhoidja ega elanik enam nägema „Kood ei sobi“, kui tegelikult on katseid liiga palju või ühendus kadunud.
Mis puudus: kestades `/app` ja `/too` olid kolm keelenuppu ET/EN/RU ja vanad nupuklassid, 429 vastus ja katkenud ühendus andsid vale teate; lunastamisel olid kolm keelenuppu ja käsitsi lingid; `kaart.html` ja `404.html` hoidsid vanu nuppe elus.
Mida teen: kestad ja lunasta saavad ühe keelenupu, ühised nupud ja lingid, õiged veateated; `kaart.html` ja `404.html` saavad veebilehe nupud; seejärel kustutan vanad definitsioonid.
Visuaalne mõju: väike. Kestas on „Hiljem“ valge 48 px nupp, veatekst on vea tooniga, keelenupp näitab „Eesti“.
Mida testida: ava /too väljalogituna, vajuta „Eesti“ ja vali English; ava /lunasta ja tee sama.

### Mis muutub
- **Kestad** (`public/app.html`, `public/too.html`, `public/app-shell.css`, `public/app.js`): üks keelenupp avab kolm rida, valik sulgeb need ja fookus läheb nupule tagasi. `.p-btn` → `.p-go`, `.p-btn-2` → `.p-go-2`, `.link` → `.p-link`, samade mõõtudega mis `main.css`-is. Veatekst on vea tooniga ja `role="alert"`. 429 vastus ütleb „Liiga palju katseid…“, katkenud ühendus „Ühendust ei ole…“; serveri oma kolmekeelne lause jääb. Töötav nupp ütleb „Saadan…“ ja „Kontrollin…“ (enne ilma punktideta, vene keeles teise sõnaga).
- **Teenusetöötaja** (`public/sw.js`): vahemälu nimi `v14` → `v15`, et paigaldatud äpp võtaks uue kesta. Vana vahemälus kest töötab uue skriptiga edasi (skript ei eelda uut keelenuppu).
- **Lunasta**: üks keelenupp nagu töölaua sisenemisel; kaheksa käsitsi linki on `.p-link` või lause sees `.p-text-link`; „Sisesta teine kood“ on nüüd allajoonitud link nagu teised. Ühenduse veateade on sama mis mõlemas äpis.
- **`kaart.html`, `404.html`**: kolm `.p-btn`-i on veebilehe `.w-btn` ja päise `.w-nv w-login`; 404 logo on `.w-logo`.
- **Vanad definitsioonid**: `main.css`-ist kaovad `.p-btn`, `.p-btn-wrap`, `.p-btn-2`, `.p-btn-sm`, `.p-cta` ja `.p-sheet-btn`. Lindi loendurid `oldControl`, `oldField`, `handLink`, `handLogo` ja `smallIcon` on kõigis failides nullis.

### Testid
`functions/test/kest.test.js` käivitab `public/app.js` päris märgistuse id-de peal: üks keelenupp mõlemas kestas (avamine, valik, fookus, ekraan vahetab keelt), 429 mõlemas sammus, katkenud ühendus mõlemas sammus, serveri oma lause lugeja keeles, õige kood viib õigesse äppi, nupuklassid ja vea toon, kaks kesta erinevad ainult töölaua nime poolest. Lunasta: üks keelenupp, ühised lingid, ühenduse teade on sama mis elaniku äpis.

### Otsused (Claude 3.12.2026, Marko vaatab lõpus üle)
1. Kesta „Hiljem“ on valge 48 px nupp nagu igal pool (enne musta raamiga 56 px).
2. Kesta ülaosas jääb silt „SUKODA“ / „Töölaud“. Kujunduses `Sisene.html` on seal logo; logo võtaks `/too` ekraanilt sõna „Töölaud“. Küsimus Markole.
3. Lunasta ühenduse teade on „Ühendust ei ole. Kontrolli võrku ja proovi uuesti.“ (enne „Ühendus katkes. Proovi uuesti.“).
4. `404.html` päise „Sisene“ on veebilehe nupp nagu avalehel ja telefonis peidus, nagu algselt mõeldud (vana klass pidi selle telefonis peitma, aga ei peitnud, ja päis oli 390 px laiuses täis). Telefonis viib edasi link „Minu kodu“.
5. `kaart.html` ja `404.html` kasutavad veebilehe nuppu `.w-btn`, mitte äpi `.p-go`-d, sest need on veebilehed.

### Failid
`lunasta.html`, `public/app.html`, `public/too.html`, `public/app.js`, `public/app-shell.css`, `public/sw.js`, `kaart.html`, `404.html`, `assets/css/main.css`, `functions/test/kest.test.js` (uus), `scripts/ui-lint.baseline.json`, `.cursor/rules/portal-html.mdc` (vanade klasside loend), `PLATVORMIPLAAN_2026.md` rida 222 (üks hääl on `.p-go`, mitte `.p-btn`).

### Lõigu 4 ülevaatus (3.12.2026)
Samad kolm ülevaatajat. Parandatud: kesta link saab klaviatuuriga liikudes sama fookusraami nagu nupud; kaks uut testi (429 koos serveri oma lausega jätab lause alles; vahemälust tulnud eilne kest käivitub tänase skriptiga). Vanad nupuklassid on `main.css`-ist kustutatud ning reeglifail, `PLATVORMIPLAAN_2026.md` rida 222 ja oskus `design-visual-review` nimetavad ainult uusi.

Lahti (Marko): kesta ülaosa silt või logo (otsus 2); lunasta ütleb serveri põhjuseta keeldumise korral „Ühendust ei ole…“; lunasta „Ava oma kodu“ ütleb töö ajal „Saadan…“.

## Otsused

Marko vastas 3.12.2026:
1. **Reeglid koos tekstidega on kinnitatud.** Reeglid ja sõnade tabel lähevad faili `portal-html.mdc`. Muutuvad tekstid on „Salvesta“ (objektiga salvestusnuppude asemel), „Salvestatud“ (teate „Tööaeg on salvestatud.“ asemel), „Paku teist aega“, inglise „Suggest another time“ ja vene „Отмечаю…“. Uued tekstid on „Kopeeri“, „Kustutan…“, „Saada uus kood“ ja kolleegi kopeerimise teade; `netFail` oli juba olemas. Põhjus: sama tegevus kannab kõikjal sama sõna.
2. **Kuupäevad on nagu kujunduses.** „Täna 10:00“, „Homme 10:00“, „R 11. detsember 14:00“, aasta ainult siis, kui see ei ole käesolev; ajalugu ja dokumendid „14. märts 2026“. Reegel „12.03.2026“ kaob. Abifunktsioonid tulevad lõigus 2.
3. **Stiil enne P2-te.** Lõik 1 tuleb kohe ja „Saada uus kood“ tuleb selle sisse. P2 kiired parandused ja paketi nimed tulevad kohe järel.
4. **„Hinnas sees“ kolm lahtist asja parandatakse kõik** (kirjas plaanis `2026-12-02-hinnas-sees.md`). See on eraldi lõik, mitte stiili osa.

### Lõigu 1 ülevaatuse otsused

Marko kinnitas 3.12.2026 kõik kümme soovitust. Reeglid (`portal-html.mdc`) muutusid kohe, koodi muudavad lõigud 2 ja 3.

1. **Töötav sõna on ainult vajutatud paketinupul.** Makselehe avamisel ütleb nupp „Avan…“, paketi vahetamisel „Vahetan…“ ja jätkamisel „Jätkan…“. Kõik paketinupud on lukus, kuni makseleht avaneb, ja makselehelt tagasi tulles saab neid jälle vajutada. Praegu ütlevad kõik nupud „…“ ja vabanevad enne, kui makseleht avaneb, nii et saab avada teise makse. Lõik 2.
2. **Konto loendi Paketi rida ütleb „makse ei õnnestunud, proovime uuesti“, kui makse ebaõnnestus (`past_due`), ja ainult siis.** Lõik 1 jättis selle lause ainult Paketi vaatesse. Lõik 2.
3. **Inglise keeles on aja pakkumine „Suggest“, mitte „Offer“:** „Suggest: {when}“, „Suggest anyway“, „Suggested: {when}“ jne. Teenuste kohta jääb „the services you offer“. Töölaud ja serveri kolm lauset (`functions/haldus.js:4668, 6168`, `functions/push.js:95`) muutuvad lõigus 2, elaniku äpp (`kodu.js:25–26`) lõigus 3.
4. **Ühenduse ja salvestamise veateade on mõlemas äpis sama:** en „No connection. Check the network and try again.“ ja „Saving did not work. Try again.“, ru «Сохранить не удалось. Попробуйте снова.». Töölaua `saveFailed` muutub lõigus 2 ja elaniku `netFail` lõigus 3. Siis tulevad mõlemad ka sõnade testi.
5. **Visiidi tühistamise aknas on loobumise nupp inglise keeles „Keep the visit“ ja vene keeles «Оставить визит»,** sest muidu oleks aknas kaks „Cancel“-it. Eesti keeles jääb „Loobu“. Töölaud lõigus 2, elanik lõigus 3.
6. **Kujunduse alumine nupuriba on lubatud kleepuva ribana** (`Visiit`, `Soovita`, `LisaKlient`, `Sisene`). Vormis, kus on väljad, ei ole riba ekraani alaserva kinnitatud (`position: fixed`), sest iOS-i klaviatuur katab selle. Riba tuleb koos oma ekraaniga lõikudes 2 ja 3.
7. **Lõplik kustutamine on „Kustuta lõplikult“** (en „Delete for good“, ru «Удалить окончательно»), nagu mõlemas äpis juba on. Sõna on nüüd reegli tabelis ja sõnade testis.
8. **Lüliti „Võtan uusi kliente“ salvestab ainult iseennast ja „‹ Konto“ jätab tööaja vormi salvestamata muudatused kõrvale.** Vorm avaneb järgmisel korral salvestatud seisuga. Praegu salvestab lüliti kogu vormi, ka muudatused, millest tegija tagasi minnes loobus. Lõik 2.
9. **Liiga paljude katsete korral (HTTP 429) ütleb töölaud „Liiga palju katseid. Proovi mõne minuti pärast uuesti.“** nagu lunastamisel (`errMany`). Lõik 2.
10. **Töötav „Eemalda“ ütleb „Eemaldan…“.** Lõik 2.

### Lõigu 2a otsused

Marko vastas 3.12.2026 kõigile neljale küsimusele soovitatud variandiga:
1. **Tabeli „Tekstid“ tekstid on kinnitatud**, ka „Vahetan…“ tasuta paketile minekul ja vene «Смена тарифа…».
2. **Makseveaga Konto paketi real on ainult lause „Makse ei õnnestunud, proovime uuesti“, hallina** nagu iga rea väärtus. Põhjus: reegel ja lühike rida.
3. **„Teenused ja hinnad“ ning liitumise hinnasamm jätavad lahkudes salvestamata muudatused kõrvale nagu Tööaeg.** Põhjus: see on sama vorm, nii et muidu salvestaks Tööaja „Salvesta“ või lüliti ka hinnad, millest koduhoidja loobus.
4. **Konto kaheksa serveri veateadet saavad inglise ja vene teksti 2a-s** teise tabeli järgi. Elanik näeb eemaloleku vigu lõiguni 3 eesti keeles nagu praegu.

## Väljaspool skoopi

- Veebilehed (`index.html`, `koduomanikule.html`, `kaart.html`) ja `admin.html` jäävad oma kujundusega. `kaart.html` ja `404.html` vahetavad lõigus 4 ainult oma kolm `.p-btn`-i.
- Haru `claude/wizardly-mendel-e12847` (PR #2) muudab `PLATVORMIPLAAN_2026.md:222`, kus üks hääl on „`.p-h` / `.eyebrow` / `.p-btn`“. Pärast lõiku 1 on plaan ja reeglifail selles reas vastuolus. Rea 222 parandan pärast haru liitmist, et vältida konflikti. Haru lisab ka oskuse `design-visual-review`, mille `probe.js:10–14, 152` tunneb ainult `.p-btn`, `.p-btn-2` ja `.p-go` klasse. Kes liidab teisena, lisab sinna `.p-go-2`, `.p-link` ja `.p-icon-btn`.
- Standardi punkt „≤ 3 font sizes“ ja kujunduse suurused 16, 15, 14 ja 11 px lähevad lahku. Reegel loeb käsitsi valitud suurusi, klassi oma suurus on kujunduse otsus.
- Kirjade kuupäevad (`formatWhen` failis `functions/haldus.js`) viin kooskõlla pärast kuupäevaotsust, eraldi muudatusena.
- Konto rida „Teavitused“ (kujunduses „Teavitused · Sees“) vajab oma plaani, sest töölaual pole praegu teavituste seadeid.

## Järeltöö pärast lõiku 4 (3.12.2026, Marko: „tee kõik korda“, soovitatud variandid)

Tehtud, igaüks testiga:
- **Töösõnad.** „Anna üle“ ütleb töö ajal „Annan üle…“, lunastamise „Ava oma kodu“ ütleb „Avan…“. Inglise keeles on eemaloleku nupp „Mark the away dates“, töö ajal „Marking…“.
- **Üks sõna ühele tegevusele.** „Paku teine päev“ on nüüd „Paku teist aega“ (Kodu kaart ja selle lause); sõnade testis on see võti kirjas.
- **Üks must nupp.** Ajad-lehel on must ainult „Telli koristus“; eemaloleku märkimine ja püsikoristuse jätkamine on `.p-go-2`.
- **Serveri ingliskeelsed vaikelaused** („Inactive home“, „Invalid category“, „Unknown service“, „Invalid preferredDate“, „Unknown action“) ei jõua ekraanile: `errText` jätab need välja ja ekraan ütleb oma lause.
- **Lunasta** ütleb põhjuseta keeldumise korral „Kodu avamine ei õnnestunud. Proovi uuesti.“, mitte „Ühendust ei ole“.
- **Kasutamata funktsioonid** `addonText`, `ctaLabel`, `needGroups`, `attention`, `quickActions`, `categoryBlurb`, `getStatusColor` on elaniku lehelt kustutatud.
- **Kestad.** `/app` ja `/too` algavad logoga (`.w-logo`), töölaua kest ütleb selle all „Töölaud“. Logo, pealkirja ja nuppude kirjakaalud (300, 500) on kirjas samade failide peal, mida kest juba laeb. Igal ladina kirjakaalul on kirillitsa paar, et vene tekst ei langeks süsteemi kirja. Kesta vahemälu on `sukoda-shell-v17` ja test nõuab uut nime iga kord, kui kesta fail muutub.
- **404 ja kaardi leht** kasutavad avalehe ühte keelenuppu (`.w-lang`); kaardi lehel, kus nupp on lehe lõpus, avaneb valik üles (`.is-up`).
- **Töölaua teated.** Visiidi lisamine ilma teavituseta ütleb „Visiit on lisatud.“; eemalolek, millele visiite ei langenud, ütleb „Eemalolek on kirjas. Visiite neil päevadel ei olnud.“.

Jäi lahti, koos põhjusega:
- **Lillede ja Koristuse alumine riba** on endiselt `position: fixed`, kuigi ekraanil võib olla tooni tekstiväli. Kleepuvaks muutmine nihutab tellimise ekraani paigutust telefonis ja laial ekraanil ning vajab oma brauserikontrolli; seda ei tehtud teiste paranduste sabas.
- **Telli lehe spetsialistide kataloog** ei teki kunagi (`expandableCategories` loeb massiivi nagu objekti ja kaartidel on väli `services`, mitte `categories`). Parandus lülitaks sisse ekraani, mida keegi pole näinud: see on Marko otsus.
- **Stripe'i makselehe küsimused** lõigust 2a (kaardi uuendamine makseveaga, makselehe keel, paketi nimi inglise ja vene keeles) on raha ja jäävad Markole.
- **Lillepoe väli** kirjutatakse kodule ka siis, kui lillede linnuke on maas, ja tühjaks tehtud „Märkus poele“ ei salvestu: mõlemad muudavad, mida pood näeb, ja jäävad Markole.
- Graafiku väljalülitamise teade ütleb „klient sai teate“ ka siis, kui kirja ei läinud; kliendi kaardi järgmised visiidid on vana kaardi kujul; viiel väljal on kohatäitetekst ilma sildita; vene kuu väljavõtte real on nimele vähe ruumi.
- Elaniku lehel on veel kasutamata `awaitingRequests`, `serviceIcon`, `openAddonChooser` oma aknaga ja üheksa sõnastiku võtit.
- Elanikul ei ole visiidi tühistamise akent; päise silt foto peal ja lillepoe roosa täpp ei ole tokenid.

## Järeltöö 2 (3.12.2026, Marko: „tee korda kõik“)

Tehtud, igaüks testiga:
- **Koduhoidja enda klient ei näe kaardimakse juttu.** Koristuse ekraani nupp ütleb „Kinnita aeg“, mitte „Maksa 140 €“, ja soovi aknas ei ole rida „Enne tööd maksta …“. Server ei võtnud sellelt kodult kaardimakset ka enne; nüüd ei luba seda ka ekraan (§3.3). SUKODA kaudu tulnud kodul on makse sõnad alles.
- **Telli lehe spetsialistide kataloog on eemaldatud.** See ei tekkinud kunagi (kood luges valet välja) ja koduhoidjate otsingut ei avata enne juristi vastust (`PLATVORMIPLAAN_2026.md` §3, otsus 2.12.2026). Server ei saada enam teiste koduhoidjate kaarte iga kodu vastuses. Kui otsing avatakse, tuleb jaotis „Lisa teine teenus sinu kodule“ tagasi omaette tööna; serveri ühendamise otspunktid on alles. Lause „Selle teenuse jaoks ei ole sinu kodul veel spetsialisti.“ ei saada enam inimest nimekirja, mida ei ole.
- **Kasutamata kood on elaniku lehelt väljas:** 42 funktsiooni ja välja (koos kataloogi omadega), lisateenuse valiku aken, mida ükski nupp ei avanud, ja 38 sõnastiku võtit. Kaks testi hoiavad seda: lehe igal funktsioonil on kasutaja ja iga funktsioon, mida mall kutsub, on lehel olemas.
- **Lillepoe salvestus.** Linnukeseta salvestus ei kirjuta kodule lillepoodi. Tühjaks tehtud „Märkus poele“ salvestub tühjana.
- **Graafiku teade.** Server ütleb, kas kiri läks (`notified`). Kui ühtegi visiiti ette ei jäänud ja kirja ei läinud, ütleb töölaud „Graafik on salvestatud: 0 uut aega, 3 eemaldatud.“ ilma lauseta „Klient sai teate“.
- **Lillede ja Koristuse alumine riba** on kleepuv (`.p-order-bar.is-flow`), mitte ekraani külge kinnitatud. Kui vorm mahub ekraanile, lõpetab riba vormi; kui vorm on pikem, püsib riba all nähtaval. Töölaua kolm riba jäid nagu olid.
- **Siltideta väljad:** läbivaatus ei leidnud enam ühtegi välja, millel oleks ainult kohatäitetekst.

Jäi lahti, koos põhjusega:
- **Partneri lõpphind SUKODA kodus** ootab Marko otsust; praegu selliseid kodusid ei ole.
- **Stripe'i makselehe kolm küsimust** (lõik 2a) puudutavad ainult koduhoidja tasulist paketti. Tasuta paketis ja koduhoidja enda kliendil makselehte ei ole. Küsimused ootavad, kuni keegi tasulise paketi võtab.
- Töölaua lüliti „Võtan uusi kliente“, lillepoe side ja vanad kujunduse kohad: lahendatud 4.12.2026, vt „Järeltöö 3“.
- Elanikul ei ole visiidi tühistamise akent: see on uus võimalus, mitte viga.
- `logoutAllDevices` on elaniku lehel kasutamata, aga serveris on selle otspunkt olemas; jäi alles, sest see on sisselogimise osa.

## Järeltöö 3 (4.12.2026, Marko otsused)

Tehtud, igaüks testiga:
- **Lüliti „Võtan uusi kliente“ on töölaualt väljas**, kuni koduhoidjate otsingut ei ole (Marko: „võtame lüliti välja niikaua, kui seda ei ole“). Koos sellega läksid Konto rida, tööaja vormi linnuke vihjega „Nähtav sinu piirkonna peredele“ ja tutvustuse väli. Salvestatud väärtused (`openForNewClients`, `bio`) jäävad alles ja käivad tööaja salvestusega kaasa, nii et otsingu avamisel on need olemas.
- **Lillede väljalülitamine kustutab kodu sideme lillepoega** (Marko: „kui lilled ära, siis ka ühendus kasutajal ära“). Server kustutab kodult välja `floristId`. Elaniku lillesoov läheb poele ainult siis, kui tema kodu on poega seotud; muidu saab soovi koduhoidja, kes lilled toob. Koduhoidja vaikimisi pood (`defaultFloristId`) on tema enda tarnija: see täidab töölaua vormis poe valiku, aga ei suuna enam elaniku soove ega paista elaniku rakenduses. Sideme lõikab ainult lüliti väljalülitamine (koos sellega kustuvad `floristName` ja `connectedProviders.flowers`): pood, mille elanik või SUKODA on sidunud koduga, kus püsililli ei ole, jääb alles ja puutumata vormi „Salvesta“ ei saada midagi. Lillede vormi kaks veateadet on nüüd kolmes keeles.
- **Visiit kalendri päeval ja kliendi kaardil on sama rida nagu „Hiljem täna“:** kellaaeg, nimi, töö ja selle all lingid „Tehtud“ (kui aeg on möödas), „Muuda aega“ ja „Tühista“. HTML-stringina joonistatud vana kaart (`visitCard`) on kustutatud. Visiidi lõpuaega rida enam ei näita; see on aja muutmise vormis.
- **Täna-lehe kaks kasti** („Märkimata visiidid“ ja tühja päeva teade) on ümarate nurkadega valged kaardid (`.p-sheet`) nagu mujal ja kalendri päeva pealkiri on jaotise pealkiri (`.p-h`).
- **Tööd-lehe lingid „Lisa visiit“ ja „Kalender“** on üks rühm lehe lõpus. Enne jooksid need kokku, kui homseid visiite ei olnud (Marko leid 4.12.2026).
- **Kuu kokkuvõtte rida:** summa ja „Märgi arve saadetuks“ saavad kõige rohkem poole reast, nii et pikk venekeelne silt murdub kahele reale ja kliendi nimi jääb loetavaks.
- **Kaks värvi on tokenid:** silt kodu foto peal (`.eyebrow.is-light`; Tailwindi värv `.eyebrow` peal ei mõjunud ja silt oli tumedal fotol hall) ja lillepoe täpp (`bg-accent-light`).

Kontroll: `npm run check`; emulaatoris läks sama kodu lillesoov enne väljalülitamist poele ja pärast koduhoidjale, kodult kadus `floristId`, elaniku rakendus poodi enam ei näidanud ja teine „Salvesta“ ei saatnud midagi; brauseris 390 px laiuses vaadati üle kalendri päev, kliendi kaart ja kuu rida eesti ja vene keeles. Kõik pandi tagasi.

Jäi lahti:
- **Poe pooleli tööd sideme lõikamisel.** Kui poel on selle kodu avatud soov või kinnitatud visiit ja koduhoidja lülitab lilled välja, jäävad need poe nimele, aga pood ei saa neid enam töölaual avada. Kas need tühistada, anda koduhoidjale või keelata väljalülitamine, kuni need on lahti, on Marko otsus. Praegu ühelgi poel töölauda kasutusel ei ole.
- Visiidi vaatest (Täna → visiit) ei saa aega muuta ega visiiti tühistada; seda saab kalendrist ja kliendi kaardilt.

## Järeltöö 4 (4.12.2026, Marko: „peaks ära jääma jah, sest see on ju koduhooldaja moodul“)

Reegel: **püsililled on sees ainult siis, kui kodu on lillepoega seotud** (`core.standingFlowers`: `flowers.auto` ja `floristId` koos).

- **Automaattellimus** (`sendFlowerOrders`) tellib ainult koduga seotud poest. Koduhoidja vaikimisi pood täidab tema vormi, aga ei telli kodule, mille küljest pood on ära võetud. Töölaud näitab sama seisu, mida tellimus loeb.
- **Elanik ei saa püsilillede poodi kodu küljest eemaldada:** tegijate nimekirjas ei ole lillepoe real linki „Eemalda“ ja server keeldub. Enne sai elanik poe eemaldada, aga tellimus läks vaikimisi poe kaudu ikka edasi; uue reegliga oleksid lilled vaikselt ära jäänud. Kui püsililli ei ole, saab elanik koduga seotud poe eemaldada nagu enne.
- **Iga tee, mis poe kodu küljest võtab, lülitab ka püsililled välja** (`flowers.auto: false`): pood lõpetab kliendi ise, pood kustutab konto, esimese soovi tagasilükkamine vabastab koha, SUKODA haldus tühjendab välja „Lillepood“. Nii ei hakka hiljem seotud pood iseenesest tellimusi saama.
- Töölaua kodu rida nimetab ainult poodi, kuhu tellimus läheb. Uue kliendi lisamisel koos lilledega valitakse koduhoidja enda pood või nimekirja ainus pood, mitte juhuslik pood jagatud nimekirjast.

Kontroll: `npm run check`; emulaatoris jooksis päris töö kahe koduga (seotud kodu visiit telliti poest, sidumata kodu oma mitte, kordus ei saatnud midagi) ja päris otspunktid (püsililledega kodu elanik ei näe „Eemalda“ ja server keeldub; ilma püsililledeta kodul eemaldamine töötab; kui pood lõpetab kliendi, on side kadunud ja lilled andmetes väljas). Kõik pandi tagasi.

Jäi lahti:
- **Koduhoidja ei saa teadet**, kui pood ise kliendi lõpetab või konto kustutab; tema töölaual on siis kodu real „Lilled ei kuulu teenusesse“. Kas talle saata kiri, on Marko otsus (kes saab kirja).
- **Lillede seadistamine ei ole koduhoidjale piisavalt selge** (Marko küsimus 4.12.2026): poodi ei saa ise lisada ja tühja nimekirja korral on vorm tupik; ekraan ei ütle, et pood saab tellimuse e-kirjaga ja klient koopia; seadistus on ainult kodu kaardil. Vajab oma plaani.

## Järeltöö 5 (8.12.2026, Marko: „koduhoidja ju ainult toimetab lilledega“)

Reegel: **kodu, kus on koduhoidja püsililled, ei ole lillepoe klient** (`core.flowerSupplierOnly`). Pood on seal koduhoidja tarnija ja saab tellimuse e-kirjaga.

- **Poe töölaual sellist kodu ei ole:** seda ei ole lehel „Kodud“ ega visiidi lisamise valikus, kodu kaarti ei saa avada ja linki „Lõpeta koostöö“ selle kodu kohta ei teki. Server keeldub ka käsitsi tehtud päringust (koostöö lõpetamine, kaardi muutmine, visiidi lisamine).
- **Poe paketi kodude arv neid kodusid ei loe.** Muidu täituks poe pakett kodudega, mida ta ei näe.
- Reegel kehtib ka siis, kui pere sidus poe koduga enne ise. Sama ütleb 4.12.2026 reegel: püsilillede ajal ei saa elanik poodi eemaldada ja lillede väljalülitamine võtab sideme ära.
- **Samaks jäi:** kodu, mille pood ise lisas, kodu, kus püsililli ei ole, ja kodu, kuhu koduhoidjat enam ei ole jäänud (seal peab pood saama ise lahkuda). Need on poe töölaual nagu enne ja pood saab seal koostöö lõpetada. Sama link jääb ka teistele tegijatele (remondimees, lapsehoidja jt).
- Soov või visiit, mis poel sellises kodus juba on, jääb tema töölauale ja ta saab sellele vastata. Kui pood konto kustutab, lülituvad püsililled välja nagu enne.

Kontroll: `npm run check`; emulaatoris päris otspunktid koduhoidja, poe ja nelja koduga (pood ei näe püsilillede kodusid ega saa neid lõpetada, kaks korda küsides sama vastus, kodu andmed ei muutunud; ilma püsililledeta kodu ja koduhoidjata kodu on poel alles ja ta saab need lõpetada; koduhoidjal on tema kolm kodu; lillede väljalülitamine võtab sideme ära). Kõik pandi tagasi.

Jäi lahti:
- Kui pood tahab pere, kelle kodu ta koduhoidja kaudu varustab, ka enda kliendiks lisada, ütleb töölaud „kodu on juba sinu juures“, kuigi nimekirjas seda ei ole. Juhtub ainult siis, kui pood hakkab töölaual oma kliente pidama.

## Järeltöö 6 (8.12.2026, Marko: „keegi ei peaks vastama ka kuskil midagi“)

Reegel: **püsililledega kodus ei lähe elaniku lillesoov poele.** Soov tuleb koduhoidjale samamoodi nagu kodus, kus poodi ei ole (kui ta lilli lisana pakub); muidu lilli tellida ei saa. Pood ei saa soovi ega kirja ja tal ei ole töölaual millelegi vastata.

- Elanik ei saa püsilillede poodi ka teise vastu vahetada (server keeldub, nagu eemaldamisel).
- Samaks jäi: pood, mis on koduga seotud ilma püsililledeta, saab selle kodu soovi nagu enne.

Kontroll: `npm run check`; emulaatoris päris otspunktid (püsililledega kodu elanik saab lilli küsida, soov ja kiri lähevad koduhoidjale, poe töölaual soovi ei ole; ilma püsililledeta seotud pood saab soovi nagu enne). Kõik pandi tagasi.

Jäi lahti:
- Kui elanik küsib püsililledega kodus koristuspäevaks lisakimbu ja koduhoidja kinnitab, saab koduhoidja kaks kirja: „Kimp on poest tellitud“ (püsikimp) ja „Osta kimp“ (lisasoov). Poele läheb üks tellimus. Kas lisasoov asendab püsikimbu või tuleb lisaks, on Marko otsus.
- Elaniku tegijate nimekirjas on püsilillede pood endiselt real „Lilled“ koos kontaktidega (4.12.2026 otsus: ilma lingita „Eemalda“).
- Kui koduhoidja lisab püsililledega kodule käsitsi lillevisiidi, läheb poele selle päeva kohta teine tellimuse rida. Oli nii ka enne.
- Soov, mis mõnel poel enne seda muudatust juba lahti oli, jääb tema töölauale.

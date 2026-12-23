# SUKODA rakendus App Store'is ja Google Plays

## TL;DR
🎯 Üks rakendus „SUKODA“ iOS-ile ja Androidile. See teeb kõike, mida veeb, ja kasutab sama serverit.
Selle pärast ei pea koduhoidja enam töölauda avaekraanile lisama, e-kirjast linki otsima ega iga 90 päeva järel uuesti sisenema: töölaud on telefonis, sessioon pikeneb iga avamisega ja teade avab õige kaardi.
Mis puudub või on katki: rakendust pole. Serveris puudub ülevaatuskonto ja kiri paketi piiril. Pere omanikul on üks sessioon kodu kohta, nii et iga uus sisenemine või kirjalink logib teised seadmed välja.
Mida teen: ehitan rakenduse üheksas lõigus: kest ja sisenemine, server poodide jaoks, töölaud kolmes osas, pere rakendus kahes osas, teated ja lingid ning lõpuks poed. Iga lõik jõuab `main`'i eraldi ja veeb ei muutu.
Visuaalne mõju: rakendus näeb välja nagu veeb telefonis: samad värvid, Cormorant ja Inter, alumine riba, üks must nupp ekraanil. Veebis ei muutu midagi.
Mida testida: lõik 1 – ava rakendus, sisene e-posti ja koodiga (kaks puudet). Koduhoidja näeb töölauda, pere oma kodu. Pärast sulgemist ja uuesti avamist oled sees, Konto → Keel muudab ka kirjade keele, „Logi välja“ viib sisenemise juurde.
Otsused tegi Marko 10.12.2026, need on jaotises „Otsused“.

## Lähtekoht

- Tehnika ja rakenduste arv otsustati 2.12.2026: Flutter, üks rakendus, roll tuleb sisenemisest (plaani §10.5, `docs/plaanid/2026-12-02-500-koduhoidjat.md`).
- 10.12.2026: App Store'is avaldame sõbra Apple'i arendajakonto alt ja kanname hiljem Epic Ship OÜ kontole üle. Esimene poeversioon teeb kõike, mida veeb. Google Play konto on Epic Ship OÜ organisatsiooni konto, nii et 14 päeva suletud testi pole vaja.
- Plaani §0.8 ja §9 ütlevad veel „ei App Store'i äppi“. §10.5 on hilisem otsus ja kehtib. Märgin selle lõigus 1 mõlemasse kohta.
- §10.5 ütleb „null äriloogika dubleerimist“. Äriloogika (graafik, hinnad, õigused, kirjad) jääb serverisse. Veebis on aga ka kliendi poolel natuke loogikat, mis otsustab, mida ekraan näitab: esimene keel, lühike aadress, pere „järgmine asi“ (`pickNextThing`) ja kuupäevade kuju. Rakendus kopeerib need Darti. Iga koopia jookseb samade juhtumite tabeli vastu kui veebi test (`functions/test/fixtures/<nimi>.json`), nii et koopiad ei saa lahku minna.

## Mida ülekanne nõuab

**Muutus 23.12.2026:** Epic Ship OÜ sai oma Apple'i arendajakonto ja rakendus on sellel algusest peale. Ülekannet, sõbra kontot ega nõusoleku kirja ei ole vaja. Allpool on varasem kaalutlus.

Ülekanne Epic Shipile saab toimuda alles pärast esimest avaldamist. Et see õnnestuks, peame kinni neljast reeglist:
- **Bundle ID on algusest lõplik:** `ee.sukoda.app` iOS-is ja Androidis. Ülekandel see ei muutu.
- **Rakendus ei kasuta midagi, mis on seotud sõbra meeskonnaga:** iCloud, App Groups, Apple Pay, Wallet ega Apple'iga sisselogimine. Kasutame ainult teateid (APNs) ja universaalseid linke.
- **Ülekande hetkel:** TestFlight on välja lülitatud, ehitused ja testijad eemaldatud, rakendus ei ole ülevaatusel ja Epic Shipi organisatsiooni konto lepingud on kinnitatud.
- **Pärast ülekannet:** uus APNs-võti Firebase'is ja uus Team ID failis `apple-app-site-association`. Mõlemad Team ID-d lisame faili juba enne ülekannet, sest Apple hoiab faili vahemälus. Keychaini tunnus muutub koos Team ID-ga, nii et iga iOS-i kasutaja siseneb pärast ülekannet ühe korra uuesti.

Poes näidatakse müüjana sõpra ja ELis ka tema aadressi, telefoni ja e-posti. Apple'i reegel 5.2.1 ootab, et rakenduse esitab õiguste omanik või see, kellele need on litsentsitud. Enne esimest esitamist on vaja Epic Ship OÜ kirja sõbrale, et ta tohib SUKODA-t avaldada. Apple võib seda küsida (5.2.2). Kui sõbra konto on isiku konto, on veel üks risk: reegel 5.1.1(ix) ootab tundlike andmetega rakenduselt juriidilist isikut, ja uksekoodid võivad selleks lugeda. Epic Shipil on Google Play organisatsiooni konto jaoks D-U-N-S number juba olemas, nii et Epic Shipi Apple'i kontoga saab alustada kohe, paralleelselt.

## Lõigud

| # | Lõik | Vajab | Tulemus |
|---|---|---|---|
| 1 | **Kest ja sisenemine** ✅ 10.12.2026 | – | Kaust `mobile/`, välimus, kolm keelt, API klient päisega `X-Sukoda-App`, e-post → kood → töölaud või kodu, sessioon püsib ja pikeneb, keel serverisse, „Logi välja“, CI-töö |
| 2 | **Server poodide jaoks** ✅ 10.12.2026 | – | Pere omaniku sessioon seadme kohta ja pere väljalogimine, ülevaatuskonto kood, kiri paketi piiril |
| 3 | **Töölaud: Tööd ja Soovid** | 1 | 3a ✅ 10.12.2026: Tööd, visiidikaart, Tehtud, Ei saanud sisse, Jäi ära. 3b ✅ 10.12.2026: Soovid: kinnita, paku aega, vasta, kirjuta, ütle ära |
| 4 | **Töölaud: Kodud ja Kalender** | 3 | 4a ✅ 10.12.2026: Kalender, visiidi lisamine, aja muutmine ja tühistamine. 4b ✅ 10.12.2026: Kodud ja otsing, kodu kaart, kutse QR-koodi ja jagamisega. 4c ✅ 10.12.2026: kliendi lisamine kodude nimekirjast ja esimese päeva Töödest, ka möödunud ühekordne visiit ja lisateenused; kadunud vastus ei tee teist kodu. 4d ✅ 10.12.2026: korduv graafik, kes saab teated ja märkmed; kadunud graafiku vastus ei saada perele teist kirja. 4e ✅ 10.12.2026: kodu rütm (tehtud täna, kes teeb, kataloogi ja oma töö lisamine, eemaldamine) ja eemalolek, mille tühistatud visiidid kaovad Töödest kohe; kadunud vastus ei saada perele teist „Tehtud“ kirja |
| 5 | **Töölaud: Konto ja liitumine** | 4 | Tööaeg, eemalolek, minu andmed, pakett ilma ostuta ja arved, kolleegi kutse, konto kustutamine, teenused ja hinnad, kuu kokkuvõte, uue koduhoidja liitumine rakenduses. 5a ✅ 10.12.2026: Konto, tööaeg, oma eemalolek ja minu andmed; tööaja salvestus jätab teises seadmes muudetud hinna alles ja kadunud vastuse järel vaatab rakendus enne uut saatmist, kas eemalolek jõudis kohale. 5b ✅ 11.12.2026: teenused ja hinnad; kitsal telefonil läheb hinnaväli nime alla ja sõnad jäävad terveks, kadunud salvestuse järel laadib rakendus, et Tööaeg ja Teenused teineteise uut ei kirjutaks vanaga üle. 5c ✅ 11.12.2026: kuu kokkuvõte koos „Märgi arve saadetuks“ ja väljavõttega jagamislehel, pakett ilma ostuta koos arvetega ning kolleegi kutse; kitsal telefonil jäävad nimi, summa ja link tervete sõnadena ning kui rakendus suletakse jagamise ajal, kustub väljavõtte kaust järgmisel käivitusel. 5d ✅ 11.12.2026: konto kustutamine koodiga; kuues number ei saada midagi, pärast kustutamist on kohe sisenemise ekraan tühja e-posti ja reaga „Konto on kustutatud.“ ning kadunud vastuse järel kontrollib rakendus enne tagasi lubamist, kas konto on alles. 5e ✅ 11.12.2026: uus koduhoidja liitub sisenemise ekraanilt („Uus spetsialist? Ava tasuta töölaud“) ilma hinna ja paketita, koristaja jõuab pärast koodi hinnasammule „Pane hinnad paika“; „Saada uus kood“ toob vormi väärtustega tagasi ja e-posti klaviatuuri „Edasi“ viib piirkonda |
| 6 | **Pere: Kodu, ajad ja soovid** | 1, 2 | Kodu ja „järgmine asi“, ajad, vestlus, uus aeg, pakkumise vastuvõtt, tagasivõtmine, tagasiside. 6a ✅ 11.12.2026: Kodu (järgmise visiidi kaart, makse, pakkumine, uus aeg ootel, eemalolek, rahulik kaart avarii reaga) ja Ajad, vaatamiseks; „Kontrolli uuesti“ ütleb „Kontrollin…“ ja vea nupu all, Rootsi, USA ja UTC vööndiga kodud ja töölauad näevad oma kella. 6b ✅ 11.12.2026: pakkumisele „Sobib“ ja „Paku teist aega“, soovi vestlus kirjutamise ja tagasivõtmisega, kadunud vastus ei tee teist sõnumit ega visiiti. 6c ✅ 11.12.2026: „Muuda aega“ visiidikaardil ja Aegade igal tuleval visiidil, uus päev homsest kuni kaks aastat kodu vööndis, 24 tunni kell, märkus; soov vabastab vana aja nagu veebis ja kadunud vastus ei tee teist soovi. 6d ✅ 11.12.2026: Kodu kaardid „Viimane visiit“ ja „Kirjuta {nimi}“ (nimi eesti keeles alaleütlevas käändes), Aegade „Tagasiside“ tehtud visiidil, sõnumi ekraan visiidi päevaga, kinnitus ja „Ava“, kadunud vastus ei tee teist sõnumit; suure kirjaga murduv nupusilt teeb nupu kõrgemaks |
| 7 | **Pere: Telli ja Konto** | 6 | Telli koos makse brauseris ja tagasi rakendusse, pere, eemalolek, juhised, soovita, kodu hooldus, inimesed, üleandmine, mitu kodu, konto kustutamine. Kaheksa osa 7a–7h (vt „Osa 7a ja 7b“). 7a ✅ 11.12.2026: Konto nimi, aadress ja read, Kokkulepe koos „Kirjuta …“-ga, Soovita („Kopeeri“, „Jaga linki“) ja Teavitused (meeldetuletuste kast, kadunud vastus ei tee teist muudatust); suure kirjaga läheb rea väärtus nime alla ja link nupu kohale, nii et sõna ei murdu. 7b ✅ 11.12.2026: Juhised koduhoidjale (lugemisvaade ilma uksekoodita, vorm seitsme väljaga, „Salvestatud“, salvestamata mustand jääb alles, kadunud vastuse järel laadimine) ja kodu tüüp (kohe nähtav, üks päring, enne lisaandmeid tuhm); Kodu „Täida“ avab vormi „‹ Kodu“-ga ja salvestus rahustab kaardi. 7c ✅ 11.12.2026: Olen eemal (makstud kodu Konto rida, kahe kuupäeva ja märkusega eemalolek, „Terve järgmine kuu“ ja „Selle kuu lõpuni“, „Eemalda“ küsib enne; vastus ütleb, mitu koristust jäi ära ja mis visiidid jäävad alles), Kodu „Muuda eemalolekut“ avab sama ekraani; kadunud vastuse järel leiab rakendus eemaloleku üles, nii et teist eemalolekut ega kirja ei tule; kitsal ekraanil suure kirjaga läheb „Eemalda“ kuupäevade alla. 7d ✅ 11.12.2026: Pere (omaniku ja pereliikmete kaardid siltidega; omanik lisab, märgib üürnikuks ja eemaldab ühe salvestusega, „Loobu“ ja salvestamata vorm jääb alles; vaigistatud inimene ja üürnik lähevad tagasi muutmata; pereliige loeb) ja Inimesed sinu kodu juures (spetsialisti eemaldamine küsib enne ja tühistab tema visiidid, koristaja Kokkulepe ja Soovita kaovad kohe; töö link saadab kutse telefoni jagamisse, kordus ei tee teist kutset); kadunud vastuse järel kontroll, nii et topelt inimest ega kutset ei tule; suure kirjaga silt nime all, ring kasvab, telefon oma real terve. 7e ✅ 11.12.2026: Hooldus (Konto rida ootel tööde arvuga; Sina ja koduhoidja read, rea avamisel vihje, „Kui tihti“, „Tehtud“, „Muu kuupäev“ ja „Märgi“, „Teeb …“ / „Teen ise“, „Eemalda“ küsib enne; soovitused, oma rida nime, rütmi ja kuupäevaga, meeldetuletuse kast); kadunud vastuse järel kontroll, nii et teist rida ega muudatust ei tule; avatud rida ja vea rida tulevad pärast vajutust nähtavale; suure kirjaga läheb „Märgi“ päeva alla ning „Lisa“ ja „Loobu“ üksteise alla. 7f1 ✅ 11.12.2026: Telli (pooleli soovid ja visiidid olekuga, pakkumised hindadega, „Rohkem lisateenuseid“, „Varasemad“; vormid „Muu soov“, „Remondimees“ ja lisateenus päeva, aja ja täpsustusega, lisateenus ka järgmise koristusega; tegijata teenus kogub soovi või omanik saadab kutse; SUKODA kodus kaardimakse brauseris), Kodu „Telli teenus“; kadunud vastuse järel kontroll, nii et teist soovi ega kirja ei tule; kitsal ekraanil suure kirjaga läheb hind nime alla, liiga pikk sõna väiksemaks ja „Saada“ jääb klaviatuuri kohale. 7f2 ✅ 11.12.2026: koristuse vorm (päev, aeg ja lisad lilled, aknad, voodipesu, kodumasinad; iga lüliti küsib hinna uuesti; riba summa ning „Kinnita aeg“ või „Maksa …“) ja lilled (hooajaline kimp või oma valik, summa 5–500 €, järgmise koristusega või eraldi päeval); Kokkuleppe „Lilled“, Ajade „Telli koristus“ ja Hoolduse „Telli“ avavad vormi sama ekraani peale; koristajata kodus „Soovin“ või kutse; kadunud vastuse järel kontroll lisade ja kimbu summa järgi, nii et teist soovi ega kirja ei tule; makse avanemisel algab vorm tühjalt; riba püsib pika vormi all, klaviatuuri ajal vormi lõpus; kitsal ekraanil suure kirjaga läheb nupp summa alla, „€“ jääb summa reale ja pikk lisa nimi joonistatakse väiksemalt. 7g ✅ 11.12.2026: tagasi pärast kaardimakset (tagasitulek laadib kohe ja vaatab 3 ja 10 sekundi pärast uuesti; Telli nimekirja all „Makse õnnestus. Aeg on näha Kodu vaates.“, kui aeg on paigas, ja „Soov on saadetud…“, kui soov ootab; sama pereliige, sama sisselogimine, tund aega; tühistatud soov ei ütle midagi; rida ootab Telli avamiseni; taust ja väljalogimine lõpetavad ootamise). 7h1 ✅ 11.12.2026: Anna kodu üle (omaniku Konto rida; nimi ja aadress, „Anna üle“ küsib enne aadressiga; pärast üleandmist sisenemise ekraan reaga „Link on saadetud…“) ja Kustuta konto (kõigil; omaniku ja pereliikme lause, kood e-postile, „Kustuta lõplikult“ kuuenda numbriga, „Saada uus kood“ minuti pärast, vale koodi lause; pärast kustutamist „Konto on kustutatud.“); kadunud vastuse ja sessiooni lõpu järel sisenemise ekraan õige reaga, üleandmise kordus kontrollib enne, nii et teist linki ei tule; suure kirjaga jääb nupp aadressi ja koodi välja ajal klaviatuuri kohale. 7h2 ✅ 11.12.2026: Kodud (Konto kaart, kui aadressil on mitu kodu: iga kodu aadress, avatud kodu all „See kodu“, teiste kõrval „Ava see kodu“, mis avab teise kodu Kodus; nimekiri laadib iga Konto avamisega; nupp ütleb päringu ajal „Avan…“, ebaõnnestumise rida on kaardi all ja kaob Konto uuel avamisel; pärast vahetust ei saada vana kodu midagi, ka pooleli märkust mitte; järgmine käivitus avab viimati avatud kodu; kitsal ekraanil vene keeles ja suure kirjaga läheb nupp aadressi alla) |
| 8 | **Teated, lingid ja telefon** | 2–7 | FCM-teated (iOS APNs kaudu, Android 13 teavituste luba), teate puudutus avab õige kaardi, jagamine, kaart, helistamine, ikoonid, avaekraan, `PrivacyInfo.xcprivacy`, surnud push-tokenite eemaldamine. Kolm osa 8a–8c (vt „Lõik 8“). 8a ✅ 11.12.2026: SUKODA ikoon (tume „S.“ nagu `/app`), käivitus paberi värvis ilma valge või musta välgatuseta ka tumedas režiimis, ainult telefon ja püstasend, pere avariinumber on alla joonitud helistamislink, iOS-i krüpteerimise märge, hele välimus ja privaatsusmanifest. 8b (kirja lingid avavad rakenduse) jäi esimesest poeversioonist välja (Marko 15.12.2026). 8c ✅ 17.12.2026: koduhoidja ja pere saavad teate telefoni, puudutus avab õige vahekaardi või vestluse, ja välja logitud telefon teateid enam ei saa. iPhone'i päris teade ootab APNs-võtit |
| 9 | **Poodi** | 8, Team ID, SHA-256 | Ülevaatuskonto andmed (`scripts/seed-review.js`), poe tekstid kolmes keeles, pildid koduhoidja vaatest, privaatsusvastused ja Play andmeohutuse vorm, kustutamise veebilink, ülevaatuse märkused, TestFlight, Play sisetest, avaldamine, ülekande sammud |

Lõigud 3–5 ja 6–7 ei puutu samu faile ja neid saab ehitada korraga. Lõik 6 eeldab lõiku 2: ilma pere omaniku sessioonita seadme kohta logib iga kirjalink rakenduse välja. Veeb ei muutu üheski lõigus. Server muutub lõikudes 2 ja 8.

## Tehniline plaan

### Üldine (kõik lõigud)

- **Kaust `mobile/`** samas repos: server ja rakendus muutuvad ühes commitis. `flutter create --platforms ios,android --org ee.sukoda`, siis bundle ID ja `applicationId` käsitsi `ee.sukoda.app`. `mobile/web` puudub, nii et Vite seda ei näe.
- **Ainult API, mitte Firestore.** Rakendus kutsub alati `https://sukoda.ee/api/...` (Hosting), mitte `cloudfunctions.net`, nii et piiraja võti ja `FORWARDED_HOPS` on samad mis veebis. Firestore'i SDK-d rakenduses pole.
- **Iga sisselogitud päring kannab** päiseid `X-Sukoda-App: ios|android`, `Authorization: Bearer <token>` ja `Content-Type: application/json` ning 45 sekundi ajapiiri, nagu veebi `api()`. Sisenemise päringud kannavad ainult `X-Sukoda-App`.
- **Üks päring korraga.** Iga nupp on päringu ajal lukus ja näitab oma tegusõna („Saadan…“). Automaattäidetud kood ja nupp kasutavad sama kutset. POST-päringut ei korrata kunagi ise.
- **Vead nagu veebis** (`haldus.html:2697`, `public/app.js:366`, juhtumid `functions/test/kest.test.js:119–200`): `{et, en, ru}` objekt valitud keeles, 429 → `errMany`, kui server ei saatnud oma lauset, võrguviga ja ajapiir → `netFail`, muu → ekraani oma lause. Lühike tehnilise kujuga tekst ega `e.message` ekraanile ei jõua.
- **Ainult 401 kustutab tokeni.** Ajapiir, 429 ja 5xx jätavad tokeni alles ja pakuvad „Proovi uuesti“.
- **Tekstid** on failis `mobile/assets/texts.json` kujul `{ "võti": { "et": …, "en": …, "ru": … } }`. Kus veebis on sama lause, võtab rakendus selle sõna-sõnalt üle koos võtmega. Test valvab, et samanimelise võtme tekst on igas keeles sama mis veebis. `/keelekontroll` loeb ainult võtmeid, mida veebis pole.
- **Keeled** on failis `mobile/lib/languages.dart`, mis on `functions/lib/keeled.js` koopia. Esimene keel valitakse nagu veebis: varem valitud, eesti keel Tallinna vööndis, telefoni keeled, inglise keel. Arvatud keelt serverisse ei saadeta, ainult inimese enda valik.
- **Välimus:** tokenid failist `assets/css/main.css` failis `mobile/lib/theme.dart`. Kirjad on Cormorant Garamond ja Inter staatiliste TTF-failidena kaalude kaupa, kirillitsa eraldi varufondina (`fontFamilyFallback`). OFL-litsents on fontide kõrval ja rakenduse litsentside all. Veebi klassid saavad Dartis sama nime: `PGo`, `PRow`, `PDock`, `PField` jne. `portal-html.mdc` reeglid kehtivad: kõige rohkem üks must nupp ekraanil, kõige rohkem kolm kirjasuurust, nupul ei ole suurtähti.
- **Seis (state)** on ilma lisapaketita: üks `ChangeNotifier` rolli kohta (`DeskState`, `HomeState`). See laadib `GET /api/haldus/me` või `GET /api/me` ja `/api/me/extras` ning laadib uuesti pärast iga muudatust nagu veeb. Andmed on ainult mälus.
- **Paketid:** `http`, `flutter_secure_storage` (token Keychainis ja Keystore'is), `shared_preferences` (keel, koodi ootav e-post ja paigalduse märk), `flutter_timezone` (Tallinna vöönd keele jaoks). Hiljem `intl` ja `timezone` (kodu vööndi ajad), `firebase_messaging`, `app_links`, `share_plus`, `url_launcher`.
- **Avalik repo:** `mobile/.gitignore` jätab välja `key.properties`, `*.jks`, `*.p8`, `google-services.json` ja `GoogleService-Info.plist`.

### Lõik 1: kest ja sisenemine

**Server ei muutu.** Lõik kasutab neid teid:
- `POST /api/haldus/login/code {email}` → `{sent: true}` (`functions/haldus.js:3691`);
- `POST /api/haldus/login/verify {email, code}` **ilma väljata `app`** → `{token, desk}` (`haldus.js:3741–3769`). Väljaga `app` vastaks server 409 tekstiga „see on teine rakendus“. Rakendus valib vaate välja `desk` järgi;
- töölaud: `POST /api/haldus/auth/validate {token}` üks kord iga avamise järel. See kontrollib sessiooni ja pikendab seda 90 päeva võrra (`haldus.js:4048`). Veebitöölaud seda ei tee, nii et rakendus lisab siin päris kasu. 400 vastus loeb nagu 401. Seejärel `GET /api/haldus/me`;
- kodu: `GET /api/me` kontrollib ja pikendab sessiooni ning annab kodu andmed (`functions/index.js:1285`);
- keel: Konto → Keel saadab valiku nagu veeb: töölaud `POST /api/haldus/profile {lang}` (`haldus.html:2755`), kodu `POST /api/me/lang {lang}` (`minu.html:384`). Valik jääb telefoni ka siis, kui päring ei õnnestu. Pereliikme valik muudab kogu kodu kirjade keele, nagu veebis;
- väljalogimine: töölaud `POST /api/haldus/logout` lõpetab selle seadme sessiooni (`haldus.js:4063`). Kodul sellist teed pole ja rakendus kustutab tokeni telefonist, nagu veeb (`minu.html:1668`). Lõik 2 muudab seda. Token kustub ka siis, kui server ei vasta.

**Ekraanid**
1. **Sisene** (`public/app.js:328–349` järgi): e-post → „Saada kood“ → kuus lahtrit ühe väljaga (`AutofillHints.oneTimeCode`, iOS pakub koodi kirjast), „Saada uus kood“, keelevalik. Puuteid kaks: „Saada kood“ ja automaattäidetud kood. Tekstid on samad, mis `app.js` `T`-s.
2. **Töölaud:** alumine riba Tööd / Soovid / Kodud nagu veebi telefonivaates (`haldus.html:166–182`), Konto päise ikoonist. Lõigus 1 näitab iga vaade oma pealkirja. Konto näitab koduhoidja nime, Keel ja Logi välja.
3. **Kodu:** alumine riba Kodu / Telli / Konto (`minu.html:2163–2179`). Lõigus 1 näitab iga vaade oma pealkirja. Konto näitab Keel ja Logi välja. Kodu lühike aadress pealkirjas tuleb lõigus 6.

**Teadaolevad piirid, nagu veebis**
- E-post, millel on nii kodu kui töölaud, avab kodu (`findLoginTarget`, kodu enne, `haldus.js:3308`). Veebis avab `/too` sama e-posti puhul kodu koodi ja töölauale pääseb ainult kirjalingiga.
- Kui `verify` vastus kaob võrgus, on kood juba kasutatud ja uut koodi ei saadeta 10 minutit (`haldus.js:3699`). Rakendus jääb koodi ekraanile ja näitab `netFail`.

**Failid, mida tohib puutuda**
- uus `mobile/` (Flutteri projekt, `lib/`, `assets/`, `test/`, `pubspec.lock` repos);
- uus `functions/test/fixtures/first-language.json`: `keeled.test.js` loeb oma `firstLanguage` tabeli sealt ja Darti test loeb sama faili;
- `functions/test/keeled.test.js`: `texts.json` lisatakse olemasolevasse `parity()` testi (`:229`) ja „eesti näidise“ testi (`:247`); `languages.dart` loend kontrollitakse nagu `app.js` koopia (`:116`); uus test: rakenduse võti, mis on ka töölaual, pere rakenduses või `app.js`-is, on igas keeles sama tekstiga;
- `functions/lib/keeled.js`: kommentaari, kuhu keel lisada, tuleb rida rakenduse kohta;
- `scripts/tekstid.js`: filter laseb läbi ka `mobile/assets/texts.json` ja loeb seda kujul `(<sisu>)`. Kontroll: `node scripts/tekstid.js HEAD .` näitab rakenduse võtmeid, kui fail on `git add`-itud;
- `vite.config.js`: `server.watch.ignored` jätab `mobile/` välja;
- `assets/css/main.css`: `@source not "../../mobile";` olemasolevate `@source not` ridade kõrvale (`:4–8`). Kontroll: `dist` CSS on enne ja pärast baidipealt sama;
- `.github/workflows/mobile.yml`: Flutter 3.50.1 lukus, `flutter analyze`, `flutter test`, `flutter build apk --debug`. Käivitub, kui muutub `mobile/**`, `functions/lib/keeled.js` või `functions/test/fixtures/**`;
- `PLATVORMIPLAAN_2026.md` §0.8, §9 ja §10.5: märge, et rakendus on otsustatud ja kus see plaan on;
- `docs/NATIIVNE-RAKENDUS.md`: sisenemise leping (välja `app` ei saadeta, vaade tuleb väljast `desk`), töölaua `auth/validate` iga avamise järel ja tasuta paketi piir 5 kodu (seal on veel 3).

**Testid (iga väide on testi nimi)**
- Dart, `MockClient`:
  - `every signed-in request carries X-Sukoda-App and the bearer token`;
  - `verify sends no app field and opens the desk when desk is true, the home otherwise`;
  - `one verify in flight: a second tap or the autofill sends nothing`;
  - `error texts follow the web table` (samad juhtumid nagu `kest.test.js`: `{et,en,ru}` keeles, 429 → errMany, 429 serveri lausega jätab lause, võrguviga ja ajapiir → netFail, tehniline string ei jõua ekraanile);
  - `a stored desk session calls auth/validate once and opens the desk`, `a stored home session opens the home`;
  - `a 401 or a validate 400 removes the token and shows sign-in`, `a timeout, 429 or 5xx on start keeps the token and offers retry`;
  - `choosing a language signed in posts it to the role's endpoint`, `the first guess is never posted`;
  - `logout on the desk ends the session on the server and removes the token, also offline`;
  - `the first language follows functions/test/fixtures/first-language.json`;
  - `every t() key used in lib/ exists in texts.json`;
  - `no screen has more than one PGo`;
  - `no screen overflows at 320 and 390 px in et, en and ru`.
- Node: `the app language list is keeled.js`, `every app text has every language with the same placeholders` (olemasolev `parity()`), `an app text with a web key is the web's text in every language`.

**Kontroll (`/verify`)**: `npm run check`, `flutter analyze`, `flutter test`. Seadmes (Androidi emulaator või iOS-i simulaator): sisene koodiga, sulge, ava uuesti, vaheta keel, logi välja. Kui seadet pole, on väravate real `/verify ❌ ei jooksnud seadmes` ja lõik pole valmis enne, kui see on tehtud.

**Seis 10.12.2026: ehitatud.** Ehitamisel muutus plaan nii:
- Ekraanipiltide testi (silt `screens`) ei ole. Ekraanid on kontrollitud Androidi emulaatoris päris fontidega eesti ja vene keeles, ja CI jooksutab kõik testid.
- Androidi põhimanifest sai interneti loa, sest Flutter lisab selle ainult silumisversioonile. Flutter ei arvesta Androidi ega iOS-i reeglit lihtsa `http`-ühenduse kohta, seega kontrollib aadressi rakendus ise (`Api.baseFor`): poeversioon räägib ainult `https` kaudu, silumisversioon võib kasutada kohalikku emulaatorit.
- Mõlemal rollil on üks `AppState`. `DeskState` ja `HomeState` eralduvad, kui vaated saavad oma andmed (lõigud 3 ja 6).
- Kuues number saadab koodi ise. Veebis vajutatakse nuppu, rakenduses logib telefoni pakutud kood sisse ühe puutega.
- Seadmekontroll käis Firebase'i emulaatoriga projektis `demo-sukoda`, mis pilve võtmeid ei loe. Töölaud: sisse, sulge, ava uuesti, keel vene keeleks ja tagasi (server salvestas), välja (seadme sessioon kustus serveris). Pere sisenemine läks läbi, aga emulaator ei täida `GET /api/me` päringut, sest `admin.firestore.Timestamp` puudub emulaatori sees (`functions/index.js:1288`). Rakendus näitas siis „Proovi uuesti“ ja jättis sessiooni alles. Pere vaade on kontrollitud testidega, tootmise demokoduga kontroll jääb Marko käiguks.
- Käivituskuva ja ikoon on veel Flutteri omad, need tulevad lõigus 8.
- `/review` leidis ja parandas:
  - TLS-i viga (hotelli Wi-Fi sisselogimisleht, vale kell telefonis) ei jõudnud `netFail`-ini. Rakendus jäi logoga kinni või nupp jäi „Kontrollin…“ peale. Nüüd on iga ühenduse viga „Ühendust ei ole“ ja nupp vabaneb alati.
  - Token on võtmehoidjas klassiga „ainult see seade“, nii et varukoopiast taastatud uus iPhone ei ava vana telefoni sessiooni.
  - Telefoni enda sõnad (Kleebi, Vali kõik) on rakenduse keeles. Vene nupud on sama paksud kui eesti omad (Inter 600 kirillitsas). Keelevalik koodi ekraanil sulgeb klaviatuuri ja tuleb nähtavale. E-posti väljal on ekraanilugeja jaoks nimi.
  - Kui telefoni võtmehoidja ei loe või ei salvesta, ei jää rakendus kinni: lugemise vea korral avaneb sisenemine. Kirjutamise vea korral kehtib sessioon selle käivituse lõpuni, sest server on koodi juba ära kasutanud.
  - Testid katavad nüüd ka 45 sekundi ajapiiri, salvestuse esimese käivituse, Konto sulgumise väljalogimisel ja töölaua `me` vea pärast õnnestunud `auth/validate`'i. Mööda läinud vajutus kukutab testi (`test/flutter_test_config.dart`).
- **Marko otsustab** (väljaspool lõiku 1, enne poodi):
  - „Proovi uuesti“ ekraanil on ainult see nupp. Kui server vastab sellele kontole pidevalt veaga, ei pääse inimene teise kontoga sisse muud moodi kui rakendus kustutades. Kas sinna tuleb ka link „Logi välja“?
  - Veebi sisenemisel on rida „Sul on kutsekood? Ava see siin“ (`/app`) või „Uus spetsialist? Ava tasuta töölaud“ (`/too`). Rakenduses seda rida ei ole. Tundmatu aadress saab vastuseks „saatsime koodi“, kuigi kirja ei tule. Kas rakendus näitab mõlemat rida, ühte neutraalset rida või mitte midagi, ja kas kutsekood avaneb brauseris või rakenduses?

### Lõik 2: server poodide jaoks

Lõigus on kolm osa. Kõik on serveris ja veebis ei muutu midagi. Rakenduses muutub üks rida: pere „Logi välja“ lõpetab ka serveris selle seadme sessiooni. Kaks varem siia kavandatud osa liiguvad hilisemasse lõiku:
- **Surnud push-tokenite eemaldamine läheb lõiku 8.** Rakenduse tokenid tekivad alles seal. Eemaldamiseks peab iga teate saatja teadma, mis dokumendile token kuulub, ja `deliverMailPush` saab praegu ainult andmed ilma dokumendi viiteta (üheksa kutsujat).
- **`scripts/seed-review.js` läheb lõiku 9.** Skripti jooksutatakse ainult enne poodi saatmist ja demoandmed peavad siis vastama valmis ekraanidele.

**A. Pere omaniku sessioon seadme kohta** (otsus 1)

Praegu on omanikul tellimuse peal üks pesa (`orders.sessionTokenHash`, `sessionTokenExpiresAt`). Iga uus sisenemine, kirjalink, „Ava see kodu“ ja üleandmine kirjutab pesa üle ja logib omaniku teised seadmed välja. Pereliikmete sessioonid on juba seadme kohta, igaüks oma dokumendis (`portalSessions/{sha256(token)}`).

- **Omaniku seadme sessioon** on samas kogus: `portalSessions/{sha256(token)}` = `{ orderId, owner: true, email, expiresAt, createdAt }`. `email` on kodu omaniku aadress sessiooni andmise hetkel: `core.ownerEmail(order)`, kingitusel saaja, muidu `customer.email`. `haldus.js` `primaryEmail` kutsub sama funktsiooni.
- **Kes sessiooniga sisse saab, otsustab puhas funktsioon** `core.portalViewer(session, order, now)`. See tagastab vaataja või `null`:
  - aegunud sessioon → `null`;
  - `owner: true` ja `email` on endiselt kodu omaniku aadress → omaniku vaataja tellimusest täpselt nagu pesast täna (`{ email: customer.email, name: customer.name, primary: true, role: 'owner' }`). Staatust ei kontrollita, nagu pesalgi. Kui omanik vahetub (üleandmine, koduhoidja parandab kodu e-posti, kustutamine), lõpevad vana aadressi sessioonid ise ja ükski tee ei pea neid eraldi kustutama (otsus 6);
  - muidu pereliige nagu täna: peab olema kodu kontaktide hulgas ja kodu peab olema `paid` või `cancelling`, roll tuleb `viewerRole`-ist.
- **Otsing kolib `haldus.js`-i:** `findHomeSession(token)` on töölaua `findProviderSession`-i kõrval, et käsitlejate testid jooksutaksid päris otsingut. `index.js` `authenticateClient` ja `validatePortalToken` kutsuvad seda ning `resolvePortalSession` kaob. Alla 32 märgi pikk token annab `null`, nagu täna.
- **Pesa kolib esimesel kasutamisel ümber**, nagu töölaua vana sessioon. Kui `portalSessions/{hash}` puudub, otsitakse pesa (`subscription`, siis `gift`). Kehtiva pesa korral kirjutatakse `portalSessions/{sama räsi}` (`owner: true`, `email: ownerEmail(order)`) ja pesa väljad kustutatakse. Inimene jääb sisse ja pesa lugemise saab 90 päeva pärast eemaldada. `GET /api/me` ei pikenda enam pesa ja kirjutab kõigile ainult `residentSeenAt`-i.
- **Uue seadme sessiooni annab ainult `issueOwnerSession(orderId, email, expiresAt)`** (`haldus.js`). See tagastab tokeni ja `createHaldus` ekspordib selle. Kutsujad:
  - `sendClientMagicLink` (`index.js`, 30 päeva);
  - `issueClientToken` (90 päeva), mis loeb tellimuse, et teada omaniku aadressi. Seda kutsuvad tervituskiri, lunasta olemasolevasse koju, „Saada link uuesti“ ja admini määramine;
  - `issueLoginSession` (koodiga sisenemine);
  - `POST /api/me/homes/open`;
  - üleandmine.
- **Teised kodud** (otsus 7): sessioonil on väli `verified`. See on `true` ainult siis, kui inimene tõestas postkasti: koodiga sisenemine (`issueLoginSession`), kirja sisenemislink (`sendClientMagicLink`, ka pereliikmel) või „Ava see kodu“ sellisest sessioonist. `findHomeSession` tagastab selle. `GET /api/me/homes` näitab muul sessioonil ainult oma kodu ja `POST /api/me/homes/open` vastab teise kodu kohta 404. Varasemad pereliikme sessioonid on ilma väljata, nii et mitme koduga pereliige siseneb korra uuesti koodiga.
- **Üleandmine** kustutab kõigepealt tellimuse kõik `portalSessions`. Seejärel saab uus omanik oma seadme sessiooni ja tellimuse uuendus tühjendab pesa. Uue omaniku sessioon on seotud uue aadressiga ega lase kedagi sisse enne, kui tellimus on üle antud. Link läheb kirjaga nagu täna.
- **Koduhoidja parandab kodu e-posti** (`customers/update`): uuendus kustutab ka vana pesa, muidu koliks see esimesel kasutamisel uue aadressi alla (otsus 6).
- **Muutumata jäävad** `logoutAllDevices` (keerab pesa ja kustutab tellimuse kõik `portalSessions`), `deleteResidentAccount`, `scripts/seed-demo-account.js` (kirjutab pesa, mis kolib esimesel avamisel ümber) ja `firestore.rules`.
- **Pere „Logi välja“:** `POST /api/haldus/logout`. Kui töölaua sessiooni ei leita, otsib see kodu sessiooni (`findHomeSession`) ja kustutab `portalSessions/{hash}`. Kui sessioon leitakse, on vastus 200, muidu 401. Rakenduse `signOut` saadab päringu nüüd ka kodu puhul. Veebi väljalogimine jääb kohalikuks.
- **Väljaminek:** kõik funktsioonid korraga (`npm run deploy:functions`) põhikaustast, mitte `.claude/worktrees/` alt, sest `functions/.env` ei ole git'is. Vana `authenticateClient` loeks omaniku sessiooni pereliikme omana. Tagasi pöörata ei saa kadudeta. Vana kood loeb omaniku seadme sessiooni pereliikme omana, nii et omanik kaotab üleandmise ja pere haldamise õiguse. Kingituse saaja, lõpetatud kodu omanik ja suurtähtedega salvestatud aadressiga omanik logitakse välja. Viga parandatakse edasi ja välja logitud inimene siseneb uuesti koodiga.
- **Pesa lõpp:** 90 päeva pärast väljaminekut eemaldatakse pesa lugemine (`moveOwnerSlot`), `logoutAllDevices` pesa kirjutus ja `scripts/seed-demo-account.js` pesa. Kuupäev kirjutatakse siia väljaminekul.
- **Teadaolevad piirid:** üks kirjalink kahes seadmes on üks sessioon, nii et „Logi välja“ ühes seadmes lõpetab mõlemad. Koduhoidja näeb tervituslinki (`inviteUrl`) ja see on omaniku sessioon, mis kehtib, kuni seda 90 päeva ei kasutata või kodu e-post muutub (otsus 5).

**B. Ülevaatuskonto kood** (otsus 7, 2.12)

- **Seadistus** on failis `functions/.env`, mis ei ole git'is (`.gitignore:20`) ja kus on juba VAPID-võtmed: `APP_REVIEW_EMAILS` (komaga eraldatud aadressid) ja `APP_REVIEW_CODE` (kuus numbrit). Marko lisab need enne poodi saatmist (lõik 9). Kui neid pole, ei muutu midagi. `index.js` annab need `createHaldus`-ile sõltuvusena `reviewLogin: { emails, code }`, nii et testid saavad oma väärtused anda.
- `core.reviewCode(email, cfg)` tagastab koodi ainult siis, kui aadress on loendis ja kood on täpselt kuus numbrit. Muidu tagastab see `null`.
- **`login/code`** ülevaatuse aadressile, enne 10 minuti vaikust: kehtivat koodi ei kirjutata üle, ka katsete arvu mitte. Uus kood (ülevaatuse koodi räsi, 10 minutit, `attempts: 0`, sihtmärgi `audience`) kirjutatakse ainult siis, kui koodi pole (eelmine sisenemine kustutas selle) või see on aegunud. Kirja ei saadeta ja `rateLimits` tempel jääb kirjutamata. Ülevaataja saab pärast väljalogimist kohe uuesti sisse ja koodi saab ära arvata kõige rohkem 5 korda 10 minuti jooksul.
- **`account/delete-code`** annab ülevaatuse aadressile sama koodi ega saada kirja, sest ülevaataja proovib konto kustutamist (Apple 5.1.1(v)). Kehtivat koodi ei kirjutata ka siin üle.
- Kindlat koodi saab arvata umbes 720 korda päevas, seega seatakse see ainult poe ülevaatuse ajaks ja võetakse pärast ära (`firebase deploy --only functions:haldusApi`). Loendis on ainult demoaadressid.
- `login/verify` ja `account/delete` ei muutu.

**C. Kiri paketi piiril** (otsus 8, 2.12)

- Kui `POST /api/haldus/customers` saab `createHome`-ilt 402 ja päring tuleb rakendusest (`core.storeApp(req.headers['x-sukoda-app'])`), saadetakse enne vastamist `mailPlanCap(provider)`. Selle viga vastust ei muuda. Veebis on paketi valik vastuses endas (`upgrade: true`) ja kirja ei saadeta.
- `mailPlanCap`: tehing dokumendil `providers/{id}`. `core.planCapMailDue(planCapMailAt, nowMs)` on tõene, kui tempel puudub või on vanem kui 24 tundi. Siis kirjutatakse kõigepealt `planCapMailAt` ja alles seejärel saadetakse kiri aadressile `providerReplyTo(provider)` (`notifyEmail`, muidu `email`) töölaua keeles. Uus väli `providers.planCapMailAt`: kirjutab ja loeb ainult `mailPlanCap`.
- Kiri `planCapEmail({ provider, limit })` on kujult nagu `planEndedEmail`. Uued `T` võtmed et, en ja ru keeles: `pPlanCapSubj`, `pPlanCapTitle`, `pPlanCapIntro(n)`. Nupp on olemasolev `pOpenDesk` lingiga `${HALDUS_URL}?tab=account&pakett=1`. Veeb loeb parameetrit `pakett` ainult väärtusega `pro` (`haldus.html:1980`), nii et `1` ei tee midagi. iOS-i universaalsed lingid saavad selle päringu järgi lingi välja jätta. Androidi App Links vaatavad ainult teed: kui lõik 8 võtab `/haldus` rakenduse alla, saab see kiri oma tee (näiteks ümbersuunamine `/pakett`). Vanad kirjad avavad siis rakenduses Konto, kus pakett on näha ilma ostuta. Sisu: tasuta paketis on kuni N kodu, Pro paketiga saab lisada kodusid piiramatult ja paketi saab valida veebitöölaual. Hinda kiri ei nimeta. Rakenduse 402 tekst ei muutu ega maini kirja ega veebi (Apple 3.1.3).

**Testid (iga väide on testi nimi)**
- `haldus-core.test.js`:
  - `an owner device session gives the owner's view while its address owns the home, also on a gift home`;
  - `a member session needs the person listed and a paid or cancelling home`;
  - `an expired session gives no view`;
  - `the review code answers only the listed addresses and only six digits`;
  - `the plan limit mail is due once a day`.
- `billing-handlers.test.js`, päris `findHomeSession`-iga:
  - `two code sign-ins of the owner keep both devices signed in`;
  - `an old slot token moves into a device session on first use and stays signed in`;
  - `a welcome link resent and homes/open add a device and sign no one out`;
  - `an owner session ends when the desk changes the home's e-mail` (ka vana pesa);
  - `using a home session extends it`;
  - `a welcome link opens only its own home; a code sign-in opens every home of the address`;
  - `handover ends every device of the old home and gives the new owner one`;
  - `logout with a home token ends only that device`;
  - `the review address gets the fixed code at once and again, with no mail`;
  - `four wrong tries and a new code request leave one try`;
  - `a locked review code stays locked until it expires`;
  - `a valid review delete code is left as it is, its tries included`;
  - `index.js signs homes in and issues owner sessions only through haldus.js`;
  - `the review address gets the same code to delete the account, with no mail`;
  - `two 402s in a row from the app send one mail, and the web sends none`;
  - `a failed plan limit mail still answers 402`.
- Olemasolevad testid, mis muutuvad:
  - `billing-handlers.test.js:488` loeb `haldus.js`-is neli pesa kirjutust. Uus väide: `haldus.js` kirjutab pesasse ainult töölaual (`issueProviderToken`), kodu pesa ainult tühjendatakse;
  - `kasv.test.js:159`: `GET /api/me` kirjutab kõigile ainult `residentSeenAt`-i;
  - `mobile/test/app_state_test.dart:318`: kodu „Logi välja“ saadab `POST /api/haldus/logout` ja kustutab tokeni ka võrguta.

**Failid, mida tohib puutuda:** `functions/index.js` (`authenticateClient`, `validatePortalToken`, `resolvePortalSession` kaob, `sendClientMagicLink`, `getClientProfile`, `createHaldus`-i sõltuvused), `functions/haldus.js` (sõltuvused ja eksport, `T` võtmed, `primaryEmail`, `issueClientToken`, `issueLoginSession`, `login/code`, `account/delete-code`, `logout`, `customers`, `homes/open`, `handover`, uued `findHomeSession`, `authenticateHome`, `issueOwnerSession`, `planCapEmail`, `mailPlanCap`), `functions/lib/haldus-core.js`, `functions/test/haldus-core.test.js`, `functions/test/billing-handlers.test.js`, `functions/test/kasv.test.js`, `mobile/lib/app_state.dart`, `mobile/test/app_state_test.dart`, `docs/NATIIVNE-RAKENDUS.md` (pere väljalogimine ja ülevaatuse kood) ning see plaan. Teine sessioon töötab kasvuplaani lõiguga 2 peamiselt uues failis `functions/lib/slack.js`. Kolm osa on samades failides ja testiplokkides, nii et lõik läheb ühe commit'ina nagu lõik 1.

**Kontroll (`/verify`)**: `npm run check`, `flutter test`. Emulaatoris: omanik siseneb koodiga kahes seadmes (rakendus ja `curl`), mõlemad näevad `GET /api/me`, ühe „Logi välja“ jätab teise sisse. Ülevaatuse aadress saab koodi ilma kirjata kaks korda järjest. Rakenduse päisega kuues kodu tasuta paketis annab 402 ja ühe kirja (`mail` kogusse, sest Resendi võtit emulaatoris pole), teine katse kirja ei anna.

**Seis 10.12.2026: ehitatud.** Ehitamisel muutus plaan nii:
- `/review` leidis augu, mis oli olemas ka varem: koduhoidja võis lisada kodu teise inimese aadressiga ja selle tervituslingiga avada sama aadressi teised kodud omanikuna. Marko otsustas, et link avab ainult oma kodu (otsus 7). Teine ülevaatus leidis samast perest veel ühe: kingituse saaja koodiga sessioon nägi ja avas ostja kodusid, sest omaniku vaade kannab kingitusel ostja aadressi. Kodude loend ja avamine kasutavad nüüd omaniku enda aadressi, nagu konto kustutamine.
- Kodu e-posti parandus tühjendab ka vana pesa. Pesa kolimine on eraldi funktsioon `moveOwnerSlot`, mis loeb sessiooni uuesti, kui sama pesa kolib kaks päringut korraga. Üleandmine annab uue omaniku sessiooni enne tellimuse uuendust. Kustutamise kood ülevaatuse aadressile jääb kehtivana alles koos valede katsete arvuga.
- Emulaatoris (`demo-sukoda`): omanik sisenes koodiga kahes seadmes, ühe väljalogimine jättis teise sisse. Link nägi ainult oma kodu ja teise kodu avamine andis 404, koodiga sessioon nägi ja avas mõlemad. Ülevaatuse aadress sai kaks korda vastuse ilma kirjata, kindla koodiga sisse ja teine aadress sama koodiga mitte. Rakenduse kaks 402-t andsid ühe templi ja ühe kirjakatse, veebi 402 mitte ühtegi. Kiri ise emulaatoris ei salvestunud: `sendEmail` varutee kasutab `admin.firestore.FieldValue`-t, mida emulaatoris pole (sama viga nagu lõigus 1). Kirja sisu katab keelte test.
- Vene kirjas oli eitus („не ограничено“). See on nüüd jaatav, nagu pakkumise tekstid peavad olema.

### Lõik 3: töölaud, Tööd ja Soovid

Selle pärast ei pea koduhoidja enam töölauda brauserist otsima ega iga 90 päeva järel uuesti sisenema: rakendus avab tänase esimese kodu, ukse kood on oma aknas samal kaardil ja „Tehtud“ on üks puude. Avamisest „Tehtud“-ni on 1 puude, „Tehtud“ → järgmine kodu → „Tehtud“ on 2.

Lõik tuleb kahes osas, kumbki oma commit'ina. **3a Tööd:** päev, visiidikaart, „Tehtud“ ekraan, „Ei saanud sisse“ ja „Jäi ära“. **3b Soovid:** kolm rühma, soovi kaart koos vestlusega, „Kinnita“, „Paku teist aega“, „Vasta“, „Kirjuta“ ja „Ütle ära“. 3b ehitab 3a vundamendile (töölaua seis, kuupäevad, koopiate test). Osad on eraldi, sest ühe commit'ina oleks muudatus üle vaadata liiga suur.

**Vundament (3a)**
- **Töölaua seis** `DeskState` (`mobile/lib/desk/desk_state.dart`) laadib `GET /api/haldus/me?from=<täna−70>&to=<täna+100>` töölaua päevades, nagu veeb (`haldus.html:2017`), ja hoiab `provider`, `customers`, `bookings` ja `requests` mälus. Ta hoiab ka `maintenanceCatalogue`-i (vene hooldusnimed). Korraga käib üks tegevus (`busyId`, veebis `todaySavingId`) ja pärast iga vastust laaditakse `me` uuesti, nagu veebis. `AppState` hoiab edasi sisenemist ja keelt. `deskData` kolib `DeskState`'i.
  - Ka esimene `me` (`AppState._open`) saadab `from` ja `to`. Ilma nendeta annab server 35 päeva tagasi, veeb küsib 70.
  - Igal laadimisel on järjekorranumber: vanem vastus ei kirjuta uuemat üle, ja tegevuse ajal alanud laadimine ootab tegevuse lõppu.
  - Ebaõnnestunud uuesti laadimine jätab päeva ja ukse koodi ekraanile ning kirjutab rea `app.loadFail`. `FailedScreen` on ainult esimese laadimise jaoks.
  - Märkus kliendile ja lehe tekst on `DeskState`-is visiidi id järgi ning jäävad laadimisel alles. Kui avatud visiiti pärast laadimist enam pole, läheb ekraan Tööd-vaatesse.
- **401 ühes kohas:** `Api.onUnauthorized(bearer)` käivitub, kui tokeniga päring saab vastuseks 401, ja toimib ainult siis, kui `bearer` on ikka `api.token`. Nii ei logi vana päringu hiline 401 (ka väljalogimise enda oma) välja uut sisenemist. `AppState` logib siis välja nagu veebitöölaud (`haldus.html:2709`), ilma serverikutseta. Sisenemise päringud tokenit ei kanna, nii et nemad seda ei käivita.
- **Taustalt naasmine** (`AppLifecycleListener.onResume`): kell arvutatakse kohe uuesti (koodi aken, „Praegu“, tänane päev), ilma 30 sekundit ootamata. `me` laaditakse vaikselt uuesti kõige rohkem kord minutis. `auth/validate` (pikendab sessiooni 90 päevaks) jookseb kõige rohkem kord päevas, sest iga kutse kirjutab sessiooni ja `lastLoginAt`-i. Kell on süstitav (`DeskState(clock:)`) ja taimer seisab taustal. Pere vaade saab selle lõigus 6.
- **Värskendamine:** Tööd-vaates tõmmatakse ekraani allapoole. Veebi nupp „Uuenda“ (`haldus.html:137`) on telefonis see liigutus.
- **Kell:** iga 30 sekundi järel joonistatakse „Praegu“ ja koodi aken uuesti ning arvutatakse uuesti tänane päev. Nii vahetub ekraan keskööl järgmisele päevale. Veebis `todayStr` keskööl ei muutu ja seda viga rakendus üle ei võta.
- **Ajavöönd:** päevad ja kellaajad on töölaua vööndis (`provider.timeZone`), tundmatu vöönd on Europe/Tallinn, nagu `main.js` `useZone`. Pakett `timezone` (andmed `latest_all`, osast 6a; enne `latest_10y`).
- **Kuupäevad** `mobile/lib/dates.dart`: koopia failist `assets/js/kuupaev.mjs` (`formatUpcoming`, `formatRecord`) ja `main.js`-i funktsioonidest `getDateString`, `shiftDateString`, `formatTime` ning päeva pealkirja kujust (pikk nädalapäev, päev, kuu). Koopia on ilma paketita `intl`, sest Darti `intl` ja Node'i ICU kuupäevakujud võivad erineda. Nädalapäevad (lühike ja pikk), kuud (vene keeles omastavas), „täna“, „homme“ ja vene „ г.“ on keele kaupa tabelis. Pealkiri on Node'i kujul: „neljapäev, 10. detsember“, „Thursday 10 December“, „четверг, 10 декабря“. Suure algustähe paneb ekraan, veebis teeb seda CSS. Juhtumid kolivad faili `functions/test/fixtures/dates.json`, mida loevad nii `kuupaev.test.js` kui ka `mobile/test/dates_test.dart`. Need katavad kolmes keeles iga nädalapäeva ja kuu. Darti test kontrollib, et igal `languages.dart` keelel on tabelis rida. Plaani järgi pidi `kuupaev.mjs` Darti jõudma lõigus 6, aga töölaud vajab seda varem.
- **Aadress:** `shortAddress` on koopia failist `functions/lib/aadress.js`. Juhtumid on failis `functions/test/fixtures/short-address.json`, mida loevad Node'i test ja Darti test.
- **Töölaua ekraaniloogika** `mobile/lib/desk/today.dart` on puhas Dart ja kopeerib `haldus.html`-i meetodeid samade nimedega:
  - `todayVisits` (koristusega kaasas käivad lisad liidetakse kaardiga, `haldus.html:2236`), `tomorrowVisits`, `unmarkedPast` (näha esimesed 5);
  - `visitEyebrow`, `visitJobLine` ja `visitRows` koos funktsioonidega `todayTasks`, `jobText`, `bringLine`, `standingNote`, `passFact` ja `maintName`;
  - `accessVisible` (kood on näha 2 tundi enne algust kuni 2 tundi pärast lõppu), `entranceCode`, `floorPlanFor`, `jobPhoto`, `streetTitle`, `residentPhone` ja `isCleaningProvider`;
  - `priceCents`, `euroShort`, `nextHomeVisit` ja „Tehtud“ ekraani andmed (`markTodayDone`, `haldus.html:2595`): summa ainult oma kliendi kodul, järgmine visiit ilma lilledeta;
  - `errText` töölaua reegliga (`haldus.html:2704`): `{et, en, ru}` lugeja keeles, lühike tavaline lause sellisena, nagu see on, kui see pole tehnilise kujuga, muu puhul ekraani oma lause, 429 on `errMany`. Sisenemise reegel lõigust 1 (tavalist serveri lauset ei näidata) jääb sisenemisele.
- **Koopiate test:** failis `functions/test/fixtures/desk-today.json` on töölauad (`provider`, `customers`, `bookings`, `requests`, keel, praegune hetk) ja iga ülal nimetatud meetodi oodatud vastus. `functions/test/toolaud-kopia.test.js` jooksutab nende peal `haldus.html`-i enda meetodeid, nagu `haldus-konto.test.js`: meetod võetakse lehelt. Kuidas:
  - `main.js`-i read `const TALLINN_TIME_ZONE` kuni `window.Alpine` jooksevad põhikontekstis `new Function('window', 'formatUpcoming', 'formatRecord', …)` kaudu pärast `kuupaev.mjs` importi, sest `vm`-kontekstil on oma `Date`;
  - kell on võlts (`t.mock.timers.enable({ apis: ['Date'], now })`), sest `getDateString()`, `whenMid` ja `formatUpcoming` loevad `new Date()`-d. Iga juhtum kutsub `useZone(provider.timeZone)` ja arvutab `todayStr` nagu `loadData`. Fail seab `TZ=UTC`, sest `todayHeading` loeb `todayStr + 'T12:00:00'` protsessi vööndis;
  - laual on `lang`, `T` (`COPY` ja `haldus-ru.js`), `langs`, `provider`, `customers`, `bookings`, `requests`, `maintenanceCatalogue`, `nowTick` ja `doneInfo`. Lehelt tulevad ka abimeetodid `liveBookings`, `dateOf`, `byTime`, `fmtTime`, `visitWhen`, `whenMid`, `whenLine`, `capFirst`, `deskLocale`, `customerOf`, `addressFor`, `hasAccess`, `jobRequest`, `httpsUrl`, `bringValue`, `ownClientOrder`, `telHref`, `failText` ja `caughtText`. Dartis on samad nimed;
  - `markTodayDone` jookseb asendatud `completeVisit`-iga, mis tagastab serveri vastuse ja vahetab `bookings` uuesti laaditud loendiks. Nii tuleb summa enne laadimist ja „järgmine kord“ pärast seda;
  - malli avaldised, mida koopia kordab (rida 251 „Hiljem täna“ alarida, märkimata rida, „Tehtud“ alapealkiri, `dateOf(…) <= todayStr`, `slice(0, 5)`), võetakse `haldus.html`-ist täpse tekstina ja jooksutatakse `with (desk)` sees. Kui tekst muutub, test kukub.
  Rakenduse oma käitumine (kesköö, `mailed`, `already`) on `DeskState`-is oma testidega, mitte koopiate testis. `mobile/test/today_test.dart` jooksutab Darti koopiaid. Kui veeb muutub ja rakendus mitte, läheb Node'i test punaseks. Juhtumid:
  - koristusega samal ajal olev aknapesu ja sama päeva lilled on üks kaart, mitte kolm;
  - ukse kood on näha 2 tundi enne algust ja 2 tundi pärast lõppu, enne seda „Näed 2 tundi enne“;
  - remondimehe kaardil on töö kirjeldus, foto, vee peakraan ja elektrikilp, koristaja kaardil koristus, hooldusread, lilled ja pesu;
  - korruseplaan on koristajale näha ainult koodi aknas, remondimehele alati;
  - „Tehtud“ ekraanil on summa ainult oma kliendi kodul ja järgmine visiit ilma lilledeta;
  - eelmise päeva märkimata visiit on nimekirjas, tänane mitte;
  - eesti, inglise ja vene keeles „Praegu“, „Täna“ ja homne kuupäev;
  - serveri viga: `{et, en, ru}`, lühike lause, tehniline lause ja 429;
  - lillede töölaud (mitte koristaja), koristaja ja remondimehe ühine töölaud, kodu vöönd erinev töölaua omast südaöö lähedal, suveaja vahetuse päev, vene hooldusnimi kataloogist.

**Ekraanid (3a)** kaustas `mobile/lib/desk/`:
- **Tööd** (`today_screen.dart`, `haldus.html:199–276`):
  - päeva pealkiri (`todayHeading`, serif, suur algustäht);
  - kliente pole: `firstClientTitle` ja `firstClientLead`. Nupud „Lisa klient“ ja „Jaga kutselinki“ tulevad lõigus 4;
  - kliendid on, aga täna pole: `todayEmpty`. „Ava kalender“ tuleb lõigus 4;
  - „Märkimata visiidid“: kuni 5 rida (`whenLine · nimi`), lingid „Tehtud“ ja „Jäi ära“;
  - esimene visiit suure kaardina: silt, tänav, nimi, töö rida, oma aknas ukse kood (otsus 9, veebis seda kaardil pole), must nupp „Tehtud“, kaks väikest nuppu „Helista“ ja „Juhata kohale“;
  - „Hiljem täna“ read (kellaaeg, tänav, nimi · töö) avavad visiidikaardi;
  - „Homme“ read (kellaaeg, tänav, nimi). Need avanevad lõigus 4, kui kalender on olemas. Lingid „Lisa visiit“ ja „Kalender“ tulevad samuti lõigus 4.
- **Visiidikaart** (`visit_screen.dart`, `haldus.html:279–312`): „‹ Tööd“, silt, tänav, nimi, „Helista“ ja „Juhata kohale“, read, lingid „Vaata kliendi fotot“ ja „Ava korruseplaan“. Kui päev on täna või varem: „Märkus kliendile“ (kuni 500 märki), must nupp „Tehtud“ ja link „Ei saanud sisse“.
- **Tehtud** (`done_screen.dart`, `haldus.html:315–341`): märk, „Tehtud“, tänav · nimi, read (kas klient sai teate, järgmine kord, + € kuu kokkuvõttesse). All must nupp „Järgmine kodu: {street}“, kui järgmine kodu on, ja link „Tagasi päeva juurde“.
- **Jäi ära** (`msg_sheet.dart`): alt avanev leht pealkirja, alapealkirja (`whenLine · nimi`), selgituse ja tekstiväljaga, kõrvuti must nupp „Tühista visiit“ (päringu ajal „Tühistan…“) ja valge nupp „Loobu“, nagu veebi dialoog (`haldus.html:1329`). Sama leht teenib 3b-s vastamist, kirjutamist ja äraütlemist.
- **Teade ekraani allservas:** must riba doki kohal, 3,2–9 sekundit vastavalt teksti pikkusele, nagu veebi `showToast` (`haldus.html:196`, `2227`). Ekraanilugeja loeb selle ette (`liveRegion`).
- **Tagasi:** Androidi tagasi-nupp ja iOS-i servapühe viivad visiidikaardilt ja „Tehtud“ ekraanilt Tööd-vaatesse. Alt avanev leht sulgub nagu „Loobu“. Päringu lukk jääb alles.
- **Helista** avab `tel:` numbri. **Juhata kohale** avab iOS-is Apple Mapsi ja Androidis Google Mapsi (`mapsHref`). Foto ja korruseplaan avanevad ainult `https`-aadressilt. Pakett `url_launcher`.
- **Uued vidinad** failis `widgets.dart`: `PGo2` (`.p-go-2`, `is-sm`), `PLine` (`.p-line.h-pad`), `PArea` (`.p-area`), `DoneMark` (`.h-done-mark`) ja `Toast`.

**Päringud ja vastused (3a)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| „Tehtud“ kaardil või visiidikaardil | `POST /api/haldus/visits/{id}/done` `{note?}` | „Tehtud“ ekraan |
| „Tehtud“ märkimata real | sama, ilma märkuseta | teade `alreadyDone`, `doneQuiet`, `markedDoneRhythm` või `markedDone` (`haldus.html:2580`) |
| „Ei saanud sisse“ | `POST /api/haldus/visits/missed` `{bookingId}` | teade `noEntryDone`, kui `mailed` on `false`, siis `app.noEntryQuiet`, kadunud vastuse järel `app.noEntryMoved`, ja tagasi Tööd-vaatesse |
| „Jäi ära“ | `POST /api/haldus/visits/cancel` `{bookingId, reason}` | teade `visitCancelled` |

- Veebis ütleb „Ei saanud sisse“ alati, et klient sai teate (`haldus.html:2668`), ka siis, kui server kirja ei saatnud. Rakendus seda viga üle ei võta.
- `visits/missed` ei ole serveris korduskindel: teine päring nihutab visiidi veel ühe päeva võrra ja saadab uue kirja. Rakenduse lukk takistab topeltpuudet. Kui `done`, `missed` või `cancel` saab vastuseks võrguvea (`missed` ka 5xx), laadib rakendus enne nupu vabastamist `me` uuesti. Kui visiit on juba tehtud, liikunud (`scheduledAt` muutus) või tühistatud, näitab rakendus sama tulemust kui õnnestumisel ega saada uut päringut, muidu tuleb `netFail`. Kui ka see laadimine ebaõnnestub, jätab rakendus `missed`-i puhul visiidi endise aja meelde ja järgmine puude laadib enne saatmist uuesti: päring läheb ainult siis, kui visiit on näha liikumata. Nii ei liigu visiit kaks korda ja teine tühistamine ei anna eestikeelset viga „See visiit on juba tehtud või tühistatud“. Kadunud vastuse järel ei väida teade, kas klient sai kirja (`app.noEntryMoved`).
- Kui „Tehtud“ vastab `already` (kordus pärast võrguviga), jätab „Tehtud“ ekraan teate rea ära. Veebi „Klient teadet ei saanud“ võib siis olla vale.
- Vead tulevad `errText` kaudu. Nupp ütleb päringu ajal „Märgin…“ või „Tühistan…“.

**Tekstid (3a):** töölaua võtmed tulevad `desk.*` alla sõna-sõnalt veebist (`COPY` ja `haldus-ru.js`): `firstClientTitle`, `firstClientLead`, `todayEmpty`, `unmarkedTitle`, `unmarkedLead`, `didNotHappen`, `laterToday`, `tomorrowEyebrow`, `nowWord`, `todayWord`, `call`, `guideThere`, `access`, `accessLaterShort`, `jobLabel`, `svcSignCleaning`, `rowBring`, `flowersWord`, `bringFlowers`, `standing`, `waterMain`, `breaker`, `jobPhoto`, `floorPlan`, `noteForClient`, `notePh`, `done`, `saving`, `noEntry`, `doneNotified`, `doneNoNotice`, `nextTime`, `toMonthSummary`, `nextHome`, `backToDay`, `alreadyDone`, `doneQuiet`, `markedDone`, `markedDoneRhythm`, `noEntryDone`, `visitCancelled`, `cancelVisitTitle`, `cancelVisitHint`, `cancelVisitPh`, `keepVisit`, `cancellingVisit`, `netFail`, `saveFailed`, `sendFailed` ja `errMany`. Veebi `loadFailed` jääb välja, sest see ütleb „Vajuta Uuenda“ ja rakenduses seda nuppu pole: rakendus kasutab `app.loadFail`. Ainult rakenduse omad on kaks uut võtit, `app.noEntryQuiet` ja `app.noEntryMoved` (sõna-sõnalt `noEntryDone`-i esimene lause), mis lähevad läbi `/keelekontroll`-i. Kõigil võtmetel on ka `es`.

**Testid (3a)**, nimetatud väite järgi:
- Node:
  - `the app's copies of the desk's Tööd logic answer as haldus.html does` (`toolaud-kopia.test.js`);
  - `kuupaev.test.js` loeb faili `dates.json`, aadressi juhtumid loeb `haldus-core.test.js` failist `short-address.json`.
- Dart:
  - `dates_test.dart`, `address_test.dart` ja `today_test.dart` loevad samu faile;
  - `desk_state_test.dart`:
    - `Tehtud on the first card opens the Tehtud screen with the price of an own client`;
    - `a second tap while a call runs sends nothing`;
    - `a 401 on any desk call signs out`;
    - `Ei saanud sisse without a mail says the client got no notice`;
    - `back from the background after a minute reloads, after a day also validates, sooner it does nothing`;
    - `the day turns over at midnight`;
    - `Jäi ära sends the reason and keeps the text on an error`;
    - `Tehtud on an unmarked row says alreadyDone, doneQuiet, markedDoneRhythm or markedDone`;
    - `a timed-out Ei saanud sisse reloads and sends nothing more when the visit has moved`;
    - `after a lost answer and a failed reload, Ei saanud sisse looks before it sends again`;
    - `Ei saanud sisse that breaks with a 5xx after the move reloads and sends nothing more`;
    - `a timed-out Tehtud reloads: a done visit opens the Tehtud screen without the notice, an open one says netFail`;
    - `a timed-out Jäi ära reloads and sends nothing more when the visit is cancelled`;
    - `a pull during an action waits for its end, and a good reload clears the action's error`;
    - `an older GET me answer never overwrites a newer one`;
    - `a 401 on the return's validate signs out and loads nothing more`;
    - `a 401 for an old token keeps a new session`;
    - `a failed reload keeps the day and the door code`;
    - `every language has a date table row`;
  - `screens_test.dart`:
    - `the first visit is a card with Tehtud, the rest are rows`;
    - `the door code shows only inside its window`;
    - `system back from the visit card and Tehtud returns to Tööd`;
    - `opening → Tehtud is one tap`;
    - `Tööd shows the first unmarked visits, and their Tehtud says a toast instead of a screen`;
    - `a lost answer for a done visit opens the Tehtud screen without the notice row`;
    - `back from the visit card while Tehtud saves keeps Tööd under the Tehtud screen`;
    - `another visit opened while Tehtud saves: „Tagasi päeva juurde“ still goes to Tööd`;
    - `a sign-out while Tehtud saves opens no Tehtud screen over the sign-in`;
    - `a text area is one field for a screen reader, named by its label`;
    - ekraanide tabel saab Tööd-vaate (kaart, märkimata read, mõlemad tühjad olekud), visiidikaardi, „Tehtud“ ekraani ja alt avaneva lehe, kõik kõige pikemate vene andmetega. Musti nuppe loetakse ülemise ekraani kaupa, sest Tööd-vaate peal avatud leht annaks muidu kaks.

**Failid, mida tohib puutuda:**
- olemasolevad `mobile/lib/{api,app_state,main,shells,widgets,theme}.dart`;
- uued `mobile/lib/{dates,address}.dart` ja `mobile/lib/desk/*`;
- `mobile/test/*`, `mobile/pubspec.yaml` ja `mobile/pubspec.lock` (`timezone`, `url_launcher`) ning `mobile/assets/texts.json`;
- `mobile/android/app/src/main/AndroidManifest.xml` ja `mobile/ios/Runner/Info.plist` ainult siis, kui `launchUrl` ilma nendeta ei tööta (`<queries>` on vaja ainult `canLaunchUrl`-i jaoks, mida rakendus ei kasuta). Kasvu vundamendi sessioon muudab samal ajal `mobile/fastlane/`, `Gemfile`, `release.yml` ja `build.gradle.kts` allkirja plokki. Neid see lõik ei puuduta.
- `functions/test/fixtures/{dates,short-address,desk-today}.json`;
- `functions/test/{toolaud-kopia,kuupaev,haldus-core}.test.js`;
- see plaan.

Veeb ja server ei muutu.

**3b Soovid**

Selle pärast ei pea koduhoidja enam soovile vastamiseks brauserit avama: soov, vestlus, „Kinnita“, „Paku teist aega“, „Vasta“, „Kirjuta kliendile“ ja „Ütle ära“ on rakenduses, nagu veebi Soovid-vaates (`haldus.html:446–527`).

- **Ekraaniloogika** `mobile/lib/desk/requests.dart`: `extension Wishes on DeskView`, veebi meetodid samade nimedega:
  - rühmad `pendingRequests`, `proposedRequests`, `handledRequests` (kuni 30), `requestStatusLabel`, `requestChip` (toon `ok`, `neutral` või `warn`), `threadMessages`, `lastThreadText`, `hasNewClientMessage`;
  - kodu tingimused ja hind: `termsFor`, `termsIncluded`, `priceIncluded`, `listPriceFor` (veebi `availForm.extraPrices` on `provider.availability.extraPrices`), `priceApplies`, `termsLine`, `requestPriceShown`, `requestPriceSent`, `ownClientRequest`;
  - vormide algväärtused: `openConfirmRequest` ilma modaalita (kuupäev, kellaaeg, kestus, hind ja kellaaegade loend, kuhu lisandub soovitud või sama päeva koristuse kellaaeg), `proposeDays` (10 päeva homsest), `proposeClocks`, `proposeWished`, `openPropose` (jätab alles pakkumise, mis on 10 päeva sees), `durationOptions`;
  - `fmtDateLong` (kuupäeva kuju on sama mis päeva pealkirjal, `dayHeading`), `recordDate`, `inLang`;
  - malli avaldised: soovi rida (rida 464), kõneleja nimi vestluses, vastatud soovi aja rida (510) ja kattuva visiidi rida (587, 1320).
- **Koopiate test:** juhtumid on failis `functions/test/fixtures/desk-requests.json`. `toolaud-kopia.test.js` jooksutab neid veebi meetodite peal, `mobile/test/requests_test.dart` Darti koopia peal. Juhtumid katavad iga rühma ja olekusildi, vestluse vana kuju (`note` ja `providerMessage`), uue sõnumi märgi, tingimused (kehtiv, aegunud, garantii, kvoot), oma kliendi ja SUKODA kodu hinna, lillede hinna, soovitud kellaaja, mida loendis polnud, ühe erineva vööndiga töölaua ja kõik neli keelt.
- **Soovid-vaade** `requests_screen.dart`: kolm rühma veebi järjekorras, tõmme alla värskendab.
  - „Ootab vastust“: tühjana `wishesNone`. Kaardil on nimi, klient · aadress, saabumise aeg, viimane sõnum, soovi rida (küsimusel mitte), sissepääs ja varasemad sõnumid. Visiidisoovil on must „Kinnita“ ja valge „Paku teist aega“, all lingid „Vasta“ ja „Ütle ära“. Rikkel on must „Kinnita“ kogu laiuses ning lingid „Vasta“ ja „Pole garantii“. Küsimusel on ainult must „Vasta“ ja linke pole.
  - „Pakutud, ootab klienti“: nimi, klient · aadress, `proposedLine` ja link „Muuda pakkumist“.
  - „Vastatud“: rida koos märgiga „Uus sõnum“, viimase sõnumi, aja ja olekusildiga. Puudutus avab korraga ühe: sissepääs, kõik sõnumid koos ajaga ning kinnitatud, tehtud, vastatud või ära öeldud soovil valge nupp „Kirjuta kliendile“.
  - Igal ootel kaardil on oma must nupp, nagu veebis. Ekraanide tabel loeb Soovid-vaates musti nuppe kaardi kaupa, mujal ekraani kaupa.
  - Töölaua lehe külgedel on 17 px, nagu veebi `px-4` (`haldus.html:185`): 24 px juures murdus vene „Подтвердить“ 360 px laiusel sõna keskelt. Olekusilt võtab rea laiusest kõige rohkem 40 % ja murdub, et pikk silt („НУЖНО НОВОЕ ВРЕМЯ“) ei võtaks nimelt kogu rida.
- **Doki täpp:** `DockItem.dot`. Täpp on „Soovid“ ikoonil, kui `pendingRequests` pole tühi, nagu veebi mobiilidokis (rida 175). Ekraanilugeja kuuleb `app.wishesDot` („Uusi soove: {n}“). Veebi `newWishes` („{n} uut soovi“) ütleks ühe soovi kohta „1 uut soovi“, ja veebis on täpp ekraanilugeja eest peidus.
- **Kinnita** `confirm_screen.dart` (`haldus.html:1296–1325`):
  - Üleval „‹ Soovid“ (päringu ajal lukus), `confirmTime`, nimi · klient, plokk „Kliendile: {termsLine}“, kui see pole tühi, ja `confirmLead`.
  - Kuupäev avab süsteemi kuupäevavalija. Varaseim päev on töölaua vööndi täna (`todayStr`), viimane kahe aasta pärast. Kellaaeg ja kestus avavad loendi alt avanevas lehes. Väärtus on ühel real nagu veebi väljas, pikk kuupäev läheb väiksemaks.
  - Hinnaplokk: aja muutmisel hinda pole. Kui `priceIncluded`, on tekst `warrantyFree` (rike või garantii) või `includedPrice`. Muidu on tekstiväli (`maxLength` 60, nagu serveri `str(b.price, 60)`), kui `priceApplies`, ja oma kliendi kodus rida `priceToInvoice`.
  - Sõnum kliendile on üks rida (`maxLength` 300), vihje `msgPhClean` või `msgPhVisit`.
  - Nupp „Kinnita ja teavita“. Kattuvuse plokis on visiidid ja linnuke „Kinnita siiski“, nupp jääb vajutatavaks nagu veebis. Uus kuupäev, kellaaeg või kestus tühjendab kattuvuse ja linnukese, nagu veebi „Paku“: `force` läheb ainult nende visiitidega, mida ta nägi. Veebi kinnitus jätab need alles.
  - Hinnaread ja saadetav hind (`requestPriceSent`) arvutatakse kodu tingimustest nii, nagu need olid ekraani avamisel. Kui tingimused lõpevad ekraani lahtioleku ajal, ei lähe hinnaks sõnad „hinnas sees“.
- **Paku teist aega** `propose_screen.dart`: 10 päeva viies veerus, 8 kellaaega neljas veerus, sõnum (`maxLength` 300), kattuvuse plokk linnukesega „Paku siiski“, nupp „Paku {when}“. Nupp on lukus, kuni päev või kellaaeg puudub või kattuvus on kinnitamata. Päeva või kellaaja vahetus tühjendab kattuvuse. Päeva ja kellaaja nupud on päringu ajal lukus, et 409 kattuvused ei jääks teise päeva alla. Päevad ja hind arvutatakse ekraani avamisel ja need ei nihku keskööl.
- **Vasta, Kirjuta kliendile ja Ütle ära** kasutavad 3a lehte `msg_sheet.dart`. Pikkus on serveri piir: vastus ja sõnum 1500, keeldumine 600 märki. Vastus ja sõnum vajavad vähemalt 2 märki, keeldumine ainult rikke puhul. Lehe tekst on `DeskState`-is võtmega `tegevus:soovi id` (`reply:`, `message:`, `decline:`), nii et „Vasta“ tekst ei satu keeldumise lehele.
- **Tegevused** `DeskState`-is: `confirmRequest`, `proposeRequest`, `replyRequest`, `messageRequest`, `declineRequest`. Korraga käib üks tegevus, sama lukuga mis visiitidel. Vastus 409 `CONFLICT` annab kattuvad visiidid ilma veareata. Muu 409 (`busy`) ja muud vead annavad serveri lause lugeja keeles.
  - **Keeldumise järel** laaditakse `me` uuesti (veeb laadib ainult õnnestumisel). Kui soov pole enam ootel (vahepeal vastati veebis) või on tühistatud, läheb ekraan või leht Soovid-vaatesse ja serveri lause tuleb teatena.
  - **Kadunud vastus** (võrk või 5xx). Server ei kaitse „Paku“, „Kirjuta“ ja visiidisoovi „Vasta“ kordamise eest: iga päring lisab vestlusse sõnumi ja saadab perele kirja. „Kinnita“, „Ütle ära“ ja küsimuse „Vasta“ kordus saab 400 `answered`. Rakendus laadib `me` uuesti ja otsustab enne saatmist tehtud pildi järgi, kas päring jõudis kohale:
    - kinnitus, kui `confirmedAt` muutus (aja muutmise soov läheb olekusse `completed`, `haldus.js:2703`);
    - keeldumine, kui koduhoidja sõnumeid selle põhjusega on rohkem kui enne (server lisab põhjuse vestlusse). Tühja põhjuse korral, kui `declinedAt` muutus. Olek ei ütle midagi: pere sõnum viib soovi kohe tagasi ootele (`haldus.js:6742`) ja vahepeal veebis tehtud keeldumine muudaks `declinedAt`-i rakenduse vana pildi suhtes;
    - pakkumine, kui soovil on saadetud päev ja kellaaeg ning enne oli pakkumine teine või vestlusse tuli uus koduhoidja sõnum;
    - vastus ja sõnum, kui koduhoidja sõnumeid selle tekstiga on rohkem kui enne. Teksti võrreldakse serveri kujul: otstest tühikud maha, esimesed 1500 UTF-16 märki, uuesti tühikud maha.
  - Kui päring jõudis, sulgub ekraan nagu õnnestumisel, aga teade ei ütle „Klient sai teate“ (`app.confirmedQuiet`, `app.proposedQuiet`, `app.replyQuiet`, `app.declinedQuiet`, nagu 3a „Ei saanud sisse“). Kui ei jõudnud, tuleb `desk.netFail` ja tekst jääb lahtrisse. Kui soovi uues loendis pole (`me` annab 100 uusimat), sulgub ekraan ja midagi ei saadeta.
  - Kui ka uus laadimine ebaõnnestub, jätab rakendus tegevuse ja soovi kaupa (`/api/haldus/requests/reply w1`) saadetu, kontrolli ja lehe meelde (`_unsureWish`). Hea laadimine seda ei unusta, sest leht hoiab teksti alles. Teine tegevus samal soovil ei puuduta seda. Järgmine sama tegevus laadib enne saatmist ja saadab ainult siis, kui kontroll ütleb „ei jõudnud“. Iga muudatus lehe tekstis (`keepText`) lõpetab kontrolli: mida ta siis saadab, on uus sõnum, ka samade sõnadega.
- **Veebist ei võeta üle kahte viga:**
  - rikke kaart pakub „Paku teist aega“, mida server ei luba (`haldus.js:5255`). Rakendus seda nuppu ei näita;
  - aja muutmise kaart ei näita aega, mille pere loovutas. Rakendus näitab rida `app.wishWas` („Eelmine aeg: {when}“, `targetScheduledAt`). Vana visiit on juba vabastatud (`haldus.js:2033`), seepärast ei ütle tekst „praegune“.
- **Ekraanilugeja:** valikuväli (`PSelect`), päeva nupp (`PChoice`) ja linnuke (`PCheck`) annavad ekraanilugejale oma puudutuse, muidu ei saanud TalkBackiga päeva valida ega „siiski“ märkida. Olekusilt loeb sõna tavalise kirjana, mitte suurtähtedena, ja on 11 px nagu veebi `.h-chip`.
- **Teadaolevad piirid, nagu veebis:**
  - 320 px laiusel murduvad vene „Подтвердить“ ja „Предложить другое время“ sõna keskelt. Veebis lähevad need seal üle ääre;
  - kinnituse ja pakkumise päev ja kellaaeg on kodu kellas (`haldus.js:5217`, `5260`), sama päeva koristuse kellaaeg, kattuvate visiitide read ja vastatud soovi aeg aga töölaua kellas. Kui vööndid erinevad, võib eeltäidetud kellaaeg olla vale;
  - kui esimene „Kinnita“ alles käib, saab kordus 409 `busy` lausega „Klient kinnitab seda aega just praegu“;
  - kui server kukub pärast broneeringu tegemist, aga enne soovi olekut (`haldus.js:2717–2728`), jääb soov ootele ja uus „Kinnita“ teeb teise visiidi. See on serveri viga.
- Teenuse nimi on lugeja keeles: rakendus kasutab 3a `nameOf`-i (`serviceNames`).
- **Tekstid:** 79 `desk.*` võtit veebist sõna-sõnalt (`keeled.test.js` valvab) ja kuus rakenduse oma võtit (`app.wishWas`, `app.wishesDot` ja neli vaikset teadet), mis lähevad läbi `/keelekontroll`-i.
- **Küsimus Markole (raha, veeb ja rakendus koos):** kodus, mille tingimused sisaldavad koristust, ütleb kinnituse ekraan pere enda hinnaga teenuse (oma teenus või lilled) kohta „Hinnas sees“, aga saadab pere valitud hinna ja server paneb selle visiidile ning kuu kokkuvõttesse (`haldus-core.js:2121`). Nii teeb ka veeb (`haldus.html:1310–1315`, `3590–3592`). Kumb on õige: kas see läheb arvele selle hinnaga (siis peab ekraan hinda näitama) või on hinnas sees (siis ei tohi hinda saata)? Rakendus kopeerib veebi, kuni see on otsustatud.
- **Testid:** `wishes_state_test.dart`: iga tegevuse päring ja keha; 409 annab kattuvused ja „siiski“ saadab `force: true`; `busy` ja 400 annavad serveri lause; kadunud vastus: aja muutmise kinnitus `confirmedAt` järgi (jõudis ja ei jõudnud), keeldumine põhjuse järgi ka siis, kui pere kirjutas kohe vastu, veebis vahepeal tehtud keeldumine ei loe, sama päeva ja kellaaja pakkumine ilma uue sõnumita, vestluses varem olnud tekst, 1500 märgi järgi lõigatud tekst, ebaõnnestunud uue laadimise järel hea laadimine, teine tegevus samal soovil ei kustuta kontrolli, lehe muutmine lõpetab kontrolli, loendist kadunud soov sulgeb ekraani; vahepeal vastatud soov sulgeb ekraani ja lehe; lukk koos visiitidega. `screens_test.dart`: kolm rühma ekraanil veebi järjekorras, doki täpp ja täpi puudumine, küsimuse kaardil pole linke, rikke kaardil pole „Paku teist aega“, aja muutmisel on eelmine aeg, kinnituse algväärtused ja saatmine, oma kliendi hinnakirja hind ja hinnas sees koduga tühi hind, „Kinnita siiski“ saadab `force: true`, vahepeal vastatud soov sulgeb kinnituse, pakkumise nupp on lukus kuni päeva, kellaaja ja kattuvuse linnukeseni (mõlemas järjekorras), uus päev pärast „siiski“ tühjendab kattuvuse, „Vasta“ tekst ei satu „Ütle ära“ lehele, keeldumise kohustuslik tekst, ekraanilugeja puudutus kuupäeval, päeval ja linnukesel, ning Soovid, Vasta, Kinnita ja Paku kattuvusega 320 ja 390 px laiusel eesti, inglise ja vene keeles.
- **Kontroll (`/verify`, 3b):** emulaatoris saadab iga soovi tegevus kodule kehtiva e-postiga 500 pärast kirjutamist, sest emulaatori kirja varuvariant kukub (`functions/index.js:236`). See on päris „päring jõudis, vastus kadus“, seega:
  - kodu kehtiva e-postiga: „Paku“, „Vasta“, „Kirjuta“ ja „Kinnita“ annavad rakenduses õnnestumise vaikse teatega, `messages` kasvab täpselt ühe võrra, teist broneeringut ei teki;
  - kattuvus ja „siiski“, aja muutmise „Kinnita“ (vana broneering liigub, olek `completed`), „Ütle ära“;
  - lennukirežiim: `netFail`, tekst jääb lahtrisse, Firestore ei muutu;
  - soov, millele vastati vahepeal mujal: serveri lause ja kaart liigub vastatute alla;
  - iga sammu eel ja järel `serviceRequests/<id>` (`status`, `proposal`, `messages` pikkus, `confirmedAt`, `declinedAt`) ja `bookings` selle `requestId`-ga; ekraanipildid nelja keelega.

**Kontroll (`/verify`)**: `npm run check` ja `flutter test`. Androidi emulaator Firebase'i emulaatori vastu (projekt `demo-sukoda`). Andmed paneb sisse skript sessiooni kraadikaustas (`emu/seed3.js`, ainult emulaator): koristaja töölaud, millel on täna kaks visiiti (ühel lilled kaasas), homme üks ja eilsest üks märkimata, ning remondimehe töölaud ühe tööga.
- Kood on näha enne ja pärast oma akent õigesti.
- „Tehtud“: `bookings.status` ja `orders.totalVisits` enne ja pärast, kordus annab `already`.
- „Ei saanud sisse“: visiit liigub +1 päev, kordus lennukirežiimis ei liiguta midagi.
- „Jäi ära“: visiit kaob päevast.
- Kustutatud sessioon viib sisenemise juurde. Rakendus üle minuti taustal.
- Ekraanipildid eesti, inglise ja vene keeles.

`mailed: true` teed emulaatoris kontrollida ei saa, sest `sendEmail`-i varutee kukub (lõik 2). Selle katab Darti test ja Marko demokonto.

**Teadaolevad piirid:** koopiate test lukustab ka veebi vead, mis praegu rakendusse kaasa tulevad:
- koristaja ja remondimehe ühisel töölaual pole remonditöö kaardil kirjeldust, fotot, peakraani ega kilpi;
- „Jäi ära“ teade ütleb alati, et klient sai teate;
- „Tehtud“ ekraani „Kuu kokkuvõttesse“ liidab kõik selle kodu sama päeva visiidid, ka eraldi kaardil oleva hilisema lisatöö, mis pole veel tehtud (veebi `markTodayDone`).

Taustal suletud rakendus ilma võrguta ei näita ukse koodi (otsus 3: andmed on ainult mälus). Telefoni rakenduste vahetaja pilt võib koodi ja aadressi kettale salvestada, kui rakendus läheb koodi aknas taustale. Osast 4b alates võib pilt hoida ka kodu kaardi andmeid (pere e-post ja telefon, märkmed endale) ja uuesti saadetud omaniku linki. „Kopeeri“ jätab lingi telefoni lõikelaua ajalukku. Brauseris on veeb samas seisus.

Märkimata visiidid on Tööd-vaates kaardi kohal, nagu veebis. Kui neid on, jääb kaardi „Tehtud“ iPhone'i kõrgusel ekraani alla ja vajab kerimist.

### Lõik 4: töölaud, Kodud ja Kalender

Selle pärast ei pea koduhoidja enam brauserit avama, et visiiti lisada, aega muuta, kalendrit vaadata, uut klienti lisata või kutselinki jagada: kõik see on rakenduses.

Lõik tuleb neljas osas, igaüks oma commit'iga:
- **4a Kalender ja visiidi vorm:** kuu kalender, päeva visiidid, „Lisa visiit“ ja „Muuda aega“. Tööd-vaate lingid „Ava kalender“, „Lisa visiit“, „Kalender“ ja homsed read hakkavad tööle.
- **4b Kodud:** nimekiri ja otsing, kodu kaart koos tulevaste visiitidega ja „Arvele“ plokiga, kutselink QR-koodi ja jagamisega, „Saada rakenduse link uuesti“ ja „Lõpeta koostöö“.
- **4c Lisa klient:** vorm, lisateenuste read ja valmis-vaade. See on omaette osa, sest selles on paketi piir, korduskindlus ja kõige rohkem kirju.
- **4d Kodu kaardi vormid:** korduv graafik, kes saab teated ja märkmed.
- **4e Kodu rütm ja eemalolek:** read oma nuppude ja kinnitustega, iga nupp on eraldi päring.

4a tuleb esimesena, sest kodu kaart avab sama visiidi vormi. Osad 4b–4d saavad oma tehnilise plaani siia oma alguses.

**Vundament (4a)**
- **Laaditud vahemik:** `DeskState` hoiab kahte vahemikku: küsitud ja laaditud.
  - Iga laadimine, ka tegevuse järel ja taustalt naastes, küsib korraga täna−70…täna+100 ning kalendri kuu 40 päevaga kummalegi poole. Kuu asendab eelmise ja kalendrist lahkudes küsitakse jälle tavaline vahemik. Veeb liidab kuud kokku. Rakendus laadib aga ka iga tegevuse järel ja rakendusse naastes, nii et läbi sammutud kuud kuhjuksid. Kas kohe laadida, otsustab viimane vastus. Mida järgmisena küsida, otsustab järgmine päring, sest pärast kalendrist lahkumist võib viimane vastus hoida kuud, mida järgmine päring enam ei küsi.
  - Laaditud vahemik tuleb ainult õnnestunud vastuse väljast `range` (`haldus.js:4702`), nagu veebi `loadData`.
  - `ensureMonth(kuu)` vaatab kuu esimest ja viimast päeva. Kui laaditud vahemik neid ei kata, küsib see 40 päeva kaugemale ja laadib, nagu veebi `ensureRange` (`haldus.html:2058`). Veeb vaatab ainult 1. päeva (tagasi) või 28. päeva (edasi), nii et 29.–31. võivad puududa.
  - Tegevuse ajal laadimine ootab tegevuse lõppu, nagu tõmme Tööd-vaates, ja siis küsitakse laiem vahemik.
  - Laadimata päeval pole silte ega lauset `calEmpty`. Laadimise ajal on lahter tühi, vea korral on ekraanil rida `app.loadFail` ja järgmine noole puudutus proovib uuesti.
- **Kalendri loogika** `mobile/lib/desk/calendar.dart` (laiendus `Calendar` klassile `DeskView`, nagu `requests.dart`) kopeerib `haldus.html`-i meetodeid samade nimedega:
  - `calCells` (esmaspäevast algav ruudustik, tühjad lahtrid kuu ees ja taga), `calMonthLabel` ja `dayVisits` (tühistatud välja, aja järgi);
  - `chipClass` toonina: tehtud on `ok`, lisatöö (`kind: extra`) `warn`, muu aktsenditoon;
  - `holidayName` koos funktsioonidega `easter` ja `holidays` (`haldus.html:1860–1868`). Nimed on eesti keeles kõigis keeltes, nagu veebis, ja ainult siis, kui töölaua riik on Eesti või puudub;
  - `visitRowMeta`, `visitRowSide`, `visitIsLive` ja `visitIsPast`. `visitIsPast` võrdleb ISO-tekste nagu veeb, aga `DeskState`-i kellaga, mitte päris kellaga;
  - visiidi vormi algväärtused (`openVisitModal`, `haldus.html:2524`): kestus on muudetava visiidi pikkus, muidu graafiku kestus, muidu suuruse järgi 120, 180 või 240, teistel ametitel 60. Kellaaeg tuleb graafikust, muidu 10:00. Lisaks `activeCustomers` ja `syncVisitPrice`;
  - `isPast`: päev ja kellaaeg töölaua vööndis on hetk, nagu `tallinnDateTimeToIso`.
- **Kuu nimi:** `dates.dart` saab nimetavas käändes kuud keele kaupa. Eesti keeles on see veebi `MONTHS` („Detsember 2026“). Teistes keeltes on see Node'i `{ month: 'long', year: 'numeric' }` kuju suure algustähega: „December 2026“, „Декабрь 2026 г.“, „Diciembre de 2026“.
- **Koopiate test:** juhtumid on failis `functions/test/fixtures/desk-calendar.json`, mida loevad `toolaud-kopia.test.js` (lehe enda meetodid, `easter` ja `holidays` võetakse lehelt tekstina) ja `mobile/test/calendar_test.dart`. Juhtumid:
  - kuu algab esmaspäeval, kuu algab pühapäeval, liigaasta veebruar;
  - tühistatud visiit ei ole lahtris (kolm silti ja „+N“ kontrollib ekraanitest);
  - lihavõtetest sõltuvad pühad 2026. ja 2027. aastal; teise riigi töölaual pühi pole;
  - kuu nimi neljas keeles;
  - `visitRowSide` tehtud visiidil koos hinnaga ja möödunud märkimata visiidil;
  - `visitRowMeta` kodu kaardil ja kalendris ning lillevisiidil;
  - vormi kestus muudetaval visiidil, graafikuga kodus, suuruse järgi ja remondimehel.

**Ekraanid (4a)**
- **Kalender** (`calendar_screen.dart`, `haldus.html:345–402`) on eraldi ekraan ilma dokita, nagu visiidikaart, ja sellel on link „‹ Tööd“.
  - Kuu pealkiri on kahe noole vahel (`prevMonth`, `nextMonth`). Selle all on nädalapäevade rida (`calWeekdays`) ja seitsme veeruga ruudustik.
  - Lahtris on päeva number (täna aktsendiga), riigipüha punane täpp, kuni kolm silti kliendi eesnimega ja „+N“. Telefonis on lahter 56 px kõrge ja kellaaega sildil pole, nagu veebis. Möödunud päev on kreemjas, valitud päev aktsenditooniga, tänasel on raam.
  - Päeva puudutus valib päeva ja teine puudutus tühistab valiku. Kuu vahetus tühistab valiku ja laadib vajaduse korral vahemiku.
  - Valitud päeva all on pealkiri (`capFirst(fmtDateLong)`, püha nimi punasega) ja väike nupp „Lisa visiit“. Päeval ilma visiitideta on `calEmpty`. Visiidid on read nagu veebis: kellaaeg, tänav, `visitRowSide`, `visitRowMeta`, märkus ja „Kliendile:“ märkus.
  - Elava visiidi real on lingid „Tehtud“ (ainult möödunud visiidil), „Muuda aega“ ja „Tühista“. „Tehtud“ ja „Tühista“ kasutavad 3a toiminguid (`markDone(screen: false)`, tühistamise leht). Nende viga on kalendri ülaosas, nagu veebi `globalError` iga vaate kohal.
- **Visiidi vorm** (`visit_form_screen.dart`, `haldus.html:884–939`): pealkiri on „Lisa visiit“ või „Muuda visiidi aega“. Muutmisel on alapealkiri „nimi · praegu {aeg}“.
  - Väljad:
    - klient, ainult lisamisel (valikuleht ridadega „nimi · aadress“);
    - kuupäev, kellaaeg, püha rida ja kestus;
    - visiidi tüüp, ainult lisamisel: koristajal on esimene rida „Tavakoristus“, teistel ametitel on valitud kataloogi esimene rida (`haldus.html:2530`);
    - hind, ainult lisamisel ja kui `priceApplies` (kuni 60 märki), oma kliendil koos reaga `priceToInvoice`. Väli algab tühjana nagu veebis, hinnakirja hind tuleb kliendi või tüübi valikuga (`syncVisitPrice`);
    - märkus endale (kuni 500 märki) ja sõnum kliendile (kuni 300 märki, ainult lisamisel);
    - eemaloleku hoiatus, kattuvad ajad, „Salvesta siiski“, „Saada kliendile … kinnitus“ ja must „Salvesta“.
  - Kellaaegade loendis on ka vormi enda kellaaeg (näiteks graafiku 09:15), kui seda loendis pole. Muudetaval visiidil on kestuste loendis ka visiidi enda pikkus. Veeb teeb 100-minutilise visiidi aja muutmisel selle vaikselt 180-minutiliseks (`haldus.html:2530`), rakendus jätab pikkuse alles.
  - Kuupäeva valik: lisamisel alates varasemast päevast, kas täna−70 või vormi enda päev, sest möödunud visiidi saab lisada tehtuna. Muutmisel alates tänasest.
  - Kliendi, päeva, kellaaja või kestuse muutus kustutab kattuvad ajad, eemaloleku hoiatuse ja „Salvesta siiski“ linnukese, nagu 3b „Kinnita“. Veebis jäävad need alles.
  - Kui mõni teine toiming käib (näiteks „Tehtud“ Tööd-vaates), ootab „Salvesta“ selle lõppu.
  - Kui valitud aeg on möödas, on pealkiri „Lisa tehtud visiit“ (`visitDoneAdd`) ning sõnumi väli ja teate linnuke on peidus. Server ei saada tehtud visiidi kohta kirja (`haldus.js:5064`). Veebi mall on just nii kirjutatud, aga `visitModal.completed` ei saa seal kunagi tõeseks.
- **Tööd:** tühja päeva kaardil on nupp „Ava kalender“. Homsed read avavad kalendri sellel päeval. Päeva all on lingid „Lisa visiit“ (tänane päev) ja „Kalender“.
- **Tagasi:** Androidi tagasi-nupp ja iOS-i servapühe viivad vormilt sinna, kust see avati, ja kalendrist Tööd-vaatesse. Päringu ajal on tagasi lukus, nagu „Kinnita“ ekraanil.

**Päringud ja vastused (4a)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| „Salvesta“ uuel visiidil | `POST /api/haldus/visits` `{orderId, date, time, durationMin, serviceId, price, note, customerNote, force, notify, completed}` | teade `visitAddedDone`, `visitAdded` või `visitAddedQuiet` ja tagasi; 409 `CONFLICT` näitab kattuvaid aegu, 409 `AWAY` eemaloleku hoiatust |
| „Salvesta“ muudetaval visiidil | `POST /api/haldus/visits/reschedule` `{bookingId, date, time, durationMin, note, force, notify}` | teade `visitMoved` või ilma teateta `app.movedQuiet` ja tagasi; 409 `CONFLICT` nagu ülal |
| „Tehtud“ ja „Tühista“ real | 3a päringud | 3a teated |

- **Miks kadunud vastust valvatakse:** kumbki päring ei ole serveris korduskindel. Teine lisamine teeb teise visiidi. Tehtud visiidil jätab server kattuvuse kontrolli vahele (`haldus.js:5046`), nii et kordus annab teise tehtud visiidi, `totalVisits` +2 ja topeltrea kuu kokkuvõttesse. Iga aja muutmine saadab kliendile kirja.
- **Õnnestunud vastus:** mõlemad päringud saadavad 200-ga salvestatud visiidi (`booking`). Rakendus paneb selle kohe andmetesse ega oota järgmist laadimist. Muidu võtaks järgmine salvestus oma „enne“ pildi vanast andmest, kui laadimine pärast eelmist ebaõnnestus, ja peaks eelmist visiiti kaotatuks. Aja muutmise vastus on visiit enne kirjutamist uue algus- ja lõpuajaga (`haldus.js:2021`), seega paneb rakendus sinna ise vana algusaja (`previousScheduledAt`) ja märkuse, nagu server need kirjutas.
- **Kadunud vastus, lisamine:** kui kuupäev või sellega külgnev päev on laaditud vahemikust väljas, laadib rakendus enne saatmist selle vahemiku. Siis jätab ta meelde visiitide id-d. Kui vastuseks tuleb võrguviga või 5xx, laadib ta `me` uuesti. Lisamine jõudis kohale, kui kodu juures on tühistamata visiit, mille id-d enne polnud ja mida rakendus pole ise 200-ga salvestanud, millel on `source: 'provider'`, sama `serviceId` (Tavakoristusel `null`) ja sama kestus ning mis algab saadetud päevast ja kellaajast töölaua vööndis kuni 14 tunni kaugusel. Server loeb aega kodu vööndis ja vööndid on üksteisest kuni 14 tunni kaugusel. Sama kellaaeg järgmisel päeval on teine visiit. Nii leitakse ka lisatöö, mis lisati „Salvesta siiski“-ga koristuse ajale. Kohale jõudnud lisamine annab vaikse teate (`visitAddedQuiet` või `visitAddedDone`), muidu tuleb `netFail`.
- **Kadunud vastus, aja muutmine:** muudatus jõudis kohale, kui `scheduledAt`, `endTime` või `previousScheduledAt` erineb saatmise eelsest pildist (server kirjutab `previousScheduledAt`-i igal muutmisel, `haldus.js:2003`) ja kestus on saadetud kestus. Siis tuleb `app.movedQuiet` „Aeg on muudetud.“, muidu `netFail`. Kui visiiti uues loendis pole või see pole enam `scheduled` ega `confirmed`, ütleb rakendus `app.visitGone` „Seda visiiti ei saa enam muuta.“, vorm sulgub ja midagi ei saadeta. Seda kontrollitakse enne kohalejõudmist. Hilisem õnnestunud aja muutmine kustutab sama visiidi meeldejäetud kadunud muutmised, sest nende „enne“ pilt on vana.
- **Kui ka laadimine ebaõnnestub:** rakendus jätab meelde visiidi tunnuse ja kontrolli. Lisamisel on tunnus kodu, päev, kellaaeg ja tüüp, aja muutmisel visiit, päev, kellaaeg ja kestus. Järgmine sama tunnusega „Salvesta“ laadib enne ja saadab ainult siis, kui esimene ei jõudnud kohale. Märkus, hind, sõnum, linnukesed ja `completed` tunnust ei muuda, ja hea laadimine seda ei unusta.
- **Teadaolev piir:** vormi päev ja kellaaeg on töölaua vööndis, server loeb neid kodu vööndis (`haldus.js:5030`, `5077`; `main.js:171`). Kui vööndid erinevad, nihutab muutmata „Salvesta“ visiiti vööndite vahe võrra ja „möödunud“ aeg võib serveri jaoks olla tulevik (400). Veeb teeb sama ja `customers` vööndit ei kanna.
- Vead tulevad `errText` kaudu vormi vearidadele, 401 logib välja.

**Tekstid (4a):** veebist tulevad sõna-sõnalt võtmed `tabCalendar`, `openCalendar`, `prevMonth`, `nextMonth`, `calWeekdays`, `calEmpty`, `addVisit`, `cardDone`, `cardUnmarked`, `cardFlowers`, `changeTime`, `cancelVisitShort`, `toClientPrefix`, `visitChange`, `nowAt`, `clientLabel`, `pickClient`, `isHoliday`, `visitType`, `regularClean`, `pickVisitType`, `priceClientOpt`, `noteSelf`, `noteSelfPh`, `visitMsgPh`, `clientAwayDay`, `saveAnyway`, `notifyClient`, `savingProfile`, `save`, `visitAdded`, `visitAddedQuiet`, `visitAddedDone`, `visitMoved` ja `visitDoneAdd`. Ainult rakenduse omad on `app.movedQuiet` (`visitMoved`-i esimene lause) ja `app.visitGone`, mis lähevad läbi `/keelekontroll`-i.

**Testid (4a)**, nimetatud väite järgi:
- Node: `the app's copies of the desk's Kalender logic answer as haldus.html does`.
- Dart, `calendar_test.dart`: sama fail.
- Dart, `visits_state_test.dart`:
  - `a new visit sends the web's body and the toast says whether the client got a confirmation`;
  - `a past time sends completed and says the completed visit is added`;
  - `an overlap shows the visits and Salvesta siiski sends force`;
  - `an away day shows the warning and Salvesta siiski sends force`;
  - `a lost answer on a new visit that landed says it quietly and sends nothing more`;
  - `a lost answer on a new visit that did not land says netFail, and the next save reloads before it sends`;
  - `a lost answer on a moved visit that landed says the time is changed`;
  - `a month inside the range loads nothing, a month outside it loads once, and only the month on screen is kept`;
  - `a lost answer on an extra added at the cleaning's time is found by its new id`;
  - `a lost answer on a home in another zone is found and nothing is sent again`;
  - `a lost past visit retried after its start sends nothing more`;
  - `an edited note after a lost answer still checks before it sends`;
  - `a lost length-only change is not called moved`;
  - `a moved visit with the notice off says movedQuiet`;
  - `a date past the loaded range loads it before the visit is sent`;
  - `a failed month load leaves the month unloaded and the next arrow tries again`;
  - `a month load during an action waits for its end and keeps the wider range`;
  - ülevaatuse järel: `a visit saved before is not taken for a lost one when the reload after it failed`, `a second move after a reload that failed is not called moved when it is lost`, `a saved visit is in the data at once, even when the reload after it fails`, `a lost visit cancelled meanwhile is sent again when it is added again`, `a lost move whose visit was cancelled meanwhile closes the form with a sentence and sends nothing`, `a lost move is not called moved after the visit was moved elsewhere`, `a visit saved after a lost one is not taken for it when the lost one is saved again`, `two saves offline after a lost answer, then online: one visit`, `a home whose zone puts the visit on the desk's day before is found`, `a visit of another home / another type / another length / the next day at the same time added meanwhile is not taken for the lost one`, `a lost answer that did not land says netFail and the next save sends it`, `a lost past visit that landed says the done visit is added`, `a far day whose load fails is not sent`, `a lost change the web made meanwhile with another length is not called moved`, `a lost far visit saved again after Kalender was left is found, not sent twice`, `a far visit lost after Kalender showed its month is found by the reload`, `Kalender opened again on a month the last answer still holds keeps it in the next reload`.
- Dart, `screens_test.dart`:
  - `Ava kalender on the empty day opens this month`;
  - `a row of tomorrow opens the calendar on that day`;
  - `a day shows its visits, a second tap hides them, the arrows change the month`;
  - `Lisa visiit from a day opens the form on that day`;
  - `Muuda aega opens the form with the visit's day, time and length`;
  - `a new time in the form clears the overlap`;
  - `a new hour, length or client clears Salvesta siiski, after an overlap and after an away day`;
  - `a typed message is not sent once the time is past`;
  - `a day with five visits shows three names and +2`;
  - `a failed Tehtud on a Kalender row says why there`;
  - `Salvesta waits while another action runs`;
  - `leaving Kalender asks for the usual range again`;
  - `a screen reader can tap a day and the month arrows`;
  - `Muuda aega keeps a 10:15 start and a 100-minute length`;
  - `a past time hides the message and the notice and says Lisa tehtud visiit`;
  - `an unloaded day says nothing is there only after it is loaded`.

**Veebist ei võeta üle (4a)**
- „Aeg on muudetud. Klient sai teate.“ tuleb ainult märgitud teate linnukesega. Muidu tuleb `app.movedQuiet`, sest veebi lause (`haldus.html:2570`) oleks vale.
- „Muuda aega“ jätab visiidi enda kellaaja ja pikkuse alles ka siis, kui neid loendis pole.
- „Muuda aega“ ei näita välja „Sõnum kliendile“: veeb näitab seda, aga ei saada (`haldus.html:924`, `2560`), nii et kirjutatu kaoks.
- Möödunud aja korral peidetakse teate linnuke ja sõnum ning pealkiri on „Lisa tehtud visiit“, nagu veebi mall on kirjutatud.
- Kuu laadimine vaatab kuu mõlemat otsa.

**Kontroll (`/verify`, 4a):** `npm run check`, `flutter analyze` ja `flutter test`, siis Androidi emulaator Firebase'i emulaatori (`demo-sukoda`) vastu. Iga sammu eel ja järel vaadatakse kodu `bookings` (`status`, `scheduledAt`, `endTime`, `previousScheduledAt`, `price`) ja `orders.totalVisits`:
- linnukeseta lisamine: 200 ja üks uus broneering;
- linnukesega lisamine kodule, millel on e-post: server kirjutab ja vastab 500, sest emulaatoris kukub kirja varutee. See on päris kadunud vastus: rakendus ütleb vaikselt „lisatud“, broneeringuid on täpselt üks rohkem ja teine puudutus ei lisa midagi;
- möödunud aeg: `completed`, `totalVisits` +1, kirja pole;
- lisatöö koristuse ajal: 409, „Salvesta siiski“;
- eemaloleku päev: 409 `AWAY`, „Salvesta siiski“;
- aja ja ainult kestuse muutmine ilma võrguta: `netFail` ja Firestore ei muutu;
- viis kuud edasi ja tagasi: `from` ja `to` kasvavad ainult siis, kui kuu jääb vahemikust välja;
- ekraanipildid et, en, ru ja es keeles.

### Osa 4b: Kodud, kodu kaart ja kutselink

Selle pärast ei pea koduhoidja enam brauserit avama, et kodu andmeid, järgmisi visiite või kuu arvet vaadata või uuele kliendile kutselinki näidata.

**Loogika (4b)** `mobile/lib/desk/homes.dart`, laiendus `Homes` klassile `DeskView`, kopeerib `haldus.html`-i meetodeid samade nimedega. Mis `DeskView`-s juba olemas on (`whenMid`, `recordDate`, `maintName`, `nameOf`), seda kasutatakse uuesti.
- nimekiri: `filteredCustomers(q)` (`haldus.html:2235`, ainult nimi ja aadress, väiketähtedega, tühikud ära), `homeWhen` (2466) koos `roleLabel`, `nextVisitFor` ja `awayLabel` (3173). „Praegu“ on `DeskState`-i kell, nagu 4a `visitIsPast`;
- kaardi päis ja faktid: `clientSource` (3181), `sizeLabel` (2308) ja oleku rida (`clientEnded`, `clientPaused`, `clientActive`, `haldus.html:1083`);
- kodu profiil: `visibleHomeProfileFields` (2453; `access` mitte kunagi, lillerida ainult Eesti kodul, teistel ametitel ainult `pets`, `allergies` ja `specialRequests`) ja `hasHomeProfile`;
- alamekraanide read: `scheduleLabel` (2309, nädalapäev töölaua keeles), `rhythmLine`, `awayLine` ja `contactsLine` (3166–3171);
- „Arvele“: `homeInvoice` (3412), `invoiceMonthLabel` (3303), `euroLabel`, `sumWord` ja `invoiceLine` (3402);
- tulevased visiidid: `customerUpcoming` (2356).
- **Koopiate test:** juhtumid on failis `functions/test/fixtures/desk-homes.json`, mida loevad `toolaud-kopia.test.js` ja `mobile/test/homes_test.dart`, nagu 4a-s. Juhtumid:
  - otsing nime ja aadressi järgi, suured tähed ja tühikud, ilma tulemuseta;
  - `homeWhen`: järgmine visiit, rütm, `needsTime`, lõppenud kodu, eemal praegu, 14 päeva pärast ja 15 päeva pärast, remondimehe kodu;
  - `clientSource` arendaja, oma ja SUKODA kliendiga;
  - profiili väljad koristajal Eestis ja välismaal ning remondimehel;
  - `scheduleLabel` hinnaga ja peatatud graafikuga neljas keeles;
  - `contactsLine` (teateta kontakt jääb välja), `awayLine`, `rhythmLine` inglise keeles kataloogi nimega;
  - „Arvele“ kahe kuuga: summa, `includedPrice` ja `agreedPrice`, read hinnaga ja ilma, kuu nimi neljas keeles.

**Ekraanid (4b)**
- **Kodud** (dokis, `homes_screen.dart`, `haldus.html:404–425`):
  - otsinguväli ainult siis, kui kodusid on (`searchHomes`). Otsing jääb alles, kui dokk vahepeal teise vaatesse viib, nagu veebi `customerSearch`;
  - tühjal nimekirjal `homesNoMatch` või `homesEmpty`;
  - read: nimi, aadress ja `homeWhen`, puudutus avab kodu kaardi;
  - rea all link `inviteRow` (kui `provider.inviteUrl` on olemas), mis avab kutselingi ekraani. Nupp „Lisa klient“ tuleb osas 4c;
  - tõmme alla laadib uuesti, nagu Tööd ja Soovid.
- **Tööd, esimene päev** (`haldus.html:203–208`): kui kodusid pole ja `inviteUrl` on olemas, on kaardil hall nupp `shareInviteBtn`, mis avab kutselingi. Kutselingi tagasi-link nimetab vaate, kust see avati (Tööd või Kodud). „Lisa klient“ tuleb sinna osas 4c.
- **Kodu kaart** (`homes_screen.dart`, `haldus.html:1073–1172`) on eraldi ekraan ilma dokita, link „‹ Kodud“. See loeb kodu iga kord `DeskView`-st id järgi, nii et laadimine uuendab kaarti. Kui kodu loendist kaob, sulgub kaart, kui see on pealmine ekraan. Vormi, lehe või dialoogi all jääb kaart viimase pildiga ja ilma nuppudeta (ka visiidiridadel pole linke) ning sulgub, kui see jälle pealmiseks saab. Lõpetamise järel sulgub kaart üks kord.
  - päis: nimi, aadress, `clientSource` silt;
  - faktiread: e-post avab `mailto:`, telefon `telHref` (3a `openLink`), telefoni puudumisel `noPhone`; suurus ja olek. E-posti ja telefoni rida on puudutatav kogu laiuses (sõrm leiab selle ka kindaga). Silt võtab kuni poole reast ja murdub, nagu `PLine` (hispaania „Correo electrónico“);
  - kodu profiil, kui mõnel `visibleHomeProfileFields` väljal on väärtus. Read on tavalise kirjaga ja ülaservas, nagu veebi `p-line is-top`. Faktiread on rea keskel, nagu `is-static`. Ukse kood ei jõua kaardile kunagi. Veeb näitab pealkirja ilma ridadeta, kui kodus on ainult ukse kood (veebi viga, Markole);
  - rolli silt kopeerib veebi. Garantiikodul ütleb veeb `routeWarranty` („Garantii teated lähevad“), mis on suunamise tekst, mitte rolli nimi. Rakendus kopeerib seda, ja veebi viga läheb Markole, et parandada mõlemad korraga;
  - alamekraanide read (graafik, rütm, eemalolek ja kontaktid `canEditHome` korral, graafik, rütm ja eemalolek ainult aktiivsel kodul, märkmed alati) pealkirja ja reaga. Osas 4b ei ole need puudutatavad ega näita noolt, osa 4d avab neist ekraanid;
  - „Arvele“ (`invoiceForClient`, `invoiceOwn`), kui `homeInvoice` pole tühi;
  - `upcomingTitle` ja aktiivsel kodul link „Lisa visiit“ (4a vorm selle koduga), `noUpcoming` või read. Read on 4a kalendri read (`DayRow`, avalikuks), ainult rea nimi on `whenLine(b.scheduledAt, false)` ja meta `visitRowMeta(b, true)`. „Tehtud“, „Muuda aega“ ja „Tühista“ teevad sama mis kalendris. „Lisa visiit“ ja „Muuda aega“ avavad vormi, mille tagasi-link on kodu nimi (veebi `formBack`; tühja nime korral `tabHomes`);
  - „Saada kliendile link uuesti“ (`sendAppLink`, `sending`), kui `source == 'manual'` ja `canEditHome`. Pärast vastust on all rida lingiga ilma `https://`-ta ja nupuga `copyWord`. Link jääb kaardile, kuni kaart sulgub, nagu veebi `detail.inviteUrl`;
  - „Lõpeta koostöö“ (`endClient`), kui kodu on aktiivne ja `source == 'manual'` või `!canEditHome`. Telefoni dialoog (`AlertDialog.adaptive`, iOS-is Cupertino nupud paketist `cupertino_ui`, Androidis taust `C.paper`, mitte teema lilla pind) `endClientAsk`, nupud `endClient` ja `cancel` („Loobu“).
- **Kutselink** (`homes_screen.dart`, `haldus.html:427–444`): `inviteTitle`, `inviteLead`, valge kast QR-koodiga (`qr_flutter`, veaparandus M nagu `functions/lib/qr.js`, `semanticsLabel: inviteTitle`), `scanQrHint`, link ilma `https://`-ta ja `copyWord`, kood ning must nupp `shareLink`.
  - erinevused veebist: QR-koodil pole oma vaikset ääretsooni, selle annab valge kasti 24 px serv (umbes 3,5 moodulit). `qr_flutter` valib teise maski kui `qr.js`, mõlemad on standardi järgi loetavad. Lingi rida ei lõpe „…“-ga, vaid keritakse (`SelectableText`), sest `copyFailed` palub lingil sõrme hoida. „Kopeeri“ jääb terveks sõnaks nagu veebi `shrink-0` ja link võtab ülejäänu;
  - jagamine on `SharePlus.instance.share(ShareParams(uri, title: 'SUKODA'))`. Kui see viskab vea, kopeerib rakendus lingi, nagu veebi `shareInvite`. Tulemused `success`, `dismissed` ja `unavailable` ei tee midagi;
  - kopeerimine on Flutteri `Clipboard` ja teade `copied`, vea korral `copyFailed`.
- **Päringu ajal:** mõlemad toimingud käivad läbi `busyId` (`end <id>`, `resend <id>`). Selle ajal on lukus teine nupp, „Lisa visiit“ ja ridade lingid, tõmme ootab lõppu. Lõpetamise ajal on ka tagasi lukus, nagu veebi `detail.saving`. Vead tulevad teatena nagu veebis.
- **Tagasi:** Androidi tagasi-nupp ja iOS-i servapühe viivad kaardilt ja kutselingilt sinna, kust need avati.

**Päringud ja vastused (4b)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| „Saada kliendile link uuesti“ | `POST /api/haldus/customers/resend-portal` `{orderId}` | Server kirjutab uue 90-päevase omaniku sessiooni (`portalSessions`), saadab perele kirja ja teate telefoni (`sendCustomerMail` → `deliverMailPush`) ja vastab `inviteUrl`-iga. Rakendus näitab teadet `linkResent` ja linki kaardil, kuni kaart sulgub |
| „Lõpeta koostöö“ | `POST /api/haldus/customers/archive` `{orderId}` | teade `clientEndedToast`, kaart sulgub, laadimine |
| Kaardi read | 3a ja 4a päringud | 3a ja 4a teated |

- **Lõpetamisel on serveris kaks haru.** Kodu lisanud koduhoidjal (`source == 'manual'`) tühistab server kodu kõik tulevased visiidid ja kirjutab `orders`-ile `status: cancelled` ning `schedule.active: false` (`haldus.js:4925–4934`). Spetsialistil, kes kodu ei halda, eemaldab server ainult tema enda ja tema tulevased visiidid (`4906–4919`). Kodu jääb perele ja kaob tema loendist. Kirja ega teadet ei saadeta kummalgi juhul.
- **Kadunud vastus, lõpetamine:** võrguviga, ajapiir, 5xx või 404 (abispetsialisti kordus jõuab `accessOrder` null'ini). Siis laadib rakendus uuesti. Kui kodu pole loendis või selle olek pole `paid`, tuleb `clientEndedToast` ja kaart sulgub. Muidu tuleb `netFail` või serveri lause. Kui ka laadimine ebaõnnestub, tuleb `netFail`.
- **Kadunud vastus, link uuesti:** server teeb uue 90-päevase lingi ja saadab kirja ning teate telefoni (`haldus.js:4937–4950`). Kontrollida pole midagi, nii et rakendus ütleb `netFail`. Uus puudutus saadab teise kirja teise lingiga, mõlemad lingid kehtivad. See on teadlik kordus, nagu veebis.
- Vead tulevad `errText` kaudu teatena (`sendFailed` lingil, `saveFailed` lõpetamisel), 401 logib välja.

**Paketid (4b):** `qr_flutter` 4.1.0 ja `share_plus` 13.3.1 lähevad faili `mobile/pubspec.yaml`. `cupertino_ui` oli juba `material_ui` kaudu lukufailis ja saab otseseks sõltuvuseks, et dialoogil oleks iOS-i nupud. Natiivset seadistust pole vaja: `share_plus` nõuab iOS 13 ja minSdk 21, iPadi hüpikakna paneb paika plugin ise.

**Failid (4b):**
- uued: `mobile/lib/desk/homes.dart`, `mobile/lib/desk/homes_screen.dart`, `mobile/test/homes_test.dart`, `mobile/test/homes_state_test.dart`, `functions/test/fixtures/desk-homes.json`;
- muutuvad: `desk_state.dart`, `calendar_screen.dart` (`DayRow`), `visit_form_screen.dart` (tagasi-silt), `today_screen.dart`, `shells.dart` (Kodud-vaade ja tõmme), `widgets.dart` (pikk tagasi-silt lõigatakse ühele reale), `dates.dart`, `texts.json`, `pubspec.yaml`, `pubspec.lock`, `fakes.dart`, `screens_test.dart`, `toolaud-kopia.test.js`, see plaan;
- ei puudutata: `mobile/Gemfile*`, `mobile/fastlane/`, `.github/workflows/release.yml`, `android/app/build.gradle.kts`, `ios/Runner.xcodeproj`, manifestid.

**Tekstid (4b):** veebist sõna-sõnalt (`keeled.test.js`): `searchHomes`, `homesNoMatch`, `homesEmpty`, `inviteRow`, rollide sildid, `schedWeek`, `schedTwo`, `schedMonth`, `needsTime`, `archived`, `awayRange`, `ownClient`, `sukodaClient`, `emailLabel`, `phoneLabel`, `noPhone`, `sizeLabel`, `sizeSmall`, `sizeMed`, `sizeLarge`, `statusLabel`, `clientEnded`, `clientPaused`, `clientActive`, `homeProfile` ja profiili väljad, `scheduleTitle`, `noSchedule`, `atTime`, `minutes`, `rhythmTitle`, `clientAwayTitle`, `noAway`, `contactsTitle`, `notesTitle`, `invoiceForClient`, `invoiceOwn`, `includedPrice`, `agreedPrice`, `svcSignCleaning`, `upcomingTitle`, `noUpcoming`, `sendAppLink`, `sending`, `linkResent`, `sendFailed`, `copyWord`, `copied`, `copyFailed`, `endClient`, `endClientAsk`, `clientEndedToast`, `inviteTitle`, `inviteLead`, `scanQrHint`, `shareLink`, `shareInviteBtn`. Rakenduse omi tekste pole plaanis.

**Testid (4b)**, nimetatud väite järgi:
- Node ja Dart: `the app's copies of the desk's Kodud logic answer as haldus.html does`.
- Dart, olek (`homes_state_test.dart`): `a resent link comes back and the toast names the e-mail`; `a lost answer on resend says netFail and sends nothing more by itself`; `ending a client posts once and says it`; `a lost answer, a 5xx or a 404 on ending that landed says it`; `a lost answer on ending that did not land says netFail`; `a specialist who does not manage the home ends only her part and the home leaves the list`.
- Dart, ekraanid: `the search keeps the homes whose name or address matches and says when none do`; `a row opens the card with the blocks of that home`; `the door code is never on the card`; `a home with only a door code has no Kodu profiil heading`; `an ended home has no schedule rows, no Lisa visiit and no Lõpeta koostöö`; `a SUKODA home has no resend button`; `the resent link is gone when the card is opened again`; `ending asks in a dialog, closes the card once and the list reloads`; `ending and resending lock the rows, Lisa visiit and back`; `the card under an open form stays read only when its home is gone`; `Muuda aega on the card goes back to the home's name`; `the e-mail and the phone open mail and the phone`; `the invite shows the QR of the link and Kopeeri puts it on the clipboard`; `Jaga falls back to copying when the share sheet fails`; `Jaga kutselinki on the first day opens the invite and back returns to Tööd`; ekraanilugeja ja ülevoolu maatriksis Kodud, kaart ja kutselink pikima keelega.

**Kontroll (`/verify`, 4b):** `npm run check`, `flutter analyze` ja `flutter test`, siis Androidi emulaator Firebase'i emulaatori vastu. Seemnes on aktiivne oma kodu profiili, graafiku, rütmi, peatse eemaloleku ja kuu ridadega, lõppenud kodu, SUKODA kodu ja kodu ilma e-postita. Kontrollitakse:
- otsing ja tühi tulemus, kaardi plokid võrreldes veebiga samal andmel;
- „Lõpeta koostöö“: `orders.status` on `cancelled`, tulevased visiidid `cancelled`, kirja pole;
- link uuesti kodul ilma e-postita (400 serveri lausega) ja e-postiga kodul (emulaatoris kukub kiri 500-ga pärast sessiooni kirjutamist, rakendus näitab viga ega saada ise uuesti);
- kutselingi QR loetakse ekraanipildilt (`zbarimg`, kui see on olemas, muidu telefoni kaameraga Marko käigus), kopeerimine ja jagamisleht;
- ekraanipildid et, en, ru ja es keeles.

### Osa 4c: Lisa klient

Selle pärast ei pea koduhoidja enam uue kliendi lisamiseks brauserisse minema: kliendi saab lisada samast rakendusest, kus on kodud ja visiidid.

**Loogika (4c)** `mobile/lib/desk/add_client.dart`, laiendus `AddClient` klassile `DeskView`, kopeerib `haldus.html`-i meetodeid samade nimedega:
- `blankCustomerForm` (päev: teisipäev, kui see on tööpäev, muidu esimene tööpäev; sagedus `biweekly` koristajal, muidu `once`; kuupäev homme; kell 10:00; suurus `medium`);
- `weekdayChoices` (`availability.days` või E–R, sildid `calWeekdays`), `hourChoices`, `sizeChoices`, `rhythmChoices`;
- `offerServices` (kuus valikut, ainult need, mis on `maintenanceCatalogue`-s `byProvider`), `durationForSize`, `nextWeekday` (tänasest järgmine, sama päev on nädala pärast), `addMonthsStr`, `intervalOf`;
- `firstVisitLine` koos `holidaySkip`-iga korduval graafikul;
- `customerBody(form)` ehk päringu keha nagu `saveCustomer`: `sendWelcome: true`, `schedule` korduval, `oneOffVisit` ühekordsel, `contacts` pereliikmega, `force`;
- `addedWhen(createdVisits, form)` valmis-vaate esimese korra jaoks (`whenMid` esimesest loodud visiidist, graafiku korral muidu ankrust).

Juhtumid lähevad faili `functions/test/fixtures/desk-addclient.json`. Iga oodatud vastuse kirjutavad `haldus.html`-i enda meetodid: test avab vormi (`openCustomerModal`), muudab välju, käivitab veebi `saveCustomer`-i võlts-`api`-ga, mis vastab juhtumi vastustega, ja salvestab, mis päringud läksid (aadress ja keha), kas andmed laaditi uuesti ning mis jäi vormile (`done`, `error`, `existingWarning`). Faili loevad `toolaud-kopia.test.js` ja `mobile/test/add_client_test.dart`. Dart test käivitab samad juhtumid `DeskState.addClient`-iga võlts-API vastu ja võrdleb päringuid ning tulemust. Vastused 200, 409 mõlemat koodi, 402, 400 ja 429 on fikstuuris. Kadunud vastus on ainult rakenduses, sest veeb näitab siis lihtsalt viga, ja see on olekutestis. Juhtumid katavad koristaja ja muu ala, tööpäevad ilma teisipäevata, tühjad tööpäevad, iga sageduse, riigipüha ankru, kuu lõpu `addMonthsStr`-i (31. jaanuar + 1), pereliikme ilma nime või e-postita ning eesti, inglise, vene ja hispaania keele.

**Kes saab kirja (4c).** Server ei muutu, rakendus ei lisa ühtegi saajat. Kõigepealt kirjutatakse kodu (`haldus.js:3196`), siis visiidid. Klient saab tervituskirja lingiga (`:3230`, `try` sees). Graafikuga kodu korral saavad graafiku kirja ja teate kõik teadetega kontaktid, ka pereliige (`notifyOrder`, `:3243`). Tulevase ühekordse visiidi kohta läheb kinnitus (`:3246`), möödunud visiidi kohta mitte. Edasi läheb operaatori kiri (`:3253`). Kui kutsutud koduhoidja lisab esimese kliendi, saavad mõlemad tasuta kuu (`:3259`, üks kord). Rakendus seda teadet ei näita, see tuleb lõigus 5. Paketi piiril saab koduhoidja kirja kõige rohkem kord ööpäevas (`mailPlanCap`, `:2977`). 402 lause kirja ei maini (otsus 8, 2.12).

**Olek (4c)** `DeskState.addClient(form)`:
- `POST /api/haldus/customers` läbib `busyId` (`add-client`). Päis `X-Sukoda-App` on juba igal päringul, nii et paketi piiril vastab server poe lausega ilma `upgrade`-ita;
- 200: vastuse `customer` ja `createdVisits` lähevad kohe andmetesse, nagu 4a `_keep`, et ebaõnnestunud taustalaadimise järel oleks kodu nimekirjas. Siis lähevad lisateenused järjest (`customers/maintenance`, `action: add`, `startsAt = addMonthsStr(ankur, intervalOf(id))`). Ebaõnnestunud rida annab `addedMissed`. Siis avaneb valmis-vaade ja andmed laaditakse taustal;
- 409 `EXISTING_ORDER`: hoiatus ja linnuke `forceNew`. Kui e-posti muudetakse, kaovad hoiatus ja linnuke, nagu 4a „Salvesta siiski“. Veebis jäävad need alles ja `force: true` looks teise aadressiga kodu ilma hoiatuseta (`haldus.js:3150`);
- 409 `ALREADY_MINE`: rakendus laadib andmed. Kui vastuse `orderId` oli kodude pildis enne esimest saatmist, tuleb `clientMine`. Kui seda polnud, on kodu tema oma, aga rakendus ei teadnud seda: varasem päring jõudis kohale pärast kontroll-laadimist või lisati kodu teises seadmes. Siis lähevad lisateenused selle `orderId`-ga, andmed laaditakse uuesti ja avaneb vaikne valmis-vaade;
- 402, 400 ja 429: serveri lause vormi all (`_errOf`, 429 on `errMany`). Nuppu „Vaata pakette“ rakenduses pole (otsus 8);
- vastus kadus (võrk või 5xx): rakendus jätab selle e-posti juurde meelde kodude pildi enne esimest saatmist ja laadib andmed. Kui nimekirjas on selle e-postiga elav kodu (`paid` või `cancelling`), mida ta saab hallata (`canEditHome`) ja mida pildis polnud, nagu serveri `ALREADY_MINE` (e-post nagu `normalizeEmail`, `haldus-core.js:625`: otstest tühikud ära ja väiketähed), on klient lisatud. Lisateenused lähevad selle id-ga, andmed laaditakse uuesti ja avaneb vaikne valmis-vaade. Kui sellist kodu pole, tuleb viga (`desk.netFail` või serveri lause) ja vorm jääb lahti. Tootmises `sendEmail` viga ei viska (`functions/index.js:276`), sealne 500 pärast kirjutamist tuleb Firestore'i veast. Emulaatoris viskab iga kiri (`index.js:236`), nii et seal on vastus alati 500;
- järgmine „Lisa klient“ sama e-postiga laadib andmed enne saatmist ja otsustab sama pildi järgi. Kui see laadimine ebaõnnestub, ei saadeta midagi. Kui kodu on olemas, avaneb vaikne valmis-vaade. Kui kodu pole, saadetakse päring. Vahepealne õnnestunud laadimine pilti ei kustuta. Muidu oleks kodu juba „enne“ pildis ja kordus saaks `ALREADY_MINE` tuntud id-ga ning ütleks ekslikult `clientMine`. Pilt kustub, kui kodu leitakse või server vastab 200 või `ALREADY_MINE`. Vastused 402, 429, 400 ja `EXISTING_ORDER` ei ütle varasema saatmise kohta midagi, nii et pilt jääb. Vaikse valmis-vaate esimene kord on ainult laaditud visiit: server kirjutab kodu enne visiite, nii et visiiti ei pruugi olla. Laadimine enne saatmist hoiab ära ka 402 ja paketi kirja kliendile, kes on juba lisatud (paketi piiri kontroll on enne korduse kontrolli, `haldus.js:3098`);
- vaikne valmis-vaade on tavaline valmis-vaade ilma lingita. Esimese korra annab selle kodu varaseim visiit laaditud andmetes. Kirja kohta ütleb see `app.clientAddedUnsure`: „Ei ole kindel, kas kiri läks välja. Kui klient kirja ei leia, ava kodu ja saada link uuesti.“ Tootmises läks tervituskiri enamasti välja, sest see saadetakse enne graafiku ja operaatori kirja: tingimus hoiab ära teise kirja kliendile, kes esimese juba sai (4b nupp kodu kaardil).

Teadaolev piir: kui vastus kaob, kontroll-laadimine jõuab enne serveri kirjutamist ja koduhoidja on paketi piiril, saab teine vajutus 402, kuigi klient lisati.

Teadaolev piir veebis ja rakenduses: kui graafiku aeg on koduhoidjal juba teise kodu visiidiga kinni, ei loo server ühtegi visiiti (`syncSchedule`, `taken`) ja valmis-vaade ei nimeta esimest korda. Põhjust ei näita kumbki (emulaatoris nähtud 10.12).

**Veebist ei võeta üle (4c):** kadunud vastuse kontroll ja vaikne valmis-vaade; nupp „Vaata pakette“ (otsus 8); HTML-i `required` (nimi, e-post ja aadress kontrollitakse serveris enne paketi piiri, kirjutamist ja kirju, `haldus.js:3093–3095`, nii et tühi väli maksab ühe päringu ja server ütleb lause igas keeles); `ALREADY_MINE` tundmatu id-ga, mis veebis on viga; e-posti muutus, mis kustutab hoiatuse ja linnukese.

**Ekraanid (4c)** `mobile/lib/desk/add_client_screen.dart`, `haldus.html:940–1068`:
- „Lisa klient“ on must nupp Kodude nimekirja all (kutselingi lingi kohal) ja Tööd vaate esimese päeva kaardil halli `shareInviteBtn` kohal. Tagasi-link nimetab vaate, kust vorm avati (`tabToday` või `tabHomes`, veebi `clientBack`);
- vorm: nimi, telefon (`phone` klaviatuur), e-post (`emailAddress`), aadress, sagedus kahe veeruna, suurus, päev (korduval), kuupäev (ühekordsel, 4a kuupäevavalija, mis tehakse avalikuks: täna−70 kuni täna+730, väli pole kunagi tühi, sest tühja kuupäevaga looks server kodu ilma visiidita). Möödunud aeg, ka tänane varasem kell, teeb visiidist tehtud visiidi: `totalVisits` on 1, kinnitust ei saadeta ja tervituskiri esimest korda ei nimeta (`haldus.js:3207`, `3231`), kell, hind ja `firstVisitLine` (kui sagedus pole `none`). „Rohkem valikuid“ avab pereliikme ja lisateenused, nagu veebis. Kohustuslikke välju kontrollib server oma lausega igas keeles (`ERR.name`, `ERR.email`, `ERR.address`), rakendus omi tekste ei lisa;
- sagedus on `.p-seg` (3a/4a `PChoice`) kahes veerus. Suurus, päev, kell ja lisateenused on `.p-chip`: uus `PPill` failis `widgets.dart` (44 px, ümar serv, 16 px sisevahe, pikk sõna murdub kapsli sees nagu `is-wrap`). Valitud olek on `selected` ka ekraanilugejale, nagu veebi `aria-pressed`. `PField` saab klaviatuuri tüübi ja automaattäite vihjed (veebi `type` ja `autocomplete`);
- „Lisa klient“ / „Lisan…“ on ekraani all kinni, nagu veebi `sticky bottom-0`. Saatmise ajal on tagasi lukus, nagu veebis;
- vea või hoiatuse korral keritakse see nähtavale (veebi `scrollIntoView`);
- valmis-vaade: `addedTitle`, `addedWhen`, `addedMail` või `addedNoMail`, `addedMissed`, silt `appLink` ja 4b `LinkSheet` „Kopeeri“ nupuga, must nupp `doneClose`. Tagasi sulgeb sama moodi.

**Tekstid (4c):** veebist sõna-sõnalt: `addClient`, `addClientTitle`, `addedTitle`, `addedWhen`, `addedMail`, `addedNoMail`, `addedMissed`, `appLink`, `doneClose`, `nameReq`, `namePh`, `phonePh`, `emailReq`, `emailPh`, `addressReq`, `addressPh`, `rhythmLabel`, `schedOnce`, `schedFlex`, `dayLabel`, `visitPriceOpt`, `cleanPricePh`, `firstVisit`, `holidaySkip`, `moreOptions`, `lessOptions`, `addFamilyMember`, `familyMemberTitle`, `remove`, `nameLabel`, `whatLabel`, `svcWindows`, `svcDeep`, `svcLinens`, `svcHood`, `svcDish`, `svcWasher`, `clientExists`, `forceNew`, `clientMine`, `adding`. Rakenduse oma: `app.clientAddedUnsure`, läbib `/keelekontroll`-i.

**Testid (4c)**, väite järgi:
- `add_client_test.dart`: rakenduse koopiad ja `DeskState.addClient` vastavad fikstuuril veebile: vorm, valikud, nähtavad väljad, esimese korra rida, päringud ja nende kehad, uuesti laadimine, valmis-vaade, viga ja hoiatus. Fikstuuris on ka tööpäevana pühapäev (veebi `7 % 7`) ja tänane nädalapäev (esimene kord nädala pärast);
- `add_client_state_test.dart`:
  - kadunud vastus pärast kirjutamist annab vaikse valmis-vaate, ühe kodu ja lisateenused selle id-ga;
  - kadunud vastus enne serverit annab vea, uus vajutus saadab;
  - kadunud vastus, mille kontroll-laadimine ebaõnnestub: järgmine vajutus laadib enne ega saada teist korda, ka paketi piiril;
  - kadunud vastus, mille laadimine enne saatmist ebaõnnestub, ei saada midagi;
  - kadunud vastus, mille kodu leiab vahepealne õnnestunud laadimine, on vaikne valmis-vaade, mitte `clientMine`;
  - `ALREADY_MINE` tuntud koduga annab `clientMine`, tundmatu koduga saadab lisateenused selle `orderId`-ga;
  - lisatud klient on kohe nimekirjas, kui laadimine pärast seda ebaõnnestub;
  - 402 annab serveri lause ega saada lisateenuseid;
  - teise toimingu ajal ei saadeta midagi;
- `screens_test.dart`: nupp Kodudes ja esimese päeva kaardil ning tagasi-link mõlemast; väljad sõltuvad sagedusest; möödunud ühekordne kuupäev läheb päringusse; uus e-post kustutab hoiatuse ja linnukese; valmis-vaade ja „Kopeeri“; tagasi on saatmise ajal lukus; ülevool et/en/ru/es 320 ja 390 px laiusel.

**Kontroll (`/verify`, 4c):** emulaatoris vastab server lisamisele alati 500-ga (kiri viskab), seega kontrollitakse seal vaikset teed:
- graafik, ühekordne visiit, möödunud ühekordne visiit (`completed`, `totalVisits` 1) ja klient ilma ajata: Firestore'is on üks `orders` dokument õigete väljadega, visiidid ja lisateenuse read;
- remondimehe töölaud: vaikimisi „Ühekordne visiit“, lisateenuste plokki pole, visiidil on `serviceId`;
- välismaa töölaud: kodu saab töölaualt `timeZone` ja `country`;
- vajutus ilma võrguta, siis võrguga: tekib üks kodu;
- sama e-post annab `clientMine`; teise koduhoidja kliendi e-post annab hoiatuse, e-posti muutus kustutab linnukese;
- tasuta töölaud piiril: 402 poe lausega, `providers.planCapMailAt` on kirjutatud ja teine vajutus seda ei muuda;
- ekraanipildid et, en, ru ja es keeles.

200 vastus (link, „Kopeeri“, `addedMail`, lisateenused pärast vastust, kirjad postkastis) jääb Marko käiguks tootmise demotöölaual.

**Failid (4c):** see plaan, `mobile/lib/desk/add_client.dart` (uus), `mobile/lib/desk/add_client_screen.dart` (uus), `mobile/lib/desk/desk_state.dart`, `mobile/lib/desk/visit_form_screen.dart` (kuupäevavalija avalikuks), `mobile/lib/widgets.dart` (`PPill`, `PField` vihjed), `mobile/lib/desk/homes_screen.dart`, `mobile/lib/desk/today_screen.dart`, `mobile/assets/texts.json`, `mobile/test/add_client_test.dart`, `mobile/test/add_client_state_test.dart`, `mobile/test/screens_test.dart`, `functions/test/toolaud-kopia.test.js`, `functions/test/fixtures/desk-addclient.json`.

**Osa 4d jaoks juba teada:** kinnitused `removeAwayAsk` ja `removeRowAsk` on telefoni dialoogid nagu 4b `endClientAsk`, mitte alt avanev leht.

### Osa 4d: graafik, kes saab teated ja märkmed

Selle pärast ei pea koduhoidja enam brauserit avama, et kodu korduvat graafikut muuta, pereliiget teadete saajaks lisada või kodu kohta märget teha.

Kodu kaardi viis alamekraani jagunevad kaheks osaks. Rütm ja eemalolek tulevad osas 4e, sest nende ekraanil on read oma nuppude ja kinnitustega ning iga nupp on eraldi päring.

**Liikumine (4d).**
- Kodu kaardil muutuvad read „Korduv graafik“, „Kes saab teated“ ja „Märkmed“ puudutatavaks ja saavad noole, nagu veebi `p-row` (`haldus.html:1094–1117`). Millal rida näha on, jääb osa 4b järgi: graafik ainult makstud kodul, mida ta haldab, märkmed alati.
  - Puudutus avab ekraani ainult siis, kui kodu on loendis ja ükski toiming ei käi (`busyId` tühi), nagu osa 4b „Lisa visiit“. Toimingu ajal nool jääb ja rida puhkab. Kaardil, mille kodu kadus, pole noolt.
  - Rütmi ja eemaloleku read jäävad osani 4e ilma noole ja puudutuseta.
- Iga rida avab oma ekraani ilma dokita. Vorm luuakse alati salvestatud andmetest (veebi `openDetailView`, `haldus.html:3134`), nii et pooleli jäänud muudatus kaob.
- Tagasi-link on kodu nimi, tühja nime korral `tabHomes`. Salvestamise ajal on tagasi lukus (`PopScope`), nagu veebi `detail.saving`.
- Pärast salvestamist läheb ekraan kaardile tagasi ja teade tuleb kaardil.
- Kui kodu kaob loendist, sulgub kaart nagu osas 4b. Alamekraan jääb lahti ja selle salvestamine saab serveri lause (`ERR.client`, 404).

**Loogika (4d)** on failis `mobile/lib/desk/home_parts.dart`, laiendusena `HomeParts` klassile `DeskView`. Need on veebi meetodite koopiad samade nimedega:
- `scheduleFormFor(c)` (`haldus.html:3138–3141`): aktiivse graafiku väärtused, muidu vaikimisi `biweekly`, täna+7 töölaua vööndis, 10:00, 180 minutit ja tühi hind;
- `schedulePreview(f)` (`haldus.html:2326–2352`):
  - eesti keeles `WEEKDAYS` ja „…päeval“ või „reedel“;
  - inglise keeles järgarv (1st, 2nd, 3rd, 4th);
  - vene keeles `ruWeekdayOrdinal`;
  - teistes keeltes paljas number;
  - nädalapäev tuleb `weekdayName`-ist (UTC keskpäev);
- `scheduleSavedText(r)` (`haldus.html:3229`): `scheduleSavedQuiet`, kui `notified == false`, muidu `scheduleSavedN`; `removed` tuleb `scheduleRemovedN`-ga;
- `contactsBody(rows)` (`haldus.html:3542`): ainult read, millel on nimi või e-post, ilma kohaliku võtmeta. Olemasolev rida hoiab oma `id`, `phone` ja `role`.

**Ekraanid (4d)** on failis `mobile/lib/desk/home_parts_screen.dart`:
- **Korduv graafik** (`haldus.html:1175–1198`):
  - `PCheck` `scheduleActive`. Linnukesega tulevad nähtavale:
    - rütm, `PSelect` valikutega `schedWeek`, `schedTwo` ja `schedMonthSame`. Pikk valik murdub teisele reale ega jää väiksemaks: hispaania „Kord kuus“ oleks 320 px juures 12 px ega järgiks telefoni teksti suurust;
    - alguskuupäev `pickVisitDate`-iga, sama vahemik mis osades 4a ja 4c;
    - kellaaeg `visitTimes`-iga, nii et salvestatud paaritu aeg jääb valikusse;
    - kestus `visitLengths`-iga („N min“);
    - hind, `PField` kuni 40 märki (`cleanPricePh`), ainult kui `priceApplies({orderId}, null)`;
    - `schedulePreview` lause.
  - Vea rida ja must nupp `save` (`savingProfile`).
- **Kes saab teated** (`haldus.html:1263–1282`):
  - `contactsLead`, siis kliendi e-post ja „(klient)“;
  - iga kontakt on valges kastis (`PSheet`, võtmeks rea võti nagu veebi `:key`): nimi, e-post (e-posti klaviatuur), `PCheck` `notifyWord` ja `PLink` `remove`. „Teavita“ lõpeb oma sõnaga nagu veebi silt, nii et puudutus „Eemalda“ kõrval ei muuda midagi. Eemaldamine võtab rea ainult vormist ja kinnitust ei küsi, nagu veebis;
  - `PLink` `addRow` lisab tühja rea, millel `notify: true`;
  - vea rida ja must nupp.
- **Märkmed** (`haldus.html:1284–1290`):
  - `PArea` (5 rida, `notesPh`, `maxLength: 1000`), nagu serveri `str(b.providerNotes, 1000)` (`haldus.js:4795`, `4834`). Vaikimisi 500 lõikaks veebis kirjutatud pikema märkme esimese tähega 500 märgini;
  - vea rida ja must nupp;
  - tühja teksti saab salvestada.

**Päringud ja vastused (4d)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| Graafik „Salvesta“ | `POST /api/haldus/schedule` `{orderId, schedule, notify: true}`. Kui vorm on väljas ja salvestatud graafik ka (või seda pole), päringut ei saadeta ja ekraan läheb tagasi (`haldus.html:3220`) | Vastuse `schedule` läheb koju kohe (`_patchHome`, `_seq++` nagu osa 4c `_keepHome`). Siis kaart, teade `scheduleSavedText` ja laadimine taustal |
| Kontaktid „Salvesta“ | `POST /api/haldus/customers/update` `{orderId, contacts}` | Vastuse `customer`-ist läheb koju kohe ainult salvestatud väli (`contacts` või `providerNotes`). Siis kaart, teade `saved` ja laadimine taustal |
| Märkmed „Salvesta“ | sama päring `{orderId, providerNotes}` | sama |

- **Mida server teeb.**
  - Sisselülitatud graafiku salvestamine tühistab kodu tulevased graafiku visiidid, mida pole käsitsi liigutatud (`source: 'schedule'` ilma `rescheduledAt`-ita, `scheduleSuperseded`, `haldus.js:4972–4980`). Liigutatud visiidid jäävad.
  - Siis kirjutab ta graafiku uue `updatedAt`-iga ja ka `orders.package` (`4982–4987`). `package`-it loevad pere portaal ja Cal.com-i vana voog, raha see ei muuda.
  - Uued visiidid tulevad 45 päeva peale ainult makstud ja peatamata kodule (`syncSchedule`, `1906–1909`). Väljalülitamine tühistab samad visiidid ja jätab graafiku alles `active: false`-ga.
  - Pere saab ühe graafiku kirja, kui salvestus tühistas või lõi vähemalt ühe visiidi ja ees on veel visiit (`4999–5003`). Ka muutmata graafiku uuesti salvestamine teeb mõlemat ja saadab kirja, nagu veebis.
  - Saajad on kodu e-post ja teadetega kontaktid. `notified` on `true` ka siis, kui saajat pole, nii et `scheduleSavedN` ütleb siis „Klient sai teate“ ilma kirjata. See on veebi viga ja läheb Markole.
  - Vahele jäänud aja (riigipüha või kinni) kohta saab koduhoidja koondkirja igal salvestamisel.
  - Kontaktid ja märkmed ei saada kirja.
  - Teadet telefoni ei saadeta ja rakendus ei muuda, kes kirja saab.
- **Kontaktid, sisselogimine ja teine kirjutaja.**
  - Salvestamine kirjutab kogu loendi ja `orders.contactEmails` üle (`haldus.js:4827–4831`).
  - Server eemaldab vaikselt kontakti, kelle e-post on omaniku oma, jätab välja kordse e-posti ja paneb nimeta reale nimeks e-posti (`haldus-core.js:658–685`). Kaardile läheb alati vastuse loend.
  - Uus e-post saab koodiga kodusse siseneda. Eemaldatud pereliikme sessioonid lõpevad kohe.
  - Sama loendit kirjutab pere omanik oma portaalis (`haldus.js:6424`). Vorm luuakse avamisel, nii et vahepeal pere lisatud kontakt kaob, kui koduhoidja salvestab. Veeb teeb sama.
- **Märkmed kahes harus.** Kodu haldaja märge läheb `providerNotes`-i ja `providerNotesBy.<id>`-sse. Teise ala partner, kes kodu ei halda, näeb ainult märkmete rida. Tema päringus on ainult `orderId` ja `providerNotes` ning server kirjutab ainult `providerNotesBy.<id>` (`4793–4797`). Vastus annab kummalegi tema enda märkme.
- **Päringu ajal.** Kõik kolm käivad läbi `busyId` (`schedule <id>`, `contacts <id>`, `notes <id>`). Nupp näitab „Salvestan…“ ja tagasi on lukus.
- **Vead.** Need tulevad vormi alla (`_errOf`, `desk.saveFailed`). 401 logib välja.

**Kadunud vastus (4d)**
- **Graafik.** Server ei ole korduskindel: kordus tühistab esimese korra visiidid, loob uued ja saadab perele teise kirja. Lõppseis on sama.
  - Enne saatmist võtab rakendus salvestatud graafiku `updatedAt`-i. „Lisa klient“-iga lisatud kodu graafikul `updatedAt`-i pole (`haldus.js:3124–3131`), see on `null`. See on tavaline juhtum, mitte vana andmestik.
  - Server hoiab reegli kujul, nagu rakendus selle saatis (`sanitizeSchedule`), nii et võrreldakse stringe ja täisarvu. Väljalülitamine jätab vana `updatedAt`-i alles.
  - Võrguvea või 5xx korral jätab rakendus kodu juurde meelde `updatedAt`-i ja saadetud reegli ning laadib andmed. Salvestus jõudis kohale, kui:
    - sisselülitamisel on graafik `active != false`, selle `updatedAt` erineb meeldejäetust ja rütm, alguskuupäev, kellaaeg ja kestus on samad. Hind peab ka olema sama: server hoiab seda kärbituna ja 60 UTF-16 ühikuni lõigatuna ning ainult seal, kus hind on tema määrata (`placedPrice`, rakenduses `priceApplies`), mujal on see tühi;
    - väljalülitamisel on graafik nüüd `active: false`.

    Siis läheb ekraan kaardile ja teade on `saved`, sest `created`, `removed` ja `notified` pole teada. Muidu tuleb `netFail` (5xx korral `saveFailed`) ja vorm jääb lahti.
  - Meeldejäetu jääb alles, kuni server vastab 200 või kontroll näeb kadunud salvestuse kohal. See kehtib kodu kohta kogu sisselogimise aja, sest vahepeal suletud ja uuesti avatud vorm võib saata sama reegli. Järgmine „Salvesta“ sellel kodul laadib enne saatmist:
    - kui laadimine ebaõnnestub, ei saadeta midagi ja tuleb vea lause (võrguta `netFail`, 5xx korral `saveFailed`);
    - kui server hoiab pärast kadunud salvestust juba seda, mida vorm saadab, läheb ekraan kaardile teatega `saved`. Võrdlus on sama mis kontrollis, hinnaga serveri kujul, sest uuesti avatud vorm toob hinna serverist (kärbitud või SUKODA kodus tühi). Ainult hinna muutus saadetakse;
    - väljalülitus, kui laaditud graafik on juba väljas, on samuti `saved` ja midagi ei saadeta. Meeldejäetu jääb siis alles, kui kadunud sisselülitust pole kohal nähtud, sest see võib veel teel olla. Kui kadunud sisselülitus jõudis kohale, saadetakse väljalülitus. „Väljas jääb väljas“ otsustatakse laaditud andmete järgi, mitte ekraani avamise aegse kodu järgi;
    - muidu saadetakse.
  - Teadaolev piir: kui esimene salvestus jõuab serverisse alles pärast teise vajutuse eellaadimist, saab pere teise kirja. Kui see teine vajutus oli väljalülitus, lülitab hiljem saabunud sisselülitus graafiku uuesti sisse. Kaart näitab seda järgmisel laadimisel ja järgmine „Salvesta“ laadib enne saatmist.
  - Teadaolev piir: kui server katkeb pärast graafiku kirjutamist, aga enne kõiki visiite, ütleb rakendus `saved`. Puuduvad ajad lisab tunnine töö (`generateScheduledVisits`). Kui server katkeb enne graafiku kirjutamist, on vanad visiidid juba tühistatud. Rakendus ütleb `netFail` ja uus vajutus loob need uuesti.
- **Kontaktid ja märkmed.** Server kirjutab kogu loendi või teksti üle ega saada kirja, nii et kordus annab sama lõppseisu. Kadunud vastus annab `netFail`, vorm jääb lahti ja uus vajutus salvestab sama.

**Veebist ei võeta üle (4d):** kaks veergu laial ekraanil (`sm:grid-cols-2`), sest rakendus on ainult püstine telefon. Veebi kuupäevaväljal pole alampiiri. Rakenduse valija on 70 päeva tagasi kuni 730 päeva ette ja võtab ka salvestatud varasema alguskuupäeva.

**Tekstid (4d)** tulevad veebist sõna-sõnalt: `scheduleActive`, `schedMonthSame`, `scheduleFrom`, `cleanPriceOpt`, `schedPreviewWeek`, `schedPreviewTwo`, `schedPreviewMonth`, `scheduleSavedN`, `scheduleSavedQuiet`, `scheduleRemovedN`, `contactsLead`, `clientWord`, `notifyWord`, `addRow`, `saved`, `notesPh`. Rakenduse omi tekste pole.

**Testid (4d)**, nimetatud väite järgi:
- Node ja Dart: `the app's copies of the home's form logic answer as haldus.html does`, juhtumid failis `functions/test/fixtures/desk-homeparts.json`:
  - `scheduleFormFor`: aktiivne graafik hinnaga, väljas graafik, graafikut pole;
  - `schedulePreview`: eesti keeles iga nädal, iga kahe nädala tagant ja kord kuus (ka reede ja pühapäev); inglise keeles 1st, 2nd, 3rd, 4th ja 5th; vene keeles kuu kõigi nädalapäevade lõpud; hispaania keeles;
  - `scheduleSavedText`: teatega, ilma teateta, eemaldatud aegadega;
  - `contactsBody`.
- Dart, olek (`home_parts_state_test.dart`):
  - `a saved schedule is on the home at once and the toast counts the new times`;
  - `off stays off and posts nothing`;
  - `a lost save is not taken for landed when another rule was written meanwhile`, `a lost price change is not taken for landed when the server holds another price`;
  - `on a SUKODA home the price the server drops does not keep a landed save from being seen`, `a lost save whose price the server cut to 60 is seen landed`;
  - `after a lost save that landed late, a price-only change is sent`;
  - `a switch-off after a lost switch-on loads first and posts the off when the on landed`, `a switch-off after a lost switch-on that did not land posts nothing`;
  - `a switch-off said saved while a lost switch-on is on its way keeps it in mind: the reopened form sends nothing`;
  - `a lost save that landed late is found by the reopened form` (SUKODA kodu vana hinnaga, tühik hinna lõpus);
  - `a lost schedule save that landed goes back quietly, and nothing is sent again`;
  - `a lost schedule save that did not land says netFail and leaves the form`;
  - `the same rule saved again and lost is not taken for landed when the server did not write`;
  - `a lost switch-off that landed is seen as off`, `a lost switch-off that did not land says netFail`;
  - `a home added with a schedule has no updatedAt, and its lost save that landed goes back quietly`;
  - `a lost schedule save whose check fails sends nothing on the next press until a load says it did not land`;
  - `a lost schedule save that landed after its check is found by the next press and sends nothing`;
  - `a lost save that landed late, then a different rule: the second is sent and checked against the first`;
  - `a load already on its way does not take the saved schedule away`;
  - `contacts post only rows with a name or an e-mail and keep id, phone and role`;
  - `the card shows the contacts the server kept, without the owner's e-mail`;
  - `a specialist who does not manage the home posts only her notes`;
  - `a lost contacts or notes save says netFail and sends nothing more`;
  - `a 400 shows the server's sentence`, `a second press while saving sends nothing`.
- Dart, ekraanid (`screens_test.dart`, rühm Kodud):
  - `Korduv graafik opens from its row, saves every field changed, and goes back to the card with the toast`;
  - `a home whose price is SUKODA's has no price field on its schedule`;
  - `a form left with back saves nothing and opens again from what is saved`;
  - `Kes saab teated adds and removes rows, sends the filled ones, and the card names them`;
  - `Märkmed saves the text, an empty one too, and a home she does not manage keeps its own`;
  - `notes longer than 500 characters from the web stay whole when edited`;
  - `saving locks back until its answer`;
  - kaardi read puhkavad toimingu ajal (nool jääb, ekraanilugeja kuuleb välja lülitatud nuppu) ja kaardil, mille kodu kadus, pole noolt;
  - ülevoolu maatriksis graafik, kontaktid ja märkmed nelja keelega.

**Kontroll (`/verify`, 4d):** `npm run check`, `flutter analyze` ja `flutter test`, siis Androidi emulaator Firebase'i emulaatori vastu. Iga sammu eel ja järel vaadatakse `orders.schedule` (`active`, `updatedAt`, reegel, `price`), `contacts`, `contactEmails`, `providerNotes`, `providerNotesBy` ja `bookings` (`status`, `scheduleSuperseded`). Emulaatoris kukub iga kiri 500-ga pärast kirjutamist, nii et graafik kodus, kus on saaja ja ees visiit, läheb päris kadunud vastuse teele. Kontrollitakse:
- „Lisa klient“-iga lisatud kodu graafiku muutmine: vanad visiidid on `scheduleSuperseded`, uued on olemas, rakendus ütleb `saved` ja teine vajutus samal vormil ei saada midagi;
- sisselülitamine kodule ilma e-posti ja kontaktideta: 200, graafik on kohe kaardil ja teade on `scheduleSavedN`;
- väljalülitamine ilma muude tulevaste visiitideta: 200 ja `scheduleSavedQuiet`. Väljas jääb väljas: päringut ei saadeta;
- SUKODA kodus pole hinnavälja;
- kontakt lisatud, eemaldatud ja omaniku e-postiga (kaob), `contactEmails` vastab. Seitsmes kontakt annab 400 serveri lausega;
- märkmed, 700-märgiline märge jääb terveks;
- salvestamine ilma võrguta: Firestore ei muutu;
- ekraanipildid et, en, ru ja es keeles.

**Failid (4d):**
- uued: `mobile/lib/desk/home_parts.dart`, `mobile/lib/desk/home_parts_screen.dart`, `mobile/test/home_parts_test.dart`, `mobile/test/home_parts_state_test.dart`, `functions/test/fixtures/desk-homeparts.json`;
- muutuvad: `desk_state.dart`, `homes_screen.dart` (read puudutatavaks), `texts.json`, `screens_test.dart`, `toolaud-kopia.test.js`, see plaan;
- ei puudutata: `mobile/Gemfile*`, `mobile/fastlane/`, `.github/workflows/release.yml`, `android/app/build.gradle.kts`, `ios/Runner.xcodeproj`, manifestid.

### Osa 4e: kodu rütm ja eemalolek

Selle pärast ei pea koduhoidja enam brauserit avama, et märkida kodu hooldustöö tehtuks, rütmi tööd lisada või ära anda või kliendi eemalolekut kirja panna.

**Liikumine (4e).**
- Kaardi read „Kodu rütm“ ja „Eemalolek“ saavad noole ja avavad oma ekraani nagu osa 4d read: ainult makstud kodul, mida ta haldab (`scheduleRows`), kui kodu on loendis ja ükski toiming ei käi.
- Erinevalt osa 4d vormidest näitavad need ekraanid kodu praegust seisu ja jäävad pärast iga nuppu lahti, nagu veebis. Iga nupp on oma päring. Ekraan loeb kodu `DeskState`-ist iga muutuse järel. Kui kodu loendist kaob, jääb viimane seis ekraanile ja nupp saab serveri lause (404), nagu osas 4d.
- Toimingu ajal on tagasi lukus ja kõik nupud puhkavad. Vajutatud nupp näitab oma sõna (`saving`, `savingProfile`, `removing`, `adding`), nagu veebi `detail.busy`.

**Loogika (4e)** on failis `home_parts.dart`, laiendusena `HomeParts`. Veebi koopiad:
- `maintIntervalLabel(m)` (`haldus.html:3517`);
- `maintDueLabel(it)` (`3518–3521`), kuupäev `listDate`-iga;
- `maintSuggestionsFor(c)` (`3523–3526`): kataloogi tööd, mida kodus veel pole, eespool need, mida koduhoidja tavaliselt teeb;
- `maintMeta(it)`: rea teine rida (`1212`): tähtaeg · rütm ja kui töö on tehtud, `lastDone` (`recordDate`), kliendi tehtud tööl „(klient)“;
- `awayMeta(p)` (`1248`): `addedByYou` või `addedByClient` ja märge, punktiga eraldatud;
- `maintenanceIntervals`: `/me` väli, vaikimisi `[1, 2, 3, 6, 12, 24]` (`2026`).

**Ekraanid (4e)** on failis `home_parts_screen.dart`:
- **Kodu rütm** (`haldus.html:1201–1236`):
  - tühja nimekirja korral `rhythmEmpty`;
  - iga töö on rida (`PRows`): täpp serveri `state` järgi (`overdue` → `err`, `due` → `accent`, muidu `lineStrong`). Server arvutab selle kodu vööndis 14 päeva piiriga (`haldus.js:5499`), rakendus kuupäevi ise ei võrdle. Siis nimi (`maintName`) ja „· teen mina“ või „· klient ise“ (`byMe`, `byClient`), teine rida `maintMeta` ja lingid:
    - `doneToday` ainult tema tööl;
    - `giveToClient` tema tööl, `takeOver` kliendi tööl;
    - `remove` ainult tema tööl. Enne küsib telefoni dialoog `removeRowAsk` nuppudega `cancel` ja `remove`, nagu veebi `confirm`;
  - vea rida;
  - `rhythmPickLead` ja kataloogi pillid (`PPill`, „nimi · rütm“). Kliendi tööde pill on hall nagu `.p-chip.is-quiet`, selleks saab `PPill` `quiet`-i;
  - oma töö: `PField` (80 märki, `ownRowPh`) täies laiuses, selle all rütmi `PSelect` (`rhythmLabel`, vaikimisi 6 kuud) ja kõrval valge `PGo2(small: true)` `add`, nagu veebi `p-go-2` (`haldus.html:1233`). Kodu rütmis musta nuppu pole: peamised tegevused on ridade lingid. „Lisa“ puhkab, kuni nimi on tühi, ja pärast lisamist nimi tühjeneb.
- **Eemalolek** (`1239–1260`):
  - `clientAwayLead`, tühja korral `noAway`;
  - iga periood on rida: `recordDate(from)` ja kui lõpp erineb, „ – `recordDate(to)`“. Teine rida on `awayMeta` ühel real. Paremal on `remove`, enne küsib dialoog `removeAwayAsk`;
  - vorm: kaks kuupäeva kõrvuti (`awayFrom`, `awayTo`). Alguse valija algab tänasest, lõpu valija algusest (või tänasest), selleks saab `pickVisitDate` parameetri `from`. Märge on `PField` (`noteOpt`, 300 märki nagu serveris). Siis vea rida ja must nupp `save` (`savingProfile`), mis puhkab, kuni algus on valimata. Tühja lõpu korral saadetakse lõpuks algus (`to || from`);
  - pärast salvestamist vorm tühjeneb.

**Päringud ja vastused (4e)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| „Tehtud täna“, „Klient teeb ise“ või „Teen mina“, „Eemalda“, kataloogi pill, oma töö „Lisa“ | `POST /api/haldus/customers/maintenance` `{orderId, action, …}` nagu veebi `maintAction` | Vastuse `maintenance` läheb koju kohe (`_patchHome`). Teade on ainult „Tehtud täna“ järel: `rhythmDoneNotified`, kui `notified`, muidu `rhythmDone`. Laadimist pole, nagu veebis |
| Eemaloleku „Salvesta“ | `POST /api/haldus/customers/away` `{orderId, from, to: to ‖ from, note}` | Vastuse `period` läheb kodu `awayPeriods`-i alguse järjekorras. Vastuse `cancelled` visiidid, mis on andmetes, saavad kohe `status: 'cancelled'`, sest server saadab need enne tühistamist kirjutatud kujul (`haldus.js:2118`). Teade `awaySavedN` (`cancelled` arv) või `awaySavedNone`, vorm tühjeneb ja laadimine taustal |
| Perioodi „Eemalda“ | `POST /api/haldus/customers/away/remove` `{orderId, periodId}` | Periood kaob kodust kohe, teade `awayRemovedN` (`restored`) ja laadimine taustal. Vastuse `awayPeriods` jääb kasutamata, sest selles on ka lõppenud perioodid |

- **Miks tühistatud visiidid kohe:** Tööd, Kalender ja kaardi tulevased visiidid loevad `status`-t (`today.dart:113`, `calendar.dart:116`). Kui taustalaadimine ebaõnnestub, näitaksid need tühistatud visiite elavana ning „Tehtud“ või „Muuda aega“ läheks tühistatud visiidile. Eemaldamise vastuses on ainult arvud (`haldus.js:2167`), nii et tagasi tulnud ja graafiku loodud visiidid tulevad ainult laadimisega. Kui see ebaõnnestub, on Töödes laadimise vea rida.
- **Mida server teeb.**
  - Rütm käib läbi `applyMaintenanceAction` (`haldus.js:5510`). „Tehtud“ paneb `lastDoneAt` tänaseks kodu vööndis, arvutab uue tähtaja ja saadab perele kirja „Tehtud: …“ (`maintenanceDoneEmail`). `notified` on alati `true`, sama viga mis graafikul. Teised tegevused kirja ei saada. Nimekirjas on kuni 30 tööd, sama kataloogi töö teist korda annab 400, kadunud rida 404.
  - Eemaloleku lisamine tühistab perioodi sisse jäävad tulevased tavalised visiidid, mis on kodu koduhoidja omad (`haldus.js:2093`). Tühistatud visiidid saavad `cancelReason: 'Klient eemal'` ja `awayPeriodId`. Alles jäävad kõik lisatööd, ka koduhoidja enda oma (näiteks „Salvesta siiski“-ga koristuse ajale lisatud aknapesu), ja teiste partnerite visiidid. Need on vastuse `kept`-is, mida veeb ei näita ja rakendus ka mitte. Pere saab kirja alati, ka siis, kui ükski visiit ei tühistunud (`addAwayPeriod`, `haldus.js:2083`, `2114`). `sanitizeAwayPeriod` annab 400 serveri lausega, kui lõpp on enne algust või minevikus, periood on üle 180 päeva, kirjas on juba 6 perioodi või periood kattub teisega.
  - Eemaldamine taastab tulevased tühistatud visiidid, täidab graafiku ja saadab perele kirja (`removeAwayPeriod`, `2125`). Teine eemaldamine annab 404.
  - Teadet telefoni ei saadeta ja rakendus ei muuda, kes kirja saab.
- **Kadunud vastus (4e).** Kui vastus kaob (võrguta või 5xx), laadib rakendus andmed ja vaatab, kas nupu töö on kohal:
  - „Tehtud täna“: töö `lastDoneAt` pole enam see, mis enne (server kirjutab kodu vööndi päeva), või on täna;
  - „Klient teeb ise“ ja „Teen mina“: töö `doneBy` on soovitud;
  - rea eemaldamine: kodu on nimekirjas ja tööd pole;
  - kataloogi pill: selle kataloogi töö on nimekirjas;
  - oma töö: selle nime (kärbitud, kuni 80 märki) ja rütmiga töid on rohkem kui enne;
  - eemaloleku lisamine: on periood sama alguse ja lõpuga, mille `id`-d enne polnud;
  - perioodi eemaldamine: kodu on nimekirjas ja perioodi pole. Kodu, mis nimekirjast lahkus, ei ütle oma ridadest midagi.

  Kui töö on kohal, käitub rakendus nagu õnnestumise järel. Teade on „Tehtud täna“ järel `rhythmDone` ja eemaloleku lisamise järel `saved` (arvud pole teada). Teistel nuppudel, ka perioodi eemaldamisel, teadet pole: rida kadus või muutus ja „Salvestatud“ oleks eemaldamise kohta vale. Muidu tuleb vea rida (`netFail`, 5xx korral `saveFailed`).
  - Nagu graafikul, jääb kadunud vajutus meelde, kuni server vastab 200 või mõni laadimine (ka taustal või tõmbega) näeb tööd kohal. Siis on sama nupp hiljem uus vajutus, näiteks „Tehtud täna“ nädala pärast. Kesköö ei lõpeta mälu: kell 23.59 kadunud ja kohale jõudnud vajutuse kordus kell 00.02 ei saada perele teist kirja. Võti on kodu, nupp ja sihtmärk:
    - „Tehtud täna“, rea „Eemalda“ ja kataloogi pill: rea või kataloogi `id`;
    - „Klient teeb ise“ ja „Teen mina“: rida ja soovitud `doneBy`;
    - oma töö: kärbitud ja 80 UTF-16 ühikuni lõigatud nimi ning rütm (`haldus-core.js:1473`);
    - eemaloleku lisamine: `from` ja `to ‖ from`;
    - perioodi „Eemalda“: perioodi `id`.

    Sama võtmega järgmine vajutus laadib enne saatmist. Kui laadimine ebaõnnestub, ei saadeta midagi. Kui töö on kohal, ei saadeta midagi ja tuleb sama teade. Nii ei saa pere „Tehtud“ kirja kaks korda ega teki teist oma rida. Teised nupud saadetakse kohe.
  - Teadaolev piir: kui esimene päring jõuab serverisse alles pärast järgmise vajutuse eellaadimist, tuleb teine kiri või teine oma rida. Kataloogi pill saab siis serveri 400 ja eemaldamine 404. Eemaloleku lisamine saab 400 ainult siis, kui esimene salvestus on lõpuni jõudnud. Server tühistab visiidid enne, kui kirjutab perioodi (`haldus.js:2083–2110`), ja rakendus loobub 45 sekundi järel (`api.dart:48`). Väga aeglase esimese salvestuse ajal läheb teine vajutus läbi: pere saab teise kirja, kaks kirjutust asendavad sama loendi ja üks periood kaob, selle tühistatud visiidid jäävad ilma perioodita. Veebis on sama. Paranduse koht on server (periood enne tühistamist või tehingus), see on Marko otsus.
  - Teadaolev piir: „täna“ on töölaua vööndis, server loeb seda kodu vööndis, nagu osa 4a piir.
  - Teadaolev piir: kodus, millel koduhoidjat pole (spetsialisti enda lisatud kodu, `providerId` puudub), jätab server „Teen mina“ vaikselt tegemata (`haldus.js:5514`, `5541`). Vastus on 200 ja rida ei muutu. Kadunud vastuse kontroll ei näe seda kunagi kohal ja ütleb `netFail`. Kordus kirja ei saada. Veebis on sama.
- **Teel olev laadimine.** Kui töö pannakse kodule ajal, mil mõni laadimine on teel (näiteks eemaldamise järel), jääb selle laadimise vastus kasutamata, sest see võib olla vanem. Siis laadib rakendus vajutuse lõpus uuesti, et eemaldamisega tagasi tulnud visiidid ikkagi kohale jõuaksid. Kui vajutus laadib niikuinii (eemalolek, osa 4d vormid), tuleb üks laadimine rohkem; see on ainult päring.
- **Puhkav nupp:** kui üks nupp töötab, on kõik teised kahvatud ja ekraanilugeja ütleb, et need on välja lülitatud. Pill kahvatub nagu veebi `.p-chip:disabled` (`main.css:540`). See kehtib ka Lisa kliendi pillidele, mis salvestamise ajal juba puhkavad.
- **Vead** tulevad vea reale (`_errOf`, `desk.saveFailed`). 401 logib välja. 400 ja 404 laadivad andmed taustal, nagu osa 3b soovid (`desk_state.dart:395`); veeb seda ei tee. Ekraanil pole tõmmet ja sama loendit kirjutab pere portaalis (`minu.html:568`, `596`, `1361`). Nii on 400 „See töö on juba nimekirjas“ või „See aeg kattub teise eemalolekuga“ ja 404 „Tööd ei leitud“ märk vanast ekraanist. Pärast laadimist näitab ekraan serveri loendit ja vea rida jääb.

**Veebist ei võeta üle (4e):**
- pilli vihje (`title`), sest telefonil pole hõljumist;
- fookuse viimine pealkirjale pärast eemaloleku salvestamist ja eemaldamist (`focusShown`, `haldus.html:3203`, `3215`), nagu osa 4d vormid ei vii.

**Veebist erineb (4e):** kui alguseks valitakse päev pärast juba valitud lõppu, lõpp tühjeneb. Telefoni kuupäevavalijat ei saa tühjaks teha nagu veebi välja, ja vana lõpp annaks serverilt 400.

**Tekstid (4e)** tulevad veebist sõna-sõnalt: `rhythmEmpty`, `byMe`, `byClient`, `lastDone`, `doneToday`, `giveToClient`, `takeOver`, `removeRowAsk`, `removing`, `rhythmPickLead`, `ownRowPh`, `add`, `intMonthly`, `intYearly`, `intTwoYears`, `intEvery`, `dueOverdue`, `dueSoon`, `dueNext`, `rhythmDone`, `rhythmDoneNotified`, `clientAwayLead`, `addedByYou`, `addedByClient`, `awayFrom`, `awayTo`, `noteOpt`, `awaySavedN`, `awaySavedNone`, `removeAwayAsk`, `awayRemovedN`. Rakenduse omi tekste pole.

**Testid (4e)**, nimetatud väite järgi:
- Node: `the app's copies of the home's form logic answer as haldus.html does` (`toolaud-kopia.test.js`) ja Dart: iga juhtum oma testina failis `home_parts_test.dart`, juhtumid failis `functions/test/fixtures/desk-homeparts.json`:
  - `maintIntervalLabel` iga rütmiga igas keeles, `maintDueLabel` hilinenud, tulevase ja hilisema tööga, `maintSuggestionsFor`, `maintMeta` tema ja kliendi tehtud tööga, `awayMeta` märkega ja ilma;
  - iga nupu päring, teade ja kodu pärast vastust.
- Dart, olek (`home_rhythm_state_test.dart`):
  - `every rhythm button puts the answer on the home at once without a load, and only Tehtud täna says so` (ka: töö kaob Tööd-vaate visiidi realt);
  - `a lost Tehtud täna that landed says it is marked, without the mail it cannot know of`;
  - `a lost Tehtud täna that did not land: the next press sends nothing while its load fails, then sends once`;
  - `a lost press that lands after its check is found by the same button, which sends nothing again`;
  - `after a lost press another button is sent at once`;
  - `a lost switch is seen landed only when the row has the hand it was sent to`;
  - `a lost own job is seen landed by one more row of its trimmed name and rhythm, and its name empties`;
  - `a lost catalogue job and a lost row removal that landed go back quietly`;
  - `an away period goes on the home in the order of its start, its visits leave at once, the form empties and it loads`;
  - `a removed away period is off the home at once, and the ended ones of the answer do not come back`;
  - `a lost away save that landed says Salvestatud, as its counts are not known, and a lost removal says nothing`;
  - `a lost away save that did not land keeps the form, and the next save of the same dates loads first`;
  - `a 400 or 404 shows the server's sentence, keeps the form and loads, as the screen may be old`;
  - `a second press while one runs sends nothing`;
  - pärast ülevaatust: `a lost Tehtud täna the server dated in the home's zone, a day before the desk's, is seen landed`, `a lost Tehtud täna on a job done today already is seen landed, and the next press is sent at once`, `a lost Tehtud täna seen landed by a later load does not swallow a press on another day`, `a lost Tehtud täna at 23:59 that landed is found by its retry after midnight, which mails nobody again`, `a lost switch that lands late does not swallow the opposite press after it`, `a lost removal, chip or away removal that did not land says so, and the next press loads first and sends`, `a lost removal whose home left the list is not taken as done`, `a 401 on a rhythm or away press, or on the load before a repeat press, signs out with no line and no load after`, `a load on its way when a rhythm press lands is made again, so the visits a removal brought back come`, `an own job is matched by its name cut to 80 as the server keeps it, and by its rhythm`, `a lost own job is not taken as landed by a row of its name with another rhythm, and spaces make no new press`, `a lost away save is not taken as landed by a period of the same dates that was there before`.
- Dart, ekraanid (`screens_test.dart`):
  - `Kodu rütm and Eemalolek open from the card with their arrows and say what the home holds`;
  - `Tehtud täna and Eemalda are on her jobs only, and the switch says who takes the job`;
  - `Eemalda asks first: Loobu sends nothing, Eemalda takes the job off`;
  - `a catalogue job is added from its chip, and an own job from its name, which then empties`;
  - `Eemalolek: the end's calendar starts at the start, Salvesta sends the start as the end and empties the form`;
  - `a button of Kodu rütm locks back and every other button until its answer, and shows its word`;
  - `an away period is removed after the question, and the card says what is left` (ka „Loobu“);
  - `Kodu rütm keeps the last home seen when it leaves the list, and a button gets the server's answer`;
  - `a home with no rhythm and no away periods says so, and offers the whole catalogue`;
  - `Eemalolek: a start after the end empties the end, whose calendar then starts at the start`;
  - iga nupu kohta `<nupp> shows its word, and every other control rests until its answer` (sõna, kõik teised juhtelemendid väljas, pill kahvatu, link ja väli ekraanilugejale väljas);
  - ülevoolu maatriksis mõlemad ekraanid nelja keelega ja vea reaga.

**Failid (4e):**
- muutuvad:
  - `mobile/lib/desk/home_parts.dart`, `desk_state.dart`;
  - `home_parts_screen.dart`: kaks ekraani, `HomePart` saab kaks väärtust;
  - `homes_screen.dart`: kaks rida saavad noole;
  - `visit_form_screen.dart`: `pickVisitDate` saab `from`;
  - `widgets.dart`: `PPill` saab `quiet` ja kahvatub puhates, `PLink` ja `PSelect` ütlevad ekraanilugejale, et on väljas;
  - `texts.json`;
  - `mobile/test/home_parts_test.dart`: fixture'i sammud `press`, `chip`, `maintForm`, `addOwn`, `awayForm`, `saveAway`, `removeAway`;
  - `screens_test.dart`, `functions/test/toolaud-kopia.test.js`, `functions/test/fixtures/desk-homeparts.json`, see plaan;
- uus fail: `mobile/test/home_rhythm_state_test.dart`;
- ei puudutata: `functions/haldus.js`, `haldus-core.js`, `haldus.html`, `haldus-ru.js`, `haldus-es.js`, `mobile/Gemfile*`, `mobile/fastlane/`, `.github/workflows/release.yml`, `android/app/build.gradle.kts`, `ios/Runner.xcodeproj`, manifestid.

**Kontroll (`/verify`, 4e):** `npm run check`, `flutter analyze` ja `flutter test`, siis Androidi emulaator Firebase'i emulaatori vastu. Iga sammu eel ja järel vaadatakse `orders.maintenance`, `orders.maintenanceNextDue`, `orders.awayPeriods` ja `bookings` (`status`, `awayPeriodId`, `cancelReason`). Emulaatoris kukub iga kiri, aga kadunud vastuse teele lähevad ainult mõned nupud:
- „Tehtud täna“ kiri on `try/catch`-is (`haldus.js:4895`), seega vastus on alati 200 ja `notified: true`. Selle nupu kohale jõudnud kadunud vastust kontrollivad ainult testid;
- eemaloleku lisamise ja eemaldamise kiri ei ole `try/catch`-is (`2114`, `2163`). Kodus, millel on e-post või teadetega kontakt, vastab server 500 alles pärast kõiki kirjutusi. Kodus ilma e-posti ja kontaktideta pole saajat (`haldus-core.js:764`), kirja ei saadeta ja vastus on 200;
- ülejäänud neli nuppu kirja ei saada.

Kontrollitakse:
- „Tehtud täna“: `lastDoneAt` on täna, tähtaeg nihkub ja teade tuleb. Kui töö oli täna käes, kaob see Tööd-vaate visiidi realt;
- töö kliendile ja tagasi, kataloogi pill, oma töö (ka tühikutega nimi), rea eemaldamine kinnitusega ja „Loobu“;
- kodu ilma e-posti ja kontaktideta, eemalolek kahe tavalise visiidi peale: 200, teade `awaySavedN` arvuga 2, periood on ekraanil ja kaardi real ning visiidid kaovad Töödest ja Kalendrist. Sama perioodi eemaldamine: 200, `awayRemovedN` ja visiidid on tagasi;
- kodu e-postiga: lisamine annab 500, rakendus ütleb `saved`, visiidid on tühistatud `awayPeriodId`-ga ja teine vajutus ei tee teist perioodi. Eemaldamine annab 500, rakendus ei ütle midagi, periood kaob ja visiidid on tagasi;
- koduhoidja enda lisatöö perioodi sees jääb alles, nagu veebis (`haldus.js:2093`);
- salvestamine ilma võrguta: Firestore ei muutu;
- ekraanipildid et, en, ru ja es keeles.

### Lõik 5: töölaud, Konto ja liitumine

Selle pärast ei pea koduhoidja enam brauserit avama, et muuta oma tööaega, märkida puhkust, parandada oma andmeid, vaadata kuu summat ja arveid, kutsuda kolleegi, konto kustutada või SUKODAga liituda: kõik see on rakenduses.

Lõik tuleb viies osas, igaüks oma commit'iga:
- **5a Konto, tööaeg, eemalolek ja minu andmed:** Konto vaade veebi ridadega ja kolm vormi, mis kirjutavad koduhoidja enda andmeid.
- **5b Teenused ja hinnad:** lisateenuste read, hinnad, „Hinnas sees“ ja oma teenused. Salvestab sama `availability` mis tööaeg.
- **5c Raha ja kolleeg:** kuu kokkuvõte (kuu valik, „Arve saadetud“, CSV telefoni jagamislehele), teenitud summa, pakett ilma ostunuppudeta ja arved, kolleegi kutse.
- **5d Kustuta konto:** kood e-postile, kood, kustutamine ja väljalogimine.
- **5e Liitumine:** sisenemise ekraanilt „Alusta“, vorm, kood ja puhastuse koduhoidjal hinnasamm (5b ekraan).

5a tuleb esimesena, sest teised osad lisavad oma read selle Konto vaatesse. 5e vajab 5b-d. Osad 5b–5e saavad oma tehnilise plaani siia oma alguses.

### Osa 5a: Konto, tööaeg, eemalolek ja minu andmed

Selle pärast ei pea koduhoidja enam brauserit avama, et muuta oma tööpäevi ja -aegu, märkida puhkust või muuta nime, telefoni ja teavituste e-posti.

**Konto vaade (5a)** jääb faili `shells.dart` (`DeskAccount`), sest keele rida ja „Logi välja“ on seal. Ta kuulab nii `AppState`-i (keel) kui ka `DeskState`-i (andmed). Veebi järjekorras (`haldus.html:653–706`) on seal:
- kaart: nimi ja puhastuse koduhoidjal (`isCleaningProvider`, `2452`) teine rida „Koristus · linnaosad“ (`658`);
- esimene ridade plokk: „Tööaeg“, mille kõrval on salvestatud „08:00–17:00“;
- teine plokk: „Keel“, „Puhkus või eemalolek“, mille kõrval on perioodid lühikese kuupäevaga (`694`), ja „Minu andmed“;
- „Logi välja“.

Kuu, teenitud summa, teenused, pakett, kolleeg ja kustutamine tulevad oma osaga samale kohale. Tagasi viib Konto sinna vahekaardile, kust see avati, nagu lõigus 1.

**Loogika (5a)** on failis `desk/account.dart`, laiendusena `Account` klassile `DeskView`. Veebi koopiad:
- `availFormFrom(saved)` (`haldus.html:3445`) klassina `AvailForm`;
- `availBody(form)`: `saveAvailability` keha (`3467–3483`). Linnaosad tulevad tekstist komade järgi tühikuteta;
- `toggleWorkDay(n)` (`3438`): viimane päev jääb alles, järjekord on esmaspäevast;
- `allWeekdayChoices` (`3420`): silt `calWeekdays`-ist, ekraanilugejale terve nimi (`weekdayName`);
- `profileFormFrom(provider)` (`2031–2039`): teenustest jäävad ainult need, mida kiibid näitavad (`editableServices`, `1903`), tühja korral `cleaning`. `toggleProfileService` jätab viimase alles;
- `isCleaningProvider`, Konto kaardi teine rida ja eemaloleku rea kõrvaltekst.

`dates.dart` saab funktsiooni `formatShort` (veebi `fmtDateShort`, `2301`): „14. dets“, „14 Dec“, „14 дек.“, „14 dic“. Aasta tuleb juurde, kui see pole töölaua tänane aasta: „4. sept 2027“, „4 сент. 2027 г.“.

**Ekraanid (5a)** on failis `desk/account_screen.dart`. Iga vorm täitub salvestatud andmetest siis, kui see avaneb. Laadimine avatud vormi ei muuda ja vormist lahkudes mustand kaob, nagu veebi otsus 8 (`3443`).
- **Tööaeg** (`710–735`):
  - `workLead`;
  - `workDaysLabel` ja seitse päeva ühes reas (`PChoice`, kõrgus 2,75 rem, raadius 12), valitud must;
  - `hoursLabel` ja kaks valikut kõrvuti (`hoursFrom`, `hoursTo`);
  - `maxPerDayLabel` (1–12) ja `leadLabel` (0–60) valikuna;
  - `districtsLabel` ja `priceNoteLabel` (240 märki) `PField`-ina koos veebi kohatäitjatega;
  - vea rida ja must `save` (`savingProfile`).

  Pärast salvestamist jääb vorm lahti ja tuleb teade `saved`, nagu veebis.
- **Puhkus või eemalolek** (`739–763`):
  - `awayBody`;
  - perioodid ridadena: `formatShort(from)` ja kui lõpp erineb, „ – `formatShort(to)`“, paremal `remove`. Küsimust pole, nagu veebis;
  - kaks kuupäeva kõrvuti (`awayFrom`, `awayTo`): algus tänasest, lõpp algusest. Kui alguseks valitakse päev pärast lõppu, lõpp tühjeneb, nagu osas 4e;
  - vea rida, salvestamise järel rida (`awaySaved` või `saved`, vt tabelit) ja must `awaySave` (`saving`), mis puhkab, kuni kumbki kuupäev on valimata (veebis on mõlemad `required`). Perioodi „Eemalda“ viga on teade, nagu veebis: vea rida kuulub vormile.
- **Minu andmed** (`767–790`):
  - `nameLabel`, `companyLabel`, `phoneLabel` (telefoni klaviatuur), `areaLabel` (`areaPh`), `notifyEmail` (e-posti klaviatuur);
  - `offerLabel` ja viis kiipi (`PPill`, `svcSign*`), vähemalt üks jääb valituks;
  - `loginEmailNote` koos sisenemise e-postiga;
  - vea rida ja must `save` (`savingProfile`).

Toimingu ajal on tagasi lukus, nupud puhkavad ja vajutatud nupp näitab oma sõna.

**Päringud ja vastused (5a)**

| Nupp | Päring | Mida rakendus vastusega teeb |
|---|---|---|
| Tööaja „Salvesta“ | `POST /api/haldus/availability`, kogu `availability`: vormi tööaja väljad (`days`, `hours`, `maxPerDay`, `leadDays`, `districts`, `priceNote`) ja teenuste väljad (`bio`, `openForNewClients`, `offeredExtras`, `extraPrices`, `includedExtras`, `ownServices`) **saatmise hetke** `me.provider.availability`-st | Vastuse `availability` läheb kohe koduhoidja andmetesse (`_patchProvider`). Teade `saved`, laadimist pole, nagu veebis |
| „Märgi eemalolek“ | `POST /api/haldus/away` `{from, to}` | Vastuses on ainult arvud `{moved, homes}` (`haldus.js:2295`), perioodi pole. `moved > 0` annab rea `awaySaved`, `moved: 0` rea `saved`, sest keegi kirja ei saanud (küsimus Markole 1). Vorm tühjeneb ja laadimine taustal toob perioodi ja liikunud visiidid |
| Perioodi „Eemalda“ | `POST /api/haldus/away/remove` `{periodId}` | Periood kaob kohe tema enda nimekirjast, teade `awayRemovedProvider` ja laadimine taustal. Vastuse nimekirja rakendus ei võta: server lõikab selle Tallinna päeva järgi (`liveAway` ilma tsoonita, `haldus.js:5174`) ja Madridis kell 23.30 kaoks täna lõppev periood. Ebaõnnestunud eemaldamine on teade, nagu veebis |
| Minu andmete „Salvesta“ | `POST /api/haldus/profile` vormiga | Saadetu läheb kohe koduhoidja andmetesse (kärbitud, tühi teavituste e-post on sisenemise oma), teade `saved` ja laadimine taustal. Kui laadimine ebaõnnestub, avaneb vorm salvestatuga ja järgmine salvestus ei kirjuta vana nime tagasi |

- **Mida server teeb.**
  - `availability` kirjutatakse üle (`haldus.js:4611`) `sanitizeAvailability`-ga. Puuduv väli saab vaikeväärtuse (ainult `includedExtras` jääb salvestatuks, `availabilityUpdate`), nii et tööaeg peab saatma ka teenuste väljad (`offeredExtras`, `extraPrices`, `includedExtras`, `ownServices`, `bio`, `openForNewClients`) nii, nagu need on salvestatud. Veebis on tööaeg ja teenused üks vorm, seepärast saadab veeb kõik.
  - Eemalolek (`applyProviderAway`, `2236`) lükkab perioodi sisse jäävad visiidid ükshaaval perioodi järgsetele päevadele (`rescheduleVisit`, Cal.com-iga seotud visiidil kaks välist kutset). Perioodi kirjutab ta alles pärast kõiki liigutusi (`2279`), siis saadab igale perele, kelle visiit liikus, kirja. Kirja viga vastust ei muuda. `sanitizeAwayPeriod` keelab perioodi, mis kattub teisega, kuid see kaitseb kordust ainult siis, kui esimene päring on perioodi juba kirjutanud. Funktsioon katkeb 60 s järel (`haldus.js:137`), rakendus loobub 45 s järel (`api.dart:48`).
  - Eemaldamine võtab perioodi nimekirjast välja. Liikunud visiidid tagasi ei tule ja kirja ei saadeta.
  - Minu andmed: `name` on kohustuslik, vale teavituste e-post annab 400 serveri lausega. Kirja ei saadeta.
  - Teadet telefoni ei saadeta ja server ei muutu.
- **Kadunud vastus (5a).**
  - Tööaeg ja minu andmed kirjutavad sama üle ja kirja ei saada. Kui vastus kaob, tuleb vea rida ja sama vajutus saadab sama uuesti.
  - Eemalolek saadab peredele kirja. Kui vastus kaob (võrguta või 5xx), laadib rakendus andmed ja vaatab, kas on periood sama alguse ja lõpuga, mida enne polnud. Kui on, tühjeneb vorm ja rida on `saved`, nagu osas 4e: rakendus ei tea, kas pered kirja said. `awaySaved` tuleb ainult 200 vastusel. Kui perioodi pole, tuleb vea rida ja järgmine vajutus laadib enne saatmist. See on osa 4e `_press`, mis saab koduta kuju: võti on „minu“, keha ilma `orderId`-ta.
  - **Teadaolev piir**, nagu osas 4e: kui vastus kaob ajal, mil server veel visiite liigutab, ei leia kontroll perioodi ja uus vajutus alustab teise jooksu. Siis võivad pered, kelle visiidid mõlemad jooksud liigutavad, saada kaks kirja. Poole pealt katkenud jooks jätab osa visiite liikunuks ilma kirja ja perioodita. Veebis on sama. Paranduse koht on server: periood kirjutatakse enne liigutamist (küsimus Markole 2).
  - Perioodi eemaldamine kirja ei saada. Kui vastus kaob, laadib rakendus andmed. Kui perioodi pole, tuleb teade `awayRemovedProvider`, muidu teade veaga, nagu veebis.
  - 401 lõpetab sessiooni nagu igal pool.
- **Teel olev laadimine:** `_patchProvider` toimib nagu `_patchHome`: suurendab `_seq`-i ja kui laadimine on teel, laadib `_end()` uuesti.

**Veebist erineb (5a)**
- Kellaajad valitakse nimekirjast, pooltunni kaupa 05:00–23:30. Salvestatud aeg, mis nimekirjas puudub, on samuti valikus. Veebi kellaaja väli lubab iga minutit.
- „Kodusid päevas kuni“ ja „Etteteatamine“ on valik, mitte numbriväli. Veebis salvestub tühjaks jäetud väli 1 ja 0 (`Number('')`), rakenduses tühja välja pole.
- Minu andmete vormi ei täideta iga laadimise järel uuesti. Veeb täidab selle igas `loadData`-s (`2031`) ja kirjutab pooleli oleva muudatuse üle.
- Tööaeg saadab teenuste väljad viimasest laadimisest. Veeb saadab need vormi avamise seisust (`haldus.html:3467–3483`) ja kirjutab üle teises seadmes vahepeal muudetud hinna. Piir: kui hind muudeti veebis ja rakendus pole vahepeal laadinud (sama minut, rakendus esiplaanil), kirjutab ka rakendus vana hinna tagasi. Lisalaadimist enne iga salvestust ei tehta, sest `GET /me` on raske.
- Rea nimi (`PRow`) hoiab oma pikima sõna terveks ja kõrvaltekst koos noolega võtab kuni 65 % reast, nagu veebi `.p-row-side`. 320 px juures, kus veebis nimi valgub rea servast välja, annab rakenduses järele kõrvaltekst (kuni 30 %-ni).
- Konto ja töölaua keeleekraani küljed on 17 px nagu veebi `main.px-4` ja Konto alamekraanidel. Lõigust 1 peale oli neil 24 px.
- Eemaloleku rida on `saved`, kui ükski visiit ei liikunud või vastus kadus. Veeb ütleb alati `awaySaved` („kliendid said teate“).
- Veeb jätab eemaloleku vormi kuupäevad alles, kui Konto vahepeal suletakse. Rakenduses kaob mustand ekraanist lahkudes, nagu teistel vormidel. Veebi Konto rida võib näidata salvestamata mustandi tööaega, rakenduse rida näitab salvestatut.

**Küsimused Markole (5a).** Rakendus teeb seni soovitatud valiku:
1. Kui eemalolek ei liiguta ühtki visiiti või vastus kaob, ütleb rakendus „Salvestatud“ ja mitte „Visiidid liikusid edasi ja kliendid said teate“, sest kirja ei saanud keegi või rakendus ei tea seda (soovitus). Veeb ütleb alati teise lause. Kas parandada ka veebis?
2. Kas koduhoidja eemaloleku järjekord parandada serveris oma lõiguna (soovitus): periood kirjutatakse enne visiitide liigutamist või ühe tehinguna? Siis saab kordus kohe kattumise 400 ja pooleli jäänud jooks ei jäta peresid kirjata. Seni on piir nimetatud, nagu osas 4e.
3. Tööaja lõpu saab valida algusest varasemaks (17:00–08:00), veebis samuti. Server võtab selle vastu ja `canAutoPlaceVisit` ei paiguta siis ühtki soovi ise, nii et iga soov ootab kinnitust ilma põhjuseta. Kas lõpu nimekirjas pakkuda ainult algusest hilisemaid aegu, rakenduses ja veebis (soovitus)?
4. „Kodusid päevas kuni“ (`maxPerDay`) salvestatakse, aga server ei kasuta seda kuskil: ükski soov ega automaatne paigutus ei vaata päeva kodude arvu. Kas see jõustada soovide ja paigutuse juures (soovitus) või väli ära võtta?
5. Tööaja seitse päevanuppu on 320 px telefonil 37 px laiad, alla 44 px puuteala reegli; veebis sama. Kas `/design-review` vaatab mõlemad koos üle (soovitus)?

**Tekstid (5a)** võetakse veebist koos võtmega (`desk.*`, kontroll `keeled.test.js`): `workTitle`, `workLead`, `workDaysLabel`, `hoursLabel`, `hoursFrom`, `hoursTo`, `maxPerDayLabel`, `leadLabel`, `districtsLabel`, `districtsPh`, `priceNoteLabel`, `priceNotePh`, `awayTitle`, `awayBody`, `awaySaved`, `awaySave`, `awayRemovedProvider`, `myDetails`, `companyLabel`, `areaLabel`, `areaPh`, `notifyEmail`, `offerLabel`, `loginEmailNote`, `saving`, `svcSignHandyman`, `svcSignGarden`, `svcSignChildcare`, `svcSignPets`. Uusi `app.*` võtmeid pole, nii et `/keelekontroll` jääb vahele.

**Testid (5a)**
- Koopiate test: juhtumid on failis `functions/test/fixtures/desk-account.json`, neid loevad `toolaud-kopia.test.js` (lehe enda meetodid ja Konto avaldised) ja `mobile/test/account_test.dart`:
  - `availFormFrom`: salvestamata, täielik ja osaline `availability`;
  - tööaja keha pärast päevade, aegade, linnaosade ja hinnarea muutmist. Teenuste väljad on samad mis salvestatud;
  - viimast tööpäeva ei saa ära võtta;
  - `fmtDateShort` neljas keeles, sel ja järgmisel aastal, iga kuu nimi igas keeles;
  - Konto eemaloleku rida ja kaardi teine rida (puhastus linnaosadega ja ilma, remondimees);
  - minu andmete teenused: lill jääb välja, ainult lilled annab `cleaning`, viimane jääb alles;
  - koristaja ilma linnaosadeta: kaardi teine rida on ainult „Koristus“.
- `mobile/test/account_state_test.dart` võltsserveriga:
  - tööaeg saadab kogu `availability` ja paneb vastuse kohe andmetesse ilma laadimiseta;
  - tööaeg saadab teenused viimasest laadimisest, mitte vormi avamise seisust: veebis muudetud hind jääb;
  - teine vajutus salvestamise ajal ei saada midagi (tööaeg, minu andmed, eemalolek, eemaldamine);
  - minu andmete 200 on kohe andmetes: ebaõnnestunud laadimine ei too vana nime tagasi ja avatud vormis salvestamata ära võetud kiip ei muuda salvestatut;
  - eemaldamine võtab perioodi tema enda nimekirjast: vastusest Tallinna päeva järgi välja lõigatud periood jääb;
  - 400 ja 5xx annavad vea rea ja vorm jääb alles;
  - minu andmed saadab vormi ja laadib;
  - eemalolek: 200 koos liikunud visiidiga annab `awaySaved` ja laadimise, `moved: 0` annab `saved`;
  - kadunud vastus, mis jõudis kohale: rakendus ütleb `saved`, mitte `awaySaved`, ja ei saada teist korda;
  - kadunud vastus, mis kohale ei jõudnud: järgmine vajutus laadib ja saadab ühe korra;
  - kattumise 400 annab serveri lause;
  - eemaldamine: 200 ja kadunud vastus;
  - laadimine, mis oli salvestamise ajal teel, tehakse uuesti;
  - 401 igal nupul.
- `screens_test.dart`:
  - ülevoolu maatriksis Konto, Tööaeg, Puhkus või eemalolek ja Minu andmed 320 ja 390 px juures et, en, ru ja es keeles (`_spanish`): viis eemalolekut Konto rea kõrval, pikk nimi ja kuus linnaosa, seitse päeva ja kaks kellaaega kõrvuti, kaks kuupäeva kõrvuti, vea rida; igal vormil üks `PGo`;
  - Konto read ja nende kõrvaltekstid; pärast tööaja salvestamist näitab Konto kohe uut aega ja linnaosi;
  - tööaja päevad (viimane jääb alles), iga valik ja väli läbi ekraani, keha ja teade pärast salvestamist;
  - eemaloleku read, „Eemalda“, rida `awaySaved`, alguse valik pärast lõppu tühjendab lõpu, ebaõnnestunud eemaldamine on teade;
  - minu andmete kõik väljad ja kiibid läbi ekraani, keha ja märkus e-postiga;
  - toimingu ajal on kõik nupud puhkeasendis ja vajutatud nupp näitab oma sõna (`Salvestan…`, `Märgin…`, `Eemaldan…`).
- `row_words_test.dart` rakenduse enda fontidega: Konto ridade nimed hoiavad terveid sõnu 320, 360 ja 390 px juures et, en, ru ja es keeles, ka telefoni paksu kirja seadega.

**Kontroll (5a)** emulaatoris:
- tööaja salvestus muudab `providers/{id}.availability` ja teenuste väljad jäävad samaks;
- eemalolek liigutab visiidid perioodist välja ja periood on kirjas. Teine salvestus annab kattumise lause ja teist perioodi ei teki. Liikunud visiidid on Töödes ja Kalendris uuel päeval ja periood Konto real; `bookings.scheduledAt`, `rescheduledBy` ja `providers/{id}.awayPeriods` enne ja pärast;
- pärast tööpäevade muutmist pakub Lisa klient ainult uusi päevi;
- pärast teenuse muutmist (koristus → remondimees) muutuvad Kalendri visiidivormi tüübid ja Konto kaardi teine rida kaob;
- vorm avatud, hind muudetud veebis, rakendus taustal üle minuti ja tagasi, tööaeg salvestatud: hind jääb;
- eemaldamine;
- minu andmete salvestus, ka tühi nimi ja vale e-post;
- salvestamine ilma võrguta;
- ekraanipildid et, en, ru ja es keeles.

**Failid (5a):**
- `mobile/lib/desk/account.dart`, `account_screen.dart`, `desk_state.dart`;
- `mobile/lib/shells.dart` (Konto read, Konto ja keeleekraani 17 px küljed);
- `mobile/lib/widgets.dart` (`PRow` kõrvateksti piir ja nime pikim sõna);
- `mobile/lib/dates.dart`;
- `mobile/assets/texts.json`;
- testid ja `functions/test/fixtures/desk-account.json`, `functions/test/toolaud-kopia.test.js`.

### Osa 5b: Teenused ja hinnad

Selle pärast ei pea puhastuse koduhoidja enam brauserit avama, et valida, milliseid lisateenuseid tema kodud saavad tellida, panna neile hinnad, märkida „Hinnas sees“ või lisada oma teenus.

**Konto rida (5b):** „Teenused ja hinnad“ on ainult puhastuse koduhoidjal (`isCleaningProvider`), esimeses plokis enne „Tööaeg“ (`haldus.html:672`), kõrval ainult nool.

**Loogika (5b)** on failis `desk/account.dart`, veebi koopiad:
- `cleanerExtraRows` (`3425`): kataloogi read veebi järjekorras, ainult need, mis `GET /me` kataloogis on. Lilled on seal ainult Eesti koristajal (`haldus.js:4705`);
- `offeredRows` (`3390`): pakutud read, „Koristus“ (`extra-clean`) esimesena; `addableRows` (`3401`): pakkumata read;
- `AvailForm.toggleExtra(id)` (`3429`): eemaldatud rida kaotab ka „Hinnas sees“ linnukese, hind jääb vormi alles nagu veebis; lisatud rida läheb nimekirja lõppu;
- `AvailForm.addOwn()` (`3394`): uus rida `{id: 'own-' + 8 märki a–z ja 0–9, name: '', price: ''}`. Server võtab id ainult kujul `own-[a-z0-9]{4,16}` (`haldus-core.js:1993`);
- `svcHint` (`2272`): kataloogi `priceHint` töölaua keeles, muidu eesti oma, nagu `svcName`.

**Salvestus (5b):** `saveServices(f)` saadab `POST /api/haldus/availability`. Keha on viimase laadimise `availability` (`AvailForm.from(...).body()`) ja vormi neli hinnavälja (`AvailForm.priceKeys`: `offeredExtras`, `extraPrices`, `includedExtras`, `ownServices`). Nimeta oma teenus jääb välja (`3482`).
- 200: vastuse `availability` läheb töölauale ja tuleb teade `saved`. Laadimist ei ole, nagu tööajal.
- Viga: vea rida vormi all, vorm jääb alles.
- Kadunud vastus: salvestus kirjutab sama `availability` uuesti ega saada kellelegi kirja, seega uus vajutus saadab lihtsalt uuesti, nagu tööaeg.
- Server lõikab hinna 40 ja nime 60 märgini, oma teenuseid jääb kuni 12 ja „Hinnas sees“ ei kehti Koristuse ega lillede real (`haldus-core.js:1973–1996`). Vastusest tuleb see, mis jäi.
- Kadunud vastus (võrguta, 5xx või ajapiir) laadib lisaks taustal andmed, sest server võis salvestuse kirja panna. Ilma selleta jääks töölauale vana `availability` ja järgmine Tööaja salvestus saadaks vanad hinnad tagasi. Laadimine avatud vormi ei muuda. Tööaja salvestusel (5a) oli sama auk teistpidi, seega teeb sama laadimise ka tema. Vormi pärast 200 ei muudeta: nimeta oma teenus jääb vormi näha, nagu veebis (küsimus Markole).

**Kuhu salvestus jõuab (5b).** `availability`-t kirjutab ainult `POST /api/haldus/availability` (`haldus.js:4611`). Seemneskriptid ja `functions/index.js` seda ei kirjuta ja `providers`-il pole Firestore'i päästikut. Salvestus ise kirja ega teadet ei saada. Salvestatut loevad:
- pere äpp (`GET /api/me/extras`, `haldus.js:6020`): rida, mida ta ei paku, kaob tellimisnimekirjast kõigis tema kodudes, ka SUKODA kaudu tulnutes (`cleanerOffersExtra`). Hinnad, „Hinnas sees“ ja oma teenused jõuavad ainult tema enda kodudesse (`residentProviderPrices`, `cleanerIncludedLabel`, `residentPriceHint`), lillede hind igasse koju (`cleanerPriceFor`);
- töölaud: soovi kinnitamise hind ja „Hinnas sees“ (`requests.dart`) ning „Lisa visiidi“ hinna eeltäide (`calendar.dart`) loevad `provider.availability`-t, nii et 200 annab neile uue hinna kohe;
- juba paigutatud visiit hoiab oma hinda ja „Hinnas sees“ märki. Muudatus kehtib uutele soovidele ja visiitidele.

**Raha (5b).** Kaardimakse summa ei muutu. Tema hind ja „Hinnas sees“ kehtivad ainult tema toodud kodus, kus kaarti ei võeta. SUKODA kaudu tulnud kodus kannab visiit makstud hinda. Lilli ei võeta kaardiga kunagi. Rea eemaldamine võtab SUKODA kodudelt võimaluse seda teenust tellida, veebis on praegu sama (küsimus Markole).

**Ekraan (5b)** `ServicesScreen` on failis `desk/account_screen.dart` (`haldus.html:597–648`):
- pealkiri `servicesTitle`, juhend `servicesLead`;
- pakutud read ühel lehel (`.p-line.h-pad`): vasakul nimi ja selle all „Hinnas sees“ märkeruut (mitte Koristuse ja lillede real), ekraanilugejale „{nimi}: Hinnas sees“; paremal hinna väli (`.h-price-in`: 104 × 44 px ja kõrgem suurema kirjaga, raadius 12, tekst paremal, 40 märki), kohatäitjaks `svcHint` või `pricePh`, nimeks „{nimi} Hind“. Linnukese korral hinna välja ei ole. Rist 44 px, nimeks `removeService`;
- oma teenused teisel lehel: nime väli ilma ääreta (60 märki, `ownServicePh`), „Hinnas sees“, hind (`ownPricePh`) ja rist;
- kui ühtki rida ei ole, `servicesEmpty`;
- „+ Lisa teenus“ (`.p-go-2`) avab ja sulgeb valiku. Esimene rida „Oma teenus“ / „nimi ja hind“ lisab tühja rea ja fookus läheb selle nimele. Siis pakkumata read nime ja `svcHint`-iga: vajutus lisab rea ja sulgeb valiku;
- „Salvesta“ on ekraani allservas väljaspool kerimist, nagu veebi `.p-order-bar` ja rakenduse „Lisa klient“. Vea rida on otse selle kohal ja teade nende kohal. Vajutus sulgeb klaviatuuri, nagu veebi nupp võtab väljalt fookuse. Salvestamise ajal on nupul „Salvestan…“ (`savingProfile`) ning kõik nupud, linnukesed ja väljad on puhkeasendis;
- iga rida, ka oma teenus, on seotud oma id-ga ja välja tekst tuleb vormist. Keskmise rea eemaldamine ei vii nime ega hinda naaberreale. Tagasi lisatud kataloogirida näitab oma endist hinda, nagu veebis. Oma teenuste leht on samuti seotud. Kui kataloogi leht kaob või tuleb valikust tagasi, jääb nime väli alles ja klaviatuur ei sulgu. Rida on kitsal ja laial kujul sama ülesehitusega, nii et linnuke ei sulge klaviatuuri;
- kitsal telefonil: kui nime või „Hinnas sees“ pikim sõna ei mahu hinnavälja ja risti kõrvale, läheb hinnaväli nime alla omale reale ja rist jääb nime kõrvale. Sõna laius mõõdetakse nagu `PRow`-l osas 5a. Rakenduse Interiga jääb nimele 320 px telefonil umbes 72 px, 390 px juures 142 px: „Süvapuhastus“ ei mahu 360 px juures ja „electrodomésticos“ ka 390 px juures (küsimus Markole).

`PCheck` saab valikulise ekraanilugeja nime ja teksti stiili, sest veebi silt on „Hinnas sees“ 16 px hallis, aga ekraanilugeja kuuleb ka teenuse nime.

**Tekstid (5b):** uued `desk.*` võtmed tulevad veebist sõna-sõnalt: `servicesTitle`, `servicesLead`, `servicesEmpty`, `addService`, `ownServiceRow`, `ownServiceHint`, `ownServicePh`, `ownPricePh`, `removeService`. `pricingTitle`, `skipStep` ja `doneClose` tulevad osas 5e koos hinnasammuga. Uusi `app.*` tekste ei ole.

**Veebist erineb (5b):**
- Teenused saadab tööaja väljad (ka hinnarea `priceNote`, mida pere näeb) viimasest laadimisest, veeb vormi avamise seisust (otsus 8). Teises seadmes vahepeal muudetud tööaeg jääb alles, kui rakendus on vahepeal laadinud. Aken on viimasest laadimisest: kogu aeg, mil rakendus on esiplaanil, või alla minuti pärast taustast naasmist. Veebi aken pole kunagi kitsam.
- Vea rida on alumisel ribal nupu kohal, punases ja ekraanilugejale kohe kuuldav (nagu veebi Tööaeg); veebi teenuste vaates on see vormi lõpus aktsentvärvis.
- Hinnasamm (`pricingStep`, „Pane hinnad paika“ ja „Jäta vahele“) tuleb osas 5e.
- Kitsal telefonil on hinnaväli omal real, veebis valgub sõna hinnavälja alla.
- Salvestamise ajal on linnukesed ja väljad puhkeasendis; veebis saab välju edasi muuta ja see, mis siis kirjutati, salvestusse ei jõua.
- Hinna ja nime pikkus loetakse märkidena nagu telefon neid näitab, server lõikab UTF-16 ühikute järgi: emoji hinnas või nimes võib serveris lüheneda. Päris hindadel see ei juhtu ja veebis sellist väärtust ei teki.

**Veebi vead, mida rakendus näitab, mitte ei paranda (5b):**
- `servicesLead` räägib lilledest ka Eestist väljas olevale koristajale, kellel lilli pole, ja ütleb, et hinnad kehtivad enda klientidele, kuigi lillede hind kehtib igas kodus.
- Hinnavälja vihje ei mahu välja ka veebis: „alates 35 €“ ja „hind kokkuleppel“ lõigatakse.
- Veebi teenuste „Salvesta“ on fikseeritud riba, mis `main.css:650` järgi jääb iOS-i klaviatuuri alla.
- Veebi Tööaeg, mille leht laaditi enne rakenduse hinnasalvestust, kirjutab rakenduse uued hinnad üle (nagu 5a-s), ja veebi Teenused, mille vaade avati enne rakenduse Tööaja salvestust, kirjutab rakenduse uue tööaja üle: veeb saadab alati kogu vormi.

**Testid (5b):**
- koopiatest `desk-account.json`-is: samad töölauad, lisaks sammud „rida maha“, „rida juurde“, „oma teenus“ (veebi `Math.random` asendatud), „hind“, „Hinnas sees“ ja salvestuse keha; vaates `offeredRows`, `addableRows`, nimed ja vihjed igas keeles. Madridi koristajal lilli ei ole, uuel koristajal on kõik read vaikimisi pakutud. Veebi poolel käivad sammud lehe enda sidumiste kaudu: „Hinnas sees“ ja hinnaväli peavad sel hetkel nähtaval olema, oma rea väljad ja eemaldamine loetakse `haldus.html`-ist;
- olek: keha on viimase laadimise tööaeg ja vormi hinnad; 200 paneb vastuse töölauale ilma laadimiseta; nimeta oma teenus jääb välja; teine vajutus salvestamise ajal ei saada midagi; 401; kadunud vastus laadib ja pärast seda saadab Tööaeg laadimisest tulnud hinnad (ja vastupidi);
- ekraan: Konto rida ainult koristajal; iga kontroll läbi ekraani (hind, linnuke peidab hinna ja äravõtmine toob endise tagasi, rist, oma teenus ja selle nimi, kataloogist lisamine sulgeb valiku), keha; keskmise oma teenuse eemaldamine jätab teiste nimed ja hinnad paigale; eemaldatud ja tagasi lisatud rida näitab endist hinda; „Salvesta“ on näha pika nimekirja ülaosas; tühja korral `servicesEmpty`; salvestamise ajal „Salvestan…“ ja puhkeasend; vea rida; ülevoolu maatriks 320 ja 390 px juures neljas keeles;
- kitsal telefonil on hinnaväli nime all risti kõrval ja linnuke ega kaduv plokk ei sulge nime klaviatuuri; hinnaväli on 104 × 44 ja 130 % kirjaga kõrgem;
- `row_words_test.dart`: Teenused ja hinnad 320, 360, 368 ja 390 px juures et, en, ru ja es keeles, ka paksu kirjaga (368 px juures saadab „Süvapuhastuse“ välja alla ainult paks kiri): iga teenuse nimi ja „Hinnas sees“ on tervete sõnadena ja hinnaväli on 104 px. Ülevoolu maatriks seda ei näe, sest keskelt murdunud sõna ei ole ülevool.

**Kontroll (5b)** emulaatoris:
- hind, „Hinnas sees“, eemaldamine ja oma teenus: `providers/{id}.availability` enne ja pärast, tööaja väljad jäävad samaks;
- pere saab uue hinna: tema oma kodu (`providerBroughtHome`) `residentProviderPrices` (`haldus-core.js:2103`) annab salvestatud Firestore'ist uue hinna, „Hinnas sees“ oma teenuse sildi ja ilma nimeta rida ei ole; SUKODA kodus tema hinda ei ole;
- salvestamine ilma võrguta: Firestore ei muutu;
- ekraanipildid et, en, ru ja es keeles.

**Failid (5b):** `mobile/lib/desk/account.dart`, `desk/account_screen.dart`, `desk/desk_state.dart`, `shells.dart` (Konto rida), `widgets.dart` (`PCheck`), `mobile/assets/texts.json`, testid (ka `row_words_test.dart`) ja `functions/test/toolaud-kopia.test.js` koos `desk-account.json`-iga.

**Küsimused Markole (5b), soovitus esimesena:**
1. Kas rakendus võib kitsal telefonil panna hinnavälja nime alla omale reale, kui nimi või „Hinnas sees“ muidu murduks keset sõna (nii on ehitatud), ja kas veeb saab sama paranduse oma lõiguna? Teine variant on hoida veebi paigutus ja lasta sõnadel keskelt murduda.
2. Kas vorm jääb pärast salvestamist mustandiks nagu veebis (nii on ehitatud), või näitab see kohe, mis salvestus: nimeta oma teenus ja 13. oma teenus kaovad?
3. Kas server võiks `availability` salvestusel jätta alles väljad, mida päring ei saada (oma väike lõik ja `functions:haldusApi` deploy enne poeversiooni)? Siis saadab Tööaeg ainult tööaja ja Teenused ainult hinnad, ja kahe salvestuse vahelt kaob vana andmete tagasikirjutamine.
4. Kas koduhoidja rea eemaldamine peab peitma teenuse ka kodudes, mis tulid SUKODA kaudu ja maksavad kaardiga? Praegu peidab, veebis on sama ja 5b seda ei muuda.
5. Kataloogi soovitushind („alates 45 €“, „hind kokkuleppel“) ei mahu hinnavälja ka veebis ja hispaania keeles jääb alles ainult „desde…“. Kas soovitushind võiks olla rea nime all halli tekstina, nagu „+ Lisa teenus“ valikus (soovitus, veebi ja rakenduse ühine väike lõik)? Teine variant on hoida see vihjena väljas.

### Osa 5c: kuu kokkuvõte, teenitud summa, pakett ja kolleeg

Selle pärast ei pea koduhoidja enam brauserit avama, et näha, kui palju ta selles ja eelmises kuus oma klientidelt teenis, märkida kodu arve saadetuks, saata kuu väljavõtet edasi, vaadata oma paketti ja makstud arveid või kutsuda kolleegi.

**Andmed (5c).** `GET /api/haldus/me` annab juba:
- `invoice`: eelmine ja see kuu töölaua vööndis (`haldus.js:4642–4685`, `core.invoiceSummary`). Sees on ainult tehtud visiidid tema enda kodudes ja pere kustutatud kodudes; rakenduses makstud visiidid on väljas;
- `billing` (`billingView`, `haldus.js:2868`): päisega `X-Sukoda-App` ilma ostuta, `plans: []` ja `purchase: false`;
- `colleagueUrl`, `colleagues` ja `provider.invoicedMonths`.

Juurde tulevad kaks lugemist, mida veeb teeb Konto avamisel (`haldus.html:1994`):
- `GET /api/haldus/earned` annab `{cents}`: rakenduses makstud visiitide `payment.providerCents` summa (`haldus.js:4599–4609`). Täna seda välja keegi ei kirjuta (broneeringu `payment` saab ainult `priceCents`, `residentCents`, `sponsorCents` ja `status`, `haldus.js:6588`), nii et vastus on 0 ja rida „Teenitud“ ei ilmu veebis ega rakenduses. Rakendus ehitab rea siiski, sest poeversiooni ei saa samal päeval uuendada, kui makse hakkab summat kirjutama (küsimus Markole 2). Vastus, mis pole korras, jätab vana summa; vastuseta jääb summa 0 (`loadEarned`, `3285`);
- `GET /api/haldus/billing/invoices` küsib Stripe'ist kuni 24 arvet ja annab makstud arved (`haldus.js:4155–4165`). Ilma `stripeCustomerId`-ta on nimekiri tühi. Viga jätab vana nimekirja alles (`loadInvoices`, `3276`).

`DeskState.loadMoney()` käivitub, kui päise nupp avab Konto (`shells.dart`). Mõlemad päringud lähevad korraga ja ilma lukuta, sest need ainult loevad. Kumbki ei näita veateksti ega laadimise viga ja vanem vastus ei kirjuta uuemat üle (oma järjenumber). 401 lõpetab sessiooni. `earnedCents` ja `invoices` on `DeskState`-is, mitte `me`-s.

**Konto read (5c)** veebi järjekorras (`haldus.html:661–687`):
- esimese ploki algusesse „{Kuu} kokkuvõte“ (`monthRow` omastava kuuga, esimene täht suur), kui tal on oma kodu (`hasOwnClients`). Küljel on selle kuu summa (`euroShort`);
- selle järel rida „Teenitud“, kui summa on üle nulli, küljel `earnedLabel` alati kahe kohaga („12,50 €“). Rida on `.p-line.h-pad` (56 px, `PSideLine`) ja ei avane;
- teise ploki algusesse „Pakett“, küljel `planRowText`: „Tasuta · 2 / 5 kodu“, ebaõnnestunud makse korral „Makse ei õnnestunud, proovime uuesti“;
- selle järel „Kutsu kolleeg“, kui `colleagueUrl` on olemas, küljel `colleagueSub`.

**Kuu kokkuvõte (5c)** on `MonthScreen` (`haldus.html:530–564`, kujundus `docs/disain/ekraanid/TegijaKuu.html`):
- „‹ Konto“, siis rida kolmest osast:
  - eelmise kuu nupp (`PStepper`, `.p-stepper-btn`), mis esimesel kuul puhkab (läbipaistvus 0,35 nagu `main.css:683`);
  - pealkiri `invoiceMonthLabel` esimese suure tähega (`.h-month-title`: serif 32, ühel real). Veebis on `white-space: nowrap` ja pikk kuu („Septiembre de 2026“, „Сентябрь 2026 г.“) voolab kitsal telefonil nuppudest üle. Rakenduses jääb pealkiri ühele reale ja kahaneb, kuni mahub (`FittedBox`);
  - järgmise kuu nupp, mis viimasel kuul puhkab.

  Kuud on `monthChoices`: vastuse kuud ja see kuu, sorditult. See kuu tuleb töölaua tänasest päevast (`todayStr` töölaua vööndis), nagu server arvutab oma kuud (`haldus.js:4664`). Avaneb viimane ehk see kuu. Ekraan hoiab valitud kuu võtit (`YYYY-MM`), mitte järjekorranumbrit. Rakendus loeb tänast päeva iga 30 sekundi järel, veeb ainult laadimisel. Kui töölaua vööndis algab uus kuu, tuleb nimekirja lõppu tühi uus kuu ja avatud kuu ei hüppa. Kui valitud kuud pärast laadimist enam pole, avaneb viimane;
- kaart: „Kokku teenitud“ (eyebrow), summa (`.h-big-sum`: serif 56, `euroShort`, kitsal telefonil kahaneb nagu pealkiri) ja selle all `monthCountLine` („3 visiiti · 2 kodu“), kui kodusid on;
- kodudeta kuul `monthEmpty` ja riba pole;
- kodud serveri järjekorras: vasakul nimi ja selle all `homeCountLine` („2 korda · lilled“). Paremal (`.h-month-side`, pool rida) on summa või `sumWord` ja selle all kas hall „Arve saadetud“ või link „Märgi arve saadetuks“. Kui nime pikim sõna ja külje pikim sõna mahuvad reale kõrvuti, ei murdu kumbki keset sõna: külg kasvab poolest või annab ruumi niipalju, kui teine vajab („Отметить счёт отправленным“, „цена по договорённости“). Sidekriips lõpetab sõna, sest seal murravad mõlemad. Summa eurodes loeb tervikuna, nii et „€“ ei jää omaette reale. Kui need kõrvuti ei mahu, jääb pool nagu veebis, või rohkem, kui nimi jätab rohkem ruumi. Link on igal kodul, millel on `orderId`. Ka pere kustutatud kodu hoiab oma `orderId`-d (`residentVisitPatch` seda ei võta, `haldus-core.js:2446`), nii et seda saab märkida nagu veebis. Selle nimi on serveri eestikeelne „Kustutatud kodu“ igas keeles (`haldus.js:4672`). Linki pole ainult vanal visiidil, millel `orderId` puudub (`invoiceSummary` rühmitab siis nime järgi, `haldus-core.js:1872`);
- all riba „Laadi väljavõte alla“ (`.p-go`), kui kodusid on. Riba on väljaspool kerimist nagu 5b-s.

`countWord` tuleb Darti veebi vormidega: eesti, inglise ja hispaania keeles kaks vormi, vene keeles kolm vene reegliga.

**„Märgi arve saadetuks“ (5c)** on `DeskState.markInvoiced(month, orderId)`. See saadab `POST /api/haldus/invoices/mark` kehaga `{month, orderId, invoiced: true}`:
- server (`haldus.js:5177–5191`) võtab koduhoidja dokumendi sisselogimise kontrollist, arvutab `toggleInvoicedHome`-iga uue `invoicedMonths`-i (18 kuud, kuni 300 kodu kuus, `haldus-core.js:2351`) ja kirjutab selle koos `updatedAt`-iga tervikuna üle, ilma tehinguta. Kirja ega teadet ei saadeta ja `providers`-il päästikut pole;
- `invoicedMonths`-i kirjutab ainult see tee. Seemneskriptid ja `functions/index.js` seda ei kirjuta; `serializeProvider` annab vanale kontole `{}` (`haldus.js:2490`) ja tugilaud jätab selle välja (`6856`). Loevad ainult veebi `isInvoiced`, väljavõtte staatus ja rakendus;
- veeb saadab ilma `invoiced`-ita ja server lülitab märget, nii et topeltvajutus märgib ja võtab märke maha. Rakendus saadab `true` ja kordus kirjutab sama. Serveri `explicitState` haru saab `haldus-core.test.js`-is juhtumi: `true` kaks korda jätab märke;
- vajutus võtab töölaua luku (`_begin`): lingil on „Märgin…“ (`desk.saving`) ning teised lingid, kuu nupud, väljavõtte riba ja tagasi puhkavad. Lukk on vajalik, sest server kirjutab kogu kaardi oma lugemise põhjal üle ja kaks korraga saadetud märget jätaksid alles ühe. Teises seadmes (veebis) samal hetkel tehtud märge võib samal põhjusel kaduda. See on teadaolev piir;
- 200 korral läheb vastuse `invoicedMonths` `_patchProvider`-iga kohe töölauale, ilma laadimiseta. Kui laadimine oli teel, jääb selle vastus kõrvale ja `_end()` laadib uuesti, nii et vana vastus linki tagasi ei too;
- viga on teade `_errOf(r, 'desk.saveFailed')` (veebis `showToast`). 400 annab serveri lause ja laadimist ei ole. Kadunud vastuse (võrguta, 5xx, ajapiir) järel laadib rakendus nagu 5b-s ja kordus on ohutu, sest keha on `true`;
- märget maha võtta ei saa, nagu veebis.

**Väljavõte (5c)** `statement(block)` on veebi `downloadInvoiceCsv` (`haldus.html:3319–3339`) koopia:
- iga lahter on jutumärkides (jutumärk kahekordne), eraldaja `;`, read `\r\n`, ees BOM, kodeering UTF-8;
- päis on igas keeles eesti keeles: „Kuu;Klient;Kuupäev;Teenus;Summa EUR;Staatus“;
- iga visiit on oma rida, ka lillede read: kuu (`YYYY-MM`), kodu nimi ja kuupäev `dateOf(line.at)` töölaua vööndis kujul `YYYY-MM-DD`;
- teenus on `line.name` (kataloogi teenus tuleb serverist eesti keeles, `haldus.js:4673`), nimeta real `desk.svcSignCleaning` töölaua keeles;
- summa on `line.cents` kujul „45,00“, „Hinnas sees“ real `desk.includedPrice` töölaua keeles, kokkuleppel hinnaga real tühi;
- staatus on `desk.invoiceSentDone` töölaua keeles, kui kodu on selles kuus märgitud, muidu tühi.

Koopiatest kirjutab CSV teksti lehe enda meetodiga (`Blob`, `URL.createObjectURL` ja `document.createElement('a')` on asendatud), nii et iga lahknemine on punane.

**Jagamine (5c).** `XFile.fromData` üksi ei sobi. Telefonis jätab `cross_file` nime kõrvale ja `share_plus` kirjutab baidid juhusliku nimega kausta `getTemporaryDirectory()/<uuid>/` ega kustuta neid. See läheks vastu otsusele 3 („Andmed on ainult mälus“). Seepärast:
- rakendus kirjutab faili ise oma kausta `Directory.systemTemp.createTemp('sukoda')`, nimeks `sukoda-YYYY-MM.csv`, ja annab selle edasi kujul `XFile(path, mimeType: 'text/csv')` koos `sharePositionOrigin`-iga (riba nupu kast, sest iOS-i ehitus jookseb ka iPadil);
- kausta nimi algab `sukoda-csv-` (Androidis `code_cache`, iOS-is `tmp`). Kui jagamisleht sulgub (jagatud, loobutud või viga), kustutab rakendus oma kausta `finally`-s. Androidis saabub vastus alles siis, kui inimene rakendusse naaseb. Kui rakendus suletakse jagamise ajal, jääb kaust alles ja kustub järgmisel käivitusel (`sweepStatements` `main`-is, enne kui ükski jagamine saab alata). Androidis jääb `share_plus`-i koopia rakenduse vahemällu järgmise jagamiseni;
- kui faili kirjutamine või jagamine viskab vea, tuleb teade `desk.actionFailed`. Loobumine ja teadmata tulemus ei ütle midagi;
- testi koht on tipptaseme muutuja `shareFiles` (`Future<ShareResult> Function(ShareParams)`, nagu 4b `shareSheet`). Test näeb päris `ShareParams`-i ja faili ennast.

Failis on klientide nimed, kuupäevad, teenused ja summad, aga aadresse ega uksekoode ei ole.

**Pakett (5c)** on `PlanScreen` (`haldus.html:792–823`):
- „‹ Konto“, pealkiri „Pakett“;
- hall rida `planLine`: paketi nimi keeles (`inLang`) ja `planHomes`. Tellimuse korral tuleb juurde „· Uueneb {date}“ või „· Lõpeb {date}“, ebaõnnestunud makse korral ka „· makse ei õnnestunud…“, kingitud kuu korral „· tasuta kuni {date}“;
- arved, kui neid on: „Arved“ ja iga makstud arve kohta rida nagu veebi `.p-line.h-pad` (14 px 44-pikslise lingi ümber): „14. dets · SUK-0001“, summa „9,00 €“ ja link „PDF“, mis avab Stripe'i PDF-i brauseris. Lingi puutekoht on vähemalt 44 px lai. Rakendus lingib ainult `pdf`-i. Makstud arvel on see olemas; kui seda pole, linki ei ole. Veebi varulink `url` on Stripe'i arveleht (küsimus Markole 1).

Plaanikaarte, hindu, `planNote`-i ega nuppe ei ole. Ekraan ei loe `billing.plans`-i ega `purchase`-it üldse, nii et ostu pole ka siis, kui server need saadaks. Apple'i reegli 3.1.3(f) järgi pole rakenduses ostu ega ostule kutsumist.

**Kutsu kolleeg (5c)** on `ColleagueScreen` (`haldus.html:827–848`, kujundus `docs/disain/ekraanid/KutsuKolleeg.html`):
- „‹ Konto“, pealkiri ja `colleagueLead`. Kolleegi nimi hoiab oma pikimat sõna nagu Konto rida, külg annab ruumi kuni 30 %-ni;
- must kaart: `colleagueSub` ja `colleagueGift`. See ei ole nupp ega reageeri puutele, nii et ekraanil on üks `PGo`, „Jaga linki“;
- link ilma `https://`-ta ja „Kopeeri“ (4b `LinkSheet`; `copyLink` ja `LinkSheet` saavad teate võtme, siin `desk.colleagueCopied`);
- „Jaga linki“ (`.p-go`): jagamisleht, mille puudumisel link kopeeritakse;
- kutsutud kolleegid: nimi ja „Ootab esimest klienti“ või „Liitus · kuu teenitud“.

Link on `https://sukoda.ee/haldus?alusta&kolleeg=<kood>` (`haldus.js:4725`) ja avab kolleegi telefonis veebi liitumise. Lõik 8 otsustab universaalsete linkide juures, kas `/haldus?alusta` avab rakenduse (siis võtab 5e liitumine `kolleeg` koodi vastu) või jääb välja nagu `/haldus?billing=*`. Ekraan päringut ei tee.

**Välja jääb (5c):**
- veebi `noticeFreeMonth` teade pärast laadimist („{name} lisas esimese kliendi…“, „Sul on Pro tasuta kuni…“). Rakenduses on sama kuupäev Paketi real (küsimus Markole 4);
- ostu read ja tekstid: `choosePlan`, `resumePlan`, „Vaata pakette“, `planNote`, `perMonth`.

**Veebist erineb (5c):**
- märge saadab `invoiced: true`, nii et kordus märget maha ei võta. Vajutuse ajal on lingil „Märgin…“ ja ülejäänu puhkab. Veebis pole lukku ega sõna;
- väljavõte läheb jagamislehele, mitte allalaadimisse, ja rakenduse fail kustub pärast jagamist. Nupu tekst jääb veebi omaks („Laadi väljavõte alla“): iOS-i jagamislehel on „Salvesta failidesse“, Androidis Drive või failirakendus;
- kuu ekraan hoiab kuu võtit, mitte järjekorranumbrit, ja tänane päev tuleb kellast, mitte laadimisest;
- kuu pealkiri ja kaardi summa kahanevad, et mahtuda; veebis voolavad need üle (küsimus Markole 6);
- kodu rea külg pole alati täpselt pool: see kasvab või annab ruumi, et nimi ja külg ei murduks keset sõna. Veebis voolab pikk sõna poole rea kastist välja. Kolleegi nimi hoiab samamoodi oma sõna, veebis murdub;
- `Teenitud` saab nulli ka siis, kui vastus pole JSON (Hosting'u vealeht), nagu veebi `res.json()` viskab oma `catch`-i;
- arve link on ainult `pdf`;
- `loadMoney` käib ainult siis, kui päise nupp avab Konto. Veeb loeb ka Kuu kokkuvõttest naastes ja pärast iga laadimist Kontos (`haldus.html:2043`).

**Veebi ja serveri vead, mida rakendus näitab, mitte ei paranda (5c)** (küsimus Markole 7):
- „Kustutatud kodu“ on eesti keeles ka inglise, vene ja hispaania töölaual ning väljavõttes;
- kui koduhoidja ainus oma kodu on kustutatud, kaob Konto rida „{Kuu} kokkuvõte“ (`hasOwnClients` loeb ainult elusaid kodusid), kuigi kuus on selle kodu tehtud töö ja summa;
- `invoices/mark` ei kontrolli, kas `orderId` kuulub talle (`functions.mdc` „Auth first“). Märge läheb ainult tema enda dokumenti ega puuduta teiste andmeid;
- väljavõtte päis on eesti keeles, read töölaua keeles. Lahter, mis algab märgiga `=`, `+`, `-` või `@` (kliendi nimi), võib tabelarvutuses käivituda valemina.

**Tekstid (5c):** veebist tulevad sõna-sõnalt `monthRow`, `monthTotal`, `monthEmpty`, `markInvoicedLong`, `downloadStatement`, `invoiceSentDone`, `earned`, `planLabel`, `pastDue`, `freeUntil`, `renews`, `endsOn`, `invoices`, `colleagueTitle`, `colleagueSub`, `colleagueLead`, `colleagueGift`, `colleagueCopied`, `colleagueWaiting` ja `colleagueRewarded`. „PDF“ ja CSV päis on veebis sõnad, mitte võtmed. Uusi `app.*` tekste ei ole.

**Loogika (5c)** on failis `desk/money.dart` laiendusena `Money` klassile `DeskView`, veebi nimedega: `hasOwnClients`, `currentMonthKey`, `currentMonthCents`, `monthGenitive`, `monthRowLabel`, `monthChoices`, `monthPos`, `monthBlock`, `countWord`, `monthCountLine`, `homeCountLine`, `homeSum`, `isInvoiced`, `homeSent`, `homeToMark`, `statement`, `earnedLabel`, `planHomes`, `planRowText`, `planLine`, `invoiceRow`, `invoiceAmount`, `invoicePdf`, `colleagueUrl`, `colleagues` ja `colleagueSide`.

**Testid (5c):**
- veebiga võrdlus: uue faili `functions/test/fixtures/desk-money.json` vastused kirjutavad veebi enda meetodid ja märgistus. Seda loevad `toolaud-kopia.test.js` uus test ja `mobile/test/money_test.dart`. Juhtumid:
  - töölauad eesti, inglise, vene ja hispaania keeles; kuu keskel ja aastavahetuse hetkel: 22.30 UTC 31.12 on Tallinnas juba jaanuar, Madridis veel detsember;
  - ilma oma koduta, lilledega, ainult lilledega kodu, hinnas sees, kokkuleppel hinnaga, nimeta tavaline visiit (väljavõttes `svcSignCleaning` töölaua keeles), märgitud ja märkimata kodu, kustutatud kodu oma `orderId`-ga (link on) ja vana visiit ilma `orderId`-ta (linki pole); vene arvud 0–112;
  - Konto read, kuu vaade iga kuu kohta ja väljavõtte tekst;
  - pakett tasuta, täis, Pro tellimusega, lõppev ja makstud tellimus, ebaõnnestunud makse uueneval tellimusel, lõppev tellimus ebaõnnestunud maksega, kingitud kuu ilma tellimuseta ja tellimuse kõrval; arve rida, ka ilma kuupäeva ja PDF-ita;
- Node: `toggleInvoicedHome(…, true)` kaks korda jätab märke; `billing-handlers.test.js`-is teekond `invoices/mark` annab `invoiced: true` edasi (kaks korda jääb märge) ja veebi vajutus ilma selleta lülitab;
- olek (`money_state_test.dart`):
  - märge saadab `invoiced: true` ja 200 paneb `invoicedMonths` töölauale ilma laadimiseta; kordus jätab märke;
  - kadunud vastus laadib, 400 ei lae ja ütleb serveri lause, 401 vaikib;
  - teise kodu märge märkimise ajal ei saada midagi; tühi kuu või `orderId` ei saada midagi;
  - märkimise ajal teel olnud laadimise vastus jääb kõrvale ja laadimine tehakse uuesti;
  - `loadMoney`: mõlemad korraga (arved lähevad, kui teenitud ootab veel vastust) ja ilma lukuta; vastuseta või JSON-ita vastusega teenitud on 0, serveri JSON-veaga vastus jätab summa ja arved alles; vanem vastus ei kirjuta uuemat üle;
- ekraanid (`money_screen_test.dart`):
  - Konto read koos tingimustega;
  - kuu nupud ja nende puhkamine; märkimine („Märgin…“, kuu nupud, teise kodu link ja riba puhkavad, siis „Arve saadetud“);
  - kuu piiril jääb avatud kuu paigale ja uus tühi kuu tuleb järele; kui laadimises avatud kuud enam pole, avaneb viimane;
  - jagamine `shareFiles` asendusega: nimi `sukoda-2026-12.csv`, `text/csv`, `sharePositionOrigin` olemas, baidid BOM-iga ja võrdsed koopia tekstiga, fail ja kaust on pärast kadunud ka vea korral (`actionFailed`); `sweepStatements` kustutab ainult `sukoda-csv-` kaustad;
  - pakett, mille andmetes on `plans: [pro]` ja `purchase: true`: hinda ega ostunuppu pole, PDF ainult seal, kus see on, ja vähemalt 44 px lai; arveteta pakett seisab lehe serval, mitte keskel;
  - kolleeg: „Kopeeri“ ja jagamislehe puudumisel kopeerimine ütlevad mõlemad `colleagueCopied`, üks `PGo`, must kaart pole nupp;
  - „Septiembre de 2026“ ja „Сентябрь 2026 г.“ ning „12345,50 €“ 320 ja 390 px juures nuppude vahel ja tervena (`didExceedMaxLines`);
- ülevoolu maatriks (`screens_test.dart`): Konto kõigi ridadega, kuu kokkuvõte märkimise lingiga ja ilma koduta, pakett ning kolleeg, 320 ja 390 px juures neljas keeles; november ja detsember on eri summaga, nii et Konto rida näitab selle kuu oma;
- `row_words_test.dart` rakenduse fontidega: Konto nimed tervete sõnadena ka „Paketi“ pika külje kõrval; kuu kokkuvõtte kodu nimi ja külg tervete sõnadena, kui need kõrvuti mahuvad, ning kolleegi nimi, kui külg jääb vähemalt 30 % peale; 320, 360 ja 390 px, neljas keeles, tavaline, paks ja 130 % tekst.

**Kontroll (`/verify`, 5c)** emulaatoris oma kodu, millel on tehtud visiidid eelmises ja selles kuus, üks „Hinnas sees“ ja üks kokkuleppel hinnaga:
- kuu summa ja read võrreldakse Firestore'i `bookings`-iga;
- märkimine: `providers/{id}.invoicedMonths` enne ja pärast. Rakenduse kordus märget maha ei võta ja võrguta märkimine Firestore'i ei muuda;
- väljavõte: jagamislehel on nimi `sukoda-YYYY-MM.csv`, fail avatakse ja täpitähed ning kirillitsa on terved. Pärast jagamist pole rakenduse kaustas meie CSV-d (Androidis `adb shell run-as ee.sukoda.app ls -R cache code_cache`). Rakendus suletakse jagamislehe ajal (`am force-stop`): kaust on alles ja kaob järgmisel käivitusel;
- iOS-i jagamislehe „Kopeeri“ võib panna lõikelauale viite failile, mitte selle sisu, ja pärast kausta kustumist ei pruugi kleepimine õnnestuda. Kontrollitakse iOS-i simulaatoris enne poeversiooni (lõik 8); kui ei õnnestu, on see teadaolev piir;
- Pakett päisega `X-Sukoda-App`: `GET /me` vastuses on `plans: []` ja ekraanil ostu pole. Emulaatoris Stripe'i pole, nii et „Arved“ on kontrollitud testidega;
- „Teenitud“ ilmub ainult siis, kui emulaatoris on broneeringul `payment.providerCents`; ilma selleta on väravate real põhjus;
- kolleegi link kopeeritakse ja jagamisleht avaneb;
- ekraanipildid et, en, ru ja es keeles.

**Failid (5c):**
- `mobile/lib/desk/money.dart` ja `mobile/lib/desk/money_screen.dart` (uued);
- `mobile/lib/desk/account_screen.dart`: `AccountPart` saab `month`, `plan` ja `colleague`; `_AccountPage` muutub avalikuks `AccountPage`-iks (pealkirja asemel võib olla `head`), et uutel ekraanidel oleks sama tagasi-lukk, riba ja teade. Selle veerg venib täislaiuseks, sest täislaiuses reata leht (arveteta pakett) tõmbus muidu keskele;
- `mobile/lib/desk/desk_state.dart`: `earnedCents`, `invoices`, `loadMoney`, `markInvoiced`; `_availFailed` saab nimeks `_saveFailed`;
- `mobile/lib/shells.dart`: Konto read ja `loadMoney`;
- `mobile/lib/dates.dart`: `monthLong`, kuu nimi üksi en, ru ja es keeles;
- `mobile/lib/widgets.dart`: kalendri `_Stepper` tuleb ühiseks `PStepper`-iks puhkeasendiga; `PSideLine` (`.p-line.h-pad` halli küljega, nimi hoiab oma sõna); `PLink` saab paremale joonduse; `longestWord` lõpetab sõna ka sidekriipsu järel ja `drawnWord` mõõdab nagu Text joonistab;
- `mobile/lib/main.dart`: `sweepStatements` käivitusel;
- `mobile/lib/desk/calendar_screen.dart`;
- `mobile/lib/desk/homes_screen.dart`: `copyLink` ja `LinkSheet` saavad teate võtme, vaikimisi `desk.copied`;
- `mobile/assets/texts.json`;
- `functions/test/haldus-core.test.js`: `invoiced: true` juhtum;
- `functions/test/toolaud-kopia.test.js` koos `functions/test/fixtures/desk-money.json`-iga; `functions/test/billing-handlers.test.js`: `invoices/mark` teekond;
- Darti testid ja see plaan.

Veeb ja server ei muutu.

**Küsimused Markole (5c):**
1. Arve link: ainult PDF (soovitus, nii on ehitatud) või nagu veebis ka Stripe'i arveleht, kui PDF-i pole?
2. Rida „Teenitud“: ehitatud, kuigi ükski serveri tee ei kirjuta praegu `payment.providerCents`-i ja rida ei ilmu. Soovitus: jääb. Enne, kui rakenduses makstud visiidid lähevad käima, tuleb parandada `/earned`-i järjestamata `.limit(100)`.
3. Kolleegi tekstid lubavad „ühe kuu Pro paketti tasuta“ ja link viib veebi liitumisse, kus Pro on müügil. Soovitus: jääb nagu veebis ja ülevaatuse märkmetes selgitame, et Pro müüakse ainult veebis ja tasuta kuu on kutse eest. Kui Apple küsib, võtame rakendusest ära kingituse rea (`colleagueGift`), sõna „Pro“ ja ka „Kuu tasuta mõlemale“ (`colleagueSub`) Konto real ja mustal kaardil.
4. Tasuta kuu teade (`noticeFreeMonth`) rakenduses: soovitus mitte praegu, kuupäev on Paketi real.
5. Ebaõnnestunud makse korral ütleb rakendus „Makse ei õnnestunud, proovime uuesti“ ega paku parandamise teed, sest reegli 3.1.3(f) järgi ei tohi see suunata veebi. Soovitus: nii jääb; `/ops-review` kontrollib, et Stripe'i kirjad ebaõnnestunud makse kohta on sees.
6. Pikk kuu pealkiri ja summa kahanevad rakenduses, veebis voolavad üle. Soovitus: parandame veebi samamoodi järgmises `/design-review` ringis.
7. Serveri ja veebi parandused oma väikese lõiguna pärast 5. lõiku ja enne poeversiooni: `invoices/mark` tehingus ja `orderId` omaniku kontrolliga, „Kustutatud kodu“ tõlge, väljavõtte päis töölaua keeles ja valemimärgiga lahtrite kaitse ning kustutatud kodude arvestamine Konto kuurea jaoks. Soovitus: jah, deploy `functions:haldusApi` ja hosting sinu loal.

### Osa 5d: konto kustutamine

Selle pärast ei pea koduhoidja enam brauserit avama, et oma konto kustutada. Apple (5.1.1(v)) ja Google Play nõuavad, et konto saaks kustutada rakenduses endas.

**Andmed.** Server ei muutu. Rakendus kutsub samu teekondi nagu veebi `askDeleteCode` ja `deleteAccount` (haldus.html 2199–2224):
- `POST /api/haldus/account/delete-code` ilma kehata annab `{sent: true, email}` ja saadab koodi e-postile. Kui eelmine kood on alla minuti vana, on vastus sama, aga uut koodi ega kirja ei tule (functions/haldus.js:4324). Ülevaatuskonto saab püsikoodi ilma kirjata. Vead: 401 `'Unauthorized'` (sessiooni pole), 429 `{error: 'Too many requests…'}` sõnena (rakendus näitab `errMany`), 500 keeleobjektiga (koodi ei saanud teha või kiri ei läinud) või `'Server error'` sõnena;
- `POST /api/haldus/account/delete` kehaga `{code}` annab `{deleted: true}`. Server tühistab Stripe'i tellimuse, eemaldab koduhoidja kodudelt, tühistab tulevased visiidid ja suunab soovid ümber. Siis lõpetab see kõik koduhoidja sessioonid, kustutab `providers/{id}` ja saadab igale makstud kodu perele ühe kirja (`deleteDeskAccount`, functions/haldus.js:4027). Kirjad lähevad päringu sees ükshaaval, nii et suure kodude arvuga koduhoidjal võib vastus kesta üle rakenduse 45-sekundilise piiri. Vale, aegunud või liiga mitu korda proovitud kood annab **401 `{error: {et, en, ru, es}}`** („Kood ei kehti…“). Sessioonita on vastus 401 `'Unauthorized'`. Pooleli jäänud kustutamine annab 500 keeleobjektiga („Kustutamine jäi pooleli…“) ja kood on siis juba ära kasutatud. Kordus ei tee midagi kaks korda: kood kustub tehingus ja juba muudetud kodud jäävad vahele.

**401 rakenduses.** `Api` lõpetab sessiooni iga 401 peale enne, kui kutsuja vastuse saab (`api.dart:76` → `_signedOut` → `main.dart` sulgeb kõik ekraanid). Ilma muudatuseta viskaks üks valesti trükitud number koduhoidja rakendusest välja. Veebi `deleteAccount` kutsub `fetch`-i otse ja jääb sisse. Kaks muudatust:
- **`Api.postCode(path, body)`.** See on uus meetod, sest `post`-i valikulise keha kõrvale ei saa Dartis nimega parameetrit panna. Kui 401 `error` on keeleobjekt, jätab see sessiooni alles, sest see on koodi vastus. 401 `'Unauthorized'` ja JSON-ita keha lõpetavad sessiooni nagu mujal. Seda kasutab ainult `account/delete`. Üldreeglina oleks see vale, sest mõni teine teekond vastab sessioonita keeleobjektiga („Sisene uuesti.“, functions/haldus.js:5145–5169);
- **`AppState` otsustab iga 401 järel ühes kohas.** Kui `desk.deleteUnsure` on tõene, on konto kustutatud ja otsus läheb `accountDeleted()`-i. Muidu läheb see `_signedOut()`-i nagu praegu. Nii viib iga 401 pärast kadunud vastust samasse lõppu, ükskõik kust see tuli: uus vajutus, laadimine, tagasitulek taustalt või sessiooni kontroll. Kustutamise ajal (lukk `delete`) taustalt tulles jääb päeva sessiooni kontroll selleks korraks vahele ja tehakse järgmisel tagasitulekul. Server lõpetab sessioonid enne vastust ja nende 401 peab kõlama kustutamisena, mitte tavalise väljalogimisena.

**Konto rida.** „Kustuta konto“ (`desk.deleteTitle`) on teise rühma viimane rida pärast „Minu andmed“ (haldus.html:700), noolega ja ilma küljeta. `AccountPart.delete` avab `DeleteScreen`-i.

**Ekraan** (`mobile/lib/desk/delete_screen.dart`, haldus.html 864–883), `AccountPage` pealkirjaga `deleteTitle`:
- hall `deleteDeskBody`, nagu `colleagueLead`;
- enne koodi must „Saada kinnituskood“ (`deleteSendCode`, saatmise ajal „Saadan…“) 24 px all;
- kui kood on teel:
  - `deleteCodeSent` e-postiga (20 px all). Ekraanilugeja loeb selle ette, sest vajutatud nupp kaob;
  - silt „Kood“ (`Eyebrow`, 20 px all);
  - väli (`PField`): numbriklaviatuur, `AutofillHints.oneTimeCode`, ainult numbrid ja kuni kuus, tähevahe 0,3 em nagu `tracking-[0.3em]`. Numbriklaviatuuril pole sulgemise klahvi, nii et väli hoiab enda all ruumi nupu jaoks (`scrollPadding`) ja „Kustuta lõplikult“ jääb väikesel telefonil klaviatuuri kohale;
  - must „Kustuta lõplikult“ (`deleteGo`, kustutamise ajal „Kustutan…“), mis töötab kuue numbriga;
  - selle all link „Saada uus kood“ (`resendCode`, saatmise ajal „Saadan…“). Link puhkab saatmise ajal ja minut pärast eelmist koodi nagu veebi `del.wait`. Taimer peatub, kui ekraan suletakse;
- **väli ei saada kuuenda numbriga midagi**, ka mitte siis, kui telefon täidab koodi kirjast. Sisenemisel saadab kuues number koodi kohe, aga pöördumatu kustutamine vajab vajutust „Kustuta lõplikult“;
- vea rida (`ErrLine`, 12 px all) on kõige all.

Olek (samm, e-post, kood, ooteaeg ja viga) on ekraani enda oma nagu veebi `del`. Ekraanilt lahkumine ja tagasi tulek algab „Saada kinnituskood“ juurest. Kood jääb serverisse kehtima, nii et uus vajutus minuti jooksul ei saada uut kirja ja vana kood kehtib edasi. Kutsed teeb `DeskState` (`askDeleteCode`, `deleteAccount`) lukkudega `delete code` ja `delete`, nii et päringu ajal ei saa tagasi minna (`AccountPage`, ka Androidi tagasinupp ja iOS-i libistus) ega teist päringut saata.

**Vead ja kadunud vastus:**
- `delete-code` ebaõnnestumine: serveri lause, 429 korral `errMany`, võrguta `netFail`, muidu `deleteFail` (veebi `failText`). Uus vajutus saadab uuesti ja minuti jooksul uut kirja ei tule;
- vale kood: serveri lause, koduhoidja jääb rakendusse ja väli jääb, nagu ta trükkis;
- 500 serveri lausega: lause, kood on ära kasutatud ja koduhoidja küsib uue (lause ütleb seda);
- **kadunud vastus** (võrguta, 45 s piir või 5xx ilma serveri lauseta): ekraanile tuleb `netFail` või `deleteFail`. `deleteAccount` paneb püsti `deleteUnsure = true` ja laadib kohe, veel luku all. See laadimine on ühtlasi kontroll ja tagasi saab minna alles siis, kui see on vastanud:
  - kui kustutamine jõudis läbi, on sessioonid lõpetatud, laadimine saab 401 ja `AppState` viib allpool kirjeldatud lõppu;
  - kui laadimine õnnestub, jääb ekraanile vea rida ja sama nupp saadab uuesti. `deleteUnsure` jääb siiski püsti, kuni ekraan on lahti. Server kasutab koodi kohe ära, aga lõpetab sessioonid alles pärast Stripe'i, kodusid ja visiite, nii et kohe tulev laadimine võib konto veel leida. Iga järgmine 401 sellel ekraanil on siis kustutamine. Ekraanilt lahkumine lõpetab lipu.

  Järjekord loeb: kui lipp tõuseks pärast laadimist või ekraanilt saaks enne vastust lahkuda, lõpetaks laadimise 401 sessiooni ilma lauseta. Suure kodude arvuga koduhoidjal on see tavaline tee. Ka taustale minek kustutamise ajal viib siia, sest iOS katkestab päringu, aga server lõpetab ikkagi;
- **`200` järel laadimist pole** (`_reloadAfter = false`), ka siis, kui päringu ajal tuldi taustalt tagasi. Sessiooni enam pole ja laadimise 401 jõuaks enne;
- keeleobjektiga 401 tuleb ka siis, kui eelmine päring kasutas koodi juba ära ja kustutab alles. Ekraan näitab siis serveri lauset. See on harv ja jääb nii.

**Pärast kustutamist** käib kõik läbi ühe koha, `AppState.accountDeleted()`, nii `200` kui ka kadunud vastuse järgse 401 korral:
1. `email = ''` ja `pendingKey` kustutatakse. See peab juhtuma enne, kui ekraan vahetub, sest `SignInScreen` võtab e-posti ainult loomisel.
2. Sisenemise ekraani reaks pannakse võti `desk.deleteDone`, mitte valmis tekst, nii et keele vahetus tõlgib selle.
3. Siis `_signedOut()`: token kaob rakendusest ja hoidlast kohe nagu veebis (haldus.html:2221). `/api/haldus/logout`-i ei saadeta, sest sessiooni enam pole.

Sisenemise ekraanil on rea järgi võti (`ValueKey(signNote)`). Kui teine päring logis välja enne kustutamise `200`-t, ehitatakse ekraan rea tulekul uuesti ja e-posti väli on tühi.

Sisenemise ekraanil on e-posti välja kohal hall rida „Konto on kustutatud.“ seni, kuni inimene saadab koodi. Kustutamise ekraanil pole „tehtud“ sammu ega taimerit, nii et tagasi-lukku pärast kustutamist pole vaja ja ükski hiline päring ei saa lõppu segi ajada (küsimus 1).

**Stopp-tingimused (`sukoda.mdc` §4).** Kustutamine ja kirjad on serveri omad ega muutu. Rakendus avab veebi kustutamisele teise ukse, nagu lõik 5 ütleb. Sessioon jääb vale koodi järel alles nagu veebis (haldus.html:2216 kutsub `fetch`-i, mitte `okJson`-i). Kadunud vastuse järgne 401 loetakse kustutatud kontoks (küsimus 2).

**Lõigule 9 (`scripts/seed-review.js`).** Ülevaataja kustutamine on päris (functions/haldus.js:4327): ülevaatuskonto kaob ja selle makstud kodude pered saavad kirja. Seetõttu:
- seemne pered on Marko aadressid (küsimus 3);
- skript loob konto uuesti enne iga esitamist;
- ülevaatuse märkustes on kirjas, et kustutamise kood on sama mis sisenemise kood;
- igal poel on oma ülevaatuse aadress (`APP_REVIEW_EMAILS` võtab mitu). Pärast kustutamist ei saa sama aadress enne uut seemet sisse, nii et ühe poe kustutamine lõhuks teise poe ülevaatuse.

Viis valet katset lukustavad koodi kümneks minutiks.

**Välja jääb:**
- pere konto kustutamine (lõik 7, sama teekond);
- server ei muutu. Kaks serveri viga on ka veebis ja jäävad oma lõiguks:
  - suure kodude arvuga koduhoidja kustutamine võib ületada funktsiooni ja Hostingu 60-sekundilise piiri, nii et osa peresid jääb kirjata;
  - makstud paketi tühistamine enne kustutamist võib saata lahkujale paketi lõpu kirja;
  - kui kustutamise koodi kiri ebaõnnestub, jääb kood serverisse. Uus vajutus minuti jooksul vastab „saatsime“, aga kirja ei lähe;
  - kui kustutamine jääb pooleli ja koduhoidja proovib uuesti, ei saa kirja nende kodude pered, mis esimesel korral juba muudeti.

**Veebist erineb:**
- väli võtab ainult numbreid ja kleebitud „123 456“ jääb kuueks numbriks. Veebi väli võtab kuus suvalist märki;
- pärast kustutamist tuleb kohe sisenemise ekraan reaga „Konto on kustutatud.“ Veebis on see rida 2,5 sekundit Konto lehel ja siis avaleht `/`;
- kadunud vastuse järel ütleb rakendus „Konto on kustutatud.“, kui server ütleb, et sessiooni pole. Veeb näitab vastuse teksti;
- ekraanilt lahkumine alustab sammu otsast. Veebi `del` jääb lehe ajaks alles.

**Tekstid.** Kümme `desk.*` võtit kopeeritakse veebist sõna-sõnalt (et, en, ru, es): `deleteTitle`, `deleteDeskBody`, `deleteSendCode`, `deleteCodeSent`, `deleteCodeLabel`, `deleteGo`, `deleting`, `resendCode`, `deleteDone` ja `deleteFail`. `desk.sending`, `desk.netFail` ja `desk.errMany` on olemas. Uusi `app.*` tekste pole, nii et `/keelekontroll` jääb vahele ja `keeled.test.js` hoiab tekstid veebiga samad.

**Testid:**
- `app_state_test.dart`:
  - `postCode` ja keeleobjektiga 401 jätab sessiooni;
  - `postCode` ja `'Unauthorized'` lõpetab sessiooni;
  - `post` ja keeleobjektiga 401 lõpetab sessiooni;
  - 401 ajal, kui `deleteUnsure` on tõene: sisenemise ekraan reaga ja tühja e-postiga, hoidla on tühi ja `logout`-i ei saadetud;
  - hea laadimine jätab `deleteUnsure`-i alles;
  - koodi saatmine sisenemisel võtab rea ära ja keele vahetus tõlgib selle;
- `delete_test.dart` (uus) võltsserveriga:
  - Konto rida avab ekraani;
  - e-post on lauses;
  - nupp töötab alles kuue numbriga. Kuue numbri sisestus ja kleebitud „123 456“ ei saada midagi;
  - „Saada uus kood“ puhkab 60 sekundit, ja kui ekraan suletakse, peatub taimer;
  - vale kood: lause, väli ja sessioon jäävad alles;
  - `200`: sisenemise ekraan reaga, `/me`-d ega `logout`-i ei saadeta, ka siis, kui päringu ajal tuldi taustalt tagasi;
  - kadunud vastus, siis laadimine 401: sisenemise ekraan reaga;
  - kadunud vastus, siis laadimine 200: `netFail`, ekraan jääb ja järgmine vajutus kustutab;
  - kadunud vastus, laadimine 200 ja server lõpetab sessioonid alles pärast seda: järgmise vajutuse 401 annab rea;
  - ekraanilt lahkumine lõpetab kahtluse ja hilisem 401 on tavaline väljalogimine;
  - kadunud vastuse järel ootab tagasi kontroll-laadimise ära ja selle 401 annab rea;
  - teine päring logib välja enne `200`-t: rida ja tühi väli;
  - aeglane hoidla: väli on tühi, kui hoidla alles tühjeneb;
  - taustalt tagasi kustutamise ajal: sessiooni ei kontrollita ja lõpus on rida, nii `200` kui ka kadunud vastusega;
  - klaviatuur lahti 360 × 740 juures (et ja ru): „Kustuta lõplikult“ on klaviatuuri kohal;
  - „Saatsime koodi…“ rida loetakse ette;
  - `'Unauthorized'` ilma kadunud vastuseta: sisenemise ekraan ilma reata;
  - 429 annab `errMany`, 500 lausega annab lause, 500 ilma lauseta annab `deleteFail`;
  - „Saadan…“ ja „Kustutan…“; tagasi ei saa päringu ajal ja topeltvajutus saadab ühe päringu;
- `billing-handlers.test.js`, leping, millele rakendus toetub:
  - vale kood annab 401 `error.et`, `attempts` kasvab ja sama token töötab edasi;
  - sessioonita annab 401 `'Unauthorized'`;
  - pärast kustutamist annab sama token `account/delete`-il 401 `'Unauthorized'`, kordus ei saada perele teist kirja ja makstud kodu pere saab täpselt ühe kirja;
- ülevoolu maatriks (`screens_test.dart`): ekraani kaks sammu ja sisenemise ekraan reaga 320 ja 390 px juures neljas keeles, `deleteCodeSent` 40-märgilise e-postiga. `row_words_test.dart` ei muutu: selle Konto silmus mõõdab ka uut rida „Удалить аккаунт“ ja „Eliminar la cuenta“.

**Kontroll (`/verify`, 5d)** ainult emulaatoris, mitte kunagi sukoda.ee demokontoga. Kasutame eraldi koduhoidjat `emu-del` (`$S/emu/seed5d.js`: üks makstud kodu, kaks tulevast ja üks möödunud visiit, üks avatud soov, paketti pole), nii et teiste osade koduhoidja jääb puutumata:
- Firestore enne: koduhoidja, `providerSessions`, kodu `providerId` ja `schedule.active`, visiitide ja soovi olek;
- kood. Emulaatoris kiri ei lähe (`sendEmail` viskab), nii et `seed5d.js` kirjutab enne vajutust `loginCodes/sha256('delete:'+email)` teadaoleva koodi räsiga ning `createdAt` ja `expiresAt` tund ette. Server vastab siis `200 {sent, email}` ilma uue koodi ja kirjata;
- vale kood: serveri lause, rakendus jääb sisse ja `attempts` on 1;
- õige kood: sisenemise ekraan reaga. Firestore pärast:
  - koduhoidjat ja tema sessioone pole;
  - kodu `providerId` on tühi ja graafik peatatud;
  - tulevased visiidid on tühistatud ja möödunud visiit on alles;
  - avatud soov on tühistatud;
  - logis on `account deleted desk` ja üks kodu;
- kadunud vastus päriselt: `seed5d.js` uuesti ja proksi režiim, mis edastab `account/delete`-i, aga katkestab vastuse. Oodatud tulemus: laadimine saab 401 ja tuleb sisenemise ekraan reaga;
- ekraanipildid et, en, ru ja es: kaks sammu, vea rida ja sisenemise ekraan reaga.

**Failid (5d):**
- `mobile/lib/api.dart`: `postCode`;
- `mobile/lib/app_state.dart`: `accountDeleted()`, sisenemise rida ja 401 otsus;
- `mobile/lib/sign_in.dart`: hall rida;
- `mobile/lib/main.dart`: sisenemise ekraani võti;
- `mobile/lib/desk/desk_state.dart`: `askDeleteCode`, `deleteAccount`, `deleteUnsure`;
- `mobile/lib/desk/delete_screen.dart` (uus);
- `mobile/lib/desk/account_screen.dart`: `AccountPart.delete`;
- `mobile/lib/shells.dart`: Konto rida;
- `mobile/lib/widgets.dart`: `PField` saab `inputFormatters`, `spacing` ja `scrollPadding`;
- `mobile/assets/texts.json`;
- testid: `mobile/test/app_state_test.dart`, `mobile/test/delete_test.dart` (uus), `mobile/test/screens_test.dart` ja `functions/test/billing-handlers.test.js`.

**Küsimused Markole (5d):**
1. Mis juhtub pärast kustutamist? Soovitus (ehitatud): kohe sisenemise ekraan ja sellel hall rida „Konto on kustutatud.“ kuni järgmise vajutuseni. Taimerit ja tagasi-lukku pole vaja. Teine võimalus on teha nagu veebis: rida 2,5 sekundit Konto lehel, siis sisenemise ekraan ilma reata.
2. Kas rakendus võib öelda „Konto on kustutatud.“, kui kustutamise vastus kadus ja server ütleb siis, et sessiooni pole? Soovitus (ehitatud): jah. See on vale ainult siis, kui sessioon lõppes muul põhjusel ajal, mil kustutamise ekraan on pärast kadunud vastust lahti (näiteks operaator peatas konto). Teine võimalus on näidata sisenemise ekraani ilma reata.
3. Kas ülevaatuskonto kodud kasutavad Marko enda aadresse? Lõik 9 ehitab selle, aga 5d teeb kustutamise rakenduses kättesaadavaks. Soovitus: jah, nii et ülevaataja kustutamise kiri läheb ainult Markole.

### Osa 5e: liitumine

Selle pärast ei pea uus koduhoidja enam brauserit avama, et SUKODAga liituda: ta avab töölaua rakenduses, saab koodi e-postile ja puhastuse koduhoidja paneb kohe ka hinnad paika.

**Sisenemine (5e).** Sisenemise e-posti sammul on välja all rida „Uus spetsialist? Ava tasuta töölaud“ (`shell.deskSignupLine`, `shell.deskSignupLink`, `app.html` `.card-line`: 14 px, link must ja allajoonitud). Rida on üks 44 px puutekoht ja ekraanilugejale üks link. Koodi sammul rida ei ole. Pere „Sul on kutsekood? Ava see siin“ jääb pere lõiku.

**Vorm (5e)** on sama sisenemise ekraan liitumise režiimis (`AppState.signup`), sest kood, keelevalik ja alumine riba on samad (`haldus.html:60–111`):
- pealkiri `desk.signupTitle`;
- `desk.nameLabel` ja nime väli (`desk.namePh`, `AutofillHints.name`, suur algustäht);
- `desk.emailLabel` ja sama e-posti väli, mis sisenemisel: aadress liigub režiimide vahel kaasa;
- „Mida sa teed“ (`desk.offerLabel`) ja viis ameti kiipi (`editableServices`, `PPill`) ainult siis, kui telefoni ajavöönd on Eestis (`zoneInEstonia`, `haldus.html:2067`). Vaikimisi on valitud Koristus ja viimast valitud kiipi maha võtta ei saa (`toggleSignupService`). Väljaspool Eestit plokki ei ole ja töölaud on koristaja oma;
- `desk.areaLabel` ja piirkonna väli (`desk.areaPh`, `AutofillHints.addressCity`), mitte kohustuslik;
- vea rida, siis „Mul on juba ligipääs. Logi sisse“ (`desk.haveAccess`), siis keelevalik. Režiimi vahetus kustutab vea rea, väljad jäävad alles;
- alumisel ribal `PGo`: Koristusega „Edasi: hinnad“ (`desk.nextPrices`), muidu „Ava töölaud“ (`desk.openDesk`), saatmise ajal „Avan…“ (`desk.opening`). Nupp on puhkeasendis, kuni nimi või e-post on tühi;
- klaviatuuri nupp on nimel ja e-postil „Edasi“, piirkonnal „Saada“, mis teeb sama mis `PGo`. Liitumise režiimis saadab `_primary` alati `signUp`-i, nii et e-posti väljalt ei lähe kunagi `login/code`-i. E-posti „Edasi“ viib otse piirkonda: avatud klaviatuuri kohal on alumine nupp ekraanil piirkonnast kõrgemal ja Flutteri tavaline järjekord viiks fookuse nupule (/verify emulaatoris).

Vormi väärtused (nimi, ametid, piirkond) hoiab sisenemise ekraan ise, e-posti välja jagab ta sisenemisega. Ekraan ehitatakse uuesti ainult siis, kui `signNote` muutub (`main.dart`). Seepärast ei kustuta liitumine rida „Konto on kustutatud.“: see on vormil peidus ja kaob alles õige koodi järel (`verify`). Nii jäävad väärtused alles ka siis, kui esimene saatmine pärast konto kustutamist ebaõnnestub.

Välja jääb kõik, mis on ost või hind (Apple 3.1.3(f), `docs/NATIIVNE-RAKENDUS.md:9`): paketi rida ja `?pakett=pro`, „Maksad kaardiga…“ (`signupPays`), „Kuni viis kodu on tasuta. Kuuendast kodust alates 9 € kuus.“ (`signupPricing`) ja Stripe'i suunamine. Välja jääb ka „Valuuta EUR“, sest see rida ei vali midagi.

**Saatmine (5e).** `AppState.signUp(name, aadress, ametid, piirkond)` saadab `POST /api/haldus/signup` keha `{name, email, services, city, lang, timeZone}`: nimi ja piirkond kärbitud, e-post kärbitud ja väiketähtedega nagu veebis (`haldus.html:2083`), `lang` on rakenduse keel ka siis, kui see on arvatud. See on reegli „arvatud keelt serverisse ei saadeta“ ainus erand: uue töölaua kirjade keel tuleb ainult sellest väljast (ilma selleta eesti keel) ja veeb saadab lehe keele samamoodi (`haldus.html:2086`). `timeZone` on telefoni vöönd (puudub, kui vööndit ei saanud lugeda). `phone`, `businessName`, `kolleeg`, `kutse` ja `source` jäävad välja: lingid, mis neid tooksid, tulevad lõigus 8. Server kirjutab koduhoidja allikaks „otse“.
- Aadress ilma „@“-ta enne saatmist: `shell.emailFail`, nagu sisenemisel.
- 2xx: `email` = saadetud aadress, see läheb `pendingKey` alla (koodi samm jääb alles ka siis, kui telefon rakenduse sulgeb) ja avaneb sisenemise koodi samm. Režiim jääb alles kuni õige koodini. `codeSent: false` (koodi ei õnnestunud teha, tuli ainult link) avab sama sammu: „Saada uus kood“ saadab vormi uuesti.
- Koristusega jääb telefoni märge `sukoda_signup_step` = aadress (`prefs`, nagu veebi `localStorage`), kui vastus ei ütle `existing: true` või kui märge on juba sama aadressi oma: siis on töölaud selle telefoni enda liitumisest ja uus saatmine 45 sekundi pärast ei kaota hinnasammu. Muidu märge kustub.
- Viga: `errorText(r, desk.signupFailed)`. Serveri keeleobjekt (nimi puudu, vale e-post) näidatakse, 429 annab `shell.errMany`, võrguta `shell.netFail`. Vorm jääb alles.
- Teine vajutus saatmise ajal ei saada midagi (`busy`).

**Kood (5e)** on sisenemise koodi samm: kuus lahtrit ja kuues number saadab koodi ise. Liitumisest tulles viib „Saada uus kood“ tagasi vormile koos väärtustega, nagu veebi „‹ E-post“ (`haldus.html:46`), ja nupp saadab uuesti `signup`-i, mitte `login/code`-i. 45 sekundi jooksul tuleb vastus ilma kirjata ja esimese kirja kood kehtib, hiljem saadab server töölaua koodi (`existing: true`). Nii saab vale aadressi vormil parandada, kodu e-postiga liitunu ei saa kodu koodi (`login/code` otsib enne kodu) ja `login/code` kümne minuti vaikus ei kehti. Pärast rakenduse taaskäivitust on koodi samm tavaline sisenemise oma.

**Sisse (5e).** Õige kood lõpetab liitumise režiimi ja kustutab rea „Konto on kustutatud.“. Märget loeb ja kustutab `_open` alles siis, kui töölaud on laaditud, igal töölaua avamisel (`verify` ja `start`), nagu veebi `afterEntry` pärast `loadData`-t. Märke aadressi võrreldakse laaditud töölaua `provider.email`-iga väiketähtedes. Kui see klapib ja töölaud on puhastuse oma (`isCleaningProvider`), saab `DeskState.pricingStep` tõeseks enne `phase = desk`-i. `DeskShell.initState` võtab lipu maha ja avab pärast esimest kaadrit hinnasammu. Töölaud jääb selle alla Tööd-vaatesse, nagu veebi `today`. Teise aadressiga töölaud kustutab märke ilma sammuta. Kui laadimine ebaõnnestub, jääb märge alles ja „Proovi uuesti“ toob hinnasammu. Kodu avamine märget ei puuduta.

**Hinnasamm (5e)** on 5b `ServicesScreen(pricing: true)` (`haldus.html:597–647`):
- `AccountPage(back: false)`: „‹ Konto“ nuppu ei ole;
- pealkiri `desk.pricingTitle`, juhend ja read nagu 5b-s;
- alumine nupp „Valmis“ (`desk.doneClose`), salvestamise ajal „Salvestan…“. 200 sulgeb sammu ilma teateta „Salvestatud“ (`saveServices(f, say: false)`, veeb `3489`). Viga jätab sammu lahti vea reaga;
- nupu all „Jäta vahele“ (`desk.skipStep`, `PLink`) sulgeb sammu ilma salvestamata. Telefoni „tagasi“ teeb sama. Salvestamise ajal on mõlemad puhkeasendis.

**Kadunud vastus (5e).** Liitumise vastus võib kaduda, kui server on töölaua juba teinud ja koodi saatnud. Vea rida ütleb „Ühendust ei ole…“ ja uus vajutus 45 sekundi jooksul annab vastuse ilma uue kirjata. Avaneb koodi samm ja esimese kirja kood kehtib. Pärast 45 sekundit vastab server `existing: true` ja saadab uue koodi: töölaud avaneb, aga hinnasammu ei tule. Hinnad saab panna Konto „Teenused ja hinnad“ alt. Veebis on sama.

**Serveri vead, mida rakendus näitab, mitte ei paranda (5e, veebis sama):**
- Kaks samaaegset liitumist sama aadressiga võivad teha kaks töölauda (päring ja `add` ilma tehinguta). Rakendus ise saadab ühe korraga.
- Väljalülitatud töölaua aadress saab vastuse „kood saadetud“, aga koodi ei tule.
- Poe ülevaatuse aadressiga liitumine kirjutab fikseeritud koodi üle juhusliku koodiga, ja kümme minutit ülevaatuse kood ei tööta.
- `existing: true` ütleb vastuses, et aadressil on töölaud. Ekraan seda ei näita.
- Iga liitumine teeb 90 päeva lingi sessiooni (`issueProviderToken`) ja saadab sulle „Uus partner liitus“. Ühelt IP-lt tuleb kümne minuti jooksul kõige rohkem kaheksa liitumist.
- Vale aadressiga liitumine jätab selle töölaua alles koos 90 päeva lingiga. Kui kirjaviga on kellegi teise päris aadress, saab tema töölaua avada ja näeb nime, piirkonda ja ameteid. Jälg on ainult kiri „Uus partner liitus“.
- Kui olemasoleva töölauaga koristaja kasutab liitumise vormi ja saadab 45 sekundi jooksul uuesti, ei ütle vaikne vastus `existing`, nii et märge kirjutatakse ja hinnasamm avaneb tema töölaual. Vorm on täidetud salvestatud hindadega, „Valmis“ kirjutab samad väärtused ja „Jäta vahele“ sulgeb. Märge ei aegu: pooleli jäänud liitumine annab sama aadressi järgmisel töölaua avamisel hinnasammu.

**Tekstid (5e):** veebist sõna-sõnalt `desk.signupTitle`, `desk.nextPrices`, `desk.openDesk`, `desk.opening`, `desk.haveAccess`, `desk.signupFailed`, `desk.pricingTitle`, `desk.skipStep` ja `app.js`-ist `shell.deskSignupLine`, `shell.deskSignupLink`. Uusi `app.*` tekste ei ole.

**Veebist erineb (5e):**
- Liitumine on sisenemise ekraanil (`app.js` 16 px kest), mitte töölaua lehel.
- Hinda, paketti ja valuutat vormil ei ole (vt üleval).
- „+ Lisa oma“ kiipi ei ole: oma teenuse lisab puhastuse koduhoidja hinnasammul „+ Lisa teenus“ alt, kohe järgmisel ekraanil. Teised ametid hinnasammu ei saa, ka veebis jääb nende oma teenus kasutamata.
- Koodi samm on sisenemise oma ja kuues number saadab koodi ise. Uus saatmine 45 sekundi pärast hoiab hinnasammu alles, veebis kaob see.
- Kirja „Ava töölaud“ nupp avab töölaua brauseris, ka esimeses poeversioonis (lõik 8, otsus 1).
- Hinnasammu sulgeb ka telefoni „tagasi“.
- Rida „Konto on kustutatud.“ tuleb tagasi, kui pärast konto kustutamist liitutakse uuesti ja minnakse koodi sammult „Saada uus kood“ ja „Mul on juba ligipääs“ kaudu sisenemisele. Rea kustutamine vormil ehitaks ekraani uuesti ja tühjendaks väljad.

**Testid (5e):**
- koopiatest `desk-account.json`-is: `zoneInEstonia` (Tallinn, `UTC`, `Etc/GMT-2`, Madrid, tühi) ja `toggleSignupService` sammud (viimane jääb alles), veebi pool lehe enda funktsioonidega;
- olek: keha (kärbitud, väiketähed, `timeZone` puudub ilma vööndita, ilma `kolleeg`/`source`'ita); uus koristaja kirjutab märke, `existing` teise aadressi märkega ja teine amet kustutavad selle; „Saada uus kood“ viib vormile ja uus saatmine `existing`-vastusega hoiab sama aadressi märke; 400 keeleobjekt, 429, võrguta ja 500 jätavad vormi; tühi nimi, tühi aadress ja „@“-ta aadress ei saada; teine vajutus ei saada; õige kood märke ja koristajaga annab `pricingStep`, teine amet ja teine töölaud ei anna ning märge kustub; `me` 500 pärast koodi jätab märke ja „Proovi uuesti“ annab hinnasammu; suurtähtedega sisestatud aadress annab hinnasammu; rakenduse taaskäivitus liitumise ja koodi vahel hoiab hinnasammu; õige kood lõpetab režiimi ja kustutab „Konto on kustutatud.“ rea;
- ekraan: rida „Uus spetsialist?“ avab vormi ja „Mul on juba ligipääs“ toob tagasi koos väärtustega; kiibid ainult Eesti vööndis ja nupu sõna järgib Koristust; nupp puhkab tühja nime või e-postiga; klaviatuuri nupp e-postil ei saada midagi ja piirkonnal saadab liitumise; koodi sammu „Saada uus kood“ toob vormi väärtustega ja parandatud aadress läheb uuesti `signup`-i; pärast konto kustutamist ebaõnnestunud saatmine jätab väljad alles; vormil ei ole „€“ ega paketti; kogu tee vormist hinnasammuni; hinnasammul „Konto“ nuppu ei ole, „Valmis“ saadab keha ja viib Tööde vaatesse ilma teateta, „Jäta vahele“ ja „tagasi“ ei saada midagi, viga jätab sammu lahti, salvestamise ajal „Salvestan…“ ja „Jäta vahele“ puhkab; ülevoolu maatriks (vorm, hinnasamm) 320 ja 390 px juures neljas keeles.

**Kontroll (5e)** emulaatoris, telefoni vöönd `Europe/Tallinn`: uus aadress → `providers` (`services`, `city`, `lang`, `timeZone`, `country`, `source: 'otse'`, `inviteCode`), `providerSessions` lingi sessioon, `loginCodes` (`audience: 'desk'`), `rateLimits/signup_code_*` ja kaks kirja (koodiga kiri ja „Uus partner liitus“); kood (teadaolev räsi kirjutatud `loginCodes`-i) → töölaud ja hinnasamm; „Valmis“ → `availability` hinnad; vale aadress → „Saada uus kood“ → parandatud aadress teeb töölaua; teine kord sama aadressiga → ainult kood; ekraanipildid et, en, ru ja es keeles. Lõigu 9 ülevaatuse märkmetesse: ülevaatuse aadress siseneb „Mul on juba ligipääs“ kaudu ja liitumist proovitakse teise aadressiga.

**Failid (5e):** `mobile/lib/app_state.dart`, `sign_in.dart`, `signup.dart` (uus: `zoneInEstonia`, `toggleTrade`), `shells.dart` (`DeskShell` avab hinnasammu), `desk/account_screen.dart` (`ServicesScreen.pricing`, `AccountPage.back`), `desk/desk_state.dart` (`pricingStep`, `saveServices` `say`), `mobile/assets/texts.json`, testid ja `functions/test/toolaud-kopia.test.js` koos `desk-account.json`-iga. Server ja veeb ei muutu.

**Küsimused Markole (5e), soovitus esimesena:**
1. Kas „+ Lisa oma“ võib vormilt ära jääda, sest puhastuse koduhoidja lisab oma teenuse kohe järgmisel ekraanil (nii on ehitatud)? Teine variant on teha nagu veebis.
2. Vormi all ei ole hinnarida, sest rakendus paketi hinda ei näita. Kas see jääb nii (nii on ehitatud), või tuleb sinna rida „Kuni viis kodu on tasuta.“ ilma Pro hinnata?
3. Rakendusest liitunud koduhoidja on kasvuvaates allikaga „otse“. Kas märkida ta allikaga „rakendus“ (üks rida, serverit ei muuda)?
4. Lõigu 1 lahtine küsimus: kas välja logitud rakendus näitab kõigile, ka peredele, rida „Uus spetsialist? Ava tasuta töölaud“ (nii on ehitatud), neutraalset rida või mitte midagi? Pere rida „Sul on kutsekood?“ tuleks pere lõigus.
5. Pere liige, kes liitub rakenduses koduhoidjana, saab töölaua, aga iga hilisem sisenemine sama aadressiga avab kodu (`findLoginTarget` otsib enne kodu). Kas see jääb praegu teadaolevaks piiriks (soovitus), või tuleb seda ekraanil selgitada?
6. Poe ülevaatajad, kes proovivad liitumist, teevad päris töölaua, saadavad kirja välja mõeldud aadressile (tagasipõrked loevad Resendi domeenile) ja sulle tuleb „Uus partner liitus“. Kas rida ülevaatuse märkmetes on piisav (soovitus), või palume ülevaatajal liitumist mitte proovida?
7. Kui ülevaataja kirjutab liitumise vormi ülevaatuse aadressi, kirjutab server fikseeritud koodi üle juhusliku koodiga ja saadab selle kirjaga. „Mul on juba ligipääs“ ei aita, sest `login/code` jätab kehtiva koodi alles: ülevaatuse kood ütleb kümme minutit „Kood ei kehti“ ja viis katset lukustavad selle. Kui ülevaatuse aadressil on ainult kodu, teeb liitumine sellele päris töölaua. See on tõenäoline 2.1 tagasilükkamine. Kas tohib liitumise käsitleja võtta ülevaatuse aadressi nagu `login/code` (kehtiv kood jääb, muidu kirjutatakse ülevaatuse kood, kirja ja töölauda ei tule, vastus `{sent, codeSent, existing: true}`; soovitus, eraldi serveri muudatus enne lõiku 9), või jääb ainult rida ülevaatuse märkmetesse „ära liitu demo aadressiga“?

### Lõik 6: pere, Kodu, ajad ja soovid

Neli osa, igaüks oma commitiga:
- **6a:** Kodu ja „järgmine asi“ ning Ajad, vaatamiseks. Nupp, mille siht tuleb hiljem, ei ole veel ekraanil.
- **6b:** vestlus: soovi avamine, kirjutamine, tagasivõtmine, pakkumise „Sobib“ ja „Paku teist aega“.
- **6c:** „Muuda aega“: uue aja soov (`POST /api/me/requests/reschedule`). Cal-broneeringu otse ümberpanekut rakendus ei tee, sest Marko otsustas 30.11.2026 selle eemaldada (vt osa 6c).
- **6d:** tagasiside ja „Kirjuta {nimi}“: `cleaning-note` soov, eesti alaleütlev kääne Darti koopiana (`functions/lib/et-name.js`, ühised juhtumid).

### Osa 6a: Kodu ja Ajad

**Standard (6a).** Tänu sellele ei pea pere enam e-kirjast linki otsima, et näha, millal koduhoidja tuleb ja mis ootab tema otsust.

**Laadimine (6a).**
- `AppState._open` ootab `GET /api/me` vastust: 401 logib välja, muu viga annab `Phase.failed` nagu praegu. Seejärel loob ta `HomeState`'i (`mobile/lib/home/home_state.dart`) ja alustab `GET /api/me/extras?lang=<rakenduse keel>` päringut, mida ta ei oota, nagu veebis `loadProfile` → `loadExtras` (`minu.html:327–409`). `homeData` kaob, andmed on ainult mälus.
- Kaardi annab `pickNextThing` ka siis, kui lisaandmeid pole veel tulnud (`extrasLoaded: false`). Maksmata tellimus ja tulev visiit on ekraanil kohe.
- Kui kaart on `loading`, on pealkiri, kaart ja „Ava kalender“ peidus, nagu veebis. Ekraan on hetke tühi.
- Lisaandmete esimene viga: veebis jääb ekraan alatiseks tühjaks. Rakenduses on pealkiri, rida `app.loadFail` (võrguta `shell.netFail`) ja „Proovi uuesti“ (`app.retry`). Uue katse ajal jäävad pealkiri ja rida ekraanile ning link on vastuseni lukus. Hilisem viga jätab alles viimased head andmed ega ütle midagi, nagu veebis. 401 logib välja `Api.onUnauthorized` kaudu.
- **Lisaandmeid laaditakse ükshaaval.** `GET /api/me/extras` vabastab vana ootel uue aja soovi visiidi ja saadab koduhoidjale kirja ilma tehinguta (`haldus.js releaseOpenReschedules`). Kaks korraga käivat päringut saadaksid kaks kirja. Laadimise ajal tulnud uus soov jääb ootama ja läheb pärast jooksvat selle hetke keeles.
- Keele vahetus: `setLang` saadab `/api/me/lang` ja laeb siis lisaandmed uues keeles, nagu `setPortalLang`. Lisateenuse visiidi nimi tuleb `/api/me`-st tellimuse keeles ja jääb järgmise laadimiseni vanaks, nagu veebis.
- Taustalt naastes loetakse kell kohe uuesti, nii et möödunud visiit liigub Tehtud alla. Päringud lähevad uuesti kõige rohkem kord minutis, nagu töölaual. Iga `GET /api/me` pikendab kodu sessiooni (`findHomeSession`). Väljalogimine paneb `home = null`.

**Serveri piirid.** Ajad näitab seda, mida `/api/me` annab: 20 kõige hilisemat broneeringut (`scheduledAt desc`). Soove tuleb 30 uusimat. Tehtud visiidid ei ole kogu ajalugu, ka mitte veebis.

**Kodu (6a)** kopeerib `minu.html:2194–2251`:
- Pealkiri `homeTitle` on lühike aadress (`shortAddress`). Aadressita on see „Tere, {eesnimi}“, nimeta „Kodu“.
- Kinnitatud visiidi kaart (`homeVisit`):
  - „Järgmine visiit“;
  - kellaaeg `Txt.clock` stiilis (`.p-clock`, 92 px); suure kirja korral kell väheneb, kuni mahub;
  - nädalapäev ja kuupäev suure algustähega, ilma aastata;
  - rida initsiaali, eesnime ja `visitLabel`-iga. Eesnimi tuleb `providerName`-ist või `order.provider.name`-ist ka siis, kui `showProvider` on väär. Kui nime pole, rida puudub.
  - Kaardil on `thenLine` (ainult „Vastus on veel tulemata: {nimi}.“) ja eemaloleku rida, `body`-t ei ole.
  - Ekraanilugeja loeb kaarti ühe tervikuna. Initsiaali ring on ekraanilugejale peidus.
- Muidu „järgmise asja“ kaart: silt, pealkiri (`Txt.cardTitle`), sisu, `thenLine` ja nupp.
- „Ava kalender“ on ekraanil, kui kaart ei ole `loading`, `away` ega ootel `visit` ning `/api/me` andis vähemalt ühe tuleva või möödunud visiidi (ka tühistatud möödunud).
- „Avarii 24h: {number}“, kui `brand.emergencyPhone` on olemas (`brand` = `order.brand` koos `extras.brand`-iga, number tuleb ainult viimasest). Osas 8a sai numbrist helistamislink.

**Nupud 6a-s.** Ekraanil on ainult nupud, mille siht on 6a-s olemas:
- `unpaid` „Kontrolli uuesti“ laeb mõlemad päringud. Laadimise ajal on nupp lukus ja ütleb „Kontrollin…“ (`shell.checking`). Kui `/api/me` ei vasta, on nupu all rida `app.loadFail` (võrguta `shell.netFail`), sest veeb ainult logib. Taustalt naastes laetakse vaikselt: nupp ei lukustu ja viga ei näidata;
- ootel aja kaardi „Ava kalender“ avab Ajad;
- link „Ava kalender“.

Koopia annab kõigi nuppude tekstid nagu veeb, aga peidetud nuppe ekraan ei joonista ja tühja rida ei jää. Peidus on:
- 6b: „Sobib“, „Paku teist aega“, „Ava vastus“, „Ava“;
- 6c: „Muuda aega“;
- 6d: „Jäta tagasiside“, „Kirjuta {nimi}“;
- lõik 7: „Muuda eemalolekut“, „Täida“, „Telli teenus“, „Telli koristus“.

Kahe nupu paigutus tuleb 6b-s.

**Ajad (6a)** on lükatud ekraan „‹ Kodu“ ja pealkirjaga „Ajad“ (`tabCalendar`). See kopeerib `minu.html:2262–2306` ilma kõrvalveeruta. Järgmiste visiitide kast on nurgeline nagu veebis (`bg-white border border-line`) ja read algavad vasakult:
- „Järgmised visiidid“: ootel uue aja read (`askedLabel` ja „Uus aeg on kinnitamisel. Senine aeg jääb ära.“), seejärel tulevased visiidid `whenLine` ja `visitLabel · price`.
- Tühjana „Kinnitatud aega veel ei ole. Telli koristus, kui soovid.“ ilma nuputa (lõik 7).
- „Tehtud visiidid“: `listDate`, `visitLabel · price` ja `completedNote`.
- Püsikoristus, eemalolek ja paus (veebi kõrvalveerg) on lõigus 7.

**Puhas loogika (6a)** on `mobile/lib/home/kodu.dart` (`HomeView`):
- `pickNextThing` (`kodu.js:158–334`) ja selle abid;
- lehe getterid `minu.html`-ist samade nimedega.

**Kuupäevad (6a)** on `dates.dart`-is:
- `formatLongDate` = `minu.html formatDate`. Aasta on ainult siis, kui see pole kodu tsoonis tänavu. Inglise keeles on koma ainult koos aastaga („Tuesday 15 December“, „Tuesday, 5 January 2027“), vene keeles lisandub „г.“, hispaania keeles „de 2027“.
- `homeWeekdayDate` = `capFirst(formatLongDate(year: false))`.
- `askedLabel` = `formatLongDate` + tühik + `preferredTime`.
- `whenLine` = `capFirst` olemasolevast `formatUpcoming`-ist või `formatRecord`-ist, `listDate` = `formatRecord(year: 'auto')`.
- Kõik on kodu tsoonis ja hetkel, mil vaade joonistatakse.
- Tsoonid tulevad täisandmebaasist (`timezone/data/latest_all.dart`). Brauser saadab ka nimesid, mida tzdata hoiab ainult viitena („Europe/Stockholm“, „America/Indianapolis“, „UTC“), ja kodu ning töölaud salvestavad selle nime (`haldus.js isPlaceZone`). Varem said need rakenduses Tallinna aja, ka töölaual. `dates.json` hoiab need juhtumid.

**Ühised juhtumid (6a)** on failis `functions/test/fixtures/kodu-next.json`, nagu `toolaud-kopia.test.js`:
- Sisend on kodu nii, nagu `GET /api/me` ja `/api/me/extras` selle annavad (`extras: null` tähendab, et pole veel tulnud), koos hetke ja keelega.
- `want` kirjutavad `minu.html` enda meetodid ja malli avaldised, `kodu.js` `pickNextThing`, `main.js` ajaabid kodu tsoonis ja brauseri sõnastik nii, nagu `keeled.test.js` selle kokku paneb. Kell on `mock.timers` `Date`.
- `functions/test/kodu-kopia.test.js` võrdleb veebiga, `mobile/test/kodu_test.dart` sama faili Dartiga.
- Põrandad:
  - iga `kind` ja iga keel;
  - aastaga ja ilma;
  - kaks tsooni;
  - 84 pikka kuupäeva: iga nädalapäev, järgmise aasta iga kuu ja tsooni piir;
  - kolm samal hetkel tehtud visiiti: veebi võrdlus ei ütle kunagi „võrdne“ ja V8 paneb need tagurpidi, rakendus kopeerib selle järjestuse;
  - kodu Stockholmis.
- Broneering ilma `scheduledAt`-ita on välja jäetud. Veeb sordib selle V8 juhuse järgi ja server sellist ei anna, sest iga kirjutaja paneb aja.

**Tekstid (6a).**
- `home.*` võtmed tulevad sõna-sõnalt veebi sõnastikust ja `keeled.test.js` hoiab need võrdsed.
- Koodis on võti terve, näiteks `t('home.nextEyebrow')`, et `texts_test.dart` näeks seda.
- Uusi `app.*` tekste ei ole.

**Veebist erineb (6a):**
- Lisaandmete esimese vea korral on rida ja „Proovi uuesti“.
- „Kontrolli uuesti“ ütleb „Kontrollin…“ ja vea korral rea.
- Ajad on lükatud ekraan tagasilingiga.
- Lisaandmeid laaditakse ükshaaval.
- Avarii number ei olnud 6a-s helistamislink (tuli osas 8a).
- Nupud, mille siht tuleb hiljem, on peidus.

**Veebi vead, mis koopiasse jäävad.** Need parandatakse veebis ja rakenduses korraga disainiülevaatusel:
- Avariinumber on veebis must ilma alljooneta (`minu.html:2248`), kuigi lause sees olev link on `.p-text-link`. Rakendus joonib numbri alla (osa 8a), veeb vajab sama.
- Ootel aja kaardi sisu ja Aegade ootel rida algavad väikese tähega („kolmapäev, 13. jaanuar 2027 12:00. Senine aeg jääb ära.“), mis läheb vastuollu `portal-html.mdc` reegliga.
- Vene eemaloleku kaardil on aasta järel kaks punkti („2027 г..“).
- Enne lisaandmeid ei ole visiidikaardi sisus koduhoidja nime.
- Visiidikaardi kuupäeval ei ole kunagi aastat, ka jaanuari visiidil detsembris (`homeWeekdayDate`), kuigi `portal-html.mdc` „Dates“ nõuab teise aasta korral aastat.
- „Visiidi päeval oled eemal“ võrdleb eemalolekut visiidi UTC päevaga (`kodu.js dayOf`). USA kodus jääb õhtune visiit järgmise päeva eemaloleku alla. Tallinnas jääb kesköö järel (00:00–02:00 või 03:00) algav visiit eelmise päeva eemaloleku alla. `kodu-next.json` hoiab mõlemat juhtumit.
- Ootel uue aja päev (`preferredDate` + `T12:00:00`) loetakse telefoni tsoonis. Kodust umbes 12 tundi eemal olev telefon näitab eelmist või järgmist päeva.
- „Tehtud visiidid“ all on ka möödunud tühistatud visiidid hinnaga, nagu tehtud.
- Järgmiste visiitide kast on nurgeline, kaardid on ümarad.
- Kui kastis on ainult ootel uue aja read, on selle all kahekordne joon (rea `border-b` ja kasti ääris). Rakenduses on üks joon.

**Testid (6a):**
- `kodu-kopia.test.js` ja `kodu_test.dart` samadel juhtumitel.
  - Veebi read loetakse malli avaldistest (kell, päev, eemaloleku rida, ootel päev, järgmiste ja tehtud visiitide read, avarii rida Kodu kaardi all).
  - Põrandad: vähemalt kaks tsooni kodudes ja kuupäevades, ootel uus aeg, visiit enne lisaandmeid, kuupäevad aastaga ja ilma.
  - Äärejuhtumid: eemalolek kesköö ja New Yorgi õhtu juures, palja päeva uus aeg New Yorgis, visiit praegusel hetkel ja tunni pärast, `unpaid` ja `incomplete_expired`, riigita tellimus, `schedule` võtmeta kodu, tühikutest profiil, vanemad andmekujud, pealkirja järjekord, vastu võetud pakkumine.
  - Dart küsib iga vaate ka telefoni kohaliku kellaga.
  - `loadProfile`'i omistused on testis koopiana, mitte jooksuna: muudatus selles, kuidas see visiite filtreerib, siia ei jõua.
- `home_state_test.dart`:
  - lisaandmeid laaditakse ükshaaval ja järgmine tuleb hetke keeles;
  - esimene viga ja „Proovi uuesti“;
  - hilisem viga jätab andmed alles;
  - „Kontrolli uuesti“, selle lukk ja vea rida; taustalt laadimine nuppu ei luku ega räägi veast;
  - vanem `/api/me` vastus ei kirjuta uuemat üle, ei vabasta nuppu ega alusta lisaandmeid;
  - hea taustalaadimine kustutab vana vea rea; taustalaadimine, mis võtab vajutatud kontrolli üle, räägib selle eest;
  - laadimine alustab minuti uuesti;
  - keele vahetus joonistab Kodu kohe uues keeles;
  - taustalt naastes kell kohe, päringud kord minutis;
  - 401 lisaandmetel.
- `app_state_test.dart`: kodu avaneb enne lisaandmeid; keele vahetus laeb lisaandmed uues keeles; väljalogimine; taustalt naastes jõuab rakenduse kell ja minutireegel koduni.
- `screens_test.dart`, grupp Kodu:
  - visiidikaart koos ekraanilugeja tervikuga ja ilma avarii reata;
  - nimeta visiit ilma nime reata;
  - kahekordse kirjaga kell kahaneb 320 px kaardile;
  - hilisema osa kaart ilma nupu ja tühja reata;
  - ootel aeg avab Ajad;
  - „Kontrolli uuesti“;
  - „Kontrolli uuesti“ ilma serverita;
  - lisaandmete viga ja „Proovi uuesti“, mis on vastuseni lukus;
  - laadimise ajal tühi Kodu;
  - rahulik kaart avarii reaga;
  - Ajad täis ja tühjana, iga rida algab kasti täitest vasakult;
  - Ajad joonistub uuesti, kui lisaandmed toovad uue aja.
- Ülevoolu maatriks: üheksa Kodu ja Aegade olekut 320 ja 390 px juures, et, en, ru ja es keeles.

**Kontroll (6a)** emulaatoris:
- Kodu külvatakse: aadress, tsoon, tulev, möödunud ja tühistatud visiit, pakkumine jaanuaris 2027 (aasta ja ingliskeelne koma), ootel uus aeg ja eemalolek.
- Sisenemine koodiga.
- Iga kaardi olek ja Ajad et, en, ru ja es keeles.
- Keele vahetus.
- Taustalt naasmine.
- Lisaandmete viga puhverserveri lõikega.

**Failid (6a):**
- uued `mobile/lib/home/{home_state,kodu,kodu_screen}.dart`;
- `mobile/lib/{app_state,shells,dates,theme}.dart`, `mobile/assets/texts.json`;
- `mobile/test/{kodu_test,home_state_test,app_state_test,screens_test}.dart`;
- `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`;
- see plaan.

**Küsimused Markole (6a), soovitus esimesena:**
1. Kas 6a jääb vaatamiseks ja kõik nupud, mille siht tuleb hiljem, on peidus, ka lõigu 7 omad? Soovitus: jah. „Sobib“ muudab ajakava ja saadab koduhoidjale teate, nii et see läheb koos vestlusega 6b-sse. Kaartide tekstid juhatavad seni tegevusteni, mida veel ei ole („Ava ja loe“, „muuda kuupäevi“, „ava Telli“, tühjad Ajad „Telli koristus“). Seepärast ei näe päris pered rakendust enne, kui 6b–7 on valmis; enne lõiku 9 nad seda ei näe niikuinii.
2. Kas Ajad on alamekraan „‹ Kodu“ ja pealkirjaga „Ajad“, ilma veebi tervituse ja arendaja pildita? Soovitus: jah, see on `portal-html.mdc` alamekraani reegel.
3. Kas lisaandmete vea korral on rida ja „Proovi uuesti“? Veebis jääb ekraan alatiseks tühjaks. Soovitus: jah.
4. Kas otsus 10 (kirjasuurused nagu veebis) kehtib ka pere Kodule, koos 92 px kellaga? Soovitus: jah, disainiülevaatus ühtlustab mõlemad korraga.
5. Kas väikese algustähe ja vene topeltpunkti parandame hiljem veebis ja rakenduses korraga? Soovitus: jah, disainiülevaatusega.

### Osa 6b: vestlus ja pakkumine

**Standard (6b).** Tänu sellele ei pea pere enam brauserit avama, et võtta vastu koduhoidja pakutud aeg, küsida teist aega või vastata soovile, mille Kodu kaart ette toob. Kodu kaart toob ette pakkumise ja tagasi lükatud soovi. Kui tulevat visiiti ei ole, toob ta ette ka vastuse ja ootel küsimuse või probleemi (`kodu.js:181–275`). Teised soovid avanevad rakenduses lõigus 7 (Telli nimekiri) ja lõigus 8 (teate link), seni veebis.

**Kust avaneb.** 6b-s avaneb vestlus ainult Kodu kaardilt. Kaardi nupud kopeerivad `minu.html runNext`-i (`minu.html:76–104`):
- pakkumine (`proposal`): vasakul `PGo` „Sobib“ (`proposalFits`), paremal `PGo2` „Paku teist aega“ (`proposalOther`), kõrvuti pool rea laiusest nagu veebi `flex gap-3`. See kehtib, kui kõik kolm silti, ka saatmise silt „Kinnitan…“ (`home.confirming`), mahuvad oma poolele tervete sõnadena (`drawnWord`, telefoni kirjasuurusega). Muidu on „Paku teist aega“ „Sobib“-i all täies laiuses. Saatmise silt on mõõdus, sest vajutatud nupp hoiab oma laiust (sõnade reegel 3). 320 px juures on nupud üksteise all igas keeles, 390 px juures vene ja hispaania keeles;
- „Sobib“ teeb `acceptProposal`-i. Kuni kaardil on uued andmed, on mõlemad nupud lukus ja „Sobib“ ütleb „Kinnitan…“ (veebis nupp ainult lukustub);
- „Paku teist aega“ avab vestluse loobumise režiimis (vt „Värske vestlus“);
- soovi kaart (`request`: tagasi lükatud, vastatud, ootel küsimus või probleem) avab vestluse oma nupuga: „Paku teist aega“ (`suggestDay`), „Ava vastus“ (`openReply`) või „Ava“ (`openIt`), alati ilma loobumise režiimita (`minu.html:89–92`).

**„Sobib“** (`HomeState.acceptProposal(r)`, koopia `minu.html:1186–1207`):
- `POST /api/me/requests/accept-proposal {requestId}`. Vastused:
  - 200, ka kordusel ja teise pereliikme järel, kui visiit on olemas (`haldus.js:6792`);
  - 409 „Aega kinnitatakse just praegu…“ ilma koodita, kui teine kinnitamine käib (2640, 6790);
  - 409 `PROPOSAL_GONE`: „See pakkumine ei kehti enam…“ (6785, 6795) või „See aeg läks vahepeal täis. Kirjuta soovi juurde…“ (6820). Viimase kirjutab server ka vestlusesse pere nimel;
  - 404, 429 (20 minutis), 5xx. 5xx võib tulla pärast visiiti, sest `placeRequest` saadab perele kinnituskirja püüdmata (2730, 6808–6811).
- Iga vastuse järel peale 401 laetakse `/api/me` ja lisaandmed (`reload()`), ka võrguta. Veeb võrguta ei lae (`minu.html:1202–1203`). Rakendus laeb, sest kadunud vastusega võis visiit tulla ja kaart peab seda näitama. Kui laadimine ei õnnestu, jäävad kaart ja rida. Kui taustalt naasmise laadimine võtab „Sobib“-i laadimise üle enne lisaandmeid, laeb „Sobib“ lisaandmed ise: rida otsustatakse alati lisaandmetel, mis küsiti pärast vastust.
- Rida otsustatakse laaditud andmetel. Kui soov on nüüd `confirmed` või `completed` ja sel on `bookingId`, rida ei tule. Muidu on rida serveri lause (`homeErrText`), `proposalFailed`, 429 korral `errMany` või `netFail`. Rida on visiidikaardi all ja muu kaardi kohal (`minu.html:2214`), ekraanilugeja loeb selle kohe (`ErrLine`). Rakendus hoiab vastust, mitte valmis lauset, nii et keele vahetuse järel on rida uues keeles nagu 6a kontrolli rida.
- 401: rida ei tule ja edasi ei laeta.
- Rida kaob järgmise kaardinupu vajutusel ja vestluse avamisel (`runNext`, `openThread`).

**Vestlus** on lükatud ekraan „‹ Kodu“ (`ThreadScreen`). Veebis on see dialoog, mis vahetab taustal vahekaardi Tellile (`openThread`: `activeTab = 'extras'`), nii et pärast sulgemist on pere Tellis. Rakendus jääb Kodule. Ekraan kopeerib `minu.html:2516–2570`:
- päis: „‹ Kodu“, siis rida täpi ja eyebrow'ga. Täpp on soovi kategooria värvi (`partnerDot`: koristus must, garantii `accent`, meister `muted`, muu `muted-light` ehk uus `C.mutedLight #AEAAA3` failist `main.css`). Eyebrow on `requestStatusLabel` + `· shortName(providerName)`, kui `showProvider`; see on üks rida ja pikk nimi lõigatakse nagu veebi `truncate`. Siis tuleb `serviceName` alamekraani pealkirjana (`Txt.subTitle`), nagu Ajad. Ekraanilugejale on pealkiri päis;
- andmed: „Saadetud“ `formatMsgTime(createdAt)`, „Kinnitatud aeg“ (kui on), „Hind“ (kui on) ja „Sissepääs sel korral“ täies laiuses (kui on, `leading-relaxed`). Kinnitatud aja „Muuda aega“ tuleb 6c-s. Andmed on kahes veerus nagu veebi `dl grid-cols-2 gap-x-6`, kui iga sildi ja väärtuse pikim sõna mahub oma veergu (`drawnWord`). Muidu on iga rida täies laiuses: 320 px juures murduks vene „ПОДТВЕРЖДЁННОЕ“ keset sõna;
- sõnumid (`threadMessages`): eyebrow nimi ja ` · aeg`, siis tekst. Koduhoidja sõnum on kastis (`bg-cream/50 border border-line p-3`). Pere sõnumi nimi on `m.name || youShort`. Koduhoidja oma on `showProvider` korral `m.name || providerName`, muidu „SUKODA“. Kui `messages` on tühi, on sõnumiteks `note` ja `providerMessage`;
- vorm, kui soov ei ole tühistatud (`canReplyTo`): silt „Lisa sõnum“, väli kuni 1500 märki, vihje `threadPh` või loobumise režiimis `proposalOtherPh`, vea rida, `PGo` „Saada“ (puhkab tühja tekstiga) ja ootel soovil `PGo2` „Võta tagasi“;
- väli saab `scrollPadding`-u nagu `PField` 5d-s. Väli kerib nähtavale oma kursori, nii et ruum kursori all mahutab välja kaks järgmist rida, vahe ja nupu. Nii jäävad „Saada“ ja „Võta tagasi“ avatud klaviatuuri kohale.

**Värske vestlus.** Avamisel laetakse lisaandmed `HomeState.loadExtras`-iga (üks korraga, osa 6a), sest koduhoidja võis vahepeal kirjutada. Ekraan loeb soovi `home.extras.requests`-ist id järgi. Kui seda seal enam ei ole, jääb viimane teadaolev koopia. Ekraan otsustab alati viimase koopia järgi:
- loobumise režiim (vihje `proposalOtherPh` ja `declineProposal: true`) kehtib ainult seni, kuni koopias on pakkumine (`proposal`, mis on `null`, kui see aegus, `haldus.js:2764`). Kui avamise laadimine näitab, et pakkumine võeti vahepeal vastu (ka kadunud „Sobib“-i vastusega) või aegus, on vihje `threadPh` ja sõnum ei ütle millestki ära;
- „Võta tagasi“ ja vorm järgivad koopia olekut (`canWithdraw`, `canReplyTo`);
- laadimise vastus, mille päring läks teele enne saatmise vastuse liitmist, ei kirjuta liidetud soovi üle: see laadimine algab uuesti. Muidu kaoks aeglasel võrgul äsja saadetud sõnum ja ära öeldud pakkumine tuleks Kodu kaardile tagasi.

**Saatmine** (`HomeState.sendMessage(r, text, declines)`, koopia `sendThread`, `minu.html:1288–1316`):
- `POST /api/me/requests/message {requestId, text, declineProposal?}`. Tekst läheb serveri kujul (`serverText`: trim, esimesed 1500 UTF-16 ühikut, trim). `declineProposal` läheb ainult loobumise režiimis;
- 200: vastuse `request` läheb lisaandmetesse (`mergeRequest`), väli tühjeneb ja režiim lõpeb. Kodu kaart muutub kohe. Kui soov ei ole enam lisaandmete 30 uusima seas, näitab vestlus vastuse soovi ikkagi (`lastMerged`), nagu veebi `{...r, ...data.request}`. Mis saatmise ajal väljale juurde kirjutati, jääb väljale;
- server lõikab 1500 UTF-16 ühiku juurest ja see võib langeda keset emojit. Pool emojit läheb ära enne saatmist, nii et server hoiab teksti täpselt sellisena, nagu see saadeti;
- 400 (alla kahe märgi „Kirjuta sõnum“ `haldus.js:6736`, tühistatud soov 6738), 404 või 429 (30 minutis, 6728): server ei kirjutanud midagi. Rida on serveri lause `homeErrText`-iga, muidu `telliFailed`, 429 korral `errMany`, ja tekst jääb väljale. Pärast 400 ja 404 laetakse lisaandmed, et ekraan näitaks soovi nii, nagu see on: tühistatud soovil kaob vorm;
- 401: rida ei tule. Rakendus logib välja ja `main.dart` sulgeb vestluse ka luku ajal (`popUntil`). Ekraan kontrollib pärast iga ootamist, kas ta on veel ees.

**Kadunud vastus (saatmine).** Server ei ole korduskindel: kordus lisab vestlusse teise sõnumi ja saadab koduhoidjale teise kirja. Server kirjutab sõnumi enne kirja (`haldus.js:6740–6752`), nii et ka 5xx võib tulla pärast kirjutamist. Rakendus teeb nagu töölaua soovid (`desk_state.dart:405–482`):
- kadunud vastus on võrguta päring (ka 45 s piir) või 5xx;
- enne saatmist loeb rakendus kokku, mitu sama tekstiga (`serverText`) pere sõnumit (`by: 'client'`) soovis juba on. Soovi, teksti ja arvu jätab ta meelde;
- kadunud vastuse järel laetakse lisaandmed kohe. Kui selliseid sõnumeid on nüüd rohkem, on sõnum kohal: väli tühjeneb, režiim lõpeb ja rida ei tule. Muidu on rida `netFail` (5xx korral `telliFailed`) ja tekst jääb väljale;
- meelde jäetu kustub alles siis, kui laadimine sõnumit näitab: päring võib serverisse jõuda ka pärast laadimist, mis teda veel ei näinud. Järgmine „Saada“ sama soovi ja sama tekstiga laeb kõigepealt lisaandmed:
  - kui laadimine ei õnnestu, ei saadeta midagi ja rida on `netFail`;
  - kui sõnum on kohal, teist korda ei saadeta;
  - kui soovi lisaandmetes pole (30 uusimat, `haldus.js:6028`), ei saadeta midagi ja rida on `telliFailed`;
  - muudetud tekst on uus sõnum ja läheb kohe. Teise teksti õnnestunud saatmine ei kustuta esimese meelde jäetud teksti;
- selleks loeb `HomeState`, mitu korda server lisaandmetele vastas: hilisem viga jätab vanad andmed vaikselt alles (`home_state.dart`, osa 6a) ja kontroll võrdleks muidu vana koopiaga;
- jääk: kui teine pereliige kirjutas samal ajal täpselt sama teksti, loeb rakendus sõnumi kohal olevaks.

**Võta tagasi** (`HomeState.cancelRequest(r)`, koopia `minu.html:1490–1506`):
- küsimus nagu veebi `confirm`: `withdrawAsk`, nupud „Loobu“ (`docCancel`) ja „Võta tagasi“ (`withdraw`, punane);
- `POST /api/me/requests/cancel {requestId}`. Kordus ei muuda midagi ega saada kirja: igale soovile, mis ei oota, vastab server 400 lausega „See aeg on juba kinnitatud…“ (`haldus.js:6765`). Server kirjutab tühistuse enne kirja (6766–6769), nii et 5xx võib tulla pärast tühistamist;
- seepärast laetakse iga vastuse järel peale 401 lisaandmed, ka võrguta ja 5xx korral. Kui soov on siis tühistatud, sulgub vestlus nagu pärast õnnestumist. See katab kadunud vastuse, 5xx-i ja teise pereliikme tagasivõtmise. Meelde ei jäeta midagi. 200 korral on soov lisaandmetes kohe tühistatud, ka siis, kui laadimine ebaõnnestub, ja vestlus sulgub laadimist ootamata;
- muidu on vea real serveri lause (400), `withdrawFail` (404, 5xx) või `netFail`. Kui ükski pärast vastust küsitud laadimine serverit ei lugenud, on rida `netFail`, sest soov võib olla juba tagasi võetud ja serveri lause oleks vale. Laadimine, mis küsiti enne vajutust, ei loe. Kui soov ei oota enam (koduhoidja kinnitas, vastas või ütles ära), kaob „Võta tagasi“ ja ekraan näitab uut olekut;
- 401: rida ei tule, rakendus logib välja;
- saatmise ja tagasivõtmise ajal on mõlemad nupud lukus ja vestlusest ei saa lahkuda (tagasi, Androidi tagasinupp, iOS-i libistus). Vajutatud nupp ütleb oma tegusõna: „Saadan…“ (`telliSending`) või „Võtan tagasi…“ (uus `app.withdrawing`, sõnade reegel 3; veebis nupp ei lukustu);
- „Saada“ on vasakul ja „Võta tagasi“ paremal nagu veebi `flex justify-between`. Kumbki on oma kahest sildist laiema laiune, nii et tegusõna ei muuda nupu laiust ega ridu. Kui kaks ühte ritta ei mahu (suur kiri), on nad üksteise all täies laiuses. Välja ruum klaviatuuri kohal arvestab mõlema nupu ja telefoni kirjasuurusega; nuppude mõõt võetakse samas kirjas, millega need joonistatakse. 320×568 ekraanil suurima kirjaga (1,65 ja üle selle) väli ja kaks nuppu klaviatuuri kohale ei mahu. Vea rea järel keritakse nupud klaviatuuri kohale tagasi.

**Puhas loogika** läheb `HomeView`-sse (`kodu.dart`): `threadMessages(r)`, `requestStatusLabel(r)`, `shortName`, `formatMsgTime`, `canReplyTo`, `canWithdraw` ja `partnerDot(category)`. `homeErrText(data, status, lang, t, fallback)` on `kodu.dart`-is `minu.html errText`-i ja `failText`-i koopia.

**Ühised juhtumid.** `kodu-next.json` saab iga vaate kohta `threads`: iga lisaandmete soovi vestlus, nagu veebi mall selle näitab (eyebrow, pealkiri, andmeread, sõnumid nime, aja ja kastiga, vorm, „Võta tagasi“, vihje). Veebi poolt kirjutab need `kodu-kopia.test.js` malli avaldistest `viewRequest`-iga. Uued kodud:
- igas olekus soovid (`requested`, `confirmed`, `completed`, `answered`, `declined` koos `not_covered`-iga ja ilma, `cancelled`);
- sõnumitega ja ilma (`note` ning `providerMessage` iga nelja ajaväljaga), peidetud koduhoidjaga („SUKODA“), pika ettevõtte nimega („Arco Vara järelteenindus · tehnik“);
- kategooriad koristus, garantii, meister ja kaks väljaspool neid;
- sõnum möödunud aastast ja täna (aasta `auto`), sõnum ilma ajata ja tühja tekstiga sõnum, sõnum kesköö lähedal Tallinna ja New Yorgi kodus, soov ilma teenuse nimeta.
Põrandad (assert testis nagu 6a): vestlus igas olekus ja `statusReviewed`; koduhoidja kastiga sõnum; „SUKODA“; vähemalt neli `note`-i ja `providerMessage`-i paari ajaga; `muted-light`; sõnum ilma ajata; kellad, mis erinevad tsooniti. `errors` saab 6b vastused: 409 busy, mõlemad `PROPOSAL_GONE` laused, 400 „Kirjuta sõnum“, tühistatud soov, tagasivõtmise 400, 404 `Not found`, 500 `Server error`, 429, igaüks oma tagavaraga (`proposalFailed`, `telliFailed`, `withdrawFail`), kokku vähemalt 28.

**Tekstid (6b).** Uued `home.*` võtmed, sõna-sõnalt veebist (`keeled.test.js`): `proposalFailed`, `proposalOtherPh`, `confirming`, `sentLabel`, `confirmedTime`, `priceLabel`, `accessThisTime`, `youShort`, `addMessage`, `threadPh`, `sendWord`, `telliSending`, `telliFailed`, `withdraw`, `withdrawAsk`, `withdrawFail`, `docCancel`, `errMany`, `netFail` ja kuus `status*` pluss `statusReviewed`. Üks uus `app.*` tekst: `app.withdrawing` („Võtan tagasi…“), läbi `/kirjuta` ja `/keelekontroll`.

**Veebist erineb (6b):**
- vestlus on alamekraan alamekraani pealkirjaga, mitte dialoog, ja pärast sulgemist on pere Kodul, mitte Tellis;
- „Sobib“ ütleb saatmise ajal „Kinnitan…“, laeb ka võrguta, ja rida ei tule, kui laadimine näitab visiiti;
- 5xx on kadunud vastus: kadunud vastuse järel ei saada „Saada“ sama sõnumit teist korda;
- loobumise režiim otsustatakse pärast avamise laadimist;
- keeldumise (400, 404) järel laetakse andmed;
- vana laadimine ei kirjuta saatmist üle;
- „Võta tagasi“ laeb iga vastuse järel, lukustub ja ütleb oma sõna;
- kaks kaardinuppu lähevad kitsal telefonil üksteise alla ja andmed ühte veergu, kui sõna muidu murduks.

**Veebi vead, mis koopiasse jäävad:**
- „Paku teist aega“ jätab pakkumise alles, kui pere vestluse sulgeb ja midagi ei kirjuta;
- soovi pealkiri on pärast saatmist tellimuse keeles (`langOf(order)`), mitte lehe keeles, kuni lisaandmed uuesti laetakse. Ka serveri laused tulevad tellimuse keeles, mis on tavaliselt viimati valitud keel (6150–6156);
- tagasivõtmise 400 ütleb „See aeg on juba kinnitatud…“ ka vastatud ja tagasi lükatud soovile (`haldus.js:6765`);
- „Saada“ on lubatud ühe märgiga, server tahab kahte (6736).

**Testid (6b):**
- `kodu-kopia.test.js` ja `kodu_test.dart`: vestlused ja vastused samadel juhtumitel.
- `home_state_test.dart`:
  - „Sobib“: iga vastus laeb (200, 409 busy, `PROPOSAL_GONE`, 429, 500, võrguta), 401 ei lae. Kui 500 või võrguta järel laadimine näitab visiiti, rida ei tule. Kui ka laadimine kukub, jääb `netFail`. Lukk kestab lisaandmete vastuseni, üks POST vajutuse kohta;
  - saatmine:
    - 200 liitub ja kaart muutub; `declineProposal` ainult režiimis;
    - 400 tühistatud → laadimine ja vorm kaob; 429 → `errMany`;
    - kadunud vastus võrguta ja 500 juures: kohene laadimine leiab sõnumi → teist POST-i ei ole; laadimine ei leia → rida, järgmine vajutus laeb enne ja saadab; laadimine kukub → järgmine vajutus laadimiseta ei saada;
    - muudetud tekst saadetakse;
    - tühikud ja üle 1500 UTF-16 ühiku (emoji) võrreldakse `serverText`-iga;
    - liitmine käiva laadimise ajal → vana vastus ei kirjuta üle ja laadimine kordub;
  - tagasivõtmine: 200, 500 või võrguta ja tühistatud → sulgub ilma reata; 400 teise pereliikme järel → sulgub; 400 kinnitatud → rida; 500, 404 ootel → `withdrawFail`; võrguta ootel → `netFail`; 401 → mitte midagi.
- `screens_test.dart`, grupp Kodu: pakkumise kaks nuppu ja „Kinnitan…“, vea rida kaardi kohal ja selle kadumine, võrguta „Sobib“, „Paku teist aega“ loobumisega, vahepeal võetud pakkumine tavalise sõnumina, vestlus igas olekus, sõnumite kast, vorm puhkab tühjana, „Saadan…“ ja lukk lahkumisel, „Võta tagasi“ küsimusega ja „Võtan tagasi…“, 401 saatmise ajal sulgeb vestluse ilma reata, „Saada“ klaviatuuri kohal (320×568, vene keel).
- `row_words_test.dart` telefoni fontidega (nagu 5a ja 5c): kaardi nupud koos „Kinnitan…“-ga ja vestluse nupud 320 ja 390 px juures et, en, ru ja es keeles, ükski sõna ei murdu; nupud kõrvuti või üksteise all ja andmed ühes või kahes veerus nagu ülal öeldud. Testifondi ruudud on Interist laiemad, nii et `screens_test` seda ei ütle.
- Ülevoolu maatriks: pakkumise kaart ja vestlus 320 ja 390 px juures nelja keelega.

**Kontroll (6b)** emulaatoris. Emulaatori koopias salvestab kiri end `mail` kogusse, nii et kirjade arvu saab lugeda. 5xx pärast kirjutamist on kontrollitud testides. Iga sammu eel ja järel vaadatakse soovi `status`, `proposal`, `messages` arvu, `bookingId`, `cancelledAt`, kodu broneeringuid ja `mail` kogu:
- kodu pakkumise ja koduhoidja sõnumiga: „Sobib“ → üks uus visiit, soov `confirmed`, üks kiri koduhoidjale, rida ei tule, kaardil on visiit; teine POST `curl`-iga annab 200 ja teist visiiti ei tee;
- teine pakkumine: „Paku teist aega“ ja sõnum → üks sõnum juures, pakkumine kadunud, staatus `requested`, üks kiri, väli tühi;
- vastatud küsimus: „Ava vastus“ ja vastus → staatus `requested`;
- ootel soov: puhverserveri lõige sõnumil (vastus kaob) → kohene laadimine leiab sõnumi, väli tühjeneb, üks sõnum ja üks kiri; lõige tagasivõtmisel → vestlus sulgub ilma reata, `cancelled`, üks kiri;
- 320 px, et, en, ru ja es: pakkumise kaart, vestlus, andmed ja klaviatuur.
Päris kirjad ja teated on Marko käik demokontoga.

**Failid (6b):** `mobile/lib/home/{kodu,home_state,kodu_screen}.dart`, uus `mobile/lib/home/thread_screen.dart`, `mobile/lib/theme.dart` (`mutedLight`), `mobile/lib/widgets.dart` (`PArea.scrollPadding`), `mobile/assets/texts.json`, testid (`home_state_test`, `kodu_test`, `screens_test`, `row_words_test`) ja `kodu-next.json`, `kodu-kopia.test.js`, see plaan.

**Küsimused Markole (6b), soovitus esimesena:**
1. Kas vestlus on alamekraan „‹ Kodu“ ja pärast sulgemist jääb pere Kodule? Soovitus: jah. Veebis jääb pere pärast sulgemist Telli vahekaardile, mida rakenduses enne lõiku 7 ei ole.
2. Kas sobib, et 6b-s avanevad rakenduses ainult Kodu kaardi soovid? Tuleva visiidiga kodu vastused ja ootel soovid ning soov, kuhu „Kirjuta soovi juurde“ pärast `PROPOSAL_GONE`-i juhatab, tulevad lõiguga 7. Soovitus: jah, pered rakendust enne lõiku 9 ei näe. Teine võimalus on link „Ava“ selle rea all (`home.openIt`, uut teksti ei ole).
3. Kas „Sobib“-i, sõnumi ja tagasivõtmise päris kirjad ja teated kontrollib Marko sukoda.ee demokodus: koduhoidja postkastis üks kiri iga tegevuse kohta? Soovitus: jah.
5. „Sobib“ saadab ainult soovi id. Kui koduhoidja muudab pakkumist ajal, mil pere kaart on lahti (alla minuti, taustalaadimist pole), teeb server visiidi muudetud aja ja hinnaga. Veebis on sama. Kas server peaks võtma vastu ainult kaardil näidatud pakkumise: rakendus ja veeb saadavad `proposal.startAt` ja server vastab `PROPOSAL_GONE`, kui see on muutunud? Soovitus: jah, eraldi serveri ja veebi muudatusena, sest 6b serverit ei muuda.
4. Veebil on samad vead, mida rakendus väldib: sõnum läheb pärast 5xx-i või kadunud vastust teist korda, „Aega ei saanud kinnitada“ seisab tehtud visiidi kohal, kadunud tagasivõtmise järel tuleb vale lause, vana laadimine kustutab saadetud sõnumi. Kas parandada need hiljem eraldi veebimuudatusena? Soovitus: jah, pärast 6b-d; veebimuudatus ja selle deploy on Marko otsus.

### Osa 6c: „Muuda aega“

**Standard (6c).** Tänu sellele ei pea pere enam brauserit avama, et küsida tulevale visiidile uut aega. Koduhoidja kinnitab uue aja oma töölaual (lõik 3). Seni näitab Kodu kaarti „Uus aeg on kinnitamisel“ (6a).

**Mis veebist tuleb.** `minu.html changeTime(booking)` (`1559–1562`) avab ühe kahest dialoogist:
- `openPropose` (`1520–1557`, dialoog `2572–2610`): uue aja soov koduhoidjale, `POST /api/me/requests/reschedule`. Seda teed kasutab iga päris kodu;
- `openReschedule` (`1690–1840`): cal.com-i vaba aja kalender ja otse ümberpanek (`GET /api/slots`, `POST /api/me/reschedule`). See avaneb ainult siis, kui on `booking.hasCal` või tellimus algab `demo-`-ga. Päris kodudes cal.com-i visiite ei ole. Marko otsustas 30.11.2026 otse ümberpaneku eemaldada (`docs/plaanid/2026-11-30-vana-tellimisvoog-arhiivi.md`, lõik 4). **Rakendus seda teed ei ehita:** „Muuda aega“ avab alati uue aja soovi, ka cal.com-i visiidil, ja server vabastab ka cal.com-i aja (`haldus.js:2029`). Demokodu saab arhiivi plaani järgi koduhoidja. Seni vastab server demokodu soovile 400 „Sellel visiidil ei ole veel koduhoidjat…“ (`haldus.js:6668`) ja rakendus näitab seda lauset.

**Kust avaneb.** Kahest kohast nagu veebis, lisaks Kodu kaardi teest:
- visiidikaardi alumine nupp „Muuda aega“, `PGo2` täies laiuses (`minu.html:2211`, `p-go-2 is-wide mt-5`), väikese nupu vahe ja reavahega, nii et suure kirjaga kahele reale murdunud silt ei puuduta nupu serva. 6a-s on see peidus. Kaardi tekst on `MergeSemantics`-is, nupp on selle kõrval samal lehel, nii et ekraanilugeja kuuleb eraldi nuppu. Nupp kustutab „Sobib“-i vea rea nagu veebi `runNext` (`minu.html:80`);
- Kodu kaart `kind: 'visit'` ilma `pending`-ita: `_action` saab sama tee. Rakendus seda kaarti ei näita, sest selle asemel on visiidikaart (`nextShown`);
- Ajad: iga tuleva visiidi rea paremas servas link „Muuda aega“ (`minu.html:2288`, `p-link shrink-0`). Rida on `Row`, kus tekstid on `Expanded` ja link oma laiusega ning esimesed read on ühel alusjoonel. Kui hind („Koristus · 60 €“) lingi kõrvale tervena ei mahu või päev vajaks seal üle kahe rea (vene ja hispaania keel 320 px juures, pikk teenus, suur või paks kiri), on link sõnade all. Siis hind ei katke ja ükski sõna ei murdu. Sõnade all on hinnareal kogu rea laius ja see lõpeb nagu veebi `truncate`, kui ka sellest ei piisa;
- vestluse „Muuda aega“ (`minu.html:2537`) jääb ära, sest veebis see ei ilmu kunagi: `/api/me` broneeringutel pole `requestId`-d (lõigud 5–9, „Veebi vead“).

**Ekraan** (`mobile/lib/home/new_time_screen.dart`, uus) on alamekraan nagu Ajad ja vestlus (`portal-html.mdc` reegel 5: rohkem kui üks väli):
- üleval on „‹ Kodu“ või „‹ Ajad“, sõltuvalt sellest, kust ekraan avati;
- pealkiri on `proposeTitle` (`Txt.subTitle`);
- selle all on rida: `whenLine(scheduledAt)` mustas, `dropsAway` hallis, esimene täht suur.
- Visiit loetakse iga kord id järgi `home.view.bookings`-ist ja selle puudumisel ekraani koopiast (6b `_last`). Kui koduhoidja vahepeal aega muutis, näitab rida uut aega.
- Väljad:
  - `newDay`: `PSelect`. Väärtus on valitud kalendripäev, vormindatud nagu töölaual `formatRecord`-iga keskpäeval UTC järgi, mitte kodu vööndis keskööl. Kodu vööndis näitaks Aucklandi (UTC+13) kodu järgmist päeva. „See aasta“ on kodu aasta, ka New Yorgi vana-aasta õhtul. Puudutus avab `showDatePicker`-i. `firstDate` on `minRequestDate`, kodu tänane päev + 1. `lastDate` on `shiftDateString(min, 730)`: see on rakenduse kalendri piir nagu töölaual, serveris piiri pole;
  - `orderTime`: `PSelect`, väärtus `HH:MM`. Puudutus avab `showTimePicker`-i 24 tunni kellaga igas keeles (`portal-html.mdc` „Times HH:MM … in every language“). Builder seab `MediaQuery.copyWith(alwaysUse24HourFormat: true)`, sest inglise `Locale('en')` annaks AM/PM (`main.dart:91`);
  - mõlemal dialoogil on rakenduse sõnad: pealkiri `newDay` või `orderTime`, „Loobu“ (`docCancel`) ja „Valmis“ (`desk.doneClose`). Materiali „Tühista“ loeks nagu visiidi tühistamine (sõnade reegel 2) ja „Valige“ pole sina-vorm. Inglise keeles on dialoogi keel `en_GB`, nii et päev on „15 December“ ja nädal algab esmaspäevast. Värvid tulevad `sukodaTheme`-st (valge, must, kreem). See muudab ka töölaua kuupäevadialoogi lillast valgeks;
  - `noteLabel`: `PField`, `maxLength` 300, vihje `proposeNotePh`, `scrollPadding` nii, et „Saada“ jääb klaviatuuri kohale (6b reegel).
- Väljad on alguses täidetud nagu `openPropose`-is (`minu.html:1528–1529`):
  - päev on visiidi päev, kui see on `minRequestDate` või hiljem, muidu `minRequestDate`;
  - kellaaeg on visiidi kellaaeg kodu vööndis.
- Nupud on nagu veebis (`minu.html:2603–2604`): `PGo` „Saada“ `Expanded` (`p-go is-sm flex-1`) ja `PGo2` „Loobu“ oma sildi laiusega.
  - Saatmise ajal ütleb „Saada“ „Saadan…“ ja nupp on mõlema sildi laiema laiune, nii et selle laius ei muutu (sõnade reegel 3).
  - Kui nupud ühte ritta ei mahu, on nad üksteise all täies laiuses (6b `_ThreadButtons` reegel).
- Saatmise ajal on lukus „Loobu“, tagasi-link, süsteemi tagasi (`PopScope`) ja väljad (`onTap: null`). Veeb neid ei lukusta. Kui kinnitus on ees, on tagasi kohe vaba, ka siis, kui laadimine pärast seda venib.

**Saatmine** (`HomeState.askNewTime(b, date, time, note)`):
- `POST /api/me/requests/reschedule {bookingId, preferredDate, preferredTime, note}`. Märkus läheb trimmituna, lõigatud 500 UTF-16 ühiku juurest ja ilma poole emojita (6b `_whole`).
- Server (`haldus.js:6654–6724`) teeb järjest kolm asja:
  1. kirjutab soovi;
  2. tühistab kohe senise visiidi (`releaseVisitForNewTime`);
  3. saadab kirjad pere iga saajale ja saatjale (`resolveRequestRecipients`) ja pere veebi push-teate (`notifyRequest` → `deliverMailPush`), koduhoidjale kirja ja push-teate.
  Teist avatud soovi samale visiidile järjestikune kordus ei tee, sellele tuleb vastus 409 „Sa oled sellele visiidile juba uut aega küsinud…“.
- **200:** vastuse `request` (`type: 'reschedule'`, `targetBookingId`) läheb lisaandmete algusse (`HomeState.addRequest`, loeb `_merges`-i nagu `mergeRequest`). Siis tuleb `reload()`. Nii peidab Kodu visiidi (`pendingRescheduleIds`) ja näitab kaarti „Uus aeg on kinnitamisel“ ka siis, kui laadimine ebaõnnestub.
  - Ekraan näitab kohe kinnitust nagu veeb: aktsendivärvi ring 64 px valge linnukesega (`minu.html:2575`), `doneRequest` ja `proposeQuiet`. `DoneMark` saab värvi ja suuruse parameetri.
  - 2,5 sekundi taimer algab pärast laadimist nagu veebis (`minu.html:1550–1552`) ja sulgeb ekraani ainult siis, kui see on veel pealmine (`ModalRoute.isCurrent`). Taimer tühistatakse `dispose`-is. Tagasi sulgeb ekraani kohe.
- **Kadunud vastus** (võrguta või 5xx): lisaandmed laetakse värskelt (`_extrasFresh`, 6b muster: taustalt naasmise laadimine ei jäta vanu andmeid).
  - Kui pärast vastust loetud lisaandmetes on `reschedule` soov selle visiidi `targetBookingId`-ga, saadetud `preferredDate` ja `preferredTime`-ga ning olekuga `requested`, tuleb sama kinnitus. Siis laetakse ka `/api/me`. Varasem soov, mis viidi täide samale ajale (`completed`), ei loe: visiit on jälle sellel ajal ja uus soov jõudmata. Enne vajutust loetud lisaandmed ei loe.
  - Kui kontroll ei saanud serverit lugeda, on rida `netFail`.
  - Muidu on rida võrguta korral `netFail` ja 5xx korral `telliFailed`.
- **400** (päev möödas, visiit tehtud või tühistatud, koduhoidjat pole), **404**, **409**: serveri lause (`homeErrText`) ja `reload()`, et Kodu ja Ajad näitaksid seisu. 404 „Booking not found“ on tehniline, nii et selle asemel on `telliFailed`; `reload()` näitab, et visiiti enam pole.
- **429:** `errMany`. **401:** logib välja (`Api.onUnauthorized`), rida ei tule.
- Väljadele kirjutatu jääb alles. Uus vajutus kustutab rea.

**Puhas loogika** (`mobile/lib/home/kodu.dart`, `HomeView`): `minRequestDate`, `newTimeStart(b)` → `(date, time)` ja `newTimeLine(b)` (`whenLine` + `dropsAway`).
- Ühised juhtumid kirjutab veebi enda `openPropose` ja `minRequestDate`. `kodu-kopia.test.js` lisab igale tulevale visiidile `newTime: {date, time, line}` ja vaatele `newTimeMin`.
- Põrandad:
  - visiit, mis on varem kui `minRequestDate`, nii et päev on `minRequestDate`;
  - visiit New Yorgi kodus;
  - visiit kesköö lähedal;
  - suveaja visiit, mida vaadatakse talvel.

**Tekstid:** `home.proposeTitle`, `home.dropsAway`, `home.newDay`, `home.orderTime`, `home.noteLabel`, `home.proposeNotePh`, `home.doneRequest` ja `home.proposeQuiet` tulevad veebi sõnastikest sõna-sõnalt (`keeled.test.js`). Uusi `app.*` tekste pole, seega `/keelekontroll` jääb vahele.

**Veebist erineb (6c):**
- cal.com-i kalendrit ega demokodu otse ümberpanekut pole (vt üleval);
- kadunud vastuse järel kontrollib rakendus, kas just see soov jõudis kohale. Veeb näitab „Saatmine ei õnnestunud“ ka siis, kui soov jõudis, ja kordusele tuleb 409;
- 200 järel lisab rakendus soovi kohe lisaandmetesse ja laeb ka `/api/me`. Veeb laeb ainult lisaandmed;
- saatmise ajal on väljad, „Loobu“ ja tagasi lukus. Veebis on X ja Escape vabad;
- kellaaja valik on telefoni kell, 24 tunni kellaga ka inglise keeles. Veebi `<input type="time">` näitab inglise brauseris AM/PM-i;
- päeva valikul on piir 730 päeva.
- kui veateade on ees, mahub 320×568 ekraanil vene keeles klaviatuuri kohale „Saada“, aga mitte „Loobu“: väli, neljarealine lause ja kaks üksteise all olevat nuppu on kõrgemad kui 308 px;
- suure kirjaga (160 % ja üle) murdub alamekraanide pealkiri 320 px juures sõna sees („Предложи-ть“). See on kogu rakenduse muster (`Txt.subTitle`), mitte 6c oma;
- Materiali 24 tunni kell joonistab valitud tunni keskele väikese täpi, kui osuti nurk jääb tema arvates kahe numbri vahele („1•7“). See on Flutteri oma ja on ka vaikimisi teemaga;
- töölaua kuupäevadialoogides olid Materiali sõnad „Tühista“ ja „Valige kuupäev“. Parandatud 23.12.2026: kõik kuupäevad valitakse ühe dialoogiga (`pickVisitDate`) ja rakenduse enda sõnadega.

**Veebi ja serveri vead, mida rakendus kaasa ei võta**, vaid näitab Markole (küsimused 1–2):
- visiidile, mis on juba alanud, saab uut aega küsida, kui ekraan jäi lahti üle algusaja. `visitCanMove` vaatab ainult staatust (`haldus-core.js:543–547`);
- „üks avatud soov visiidi kohta“ on päring ja siis `add` (`haldus.js:6679–6714`), mitte tehing. Kaks üheaegset saatmist võivad teha kaks soovi ja kaks kirja. Kui 5xx tuleb pärast vabastamist ja enne kirju, ei saa koduhoidja kirja ega teadet, kuigi soov on olemas. Teistpidi: kui lisaandmete päring jõuab serverisse soovi kirjutamise ja vabastamise vahele, vabastab `releaseOpenReschedules` visiidi ja saadab koduhoidjale kirja, ja käsitleja saadab teise kirja ja teate, sest ta ei vaata `releaseVisitForNewTime` vastust (aken on üks Firestore'i kirjutus, sama on veebis).

**Testid:**
- Dart, olek: `askNewTime`.
  - Iga vastus: 200 (ka siis, kui laadimine ebaõnnestub), 400, 404, 409, 429 ja 401.
  - Kadunud vastus: 500 leitud ja leidmata, võrguta leitud ja leidmata, kontroll ebaõnnestub, taustalaadimine võtab üle, teise pereliikme sama visiidi soov teise päevaga.
  - Saadetud keha on täpselt veebi oma, märkus on lõigatud 500 ühiku juurest.
- Dart, ekraan:
  - väljad on täidetud nagu veebis;
  - varaseim päev on homme;
  - valitud päev on sama kalendripäev New Yorgi ja Aucklandi kodus ning aasta on kodu aasta ka aastavahetusel;
  - kuupäeva ja kella dialoogil on oma sõnad („Uus päev“, „Kellaaeg“, „Loobu“, „Valmis“; mitte „Tühista“ ega „Valige“), inglise keeles „15 December“ ja nädal esmaspäevast, ja värvid on SUKODA toonid;
  - inglise kellas pole AM/PM-i;
  - „Saadan…“ lukustab „Loobu“, tagasi ja väljad;
  - kinnitus sulgub 2,5 s pärast, aga tagasi 1 s juures jätab Ajad alles;
  - viga hoiab kirjutatu;
  - visiidikaardi nupp on ekraanilugejale eraldi nupp;
  - Aegade link ja tagasi-lingi nimi;
  - klaviatuur 320×568 vene keeles.
- Päris fondiga (`row_words_test.dart`): pealkiri, nupud ja Aegade rea link mahuvad 320 ja 390 px juures nelja keelega tervete sõnadena.
- node: `kodu-kopia.test.js` põrandad uutele juhtumitele.

**Kontroll emulaatoris:**
- „Muuda aega“ visiidikaardilt:
  - Firestore'is on soov ja tühistatud visiit;
  - kirju on üks igale pere saajale, üks koduhoidjale;
  - Kodu näitab „Uus aeg on kinnitamisel“.
- Proksi lõikab vastuse: kinnitus tuleb ikkagi ja teist soovi ei teki.
- 320 px laiusel et, en (24 tunni kell), ru ja es.

**Failid:**
- `mobile/lib/home/{home_state,kodu,kodu_screen,new_time_screen}.dart`, `mobile/lib/widgets.dart` (`DoneMark`);
- `mobile/assets/texts.json`;
- `mobile/test/{home_state,kodu,screens,row_words}_test.dart`;
- `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`;
- see plaan, kus rida 1602 muutub: cal.com-i ümberpanek jääb välja.

**Küsimused Markole (6c):**
1. Kas server peaks keelduma uue aja soovist visiidile, mis on juba alanud (`scheduledAt <= now`), olemasoleva lausega „Seda visiiti ei saa enam muuta…“? Soovitus: jah, eraldi serverimuudatusena koos 6b küsimusega 5.
2. Kas „üks avatud soov visiidi kohta“ peaks olema tehing, kas koduhoidja peaks saama kirja ka siis, kui server kukkus pärast vabastamist, ja kas käsitleja peaks jätma oma kirja ja teate saatmata, kui `releaseVisitForNewTime` ütleb, et visiit oli juba vabastatud? Soovitus: jah, sama serverimuudatusena. Praegu juhtub see ainult üheaegsete saatmiste või serveri vea korral.

### Osa 6d: tagasiside, „Kirjuta {nimi}“ ja „Viimane visiit“

**Standard (6d).** Tänu sellele ei pea pere enam veebi avama, et koduhoidjale kirjutada või visiidi kohta tagasisidet jätta.

**Mida veeb teeb (allikas).** `openVisitFeedback(visit)` (`minu.html:723–737`) avab tellimise dialoogi teenusega `cleaning-note` (`haldus-core.js:460`, `kind: 'question'`). Dialoogis on ainult sõnumi väli. `submitRequest` (`minu.html:1449–1480`) saadab `POST /api/me/requests` (`haldus.js:6451–6651`). Rakendus teeb sellest lükatud ekraani nagu 6b vestluse, sest klaviatuur katab dialoogi. Ekraanil ei ole „Loobu“: `PBack` ja süsteemi „tagasi“ sulgevad selle.

**Kodu (6d).** Kaks lehte tulevad järgmise asja kaardi (või visiidikaardi) järel ning enne lisaandmete vea rida ja „Ava kalender“-it, 14 px vahega (`minu.html:2227–2241`).
- **„Viimane visiit“**, kui `lastVisit` on olemas ja kaart ei ole `loading`. Veebis pole siin `hasCleaner` kontrolli, rakenduses samuti mitte (küsimus 1).
  - `PSheet`, vahed 20/16 px, `Eyebrow(lastVisitLabel)`.
  - Rida 14 px: `listDate + ' · ' + feedbackShort`. Ilma kuupäevata on rida „ · Jäta tagasiside“ nagu veebis.
  - `completedNote` 14 px tuhmilt ja täies pikkuses.
  - `Icons24.chevRight` 20 px tuhmilt.
  - Puudutus avab ekraani selle visiidiga.
- **„Kirjuta {nimi}“**, kui `cleanerFirst(homeVisit())` ei ole tühi ja kaart ei ole `loading`. `cleanerFirst` võtab nime ka `order.provider.name`-ist.
  - Leht on vähemalt 64 px kõrge, sest suur kiri ja vene tekst murduvad.
  - `Icons24.wishes` 20 px (veebi sama jutumull), `writeTo` 16 px w500 ja nool.
  - `{name}` = `cleanerTo()`.
  - Puudutus avab ekraani ilma visiidita.
- Kumbki leht on ekraanilugejale üks nupp (`MergeSemantics`, `button: true`). Ikoon ja nool on talle peidus.

**Ajad (6d).**
- Tehtud visiidi real on link `leaveFeedback` („Tagasiside“, „Feedback“, „Отзыв“, „Comentar“; `minu.html:2303`), kui visiit ei ole tühistatud ja `hasCleaner` on tõene.
- Rida jääb tehtud rea kujuks: päev 14 px, „mida tehti · hind“ 14 px tuhmilt ühel real, märkus 12 px, 12 px vertikaalne vahe.
- `_UpcomingRow` ei muutu. Lingi koha otsus läheb ühte funktsiooni, mida mõlemad read kutsuvad oma päeva stiiliga. Link läheb sõnade alla, kui „mida tehti · hind“ selle kõrvale tervena ei mahu või päev vajaks üle kahe rea. Märkus murdub sõnade veerus.
- Ilma lingita rida jääb nagu praegu.
- Link avab ekraani selle visiidiga, `back: 'home.tabCalendar'`.

**Ekraan** (`mobile/lib/home/note_screen.dart`, uus), `openNote(context, state, home, visit, {required back})`:
- `PBack` nimetab ekraani, kust tuldi („Kodu“ või „Ajad“).
- Silt `nounMessage`. Kui `showProvider` ja `partnerNameFor('cleaning')` ei ole tühi, siis lisaks „ · {shortName}“.
- Pealkiri `Txt.subTitle`: visiidiga `feedbackTitle`, ilma `cleanerMsgTitle`. Pealkirja ja kirjelduse vahel on 24 px nagu veebi päise `mb-6`.
- Selgitus `Txt.quiet`. Kui visiidil on `scheduledAt`: `feedbackVisitRef` (`{date}` = `listDate`) + „. “ + `feedbackLead`. Muidu ainult `feedbackLead`.
- Kui `isOrderable('cleaning')` on väär (lisaandmete `categories` sees `cleaning.orderable === false`, st kodul pole koduhoidjat): `notOrderable` kreemil kastis.
- `Labelled(noteMessage)` ja `PArea`: 4 rida, `maxLength` 500, vihje `phCleaningNote`.
- `ErrLine` ja jalarida `Txt.small` tuhmilt: `footCleaner`, ilma koduhoidjata `footInterest`.
- Üks `PGo` täies laiuses:
  - `sendNoun`, kus `{noun}` = `t('home.nounMessage')` väiketähtedega: „Saada sõnum“, „Send the message“, „Отправить“, „Enviar mensaje“ (`minu.html:2509`);
  - ilma koduhoidjata `wantThis`;
  - saatmise ajal `telliSending`;
  - lukus, kuni trimmitud tekst on alla 5 märgi, rakenduses ka ilma koduhoidjata (küsimus 1).
- Saatmise ajal on lukus nupp, `PBack` ja süsteemi tagasi (`PopScope`). Ka väli puhkab (`IgnorePointer`), sest kinnitus asendab vormi ja vahepeal kirjutatu läheks kaduma (/review leid; 6b vestlus jääb ekraanile, seal jääb väli lahti). Keeldumise järel saab välja jälle muuta.
- `PGo` lai nupp on vähemalt 56 px kõrge (`.p-go`), mitte täpselt 56 px. Kui telefoni suur kiri murrab sildi kahele reale, läheb nupp kõrgemaks ja teine rida ei jää poolikuks (/review leid: 320 px laiusel ×1,8 kirjaga „Send the message“ ja „Хочу эту услугу“, ×1,94 kirjaga ka „Saada sõnum“). Üherealine nupp jääb samaks. Muudatus kehtib kõigis rakenduse laiades nuppudes.
- Klaviatuuri kohal püsib „Saada“ nagu 6c-s: välja `scrollPadding` arvestab kursori all olevat kolme rida, veateadet, jalarida ja nuppu, nagu need on joonistatud (paks ja suur kiri).
  - See ruum ei ole kunagi suurem kui klaviatuuri kohal olev ruum miinus kursori rida ja 24 px. Muidu keriks Flutter kirjutatava rea ekraani ülaserva taha (/review leid). Kirjutatav rida jääb klaviatuuri kohale igas suuruses kuni ×1,94, paksu kirjaga ja ka pärast ridade kustutamist (`row_words_test`).
  - Piir: kus kõik ei mahu, jõuab nupuni kerides nagu 6b-s. Klaviatuuri kohal püsib nupp:
    - väikseimal telefonil (320×568, klaviatuuri kohal 308 px) tavalise kirjaga ilma keeldumise reata;
    - 390×844 telefonil keeldumise reaga kuni ×1,35, ka paksu kirjaga.
  - 6b vestluse ja 6c uue aja väljal on sama piiramata ruum. See on eraldi parandus.

**Kinnitus** (`minu.html:2406–2419`):
- `DoneMark.home()` ja pealkiri `doneFeedback`: `Txt.cardTitle`, keskel, `liveRegion`, nagu 6c-s.
- Rida `feedbackTitle` või `cleanerMsgTitle`, siis `noteDoneBody`, mõlemad keskel ja tuhmilt.
- Nupud on keskel üksteise all ja oma laiusega (veebi `flex-col items-center is-sm`):
  - „Ava“ (`openIt`, `PGo small`), kui soov on teada;
  - „Selge“ (`gotIt`): `PGo2 small`, ilma „Ava“-ta `PGo small`.
- Ekraan ise ei sulgu. „Selge“, `PBack` ja süsteemi tagasi sulgevad selle.

**„Ava“.**
- `openThread` saab `back` parameetri nagu `openNewTime` (vaikimisi `home.tabKodu`).
- Ekraan asendab end vestlusega (`pushReplacement`) ja annab oma `back`-i kaasa, nii et Aegadest avatud vestlus ütleb „‹ Ajad“.
- Vestlusele läheb `home.request(id) ?? vastuse request`, nii et see avaneb ka laadimata lisaandmetega.
- Teine puudutus ei ava teist vestlust.

**Saatmine** (`HomeState.sendNote(visit, text, {sent})`). Tagastab nagu `askNewTime`: tühja sõne, rea või null.
- Keha on veebi oma: `{serviceId: 'cleaning-note', preferredDate: null, timeWindow: 'any', note, access: '', urgent: false}`.
- `note` arvutatakse vajutusel üks kord ja samal kujul, nagu server selle hoiab (`str`, `haldus.js:99`):
  - visiidi `scheduledAt`-iga `'[' + recordDate + '] '` + tekst;
  - trimmitud, 500 UTF-16 ühikut, ilma poole emojita, uuesti trimmitud (`_whole(serverText(…))`).

  `recordDate` on alati aastaga ja kodu vööndis. Sama sõne läheb POST-i ja kontrolli.
- `sent(request, providerName)` kutsutakse kohe, kui soov on teada (200 või kontrollis leitud), enne laadimist.
- **200:**
  - `addRequest` paneb vastuse soovi lisaandmete algusse. Selle `serviceName` on tellimuse keeles (`haldus.js:6649`), mis on pärast keele vahetust (`/api/me/lang`) sama mis rakenduse keel; järgmine laadimine toob rakenduse keele;
  - kinnitus tuleb kohe ja siis `loadExtras()` (veeb laeb ainult lisaandmed);
  - Kodu näitab kohe ilma tuleva visiidita järgmise kaardina „Sõnum koduhoidjale“, `waitingReply` ja „Ava“ (`_waitingQuestion`), tuleva visiidiga visiidikaardil rida `alsoWaiting`.
- **401** logib välja.
- **400** (kodu ei ole aktiivne, „Kirjuta oma küsimus“) ja **429** (viis vastuseta soovi) näitavad serveri lauset. See on kodu salvestatud keeles (`langOf(order)`) nagu veebis. Kiiruspiirangu „Too many requests“ annab `errMany`. 409 sellel teel ei tule. Kirjutatu jääb väljale ja laadimist ei ole.
- **Kadunud vastus** (võrguta või ≥ 500). Server kordust ei tunne: kordus teeb teise soovi ja saadab perele, koduhoidjale ja SUKODA-le teised kirjad.
  - Enne POST-i jätab rakendus meelde lisaandmetes olevate `cleaning-note` soovide id-d.
  - Pärast kadunud vastust loeb ta lisaandmed värskelt (`_extrasFresh`). Saadetud on `cleaning-note` soov, mille `note` on sama ja mida enne vajutust polnud. Olekut ei vaadata, sest koduhoidja kirjalik vastus teeb küsimusest kohe `answered`-i (`haldus.js:5303`).
  - Leitud soov annab kinnituse ja „Ava“ avab selle.
  - Kui soovi ei leitud, jätab `HomeState` kahtluse nagu 6b `_sendDoubt`: saadetud `note` ja id-de hulk. Kahtlus jääb ka siis, kui lugeda sai ja soovi polnud, sest POST võib serverisse jõuda hiljem. Kui lugeda ei saanud, tuleb `netFail`.
    - Sama `note`-iga järgmine „Saada“ (ka ekraani uuesti avades) loeb enne lisaandmed. Kui soov on seal, tuleb kinnitus ilma POST-ita. Kui lugeda jälle ei saa, tuleb `netFail` ja POST-i ei ole. Kui soovi pole, läheb üks POST.
    - Muudetud tekst saadetakse. Edu kustutab ainult oma teksti kahtluse nagu 6b-s: varem kadunud tekst, uuesti kirjutatuna, kontrollitakse ikka enne.
  - Kui lisad pole vajutuse ajal veel loetud, loetakse need enne saatmist (ei õnnestu → „Ühendus katkes“). Muidu oleks „enne olnud sõnumid“ tühi ja kadunud vastuse järel loetaks vanem sama tekstiga sõnum selleks (/review leid).
  - Piirid:
    - Serveril ei ole kordusvõtit. Kui POST jõuab serverisse alles pärast seda, kui ka järgmise vajutuse kontroll on lisad lugenud (rakenduse ooteaeg on 45 s), tuleb teine soov. Selle sulgeks ainult serveri kordusvõti, aga server selles lõigus ei muutu.
    - Kahtlus on seotud saadetava tekstiga, kuupäeva sildi keel kaasa arvatud. Kui keel vahetub kadunud vastuse ja kordamise vahel, kontrollita enne ei tehta. Kodu näitab siis aga juba ootel sõnumit.
  - Kontrollis leitud soovi korral serveri `providerName`-i ei ole, nii et kinnitus ütleb nimeta „Küsimus on kirjas. Vastus tuleb siia.“ (`questionIn`), nagu veeb.
  - Muidu tuleb `netFail` (võrguta või kontroll ei saanud lugeda) või `telliFailed` (5xx ja kontroll luges).

**Puhas loogika** (`kodu.dart`, `HomeView`), mida `kodu_test.dart` võrdleb fikstuuriga:
- `cleanerTo()`;
- `recordDate(v)`;
- `isOrderable('cleaning')`, `partnerNameFor('cleaning')`;
- `feedbackTitle(visit)`, `feedbackDesc(visit)`;
- `noteBody(visit, raw)`;
- `noteDoneBody(providerName)`.

**Eesti alaleütlev kääne.** `mobile/lib/et_name.dart` kopeerib `functions/lib/et-name.js`-ist `etGenitive` ja `etAllative`.
- Ühised juhtumid on `functions/test/fixtures/et-name.json`. Seal on `et-name.test.js` 57 reasisest juhtumit ja lisaks juhtumid, mida test ei proovi:
  - tüvetabeli ülejäänud nimed;
  - väike algustäht, ümbritsevad tühikud, ainult suurtähed;
  - sidekriips alguses, kaks osa;
  - -ke kahe silbiga, -kk ja -pp väljaspool tabelit, pikk täishäälik + k/t;
  - võõrnimed (Mary, John, Zoë);
  - kirillitsas nimi „Ольга“. See on veebi viga, aga mõlemad pooled annavad sama.
- `et-name.test.js` reasisesed juhtumid ja avaliku koopia baidivõrdlus jäävad. Juurde tuleb üks test, mis loeb fikstuuri (põrand ≥ 80).
- `mobile/test/et_name_test.dart` loeb sama faili.
- `cleanerTo` käänab ainult eesti keeles.

**Tekstid.** Uued `home.*` võtmed tulevad sõna-sõnalt veebist (`dict.js`, `kodu.js`) eesti, inglise, vene ja hispaania keeles:
- `feedbackTitle`, `cleanerMsgTitle`, `feedbackLead`, `feedbackVisitRef`, `doneFeedback`;
- `phCleaningNote`, `noteMessage`, `nounMessage`, `gotIt`, `sendNoun`, `footCleaner`, `notOrderable`, `wantThis`, `footInterest`;
- `lastVisitLabel`, `feedbackShort`, `writeTo`, `leaveFeedback`, `questionNamed`, `questionIn`.

Neid valvab `keeled.test.js`. Uusi `app.*` tekste ei ole, nii et `/keelekontroll` jääb vahele.

**Testid:**
- **Node** (`kodu-kopia.test.js`):
  - `loadPage` paneb `window.SUKODA_ET = require('../lib/et-name')`. Põrand: eesti vaates erineb `writeTo` nimi `cleanerFirst`-ist, en, ru ja es vaates ei erine.
  - `pageMethod` õpib `async` meetodit. `fetch`, `loadExtras` ja `dialogOpened` on asendatud.
  - `METHODS` saab juurde: `openVisitFeedback`, `openRequest`, `serviceById`, `requestKind`, `requestNoun`, `requestNeedsNote`, `resolveAccess`, `requestFootKey`, `isOrderable`, `partnerNameFor`, `providerFace`, `requestDoneBody`, `recordDate`, `cleanerTo` ja mida need veel kutsuvad.
  - Märgendist tulevad kaartide `x-show` ja tekst (`minu.html:2227`, `:2236`) ning tehtud rea lingi `x-show` (`:2303`).
  - Dialoogist tulevad silt koos punktiga, nupu silt, nupu lukk tekstidega '', 'abcd' ja 'abcde', jalarida, `notOrderable`, kinnituse pealkiri ja sisu.
  - `submitRequest` keha tekstidega „  Aitäh, kõik oli hea  “ ja 500 märki. Lõige langeb sõna sisse, sest veeb jätab poole emoji alles ja rakendus ei jäta. Poole emoji juhtum on ainult Darti testis.
  - Põrandad:
    - Tallinna ja New Yorgi kodu;
    - visiit kodu kellaga 00:30, mil UTC päev on teine;
    - eelmise aasta visiit: `feedbackVisitRef` aastaga, silt alati aastaga;
    - tehtud visiit ilma `scheduledAt`-ita;
    - kodu ilma koduhoidjata: Kodu kaart on, Aegade linki pole, `notOrderable`;
    - `showProvider` koos partneri nimega;
    - tühistatud tehtud rida ilma lingita;
    - neli keelt.
- **`home_state_test`:**
  - keha, silt ja lõikamine;
  - 200: soov kohe, `sent` enne laadimist;
  - 400, 429, 401;
  - kadunud vastus:
    - uus soov leitud;
    - sama tekst juba enne vajutust;
    - teine tekst;
    - `answered` loeb saadetuks;
    - lugeda ei saa → `netFail`;
    - sama tekst uuesti → laeb ja leiab, teist POST-i pole;
    - sama tekst uuesti, soovi pole → üks POST;
    - muudetud tekst → POST.
- **`screens_test`:**
  - kaardid ja nende tingimused;
  - ekraan visiidiga ja ilma;
  - lukk alla 5 märgi, ka ilma koduhoidjata;
  - „Saadan…“ lukustab;
  - viga jätab teksti;
  - kinnitus, „Ava“ avab vestluse „‹ Ajad“-iga, „Selge“;
  - Kodu ootel kaart enne laadimist;
  - Ajad link;
  - 320×568 klaviatuur veateatega.
- **`row_words_test`** päris fontidega:
  - kaartide sõnad terved;
  - tehtud rea link kõrval või all;
  - nupu ja kinnituse sõnad 4 keeles, 320/390 px, suur ja paks kiri.
- **`et_name_test`:** fikstuur.

**Veebist erineb (6d):**
- 200 järel on soov kohe lisaandmetes, nii et „Ava“ avab vestluse ka enne laadimist.
- Kadunud vastuse kontroll ja kahtlus.
- Saatmise ajal on tagasi lukus.
- Lõige ei jäta poolt emojit.
- Alla viie märgi lukk kehtib ka ilma koduhoidjata (küsimus 1).
- Piir: silt (umbes 20 märki) lõikab 500-märgise sõnumi lõpu märkamatult. Flutteri `maxLength` loeb graafeeme, nii et emojidega lõige on suurem.
- Tehtud visiit ilma `scheduledAt`-ita saaks Kodu kaardil rea „ · Jäta tagasiside“ nagu veebis. Sellist visiiti andmetes ei ole, nii et kaitset ei ehitatud.

**Veebi vead Markole:**
- „Ava“ sulgeb dialoogi enne, kui `loadExtras` on lõppenud, ega ava siis midagi (`minu.html:2414`).
- Ilma koduhoidjata lubavad tekstid, et midagi ei tellita, aga SUKODA saab soovi ja pere saab kirja.
- Sildiga läheb välja ka tühi sõnum.
- Kirillitsas nimi saab eesti käände ladina lõpuga („Ольгаile“).

**Kontroll emulaatoris** (`/verify` on kohustuslik, sest saadetakse kirju):
- Kodu „Kirjuta“, „Viimane visiit“ ja Aegade „Tagasiside“:
  - Firestore'is on üks `serviceRequests` dokument (`cleaning-note`, `cleaning`, `requested`, `note` sildiga või ilma);
  - üks kiri igale pere saajale, üks koduhoidjale ja SUKODA koopia;
  - Kodu näitab ootel kaarti.
- Proksi lõikab vastuse: kinnitus tuleb, teist dokumenti ega kirja pole.
- Kodu ilma koduhoidjata: `providerId: null`, kiri läheb perele ja SUKODA-le „(suunamata)“, koduhoidjale mitte.
- 320 px et, en, ru ja es ning suur kiri.

**Failid (6d):**
- `mobile/lib/home/{kodu,kodu_screen,home_state,note_screen,thread_screen}.dart`;
- `mobile/lib/et_name.dart`;
- `mobile/assets/texts.json`;
- `mobile/test/{home_state,kodu,screens,row_words,et_name}_test.dart`;
- `functions/test/kodu-kopia.test.js` ja `functions/test/fixtures/kodu-next.json`;
- `functions/test/et-name.test.js` ja `functions/test/fixtures/et-name.json`.

Server ja veeb ei muutu.

**Küsimused Markole (6d), soovitus esimesena:**
1. **Kodu ilma koduhoidjata.** Rakenduses on „Saada“ alla viie märgi alati lukus (nii on ehitatud). Veeb lubab visiidi sildiga ka tühja sõnumi.
   - Kas „Viimane visiit“ peaks ilma koduhoidjata olema peidus nagu Aegade link?
   - Kas „Soovin seda“ ja „Ainult huvi, midagi ei tellita“ tuleks asendada, sest SUKODA saab soovi ja pere kirja?
   - Soovitus: jah, veebis ja rakenduses korraga, eraldi lõiguna. Kuni selleni kopeerib 6d veebi.
2. **Viie vastuseta soovi piir** (`haldus.js:6522`). Tagasiside, millele koduhoidja ei vasta, jääb `requested`-iks. Viis sellist blokeerivad pere koristussoovi, ja 6d teeb sõnumi saatmise lihtsamaks.
   - Kas sõnum koduhoidjale peaks piiri sisse lugema?
   - Soovitus: ei, eraldi serverimuudatusena.
3. **Pooleli tekst tagasi minnes.** Standard ütleb, et kirjutatu ei kao. Veeb, 6b, 6c ja 6d kaotavad selle.
   - Kas kirjutatu peaks jääma mällu kuni saatmiseni?
   - Soovitus: üks väike lõik teeb selle kõigile kolmele ekraanile korraga.
4. **Marko mõte (11.12.2026).** Koduhoidja märgib kodu rakenduses tehtuks ja pere saab teate „Koristus on tehtud“, nii et teab, millal koju minna. Pere jätab ühe puudutusega tagasiside („Kõik hästi“ / „Järgmine kord teisiti: …“) ja koduhoidja näeb seda järgmisel visiidil.
   - Kas see tuleb oma lõiguna?
   - Soovitus: jah, pärast lõiku 8, sest see vajab pere push-teateid (kes teate saab, on sinu otsus) ja serverit. 6d kopeerib veebi.

### Osa 7a ja 7b: Konto, Kokkulepe, Soovita, Teavitused ja Juhised

**Mida pere näeb (7a).** Konto vahekaardil on pere nimi ja aadress ning read „Kokkulepe Kristiga“, „Soovita Kristit“, „Teavitused“ (kõrval „Sees“) ja „Keel“. Iga rida avab oma ekraani „‹ Konto“-ga.
**Mida pere näeb (7b).** Konto real „Juhised koduhoidjale“ saab koduhoidjale kirja panna sissepääsu, lemmikloomad, voodipesu ja muu ning valida kodu tüübi. Kodu kaardi „Täida“ avab sama vormi.
Selle pärast ei pea pere enam veebi avama, et koduhoidjale juhiseid anda, kokkulepet vaadata, hoolduse meeldetuletusi välja lülitada või koduhoidjat sõbrale soovitada.

**Standard (7a).** Konto vahekaardil on need veebi read, mille ekraan rakenduses juba on, ja iga rida avab oma ekraani; kokkulepe, soovitamine ja meeldetuletused on rakenduses olemas.
**Standard (7b).** Kodu kaardi „Kolm asja enne esimest visiiti“ nupp „Täida“ avab kohe vormi. Kui voodipesu, sissepääs ja Eestis ka lilled on salvestatud, on Kodu kaart kohe rahulik.

Lõigus 7 on kaheksa osa (7a–7h), igaüks oma commitiga. Plaani ülevaatus jagas selle jaotise kaheks, sest koos oleks see kaks korda suurem kui 6b–6d:
- **7a:** Konto nimekiri, Kokkulepe, Soovita ja Teavitused. Juhiste rida on peidus.
- **7b:** Juhised, kodu tüübi segmendid ja Kodu „Täida“: `profileBody`, `_savedProfile` ja vorm.

Mõlemad kopeerivad veebi ja peidavad 6a eeskujul read ja nupud, mille ekraan tuleb hiljem: „Olen eemal“ (7c), „Pere“ ja „Inimesed sinu kodu juures“ (7d), „Hooldus“ (7e), Kokkuleppe „Lilled“ ja Kodu „Telli“ (7f), makse (7g), „Anna kodu üle“, „Kustuta konto“ ja kodude kaart (7h).

**Allikas.**
- Märgend: `assets/js/minu/minu.js:137–214` (Konto), `:219–242` (Kokkulepe), `:266–286` (Soovita), `:287–292` (Teavitused), `:304–337` (Juhised), alamekraani päis `:216–218`.
- Loogika: `minu.html:102` (`runNext` → `profile`), `:106–136` (`homeProfile`, `profileFields`, `profileFilled`, `homeInEstonia`, `homeTypeLabel`), `:341–344` (laadimine), `:720` `hasCleaner`, `:818` `invitableRoles`, `:1319` `maintenance`, `:1326` `providerFirstName`, `:1383–1394` `setHomeType`, `:1441–1446` `partners`, `:1588–1615` `saveHomeProfile`, `:1837–1844` `getPackageName`, `:1905–1911` `nameIn`, `:1930–1983` pealkirjad, Kokkuleppe ja Teavituste getterid, `:1986–2006` kopeerimine ja jagamine.
- Server: `functions/index.js:1272–1313` (`home-profile`), `functions/haldus.js:6130–6142` (`maintenance` → `reminders`), `:6160–6169` (`home-type`), `:6075` (`provider.inviteUrl`), `:5464–5492` (`serializeMaintenance`), `:5811–5845` (meeldetuletuste kiri).
- `homeProfile`-i kirjutajad: pere (`index.js:1272`, kirjutab terve kaardi üle), `home-type` (`haldus.js:6166`, ainult `homeType`), „Lisa klient“ (`haldus.js:3181`), töölaua kliendi muutmine (`haldus.js:4837`, ilma `homeType`-ita; ükski klient seda praegu ei saada), üleandmine (`haldus.js:6404` → `haldus-core.js:749`, koopia ilma sissepääsuta) ja konto kustutamine (`haldus-core.js:2564`, `{}`). Kaks viimast lõpetavad enne iga sessiooni, nii et rakenduse järgmine POST saab 401. Rakenduse töölaud loeb `homeProfile`-i, aga ei kirjuta.

**Konto** (`KontoTab`, `mobile/lib/home/konto_screen.dart`, asendab `shells.dart` HomeShelli kolmanda vahekaardi sisu; nagu Kodu, ainult kui `home != null`, sest pärast väljalogimist joonistub kest korra ilma koduta):
- Pealkiri `home.tabMine` (`Txt.homeTitle`).
- 20 px, `PSheet` (20 px sisu): ring 56 px kreemil, `serif(24)` initsiaal `(customerName || '?')[0]`, 16 px, nimi `sans(18, w500)` ja aadress (`customerAddress || address`) `sans(14)` tuhmilt, kumbki ühel real kolmikpunktiga nagu veebi `truncate`. Aadressita rida puudub.
- 14 px, `PRows` 1 (veebi järjekorras): `deal` (kui `hasCleaner`), `notes` (alates 7b-st), `share` (kui `hasCleaner`). Peidus: `people`, `away`.
- 14 px, `PRows` 2: `notify` (külg `notifyState`), `lang` (olemasolev `_langRow`, mis muutub avalikuks `langRow`-iks).
- Kolmas rühm ja kodude kaart on 7a-s tervenisti peidus.
- 12 px, `PLink` `home.logOut`.
- Iga rea nool on `Icons24.chevRight` 18 px tuhmilt nagu töölaua Kontos.

**Alamekraan** `KontoPage`: nagu `shells.dart` `_SubScreen` (küljed 24, `PBack(t(back))`, 4 px, `Txt.subTitle`), lisaks `bar` (veebi `.p-order-bar`) ja `PopScope(canPop: home.kontoBusy.isEmpty)`. Pealkiri on `minePaneTitle(pane)`: see katab ainult `deal`, `notes`, `share`, `notify`, `lang` ja vaikimisi `tabMine`, sest `texts_test` nõuab, et iga koodis olev võti oleks tekstides. Teised pealkirjad tulevad oma osaga. `back` on võti, vaikimisi `home.tabMine`.

**Kokkulepe** (`minu.js:219–242`):
- 20 px, `PRows`: `PLine(mutedLabel: true, home.rhythmWord, dealRhythm)`, `PLine(mutedLabel: true, home.priceWord, dealPrice)`; kui `dealIncludes` ei ole tühi, siis plokk 20/16 px: `home.includedLabel` tuhmilt, 6 px, väärtus `sans(16)`.
- „Lisaks iga korraga · Lilled“ on peidus (viib Tellisse, 7e).
- 20 px, `PGo2` täies laiuses: `writeIfChanges` (`{name}` = `nameIn('le')`) või `writeIfChangesPlain`. Avab 6d `openNote(visit: null, back: 'home.dealPlain')`, nii et tagasilink on „‹ Kokkulepe“.

**Juhised** (7b, `minu.js:304–337`, `HomeNotesScreen`):
- 12 px, `home.keeperSees` `sans(14)` tuhmilt.
- **Lugemisvaade:** 20 px, `PSheet` ainult siis, kui `profileFilled` ei ole tühi: iga täidetud väli `Eyebrow(label)`, 4 px, `sans(14, height: 1.625)` reavahetustega, väljade vahel 16 px. Sissepääsu asemel on `home.accessSaved` (uksekood ekraanile ei tule). Salvestuse järel 12 px `home.saved` (`liveRegion`) 3 sekundiks. 8 px, `PLink(home.edit)`.
- **Vorm:**
  - Kui `brand` puudub: 20 px, kolm `PChoice`-i võrdse laiusega, 8 px vahega, 48 px, raadius 14, `sans(15)`: `homeFlat`, `homeHouse`, `homeCottage`. Valitud on päringu ajal vajutatud tüüp (`kontoWant`), muidu `savedHomeType` (lisaandmete `maintenance.homeType`, enne neid tellimuse `homeProfile.homeType`; veeb ei näita siis ühtegi). Segmendid puhkavad, kuni lisaandmed on käes, nagu Teavituste kast: rakenduses tähendab `extras == null` „lisaandmed laadimata“ ja ilma nendeta ehitaks vastuse `maintenance` terve lisaandmete kaardi.
  - `profileFields` (Eestis 7, mujal 6 ilma lilledeta), igaüks 20 px vahega `Labelled(label)`: pikk väli `PArea(lines: 3, maxLength: 500)`, lühike `PField(maxLength: 300)`, vihje = veebi `placeholder`.
  - 12 px `ErrLine`, 24 px `PGo` „Salvesta“ / „Salvestan…“ (`docSaving`), 4 px keskel `PLink(home.docCancel)`, mis paneb salvestatud väärtused tagasi ja näitab lugemisvaadet.
  - Väljad ja `base` (puutumata välja tuvastus) täidetakse `view.homeProfile`-ist iga kord, kui vorm avaneb: ekraani avamisel vormina, „Muuda“ ja „Loobu“ järel ning pärast 200-t. Nii näitab „Muuda“ seda, mida lugemisvaade just näitas, ja teine salvestus samal ekraanil ei loe varem salvestatud välju puudutatuks. Taustalaadimine lahtist vormi ei puuduta.
  - Mustand: kui inimene lahkub vormist salvestamata tekstiga (näiteks pärast `netFail`-i), jääb trükitu koos oma `base`-iga `HomeState.profileDraft`-i ja järgmine avamine (Kontost või „Täida“-st) avab vormi sellega. 200 ja „Loobu“ kustutavad mustandi. Veebi `x-model` hoiab trükitu samamoodi lehel.
  - Salvestuse ajal: fookus võetakse väljadelt ära ja väljad on `ExcludeFocus`-is ja `IgnorePointer`-is, nii et trükkida ei saa ka riistvaraklaviatuurilt. „Salvesta“ ja „Loobu“ puhkavad iga `kontoBusy` ajal, ka tüübipäringu ajal.
- **Algus:** vorm on lahti, kui `profileFilled` on tühi või ekraan avati „Täida“-ga, muidu lugemisvaade.
- **Kodu „Täida“** (`kodu_screen.dart` `_action`, `kind == 'profile'`): `clearProposalError()` ja Juhised vormina, `back: 'home.tabKodu'`. Pärast salvestust näitab Kodu rahulikku kaarti.
- **7a järel (7b ehitamisel):**
  - `_KontoFrame` saab tagasilingi võtme `back` (vaikimisi `home.tabMine`), nii et „Täida“ annab „‹ Kodu“. Pealkiri on 7a `_Title` (kiri väheneb kuni 16 px-ni), nii et „Указания для специалиста по дому“ ei murdu sõna keskelt.
  - Segmendid vajavad lisaandmeid. Juhised küsivad neid avamisel nagu Teavitused (`_loadExtras`). Kui laadimine ebaõnnestus ja vorm koos segmentidega on lahti, on segmentide all `ErrLine` ja „Proovi uuesti“ (`_failed`). Laadimise ajal rida ei ole. Väljad ja „Salvesta“ ei vaja lisaandmeid.
  - Segmendid on kolmes veerus nagu veebis, ühekõrgused (`IntrinsicHeight`, nagu veebi grid). Kui mõne sildi pikim sõna (`drawnWord`) ei mahu oma veergu (veeru laius −10 px: 4 px sisu ja 1 px piir mõlemal pool), on kõik kolm üksteise all täislaiuses 8 px vahega. Tavalise kirjaga on et ja en kõrvuti igal laiusel, ru alates 390 px-st („Квартира“ 76 px, 320 px juures mahub 75) ja es alates umbes 394 px-st („Apartamento“ 100 px; 390 px juures üksteise all, 430 px juures kõrvuti ja „Casa de campo“ kahel real).
  - Tüübi vea rida on segmentide all, samas kohas kui lisaandmete vea rida, ja kaob järgmise segmendivajutusega. Salvestuse rida on „Salvesta“ kohal. Kumbki vajutus ei kustuta teise rida.
  - „Salvestatud“ kaob 3 sekundi pärast. Taimer lõpeb ekraani sulgemisel ja uue salvestuse algul.
  - Väljad täidetakse avamisel `homeProfile`-ist; kontrollerid vabastatakse `dispose`-is.

**Teavitused** (`minu.js:287–292`): 20 px, `PCheck(label: home.reminderMail, value: …)` (`sans(14)`). Väärtus on päringu ajal vajutatud väärtus (`kontoWant`), muidu `remindersOn`. Kast puhkab, kuni lisaandmed on käes ja kuni salvestus käib. 12 px `ErrLine`.

**Soovita** (`minu.js:266–286`):
- 12 px, `shareLead` `sans(14)` tuhmilt (`recommendLead` `{name}` = `nameIn('l')`, nimeta `recommendLeadPlain`).
- 24 px `Eyebrow(home.friendSees)`, 10 px `PSheet`: ring 56 px `shareInitial`, 16 px, `shareName` `sans(18, w500)`, `home.cleaning` `sans(14)` tuhmilt, `recommendsLine` 6 px all `sans(14, color: C.accent)`, kui `customerName` on olemas.
- Kui `inviteUrl` ei ole tühi: 14 px `PSheet(20/6/6/6)`: link ühel real kolmikpunktiga ja `PGo2` „Kopeeri“, kopeerimise järel „Kopeeritud“. Allääres `bar`: `PGo` „Jaga linki“ → `shareSheet(url, origin)` (`desk/homes_screen.dart`); kui leht ei avane, siis kopeerib.
- Lingita: 16 px `home.noInviteYet` `sans(14)` tuhmilt, riba ja `PGo`-d ei ole.

**Päringud.** Ükski 7a ega 7b päring ei saada kirja ega teadet (Kokkuleppe „Kirjuta …“ kasutab 6d teed ja selle kirju). Korraga käib üks (`HomeState.kontoBusy`: `profile`, `type`, `reminders`): teised nupud, segmendid, kast ja tagasi puhkavad. 401 logib välja (`Api.onUnauthorized`) ja meetod tagastab `null`.
- Vajutatud tüüp või kasti väärtus hoitakse `HomeState.kontoWant`-is ja ekraan näitab seda, kuni päring käib. `extras`-isse läheb ainult serveri vastus. Muidu võiks enne vajutust küsitud lisaandmete vastus päringu ajal kohale jõuda ja segmendi või kasti hetkeks tagasi keerata.
- „Kadunud vastus“ on siin nagu mujal plaanis võrguta vastus või ≥ 500 (ruuter vastab vea korral 500, `haldus.js:161–165`).

- **`POST /api/me/home-profile`** (`index.js:1272–1313`, piir 30/min).
  - Veeb saadab lehe `homeProfile`-i terviku (`minu.html:1600`).
  - Server lõikab iga välja (`String(v || '').slice(0, 500|300)`, ilma trimmita) ja kirjutab `orders/<id>.homeProfile` tervikuna üle koos `updatedAt`-iga. `homeType` jääb alles ainult siis, kui see on kehas.
  - Vastused: 200 `{success: true}`; 400 „Invalid home profile data“ (rakendus seda ei tekita); 429; 500.
  - Kordus kirjutab sama üle, kadunud vastuse kontrolli pole vaja. Kadunud vastuse järel laadib rakendus kodu uuesti (`reload`), nii et kohale jõudnud kirjutus paistab Kodul ja lugemisvaates. Vormi see ei puuduta ja kordus saadab sama keha.
  - Rakenduse keha: `HomeView.profileBody(typed, base)`. Väli, mida inimene muutis, läheb trükituna, puutumata väli viimase laadimise väärtusega (`me.order.homeProfile`), `homeType` = `savedHomeType`. Iga väli lõigatakse serveri pikkusele ilma poole emojita (`wholeText`), trimmimata nagu veeb. Nii ei kirjuta vana ekraan üle välja ega tüüpi, mida teine pereliige või segment vahepeal muutis.
  - Ajal: „Salvestan…“, `PBack` ja süsteemi tagasi on lukus. Kui teine päring käib, ei saadeta midagi ja meetod tagastab `null` (mitte „salvestatud“).
  - 200: `me.order.homeProfile` = saadetud keha ja Kodu kaart arvutatakse kohe uuesti ilma laadimiseta, nagu veebis. Seejärel lugemisvaade ja „Salvestatud“. `/api/me` vastus, mis küsiti enne 200-t, ei too vana profiili tagasi: 200 saabumisel jäetakse meelde `_savedProfile` ja `_savedSeq = _meSeq`; `reload`, mille `seq <= _savedSeq`, paneb oma vastusele salvestatud keha peale. Esimene `reload`, mille `seq > _savedSeq`, kustutab `_savedProfile`-i.
  - Viga: 429 → `errMany`, muu → `saveFailed` (veeb ei loe serveri lauset; see on ingliskeelne), võrguta `netFail`. Vorm jääb trükituna ja sama vajutus saadab uuesti.
- **`POST /api/me/home-type {homeType}`** (7b, `haldus.js:6160–6169`, piir 60/min: ruuteri `portal-extras`, ühine lisaandmetega, `haldus.js:7291`).
  - Kirjutab ainult `homeProfile.homeType`. 200 `{success, maintenance}`, 400 „Unknown home type“.
  - Veeb muudab segmendi kohe ja ebaõnnestumisel paneb selle vaikides tagasi. Sama tüüpi uuesti ei saadeta.
  - Rakendus: segment muutub kohe (`kontoWant`). 200 → `maintenance` vastusest ühendatakse olemasolevasse `extras`-isse (`_merges++`, enne küsitud lisaandmed küsitakse uuesti), `me.order.homeProfile.homeType` ja `_savedProfile.homeType` (`_keepType`).
  - 4xx → segment tagasi ja `saveFailed` (429 `errMany`).
  - Kadunud vastus → `_extrasFresh()` ja segment näitab serveri tüüpi. Kui see on soovitud tüüp, rida ei tule, muidu `netFail` või `saveFailed`.
- **`POST /api/me/maintenance {action: 'reminders', enabled}`** (`haldus.js:6130–6142`, piir 30/min).
  - Kirjutab `orders/<id>.maintenanceReminders`, 200 `{success, maintenance}`. Kordus kirjutab sama. Lisaks oma piirile kehtib ruuteri 60/min.
  - Igapäevane `sendMaintenanceReminders` saadab kogu perele (`notifyOrder`) kirja ainult siis, kui lipp ei ole `false`. Väljas olles märgib see tähtaja meenutatuks.
  - Rakendus: kast näitab vajutatud väärtust (`kontoWant`) ja puhkab. 200 → `maintenance` vastusest olemasolevasse `extras`-isse (`_merges++`). 4xx → kast tagasi ja `maintFailed` (429 `errMany`).
  - Kadunud vastus → `_extrasFresh()`. Kui serveris on soovitud väärtus, rida ei tule, muidu kast serveri väärtusega ja `netFail` või `maintFailed`.
- **Soovita:** päringut ei ole. `Clipboard.setData` ja jagamisleht. Kopeerimise viga jätab lingi ekraanile vaikides, nagu veebis.

**Kes mida tohib.**
- `GET /api/me` annab `viewer`-i (`portalViewer`): omanik `{primary: true, role: 'owner'}`, pereliige või üürnik `{primary: false, role: 'member'|'tenant'}`, vana sessioon `null`.
- Veeb peidab mitteomanikult ainult kolmanda rühma read (`Inimesed` kutsega, `Anna kodu üle`). 7a ekraanid on kõigile samad, rakenduses samuti.
- Server ei kontrolli omanikku ühelgi 7a teel: pereliige ja üürnik saavad juhised (ka sissepääsu) üle kirjutada, uksekoodi vormis näha ja kogu pere meeldetuletused välja lülitada. Rakendus kopeerib, server ei muutu.

**Puhas loogika** (`kodu.dart`, `HomeView`, veebi nimedega):
- `hasViewer`, `partners`, `invitableRoles`, `mineRows` (kolm rühma kõigi ridade id-dega nagu veeb, ilma kodude kaardita; ekraan joonistab ainult 7a omad).
- `maintenance` (lisaandmete oma või veebi vaikeväärtus), `remindersOn`, `notifyState`.
- `providerFirstName` (`split(' ')`, mitte tühikute rühm, nagu veeb), `nameIn(kind)` kääntega `ga`, `t`, `l`, `le`, `minePaneTitle(pane)`.
- `getPackageName(pkg)`, `dealRhythm` (nädalapäev `weekdayName` kuupäevast `2026-01-04 + weekday`, suure algustähega), `dealPrice`, `dealIncludes`, `dealWriteLabel`.
- `homeProfile` (veebi tühjad väljad + `order.homeProfile`), `profileFields` (võti, sildi võti, vihje võti, `long`), `profileFilled`, `profileText(key)` (sissepääs → `accessSaved`), `homeTypeShown` (`brand == null`), `homeTypeLabel(kind)`, `savedHomeType` (lisaandmetega `maintenance.homeType`, enne neid `homeProfile.homeType`), `profileBody(typed, base)`.
- `accountInitial`, `accountName`, `accountAddress`, `inviteUrl`, `shareName`, `shareInitial`, `shareLead`, `recommendsLine`.
- `peopleRowValue` ja `awayRowValue` tulevad 7c-s ja 7b-s koos oma ridadega. `langName` on juba `languageName` (`languages_test`).
- `mobile/lib/et_name.dart` saab juurde `etComitative`, `etAdessive`, `etPartitive` koos tabeliga `PARTITIVE` (`et-name.js:93–143`).

**Ühised juhtumid.**
- `kodu-kopia.test.js` (7a: Konto, Kokkulepe, Soovita, Teavitused; 7b lisab Juhiste väljad, täidetud väljad ja segmendid):
  - loeb ka `assets/js/minu/minu.js`-i (`mineExpr`);
  - `METHODS` saab juurde `nameIn`, `providerFirstName`, `maintenance`, `minePaneTitle`, `dealRhythm`, `dealPrice`, `dealIncludes`, `getPackageName`, `notifyState`, `profileFields`, `profileFilled`, `homeTypeLabel`, `partners`, `invitableRoles`;
  - iga vaate `want` saab ploki `mine`: kaart, nähtavad read (iga `mine-row-*` `x-show` ja kolmanda rühma oma), 7a ridade sildid ja külg, nelja ekraani pealkiri, Kokkuleppe kolm väärtust ja nupu silt, Juhiste väljad, täidetud väljade tekst, segmentide nähtavus ja valik, kasti olek ning Soovita read.
- Fikstuuri `kodu-next.json` uued kodud (`homes`; iga vaade et, en, ru, es või kaks keelt). `mine`-plokk tuleb ka kõigi 66 olemasoleva kodu vaadetesse, nii et fikstuur kirjutatakse tervenisti uuesti:
  1. omanik, `paid`, iga nädal esmaspäeval 10:00, hind „45 €“, `maintenance.provider` „Peeter Tamm“, meeldetuletused väljas, `homeType: 'house'`, `quota`, kutselink;
  2. pereliige ilma koduhoidjata, täis profiil mitmerealiste erisoovidega, `handyman` `orderable: false`;
  3. üürnik arendaja kaubamärgiga (segmendid peidus), `homeProfile: null`, pakett `twice` ilma graafikuta;
  4. vaatajata sessioon, graafik `active: false`, tundmatu pakett → „Kokkuleppel“, ilma hinnata;
  5. omanik, kes saab kutsuda: `extras.partners` „Toomas Saar“, pühapäev ilma kellata, `priceLabel.included`;
  6. `maintenance.provider` „Mart Mets“ ja `extras.provider` „Kristi Kask“ (nimi tuleb hoolduse omast);
  7. `extras.provider.name` tühikuga alguses (jääb tühjaks ja nimi tuleb `order.provider`-ist);
  8. enne lisaandmeid: „Sees“, lingita, nimi tellimusest;
  9. tundmatu rütm `daily` kolmapäeval 08:30 ja `once` ainult kellaga.
- Põrandad: iga rida nii näha kui peidus, kolmas rühm peidus; `nameIn` eesti keeles erineb nimest, mujal ei erine; rütm graafikust, paketist ja „Kokkuleppel“; hind `pricePerVisit`-iga ja `priceLabel`-ist; „Väljas“; `accessSaved`; Eestist väljas ilma lilledeta; segmendid peidus; link ja `noInviteYet`.
- `fixtures/et-name.json`: igale juhtumile `ga`, `t`, `l` (kirjutab `et-name.js`). `et-name.test.js` ja `et_name_test.dart` loevad neid. 12 reasisest juhtumit jäävad.

**Tekstid.**
- Uued `home.*` võtmed, sõna-sõnalt veebist eesti, inglise, vene ja hispaania keeles, 56 tükki:
  - Konto (8): `dealWith`, `dealPlain`, `profileTitle`, `recommendName`, `recommendPlain`, `notifyRow`, `notifyOn`, `notifyOff`;
  - Kokkulepe (14): `rhythmWord`, `priceWord`, `includedLabel`, `pricePerVisit`, `rhythmOnce`, `rhythmWeek`, `rhythmTwo`, `rhythmMonth`, `pkgOnce`, `pkgTwice`, `pkgWeekly`, `pkgAgreed`, `writeIfChanges`, `writeIfChangesPlain`;
  - Juhised (24): `keeperSees`, `accessSaved`, `saved`, `edit`, `save`, `docSaving`, `saveFailed`, `homeFlat`, `homeHouse`, `homeCottage`, `pfAccess`, `pfAccessHint`, `pfPets`, `pfPetsHint`, `pfAllergies`, `pfAllergiesHint`, `flowers`, `pfFlowerHint`, `pfLinens`, `pfLinensHint`, `pfTowels`, `pfTowelsHint`, `pfSpecial`, `pfSpecialHint`;
  - Teavitused (2): `reminderMail`, `maintFailed`;
  - Soovita (8): `recommendLead`, `recommendLeadPlain`, `friendSees`, `recommendsLine`, `copyWord`, `copiedWord`, `shareLink`, `noInviteYet`.
- 7a võtab Konto, Kokkuleppe, Teavituste ja Soovita võtmed, 7b Juhiste omad (`flowers` on veebis `assets/js/minu/kodu.js:77`, mitte `dict.js`-is).
- Juba olemas (9): `tabMine`, `langLabel`, `logOut`, `docCancel`, `netFail`, `errMany`, `cleaning`, `firstOpenAction`, `tabKodu`.
- Peidetud ridade tekste (`whoNotified`, `awayRow`, `alsoEach`, `addonFlowers`, `addShort`) ei kopeerita.
- Iga võti on koodis terve (`'home.rhythmWeek'`), sest `texts_test` nõuab, et iga võti oleks kasutusel. Neid valvab `keeled.test.js`. Uusi `app.*` tekste ei ole, nii et `/keelekontroll` jääb vahele.

**Testid.**
- **Node:** `kodu-kopia.test.js` (`mine` kõigis vaadetes ja ülal toodud põrandad), `et-name.test.js` (kolm uut käänet fikstuurist).
- **`kodu_test`:** `mine` võrdub fikstuuriga, ka telefoni kohaliku kellaga.
- **`et_name_test`:** `ga`, `t` ja `l` fikstuurist.
- **`home_state_test`:**
  - keha: seitse välja ja `homeType` viimasest laadimisest (lisaandmetega ja ilma); puutumata väli viimasest laadimisest; 300/500 ühiku lõige ilma poole emojita; trimmimata;
  - 200: Kodu kaart on kohe rahulik; enne küsitud `/api/me` vastus ei too vana profiili tagasi;
  - 429 → `errMany`, 400 ja 500 → `saveFailed`, võrguta `netFail`; vorm jääb ja kordus teeb ühe uue POST-i ilma laadimiseta; 401 → `null`;
  - tüüp: kohe nähtav, 200 vahetab `maintenance`-i, 4xx paneb tagasi koos reaga, kadunud vastus loeb lisaandmed ja näitab serveri tüüpi;
  - meeldetuletus: 200, 4xx, kadunud vastus jõudis kohale (rida ei tule) ja ei jõudnud (rida), 401;
  - lisaandmed, mille laadimine algas enne vastust, küsitakse uuesti; korraga käib üks päring.
- **`screens_test`, grupp „Konto (pere)“:**
  - read koduhoidjaga ja ilma; peidetud read puuduvad;
  - iga rida avab oma ekraani õige pealkirja ja „‹ Konto“-ga;
  - Kokkulepe: read ja „Kirjuta Peetrile, kui midagi muutub“ avab sõnumi ekraani „‹ Kokkulepe“-ga ja ilma visiidita;
  - Juhised: lugemisvaade „Juhis on kirjas“-ga; „Muuda“; tühi profiil avab vormi; „Salvestan…“ lukustab nupu ja tagasi; edu → „Salvestatud“; viga jätab teksti; „Loobu“ paneb salvestatu tagasi; kaubamärgiga segmente pole; segment saadab ühe korra;
  - Kodu „Täida“ avab vormi „‹ Kodu“-ga ja pärast salvestust on Kodu kaart rahulik;
  - Teavitused: kast, üks POST, puhkab salvestuse ajal ja enne lisaandmeid, viga paneb tagasi;
  - Soovita: „Kopeeri“ → „Kopeeritud“ ja link lõikelaual; „Jaga linki“ kutsub `shareSheet`-i; avanemata leht kopeerib; lingita pole riba ega `PGo`-d.
- **Ülevoolu maatriks:** Konto, Kokkulepe, Juhised (lugemine ja vorm), Teavitused ja Soovita 320 ja 390 px juures et, en, ru ja es keeles (`_spanish`), igal ekraanil kõige rohkem üks `PGo`.
- **`row_words_test`** päris fontidega:
  - Konto, Kokkulepe, Soovita ja Teavitused: iga sõna terve 320 px juures tavalise ja paksu kirjaga ning 390 px juures ×1,3, ×1,5 ja paksu kirjaga, et, en, ru ja es keeles (7a);
  - Kokkulepe: iga sõna terve 320–430 px juures kuni ×1,94, väärtus läheb sildi alla, kui need kõrvuti ei mahu (es 320 ×1,3), ja tavalise kirjaga on need kõrvuti nagu veebis (7a);
  - Soovita lingirida: nupp jääb kaardi sisse kuni ×2,35, suure kirjaga on link nupu kohal ja loetav, „Kopeeritud“ ei muuda paigutust (7a);
  - Juhiste read („Указания для специалиста по дому“) terved (7b);
  - segmendid: et ja en kõrvuti, ru 320 px juures ja es 320 ja 390 px juures üksteise all, es 430 px juures kõrvuti ühekõrgustena, iga sõna terve ×1,0, paksu, ×1,3 ja ×1,94 juures;
  - Kokkuleppe ja Soovita sõnad terved;
  - Juhiste vormil 320×568 klaviatuuriga jääb kirjutatav väli klaviatuuri kohale kuni ×1,94, „Salvesta“ jõuab kerides.

**Failid (7a):**
- uus `mobile/lib/home/konto_screen.dart`;
- `mobile/lib/home/{kodu,home_state}.dart`, `mobile/lib/{shells,et_name,widgets}.dart` (`PRow`, `PLine` ja `PGo2` suure kirja jaoks), `mobile/assets/texts.json`;
- `mobile/test/{home_state,kodu,screens,row_words,et_name}_test.dart`, vajadusel `mobile/test/fakes.dart`;
- `functions/test/{kodu-kopia,et-name}.test.js`, `functions/test/fixtures/{kodu-next,et-name}.json`;
- see plaan.

Server ja veeb ei muutu.

**Veebist erineb (7a ja 7b):**
- Read ja nupud, mille ekraan tuleb hiljem, on peidus.
- 7b: „Täida“ avab Juhised Kodu peale „‹ Kodu“-ga. Veeb vahetab vahekaardi.
- 7b: Juhised avanevad vormina ka siis, kui kodul pole profiili üldse (`homeProfile: null`). Veeb näitab siis tühja lehte ja „Muuda“-t.
- 7b: Vorm või lugemisvaade otsustatakse iga avamisel uuesti: vorm, kui on mustand, „Täida“ või ükski väli pole täidetud. Veebis jääb `profileEditing` eelmisest korrast alles.
- 7b: „Loobu“ paneb salvestatu tagasi. Veebis jääb trükitu, ka salvestamata, ekraanile ja Kodu kaardile kuni laadimiseni. Rakenduse Kodu kaart loeb ainult salvestatut.
- 7b: Salvestuse ajal on väljad (ka riistvaraklaviatuuri Tab-ile), „Loobu“, segmendid ja tagasi lukus ning tüübipäringu ajal ka „Salvesta“. Veebis on tagasi, väljad ja „Loobu“ alati lahti ja tüübil kaitset pole.
- 7b: Lugemisvaade näitab tühikuid trükitult. Veebi `whitespace-pre-line` liidab tühikud kokku.
- 7b: Üherealise välja Enter paneb klaviatuuri kinni. Veebis salvestab Enter vormi.
- 7b: Salvestus saadab puutumata väljad ja tüübi viimasest laadimisest ning lõikab väljad serveri pikkusele. Veeb saadab lehe terviku.
- 7b: Taustalaadimine ei puutu lahtist vormi. Veebi `loadProfile` kirjutab selle üle ja sulgeb vormi.
- Meeldetuletuse (7b-s ka tüübi) vea korral on ekraanil rida ja kadunud vastuse järel näitab ekraan serveri olekut. Veeb vaikib ja kast jääb vale märgiga.
- 7b: Juhiste 429 ütleb `errMany`. Veeb ütleb iga vea korral `saveFailed`.
- 7b: Ebaõnnestunud tüübivahetuse järel saadab rakendus järgmisel salvestusel serveri tüübi. Veebi `homeProfile.homeType` jääb ebaõnnestunud valikule ja läheb järgmise salvestusega serverisse.
- 7b: Segmendid puhkavad enne lisaandmeid, on tuhmid ja näitavad tellimuse tüüpi. Veeb ei näita ühtegi valituna.
- 7b: Hispaania keeles on segmendid kuni 390 px-ni ja vene keeles 320 px juures üksteise all, sest „Apartamento“ ja „Квартира“ ei mahu kolmandikku. Veebis valguks sõna üle ääre.
- 7b: Kadunud salvestusvastuse järel laadib rakendus kodu uuesti. Veeb ei laadi.
- Teavituste kast puhkab enne lisaandmeid. Veeb näitab siis „Sees“-i ja lubab vajutada.
- Teavitused, Soovita ja Juhised (vormis segmentide all) küsivad lisaandmeid uuesti, kui need puuduvad. Kui laadimine ebaõnnestub, ütleb rida miks ja „Proovi uuesti“ küsib uuesti, nagu Kodul. Laadimise ajal rida ei ole. Soovita ütleb „Kutselinki veel ei ole“ alles siis, kui server on vastanud. Veeb ütleb seda ka enne.
- Nime täht ringis on terve märk ka emoji puhul. Veebi `charAt(0)` võtab poole emojist.
- Kui rea väärtuse pikim sõna ei mahu nime või sildi kõrvale („Выключены“ 320 px juures, „Frecuencia | Miércoles“ ×1,3 juures), läheb väärtus kogu rea laiuselt nime või sildi alla. Sildi pikim sõna jääb terveks ka siis, kui see on üle poole rea („kokkuvõttesse“ 320 px juures). Veebis valguks sõna üle ääre. Tavalise kirjaga jäävad töölaua ja Kokkuleppe read kõrvuti igal laiusel alates 320 px-st, Konto read alates 360 px-st, nagu veebis.
- Alamekraani pealkirja kiri jääb väiksemaks, kui selle pikim sõna ei mahu („Порекомендовать“ 320 px juures), aga mitte alla põhiteksti 16 px.
- Soovita lingireal on suure kirjaga link nupu kohal ja nupp kaardi laiune. Veebis lükkaks nupp lingi nulli ja ise üle ääre.
- Lai teisene nupp hoiab kahele reale murdunud sildi servast 8 px kaugusel.

**Veebi vead, mida 7a kordab** (parandada veebis ja rakenduses koos, oma muudatusena):
- Rütmis on nädalapäev rea keskel suure tähega („Igal nädalal, Esmaspäev 10:00“). `portal-html.mdc` „Dates“ järgi on see eesti, vene ja hispaania keeles väikese tähega.
- Kokkuleppe hinnarida on ilma väärtuseta, kui graafikus hinda ei ole ja koristusel hinnarida pole (`minu.js:225–227`).
- Kui hinnarida on märgitud „sisaldub“, kordab „Hinna sees“ sama lauset.

**Veebi sõnastus, mida 7b kordab** (parandada veebis ja rakenduses koos `/keelekontroll`-i kaudu):
- en `home.pfAccessHint` on kaks lauset komaga („Only the housekeeper sees this note, the handyman…“). es kasutab semikoolonit.
- es `home.homeFlat` „Apartamento“: Hispaanias on korter „Piso“. See mahuks ka kolmandikku ja segmendid oleksid kõrvuti.

**Markole teadmiseks** (veebi käitumine, mida 7a kopeerib):
- Pereliige ja üürnik saavad sissepääsu juhise üle kirjutada, uksekoodi vormis näha ja kogu pere hooldusmeeldetuletused välja lülitada (`index.js:1272`, `haldus.js:6130` ei kontrolli omanikku).
- Meeldetuletuste väljas olles märgib cron tähtaja meenutatuks, nii et uuesti sisse lülitades nende kohta kirja ei tule.
- Töölaua kliendi muutmise tee (`haldus.js:4837`) kustutaks kodu tüübi, kui mõni klient saadaks `homeProfile`-i. Praegu ükski ei saada.

**Piirid:**
- Kaks pereliiget salvestavad korraga: hilisem võidab välja, mida mõlemad muutsid. Väli, mida teine muutis pärast rakenduse viimast laadimist (taustalt naastes kõige rohkem kord minutis), kirjutatakse üle. Veebis kirjutatakse alati kõik üle.
- Üherealisele väljale ei mahu pikk vihje ja see lõpeb kolmikpunktiga nagu veebi `placeholder`. Pika välja vihje on kuni 7 rida: Sissepääsu vihje viimane lause jääb kolmikpunkti taha 320 px ×1,3 juures (en, ru, es) ja 390 px ×1,94 juures, 320 px ×1,94 juures murdub „remondimehelt“. Veebi kolmerealine väli lõikab selle juba tavalise kirjaga.
- Salvestus saadab tüübi viimastest lisaandmetest, mida näitavad ka segmendid. Kui lisaandmete uuesti laadimine ebaõnnestub, kirjutab salvestus üle tüübi, mida teine pereliige vahepeal muutis.
- „Salvestatud“ lükkab „Muuda“ 3 sekundiks allapoole nagu veebis.
- Tüübi ja meeldetuletuse 200 annab `maintenance`-i tellimuse keeles ja ilma partneriteta (`haldus.js:6139`, `:6168`). 7a ja 7b loevad sealt ainult `homeType`-i, `remindersEnabled`-i ja `provider`-it. Hooldus (7e) peab sel juhul lisaandmed uuesti laadima.
- Tüübivahetus muudab lisaandmete `categories` vananenuks (korteril pole aeda, `haldus.js:6083`). 7b ei näita neid. Inimesed (7d) ja Telli (7f) laadivad lisaandmed tüübi 200 järel uuesti, nagu veebis tuleks.
- Flutteri `maxLength` loeb graafeeme. Emojidega tekst lõigatakse enne saatmist UTF-16 ühikute järgi, nii et lugemisvaade näitab seda, mida server hoiab.
- Üks sõna, mis on laiem kui terve rida või kaart, murdub ka rakenduses (veebis valgub see üle ääre). Näiteks Konto real „Порекомендовать …“ 320 px ×1,3 juures, „Договорённость с …“ 320 px ×1,5 juures, Soovita kaardil „Tammekivi-“ 320 px ×1,5 juures, „Скопировано“ 320 px ×1,94 juures ja pealkiri 16 px piiril 320 px ×3,12 juures. 360 px ja laiemal tavalise kirjaga ei murdu midagi.
- Tagasi-link, „Logi välja“ ja märkeruut on 44 px kõrged nagu veebis (`portal-html.mdc`), Androidi juhis soovib 48. See puudutab ka töölauda.

**Küsimusi Markole ei ole.** 7a kopeerib veebi. Ükski erinevus ei puuduta raha, kirja või teate saajat, kustutamist, sessiooni ega reegleid.

**Kontroll emulaatoris** (`/review` ja `/verify` on kohustuslikud, sest osa puudutab rohkem kui kolme faili; 7a kontrollib Kontot, Kokkulepet, Soovitat ja Teavitusi, 7b Juhiseid, tüüpi ja „Täida“-t):
- **Külv:** kodu `paid`, omaniku sisenemine koodiga. Koduhoidjal on `inviteCode` ja graafik iga nädal esmaspäeval 10:00 hinnaga „45 €“. `homeProfile` = `{access: 'Kood 1234', flowerPreference: 'Tulbid', linens: ''}`. `maintenanceReminders` puudub. Teine sessioon on pereliikme oma veebis.
- **Kodu:** „Täida“ → voodipesu → „Salvesta“.
  - `orders/<id>.homeProfile`-is on seitse välja ja `updatedAt`, sissepääs on alles.
  - Kodu näitab rahulikku kaarti.
- **Tüüp:** „Maja“ → `homeProfile.homeType` on `house`. Seejärel lemmikloomad → „Salvesta“ ja `homeType` on ikka `house`.
- **Vana ekraan:** vorm on rakenduses lahti. Pereliige muudab veebis rätikud. Rakendus on üle minuti taustal ja naaseb, siis muudetakse lemmikloomi ja salvestatakse. Rätikud jäävad veebi väärtusega.
- **Teavitused:** välja → `maintenanceReminders: false` ja rida „Väljas“; sisse → `true`.
- **Kirjad:** kirjade logis ei ole ühtegi uut kirja. „Kirjuta Peetrile, kui midagi muutub“ teeb ühe `cleaning-note` soovi (6d kontroll).
- **Kadunud vastus** (puhverserveri lõige):
  - `home-profile`: rida, kordus salvestab, dokument on sama;
  - `reminders`: kast näitab serveri väärtust.
- **Soovita:** jagamislehel on `https://sukoda.ee/lunasta?code=…`, „Kopeeri“ paneb sama lõikelauale.
- **Keeled:** 320 px et, en, ru ja es keeles, ka suure kirjaga. Pereliikme sessioonis on samad ekraanid.

### Osa 7c: Olen eemal

**Mida pere näeb.** Konto real „Olen eemal“ (kõrval kuupäevad või „Lisa kuupäevad“) märgib pere, millal ta kodus ei ole. Selle aja koduhoidja püsivisiidid jäävad ära. Lisateenused ja partnerite visiidid jäävad alles, ja vastus ütleb need nimeliselt. Pere saab kirja ja teavituse ning koduhoidja saab kirja. Kirjas olev eemalolek on nimekirjas „Eemalda“ nupuga. Kodu kaardi „Muuda eemalolekut“ avab sama ekraani.
Selle pärast ei pea pere enam veebi avama, et puhkuse ajaks visiidid ära jätta.

**Standard (7c).** Kahe kuupäeva ja ühe vajutusega on eemalolek kirjas. Kadunud vastus ei tee teist eemalolekut ega teist kirja.

**Allikas.**
- Märgend: `assets/js/minu/minu.js:156–158` (rida, `x-show="order?.status === 'paid'"`), `:243–265` (paan).
- Loogika: `minu.html:552–610` (`todayStr`, `presetAwayMonth`, `addAway`, `removeAway`), `:476` `failText`, `:1976–1980` `awayRowValue`, `:2039` `awayRange`.
- Server: `functions/haldus.js:6171–6190` (`POST /api/me/away` 10/min IP kohta, `/remove` ruuteri piiriga), `:2083–2160` (`addAwayPeriod`, `removeAwayPeriod`), `functions/lib/haldus-core.js:1344–1367` (`sanitizeAwayPeriod`: kuni 6 korraga, kuni 180 päeva, kattumine), `:6121` (`extras.maxAwayDays`).
- `addAwayPeriod` tühistab ainult koduhoidja püsivisiidid (`kept` on teised), kirjutab perioodi alles pärast kõigi tühistamist (Cal.com ükshaaval) ja ilma tehinguta. `notifyOrder` saadab perele kirja ja teavituse (`deliverMailPush`), koduhoidja kiri läheb ainult siis, kui kodul on koduhoidja.

**Ekraan** (`konto_screen.dart`, `HomeAwayScreen`, `_KontoFrame` pealkirjaga `home.awayRow`, tagasi „‹ Konto“ või Kodu kaardilt „‹ Kodu“):
- Konto rida `away` on rühmas `deal` järel (veebi järjekord, Pere tuleb 7d-s), nähtav, kui `order.status == 'paid'`. Väärtus on `awayRowValue`: lisaandmete perioodide `awayRange` komaga, muidu `home.awayAddDates` (ka enne lisaandmeid, nagu veebis).
- 16 px `home.awayLead` `sans(14)` tuhmilt (veebi `mt-4`). Kui lisaandmed ei laadinud, on selle all `_failed` (rida ja „Proovi uuesti“) nagu Teavitustes. Ekraan laadib puuduvad lisaandmed avamisel (`_loadExtras`).
- Kui `extras.away` ei ole tühi: 16 px `PRows`. Igal real (20/14 px nagu `.p-line.h-pad`, vahe 12) on `awayRange(p)` `sans(16)` ja paremal `PLink` „Eemalda“ (`docRemove`), mis selle rea päringu ajal on „Eemaldan…“ (`removing`). Link hoiab kahest sildist laiema laiust. Kui päevade pikim sõna selle kõrvale ei mahu, on link päevade all.
- 16 px `Labelled(home.fromLabel, PSelect)`, 12 px `Labelled(home.untilLabel, PSelect)`, üksteise all. Veebi `grid-cols-2` kõrvuti jätaks 320 px juures pikale kuupäevale 76 px ja `PSelect` teeks selle väiksemaks. Väärtus on `pickedDay` (6c: kuupäev ise, aasta ainult siis, kui see pole kodu tänane aasta). `PSelect(wrap: true)`: suure kirjaga murdub kuupäev, mitte ei jää väiksemaks.
- Kalender on `showDatePicker` nagu 6c (rakenduse sõnad, en `Locale('en','GB')`, ainult kalendrivaade):
  - „Alates“: kodu tänasest (`todayStr`) kuni täna + 730.
  - „Kuni“: „Alates“ päevast või tänasest kuni `min(täna + 730, algus + maxAwayDays)`.
  - Uus algus, mis on lõpust hiljem või sellest üle 180 päeva varem, tühjendab lõpu (töölaua 4e muster).
- 8 px (`.p-field`) `PField(hint: home.awayNotePh, maxLength: 300)`. Silti eraldi ei anta: vihje nimetab välja nagu veebi `aria-label`, sama sõna sildina loetaks kaks korda.
- `Wrap(spacing: 20)` otse välja all (veebis vahet pole, `PLink` on 44 px kõrge): `PLink(home.awayNextMonth)` ja `PLink(home.awayThisMonth)` (`awayPreset(1|0)`).
- 12 px `ErrLine` (viga) ja/või `liveRegion`-iga `sans(14)` rida (`done`). Mõlemad on ekraani olekus: järgmine vajutus ja lahkumine kustutavad need. Keele vahetamiseks peab ekraanilt lahkuma, nii et rida ei jää vanas keeles.
- 20 px `PGo` „Märgi eemalolek“ (`home.awaySave`), mis lisamise ajal on „Märgin…“ (`home.marking`). Nupp puhkab, kui algust pole või päring käib.
- Päringu ajal puhkavad kuupäevad, eelvalikud ja „Eemalda“. Märkus on `ExcludeFocus` + `IgnorePointer` (7b), fookus võetakse ära ja tagasi ootab (`kontoBusy`).
- Eemaldamine küsib enne `home.awayRemoveAsk` dialoogis „Loobu“ ja „Eemalda“ (6b tagasivõtmise muster).
- Vorm ja read on ekraani omad nagu töölaua 4e Eemalolekus: lahkumine tühjendab need.
- Kodu kaardi `away` nupp („Muuda eemalolekut“) avab `HomeAwayScreen`-i `back: 'home.tabKodu'`-ga, kui Konto rida on nähtav. Muidu nuppu ei ole. Veebi `runNext` avab Ajad, mille kõrvalkaardil on vorm.

**Päringud** (`HomeState.addAway`, `removeAway`; vastus `({done, error})`, `null`, kui üks juba käib või 401 logis välja):
- **`POST /api/me/away {from, to: to || from, note}`**. Märkus läheb trimmituna ja 300 UTF-16 ühiku peal lõigatuna (`wholeText`, poolikut emojit ei jää).
  - Kui lisaandmeid pole, loeb rakendus need enne saatmist (6d): kontroll vajab perioode enne vajutust. Kui lugemine ebaõnnestub, saadetakse `netFail` ja päringut ei tehta.
  - 200 `{success, period, cancelled, kept, away}`:
    - `extras.away` = `away` (`_merges++`, nii et enne vajutust küsitud lisaandmete vastus küsitakse uuesti);
    - `cancelled` id-d märgitakse `me.bookings`-is kohe tühistatuks (töölaua 4e), nii et Kodu ja Ajad ei näita neid ka siis, kui laadimine ebaõnnestub;
    - `done` = `awaySavedText` (`awaySavedNone|One|Many` + `awayKept` `visitLabel whenMid` komaga);
    - vorm tühjaks, alati `reload()`.
  - Kadunud vastus (võrguta või ≥ 500):
    - `_awayDoubt = (from, to, had)`, kus `had` on perioodide id-d enne vajutust;
    - rakendus loeb lisaandmed (`_extrasFresh`); kui seal on sama alguse ja lõpuga periood, mida `had`-is polnud, on see salvestatud: `done` = `home.saved`, kahtlus kaob, `reload()`;
    - muidu `netFail` (võrguta või lugemata) või `awaySaveFail` ja vorm jääb.
  - Server kirjutab perioodi alles pärast tühistamisi, nii et see võib jõuda kohale pärast kontrolli. Seepärast:
    - järgmine sama päevadega vajutus loeb esmalt lisaandmed ja ei saada, kui periood on seal (6b `_sendDoubt` muster);
    - kahtlustatud vajutuse 400 („See aeg kattub…“) loeb lisaandmed uuesti ja ütleb „Salvestatud“, kui periood on seal;
    - teiste päevadega vajutus saadab kohe.
  - 400 (kuupäevad, kattumine, kuni 6, kuni 180 päeva, kodu pole aktiivne) → `homeErrText` (kaart rakenduse keeles; „kodu pole aktiivne“ on server juba tellimuse keelde valinud). Lisaks `loadExtras()`, sest nimekiri võib olla serveri omast vanem. 429 → `errMany`. Muu → `awaySaveFail`.
- **`POST /api/me/away/remove {periodId}`**:
  - 200 `{success, restored, created, awayPeriods}`: rida kaob `extras.away`-st (`_merges++`). Vastuse `awayPeriods` sisaldab ka möödunuid ja neid nimekirja ei võeta. `done` = `awayRemovedText` (`awayRemoved` + `awayRestored`, kui `restored > 0`), alati `reload()`.
  - 404 (periood on juba läinud: kordus pärast kadunud vastust või teise pereliikme eemaldamine) ja kadunud vastus loevad lisaandmed. Kui perioodi pole, on see eemaldatud: `done` = `awayRemoved`, `reload()` (esimene vajutus võis visiidid tagasi tuua). Muidu 404 ütleb serveri lause, kadunud vastus `netFail` või `awayRemoveFail`. Kordus on ohutu: 404 ei saada kirja.
- Korraga üks päring (`kontoBusy`: `away`, `away:<id>`).

**Puhas loogika** (`kodu.dart`, veebi nimedega): `awayRowValue`, `todayStr`, `maxAwayDays`, `awayPreset(offset)` → `(from, to)`, `awaySavedText(data)`, `awayRemovedText(data)`, `minePaneTitle('away')`. Kõik veebi järgi `kodu-next.json`-is: `kodu-kopia.test.js` jooksutab veebi `presetAwayMonth`-i, `addAway`-i ja `removeAway`-i (stubitud `fetch` ja `confirm`) ning rea ja paani märgendi. Juhtumid:
- read: makstud kodu kahe perioodiga ja ilma, enne lisaandmeid;
- eelvalikud aasta vahetusel Tallinnas (seal juba 1. jaanuar) ja New Yorgis (veel 31. detsember: täna = kuu viimane päev), liigaasta veebruar;
- vastused: 0, 1, 3 tühistatud; `kept` lisateenusega ja partneriga, ka New Yorgis; `away` puudu; 400 kaart, ainult `et`-ga kaart, lause; 429; 500; vastust pole üldse;
- eemaldamine: `restored` 0 ja 2, tühi vastus, 404 kaart, 401, 500, vastust pole üldse;
- Aucklandi kodu detsembri perioodiga (UTC+13).

**Tekstid** (veebist sõna-sõnalt, `homekeys.js`): `awayRow`, `awayAddDates`, `awayLead`, `fromLabel`, `untilLabel`, `awayNotePh`, `awayNextMonth`, `awayThisMonth`, `awaySave`, `marking`, `awaySaveFail`, `awaySavedNone`, `awaySavedOne`, `awaySavedMany`, `awayKept`, `awayRemoveAsk`, `awayRemoved`, `awayRestored`, `awayRemoveFail`, `removing`, `docRemove`. Uut `app.*` teksti pole.

**Testid.**
- `kodu_test`: veebi juhtumid, ka telefoni kohaliku kellaga, ja päringu aadress ja keha (`HomeView.awayBody`) veebi `fetch`-i vastu. Veebi pool kontrollib lisaks, et rea kõrvaltekst ja perioodi rida (päevad ja „Eemalda“) ning paani sõnad, piirid ja nupu puhkamine pole muutunud; Aucklandi kodu näitab veebi päeva-hilja viga.
- `home_state_test` („osa 7c“):
  - keha (`to` tühjana = `from`) ja 200 (nimekiri, visiit kohe tühistatud ka ebaõnnestunud laadimise järel, `reload`);
  - enne vajutust küsitud lisaandmed ei võta uut perioodi ära;
  - kadunud vastus leitud (võrguta ja 503) → üks POST ja `saved`;
  - leidmata → `netFail` või `awaySaveFail`, samade päevadega periood enne vajutust ei loe;
  - kahtlus: järgmine vajutus loeb enne ega saada teist korda, kahtlustatud vajutuse 400 leiab hilja jõudnud perioodi, teised päevad saadavad kohe;
  - märkuse lõikamine; lisaandmeteta loeb enne;
  - 400 lause ja `loadExtras`, 429, 401; korraga üks;
  - eemaldamine 200 (ainult elavad), 404 ja kadunud vastus.
- `screens_test` („Konto (pere)“):
  - rida ja väärtus; ekraan, eelvalik, „Märgin…“ lukustab kõik ja tagasi; salvestus → lause ja tühi vorm;
  - viga jätab vormi; „Eemalda“ küsib, „Loobu“ ei saada, eemaldamine → rida kaob ja lause;
  - kalendrite piirid (täna, +730, algus + 180) ja hilisem algus tühjendab lõpu;
  - Kodu „Muuda eemalolekut“ avab ekraani „‹ Kodu“-ga, makstud koduta nuppu pole;
  - ülevoolu maatriksis „perioodid, kuupäevad ja viga“ ja „salvestatud alles jäänud visiitidega“, Konto kolme perioodiga.
- `row_words_test`:
  - Konto ja mõlemad eemaloleku juhtumid 320 ja 390 px juures, ×1,3, ×1,5 ja paks, 4 keelt, ühtki sõna ei lõigata;
  - perioodide read 320–430 px juures kuni ×1,94, ka paksu kirjaga, 4 keelt: ühtki sõna ei lõigata, et 390 px juures on „Eemalda“ päevade kõrval ja vene 320 px ×1,94 juures nende all;
- Mutatsioonivoor (50 + 13 parandustele): iga ellujäänud mutant sai oma testi (kahtlus ja `had`, 5xx ja 401 lugemata, 404 järel laadimine, `maxAwayDays` 5 ja selle piir, „Eemaldan…“ ainult oma real, vana rida kaob vajutusel, lisaandmeteta avamine, Kodu nupp kustutab „Sobib“ rea).
  - märkus jääb klaviatuuri kohale 320×568 juures kuni ×1,94, ka paksu kirjaga, et, ru ja es, ja „Märgi eemalolek“ on kerides kättesaadav.

**Veebist erineb (7c):**
- Kuupäevad on üksteise all. Lõpu kalender lõpeb 180 päeva pärast algust, ja uus algus, mis on lõpust hiljem või sellest liiga kaugel, tühjendab lõpu.
- Kadunud vastuse järel kontrollib rakendus, kas eemalolek jõudis kohale, ja sama päevade järgmine vajutus kontrollib enne. Veeb ütleb võrguta „Ühendust ei ole“ ja serveri vea korral „Eemalolek ei salvestunud“, ning kordus annab kattumise vea või teise kirja.
- Kui lisaandmeid pole ja neid ei saa lugeda, ei saada rakendus midagi ja ütleb „Ühendust ei ole“. Veeb saadab ikka.
- Mõlemad kalendrid lõpevad kahe aasta pärast (nagu 6c). Veebi kuupäevaväljal ja serveris seda piiri ei ole. Kalender on ainult kalendrivaates: pliiatsi sisestusrežiim räägiks Materiali teie-vormis eesti keelt („Sisestage kuupäev“); sama on 6c-s.
- Märkus lõigatakse saates 300 UTF-16 ühiku peale, viimane märk terve. Välja piir loeb märke, nii et pikk emojide rida on väljal terve, aga saadetakse lühemana. Veebi `maxlength` peatab trükkimise.
- Perioodi real läheb „Eemalda“ päevade alla, kui päevade pikim sõna selle kõrvale ei mahu (vene ja hispaania keel 320 px juures, suur kiri). Link hoiab „Eemaldan…“ laiust, nii et rida ei liigu.
- Tühistatud visiidid kaovad Kodust ja Aegadest kohe. 400 laadib nimekirja uuesti.
- Eemaldamise järel kaob rida kohe ja möödunud eemalolekuid nimekirja ei tule. Veeb paneb vastuse kõik perioodid nimekirja kuni laadimiseni.
- Korduv eemaldamine, mis saab 404, ja kadunud vastusega eemaldamine, mille periood on lisaandmetest kadunud, ütlevad „Eemalolek on kustutatud“. Veeb ütleb vastavalt „Eemalolekut ei leitud“ ja „Ühendust ei ole“ või „Eemalolekut ei saanud kustutada“.
- Päringu ajal on väljad ja tagasi lukus. Lahkumine tühjendab vormi ja read (veebis jäävad lehele).
- Kodu „Muuda eemalolekut“ avab „Olen eemal“ ekraani. Veebis avab see Ajad, mille kõrvalkaardil on vorm, märkus perioodi all ja „Praegu eemal“. Rakenduse Aegadel kõrvalkaarti ei ole. Makstud koduta nuppu ei ole. Veebis avab see Ajad, kus vorm on samuti peidus.

**Piirid.**
- Server ei kirjuta tehinguna. Kui kahtlustatud vajutuse kontroll ei leia perioodi, sest esimene päring alles tühistab visiite (Cal.com), võib teine saata ka siis, kui esimene hiljem kohale jõuab: üks periood võidab ja tuleb kaks kirja. Päris lahendus on serveris ja on oma muudatus.
- Server kirjutab kogu `awayPeriods` loendi üle ja viimane kirjutus võidab. Kui see võidujooks juhtub, jääb kaotanud perioodi id ainult visiitidele, mille see tühistas. Võitnud perioodi „Eemalda“ toob tagasi ainult oma id-ga visiidid, nii et need jäävad tühistatuks. Veebil on sama auk.
- Kahtlus on üks korraga (nagu 6b ja 6d). Kui kaks eri päevadega vajutust kaotavad vastuse, unustab teine esimese. Esimeste päevade kordus saadab kohe ja võib saada „See aeg kattub…“ oma perioodi kohta.
- Kui kadunud vastus leitakse, ütleb rida ainult „Salvestatud“, ilma alles jäävate visiitideta. Tühistatud visiidid kaovad Kodust alles laadimise järel. Alles jäänud visiidi kaardil on Kodus rida „Visiidi päeval oled eemal.“
- Sama päevade kordus teise märkusega loetakse salvestatuks, kui periood on kohal. Uus märkus koduhoidjani ei jõua.
- Iga pereliige (ka üürnik) saab eemaloleku märkida, nagu veebis.

**Veebi vead, mida 7c kordab.**
- Paljas kuupäev loetakse UTC keskpäeval ja vormistatakse kodu vööndis (`kuupaev.mjs:11`), nii et UTC+13 kodu (Auckland suvel) näeb `awayRange`-i päev hiljem. Kalendri väljad kasutavad `pickedDay`-d ja on õiged. Parandus on veebi ja rakenduse ühine.
- Küsimus „Kustutad eemaloleku?“ ja nupp „Eemalda“ ei ole sama sõna, ka en („Delete the away dates?“ ja „Remove“) ja es („¿Eliminar…?“ ja „Quitar“). Veebi `confirm()` ei näita neid koos. See on /keelekontroll-i ühine veebi ja rakenduse muudatus.
- Vahemik murdub kuupäeva sees („20. detsember – 3.“ / „jaanuar 2027“, vene „г.“ uue rea alguses), sest `Intl` kirjutab tavalised tühikud. Lahendus on sisetühikud kuupäevas, veebis ja rakenduses korraga.

**Failid:** `mobile/lib/home/{kodu,home_state,konto_screen,kodu_screen}.dart`, `mobile/assets/texts.json`, `mobile/test/{kodu,home_state,screens,row_words}_test.dart`, `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris:**
- kodu kahe visiidiga järgmisel nädalal → eemalolek → visiidid `cancelled`, `awayPeriods` 1, kirjad perele ja koduhoidjale;
- lõigatud vastus → üks periood ja kirjad ainult üks kord;
- eemaldamine → visiidid tagasi ja kirjad;
- 4 keelt 320 px ja ×2.

### Osa 7d: Pere ja Inimesed sinu kodu juures

**Mida pere näeb.** Konto real „Pere“ (kõrval pereliikmete nimed) on omaniku kaart ja pereliikmete kaardid. Omanik lisab inimese nime, telefoni ja e-postiga, märgib ta üürnikuks või eemaldab. Need inimesed saavad samad kalendrikutsed ja sisenevad oma e-postiga. Konto kolmanda rühma rida „Inimesed sinu kodu juures“ näitab spetsialiste, kes kodus käivad. Omanik saab spetsialisti eemaldada ja saata kutselingi tööle, mida keegi veel ei tee.
Selle pärast ei pea pere enam veebi avama, et pereliiget lisada, üürnikku märkida, spetsialisti eemaldada või oma inimest kutsuda.

**Standard (7d).** Omanik lisab pereliikme ühe vormiga ja ühe vajutusega. Spetsialisti eemaldamine küsib enne, rida kaob kohe ja pärast laadimist ei näita Kodu tema visiite. Kutse link on ühe vajutusega telefoni jagamises. Kadunud vastus ei tee teist kutset ega topelt pereliiget.

**Allikas.**
- Märgend: `assets/js/minu/minu.js:152–155` (rida „Pere“, kõrval `peopleRowValue`), `:180–183` (rida „Inimesed“, `x-show` `partners.length || (viewer && viewer.primary && invitableRoles.length)`), `:128–133` (`inviteBox`), `:434–458` (Inimesed), `:461–510` (Pere).
- Loogika: `minu.html:339` (`contacts` iga laadimisega serveri omaks), `:411–420` (`addContact`, `removeContact`), `:524–547` (`saveContacts`), `:755–767` (`disconnectPartner`), `:818` (`invitableRoles`), `:830–868` (`sendHomeInvite`, `copyHomeInvite`), `:1441` (`partners`), `:1912` (`openMine` tühjendab kutse rea, vea ja „Kopeeritud“), `:1930–1944` (pealkirjad), `:1973` (`peopleRowValue`).
- Server:
  - `POST /api/me/contacts` (`functions/haldus.js:6424`): ainult omanik (403), `sanitizeContacts` (`haldus-core.js:658`: kuni 6, nimeta ja e-postita kaart kaob, vale e-post 400 serveri lausega, kordus kaob, `id` jääb, mis tuli). Kirjutab kogu nimekirja ja `contactEmails` üle ja jätab omaniku e-posti välja. Kirja ei saada.
  - `POST /api/me/providers/disconnect` (`:6327`): 10/min, ainult omanik, 400 `Invalid category` ja `Active subscription` inglise sõnadega. Tühistab selle spetsialisti tulevased visiidid ilma kirjata, koristajal ka graafiku. Kui spetsialisti pole, on vastus 200.
  - `POST /api/haldus/invite-partner` (`:4522`): 8 / 10 min, 403 keelekaardiga, kodu ja töö kohta üks lahtine link, nii et kordus annab sama lingi.
  - `extras.partners` (`:6040`, `canDisconnect`), `extras.maxContacts` (`:6118`).
- Pereliikme sessioon kehtib, kuni tema e-post on `contactEmails`-is (`haldus-core.js:1749`). Eemaldatud või muudetud e-postiga liige saab järgmisel päringul 401. Üürnik on `viewerRole` järgi `tenant`.

**Konto read:**
- `people` on rühmas 1 `deal` järel (veebi järjekord): nimi `whoNotified`, kõrval `peopleRowValue` (pereliikmete nimed komaga), tühjana kõrvalteksti pole.
- Kolmas rühm on nähtav koos reaga `partners` (`mineRows`): nimi `homePeopleTitle`. Hooldus, Anna kodu üle ja Kustuta konto tulevad 7e ja 7h-s.

**Pere** (`konto_screen.dart`, `HomePeopleScreen`, `_KontoFrame` pealkirjaga `whoNotified`):
- 12 px `whoElse` `sans(14)` tuhmilt.
- 20 px omaniku kaart, 12 px vahega iga pereliikme kaart. Kaart on `PSheet` 20/16 px sisuga: ring 32 px initsiaaliga `sans(12)` (omanik mustal, pereliige kreemil), 12 px, nimi `sans(16)` ja rida `sans(14)` tuhmilt (kumbki ühel real kolmikpunktiga), 12 px, paremal `Eyebrow` silt.
  - Ring kasvab kirjaga (`max(32, scale(12) × 2,5)`), sest veebi `w-8 h-8` on rem-ides. Kui nime pikim sõna sildi kõrvale ei mahu (suur kiri, pikk silt nagu „PROPIETARIO“), on silt 4 px ridade all, ja kui ka seal ei mahu, kaardi servast.
  - Omanik: `customerName`, `customerEmail`. Silt on `ownerBadge`, kui vaataja on pereliige (`viewer.primary == false`), muidu `youShort`.
  - Pereliige: nimi või `newPerson`, rida `[email, phone]` „ · “-ga või `sameTimes`. Silt on `youShort`, kui vaataja on pereliige ja see on tema e-post, muidu `tenantOn` või `household`.
- Muutmise ajal on igal kaardil rea all 16 px joon ja väljad üksteise all, igaüks 16 px vahega: `Labelled(nameLabel, PField(hint: namePh))` (suure algustähega, kuni 120), `Labelled(phoneLabel, PField(hint: phonePh))` (telefoni klaviatuur, kuni 40), `Labelled(emailLabel, PField)` (e-posti klaviatuur, kuni 320). Piirid on serveri omad. Üürnikul on 12 px `tenantHint` tuhmilt. Siis `Wrap` kahe lingiga servades: `makeTenant` või `household` (vahetab rolli) ja `docRemove` (kaart kaob vormist).
- 8 px rida servades (ainult omanikule): `PLink(addPerson)`, mis puhkab, kui kaarte on `maxContacts` (`extras.maxContacts`, muidu 6), ja `PLink(edit)`, kui pereliikmeid on ja vorm pole lahti.
- 12 px `ErrLine` või `liveRegion`-iga `saved` 3 sekundit (veebi `contactsSaved`).
- 16 px lai `PGo` „Salvesta“, mis salvestamise ajal on „Salvestan…“ (`docSaving`), ja 4 px all keskel `PLink` „Loobu“ (`docCancel`), mis paneb laaditud nimekirja tagasi ja kustutab mustandi (7b „Loobu“). Mõlemad on ainult omanikule ja muutmise ajal.
- Vorm on ekraani oma: „Muuda“ ja „Lisa inimene“ kopeerivad nimekirja, „Lisa inimene“ lisab tühja kaardi `{name: '', email: '', phone: '', notify: true, role: 'household'}` ilma `id`-ta. Iga vormikaart on ekraani objekt oma võtmega (`ObjectKey`, nagu töölaua 4d kontaktid `desk/home_parts.dart:135–144`), nii et ülemise kaardi eemaldamine jätab trükitu õigele kaardile. Veeb kasutab selleks `new-…` id-sid (`minu.html:414–415`). Lahkumisel jääb lahtine vorm `HomeState.peopleDraft`-i ja järgmine avamine näitab seda (7b `profileDraft` muster), nagu veebis jääb vorm lehele.
- Salvestamise ajal on väljad `ExcludeFocus` + `IgnorePointer` (7b), lingid ja tagasi puhkavad (`kontoBusy` `contacts`).
- Pereliige ja üürnik näevad sama nimekirja ilma väljade ja nuppudeta.

**Inimesed sinu kodu juures** (`HomePartnersScreen`, pealkiri `homePeopleTitle`):
- Ekraan laadib lisaandmed avamisel, kui need puuduvad või kui kodu tüüp on pärast viimast lugemist muutunud (`HomeState.typeChanged`: 7b `setHomeType` 200 paneb selle, lisaandmete vastus kustutab). Tüüp muudab `categories`-it (korteril pole aeda, `haldus.js:6083`), aga tüübi 200 toob ainult `maintenance`-i, nii et muidu näitaks „Kes veel käib?“ vana tööde nimekirja. Nii lubas 7b. Igal avamisel ei laadita, sest lisaandmete laadimine võib saata spetsialistile kirja (`home_state.dart` `loadExtras`). Veeb ei laadi. Ebaõnnestunud laadimise korral on 16 px `_failed` (rida ja „Proovi uuesti“) nagu Teavitustes. Tüübi muutuse järel ütleb `_failed` ka siis, kui vanad lisaandmed on olemas (`_runExtras` paneb `extrasError`-i, kui `typeChanged`), ja tööde lingid puhkavad, kuni uue tüübi tööd on laaditud.
- Kui `partners` ei ole tühi, on 20 px `PRows`. Igal real (20/14 px) on `Eyebrow(label)`, 4 px, `name · businessName` `sans(16)` ja 2 px `[phone, email]` „ · “-ga `sans(14)` tuhmilt. Mõlemad on ühel real kolmikpunktiga ja tühi rida puudub. Kui „telefon · e-post“ ühele reale ei mahu, on telefon oma real ja murdub vajadusel tühikute kohalt, nii et number jääb terveks, ja e-post on oma real kolmikpunktiga. Paremal on 12 px vahega `PLink` „Eemalda“, kui vaataja on omanik ja `canDisconnect`. Kui silt või telefon lingi kõrvale terve ei mahu, on link ridade all. Selle rea päringu ajal on link „Eemaldan…“ (`removing`) ja hoiab kahest sildist laiema laiust (7c).
- 12 px `ErrLine` eemaldamise veaga.
- Kui vaataja on omanik ja `invitableRoles` ei ole tühi: 32 px (spetsialistidega) või 20 px, `Eyebrow(whoElseComes)`, 8 px `invitePeopleLead` tuhmilt, 4 px `Wrap(spacing: 20)` lingid `c.label`. Vajutatud link on päringu ajal „Saadan…“ (`telliSending`) ja kõik lingid puhkavad. Iga link hoiab oma sildi ja „Saadan…“ laiema laiust, nii et järgmine töö ei liigu.
- 14 px 7a lingikast (`_LinkBox`, Soovita ekraani oma tõstetakse välja): viimati vajutatud töö link ja „Kopeeri“ / „Kopeeritud“. Kopeeritav on kasti kutsuja oma: Soovita kopeerib palja lingi, Inimesed lause koos lingiga (`copyHomeInvite`). 12 px `ErrLine` kutse veaga.
- Kast, kutse viga ja „Kopeeritud“ on ekraani olek: uuesti avades kasti ei ole, kuni tööd vajutatakse (veebi `openMine`). Iga vajutus kustutab vea ja „Kopeeritud“ (`minu.html:832–834`).
- Eemaldamine küsib enne `disconnectAsk` dialoogis „Loobu“ ja „Eemalda“ (6b muster).

**Päringud** (`HomeState`; korraga üks Konto päring, `kontoBusy` `contacts`, `partner:<category>`, `invite:<role>`; 401 logib välja ja annab `null`):
- **`saveContacts(draft)`**, `POST /api/me/contacts {contacts}`. Keha teeb `HomeView.contactsBody`: kaardid, millel on nimi või e-post (nagu veebis), igaüks `{id, name, email, phone, notify, role}`. Laaditud `id` ja `notify` lähevad muutmata tagasi (töölaud võib `notify` `false`-iks panna, `haldus.js:4826–4830`, ja sellest sõltub, kes kirja saab, `haldus-core.js:781`). Server hoiab ainult need kuus välja (`sanitizeContacts`). Uuel kaardil `id`-d pole, server annab selle.
  - 200 `{contacts}` → `me.order.contacts` (7b `_savedProfile` muster: enne 200-t küsitud `GET /api/me` vastus ei too vana nimekirja tagasi), vorm kinni, „Salvestatud“.
  - Kadunud vastus (võrguta või ≥ 500) → `reload()`, `netFail` või `contactsSaveFailed`, vorm jääb. Kordus on ohutu, sest server kirjutab kogu nimekirja üle.
  - 400 keelekaardiga → serveri lause rakenduse keeles (nimetab vale aadressi), 429 → `errMany`, muu → `contactsSaveFailed`.
- **`disconnectPartner(p)`**, `POST /api/me/providers/disconnect {category}`:
  - 200 → rida kaob kohe: `extras.partners`-ist võetakse selle töö kirje (`_merges++`) ja `HomeState.inviteUrls[category]` kustub, sest vana link võis olla just selle spetsialisti kasutatud ja server seda enam ei seo (`haldus-core.js:1636`). Koristaja puhul kaovad ka `me.order.provider` ja `extras.provider`, sest `hasCleaner` loeb mõlemat (`kodu.dart:123`): Kokkuleppe ja Soovita read ning Aegade „Tagasiside“ kaovad kohe. Kodu kaart „Kirjuta Kristile“ loeb järgmise visiidi koristajat ja kaob laadimise järel. „Viimane visiit“ jääb nagu veebis (`minu.html:2227`). Siis alati `reload()`, mis loeb ka lisaandmed: tühistatud visiidid kaovad Kodust ja Aegadest ning vabanenud töö tuleb „Kes sinu kodus veel käib?“ alla.
  - Vastuses tühistatud visiitide id-sid ei ole (`haldus.js:6364`) ja `/api/me` visiitidel pole `providerId`-d, nii et rakendus visiite ise ei märgi. Kui laadimine ebaõnnestub, jäävad need Kodule järgmise laadimiseni (Piirid).
  - Kadunud vastus → `_extrasFresh()`. Otsus loeb serveri nimekirja `extras['partners']` otse, mitte getterit `partners`, sest tühja nimekirja korral toob getter tellimuse koristaja tagasi. Kui selle töö kirjet seal pole, on spetsialist eemaldatud nagu 200 puhul. Muidu `netFail` (võrguta või lugemata) või `maintFailed`. Kordus on ohutu: spetsialistita kodu saab 200 (`haldus.js:6343`).
  - 429 → `errMany`, muu → `maintFailed`. Serveri inglisekeelseid sõnu ei näidata.
- **`sendHomeInvite(role)`**, `POST /api/haldus/invite-partner {role, lang}`:
  - Link jääb `HomeState.inviteUrls[role]`-i kogu sisselogimise ajaks. Sama töö uus vajutus serverilt ei küsi, vaid avab jagamise uuesti nagu veeb (`minu.html:835`, `:855–858`). Spetsialisti eemaldamine kustutab selle töö lingi.
  - 200 `{url}` → kast näitab linki. Ekraan avab telefoni jagamise tekstiga `inviteShareText + ' ' + url`, sama mis „Kopeeri“ kopeerib. Kui jagamine ei avane, jääb link kasti nagu veebis.
  - Viga → `homeErrText(…, telliFailed)` (403 serveri lause, 429 `errMany`), võrguta `netFail`. Kordus on ohutu, sest server annab sama lahtise lingi (`haldus.js:4536–4540`).
- `shareParams(text, origin)` (`desk/homes_screen.dart`) on puhas funktsioon oma testiga, sest ekraanitestid asendavad `shareSheet`-i: tühikuta tekst läheb `ShareParams(uri:)`-na nagu praegu, tühikuga (`\s`) tekst `ShareParams(text:)`-na, sest `ShareParams` ei luba mõlemat korraga. Kõik praegused kutsujad (töölaua kutse, kolleeg, Soovita) annavad palja lingi ja jäävad samaks.

**Puhas loogika** (`kodu.dart`, veebi nimedega): `peopleRowValue`, `contacts`, `ownerBadge`, `contactBadge(c)`, `contactLine(c)`, `maxContacts`, `contactsBody(list)`, `partnerLine(p)`, `partnerContact(p)`, `canDisconnect(p)`, `inviteShown`, `inviteText(url)`, `minePaneTitle('people' | 'partners')`. Kõik veebi järgi `kodu-next.json`-is. `kodu-kopia.test.js` jooksutab veebi Pere ja Inimeste märgendit, `saveContacts`-i, `disconnectPartner`-it, `sendHomeInvite`-i ja `copyHomeInvite`-i (stubitud `fetch`, `confirm`, `navigator.share` ja `navigator.clipboard`). Juhtumid:
- kodud: omanik kahe pereliikme ja üürnikuga, pereliige (`primary: false`, tema e-post nimekirjas), tühi nimekiri, kuus pereliiget;
- spetsialistid: koristaja ja meister ettevõtte nimega, `canDisconnect` jah ja ei, ainult `order.provider` enne lisaandmeid, kutsutavad tööd ja mitte ühtegi;
- vastused: salvestus 200, 400 keelekaart, 400 lause, 403, 429, 500, vastust pole; eemaldamine 200, 400, 500, vastust pole; kutse 200, 403 keelekaart, 429, 500, vastust pole;
- veebist salvestatud `new-…` kaart, ainult e-postiga kaart (nimi on e-post, `haldus-core.js:676`), töölaua `notify: false`; koristaja ainult tellimusel tühja `extras.partners`-iga.
- Veebi ja rakenduse keha võrreldakse nii, et `new-…` id jääb välja, sest veebi uuel kaardil on juhuslik `new-…` id. Veebist salvestatud `new-…` kaardi väljad on veebis alati lahti (`minu.js:482`): võrdlus märgib selle teadlikuks erinevuseks.

**Tekstid** (veebist sõna-sõnalt, `homekeys.js`): `whoNotified`, `whoElse`, `ownerBadge`, `newPerson`, `sameTimes`, `household`, `tenantOn`, `nameLabel`, `namePh`, `phoneLabel`, `phonePh`, `emailLabel`, `tenantHint`, `makeTenant`, `addPerson`, `contactsSaveFailed`, `homePeopleTitle`, `whoElseComes`, `invitePeopleLead`, `disconnectAsk`, `inviteShareText`. Rakendusel on juba `youShort`, `edit`, `saved`, `docSaving`, `save`, `telliSending`, `copyWord`, `copiedWord`, `telliFailed`, `docRemove`, `removing`, `maintFailed`, `errMany`, `netFail`. Uut `app.*` teksti pole.

**Testid.**
- `kodu_test`: veebi juhtumid (read, pealkirjad, mõlemad ekraanid, päringute aadress ja keha, vastuste read). Veebi pool kontrollib lisaks, et paanide sõnad ja nende järjekord pole muutunud.
- `home_state_test` („osa 7d“): keha (uuel kaardil `id`-d pole, tühi kaart jääb välja, `notify: false` jääb); koristaja 200 → `hasCleaner` väär enne laadimist ja ka ebaõnnestunud laadimise järel; kadunud vastus ja tühi `extras.partners` → eemaldatud; eemaldamine kustutab selle töö lingi; tüübi 200 järel on lisaandmed vanad kuni järgmise vastuseni; 200 ja enne seda küsitud `GET /api/me` ei too vana nimekirja; kadunud vastus laadib ja vorm jääb; 400 lause, 429, 401; eemaldamine 200 (spetsialist kaob kohe, koristaja ka `order.provider`-ist, `reload`), kadunud vastus leitud ja leidmata, 429; kutse 200 jääb meelde ja teist päringut ei tule, 403 lause, kadunud vastus; korraga üks.
- `home_state_test` võrdleb ka iga päringu aadressi ja keha `kodu-next.json`-i veebi juhtumitega (`people`, `want.request`). `kodu_test` märgib teadlikuks erinevuseks ainult `new-…` kaartide väljad ja loeb, et neid on.
- `screens_test` („Konto (pere)“):
  - read, kõrvaltekst ja kolmas rühm;
  - Pere omanikule: „Lisa inimene“ avab tühja kaardi väljadega, „Märgi üürnikuks“ näitab vihjet, „Eemalda“ võtab kaardi, salvestus → „Salvestan…“ lukustab väljad ja tagasi, siis „Salvestatud“ ja vorm kinni; viga jätab vormi; kuuenda kaardiga „Lisa inimene“ puhkab;
  - Pere pereliikmele: sildid „Omanik“ ja „Sina“, välju ja nuppe pole;
  - Pere: kaardi eemaldamine uue kaardi kohalt jätab trükitu õigele kaardile;
  - Inimesed: read, „Eemalda“ küsib, „Loobu“ ei saada, koristaja eemaldamine → rida kaob ja Kontol pole Kokkulepet ega Soovitat; kutse → jagamise tekst, kast ja „Kopeeri“ → „Kopeeritud“ ja lõikelaual sama tekst; teine vajutus ei tee päringut ja jagab uuesti; „Kopeeritud“ kaob järgmisel vajutusel; tüübi muutuse järel laadib Inimesed lisaandmed üks kord;
  - salvestamata vorm on järgmisel avamisel alles, „Loobu“ paneb nimekirja tagasi ja ei saada midagi;
  - „Muuda“ ja „Salvesta“ saadavad vaigistatud inimese ja üürniku sellisena, nagu nad on; alumise kaardi „Eemalda“ võtab selle kaardi;
  - „Eemaldan…“, „Saadan…“ ja „Salvestan…“ ajal puhkavad teised lingid; eemaldamise viga on ekraanil; uus töö kustutab eelmise kutse vea; pereliikmel ja `canDisconnect: false` real „Eemalda“ pole;
  - töö link hoiab „Saadan…“ ajal laiust ja järgmine töö ei liigu;
  - tüübi muutuse järel ebaõnnestunud laadimine ütleb seda, vana tüübi töö ei saada, „Proovi uuesti“ toob uue tüübi tööd;
  - ülevoolu maatriksis Pere muutmisega ja Inimesed kutsekastiga.
- `row_words_test`: Pere kaardid siltidega ja väljadega (omaniku ja pereliikme vaade) ning Inimeste read ja tööde lingid 320–430 px juures kuni ×1,94, ka paksu kirjaga, 4 keelt: ühtki sõna ei lõigata. Nimi hoiab pikimat sõna (või kogu rea laiust, kui sõna on sellest laiem), telefon on terve, kui rida selle mahutab, ja initsiaali kõrgus mahub ringi.

**Veebist erineb (7d):**
- Uus pereliige saab serveri `id`. Veeb saadab `new-…` id ja server hoiab seda alles, nii et veebis jääb salvestatud uue inimese kaart muutmisvormi lahti.
- Pere vormi all on „Loobu“, mis paneb laaditud nimekirja tagasi. Veebis seda pole: seal jääb vorm lehele kuni laadimiseni. Rakenduses jääb salvestamata vorm samamoodi lahkudes alles.
- Vale e-posti korral ütleb rakendus serveri lause, mis aadressi nimetab. Veeb ütleb alati `contactsSaveFailed`.
- Spetsialisti eemaldamisel on „Eemaldan…“, viga öeldakse ja kadunud vastuse järel kontrollitakse. Tühistatud visiidid kaovad Kodust laadimise järel. Veeb vaikib vea korral ja näitab tühistatud visiite kuni lehe laadimiseni.
- Jagamise tekst on sama, mis kopeeritakse. Veebi `navigator.share({text, url})` annab rakendusele need eraldi.
- Päringu ajal on väljad, lingid ja tagasi lukus: Peres „Lisa inimene“, „Muuda“, rolli link ja „Eemalda“, Inimestes kutse ajal ka spetsialisti „Eemalda“. Veeb lukustab ainult nupu.
- Uus pereliige saadab `role: 'household'`. Veebi uuel kaardil rolli pole ja server paneb sama.
- Väljad lõpetavad trükkimise serveri piiril (nimi 120, telefon 40, e-post 320) ja nimi algab iga sõna suure tähega. Veeb võtab rohkem ja server lõikab vaikselt.
- Suure kirjaga läheb Pere silt ridade alla ja Inimeste „Eemalda“ telefoni alla, ring kasvab kirjaga. Telefon, mis ühele reale ei mahu, on oma real terve. Veeb lõikab selle kolmikpunktiga.
- Koristaja eemaldamise järel kaob ta rakenduses kohe nimekirjast ning Kokkuleppe ja Soovita ridadest, Kodu „Kirjuta“-kaardilt laadimise järel. Veeb laadib ainult lisaandmed (`minu.html:763`), nii et tühja nimekirja korral toob `partners` ta tellimusest tagasi ja `hasCleaner` jääb tõeks kuni lehe laadimiseni.
- Konto rea „Pere“ kõrval on salvestatud nimed. Veebis näitab rida ka salvestamata nimesid (`minu.html:1973` loeb vormi).
- Veebist `new-…` id-ga salvestatud kaart on rakenduses tavaline kaart. Veebis on selle väljad alati lahti (`minu.js:482`).
- Kutse link jääb meelde kogu sisselogimise ajaks, mitte lehe eluks. Eemaldamine kustutab selle töö lingi.
- Inimesed laadib lisaandmed avamisel, kui need puuduvad või kodu tüüp muutus (7a muster, 7b lubadus), ja ütleb ebaõnnestumise ridaga „Proovi uuesti“. Veeb ei laadi.

**Veebi sõnastus, mida 7d kordab** (parandus veebis ja rakenduses koos, `/keelekontroll`): vene „Отключить этого специалиста…?“ ja nupp „Удалить“, hispaania „¿Desvincular…?“ ja „Quitar“ ei kasuta sama tegusõna. Veebi `confirm()` ei näita neid koos, rakenduse dialoog näitab.

**Piirid.**
- Nimekiri kirjutatakse tervikuna üle ja viimane salvestus võidab. Kirjutajaid on neli: pere (`haldus.js:6432`), koduhoidja töölaud veebis ja rakenduses (`haldus.js:4826–4830`), „Lisa klient“ (`haldus.js:3173`) ning kustutamine ja üleandmine (`haldus-core.js:2537–2540`, `haldus.js:6402`). Vorm, mis avati enne koduhoidja muudatust, kustutab salvestades tema lisatud inimese või tema `notify` valiku. Veebil on sama.
- Koristaja eemaldamise järel jäävad tühistatud visiidid Kodule, kui järgmine laadimine ebaõnnestub, kuni järgmise laadimiseni.
- Pereliikme eemaldamine või tema e-posti muutmine logib tema seadmed välja, sest server ei leia teda enam. Kordus pärast kadunud vastust annab uutele kaartidele uue `id`, mida keegi ei kasuta.
- Omaniku e-post jääb nimekirjast vaikselt välja (server), nagu veebis.

**Markole teadmiseks** (veebi käitumine, mida 7d kopeerib; server ei muutu):
- Spetsialisti eemaldamine ei saada kirja ega teadet kellelegi: ei spetsialistile ega teistele pereliikmetele. Cal.com-i broneeringut ei tühistata ja visiidiga seotud soov jääb kinnitatuks (`haldus.js:6344–6355`; eemalolek teeb mõlemat, `:2096–2105`).
- Kui sama inimene teeb kodus kahte tööd, tühistab ühe rea „Eemalda“ kõik tema tulevased visiidid ja võib peatada koristuse graafiku (`haldus.js:6347`, `:6361`). Teine rida jääb.
- Eemaldatud spetsialist näeb töölaual edasi selle kodu soove, sest töölaua soove ei filtreerita kodu järgi (`haldus.js:4651–4655`, `:4686`).
- Pere „Eemalda“ või e-posti muutmine logib selle inimese kõigist seadmetest välja (`haldus-core.js:1749`). Lisatud inimene kirja ei saa.
- „Saab samad teated“ on kirjas ka kaardil, millel e-posti pole, kuigi see inimene teateid ei saa (`minu.js:478`).
- Kodu kaart „Viimane visiit · Jäta tagasiside“ jääb ka pärast koristaja eemaldamist, sest see ei vaata, kas koristaja on (`minu.html:2227`).

**Failid:** `mobile/lib/home/{kodu,home_state,konto_screen}.dart`, `mobile/lib/desk/homes_screen.dart` (`shareParams`), `mobile/assets/texts.json`, `mobile/test/{kodu,home_state,screens,row_words}_test.dart`, `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris:**
- omanik lisab kaks inimest, ühe üürnikuna → `contacts` ja `contactEmails`; pereliige siseneb oma e-postiga ja näeb „Omanik“ ja „Sina“ ilma nuppudeta;
- lõigatud salvestus → nimekirjas on inimene üks kord;
- meistri eemaldamine → tema tulevased visiidid `cancelled`, rida kaob, Kodu ei näita neid; koristaja eemaldamine pakkuja arveldusega kodus → `providerId: null`, `schedule.active: false`, visiidid `cancelled`, Kokkuleppe ja Soovita read kaovad;
- ühegi 7d tee järel pole kirjade logis uut kirja;
- kutse → `partnerInvites` üks dokument, kordus annab sama lingi;
- 4 keelt 320 px ja ×2.

**Küsimused Markole** (koondküsimustes lõpus, soovitus esimesena): kas spetsialisti eemaldamine jääb vaikseks nagu veebis (soovitus: jah praegu, eraldi serverimuudatus kirja, Cal.com-i ja soovi jaoks); kas kinnitus ütleb, et tulevased visiidid tühistatakse (soovitus: jah, ühine veebi ja rakenduse muudatus); kas „Saab samad teated“ peitub e-postita kaardil (soovitus: jah, ühine muudatus).

### Osa 7e: Hooldus

**Mida pere näeb.** Konto kolmandas rühmas on rida „Hooldus“. Ekraanil on kodu korduvad hooldustööd tähtaegadega: pere enda read („Sina“) ja koduhoidja read (tema eesnimi). Pere märgib töö tehtuks täna või muul päeval, muudab rütmi, annab töö koduhoidjale või võtab selle endale, eemaldab rea, lisab soovitusest või oma rea ja lülitab meeldetuletuse kirjad välja.
Selle pärast ei pea pere enam veebi avama, et kodu hooldustööd tehtuks märkida või neid lisada.

**Standard (7e).** Avatud real märgib üks vajutus töö tehtuks ja uus tähtaeg on kohe rea kõrval. Kadunud vastus ei tee teist rida.

**Allikas.**
- Märgend: `assets/js/minu/minu.js:184–187` (rida, kolmas rühm `:179`), `:339–432` (paan).
- Loogika: `minu.html:715–719` (`upkeepSuggestions`), `:1318–1394` (`maintenance`, `maintenanceDue`, `maintHomeItems`, `maintProviderItems`, `showProvider`, `providerFirstName`, `nextLabel`, `lastDoneLabel`, `assignMaintenance`, `intervalLabel`, `dueLabel`, `maintenanceAction`, `addSuggestion`, `addCustomMaintenance`, `markMaintenanceDone`, `changeInterval`, `removeMaintenance`), `:476` `failText`, `:2036–2038` `recordDate`, `listDate`.
- Server: `functions/haldus.js:6130–6147` (`POST /api/me/maintenance`, 30/min, iga pereliige), `:5510–5547` (`applyMaintenanceAction`), `:5464–5493` (`serializeMaintenance`), `functions/lib/haldus-core.js:1444–1535` (`sanitizeMaintenanceItem` kuni 30 rida, nimi 2–80, rütm `[1,2,3,6,12,24]`, kuupäev mitte tulevikus; `completeMaintenanceItem`; `maintenanceState` 14 päeva).
- Päring kirjutab `orders`-i kaks välja (`maintenance`, `maintenanceNextDue`). Pere päring kirja ega teadet ei saada. „Teeb …“ ja „Teen ise“ muudavad, kes saab tähtaja meeldetuletuse: koduhoidja oma kogukirjas või pere (`haldus.js:5822–5826`). Koduhoidja töölaual tehtuks märkimine saadab kirja perele (`:4891–4895`). Nagu veebis.
- Tegevuse vastus on tellimuse keeles ja ilma partneriteta (`haldus.js:6135`, `:6146`), lisaandmed on rakenduse keeles ja partneritega (`:6122`). Teavituste ja tüübi 200 on samuti osaline.

**Konto.** Kolmas rühm on nähtav, kui `mineThird` (veebi `:179`). Selles on `partners` (kui `rows['partners']`) ja `upkeep` (alati), nimi `minePaneTitle('upkeep')` = `home.upkeep`. Anna kodu üle ja Kustuta konto tulevad 7h-s.

**Ekraan** (`HomeUpkeepScreen`, uus fail `mobile/lib/home/upkeep_screen.dart` kui `part of 'konto_screen.dart'`, et `_KontoFrame`, `_loadExtras` ja `_failed` jääksid privaatseks; `_KontoFrame` pealkirjaga `home.upkeep`, tagasi „‹ Konto“):
- 12 px (veebi `mt-3`) tuhm `sans(14)`: `maintenanceDue > 0` → `'$n${t(home.dueSuffix)}'`, muidu `home.upkeepLead`. Ekraan laadib lisaandmed igal avamisel (osalise vastuse pärast, vt Allikas). Kui laadimine ebaõnnestub ja lisaandmeid pole, on all `_failed`.
- Enne lisaandmeid on ekraanil juhtlause ja „Lisa oma rida“. Plokid 1–4 ja 7 tulevad lisaandmetega.
- 24 px, plokid 32 px vahega (veebi `mt-6 space-y-8`), igaüks ainult siis, kui on sisu:
  1. **Sina** (`maintHomeItems`): pealkiri `Txt.cardTitle` `home.youShort`, 8 px, siis read. Rida on `.p-line` nupp (`main.css:463–479`: vähemalt 56 px, 8 px üleval ja all, 12 px vahe, alumine joon, külgedel polsterdust pole; rakenduse `PLine` on töölaua `.p-line.h-pad` ja seda ei kasutata). Nimi `sans(16)` vasakul, paremal `dueLabel` `sans(14)` värviga `C.err` (overdue), `C.accent` (due) või `C.muted`. Üks rea vidin (`_UpkeepLine`) teenib Sina, koduhoidja ja soovituse ridu: kui parem pool nime pikima sõna kõrvale ei mahu, läheb see nime alla (7c muster). Vajutus avab rea alla paneeli ja sulgeb eelmise, avatud rea vajutus sulgeb selle. Avatud rida keritakse nähtavale (`Scrollable.ensureVisible`). Rida, mille „Teeb …“ viib koduhoidja plokki, jääb avatuks (sama `id`).
     Paneel (16 px üleval ja all, alumine joon): `hint` tuhmilt `sans(14)`, 4 px `note` `sans(14)`, 16 px (ka ilma vihje ja märkuseta, veebi `mt-4`) `Labelled(home.howOften, PSelect(intervalLabel))` → `pickFromList` rütmidega `maintenance.intervals` → saadab kohe `update` (sama rütm ei saada), 8 px `lastDoneLabel` tuhmilt esimese suure tähega, kui `lastDoneAt` on. Kui „Muu kuupäev“ on lahti: 8 px rida `Expanded(PSelect(pickedDay(date)))` + 8 + `PGo2(small)` `home.markIt`; kui päeva pikim sõna selle kõrvale ei mahu („декабря“ 320 px ja suure kirjaga), on „Märgi“ 8 px päeva all. Siis 8 px `Wrap(spacing: 16)` linke: `home.doneWord` (täna), `home.otherDate` (avab ja sulgeb kuupäeva rea, kuupäev = `maintenance.today`, ütleb ekraanilugejale, kas on lahti), `doneByPrefix + providerFirstName` (kui `showProvider && maintenance.provider && doer != 'partner'`), `home.docRemove` (küsib `maintRemoveAsk` dialoogis „Loobu“ / „Eemalda“). Tellimise link (`serviceId`) tuleb 7f-s „Muu kuupäev“ ja „Teeb …“ vahele. „Märgi“ ja „Tehtud“ õnnestumine sulgeb kuupäeva rea (`minu.html:1376`), ebaõnnestumisel jääb see lahti. Õnnestunud „Tehtud“, „Märgi“, rütm, „Teeb …“ ja „Teen ise“ kerivad avatud rea uues kohas nähtavale (server sorteerib read tähtaja järgi).
  2. **Koduhoidja** (`maintProviderItems`): pealkiri `(showProvider && providerFirstName) || home.housekeeper`. Rida: nimi ja paremal `intervalLabel` tuhmilt. Paneel: tuhm rida `(lastDoneLabel + ' · ' kui on) + nextPrefix + nextLabel` esimese suure tähega, 4 px link `home.iDoIt` (`update doneBy: home`).
  3. `home.nothingYet` tuhmilt, kui ridu pole ja lisaandmed on laadinud.
  4. **Soovitused** (`upkeepSuggestions`, kui neid on): kui ridu on, link `home.addShort` / `home.hideIt` (avab ja peidab); nimekiri on nähtav, kui see on lahti või ridu pole. Iga soovitus on `.p-line` nupp: nimi ja `intervalLabel` tuhmilt → `add catalogId`.
  5. **Oma rida:** link `home.addOwn` (vormi ajal peidus, `minu.js:414`), mis avab vormi: `Labelled(home.whatLabel, PField(label: whatLabel, hint: maintPh, maxLength: 80))` (väli on ekraanilugejale nimega), 20 px `Labelled(home.howOften, PSelect)` (vaikimisi 6), 20 px `Labelled(home.lastDoneField, PSelect)` (tühi või päev), 20 px kaks nuppu kõrvuti: `PGo(small)` `home.addShort` (puhkab, kui nimi on tühi) ja `PGo2(small)` `home.docCancel`; kui sildi pikim sõna poolde ei mahu („Добавить“ 320 px ×1,5), on nad täislaiuses üksteise all. Õnnestunud lisamine ja „Loobu“ sulgevad ja tühjendavad vormi (veebi `maintForm` vaikeväärtused; veebis jätab „Loobu“ vormi alles, aga siis ei saaks valitud „Viimati tehtud“ päeva tühjaks).
  6. Viga: 12 px `ErrLine` oma rea all (veebi `maintError` koht), ka meeldetuletuse kasti viga. Ilmudes keritakse see nähtavale, sest ülemise rea vajutuse rida võib olla ekraani all. Uus vajutus kustutab vea.
  7. **Meeldetuletused:** kui `maintHomeItems` ei ole tühi, 20 px ülemise joonega `PCheck(home.reminderMail)` tuhmilt `sans(14)` (`setReminders`). Õnnestumise järel laadib ekraan lisaandmed.
- Kalendrid (`showDatePicker` nagu 7c: rakenduse sõnad, en `Locale('en','GB')`, ainult kalendrivaade): „Muu kuupäev“ ja „Viimati tehtud“ ulatuvad `maintenance.today` − 3650 päevast kuni `maintenance.today`-ni (veebi `max`; alampiiri veebis pole). `maintenance.today` puudumisel `todayStr`.
- Päringu ajal puhkavad kõik tegevused, väljad ja tagasi (`kontoBusy`, `PopScope`). Veebis puhkavad ainult „Märgi“, „Tehtud“, „Teeb …“, „Teen ise“, soovitused ja „Lisa“.
- Avatud rida, kuupäeva rida, soovituste lüliti ja vorm on ekraani omad (7c): lahkumine tühjendab need. Avatud rida, mida pärast vastust enam pole, sulgub.

**Päring** (`HomeState.maintenanceAction(body)` → `String?`: `''` õnnestus, lause, `null`, kui üks juba käib või 401 logis välja):
- `POST /api/me/maintenance` kehad (`HomeView` ehitab, veebi järgi):
  - `{action: 'add', catalogId}`;
  - `{action: 'add', name, intervalMonths, lastDoneAt: date || null}` (nimi nagu kirjutatud; server trimmib ja lõikab 80 peale);
  - `{action: 'done', itemId, date: date || null}`;
  - `{action: 'update', itemId, intervalMonths}` ja `{action: 'update', itemId, doneBy: 'provider'|'home'}`;
  - `{action: 'remove', itemId}`.
- 200 → `_mergeMaintenance(data.maintenance)` (`_merges++`, nii et enne vajutust küsitud lisaandmete vastus küsitakse uuesti) ja kohe taustal `loadExtras()`. Laadimiseta läheksid kataloogi nimed, vihjed ja soovitused tellimuse keelde ja partneri reale tuleks „Teeb …“ (7a lubadus, `:2424`).
- Kadunud vastus (võrguta või ≥ 500) loeb lisaandmed (`_extrasFresh`) ja kontrollib, kas tegevus jõudis kohale:
  - `add catalogId`: see `catalogId` on ridades;
  - `add name`: selle nime (trimmitud ja 80 UTF-16 ühikuni lõigatud, `haldus-core.js:1466`) ja rütmiga kataloogita ridu on rohkem kui vajutuse hetkel;
  - `done`: kuupäevaga on rea `lastDoneAt` saadetud päev. Ilma kuupäevata on see värske `maintenance.today` või muutus vajutuse-eelsest (server kirjutab oma tänase päeva, mis võib olla pärast keskööd). Juba täna tehtud rea kordus kirjutab sama päeva, nii et „kohal“ on seal kahjutu;
  - `update`: rea `intervalMonths` või `doneBy` on saadetu;
  - `remove`: rida on läinud.
  Leitud → `''`. Muidu `netFail` (võrguta või lugemata) või `maintFailed`.
- Leidmata oma rida jääb meelde (`_maintDoubt`: nimi ja rütm nagu server, ridade arv vajutuse hetkel), sest POST võib serverisse jõuda pärast kontrolli (töölaua 4e õppetund). Sama nime ja rütmiga järgmine „Lisa“ laadib enne saatmist: ebaõnnestunud laadimine ei saada midagi (`netFail`), leitud rida annab `''` ja vorm sulgub. Mälu kustub selle rea 200-ga, kontrolliga või iga laadimise või vastusega, mis näitab rida kohal (ka ekraani uuel avamisel): siis on sama nime uus „Lisa“ uus rida. Kodu vaade ehitatakse lisaandmete muutumisel kohe uuesti, nii et kontroll ei loe vana nimekirja.
- 404 („Tööd ei leitud“) tuleb ainult siis, kui rida tellimusel pole (`haldus.js:5525`): eemaldamisel võtab rakendus rea kohe nimekirjast ja annab `''`, teistel vajutustel serveri lause. Mõlemal juhul laadib ta taustal lisaandmed.
- 400 kataloogi lisamisel („See töö on juba nimekirjas“: kadunud vastus või teine pereliige) loeb lisaandmed: kui see `catalogId` on ridades, on tulemus `''`, muidu serveri lause (ka 30 töö piir).
- Muu 4xx → `homeErrText` (`failText`: 429 → `errMany`, kaart rakenduse keeles, muidu `maintFailed`).
- Korraga üks päring (`kontoBusy`: `maint`).

**Puhas loogika** (`kodu.dart`, veebi nimedega): `maintenanceDue`, `maintHomeItems`, `maintProviderItems`, `upkeepSuggestions` (koduhoidja nähtavusel ilma `warranty-inspection` ja `sealant-check`), `upkeepLead`, `intervalLabel(m)`, `dueLabel(item)`, `dueTone(item)`, `lastDoneLabel(item)` (`recordDate`), `nextLabel(item)` (`nextDueAt + 'T12:00:00Z'` kodu vööndis, kuu ja aasta nagu veebi `formatDate`), `providerItemLine(item)`, `upkeepProviderTitle`, `giveToProvider(item)` (silt või `null`), `maintIntervals`, `maintToday`, `maintBody(...)`, `maintLanded(body, before)`. `minePaneTitle('upkeep')`.

**Veebiga võrdlus** (`kodu-kopia.test.js` ja `kodu-next.json`): `mineAnswer` saab `upkeep`: juhtlause, Sina read (nimi, tähtaeg, toon, vihje, märkus, rütm, viimati, „Teeb …“ või `null`), koduhoidja pealkiri ja read (nimi, rütm, paneeli rida), `nothingYet`, soovitused ja lüliti, meeldetuletuse kast, rütmide sildid. Paani sõnad järjekorras ja `x-show`-d on märgendi kontrollis nagu 7c-s ja 7d-s. Kodud:
- read kõigis olekutes (overdue, due, ok), vihje ja märkusega, viimati tehtud ja tegemata;
- koduhoidja read, `showProvider` sees ja väljas (pealkiri „Koduhoidja“ ja soovitustest kaovad kaks);
- partneri rida (`doer: partner`, „Teeb …“ puudub);
- ridadeta kodu soovitustega, enne lisaandmeid ja ilma koduhoidjata;
- New Yorgi kodu, mille `nextDueAt` on kuu esimene päev (kuu ja aasta kodu vööndis);
- kõik rütmid 1–24.
Tegevused (`FIXTURE.upkeeps`): iga keha veebi `fetch`-i vastu; 200, 400 kaart ja ainult `et`-ga kaart, 404, 429, 500, vastust pole; viga on veebi `maintError`.

**Konto testid muutuvad:** `screens_test` „no third group“ (vaikimisi `viewer` teeb `mineThird` tõeks): nüüd on seal „Hooldus“. Esimese Konto testi loendi lõppu tuleb „Hooldus“. Uus juhtum: ilma `viewer`-i ja partneriteta kodul kolmandat rühma pole.

**Tekstid** (veebist sõna-sõnalt, `homekeys.js`): `upkeep`, `upkeepLead`, `dueSuffix`, `nothingYet`, `maintRemoveAsk`, `howOften`, `otherDate`, `markIt`, `doneWord`, `doneByPrefix`, `housekeeper`, `nextPrefix`, `iDoIt`, `hideIt`, `addShort`, `addOwn`, `whatLabel`, `maintPh`, `lastDoneField`, `intervalMonth`, `intervalYear`, `intervalTwoYears`, `intervalEvery`, `overdueOn`, `dueOn`, `lastDoneOn`. Rakendusel on juba `youShort`, `docRemove`, `docCancel`, `reminderMail`, `maintFailed`, `netFail`, `errMany`. Uut `app.*` teksti pole.

**Testid.**
- `kodu_test`: veebi juhtumid (vaated ja tegevuste kehad `HomeView.maintBody` kaudu), ka telefoni kohaliku kellaga.
- `home_state_test` („osa 7e“): iga keha ja 200 (`extras.maintenance` uus, `_merges`, lisaandmed laaditakse); enne vajutust küsitud lisaandmed ei too vana nimekirja tagasi; kadunud vastus iga tegevuse kohta leitud (üks POST, `''`) ja leidmata (`netFail` / `maintFailed`); sama nimega oma rida enne vajutust ei loe; pärast keskööd kuupäevata „Tehtud“ loeb; leidmata oma rida: järgmine sama nime ja rütmiga „Lisa“ loeb enne ega saada, teise rütmiga saadab; 404 eemaldamisel → `''` ka ebaõnnestunud laadimisega, muul → lause; 400 kataloogi lisamisel, mis on ridades → `''`; 400 kaart, 429, 401; lisaandmeteta loeb enne; korraga üks.
- `screens_test` („Konto (pere)“): kolmas rühm ja rida, ka ilma; ekraan enne ja pärast lisaandmeid; rea avamine, teise sulgemine ja avatud rea sulgemine; „Tehtud“ → tähtaeg muutub; „Muu kuupäev“, „Märgi“ sulgeb kuupäeva rea, kalendri piirid; rütmi valik saadab ühe päringu; „Teeb Kristi“ ja „Teen ise“ (rida jääb avatuks); „Eemalda“ küsib, „Loobu“ ei saada; soovitus lisab; oma rea vorm („Lisa oma rida“ peidus, nupp puhkab tühja nimega, „Loobu“ sulgeb ja tühjendab, õnnestumine tühjendab); viga oma rea all, ka meeldetuletuse oma; päringu ajal kõik lukus ja tagasi ei saa; meeldetuletuse kast ainult Sina ridadega.
- `row_words_test`: Hooldus (avatud rida kuupäeva rea ja veaga; vorm pika nimega ja veaga) 320 ja 390 px juures, ×1, ×1,3, ×1,5, ×1,94 ja paks, 4 keelt: ükski sõna ei lõigu; kuupäeva rida ja „Lisa“ / „Loobu“ lähevad üksteise alla ainult seal, kus kõrvuti murduks.
- Mutatsioonivoor nagu 7c ja 7d.

**Veebist erineb (7e):**
- Kadunud vastuse järel kontrollib rakendus, kas tegevus jõudis kohale. Veeb ütleb „Ühendust ei ole“ või „Hooldust ei saanud salvestada“, ja oma rea kordus teeb teise rea.
- Eemaldamise 404 (rida on juba läinud) võtab rea ära ega ütle midagi. Veeb ütleb „Tööd ei leitud“. Kataloogi lisamise „See töö on juba nimekirjas“, kui töö on nimekirjas, ei ütle midagi.
- Iga vajutuse ja meeldetuletuse 200 järel ning igal avamisel laadib rakendus lisaandmed, nii et nimed jäävad rakenduse keelde ja partneri real „Teeb …“ ei ole. Veebis jääb vastuse keel ja partneri rida saab „Teeb …“.
- Kataloogi real on veebis kolmas link „Telli“ / „Soovin tegijat“ / „Lepi aeg kokku“ (kõik 15 kataloogi tööd on teenusega). Rakenduses tuleb see 7f-s. Võrdlus jätab lingi nimeliselt välja.
- „Loobu“ tühjendab oma rea vormi.
- Päringu ajal on kõik tegevused ja tagasi lukus.
- Kalendrid ulatuvad kümme aastat tagasi. Veebi kuupäevaväljal alampiiri pole.
- Lahkumine tühjendab avatud rea, kuupäeva rea, soovituste lüliti ja vormi koos kirjutatud nimega (veebis jäävad lehele). Oma rea nimi on lühike; Juhised ja Pere hoiavad oma pika mustandi alles.
- Pikk tähtaeg läheb nime alla, suure kirjaga „Märgi“ päeva alla ning „Lisa“ ja „Loobu“ üksteise alla.
- Kui lisaandmed ei laadi, on juhtlause all rida ja „Proovi uuesti“. Veeb ei ütle midagi.
- Muu kui eemaldamise 404 laadib nimekirja uuesti, nii et teise pereliikme eemaldatud rida kaob. Veebis jääb rida alles.
- Pärast vajutust keritakse avatud rida ja vea rida nähtavale. Veeb kerib ainult rea avamisel.

**Piirid.**
- Iga pereliige (ka üürnik) saab hooldust muuta, nagu veebis.
- Server kirjutab kogu `maintenance` massiivi ilma tehinguta (`haldus.js:6143–6145`, töölaud `:4893`, cron `:5839`, `:5855`). Kahest samaaegsest muudatusest (kaks pereliiget, pere ja koduhoidja, pere ja cron) saavad mõlemad 200, aga hilisem kustutab varasema. Veebis on sama, parandus on serveris (küsimus Markole).
- Kui kadunud vastusega oma rea kontroll ja järgmise „Lisa“ lugemine mõlemad näevad rida puudumas ja POST jõuab alles hiljem, tuleb teine rida.
- Oma rea nimes loeb välja piir märke, server lõikab 80 UTF-16 ühikut: emojidega pikk nimi lõigatakse serveris ja kadunud vastuse kontroll ei pruugi seda leida.
- 401 kontrolli laadimise ajal logib välja ja rida ütleb „Ühendust ei ole“, kuni ekraan kaob.
- Meeles on üks kadunud oma rida. Kui kaks eri nimega rida kaotavad järjest vastuse ja kumbagi ei leita, jääb meelde teine; esimese hiline kohalejõudmine ja kordus annavad kaks rida.

**Failid:** `mobile/lib/home/{kodu,home_state,konto_screen,upkeep_screen}.dart`, `mobile/assets/texts.json`, `mobile/test/{kodu,home_state,screens,row_words}_test.dart`, `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris:**
- kodu kahe reaga (üks aeg möödas, üks koduhoidja oma) → „Tehtud“ → `maintenance[i].lastDoneAt` täna, `maintenanceNextDue` edasi; kirju 0;
- rütmi muutus, „Teeb Kristi“ ja „Teen ise“, eemaldamine, soovitus, oma rida kuupäevaga;
- lõigatud vastusega oma rida → üks rida ja „Salvestatud“-ta tühi viga;
- ru 320 dp ×2.

### Osa 7f: Telli

**Mida pere näeb.** Alumise riba „Telli“ vaates on pooleli olevad soovid ja visiidid, koduhoidja pakkumised hindadega, „Rohkem lisateenuseid“ ja „Varasemad“. Pakkumise rida avab vormi: sõnum koduhoidjale, remondimees või lisateenus (päev, kellaaeg ja täpsustus). Teenus, mille tegijat kodul veel pole, kogub soovi või laseb omanikul oma inimesele kutse saata. Kodu rahuliku kaardi „Telli teenus“ viib Tellisse.
Selle pärast ei pea pere enam veebi avama, et koduhoidjalt lisateenust või remondimeest tellida.

**Standard (7f).** Telli vahekaardil on veebi read ja vormid. Lisateenus järgmise koristusega on rea ja „Telli“ vajutusega teel. Kadunud vastus ei tee teist soovi ega kirja ega jäta uut soovi saatmata, ja üks makse vajutus teeb ühe makse.

Osas on kaks commitit:
- **7f1:** Telli nimekiri, vormid „Muu soov“ (sõnum koduhoidjale), „Remondimees“ ja lisateenus (kõik kataloogi read peale lillede ja koristuse), soovi kogumine ja kutse, Kodu „Telli teenus“. Koristuse rida (`canOrderCleanRow`) ja „Lilled“ on peidus.
- **7f2:** koristuse vorm (rütm, lisad, lilled koristusega), „Lilled“, Kokkuleppe „Lisaks iga korraga · Lilled“, Kodu `upcomingEmpty` „Telli koristus“ ja Hoolduse kataloogi rea kolmas link (`orderMaintenance` → veebi soovi dialoog).
- Kaardimakse tagasitulek on 7g. Kuni selleni avab 7f1 vastuse `checkoutUrl`-i välises brauseris nagu veebi `location.assign` (plaani „Apple'i ostureeglid“: pere teenuse makse avaneb brauseris).

**Allikas.**
- Märgend: `assets/js/minu/telli.js:86–365` (nimekiri `telliHtml`, vormid, `dayFields`, `extraWhenFields`, `gatherLead`, `inviteBox`, `offerRows`), tekstid `:3–85`, `dict.js` (`noteWhatNeed`, `detailsLabel`), `kodu.js:88` (`statusConfirmed`).
- Loogika: `minu.html:615` `pastRequests`, `:630` `isOrderable`, `:664–673` `serviceById`, `ownServiceRows`, `:674` `telliDateMin`, `:697–712` hinnad, `:741–756` pakkumiste loendid, `:773–811` `canAttachToNextClean`, `nextCleanShort`, `telliEffectiveDate`, `telliExtraPlaceholder`, `telliServiceId`, `:812–873` `telliGathering`, `telliInvitable`, `telliInviteRole`, `sendHomeInvite`, `telliNoted`, `:874–888` `telliButtonLabel`, `telliScreenTitle`, `:936–960` `setTelliOpen`, `:961–985` `addonPrice`, `offerBlurb`, `:994–1048` päevad ja kalender, `:1049–1101` `serviceRows`, `nextCleanVisit`, `:1102–1114` `refreshTelliQuote`, `:1115–1178` `submitTelli`, `:103` `runNext('calm')`.
- Server: `functions/haldus.js:6436` `POST /api/me/requests/quote` (ainult loeb, `:5898–5914`), `:6451` `POST /api/me/requests` (piiraja 10 minutis; 400 tundmatu teenus, mitteaktiivne kodu, päev möödas või üle 120 päeva, lühike kirjeldus, hinnata teenus SUKODA kodus, esimene vaba päev; 429 `MAX_OPEN_REQUESTS`; tegijata teenus → üks `serviceInterests` teenuse kohta ja kiri SUKODA-le ainult uue või muutunud märkuse korral, vastus `{interest: true}`; makstav visiit `core.chargeBeforeDispatch` → `awaiting_payment` ja Stripe'i sessioon, vastus `{checkoutUrl}`, sessiooni vea korral soov kustub ja 500 ütleb lause; muidu `finishRequest` saadab kirjad, võib visiidi kohe paigutada, ja vastus `{request, providerName}`), `:6062` `interests`, `:6092` `catalogue`, `:6114` `requests` ilma `awaiting_payment`-ita.

**Ekraan** (`TelliTab`, uus `mobile/lib/home/telli_screen.dart` `konto_screen.dart`-i osana, et kasutada `_KontoFrame`, `_LinkBox` ja `_failed`; `shells.dart` teine vahekaart, kui `home != null`):
- Avamisel loeb lisaandmed, kui neid pole või kodu tüüp muutus (`typeChanged`, 7d Inimeste muster, 7b lubadus). Ebaõnnestunud laadimisel on `_failed` (rida ja „Proovi uuesti“).
- Pealkiri `home.tabServices`, mis ei mahtuva sõna korral läheb väiksemaks nagu `_Title` (hispaania „Servicios“ 320 px ×1,94 juures). `extrasLoaded && serviceRows.isEmpty` → 16 px `yoursEmpty` tuhmilt.
- `serviceRows` (järgmine koristus, `kind: extra` broneeringud, soovid staatusega `requested`, `confirmed`, `declined`, `answered`): 24 px `Eyebrow(inProgress)`, 10 px `PRows`, igal real nimi, all tuhmilt aeg ja paremal `.p-pill` olek. Soovi rida avab vestluse (6b), visiidi rida ei ole nupp.
- Pakkumised alles lisaandmetega (enne neid ei tea rakendus `showProvider`-it, kategooriaid ega `leadDays`-i): 24 px `Eyebrow(offersBy {name} | offersPlain)`, `priceNote` 8 px tuhmilt, 10 px `PRows`: `telliPrimaryExtras` ilma `flowers`-ita ja oma teenustega, `telliConnectedPartnerServices`, „Remondimees“ (`!showProvider || isOrderable(small-repairs)`), „Muu soov“ (`hasCleaner`). Real nimi, all `offerBlurb` ja paremal `addonPrice` noolega. Kui ridu pole, kasti ei ole.
- 8 px `PLink` `moreExtrasShow` / `moreExtrasHide`, 4 px `PRows` `telliMoreExtras`.
- `pastRequests` korral 32 px `PLink` `orderPast` / `hideIt` ja read, mis avavad vestluse.
- Õnnestunud „Muu soov“ sulgeb vormi ja nimekirja all on 16 px `noteSentCleaner`, nagu veebis. Nimekiri kerib lõppu, et rida oleks doki kohal nähtav.
- Rida, mille külg ei mahu nime kõrvale ilma sõna lõhkumata, paneb hinna või oleku nime alla. Nool jääb ära, kui nime pikim sõna (alla läinud hinnal ka hinna pikim sõna) koos noolega ei mahu. Üksi on nool nimest 12 px nagu veebi `.p-row` `gap`, hinnast 8 px nagu `.p-row-side`. Sõna, mis on laiem kui terve rida (serveri hispaaniakeelne nimi suure kirjaga), joonistatakse number väiksemalt, kuni mahub, kõige väiksem 12 px.

**Vorm** (`TelliForm`, push-ekraan `_KontoFrame`-ga: „‹ Telli“, `telliScreenTitle`; saatmise või kutse ajal on tagasitee, väljad ja nupud ootel, `kontoBusy`):
- Üleval `ErrLine`, õnnestumise rida (`!telliGathering`), `noPrice` tuhmilt (`quote.unpriced && !showProvider && !gathering`). Pika vormi all vajutades kerib vorm vajutuse rea nähtavale.
- Saatmise ajal ei võta väljad ka klaviatuuri Tab-i (`ExcludeFocus`, nagu 7b–7e).
- **„Muu soov“ (`note`):** `Labelled(noteMessage, PArea(4 rida, phCleaningNote))`, 24 px lai `PGo` `sendWord` / `telliSending`, alla viie märgi ootel. Saadetakse 6d `sendNote(null, tekst)` kaudu. Klaviatuuri ajal jääb „Saada“ klaviatuuri kohale nagu 6d sõnumi ekraanil (`scrollPadding`); väikseimal telefonil (320×568) tavalise kirjaga ja eesti keeles ×1,3 juures, mujal keritakse nupuni.
- **„Remondimees“ (`fix`) ja lisateenus:** lisateenusel kirjeldus tuhmilt, `Labelled(orderNote | noteWhatNeed | detailsLabel, PArea)`, ilma kogumiseta aeg: lisateenusel `canAttachToNextClean` korral `withNextVisitBtn {date}` ja `pickSeparateDay` (vaikimisi „Järgmise koristusega“, `minu.html:948`); päev `Eyebrow(orderDay)` ja `PLink(otherDay)`, viis päeva `telliSoonDays` (`.p-day`: 68 px, raadius 16, nädalapäev 11 px suurtähtedega, number 20 px; viis ühe kõrgusega ka siis, kui suur kiri neid kahandab), rida „Päev / Muu päev“ 8 px nagu veebi `mt-5 -mt-3`, valitud päev väljaspool neid → `whenLine` rida; kellaaeg `orderMorning` (vaikimisi, `minu.html:201`), `orderAfternoon`, `orderAny`. 24 px lai `PGo` `telliButtonLabel`, kogumisel `wantIt` („Soovin“), saatmise ajal `telliSending`; ootel nagu veebis (alla viie märgi remondimehel, päev puudu, hinnata teenus SUKODA kodus). Kataloogi „Muu soov“ ootab viit märki ka kogumisel: server küsib neid enne huvi (`haldus.js:6485`).
- Päev ja kellaaeg jäävad vormist vormi nagu veebi `telliDate` ja `telliWindow`, ka siis, kui vahepeal käiakse Kodus (`HomeState.telliWhen`). Päev jääb ainult siis, kui uus vorm selle lubab (`telliDayAllowed`). Muidu on päev tühi, sest homne päev koristuse 14-päevase etteteatamisega vormil saaks serverilt „Esimene vaba päev on …“.
- „Muu päev“ avab süsteemi kalendri ainult kalendrivaates: `firstDate` on varasem päevadest `telliMinDay` (koristuse kategoorias `telliDateMin`, muidu homme) ja `nextCleanDay`, valitavad on `telliDayAllowed` päevad ja `lastDate` on täna + 120 (`haldus.js:6468`).
- **Kogumine** (`telliGathering`): omanikul (`telliInvitable`) on ainult `inviteLead` tuhmilt, 24 px lai `PGo` `inviteSend` (7d `sendHomeInvite`, telefoni jagamine), 7d lingikast „Kopeeri“-ga ja kutse vea rida. Lingikast tuleb alles selle avamise „Saada kutse“ järel nagu veebi `inviteRole` (`minu.html:942`). Teistel on `gatherLead` tuhmilt ja sama vorm ilma päeva ja ajata. Kui huvi on kirjas (`telliNoted && !telliInvitable`), on ainult `noted`, mida ekraanilugeja ütleb.

**Päring** (`HomeState`):
- `telliQuote(serviceId)`: `POST /api/me/requests/quote {serviceId, addonIds: [], pay: false}` vormi avamisel (mitte „Muu soov“). Hind on vormi oma ja avamisel tühi, nii et eelmise vormi hilinenud vastus uut vormi ei mõjuta.
- **Keha** (`HomeView.telliBody`, `minu.html:1137–1155`): `serviceId` = `telliServiceId` (oma teenusel `other` ja `ownServiceId`), `preferredDate` kogumisel `null`, muidu päev (järgmise koristusega `nextCleanDay`), `timeWindow` järgmise koristusega `with-visit`, muidu valitud aeg; `note` serveri kujul (`serverCut`: trimmitud, 500 UTF-16 ühikut, lõigatud emoji pool jääb välja); `access` Juhiste sissepääs ainult koristuse ja lillede kategoorias, muidu `telliAccess` („Lepime eraldi kokku.“, sest „Telli“ sissepääsu ei küsi); `urgent: false`, `addonIds: []`.
- `sendTelli`: üks korraga (`kontoBusy`). 200 `interest` → `noted`. 200 `checkoutUrl` → brauser avaneb ja vorm sulgub; järgmine naasmine taustalt laadib kodu kohe. Brauseri avanemise ajal on nupp ootel (`telliSending`), nii et teine vajutus ei tee teist soovi ega makset. Kui brauser ei avane, on rida `telliFailed` ja vorm jääb. 200 `request` → `addRequest`, rida `telliSentNamed` selle nimega, kes soovi sai (vastuse `providerName`; hinna sees oleval tööl `visitNamed`), või `telliSent`, kui vastab SUKODA, märkus tühjaks ja `reload()`, sest server võib visiidi kohe paigutada (`haldus.js:5918`).
- **Kadunud vastus** (võrguviga või 500 ilma lauseta). Server ei ole idempotentne: kordus teeb uue soovi ja uued kirjad.
  - „Muu soov“ jagab 6d `_noteDoubt`-i, nii et Kodu „Kirjuta …“ ja Telli „Muu soov“ ei saada sama teksti kaks korda.
  - Remondimees ja lisateenus: lisaandmed peavad enne olemas olema. Võti on `serviceId`, `ownService.id`, `preferredDate`, `timeWindow`, märkus serveri kujul (oma teenusel `nimi. kirjeldus`, `haldus.js:6481`) ja `submittedBy.email` (vaataja e-post väiketähtedega, kui see on teada). Leitud on soov, mida enne polnud ja mille võti on sama, staatusest sõltumata. Leitud → nagu 200, ka kodu laadimine. Leidmata → `netFail` või `telliFailed`, ja võti jääb meelde. Järgmine sama võtmega vajutus loeb enne ega saada, kui soov on nüüd kohal; teise päeva, aja või tekstiga vajutus saadab kohe. Mälu kustub ainult selle soovi enda vajutusega (leitud kontroll või sama soovi 200) nagu 6d `_noteDoubt`. Laadimine mälu ei kustuta: vorm näitab veel viga ja selle vajutus on sama soov (7e-s on nimekiri samal ekraanil).
  - Kogumine: kordus on ohutu, mälu ei ole. Kadunud vastuse järel loeb rakendus lisaandmed ja kui `interests` sisaldab teenust, on rida `noted`.
  - 500 serveri lausega („Makse ei avanenud…“) ei ole kadunud vastus: server kustutas soovi, rida on see lause. Server saadab lause sõnena, keel on `core.pick`-iga juba valitud (`haldus.js:6635`). Ruuteri enda 500 `'Server error'` on tehniline ja on kadunud vastus.
  - Makstav soov (`awaiting_payment`) lisaandmetes ei ole: kadunud vastuse järel on rida `netFail` või `telliFailed` ja kordus teeb uue makse lingi.
- 400 ja 429 → `homeErrText(…, telliFailed)`, kirjutatu jääb.

**Kodu.** Rahuliku kaardi (`calm`) `orderService` vahetab riba „Telli“ peale (`runNext`, `minu.html:103`).

**Tekstid.** Veebist sõna-sõnalt (`home.*`, `keeled.test.js` valvab): `yoursEmpty`, `inProgress`, `offersBy`, `offersPlain`, `orderFix`, `otherWish`, `blurb*`, `moreExtras*`, `orderPast`, `noteSentCleaner`, `orderNote`, `orderNotePhFix`, `detailsLabel`, `noteWhatNeed`, `ph*`, `withNextVisitBtn`, `pickSeparateDay`, `orderDay`, `otherDay`, `order{Morning,Afternoon,Any}`, `weekDays`, `confirmOrder`, `confirmPay`, `wantIt`, `gatherLead`, `inviteLead`, `inviteSend`, `noted`, `noPrice`, `telliSent`, `telliSentNamed`, `telliAccess` (läheb `access` väljal koduhoidja kirja), `cleanOnce`, `extraCleanRow`, `orderClean`. Uusi `app.*` tekste ei ole.

**Testid.**
- `kodu-kopia.test.js` ja `kodu-next.json`: Telli märgendi atribuudid neljas osas (jagatud tükid, nimekiri, vormi päis, vormid), `telliView` iga kodu vaate juures (read, pakkumised, „Rohkem“, „Varasemad“ ja kataloogiga kodul iga vorm: pealkiri, teenus, kogumine, kutse, järgmine koristus, viis päeva, nupp ilma hinnata, kaardihinnaga ja põrandahinnaga) ning `telliAnswer` iga nupu jaoks (200 soov, huvi, kaart; 400, 429, 500, võrguviga; et/en/ru/es). Kodud: oma kliendi kodu kõigi ridadega, SUKODA kaardiga kodu pereliikmega, koduhoidjata kodu, peidetud koduhoidja poole päeva `leadDays`-iga, Aucklandi hiline järgmine koristus, enne lisaandmeid.
- `kodu_test`: samad vaated ja kehad. Teadlikud erinevused on nimeliselt ja loetud: uksekood ainult koristusega, „Muu soov“ 6d kehaga.
- `home_state_test` („osa 7f“): iga vastus; laadimine mälu ei kustuta; leitud soov laadib kodu; kadunud vastus leitud ja leidmata iga võtme osa kohta (teine päev, aeg, tekst, oma teenus, teise pereliikme sama soov); leidmata võtme kordus loeb enne, teise päevaga vajutus saadab; „Muu soov“ ja Kodu „Kirjuta“ jagavad mälu; huvi kadunud vastus; 500 lausega (sõne ja keeleobjekt) ja `'Server error'`; `checkoutUrl`; lisaandmeteta loeb enne; 401; üks korraga.
- `screens_test` („Telli“): nimekiri, read, „Rohkem“ ja „Varasemad“, enne lisaandmeid pakkumisi pole, nupu ootamine, päev, mida uus vorm ei luba, on tühi, kalendri piirid, kogumine pereliikmele ja omanikule (lingikast alles vajutuse järel), „Muu soov“ sulgeb vormi ja rida on doki kohal, kaardimakse sulgeb vormi ja brauseri avanemise ajal on nupp ootel, keeldumise rida tuleb lühikesel telefonil nähtavale, saatmise ajal ootel (ka fookus), Kodu „Telli teenus“.
- `kodu_test`: kataloogi „Muu soov“ ootab kogumisel viit märki, hinnata hind SUKODA kodus paneb nupu ootele.
- `row_words_test`: Telli read 320 ja 390 px, ×1 kuni ×1,94 ja paks, 4 keelt; viis päeva ühe kõrgusega; serveri pikimad nimed (es „Mantenimiento de electrodomésticos“, ru hind „цена по договорённости“) 320, 360 ja 390 px ×1 kuni ×1,94 ja paksult; „Saada“ klaviatuuri kohal.
- Mutatsioonivoor nagu 7e.

**Veebist erineb (7f1).**
- Uksekood läheb ainult koristuse ja lillede sooviga, nagu lubab Juhiste vihje (`minu.js:79`) ja nagu veebi soovi dialoog (`minu.html:642`). Veebi `submitTelli` saadab selle igale tegijale (`minu.html:1148`), nii et kood jõuab remondimehe kirja ja töölauale. Veeb on parandatud 23.12.2026: kood läheb ka sealt ainult koristuse ja lillede sooviga.
- Kadunud vastuse järel kontrollib rakendus, kas soov jõudis kohale. Veeb ütleb „Ühendust ei ole“ ja kordus teeb teise soovi ja kirjad.
- „Muu soov“ läheb 6d sõnumi kehaga ilma `addonIds`-ita: puuduv ja tühi `addonIds` on serverile sama (`haldus.js:6547`).
- Kaardimakse avamise järel vorm sulgub. Veebis lahkub leht maksele.
- Päev jääb uuele vormile ainult siis, kui see vorm selle lubab.
- Kataloogi „Muu soov“ ootab viit märki ka kogumisel.
- „Muu päev“ avab süsteemi kalendri, viimane päev on täna + 120 nagu server.
- Pakkumisi ei ole enne lisaandmeid ja tühja pakkumiste kasti ei ole.
- Saatmise või kutse ajal on tagasitee, väljad ja nupud ootel. Veebis jäävad need `telliBusy` ajal elavaks.
- Hind on vormi oma ja avamisel tühi. Veebis jääb eelmise vormi `telliQuote` ja nupp võib hetkeks näidata eelmise vormi summat (`minu.html:936–951`).
- Pärast soovi laadib rakendus terve kodu, sest server võib visiidi kohe paigutada. Veeb laadib ainult lisaandmed (`minu.html:1172`).
- Vahekaardi vahetusel kaovad lahti olnud „Rohkem“ ja „Varasemad“ ning „Sõnum on saadetud“ rida; päev ja kellaaeg jäävad.
- Vajutuse rida tuleb nähtavale: pika vormi all vormi ülaossa, „Muu soov“ järel nimekirjas doki kohale.
- Koristuse rida ja „Lilled“ tulevad 7f2-s.

**Piirid.**
- Kui sama inimene saadab sama soovi kahest seadmest korraga ja üks vastus kaob, võib kontroll teise omaks pidada.
- Kui rakenduse arvates on teenus tegijata, aga server leiab tegija, ei jää kadunud vastusest mälu.
- Veebi viga, mida 7f kordab: `nextCleanDay` on visiidi UTC päev (`minu.html:992`). Aucklandi hommikune koristus näitab eelmist päeva, New Yorgi õhtune järgmist. UTC+10…+14 tsoonis pakutakse keskööst hommikuse koristuseni „Järgmise koristusega · {eile}“ ja kalendris eilset ning server keeldub („See päev on juba möödas“). Parandus on veebi ja rakenduse ühine.
- Kodus, mis on UTC+12-st ida pool (Auckland suvel), loeb ekraanilugeja päevanupu päeva ja valitud päeva rida näitab päeva hiljem; saadetav päev on õige. SUKODA kodud on Eestis ja Hispaanias.
- Kadunud vastuse mälu hoiab ühte soovi nagu 6d: kaks järjestikust kadunud vastust eri päevadega ja tagasi esimese päeva juurde saadab ilma kontrollita.
- Veebi viga, mida 7f kordab: kodus, kus koduhoidja on näha, on „Rohkem lisateenuseid“ all kaks sama nimega rida „Muu soov“ (pakkumiste sõnum koduhoidjale ja kataloogi `other`, `minu.html:749`).
- Veebist kopeeritud tekstid, mis vajavad ühist parandust `/keelekontroll`-i kaudu: `noteSentCleaner` ja `telliSent` nimetavad osa „Sinu teenused“, mida ei ole (hispaania „Servicios“ on vahekaart); `phDefault` (aknad) on ka Süvapuhastuse, Külmkapi ja ahju, Voodipesu, Triikimise ja oma teenuste vihje, `phSmallRepairs` riiulite ja kokkupaneku ning `phGarden` õuepesu oma.
- Väikseimal telefonil ×1,94 juures on „приглашение“ laiem kui `PGo` sisu (jagatud nupp), ka vene ja hispaania pikimad kirjeldussõnad saavad väiksema numbri.
- Veebi viga, mida 7f kordab: korteris ilma aiapartnerita on aiatööd tellitavad (`haldus.js:6083`, `minu.html:632`), server paneb kirja ainult huvi.
- Veebi viga, mida 7f kordab: `isFloorPrice` tunneb ainult „alates“ ja „from“. SUKODA kodus ütleb põrandahinnaga teenus eesti- või ingliskeelses kodus „Telli“ ja avab kaardimakse, vene- või hispaaniakeelses kodus „Оплатить …“ / „Pagar …“. Hind tuleb tellimuse keelest (`haldus.js:5912`), mitte ekraani keelest.
- Kuni hinna vastuseni ütleb nupp SUKODA kodus „Telli“ ja vajutus avab kaardimakse, nagu veebis. Makse leht näitab summat enne maksmist.
- Pärast makset jõuab inimene veebi `/minu?makstud=1`, kuni 7g.

**Otsused Markole** (küsitakse lõpus koos):
1. Kas veebi `submitTelli` saadab uksekoodi samuti ainult koristuse ja lillede sooviga? Soovitus: jah, oma muudatusena.
2. Kas põrandahinnaga teenus SUKODA kodus ütleb igas keeles „Maksa {summa}“? Soovitus: jah, veebi ja rakenduse ühine muudatus.
3. Kas SUKODA kodus ootab „Telli“ nupp hinda? Soovitus: jah.
4. Kas 7f1 avab kaardimakse brauseris enne 7g-d? Soovitus: jah, rakendus on ainult testijatel ja vorm sulgub.
5. Kas pärast lisateenuse või remondimehe soovi vorm sulgub? Soovitus: jah. Praegu jääb see lahti nagu veebis.
6. Kas korteris ilma aiapartnerita peidetakse aiatööd? Soovitus: jah, koos veebi parandusega.

**Failid:** `mobile/lib/home/{telli_screen,konto_screen,kodu,home_state,kodu_screen}.dart`, `mobile/lib/shells.dart`, `mobile/assets/texts.json`, `mobile/test/{kodu,home_state,screens,row_words}_test.dart`, `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris:**
- Oma kliendi kodu: lisateenus „Järgmise koristusega“ → üks `serviceRequests` dokument, `timeWindow: with-visit`, päev on järgmise koristuse päev. Remondimees → `access` on „Lepime eraldi kokku.“. Kirjad nagu veebis.
- Lõigatud vastus: üks soov ja kirjad üks kord; sama vormi kordus ei saada; teise päevaga vajutus saadab.
- Tegijata teenus: pereliikmena üks `serviceInterests`; omanikuna kutse link.
- Oma teenus: soovil on `ownService` ja märkus `nimi. kirjeldus`.
- „Muu soov“: nimekirja rida.
- Kaardimakse: emulaatoris Stripe'i võtit ei ole, `⏭️` koos põhjusega; vormi sulgumine on `screens_test`-is.
- ru 320 dp ×2.

### Osa 7f2: Koristus ja lilled

**Mida pere näeb.**
- Telli pakkumiste esimene rida on „Lisakoristus“ või „Koristus“, kui koduhoidja koristust pakub. Rida avab koristuse vormi: „Kui tihti · Üks kord“, päev ja kellaaeg, lisad lülititega (lilled, aknad, voodipesu, kodumasinad), lilled sees kimp ja summa, all hind ja nupp.
- Pakkumiste rida „Lilled“ avab lillede vormi: kimp (hooajaline või oma valik), summa nuppudega −/+ ja millal (järgmise koristusega või eraldi päeval).
- Kokkuleppe „Lisaks iga korraga · Lilled · Lisa“ avab lillede vormi, Ajade tühja kasti „Telli koristus“ koristuse vormi ja Hoolduse töö „Telli“ selle teenuse vormi, märkuses töö nimi.

Selle pärast ei pea pere enam veebi avama, et koristust või lilli tellida.

**Standard (7f2).** Koristus ja lilled on rea ja ühe vajutusega teel. Kadunud vastus ei tee teist soovi ega kirja. Erand on SUKODA kaardikodu koristus, nagu 7f1 makstav soov: kaarti ootav soov lisaandmetes ei ole (`haldus.js:6114`), nii et kordus teeb uue soovi ja uue makse lingi. Kaks korda ei maksta, sest esimese lingi vastus kadus.

**Allikas.**
- Märgend: `assets/js/minu/telli.js:86–96` (`choiceButtons`), `:140–148` (`whenFields`, `extraWhenFields`), `:203–211` (koristuse rida), `:263–312` (koristuse vorm), `:334–362` (lillede vorm), `minu.js:234–241` (Kokkulepe), `minu.html:2262`, `:2279–2280` (Ajad), `minu.js:370` (Hoolduse link).
- Loogika: `minu.html:207–224` (vaikeväärtused, `telliAddonRows`), `:680–707` (`telliAddonIds`, `toggleTelliAddon`, `cleanShelfPrice`, `cleanRowPrice`, `telliSumAmount`), `:738` (`visibleTelliAddonRows`), `:769` (`canOrderCleanRow`), `:889–935` (`cleanShownPrice`, `flowerShownPrice`, `cleanButtonText`, `flowerButtonText`, `flowerSum`, `flowerStep`, `openTelli`, `openPaidClean`), `:949–950`, `:986` (`flowerChoice`), `:1092` (`includedCleanLine`), `:1100–1114` (`refreshTelliQuote`), `:1115–1178` (`submitTelli`), `:1396` (`orderMaintenance`).
- Server: `functions/haldus.js:6547–6585` (`addonIds` ainult koristuse kategoorias, `pay` koristusel, `flowerPrice` lilledel või lisana, soovil `addons`, `price` või `flowerPrice`), `:2758–2766` (`serializeRequest` annab need tagasi), `:5470–5486` (Hoolduse `orderable`, `doerCategory`), `functions/lib/haldus-core.js:2285` (`flowerPrice` 5–500 täisarv), `:2382` (`telliAddons`), `:2416` (lillede rida summasse ei lähe), `:1424–1439` (hoolduse tööde `serviceId`-d).

**Veebi koristuse vorm avaneb alati makse moodis.** Koristuse vormi avab ainult `openPaidClean` (`telli.js:204`, `minu.html:2280`). `openTelli('clean')` ja `setTelliOpen('clean')` kutset pole. Seega on rütmi neli nuppu ja `rhythmHint` veebis surnud (`telli.js:272–280`) ja `rhythm` ei lähe kunagi teele (`minu.html:1151`). Vorm näitab alati „Kui tihti · Üks kord“ (`includedCleanLine` korral mitte midagi) ja saadab `pay: true`. Rakendus teeb sama ja surnud haru ei too.

**Telli nimekiri.**
- Koristuse rida (`canOrderCleanRow`) on pakkumiste esimene. Nimi on `extraCleanRow` (järgmine koristus olemas) või `cleanOnce`, all `blurbClean`, paremal `cleanShelfPrice` noolega. See on veebi `cleanRowPrice`, kui vorm on kinni.
- „Lilled“ tuleb `telliPrimaryExtras`-i tagasi.

**Koristuse vorm** (`TelliForm`, `open: 'clean'`, pealkiri `telliScreenTitle('clean')`).
- `includedCleanLine` puudumisel 20 px `Eyebrow(rhythmLabel)`, 10 px ja pool laiust valitud `PChoice(rhythmOnce)`, mis ei ole nupp (veebi `<p class="p-seg is-on">`).
- `giftCovers` 12 px tuhmilt, kui praeguse lisade hulga hind on olemas ja kaarti ei nõuta (`!unpriced && !cardRequired`). Veebis tuleb rida kaks korda (`telli.js:279`, `:301`), rakenduses üks kord.
- Päev ja kellaaeg 7f1 `_whenFields` kaudu ilma „Järgmise koristusega“ valikuta (`whenFields`). Esimene päev on koduhoidja `leadDays` (`telliDateMin`).
- **Lisad.** 20 px `Eyebrow(addonsLabel)` ja kohe all paljad read (`.p-line`), mitte `PRows` kaart:
  - Rida on vähemalt 56 px, 8 px üles ja alla, külgvaheta, läbipaistev ja joon iga rea all.
  - Terve rida on nupp: vasakul kataloogi nimi (`addonName`), paremal `PSwitch` (uus `.p-switch`: 48×28, ring 20; väljas valge, joonega ja hall ring, sees must ja kreemjas ring).
  - Ekraanilugeja kuuleb nime ja olekut. Pikk nimi murdub, lüliti jääb.
  - Read tulevad `visibleTelliAddonRows` järgi (lilled, aknad, voodipesu, kodumasinad, kui need on kodu kataloogis). Vajutus vahetab lisa ja küsib hinna uuesti (`toggleTelliAddon`).
- **Lilled sees:** 16 px `Eyebrow(bouquet)`, `_FlowerFields`, 20 px `Eyebrow(amountWord)` ja `_Amount`.
  - `_FlowerFields`: kaks `PChoice`-i, `addonSeason` ja `addonTone`. Valiku `tone` korral on all `PField` 200 märki, vihjega `flowerTonePh`.
  - `_Amount` (`.p-stepper`): valge kaart, joon, raadius 20, 14/16 px, vasakul ja paremal `PStepper` (− ja +, `amountLess` / `amountMore`), keskel 40 px serif summa (`liveRegion`).
- **Alumine riba** (`.p-order-bar.is-flow`, sticky): valge, ülal joon, 16/24/20 px ja turvaala. Lühikese vormi järel on riba kohe vormi all, pikema vormi puhul jääb see ekraani alla nagu veebis (`main.css:650`). Klaviatuuri ajal on riba kerimise lõpus, sest 320 px ja ×1,94 juures on koristuse riba kõrgem kui ruum klaviatuuri kohal. `_KontoFrame.bar` ei sobi.
  - Vasakul on summa 34 px serif. SUKODA kodus on see `cleanShownPrice` nagu veebis, koduhoidja oma kliendi kodus (`showProvider`) `cleanShelfPrice` nagu nimekirja real. Summa all on 4 px vahega `confirmsTime {nimi}` tuhmilt, kui `showProvider && providerFirstName`.
  - Paremal on `PGo` `cleanButtonText`.
  - Kitsal telefonil, kus nupu pikim sõna summa kõrvale ei mahu, läheb nupp summa alla laiaks.
  - Nupu summa ja „€“ on samal real (mittemurduv tühik, `goLabel`) ja pikim sõna mõõdab neid koos.
- **Nupp** on ootel saatmise ajal. Kui kogumist pole, on nupp ootel ka siis, kui päev puudub, SUKODA kodus praeguse lisade hulga hind puudub (`unpriced`) või lilled on sees „Oma valikuga“ ja valiku tekst on alla kahe märgi.

**Lillede vorm** (`open: 'flowers'`, pealkiri kataloogi nimi).
- 20 px `Eyebrow(bouquet)`, `_FlowerFields`, 20 px `Eyebrow(amountWord)`, `_Amount`, 20 px `Eyebrow(whenWord)`, `_whenFields` koos „Järgmise koristusega“ valikuga (`extraWhenFields`; lillede kategooria lubab seda, `canAttachToNextClean`).
- Riba: lai `PGo` ja all keskel 10 px `confirmsFlowers {nimi}` tuhmilt (`showProvider && providerFirstName`).
- Nupp ütleb saatmise ajal `telliSending`, kogumisel `wantIt`, muidu `orderFlowersPriced {summa}`. Ootel on see saatmise ajal, kui „Oma valik“ on alla kahe märgi (ka kogumisel, `minu.html:1122`), ja kogumiseta siis, kui päev puudub või SUKODA kodus hind puudub.
- Kirjeldust ega märkuse välja ei ole.

**Summa.**
- Algsumma on lillede hind: `addonPrice('flowers')` esimene arv (5–500), muidu 35. −/+ käib 5 euro kaupa. 5 ja 500 juures nupp puhkab.
- Pere keeratud summa (`flowerAmount`) jääb vormist vormi nagu veebis (`HomeState.telliWhen` kõrval). Kimbu valik ja „Oma valik“ tekst kanduvad samuti (`flowerMode`, `flowerTone`). Tühi tekst võtab Juhiste `flowerPreference` (`minu.html:949`).
- Veebist erineb: veebi `flowerSum` loeb `flowerShownPrice`-i. Koristuse vormis on see koristuse summa, kui ükski katmata rida pole „alates“-hind. Lillede rida summasse ei lähe (`haldus-core.js:2416`) ja `isFloorPrice` ei tunne „от“ ega „desde“ (`minu.html:709`). Venekeelses kodus läheb koristuse ja lilledega soovi `flowerPrice` siis „140 €“ ja koduhoidja ostab 140-eurose kimbu. Sama juhtub koduhoidja oma kliendi kodus, kus lilled on „Hinnas sees“. Veebi parandus on oma muudatus.

**Kogumine** (`telliGathering`; koristusel `extra-clean`, lilledel `flowers` tegijata).
- Koristusel saab omanik 7f1 kutse (`cleaning`). Teistel on `gatherLead` ja riba summa ning „Soovin“-iga. Rütm, `giftCovers`, päev, aeg ja lisad on peidus.
- Lilledel kutset ei ole (`telliInviteRole` ei tunne lilli). Kimp ja Summa jäävad ning valik läheb huvi märkusesse. „Millal“ ja `confirmsFlowers` jäävad ära. Nupp on „Soovin“.
- Veebist erineb: veebis on kogumisel tühi „Millal“ ja „{nimi} kinnitab ja toob kimbu kaasa“.

**Ajad, Kokkulepe ja Hooldus.**
- Need kolm on rakenduses lükatud ekraanid. Nende nupp avab vormi sama ekraani peale tagasiteega, nagu 7b „Täida“ ja 7c „Muuda eemalolekut“. Riba ei vahetu. `TelliForm` saab `back` parameetri; praegu on see kinnitatud `home.tabServices`.
- Veebist erineb: veeb vahetab vahekaardi „Telli“ peale.
- **Ajad** (`TimesScreen`): `timesEmpty` all on 20 px `PGo` `orderCleanBtn`, sildi laiune nagu veebi `inline-flex`, kui `canOrderCleanRow`. Vajutus avab koristuse vormi tagasiteega „‹ Ajad“ (`home.tabCalendar`). Veebis on nupp alati ja koduhoidja saaks koristuse, mida ta ei paku.
- **Kokkulepe:** lilledega kodus (`serviceById('flowers')`) on „Kokkuleppesse kuulub“ kasti ja „Kirjuta …“ nupu vahel 20 px `Eyebrow(alsoEach)` ja 10 px `PRows` rida `addonFlowers`, paremal tuhmilt `addShort` noolega. Rida avab lillede vormi („‹ Kokkulepe“, `home.dealPlain`).
- **Hooldus:** lingirea kolmas link tuleb pärast „Tehtud“ ja „Muu kuupäev“, kui töö `serviceId` on kodu kataloogis ja ei ole `warranty-claim`.
  - Silt on `!orderable` → `wantDoer`, `doerCategory == 'warranty'` → `agreeTime`, muidu `orderVerb`. Link ootab nagu teised (`free`).
  - Vajutus avab Telli vormi Hoolduse peale („‹ Hooldus“): `small-repairs` → „Remondimees“ (`fix`), muu → selle teenuse vorm. Märkus algab töö nimega ja on muudetav.
  - Tegijata teenus on 7f1 kogumine: omanik saab kutse (koristus, remondimees, aed). Hinnata teenus SUKODA kodus (`other`, `seasonal-garden`, katmata `warranty-inspection`) näitab `noPrice` ja nupp ootab.
  - Veebist erineb: veeb avab soovi dialoogi, mis saadab ka päevata, paneb igaühe huvi kirja ja laseb hinnata soovi saata, kuni server keeldub (`haldus.js:6551`). Veebis on link ka pakkumata teenusel ja ei tee midagi (`minu.html:1398`). `warranty-claim` (`kind: issue`) tuleb koos soovi dialoogiga hiljem.

**Päring** (`HomeState`).
- `telliQuote(serviceId, addonIds, pay)`: koristusel valitud lisad ja `pay: true` (`refreshTelliQuote`), muul `[]` ja `false`.
- Iga lisa vajutus küsib uuesti. Vastus kehtib ainult oma lisade hulgale: hilinenud vanem vastus ei kirjuta uuemat üle. Kuni praeguse hulga vastuseni (ka ebaõnnestumisel) on vormi hind tühi: vasakul `cleanShelfPrice`, nupp „Kinnita aeg“, `giftCovers` puudub.
- Veebist erineb: veeb jätab ebaõnnestumise järel eelmise hulga summa.
- **Keha** (`HomeView.telliBody`):
  - Koristusel on `note` järjekorras `telliNoteOnce`, `telliNoteExtras {list}` (valitud lisade kataloogi nimed komaga) ja `flowerLine {choice}` (lilled sees), tühikuga vahel. `addonIds` on valitud lisad veebi järjekorras (lilled, aknad, voodipesu, kodumasinad), `pay: true`, lilled sees `flowerAmount`, `timeWindow` valitud aeg, `preferredDate` päev (kogumisel `null`).
  - Lilledel on `note` = `flowerLine {choice}`, `flowerAmount`, aeg ja päev nagu lisateenusel (järgmise koristusega `with-visit` ja selle päev) ning `access` Juhistest (lillede kategooria, 7f1).
- **Kadunud vastus.**
  - Võti on 7f1 oma (`serviceId`, oma teenus, päev, aeg, märkus serveri kujul, saatja e-post). Lisaks on võtmes `addons` hulgana ja lillede summa: lillede soovil `price`, koristusel lilledega `flowerPrice` (`{summa} €`, `haldus.js:6583–6584`). Lilledeta soovil peab väli puuduma.
  - Muu soovi `price`-i ei võrrelda, sest oma teenusel paneb selle server (`haldus.js:6585`).
  - Uued osad on nii `_sameWish`-is kui `_telliIn`-is. Muidu loeks 40-eurose kimbu vajutus 35-eurose kadunud soovi omaks ja jätaks uue saatmata.
  - Lisad, kimbu valik, „Oma valik“ tekst ja summa jäävad vormist vormi. Kadunud vastuse järel uuesti avatud vorm on seega sama soov ja loeb enne.
  - Lisad lähevad välja soovi 200 järel (`minu.html:1169`).
- 200 `checkoutUrl` → brauser nagu 7f1. Kui brauser avaneb, algab järgmine vorm tühjalt (päev, aeg, lisad, kimp ja summa, `TelliWhen.reset`), nagu veebi leht, mis tuleb makse juurest tagasi uuesti laetuna (`minu.html:1161`, `haldus.js:6625`). Kui brauser ei avane, jääb kõik kordamiseks alles.
- 200 `request` → `telliSent…`, lisad välja, `reload()`.

**Kitsas telefon.**
- Summa joonistatakse väiksemalt, kuni „500 €“ mahub nuppude vahele.
- Kimbu kaks valikut lähevad üksteise alla, kui pikim sõna ei mahu, nagu 7f1 „Järgmise koristusega“ / „Eraldi päeval“.
- Riba nupp läheb summa alla laiaks ja `confirmsTime` jääb summa alla.
- Lisa nimi, mille pikim sõna lüliti kõrvale ei mahu („electrodomésticos“), joonistatakse väiksemaks, kuni 10 px.
- Ühesõnaline tagasilink, mis reale ei mahu („‹ Договорённость“), joonistatakse väiksemalt, mitte ei lõigata. Kodu nimi lõigatakse endiselt lõpust.

**Tekstid.** Veebist sõna-sõnalt (`home.*`): `rhythmLabel`, `giftCovers`, `addonsLabel`, `addonFlowers`, `addonSeason`, `addonTone`, `flowerTonePh`, `flowerLine`, `bouquet`, `amountWord`, `amountLess`, `amountMore`, `whenWord`, `confirmTime`, `confirmsTime`, `confirmsFlowers`, `orderFlowersPriced`, `telliNoteOnce`, `telliNoteExtras`, `orderCleanBtn`, `alsoEach`, `orderVerb`, `wantDoer`, `agreeTime`. Uusi `app.*` tekste ei ole.

**Testid.**
- `kodu-kopia.test.js` ja `kodu-next.json`:
  - Atribuutide hetktõmmised: koristuse vorm (`telli.js:263–309`), `choiceButtons`, Kokkuleppe rida, Ajade nupp ja Hoolduse link.
  - `telliView` juhtumid: hinnata, kaardisumma, „alates“-lisa, kingitus, koduhoidja oma klient, kvoot, venekeelne kodu lilledega (veebi 140 kirja), Eestist väljas kodu (lilli pole), lilled „alates 45 €“ ja „Hinnas sees“ (algsumma allikas), koristajata SUKODA kodu pereliikme ja omaniku vaates (koristus kogub).
  - `telliAnswer` kehad: koristus iga lisaga, hooajaline ja oma valik, kogumine; lilled järgmise koristusega, eraldi päeval ja kogumisel.
- `kodu_test`: samad vaated ja kehad. Teadlikud erinevused nimeliselt ja loetud (lillede algsumma, oma kliendi riba summa).
- `home_state_test` („osa 7f2“):
  - Hinna päringu keha; hiline vastus jääb kõrvale; ebaõnnestumisel on hind tühi.
  - Kadunud koristus (oma kliendi kodu) leitakse märkuse, lisade ja `flowerPrice` järgi; teise summaga vajutus saadab.
  - Kadunud lilled leitakse `price` järgi.
  - 7f1 oma teenuse soov leitakse endiselt.
  - Kadunud kaardikoristust ei leita ja kordus saadab.
  - Lisad lähevad välja ainult 200 järel; summa kandub vormist vormi.
- `screens_test`:
  - Iga sissepääs ja tagasitee.
  - Lüliti küsib hinna uuesti.
  - −/+ puhkab 5 ja 500 juures; „Oma valik“ alla kahe märgi puhkab.
  - Mõlemad kogumised.
  - Riba püsib pika vormi all ja järgneb lühikesele; klaviatuuri ajal on see kerimise lõpus.
  - „€“ jääb summa reale; makse avanemisel algab vorm tühjalt; Ajade nupp on sildi laiune.
  - Hoolduse link puudub `warranty-claim`-il ja pakkumata teenusel; `small-repairs` avab Remondimehe.
- `row_words_test`: riba 320/360/390 px ×1–×1,94 neljas keeles, „500 €“, kimbu valikud ja pikim hispaaniakeelne lisa nimi; pikim sõna hoiab summa ja „€“ koos; ühesõnaline tagasilink.
- Mutatsioonid: iga uus võtme osa, hulga kontroll ja lillede algsumma allikas.

**Veebist erineb (7f2).**
- Rütmi valik ja `rhythmHint` jäävad ära (veebis surnud).
- `giftCovers` on üks kord.
- Lillede algsumma tuleb lillede hinnast.
- Koduhoidja oma kliendi kodus on riba summa tema hind.
- Kogumisel pole lilledel „Millal“ ega `confirmsFlowers`.
- Ajad, Kokkulepe ja Hooldus avavad vormi enda peale; Ajade nupp ainult siis, kui `canOrderCleanRow`.
- 200 järel küsib koristuse vorm hinna uuesti lisadeta. Veeb jätab vana summa ja „Maksa {summa}“ ka siis, kui lülitid on juba väljas.
- Nupu summa ja „€“ ei lähe eri ridadele.
- Hoolduse link avab Telli vormi, pakkumata teenusel ja garantii puudusel linki pole.

**Piirid.**
- Veebi viga, mida 7f2 kordab: SUKODA kodus „alates“-hinnaga lisaga (aknad, voodipesu, kodumasinad) on vasakul koristuse summa, nupp aga „Maksa {summa}“ (`cleanButtonText`, `minu.html:897`, ei vaata `quoteHasFloor`-it). Makse leht näitab õiget summat.
- Kvoodiga kodus (`includedCleanLine`), mis ei ole koduhoidja oma klient, saadab vorm `pay: true`, server jätab kvoodi katte ära (`haldus.js:5903`) ja avaneb kaardimakse, kuigi `minu.html:1091` ütleb „ilma kaardita“.
- „Подтвердить“ on 320 px ja ×1,94 juures laiem kui täislaiuses nupp ja murdub, nagu 7f1 „приглашение“.
- Hispaania keeles on päeva nupp „Mañana“ (homme) ja aja nupp „Mañana“ (hommik) sama sõnaga. Tekst on veebist; parandus tuleb `/keelekontroll`-iga veebi ja rakendusega koos.
- `blurbClean` „Üks kord või kindla rütmiga“ lubab rütmi, mida vorm ei paku, ja `alsoEach` „Lisaks iga korraga“ on ühekordse kimbu pealkiri.
- Kus Ajades nuppu pole (lisaandmed laadimata, kataloogis pole `extra-clean`-i, oma kliendi koduhoidja ei paku lisakoristust), jääb `upcomingEmpty` lause „Telli koristus, kui soovid“ ilma nuputa. Tekst on veebist, kus nupp on alati.
- „Oma valik“ välja vihje lõigatakse kitsal telefonil ja suure kirjaga „…“-ga, nagu veebi placeholder.
- Lisade lülitid ja kimbu valikud on ekraanilugejale nupud, aga riistvaraklaviatuuri Tab neid ei leia (`PChoice` nagu 5. osast saati). Klaviatuuriga ligipääs on oma muudatus kõigile valikutele korraga.
- Server, 7f2-st väljas: koristus lilledega, mille server paigutab kohe (SUKODA kaardikodu makse või täielik kate), ei saa lillede rida (`haldus.js:5916–5948`, rida tuleb ainult `placeRequest`-is, `:2718`). Koduhoidja ei saa siis kimbu meeldetuletust ja kuu summas kimpu pole. Veeb jõuab sinna samamoodi.

**Otsused Markole** (küsitakse lõpus koos; ehitatud soovituse järgi):
1. Kas Hoolduse link avab Telli vormi (päev nõutud; tegijata teenusel saab omanik kutse; pakkumata teenusel linki pole)? Soovitus: jah.
2. Kas Ajade, Kokkuleppe ja Hoolduse nupp avab vormi sama ekraani peale tagasiteega, mitte ei vaheta riba „Telli“ peale? Soovitus: jah, nagu 7b ja 7c.
3. Kas koristuse lillede algsumma tuleb alati lillede hinnast ja veebi viga parandatakse oma muudatusena? Soovitus: jah. See on raha, mille koduhoidja kulutab.
4. Kas koduhoidja oma kliendi kodus näitab koristuse riba tema hinda, mitte SUKODA juhendhinda? Soovitus: jah, koos veebiga.
5. Kas kvoodiga kodu lisakoristus on kaardiga makstav, nagu server praegu teeb? Soovitus: jah, 7f2 kordab; veebi kommentaar parandatakse.
6. Kas Ajade „Telli koristus“ on ainult siis, kui koduhoidja koristust pakub? Soovitus: jah.
7. Kas `blurbClean` ja `alsoEach` lubavad, mida vorm teeb? Soovitus: sisu otsustab Marko, sõnastuse parandab `/keelekontroll` hiljem veebi ja rakendusega koos.
8. Kas SUKODA kodus võib koristuse nuppu vajutada ka siis, kui praeguse lisade hulga hind alles tuleb? Nupp ütleb siis „Kinnita aeg“ ja summa näitab kaardimakse leht. Hinnata teenusel (`unpriced`) jääb nupp ootele. Soovitus: jah, nagu veebis.
9. Kas koristuse ja lillede riba püsib pika vormi puhul ekraani all nagu veebis, klaviatuuri ajal aga kerimise lõpus? Soovitus: jah, ehitatud nii.
10. Kas kohe paigutatud koristus lilledega saab lillede rea nagu koduhoidja kinnitusel, et koduhoidja saaks kimbu meeldetuletuse ja kuu summa? See on serveri muudatus, mitte 7f2. Soovitus: jah, oma muudatusena.

**Failid:** `mobile/lib/home/{telli_screen,konto_screen,kodu,home_state,kodu_screen,upkeep_screen}.dart`, `mobile/lib/widgets.dart` (`PSwitch`), `mobile/assets/texts.json`, `mobile/test/{kodu,home_state,screens,row_words}_test.dart`, `functions/test/kodu-kopia.test.js`, `functions/test/fixtures/kodu-next.json`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris:**
1. Oma kliendi kodu: koristus akende ja lilledega („Oma valik“) → üks dokument: `extra-clean`, `addons: ['flowers','windows']`, `flowerPrice`, märkus, `status: requested`, ilma `payment`-ita, `access` Juhistest; üks kirjade ring.
2. Lilled „Järgmise koristusega“ → `price`, `with-visit`, järgmise koristuse päev. „Eraldi päeval“ → see päev ja aeg.
3. SUKODA kaardikodu → 500 lause, soovi pole, rida näha. Kaart ise ⏭️ (Stripe'i võtit pole).
4. Lõigatud vastus lilledel → üks dokument; sama vajutus ei saada; +5 saadab uue.
5. Koduhoidjata kodu → pereliikmel üks `serviceInterests`, omanikul link.
6. Hoolduse „Telli“ → soovi märkus on töö nimi.
7. Kokkulepe ja Ajad avavad oma vormi.
8. ru 320 dp ×2. Hispaania kodus lilli pole.

### Osa 7g: Tagasi rakendusse pärast kaardimakset

**Tühistatud (Marko 23.12.2026): inimesed rakenduses ei maksa.** Kaardimakse, hinnapäring, SUKODA kaudu tulnud kodu ja Konto rida „Teenitud“ on serverist, veebist ja rakendusest eemaldatud. Osa jääb alles ainult ajaloona.

**Mida pere näeb.** Pere maksab SUKODA kodus koristuse või lisateenuse eest brauseris ja tuleb rakendusse tagasi. Rakendus laadib kodu ja soovid kohe. Kui makstud soov on kohal ja koduhoidja kalender paigutas visiidi, ütleb Telli nimekirja all rida „Makse õnnestus. Aeg on näha Kodu vaates.“ (veebi `paidBack`) ja visiit on Kodus ja Aegades. Kui soov ootab koduhoidja kinnitust, on rida „Soov on saadetud. Kui aeg on kinnitatud, näed aega Sinu teenuste all.“ (`telliSent`) ja soov on Telli all.
Selle pärast ei pea pere enam pärast makset veebi avama ega rakendust uuesti käivitama, et näha, kas tellimus jõudis kohale.

**Standard (7g).** Kui veebikonks jõuab lõpuni enne tagasitulekut või korduste ajal, on makstud soov ilma vajutuseta Telli all. Kui koduhoidja kalender selle kohe paigutas, on visiit ka Kodus ja Aegades. Lisateenus koos järgmise koristusega, päev väljaspool tema tunde, püha ja kattuv aeg jäävad koduhoidja kinnitust ootama. Rida tuleb ainult soovist, mille `completeHomePayment` (`haldus.js:5982`) viib `awaiting_payment`-ist välja makstuna. Kaks muud kirjutajat tühistavad maksmata soovi (koduhoidja konto kustutamine `haldus.js:4044`, kodu lõpetamine `:6907`): tühistatud või tagasi lükatud soov ei anna rida. Brauseri link rida ei anna, nii et rakendus ei luba makset, mida pole.

**Allikas.** `minu.html:306–312` (`makstud=1` → `activeTab = 'extras'`, `telliDone = paidBack`; `0` → `payCancelled`), `assets/js/minu/telli.js:58` (`paidBack`), `:43` (`telliSent`), `:249` (rida nimekirja all). Server: `haldus.js:6625` (`success_url` ja `cancel_url` viivad veebi `/minu?makstud=1|0`), `:5975` `completeHomePayment` (veebikonks märgib soovi makstuks ja kutsub `finishRequest`; paigutatud soov jääb soovide sekka `confirmed` ja `bookingId`-ga), `:6114` (`extras.requests` jätab `awaiting_payment` välja; 30 soovi piir on enne seda filtrit ja makstud soov on uusim).

**Kuidas rakendus makse ära tunneb.** Server ei muutu ja universaalseid linke esimeses poeversioonis pole (lõik 8, otsus 1), nii et rakendus ei saa brauseri linki kätte. Ta võrdleb soove:
- Märk tekib `sendTelli`-s samal real, kus vastus annab `checkoutUrl`-i. Märk on sama `_telliMark`, mida kasutab kadunud vastuse kontroll (teenus, oma teenus, päev, aeg, märkus, lisad, kimbu summa, saatja e-post ja enne POST-i olnud soovide id-d). Märgi juures on kellaaeg ja sessiooni token. Kui makseleht ei avanenud, ei saa keegi soovi maksta ja märk jääb ilma tulemuseta. Iga uus kaardimakse asendab märgi.
- Makstud on soov, mille `_telliIn(märk)` leiab. Kontroll käib iga lisaandmete vastuse järel (`_runExtras`), kuni märk kehtib, nii et sama teeb ka uuem laadimine, keele vahetus või vajutus. Leitud märk kustub.
- Veebikonks paneb visiidi kirja enne, kui kinnitab soovi, ja `reload` küsib `/api/me` enne lisaandmeid. Kui leitud soovi `bookingId`-d pole kodu visiitide seas, laadib kodu veel korra, et Kodu näitaks visiiti, millele rida viitab. Märk on siis juba kustunud, nii et kordust ei tule.
- Märk kehtib tund aega ja ainult sama tokeniga: väljalogimine või teine kodu lõpetab selle. Tund on pikem kui tavaline makse, aga lühem kui Stripe'i sessiooni 24 tundi. Hiljem makstud soov tuleb tavalise laadimisega, ainult ilma reata.
- 7f1 laadis esimese tagasituleku kohe (`_loadedAt = null`). 7g asendab selle märgiga: kuni märk kehtib, laadib kohe iga tagasitulek, ka teine minuti sees.
- Kui soovi veel pole (veebikonks hilineb), on kordus üks `Timer` korraga: 3 sekundit ja veel 7 sekundit pärast eelmise laadimise lõppu. Uus tagasitulek alustab otsast. `AppState.paused` kutsub ka `home.pause()`, mis kordust peatab. Ootamise funktsioon tuleb HomeState'i nagu `clock`, et testid saaksid kordusi käivitada.

**Ekraan.** Rida on üks, nagu veebi `telliDone`. Leitud soovi järgi jätab `HomeState` meelde võtme (`takePaidLine()` annab selle üks kord): `home.paidBack`, kui `status == 'confirmed'` ja `bookingId` on olemas, `home.telliSent`, kui soov on `requested`, `confirmed` või `answered`, ja muidu mitte midagi. `telliSentNamed` ei sobi, sest see ütleb „Arve tuleb temalt“, aga pere maksis kaardiga. `TelliTab` võtab rea oma `_done`-iks samasse kohta, kus on „Muu soov“ järel (16 px, `Txt.small`, live region). Nimekiri kerib rea doki kohale. Kui Telli pole ekraanil, ootab rida Telli avamiseni, ka siis, kui vahepeal avatakse vorm Ajadest, Kokkuleppest või Hooldusest: inimene, kes sinna tagasi tuli, pole rida veel lugenud. Uus kaardimakse kustutab ootava rea. Telli ekraanil olev rida kaob, kui Tellist avaneb vorm või inimene lahkub Tellist. Riba ei vahetu: inimene jääb ekraanile, kust ta vormi avas.

**Uus tekst.** `home.paidBack` veebi `paidBack`-ist sõna-sõnalt et/en/ru/es (`keeled.test.js` hoiab koopiat). `/keelekontroll` ⏭️: uusi `app.*` tekste pole.

**Testid.**
- `home_state_test`:
  - Kaardimakse järel laadib teine tagasitulek minuti sees uuesti (täna punane).
  - Uus sama soov `confirmed` ja `bookingId`-ga annab `paidBack`, ootel, ilma visiidita kinnitatud ja vastatud soov annab `telliSent`. Märk kustub ja järgmine tagasitulek järgib minutireeglit.
  - Tühistatud või tagasi lükatud soov ei anna rida ja märk kustub.
  - Paigutatud soov, mille visiiti `/api/me` veel ei andnud, laadib kodu veel korra; ka ainult lisaandmete laadimine.
  - Teise pereliikme (`submittedBy` teine e-post), teise päeva ja vana id-ga soov rida ei anna.
  - Kui soovi pole, tuleb kordus 3 ja 7 sekundi pärast ning kolmas laadimine leiab soovi. `pause` peatab korduse, teine token ei laadi ja tund lõpetab märgi.
  - Uuem `reload` võtab üle ja soov leitakse ikkagi. Uus kaardimakse asendab märgi.
- `screens_test`: Telli näitab rida nimekirja all doki kohal, live region'ina. Rida, mis tuleb teise vahekaardi ajal, ootab Telli avamiseni, ka üle mujalt avatud vormi. Tellist avatud vorm ja vahekaardi vahetus kustutavad rea.
- `app_state_test`: `paused` peatab kodu korduse.

**Veebist erineb.** Veeb teab brauseri lingist ka katkestatud makset ja ütleb `payCancelled`. Rakendus ei tea seda enne lõiku 8: katkestatud makse järel ei ütle ta midagi ja soovi ei ole. Veeb ütleb `paidBack` ka ootel soovile, rakendus ütleb siis `telliSent`. Veeb viib Telli vahekaardile, rakendus jätab inimese sinna, kus ta oli. Veebi `telliDone` jääb vahekaardi vahetusel alles, rakenduse rida kaob Tellist lahkudes (nagu 7f1 „Muu soov“ rida).

**Piirid.**
- Rakenduse taaskäivitus kustutab märgi (see on ainult mälus): soov on näha, rida mitte.
- Pärast makset avab brauser veebi `/minu?makstud=1`. Ilma veebisessioonita näitab see sisselogimist (`minu.html:300`), mitte teadet „mine tagasi rakendusse“.
- Kui veebikonks jõuab kohale alles pärast kordusi ja inimene jääb rakendusse, ei laadi miski enne järgmist tagasitulekut.
- Universaalsed lingid (pärast esimest poeversiooni) lisavad `/minu?makstud=1|0`. Siis tuleb rida kohe ja katkestus saab oma rea. iOS ei pruugi ümbersuunamisel universaalset linki rakendusse avada.
- Serveri viga väljaspool 7g-d: kui koduhoidja konto kustutamine või kodu lõpetamine tühistab maksmata soovi, jääb Stripe'i sessioon 24 tunniks lahti. Kui pere siis maksab, võtab Stripe raha, aga `completeHomePayment` lõpetab vaikselt (`haldus.js:5982`): visiiti ei tule ja keegi ei saa teadet.

**Otsused Markole** (ehitatud soovituse järgi):
1. Kas pärast makset jääb inimene samale ekraanile (Telli, Ajad või Hooldus), mitte ei viida Tellisse nagu veebis? Soovitus: jah. Rida ootab Tellis ka üle mujalt avatud vormi ja paigutatud visiit on Kodus ja Aegades. Hooldusest makstud ootel soovi kohta ei ütle Hooldus ise midagi.
2. Kas katkestatud makse kohta ei öelda midagi, kuni lõik 8 toob lingi? Soovitus: jah. Ilma lingita ei erista rakendus katkestust hilinevast veebikonksust ja vale „Makse jäi pooleli“ oleks raha kohta vale lause.
3. Kas koduhoidja kinnitust ootav makstud soov saab rea „Soov on saadetud…“, mitte veebi „Aeg on näha Kodu vaates“? Soovitus: jah. Veebi lause lubab visiiti, mida veel pole, ja veeb parandatakse oma muudatusena.
4. Kas rakendus ütleb pärast tühje kordusi midagi neutraalset, näiteks „Kui maksid, ilmub soov siia mõne minuti jooksul“, et keegi ei maksaks kaks korda? Soovitus: ei praegu. Uus rahalause tuleb lõigus 8 koos `payCancelled`-iga. Veebikonks jõuab tavaliselt kohale enne 10 sekundit.
5. Kas brauser võib kuni lõiguni 8 jääda pärast makset veebi sisselogimise lehele? Teine võimalus on serveri muudatus: rakenduse päringutele oma `success_url`, mis tooks serveri muudatuse lõigust 8 ettepoole. Soovitus: jah, rakendus on ainult testijatel (nagu 7f Otsus 4).
6. Kas koduhoidjat ootav makstud soov võiks öelda, et makse õnnestus ja aeg tuleb nähtavale pärast kinnitust, mitte `telliSent`-i „Sinu teenuste all“, mida pole? Soovitus: jah, koos veebi `telliSent`-i parandusega (7f märkis selle juba), oma muudatusena `/keelekontroll`-i kaudu.
7. Kui koduhoidja konto kustutamine või kodu lõpetamine tühistab maksmata soovi, kas server sulgeb lahtise Stripe'i sessiooni või tagastab hiljem tulnud makse ja annab teada? Soovitus: sulgeb sessiooni, serveri muudatusena. See on raha.

**Failid:** `mobile/lib/home/{home_state,telli_screen}.dart`, `mobile/lib/app_state.dart` (`paused`), `mobile/assets/texts.json`, `mobile/test/{home_state,screens,app_state}_test.dart`, see plaan. Server ja veeb ei muutu.

**Kontroll emulaatoris.** Stripe'i võtit pole ja Stripe'i vea korral kustutab server soovi (`haldus.js:6633`). Proksi (`proxy_pay`) annab `POST /api/me/requests`-ile `{checkoutUrl}` ja salvestab keha. Skript ehitab soovi nii, nagu server seda teeb (`core.telliAddons`, `core.flowerPrice`, märkuse piir, `submittedBy` sessioonist), ja kirjutab veebikonksu asemel. Veebikonksu ennast emulaator ei käivita, see osa toetub koodi lugemisele.
1. Koristus kaardikodus → brauser avaneb → tagasi. Paigutatud soov broneeringuga annab `paidBack` ja visiidi Kodus.
2. Ootel soov ilma broneeringuta annab `telliSent`. Skript kirjutab soovi 2 sekundi pärast tagasitulekut ja kordus leiab selle.
3. Teise pereliikme e-postiga soov: rida ei tule.
4. Rakendus taustale 2 sekundit pärast tagasitulekut: proksi logis pole 3 ja 10 sekundi päringuid.
5. ru keeles on rida vene keeles, 320 dp ×2 terve.

### Osa 7h1: Kustuta konto ja Anna kodu üle

Lõik 7h jaguneb kaheks. 7h1 toob Konto kolmandasse rühma „Anna kodu üle“ ja „Kustuta konto“. Mõlemad lõpetavad kõik kodu sessioonid, nii et neil on sama mure: kui vastus kaob, saab rakendus tulemust teada ainult järgmisest 401-st. 7h2 toob kodude kaardi ja „Ava see kodu“, mis vahetab sessiooni.

Selle pärast ei pea pere enam veebi avama, et kodu uuele omanikule anda või oma konto kustutada. Google Play ja App Store nõuavad konto kustutamist rakenduses.

**Mida pere näeb.**
- Konto kolmanda rühma lõpus (veebi järjekorras pärast „Hooldus“-t): omanikul „Anna kodu üle“, kõigil „Kustuta konto“.
- „Anna kodu üle“: lause (`handoverBody`), väljad „Nimi“ ja „E-post“, nupp „Anna üle“. Nupp küsib enne: „Kas annad kodu üle aadressile {email}? Seda ei saa tagasi võtta.“, „Loobu“ ja „Anna üle“. Pärast üleandmist on rakendus kohe sisenemise ekraanil ja välja kohal on „Link on saadetud. See kodu on nüüd uue omaniku käes.“
- „Kustuta konto“: omanikule `deleteOwnerBody`, pereliikmele ja üürnikule `deleteMemberBody`, nupp „Saada kinnituskood“. Seejärel „Saatsime koodi aadressile {email}.“, väli „Kood“, „Kustuta lõplikult“, mis ärkab kuuenda numbriga, ja „Saada uus kood“ nagu töölaual. Pärast kustutamist on rakendus kohe sisenemise ekraanil reaga „Konto on kustutatud.“

**Standard (7h1).** Kodu üleandmine ja konto kustutamine on rakenduses olemas, kumbki ühe ekraaniga. Kadunud vastus ei jäta inimest sisse logituks kodusse, mida tal enam pole, ja sessiooni lõpp üleandmise või kustutamise ajal viib sisenemise ekraanile koos reaga. Kordus ei kustuta midagi kaks korda ja üleandmise kordus kontrollib enne, kas kodu on veel sinu. Kui server alles saadab esimest kirja, võib uus omanik ikkagi saada teise kirja (Otsus 4).

**Allikas.**
- Märgend: `assets/js/minu/minu.js:188–195` (read), `:512–528` (üleandmine), `:530–544` (kustutamine), tekstid `:50–65`.
- Loogika: `minu.html:441–467` `handOverHome`, `:470–481` `errText`, `failText`, `caughtText`, `:483–501` `askDeleteCode`, `:502–523` `deleteAccount`, `:1912–1947` `openMine`, `minePaneTitle`.
- Server: `functions/haldus.js:6368–6422` `POST /api/me/handover`, `:4318–4347` `POST /api/haldus/account/delete-code`, `:4350–4384` `POST /api/haldus/account/delete`, `:3897` `deletionAccount`, `:3965–4020` `deleteResidentAccount`.
- Rakenduses on töölaua kustutamine juba olemas (osa 5d): `desk/delete_screen.dart`, `DeskState.askDeleteCode`, `deleteAccount`, `deleteUnsure`, `Api.postCode`, `AppState.accountDeleted`.

**Server, nagu ta on (ei muutu).**
- Üleandmine: ainult omanik (403 muidu), `confirm: true`, nimi vähemalt 2 märki (400 `name`), e-post (400 `email`), 5 korda 10 minuti jooksul (429).
  - Järjekord: kiri uuele omanikule (502 `mail`, kui kiri ei läinud, ja midagi pole kirjutatud), kasutamata kutsete kustutamine, kõik kodu sessioonid kustu (`haldus.js:6398`), uue omaniku sessioon, tellimuse uuendus (kontaktid, juhiste sissepääs, pesa), kõik soovid kustu, kaarditellimus lõpeb perioodi lõpus.
  - Vastus `{success, mailed: true, cardStopped}` tuleb alles pärast sessioonide lõppu (`:6421`), nii et iga 200 on lõpp. Server saadab kirja enne sessioonide lõppu (`:6379` enne `:6398`): kohe tulev laadimine võib kodu veel leida ja teine päring saadaks uuele omanikule teise lingi.
- Kustutamise kood: igal sessioonil (omanik, pereliige, üürnik), 5 korda 5 minuti jooksul. Minuti jooksul vastab server sama `{sent, email}` ja uut kirja ei saada.
- Kustutamine: kood kulub tehingus enne tööd, vale kood annab 401 lausega `{et, en, ru, es}` ja sessioon jääb. Edu `{deleted: true}`, siis on kõik selle aadressi sessioonid kadunud. Tõrge annab 500 lausega „Kustutamine jäi pooleli…“.
  - Sessioonid lõpevad töö keskel: omaniku kodu omad enne faile ja tellimust (`haldus.js:3977` enne `:3985–3996`), pereliikme omad lõpus (`:4014`). Pooleli jäänud kustutamise järel võib sessioon olla läinud.
- Mõlemal juhul lõpetab server sessioonid enne vastust. Kodu laadimised ei oota lukku nagu töölaua omad (`desk_state.dart:160–166`): taustalt tagasitulek (`HomeState.resumed`), 7g kordus ja pooleli lisaandmed võivad kuulda 401 enne POST-i vastust.

**Rakendus.**
- `kodu.dart` `minePaneTitle`: `handover` → `home.handoverTitle`, `delete` → `home.deleteTitle`. `mineRows` on juba õige (`handover: _primary`, `delete: _hasViewer`).
- `konto_screen.dart`: kolmandasse rühma pärast `upkeep`-i read `handover` ja `delete`. `openKonto` saab kaks juhtu: `HomeHandoverScreen` ja `HomeDeleteScreen`, mõlemad `_KontoFrame`-iga.
- Ekraan, mille vastus ütleb lõpu, lõpetab ainult oma kodu (`AppState.homeEnded`). Kui inimene on vahepeal sisse loginud teise koju, jääb see sessioon alles. Kui 401 on ta juba välja viinud ja sisenemise ekraan ootab aadressi, parandab vastus rea (nt „Kustutamine ei õnnestunud…“).
- `HomeState` (osa 7a `kontoBusy` lukk):
  - `String endNote = ''`: võti, mida sisenemise ekraan näitab, kui sessioon lõpeb üleandmise või kustutamise ajal või pärast selle kadunud vastust (`home.handoverSent`, `home.deleteDone`, `home.deleteFail`). Märk tõuseb enne POST-i, nii et ka tagasituleku, 7g korduse või lisaandmete 401 on lõpp koos reaga. Kindel keeldumine, mis midagi ei lõpetanud, võtab märgi maha ainult siis, kui see tõusis selle vajutusega. Kadunud vastuse märk jääb, kuni ekraan on lahti; ekraani `dispose` paneb tagasi `''`, nagu töölaua `deleteUnsure`.
  - `handOver(name, email)`: kui märk on juba üleval (eelmise vajutuse vastus kadus), siis kõigepealt `GET /api/me`: 401 on lõpp ja POST-i ei saadeta, 200 saadab. Siis `POST /api/me/handover` kehaga `{name, email, confirm: true}` (`trim`-iga). Iga 200 on lõpp. 400, 403 ja 502 → `home.handoverFail`, 429 → `home.errMany`; midagi pole kirjutatud. Kadunud vastus või muu 5xx → `GET /api/me` luku all: 401 on lõpp, 200 jätab märgi ja rea (`home.netFail` võrguta, muidu `home.handoverFail`).
  - `askDeleteCode()`: `POST /api/haldus/account/delete-code`. Viga `homeErrText(…, home.deleteFail)` (serveri lause inimese keeles, 429 `errMany`), võrguta `home.netFail`. Märki ei puuduta.
  - `deleteAccount(code)`: `api.postCode('/api/haldus/account/delete', {code})`, märk `home.deleteDone` enne. Edu → sisenemise ekraan. Vale koodi 401 lausega ja 429 jätavad sessiooni ja näitavad lauset. Kadunud vastus või lauseta 5xx → `GET /api/me` luku all, 200 jätab vea rea ja märgi, sest server võib alles kustutada. 500 lausega → lause ekraanile, märk `home.deleteFail` ja `GET /api/me` luku all: 401 viib sisenemise ekraanile reaga „Kustutamine ei õnnestunud. Proovi uuesti.“ (Otsus 6).
  - 200 korral kutsub ekraan `state.accountDeleted(…)` enne `mounted`-i kontrolli nagu 5d `DeleteScreen._delete`, sest päringu ajal kuuldud 401 võis ekraani juba sulgeda.
- `AppState`:
  - `accountDeleted([String note = 'desk.deleteDone'])`: sama tee, rida tuleb argumendist. Kodu kutsub seda `home.deleteDone` ja `home.handoverSent`-iga. Väljalogimise päringut ei saadeta, sest server on sessioonid juba lõpetanud.
  - `onUnauthorized`: kui `home?.endNote` ei ole tühi, siis `accountDeleted(home.endNote)`, muidu nagu täna.
- `HomeHandoverScreen`: 12 px, lause `_muted14` (veebi `text-sm text-muted`, nagu „Olen eemal“), 20 px, `Labelled` + `PField` nimi (`maxLength` 120, `TextCapitalization.words`) ja e-post (`TextInputType.emailAddress` ilma `autofillHints`-ita, sest telefon pakuks inimese enda aadressi ja üleandmine iseendale kustutab kontaktid ja soovid), vea rida, `PGo` „Anna üle“ / „Annan üle…“ (`home.handingOver`). Nupp ärkab, kui nimes on vähemalt 2 märki peale tühikute ja e-postis on midagi (server: nimi vähemalt 2, muidu 400 `name`). Väljadel on `scrollPadding` nupu jaoks nagu 5d, nii et „Anna üle“ jääb 320 × 568 juures klaviatuuri kohale. Aadressi ja koodi välja ruum kasvab koos telefoni kirjaga, sest nupp kasvab ja pikk silt murdub (emulaatoris ×2 juures oli „Удалить окончательно“ muidu pooleldi klaviatuuri all). Küsimus on `AlertDialog.adaptive` nagu „Eemalda“ (osa 7c): „Loobu“ (`home.docCancel`) ja „Anna üle“ (`destructive`).
- `HomeDeleteScreen`: töölaua `DeleteScreen`-i kuju koos „Saada uus kood“ lingi ja minutise ootega (`desk.resendCode`; serveri enda laused ütlevad „küsi uus kood“). Kuues number ei saada midagi. „Saatsime koodi…“ on live region. Tekstid on `home.*`.

**Uued tekstid.**
- `home.*`, veebi `minu.js:50–65` sõna-sõnalt neljas keeles: `handoverTitle`, `handoverBody`, `handoverGo`, `handingOver`, `handoverSent`, `handoverFail`, `deleteTitle`, `deleteOwnerBody`, `deleteMemberBody`, `deleteSendCode`, `deleteCodeSent`, `deleteCodeLabel`, `deleteGo`, `deleteDone`, `deleteFail`, `deleting`. `home.telliSending` on olemas.
- `app.handoverAsk` (ainult rakenduses) neljas keeles, igas `{email}`: et „Kas annad kodu üle aadressile {email}? Seda ei saa tagasi võtta.“ Eesti keel `/kirjuta`, kõik keeled `/keelekontroll`.
- „Saada uus kood“ on `desk.resendCode`, uut teksti pole.

**Testid.**
- `home_state_test`:
  - üleandmine: keha, 200 on lõpp, 400, 403, 429, 502 (oma märk maha), võrguta ja 500 (märk jääb, `GET /api/me`, 200 jätab rea), järgmine „Anna üle“ küsib enne `GET /api/me` (401: POST-i ei saadeta), lukk;
  - kood: tee ilma kehata, saadetud aadress, 429, serveri lause inimese keeles, võrguta;
  - kustutamine: `postCode` keha, vale kood jätab sessiooni ja annab lause ning paneb tagasi märgi, mille vajutus leidis (ka pooleli jäänud kustutamise `home.deleteFail`), kadunud vastus jätab märgi ja laadib, 500 lausega paneb märgi `home.deleteFail` ja vastus kannab oma rida ka siis, kui suletud ekraan on märgi vahepeal maha võtnud, 429;
  - taustalt tagasitulek päringu ajal leiab märgi üleval. 7g kordus ja pooleli lisaandmed kutsuvad sama `reload()`-i, mille 401 viib `app_state_test`-is sisenemise ekraanile.
- `app_state_test`: märgiga 401 viib sisenemise ekraanile selle reaga ja tühja väljaga, `/api/haldus/logout`-i ei saadeta ja hoidla on tühi; märgita nagu täna; `accountDeleted` ilma argumendita jääb `desk.deleteDone`; lõpp peatab kodu, nii et käiv 7g ootus ei saada pärast seda midagi; `homeEnded` lõpetab ainult oma kodu, parandab rea sisenemise ekraanil ja ei puutu koodi sammu ega vahepeal avatud teist kodu.
- `screens_test`:
  - read: omanikul mõlemad pärast „Hooldus“-t, pereliikmel ainult „Kustuta konto“;
  - üleandmine: nupp ärkab kahe väljaga, küsimus aadressiga, „Loobu“ ei saada midagi, „Anna üle“ saadab ja sisenemise ekraanil on rida; vea rida;
  - kustutamine: omaniku ja pereliikme lause, kood, kuues number ja kleebitud „123 456“ ei saada, „Kustuta lõplikult“ saadab, vale koodi lause, „Saada uus kood“ ootab minuti, edu rida sisenemise ekraanil;
  - mõlemal ekraanil: tagasi ei saa päringu ajal, topeltvajutus saadab ühe päringu, keeldumine jääb ekraanile oma reaga; klaviatuur lahti 320 × 568: „Anna üle“ ja „Kustuta lõplikult“ on klaviatuuri kohal.
- `row_words_test`: Konto read „Anna kodu üle“ ja „Kustuta konto“, „Saada kinnituskood“, „Kustuta lõplikult“, „Anna üle“, küsimus 41-märgilise aadressiga ja sisenemise rida 320 ja 390 px juures kuni ×1,94 ning paksu kirjaga neljas keeles terved. Ülevoolu maatriksis on mõlemad ekraanid, küsimus, omaniku Konto ja sisenemise rida.

**Veebist erineb.**
- Üleandmine küsib enne. Veeb saadab kohe.
- Pärast üleandmist näeb inimene rida „Link on saadetud…“. Veebis peidab `authenticated = false` kogu lehe ja rida ei paista kunagi.
- Pärast kustutamist on rakendus kohe sisenemise ekraanil reaga. Veeb näitab rida 2,5 sekundit ja läheb avalehele.
- „Anna üle“ ärkab alles siis, kui nimes on 2 tähte ja aadress pole tühi. Veebi nupp on alati aktiivne ja brauser kontrollib aadressi kuju. Rakenduses jõuab „mari@“ küsimuseni ja saab `handoverFail`-i.
- „Saada uus kood“ minutise ootega on rakenduses nagu töölaual. Veebis seda linki pole.
- Koodi väli on töölaua oma ja võtab ainult numbreid. Veebi kodu leht näitab suurt `.p-code` kasti.
- Mõlemad ekraanid algavad tühjalt, kui inimene käib vahepeal Kontos. Veeb hoiab nime, aadressi, kustutamise sammu ja koodi lehe uuesti laadimiseni.

**Piirid.**
- Server ei võrdle uut aadressi omaniku omaga: kodu „üleandmine“ iseendale kustutab kontaktid, juhiste sissepääsu ja soovid ning lõpetab kaardi. Küsimus näitab aadressi.
- Üleandmine ja kustutamine kustutavad ka maksmist ootavad soovid. Kui pere maksab hiljem, võtab Stripe raha ja `completeHomePayment` ei leia soovi (sama mure nagu 7g Otsus 7).
- Kustutamine kustutab kõik kodud, mille omanik see aadress on, mitte ainult avatud kodu. Pereliikme lause „Kodu jääb teistele alles“ ei ütle seda inimesele, kes on siin pereliige ja mujal omanik.
- Üleandmise lause ei ütle, et kaarditellimus lõpeb perioodi lõpus.
- Pärast üleandmist saavad vana pere seadmed edasi uue omaniku teateid (`pushTokens` jääb tellimusele). Rakendusel teateid veel pole (lõik 8).
- Server ei saada üleandmisest ega kustutamisest kirja koduhoidjale.
- Kingituse kodus jääb pärast üleandmist omanikuks vana saaja: server vahetab ainult `customer`-i, aga kingituse omanik on `recipient` (`haldus-core.js:691–693`). Uue omaniku link seotakse vana saaja aadressiga (`haldus.js:6399`), vana saaja pääseb koodiga omanikuna tagasi (`:3800`) ja uus omanik koodiga sisse ei pääse (`:3796`). Rida „See kodu on nüüd uue omaniku käes“ on siis vale. Veebis on sama viga.
- 320 px juures ×1,94 kirjaga on „окончательно“ ja „definitivamente“ üksi laiemad kui „Kustuta lõplikult“ nupp, nagu töölaua sama nupp. See on piir nagu veebis. Siis on nupp mitu rida kõrge ja klaviatuur katab selle osaliselt.
- Suure kirjaga jääb nimevälja ajal „Anna üle“ osaliselt klaviatuuri alla. Nupp ootab niikuinii aadressi ja aadressi väli näitab nuppu tervelt.
- Töölaua „Kustuta lõplikult“ (osa 5d) ruum klaviatuuri kohal ei kasva kirjaga: ×2 juures on nupp pooleldi klaviatuuri all. Kodu ekraanil on see selles osas parandatud, töölaua oma on eraldi töö.
- Iga 401 päringu ajal ja pärast kadunud vastust loetakse lõpuks. Vale on see ainult siis, kui sessioon lõpeb samal ajal muul põhjusel (koduhoidja muudab kodu e-posti, omanik eemaldab pereliikme).

**Otsused Markole.**
1. Kas rakendus küsib enne üleandmist, kuigi veeb ei küsi? Soovitus: jah, see kustutab kontaktid ja soovid ning seda ei saa tagasi võtta.
2. Kas pärast üleandmist näitab sisenemise ekraan rida „Link on saadetud. See kodu on nüüd uue omaniku käes.“? Soovitus: jah, see on veebi enda rida, mida veeb ei näita vea tõttu.
3. Kas kodu kustutamisel on „Saada uus kood“ nagu töölaual, kuigi kodu veebis seda pole? Soovitus: jah, serveri laused ütlevad „küsi uus kood“ ja ilma lingita peaks inimene ekraanilt lahkuma.
4. Serveri muudatused (oma lõik, raha ja andmed): uus aadress ei tohi olla omaniku oma; üleandmise ja kustutamise lause ütleb kaardi ja kõigi kodude kohta; maksmist ootava soovi Stripe'i sessioon suletakse; vana pere teavitustokenid kustutatakse üleandmisel; kingituse kodu üleandmine vahetab ka `recipient`-i; üleandmine käib ühe korra, teine päring ei saada teist kirja. Soovitus: jah, enne lõiku 9.
5. Kas iga 401 üleandmise või kustutamise ajal ja pärast kadunud vastust loetakse lõpuks (Piirid)? Soovitus: jah, nagu 5d.
6. Kui kustutamine jääb pooleli pärast kodu sessioonide lõppu, kas sisenemise ekraanil on „Kustutamine ei õnnestunud. Proovi uuesti.“? Soovitus: jah, kodu võib alles olla ja uus sisenemine laseb uuesti proovida; Slack saab vea.
7. Kas kingituse saaja näeb „Anna kodu üle“ enne serveri parandust? Soovitus: jah nagu veebis, sest `/api/me` ei ütle kodu tüüpi.
8. Lõik 9: kas pere ülevaatuskonto jääb tegemata, et ülevaataja ei saadaks üleandmise kirja suvalisele aadressile? Soovitus: jah, konto kustutamist näitab töölaua ülevaatuskonto (5d).

**Failid.** `mobile/lib/home/{kodu,home_state,konto_screen}.dart`, `mobile/lib/app_state.dart`, `mobile/assets/texts.json`, `mobile/test/{home_state,app_state,screens,row_words}_test.dart`, see plaan. Töölaua failid ei muutu.

**Kontroll emulaatoris.** Emulaatori koopia kirja varutee kirjutab kirja kollektsiooni `mail` (koopia `index.js` `FieldValue` parandus), nii et üleandmine töötab. Kui ei tööta, annab server 502 `mail` ja juht 1 kontrollib seda.
1. Omanik annab kodu üle teisele aadressile: küsimus, „Anna üle“, sisenemise ekraan reaga, proksi logis pole `logout`-i; Firestore'is on uus `customer`, `contacts` tühi, vanad sessioonid kadunud, kiri `mail`-is lingiga.
2. Kadunud üleandmise vastus (proksi katkestab 200): kontrolli 401 → sisenemise ekraan reaga.
3. Pereliige kustutab konto: vale kood annab lause ja `attempts` 1; õige kood → sisenemise ekraan reaga; `contactEmails`-is teda pole ja kodu on alles.
4. Omanik kustutab konto: ilma Storage'i emulaatorita jääb kustutamine pärast sessioonide lõppu pooleli (500 lausega) → sisenemise ekraan reaga „Kustutamine ei õnnestunud…“. Kui Storage'i emulaator käib, siis rida „Konto on kustutatud.“ ja tellimus on kadunud.
5. ru 320 dp ×2: mõlemad ekraanid, küsimus ja sisenemise rida terved.

### Osa 7h2: Kodud

Kodude kaart (`minu.js:197–212`, `homes.length > 1`) on pärast kolmandat rühma ja enne „Logi välja“:
- pealkiri „Kodud“;
- iga kodu aadress ühel real (tühja aadressi asemel „Kodu“);
- avatud kodu all silt „See kodu“, teiste kõrval nupp „Ava see kodu“.

Nupp vahetab rakenduse teise kodu peale ja avab selle Kodu vaate, nagu veebi `location.reload()`.

Selle pärast ei pea mitme koduga inimene (näiteks omanik ühes ja pereliige teises kodus) enam välja logima ja teise koduga uuesti sisenema.

**Server ei muutu.**
- `GET /api/me/homes` annab `{ homes: [{ id, address, role, current }] }`.
  - Kodud on makstud või lõpetamisel ja kingitused jäävad välja (`homesForEmail`).
  - Koodiga sisenenud sessioon näeb kõiki aadressi kodusid, lingist tulnud sessioon ainult oma kodu (otsus 7).
- `POST /api/me/homes/open { orderId }` annab `{ token }`, uue sessiooni sama aadressiga: omanikule `issueOwnerSession`, pereliikmele `portalSessions` rida.
  - Vana sessioon jääb kehtima, nagu veebis.
  - Võõras kodu või lingi sessiooni teine kodu annab 404.

**Rakendus.**
- `HomeState.homes` ja `loadHomes()`: `GET /api/me/homes` iga kord, kui Konto avatakse (`HomeShell` dokk kutsub `kontoOpened()`, mis võtab ka eelmise vajutuse rea ära).
  - Veeb laadib nimekirja pärast iga lisaandmete laadimist, aga seda näitab ainult Konto.
  - Ebaõnnestunud vastus jätab eelmise nimekirja.
  - 401 läheb `onUnauthorized` kaudu.
  - Kahest korraga käivast päringust võetakse viimasena küsitu vastus (`_homesSeq`).
- `HomeState.openHome(id)` käib Konto lukuga (`kontoBusy = 'home:<id>'`), nii et ükski Telli või Konto päring ei jookse üle vahetuse. Vajutatud nupp ütleb „Avan…“ (`desk.opening`). `openHome` saadab `POST /api/me/homes/open` ja tagastab tokeni.
  - Ebaõnnestunud vastus jääb meelde koos kodu id-ga (`_homeFail`, nagu `_proposalFail`) ja rida loetakse näitamise hetkel, nii et keele vahetus keerab ka rea.
  - Võrgu viga on `home.netFail`, muu vastus serveri oma lause või uus `app.openHomeFail` „Kodu ei avanenud. Proovi uuesti.“ (`homeErrText`). `app.loadFail` ütleks, et andmeid ei õnnestunud laadida, kuigi kodu laadis.
  - Muu vastus kui võrgu viga või 401 laadib nimekirja uuesti. Kodu, mida enam pole (lõppes või pereliige eemaldati, 404), kaob kaardilt koos reaga.
  - Järgmine vajutus võtab rea ära.
  - Kadunud vastus jätab serverisse kasutamata sessiooni ja uus vajutus küsib uue, nii et kontrolli pole vaja.
- `HomeState.close()`: vahetuse järel ei saada vana kodu enam midagi.
  - `reload`, `_runExtras`-i iga ring ja `loadHomes` lõpetavad.
  - `sendNote` (Kodu „Kirjuta …“, ilma Konto lukuta) lõpetab enne POST-i, kui vahetus tuli lisaandmete kontrolli ajal. Muidu läheks vana kodu märkus teise koju sooviks ja kirjaks.
  - Muidu küsiks vahetuse ajal pooleli jäänud vana kodu laadimine uue tokeniga uue kodu lisaandmeid samal ajal uue koduga. `GET /api/me/extras` võib koduhoidjale kirja saata (`releaseOpenReschedules`).
- `AppState.openHome(from, id)`: kui token tuli ja `from` on endiselt avatud kodu, siis järjest:
  1. `from.close()`;
  2. `api.token = token`;
  3. laadimise ekraan;
  4. `store.write(Session(token, desk: false))`;
  5. `_open(false, validate: false)`.

  Väljalogimine või 401 päringu ajal jätab ekraani rahule ja midagi ei salvestata. Kui salvestus ebaõnnestub, jääb uus kodu selleks korraks ja järgmine käivitus avab eelmise.
- `HomeShell` saab võtme `ObjectKey(home)`, nii et uus kodu avaneb alati Kodu vaates ka siis, kui laadimise ekraani ükski kaader ei joonistanud.
- `KontoTab`: kaart on üks `PRows`.
  - Esimene laps on pealkiri (`Txt.sectionTitle`, `Semantics(header: true)`) ja tema all olev joon on veebi `border-b`. Järgmised lapsed on kodude read.
  - Rida: aadress `maxLines: 1` ja `ellipsis`, selle all `Eyebrow(t('home.currentHome'))`.
  - Teistel ridadel on `PGo2(small: true)` „Ava see kodu“ aadressi kõrval nagu veebi `shrink-0`. See ootab, kuni `kontoBusy` on tühi.
  - Nupp võtab kuni 65 % reast nagu `PRow`-i külg. Kui terve silt sinna ei mahu, läheb nupp aadressi alla. Nii juhtub 320 px laiusel vene keeles (aadressile jääks muidu neli tähte) ja suure kirjaga.
  - Viga on kaardi all `ErrLine`-ga.
- Uued võtmed `home.homesTitle`, `home.currentHome` ja `home.openThisHome` on veebi `minu.js:44–46` sõna-sõnalt (keeled.test.js). Ainus uus tekst on `app.openHomeFail` ja see läheb läbi `/keelekontroll`-i.

**Veebist erineb.**
- Veebi ebaõnnestunud „Ava see kodu“ ei ütle midagi. Rakendus näitab kaardi all rida (Otsus 2) ja nupp ütleb päringu ajal „Avan…“.
- Veeb laadib nimekirja pärast iga lisaandmete laadimist, rakendus Konto avamisel.
- Veeb laadib terve lehe uuesti. Rakendus laadib ainult kodu (`GET /api/me` ja lisaandmed) ning keel jääb samaks, nagu veebis.
- 320 px laiusel vene keeles on nupp aadressi all.

**Piirid.**
- Kingituse kodu pole nimekirjas (`haldus-core.js:723`). Kingituse kodust ega kingituse koju vahetada ei saa ja kingituse kodus pole ühelgi real „See kodu“. Lõppenud kodu omanikul on sama. Veebis on sama (Otsus 3).
- Iga vahetus teeb uue sessiooni ja vana jääb serveris kehtima, kuni see 90 päeva kasutamata aegub. „Logi välja“ lõpetab ainult avatud kodu sessiooni (Otsus 1).
- Lõik 8: teavituse tokenid on tellimuse küljes, nii et vahetus peab siis registreerima uue kodu juurde.
- Kodu esimesel Konto avamisel tuleb kaart pärast ekraani joonistamist ja „Logi välja“ liigub alla. Edaspidi on nimekiri kohe olemas.
- „Ava see kodu“ hoiab Konto lukku. Kui pere läheb päringu ajal Tellisse, ootavad seal vormid, kuni vastus tuleb.
- 404 (kodu lõppes vahepeal) laadib nimekirja ja kodu kaob kaardilt ilma lauseta. Kahe koduga kaob terve kaart (Otsus 5).
- 320 px laiusel jääb aadressist nupu kõrvale paar tähte („Suur-…“), nagu veebis (Otsus 4).
- Venekeelne tühi aadress on veebi «Главная» ja pealkiri «Дома», mõlemad veebi sõnad. Need vajavad veebi `/keelekontroll`-i eraldi tööna.

**Testid.**
- `home_state_test`:
  - viimasena küsitud nimekiri võidab ja ebaõnnestunud laadimine jätab eelmise;
  - `openHome` saadab ühe päringu korraga ja tagastab tokeni;
  - võrgu viga, serveri lause ja 404 annavad õige rea; 404 laadib nimekirja ja kadunud kodu võtab rea kaasa; järgmine vajutus võtab rea ära;
  - 401 ei anna rida ega laadi midagi;
  - suletud kodu ei saada midagi, ka pooleli olev `reload`;
  - vahetuse ajal saadetud märkus ei lähe teise koju;
  - Konto uus avamine võtab eelmise vajutuse rea ära;
  - keeldumise rida järgib keele vahetust;
  - suletud kodu ei küsi ka lisaandmete teist ringi.
- `app_state_test`:
  - vahetus salvestab uue tokeni, küsib `GET /api/me` uue tokeniga, avab uue `HomeState`-i ja vana ei saada midagi;
  - külmkäivitus avab uue kodu;
  - salvestuse viga jätab uue kodu lahti ja `start()` avab vana;
  - 401 uue kodu esimesel laadimisel viib sisenemise ekraanile tühja hoidlaga;
  - väljalogimine päringu ajal ei ava ega salvesta midagi;
  - keeldumine jätab kodu, tokeni ja hoidla;
  - teise kodu laadimise ajal on laadimisekraan;
  - vana kodu suletakse enne vahetust, nii et tema pooleli `reload` ei küsi midagi.
- `screens_test`:
  - üks kodu ilma kaardita, Konto avamine küsib ainult nimekirja;
  - kahe koduga „See kodu“ ja „Ava see kodu“, vajutus avab teise kodu Kodu vaates, seal on pereliige ilma „Anna kodu üle“-ta;
  - iga Konto avamine loeb nimekirja;
  - nupp ütleb päringu ajal „Avan…“ ja ootab, keeldumise rida on kaardi all ja kaob Konto uuel avamisel;
  - ru 320 ×1,94: nupp aadressi all, tühi aadress on „Главная“;
  - kaart käib iga ekraani ülevoolu testis.
- `row_words_test` päris fontidega:
  - 320 ja 390 px, kuni ×1,94 ja paks kiri: sõnad terved;
  - 390 px tavalise kirjaga on nupp aadressi kõrval kõigis keeltes, suure kirjaga läheb alla;
  - 320 px tavalise kirjaga on nupp vene keeles aadressi all ja eesti keeles kõrval.

**Failid.** `mobile/lib/{app_state,main,shells}.dart`, `mobile/lib/home/{home_state,konto_screen}.dart`, `mobile/assets/texts.json`, `mobile/test/{home_state,app_state,screens,row_words}_test.dart`, see plaan.

**Kontroll emulaatoris.**
1. `kaks7h2@` on ühe kodu omanik, teise pereliige ja kolmanda, lõpetatud kodu omanik.
   - Koodiga sisenemise järel on Kontos kaart kahe aadressiga.
   - Omanik → pereliige: „Ava see kodu“ avab teise kodu Kodu vaate ja Konto kaart märgib nüüd selle. Firestore'is on uus `portalSessions` rida `verified: true`, `name`-ga ja ilma `owner`-ita.
   - Pereliige → omanik: uus rida `owner: true`.
   - Vana rida on alles ja proksi logis on pärast vahetust üks `GET /api/me/extras`.
2. Kadunud vastus (proksi katkestab `homes/open`): kaardi all on võrgu rida ja kodu jääb samaks. Uus vajutus avab teise kodu.
3. Rakendus suletakse ja avatakse uuesti: avaneb viimati avatud kodu.
4. ru 320 dp ×2 (`vene7h2@`, pikk aadress): kaart ja nupp on terved.

**Otsused (7h2).** Ehitatud soovitusega, Marko võib muuta:
1. Kas rakenduses jääb vana kodu sessioon serveris kehtima, nagu veebis? Soovitus: jah. Vana token lahkub telefonist, nii et keegi ei saa seda kasutada. Kui rakendus selle ise lõpetaks ja telefoni hoidlasse salvestamine ebaõnnestuks, oleks inimene järgmisel käivitusel välja logitud.
2. Kas ebaõnnestunud „Ava see kodu“ näitab rida, kuigi veeb vaikib? Soovitus: jah, sest Standard nõuab, et inimene teaks, mis juhtus.
3. Kas kingituse kodu jääb vahetusest välja, kuni server võtab selle nimekirja otsuse 7 järgi turvalisel viisil? Soovitus: jah, serveri muudatus tuleb oma lõigus.
4. Kas 320 px laiusel läheb „Ava see kodu“ kõigis keeltes aadressi alla, et aadressist jääks näha vähemalt esimene sõna? Soovitus: ei, praegu nagu veebis. Alla läheb see ainult vene keeles ja suure kirjaga.
5. Kas kodu, mis vajutuse hetkel enam ei avane (404), ütleb seda lausega, näiteks „Seda kodu ei saa enam avada.“? Soovitus: ei, nimekiri näitab tõtt ja juhtum on harv.

### Lõik 8: teated, lingid ja telefon

Lõik jaguneb kolmeks osaks. Iga osa jõuab `main`'i eraldi.
- **8a: telefoni välimus.** SUKODA ikoon, käivituskuva paberi värvis, pere avariinumbrile helistamine, ainult telefon ja püstasend, iOS-i krüpteerimise märge ja privaatsusmanifest. Kontosid ega serverit pole vaja. Marko otsustab ikooni ja Androidi käivituskuva märgi (Otsused 8a).
- **8b: lingid** (Otsus 1 osades 8b ja 8c soovitab selle esimesest poeversioonist välja jätta). Rakendus avab kirja ja teate lingid (`/minu?token=`, `/haldus?token=`, `/minu?request=`, `/haldus?tab=`, `/minu?makstud=`) ühe ruuteriga, mida kasutavad ka teated. Androidi `autoVerify` ja iOS-i `applinks:sukoda.ee` failis `Runner.entitlements`. Faili loob see osa, mis tuleb enne, ja teine täiendab seda (8c lisab `aps-environment`-i). `app_links`-iga lülitatakse Flutteri enda lingid välja (`FlutterDeepLinkingEnabled` = false), muidu annaks Flutter `/minu?token=…` ka navigaatorile. Serveri failid `assetlinks.json` ja `apple-app-site-association.json` vajavad Play rakenduse allkirja SHA-256 ja Apple'i Team ID-d ning hostingu deploy't.
- **8c: teated.** `firebase_messaging`, Android 13 teavituste luba, tokeni registreerimine olemasoleva `POST /api/haldus/push` kaudu ja eemaldamine `POST /api/haldus/push/remove` kaudu, puudutus avab 8b ruuteri kaudu õige vaate, kodu vahetus (7h2) registreerib uue kodu juurde. Serveris surnud tokenite eemaldamine (`push.deliver()` tagastab `gone` ja `dead`, keegi ei kasuta neid). Vajab Firebase'i Androidi ja iOS-i rakenduse registreerimist projektis `sukoda-77b52`, APNs-võtit ja funktsioonide deploy't.

Paigalduse märgi oht (plaani „Lõigud 5–9“) kuulub 8c juurde. Server saadab teate koos `notification`-osaga ja ilma `content-available`-ita (`push.js:470–476`), nii et iOS ei käivita rakendust taustal ning `main()` ega `store.read()` ei jookse enne avamist. Androidis ei jookse `main()` samuti, aga registreeritud `onBackgroundMessage` saaks iga teate peale taustal käivituse. 8c kontrollib seda staatiliselt: serveri test nõuab, et teates pole `contentAvailable`-it, `Info.plist`-is pole `UIBackgroundModes`-i ja rakendus ei registreeri `onBackgroundMessage`-it. Kui üks neist kunagi muutub, viiakse märk enne võtmehoidjasse. Teate ikoon ja Android 13 teemaikoon (üks valge „S.“) tulevad 8c-s.

### Osa 8a: telefoni välimus

**Standard (8a).** Telefonis on SUKODA ikoon ja rakendus avaneb paberi värvis, ilma valge või musta välgatuseta enne SUKODA logo, ka tumeda režiimiga telefonis. Pere saab avariinumbrile helistada ühe puudutusega nagu veebis. Rakendus on telefoni rakendus ja püstine, nagu plaani skoop ütleb. iOS-i ehitus ei küsi poe jaoks krüpteerimise kohta ja tal on privaatsusmanifest.

**Ikoon.**
- Rakendusel on üks ikoon, veebil kaks: tume „S.“ pere `/app` jaoks (`public/icons/icon-512.png`) ja hele töölaua `/too` jaoks (`desk-512.png`). Rakendus võtab tumeda, sest see on SUKODA põhiikoon ja sama, mis pere telefonis juba on (Otsus 1).
- Android: `flutter_launcher_icons` 0.14 teeb ikoonid failist `mobile/flutter_launcher_icons.yaml`, mis loeb otse veebi faile: `image_path: ../public/icons/icon-512.png`, kohanduv ikoon `adaptive_icon_foreground: ../public/icons/icon-maskable-512.png`, `adaptive_icon_foreground_inset: 0` (vaikimisi 16 teeks „S.“ väiksemaks kui iOS-is), taust `#111111`. Tööriist jookseb globaalselt (`dart pub global run`): arendaja sõltuvusena alandaks see rakenduse `xml`-i ja `vector_graphics_compiler`-i versiooni.
- iOS: üks 1024 px fail ilma alfakanalita, Xcode teeb sellest kõik suurused (`Contents.json` ühe kirjega). Tööriista iOS-i osa kirjutaks `project.pbxproj`-is valesti üle `ASSETCATALOG_COMPILER_GENERATE_SWIFT_ASSET_SYMBOL_EXTENSIONS`-i. Fail on 512 px ikoonist Lanczos-suurendusega (Piirid). Mõlema käsk on seadistusfaili kommentaaris.

**Käivituskuva.**
- Android: `res/values/colors.xml` `paper` = `#FAF8F5` (`C.paper`, `lib/theme.dart`). Mõlemad `launch_background.xml` joonistavad selle värvi ja ka `NormalTheme` taust (klaviatuuri ja tagasituleku ajal Flutteri taga) on paber. `values-v31/styles.xml` (ainult `LaunchTheme`): Android 12+ süsteemse käivituskuva taust on paber ja ikoon läbipaistev (`windowSplashScreenAnimatedIcon`, Otsus 2).
- `values-night/styles.xml` kustub: öörežiim on API tasemest tugevam kvalifikaator ja varjaks `values-v31` teema. Rakendusel on üks hele välimus.
- iOS: `LaunchScreen.storyboard` taust on paber (sRGB 0,980 / 0,973 / 0,961). Läbipaistev 1×1 `LaunchImage` jääb. `Info.plist`-is `UIUserInterfaceStyle` = `Light`, nii et olekuriba, klaviatuur ja jagamisleht jäävad heledaks ka tumedas režiimis.
- Siis joonistab Flutter `Phase.loading` ekraani: SUKODA logo paberil. Laadimisringi ei tule, nagu ka praegu.

**Avariinumber.**
- Kodu rida „Avarii 24h: …“ (`kodu_screen.dart`) on link nagu veebis (`minu.html:2248`): `Semantics(link)`, terve rida vähemalt 48 px kõrge, puudutus avab `tel:` numbriga ilma tühikuteta nagu veebis (`HomeView.emergencyHref`, töölaua `openLink`).
- Number on alla joonitud nagu lause sees olev link (`.p-text-link`, `Txt.link`). Veebis alljoont pole, see on veebi järeltöö („Veebi vead, mis koopiasse jäävad“).
- Veebi teine avariirida on rikke vormis kiireloomulisuse all (`minu.html:2462`). Rakenduse soovivormis rikke liiki pole, nii et teine rida tuleb koos rikke vormiga.
- Uusi tekste pole.

**iOS.**
- `Info.plist`: `ITSAppUsesNonExemptEncryption` = `NO`: rakendus krüpteerib ainult HTTPS-i standardse TLS-iga (Flutteri mootori oma) ja võtmehoidjaga, oma ega mittestandardset krüptot pole.
- `ios/Runner/PrivacyInfo.xcprivacy`: `NSPrivacyTracking` = false, jälgimisdomeene pole, `NSPrivacyAccessedAPITypes` sisaldab `NSPrivacyAccessedAPICategoryUserDefaults` põhjusega `CA92.1` (keel, sisenemise e-post ja paigalduse märk `shared_preferences`-is). Pluginatel ja Flutteril on oma manifestid, see fail katab rakenduse enda kasutuse. `project.pbxproj`-is neli kirjet: `PBXFileReference`, `PBXBuildFile`, Runneri grupp ja Resources-faas.
- Ainult telefon ja püstasend (plaani „Väljaspool skoopi“): `TARGETED_DEVICE_FAMILY = 1` kolmes konfiguratsioonis, `Info.plist`-is ainult `UIInterfaceOrientationPortrait`, `~ipad` loetelu kaob; Androidis `android:screenOrientation="portrait"`. Lõik 9 ei vaja siis iPadi pilte.
- Kogutud andmete tüübid (`NSPrivacyCollectedDataTypes`) tulevad lõigus 9 koos App Store'i privaatsusvastustega, et need oleksid samad.

**Testid.**
- `screens_test`: avariinumbri rida on link, vähemalt 48 px kõrge, puudutus rea alguses („Avarii 24h:“) avab `tel:+37255550101`; numbrita kodus rida pole (olemasolev test).
- Ikoonid, käivituskuva, püstasend ja `Info.plist`: Androidi emulaatoris ja iOS-i simulaatoris, videod ja pildid.

**Failid.** `mobile/flutter_launcher_icons.yaml`, `mobile/android/app/src/main/AndroidManifest.xml`, `mobile/android/app/src/main/res/**` (ikoonid, värvid, käivituskuva, stiilid), `mobile/ios/Runner/{Info.plist,PrivacyInfo.xcprivacy,Assets.xcassets/AppIcon.appiconset/*,Base.lproj/LaunchScreen.storyboard}`, `mobile/ios/Runner.xcodeproj/project.pbxproj` (privaatsusmanifest ja seadmete pere), `mobile/lib/home/{kodu,kodu_screen}.dart`, `mobile/test/screens_test.dart`, see plaan. `pubspec.yaml`, allkirjastamise plokk, `fastlane/` ja `release.yml` ei muutu.

**Kontroll.**
1. Androidi emulaator (API 36), hele ja tume režiim: rakenduste loetelus SUKODA ikoon, külmkäivituse video kaadrid lähevad avaekraanilt otse paberile ilma valge või musta kaadrita. Pööratud ekraanil jääb rakendus püsti.
2. iOS-i simulaator: ikoon avaekraanil, tumeda režiimi külmkäivituse video ilma valge kaadrita. Ehituse `Info.plist`-is on `ITSAppUsesNonExemptEncryption`, `UIUserInterfaceStyle`, `UIDeviceFamily` [1] ja ainult püstasend, `.app` kaustas `PrivacyInfo.xcprivacy`.
3. Pere Kodu avariinumber: puudutus avab helistaja numbriga.

**Piirid.**
- iOS-i 1024 px poeikoon on 512 px failist suurendatud, nii et servad on poe lehel veidi pehmed. `assets/logo/*.svg` on teine joonistus (must, ümarad nurgad), mitte ikooni lähtefail. Terav lähtefail asendab selle ühe käsuga.
- Androidi vanadel käivitajatel, mis kohanduvat ikooni ei toeta, on ikoon ruut.
- Android 7–11 (API 24–30) käivitust pole emulaatoris nähtud. Seal võivad süsteemi ribad käivituse ajal tumedad olla.
- Android 16 ja uuemad eiravad `screenOrientation`-it ekraanidel, mis on vähemalt 600 dp laiad (tahvlid, lahti volditud telefonid), nii et seal pöördub rakendus rõhtsaks. Lõik 9 otsustab, kas tahvlid jäävad Play seadmekataloogist välja.

**Otsused (8a).**
1. Kas rakenduse ikoon on tume „S.“ nagu pere `/app`, mitte hele „S.“ nagu töölaua `/too`? Soovitus: jah, see on SUKODA põhiikoon. Muutmine on üks rida seadistusfailis ja kaks käsku.
2. Kas Android 12+ käivitusel on ainult paber nagu iOS-is, mitte enne SUKODA sõnamärki tume „S.“ ring? Soovitus: ainult paber, sest kaks märki alla sekundi järjest on hüpe. Ringi toob tagasi ühe rea kustutamine.

### Osad 8b ja 8c: enne ehitamist

8a on valmis. 8b ja 8c ei saa ilma Marko kontode ja otsusteta tööle hakata, nii et neid pole ehitatud. Siin on kirjas, mida kumbki vajab, mida rakendus teeb nagu veeb ja mida Marko otsustab.

**8b vajab.**
- Universaalne link avab rakenduse alles siis, kui aadressil `sukoda.ee/.well-known/` on kaks faili. `assetlinks.json` vajab Play rakenduse allkirja SHA-256 (Play Console → App integrity) ja `apple-app-site-association` Apple'i Team ID-d. Mõlemad jõuavad üles hostingu deploy'ga.
- `mobile/ios/Runner/Runner.entitlements` (seda veel pole) võtmega `applinks:sukoda.ee` ja iOS-i App ID võimekus „Associated Domains“. Ilma võimekuseta seadme ehitus ei allkirjastu.
- Androidi lingifilter oskab päringu järgi välja jätta alles Android 15-st (API 35). Vanemas Androidis avaksid `/haldus?…billing=` ja `…pakett=1` rakenduse, kus paketti osta ei saa, ja rakendus peaks need ise brauseris avama.
- iOS-is saab linke kontrollida alles pärast failide deploy'd.

**8c vajab.**
- `firebase_messaging` vajab projektis `sukoda-77b52` Androidi ja iOS-i rakenduse registreerimist. Androidi ehitus ei käi ilma `google-services.json`-ita. Seadistusfailid on `.gitignore`-s (`mobile/.gitignore:57–58`), nii et neid vajavad saladusena nii `mobile.yml` (iga PR-i `flutter build apk --debug`) kui ka `release.yml`.
- iOS-i teated vajavad Apple'i APNs-võtit (`.p8`), mis laaditakse Firebase'i konsooli (Project settings → Cloud Messaging), App ID võimekust „Push Notifications“ ja `Runner.entitlements`-is `aps-environment`-i.
- Serveri muudatused (Otsused 4 ja 5) jõuavad tööle funktsioonide deploy'ga: `haldusApi` ja teised `haldus.js`-ist tehtud funktsioonid (sh hommikuteate cron) ning `logoutAllDevices`.

**Rakendus teeb nagu veeb.** Siin otsust vaja pole.
- Teadete pakkumine: töölaud pakub teateid kohe Tööde, Soovide ja Kodude vaates (`haldus.html:187`, `2045`), kodu siis, kui tal on tulev visiit (`minu.html:400`). Kaardil on „Luba teavitused“ ja „Hiljem“ nagu `public/push.js`-is. „Luba teavitused“ küsib telefoni luba (Android 13+ `POST_NOTIFICATIONS`, iOS).
- Teate puudutus avab vaate teate `data.url` järgi (server saadab täis aadressi `${SITE}/…`): `/haldus?tab=today|requests|customers` avab Tööd, Soovid või Kodud, `/minu?request=<id>` avab selle soovi vestluse ja kui soovi pole, siis Telli nagu veeb (`minu.html:318–321`). Muu link avab avalehe.
- Rakendus registreerib tokeni `POST /api/haldus/push` kaudu igal käivitusel, kui luba on, ja kui Firebase tokeni vahetab (`onTokenRefresh`), sest veeb registreerib igas brauseri sessioonis uuesti (`push.js:89`, `139–142`).

**Rakendus teeb teisiti kui veeb.**
- „Logi välja“ eemaldab selle telefoni tokeni (`POST /api/haldus/push/remove`) ja kustutab selle (`deleteToken()`). Veebi „Logi välja“ ei eemalda midagi (`minu.html:1668–1674`, `haldus.html:2193–2197`) ja eemaldamise teed ei kutsu täna keegi. Rakenduses saaks muidu välja logitud telefon edasi kodu teateid.

**Otsused (8b ja 8c).**
1. Kas kirjas olev link avab esimeses poeversioonis rakenduse? Soovitus: ei. Kirja lingid avanevad veebis nagu praegu ja rakendus avaneb teate puudutusega õiges vaates. Siis pole vaja Team ID-d, SHA-256-t, hostingu faile ega nende deploy'd, „Associated Domains“ võimekust ega sisselogimise ja ostu linkide erijuhte. 8b kaob ja teate puudutuse ruuter tuleb 8c-sse. Hind: 7g piir jääb ja pärast makset näeb pere brauseris veebi sisselogimist, mitte rida rakenduses (osa 7g „Piirid“). Plaani read „Universaalsed lingid tulevad lõigus 8“ muutuvad, kui vastus on ei. Universaalsed lingid saab hiljem lisada eraldi osana. Kui vastus on jah, teeb sisselogimise link rakenduses sama mis veebis: link on sisselogimise katse ja selle telefoni eelmine sessioon lõpeb (`minu.html:289–293`). Ostu lingid jäävad välja ning vaja on Team ID-d, SHA-256-t ja hostingu deploy'd.
2. Kas registreerin Firebase'i CLI-ga projekti `sukoda-77b52` Androidi (`ee.sukoda.app`) ja iOS-i rakenduse? Soovitus: jah. Seadistusfailid jäävad repost välja ja lähevad GitHubi saladusse.
3. APNs-võtme ja App ID „Push Notifications“ võimekuse teeb Marko Apple Developeris ja võti läheb Firebase'i. Kas see on tehtud enne 8c-d? Soovitus: jah, muidu on teated esimeses versioonis ainult Androidis.
4. Kas telefon lõpetab teadete saamise, kui tema sessioon serveris lõpeb? Täna kuulub token kodule või koduhoidjale, mitte sessioonile. Seega jääb see alles, kui kodu antakse üle (`haldus.js:6368–6420`), kodu või töölaud logib välja kõikjalt (`index.js:1579–1609`, `haldus.js:4589–4595`), töölaud peatatakse (`haldus.js:6955–6960`) või pereliige eemaldatakse või kustutab konto (`withoutMember`, `haldus-core.js:2536–2541`). Kustutamine eemaldab tokenid ainult arendaja kodu alles jäävalt kirjelt (`residentRecordPatch`). Pärast 401 ei saa rakendus eemaldamist kutsuda, sest see vajab sessiooni. Soovitus: jah. Kui kõik seadmed logitakse välja, kaovad kõik tokenid. Token salvestatakse koos sessiooni e-postiga, et pereliikme tokenid kaoksid tema e-posti järgi, ja rakendus kutsub iga väljalogimise järel, ka 401 järel, `deleteToken()`-i.
5. Server ei eemalda täna tokeneid, mille kohta Firebase ütleb „registreerimata“, ega veebi tellimusi, mis vastavad 404 või 410. `push.deliver()` tagastab need, aga keegi ei kasuta neid. Soovitus: eemaldada need pärast saatmist kirje enda kogust (`orders` või `providers`; `deliverMailPush` saab mõlemat). Viga `messaging/invalid-argument` võetakse `DEAD_TOKEN`-ist (`push.js:461`) välja, sest see võib tähendada ka vigast teadet ja kustutaks siis kõik tokenid.
6. Kas telefon saab teateid ainult avatud kodu kohta? Veebis jääb kodu vahetamisel (`location.reload()`, `minu.html:439`) brauser vana kodu juurde, sest `sukoda_push_synced_home` jätab uue registreerimise vahele (`push.js:89`). Soovitus: jah. Rakendus eemaldab tokeni vana kodu juurest ja registreerib selle uue kodu juurde, nii et mitme kodu inimene saab teateid kodu kohta, mis on rakenduses lahti.
7. Kas Android 12 ja vanemas näidatakse kaarti „Luba teavitused“ enne registreerimist? Seal pole teadete luba vaja ja veebi loogika (`push.js:139–142`) registreeriks koduhoidja telefoni kohe pärast sisselogimist ilma kaardita. Soovitus: jah, nii et kõigis telefonides on sama samm ja „Hiljem“ jätab teated välja.

**Vastused (Marko 15.12.2026).** Kõik seitse soovitust on vastu võetud. 8b jääb esimesest poeversioonist välja ja teate puudutuse ruuter tuleb 8c-sse. 8c ehitamine algab pärast 18.12.2026.
- Esimene osa on server (Otsused 4 ja 5). Token salvestatakse koos sessiooni e-postiga ja saatmine jätab vahele tokenid, mille e-post ei ole enam kodu omanik ega pereliige. See katab pereliikme eemaldamise, kustutamise, omaniku e-posti muutuse ja üleandmise. „Logi välja kõikjalt“ (kodu ja töölaud), töölaua peatamine ja üleandmine tühjendavad tokenid ja veebi tellimused (`endProviderSessions`, `index.js:1579`, `haldus.js:6397`).
- Teine osa on rakendus. Firebase'i seadistus tuleb `--dart-define`-ga (`firebase_core` Darti algväärtustus), nii et repos pole seadistusfaili ja `mobile.yml` PR-ehitus ei muutu. Väärtused lisab ainult `release.yml`.

### Osa 8c: teated

**Standard (8c).** Koduhoidja ja pere saavad teate telefoni samal hetkel kui veebi teate, ja puudutus avab õige vaate. Telefon, mille sessioon lõpeb, teateid enam ei saa. Selle pärast ei pea koduhoidja rakendust uute soovide pärast lahti hoidma ja pere ei pea kirjast vaatama, kas aeg on kinnitatud.

Kaks commitit: kõigepealt 8c1 (server), siis 8c2 (rakendus). Nii on igal tokenil, mille rakendus registreerib, e-post algusest peale.

**8c1: server (Otsused 4 ja 5).** ✅ 17.12.2026
- `POST /api/haldus/push` kirjutab kodu tokeni ja veebi tellimuse ritta sessiooni e-posti, omanikul `core.ownerEmail(order)`. Kingitud kodu omanik on saaja, ja ostja e-postiga jääks saaja telefon vait, kui ostja oma konto kustutab. Töölaua real e-posti pole.
- `changeDevices` teeb registreerimise ja eemaldamise tehingus, mis loeb sessiooni uuesti: „Logi välja kõikjalt“ ajal registreeruv telefon ei tule tühjendatud nimekirja tagasi.
- `push.devicesOf(record, people)` jätab saatmisel vahele rea, mille e-post ei ole enam kodu inimeste (`core.homePeople`) hulgas. Rida ilma e-postita saab teate edasi.
- `POST /api/haldus/logout` võtab vastu `pushToken`-i: üks päring lõpetab sessiooni ja eemaldab telefoni.
- „Logi välja kõikjalt“ (kodu ja töölaud), töölaua peatamine ja üleandmine tühjendavad nimekirjad pärast sessioonide lõpetamist. Konto kustutamine eemaldab pereliikme ja kingituse ostja seadmed (`core.devicesWithout`).
- Surnud tokenid ja tellimused eemaldab `pruneDevices` pärast saatmist. `messaging/invalid-argument` ei ole surnud token.
- Veeb: `public/push.js` peab registreerimist meeles sessiooni, mitte vahekaardi kaupa. Muidu jääks samas vahekaardis uuesti sisse loginud inimene teadeteta, sest server on nimekirja tühjendanud. Vahemälu nimi on `sukoda-shell-v20`.
- Deploy (Marko käsul): `npm run deploy:functions` ja hosting (`push.js`, `sw.js`, `privaatsus.html`). Üksikult: `haldusApi`, `portalExtrasApi`, `adminProvidersApi`, `lunastaApi`, `generateScheduledVisits`, `sendFlowerOrders`, `sendMaintenanceReminders`, `sendVisitReminders`, `clientReschedule`, `stripeWebhook`, `processStripeWebhookEvent`, `logoutAllDevices`, `validatePortalToken`. Server läheb üles enne rakendust.

**8c2: rakendus.** ✅ 17.12.2026
- `firebase_core` ja `firebase_messaging`. Väärtused tulevad ehitusel ühest JSON-ist (`--dart-define-from-file`), GitHubis saladus `FCM_CONFIG`. Androidil ja iOS-il on eri API-võti. Ilma väärtusteta pole teateid ega kaarti (testid, PR-ehitus).
- Firebase avaneb pärast esimest joonistatud ekraani (`main.dart`). Enne seda avades tuhmus iPhone'i käivituspilt kolmel korral kaheksast mustaks, pärast muudatust ühelgi neljateistkümnest.
- Enne inimese luba ei küsi telefon Firebase'ilt midagi (`auto_init` on mõlemal platvormil väljas).
- iOS: `Runner.entitlements` (`aps-environment`), `AppDelegate` paneb teadete vastuvõtja paika enne käivituse lõppu. `UIBackgroundModes`-i pole (paigalduse märk).
- Android: teate ikoon `ic_stat_sukoda`, sama joonis teemaikooniks. Kanali nimi telefoni keeles: „Teavitused“, "Notifications", «Уведомления», «Avisos», sama sõna mis kaardil.
- Kaart „Luba teavitused“ ja „Hiljem“ samade tekstidega mis `public/push.js`. Vastus jääb meelde rolli kaupa: `on`, `no` või `later`. Nupud lähevad üksteise alla, kui sõna muidu poolituks. Varukoopiast uude telefoni tulnud „jah“ ei loe, kui selle telefoni süsteem pole veel küsinud, ja kaart tuleb uuesti.
- `lib/push.dart`: tokeni töö käib ükshaaval. Väljalogimine kustutab tokeni, ja ilma ühenduseta proovib telefon uuesti järgmisel avamisel või tagasitulekul. „Ava see kodu“ võtab telefoni vana kodu nimekirjast. Kui server seda ei kuulnud või registreerimine oli alles teel, saab telefon uue tokeni.
- Puudutus: `linkTarget(url)` avab töölaua vahekaardi või pere vestluse. Soov, mida telefon pole veel laadinud, otsitakse üles, kadunud soov jätab inimese Tellisse. Sama soovi lahti olev vestlus jääb lahti koos pooleli vastusega. Salvestava ekraani peale midagi ei avane.
- `build.gradle.kts`: väljalaske ehituse enda lint on välja lülitatud. See jookseb `firebase_core`-i peal Java 17-ga kokku ja poe ehitus kukuks, ka GitHubis.
- Privaatsus: `privaatsus.html` nimetab teavituste edastajaid, `PrivacyInfo.xcprivacy` loetleb kogutavad andmed. Samad vastused lähevad lõigus 9 poodide vormidesse.

**Kontroll (8c).** /review: server 5 leidu, rakendus 9, kõik parandatud, peale brauseri väljalogimise (Piirid). Mutatsioonid: 8 rakenduse parandust, iga tagasivõtt kukutab testi. /verify Androidi emulaatoris: kaart, luba, token oma e-postiga, üks päris teade Firebase'i kaudu suletud rakendusele, puudutus suletud ja avatud rakendusest, pooleli vastus jääb, väljalogimine võrguga ja võrguta. iOS-i simulaatoris: kaart, luba, token, teade suletud rakendusele, puudutus avab vestluse, avatud rakenduses bännerit pole ja andmed laaditakse uuesti. Kodu „Logi välja kõikjalt“ tühjendas mõlemad telefonid ja järgmine registreerimine sai 401.

**Piirid (8c).**
- Päris teade iPhone'i vajab APNs-võtit (Otsus 3) ja on proovimata.
- Teate tekst on serveri oma (`push.js`) ja rakendus seda ei muuda.
- Veebi „Logi välja“ ei eemalda brauseri tellimust ka edaspidi. Sessiooni lõpp eemaldab selle ainult e-posti või tühjendamise kaudu.
- Kui sessioon aegub 90 päevaga iseenesest ja rakendust pole avatud, tulevad teated edasi seni, kuni inimene rakenduse avab.
- „Hiljem“ jätab kaardi lõplikult ära nagu veebis. Teated saab hiljem sisse lülitada ainult pärast uut paigaldust.
- Teate puudutus sulgeb muud lahti olevad ekraanid ja seal salvestamata tekst kaob nagu veebis.
- Pere tavaline sõnum koduhoidjale saadab kirja, aga mitte teadet, nagu ka enne.

**Otsused (8c).** Marko 15.12.2026: mõlemad soovitused on vastu võetud.
8. Kas avatud rakenduses tuleb teade ka bännerina? Soovitus: ei, ekraan laadib andmed uuesti. Androidis näitaks bännerit ainult eraldi pakett, iOS-is saaks seda sisse lülitada.
9. Kas tohin kontrolli ajal saata tootmise projekti kaudu (Firebase'i konsool või `messaging_send_message`) ühe proovi teate emulaatori ja simulaatori tokenile? Soovitus: jah. See on ainus viis näha päris teadet, ja see läheb ainult meie testseadmele.

**Pärast 8c (Marko 11.12.2026).** Koduhoidja märgib rakenduses kodu tehtuks, pere saab teate ja teab, millal koju minna, ning jätab tagasiside: kõik oli hästi või mida järgmine kord teisiti teha, et koduhoidja teaks järgmisel korral arvestada. Tagasiside on pere rakenduses juba olemas (6d). Uus on teade pere telefoni, kui visiit on tehtud. Lõik algab `/brainstorm`-iga koos Markoga, sest see otsustab, kes saab teate ja millal.

### Lõik 9: poodi

Seis 17.12.2026: ehitatud kõik, mis ei vaja Marko kontosid. Seis 23.12.2026: poodide kontod on olemas ja versioon 1.1.0 on Play sisemisel testrajal. Järjekord ja Marko sammud on failis `docs/POOD.md`.

Eesmärk: kui Marko on poodide kontod ja võtmed andnud, jääb avaldamiseks ainult üleslaadimine, vormide täitmine ja „Esita ülevaatuseks“. Kõik, mis ei vaja Marko kontot, ehitatakse nüüd. Server ei muutu. Rakenduses on üks parandus: iga vaade avaneb algusest, nagu veebis. Enne avanes Soovid allakeritult, kui Tööd oli alla keritud.

**1. Ülevaatuskonto: `scripts/seed-review.js`.** Koduhoidja töölaud nelja koduga, visiidid kuus nädalat mõlemale poole ja kaks avatud soovi, samade väljadega, mida kirjutab server. Ühe kodu juures on pereliige, kelle aadressiga näeb ülevaataja pere vaadet. Pereliige ei saa kodu üle anda (7h1 küsimus 8). Koduhoidja vaates saab ülevaataja lisada ühe kliendi ja see saadab päris kutse, nii et märkustes palume kasutada oma aadressi. Peamised reeglid:
- aadressid antakse käsureal, failis neid ei ole, sest repo on avalik;
- kustutab ainult enda tehtud kodud ja need, mille ülevaataja sellel töölaual lisas. Kui töölaual on mõni muu kodu või aadress kuulub päris kontole, skript peatub;
- telefoninumbri annab Marko käsureal. Ilma selleta kodudel numbrit ei ole, sest välja mõeldud number võib kuuluda kellelegi;
- toodangusse kirjutab ainult lipuga `--production`. Selle käivitab Marko või mina tema jah-sõnaga;
- igal poel on oma konto, ja skript jookseb enne iga esitamist uuesti.

**2. Poe tekstid: `mobile/fastlane/metadata`.** Google Play: `et`, `en-GB`, `ru-RU`. App Store eesti keelt ei toeta ja Eesti pood näitab Inglise ingliskeelset lehte, nii et seal on `en-GB` ja `ru`. Hispaania keel tuleb siis, kui Hispaania turg avatakse. Tekst on jaatav ja räägib koduhoidjale. Pro paketti, hindu ega veebis ostmist tekst ei nimeta (Apple'i reegel 3.1.3(f)). Väravaks on `/keelekontroll`.

**3. Pildid.** Päris rakendus, näidistöölaud ja igas keeles neli pilti: Tööd, Soovid, Kalender, Kodud. App Store: iPhone 17, 1206×2622. Play: Androidi emulaator, 1080×2400. Play vajab lisaks ikooni 512×512 ja päisepilti 1024×500, mõlemad tehakse olemasolevast ikoonist ja logost. Kujundatud raame ega loosungeid piltidel ei ole.

**4. Väljalase: `Fastfile` ja `release.yml`.**
- `ios testflight_build`: ehitab, allkirjastab App Store Connecti võtmega (Xcode'i automaatne allkiri) ja saadab TestFlighti. Käib Marko Macist. GitHubi töövoogu lisame selle siis, kui esimene üleslaadimine on õnnestunud, sest enne ei saa allkirjastamist proovida.
- `ios texts`: poe tekstid, pildid ja märkused App Store Connecti. Ülevaatusse ei esita.
- `android texts`: sama Playsse, GitHubis Actions → Release → „texts“. Avaliku rakenduse muudetud teksti vaatab Google üle ja avaldab ise. Teenusekonto vajab lisaõigust „Manage store presence“.
- Silt `app-vX.Y.Z` teeb Androidi nagu seni.

**5. Konto kustutamise veebilink.** `privaatsus.html` saab lõigu aadressiga `sukoda.ee/privaatsus#konto-kustutamine`: kuidas konto veebis kustutada, mis kustub, mis jääb alles ja kui kauaks, ning aadress tere@sukoda.ee neile, kes sisse ei saa. Samal lehel parandame sisenemise kestuse: server hoiab seda 90 päeva, lehel oli 30.

**6. Poe vormid: `docs/POOD.md`.** Vastused Apple'i privaatsusküsimustele ja Play andmeohutuse vormile (samad andmed mis `PrivacyInfo.xcprivacy`), vanusepiir, ülevaatuse märkused, avaldamise järjekord ja ülekande sammud.

**Kontroll.** Seeme kaks korda emulaatoris, keeldumine võõra aadressi ja puuduva lipu korral, sisenemine koduhoidja ja pereliikmena. Tekstide pikkused ja piltide mõõdud kontrollib test. iOS-i väljalaske kuju ehitatakse ilma allkirjata. `npm run check`, `flutter analyze`.

**Jääb proovimata kuni Marko võtmeteni:** allkirjastamine, TestFlighti üleslaadimine, päris APNs-teade ja poe tekstide saatmine.

**Otsus (Marko 17.12.2026, 5e küsimus 7):** ka liitumise vorm jätab ülevaatuse aadressi koodi kehtima. Kui kehtivat koodi pole, kirjutab server sama koodi uuesti. Kirja ja uut töölauda ei tule. Kui aadressil pole töölauda ega kodu (näiteks pärast konto kustutamist), ei teki midagi ja näidiskood hakkab tööle alles pärast uut seemet.

### Lõigud 5–9

Iga lõigu tehniline plaan kirjutatakse selle lõigu alguses siia, veebi kaartide järgi:
- töölaud: `haldus.html` vaated ja API kutsed (umbes 470 tekstivõtit, `assets/js/haldus-ru.js`);
- pere: `minu.html`, `assets/js/minu/{kodu,telli,minu,dict}.js`. Lõik 6 kannab `pickNextThing` ja `kuupaev.mjs` Darti. Juhtumid on failis `functions/test/fixtures/kodu-next.json`: `want` kirjutab veebi enda leht (`functions/test/kodu-kopia.test.js`) ja Darti test loeb sama faili (osa 6a);
- teated: `data.type` ja `data.url` (`functions/push.js:444`). Rakendus loeb URL-ist vaate (`/haldus?tab=requests` → Soovid, `/minu?request=<id>` → vestlus).

Juba teada:
- **Universaalsed lingid tulevad pärast esimest poeversiooni** (lõik 8, otsus 1), kui rakendus oskab `/minu?token=` ja `/haldus?token=` linke avada. Lõigus 2 avaksid testijate kirjalingid rakenduse, mis neid veel ei mõista. Failid on `public/well-known/apple-app-site-association.json` ja `assetlinks.json`, Hosting suunab neile aadressilt `/.well-known/…`. Laiend `.json` annab õige `Content-Type`'i ja reegel `ignore: ["**/.*"]` ei muutu. Välja jäävad `/haldus?billing=*` ja paketi piiri kirja link, et veebis ostmise link ei avaks rakendust. Kontroll eelvaate kanalil `curl -I`-ga. Android allkirjastatakse Play App Signinguga (kasvu vundament, lõik 3): `assetlinks.json`-i SHA-256 tuleb Play Console'i lehelt „App integrity“ (rakenduse allkirjavõtme sertifikaat), mitte AAB-ist. Kui ka kohapeal ehitatud release peab linke avama, lisatakse kõrvale üleslaadimisvõtme sõrmejälg. iOS-i rada ja poe tekstid tulevad lõigus 9 samasse faili `mobile/fastlane/Fastfile`.
- **Apple'i ostureeglid:** paketi ostu rakenduses pole (päis `X-Sukoda-App`). Töölaud ilma ostuta toetub reeglile 3.1.3(f): tasuta rakendus kui tasulise veebitööriista kaaslane, kui rakenduses pole ostu ega ostule kutsumist. Pere tellimuse makse on väljaspool rakendust tarbitav teenus (3.1.3(e)), see avaneb brauseris ja tuleb tagasi lingiga `/minu?makstud=1|0`. Risk: ülevaataja võib viidata reeglile 3.1.3(b), sest veebis ostetud Pro avab rakenduses piiramatult kodusid. Kaitse on tasuta pakett (5 kodu), mis töötab rakenduses täielikult. Kui Apple siiski keeldub, tuleb otsus, kas pakkuda Pro'd rakendusesisese ostuna.
- **Poe nõuded:** Google Play nõuab veebilinki konto kustutamiseks (töölaud ja pere Konto veebis), uusimat sihttaseme API-t ja Android 13 teavituste luba (`POST_NOTIFICATIONS`). iOS vajab `PrivacyInfo.xcprivacy` ja `ITSAppUsesNonExemptEncryption = NO`.
- **Standard:** `push → Tehtud` on lõigus 8 kõige rohkem 4 puudet, töölaua vaadetes üks must nupp.
- **Veebi vead, mida rakendus kaasa ei võta**, vaid näitab neid sulle: pere „Muuda aega“ vestluses ei ilmu kunagi (`/api/me` broneeringutel pole `requestId`), venekeelne pere võib näha teenuse nime inglise keeles (`kodu.js:131`).
- CSV-kokkuvõte läheb telefoni jagamislehele, mitte allalaadimisse.
- **Lõik 8:** kui rakendus saab teate peale taustal käivituda, võib iOS anda enne esimest avamist tühjad eelistused. Paigalduse märgi kontroll kustutaks siis võtmehoidja ja logiks inimese välja. Märk tuleb enne seda viia võtmehoidjasse või kontroll muuta. Käivituskuva katab ka laadimise. Veebis on selle koha peal keerlev ring, rakenduses praegu staatiline logo.

### Viimane ülevaatus enne poode (23.12.2026)

Marko palve: rakendus on lihtne, ühtlane ja arusaadav, ka poes, ja enne esitamist on see üle vaadatud mõlemas telefonis ja neljas keeles.

- **Üks kiri kõikjal.** Nimed, ridade pealkirjad, summad ja koodid on tavalise paksusega (400). Poolpaks (500) on nuppudel ja oleku siltidel. Pere järgmise visiidi kellaaeg on sama suur kui teised pealkirjad (`Txt`, `mobile/lib/theme.dart`). Siin erineb rakendus veebist: veebi pere lehel on kellaaeg endiselt suur ja nimed poolpaksud.
- **Tekst jääb terveks.** Pikk näidistekst väljal murdub, hind ja minutid jäävad arvuga samale reale ja rida ei alga punktiga (`factsLine`). Kolme punktiga lühenevad ainult pikad nimed, aadressid, lingid ja sõnumi eelvaade.
- **Serveri read vestluses on lugeja keeles.** Pere näeb neid kodu keeles, koduhoidja töölaua keeles (`text` ja `deskText`). Enne selle muudatuse väljapanekut saadetud read jäävad ühte keelde.
- **Sõnumita soovi kaardil ei ole tühja rida** ja alamvaated kerivad telefoni alumise riba alt läbi.
- **Sõnad.** „Kodu rütm“ on ekraanidel ja kirjades „Kodu hooldus“.
- **Poe pildid** on App Store'is 1320×2868 (6,9 tolli) ja Google Plays 1080×1920, sest Play ei võta pilti, mille üks külg on teisest üle kahe korra pikem. Igas keeles on kuus pilti: neli koduhoidja vaadet ja kaks pere vaadet.
- **Proovitud:** kogu tee pere soovist koduhoidja kinnituseni iPhone'i ja Androidi vahel kahes keeles, sisenemine, vestlus, aja muutmine, „Ei saanud sisse“ ja uue ehituse paigaldamine vana peale (sessioon jäi alles).
- **Kuupäeva valitakse ainult kalendrist.** Varem sai seda ka trükkida ja inglise keeles luges telefon 5. veebruari 2. maiks.
- **Kellaaja nimekirjas on alati visiidi enda aeg**, ka 10:15, ja „Saada“ avaneb siis, kui päev või kell on muudetud.
- **Teavitused vanemas Androidis (kuni 12).** Seal telefon luba ei küsi, nii et esimene vajutus viib kohe telefoni seadetesse.
- **Ühenduseta värskendamine** ütleb, et ühendust ei ole, ja jätab senised andmed ekraanile.
- **Lisatööd liiguvad koos koristusega** (server): kui koristus läheb teisele päevale või koduhoidja on ära, lähevad samal ajal olevad lilled ja lisatööd kaasa. Soovi aeg muutub koos visiidiga ja meeldetuletus läheb uue aja järgi.
- **Kiri, mida postiteenus vastu ei võtnud** (server): sisenemisel, liitumisel ja konto kustutamisel ütleb rakendus kohe, et koodi ei saadetud, ja uue koodi saab küsida ootamata.
- **Makstud ja tagasi lükatud soovi** ei saa pere peita, sest selle raha on veel tagastamata.
- **Kontrollitud testidega:** kirja paksust valvab test („a name, a sum and a code are regular“), iga ekraani kõrgust ja laiust neljas keeles tavalise ja suure kirjaga teised.
- **Proovimata:** päris teavitus iPhone'is. Selleks peab APNs-võti olema Firebase'is.

## Otsused

Marko 10.12.2026:
1. **Pere omaniku sessioon seadme kohta: jah, nagu töölaual.** Rakendus ja veeb jäävad korraga sisse, omaniku õigused jäävad samaks ja „Logi välja“ lõpetab ainult selle seadme sessiooni. Ehitatakse lõigus 2 ja see on lõigu 6 eeldus.
2. **Apple'i ja Google'iga sisselogimine: alles pärast ülekannet.** Esimeses poeversioonis sisenetakse e-posti koodiga. Apple'iga sisselogimine oleks seotud sõbra kontoga ja teeks ülekande keerulisemaks.
3. **Võrguta: „Võrku pole“ ja „Proovi uuesti“.** Andmed on ainult mälus ning uksekoodid ja aadressid ei jää telefoni kettale.
4. **Android SDK ja emulaator:** paigaldatakse Homebrew'ga ja Marko nõustus Google'i SDK litsentsidega. Xcode'i paigaldab Marko App Store'ist.
5. **Tervituslink töötab igas seadmes** (lõik 2). Pere saab sama kirja uuesti klõpsata. Koduhoidja koopia kehtib, kuni pere logib kõigist seadmetest välja, kodu e-post muutub või linki pole 90 päeva kasutatud.
6. **Kodu e-posti muutus logib omaniku seadmed välja** (lõik 2). Valele aadressile läinud link lakkab kohe töötamast ja uue aadressiga sisenetakse koodiga.
7. **Link avab ainult oma kodu** (lõik 2). Koduhoidja võis tervituslingi jaoks sisestada ükskõik millise aadressi. Seetõttu näeb ja avab sama aadressi teisi kodusid ainult sessioon, mis tõestas postkasti: e-posti kood või kirjas saadetud sisenemislink. Tervituslink, lunasta, admini link, üleandmise link ja vana pesa avavad ainult oma kodu. Auk oli olemas ka varem.
8. **Kirjasuurus nagu veebis** (lõik 3). Veebiportaalide alus on 17 px, mitte 16, nii et nende klassid on umbes 6 % suuremad kui `portal-html.mdc` tabelis. Rakendus kasutab sama alust, et näha välja täpselt nagu veebitöölaud: töölaua ja kodu tekst on 17/16 tabeli numbritest (`PortalScale`, inimese enda kirjasuurus kehtib edasi). Vahed jäävad 16 px aluse peale, vahe on 1–2 px. Sisenemise kest jääb 16 px peale, sest `app.js` on 16 px.
9. **Ukse kood on esimesel kaardil** (lõik 3), nagu ütleb `PLATVORMIPLAAN_2026.md` §2.2: kaks tundi enne algust kuni kaks tundi pärast lõppu on kood Tööd-vaate esimesel kaardil ja koduhoidja ei pea ukse ees midagi avama. Veebis on kood ainult visiidikaardil, nii et siin erineb rakendus veebist.
10. **Kirjasuurused ekraanil nagu veebis** (lõik 3). Veebi Tööd-vaates on 8 suurust, reegel lubab 3. Rakendus kopeerib veebi ja disainiülevaatus ühtlustab hiljem mõlemad korraga.

## Väljaspool skoopi

- Paketi ost rakenduses (Apple'i ja Google'i rakendusesisene makse). Pakett ostetakse veebis.
- Tahvelarvuti ja horisontaalvaade: ainult telefon, püstine.
- Veebi muutmine (välja arvatud CSS-i ja Vite'i välistus lõigus 1).

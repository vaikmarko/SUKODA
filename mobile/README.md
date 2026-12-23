# SUKODA rakendus (iOS ja Android)

Üks Flutteri rakendus „SUKODA“ nii koduhoidjale kui ka perele. Kumb vaade avaneb, otsustab sisenemine: server vastab väljaga `desk`. Rakendus kasutab samu API-sid mis veeb (`https://sukoda.ee/api/...`). Leping on kirjas failis `docs/NATIIVNE-RAKENDUS.md`, plaan failis `docs/plaanid/2026-12-10-mobiilirakendus.md`.

## Käivitamine

```bash
cd mobile
flutter pub get
flutter test
flutter run
```

Ilma lisata räägib rakendus tootmisega (`https://sukoda.ee`). Kohaliku Firebase'i emulaatoriga proovimiseks anna aadress ette: `flutter run --dart-define=SUKODA_API=http://10.0.2.2:5055`. Androidi emulaatoris on `10.0.2.2` sinu arvuti. Lihtsat `http`-aadressi kasutab ainult silumisversioon. Poeversioon räägib alati `https` kaudu ja muu aadressi korral tootmisega: Flutter ei arvesta Androidi ega iOS-i võrgureegleid, nii et kontroll on `lib/api.dart` failis.

## Mis kus on

- `lib/api.dart`: päringud, päis `X-Sukoda-App` ja 45-sekundiline ajapiir.
- `lib/app_state.dart`: sisenemine, sessioon, keel ja veatekstid samade reeglitega nagu `public/app.js`.
- `lib/identity.dart`: „Jätka Apple'iga“ ja „Jätka Google'iga“, telefoni kinnituse küsimine. Kes inimene on, otsustab server.
- `lib/session.dart`: token on iOS-i võtmehoidjas ja Androidi Keystore'is, ainult selles seadmes ja ilma varukoopiata. Telefoni eelistustes on veel valitud keel, koodi ootav e-post ja paigalduse märk. Kodude ja visiitide andmed on ainult mälus.
- `lib/sign_in.dart`, `lib/shells.dart`: ekraanid. `lib/theme.dart` ja `lib/widgets.dart` on veebi `main.css` klassid Flutteris.
- `assets/texts.json`: kõik tekstid kolmes keeles. Võti `shell.*`, `desk.*` või `home.*` kannab veebi teksti sõna-sõnalt ja `functions/test/keeled.test.js` hoiab need samana. Võti `app.*` on ainult rakenduse oma.
- `lib/languages.dart`: koopia failist `functions/lib/keeled.js`. Uus keel lisatakse mõlemasse.
- `assets/fonts/`: veebi fontide staatilised failid ja nende litsents (`OFL.txt`).

Allkirjastamise võtmed ja Firebase'i seadistusfailid ei lähe reposse (`.gitignore`).

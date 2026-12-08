# Haldus: töölauast tugilauaks

**Seis:** suund on valitud (Marko, 8.12.2026). Midagi ei ole veel ehitatud.

## Miks

`admin.html` ehitati ajal, mil SUKODA ise broneeris, müüs ja käis kodudes. Nüüd ajab koduhoidja oma kodusid oma töölaual ja elanik kasutab „Minu kodu“ lehte. Plaani §10 suund on, et operaator ei tee midagi käsitsi: SUKODA ei otsi tegijaid, ei vahenda ega sekku arveldusse. Halduse lehel on aga seitse vahekaarti ja üle 2000 rea. Enamik neist teenib vana mudelit: tänased ja nädala külastused, külastuse lõpetamine, tühistamine ja ümberbroneerimine Cal.com kaudu, follow-up'id, kinkekaardid ja kingituse olek.

**Selle pärast ei pea Marko enam** kümnes riigis vanu nuppe vältima ega 500 viimase tellimuse seast kodu otsima: ta leiab kodu või tegija otsinguga ja teeb seal ainult tugiteenuse sammu.

## Suund

Haldus on tugilaud, mitte operatsioonikeskus. Sinna jääb kolm asja:

1. **Otsing.** Üks väli: aadress, nimi, e-post või kood. Tulemuseks on kodud ja tegijad.
2. **Kodu kaart, peamiselt lugemiseks.** Seal on näha, kes kodus elab, kes on koduhoidja, millised teised tegijad on seotud ja millised külastused on tulemas. Kaardil on ainult kaks tegevust: **koduhoidja vahetus** ja **„Tühista tellimus“** (Marko otsus 30.11 jääb kehtima).
3. **Tegijad.** Igal tegijal on näha nimi, kodude arv ja pakett: tasuta, 19 € või 39 € ning kas ta maksab. Tegevusteks jäävad tegija lisamine ja kutsumine ning konto peatamine või taastamine.

Kaovad:

- vahekaardid „Tänased“ ja „See nädal“ ning külastuse aken (lõpeta, tühista, tõsta ümber);
- „Aktiivsed“ ja „Kõik tellimused“ eraldi vahekaartidena, sest otsing ja üks kodude loend asendavad neid;
- „Follow-ups“, kuna seda tööd enam ei tehta;
- „Kinkekaardid“ ning kodu kaardil kingituse olek, külastuste arv ja müügikaardi lüliti, sest kingitud kodusid ei ole (Marko, 8.12);
- kodu kaardil külastuse kirjapanek, broneerimine ja tühistamine, sest külastusi teeb koduhoidja oma töölaual;
- ülemine numbririda ning selle asemel üks rida: tegijaid · maksvaid · kodusid.

## Lõigud

1. **Leht.** `admin.html` saab uue kuju: otsing, kodu kaart ja tegijad. Serverisse tuleb ainult see, mida otsing ja tegija pakett vajavad. Läheb üles hostingu ja `adminProvidersApi` uuendusena.
2. **Server.** Kustutatakse funktsioonid, mida pärast 1. lõiku keegi ei kutsu: `getAdminFollowups`, `markVisitComplete`, `cancelVisit`, `getAdminSlots`, `rescheduleVisit`, `adminBookVisit`, `adminLogVisit`, `adminCancelBooking`, `updateOrderFlag` ja olenevalt otsusest ka `generatePhysicalGiftCards`. Koos nendega kustutatakse nende ümbersuunamised failis `firebase.json`. Funktsioonide kustutamine toodangust (`firebase functions:delete`) toimub ainult Marko jah-sõnaga.
3. **Plaan.** Plaani §2.4 tekst asendatakse, vt allpool.

## Otsused

- Koduhoidja vahetus jääb halduse ainsaks määramiseks. Teised tegijad liituvad oma töölaua, kutse või koodiga (Marko, 8.12).
- „Tühista tellimus“ jääb (Marko, 30.11).
- Kingitud kodusid ei ole, nii et nende loogikat ei hoita alles (Marko, 8.12).
- Suund „tugilaud“ on kinnitatud (Marko, 8.12).
- Trükitud kutsekaarte pole kellelegi jagatud, nii et need kaovad (Marko, 8.12). Kaovad kaartide tegemine (`generatePhysicalGiftCards`), sidumine tegija reale (`/api/admin/providers/cards`) ja kaardikoodi lunastamine lehel `/lunasta`. Tegijad kasutavad oma kutsekoodi.

## Ehitajale (Claude'i otsused, 8.12)

- **Otsing** käib uue aadressi `GET /api/admin/search?q=` kaudu, mis on osa `adminProvidersApi`-st:
  - e-posti järgi täpne vaste väljadele `customer.email`, `contactEmails` ja tegija `email`;
  - koodi järgi tellimuse id või tegija `inviteCode`;
  - nime või aadressi järgi üks `.select()` päring aktiivsete kodude ja tegijate üle, sobitamine serveris.

  Uut otsinguvälja tellimusele ei lisata, sest seda peaks kirjutama iga tellimuse kirjutaja.
- **Kodu kaart** saab andmed uuelt aadressilt `GET /api/admin/home?id=`: tellimus, kõigi seotud tegijate nimed ja 10 järgmist külastust. Siis pole `getOrderBookings`'i enam vaja.
- **Loendis ja otsingus** on kodud olekus `paid` ja `cancelling`. Muud kodud tulevad välja ainult täpse tellimuse id järgi.
- **Pakett ja makseseis** tulevad väljadest `plan`, `planStatus` ja `planGrant`. Iga tegija juures on paketi nimi ja üks sõna: maksab, prooviperiood, makse hilineb või tasuta kuni kuupäevani. „Maksvaid“ loeb ainult olekut `active`.
- **Kodude arv tegija juures** loeb kõiki rolle, nagu paketi piirang (`loadProviderOrders`), mitte ainult koduhoidja välja.
- **Tegijate loendil** ei ole enam 200 piiri. Päring tehakse `.select()`-iga.
- **Keel:** leht on ainult eesti keeles nagu praegu. Sildid lähevad läbi `/kirjuta`.
- **„Tühista tellimus“:** kingituse haru tekst kaob, `cancelOrder` jääb samaks.
- **2. lõigu kustutusnimekirja** lisanduvad `getAdminOrders`, `getAdminBookings` ja `getOrderBookings`. Kustutatavaid aadresse kutsub ainult `admin.html`.

## Väljaspool skoopi (vaatame uuesti, kui …)

- **Riik:** kui algab Soome.
- **Elaniku privaatne tagasiside („Hästi“ / „Midagi jäi“):** kui seda hakatakse päriselt koguma.
- **Konto kustutamine operaatori poolt:** kui keegi seda palub ega saa ise.
- **Väljamaksete ülevaade ja eksport:** raha on Stripe'is ja seda vaadatakse sealt (plaan §0).

## Plaani muudatus (pärast Marko jah-sõna)

§2.4 uus tekst:

> Tugilaud, mitte operatsioonikeskus (Marko, 8.12.2026). Otsing koduni või tegijani, kodu kaart lugemiseks, koduhoidja vahetus ja tellimuse tühistamine, tegijate loend paketi ja makseseisuga, tegija lisamine, kutsumine ja peatamine. Raha vaadatakse Stripe'ist. Jääb `admin.html` sisse.

```
Otsus: haldus on tugilaud (otsing, kodu kaart, tegijad), mitte operatsioonikeskus · Miks: plaani §10 järgi ei tee operaator käsitsi midagi ja kümnes riigis ei saa SUKODA kodude külastusi ise juhtida · Kaalutud ja kõrvale jäetud: vanade osade ükshaaval kustutamine (leht jääks segaseks), haldusest täielik loobumine (koduhoidja vahetus ja tühistamine vajavad ühte kohta), suurem juhtpaneel numbrite ja ekspordiga (raha on Stripe'is, plaan §0) · Vaatame uuesti, kui: algab teine riik või operaatoreid on rohkem kui üks
```

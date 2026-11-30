# Arhiiv: vana tellimisvoog

Vana SUKODA ostuvoog (pere püsitellimus ja kingitus Stripe'i kaudu, cal.com-i broneering, järelkirjad) on koodist eemaldatud. Kõik on alles git'i sildi all:

```bash
git show arhiiv/vana-tellimisvoog:functions/index.js
```

Sama käsk töötab iga eemaldatud faili kohta (`success.html`, `stripe-config.js`, `scripts/create-stripe-products.js`, `scripts/stripe-test-product.js`).

Plaan ja otsused: `docs/plaanid/2026-11-30-vana-tellimisvoog-arhiivi.md`.

## Lõik 1 (30.11.2026): ostuvoog

Eemaldatud funktsioonid: `createCheckoutSession`, `getOrder`, `validateReferral`, `bookSubscriptionVisit`, `sendAllEmails`, `generateAdminEmail`, `generateCustomerEmail`, `processReferralReward`, `generateReferralSuccessEmail`, `generateReferralCode`; Stripe'i sündmuste vana haru (`handleCheckoutComplete`, `handleInvoicePaid`, `handleSubscriptionUpdate`, `handleSubscriptionCancelled`); `PRICE_IDS`, `PACKAGES`, `SIZE_CALENDAR_CODES`; skeemid `checkoutSchema`, `bookSubscriptionSchema`.

Eemaldatud kirjad:
- „SUKODA | Tellimus vastu võetud“
- „SUKODA | Sinu kingitus on teel“
- „SUKODA | Keegi liitus sinu soovitusel“
- operaatori kiri „SUKODA | Uus tellimus“ / „Uus kingitus“

Eemaldatud leht: `/success` (suunab avalehele).

Firebase'ist kustutada pärast deploy'd: `createCheckoutSession`, `getOrder`, `validateReferral`, `bookSubscriptionVisit`.

Sama sildi all on ka avalehe vana müügiplokk (`index.html`), `assets/js/checkout.js` ning juhendid `SETUP.md` ja `TEST_GUIDE.md`, mis kirjeldasid vana ostuvoogu.

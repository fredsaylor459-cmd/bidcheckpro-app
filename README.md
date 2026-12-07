# BidCheckPro — Automated Bid Review

Paste a bid, or upload a PDF or photo. The free preview names what is not written in a roofing, kitchen, bathroom, framing, or ground-up new-build bid, checks the math twice in cents, and checks contract paperwork. A second bid can be compared on the page and at `POST /api/compare`. The same work written differently is one item. A combined line only covers the parts it names, haul-off is separate from demo, and headings are not counted as work. An apples-to-apples total adds only a price that is on its own line in the other bid.

Server prices, charged only by Stripe Checkout:

- Single bid review: $79
- Compare two bids: $149
- Full project coverage: $359

The browser sends a tier name. It does not send the amount.

## Setup

```bash
npm install
cp .env.example .env.local
# Set NEXT_PUBLIC_BASE_URL, Stripe test keys, FULFILLMENT_DATABASE_URL, and Resend.
npm run dev
```

`/api/review` works with no `AI_API_KEY`. The deterministic checker still flags arithmetic such as line items of 2160 against a stated total of 2660. A model is used only when `AI_API_KEY` is set, and arithmetic flags are still added.

`POST /api/send-email` returns 403. Customer mail goes out from the signed webhook through Resend (`RESEND_API_KEY`, `RESEND_FROM`) after a paid Checkout session is claimed. One fulfillment is recorded per Checkout session.

Production `NEXT_PUBLIC_BASE_URL` must be the public https origin. Localhost is not a fallback.

See `db/README.md` for the ledger. Email delivery is at-least-once to the provider, not exactly-once.

## Tests

```bash
npm test
npm run test:pg
scripts/test-local.sh
npm run build
node scripts/e2e-local-fulfillment.js
```

`npm test` uses the in-memory test double and an inert email sink. It does not call Stripe, Resend, or a model host. The local end-to-end script uses a disposable Postgres database, Stripe's signature scheme, and local mocks.

`scripts/e2e-stripe-test.sh` is for a later test-mode run. It refuses any key that is not `sk_test_`, and it is not run in this repo's default test command.

## Production environment

Required before real charges:

- `NEXT_PUBLIC_BASE_URL`
- `STRIPE_SECRET_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `FULFILLMENT_DATABASE_URL`
- `RESEND_API_KEY`
- `RESEND_FROM`

Recommended: `FULFILLMENT_RETENTION_DAYS`. Optional: `AI_API_KEY`, `AI_API_URL`.

## Storm Claim Prep

`/storm-claim` is a separate add-on for a homeowner preparing their own roof or storm claim packet. It stays hidden until `STORM_CLAIM_ENABLED` is `true`. Turning that on is a deliberate step. This branch does not enable it in production and does not deploy.

The server price is $49, or $19 for the first 10 paid orders (`lib/storm-claim/pricing.js`). The browser cannot set the amount. A test key works without any extra flag. A live key is used for this add-on only when `STORM_CLAIM_LIVE_PAYMENTS` is on. In that mode the $19 count includes real card charges only, not practice payments or test charges. No email is sent. The homeowner downloads the PDF and sends it themselves.

Run the database migrations before that live flag. `db/migrations/005_storm_claim_payment_mode.sql` adds `checkout_mode` and `payment_mode`. New storm orders cannot be saved until those columns exist.

Bid checkout uses `STRIPE_SECRET_KEY` with no separate flag. A live key there charges the bid prices on the next checkout. The webhook secret is shared. `STRIPE_WEBHOOK_SECRET` must be the signing secret for the endpoint that matches the key (test secret with a test key, live secret with a live key). Signature checks stay local. They do not call Stripe.

On a development computer, with the flag on and no database URL, orders are stored in a temp folder and a practice-payment button records the order without a card. Production requires `FULFILLMENT_DATABASE_URL` and refuses practice payment.

Photo caption suggestions run only when `AI_API_KEY` is set. Otherwise the caption is whatever the homeowner types.

`FULFILLMENT_RETENTION_DAYS`, when it is a positive integer, puts a delete-after date on new bids and storm reports. `node scripts/purge-expired.js` removes expired rows. The storm form and bid checkout run that purge too. Unset means nothing is deleted.

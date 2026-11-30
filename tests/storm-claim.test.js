'use strict';

require('./network-guard');

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { describe, test, beforeEach, afterEach } = require('node:test');
const { DISCLAIMER, STATE_LICENSE_NOTE, PREFILL } = require('../lib/storm-claim/copy');
const { isStormClaimEnabled, mockPayAllowed, stormAcceptsRealCards } = require('../lib/storm-claim/flag');
const { normalizeClaim } = require('../lib/storm-claim/claim');
const { buildChecklist, steepConfirmed } = require('../lib/storm-claim/checklist');
const { buildStormReport } = require('../lib/storm-claim/report');
const { renderStormPdf } = require('../lib/storm-claim/pdf');
const { solidPng } = require('../lib/storm-claim/png');
const { createMemoryStormStore, setStormClaimStoreForTests, getStormClaimStore } = require('../lib/storm-claim/store');
const { createFileStormStore } = require('../lib/storm-claim/file-store');
const { setStormCheckoutGatewayForTests, stormStripeAllowed } = require('../lib/storm-claim/stripe');
const { setCaptionClientForTests, suggestCaption, cleanSuggestion } = require('../lib/storm-claim/captions');
const {
  handleConfig,
  handleCreateOrder,
  handleAddPhoto,
  handleCheckout,
  handleMockPay,
  handleReport,
  handleCaption,
} = require('../lib/storm-claim/handlers');
const { handleWebhook } = require('../lib/handlers');
const { setEmailTransportForTests } = require('../lib/email');
const { createRecordingTransport, resetTestDoubles, sign } = require('./helpers');

const root = path.join(__dirname, '..');
const EXACT_DISCLAIMER = 'BidCheckPro is not a public adjuster, attorney, or insurance company. This report is educational documentation you prepare and send yourself. We do not file, negotiate, or contact your insurer for you. Consider a licensed public adjuster or attorney for help with your claim.';

function claimBody(overrides = {}) {
  return {
    homeownerName: 'Alex Rivera',
    address1: '418 Palm Court',
    city: 'Tampa',
    state: 'FL',
    zip: '33602',
    stormName: 'Hurricane Isaias',
    dateOfLoss: '2026-10-09',
    insurerName: 'Sample Mutual',
    roofType: 'asphalt',
    roofAgeYears: 16,
    layers: '2',
    observations: ['missing_shingles', 'lifted_tabs', 'hail', 'leaks', 'gutter_fascia'],
    squares: 28,
    stories: '2',
    pitch: '7/12',
    measurementNotes: 'I stepped off the front eave at about 42 feet.',
    seenNotes: 'Shingles in the front yard and a brown stain in the hallway.',
    educationConsent: true,
    amountCents: 100,
    email: 'homeowner@example.test',
    ...overrides,
  };
}

function photoBody(extra = {}) {
  const png = solidPng(24, 16, [120, 72, 40]);
  return {
    filename: 'front-slope.png',
    caption: 'Missing tabs on the front slope',
    location: 'Front slope above the porch',
    notes: 'Pieces in the yard.',
    dataBase64: png.toString('base64'),
    ...extra,
  };
}

function ids(items) {
  return items.map((item) => item.id);
}

function createGateway() {
  const sessions = new Map();
  const calls = [];
  return {
    calls,
    async createSession(input) {
      calls.push(input);
      const id = `cs_test_storm_${calls.length}`;
      sessions.set(id, {
        id,
        url: `https://checkout.stripe.test/c/pay/${id}`,
        payment_status: 'unpaid',
        amount_total: input.amountCents,
        currency: 'usd',
        metadata: { product: 'storm-claim', orderId: input.orderId },
      });
      return { id, url: sessions.get(id).url };
    },
    async retrieveSession(id) {
      return sessions.get(id) || null;
    },
    markPaid(id) {
      const session = sessions.get(id);
      session.payment_status = 'paid';
      return session;
    },
  };
}

function extractPdfText(bytes) {
  const latin = Buffer.from(bytes).toString('latin1');
  const parts = [];
  const streams = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match;
  while ((match = streams.exec(latin))) {
    const data = Buffer.from(match[1], 'latin1');
    try {
      parts.push(zlib.inflateSync(data).toString('latin1'));
    } catch {
      parts.push(data.toString('latin1'));
    }
  }
  const pieces = [];
  for (const part of parts) {
    const text = /\((?:\\\)|[^)])*\)\s*Tj/g;
    let found;
    while ((found = text.exec(part))) {
      pieces.push(found[0].replace(/\s*Tj$/, '').slice(1, -1)
        .replace(/\\n/g, ' ')
        .replace(/\\([()\\])/g, '$1')
        .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8))));
    }
    const hex = /<([0-9A-Fa-f]+)>\s*Tj/g;
    let coded;
    while ((coded = hex.exec(part))) {
      const digits = coded[1];
      let decoded = '';
      for (let i = 0; i < digits.length; i += 2) {
        decoded += String.fromCharCode(parseInt(digits.slice(i, i + 2), 16));
      }
      pieces.push(decoded);
    }
  }
  return pieces.join('\n');
}

function listen(handler) {
  const server = http.createServer(handler);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

describe('storm claim prep', { concurrency: false }, () => {
  let store;
  let gateway;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    process.env.STORM_CLAIM_ENABLED = 'true';
    process.env.NEXT_PUBLIC_BASE_URL = 'http://127.0.0.1:3000';
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STORM_CLAIM_LIVE_PAYMENTS;
    delete process.env.STRIPE_MOCK_HOST;
    delete process.env.STRIPE_MOCK_PORT;
    delete process.env.AI_API_KEY;
    delete process.env.FULFILLMENT_DATABASE_URL;
    delete process.env.FULFILLMENT_RETENTION_DAYS;
    store = createMemoryStormStore();
    gateway = createGateway();
    setStormClaimStoreForTests(store);
    setStormCheckoutGatewayForTests(gateway);
    setCaptionClientForTests(null);
  });

  afterEach(() => {
    process.env.NODE_ENV = 'test';
    setCaptionClientForTests(null);
    setStormCheckoutGatewayForTests(null);
  });

  test('the disclaimer is the required sentence and the flag defaults off', () => {
    assert.equal(DISCLAIMER, EXACT_DISCLAIMER);
    assert.equal(isStormClaimEnabled({}), false);
    assert.equal(isStormClaimEnabled({ STORM_CLAIM_ENABLED: 'false' }), false);
    assert.equal(isStormClaimEnabled({ STORM_CLAIM_ENABLED: 'true' }), true);
    assert.equal(mockPayAllowed({ NODE_ENV: 'production' }), false);
    assert.equal(mockPayAllowed({ NODE_ENV: 'development' }), true);
    assert.match(STATE_LICENSE_NOTE, /Florida, California, and North Carolina/);
    assert.match(STATE_LICENSE_NOTE, /for pay/);
  });

  test('the page, checkout, and ready view all render that disclaimer', () => {
    const page = fs.readFileSync(path.join(root, 'app/storm-claim/page.js'), 'utf8');
    const readyPage = fs.readFileSync(path.join(root, 'app/storm-claim/ready/page.js'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'app/storm-claim/StormClaimApp.js'), 'utf8');
    const ready = fs.readFileSync(path.join(root, 'app/storm-claim/ready/ReadyApp.js'), 'utf8');
    assert.match(page, /disclaimer=\{DISCLAIMER\}/);
    assert.match(page, /notFound\(\)/);
    assert.match(page, /force-dynamic/);
    assert.match(readyPage, /disclaimer=\{DISCLAIMER\}/);
    assert.ok(app.split('{disclaimer}').length - 1 >= 1);
    assert.match(app, /data-section="checkout"/);
    assert.match(app.slice(app.indexOf('data-section="checkout"')), /\{disclaimer\}/);
    assert.match(ready, /\{disclaimer\}/);
    assert.match(app, /Not taking real cards yet/);
    assert.match(app, /Pay \$\{amountLabel\} with your card/);
    assert.match(app, /We do not see your card number/);
    assert.match(app, /Save your PDF now/);
    assert.match(ready, /Save your PDF now/);
    assert.equal(app.includes('Test-mode card checkout'), false);
    assert.match(app, /Not sure how big the roof is/);
    assert.match(app, /Not sure how steep it is/);
    assert.match(app, /Download the report already on this browser/);
    const startFn = app.slice(app.indexOf('async function start'), app.indexOf('const licenseHit'));
    assert.equal(startFn.includes('setDraft(null)'), false);
    assert.match(startFn, /Press the button again to continue with this same price/);
    assert.match(app, /will not file, negotiate, or contact my insurer/);
    assert.equal(app.toLowerCase().includes('maximize'), false);
    assert.equal(ready.toLowerCase().includes('maximize'), false);
  });

  test('copy does not promise payment, a percentage, or negotiation on the homeowner\'s behalf', () => {
    const files = [];
    function walk(dir) {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|md)$/.test(entry.name)) files.push(full);
      }
    }
    walk(path.join(root, 'lib/storm-claim'));
    walk(path.join(root, 'app/storm-claim'));
    walk(path.join(root, 'app/api/storm-claim'));
    const banned = /maximize|get you paid|percentage|percent of|settlement|contingency/i;
    for (const file of files) {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, index) => {
        if (line.includes('BANNED') || line.trim().startsWith('/') || line.includes('/maximize/')) return;
        assert.equal(banned.test(line), false, `${file}:${index + 1}`);
        if (/negotiat/i.test(line)) {
          assert.match(
            line,
            /do not file, negotiate|does not negotiate|will not file, negotiate|does not prepare, file, or negotiate|may prepare, file, or negotiate/i,
            `${file}:${index + 1}`
          );
        }
      });
    }
  });

  test('checklist follows the roof, the state, and what was checked', () => {
    const isaias = normalizeClaim(claimBody(), new Date('2026-11-30T12:00:00Z'));
    assert.equal(isaias.ok, true);
    const full = buildChecklist(isaias.claim);
    assert.deepEqual(ids(full.general), [
      'permit',
      'dumpster_haul_off',
      'code_upgrades',
      'overhead_profit',
      'matching',
      'steep_or_high',
      'satellite_antenna',
      'solar_detach_reset',
      'tarp_mitigation',
    ]);
    assert.deepEqual(ids(full.relevant), [
      'drip_edge',
      'starter_strip',
      'ice_water',
      'underlayment',
      'flashing',
      'kick_out_flashing',
      'chimney_cricket',
      'skylights',
      'pipe_boots',
      'vents',
      'ridge_cap',
      'valley_metal',
      'gutter_apron',
      'gutters_downspouts',
      'fascia_soffit',
      'decking',
      'first_layer_tearoff',
      'additional_layers',
      'interior',
      'florida_hurricane',
    ]);
    assert.match(full.general.find((item) => item.id === 'steep_or_high').plain, /You entered a second story or a steep pitch/);
    assert.match(full.relevant.find((item) => item.id === 'ice_water').plain, /warm state/);
    assert.equal(full.relevant.some((item) => /\$\d/.test(item.plain + item.ask)), false);

    const young = buildChecklist(normalizeClaim(claimBody({
      roofAgeYears: 4,
      layers: '1',
      stories: '1',
      pitch: '4/12',
      observations: ['missing_shingles'],
      seenNotes: '',
    }), new Date('2026-11-30T12:00:00Z')).claim);
    assert.equal(ids(young.relevant).includes('additional_layers'), false);
    assert.equal(ids(young.relevant).includes('decking'), false);
    assert.equal(ids(young.relevant).includes('interior'), false);
    assert.equal(ids(young.relevant).includes('gutters_downspouts'), false);
    assert.equal(ids(young.relevant).includes('drip_edge'), true);
    assert.match(young.general.find((item) => item.id === 'steep_or_high').plain, /You did not enter a steep pitch/);

    const flat = buildChecklist(normalizeClaim(claimBody({
      roofType: 'flat',
      roofAgeYears: 4,
      layers: '1',
      stories: '1',
      pitch: '',
      state: 'TX',
      observations: ['hail'],
      seenNotes: '',
    }), new Date('2026-11-30T12:00:00Z')).claim);
    const flatIds = ids(flat.relevant);
    assert.equal(flatIds.includes('starter_strip'), false);
    assert.equal(flatIds.includes('ridge_cap'), false);
    assert.equal(flatIds.includes('vents'), false);
    assert.equal(flatIds.includes('valley_metal'), false);
    assert.equal(flatIds.includes('drip_edge'), false);
    assert.equal(flatIds.includes('ice_water'), false);
    assert.equal(flatIds.includes('underlayment'), true);
    assert.equal(flatIds.includes('decking'), true);

    const fence = buildChecklist(normalizeClaim(claimBody({
      roofType: 'unknown',
      roofAgeYears: null,
      roofAgeUnknown: true,
      layers: 'unknown',
      stories: '',
      pitch: '',
      observations: ['fence_other'],
      squares: '',
      seenNotes: '',
    }), new Date('2026-11-30T12:00:00Z')).claim);
    assert.deepEqual(ids(fence.relevant), ['florida_hurricane']);
    assert.equal(fence.roofWork, false);

    const describedHouse = {
      roofType: 'asphalt',
      roofAgeYears: 16,
      layers: '2',
      stories: '2',
      pitch: '7/12',
      squares: 28,
      seenNotes: '',
    };
    for (const observations of [['fence_other'], ['siding'], ['windows']]) {
      const only = buildChecklist(normalizeClaim(claimBody({
        ...describedHouse,
        observations,
      }), new Date('2026-11-30T12:00:00Z')).claim);
      assert.equal(only.roofWork, false, observations.join());
      assert.deepEqual(ids(only.relevant), ['florida_hurricane'], observations.join());
      assert.equal(ids(only.general).includes('permit'), true);
    }
    const guttersOnly = buildChecklist(normalizeClaim(claimBody({
      ...describedHouse,
      observations: ['gutter_fascia'],
    }), new Date('2026-11-30T12:00:00Z')).claim);
    assert.deepEqual(ids(guttersOnly.relevant), [
      'gutter_apron',
      'gutters_downspouts',
      'fascia_soffit',
      'florida_hurricane',
    ]);
    assert.equal(ids(fence.general).includes('permit'), true);
    assert.equal(steepConfirmed({ stories: '2', pitch: '' }), true);
    assert.equal(steepConfirmed({ stories: '1', pitch: '6/12' }), false);
    assert.equal(steepConfirmed({ stories: '1', pitch: '7/12' }), true);
  });

  test('the report labels homeowner measurements and keeps the disclaimer on every PDF page', async () => {
    const normalized = normalizeClaim(claimBody(), new Date('2026-11-30T12:00:00Z'));
    const png = solidPng(30, 20, [90, 50, 30]);
    const report = buildStormReport(normalized.claim, [
      {
        filename: 'front.png',
        contentType: 'image/png',
        caption: 'Missing tabs on the front slope',
        location: 'Front slope above the porch',
        notes: 'Pieces in the yard.',
        bytes: png,
      },
      {
        filename: 'ceiling.png',
        contentType: 'image/png',
        caption: '',
        location: 'Upstairs hallway',
        notes: '',
        bytes: solidPng(30, 20, [210, 200, 190]),
      },
    ], new Date('2026-11-30T12:00:00Z'));
    assert.equal(report.footer, EXACT_DISCLAIMER);
    assert.equal(report.disclaimer, EXACT_DISCLAIMER);
    assert.match(report.stateCallout, /Florida/);
    assert.match(report.measurements.notice, /Homeowner-entered/);
    assert.match(report.measurements.items.join(' '), /28 squares/);
    assert.match(report.measurements.items.join(' '), /Homeowner-entered/);
    assert.equal(JSON.stringify(report.damage).includes('$'), false);
    const pdf = await renderStormPdf(report);
    assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
    assert.equal(pdf.footerDraws, pdf.pageCount);
    assert.ok(pdf.pageCount >= 2);
    assert.equal(pdf.splitBlocks, 0);
    assert.ok(pdf.contentHeights[pdf.contentHeights.length - 1] > 36);
    const text = extractPdfText(pdf.bytes);
    assert.equal(text.includes('could not be placed'), false);
    assert.match(text, /BidCheckPro is not a public adjuster, attorney, or insurance company/);
    assert.match(text, /educational documentation you prepare and send yourself/);
    assert.match(text, /We do not file, negotiate, or contact your insurer for you/);
    assert.match(text, /Consider a licensed public adjuster or attorney for help with your claim/);
    assert.match(text, /418 Palm Court/);
    assert.match(text, /Hurricane Isaias/);
    assert.match(text, /October 9, 2026/);
    assert.match(text, /Homeowner-entered/);
    assert.match(text, /Drip edge/);
    assert.match(text, /Ice and water shield/);
    assert.match(text, /No caption entered/);
    assert.equal(/maximize/i.test(text), false);
    assert.equal(text.includes('$'), false);
    assert.equal(buildStormReport(normalizeClaim(claimBody({ state: 'TX' }), new Date('2026-11-30T12:00:00Z')).claim).stateCallout, null);
    assert.match(buildStormReport(normalizeClaim(claimBody({ state: 'CA', city: 'Oakland', zip: '94611' }), new Date('2026-11-30T12:00:00Z')).claim).stateCallout, /California/);
    assert.match(buildStormReport(normalizeClaim(claimBody({ state: 'NC', city: 'Durham', zip: '27701' }), new Date('2026-11-30T12:00:00Z')).claim).stateCallout, /North Carolina/);
  });

  test('a hidden flag, a live Stripe key, and production practice payment are refused', async () => {
    delete process.env.STORM_CLAIM_ENABLED;
    assert.equal((await handleCreateOrder(claimBody())).status, 404);
    assert.equal((await handleConfig()).json.code, 'storm_claim_disabled');

    process.env.STORM_CLAIM_ENABLED = 'true';
    process.env.NODE_ENV = 'production';
    const mock = await handleMockPay({ orderId: 'storm_x', token: 'token' });
    assert.equal(mock.status, 403);
    assert.equal(mock.json.code, 'mock_pay_refused');
    assert.equal(getStormClaimStore(), null);
    assert.equal((await handleCreateOrder(claimBody())).json.code, 'storage_unconfigured');

    process.env.NODE_ENV = 'test';
    setStormClaimStoreForTests(store);
    setStormCheckoutGatewayForTests(null);
    process.env.STRIPE_SECRET_KEY = 'sk_live_not_a_real_key';
    const created = await handleCreateOrder(claimBody());
    await handleAddPhoto({
      orderId: created.json.orderId,
      token: created.json.accessToken,
      body: photoBody(),
    });
    const checkout = await handleCheckout({
      orderId: created.json.orderId,
      token: created.json.accessToken,
    });
    assert.equal(checkout.status, 503);
    assert.equal(checkout.json.code, 'stripe_test_key_required');
    assert.equal(checkout.json.error.toLowerCase().includes('live'), true);
  });

  test('live card flag, test key, and live key', async () => {
    assert.equal(stormStripeAllowed({ STRIPE_SECRET_KEY: 'sk_test_example' }), true);
    assert.equal(stormStripeAllowed({ STRIPE_SECRET_KEY: 'sk_live_example' }), false);
    assert.equal(stormStripeAllowed({
      STRIPE_SECRET_KEY: 'sk_live_example',
      STORM_CLAIM_LIVE_PAYMENTS: 'true',
    }), true);
    assert.equal(stormAcceptsRealCards({
      STRIPE_SECRET_KEY: 'sk_test_example',
      STORM_CLAIM_LIVE_PAYMENTS: 'true',
    }), false);
    assert.equal(stormAcceptsRealCards({
      STRIPE_SECRET_KEY: 'sk_live_example',
      STORM_CLAIM_LIVE_PAYMENTS: 'true',
    }), true);

    setStormCheckoutGatewayForTests(null);
    delete process.env.STORM_CLAIM_LIVE_PAYMENTS;
    process.env.STRIPE_SECRET_KEY = 'sk_live_not_used';
    const refusedOrder = await handleCreateOrder(claimBody({ address1: '1 Flag Lane' }));
    await handleAddPhoto({
      orderId: refusedOrder.json.orderId,
      token: refusedOrder.json.accessToken,
      body: photoBody(),
    });
    const refused = await handleCheckout({
      orderId: refusedOrder.json.orderId,
      token: refusedOrder.json.accessToken,
    });
    assert.equal(refused.status, 503);
    assert.equal(refused.json.code, 'stripe_test_key_required');

    process.env.STORM_CLAIM_LIVE_PAYMENTS = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    setStormCheckoutGatewayForTests(gateway);
    const testConfig = await handleConfig();
    assert.equal(testConfig.json.livePayments, false);
    assert.equal(testConfig.json.mockPay, true);
    const testCheckoutOrder = await handleCreateOrder(claimBody({ address1: '2 Flag Lane' }));
    await handleAddPhoto({
      orderId: testCheckoutOrder.json.orderId,
      token: testCheckoutOrder.json.accessToken,
      body: photoBody(),
    });
    const testCheckout = await handleCheckout({
      orderId: testCheckoutOrder.json.orderId,
      token: testCheckoutOrder.json.accessToken,
    });
    assert.equal(testCheckout.status, 200);
    assert.match(testCheckout.json.sessionId, /^cs_test_/);

    process.env.STRIPE_SECRET_KEY = 'sk_live_example';
    const liveConfig = await handleConfig();
    assert.equal(liveConfig.json.livePayments, true);
    assert.equal(liveConfig.json.mockPay, false);
    assert.equal(liveConfig.json.price.amountCents, 1900);

    await store.resetForTests();
    for (let index = 0; index < 10; index += 1) {
      const practice = await store.createOrder({
        orderId: `storm_practice_${index}`,
        accessTokenHash: `hash_practice_${index}`,
        claim: { address1: `${index} Practice Road` },
        checkoutMode: 'test',
      });
      assert.equal(practice.amountCents, 1900);
      await store.markPaid(`storm_practice_${index}`, `mock_practice_${index}`);
    }
    const stillLaunch = await handleCreateOrder(claimBody({ address1: '3 Flag Lane' }));
    assert.equal(stillLaunch.json.amountCents, 1900);
    assert.equal(stillLaunch.json.launchPrice, true);
    await store.markPaid(stillLaunch.json.orderId, 'cs_live_still');
    for (let index = 0; index < 9; index += 1) {
      const liveOrder = await handleCreateOrder(claimBody({ address1: `${index + 10} Real Card Road` }));
      assert.equal(liveOrder.json.amountCents, 1900);
      await store.markPaid(liveOrder.json.orderId, `cs_live_real_${index}`);
      assert.equal((await store.getOrder(liveOrder.json.orderId)).paymentMode, 'live');
    }
    const regular = await handleCreateOrder(claimBody({ address1: '11 Real Card Road' }));
    assert.equal(regular.json.amountCents, 4900);
    assert.equal(regular.json.launchPrice, false);

    resetTestDoubles();
    setStormClaimStoreForTests(store);
    process.env.STORM_CLAIM_ENABLED = 'true';
    process.env.STORM_CLAIM_LIVE_PAYMENTS = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_live_example';
    const webhookOrder = await handleCreateOrder(claimBody({ address1: '4 Flag Lane' }));
    await store.attachSession(webhookOrder.json.orderId, 'cs_live_webhook_1');
    const transport = createRecordingTransport();
    setEmailTransportForTests(transport);
    const signed = sign({
      id: 'evt_storm_live',
      object: 'event',
      type: 'checkout.session.completed',
      livemode: true,
      data: {
        object: {
          id: 'cs_live_webhook_1',
          payment_status: 'paid',
          amount_total: webhookOrder.json.amountCents,
          currency: 'usd',
          livemode: true,
          customer_details: { email: 'buyer@example.test' },
          metadata: { product: 'storm-claim', orderId: webhookOrder.json.orderId },
        },
      },
    });
    const webhook = await handleWebhook(signed.payload, signed.header);
    assert.equal(webhook.status, 200);
    assert.equal(webhook.json.fulfilled, true);
    assert.equal(webhook.json.email, 'not_sent');
    assert.equal(transport.messages.length, 0);
    assert.equal(JSON.stringify(webhook).includes('buyer@example.test'), false);
    assert.equal((await store.getOrder(webhookOrder.json.orderId)).status, 'paid');
    assert.equal((await store.getOrder(webhookOrder.json.orderId)).paymentMode, 'live');
  });

  test('launch price is the first ten paid orders and the browser cannot set the amount', async () => {
    assert.equal(PREFILL.dateOfLoss, '2026-10-09');
    assert.equal(PREFILL.state, 'FL');
    assert.equal(PREFILL.stormName, 'Hurricane Isaias');
    for (let index = 0; index < 10; index += 1) {
      const created = await handleCreateOrder(claimBody({ address1: `${100 + index} Palm Court` }));
      assert.equal(created.status, 200);
      assert.equal(created.json.amountCents, 1900);
      assert.equal(created.json.launchPrice, true);
      assert.equal(JSON.stringify(created.json).includes('homeowner@example.test'), false);
      assert.equal(JSON.stringify(created.json).includes('418'), false);
      const stored = await store.getOrder(created.json.orderId);
      assert.equal(stored.claim.address1, `${100 + index} Palm Court`);
      assert.equal(Object.hasOwn(stored.claim, 'email'), false);
      assert.equal(stored.amountCents, 1900);
      const added = await handleAddPhoto({
        orderId: created.json.orderId,
        token: created.json.accessToken,
        body: photoBody(),
      });
      assert.equal(added.status, 200);
      const paid = await handleMockPay({
        orderId: created.json.orderId,
        token: created.json.accessToken,
      });
      assert.equal(paid.status, 200);
      assert.equal(paid.json.paid, true);
      assert.equal(paid.json.amountCents, 1900);
    }
    const eleventh = await handleCreateOrder(claimBody());
    assert.equal(eleventh.json.amountCents, 4900);
    assert.equal(eleventh.json.launchPrice, false);
    const quote = await handleConfig();
    assert.equal(quote.json.price.amountCents, 4900);
    assert.equal(quote.json.mockPay, true);
  });

  test('an unpaid launch hold expires and a bad form or insurer handoff is rejected', async () => {
    let clock = new Date('2026-11-01T00:00:00Z');
    const timed = createMemoryStormStore({ now: () => clock });
    setStormClaimStoreForTests(timed);
    for (let index = 0; index < 10; index += 1) {
      const created = await handleCreateOrder(claimBody({ address1: `${200 + index} Oak Street` }));
      assert.equal(created.json.amountCents, 1900);
    }
    const blocked = await handleCreateOrder(claimBody({ address1: '999 Oak Street' }));
    assert.equal(blocked.json.amountCents, 4900);
    clock = new Date('2026-11-03T00:00:00Z');
    const freed = await handleCreateOrder(claimBody({ address1: '1000 Oak Street' }));
    assert.equal(freed.json.amountCents, 1900);

    const refused = await handleCreateOrder({ ...claimBody(), contactInsurer: true });
    assert.equal(refused.status, 400);
    assert.equal(refused.json.code, 'no_insurer_contact');
    const noConsent = await handleCreateOrder(claimBody({ educationConsent: false }));
    assert.equal(noConsent.status, 400);
    const future = await handleCreateOrder(claimBody({ dateOfLoss: '2099-01-01' }));
    assert.equal(future.status, 400);
    assert.match(future.json.errors.join(' '), /future/);
  });

  test('practice payment builds the PDF, card checkout uses the server amount, and a storm event does not send email', async () => {
    const created = await handleCreateOrder(claimBody());
    const unpaid = await handleReport({
      orderId: created.json.orderId,
      token: created.json.accessToken,
      sessionId: '',
    });
    assert.equal(unpaid.status, 402);
    const missingPhoto = await handleMockPay({
      orderId: created.json.orderId,
      token: created.json.accessToken,
    });
    assert.equal(missingPhoto.json.code, 'photos_required');
    assert.equal((await handleAddPhoto({
      orderId: created.json.orderId,
      token: created.json.accessToken,
      body: photoBody({ filename: '../secret.png' }),
    })).status, 200);
    for (let index = 0; index < 19; index += 1) {
      const extra = await handleAddPhoto({
        orderId: created.json.orderId,
        token: created.json.accessToken,
        body: photoBody({ filename: `extra-${index}.png` }),
      });
      assert.equal(extra.status, 200);
    }
    const tooMany = await handleAddPhoto({
      orderId: created.json.orderId,
      token: created.json.accessToken,
      body: photoBody({ filename: 'one-too-many.png' }),
    });
    assert.equal(tooMany.json.code, 'photo_limit');
    const badType = await handleAddPhoto({
      orderId: 'other',
      token: created.json.accessToken,
      body: { dataBase64: Buffer.from('hello').toString('base64'), filename: 'notes.txt' },
    });
    assert.equal(badType.status, 403);

    const paid = await handleMockPay({
      orderId: created.json.orderId,
      token: created.json.accessToken,
    });
    assert.equal(paid.json.paid, true);
    const pdf = await handleReport({
      orderId: created.json.orderId,
      token: created.json.accessToken,
    });
    assert.equal(pdf.status, 200);
    assert.equal(pdf.bytes.subarray(0, 5).toString(), '%PDF-');
    const text = extractPdfText(pdf.bytes);
    assert.match(text, /Missing tabs on the front slope/);
    assert.match(text, /Front slope above the porch/);
    assert.match(text, /We do not file, negotiate, or contact your insurer for you/);
    assert.equal(text.includes('homeowner@example.test'), false);

    const cardOrder = await handleCreateOrder(claimBody({ address1: '12 Cedar Lane', city: 'Durham', state: 'NC', zip: '27701' }));
    await handleAddPhoto({
      orderId: cardOrder.json.orderId,
      token: cardOrder.json.accessToken,
      body: photoBody(),
    });
    const checkout = await handleCheckout({
      orderId: cardOrder.json.orderId,
      token: cardOrder.json.accessToken,
      amountCents: 100,
    });
    assert.equal(checkout.status, 200);
    assert.equal(checkout.json.amountCents, 1900);
    assert.equal(gateway.calls[0].amountCents, 1900);
    assert.match(gateway.calls[0].successUrl, /\/storm-claim\/ready\?order_id=/);
    assert.equal(gateway.calls[0].orderId, cardOrder.json.orderId);
    const wrong = await handleReport({
      orderId: cardOrder.json.orderId,
      token: cardOrder.json.accessToken,
      sessionId: checkout.json.sessionId,
    });
    assert.equal(wrong.status, 403);
    gateway.markPaid(checkout.json.sessionId);
    gateway.calls[0].metadata = { product: 'storm-claim', orderId: cardOrder.json.orderId };
    const ready = await handleReport({
      orderId: cardOrder.json.orderId,
      token: cardOrder.json.accessToken,
      sessionId: checkout.json.sessionId,
    });
    assert.equal(ready.status, 200);
    assert.match(extractPdfText(ready.bytes), /North Carolina/);

    resetTestDoubles();
    const transport = createRecordingTransport();
    setEmailTransportForTests(transport);
    const event = {
      id: 'evt_storm_ignored',
      object: 'event',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: checkout.json.sessionId,
          payment_status: 'paid',
          amount_total: 1900,
          currency: 'usd',
          customer_details: { email: 'homeowner@example.test' },
          metadata: { product: 'storm-claim', orderId: cardOrder.json.orderId },
        },
      },
    };
    const signed = sign(event);
    const webhook = await handleWebhook(signed.payload, signed.header);
    assert.equal(webhook.status, 200);
    assert.equal(webhook.json.fulfilled, true);
    assert.equal(webhook.json.email, 'not_sent');
    assert.equal(transport.messages.length, 0);
    assert.equal(JSON.stringify(webhook).includes('homeowner@example.test'), false);
    assert.equal((await store.getOrder(cardOrder.json.orderId)).status, 'paid');
  });

  test('a canvas JPEG with a buffer offset becomes an image in the PDF', async () => {
    const file = fs.readFileSync(path.join(root, 'tests/fixtures/canvas-roof.jpg'));
    assert.equal(file[0], 0xff);
    assert.ok(file.length > 8000);
    const padded = Buffer.alloc(file.length + 128);
    file.copy(padded, 48);
    const view = padded.subarray(48, 48 + file.length);
    assert.notEqual(view.byteOffset, 0);
    const normalized = normalizeClaim(claimBody(), new Date('2026-11-30T12:00:00Z'));
    const report = buildStormReport(normalized.claim, [{
      filename: 'front-slope.jpg',
      contentType: 'image/jpeg',
      caption: 'Front slope after the storm',
      location: 'Front of the house',
      notes: 'Missing tabs near the eave.',
      bytes: view,
    }], new Date('2026-11-30T12:00:00Z'));
    const pdf = await renderStormPdf(report);
    const raw = Buffer.from(pdf.bytes).toString('latin1');
    assert.equal(raw.includes('/Subtype /Image') || raw.includes('/Subtype/Image'), true);
    assert.match(raw, /DCTDecode/);
    assert.equal(extractPdfText(pdf.bytes).includes('could not be placed'), false);
    assert.equal(pdf.splitBlocks, 0);
    const { MAX_BASE64_CHARS } = require('../lib/storm-claim/handlers');
    assert.ok(MAX_BASE64_CHARS >= 1200000);
    const tooBig = await handleAddPhoto({
      orderId: 'missing',
      token: 'missing',
      body: { filename: 'big.jpg', dataBase64: 'A'.repeat(MAX_BASE64_CHARS + 10) },
    });
    assert.equal(tooBig.status, 403);
  });

  test('retention deletes an expired storm report and leaves a fresh one', async () => {
    process.env.FULFILLMENT_RETENTION_DAYS = '1';
    let clock = new Date('2026-11-01T00:00:00Z');
    const timed = createMemoryStormStore({ now: () => new Date(clock) });
    setStormClaimStoreForTests(timed);
    const first = await handleCreateOrder(claimBody({ address1: '10 Retention Road' }));
    assert.equal(first.status, 200);
    assert.ok((await timed.getOrder(first.json.orderId)).retainUntil);
    clock = new Date('2026-11-04T00:00:00Z');
    const second = await handleCreateOrder(claimBody({ address1: '20 Retention Road' }));
    assert.equal(second.status, 200);
    assert.equal(await timed.getOrder(first.json.orderId), null);
    assert.equal((await timed.getOrder(second.json.orderId)).claim.address1, '20 Retention Road');
    delete process.env.FULFILLMENT_RETENTION_DAYS;
  });

  test('deleting paid live reports does not reopen the launch price', async () => {
    process.env.STORM_CLAIM_ENABLED = 'true';
    process.env.STORM_CLAIM_LIVE_PAYMENTS = 'true';
    process.env.STRIPE_SECRET_KEY = 'sk_live_example';
    process.env.FULFILLMENT_RETENTION_DAYS = '1';
    let clock = new Date('2026-11-01T00:00:00Z');
    const timed = createMemoryStormStore({ now: () => new Date(clock) });
    setStormClaimStoreForTests(timed);
    const paidIds = [];
    for (let index = 0; index < 10; index += 1) {
      const created = await handleCreateOrder(claimBody({ address1: `${index} Kept Price Road` }));
      assert.equal(created.json.amountCents, 1900);
      paidIds.push(created.json.orderId);
      await timed.markPaid(created.json.orderId, `cs_live_kept_${index}`);
    }
    clock = new Date('2026-11-04T00:00:00Z');
    const next = await handleCreateOrder(claimBody({ address1: '99 Kept Price Road' }));
    assert.equal(next.json.amountCents, 4900);
    assert.equal(next.json.launchPrice, false);
    assert.equal(await timed.getOrder(paidIds[0]), null);
    delete process.env.FULFILLMENT_RETENTION_DAYS;
    delete process.env.STORM_CLAIM_LIVE_PAYMENTS;
    delete process.env.STRIPE_SECRET_KEY;
  });

  test('captions stay empty without an AI key and a test double cannot smuggle banned wording', async () => {
    assert.equal((await suggestCaption({ location: 'Front slope', notes: 'Missing tabs' })).available, false);
    const hidden = await handleCaption({ location: 'Front slope', notes: 'Missing tabs' });
    assert.equal(hidden.json.available, false);
    setCaptionClientForTests(async () => 'Suggested: missing tabs on the front slope.');
    const suggested = await handleCaption({ location: 'Front slope', notes: 'Missing tabs' });
    assert.equal(suggested.json.caption, 'Suggested: missing tabs on the front slope.');
    assert.match(suggested.json.label, /not an inspection/);
    assert.equal(cleanSuggestion('We will maximize your settlement'), null);
    const empty = await handleCaption({ filename: 'a.jpg' });
    assert.equal(empty.json.caption, null);
    assert.match(empty.json.error, /location or a note/);
  });

  test('the development file store keeps the photo and the launch count', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'storm-claim-'));
    const fileStore = createFileStormStore({ dir });
    setStormClaimStoreForTests(fileStore);
    const created = await handleCreateOrder(claimBody());
    await handleAddPhoto({
      orderId: created.json.orderId,
      token: created.json.accessToken,
      body: photoBody(),
    });
    const reopened = createFileStormStore({ dir });
    const order = await reopened.getOrder(created.json.orderId);
    assert.equal(order.photos.length, 1);
    assert.equal(order.photos[0].caption, 'Missing tabs on the front slope');
    assert.equal(order.photos[0].bytes[0], 0x89);
    const paid = await reopened.markPaid(created.json.orderId, 'mock_file_1');
    assert.equal(paid.amountCents, 1900);
    const again = await reopened.markPaid(created.json.orderId, 'mock_file_1');
    assert.equal(again.status, 'paid');
    const quote = await reopened.quote();
    assert.equal(quote.launchRemaining, 9);
    await fileStore.resetForTests();
  });

  test('test-mode Stripe checkout talks only to a local mock and then the PDF is paid', async () => {
    const requests = [];
    const sessions = new Map();
    const server = await listen(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const raw = Buffer.concat(chunks).toString('utf8');
      requests.push({ method: req.method, url: req.url, raw, host: req.headers.host });
      const url = new URL(req.url, 'http://127.0.0.1');
      if (req.method === 'POST' && url.pathname === '/v1/checkout/sessions') {
        const params = new URLSearchParams(raw);
        const id = `cs_test_local_${sessions.size + 1}`;
        const session = {
          id,
          object: 'checkout.session',
          url: `https://checkout.stripe.test/c/pay/${id}`,
          payment_status: 'unpaid',
          mode: 'payment',
          amount_total: Number(params.get('line_items[0][price_data][unit_amount]') || 0),
          currency: 'usd',
          metadata: {
            product: params.get('metadata[product]') || '',
            orderId: params.get('metadata[orderId]') || '',
          },
        };
        sessions.set(id, session);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(session));
        return;
      }
      const found = url.pathname.match(/^\/v1\/checkout\/sessions\/(cs_test_local_\d+)$/);
      if (req.method === 'GET' && found && sessions.has(found[1])) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ...sessions.get(found[1]), payment_status: 'paid' }));
        return;
      }
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end('{}');
    });
    try {
      setStormCheckoutGatewayForTests(null);
      process.env.STRIPE_SECRET_KEY = 'sk_test_local_not_a_real_charge';
      process.env.STRIPE_MOCK_HOST = '127.0.0.1';
      process.env.STRIPE_MOCK_PORT = String(server.address().port);
      const created = await handleCreateOrder(claimBody({ address1: '77 Mockingbird Lane' }));
      await handleAddPhoto({
        orderId: created.json.orderId,
        token: created.json.accessToken,
        body: photoBody(),
      });
      const checkout = await handleCheckout({
        orderId: created.json.orderId,
        token: created.json.accessToken,
      });
      assert.equal(checkout.status, 200, JSON.stringify(checkout.json));
      assert.match(checkout.json.url, /^https:\/\/checkout\.stripe\.test\/c\/pay\/cs_test_local_/);
      assert.equal(requests.length, 1);
      assert.match(requests[0].raw, /\[unit_amount\]=1900/);
      assert.match(requests[0].raw, /metadata\[product\]=storm-claim/);
      assert.equal(requests[0].raw.includes('bidId'), false);
      assert.equal(requests[0].raw.includes('homeowner@example.test'), false);
      const pdf = await handleReport({
        orderId: created.json.orderId,
        token: created.json.accessToken,
        sessionId: checkout.json.sessionId,
      });
      assert.equal(pdf.status, 200);
      assert.match(extractPdfText(pdf.bytes), /77 Mockingbird Lane/);
      assert.equal(requests.length, 2);
      assert.equal(requests.every((request) => request.host.startsWith('127.0.0.1')), true);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});

'use strict';

const { randomId, createAccessToken, hashAccessToken } = require('../tokens');
const { resolveBaseUrl } = require('../base-url');
const {
  DISCLAIMER,
  STATE_LICENSE_NOTE,
  LICENSE_STATES,
  US_STATES,
  PREFILL,
  ROOF_TYPES,
  LAYER_OPTIONS,
  STORY_OPTIONS,
  OBSERVATIONS,
  pairs,
} = require('./copy');
const { isStormClaimEnabled, mockPayAllowed, stormAcceptsRealCards } = require('./flag');
const { normalizeClaim, cleanLine, cleanNotes } = require('./claim');
const { getStormClaimStore } = require('./store');
const { getStormCheckoutGateway } = require('./stripe');
const { suggestCaption, captionsAvailable } = require('./captions');
const { buildStormReport } = require('./report');
const { renderStormPdf, photoCanEmbed } = require('./pdf');
const { purgeExpiredRecords } = require('../retention');

const MAX_PHOTO_BYTES = 1200000;
const MAX_BASE64_CHARS = 1800000;

function disabled() {
  return {
    status: 404,
    json: { error: 'This add-on is not available.', code: 'storm_claim_disabled' },
  };
}

function storageDown() {
  return {
    status: 503,
    json: {
      error: 'Storm claim storage is not available. Production needs FULFILLMENT_DATABASE_URL. A development server can store orders on this computer.',
      code: 'storage_unconfigured',
    },
  };
}

function forbidden() {
  return {
    status: 403,
    json: { error: 'That report was not recognized on this browser.', code: 'forbidden' },
  };
}

async function authorize(orderId, token) {
  const store = getStormClaimStore();
  if (!store) return { store: null, order: null };
  if (!token || !orderId) return { store, order: null };
  const order = await store.getOrderByTokenHash(hashAccessToken(token));
  if (!order || order.orderId !== orderId) return { store, order: null };
  return { store, order };
}

function sessionPaysOrder(order, session) {
  if (!session || session.payment_status !== 'paid') return false;
  if (!session.id || (order.sessionId && session.id !== order.sessionId)) return false;
  if (Number(session.amount_total) !== Number(order.amountCents)) return false;
  if (String(session.currency || '').toLowerCase() !== 'usd') return false;
  if (session.metadata?.product !== 'storm-claim') return false;
  if (session.metadata?.orderId !== order.orderId) return false;
  return true;
}

function gatewayOrError() {
  try {
    const gateway = getStormCheckoutGateway();
    if (!gateway) {
      return {
        gateway: null,
        error: {
          status: 503,
          json: {
            error: 'Storm claim card checkout needs a Stripe test key (sk_test_). Live keys are refused. No charge was created.',
            code: 'stripe_test_key_required',
          },
        },
      };
    }
    return { gateway, error: null };
  } catch (error) {
    if (error.code === 'stripe_mock_refused') {
      return {
        gateway: null,
        error: {
          status: 503,
          json: {
            error: 'The Stripe mock host is not local. No charge was created.',
            code: 'stripe_mock_refused',
          },
        },
      };
    }
    throw error;
  }
}

async function handleConfig() {
  if (!isStormClaimEnabled()) return disabled();
  const store = getStormClaimStore();
  if (!store) return storageDown();
  await purgeExpiredRecords();
  const livePayments = stormAcceptsRealCards();
  const price = await store.quote(new Date(), { liveOnly: livePayments });
  const stripe = gatewayOrError();
  return {
    status: 200,
    json: {
      disclaimer: DISCLAIMER,
      stateLicenseNote: STATE_LICENSE_NOTE,
      licenseStates: LICENSE_STATES,
      states: US_STATES.map(([code, name]) => ({ code, name })),
      roofTypes: pairs(ROOF_TYPES),
      layers: pairs(LAYER_OPTIONS),
      stories: pairs(STORY_OPTIONS),
      observations: pairs(OBSERVATIONS),
      prefill: PREFILL,
      price,
      livePayments,
      mockPay: mockPayAllowed() && !livePayments,
      stripeTestReady: Boolean(stripe.gateway) && !livePayments,
      captionsAvailable: captionsAvailable(),
    },
  };
}

async function handleCreateOrder(body = {}) {
  if (!isStormClaimEnabled()) return disabled();
  const store = getStormClaimStore();
  if (!store) return storageDown();
  await purgeExpiredRecords();
  const normalized = normalizeClaim(body);
  if (!normalized.ok) {
    return {
      status: 400,
      json: { error: normalized.errors[0], code: normalized.code, errors: normalized.errors },
    };
  }
  const orderId = randomId('storm');
  const accessToken = createAccessToken();
  const created = await store.createOrder({
    orderId,
    accessTokenHash: hashAccessToken(accessToken),
    claim: normalized.claim,
    checkoutMode: stormAcceptsRealCards() ? 'live' : 'test',
  });
  return {
    status: 200,
    json: {
      orderId: created.orderId,
      accessToken,
      amountCents: created.amountCents,
      currency: created.currency,
      launchPrice: created.launchPrice,
      photoCount: created.photoCount,
    },
  };
}

function readPhoto(body = {}) {
  const raw = String(body.dataBase64 || '');
  const data = raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw;
  if (!data || data.length > MAX_BASE64_CHARS) {
    return { error: 'That photo is too large. Use a smaller JPG or PNG.' };
  }
  const bytes = Buffer.from(data, 'base64');
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) {
    return { error: 'That photo is too large. Use a smaller JPG or PNG.' };
  }
  let contentType = '';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) contentType = 'image/jpeg';
  else if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) contentType = 'image/png';
  else return { error: 'Use a JPG or PNG photo.' };
  const fallback = contentType === 'image/png' ? 'photo.png' : 'photo.jpg';
  const filename = cleanLine(body.filename, 80).replace(/[^A-Za-z0-9._-]/g, '_') || fallback;
  return {
    photo: {
      filename,
      contentType,
      caption: cleanLine(body.caption, 300),
      location: cleanLine(body.location, 120),
      notes: cleanNotes(body.notes, 500),
      bytes,
    },
  };
}

async function handleAddPhoto({ orderId, token, body }) {
  if (!isStormClaimEnabled()) return disabled();
  const { store, order } = await authorize(orderId, token);
  if (!store) return storageDown();
  if (!order) return forbidden();
  if (order.status !== 'open') {
    return { status: 409, json: { error: 'This report is already paid. Photos cannot be added.', code: 'order_closed' } };
  }
  const parsed = readPhoto(body || {});
  if (parsed.error) return { status: 400, json: { error: parsed.error, code: 'photo_invalid' } };
  if (!(await photoCanEmbed(parsed.photo.bytes, parsed.photo.contentType))) {
    return {
      status: 400,
      json: {
        error: 'This photo will not fit in the PDF. Remove it and add a JPG or PNG again.',
        code: 'photo_unusable',
      },
    };
  }
  const saved = await store.addPhoto(orderId, {
    photoId: randomId('photo'),
    ...parsed.photo,
  });
  if (!saved.ok) {
    const message = saved.code === 'photo_limit'
      ? 'You can upload up to 20 photos.'
      : 'That photo was not saved.';
    return { status: 400, json: { error: message, code: saved.code } };
  }
  return { status: 200, json: { photoCount: saved.photoCount } };
}

async function firstUnusablePhoto(order) {
  for (const photo of order.photos || []) {
    if (await photoCanEmbed(photo.bytes, photo.contentType)) continue;
    return {
      status: 400,
      json: {
        error: `The photo ${photo.filename} will not fit in the PDF. Remove it and add a JPG or PNG again before you pay.`,
        code: 'photo_unusable',
      },
    };
  }
  return null;
}

async function handleOrderStatus({ orderId, token }) {
  if (!isStormClaimEnabled()) return disabled();
  const { store, order } = await authorize(orderId, token);
  if (!store) return storageDown();
  if (!order) return forbidden();
  return {
    status: 200,
    json: { paid: order.status === 'paid', orderId: order.orderId },
  };
}

async function markStormOrderPaidFromSession(session) {
  const storm = getStormClaimStore();
  if (!storm) {
    const error = new Error('storm_store_unconfigured');
    error.code = 'storm_store_unconfigured';
    throw error;
  }
  const orderId = session?.metadata?.orderId || '';
  const order = orderId ? await storm.getOrder(orderId) : null;
  if (!order || session.payment_status !== 'paid') return { ok: false, code: 'payment_mismatch' };
  if (Number(session.amount_total) !== Number(order.amountCents)) return { ok: false, code: 'payment_mismatch' };
  if (String(session.currency || '').toLowerCase() !== 'usd') return { ok: false, code: 'payment_mismatch' };
  if (session.metadata?.product !== 'storm-claim') return { ok: false, code: 'payment_mismatch' };
  if (order.sessionId && session.id && order.sessionId !== session.id) return { ok: false, code: 'payment_mismatch' };
  const paid = await storm.markPaid(order.orderId, session.id);
  if (!paid) return { ok: false, code: 'payment_mismatch' };
  return { ok: true };
}

async function handleCheckout({ orderId, token }) {
  if (!isStormClaimEnabled()) return disabled();
  const { store, order } = await authorize(orderId, token);
  if (!store) return storageDown();
  if (!order) return forbidden();
  if (order.status === 'paid') {
    return { status: 200, json: { alreadyPaid: true, orderId, amountCents: order.amountCents } };
  }
  if (!order.photos || order.photos.length < 1) {
    return { status: 400, json: { error: 'Add at least one photo of the damage.', code: 'photos_required' } };
  }
  const unusable = await firstUnusablePhoto(order);
  if (unusable) return unusable;
  const stripe = gatewayOrError();
  if (stripe.error) return stripe.error;
  const origin = resolveBaseUrl();
  if (!origin) {
    return {
      status: 503,
      json: {
        error: 'NEXT_PUBLIC_BASE_URL is not set to the public site. No charge was created.',
        code: 'base_url_unconfigured',
      },
    };
  }
  let session;
  try {
    session = await stripe.gateway.createSession({
      orderId: order.orderId,
      amountCents: order.amountCents,
      currency: 'usd',
      productName: 'Storm Claim Prep Report',
      successUrl: `${origin}/storm-claim/ready?order_id=${encodeURIComponent(order.orderId)}&session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/storm-claim`,
    });
  } catch {
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }
  if (!session?.id || !session?.url) {
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }
  const attached = await store.attachSession(order.orderId, session.id);
  if (!attached) {
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }
  return {
    status: 200,
    json: {
      url: session.url,
      sessionId: session.id,
      orderId: order.orderId,
      amountCents: order.amountCents,
      currency: 'usd',
    },
  };
}

async function handleMockPay({ orderId, token }) {
  if (!isStormClaimEnabled()) return disabled();
  if (!mockPayAllowed()) {
    return {
      status: 403,
      json: {
        error: 'Practice payment is only available on a development computer.',
        code: 'mock_pay_refused',
      },
    };
  }
  const { store, order } = await authorize(orderId, token);
  if (!store) return storageDown();
  if (!order) return forbidden();
  if (order.status === 'paid') {
    return { status: 200, json: { paid: true, alreadyPaid: true, orderId, amountCents: order.amountCents } };
  }
  if (!order.photos || order.photos.length < 1) {
    return { status: 400, json: { error: 'Add at least one photo of the damage.', code: 'photos_required' } };
  }
  const unusable = await firstUnusablePhoto(order);
  if (unusable) return unusable;
  const sessionId = `mock_${randomId('pay').replace(/[^A-Za-z0-9]/g, '')}`;
  const paid = await store.markPaid(order.orderId, sessionId);
  if (!paid) return { status: 409, json: { error: 'Payment could not be recorded.', code: 'payment_mismatch' } };
  return {
    status: 200,
    json: { paid: true, orderId, amountCents: paid.amountCents, sessionId },
  };
}

async function pdfForOrder(order) {
  const report = buildStormReport(order.claim, order.photos || []);
  try {
    const rendered = await renderStormPdf(report);
    return { status: 200, bytes: rendered.bytes, pageCount: rendered.pageCount };
  } catch {
    return { status: 500, json: { error: 'The PDF could not be built.', code: 'pdf_failed' } };
  }
}

async function handleReport({ orderId, token, sessionId }) {
  if (!isStormClaimEnabled()) return disabled();
  const { store, order } = await authorize(orderId, token);
  if (!store) return storageDown();
  if (!order) return forbidden();
  if (order.status === 'paid') return pdfForOrder(order);

  const requested = typeof sessionId === 'string' ? sessionId.trim() : '';
  if (!requested || !/^[A-Za-z0-9_]+$/.test(requested) || requested.length > 120) {
    return { status: 402, json: { error: 'Payment is not complete.', code: 'payment_required' } };
  }
  if (requested.startsWith('mock_')) {
    return { status: 402, json: { error: 'Payment is not complete.', code: 'payment_required' } };
  }
  const stripe = gatewayOrError();
  if (stripe.error) return stripe.error;
  let session;
  try {
    session = await stripe.gateway.retrieveSession(requested);
  } catch {
    return { status: 502, json: { error: 'Payment could not be verified.', code: 'payment_verification_failed' } };
  }
  if (!sessionPaysOrder(order, session)) {
    return { status: 403, json: { error: 'This payment does not match this report.', code: 'payment_mismatch' } };
  }
  const paid = await store.markPaid(order.orderId, session.id);
  if (!paid) {
    return { status: 403, json: { error: 'This payment does not match this report.', code: 'payment_mismatch' } };
  }
  const fresh = await store.getOrder(order.orderId);
  return pdfForOrder(fresh);
}

async function handleCaption(body = {}) {
  if (!isStormClaimEnabled()) return disabled();
  const result = await suggestCaption(body);
  return { status: 200, json: result };
}

module.exports = {
  handleConfig,
  handleCreateOrder,
  handleAddPhoto,
  handleCheckout,
  handleMockPay,
  handleReport,
  handleCaption,
  handleOrderStatus,
  markStormOrderPaidFromSession,
  MAX_BASE64_CHARS,
};

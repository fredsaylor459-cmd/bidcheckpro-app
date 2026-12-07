'use strict';

const { FULFILLMENT_BLOCKERS } = require('./blockers');
const { getFulfillmentStore } = require('./store');
const { describeDatabaseUrl } = require('./database-url');
const { resolveBaseUrl } = require('./base-url');
const { getOffer } = require('./offers');
const { randomId, createAccessToken, hashAccessToken } = require('./tokens');
const { ruleBasedReview } = require('./review-rules');
const { checkBidArithmetic, compareBids } = require('./bid-math');
const { applyMissedItems } = require('./missed-items');
const { withWhere } = require('./cite');
const { reviewContract, reviewCompareContracts } = require('./contract-checks');
const { reviewLocalPrices } = require('./local-prices');
const { extractBidFile } = require('./bid-extract');
const { presentReview } = require('./report');
const { getModelClient } = require('./model-client');
const { getCheckoutGateway, constructWebhookEvent } = require('./stripe-gateway');
const { getEmailTransport, publicEmailDisabled } = require('./email');
const { buildReviewEmail } = require('./review-email');
const { markStormOrderPaidFromSession } = require('./storm-claim/handlers');

function retentionDeadline() {
  const raw = process.env.FULFILLMENT_RETENTION_DAYS;
  if (!raw) return null;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1) return null;
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function paymentMatches(session, bid) {
  if (!session || !bid || bid.consent !== true) return false;
  if (session.payment_status !== 'paid') return false;
  if (!bid.sessionId || session.id !== bid.sessionId) return false;
  if (session.metadata?.bidId !== bid.bidId) return false;
  if (session.metadata?.tier !== bid.tier) return false;
  if (Number(session.amount_total) !== Number(bid.amountCents)) return false;
  if (String(session.currency || '').toLowerCase() !== String(bid.currency || '').toLowerCase()) return false;
  return true;
}

function fulfillmentUnavailable() {
  const described = describeDatabaseUrl(process.env.FULFILLMENT_DATABASE_URL);
  if (!process.env.FULFILLMENT_DATABASE_URL) {
    return {
      status: 503,
      json: {
        error: 'FULFILLMENT_DATABASE_URL is not set. Set a postgres:// or postgresql:// URL for local Postgres or a hosted database such as Neon.',
        code: 'fulfillment_unconfigured',
        blockers: FULFILLMENT_BLOCKERS,
      },
    };
  }
  if (!described.ok) {
    return {
      status: 503,
      json: {
        error: described.error,
        code: 'fulfillment_database_invalid',
        blockers: FULFILLMENT_BLOCKERS,
      },
    };
  }
  return {
    status: 503,
    json: {
      error: 'Fulfillment storage is not available.',
      code: 'fulfillment_unconfigured',
      blockers: FULFILLMENT_BLOCKERS,
    },
  };
}

function unconfigured(code) {
  if (code === 'fulfillment_unconfigured') return fulfillmentUnavailable();
  return {
    status: 503,
    json: {
      error: 'Fulfillment is not configured.',
      code,
      blockers: FULFILLMENT_BLOCKERS,
    },
  };
}

function publicComparison(comparison) {
  if (!comparison || typeof comparison !== 'object') return undefined;
  const out = {};
  [
    'bidACents',
    'bidBCents',
    'bidASumCents',
    'bidBSumCents',
    'bidAStatedCents',
    'bidBStatedCents',
    'differenceCents',
    'adjustedACents',
    'adjustedBCents',
  ].forEach((key) => {
    if (comparison[key] == null) out[key] = null;
    else if (Number.isInteger(comparison[key])) out[key] = comparison[key];
  });
  ['addedToA', 'addedToB'].forEach((key) => {
    if (!Array.isArray(comparison[key])) return;
    out[key] = comparison[key].slice(0, 12).map((row) => ({
      label: typeof row.label === 'string' ? row.label.slice(0, 160) : '',
      cents: Number.isInteger(row.cents) ? row.cents : null,
      sourceLine: typeof row.sourceLine === 'string' ? row.sourceLine.slice(0, 180) : '',
    }));
  });
  ['unpricedOnA', 'unpricedOnB'].forEach((key) => {
    if (!Array.isArray(comparison[key])) return;
    out[key] = comparison[key].filter((item) => typeof item === 'string').slice(0, 12);
  });
  if (comparison.higher === 'a' || comparison.higher === 'b' || comparison.higher === 'tie') {
    out.higher = comparison.higher;
  }
  return out;
}

function applyPresented(review, presented) {
  Object.assign(review, presented);
  if (presented.paperwork === undefined) delete review.paperwork;
  if (presented.groups === undefined) delete review.groups;
  if (presented.terms === undefined) delete review.terms;
}

function publicReview(review) {
  if (!review || typeof review !== 'object') {
    return { summary: 'Review complete.', flags: [], questions: [] };
  }
  const result = {
    flags: Array.isArray(review.flags) ? review.flags : [],
    summary: typeof review.summary === 'string' ? review.summary : 'Review complete.',
    questions: Array.isArray(review.questions) ? review.questions : [],
    preview: review.preview === true,
    tier: review.tier,
    side: review.side,
  };
  if (review.arithmetic && typeof review.arithmetic === 'object') {
    result.arithmetic = {
      sumCents: Number.isInteger(review.arithmetic.sumCents) ? review.arithmetic.sumCents : null,
      statedCents: Number.isInteger(review.arithmetic.statedCents) ? review.arithmetic.statedCents : null,
      checkedTwice: review.arithmetic.checkedTwice === true,
    };
  }
  if (review.paperwork) result.paperwork = review.paperwork;
  if (review.terms && typeof review.terms === 'object') result.terms = review.terms;
  if (review.licenseLookup && typeof review.licenseLookup === 'object') result.licenseLookup = review.licenseLookup;
  if (review.localPrices && typeof review.localPrices === 'object') result.localPrices = review.localPrices;
  if (review.tally && typeof review.tally === 'object') result.tally = review.tally;
  if (review.groups && typeof review.groups === 'object') result.groups = review.groups;
  if (Number.isInteger(review.lockedCount)) result.lockedCount = review.lockedCount;
  if (Number.isInteger(review.paperworkCount)) result.paperworkCount = review.paperworkCount;
  const comparison = publicComparison(review.comparison);
  if (comparison) result.comparison = comparison;
  return result;
}

function citeFlags(flags, texts) {
  return flags.map((flag) => {
    if (flag.where) return flag;
    let cited = null;
    texts.forEach((text) => {
      if (cited) return;
      const next = withWhere(flag, text);
      if (next.where && next.where !== 'Not on any line of this bid.') cited = next;
    });
    return cited || withWhere(flag, texts[0] || '');
  });
}

function attachContract(review, texts, contract) {
  const questions = Array.isArray(review.questions) ? review.questions.slice() : [];
  contract.questions.forEach((question) => {
    if (!questions.includes(question)) questions.push(question);
  });
  review.questions = questions;
  review.flags = citeFlags([...(review.flags || []), ...contract.flags], texts);
  review.paperwork = contract.paperwork;
  review.terms = contract.terms;
  review.licenseLookup = contract.licenseLookup;
  return review;
}

async function reviewText({ bidText, side, thorough, zip, forceTrade }) {
  const math = checkBidArithmetic(bidText);
  const model = getModelClient();
  let review;
  if (!model) {
    review = ruleBasedReview(bidText, side, true);
  } else {
    try {
      const parsed = await model({ bidText, side, thorough });
      review = publicReview(parsed);
      review.flags = [...math.flags, ...(Array.isArray(review.flags) ? review.flags : [])];
      review.side = side === 'sending' ? 'sending' : 'receiving';
    } catch {
      review = ruleBasedReview(bidText, side, true);
    }
  }
  review.arithmetic = {
    sumCents: math.sumCents,
    statedCents: math.statedCents,
    checkedTwice: math.checkedTwice === true,
  };
  applyMissedItems(review, bidText, { thorough, side, forceTrade });
  attachContract(review, [bidText], reviewContract(bidText, { zip, side }));
  review.localPrices = await reviewLocalPrices({ zip, bidText });
  if (!thorough && typeof review.summary === 'string') {
    review.summary = review.summary.replace(
      'Full review complete. Check the flags and questions before you sign or send.',
      'Free preview. A paid review comes back after checkout.'
    );
  }
  const presented = presentReview(review, { thorough });
  applyPresented(review, presented);
  review.preview = !thorough;
  return review;
}

function savedZip(bid, extra) {
  const passed = typeof extra === 'string' ? extra.trim() : '';
  return passed || bid.jobZip || '';
}

function savedTrade(bid, extra) {
  if (extra === 'framing' || extra === 'newbuild') return extra;
  return bid.trade === 'framing' || bid.trade === 'newbuild' ? bid.trade : '';
}

async function reviewForBid(bid, extras = {}) {
  const zip = savedZip(bid, extras.zip);
  const forceTrade = savedTrade(bid, extras.forceTrade);
  if (bid.tier === 'compare') {
    const second = bid.secondBidText || '';
    const review = compareBids(bid.bidText, second, bid.side);
    attachContract(review, [bid.bidText, second], reviewCompareContracts(bid.bidText, second, { zip, side: bid.side }));
    const presented = presentReview(review, { thorough: true });
    Object.assign(review, presented);
    review.localPrices = await reviewLocalPrices({ zip, bidText: `${bid.bidText}\n${second}` });
    return publicReview({ ...review, preview: false, tier: 'compare', side: bid.side });
  }
  const review = await reviewText({
    bidText: bid.bidText,
    side: bid.side,
    thorough: true,
    zip,
    forceTrade,
  });
  const questions = Array.isArray(review.questions) ? review.questions.slice() : [];
  if (bid.tier === 'full') {
    questions.push(
      'How are change orders priced, and who signs them before the work starts?',
      'What is the draw schedule, and which work must be finished before each draw?'
    );
  }
  return publicReview({ ...review, questions, preview: false, tier: bid.tier, side: bid.side });
}

async function authorizePaidAccess({ accessToken, sessionId }) {
  if (!accessToken || !sessionId) {
    return { ok: false, status: 403, json: { paid: false, error: 'Access was not recognized.', code: 'forbidden' } };
  }
  const store = getFulfillmentStore();
  if (!store) return { ok: false, ...unconfigured('fulfillment_unconfigured') };
  const gateway = getCheckoutGateway();
  if (!gateway) return { ok: false, ...unconfigured('stripe_unconfigured') };

  const bid = await store.getBidByTokenHash(hashAccessToken(accessToken));
  if (!bid || bid.consent !== true) {
    return { ok: false, status: 403, json: { paid: false, error: 'Access was not recognized.', code: 'forbidden' } };
  }

  let session;
  try {
    session = await gateway.retrieveSession(sessionId);
  } catch {
    return {
      ok: false,
      status: 502,
      json: { paid: false, error: 'Payment could not be verified.', code: 'payment_verification_failed' },
    };
  }

  if (!session || session.id !== sessionId) {
    return { ok: false, status: 403, json: { paid: false, error: 'This payment does not match this bid.', code: 'forbidden' } };
  }
  if (session.payment_status !== 'paid') {
    return { ok: false, status: 402, json: { paid: false, error: 'Payment is not complete.', code: 'payment_required' } };
  }
  if (!paymentMatches(session, bid)) {
    return { ok: false, status: 403, json: { paid: false, error: 'This payment does not match this bid.', code: 'forbidden' } };
  }
  return { ok: true, bid, session };
}

async function handleCheckout(body = {}) {
  const offer = getOffer(body.tier);
  if (!offer) {
    return {
      status: 400,
      json: { error: 'This paid offer is not available.', code: 'offer_unavailable' },
    };
  }
  const bidText = typeof body.bidText === 'string' ? body.bidText : '';
  const secondBidText = typeof body.secondBidText === 'string' ? body.secondBidText : '';
  const side = body.side === 'sending' ? 'sending' : 'receiving';
  const consent = body.consent === true;
  const jobZip = typeof body.zip === 'string' && /^\d{5}(?:-\d{4})?$/.test(body.zip.trim())
    ? body.zip.trim().slice(0, 5)
    : null;
  const trade = body.trade === 'framing' || body.trade === 'newbuild' ? body.trade : null;

  if (!consent) {
    return {
      status: 400,
      json: { error: 'Consent is required before the bid is stored.', code: 'consent_required' },
    };
  }
  if (bidText.trim().length < 10) {
    return { status: 400, json: { error: 'Paste a bid with line items.', code: 'bid_required' } };
  }
  if (offer.requiresSecondBid && secondBidText.trim().length < 10) {
    return { status: 400, json: { error: 'Paste a second bid to compare.', code: 'second_bid_required' } };
  }

  const store = getFulfillmentStore();
  if (!store) return unconfigured('fulfillment_unconfigured');
  const { purgeExpiredRecords } = require('./retention');
  await purgeExpiredRecords();
  const gateway = getCheckoutGateway();
  if (!gateway) return unconfigured('stripe_unconfigured');
  const origin = resolveBaseUrl();
  if (!origin) {
    return {
      status: 503,
      json: {
        error: 'NEXT_PUBLIC_BASE_URL is not set to the public https origin. Localhost is not used in production.',
        code: 'base_url_unconfigured',
      },
    };
  }

  const bidId = randomId('bid');
  const accessToken = createAccessToken();
  await store.putBid({
    bidId,
    accessTokenHash: hashAccessToken(accessToken),
    bidText,
    secondBidText: offer.requiresSecondBid ? secondBidText : null,
    jobZip,
    trade,
    side,
    consent: true,
    consentAt: new Date().toISOString(),
    tier: offer.tier,
    amountCents: offer.amount,
    currency: offer.currency,
    retainUntil: retentionDeadline(),
  });

  let session;
  try {
    session = await gateway.createSession({
      bidId,
      tier: offer.tier,
      amount: offer.amount,
      currency: offer.currency,
      productName: offer.productName,
      successUrl: `${origin}/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${origin}/`,
    });
  } catch {
    await store.deleteBid(bidId);
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }

  if (!session?.id || !session?.url) {
    await store.deleteBid(bidId);
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }

  const attached = await store.attachSession(bidId, session.id);
  if (!attached) {
    await store.deleteBid(bidId);
    return { status: 502, json: { error: 'Checkout could not be started.', code: 'checkout_failed' } };
  }
  return { status: 200, json: { url: session.url, accessToken, bidId, sessionId: session.id } };
}

async function handleReview(body = {}) {
  const accessToken = typeof body.accessToken === 'string' ? body.accessToken : '';
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId : '';
  if (accessToken || sessionId) {
    const access = await authorizePaidAccess({ accessToken, sessionId });
    if (!access.ok) return { status: access.status, json: access.json };
    const review = await reviewForBid(access.bid, {
      zip: typeof body.zip === 'string' ? body.zip : '',
    });
    return { status: 200, json: review };
  }

  const bidText = typeof body.bidText === 'string' ? body.bidText : '';
  const side = body.side === 'sending' ? 'sending' : 'receiving';
  const consent = body.consent === true;
  const zip = typeof body.zip === 'string' ? body.zip : '';
  const forceTrade = body.trade === 'framing' || body.trade === 'newbuild' ? body.trade : '';
  if (bidText.trim().length < 10) {
    return { status: 400, json: { error: 'Paste a bid with line items.', code: 'bid_required' } };
  }

  if (getModelClient() && !consent) {
    return {
      status: 400,
      json: { error: 'Consent is required before the bid is sent for model review.', code: 'consent_required' },
    };
  }

  const review = await reviewText({ bidText, side, thorough: false, zip, forceTrade });
  return { status: 200, json: publicReview({ ...review, preview: true }) };
}

async function handleCompare(body = {}) {
  const bidText = typeof body.bidText === 'string' ? body.bidText : '';
  const secondBidText = typeof body.secondBidText === 'string' ? body.secondBidText : '';
  const side = body.side === 'sending' ? 'sending' : 'receiving';
  if (bidText.trim().length < 10 || secondBidText.trim().length < 10) {
    return { status: 400, json: { error: 'Paste two bids with line items.', code: 'bid_required' } };
  }
  const zip = typeof body.zip === 'string' ? body.zip : '';
  const review = compareBids(bidText, secondBidText, side);
  attachContract(review, [bidText, secondBidText], reviewCompareContracts(bidText, secondBidText, { zip, side }));
  const presented = presentReview(review, { thorough: false });
  applyPresented(review, presented);
  review.localPrices = await reviewLocalPrices({ zip, bidText: `${bidText}\n${secondBidText}` });
  return { status: 200, json: publicReview({ ...review, preview: true }) };
}

async function handleExtract(input = {}) {
  const result = await extractBidFile({
    bytes: input.bytes,
    filename: input.filename,
    mime: input.mime,
    consent: input.consent === true,
    pdfReader: input.pdfReader,
  });
  if (!result.ok) return { status: result.status, json: { error: result.error, code: result.code } };
  return { status: 200, json: { text: result.text, stored: false } };
}

async function handleVerifySession(body = {}) {
  const access = await authorizePaidAccess({
    accessToken: typeof body.accessToken === 'string' ? body.accessToken : '',
    sessionId: typeof body.sessionId === 'string' ? body.sessionId : '',
  });
  if (!access.ok) {
    const json = { ...access.json };
    delete json.email;
    return { status: access.status, json };
  }
  return { status: 200, json: { paid: true, tier: access.bid.tier } };
}

async function handleSendEmail() {
  return publicEmailDisabled();
}

function handleWebhookGet() {
  return { status: 405, json: { error: 'Method not allowed.', code: 'method_not_allowed' } };
}

async function handleWebhook(rawBody, signature) {
  if (!process.env.STRIPE_WEBHOOK_SECRET) {
    return {
      status: 500,
      json: {
        error: 'Webhook secret is not configured.',
        code: 'webhook_unconfigured',
        blockers: FULFILLMENT_BLOCKERS,
      },
    };
  }

  let event;
  try {
    event = constructWebhookEvent(rawBody, signature);
  } catch (error) {
    if (error.code === 'webhook_unconfigured') {
      return { status: 500, json: { error: 'Webhook secret is not configured.', code: 'webhook_unconfigured' } };
    }
    return { status: 400, json: { error: 'Invalid webhook signature.', code: 'invalid_signature' } };
  }

  if (!event?.id) {
    return { status: 400, json: { error: 'Webhook event is missing an id.', code: 'invalid_event' } };
  }
  if (event.type !== 'checkout.session.completed') {
    return { status: 200, json: { received: true, ignored: true } };
  }

  const store = getFulfillmentStore();
  if (!store) return { status: 500, json: fulfillmentUnavailable().json };

  const claim = await store.claimEvent(event.id);
  if (claim.action === 'ack') return { status: 200, json: { received: true, duplicate: true } };
  if (claim.action === 'busy') {
    return { status: 500, json: { error: 'Event is already being processed.', code: 'event_in_progress' } };
  }

  try {
    if (claim.emailSent || claim.deliveryStatus === 'sent') {
      await store.completeEvent(event.id, { emailSent: true });
      return { status: 200, json: { received: true, fulfilled: true, duplicate: true } };
    }

    const session = event.data?.object || {};
    if (session.metadata?.product === 'storm-claim') {
      const stormPaid = await markStormOrderPaidFromSession(session);
      if (!stormPaid.ok) {
        await store.completeEvent(event.id, { skipped: true, lastErrorCode: stormPaid.code });
        return { status: 200, json: { received: true, fulfilled: false, code: stormPaid.code } };
      }
      await store.completeEvent(event.id, { skipped: true });
      return { status: 200, json: { received: true, fulfilled: true, email: 'not_sent' } };
    }
    const bid = session.metadata?.bidId ? await store.getBid(session.metadata.bidId) : null;
    if (!paymentMatches(session, bid)) {
      await store.completeEvent(event.id, { skipped: true, lastErrorCode: 'payment_mismatch' });
      return { status: 200, json: { received: true, fulfilled: false, code: 'payment_mismatch' } };
    }

    const marked = await store.markPaid(bid.bidId, session.id);
    if (!marked) {
      await store.completeEvent(event.id, { skipped: true, lastErrorCode: 'payment_mismatch' });
      return { status: 200, json: { received: true, fulfilled: false, code: 'payment_mismatch' } };
    }

    const sessionClaim = await store.claimCheckoutSession(session.id, event.id);
    if (!sessionClaim || sessionClaim.action === 'duplicate') {
      await store.completeEvent(event.id, { skipped: true, lastErrorCode: 'session_already_fulfilled' });
      return { status: 200, json: { received: true, fulfilled: true, duplicate: true } };
    }

    const transport = getEmailTransport();
    if (!transport) {
      if (process.env.NODE_ENV === 'production') {
        const error = new Error('email_transport_unconfigured');
        error.code = 'email_transport_unconfigured';
        throw error;
      }
      await store.completeEvent(event.id, { skipped: true });
      return { status: 200, json: { received: true, fulfilled: true, email: 'disabled' } };
    }

    const recipient = session.customer_details?.email || session.customer_email || '';
    let message = marked.reviewEmail;
    if (!message) {
      const review = await reviewForBid(bid);
      message = await store.saveReviewEmail(bid.bidId, session.id, {
        ...buildReviewEmail({ review, tier: bid.tier }),
        from: transport.from,
      });
      if (!message) throw new Error('review_email_not_saved');
    }
    // Persist the rendered message and provider key before sending so retries
    // reuse both, even when the model would produce a different review.
    const idempotencyKey = claim.providerIdempotencyKey || `fulfillment:${event.id}`;
    const delivery = await store.beginDelivery(event.id, idempotencyKey);
    if (!delivery) throw new Error('delivery_not_started');
    if (delivery.deliveryStatus === 'sent') {
      await store.completeEvent(event.id, { emailSent: true });
      return { status: 200, json: { received: true, fulfilled: true, duplicate: true } };
    }
    try {
      await transport.send({
        to: recipient,
        ...message,
        idempotencyKey: delivery.providerIdempotencyKey,
      });
    } catch (error) {
      if (error && error.accepted) await store.markDeliveryUnacked(event.id);
      throw error;
    }
    await store.markEmailSent(event.id);
    await store.completeEvent(event.id, { emailSent: true });
    return { status: 200, json: { received: true, fulfilled: true } };
  } catch (error) {
    await store.failEvent(event.id, error.code || 'fulfillment_failed');
    let code = 'fulfillment_failed';
    if (error.code === 'email_transport_unconfigured') code = 'email_transport_unconfigured';
    if (error.accepted) code = 'delivery_unacked';
    return { status: 500, json: { error: 'Fulfillment failed and can be retried.', code } };
  }
}

module.exports = {
  handleCheckout,
  handleReview,
  handleCompare,
  handleExtract,
  handleVerifySession,
  handleSendEmail,
  handleWebhook,
  handleWebhookGet,
  resolveBaseUrl,
};

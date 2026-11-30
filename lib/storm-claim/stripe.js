'use strict';

const { stormAcceptsRealCards, stormKeyMode, stormLivePaymentsEnabled } = require('./flag');

function isLocalHostname(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

function paymentModeFromSessionId(sessionId) {
  const id = String(sessionId || '');
  if (id.startsWith('cs_live_')) return 'live';
  if (id.startsWith('mock_')) return 'mock';
  return 'test';
}

function stormStripeAllowed(env = process.env) {
  const mode = stormKeyMode(env);
  if (mode === 'test') return true;
  if (mode === 'live') return stormLivePaymentsEnabled(env);
  return false;
}

let testGateway = null;

function setStormCheckoutGatewayForTests(gateway) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Storm claim test gateway refused outside NODE_ENV=test');
  }
  testGateway = gateway;
}

function stripeClient(env = process.env) {
  if (!stormStripeAllowed(env)) {
    const error = new Error('Storm claim checkout accepts a Stripe test key only unless STORM_CLAIM_LIVE_PAYMENTS is on.');
    error.code = 'stripe_test_key_required';
    throw error;
  }
  if (env.STRIPE_MOCK_HOST && stormKeyMode(env) === 'live') {
    const error = new Error('A live Stripe key cannot be sent to a mock host.');
    error.code = 'stripe_mock_refused';
    throw error;
  }
  const Stripe = require('stripe');
  const options = { telemetry: false, maxNetworkRetries: 0 };
  if (env.STRIPE_MOCK_HOST) {
    if (!isLocalHostname(env.STRIPE_MOCK_HOST)) {
      const error = new Error('STRIPE_MOCK_HOST is only allowed for a local mock.');
      error.code = 'stripe_mock_refused';
      throw error;
    }
    options.host = env.STRIPE_MOCK_HOST;
    options.port = Number(env.STRIPE_MOCK_PORT || '12111');
    options.protocol = 'http';
  }
  return new Stripe(env.STRIPE_SECRET_KEY, options);
}

function createLiveStormGateway() {
  const stripe = stripeClient();
  return {
    async createSession(input) {
      const session = await stripe.checkout.sessions.create({
        payment_method_types: ['card'],
        mode: 'payment',
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: { name: 'Storm Claim Prep Report' },
              unit_amount: input.amountCents,
            },
            quantity: 1,
          },
        ],
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        metadata: {
          product: 'storm-claim',
          orderId: input.orderId,
        },
        payment_intent_data: {
          statement_descriptor_suffix: 'REPORT',
        },
      });
      return { id: session.id, url: session.url };
    },
    async retrieveSession(sessionId) {
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      return {
        id: session.id,
        payment_status: session.payment_status,
        amount_total: session.amount_total,
        currency: session.currency,
        metadata: {
          product: session.metadata?.product || '',
          orderId: session.metadata?.orderId || '',
        },
      };
    },
  };
}

function getStormCheckoutGateway() {
  if (process.env.NODE_ENV === 'test' && testGateway) return testGateway;
  if (!stormStripeAllowed()) return null;
  try {
    return createLiveStormGateway();
  } catch (error) {
    if (error.code === 'stripe_mock_refused' || error.code === 'stripe_test_key_required') throw error;
    return null;
  }
}

module.exports = {
  stormStripeAllowed,
  paymentModeFromSessionId,
  stormAcceptsRealCards,
  setStormCheckoutGatewayForTests,
  getStormCheckoutGateway,
  createLiveStormGateway,
};

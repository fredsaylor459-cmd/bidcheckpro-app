'use strict';

// Off unless the operator sets STORM_CLAIM_ENABLED. Production stays hidden
// until that variable is turned on. Merging this branch does not show the page.
function isStormClaimEnabled(env = process.env) {
  const raw = String(env.STORM_CLAIM_ENABLED || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

// Practice payment exists only on a dev server and in tests. Production refuses it.
function mockPayAllowed(env = process.env) {
  return env.NODE_ENV === 'development' || env.NODE_ENV === 'test';
}

function stormLivePaymentsEnabled(env = process.env) {
  const raw = String(env.STORM_CLAIM_LIVE_PAYMENTS || '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

function stormKeyMode(env = process.env) {
  const key = typeof env.STRIPE_SECRET_KEY === 'string' ? env.STRIPE_SECRET_KEY : '';
  if (key.startsWith('sk_live_')) return 'live';
  if (key.startsWith('sk_test_')) return 'test';
  return 'missing';
}

// Real cards only when Frederick turns the flag on AND the secret is a live key.
function stormAcceptsRealCards(env = process.env) {
  return stormLivePaymentsEnabled(env) && stormKeyMode(env) === 'live';
}

module.exports = {
  isStormClaimEnabled,
  mockPayAllowed,
  stormLivePaymentsEnabled,
  stormKeyMode,
  stormAcceptsRealCards,
};

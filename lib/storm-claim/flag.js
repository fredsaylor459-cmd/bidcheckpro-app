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

module.exports = { isStormClaimEnabled, mockPayAllowed };

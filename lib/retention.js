'use strict';

const { getFulfillmentStore } = require('./store');
const { getStormClaimStore } = require('./storm-claim/store');

// Deletes bid text and storm-claim orders whose retain_until has passed.
// When FULFILLMENT_RETENTION_DAYS is unset, retain_until is null and nothing is deleted.
async function purgeExpiredRecords(now = new Date()) {
  const result = { bids: 0, storm: 0 };
  const bids = getFulfillmentStore();
  if (bids && typeof bids.purgeExpiredBids === 'function') {
    result.bids = await bids.purgeExpiredBids(now);
  }
  const storm = getStormClaimStore();
  if (storm && typeof storm.purgeExpired === 'function') {
    result.storm = await storm.purgeExpired(now);
  }
  return result;
}

module.exports = { purgeExpiredRecords };

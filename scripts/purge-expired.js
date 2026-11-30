'use strict';

// Deletes expired bid text and storm-claim orders.
// Requires FULFILLMENT_DATABASE_URL. Does nothing to rows whose retain_until is null.
// Set FULFILLMENT_RETENTION_DAYS before new orders are saved if you want a deadline.

const { purgeExpiredRecords } = require('../lib/retention');

purgeExpiredRecords()
  .then((result) => {
    console.log(`Removed ${result.bids} expired bid${result.bids === 1 ? '' : 's'} and ${result.storm} expired storm report${result.storm === 1 ? '' : 's'}.`);
  })
  .catch((error) => {
    console.error(error.message);
    process.exit(1);
  });

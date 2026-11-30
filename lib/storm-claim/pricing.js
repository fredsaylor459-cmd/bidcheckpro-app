'use strict';

const LAUNCH_LIMIT = 10;
const LAUNCH_AMOUNT_CENTS = 1900;
const REGULAR_AMOUNT_CENTS = 4900;
const LAUNCH_HOLD_MS = 24 * 60 * 60 * 1000;

function priceForSlot(slotsUsed) {
  const used = Number(slotsUsed) || 0;
  const launchPrice = used < LAUNCH_LIMIT;
  return {
    amountCents: launchPrice ? LAUNCH_AMOUNT_CENTS : REGULAR_AMOUNT_CENTS,
    currency: 'usd',
    launchPrice,
    launchRemaining: Math.max(0, LAUNCH_LIMIT - used),
    launchLimit: LAUNCH_LIMIT,
    regularAmountCents: REGULAR_AMOUNT_CENTS,
    launchAmountCents: LAUNCH_AMOUNT_CENTS,
  };
}

function countLaunchSlots({ paidLaunch = 0, orders = [], at = new Date() }) {
  const nowMs = at.getTime();
  let reserved = 0;
  for (const order of orders) {
    if (!order || order.launchSlot !== true || order.status !== 'open') continue;
    if (!order.reservedUntil) continue;
    if (new Date(order.reservedUntil).getTime() > nowMs) reserved += 1;
  }
  return paidLaunch + reserved;
}

// liveOnly counts real card charges and open live reservations.
// Test and practice payments stay out of that count.
// paidAlready is the durable tally. Retention may delete the order rows;
// that tally must not fall when the rows go away.
function launchSlotsUsed(orders, at = new Date(), liveOnly = false, paidAlready = null) {
  let paid = 0;
  const open = [];
  for (const order of orders) {
    if (!order || order.launchSlot !== true) continue;
    if (order.status === 'paid') {
      if (paidAlready == null && (!liveOnly || order.paymentMode === 'live')) paid += 1;
    } else if (!liveOnly || order.checkoutMode === 'live') {
      open.push(order);
    }
  }
  if (paidAlready != null) paid = paidAlready;
  return countLaunchSlots({ paidLaunch: paid, orders: open, at });
}

module.exports = {
  LAUNCH_LIMIT,
  LAUNCH_AMOUNT_CENTS,
  REGULAR_AMOUNT_CENTS,
  LAUNCH_HOLD_MS,
  priceForSlot,
  countLaunchSlots,
  launchSlotsUsed,
};

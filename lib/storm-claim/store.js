'use strict';

const { describeDatabaseUrl } = require('../database-url');
const { LAUNCH_HOLD_MS, launchSlotsUsed, priceForSlot } = require('./pricing');
const { paymentModeFromSessionId } = require('./stripe');

function retentionDeadline(now) {
  const raw = process.env.FULFILLMENT_RETENTION_DAYS;
  if (!raw) return null;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1) return null;
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

function toPublicOrder(order) {
  if (!order) return null;
  const photoCount = order.photoCount != null
    ? order.photoCount
    : (Array.isArray(order.photos) ? order.photos.length : 0);
  return {
    orderId: order.orderId,
    status: order.status,
    amountCents: order.amountCents,
    currency: order.currency,
    launchPrice: order.launchSlot === true,
    photoCount,
    sessionId: order.sessionId || null,
    paidAt: order.paidAt || null,
  };
}

function createMemoryStormStore({ now = () => new Date() } = {}) {
  const orders = new Map();
  const byToken = new Map();
  let paidLaunch = 0;
  let paidLiveLaunch = 0;

  function slotsUsed(at, liveOnly = false) {
    return launchSlotsUsed(
      [...orders.values()],
      at,
      liveOnly,
      liveOnly ? paidLiveLaunch : paidLaunch
    );
  }

  return {
    adapter: 'memory',
    async quote(at = now(), options = {}) {
      return priceForSlot(slotsUsed(at, options.liveOnly === true));
    },
    async createOrder(record) {
      const at = now();
      const checkoutMode = record.checkoutMode === 'live' ? 'live' : 'test';
      const quote = priceForSlot(slotsUsed(at, checkoutMode === 'live'));
      const order = {
        orderId: record.orderId,
        accessTokenHash: record.accessTokenHash,
        status: 'open',
        amountCents: quote.amountCents,
        currency: 'usd',
        launchSlot: quote.launchPrice,
        checkoutMode,
        paymentMode: null,
        sessionId: null,
        claim: record.claim,
        photos: [],
        reservedUntil: new Date(at.getTime() + LAUNCH_HOLD_MS).toISOString(),
        retainUntil: retentionDeadline(at),
        createdAt: at.toISOString(),
        paidAt: null,
      };
      orders.set(order.orderId, order);
      byToken.set(order.accessTokenHash, order.orderId);
      return toPublicOrder(order);
    },
    async getOrder(orderId) {
      return orders.get(orderId) || null;
    },
    async getOrderByTokenHash(hash) {
      const orderId = byToken.get(hash);
      if (!orderId) return null;
      return orders.get(orderId) || null;
    },
    async addPhoto(orderId, photo) {
      const order = orders.get(orderId);
      if (!order) return { ok: false, code: 'forbidden' };
      if (order.status !== 'open') return { ok: false, code: 'order_closed' };
      if (order.photos.length >= 20) return { ok: false, code: 'photo_limit' };
      order.photos.push(photo);
      return { ok: true, photoCount: order.photos.length };
    },
    async attachSession(orderId, sessionId) {
      const order = orders.get(orderId);
      if (!order || order.status !== 'open') return null;
      if (order.sessionId && order.sessionId !== sessionId) return null;
      for (const other of orders.values()) {
        if (other.sessionId === sessionId && other.orderId !== orderId) return null;
      }
      order.sessionId = sessionId;
      return toPublicOrder(order);
    },
    async markPaid(orderId, sessionId) {
      const order = orders.get(orderId);
      if (!order) return null;
      if (order.sessionId && sessionId && order.sessionId !== sessionId) return null;
      if (order.status === 'paid') return toPublicOrder(order);
      order.status = 'paid';
      order.sessionId = sessionId || order.sessionId;
      order.paymentMode = order.paymentMode || paymentModeFromSessionId(order.sessionId);
      order.paidAt = now().toISOString();
      if (order.launchSlot) {
        paidLaunch += 1;
        if (order.paymentMode === 'live') paidLiveLaunch += 1;
      }
      return toPublicOrder(order);
    },
    async purgeExpired(at = now()) {
      let removed = 0;
      for (const [orderId, order] of orders) {
        if (order.retainUntil && new Date(order.retainUntil).getTime() <= at.getTime()) {
          orders.delete(orderId);
          byToken.delete(order.accessTokenHash);
          removed += 1;
        }
      }
      return removed;
    },
    paidLaunchCount() {
      return paidLaunch;
    },
    async resetForTests() {
      orders.clear();
      byToken.clear();
      paidLaunch = 0;
      paidLiveLaunch = 0;
    },
  };
}

let testStore = null;
let pgSingleton = null;
let pgSingletonUrl = null;
let fileSingleton = null;

function setStormClaimStoreForTests(store) {
  if (process.env.NODE_ENV !== 'test') {
    throw new Error('Storm claim test store refused outside NODE_ENV=test');
  }
  testStore = store;
}

function getStormClaimStore() {
  if (process.env.NODE_ENV === 'test' && testStore) return testStore;
  const url = process.env.FULFILLMENT_DATABASE_URL;
  const described = describeDatabaseUrl(url);
  if (described.ok) {
    if (!pgSingleton || pgSingletonUrl !== url) {
      const { createPostgresStormStore } = require('./postgres-store');
      pgSingleton = createPostgresStormStore({ connectionString: url });
      pgSingletonUrl = url;
    }
    return pgSingleton;
  }
  if (process.env.NODE_ENV === 'development') {
    if (!fileSingleton) {
      const { createFileStormStore } = require('./file-store');
      fileSingleton = createFileStormStore();
    }
    return fileSingleton;
  }
  return null;
}

module.exports = {
  toPublicOrder,
  retentionDeadline,
  createMemoryStormStore,
  setStormClaimStoreForTests,
  getStormClaimStore,
};

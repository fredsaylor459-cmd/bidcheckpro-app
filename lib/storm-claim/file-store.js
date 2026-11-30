'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { LAUNCH_HOLD_MS, launchSlotsUsed, priceForSlot } = require('./pricing');
const { paymentModeFromSessionId } = require('./stripe');
const { retentionDeadline, toPublicOrder } = require('./store');

function createFileStormStore({ dir = path.join(os.tmpdir(), 'bidcheckpro-storm-claims'), now = () => new Date() } = {}) {
  let chain = Promise.resolve();

  function lock(fn) {
    const run = chain.then(fn, fn);
    chain = run.then(() => {}, () => {});
    return run;
  }

  function readState() {
    const file = path.join(dir, 'orders.json');
    if (!fs.existsSync(file)) return { paidLaunch: 0, paidLiveLaunch: 0, orders: [] };
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return {
      paidLaunch: parsed.paidLaunch || 0,
      paidLiveLaunch: parsed.paidLiveLaunch || 0,
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    };
  }

  function writeState(state) {
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'orders.json');
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, file);
  }

  function hydrate(order) {
    if (!order) return null;
    const photos = (order.photos || []).map((photo) => {
      const file = path.join(dir, order.orderId, photo.photoId);
      return {
        ...photo,
        bytes: fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0),
      };
    });
    return { ...order, photos };
  }

  function persistPhoto(orderId, photo) {
    const folder = path.join(dir, orderId);
    fs.mkdirSync(folder, { recursive: true });
    fs.writeFileSync(path.join(folder, photo.photoId), photo.bytes);
  }

  return {
    adapter: 'file',
    dir,
    quote(at = now(), options = {}) {
      return lock(async () => {
        const state = readState();
        const liveOnly = options.liveOnly === true;
        return priceForSlot(launchSlotsUsed(
          state.orders,
          at,
          liveOnly,
          liveOnly ? state.paidLiveLaunch : state.paidLaunch
        ));
      });
    },
    createOrder(record) {
      return lock(async () => {
        const at = now();
        const state = readState();
        const checkoutMode = record.checkoutMode === 'live' ? 'live' : 'test';
        const liveOnly = checkoutMode === 'live';
        const quote = priceForSlot(launchSlotsUsed(
          state.orders,
          at,
          liveOnly,
          liveOnly ? state.paidLiveLaunch : state.paidLaunch
        ));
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
        state.orders.push(order);
        writeState(state);
        return toPublicOrder(order);
      });
    },
    getOrder(orderId) {
      return lock(async () => {
        const state = readState();
        return hydrate(state.orders.find((order) => order.orderId === orderId) || null);
      });
    },
    getOrderByTokenHash(hash) {
      return lock(async () => {
        const state = readState();
        return hydrate(state.orders.find((order) => order.accessTokenHash === hash) || null);
      });
    },
    addPhoto(orderId, photo) {
      return lock(async () => {
        const state = readState();
        const order = state.orders.find((item) => item.orderId === orderId);
        if (!order) return { ok: false, code: 'forbidden' };
        if (order.status !== 'open') return { ok: false, code: 'order_closed' };
        if (order.photos.length >= 20) return { ok: false, code: 'photo_limit' };
        persistPhoto(orderId, photo);
        order.photos.push({
          photoId: photo.photoId,
          filename: photo.filename,
          contentType: photo.contentType,
          caption: photo.caption,
          location: photo.location,
          notes: photo.notes,
        });
        writeState(state);
        return { ok: true, photoCount: order.photos.length };
      });
    },
    attachSession(orderId, sessionId) {
      return lock(async () => {
        const state = readState();
        const order = state.orders.find((item) => item.orderId === orderId);
        if (!order || order.status !== 'open') return null;
        if (order.sessionId && order.sessionId !== sessionId) return null;
        if (state.orders.some((other) => other.sessionId === sessionId && other.orderId !== orderId)) return null;
        order.sessionId = sessionId;
        writeState(state);
        return toPublicOrder(order);
      });
    },
    markPaid(orderId, sessionId) {
      return lock(async () => {
        const state = readState();
        const order = state.orders.find((item) => item.orderId === orderId);
        if (!order) return null;
        if (order.sessionId && sessionId && order.sessionId !== sessionId) return null;
        if (order.status !== 'paid') {
          order.status = 'paid';
          order.sessionId = sessionId || order.sessionId;
          order.paymentMode = order.paymentMode || paymentModeFromSessionId(order.sessionId);
          order.paidAt = now().toISOString();
          if (order.launchSlot) {
            state.paidLaunch += 1;
            if (order.paymentMode === 'live') state.paidLiveLaunch += 1;
          }
          writeState(state);
        }
        return toPublicOrder(order);
      });
    },
    purgeExpired(at = now()) {
      return lock(async () => {
        const state = readState();
        const keep = [];
        let removed = 0;
        for (const order of state.orders) {
          if (order.retainUntil && new Date(order.retainUntil).getTime() <= at.getTime()) {
            fs.rmSync(path.join(dir, order.orderId), { recursive: true, force: true });
            removed += 1;
          } else {
            keep.push(order);
          }
        }
        state.orders = keep;
        writeState(state);
        return removed;
      });
    },
    async resetForTests() {
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

module.exports = { createFileStormStore };

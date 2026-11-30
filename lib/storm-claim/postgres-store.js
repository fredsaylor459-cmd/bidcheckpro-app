'use strict';

const { Pool } = require('pg');
const { describeDatabaseUrl, postgresSsl } = require('../database-url');
const { LAUNCH_HOLD_MS, priceForSlot } = require('./pricing');
const { paymentModeFromSessionId } = require('./stripe');
const { retentionDeadline, toPublicOrder } = require('./store');

function mapOrder(row, photos = []) {
  if (!row) return null;
  return {
    orderId: row.order_id,
    accessTokenHash: row.access_token_hash,
    status: row.status,
    amountCents: row.amount_cents,
    currency: row.currency,
    launchSlot: row.launch_slot === true,
    checkoutMode: row.checkout_mode || 'test',
    paymentMode: row.payment_mode || null,
    sessionId: row.session_id,
    claim: row.claim,
    photos,
    reservedUntil: row.reserved_until,
    retainUntil: row.retain_until,
    createdAt: row.created_at,
    paidAt: row.paid_at,
    photoCount: photos.length || Number(row.photo_count || 0),
  };
}

function mapPhoto(row) {
  return {
    photoId: row.photo_id,
    filename: row.filename,
    contentType: row.content_type,
    caption: row.caption || '',
    location: row.location_note || '',
    notes: row.notes || '',
    bytes: row.bytes ? Buffer.from(row.bytes) : Buffer.alloc(0),
  };
}

function createPostgresStormStore({ connectionString, now = () => new Date() } = {}) {
  const described = describeDatabaseUrl(connectionString);
  if (!described.ok) throw new Error(described.error);
  const poolConfig = { connectionString, max: 4 };
  const ssl = postgresSsl(described);
  if (ssl) poolConfig.ssl = ssl;
  const pool = new Pool(poolConfig);

  async function withClient(fn) {
    const client = await pool.connect();
    try {
      return await fn(client);
    } finally {
      client.release();
    }
  }

  async function loadPhotos(orderId, client = pool) {
    const result = await client.query(
      `SELECT photo_id, filename, content_type, caption, location_note, notes, bytes
       FROM storm_claim_photos WHERE order_id = $1 ORDER BY position`,
      [orderId]
    );
    return result.rows.map(mapPhoto);
  }

  return {
    adapter: 'postgres',
    async quote(at = now(), options = {}) {
      const liveOnly = options.liveOnly === true;
      const result = await pool.query(
        liveOnly
          ? `SELECT
               (SELECT live_paid_count FROM storm_claim_launch WHERE id = 1) AS paid,
               (SELECT count(*)::int FROM storm_claim_orders
                 WHERE launch_slot AND status = 'open' AND checkout_mode = 'live' AND reserved_until > $1) AS reserved`
          : `SELECT
               (SELECT paid_count FROM storm_claim_launch WHERE id = 1) AS paid,
               (SELECT count(*)::int FROM storm_claim_orders
                 WHERE launch_slot AND status = 'open' AND reserved_until > $1) AS reserved`,
        [at.toISOString()]
      );
      const row = result.rows[0];
      return priceForSlot(Number(row.paid || 0) + Number(row.reserved || 0));
    },
    async createOrder(record) {
      return withClient(async (client) => {
        const at = now();
        await client.query('BEGIN');
        try {
          const checkoutMode = record.checkoutMode === 'live' ? 'live' : 'test';
          const locked = await client.query(
            'SELECT paid_count, live_paid_count FROM storm_claim_launch WHERE id = 1 FOR UPDATE'
          );
          const reserved = await client.query(
            checkoutMode === 'live'
              ? `SELECT count(*)::int AS reserved FROM storm_claim_orders
                 WHERE launch_slot AND status = 'open' AND checkout_mode = 'live' AND reserved_until > $1`
              : `SELECT count(*)::int AS reserved FROM storm_claim_orders
                 WHERE launch_slot AND status = 'open' AND reserved_until > $1`,
            [at.toISOString()]
          );
          const paid = checkoutMode === 'live'
            ? Number(locked.rows[0].live_paid_count || 0)
            : Number(locked.rows[0].paid_count || 0);
          reserved.rows[0].paid = paid;
          const quote = priceForSlot(Number(reserved.rows[0].paid || 0) + Number(reserved.rows[0].reserved || 0));
          const inserted = await client.query(
            `INSERT INTO storm_claim_orders (
               order_id, access_token_hash, status, amount_cents, currency, launch_slot,
               checkout_mode, claim, reserved_until, retain_until
             ) VALUES ($1,$2,'open',$3,'usd',$4,$5,$6::jsonb,$7,$8)
             RETURNING *`,
            [
              record.orderId,
              record.accessTokenHash,
              quote.amountCents,
              quote.launchPrice,
              checkoutMode,
              record.claim,
              new Date(at.getTime() + LAUNCH_HOLD_MS).toISOString(),
              retentionDeadline(at),
            ]
          );
          await client.query('COMMIT');
          return toPublicOrder(mapOrder(inserted.rows[0], []));
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
    },
    async getOrder(orderId) {
      const result = await pool.query('SELECT * FROM storm_claim_orders WHERE order_id = $1', [orderId]);
      if (!result.rows[0]) return null;
      return mapOrder(result.rows[0], await loadPhotos(orderId));
    },
    async getOrderByTokenHash(hash) {
      const result = await pool.query(
        'SELECT * FROM storm_claim_orders WHERE access_token_hash = $1',
        [hash]
      );
      if (!result.rows[0]) return null;
      const row = result.rows[0];
      return mapOrder(row, await loadPhotos(row.order_id));
    },
    async addPhoto(orderId, photo) {
      return withClient(async (client) => {
        await client.query('BEGIN');
        try {
          const locked = await client.query(
            'SELECT status FROM storm_claim_orders WHERE order_id = $1 FOR UPDATE',
            [orderId]
          );
          if (!locked.rows[0]) {
            await client.query('ROLLBACK');
            return { ok: false, code: 'forbidden' };
          }
          if (locked.rows[0].status !== 'open') {
            await client.query('ROLLBACK');
            return { ok: false, code: 'order_closed' };
          }
          const count = await client.query(
            'SELECT count(*)::int AS n FROM storm_claim_photos WHERE order_id = $1',
            [orderId]
          );
          if (count.rows[0].n >= 20) {
            await client.query('ROLLBACK');
            return { ok: false, code: 'photo_limit' };
          }
          await client.query(
            `INSERT INTO storm_claim_photos (
               photo_id, order_id, position, filename, content_type, caption, location_note, notes, bytes
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            [
              photo.photoId,
              orderId,
              count.rows[0].n,
              photo.filename,
              photo.contentType,
              photo.caption,
              photo.location,
              photo.notes,
              photo.bytes,
            ]
          );
          await client.query('COMMIT');
          return { ok: true, photoCount: count.rows[0].n + 1 };
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
    },
    async attachSession(orderId, sessionId) {
      const result = await pool.query(
        `UPDATE storm_claim_orders
         SET session_id = $2
         WHERE order_id = $1
           AND status = 'open'
           AND (session_id IS NULL OR session_id = $2)
           AND NOT EXISTS (
             SELECT 1 FROM storm_claim_orders existing
             WHERE existing.session_id = $2 AND existing.order_id <> $1
           )
         RETURNING *`,
        [orderId, sessionId]
      );
      return result.rows[0] ? toPublicOrder(mapOrder(result.rows[0])) : null;
    },
    async markPaid(orderId, sessionId) {
      return withClient(async (client) => {
        await client.query('BEGIN');
        try {
          const locked = await client.query(
            'SELECT * FROM storm_claim_orders WHERE order_id = $1 FOR UPDATE',
            [orderId]
          );
          const row = locked.rows[0];
          if (!row) {
            await client.query('ROLLBACK');
            return null;
          }
          if (row.session_id && sessionId && row.session_id !== sessionId) {
            await client.query('ROLLBACK');
            return null;
          }
          if (row.status === 'paid') {
            await client.query('COMMIT');
            return toPublicOrder(mapOrder(row));
          }
          const updated = await client.query(
            `UPDATE storm_claim_orders
             SET status = 'paid',
                 session_id = COALESCE($2, session_id),
                 payment_mode = COALESCE(payment_mode, $3),
                 paid_at = now()
             WHERE order_id = $1
             RETURNING *`,
            [orderId, sessionId, paymentModeFromSessionId(sessionId)]
          );
          if (row.launch_slot) {
            await client.query(
              `UPDATE storm_claim_launch
               SET paid_count = paid_count + 1,
                   live_paid_count = live_paid_count + CASE WHEN $1 = 'live' THEN 1 ELSE 0 END
               WHERE id = 1`,
              [paymentModeFromSessionId(sessionId)]
            );
          }
          await client.query('COMMIT');
          return toPublicOrder(mapOrder(updated.rows[0]));
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      });
    },
    async purgeExpired(at = now()) {
      const result = await pool.query(
        `DELETE FROM storm_claim_orders
         WHERE retain_until IS NOT NULL AND retain_until <= $1
         RETURNING order_id`,
        [at.toISOString()]
      );
      return result.rowCount;
    },
    async resetForTests() {
      if (process.env.NODE_ENV !== 'test') {
        throw new Error('Refusing to reset storm claim orders outside tests');
      }
      await pool.query('DELETE FROM storm_claim_photos');
      await pool.query('DELETE FROM storm_claim_orders');
      await pool.query('UPDATE storm_claim_launch SET paid_count = 0, live_paid_count = 0 WHERE id = 1');
    },
    async close() {
      await pool.end();
    },
  };
}

module.exports = { createPostgresStormStore };

-- Separate practice and test payments from real card charges.
-- live_paid_count keeps the $19 tally after retention deletes the order rows.

ALTER TABLE storm_claim_orders
  ADD COLUMN checkout_mode text NOT NULL DEFAULT 'test',
  ADD COLUMN payment_mode text;

ALTER TABLE storm_claim_orders
  ADD CONSTRAINT storm_claim_orders_checkout_mode_chk
  CHECK (checkout_mode IN ('test', 'live'));

ALTER TABLE storm_claim_orders
  ADD CONSTRAINT storm_claim_orders_payment_mode_chk
  CHECK (payment_mode IS NULL OR payment_mode IN ('test', 'live', 'mock'));

ALTER TABLE storm_claim_launch
  ADD COLUMN live_paid_count integer NOT NULL DEFAULT 0 CHECK (live_paid_count >= 0);

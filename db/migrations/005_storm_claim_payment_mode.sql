-- Separate practice and test payments from real card charges.
-- Live launch pricing counts payment_mode = 'live' only.

ALTER TABLE storm_claim_orders
  ADD COLUMN checkout_mode text NOT NULL DEFAULT 'test',
  ADD COLUMN payment_mode text;

ALTER TABLE storm_claim_orders
  ADD CONSTRAINT storm_claim_orders_checkout_mode_chk
  CHECK (checkout_mode IN ('test', 'live'));

ALTER TABLE storm_claim_orders
  ADD CONSTRAINT storm_claim_orders_payment_mode_chk
  CHECK (payment_mode IS NULL OR payment_mode IN ('test', 'live', 'mock'));

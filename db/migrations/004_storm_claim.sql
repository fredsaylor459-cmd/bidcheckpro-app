-- Storm Claim Prep orders. Separate from bid fulfillment.
-- Launch price slots are reserved on unpaid orders until reserved_until,
-- then counted in storm_claim_launch.paid_count when the order is paid.
-- Photos and the homeowner's form stay with the order. Buyer email is not stored.

CREATE TABLE storm_claim_launch (
  id integer PRIMARY KEY CHECK (id = 1),
  paid_count integer NOT NULL DEFAULT 0 CHECK (paid_count >= 0)
);

INSERT INTO storm_claim_launch (id, paid_count) VALUES (1, 0);

CREATE TABLE storm_claim_orders (
  order_id text PRIMARY KEY,
  access_token_hash text NOT NULL UNIQUE,
  status text NOT NULL CHECK (status IN ('open', 'paid')),
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  currency text NOT NULL,
  launch_slot boolean NOT NULL,
  session_id text UNIQUE,
  claim jsonb NOT NULL,
  reserved_until timestamptz,
  retain_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);

CREATE INDEX storm_claim_orders_launch_open_idx
  ON storm_claim_orders (reserved_until)
  WHERE launch_slot AND status = 'open';

CREATE TABLE storm_claim_photos (
  photo_id text PRIMARY KEY,
  order_id text NOT NULL REFERENCES storm_claim_orders (order_id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0 AND position < 20),
  filename text NOT NULL,
  content_type text NOT NULL,
  caption text NOT NULL DEFAULT '',
  location_note text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  bytes bytea NOT NULL,
  UNIQUE (order_id, position)
);

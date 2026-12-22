-- Local preparation. Source contract: schema.zmodel Item and StockAdjustment.
BEGIN;
ALTER TABLE items ADD COLUMN adjusted_qty integer NOT NULL DEFAULT 0;

CREATE TABLE stock_adjustments (
  id text PRIMARY KEY,
  company_id text NOT NULL,
  request_key text NOT NULL,
  created_by text NOT NULL,
  item_id text NOT NULL,
  delta integer NOT NULL CHECK (delta <> 0),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 250),
  before_qty integer NOT NULL,
  after_qty integer NOT NULL,
  item_snapshot jsonb NOT NULL,
  created_at timestamptz(3) NOT NULL DEFAULT now(),
  UNIQUE (company_id, request_key),
  CHECK (after_qty::bigint = before_qty::bigint + delta),
  CHECK (delta > 0 OR after_qty >= 0)
);
CREATE INDEX stock_adjustments_company_id_created_at_idx ON stock_adjustments(company_id, created_at);
COMMIT;

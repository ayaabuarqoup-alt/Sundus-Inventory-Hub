-- Additive receipt metadata. sales_orders remains the canonical sales line table.
CREATE TABLE IF NOT EXISTS sundus_walkin_receipts (
  id uuid PRIMARY KEY,
  actor uuid NOT NULL REFERENCES sundus_auth_accounts(id),
  employee_id integer NOT NULL REFERENCES app_users(user_id),
  store_id integer NOT NULL REFERENCES stores(store_id),
  employee_name text NOT NULL,
  store_name text NOT NULL,
  fingerprint text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  total_cents bigint NOT NULL CHECK (total_cents >= 0)
);
CREATE INDEX IF NOT EXISTS sundus_walkin_branch_time ON sundus_walkin_receipts(store_id,created_at DESC);
CREATE TABLE IF NOT EXISTS sundus_walkin_lines (
  order_id integer PRIMARY KEY REFERENCES sales_orders(order_id),
  receipt_id uuid NOT NULL REFERENCES sundus_walkin_receipts(id),
  product_name text NOT NULL,
  product_code text NOT NULL,
  unit_cents bigint NOT NULL CHECK (unit_cents >= 0)
);
CREATE INDEX IF NOT EXISTS sundus_walkin_receipt_lines ON sundus_walkin_lines(receipt_id);

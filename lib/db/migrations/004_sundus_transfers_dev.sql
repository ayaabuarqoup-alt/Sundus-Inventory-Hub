-- Additive development migration; preserve the supplied schema/seed.
CREATE TABLE IF NOT EXISTS sundus_transfers (
  id uuid PRIMARY KEY,
  transfer_type text NOT NULL CHECK (transfer_type IN ('permanent','loan')),
  source_store_id integer NOT NULL REFERENCES stores(store_id),
  destination_store_id integer NOT NULL REFERENCES stores(store_id),
  reason text NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 1000),
  return_date date,
  status text NOT NULL DEFAULT 'PendingApproval' CHECK (status IN
    ('PendingApproval','Approved','Rejected','Cancelled','InTransit','PartiallyReceived','Received','ReturnDue','ReturnInTransit','PartiallyReturned','Returned')),
  version integer NOT NULL DEFAULT 0 CHECK (version >= 0),
  created_by uuid NOT NULL REFERENCES sundus_auth_accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (source_store_id <> destination_store_id),
  CHECK ((transfer_type='loan' AND return_date IS NOT NULL) OR (transfer_type='permanent' AND return_date IS NULL))
);
CREATE TABLE IF NOT EXISTS sundus_transfer_lines (
  transfer_id uuid NOT NULL REFERENCES sundus_transfers(id),
  item_id integer NOT NULL REFERENCES items(item_id),
  product_name text NOT NULL,
  product_code text NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  dispatched integer NOT NULL DEFAULT 0,
  received integer NOT NULL DEFAULT 0,
  return_dispatched integer NOT NULL DEFAULT 0,
  returned integer NOT NULL DEFAULT 0,
  PRIMARY KEY (transfer_id,item_id),
  CHECK (0 <= returned AND returned <= return_dispatched AND return_dispatched <= received
    AND received <= dispatched AND dispatched <= quantity)
);
CREATE TABLE IF NOT EXISTS sundus_transfer_events (
  id bigserial PRIMARY KEY,
  transfer_id uuid NOT NULL REFERENCES sundus_transfers(id),
  actor_id uuid NOT NULL REFERENCES sundus_auth_accounts(id),
  actor_name text NOT NULL,
  action text NOT NULL,
  note text NOT NULL DEFAULT '',
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sundus_transfer_source ON sundus_transfers(source_store_id,status);
CREATE INDEX IF NOT EXISTS sundus_transfer_destination ON sundus_transfers(destination_store_id,status);
CREATE INDEX IF NOT EXISTS sundus_transfer_audit ON sundus_transfer_events(transfer_id,id);

-- Approved, undispatched quantities are real holds. Pending requests are NOT allocations.
-- Preserve the view's existing public columns and include transfer holds in reserved_qty.
CREATE OR REPLACE VIEW available_stock AS
SELECT si.store_id,st.store_name,si.item_id,i.item_name,i.category,i.price_ils,si.qty_on_hand,
  COALESCE(r.reserved,0)+COALESCE(t.held,0) AS reserved_qty,
  si.qty_on_hand-COALESCE(r.reserved,0)-COALESCE(t.held,0) AS available_qty,
  si.last_updated,EXTRACT(EPOCH FROM (now()-si.last_updated))/3600 AS age_hours
FROM store_inventory si JOIN stores st ON st.store_id=si.store_id JOIN items i ON i.item_id=si.item_id
LEFT JOIN (SELECT store_id,item_id,SUM(qty) AS reserved FROM reservations
  WHERE status IN ('reserved','ready') GROUP BY store_id,item_id) r ON r.store_id=si.store_id AND r.item_id=si.item_id
LEFT JOIN (SELECT h.source_store_id AS store_id,l.item_id,SUM(l.quantity-l.dispatched) AS held
  FROM sundus_transfers h JOIN sundus_transfer_lines l ON l.transfer_id=h.id
  WHERE h.status NOT IN ('PendingApproval','Rejected','Cancelled')
  GROUP BY h.source_store_id,l.item_id) t ON t.store_id=si.store_id AND t.item_id=si.item_id;

-- Sundus Home & Living: schema + seed data (PostgreSQL)
-- Run in Replit: Tools -> Database -> SQL runner. Safe to re-run (drops and recreates).
BEGIN;
DROP VIEW IF EXISTS available_stock;
DROP TABLE IF EXISTS stock_updates, reservations, sales_orders, instagram_dms, store_inventory, items, app_users, stores CASCADE;

-- ===== Core data (loaded from the provided Excel) =====
CREATE TABLE stores (
  store_id     INT PRIMARY KEY,
  store_name   TEXT NOT NULL,
  city         TEXT NOT NULL,
  manager_name TEXT
);
CREATE TABLE items (
  item_id   INT PRIMARY KEY,
  item_name TEXT NOT NULL,
  category  TEXT NOT NULL,
  price_ils NUMERIC(10,2) NOT NULL
);
CREATE TABLE store_inventory (
  store_id     INT NOT NULL REFERENCES stores(store_id),
  item_id      INT NOT NULL REFERENCES items(item_id),
  qty_on_hand  INT NOT NULL CHECK (qty_on_hand >= 0),
  last_updated TIMESTAMP NOT NULL,
  updated_by   INT,                       -- app_users.user_id, set by the app
  PRIMARY KEY (store_id, item_id)
);
CREATE TABLE instagram_dms (
  dm_id             INT PRIMARY KEY,
  customer_handle   TEXT NOT NULL,
  message_text      TEXT,
  requested_item_id INT REFERENCES items(item_id),   -- NULL = item not identified yet
  dm_received_at    TIMESTAMP NOT NULL,
  handled_by        TEXT,
  status            TEXT NOT NULL
);
-- Historical orders, kept as-is (includes known double-sold rows 618/699/700; dm_id NULL = walk-in sale)
CREATE TABLE sales_orders (
  order_id       INT PRIMARY KEY,
  dm_id          INT REFERENCES instagram_dms(dm_id),
  store_id       INT NOT NULL REFERENCES stores(store_id),
  item_id        INT NOT NULL REFERENCES items(item_id),
  qty            INT NOT NULL,
  order_date     DATE NOT NULL,
  fulfilled_date DATE,
  status         TEXT NOT NULL
);

-- ===== New tables for the app =====
CREATE TABLE app_users (
  user_id    SERIAL PRIMARY KEY,
  full_name  TEXT NOT NULL,
  -- Nullable until invitation setup; never seed real login credentials.
  email      TEXT,                       -- case-insensitive uniqueness enforced below
  phone      TEXT UNIQUE,                -- normalize country code/format before saving
  pin_hash   TEXT,                       -- salted, peppered PIN hash; NEVER the plain-text PIN
  pin_changed_at TIMESTAMPTZ,             -- set when an invitation is accepted or PIN is changed
  last_login_at  TIMESTAMPTZ,             -- last successful sign-in
  failed_login_attempts INT NOT NULL DEFAULT 0 CHECK (failed_login_attempts >= 0),
  locked_until TIMESTAMPTZ,               -- temporary account lockout; also rate-limit by IP
  role       TEXT NOT NULL CHECK (role IN ('owner','store_manager','store_staff','online_lead','online_agent')),
  store_id   INT REFERENCES stores(store_id),   -- required for store_manager/store_staff
  active     BOOLEAN NOT NULL DEFAULT TRUE,
  invited_by INT REFERENCES app_users(user_id),
  created_at TIMESTAMP NOT NULL DEFAULT now(),
  CHECK ((role IN ('store_manager','store_staff')) = (store_id IS NOT NULL)),
  CHECK (email IS NULL OR (email = btrim(email) AND email <> '')),
  CHECK (phone IS NULL OR (phone = btrim(phone) AND phone <> '')),
  CHECK (pin_hash IS NULL OR (btrim(pin_hash) <> '' AND (email IS NOT NULL OR phone IS NOT NULL)))
);
CREATE UNIQUE INDEX app_users_email_login_unique ON app_users (lower(email))
  WHERE email IS NOT NULL;
-- Invitation/reset secrets and session tokens belong in separate tables as hashes.
-- These fields do not replace the running app's separate sundus_auth_* tables.
ALTER TABLE store_inventory ADD FOREIGN KEY (updated_by) REFERENCES app_users(user_id);

CREATE TABLE reservations (
  reservation_id SERIAL PRIMARY KEY,
  dm_id          INT REFERENCES instagram_dms(dm_id),
  store_id       INT NOT NULL REFERENCES stores(store_id),
  item_id        INT NOT NULL REFERENCES items(item_id),
  qty            INT NOT NULL DEFAULT 1 CHECK (qty > 0),
  status         TEXT NOT NULL DEFAULT 'reserved'
                 CHECK (status IN ('reserved','ready','delivered','cancelled','expired')),
  created_by     INT NOT NULL REFERENCES app_users(user_id),
  created_at     TIMESTAMP NOT NULL DEFAULT now(),
  expires_at     TIMESTAMP NOT NULL DEFAULT (now() + interval '24 hours'),
  ready_at       TIMESTAMP,
  ready_by       INT REFERENCES app_users(user_id),
  closed_at      TIMESTAMP,
  note           TEXT
);
CREATE INDEX idx_res_active ON reservations (store_id, item_id) WHERE status IN ('reserved','ready');

-- Audit log: every stock change and reservation action (who, what, when)
CREATE TABLE stock_updates (
  update_id  SERIAL PRIMARY KEY,
  store_id   INT NOT NULL REFERENCES stores(store_id),
  item_id    INT NOT NULL REFERENCES items(item_id),
  old_qty    INT,
  new_qty    INT,
  reason     TEXT NOT NULL CHECK (reason IN ('open_count','close_count','manual','sale','reservation','correction')),
  user_id    INT REFERENCES app_users(user_id),
  created_at TIMESTAMP NOT NULL DEFAULT now()
);

-- Available = on hand minus active reservations; age_hours drives the stale warning (yellow >24h, red >48h)
CREATE VIEW available_stock AS
SELECT si.store_id, st.store_name, si.item_id, i.item_name, i.category, i.price_ils,
       si.qty_on_hand,
       COALESCE(r.reserved,0) AS reserved_qty,
       si.qty_on_hand - COALESCE(r.reserved,0) AS available_qty,
       si.last_updated,
       EXTRACT(EPOCH FROM (now() - si.last_updated))/3600 AS age_hours
FROM store_inventory si
JOIN stores st ON st.store_id = si.store_id
JOIN items i ON i.item_id = si.item_id
LEFT JOIN (SELECT store_id, item_id, SUM(qty) AS reserved
           FROM reservations WHERE status IN ('reserved','ready')
           GROUP BY store_id, item_id) r
  ON r.store_id = si.store_id AND r.item_id = si.item_id;

-- ===== Seed data =====

INSERT INTO stores (store_id, store_name, city, manager_name) VALUES
(1, 'Sundus Ramallah', 'Ramallah', 'Huda Barakat'),
(2, 'Sundus Nablus', 'Nablus', 'Suha Odeh'),
(3, 'Sundus Hebron', 'Hebron', 'Marwan Jaber'),
(4, 'Sundus Bethlehem', 'Bethlehem', 'Rula Tamimi');

INSERT INTO items (item_id, item_name, category, price_ils) VALUES
(1, 'Amara 3-Seat Sofa', 'Furniture', 3200),
(2, 'Nour Accent Armchair', 'Furniture', 1450),
(3, 'Layla Dining Table (6-seat)', 'Furniture', 2800),
(4, 'Handwoven Wool Rug 2x3m', 'Rugs', 950),
(5, 'Handwoven Wool Rug 3x4m', 'Rugs', 1600),
(6, 'Brass Table Lamp', 'Lighting', 220),
(7, 'Rattan Pendant Light', 'Lighting', 340),
(8, 'Linen Cushion Cover Set (4pc)', 'Decor', 120),
(9, 'Ceramic Vase - Large', 'Decor', 180),
(10, 'Framed Wall Mirror - Round', 'Decor', 260),
(11, 'Embroidered Curtain Panel Set', 'Textiles', 310),
(12, 'Olive Wood Serving Board', 'Kitchen', 95),
(13, 'Scented Candle Trio', 'Decor', 85),
(14, 'Woven Storage Basket - Large', 'Storage', 130),
(15, 'Kids'' Reading Nook Bean Bag', 'Furniture', 260);

INSERT INTO store_inventory (store_id, item_id, qty_on_hand, last_updated) VALUES
(1, 1, 12, '2026-09-14 20:00:00'),
(1, 2, 15, '2026-09-15 03:00:00'),
(1, 3, 6, '2026-09-15 10:00:00'),
(1, 4, 12, '2026-09-15 15:00:00'),
(1, 5, 1, '2026-09-14 02:00:00'),
(1, 6, 14, '2026-09-15 15:00:00'),
(1, 7, 16, '2026-09-15 06:00:00'),
(1, 8, 6, '2026-09-15 09:00:00'),
(1, 9, 15, '2026-09-14 20:00:00'),
(1, 10, 16, '2026-09-15 10:00:00'),
(1, 11, 12, '2026-09-15 06:00:00'),
(1, 12, 15, '2026-09-15 12:00:00'),
(1, 13, 13, '2026-09-15 02:00:00'),
(1, 14, 1, '2026-09-15 00:00:00'),
(1, 15, 7, '2026-09-14 16:00:00'),
(2, 1, 8, '2026-09-12 13:00:00'),
(2, 2, 15, '2026-09-12 07:00:00'),
(2, 3, 8, '2026-09-14 17:00:00'),
(2, 4, 5, '2026-09-11 14:00:00'),
(2, 5, 1, '2026-09-15 12:00:00'),
(2, 6, 12, '2026-09-13 13:00:00'),
(2, 7, 0, '2026-09-14 00:00:00'),
(2, 8, 6, '2026-09-13 21:00:00'),
(2, 9, 3, '2026-09-13 01:00:00'),
(2, 10, 4, '2026-09-13 18:00:00'),
(2, 11, 6, '2026-09-12 15:00:00'),
(2, 12, 7, '2026-09-13 07:00:00'),
(2, 13, 11, '2026-09-13 22:00:00'),
(2, 14, 9, '2026-09-13 09:00:00'),
(2, 15, 10, '2026-09-12 12:00:00'),
(3, 1, 7, '2026-09-13 02:00:00'),
(3, 2, 1, '2026-09-11 16:00:00'),
(3, 3, 6, '2026-09-12 21:00:00'),
(3, 4, 12, '2026-09-12 04:00:00'),
(3, 5, 18, '2026-09-13 02:00:00'),
(3, 6, 11, '2026-09-12 18:00:00'),
(3, 7, 5, '2026-09-13 16:00:00'),
(3, 8, 17, '2026-09-13 02:00:00'),
(3, 9, 11, '2026-09-14 08:00:00'),
(3, 10, 6, '2026-09-11 19:00:00'),
(3, 11, 10, '2026-09-14 21:00:00'),
(3, 12, 2, '2026-09-11 09:00:00'),
(3, 13, 16, '2026-09-12 21:00:00'),
(3, 14, 18, '2026-09-13 06:00:00'),
(3, 15, 3, '2026-09-13 10:00:00'),
(4, 1, 5, '2026-09-10 10:00:00'),
(4, 2, 15, '2026-09-07 23:00:00'),
(4, 3, 9, '2026-09-08 07:00:00'),
(4, 4, 4, '2026-09-08 19:00:00'),
(4, 5, 5, '2026-09-08 05:00:00'),
(4, 6, 17, '2026-09-09 07:00:00'),
(4, 7, 4, '2026-09-09 10:00:00'),
(4, 8, 1, '2026-09-11 17:00:00'),
(4, 9, 5, '2026-09-09 22:00:00'),
(4, 10, 14, '2026-09-09 07:00:00'),
(4, 11, 4, '2026-09-11 15:00:00'),
(4, 12, 15, '2026-09-11 06:00:00'),
(4, 13, 6, '2026-09-08 18:00:00'),
(4, 14, 5, '2026-09-08 09:00:00'),
(4, 15, 0, '2026-09-11 11:00:00');

INSERT INTO instagram_dms (dm_id, customer_handle, message_text, requested_item_id, dm_received_at, handled_by, status) VALUES
(401, '@ahmad_home88', 'Hi! Do you have the Linen Cushion Cover Set (4pc) in stock? Want to order for delivery', 8, '2026-09-22 06:00:00', 'Karim Nasser', 'fulfilled'),
(402, '@ahmad_home88', 'Hi! Do you have the Handwoven Wool Rug 2x3m in stock? Want to order for delivery', 4, '2026-09-18 03:00:00', 'Dana Awad', 'pending'),
(403, '@thehanansplace', 'Hi! Do you have the Linen Cushion Cover Set (4pc) in stock? Want to order for delivery', 8, '2026-09-10 05:00:00', 'Dana Awad', 'confirmed'),
(404, '@littlehousepal', 'Hi! Do you have the Nour Accent Armchair in stock? Want to order for delivery', 2, '2026-09-17 02:00:00', 'Dana Awad', 'fulfilled'),
(405, '@nablusnest', 'hi is the rug in the story still available??', NULL, '2026-09-08 18:00:00', 'Karim Nasser', 'fulfilled'),
(406, '@nablusnest', 'Hi! Do you have the Embroidered Curtain Panel Set in stock? Want to order for delivery', 11, '2026-09-21 22:00:00', 'Karim Nasser', 'fulfilled'),
(407, '@bethlehem_bride2026', 'Hi! Do you have the Brass Table Lamp in stock? Want to order for delivery', 6, '2026-09-20 06:00:00', 'Karim Nasser', 'confirmed'),
(408, '@nablusnest', 'Hi! Do you have the Ceramic Vase - Large in stock? Want to order for delivery', 9, '2026-09-05 02:00:00', 'Karim Nasser', 'fulfilled'),
(409, '@nablusnest', 'Hi! Do you have the Nour Accent Armchair in stock? Want to order for delivery', 2, '2026-09-14 01:00:00', 'Dana Awad', 'confirmed'),
(410, '@bethlehem_bride2026', 'Hi! Do you have the Ceramic Vase - Large in stock? Want to order for delivery', 9, '2026-09-11 03:00:00', 'Karim Nasser', 'fulfilled'),
(411, '@thehanansplace', 'Hi! Do you have the Framed Wall Mirror - Round in stock? Want to order for delivery', 10, '2026-09-13 02:00:00', 'Dana Awad', 'pending'),
(412, '@bethlehem_bride2026', 'Hi! Do you have the Brass Table Lamp in stock? Want to order for delivery', 6, '2026-09-18 20:00:00', 'Dana Awad', 'confirmed'),
(413, '@dinaskitchen', 'hi is the rug in the story still available??', NULL, '2026-09-21 02:00:00', 'Dana Awad', 'fulfilled'),
(414, '@dinaskitchen', 'Hi! Do you have the Woven Storage Basket - Large in stock? Want to order for delivery', 14, '2026-09-10 03:00:00', 'Karim Nasser', 'confirmed'),
(415, '@rania.decor', 'Hi! Do you have the Olive Wood Serving Board in stock? Want to order for delivery', 12, '2026-09-15 17:00:00', 'Karim Nasser', 'fulfilled'),
(416, '@littlehousepal', 'Hi! Do you have the Olive Wood Serving Board in stock? Want to order for delivery', 12, '2026-09-07 19:00:00', 'Karim Nasser', 'fulfilled'),
(417, '@sara.makes.home', 'Hi! Do you have the Woven Storage Basket - Large in stock? Want to order for delivery', 14, '2026-09-01 17:00:00', 'Karim Nasser', 'fulfilled'),
(418, '@ahmad_home88', 'hi is the rug in the story still available??', NULL, '2026-09-06 02:00:00', 'Karim Nasser', 'fulfilled'),
(419, '@sara.makes.home', 'Hi! Do you have the Ceramic Vase - Large in stock? Want to order for delivery', 9, '2026-09-05 21:00:00', 'Dana Awad', 'confirmed'),
(420, '@dinaskitchen', 'Hi! Do you have the Rattan Pendant Light in stock? Want to order for delivery', 7, '2026-09-07 21:00:00', 'Karim Nasser', 'fulfilled'),
(421, '@dinaskitchen', 'Hi! Do you have the Handwoven Wool Rug 3x4m in stock? Want to order for delivery', 5, '2026-09-22 04:00:00', 'Dana Awad', 'pending'),
(422, '@bethlehem_bride2026', 'Hi! Do you have the Olive Wood Serving Board in stock? Want to order for delivery', 12, '2026-09-18 06:00:00', 'Dana Awad', 'confirmed'),
(450, '@bethlehem_bride2026', 'Hi! We saw the 3x4m wool rug on your page, can you hold it for us? We can pick up from Ramallah Saturday', 5, '2026-09-12 10:15:00', 'Karim Nasser', 'confirmed'),
(451, '@nablusnest', 'Hello, is the big wool rug (3x4) available? I''d like to buy it, can collect from Nablus', 5, '2026-09-12 14:40:00', 'Dana Awad', 'lost_to_double_sell');

INSERT INTO sales_orders (order_id, dm_id, store_id, item_id, qty, order_date, fulfilled_date, status) VALUES
(601, 401, 1, 8, 1, '2026-09-22 00:00:00', '2026-09-24 00:00:00', 'fulfilled'),
(602, 403, 3, 8, 1, '2026-09-10 00:00:00', '2026-09-11 00:00:00', 'confirmed'),
(603, 404, 1, 2, 1, '2026-09-17 00:00:00', '2026-09-21 00:00:00', 'fulfilled'),
(604, 406, 2, 11, 1, '2026-09-21 00:00:00', '2026-09-23 00:00:00', 'fulfilled'),
(605, 407, 3, 6, 1, '2026-09-20 00:00:00', '2026-09-21 00:00:00', 'confirmed'),
(606, 408, 3, 9, 1, '2026-09-05 00:00:00', '2026-09-09 00:00:00', 'fulfilled'),
(607, 409, 3, 2, 1, '2026-09-14 00:00:00', '2026-09-15 00:00:00', 'confirmed'),
(608, 410, 4, 9, 1, '2026-09-11 00:00:00', '2026-09-15 00:00:00', 'fulfilled'),
(609, 412, 4, 6, 1, '2026-09-18 00:00:00', '2026-09-20 00:00:00', 'confirmed'),
(610, 414, 4, 14, 1, '2026-09-10 00:00:00', '2026-09-13 00:00:00', 'confirmed'),
(611, 415, 3, 12, 1, '2026-09-15 00:00:00', '2026-09-19 00:00:00', 'fulfilled'),
(612, 416, 2, 12, 1, '2026-09-07 00:00:00', '2026-09-07 00:00:00', 'fulfilled'),
(613, 417, 1, 14, 1, '2026-09-01 00:00:00', '2026-09-03 00:00:00', 'fulfilled'),
(614, 419, 2, 9, 1, '2026-09-05 00:00:00', '2026-09-06 00:00:00', 'confirmed'),
(615, 420, 2, 7, 1, '2026-09-07 00:00:00', '2026-09-07 00:00:00', 'fulfilled'),
(616, 422, 2, 12, 1, '2026-09-18 00:00:00', '2026-09-21 00:00:00', 'confirmed'),
(617, 450, 3, 5, 1, '2026-09-12 00:00:00', '2026-09-15 00:00:00', 'confirmed'),
(618, 451, 2, 5, 1, '2026-09-12 00:00:00', NULL, 'refunded_double_sold'),
(699, 450, 1, 5, 1, '2026-09-12 00:00:00', '2026-09-14 00:00:00', 'fulfilled'),
(700, 451, 2, 5, 1, '2026-09-12 00:00:00', NULL, 'refunded_double_sold'),
(619, NULL, 1, 15, 1, '2026-09-03 00:00:00', '2026-09-04 00:00:00', 'fulfilled'),
(620, NULL, 1, 13, 3, '2026-09-02 00:00:00', '2026-09-03 00:00:00', 'fulfilled'),
(621, NULL, 4, 6, 2, '2026-09-17 00:00:00', '2026-09-17 00:00:00', 'fulfilled'),
(622, NULL, 3, 13, 3, '2026-09-01 00:00:00', '2026-09-02 00:00:00', 'fulfilled'),
(623, NULL, 2, 1, 2, '2026-09-07 00:00:00', '2026-09-08 00:00:00', 'fulfilled'),
(624, NULL, 2, 9, 1, '2026-09-11 00:00:00', '2026-09-11 00:00:00', 'fulfilled'),
(625, NULL, 3, 11, 2, '2026-09-21 00:00:00', '2026-09-21 00:00:00', 'fulfilled'),
(626, NULL, 2, 1, 1, '2026-09-04 00:00:00', '2026-09-04 00:00:00', 'fulfilled'),
(627, NULL, 4, 14, 3, '2026-09-16 00:00:00', '2026-09-17 00:00:00', 'fulfilled'),
(628, NULL, 3, 5, 2, '2026-09-16 00:00:00', '2026-09-16 00:00:00', 'fulfilled');


-- Starter users (no PIN yet: owner sends invites). Confirm whether Huda the owner is also the Ramallah manager.
INSERT INTO app_users (full_name, role, store_id) VALUES
 ('Huda (Owner)', 'owner', NULL),
 ('Huda Barakat', 'store_manager', 1),
 ('Suha Odeh',    'store_manager', 2),
 ('Marwan Jaber', 'store_manager', 3),
 ('Rula Tamimi',  'store_manager', 4),
 ('Karim Nasser', 'online_lead',  NULL),
 ('Dana Awad',    'online_agent', NULL);

COMMIT;

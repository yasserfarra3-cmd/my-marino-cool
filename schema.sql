-- Orders placed on the customer site. Shared by the customer Worker (writes) and the admin Worker (reads, updates status).
CREATE TABLE IF NOT EXISTS orders (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  name        TEXT    NOT NULL,
  phone       TEXT    NOT NULL,
  area        TEXT    NOT NULL,
  address     TEXT    NOT NULL,
  notes       TEXT    NOT NULL DEFAULT '',
  items       TEXT    NOT NULL,             -- JSON: [{id, name_ar, name_en, qty, price, line}]
  subtotal    INTEGER,                      -- NULL when a price still needs confirming
  delivery    INTEGER,                      -- NULL when the fee is confirmed on WhatsApp
  total       INTEGER,
  lang        TEXT    NOT NULL DEFAULT 'ar',
  status      TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'delivered', 'cancelled')),
  updated_at  TEXT
);
CREATE INDEX IF NOT EXISTS orders_created ON orders (created_at DESC);
CREATE INDEX IF NOT EXISTS orders_status ON orders (status);

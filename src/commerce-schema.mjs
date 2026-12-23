export function installCommerceSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS commerce_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
      parent_id TEXT REFERENCES categories(id), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, description TEXT NOT NULL,
      category_id TEXT NOT NULL REFERENCES categories(id), price_cents INTEGER NOT NULL CHECK(price_cents > 0 AND price_cents <= 100000000),
      compare_at_cents INTEGER CHECK(compare_at_cents IS NULL OR compare_at_cents >= price_cents),
      images TEXT NOT NULL DEFAULT '[]', active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      featured INTEGER NOT NULL DEFAULT 0 CHECK(featured IN (0,1)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id,active);
    CREATE TABLE IF NOT EXISTS variants (
      id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES products(id), size TEXT NOT NULL, color TEXT NOT NULL,
      stock INTEGER NOT NULL CHECK(stock >= 0), active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
      UNIQUE(product_id,size,color)
    );
    CREATE INDEX IF NOT EXISTS variants_product_idx ON variants(product_id,active);
    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, percent INTEGER NOT NULL CHECK(percent BETWEEN 1 AND 100),
      min_cents INTEGER NOT NULL DEFAULT 0 CHECK(min_cents >= 0), max_uses INTEGER NOT NULL CHECK(max_uses > 0),
      expires_at TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1))
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), status TEXT NOT NULL CHECK(status IN ('awaiting_payment','payment_confirmed','preparing','shipped','in_transit','delivered','expired','cancelled','payment_refused','payment_review','cancellation_requested','return_requested','return_received','refunded','charged_back')),
      subtotal_cents INTEGER NOT NULL CHECK(subtotal_cents >= 0), discount_cents INTEGER NOT NULL CHECK(discount_cents >= 0),
      shipping_cents INTEGER NOT NULL CHECK(shipping_cents >= 0), total_cents INTEGER NOT NULL CHECK(total_cents >= 0),
      coupon_id TEXT REFERENCES coupons(id), address_snapshot TEXT NOT NULL,
      idempotency_key TEXT NOT NULL, request_fingerprint TEXT NOT NULL,
      stock_released INTEGER NOT NULL DEFAULT 0 CHECK(stock_released IN (0,1)),
      tracking_code TEXT, estimated_delivery TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, expires_at TEXT NOT NULL,
      CHECK(total_cents = subtotal_cents - discount_cents + shipping_cents), UNIQUE(user_id,idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS orders_user_idx ON orders(user_id,created_at);
    CREATE INDEX IF NOT EXISTS orders_expiry_idx ON orders(status,expires_at);
    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), variant_id TEXT NOT NULL REFERENCES variants(id),
      product_id TEXT NOT NULL REFERENCES products(id), name TEXT NOT NULL, slug TEXT NOT NULL, size TEXT NOT NULL,
      color TEXT NOT NULL, image TEXT, quantity INTEGER NOT NULL CHECK(quantity > 0), unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents > 0)
    );
    CREATE INDEX IF NOT EXISTS items_order_idx ON order_items(order_id);
    CREATE TABLE IF NOT EXISTS coupon_uses (
      order_id TEXT PRIMARY KEY REFERENCES orders(id), coupon_id TEXT NOT NULL REFERENCES coupons(id), user_id TEXT NOT NULL REFERENCES users(id)
    );
    CREATE INDEX IF NOT EXISTS coupon_uses_coupon_idx ON coupon_uses(coupon_id);
    CREATE TABLE IF NOT EXISTS order_events (
      id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), status TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS events_order_idx ON order_events(order_id,created_at);
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, order_id TEXT REFERENCES orders(id), kind TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS notification_reads (
      notification_id TEXT NOT NULL REFERENCES notifications(id), user_id TEXT NOT NULL REFERENCES users(id), read_at TEXT NOT NULL,
      PRIMARY KEY(notification_id,user_id)
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY, actor_id TEXT REFERENCES users(id), operation TEXT NOT NULL, target TEXT NOT NULL,
      before_json TEXT, after_json TEXT, created_at TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit log is append only'); END;
    CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT,'Audit log is append only'); END;
    CREATE TABLE IF NOT EXISTS payments (
      order_id TEXT PRIMARY KEY REFERENCES orders(id), preference_id TEXT UNIQUE, checkout_url TEXT,
      state TEXT NOT NULL, provider_payment_id TEXT UNIQUE, updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS payment_events (
      provider_payment_id TEXT NOT NULL, status TEXT NOT NULL, order_id TEXT NOT NULL REFERENCES orders(id), received_at TEXT NOT NULL,
      PRIMARY KEY(provider_payment_id,status)
    );
    INSERT OR IGNORE INTO schema_migrations(version,applied_at) VALUES('002_commerce',strftime('%Y-%m-%dT%H:%M:%fZ','now'));
  `);
}

export function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE');
  try { const result = action(); db.exec('COMMIT'); return result; }
  catch (error) { db.exec('ROLLBACK'); throw error; }
}

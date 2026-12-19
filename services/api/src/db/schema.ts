export const tables = `
  CREATE TABLE IF NOT EXISTS admin_products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    sub_category TEXT NOT NULL,
    metal TEXT NOT NULL,
    purity_kt INTEGER NOT NULL,
    gross_weight NUMERIC(10, 3) NOT NULL,
    net_weight NUMERIC(10, 3) NOT NULL,
    making_charge_pct NUMERIC(8, 2) NOT NULL,
    labour_charge NUMERIC(12, 2) NOT NULL DEFAULT 0,
    stone_details TEXT,
    images TEXT[] NOT NULL DEFAULT '{}',
    stock_qty INTEGER NOT NULL DEFAULT 0,
    hallmark_id TEXT NOT NULL,
    collection_name TEXT NOT NULL,
    occasion TEXT NOT NULL,
    rating NUMERIC(3, 2) NOT NULL DEFAULT 0,
    popularity INTEGER NOT NULL DEFAULT 0,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS admin_gold_rates (
    city TEXT PRIMARY KEY,
    rate_date TEXT NOT NULL,
    rate_22k NUMERIC(12, 2) NOT NULL,
    rate_24k NUMERIC(12, 2) NOT NULL,
    rate_20k NUMERIC(12, 2) NOT NULL,
    rate_18k NUMERIC(12, 2) NOT NULL,
    silver_rate NUMERIC(12, 2) NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS admin_data (
    module TEXT PRIMARY KEY,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  CREATE TABLE IF NOT EXISTS app_users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    city TEXT NOT NULL DEFAULT '',
    provider TEXT NOT NULL DEFAULT 'password',
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'viewer',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  ALTER TABLE app_users ADD COLUMN IF NOT EXISTS google_sub TEXT UNIQUE;

  -- Unsplash search results kept for a day, so a sleeping server does not search again.
  CREATE TABLE IF NOT EXISTS design_searches (
    search TEXT PRIMARY KEY,
    result JSONB NOT NULL,
    saved_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );

  -- Each type of piece keeps up to 100 chosen Unsplash photos, collected a few at a time.
  CREATE TABLE IF NOT EXISTS design_collection (
    category TEXT NOT NULL,
    id TEXT NOT NULL,
    item JSONB NOT NULL,
    added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (category, id)
  );

  -- How far each search has been read, so collecting goes on where it stopped.
  CREATE TABLE IF NOT EXISTS design_progress (
    category TEXT NOT NULL,
    query TEXT NOT NULL,
    next_page INTEGER NOT NULL DEFAULT 1,
    done BOOLEAN NOT NULL DEFAULT false,
    PRIMARY KEY (category, query)
  );

  CREATE TABLE IF NOT EXISTS app_password_links (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS app_sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
    expires_at TIMESTAMPTZ NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customer_orders (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    user_email TEXT,
    customer TEXT NOT NULL,
    phone TEXT NOT NULL,
    product_id TEXT NOT NULL,
    qty INTEGER NOT NULL,
    payment TEXT NOT NULL,
    payment_ref TEXT,
    status TEXT NOT NULL,
    total NUMERIC(14, 2) NOT NULL,
    order_date TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
  CREATE INDEX IF NOT EXISTS customer_orders_user_id ON customer_orders (user_id);

  CREATE TABLE IF NOT EXISTS product_photos (
    id TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    image BYTEA NOT NULL,
    thumbnail BYTEA,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  );
`;

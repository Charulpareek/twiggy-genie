import { readFileSync } from "node:fs";
import pg from "pg";
import { config } from "./config.ts";

export const pool = new pg.Pool({ connectionString: config.databaseUrl });
// Hosted Postgres drops idle connections. Without this handler that would crash the whole server.
pool.on("error", (e) => console.error("database connection lost:", e.message));

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  password_hash text NOT NULL,
  city text NOT NULL,
  address text NOT NULL DEFAULT '',
  lat double precision NOT NULL,
  lng double precision NOT NULL,
  diet text NOT NULL CHECK (diet IN ('jain','veg','eggetarian','nonveg')),
  allergens text[] NOT NULL DEFAULT '{}',
  budget integer NOT NULL DEFAULT 500
);
CREATE TABLE IF NOT EXISTS restaurants (
  id text PRIMARY KEY, name text NOT NULL, city text NOT NULL, cuisine text NOT NULL,
  description text NOT NULL, lat double precision NOT NULL, lng double precision NOT NULL,
  rating real NOT NULL, open_hours text NOT NULL, is_open boolean NOT NULL, price_band integer NOT NULL
);
CREATE TABLE IF NOT EXISTS dishes (
  id text PRIMARY KEY, restaurant_id text NOT NULL REFERENCES restaurants(id), name text NOT NULL,
  veg_type text NOT NULL, jain_friendly boolean NOT NULL, spice_level integer NOT NULL,
  allergens text[] NOT NULL, price integer NOT NULL, prep_minutes integer NOT NULL, rating real NOT NULL
);
CREATE INDEX IF NOT EXISTS dishes_restaurant ON dishes(restaurant_id);
CREATE TABLE IF NOT EXISTS carts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text REFERENCES restaurants(id),
  items jsonb NOT NULL DEFAULT '{}',
  avoid_allergens text[] NOT NULL DEFAULT '{}',
  require_diet text
);
CREATE TABLE IF NOT EXISTS confirmations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cart_hash text NOT NULL, total integer NOT NULL, max_total integer,
  expires_at timestamptz NOT NULL, used_at timestamptz
);
CREATE TABLE IF NOT EXISTS orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  restaurant_id text NOT NULL REFERENCES restaurants(id),
  items jsonb NOT NULL, total integer NOT NULL, address text NOT NULL,
  eta_minutes integer NOT NULL, status text NOT NULL DEFAULT 'PLACED',
  placed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_user ON orders(user_id, placed_at DESC);
CREATE TABLE IF NOT EXISTS chats (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  data jsonb NOT NULL
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;
ALTER TABLE confirmations ADD COLUMN IF NOT EXISTS high_value_asked_at timestamptz;
CREATE INDEX IF NOT EXISTS confirmations_user ON confirmations(user_id);
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED'));`;

const load = (file: string) => JSON.parse(readFileSync(new URL(`../data/${file}`, import.meta.url), "utf8"));

/** Creates the tables and seeds the dataset. Safe to run on every start. */
export async function initDb() {
  await pool.query(SCHEMA);
  await pool.query(
    `INSERT INTO restaurants SELECT * FROM json_populate_recordset(NULL::restaurants, $1) ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(load("restaurants.json"))],
  );
  const dishes = load("dishes.json");
  await pool.query(
    `INSERT INTO dishes SELECT * FROM json_populate_recordset(NULL::dishes, $1) ON CONFLICT (id) DO NOTHING`,
    [JSON.stringify(dishes)],
  );
}

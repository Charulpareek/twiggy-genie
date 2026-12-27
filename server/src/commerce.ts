import { createHash } from "node:crypto";
import type pg from "pg";
import { config } from "./config.ts";
import { pool } from "./db.ts";
import { AppError } from "./errors.ts";
import { wake } from "./simulator.ts";
import {
  type Diet, distanceKm, etaMinutes, isOpenNow, normalizeAllergens, strictest, uncheckedAllergens, violation,
} from "./rules.ts";

export interface User {
  id: string; email: string; city: string; address: string; lat: number; lng: number;
  diet: Diet; allergens: string[]; budget: number;
}
interface Restaurant {
  id: string; name: string; city: string; cuisine: string; lat: number; lng: number;
  rating: number; open_hours: string; is_open: boolean;
}
interface Dish {
  id: string; restaurant_id: string; name: string; veg_type: string; jain_friendly: boolean;
  spice_level: number; allergens: string[]; price: number; prep_minutes: number; rating: number;
}
interface Cart {
  restaurant_id: string | null; items: Record<string, number>;
  avoid_allergens: string[]; require_diet: Diet | null;
}
type Db = pg.Pool | pg.PoolClient;

// Restaurant descriptions are never selected here, so injected text cannot reach any tool or model.
const R_COLS = "id,name,city,cuisine,lat,lng,rating,open_hours,is_open";

export async function getUser(userId: string, db: Db = pool): Promise<User> {
  const { rows } = await db.query(
    "SELECT id,email,city,address,lat,lng,diet,allergens,budget FROM users WHERE id=$1", [userId]);
  if (!rows[0]) throw new AppError("UNAUTHORIZED", "User no longer exists", 401);
  return rows[0];
}

const isOpen = (r: Restaurant) => r.is_open && (!config.enforceHours || isOpenNow(r.open_hours));
const km = (u: User, r: Restaurant) => distanceKm(u.lat, u.lng, r.lat, r.lng);

async function getRestaurant(user: User, id: string, db: Db = pool): Promise<Restaurant> {
  const { rows } = await db.query(`SELECT ${R_COLS} FROM restaurants WHERE id=$1 AND city=$2`, [id, user.city]);
  if (!rows[0]) throw new AppError("NOT_FOUND", `No restaurant ${id} in ${user.city}`, 404);
  return rows[0];
}

const dishView = (user: User, r: Restaurant, d: Dish) => ({
  dish_id: d.id, name: d.name, price: d.price, veg_type: d.veg_type, jain_friendly: d.jain_friendly,
  spice_level: d.spice_level, allergens: d.allergens, rating: d.rating,
  eta_minutes: etaMinutes(d.prep_minutes, km(user, r)),
});

export interface SearchFilters {
  query?: string; cuisine?: string; veg_only?: boolean; jain_only?: boolean; max_price?: number;
  min_rating?: number; max_eta_minutes?: number; min_spice?: number; max_spice?: number;
  exclude_allergens?: string[]; exclude_dishes?: string[]; limit?: number;
}

let vocabulary: Set<string> | null = null;
/** Every word used in a dish name or cuisine, so "biryani" is read as food and not as the restaurant "Biryani Hub". */
async function foodWords() {
  if (vocabulary) return vocabulary;
  const { rows } = await pool.query("SELECT DISTINCT name FROM dishes UNION SELECT DISTINCT cuisine FROM restaurants");
  return (vocabulary = new Set(rows.flatMap((r) => r.name.toLowerCase().split(/[^a-z]+/)).filter(Boolean)));
}

/** Returns open restaurants in the user's city with dishes that are SAFE for this user. */
export async function search(userId: string, f: SearchFilters) {
  const user = await getUser(userId);
  const diet = strictest(user.diet, f.veg_only ? "veg" : null, f.jain_only ? "jain" : null);
  const avoid = normalizeAllergens([...user.allergens, ...(f.exclude_allergens ?? [])]);
  const restaurants: Restaurant[] = (await pool.query(`SELECT ${R_COLS} FROM restaurants WHERE city=$1`, [user.city])).rows;
  const dishes: Dish[] = (await pool.query(
    "SELECT d.* FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city=$1", [user.city])).rows;
  // "paneer biryanis" should find "Paneer Biryani".
  const words = (f.query ?? "").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
  const cuisine = f.cuisine?.toLowerCase();

  const food = await foodWords();
  // A restaurant's name only counts if the query has a word that can only be a name: "Biryani Hub 9", not "biryani".
  const named = (r: Restaurant) => words.some((w) => !food.has(w) && r.name.toLowerCase().includes(w));
  const found = (r: Restaurant, d: Dish) => {
    const text = `${d.name} ${r.cuisine} ${named(r) ? r.name : ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const skip = (f.exclude_dishes ?? []).map((x) => x.toLowerCase()).filter(Boolean);
  const skipped = (d: Dish) => skip.some((x) => d.id.toLowerCase() === x || d.name.toLowerCase().includes(x));
  let hiddenUnsafe = 0;
  const closed = restaurants.filter((r) => !isOpen(r) && named(r) && words.every((w) => r.name.toLowerCase().includes(w)));
  const results = restaurants
    .filter((r) => isOpen(r) && r.rating >= (f.min_rating ?? 0) && (!cuisine || r.cuisine.toLowerCase() === cuisine))
    .map((r) => {
      const matches = dishes
        .filter((d) => d.restaurant_id === r.id && !skipped(d) && found(r, d))
        .filter((d) => d.price <= (f.max_price ?? Infinity) && d.spice_level >= (f.min_spice ?? 0) && d.spice_level <= (f.max_spice ?? 5))
        .filter((d) => etaMinutes(d.prep_minutes, km(user, r)) <= (f.max_eta_minutes ?? Infinity))
        .filter((d) => !violation(d, diet, avoid) || (hiddenUnsafe++, false)) // last, so the count means "fits, but unsafe"
        .sort((a, b) => b.rating - a.rating || a.price - b.price);
      // Different dishes first, sizes of the same dish after them.
      const seen = new Set<string>();
      const base = (d: Dish) => d.name.split(" (")[0];
      const firsts = matches.filter((d) => !seen.has(base(d)) && seen.add(base(d)));
      const ordered = [...firsts, ...matches.filter((d) => !firsts.includes(d))];
      return {
        restaurant_id: r.id, name: r.name, cuisine: r.cuisine, rating: r.rating,
        distance_km: Math.round(km(user, r) * 10) / 10,
        matching_dishes: ordered.slice(0, 8).map((d) => dishView(user, r, d)),
      };
    })
    .filter((r) => r.matching_dishes.length)
    .sort((a, b) => b.rating - a.rating || a.distance_km - b.distance_km);
  // A single restaurant gets a longer list, because its dishes are the only choices.
  if (results.length > 2) for (const r of results) r.matching_dishes.length = Math.min(3, r.matching_dishes.length);
  return {
    restaurants: results.slice(0, Math.min(Math.max(f.limit ?? 5, 1), 20)), total_matches: results.length,
    hidden_unsafe_count: hiddenUnsafe, closed_restaurants: closed.map((r) => r.name),
  };
}

export async function getMenu(userId: string, restaurantId: string) {
  const user = await getUser(userId);
  const r: Restaurant | undefined = (await pool.query(`SELECT ${R_COLS} FROM restaurants WHERE id=$1`, [restaurantId])).rows[0];
  if (!r) throw new AppError("NOT_FOUND", `No restaurant ${restaurantId}`, 404);
  const dishes: Dish[] = (await pool.query("SELECT * FROM dishes WHERE restaurant_id=$1 ORDER BY id", [r.id])).rows;
  const safe = dishes.filter((d) => !violation(d, user.diet, user.allergens));
  return {
    restaurant_id: r.id, name: r.name, is_open: isOpen(r), delivers_to_you: r.city === user.city,
    dishes: safe.map((d) => dishView(user, r, d)), hidden_unsafe_count: dishes.length - safe.length,
  };
}

async function readCart(userId: string, db: Db, lock = false): Promise<Cart> {
  await db.query("INSERT INTO carts (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
  return (await db.query(`SELECT * FROM carts WHERE user_id=$1 ${lock ? "FOR UPDATE" : ""}`, [userId])).rows[0];
}

/** Builds the cart view and lists every rule it currently breaks. */
async function describeCart(user: User, cart: Cart, db: Db) {
  const diet = strictest(user.diet, cart.require_diet);
  const avoid = normalizeAllergens([...user.allergens, ...cart.avoid_allergens]);
  const ids = Object.keys(cart.items);
  const problems: string[] = [];
  if (!cart.restaurant_id || !ids.length) {
    return { restaurant_id: null, restaurant_name: null, items: [], total: 0, eta_minutes: null, problems, hash: "" };
  }
  const r: Restaurant = (await db.query(`SELECT ${R_COLS} FROM restaurants WHERE id=$1`, [cart.restaurant_id])).rows[0];
  const dishes: Dish[] = (await db.query("SELECT * FROM dishes WHERE id = ANY($1) ORDER BY id", [ids])).rows;
  if (!isOpen(r)) problems.push(`${r.name} is closed`);
  if (r.city !== user.city) problems.push(`${r.name} does not deliver to ${user.city}`);
  const items = dishes.map((d) => {
    const why = violation(d, diet, avoid);
    if (why) problems.push(why);
    return { dish_id: d.id, name: d.name, quantity: cart.items[d.id], unit_price: d.price, line_total: d.price * cart.items[d.id] };
  });
  const total = items.reduce((sum, i) => sum + i.line_total, 0);
  const eta = etaMinutes(Math.max(...dishes.map((d) => d.prep_minutes)), km(user, r));
  const hash = createHash("sha256")
    .update(JSON.stringify([r.id, items.map((i) => [i.dish_id, i.quantity, i.unit_price]), user.address, user.lat, user.lng]))
    .digest("hex");
  return { restaurant_id: r.id, restaurant_name: r.name, items, total, eta_minutes: eta, problems, hash };
}

export async function viewCart(userId: string) {
  const user = await getUser(userId);
  const { hash: _hash, ...view } = await describeCart(user, await readCart(userId, pool), pool);
  return view;
}

async function transaction<T>(fn: (db: pg.PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const result = await fn(db);
    await db.query("COMMIT");
    return result;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}

export interface AddInput {
  dish_id: string; quantity: number; mode?: "add" | "set"; replace_cart?: boolean;
  avoid_allergens?: string[]; require_diet?: Diet;
}

export async function addToCart(userId: string, input: AddInput) {
  await transaction(async (db) => {
    const user = await getUser(userId, db);
    let cart = await readCart(userId, db, true);
    const dish: Dish | undefined = (await db.query("SELECT * FROM dishes WHERE id=$1", [input.dish_id])).rows[0];
    if (!dish) throw new AppError("NOT_FOUND", `No dish ${input.dish_id}`, 404);
    // Quantity 0 with mode "set" removes a line; that is always safe.
    const removing = input.mode === "set" && input.quantity === 0;
    // Removing must work even if the user has since moved to another city.
    const r = removing ? null : await getRestaurant(user, dish.restaurant_id, db);
    const avoid = normalizeAllergens([...cart.avoid_allergens, ...(input.avoid_allergens ?? [])]);
    const require = strictest(cart.require_diet, input.require_diet);
    if (r) {
      const why = violation(dish, strictest(user.diet, require), normalizeAllergens([...user.allergens, ...avoid]));
      if (why) throw new AppError("UNSAFE_DISH", why);
      if (!isOpen(r)) throw new AppError("RESTAURANT_CLOSED", `${r.name} is closed and cannot take orders`);
      if (cart.restaurant_id && cart.restaurant_id !== r.id && Object.keys(cart.items).length) {
        if (!input.replace_cart)
          throw new AppError("DIFFERENT_RESTAURANT", "Cart has items from another restaurant. Set replace_cart=true to start over.");
        cart = { ...cart, items: {} };
      }
    }
    const items = { ...cart.items };
    const quantity = input.mode === "set" ? input.quantity : (items[dish.id] ?? 0) + input.quantity;
    if (quantity > 50) throw new AppError("QUANTITY_LIMIT", "At most 50 of one dish");
    if (quantity > 0) items[dish.id] = quantity;
    else delete items[dish.id];
    const empty = !Object.keys(items).length;
    await db.query(
      "UPDATE carts SET restaurant_id=$2, items=$3, avoid_allergens=$4, require_diet=$5 WHERE user_id=$1",
      [userId, empty ? null : r ? r.id : cart.restaurant_id, JSON.stringify(items), empty ? [] : avoid,
        empty || require === "nonveg" ? null : require],
    );
  });
  return viewCart(userId);
}

/** The only way to get a confirmation id. It is tied to this user and this exact cart. */
export async function previewOrder(userId: string, maxTotal?: number, maxEta?: number) {
  return transaction(async (db) => {
    const user = await getUser(userId, db);
    const { hash, problems, ...cart } = await describeCart(user, await readCart(userId, db, true), db);
    if (!cart.items.length) throw new AppError("EMPTY_CART", "The cart is empty");
    if (problems.length) throw new AppError("UNSAFE_CART", problems.join("; "));
    if (maxTotal !== undefined && cart.total > maxTotal)
      throw new AppError("OVER_BUDGET", `Total ₹${cart.total} is above the requested limit of ₹${maxTotal}`);
    if (maxEta !== undefined && cart.eta_minutes! > maxEta)
      throw new AppError("TOO_SLOW", `This arrives in about ${cart.eta_minutes} minutes, later than the requested ${maxEta}`);
    // Only the newest preview is valid. An older one must never place a later order.
    await db.query("DELETE FROM confirmations WHERE user_id=$1 AND used_at IS NULL", [userId]);
    const { rows } = await db.query(
      `INSERT INTO confirmations (user_id,cart_hash,total,max_total,expires_at)
       VALUES ($1,$2,$3,$4, now() + make_interval(secs => $5)) RETURNING id, expires_at`,
      [userId, hash, cart.total, maxTotal ?? null, config.confirmTtlSeconds],
    );
    const high = cart.total > config.highValueLimit;
    const warnings: string[] = [];
    if (cart.total > user.budget) warnings.push(`Above your default budget of ₹${user.budget}`);
    if (high) warnings.push(`Above ₹${config.highValueLimit}: place_order will ask for a second yes (confirm_high_value)`);
    const unchecked = uncheckedAllergens(user.allergens);
    if (unchecked.length) warnings.push(`Menus have no ${unchecked.join(" or ")} labels, so check with the restaurant`);
    return {
      confirmation_id: rows[0].id as string, expires_at: (rows[0].expires_at as Date).toISOString(),
      ...cart, delivery_address: user.address || `${user.city} city centre`,
      requires_high_value_confirmation: high, warnings,
    };
  });
}

export async function placeOrder(userId: string, confirmationId: string, confirmHighValue = false) {
  const result = await transaction(async (db) => {
    const user = await getUser(userId, db);
    const cart = await readCart(userId, db, true);
    const conf = (await db.query(
      "SELECT *, expires_at < now() AS expired FROM confirmations WHERE id::text=$1 AND user_id=$2 FOR UPDATE",
      [confirmationId, userId])).rows[0];
    const bad = (msg: string) => new AppError("INVALID_CONFIRMATION", `${msg}. Call preview_order again.`);
    if (!conf) throw bad("Unknown confirmation id");
    if (conf.used_at) throw bad("Confirmation id already used");
    if (conf.expired) throw bad("Confirmation id expired");
    const view = await describeCart(user, cart, db);
    if (view.hash !== conf.cart_hash) throw bad("The cart or address changed after the preview");
    if (view.problems.length) throw new AppError("UNSAFE_CART", view.problems.join("; "));
    // The first attempt above the limit always stops here, even if the flag was already set, so nobody can skip the question.
    if (view.total > config.highValueLimit && !(confirmHighValue && conf.high_value_asked_at)) {
      await db.query("UPDATE confirmations SET high_value_asked_at=now() WHERE id=$1", [conf.id]);
      return { askAgain: view.total };
    }
    await db.query("UPDATE confirmations SET used_at=now() WHERE id=$1", [conf.id]);
    const { rows } = await db.query(
      `INSERT INTO orders (user_id,restaurant_id,items,total,address,eta_minutes) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [userId, view.restaurant_id, JSON.stringify(view.items), view.total, user.address || `${user.city} city centre`, view.eta_minutes]);
    await db.query("UPDATE carts SET restaurant_id=NULL, items='{}', avoid_allergens='{}', require_diet=NULL WHERE user_id=$1", [userId]);
    return { order_id: rows[0].id as string, status: "PLACED", total: view.total, eta_minutes: view.eta_minutes as number };
  });
  if ("askAgain" in result) // thrown after the commit, so the question stays recorded
    throw new AppError("HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Total ₹${result.askAgain} is above ₹${config.highValueLimit}. Ask the user again, then call place_order with the same confirmation_id and confirm_high_value=true.`);
  wake();
  return result;
}

const FOOD_TYPES: { name: string; say: string; filter: SearchFilters }[] = [
  { name: "Biryani", say: "I'd like a biryani", filter: { query: "biryani" } },
  { name: "Dosa", say: "I'd like a dosa", filter: { query: "dosa" } },
  { name: "Curry", say: "I'd like a paneer masala", filter: { query: "paneer masala" } },
  { name: "Noodles", say: "I'd like noodles", filter: { query: "noodles" } },
  { name: "Chaat", say: "I'd like a puri", filter: { query: "puri" } },
  { name: "Seafood", say: "I'd like seafood", filter: { cuisine: "Seafood" } },
  { name: "Healthy", say: "Something healthy", filter: { cuisine: "Healthy" } },
  { name: "Dessert", say: "I'd like a dessert", filter: { cuisine: "Desserts" } },
];

/** Ideas for the empty chat: the user's last order, and food for the time of day (IST). Always safe for this user. */
export async function suggestions(userId: string, now = new Date()) {
  const hour = Math.floor(((now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440) / 60);
  const [meal, queries] =
    hour < 5 ? ["late night", ["roll", "noodles", "biryani", "fried rice", "pav"]] as const
    : hour < 11 ? ["breakfast", ["idli", "dosa", "upma", "paratha"]] as const
    : hour < 16 ? ["lunch", ["biryani", "paneer", "khichdi", "rice", "dosa", "thali"]] as const
    : hour < 19 ? ["snack", ["chaat", "vada", "puri", "pav", "dosa"]] as const
    : ["dinner", ["biryani", "paneer", "chicken", "khichdi", "dal", "dosa", "noodles"]] as const;
  const user = await getUser(userId);
  const picks: { dish_id: string; name: string; price: number; eta_minutes: number; veg_type: string; spice_level: number; rating: number; restaurant_name: string }[] = [];
  for (const query of [...queries, ""]) {
    const { restaurants } = await search(userId, { query, max_price: user.budget, limit: 1 });
    const d = restaurants[0]?.matching_dishes[0];
    if (d && !picks.some((p) => p.dish_id === d.dish_id)) picks.push({ dish_id: d.dish_id, name: d.name, price: d.price, eta_minutes: d.eta_minutes, veg_type: d.veg_type, spice_level: d.spice_level, rating: d.rating, restaurant_name: restaurants[0].name });
    if (picks.length === 3) break;
  }
  // Only food types this user can actually order here: Pune has no biryani, for example.
  const found = await Promise.all(FOOD_TYPES.map(async (t) => (await search(userId, { ...t.filter, limit: 1 })).total_matches > 0));
  const types = FOOD_TYPES.filter((_, i) => found[i]).map(({ name, say }) => ({ name, say }));
  const last = (await listOrders(userId, 1))[0];
  return { meal, picks, types, usual: last ? { restaurant_name: last.restaurant_name, items: last.items.map((i) => `${i.quantity} × ${i.name}`) } : null };
}

const ORDER_SELECT = `SELECT o.id AS order_id, o.status, o.total, o.eta_minutes, r.name AS restaurant_name, o.items,
  o.placed_at FROM orders o JOIN restaurants r ON r.id=o.restaurant_id WHERE o.user_id=$1`;
export interface Order {
  order_id: string; status: string; total: number; eta_minutes: number; restaurant_name: string; placed_at: string;
  items: { dish_id: string; name: string; quantity: number; unit_price: number; line_total: number }[];
}
const orderView = (o: Omit<Order, "placed_at"> & { placed_at: Date }): Order => ({ ...o, placed_at: o.placed_at.toISOString() });

export async function listOrders(userId: string, limit = 5) {
  return (await pool.query(`${ORDER_SELECT} ORDER BY o.placed_at DESC LIMIT $2`, [userId, limit])).rows.map(orderView);
}

export async function trackOrder(userId: string, orderId?: string) {
  const { rows } = orderId
    ? await pool.query(`${ORDER_SELECT} AND o.id::text=$2`, [userId, orderId])
    : await pool.query(`${ORDER_SELECT} ORDER BY o.placed_at DESC LIMIT 1`, [userId]);
  if (!rows[0]) throw new AppError("NOT_FOUND", "No such order", 404);
  return orderView(rows[0]);
}

export async function cancelOrder(userId: string, orderId: string) {
  const { rowCount } = await pool.query(
    "UPDATE orders SET status='CANCELLED' WHERE id::text=$1 AND user_id=$2 AND status IN ('PLACED','ACCEPTED')",
    [orderId, userId]);
  const order = await trackOrder(userId, orderId);
  if (!rowCount) throw new AppError("CANNOT_CANCEL", `Order is ${order.status} and can no longer be cancelled`);
  return { order_id: order.order_id, status: order.status };
}

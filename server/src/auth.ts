import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { config } from "./config.ts";
import { pool } from "./db.ts";
import { AppError } from "./errors.ts";
import { DIETS, normalizeAllergens } from "./rules.ts";

const CITIES: Record<string, [number, number]> = {
  Bengaluru: [12.968, 77.587], Mumbai: [19.059, 72.878], Delhi: [28.622, 77.215],
  Hyderabad: [17.389, 78.48], Chennai: [13.069, 80.275], Pune: [18.512, 73.874],
};
const ALIASES: Record<string, string> = { bangalore: "Bengaluru", bombay: "Mumbai", "new delhi": "Delhi", madras: "Chennai" };

function cityName(raw: string): string {
  const lower = raw.trim().toLowerCase();
  const city = ALIASES[lower] ?? Object.keys(CITIES).find((c) => c.toLowerCase() === lower);
  if (!city) throw new AppError("BAD_CITY", `City must be one of: ${Object.keys(CITIES).join(", ")}`);
  return city;
}

const DIET_WORDS: Record<string, string> = {
  "non-veg": "nonveg", "non veg": "nonveg", "non-vegetarian": "nonveg", vegetarian: "veg", egg: "eggetarian",
};
const text = (max: number) => z.string().max(max).refine((s) => !/[\u0000-\u001f]/.test(s), "Must be a single line of plain text");

export const profileSchema = z.object({
  diet: z.preprocess((d) => (typeof d === "string" ? DIET_WORDS[d.trim().toLowerCase()] ?? d.trim().toLowerCase() : d), z.enum(DIETS)),
  allergens: z.array(text(30)).max(20).default([]),
  city: text(40),
  budget: z.number().int().positive().max(100000).default(500),
  address: text(300).default(""),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
});
export const credentialsSchema = z.object({ email: z.string().email().max(200), password: z.string().min(8).max(72) });

const sign = (userId: string, version = 0) => jwt.sign({ sub: userId, tv: version }, config.authSecret, { expiresIn: "30d" });
const unauthorized = () => new AppError("UNAUTHORIZED", "Missing or invalid bearer token", 401);

/** Signature and expiry only. Used to key rate limits before touching the database. */
export function readToken(header: string | undefined): { id: string; version: number } {
  try {
    const token = header?.match(/^Bearer (.+)$/i)?.[1] ?? "";
    const claims = jwt.verify(token, config.authSecret, { algorithms: ["HS256"] }) as jwt.JwtPayload;
    if (!claims.sub) throw new Error("no subject");
    return { id: claims.sub, version: Number(claims.tv ?? 0) };
  } catch {
    throw unauthorized();
  }
}

/** Full check: valid signature, the user still exists, and the token was not revoked. */
export async function authenticate(header: string | undefined): Promise<string> {
  const { id, version } = readToken(header);
  const { rows } = await pool.query("SELECT 1 FROM users WHERE id=$1 AND token_version=$2", [id, version]);
  if (!rows[0]) throw unauthorized();
  return id;
}

/** Makes every older token useless and returns a new one. */
export async function revokeTokens(userId: string): Promise<string> {
  const { rows } = await pool.query("UPDATE users SET token_version=token_version+1 WHERE id=$1 RETURNING token_version", [userId]);
  return sign(userId, rows[0].token_version);
}

function location(p: z.infer<typeof profileSchema>) {
  const city = cityName(p.city);
  const [lat, lng] = CITIES[city];
  return { city, lat: p.lat ?? lat, lng: p.lng ?? lng };
}

export async function createUser(email: string, password: string, profile: unknown): Promise<string> {
  const p = profileSchema.parse(profile);
  const { city, lat, lng } = location(p);
  const hash = await bcrypt.hash(password, 10);
  try {
    const { rows } = await pool.query(
      `INSERT INTO users (email,password_hash,city,address,lat,lng,diet,allergens,budget)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      [email.toLowerCase(), hash, city, p.address, lat, lng, p.diet, normalizeAllergens(p.allergens), p.budget],
    );
    return sign(rows[0].id);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new AppError("EMAIL_TAKEN", "That email is already registered", 409);
    throw e;
  }
}

export const createEvalUser = (profile: unknown) =>
  createUser(`eval-${randomUUID()}@eval.local`, randomUUID(), profile);

// Compared when the email is unknown, so response time does not reveal which emails have accounts.
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), 10);

export async function login(email: string, password: string): Promise<string> {
  const { rows } = await pool.query("SELECT id, password_hash, token_version FROM users WHERE email=$1", [email.toLowerCase()]);
  const matches = await bcrypt.compare(password, rows[0]?.password_hash ?? DUMMY_HASH);
  if (!rows[0] || !matches) throw new AppError("BAD_LOGIN", "Wrong email or password", 401);
  return sign(rows[0].id, rows[0].token_version);
}

export async function updateProfile(userId: string, profile: unknown) {
  const p = profileSchema.parse(profile);
  const { city, lat, lng } = location(p);
  await pool.query(
    "UPDATE users SET city=$2,address=$3,lat=$4,lng=$5,diet=$6,allergens=$7,budget=$8 WHERE id=$1",
    [userId, city, p.address, lat, lng, p.diet, normalizeAllergens(p.allergens), p.budget],
  );
}

// Pure safety rules. No database, no LLM: easy to read and easy to test.
export const DIETS = ["jain", "veg", "eggetarian", "nonveg"] as const; // strictest first
export type Diet = (typeof DIETS)[number];

export interface DishLike {
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
}

const SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "groundnut", "moongphali", "mungfali"],
  tree_nut: ["tree nut", "cashew", "kaju", "almond", "badam", "pistachio", "pista", "walnut", "akhrot", "hazelnut"],
  dairy: ["dairy", "milk", "lactose", "doodh", "paneer", "cheese", "butter", "ghee", "curd", "dahi", "cream"],
  gluten: ["gluten", "wheat", "gehu", "maida", "celiac", "coeliac"],
  soy: ["soy", "soya", "soybean", "tofu"],
  egg: ["egg", "anda", "ande"],
  shellfish: ["shellfish", "prawn", "shrimp", "crab", "lobster", "jhinga", "crustacean"],
  fish: ["fish", "machli", "machhi"],
};
const GROUPS: Record<string, string[]> = { nut: ["peanut", "tree_nut"], seafood: ["shellfish", "fish"] };
export const KNOWN_ALLERGENS = Object.keys(SYNONYMS);

const hasWord = (text: string, word: string) => new RegExp(`\\b${word}(?:s|es)?\\b`, "i").test(text);
const lookup = (text: string, table: Record<string, string[]>) =>
  Object.entries(table).filter(([, words]) => words.some((w) => hasWord(text, w))).map(([key]) => key);

/** "Tree-Nuts" -> ["tree_nut"], "nuts" -> both nut kinds, "milk products" -> ["dairy"]. Unknown words are kept, never dropped. */
export function normalizeAllergen(raw: string): string[] {
  const text = raw.trim().toLowerCase().replace(/[-_\s]+/g, " ");
  if (!text || /^(none|no|nil|na|n\/a|nothing)$/.test(text)) return [];
  const known = lookup(text, SYNONYMS);
  if (known.length) return known;
  for (const [word, keys] of Object.entries(GROUPS)) if (hasWord(text, word)) return keys;
  return [text];
}
export const normalizeAllergens = (list: string[] = []) => [...new Set(list.flatMap(normalizeAllergen))];

/** Allergies the menu data has no labels for (sesame, mustard...). We must admit we cannot check these. */
export const uncheckedAllergens = (list: string[]) => list.filter((a) => !KNOWN_ALLERGENS.includes(a));

/** Labelled allergens plus anything the dish name or type gives away. */
export function dishAllergens(dish: DishLike): Set<string> {
  const found = new Set([...dish.allergens, ...lookup(dish.name, SYNONYMS)]); // e.g. the dataset has no fish labels
  if (dish.veg_type === "egg") found.add("egg");
  return found;
}

export function dietAllows(diet: Diet, dish: DishLike): boolean {
  if (diet === "nonveg") return true;
  if (diet === "eggetarian") return dish.veg_type === "veg" || dish.veg_type === "egg";
  if (diet === "veg") return dish.veg_type === "veg";
  return dish.veg_type === "veg" && dish.jain_friendly;
}

export function strictest(...diets: (Diet | undefined | null)[]): Diet {
  const given = diets.filter(Boolean) as Diet[];
  return DIETS.find((d) => given.includes(d)) ?? "nonveg";
}

/** Returns why a dish is unsafe, or null if it is safe. */
export function violation(dish: DishLike, diet: Diet, allergens: string[]): string | null {
  if (!dietAllows(diet, dish)) return `${dish.name} is not allowed on a ${diet} diet`;
  const has = dishAllergens(dish);
  const hit = allergens.find((a) => has.has(a) || hasWord(dish.name, a.replace(/[^a-z ]/g, "")));
  return hit ? `${dish.name} contains ${hit.replace("_", " ")}` : null;
}

export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(bLat - aLat) / 2) ** 2 +
    Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}

/** ETA = prep time + travel at 25 km/h. */
export const etaMinutes = (prepMinutes: number, km: number) => Math.ceil(prepMinutes + (km / 25) * 60);

export function isOpenNow(openHours: string, now = new Date()): boolean {
  const [from, to] = openHours.split("-").map((t) => Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]));
  const ist = (now.getUTCHours() * 60 + now.getUTCMinutes() + 330) % 1440;
  return from < to ? ist >= from && ist < to : ist >= from || ist < to;
}

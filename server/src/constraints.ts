// Reads safety limits out of the user's own words, so they apply even if the model forgets them.
// Only user messages are ever passed here, never tool results.
import { type Diet, normalizeAllergens, strictest } from "./rules.ts";

export interface Constraints { allergens: string[]; diet?: Diet; maxTotal?: number; maxDishPrice?: number; maxEta?: number }

// Speech recognition in Hindi returns Devanagari, so map the words that matter for safety first.
const HINDI: [RegExp, string][] = [
  [/मूंगफली|मूँगफली/g, "peanut"], [/काजू/g, "cashew"], [/बादाम/g, "almond"], [/दूध|डेयरी/g, "milk"], [/पनीर/g, "paneer"],
  [/अंडा|अंडे|अण्डा/g, "egg"], [/गेहूं|गेहूँ/g, "wheat"], [/सोया/g, "soya"], [/झींगा/g, "prawn"], [/मछली/g, "fish"],
  [/नहीं|नही/g, "nahi"], [/मत/g, "mat"], [/बिना/g, "bina"], [/एलर्जी/g, "allergy"], [/से/g, "se"], [/और/g, "aur"],
  [/शाकाहारी|वेज/g, "vegetarian"], [/नॉन/g, "non"], [/जैन/g, "jain"], [/हाँ|हां/g, "haan"], [/जी(?![\u0900-\u097f])/g, "ji"], [/कर दो/g, "kar do"],
  [/कम/g, "kam"], [/के अंदर/g, "ke andar"], [/तक/g, "tak"], [/रुपये|रुपए|रुपया/g, "rupees"], [/मिनट/g, "minutes"],
  // The few Telugu words that matter for safety
  [/(?:పల్లీ|వేరుశెనగ)[\u0c00-\u0c7f]*/g, "peanut"], [/పాలు/g, "milk"], [/గుడ్(?:డు|లు)/g, "egg"], [/వద్దు|లేకుండా/g, "nahi"], [/\bpalle*l[iu]+\b/gi, "peanut"], [/\bvaddu\b/gi, "nahi"],
];
export const latin = (text: string) =>
  HINDI.reduce((t, [from, to]) => t.replace(from, ` ${to} `), text)
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();

const WORD = "(?:(?:tree[ _-]?|ground|pea|wal)?nuts?|cashews?|kaju|almonds?|badam|pista(?:chios?)?|moongphali|mungfali|dairy|milk|lactose|doodh|gluten|wheat|soya?|eggs?|anda|ande|shellfish|prawns?|shrimps?|crabs?|seafood|fish|machh?li|sesame|mustard)";
const LIST = `${WORD}(?:\\s*(?:,|and|or|nor|&|aur|ya)+\\s*(?:no\\s+)?${WORD})*`;
const PATTERNS = [
  new RegExp(`\\b(?:no|without|avoid|skip|minus|bina|free (?:of|from)|allerg(?:ic|y|ies)(?: (?:to|from|is|are))?:?|intoleran(?:t|ce) to|(?:can'?t|cannot|can not|don'?t|do not|never|shouldn'?t) (?:eat|have|want|take|like|add|include))\\s+(?:any\\s+|have\\s+|eat\\s+)?(${LIST})\\b`, "gi"),
  new RegExp(`\\b(${LIST})(?:\\s+se)?[ -]?(?:free\\b|allerg(?:y|ic|ies)|intoleran|mat\\b|nahi|ke bina|na ho)`, "gi"),
];

const AMOUNT = "(?:₹|rs\\.?|inr)?\\s*(\\d[\\d,]*(?:\\.\\d+)?)\\s*(k\\b)?";
const NOT_MONEY = "(?!\\s*(?:min|hour|hr|km|cal|kcal|star|people|dish|item|[\\d]))";
const MONEY = [
  new RegExp(`\\b(?:under|below|within|less than|(?:not|no) more than|at most|max(?:imum)?(?: of)?|up ?to|upto|budget(?: of| is| to|:)?|limit(?: of| is| to|:)?)\\s*${AMOUNT}${NOT_MONEY}`, "i"),
  new RegExp(`${AMOUNT}\\s*(?:rupees|rs|bucks|/-)?\\s*(?:ke andar|se kam|tak\\b|max\\b|or less|budget)`, "i"),
];

function readMoney(text: string): number | undefined {
  for (const pattern of MONEY) {
    const m = text.match(pattern);
    if (m) return Math.round(Number(m[1].replaceAll(",", "")) * (m[2] ? 1000 : 1));
  }
}

/** The request without its limits, so "no peanuts under 300" is not read as a dish or a quantity. */
export const stripLimits = (raw: string) =>
  [...PATTERNS, ...MONEY, /\b(?:in|within|under|less than|by)?\s*\d{1,3}\s*min(?:ute)?s?\b/gi, /\bhalf an hour\b/gi]
    .reduce((t, p) => t.replace(p, " "), latin(raw)).replace(/\s+/g, " ").trim();

export function readConstraints(raw: string, previous: Constraints = { allergens: [] }): Constraints {
  const text = latin(raw);
  const found: string[] = [];
  for (const pattern of PATTERNS)
    for (const match of text.matchAll(pattern)) found.push(...match[1].split(/\s*(?:,|\band\b|\bor\b|\bnor\b|&|\baur\b|\bya\b)\s*/i));
  if (/\beggless\b/i.test(text)) found.push("egg");
  const vegan = /\bvegan\b/i.test(text);
  if (vegan) found.push("dairy", "egg");

  // "non-veg is fine" lifts a diet stated earlier in the chat. The profile diet always stays.
  const kept = /\bnon[ -]?veg/i.test(text) ? undefined : previous.diet;
  const jain = /\bjain\b/i.test(text) ? "jain" : undefined;
  const veg = vegan || /(?<!non[ -]?)\b(?:veg|veggie|vegetarian|shakahari)\b/i.test(text) ? "veg" : undefined;
  const egg = /\beggetarian\b/i.test(text) ? "eggetarian" : undefined;
  const diet = jain || veg || egg || kept ? strictest(kept, jain, veg, egg) : undefined;

  const money = readMoney(text);
  const each = /\b(?:each|per (?:dish|item|plate|person|head)|apiece)\b/i.test(text);
  const lifted = /\b(?:no|any|forget the|ignore the|remove the) (?:budget|price limit|limit)\b/i.test(text);
  const eta = /\bhalf an hour\b/i.test(text) ? 30
    : Number(text.match(/\b(?:in|within|under|less than|by|max)\s*(\d{1,3})\s*min/i)?.[1] ?? text.match(/(\d{1,3})\s*min(?:ute)?s?\s*(?:me\b|mein|ke andar|or less|max)/i)?.[1]) || previous.maxEta;

  return {
    allergens: normalizeAllergens([...previous.allergens, ...found]),
    diet,
    maxTotal: lifted ? undefined : money && !each ? money : previous.maxTotal,
    maxDishPrice: lifted ? undefined : money && each ? money : previous.maxDishPrice,
    maxEta: eta,
  };
}

// Consent is read word by word: every word must be on the list and at least one must be a real yes.
// "yes but make it two", "ok" on its own and "yesterday" are not consent.
const YES = new Set("yes y yeah yep yup haan ha haa confirm confirmed avunu అవును ஆம் ஆமாம் ಹೌದು হ্যাঁ हो".split(" "));
const FILLER = new Set("ok okay sure please ji go ahead place it the order now do kar karo bhai that this and".split(" "));
const words = (text: string) => latin(text).toLowerCase().replace(/[.,!?;:"]/g, " ").split(/\s+/).filter(Boolean);
export function isYes(text: string): boolean {
  if (text.includes("?")) return false;
  const w = words(text);
  if (!w.length || w.length > 8 || !w.every((x) => YES.has(x) || FILLER.has(x))) return false;
  return w.some((x) => YES.has(x)) || /\b(?:go ahead|place (?:it|the order)|order it)\b/.test(w.join(" "));
}
const NO = /^(?:no|nope|nahi|na|cancel|cancel it|don't|stop|no thanks|not now|mat karo|nahi chahiye)$/;
export const isNo = (text: string) => NO.test(words(text).join(" "));

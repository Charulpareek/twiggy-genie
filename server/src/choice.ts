// Decides, from the user's own words, whether they chose something. The cart may only change when they did.
import { latin } from "./constraints.ts";

export interface Option {
  dish_id: string; name: string; restaurant_name: string; price: number; eta_minutes: number; rating: number; spice_level: number; veg_type: string;
}

export const NUMBERS: Record<string, number> = {
  one: 1, ek: 1, two: 2, three: 3, teen: 3, four: 4, char: 4, five: 5, paanch: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12,
};
export const NUM = `(\\d{1,2}|${Object.keys(NUMBERS).join("|")})`;
export const toNumber = (s: string) => NUMBERS[s.toLowerCase()] ?? Number(s);

// Every word used in the catalogue's dish names, except ones that are sizes or diets.
const FOOD = new Set(("aloo paratha bhel puri butter chicken chettinad kathi roll chilli paneer chocolate brownie chole bhature crab masala dabeli "
  + "dal makhani egg biryani fried rice fish fry fruit custard grilled bowl gulab jamun hyderabadi idli sambar jeera kadai kung pao lemon "
  + "medu vada millet khichdi mutton mysore dosa tikka salad pani pav bhaji peanut chikki prawn curry quinoa rasmalai rava upma rogan josh "
  + "schezwan sprouts thali dum hakka noodle manchurian").split(" "));
const SPELLINGS: Record<string, string> = {
  rassmalai: "rasmalai", rasmalayi: "rasmalai", briyani: "biryani", biriyani: "biryani", zeera: "jeera", jira: "jeera", panneer: "paneer", panir: "paneer",
  dhosa: "dosa", dosai: "dosa", idly: "idli", parantha: "paratha", daal: "dal", jamoon: "jamun", noodel: "noodle", chiken: "chicken",
};
const DEVANAGARI: [RegExp, string][] = [
  [/बिरयानी/g, "biryani"], [/डोसा|दोसा/g, "dosa"], [/इडली/g, "idli"], [/जीरा/g, "jeera"], [/राइस|चावल/g, "rice"], [/रसमलाई/g, "rasmalai"], [/गुलाब/g, "gulab"],
  [/जामुन/g, "jamun"], [/नूडल्स?/g, "noodle"], [/चिकन/g, "chicken"], [/दाल/g, "dal"], [/पराठा/g, "paratha"], [/मसाला/g, "masala"], [/पानी/g, "pani"], [/पूरी/g, "puri"],
  [/रोल/g, "roll"], [/थाली/g, "thali"], [/खिचड़ी/g, "khichdi"], [/मीठा|मिठाई/g, "meetha"], [/तीखा/g, "teekha"],
  [/और/g, "aur"], [/दिखाओ|दिखाइए|दिखा/g, "dikhao"], [/विकल्प|ऑप्शन/g, "options"], [/कौन/g, "kaun"], [/क्या/g, "kya"], [/बताओ|बताइए/g, "batao"], [/दूसरा/g, "dusra"], [/पहला/g, "pehla"], [/तीसरा/g, "teesra"], [/वाला/g, "wala"],
];
/** Hindi script to English letters, for matching only. */
export const plain = (text: string) => latin(DEVANAGARI.reduce((t, [from, to]) => t.replace(from, ` ${to} `), text));

export const foodWords = (text: string) =>
  plain(text).toLowerCase().split(/[^a-z]+/).map((w) => SPELLINGS[w] ?? w).map((w) => (FOOD.has(w) ? w : w.replace(/s$/, ""))).filter((w) => FOOD.has(w));

const DELEGATES = /\b(?:you (?:choose|pick|decide)|surprise me|your choice|whatever|anything (?:is fine|works|will do)|aap (?:hi )?(?:choose|decide|chun)|kuch bhi)\b/i;
const EDITS = /\b(?:swap|replace|instead|change|switch|badal\w*|make (?:it|that|them)|quantity|double|remove|delete|drop|hata\w*|empty|clear|khali|(?:one|\d+) more|ek aur|kar do)\b/i;
const OTHERS = /\b(?:others?|more (?:options|choices)|else|different|another (?:option|one|restaurant)|koi aur|aur (?:options?|dikha\w*|kuch|kya|batao)|alag|dusra option)\b/i;
const BROWSES = /\b(?:options?|choices?|show|list|suggest\w*|recommend|what|which|compare|kya|kaun\w*|konsa|dikha\w*|batao|bata)\b|\?/i;

export const delegates = (text: string) => DELEGATES.test(plain(text));
export const wantsOthers = (text: string) => OTHERS.test(plain(text));
export const browses = (text: string) => !delegates(text) && (BROWSES.test(plain(text)) || wantsOthers(text));
export const edits = (text: string) => EDITS.test(plain(text)) && !browses(text);
export const wantsUsual = (text: string) => /\b(?:usual|same as last|last order|order again|wahi)\b/i.test(plain(text));
/** They named both the dish and the restaurant, so there is nothing left to choose. */
export const names = (text: string, dish: string, restaurant: string) =>
  plain(text).toLowerCase().includes(restaurant.toLowerCase()) && !browses(text) && foodWords(dish).some((w) => foodWords(text).includes(w));

/** Dishes the user just turned down: "not rasmalai", "rasmalai nahi", "anything except dosa". */
export function rejected(text: string): string[] {
  const t = plain(text);
  const parts = [...t.matchAll(/\b(?:not|no|except|other than|besides|don'?t want|without)\s+((?:[a-z]+\s*){1,2})/gi), ...t.matchAll(/((?:[a-z]+\s+){1,2})(?:nahi|nhi|mat|ke alawa|chhod\w*)\b/gi)];
  return [...new Set(parts.flatMap((m) => foodWords(m[1])))];
}

export function parseQuantity(text: string, place = ""): number | undefined {
  // Restaurant names end in a number ("Tadka Cafe 73"), which is not a quantity.
   const t = plain(text).replace(place, " ").replace(/\b(?:cafe|co|corner|darbar|express|house|hub|junction|kitchen|point)\s+\d{1,3}\b/gi, " ");
  const n = t.match(new RegExp(`\\bfor ${NUM}\\b`, "i"))?.[1] ?? t.match(new RegExp(`\\b${NUM}\\b(?!\\s+(?:option|wala|wali|of (?:the|these)))`, "i"))?.[1];
  return n ? Math.max(1, Math.min(50, toNumber(n))) : undefined;
}

const ORDINALS: [RegExp, number][] = [[/\b(?:first|1st|pehl[aei]|pahla)\b/i, 1], [/\b(?:second|2nd|d(?:oo|u)sr[aei])\b/i, 2], [/\b(?:third|3rd|teesr[aei]|tisra)\b/i, 3], [/\b(?:fourth|4th|chauth[aei])\b/i, 4], [/\b(?:fifth|5th|paanchv[aei]n?)\b/i, 5], [/\b(?:sixth|6th|chhath[aei])\b/i, 6]];

/** Which of the options on screen the user means, or null. */
export function chosen(text: string, options: Option[]): Option | null {
  if (!options.length) return null;
  const t = plain(text).toLowerCase().replace(/[.,!]/g, " ").replace(/\s+/g, " ").trim();
  if (delegates(text) && !foodWords(text).length) return options[0];
  if (browses(text) || rejected(text).length || /\bmake (?:it|that)\b/.test(t)) return null;
  const n = t.match(/\b(?:option|number|no)\s*(\d)\b/)?.[1] ?? t.match(/^(?:add |the )?(\d)(?: ?(?:please|wala|wali|add(?: karo| kar do)?|chahiye|de ?do))?$/)?.[1];
  const at = n ? Number(n) : ORDINALS.find(([p]) => p.test(t))?.[1];
  if (at) return options[at - 1] ?? null;
  if (t.split(" ").length <= 6 && !foodWords(t).length) {
    const by = (f: (o: Option) => number) => [...options].sort((a, b) => f(a) - f(b))[0];
    if (/\b(?:cheapest|sabse sast\w+|sast[aei] wal\w+)\b/.test(t)) return by((o) => o.price);
    if (/\b(?:fastest|quickest|jaldi wal\w+)\b/.test(t)) return by((o) => o.eta_minutes);
    if (/\b(?:best rated|top rated|highest rated)\b/.test(t)) return by((o) => -o.rating);
  }
  const words = foodWords(t);
  const fits = options.filter((o) => {
    const place = t.includes(o.restaurant_name.toLowerCase());
    const dish = words.length > 0 && words.every((w) => foodWords(o.name).includes(w));
    return place ? dish || !words.length : dish && /\b(?:add|this|that|want|take|chahiye|lao|de ?do|wal[aei]|chalega)\b/.test(t);
  });
  return fits.length === 1 ? fits[0] : null;
}

/** Up to six choices: different dishes first, then the same dish from other restaurants. */
export function toOptions(restaurants: any[], limit = 6): Option[] {
  const base = (name: string) => name.split(" (")[0];
  const all: Option[] = restaurants.flatMap((r) => r.matching_dishes.map((d: any) => ({
    dish_id: d.dish_id, name: d.name, restaurant_name: r.name, price: d.price, eta_minutes: d.eta_minutes, rating: d.rating, spice_level: d.spice_level, veg_type: d.veg_type,
  })));
  const picked: Option[] = [];
  const take = (fresh: (o: Option) => boolean) => { for (const o of all) if (picked.length < limit && !picked.includes(o) && fresh(o)) picked.push(o); };
  take((o) => !picked.some((p) => base(p.name) === base(o.name)));
  take((o) => !picked.some((p) => base(p.name) === base(o.name) && p.restaurant_name === o.restaurant_name));
  return picked;
}

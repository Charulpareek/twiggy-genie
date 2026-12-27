// Backup planner: plain rules, no AI model. Used when the model is missing, rate limited or down, so ordering
// keeps working. It goes through the same guarded tool calls, so every safety rule still applies.
import { NUM, delegates, foodWords, names, parseQuantity, plain, rejected, toNumber, wantsOthers, wantsUsual } from "./choice.ts";
import { type Constraints, latin, stripLimits } from "./constraints.ts";
import type { phrases } from "./phrases.ts";

interface Line { dish_id: string; name: string; quantity: number }
interface Past { restaurant_name: string; items: Line[] }
type Run = (name: string, args: Record<string, unknown>) => Promise<{ ok: boolean; data: any }>;
/** What to do after the turn: show the preview, show the options that were found, or just reply. */
export type Outcome = { do: "preview" } | { do: "options"; intro?: string } | { do: "add"; dish_id: string; quantity: number } | { do: "say"; text: string };
export interface LastSearch { args: Record<string, unknown>; quantity: number }

const CUISINES: [RegExp, string][] = [
  [/\bsouth indian\b/i, "South Indian"], [/\bnorth indian\b|\bpunjabi\b/i, "North Indian"], [/\bchinese\b/i, "Chinese"],
  [/\bstreet food\b|\bsnacks?\b|\bchaat\b/i, "Street Food"], [/\bhealthy\b/i, "Healthy"], [/\bsea ?food\b/i, "Seafood"],
  [/\bdess?erts?\b|\bsweets?\b|\bmee?tha\b|\bmithai\b/i, "Desserts"],
];
const overlaps = (item: Line, words: string[]) => words.some((w) => item.name.toLowerCase().includes(w));
const say = (text: string): Outcome => ({ do: "say", text });

export async function basicTurn(raw: string, limits: Constraints, cart: Line[], past: Past[], run: Run, last: LastSearch | undefined, t: ReturnType<typeof phrases>): Promise<Outcome> {
  const text = plain(stripLimits(raw));
  const no = rejected(text);
  const words = [...new Set(foodWords(text))].filter((w) => !no.includes(w));
  const set = (dish_id: string, quantity: number) => run("add_to_cart", { dish_id, quantity, mode: "set" });

  if (/\bcancel\b/i.test(text)) {
    const order = await run("track_order", {});
    if (!order.ok) return say(t.noCancel);
    const done = await run("cancel_order", { order_id: order.data.order_id });
    return say(done.ok ? t.cancelled(order.data.restaurant_name) : done.data.message);
  }
  if (/\b(?:track|status|where is|where's|kahan|how long|kitni der)\b/i.test(text)) {
    const { ok, data } = await run("track_order", {});
    return say(ok ? t.status(data.restaurant_name, data.status, data.eta_minutes) : t.noOrders);
  }
  if (/\b(?:empty|clear|khali)\b/i.test(text) && /\bcart\b/i.test(text)) {
    for (const i of cart) await set(i.dish_id, 0);
    return say(t.emptied);
  }
  if (wantsUsual(text)) {
    if (!past[0]) return say(t.noUsual);
    for (const [n, i] of past[0].items.entries()) {
      const added = await run("add_to_cart", { dish_id: i.dish_id, quantity: i.quantity, mode: "set", replace_cart: n === 0 });
      if (!added.ok) return say(t.cantAdd(added.data.message));
    }
    return { do: "preview" };
  }

  const target = () => (cart.length === 1 ? cart[0] : cart.find((i) => overlaps(i, words)));
  const count = text.match(new RegExp(`\\b(?:make (?:it|that|them)|change (?:it|that) to|quantity)\\s+(?:to\\s+)?${NUM}\\b`, "i"))?.[1]
    ?? text.match(new RegExp(`\\b${NUM}\\s+kar ?do\\b`, "i"))?.[1] ?? (/\bdo\s+kar ?do\b/i.test(text) ? "2" : undefined);
  if (count) {
    if (!cart.length) return say(t.howMany);
    const item = target();
    if (!item) return say(t.whichLine(cart.map((i) => i.name)));
    const res = await set(item.dish_id, toNumber(count));
    return res.ok ? { do: "preview" } : say(res.data.message);
  }
  if (/\b(?:remove|delete|drop|hata\w*)\b/i.test(text) && cart.length) {
    const item = target();
    if (!item) return say(t.whichLine(cart.map((i) => i.name)));
    await set(item.dish_id, 0);
    return cart.length > 1 ? { do: "preview" } : say(t.emptied);
  }

  const spice = /\b(?:less spicy|not (?:too )?spicy|mild|light|kam (?:mirchi|teekha|spicy))\b/i.test(text) ? { max_spice: 2 }
    : /\b(?:spicy|spicier|tee?kha|hot)\b/i.test(text) ? { min_spice: 3 } : {};

  if (cart.length > 0 && !wantsOthers(text.replace(/something else/i, "")) && /\b(?:swap|replace|instead|change|switch|badal\w*)\b/i.test(text)) {
    const [before, after = ""] = text.split(/\b(?:for|with|to)\b/i, 2);
    const old = cart.length === 1 ? cart[0] : cart.find((i) => overlaps(i, foodWords(before)));
    if (!old) return say(t.whichLine(cart.map((i) => i.name)));
    const view = await run("view_cart", {});
    const menu = await run("get_menu", { restaurant_id: view.data.restaurant_id });
    const was = menu.data.dishes?.find((d: any) => d.dish_id === old.dish_id)?.spice_level ?? 5;
    const wanted = foodWords(after);
    const fits = (d: any) => d.dish_id !== old.dish_id && d.name.split(" (")[0] !== old.name.split(" (")[0]
      && wanted.every((w) => d.name.toLowerCase().includes(w))
      && (!/less spicy|mild/i.test(text) || d.spice_level < was) && (!/spicier|more spicy/i.test(text) || d.spice_level > was);
    const pick = menu.data.dishes?.filter(fits).sort((a: any, b: any) => b.rating - a.rating)[0];
    if (!pick) return say(t.swapNone(view.data.restaurant_name));
    const added = await set(pick.dish_id, old.quantity);
    if (!added.ok) return say(added.data.message);
    await set(old.dish_id, 0);
    return { do: "preview" };
  }

  if (!words.length && cart.length && /\b(?:cart|preview|checkout|total|place|order it)\b/i.test(text) && !delegates(text)) return { do: "preview" };

  const cuisine = CUISINES.find(([p]) => p.test(text))?.[1];
  const place = text.match(/\bfrom\s+([a-z]+(?:\s[a-z]+)?\s\d+)/i)?.[1] ?? text.match(/\b([A-Z][a-z]+ [A-Z][a-z]+ \d+)\b/)?.[1];
  const dietAsked = /\b(?:jain|veg|vegetarian|vegan|veggie|eggless|non[ -]?veg)\b/i.test(latin(raw));
  const named = words.length || cuisine || place || Object.keys(spice).length || dietAsked;
  const again = !named && last && (wantsOthers(text) || no.length || /\b(?:options?|dikha\w*|show)\b/i.test(text));
  if (!named && !again && !delegates(text) && stripLimits(raw) === latin(raw)) return say(t.mood); // no limit stated in this message either

  const quantity = parseQuantity(text, place) ?? (again ? last.quantity : 1);
  const query = [...(place ? foodWords(text.replace(place, "")).filter((w) => !no.includes(w)) : words), place].filter(Boolean).join(" ");
  const args = again ? { ...last.args } : { ...(query && { query }), ...(cuisine && !place && !words.length && { cuisine }), ...spice };
  const res = await run("search_restaurants", { ...args, limit: 10 });
  if (!res.ok) return say(res.data.message);

  const best = res.data.restaurants[0]?.matching_dishes[0];
  if (best && (delegates(text) || names(raw, best.name, res.data.restaurants[0].name))) return { do: "add", dish_id: best.dish_id, quantity };
  if (best) return { do: "options" };
  if (again) return say(t.noMore);

  const what = query || cuisine || "";
  const why = res.data.closed_restaurants.length ? t.closed(res.data.closed_restaurants[0])
    : place && !res.data.hidden_unsafe_count ? t.noPlace(place)
    : res.data.hidden_unsafe_count ? t.unsafe(what) : t.none(what, limits.maxTotal ?? limits.maxDishPrice, limits.maxEta);
  // Show the closest safe dishes instead, one search word at a time.
  for (const w of words.length ? words : place ? [""] : []) {
    const near = await run("search_restaurants", { ...(w && { query: w }), ...spice, limit: 10 });
    if (near.data.restaurants?.length) return { do: "options", intro: `${why} ${t.nearby}` };
  }
  return say(`${why} ${t.tryOther}`);
}

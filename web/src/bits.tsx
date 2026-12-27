import type { ReactNode } from "react";

/** The square-and-dot mark that Indian packaging and menus use. */
export const DietMark = ({ type }: { type: string }) => (
  <span className={`mark ${type}`} role="img" aria-label={type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian"} />
);

const PATHS: Record<string, ReactNode> = {
  mic: <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />,
  send: <path d="M4 12h15M13 6l6 6-6 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  minus: <path d="M6 12h12" />,
  plus: <path d="M6 12h12M12 6v12" />,
};
export const Icon = ({ name }: { name: string }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[name]}</svg>
);

/** One plain sentence per tool call, so the trace can be read without opening the JSON. */
export function describeTool(name: string, args: any, ok?: boolean, result?: any): string {
  if (result?.error === "HIGH_VALUE_CONFIRMATION_REQUIRED") return "Held: orders above ₹2,000 need a second yes";
  if (ok === false) return `Blocked: ${result?.message ?? "that did not work"}`;
  const done = ok !== undefined;
  switch (name) {
    case "search_restaurants": {
      const what = [args.query && `“${args.query}”`, args.cuisine, args.max_price && `under ₹${args.max_price}`, args.max_eta_minutes && `within ${args.max_eta_minutes} min`].filter(Boolean).join(", ") || "everything nearby";
      const hidden = result?.hidden_unsafe_count ? `, ${result.hidden_unsafe_count} unsafe dishes hidden` : "";
      return done ? `Searched ${what}: ${result.total_matches} ${result.total_matches === 1 ? "place" : "places"}${hidden}` : `Searching ${what}`;
    }
    case "get_menu": return done ? `Read the menu of ${result.name}: ${result.dishes.length} dishes safe for you` : "Reading a menu";
    case "add_to_cart": return !done ? "Updating your cart" : args.quantity === 0 ? "Removed a dish from your cart" : `Updated your cart: ₹${result.total}`;
    case "view_cart": return "Checked your cart";
    case "preview_order": return done ? "Checked safety and total, and made a preview" : "Preparing a preview";
    case "place_order": return done ? "Placed the order" : "Placing the order";
    case "track_order": return "Looked up your order";
    case "cancel_order": return done ? "Cancelled the order" : "Cancelling the order";
    default: return name;
  }
}

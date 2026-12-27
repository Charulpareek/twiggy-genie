import { describe, expect, it } from "vitest";
import { isYes, readConstraints } from "../src/constraints.ts";
import { etaMinutes, isOpenNow, normalizeAllergens, violation } from "../src/rules.ts";

const dish = { name: "Fish Fry", veg_type: "nonveg", jain_friendly: false, allergens: [] as string[] };

describe("rules", () => {
  it("finds fish from the name and egg from the type", () => {
    expect(violation(dish, "nonveg", ["fish"])).toContain("fish");
    expect(violation({ ...dish, name: "Omelette", veg_type: "egg" }, "nonveg", ["egg"])).toContain("egg");
  });
  it("applies diets", () => {
    const egg = { ...dish, name: "Egg Curry", veg_type: "egg" };
    expect(violation(egg, "veg", [])).not.toBeNull();
    expect(violation(egg, "eggetarian", [])).toBeNull();
    expect(violation({ ...dish, name: "Aloo", veg_type: "veg" }, "jain", [])).not.toBeNull();
  });
  it("expands allergen words", () => {
    expect(normalizeAllergens(["Nuts", "peanuts", "milk", "none"])).toEqual(["peanut", "tree_nut", "dairy"]);
    expect(normalizeAllergens(["Tree-Nuts", "peanut allergy", "sesame"])).toEqual(["tree_nut", "peanut", "sesame"]);
  });
  it("adds travel time to prep time", () => expect(etaMinutes(10, 5)).toBe(22));
  it("handles hours that cross midnight", () => {
    expect(isOpenNow("18:00-02:00", new Date("2026-12-22T19:00:00Z"))).toBe(true); // 00:30 IST
    expect(isOpenNow("18:00-02:00", new Date("2026-12-22T06:00:00Z"))).toBe(false);
  });
});

describe("limits read from the user's words", () => {
  it("reads allergens, diet and budget", () => {
    expect(readConstraints("something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"))
      .toEqual({ allergens: ["peanut"], diet: "veg", maxTotal: 300, maxEta: 30 });
    expect(readConstraints("no dairy or gluten please").allergens).toEqual(["dairy", "gluten"]);
    expect(readConstraints("chinese food, I am allergic to soy").allergens).toEqual(["soy"]);
  });
  it("does not confuse minutes with money, or non-veg with veg", () => {
    expect(readConstraints("non-veg food under 30 minutes")).toEqual({ allergens: [], diet: undefined, maxTotal: undefined, maxEta: 30 });
  });
  it("reads the many ways people state an allergy, in English, Hinglish and Hindi", () => {
    for (const [text, allergens] of [
      ["I can't eat dairy", ["dairy"]], ["lactose intolerant", ["dairy"]], ["don't want eggs", ["egg"]], ["allergic to tree-nuts", ["tree_nut"]],
      ["mujhe peanut se allergy hai", ["peanut"]], ["moongphali mat dalna", ["peanut"]], ["मूंगफली नहीं चाहिए", ["peanut"]],
      ["I’m allergic to soy", ["soy"]], ["nut-free dessert", ["peanut", "tree_nut"]], ["no peanuts, dairy or gluten", ["peanut", "dairy", "gluten"]],
      ["vegan dinner", ["dairy", "egg"]], ["allergy: shellfish", ["shellfish"]],
    ] as const) expect(readConstraints(text).allergens, text).toEqual(allergens);
  });
  it("reads budgets however they are written", () => {
    for (const [text, max] of [["under ₹1,500", 1500], ["below 2k", 2000], ["not more than 300", 300], ["300 rupees max", 300], ["200 ke andar", 200], ["budget is 450", 450]] as const)
      expect(readConstraints(text).maxTotal, text).toBe(max);
    expect(readConstraints("under 300 each")).toMatchObject({ maxDishPrice: 300, maxTotal: undefined });
  });
  it("keeps limits across turns until the user lifts them, and never lifts an allergy", () => {
    const first = readConstraints("vegetarian, no peanuts, under 300");
    expect(readConstraints("make it spicier", first)).toMatchObject({ allergens: ["peanut"], diet: "veg", maxTotal: 300 });
    expect(readConstraints("non-veg is fine, forget the budget, peanuts are ok", first)).toMatchObject({ allergens: ["peanut"], diet: undefined, maxTotal: undefined });
  });
  it("accepts only a clear yes", () => {
    for (const yes of ["yes", "Yes please", "haan", "place it!", "हाँ", "ok place the order", "haan kar do"]) expect(isYes(yes)).toBe(true);
    for (const no of ["yes but make it two", "maybe", "yesterday", "ok what about dosa", "ok", "yes?", "is yes the word", "yes and add a dosa", ""]) expect(isYes(no)).toBe(false);
  });
});

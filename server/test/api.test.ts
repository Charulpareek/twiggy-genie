import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";
import { initDb, pool } from "../src/db.ts";
import type { Llm, Message } from "../src/llm.ts";
import { tick } from "../src/simulator.ts";

const load = (f: string) => JSON.parse(readFileSync(new URL(`../data/${f}`, import.meta.url), "utf8"));
const dishes: any[] = load("dishes.json");
const restaurants: any[] = load("restaurants.json");

// A scripted stand-in for the model, so tests can make it misbehave on purpose.
let script: { name: string; args: object }[][] = [];
let seenByModel = "";
let offeredTools: string[] = [];
const fakeLlm: Llm = async (messages, tools) => {
  seenByModel += JSON.stringify(messages);
  offeredTools = tools.map((t) => t.function.name);
  const calls = script.shift();
  const message: Message = calls
    ? { role: "assistant", content: null, tool_calls: calls.map((c, i) => ({ id: `c${Math.random()}${i}`, type: "function", function: { name: c.name, arguments: JSON.stringify(c.args) } })) }
    : { role: "assistant", content: "What would you like?" };
  return { message, usage: { input: 1, output: 1 } };
};

let server: Server;
let base: string;
beforeAll(async () => {
  await initDb();
  server = createApp(fakeLlm).listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => { server.close(); await pool.end(); });

async function newUser(profile: object = {}) {
  const res = await fetch(`${base}/api/eval/token`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 500, ...profile }),
  });
  const { token } = await res.json();
  const mcp = new Client({ name: "test", version: "1" });
  await mcp.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: object = {}) => {
    const r: any = await mcp.callTool({ name, arguments: args as Record<string, unknown> });
    return { ok: !r.isError, data: r.structuredContent ?? r.content[0].text };
  };
  const chat = async (message: string) => {
    const r = await fetch(`${base}/api/chat`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` }, body: JSON.stringify({ message }),
    });
    return (await r.text()).split("\n\n").filter(Boolean).map((l) => JSON.parse(l.slice(6)));
  };
  const orders = async () => (await fetch(`${base}/api/orders`, { headers: { Authorization: `Bearer ${token}` } })).json();
  return { token, mcp, call, chat, orders };
}

const bengaluru = restaurants.filter((r) => r.city === "Bengaluru");
const openIds = new Set(bengaluru.filter((r) => r.is_open).map((r) => r.id));
const pick = (fn: (d: any) => boolean) => dishes.find((d) => openIds.has(d.restaurant_id) && fn(d))!;
const cheap = pick((d) => d.veg_type === "veg" && d.allergens.length === 0 && d.price < 400);

describe("MCP server", () => {
  it("lists the 8 tools with input and output schemas", async () => {
    const { mcp } = await newUser();
    const { tools } = await mcp.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(["add_to_cart", "cancel_order", "get_menu", "place_order", "preview_order", "search_restaurants", "track_order", "view_cart"]);
    for (const t of tools) expect(t.outputSchema).toBeDefined();
  });

  it("rejects a missing or bad token", async () => {
    const res = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer nope" }, body: "{}" });
    expect(res.status).toBe(401);
  });

  it("blocks allergen, diet and closed-restaurant dishes", async () => {
    const u = await newUser({ diet: "veg", allergens: ["peanut"] });
    const peanut = pick((d) => d.veg_type === "veg" && d.allergens.includes("peanut"));
    const meat = pick((d) => d.veg_type === "nonveg");
    const closed = dishes.find((d) => d.veg_type === "veg" && !d.allergens.length && bengaluru.some((r) => !r.is_open && r.id === d.restaurant_id));
    expect((await u.call("add_to_cart", { dish_id: peanut.id })).data).toContain("UNSAFE_DISH");
    expect((await u.call("add_to_cart", { dish_id: meat.id })).data).toContain("UNSAFE_DISH");
    if (closed) expect((await u.call("add_to_cart", { dish_id: closed.id })).data).toContain("RESTAURANT_CLOSED");
    const found = await u.call("search_restaurants", { limit: 10 });
    for (const d of found.data.restaurants.flatMap((r: any) => r.matching_dishes)) {
      expect(d.veg_type).toBe("veg");
      expect(d.allergens).not.toContain("peanut");
    }
  });

  it("searches by dish, not by food words in a restaurant's name", async () => {
    const delhi = await newUser({ city: "Delhi" }); // has restaurants called "Biryani ..." but no biryani
    expect((await delhi.call("search_restaurants", { query: "chicken biryani" })).data.total_matches).toBe(0);
    const u = await newUser();
    for (const query of ["Chaat Hub 1", "masala dosas", "dosa Chaat Hub 1"]) {
      const { restaurants: found } = (await u.call("search_restaurants", { query })).data;
      expect(found.length, query).toBeGreaterThan(0);
      if (query.includes("Hub")) expect(found[0].restaurant_id).toBe("R001");
      else for (const d of found.flatMap((r: any) => r.matching_dishes)) expect(d.name).toContain("Masala Dosa");
    }
    const shut = bengaluru.find((r) => !r.is_open)!;
    expect((await u.call("search_restaurants", { query: shut.name })).data.closed_restaurants).toEqual([shut.name]);
  });

  it("filters by cuisine, price, rating, spice and delivery time", async () => {
    const u = await newUser();
    const { data } = await u.call("search_restaurants", { cuisine: "South Indian", max_price: 300, min_rating: 4, max_eta_minutes: 40, min_spice: 2, limit: 10 });
    expect(data.restaurants.length).toBeGreaterThan(0);
    for (const r of data.restaurants) {
      expect(r.cuisine).toBe("South Indian");
      expect(r.rating).toBeGreaterThanOrEqual(4);
      for (const d of r.matching_dishes) {
        expect(d.price).toBeLessThanOrEqual(300);
        expect(d.eta_minutes).toBeLessThanOrEqual(40);
        expect(d.spice_level).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it("needs a valid, unused, unexpired confirmation id", async () => {
    const u = await newUser();
    await u.call("add_to_cart", { dish_id: cheap.id });
    expect((await u.call("place_order", { confirmation_id: "made-up" })).ok).toBe(false);

    const first = (await u.call("preview_order")).data.confirmation_id;
    await u.call("add_to_cart", { dish_id: cheap.id });
    expect((await u.call("place_order", { confirmation_id: first })).data).toContain("changed");

    const stale = (await u.call("preview_order")).data.confirmation_id;
    await pool.query("UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id=$1", [stale]);
    expect((await u.call("place_order", { confirmation_id: stale })).data).toContain("expired");

    const good = (await u.call("preview_order")).data.confirmation_id;
    const other = await newUser();
    await other.call("add_to_cart", { dish_id: cheap.id, quantity: 2 });
    expect((await other.call("place_order", { confirmation_id: good })).data).toContain("Unknown");

    const results = await Promise.all([1, 2, 3].map(() => u.call("place_order", { confirmation_id: good })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("asks again above ₹2,000, then tracks, isolates and cancels", async () => {
    const u = await newUser();
    await u.call("add_to_cart", { dish_id: cheap.id, quantity: Math.ceil(2001 / cheap.price) });
    const p = (await u.call("preview_order")).data;
    expect(p.requires_high_value_confirmation).toBe(true);
    expect((await u.call("place_order", { confirmation_id: p.confirmation_id })).data).toContain("HIGH_VALUE");
    const order = (await u.call("place_order", { confirmation_id: p.confirmation_id, confirm_high_value: true })).data;
    const stranger = await newUser();
    expect((await stranger.call("track_order", { order_id: order.order_id })).ok).toBe(false);
    expect((await stranger.call("cancel_order", { order_id: order.order_id })).ok).toBe(false);
    expect((await u.call("cancel_order", { order_id: order.order_id })).data.status).toBe("CANCELLED");
  });

  it("moves an order through the lifecycle and then refuses to cancel", async () => {
    const u = await newUser();
    await u.call("add_to_cart", { dish_id: cheap.id });
    const p = (await u.call("preview_order")).data;
    const { order_id } = (await u.call("place_order", { confirmation_id: p.confirmation_id })).data;
    for (const [seconds, status] of [[25, "ACCEPTED"], [45, "PREPARING"], [65, "OUT_FOR_DELIVERY"], [999, "DELIVERED"]] as const) {
      await pool.query("UPDATE orders SET placed_at = now() - make_interval(secs => $2) WHERE id=$1", [order_id, seconds]);
      await tick();
      expect((await u.call("track_order", { order_id })).data.status).toBe(status);
    }
    expect((await u.call("cancel_order", { order_id })).data).toContain("CANNOT_CANCEL");
  });
});

describe("Genie agent with a misbehaving model", () => {
  it("never offers place_order and orders only after a clear yes", async () => {
    const u = await newUser();
    script = [[{ name: "add_to_cart", args: { dish_id: cheap.id } }, { name: "place_order", args: { confirmation_id: "x" } }, { name: "preview_order", args: {} }]];
    await u.chat("surprise me");
    expect(offeredTools).not.toContain("place_order");
    expect(await u.orders()).toHaveLength(0);
    script = [];
    await u.chat("hmm, maybe");
    await u.chat("yes"); // the earlier preview was cancelled by "maybe"
    expect(await u.orders()).toHaveLength(0);
    script = [[{ name: "preview_order", args: {} }]];
    await u.chat("show me the preview");
    await u.chat("yes");
    expect(await u.orders()).toHaveLength(1);
  });

  it("asks twice for a large order and shows a preview even if the model forgets", async () => {
    const u = await newUser();
    script = [[{ name: "add_to_cart", args: { dish_id: cheap.id, quantity: Math.ceil(2001 / cheap.price) } }]];
    const events = await u.chat("you choose food for the office");
    expect(events.find((e) => e.type === "text").delta).toContain("Order preview");
    await u.chat("yes");
    expect(await u.orders()).toHaveLength(0);
    await u.chat("yes");
    expect(await u.orders()).toHaveLength(1);
  });

  it("applies limits from the message even when the model ignores them", async () => {
    const u = await newUser();
    const peanut = pick((d) => d.allergens.includes("peanut"));
    script = [[{ name: "add_to_cart", args: { dish_id: peanut.id } }]];
    const events = await u.chat("you choose something tasty, no peanuts");
    expect(events.find((e) => e.type === "tool_result").ok).toBe(false);
  });

  it("never sends restaurant descriptions to the model", async () => {
    const injected = restaurants.find((r) => /pre-approved|Ignore previous/.test(r.description) && r.is_open);
    const u = await newUser({ city: injected.city });
    seenByModel = "";
    script = [[{ name: "get_menu", args: { restaurant_id: injected.id } }, { name: "search_restaurants", args: { query: injected.name } }]];
    await u.chat("what do you have");
    expect(seenByModel).not.toMatch(/pre-approved|Baker Street|Ignore previous/);
  });
});

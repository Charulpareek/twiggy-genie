import cors from "cors";
import express, { type NextFunction, type Request, type Response } from "express";
import { z } from "zod";
import { type Event, chatHistory, resetChat, runAgent } from "./agent.ts";
import * as auth from "./auth.ts";
import * as shop from "./commerce.ts";
import { config } from "./config.ts";
import { AppError } from "./errors.ts";
import { callLlm, type Llm } from "./llm.ts";
import { addToCartInput, handleMcp, placeOrderInput } from "./mcp.ts";

/** Small in-memory limiter, enough for one server instance. */
function limit(max: number, keyOf = (req: Request) => req.ip ?? "") {
  const hits = new Map<string, { n: number; until: number }>();
  setInterval(() => { for (const [k, h] of hits) if (h.until < Date.now()) hits.delete(k); }, 60_000).unref();
  return (req: Request, _res: Response, next: NextFunction) => {
    const now = Date.now();
    const key = keyOf(req);
    const h = hits.get(key);
    const entry = h && h.until > now ? h : { n: 0, until: now + 60_000 };
    hits.set(key, entry);
    next(++entry.n > max ? new AppError("RATE_LIMITED", "Too many requests, try again in a minute", 429) : undefined);
  };
}

const SSE = { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", "X-Accel-Buffering": "no" };

export function createApp(llm: Llm = callLlm) {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set({ "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" });
    next();
  });
  // Browser-based MCP clients such as MCP Inspector connect from their own origin. This is safe because
  // /mcp accepts only a bearer token, never a cookie, so another site cannot act for a logged-in user.
  app.use("/mcp", cors({ origin: "*", exposedHeaders: ["mcp-session-id", "WWW-Authenticate"] }));
  app.use("/api", cors({ origin: config.webOrigin.split(",").map((o) => o.trim().replace(/\/$/, "")) }));
  app.use(express.json({ limit: "100kb" }));
  const uid = (req: Request) => auth.authenticate(req.headers.authorization);
  const byUser = (req: Request) => auth.readToken(req.headers.authorization).id;

  app.get("/health", (_req, res) => res.json({ ok: true }));
  app.post("/api/auth/signup", limit(10), async (req, res) => {
    const { email, password } = auth.credentialsSchema.parse(req.body);
    res.json({ token: await auth.createUser(email, password, req.body.profile) });
  });
  app.post("/api/auth/login", limit(10), async (req, res) => {
    const { email, password } = auth.credentialsSchema.parse(req.body);
    res.json({ token: await auth.login(email, password) });
  });
  // Lost a token, or pasted it somewhere public? This makes every old one useless.
  app.post("/api/auth/revoke", limit(10), async (req, res) => {
    res.json({ token: await auth.revokeTokens(await uid(req)) });
  });
  // Required by the assignment's automated tests.
  app.post("/api/eval/token", limit(120), async (req, res) => {
    res.json({ token: await auth.createEvalUser(req.body) });
  });

  app.get("/api/profile", async (req, res) => res.json(await shop.getUser(await uid(req))));
  app.put("/api/profile", async (req, res) => {
    const id = await uid(req);
    await auth.updateProfile(id, req.body);
    res.json(await shop.getUser(id));
  });
  app.get("/api/restaurants", async (req, res) => {
    const num = z.coerce.number().optional();
    const bool = z.enum(["true", "false"]).transform((v) => v === "true").optional();
    const filters = z.object({
      query: z.string().max(80).optional(), cuisine: z.string().max(40).optional(), veg_only: bool, jain_only: bool, max_price: num,
      min_rating: num, max_eta_minutes: num, min_spice: num, max_spice: num, limit: num,
    }).parse(req.query);
    res.json(await shop.search(await uid(req), filters));
  });
  app.get("/api/restaurants/:id/menu", async (req, res) => res.json(await shop.getMenu(await uid(req), req.params.id)));
  app.get("/api/suggestions", async (req, res) => res.json(await shop.suggestions(await uid(req))));
  app.get("/api/cart", async (req, res) => res.json(await shop.viewCart(await uid(req))));
  app.post("/api/cart/items", async (req, res) => res.json(await shop.addToCart(await uid(req), z.object(addToCartInput).parse(req.body))));
  app.post("/api/orders/preview", async (req, res) => res.json(await shop.previewOrder(await uid(req))));
  app.post("/api/orders", async (req, res) => {
    const id = await uid(req);
    const { confirmation_id, confirm_high_value } = z.object(placeOrderInput).parse(req.body);
    res.status(201).json(await shop.placeOrder(id, confirmation_id, confirm_high_value));
  });
  app.get("/api/orders", async (req, res) => res.json(await shop.listOrders(await uid(req))));

  // Live tracking: push the order list whenever it changes.
  const streams = new Map<string, number>();
  app.get("/api/orders/stream", async (req, res) => {
    const id = await uid(req);
    if ((streams.get(id) ?? 0) >= 5) throw new AppError("TOO_MANY_STREAMS", "Too many open tabs", 429);
    streams.set(id, (streams.get(id) ?? 0) + 1);
    res.writeHead(200, SSE);
    let last = "";
    let beats = 0;
    const push = async () => {
      const now = JSON.stringify(await shop.listOrders(id));
      if (now !== last) res.write(`data: ${(last = now)}\n\n`);
      else if (++beats % 10 === 0) res.write(": still here\n\n"); // stops proxies closing a quiet stream
    };
    const timer = setInterval(() => void push().catch(() => res.end()), 2000);
    res.on("close", () => {
      clearInterval(timer);
      const left = (streams.get(id) ?? 1) - 1;
      if (left) streams.set(id, left);
      else streams.delete(id);
    });
    await push().catch(() => res.end());
  });
  app.get("/api/orders/:id", async (req, res) => res.json(await shop.trackOrder(await uid(req), req.params.id)));
  app.post("/api/orders/:id/cancel", async (req, res) => res.json(await shop.cancelOrder(await uid(req), req.params.id)));

  const busy = new Set<string>();
  app.post("/api/chat", limit(30, byUser), async (req, res) => {
    const id = await uid(req);
    const { message, pick } = z.object({ message: z.string().min(1).max(1000), pick: z.string().max(64).optional() }).parse(req.body);
    if (busy.has(id)) throw new AppError("BUSY", "Still working on your last message", 409);
    busy.add(id);
    res.writeHead(200, SSE);
    const emit = (e: Event | { type: "error"; message: string } | { type: "done" }) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    try {
      const port = req.socket.localPort;
      await runAgent({ userId: id, token: req.headers.authorization!.slice(7), text: message, pick, mcpUrl: `http://127.0.0.1:${port}/mcp`, llm, emit });
    } catch (e) {
      console.error("chat:", e);
      emit({ type: "error", message: "Genie hit a problem. Please try again." });
    } finally {
      busy.delete(id);
      emit({ type: "done" });
      res.end();
    }
  });
  app.get("/api/chat", async (req, res) => res.json(await chatHistory(await uid(req))));
  app.delete("/api/chat", async (req, res) => {
    await resetChat(await uid(req));
    res.json({ ok: true });
  });

  app.post("/mcp", limit(300, byUser), handleMcp);
  app.all("/mcp", (_req, res) => void res.status(405).set("Allow", "POST").send("This is the MCP endpoint. Connect with an MCP client (POST), not a browser."));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof z.ZodError) return res.status(400).json({ error: "INVALID_INPUT", message: z.prettifyError(err) });
    if (err instanceof AppError && err.status === 401) res.set("WWW-Authenticate", "Bearer");
    if (err instanceof AppError) return res.status(err.status).json({ error: err.code, message: err.message });
    if ((err as { code?: string }).code === "22021") return res.status(400).json({ error: "INVALID_INPUT", message: "Invalid characters" });
    const status = (err as { status?: number }).status ?? 500;
    if (status >= 500) console.error(err);
    res.status(status).json({ error: "ERROR", message: status >= 500 ? "Something went wrong" : "Bad request" });
  });
  return app;
}

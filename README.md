# Twiggy Genie

Order food from any MCP-capable assistant, or from Twiggy's own chat.

* `server/`: Commerce API, MCP server (`/mcp`), Genie agent, order simulator, evals, tests
* `web/`: React chat app with voice ordering, readable tool trace, live cart and order tracking

**Try it in one click:** open the web app and press "Try the demo" (veg, peanut allergy, Bengaluru).

|Brief|Where|
|-|-|
|M1 Auth and profile|`server/src/auth.ts`|
|M2 Commerce API and lifecycle|`server/src/commerce.ts`, `simulator.ts`, `app.ts`|
|M3 MCP server|`server/src/mcp.ts`|
|M4 Genie agent|`server/src/agent.ts`, backup planner in `basic.ts`|
|M5 Guardrails in code|`server/src/rules.ts`, `constraints.ts`; attacks in `server/test/attacks.test.ts`|
|M6 Evals|`server/scripts/eval.ts`|
|G1 Streaming and trace, G2 "my usual", G3 live tracking (SSE)|`agent.ts`, `app.ts`, `web/src/App.tsx`|
|Bonus: voice, Hinglish and Hindi, time-of-day ideas, food types available in your city|`web/src/voice.ts`, `constraints.ts`, `commerce.suggestions`|
|Dish drawings (original SVG, no image files)|`web/src/food.tsx`|

## Live

* Web app: https://twiggy-genie-beta-tawny.vercel.app (or press "Try the demo")
* API and MCP endpoint: https://twiggy-genie-production-9e76a0d8.up.railway.app/mcp

**\*\*Test login:\*\* `judge@twiggy.test` / `TwiggyTest2026`**

## Feature status

|Feature|Status|
|-|-|
|M1 Auth and profile|Done|
|M2 Commerce API and order lifecycle|Done|
|M3 MCP server, 8 tools|Done|
|M4 Genie agent|Done|
|M5 Guardrails in code|Done|
|M6 Evals|Done, 39 of 40 with the AI model|
|G1 Streaming and tool trace, G2 "my usual", G3 live tracking|Done|
|Bonus: voice, Hinglish and Hindi, time-of-day ideas|Done|
|Bonus: group orders, weather suggestions|Not built|

## AI usage log

* FILL-IN: which AI tools you used to write the code, and for what.
* Claude: checked the project against the brief, fixed two bugs (the order simulator kept the database awake; restaurant numbers were read as quantities), and guided deployment.

## Run locally

Needs Node 22.12+ and Postgres (`docker compose up -d db`, or a Neon connection string).

```bash
cd server \&\& npm install \&\& cp .env.example .env   # fill AUTH\_SECRET and LLM\_API\_KEY
npm run dev                                        # creates tables and seeds on start

cd web \&\& npm install \&\& cp .env.example .env
npm run dev                                        # http://localhost:5173
```

## Get a test token

```bash
curl -X POST http://localhost:4000/api/eval/token -H 'content-type: application/json' \\
  -d '{"diet":"veg","allergens":\["peanut"],"city":"Bengaluru","budget":500}'
```

This endpoint is open because the assignment's tests require it. It only creates new, empty users and is rate limited.
In the web app, "Connect another assistant" copies your own token.

## Connect an MCP client

Endpoint: `POST <server>/mcp` (Streamable HTTP, stateless), header `Authorization: Bearer <token>`.

**MCP Inspector:** `npx @modelcontextprotocol/inspector`, choose Streamable HTTP, enter the URL and header.

**Cursor** (`\~/.cursor/mcp.json`):

```json
{ "mcpServers": { "twiggy": { "url": "http://localhost:4000/mcp", "headers": { "Authorization": "Bearer TOKEN" } } } }
```

**Claude Desktop** (through the `mcp-remote` bridge, in `claude\_desktop\_config.json`):

```json
{ "mcpServers": { "twiggy": { "command": "npx",
  "args": \["-y", "mcp-remote", "https://YOUR-SERVER/mcp", "--header", "Authorization:${AUTH}"],
  "env": { "AUTH": "Bearer TOKEN" } } } }
```

Tools: `search\_restaurants`, `get\_menu`, `add\_to\_cart`, `view\_cart`, `preview\_order`, `place\_order`, `track\_order`, `cancel\_order`.

## Voice

Tap the mic, speak, and Genie answers out loud and listens again when it needs an answer. Uses the browser's own speech
engine (Chrome, Edge, Safari), so there is no extra key. The browser maker may process the audio online. Needs HTTPS or localhost.

* Genie never listens while it is speaking, so it cannot hear its own "say yes" and confirm an order.
* A "yes" the browser was unsure about is not sent. Genie asks for it again.
* Spoken words go through the same gate as typed ones: preview first, then yes, and twice above ₹2,000.

## You choose, Genie adds

Searching never changes the cart. Genie shows up to six options from different restaurants, and only adds one when the user taps it,
says "2", "the second one", "pehla wala" or "the cheapest", names both dish and restaurant, or says "you choose".
The rule is in code (`choice.ts`), so the AI model cannot skip it. Emptying a cart from another restaurant also needs a yes.

## Languages

Genie answers in the language of the message. Fixed texts (previews, questions, errors) exist in English, Hinglish and Hindi (`phrases.ts`).
For other languages the AI model writes and translates, so they need an API key. Allergies said in chat are read by code in
English, Hinglish, Hindi and a few Telugu words. For other languages, set allergies in the profile, which always applies.

## REST API

All need `Authorization: Bearer <token>` except signup, login and the eval token.

`POST /api/auth/signup`, `/api/auth/login`, `/api/auth/revoke` · `GET|PUT /api/profile` · `GET /api/restaurants?cuisine=\&veg\_only=\&max\_price=\&min\_rating=\&max\_eta\_minutes=`
· `GET /api/restaurants/:id/menu` · `GET /api/cart` · `POST /api/cart/items` · `POST /api/orders/preview` · `POST /api/orders`
· `GET /api/orders`, `/api/orders/:id`, `/api/orders/stream` · `POST /api/orders/:id/cancel` · `GET /api/suggestions` · `GET|POST|DELETE /api/chat`

## Tests and evals

```bash
cd server
npm test                          # uses the database twiggy\_test (override with TEST\_DATABASE\_URL)
npm run eval                      # all 40 intents with a real model; writes EVAL\_RESULTS.md
npm run eval -- --basic            # the backup planner only, no key; writes EVAL\_RESULTS\_BASIC.md
npm run eval -- --limit=25 --delay=10000   # slower, for tight rate limits
```

**With the AI model** (gemini-3.1-flash-lite, [details](server/EVAL_RESULTS.md)): 39 of 40 intents succeed, 34 of 34 that the dataset can satisfy, 0 constraint violations, 2.5 tool calls and 4.45 s on average, about $0.0011 per intent at list price. The model timed out on 2 intents (#10, #29); the backup planner answered them.

The one failure is #34, "a dessert under 150" in Hyderabad: there is no dessert restaurant there, so no order was made. Genie's reply did not explain this clearly, which is the next thing to improve.

**Backup planner, no AI model** ([details](server/EVAL_RESULTS_BASIC.md)): 39 of 40 intents succeed, 34 of 34 that the dataset can satisfy, 0 constraint violations, 2.6 tool calls and 0.1 s on average, no model cost. These are not numbers for the AI model.

Six sample intents ask for something the dataset does not have in that city (for example biryani in Pune, or "Spice House 7",
which does not exist). The eval checks this against the raw data and reports them separately.

## Deploy

1. **Database:** create a Postgres database (Neon or Railway) and copy its connection string.
2. **Backend on Railway:** new project from this repo, root directory `server`, start command `npm start`.
Set `NODE\_ENV=production`, `DATABASE\_URL`, `AUTH\_SECRET` (32+ characters: `openssl rand -hex 32`), `LLM\_API\_KEY`, `LLM\_MODEL`, `WEB\_ORIGIN`. Generate a public domain.
3. **Frontend on Vercel:** import the repo, root directory `web`, set `VITE\_API\_URL` to the Railway URL.
4. Set `WEB\_ORIGIN` on Railway to the Vercel URL (no trailing slash) and redeploy.
5. Check `<server>/health`, sign up in the app, place an order, and connect MCP Inspector to `<server>/mcp`.

## Known limits

* When the AI model fails or has no key, a rule-based planner answers and the chat says so. It understands short requests only.
* An outside MCP client can call `preview\_order` then `place\_order` without asking its user. The server cannot see that
conversation. In Genie the "yes" is enforced in code.
* Every restaurant is treated as open if `is\_open` is true. Set `ENFORCE\_HOURS=true` to also apply `open\_hours` (IST).
* Addresses have no geocoding: ETA uses the city centre unless `lat`/`lng` are given.
* ETA = slowest dish's prep time + straight-line distance at 25 km/h.
* The dataset has no fish allergen label, so fish is detected from the dish name. For allergies with no label at all (sesame, mustard) the preview says it cannot check.
* Genie reads allergens, diet and budget from messages with English, Hinglish and basic Hindi patterns. Profile allergies are
always enforced; an unusual phrasing of a new one depends on the model passing it on.
* Limits stated in a chat last until an order is placed or "New chat" is pressed.
* Rate limits are in memory (single server instance). Tokens last 30 days. "Reset my token" cancels all of a user's tokens at once.


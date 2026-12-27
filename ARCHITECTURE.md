# Architecture

```
Browser (web/) ──REST + SSE──► Express (server/)
                                 ├─ Genie agent ──MCP client──┐
Claude Desktop / Cursor ──MCP────┼────────────────────────► /mcp ──► commerce.ts ──► Postgres
                                 └─ REST API ─────────────────────► commerce.ts
                                    order simulator (every 2 s)
```

One server process keeps deployment simple. Genie reaches commerce only through `/mcp` for cart and order actions,
so it has no private shortcut that other assistants lack.

## Data model

`users`, `restaurants`, `dishes`, `carts` (one per user), `confirmations`, `orders`, `chats` (Genie's session).

## Where each guardrail lives

| Rule | Code |
|---|---|
| Allergen and diet | `rules.violation`, applied in search, menu, add_to_cart, preview and place_order |
| Closed restaurant, other city | `commerce.ts` |
| Valid confirmation | `previewOrder` / `placeOrder`: owned by the user, expires, single use, only the newest preview counts, hash of cart + price + address, row locks against double orders |
| Above ₹2,000 | `placeOrder` always refuses the first attempt and records that it asked; only a later call with `confirm_high_value` works. Genie asks twice |
| "yes" before ordering | `agent.ts`: the model is never given `place_order` |
| Limits said in chat (allergy, diet, price, time) | `constraints.ts`, forced into tool arguments and stored on the cart. An allergy is never lifted by chat |
| Nothing enters the cart without a choice | `choice.ts` reads the user's own words; `agent.ts` answers the model with `ASK_FIRST` otherwise. Chosen dishes use mode "set", so they never double |
| Voice | `web/src/voice.ts`: never listens while speaking; an unclear "yes" is not sent |
| Tokens | `auth.ts`: signature, expiry, user exists, `token_version` matches |
| Injected restaurant text | Descriptions are never selected, so they never reach a tool result |

## Ask or act

- **Search:** act at once. Finding food changes nothing.
- **Cart:** only after the user chooses (a tap, a number, dish plus restaurant, or "you choose"). Enforced in `choice.ts`.
- **Order:** only after a yes to a preview, and two above ₹2,000.
- **One question:** when there is nothing to search for ("something nice"), or "make it two" with nothing to double.

## When the AI model is down

`agent.ts` catches the failure, drops the half-finished turn and hands it to `basic.ts`, a small rule-based planner. It calls
the same guarded tools, so no safety rule depends on which planner is running. The chat tells the user.

## Choices

- **Stateless MCP:** no session store, and each request is bound to the token's user.
- **Plain SQL and a small LLM client** instead of an ORM and agent framework: less code to explain, and any
  OpenAI-compatible provider works by changing environment variables.
- **Preview text written by code:** prices and totals shown to the user cannot be made up by the model.
- **Status from elapsed time:** the simulator survives restarts.
- Filtering runs in memory per city (about 500 dishes). A larger catalogue would filter in SQL.

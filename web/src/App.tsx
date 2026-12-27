import { useCallback, useEffect, useRef, useState } from "react";
import { API, api, stream } from "./api";
import { Auth } from "./Auth";
import { Chilli, Food, Line, Logo, Scooter } from "./food";
import { DietMark, Icon, describeTool } from "./bits";
import { ALLERGENS, DIETS, ProfileFields, allergenName, emptyProfile, fromApi, toPayload } from "./Profile";
import { type VoiceLang, useVoice } from "./voice";

type Line = { dish_id: string; name: string; quantity: number; line_total: number };
type Cart = { restaurant_name: string | null; items: Line[]; total: number; eta_minutes: number | null; problems: string[] };
type Preview = Cart & { delivery_address: string; warnings: string[]; requires_high_value_confirmation: boolean };
type Order = { order_id: string; items: { name: string }[]; restaurant_name: string; status: string; total: number; eta_minutes: number; placed_at: string };
type Pick = { dish_id: string; name: string; price: number; eta_minutes: number; veg_type: string; spice_level: number; rating: number; restaurant_name: string };
type Ideas = { meal: string; picks: Pick[]; types: { name: string; say: string }[]; usual: { restaurant_name: string; items: string[] } | null };
type Tool = { kind: "tool"; name: string; args: unknown; ok?: boolean; result?: unknown };
type Item =
  | { kind: "user" | "genie" | "error" | "note"; text: string }
  | { kind: "preview"; preview: Preview; notes: string[] }
  | { kind: "options"; options: Pick[]; quantity: number; add: string }
  | Tool;

const STEPS: [string, string][] = [["PLACED", "Placed"], ["ACCEPTED", "Accepted"], ["PREPARING", "Cooking"], ["OUT_FOR_DELIVERY", "On the way"], ["DELIVERED", "Delivered"]];
const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* private mode */ } },
};
type Ask = { yes: string; no: string };

/** All tool calls of one turn on a single line. Open it to read each step, open a step to see its data. */
function Steps({ tools, busy }: { tools: Tool[]; busy: boolean }) {
  const now = tools[tools.length - 1];
  const hidden = tools.reduce((n, t) => Math.max(n, (t.result as any)?.hidden_unsafe_count ?? 0), 0);
  const blocked = tools.filter((t) => t.ok === false && (t.result as any)?.error === "UNSAFE_DISH").length;
  const summary = busy ? `${describeTool(now.name, now.args, now.ok, now.result)}…`
    : [`${tools.length} ${tools.length === 1 ? "step" : "steps"}`, hidden && `${hidden} unsafe dishes hidden`, blocked && `${blocked} blocked for safety`].filter(Boolean).join(", ");
  return (
    <details className="steps">
      <summary>{summary}</summary>
      {tools.map((t, n) => (
        <details key={n} className={t.ok === false ? "blocked" : ""}>
          <summary>{describeTool(t.name, t.args, t.ok, t.result)}</summary>
          <pre>{`${t.name}\n${JSON.stringify({ input: t.args, output: t.result }, null, 2)}`}</pre>
        </details>
      ))}
    </details>
  );
}

export function App() {
  const [token, setToken] = useState(() => store.get("token"));
  const save = (t: string | null) => { store.set("token", t); setToken(t); };
  return token ? <Genie key={token} token={token} setToken={save} /> : <Auth onToken={save} />;
}

function Genie({ token, setToken }: { token: string; setToken: (t: string | null) => void }) {
  const [items, setItems] = useState<Item[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [cart, setCart] = useState<Cart | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [profile, setProfile] = useState(emptyProfile);
  const [ideas, setIdeas] = useState<Ideas | null>(null);
  const [lang, setLang] = useState<VoiceLang>(() => ((["hi-IN", "te-IN"].includes(store.get("lang") ?? "") ? store.get("lang") : "en-IN") as VoiceLang));
  const [aloud, setAloud] = useState(() => store.get("aloud") !== "no");
  const [ask, setAsk] = useState<Ask | null>(null); // Genie is waiting for a yes or no
  const [tray, setTray] = useState(false);
  const [cartError, setCartError] = useState("");
  const settings = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const fail = useCallback((e: any) => { if (e.status === 401) setToken(null); }, [setToken]);
  const loadCart = useCallback(() => api<Cart>("/api/cart", token).then(setCart).catch(fail), [token, fail]);
  const loadIdeas = useCallback(() => api<Ideas>("/api/suggestions", token).then(setIdeas).catch(() => {}), [token]);

  useEffect(() => {
    api("/api/profile", token).then((p) => setProfile(fromApi(p))).catch(fail);
    api<{ messages: { role: string; text: string }[]; ask: Ask | null; options: { options: Pick[]; quantity: number; add: string } | null }>("/api/chat", token)
      .then((h) => {
        setItems((now) => (now.length ? now : [
          ...h.messages.map((m) => ({ kind: m.role === "user" ? "user" as const : "genie" as const, text: m.text })),
          ...(h.options ? [{ kind: "options" as const, ...h.options }] : []),
        ]));
        setAsk(h.ask);
      })
      .catch(() => {});
    void loadCart();
    void loadIdeas();
    const abort = new AbortController();
    (async () => {
      while (!abort.signal.aborted) {
        await stream("/api/orders/stream", token, setOrders, { signal: abort.signal }).catch(() => {});
        await new Promise((r) => setTimeout(r, 3000)); // reconnect
      }
    })();
    return () => abort.abort();
  }, [token, fail, loadCart, loadIdeas]);
  useEffect(() => { log.current?.scrollTo({ top: log.current.scrollHeight }); }, [items, busy, cart, ask]);

  async function send(message: string, spoken = false, pick?: string) {
    if (!message.trim() || busy) return;
    voice.stop();
    setText("");
    setTray(false);
    setAsk(null);
    setBusy(true);
    setItems((l) => [...l, { kind: "user", text: message }]);
    let reply = "";
    let waiting = false;
    try {
      await stream("/api/chat", token, (e) => {
        if (e.type === "text") {
          reply += e.delta;
          const shown: string = e.show ?? e.delta;
          if (!shown) return;
          setItems((l) => {
            const last = l[l.length - 1];
            return last?.kind === "genie" ? [...l.slice(0, -1), { kind: "genie", text: last.text + shown }] : [...l, { kind: "genie", text: shown }];
          });
        }
        if (e.type === "error") { reply = e.message; setItems((l) => [...l, { kind: "error", text: e.message }]); }
        if (e.type === "mode") setItems((l) => l.some((i) => i.kind === "note") ? l : [...l, { kind: "note", text: "Basic mode: no AI model is connected, so keep requests short." }]);
        if (e.type === "preview") setItems((l) => [...l, { kind: "preview", preview: e.preview, notes: e.notes }]);
        if (e.type === "ask") { waiting = true; setAsk({ yes: e.yes, no: e.no }); }
        if (e.type === "options") {
          waiting = true;
          setItems((l) => [...l, { kind: "options", options: e.options, quantity: e.quantity, add: e.add }]);
          if (spoken) reply += `. ${e.options.map((o: Pick, n: number) => `${n + 1}, ${o.name}, ${o.restaurant_name}, ₹${o.price}`).join(". ")}.`;
        }
        if (e.type === "tool_call") { reply = ""; setItems((l) => [...l, { kind: "tool", name: e.name, args: e.args }]); }
        if (e.type === "tool_result") {
          setItems((l) => l.map((i) => (i.kind === "tool" && i.ok === undefined && i.name === e.name ? { ...i, ok: e.ok, result: e.result } : i)));
          void loadCart();
        }
      }, { method: "POST", body: JSON.stringify({ message, pick }) });
    } catch (e) {
      fail(e);
      setItems((l) => [...l, { kind: "error", text: (e as Error).message }]);
    }
    setBusy(false);
    if (spoken && aloud && reply) {
      const finished = await voice.speak(reply);
      if (finished && (waiting || reply.includes("?"))) voice.listen(); // keep the conversation going, hands free
    }
  }

  const voice = useVoice(lang, (heard, confidence) => {
    // An unclear "yes" could spend money, so nothing is sent and nothing is typed. The user says it again or taps the button.
    if (confidence > 0 && confidence < 0.6 && /^\s*(?:yes|yeah|haan|ha|confirm|हाँ|हां)/i.test(heard)) {
      voice.setError("I'm not sure I heard a yes. Say it again, or tap the button.");
    } else void send(heard, true);
  });

  async function changeQuantity(line: Line, quantity: number) {
    setCartError("");
    try { setCart(await api<Cart>("/api/cart/items", token, "POST", { dish_id: line.dish_id, quantity, mode: "set" })); }
    catch (e) { setCartError((e as Error).message); }
  }
  async function newChat() {
    voice.stop();
    await api("/api/chat", token, "DELETE").catch(fail);
    setItems([]);
    void loadIdeas();
  }

  const lastUser = items.findLastIndex((i) => i.kind === "user");
  const lastPreview = items.findLastIndex((i) => i.kind === "preview");
  const lastOptions = items.findLastIndex((i) => i.kind === "options");
  const open = !busy && ask !== null;
  const slipOpen = open && lastPreview > lastUser;
  const allergies = toPayload(profile).allergens;
  const checkable = allergies.filter((a) => a in ALLERGENS); // the menu data has no labels for the rest, so never claim them
  const count = cart?.items.reduce((n, i) => n + i.quantity, 0) ?? 0;
  const current = orders.filter((o) => (o.status !== "DELIVERED" && o.status !== "CANCELLED") || Date.now() - Date.parse(o.placed_at) < 30 * 60_000);
  const rail = count > 0 || current.length > 0;
  const answer = (
    <div className="answer">
      <button className="primary" onClick={() => send("yes")}>{ask?.yes}</button>
      <button className="secondary" onClick={() => send("no")}>{ask?.no}</button>
    </div>
  );

  return (
    <div className={`app ${rail ? "with-rail" : ""}`}>
      <header>
        <p className="brand"><Logo /><span>Twiggy Genie</span></p>
        <button className="limits" onClick={() => settings.current?.showModal()} title="Change your diet and allergies">
          <DietMark type={profile.diet === "nonveg" ? "nonveg" : profile.diet === "eggetarian" ? "egg" : "veg"} />
          <span>{DIETS[profile.diet]}{allergies.length > 0 && `, no ${allergies.map(allergenName).join(", ")}`}</span>
        </button>
        <nav>
          {items.length > 0 && <button className="quiet" onClick={newChat}>New chat</button>}
          <button className="quiet wide-only" onClick={() => settings.current?.showModal()}>Settings</button>
          <button className="quiet" onClick={() => { voice.stop(); setToken(null); }}>Log out</button>
        </nav>
      </header>

      <main>
        <div className="log" ref={log} role="log" aria-live="polite">
          {!items.length && (
            <section className="start">
              <div className="leaf">
                <h1>{ideas ? `What's for ${ideas.meal === "late night" ? "a late-night bite" : ideas.meal}?` : "What would you like to eat?"}</h1>
                <div className="types">
                  {ideas?.types.map((t) => (
                    <button key={t.name} onClick={() => send(t.say)}><Food name={t.name} size={72} /><span>{t.name}</span></button>
                  ))}
                </div>
              </div>
              {ideas?.usual && (
                <button className="usual" onClick={() => send("my usual please")}>
                  <Line name="again" /><span><b>Order your usual</b><small>{ideas.usual.items.join(", ")} from {ideas.usual.restaurant_name}</small></span>
                </button>
              )}
              {ideas && ideas.picks.length > 0 && <h2>Good for you right now</h2>}
              <div className="ideas">
                {ideas?.picks.map((p) => (
                  <button key={p.dish_id} className="idea" onClick={() => send(`${p.name.replace(/ \(.*/, "")} from ${p.restaurant_name}`)}>
                    <Food name={p.name} size={84} />
                    <span className="about">
                      <b><DietMark type={p.veg_type} /> {p.name.replace(/ \(.*/, "")}</b>
                      <small>{p.restaurant_name}</small>
                      <small className="facts"><span>★ {p.rating}</span><span>{p.eta_minutes} min</span>
                        {p.spice_level > 0 && <span role="img" aria-label={`Spice level ${p.spice_level} of 5`}>{Array.from({ length: Math.ceil(p.spice_level / 2) }, (_, i) => <Chilli key={i} />)}</span>}
                      </small>
                    </span>
                    <span className="price">₹{p.price}</span>
                  </button>
                ))}
              </div>
            </section>
          )}
          {items.map((i, n) => {
            if (i.kind === "tool") {
              if (items[n - 1]?.kind === "tool") return null; // drawn with the first step of the run
              const end = items.findIndex((x, m) => m > n && x.kind !== "tool");
              return <Steps key={n} tools={items.slice(n, end < 0 ? undefined : end) as Tool[]} busy={busy && end < 0} />;
            }
            if (i.kind === "preview") return (
              <section key={n} className="slip" aria-label="Order preview">
                <ul>{i.preview.items.map((d) => <li key={d.dish_id}><Food name={d.name} size={44} /><span>{d.quantity} × {d.name}</span><span>₹{d.line_total}</span></li>)}</ul>
                {i.preview.items.length > 1 && <p className="sum"><span>Total</span><span>₹{i.preview.total}</span></p>}
                <p className="sub">{i.preview.restaurant_name}, about {i.preview.eta_minutes} min to {i.preview.delivery_address}</p>
                {i.notes.map((w) => <p key={w} className="warn">{w}</p>)}
                {n === lastPreview && slipOpen && <p className="checked"><Line name="shield" size={18} />Checked against your profile: {DIETS[profile.diet].toLowerCase()}{checkable.length > 0 && `, no ${checkable.map(allergenName).join(", ")}`}</p>}
                {n === lastPreview && slipOpen && answer}
              </section>
            );
            if (i.kind === "options") return (
              <ol key={n} className="options" aria-label="Options">
                {i.options.map((o, k) => (
                  <li key={o.dish_id}>
                    <span className="num">{k + 1}</span>
                    <Food name={o.name} size={52} />
                    <span className="about">
                      <b><DietMark type={o.veg_type} /> {o.name}</b>
                      <small>{o.restaurant_name}</small>
                      <small className="facts"><span>★ {o.rating}</span><span>{o.eta_minutes} min</span>
                        {o.spice_level > 0 && <span role="img" aria-label={`Spice level ${o.spice_level} of 5`}>{Array.from({ length: Math.ceil(o.spice_level / 2) }, (_, c) => <Chilli key={c} />)}</span>}
                      </small>
                    </span>
                    <span className="price">₹{o.price}</span>
                    <button className="secondary" disabled={busy || n !== lastOptions} aria-label={`${i.add} ${o.name}, ${o.restaurant_name}`}
                      onClick={() => send(`${o.name}, ${o.restaurant_name}`, false, o.dish_id)}>{i.add}{i.quantity > 1 && ` ${i.quantity}`}</button>
                  </li>
                ))}
              </ol>
            );
            return <p key={n} className={`msg ${i.kind}`}>{i.text}</p>;
          })}
          {open && !slipOpen && answer}
          {busy && items[items.length - 1]?.kind !== "tool" && <p className="thinking" role="status"><i /><i /><i /><span className="sr">Genie is working</span></p>}
        </div>

        <footer>
          {rail && !slipOpen && (
            <button className="peek" onClick={() => setTray(true)}>
              <span>{count > 0 ? `${count} in cart` : `${current[0].restaurant_name}: ${(STEPS.find(([id]) => id === current[0].status)?.[1] ?? "Cancelled").toLowerCase()}`}</span>
              <b>{count > 0 ? `₹${cart!.total}` : "Track"}</b>
            </button>
          )}
          {voice.error && <p className="hint" role="alert">{voice.error}</p>}
          <form className={`composer ${voice.state}`} onSubmit={(e) => { e.preventDefault(); void send(text); }}>
            <input aria-label="Message" maxLength={1000} readOnly={voice.state === "listening"}
              value={voice.state === "listening" ? voice.interim : text} onChange={(e) => { setText(e.target.value); voice.setError(""); }}
              placeholder={voice.state === "listening" ? "Listening…" : voice.state === "speaking" ? "Speaking…" : voice.supported ? "Type, or tap the mic" : "What would you like to eat?"} />
            {voice.state !== "idle" && <button type="button" className="round" aria-label="Cancel" onClick={voice.stop}><Icon name="close" /></button>}
            {voice.supported && (voice.state !== "idle" || !text.trim()) ? (
              <button type="button" className="mic" disabled={busy}
                aria-label={voice.state === "listening" ? "Stop and send" : voice.state === "speaking" ? "Stop talking and listen" : "Speak your order"}
                onClick={() => (voice.state === "listening" ? voice.finish() : voice.listen())}>
                {voice.state === "listening" ? <span className="bars"><i /><i /><i /></span> : <Icon name="mic" />}
              </button>
            ) : <button className="mic" aria-label="Send" disabled={busy || !text.trim()}><Icon name="send" /></button>}
          </form>
        </footer>
      </main>

      {rail && <aside className={tray ? "open" : ""} aria-label="Cart and orders">
        <button className="round shut" aria-label="Close" onClick={() => setTray(false)}><Icon name="close" /></button>
        {count > 0 && <section>
          <h2>Cart</h2>
          {cart && (
            <>
              <p className="sub">{cart.restaurant_name}, about {cart.eta_minutes} min</p>
              <ul className="lines">
                {cart.items.map((i) => (
                  <li key={i.dish_id}>
                    <Food name={i.name} size={40} />
                    <span>{i.name}</span>
                    <span className="step">
                      <button aria-label={`One less ${i.name}`} disabled={busy} onClick={() => changeQuantity(i, i.quantity - 1)}><Icon name="minus" /></button>
                      <output>{i.quantity}</output>
                      <button aria-label={`One more ${i.name}`} disabled={busy} onClick={() => changeQuantity(i, i.quantity + 1)}><Icon name="plus" /></button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="sum"><span>Total</span><span>₹{cart.total}</span></p>
              {cart.problems.map((p) => <p key={p} className="error">{p}</p>)}
              {!open && <button className="secondary wide" disabled={busy} onClick={() => send("show me the order preview")}>Review order</button>}
            </>
          )}
        </section>}
        {cartError && <p className="error" role="alert">{cartError}</p>}
        {current.length > 0 && (
          <section>
            <h2>{current.length > 1 ? "Orders" : "Order"}</h2>
            {current.map((o) => {
              const at = STEPS.findIndex(([id]) => id === o.status);
              return (
                <div key={o.order_id} className="order">
                  <p className="what"><Food name={o.items[0]?.name} size={40} /><b>{o.restaurant_name}</b><span>₹{o.total}</span></p>
                  {at >= 0 && (
                    <div className={`route ${at === 4 ? "there" : ""}`} role="img" aria-label={`Order ${STEPS[at][1].toLowerCase()}, step ${at + 1} of 5`}>
                      <Line name="shop" size={20} />
                      <span className="road"><i style={{ width: `${at * 25}%` }} /><span style={{ left: `${at * 25}%` }}><Scooter /></span></span>
                      <Line name="home" size={20} />
                    </div>
                  )}
                  <p className="sub">
                    <span>{o.status === "CANCELLED" ? "Cancelled" : STEPS[at]?.[1]}</span>
                    {at >= 0 && at < 2 && <button className="quiet" onClick={() => api(`/api/orders/${o.order_id}/cancel`, token, "POST").catch((e) => setCartError(e.message))}>Cancel order</button>}
                  </p>
                </div>
              );
            })}
          </section>
        )}
      </aside>}

      <Settings refEl={settings} voice={voice.supported ? { lang, setLang: (l) => { setLang(l); store.set("lang", l); }, aloud, setAloud: (on) => { setAloud(on); store.set("aloud", on ? "yes" : "no"); if (!on) voice.stop(); } } : null} token={token} profile={profile} setToken={setToken} onSaved={(p) => { setProfile(p); void loadCart(); void loadIdeas(); }} />
    </div>
  );
}

function Settings({ refEl, voice, token, profile, setToken, onSaved }: {
  refEl: React.RefObject<HTMLDialogElement | null>;
  voice: { lang: VoiceLang; setLang: (l: VoiceLang) => void; aloud: boolean; setAloud: (on: boolean) => void } | null; token: string; profile: typeof emptyProfile;
  setToken: (t: string | null) => void; onSaved: (p: typeof emptyProfile) => void;
}) {
  const [form, setForm] = useState(profile);
  const [note, setNote] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setForm(profile), [profile]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try {
      onSaved(fromApi(await api("/api/profile", token, "PUT", toPayload(form))));
      setNote("");
      refEl.current?.close();
    } catch (err) { setNote((err as Error).message); }
  }
  return (
    <dialog ref={refEl} aria-label="Settings" onClick={(e) => e.target === e.currentTarget && refEl.current?.close()}>
      <div className="sheet">
        <button className="round shut" aria-label="Close" onClick={() => refEl.current?.close()}><Icon name="close" /></button>
        <form className="stack" onSubmit={save}>
          <h2>Settings</h2>
          <ProfileFields value={form} onChange={setForm} />
          {note && <p className="error" role="alert">{note}</p>}
          <button className="primary">Save</button>
        </form>
        {voice && (
          <section className="row">
            <label>Voice
              <select value={voice.lang} onChange={(e) => voice.setLang(e.target.value as VoiceLang)}>
                <option value="en-IN">English / Hinglish</option><option value="hi-IN">हिन्दी</option><option value="te-IN">తెలుగు</option>
              </select>
            </label>
            <label><input type="checkbox" checked={voice.aloud} onChange={(e) => voice.setAloud(e.target.checked)} /> Speak replies</label>
          </section>
        )}
        <details className="dev">
          <summary>Connect another assistant (MCP)</summary>
          <p className="sub">Add this address as an MCP server in Claude, Cursor or MCP Inspector, with your token as the bearer token.</p>
          <code>{API}/mcp</code>
          <button className="secondary" onClick={() => navigator.clipboard.writeText(token).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>{copied ? "Copied" : "Copy my token"}</button>
          <p className="sub">Anyone with this token can order as you. If it leaks, reset it: every older token stops working.</p>
          <button className="quiet left" onClick={() => api<{ token: string }>("/api/auth/revoke", token, "POST").then((r) => setToken(r.token)).catch((e) => setNote(e.message))}>Reset my token</button>
        </details>
        <button className="quiet left" onClick={() => setToken(null)}>Log out</button>
      </div>
    </dialog>
  );
}

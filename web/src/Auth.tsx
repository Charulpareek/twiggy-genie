import { useState } from "react";
import { api } from "./api";
import { Food, Line, Logo } from "./food";
import { ProfileFields, emptyProfile, toPayload } from "./Profile";

const DEMO = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 };

/** A word that flies in from the tray and lands in its place in the sentence. */
const Slot = ({ n, children }: { n: number; children: string }) => <span className="slot"><span className="tile" style={{ "--n": n } as React.CSSProperties}>{children}</span></span>;

export function Auth({ onToken }: { onToken: (t: string) => void }) {
  const [signup, setSignup] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profile, setProfile] = useState(emptyProfile);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enter(path: string, body: unknown) {
    setError("");
    setBusy(true);
    try {
      onToken((await api<{ token: string }>(path, null, "POST", body)).token);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    void enter(`/api/auth/${signup ? "signup" : "login"}`, { email, password, ...(signup && { profile: toPayload(profile) }) });
  };

  return (
    <main className="door">
      <section className="hero">
        <p className="brand"><Logo size={36} /><span>Twiggy Genie</span></p>
        <h1 className="sentence" aria-label="Something spicy, under 400 rupees, no peanuts, in 40 minutes">
          <span>Something <Slot n={0}>spicy</Slot></span> <span>under <Slot n={1}>₹400</Slot></span> <span>no <Slot n={2}>peanuts</Slot></span> <span>in <Slot n={3}>40 min</Slot></span>
        </h1>
        <div className="served">
          <Food kind="dosa" size={132} />
          <p><b>Masala Dosa</b><span>Chaat Hub 1, ₹343, 33 min</span></p>
        </div>
        <ul className="features">
          <li><Line name="mic" /><span><b>Speak or type</b>English, Hinglish or Hindi</span></li>
          <li><Line name="shield" /><span><b>Allergies checked</b>On every dish, before it reaches your cart</span></li>
          <li><Line name="ask" /><span><b>Asks first</b>Nothing is ordered without your yes</span></li>
          <li><Line name="plug" /><span><b>Works in your assistant</b>Claude, Cursor or any MCP app</span></li>
        </ul>
      </section>
      <section className="entry">
      <h2>{signup ? "Create your account" : "Hungry?"}</h2>
      {!signup && (
        <div className="demo">
          <button type="button" className="primary" disabled={busy} onClick={() => enter("/api/eval/token", DEMO)}>Try the demo</button>
          <small>No account needed. Veg, no peanuts, Bengaluru.</small>
        </div>
      )}
      <form className="stack" onSubmit={submit}>
        <label className="field">Email<input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Password{signup && <small>At least 8 characters</small>}
          <input type="password" autoComplete={signup ? "new-password" : "current-password"} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {signup && <ProfileFields value={profile} onChange={setProfile} />}
        {error && <p className="error" role="alert">{error}</p>}
        <button className={signup ? "primary" : "secondary"} disabled={busy}>{signup ? "Create account" : "Log in"}</button>
        <button type="button" className="quiet" onClick={() => { setSignup(!signup); setError(""); }}>
          {signup ? "Log in instead" : "Create an account"}
        </button>
      </form>
      </section>
    </main>
  );
}

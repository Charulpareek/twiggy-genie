// Voice in and out with the browser's own speech engine: no key, no extra server, no audio stored by Twiggy.
import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceLang = "en-IN" | "hi-IN" | "te-IN";
interface Recognition extends EventTarget {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: any) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
const Engine: (new () => Recognition) | undefined = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;

const ERRORS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it from the icon in the address bar, then tap the mic again.",
  "service-not-allowed": "This browser does not allow speech recognition here. Try Chrome or Edge.",
  "no-speech": "I didn't hear anything. Tap the mic and try again.",
  "audio-capture": "No microphone was found. Connect one, or type your order.",
  network: "Speech recognition needs an internet connection. Type your order for now.",
};

/** Turns a chat reply into something that sounds natural out loud. */
export function speakable(text: string): string {
  return text
    .replace(/\s*Order id: \S+/i, "")
    .replace(/₹\s?(\d[\d,]*\d|\d)/g, "$1 rupees")
    .replace(/(\d+)\s*×\s*/g, "$1 ")
    .replace(/\((?:Special|Regular|Combo|Large)\)/g, "")
    .replace(/\s+:/g, ":").replace(/[•*_#`]/g, "")
    .replace(/Reply "yes"/g, "Say yes").replace(/"/g, "")
    .replace(/\n+/g, ". ").replace(/([.:?!])\s*\./g, "$1").replace(/\s+/g, " ").trim();
}

export function useVoice(lang: VoiceLang, onHeard: (text: string, confidence: number) => void) {
  const [state, setState] = useState<"idle" | "listening" | "speaking">("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const engine = useRef<Recognition | null>(null);
  const turn = useRef(0); // makes a cancelled reply stop talking and stay stopped
  const heard = useRef(onHeard);
  heard.current = onHeard;

  const stop = useCallback(() => {
    turn.current++;
    engine.current?.abort();
    engine.current = null;
    window.speechSynthesis?.cancel();
    setInterim("");
    setState("idle");
  }, []);

  const listen = useCallback(() => {
    if (!Engine) return;
    stop(); // never listen while speaking: Genie would hear its own "say yes" and confirm the order itself
    setError("");
    const r = new Engine();
    engine.current = r;
    Object.assign(r, { lang, interimResults: true, continuous: false, maxAlternatives: 1 });
    let final = "";
    let confidence = 0;
    r.onresult = (e) => {
      const parts = Array.from(e.results as ArrayLike<any>);
      final = parts.filter((p) => p.isFinal).map((p) => p[0].transcript).join(" ").trim();
      confidence = Math.min(...parts.map((p) => p[0].confidence));
      setInterim(parts.map((p) => p[0].transcript).join(" "));
    };
    r.onerror = (e) => { if (e.error !== "aborted") setError(ERRORS[e.error] ?? "Speech recognition stopped. Tap the mic to try again."); };
    r.onend = () => {
      if (engine.current !== r) return;
      engine.current = null;
      setInterim("");
      setState("idle");
      if (final) heard.current(final, confidence);
    };
    setState("listening");
    try { r.start(); } catch { stop(); }
  }, [lang, stop]);

  /** Finish now and send what was heard so far. */
  const finish = useCallback(() => engine.current?.stop(), []);

  const speak = useCallback(async (text: string): Promise<boolean> => {
    const synth = window.speechSynthesis;
    if (!synth) return true;
    stop();
    const mine = turn.current;
    setState("speaking");
    // Read each script with a matching voice, whatever language the mic is set to.
    const script = ([[/[\u0900-\u097f]/, "hi-IN"], [/[\u0c00-\u0c7f]/, "te-IN"], [/[\u0b80-\u0bff]/, "ta-IN"], [/[\u0c80-\u0cff]/, "kn-IN"], [/[\u0980-\u09ff]/, "bn-IN"]] as [RegExp, string][]).find(([p]) => p.test(text))?.[1];
    const voices = synth.getVoices();
    const want = script ?? "en-IN";
    const voice = voices.find((v) => v.lang.replace("_", "-") === want) ?? voices.find((v) => v.lang.replace("_", "-") === "en-IN");
    // One sentence at a time, because Chrome cuts off long utterances.
    for (const part of speakable(text).match(/[^.?!।]+[.?!।]*/g) ?? []) {
      if (turn.current !== mine) return false;
      await new Promise<void>((done) => {
        const u = new SpeechSynthesisUtterance(part.trim());
        u.lang = want;
        if (voice) u.voice = voice;
        const timer = setTimeout(done, 3000 + part.length * 120); // some browsers never fire "end"
        u.onend = u.onerror = () => { clearTimeout(timer); done(); };
        synth.speak(u);
      });
    }
    if (turn.current !== mine) return false;
    setState("idle");
    return true;
  }, [lang, stop]);

  useEffect(() => stop, [stop]);
  return { supported: Boolean(Engine), state, interim, error, setError, listen, finish, stop, speak };
}

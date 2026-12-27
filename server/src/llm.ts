// Minimal streaming client for any OpenAI-compatible chat API (Gemini, Groq, OpenRouter).
import { config } from "./config.ts";

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown }
export interface Message { role: "system" | "user" | "assistant" | "tool"; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }
export interface ToolDef { type: "function"; function: { name: string; description?: string; parameters: unknown } }
export interface Reply { message: Message; usage: { input: number; output: number } }
export type Llm = (messages: Message[], tools: ToolDef[], onText: (delta: string) => void) => Promise<Reply>;

export const callLlm: Llm = async (messages, tools, onText) => {
  if (!config.llm.apiKey) throw new Error("LLM_API_KEY is not set");
  let res: Response;
  for (let attempt = 0; ; attempt++) {
    res = await fetch(`${config.llm.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.llm.apiKey}` },
      body: JSON.stringify({ model: config.llm.model, messages, ...(tools.length && { tools }), stream: true, stream_options: { include_usage: true } }),
      signal: AbortSignal.timeout(30_000),
    });
    if (res.ok || attempt >= config.llmRetries || (res.status !== 429 && res.status < 500)) break;
    await new Promise((r) => setTimeout(r, 2500 * 2 ** attempt)); // free tiers rate limit often
  }
  if (!res.ok || !res.body) throw new Error(`LLM request failed (${res.status}): ${(await res.text()).slice(0, 300)}`);

  let text = "";
  const calls: ToolCall[] = [];
  const usage = { input: 0, output: 0 };
  let buffer = "";
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop()!;
    for (const l of lines) {
      if (!l.startsWith("data:") || l.includes("[DONE]")) continue;
      const data = JSON.parse(l.slice(5));
      if (data.usage) Object.assign(usage, { input: data.usage.prompt_tokens, output: data.usage.completion_tokens });
      const delta = data.choices?.[0]?.delta;
      if (delta?.content) { text += delta.content; onText(delta.content); }
      for (const part of delta?.tool_calls ?? []) {
        // Some providers omit index and send each call whole.
        const i: number = part.index ?? (part.id ? calls.length : calls.length - 1);
        const call = (calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
        if (part.id) call.id = part.id;
        if (part.function?.name) call.function.name = part.function.name;
        call.function.arguments += part.function?.arguments ?? "";
        if (part.extra_content) call.extra_content = part.extra_content; // Gemini thought signature
      }
    }
  }
  const made = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  return { message: { role: "assistant", content: text || null, ...(made.length && { tool_calls: made }) }, usage };
};

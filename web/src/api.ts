export const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export async function api<T>(path: string, token: string | null, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(API + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({ message: "The server sent an unexpected reply. Try again." }));
  if (!res.ok) throw Object.assign(new Error(data.message), { status: res.status });
  return data;
}

/** Reads a server-sent event stream with fetch, so the token stays in a header. */
export async function stream(path: string, token: string, onData: (data: any) => void, init: RequestInit = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
  });
  if (!res.ok || !res.body) throw Object.assign(new Error((await res.json().catch(() => ({}))).message ?? "Could not reach Genie. Try again."), { status: res.status });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const parts = buffer.split("\n\n");
    buffer = parts.pop()!;
    for (const part of parts) if (part.startsWith("data: ")) onData(JSON.parse(part.slice(6)));
  }
}

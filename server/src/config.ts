export const config = {
  port: Number(process.env.PORT ?? 4000),
  databaseUrl: process.env.DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/twiggy",
  authSecret: process.env.AUTH_SECRET ?? (process.env.NODE_ENV === "production" ? "" : "dev-only-secret"),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:5173",
  confirmTtlSeconds: Number(process.env.CONFIRM_TTL_SECONDS ?? 300),
  orderStepSeconds: Number(process.env.ORDER_STEP_SECONDS ?? 20),
  highValueLimit: 2000,
  llmRetries: Number(process.env.LLM_RETRIES ?? 1),
  enforceHours: process.env.ENFORCE_HOURS === "true",
  llm: {
    apiKey: process.env.LLM_API_KEY ?? "",
    baseUrl: process.env.LLM_BASE_URL ?? "https://generativelanguage.googleapis.com/v1beta/openai/",
    model: process.env.LLM_MODEL ?? "gemini-3.8-flash",
  },
};
if (!config.authSecret) throw new Error("AUTH_SECRET must be set in production");
if (process.env.NODE_ENV === "production" && config.authSecret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters. Generate one with: openssl rand -hex 32");

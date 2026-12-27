import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { initDb } from "./db.ts";
import { startSimulator } from "./simulator.ts";

await initDb();
startSimulator();
createApp().listen(config.port, () => console.log(`Twiggy Genie API and MCP on :${config.port}`));

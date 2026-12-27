import { config } from "./config.ts";
import { pool } from "./db.ts";

export const LIFECYCLE = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

/** Status follows elapsed time, so it survives a server restart. */
export async function tick() {
  const { rowCount } = await pool.query(
    `UPDATE orders SET status = ($1::text[])[LEAST(floor(extract(epoch FROM now()-placed_at)/$2)::int + 1, 5)]
     WHERE status NOT IN ('DELIVERED','CANCELLED')`,
    [LIFECYCLE, config.orderStepSeconds]);
  return rowCount ?? 0; // orders still on their way
}

// With nothing on the way, stop querying so a free database can sleep. A new order wakes it.
let pending = 1; // 1 at start, so orders left over from before a restart carry on
export const wake = () => void pending++;

export function startSimulator() {
  return setInterval(() => {
    if (!pending) return;
    const seen = pending;
    void tick()
      .then((left) => { if (!left && pending === seen) pending = 0; })
      .catch((e) => console.error("simulator:", e.message));
  }, 2000).unref();
}

import pg from "pg";
import { env } from "../config/env";

export const pool = new pg.Pool({
  connectionString: env.DATABASE_URL,
  max: env.DATABASE_POOL_MAX,
  idleTimeoutMillis: 30_000
});

// Free databases drop idle connections when they go to sleep. Without a listener that would crash the API.
pool.on("error", (error) => console.error("Idle database connection closed:", error.message));

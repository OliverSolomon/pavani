import "server-only";
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

let pool: Pool | null = null;

/** The shared pool, or null where no database is configured (for example previews). */
export function getPool(): Pool | null {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) return null;
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 5,
      // Short on Vercel, where the database is next door; a longer local value avoids reconnecting from far away.
      idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT_MS) || 5_000,
      // Long enough for a sleeping Neon database to wake up.
      connectionTimeoutMillis: 12_000,
    });
    pool.on("error", (error) => console.error("Database pool error:", error));
    attachDatabasePool(pool);
  }
  return pool;
}

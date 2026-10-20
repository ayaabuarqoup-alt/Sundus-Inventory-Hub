import pg from "pg";

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is required. Use the Replit-managed database secret.");
}

// Server-side only. Credentials stay in the environment, never in source code.
export const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
});

// Pass values separately: query("SELECT * FROM items WHERE item_id = $1", [1]).
export function query(text, values = []) {
  return pool.query(text, values);
}

// For transactions, acquire one client with pool.connect() and release in finally.
// Call close() when a standalone script finishes, not after each query.
export function close() {
  return pool.end();
}

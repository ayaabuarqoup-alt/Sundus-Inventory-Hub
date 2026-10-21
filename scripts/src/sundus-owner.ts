import { parseArgs } from "node:util";
import { randomUUID } from "node:crypto";
import { pool, normalizeIdentifier, secretToken, tokenHash } from "@workspace/db";

// Explicit workspace-only provisioning. Never imported by the HTTP server.
async function main() {
  if (!process.env.REPL_ID || process.env.REPLIT_DEPLOYMENT || process.env.NODE_ENV === "production") {
    throw new Error("Run this command only in the development workspace Shell.");
  }
  const { values } = parseArgs({ options: {
    name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, origin: { type: "string" },
  } });
  if (!values.name?.trim() || values.name.length > 100 || !!values.email === !!values.phone || !values.origin) {
    throw new Error("Usage: pnpm --filter @workspace/scripts sundus:owner --name 'Your Name' --email 'you@example.com' --origin 'https://your-preview-host' (or --phone instead of --email)");
  }
  const url = new URL(values.origin);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("Origin must be an HTTPS origin without path or credentials.");
  const id = normalizeIdentifier(values.email || values.phone!);
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(730924831)");
    if ((await db.query("SELECT 1 FROM sundus_auth_accounts WHERE role='owner' LIMIT 1")).rowCount) throw new Error("An owner already exists. Ask an existing owner for an invitation.");
    await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE created_by IS NULL AND consumed_at IS NULL AND revoked_at IS NULL");
    const token = secretToken();
    await db.query(`INSERT INTO sundus_auth_links(id,token_hash,kind,name,identifier,role,expires_at)
      VALUES($1,$2,'invite',$3,$4,'owner',now()+interval '48 hours')`, [randomUUID(), tokenHash(token), values.name.trim(), id]);
    await db.query("COMMIT");
    process.stdout.write(`Private first-owner invitation (48 hours, shown only here). No message sent.\n${url.origin}/#invite=${token}\n`);
  } catch (e) { await db.query("ROLLBACK"); throw e; }
  finally { db.release(); }
}
main().catch(e => {
  // Only intentional validation messages; never database parameter values.
  process.stderr.write(e instanceof Error && !("code" in e) ? `${e.message}\n` : "Provisioning failed. Verify development migration and database availability.\n");
  process.exitCode = 1;
}).finally(() => pool.end());

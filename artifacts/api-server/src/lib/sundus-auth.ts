import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { pool, secretToken, tokenHash, type PoolClient } from "@workspace/db";
import type { Person } from "@workspace/api-zod";

export type Client = PoolClient;
export type Account = Person & { pin_hash: string; store_id: string | null; legacy_user_id: number | null };
export class AuthError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export function fail(status: number, message: string): never { throw new AuthError(status, message); }
export async function transaction<T>(fn: (db: Client) => Promise<T>) {
  const db = await pool.connect();
  try { await db.query("BEGIN"); const result = await fn(db); await db.query("COMMIT"); return result; }
  catch (e) { await db.query("ROLLBACK"); throw e; } finally { db.release(); }
}
export function publicPerson(row: Account): Person {
  return { id: row.id, name: row.name, identifier: row.identifier, role: row.role,
    storeId: row.store_id, team: row.team, active: row.active };
}
export function sessionHash(req: Request) {
  const raw = req.cookies?.sundus_session;
  return typeof raw === "string" && /^[A-Za-z0-9_-]{43}$/.test(raw) ? tokenHash(raw) : "";
}
export async function account(db: Client, req: Request, required = true) {
  const result = await db.query<Account>(`SELECT a.*,u.full_name AS name,u.role,u.store_id::text AS store_id,u.pin_hash
    FROM sundus_auth_accounts a JOIN app_users u ON u.user_id=a.legacy_user_id
    JOIN sundus_auth_sessions s ON s.user_id=a.id
    WHERE s.token_hash=$1 AND s.expires_at>now() AND a.active AND u.active FOR UPDATE OF a,s,u`, [sessionHash(req)]);
  const user = result.rows[0];
  if (!user && required) fail(401, "Please sign in again.");
  return user;
}
export const cookieOptions = (req: Request) => ({
  httpOnly: true, secure: req.secure || req.get("x-forwarded-proto")?.split(",")[0] === "https" || process.env.NODE_ENV === "production",
  sameSite: "lax" as const, path: "/", maxAge: 8 * 60 * 60 * 1000,
});
export async function issueSession(db: Client, req: Request, res: Response, id: string) {
  const token = secretToken();
  await db.query("DELETE FROM sundus_auth_sessions WHERE token_hash=$1", [sessionHash(req)]);
  await db.query("INSERT INTO sundus_auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '8 hours')", [tokenHash(token), id]);
  // Set only after transaction succeeds in caller.
  return () => res.cookie("sundus_session", token, cookieOptions(req));
}
export function manages(actor: Account, target: { role: string; store_id?: string | null; team?: string | null }) {
  return actor.role === "owner"
    || (actor.role === "store_manager" && target.role === "store_staff" && !!actor.store_id && actor.store_id === target.store_id)
    || (actor.role === "online_lead" && target.role === "online_agent" && !!actor.team && actor.team === target.team);
}
export function manager(actor: Account) {
  if (!["owner", "store_manager", "online_lead"].includes(actor.role)) fail(403, "Access not permitted.");
}
export async function assignment(db: Client, role: string, storeId?: string | null, team?: string | null) {
  if (role.startsWith("store_")) {
    if (!storeId || !(await db.query("SELECT 1 FROM stores WHERE store_id::text=$1", [storeId])).rowCount) fail(400, "Choose an existing store.");
    return { store_id: storeId, team: null };
  }
  if (role.startsWith("online_")) {
    if (!team?.trim()) fail(400, "Enter the online team name.");
    return { store_id: null, team: team.trim() };
  }
  return { store_id: null, team: null };
}
export async function issueLink(db: Client, target: {name: string; identifier: string; role: string; store_id: string | null; team: string | null},
  creator: string | null, userId: string | null = null) {
  if (!userId) fail(403, "Fixed accounts only. Account creation is disabled.");
  const token = secretToken();
  await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE identifier=$1 AND consumed_at IS NULL AND revoked_at IS NULL", [target.identifier]);
  await db.query(`INSERT INTO sundus_auth_links(id,token_hash,kind,name,identifier,role,store_id,team,user_id,created_by,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now()+interval '48 hours')`,
  [randomUUID(), tokenHash(token), userId ? "reset" : "invite", target.name, target.identifier, target.role, target.store_id, target.team, userId, creator]);
  return { message: "Copy this reset link now and deliver it privately. No message has been sent.", fragment: `#reset=${token}` };
}
// Persistent pre-verification charging prevents parallel guesses from bypassing limits.
// Store only hashes of account identifiers/IPs. Blocked attempts do not extend the lock.
export async function throttle(req: Request, identifier?: string) {
  const keys: [string, number][] = [[`ip:${tokenHash(req.ip || req.socket.remoteAddress || "unknown")}`, 30]];
  if (identifier) keys.push([`account:${tokenHash(identifier)}`, 5]);
  const blocked = await transaction(async db => {
    let blocked = false;
    for (const [key, limit] of keys) {
      await db.query("INSERT INTO sundus_auth_attempts(key) VALUES($1) ON CONFLICT DO NOTHING", [key]);
      const { rows: [row] } = await db.query("SELECT *, locked_until>now() AS locked, window_start<now()-interval '24 hours' AS stale FROM sundus_auth_attempts WHERE key=$1 FOR UPDATE", [key]);
      if (row.locked) { blocked = true; continue; }
      const count = row.stale ? 1 : row.attempts + 1;
      const seconds = count >= limit ? Math.min(3600, 30 * 2 ** Math.min(7, count - limit)) : 0;
      await db.query(`UPDATE sundus_auth_attempts SET attempts=$2, window_start=CASE WHEN $3 THEN now() ELSE window_start END,
        locked_until=CASE WHEN $4>0 THEN now()+$4*interval '1 second' ELSE NULL END WHERE key=$1`, [key, count, row.stale, seconds]);
      if (count > limit) blocked = true;
    }
    return blocked;
  });
  if (blocked) fail(429, "Unable to verify. Please wait and try again, or contact your manager.");
}

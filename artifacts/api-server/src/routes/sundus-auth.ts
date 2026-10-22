import { Router, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { randomUUID } from "node:crypto";
import { pool, hashPin, verifyPin, normalizeIdentifier, tokenHash } from "@workspace/db";
import {
  SundusLoginBody, SundusValidateLinkBody, SundusAcceptLinkBody, SundusChangePinBody,
  SundusUserActionBody, SundusCreateEmployeeBody,
  SundusAccountResponse, SundusAccessResponse, SundusValidateLinkResponse,
} from "@workspace/api-zod";
import { AuthError, fail, transaction, account, publicPerson, sessionHash, cookieOptions,
  issueSession, manages, manager, assignment, issueLink, throttle, type Client, type Account } from "../lib/sundus-auth";

const router = Router();
router.use(cookieParser());
router.use((req, res, next) => {
  if (req.path === "/invitations" || req.path === "/invitations/action") {
    res.status(403).json({ error: "Fixed accounts only. Account creation and invitations are disabled." }); return;
  }
  next();
});
router.use((req, res, next) => {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  if (req.method !== "GET") {
    const origin = req.get("origin");
    const protocol = req.get("x-forwarded-proto")?.split(",")[0] || req.protocol;
    const expected = `${protocol}://${req.get("host")}`;
    if (req.get("X-Sundus-Request") !== "1" || !origin || origin !== expected
      || (req.get("sec-fetch-site") && req.get("sec-fetch-site") !== "same-origin")) {
      res.status(403).json({ error: "Request origin could not be verified." }); return;
    }
  }
  next();
});
function route(method: "get" | "post", path: string, fn: (req: Request, res: Response) => Promise<void>) {
  router[method](path, async (req, res) => {
    try { await fn(req, res); }
    catch (e) {
      if (e instanceof AuthError) { res.status(e.status).json({ error: e.message }); return; }
      if (e instanceof Error && e.name === "ZodError") { res.status(400).json({ error: "Check the required fields and use a six-digit PIN." }); return; }
      // Never serialize errors: database details may contain secret-bearing parameters.
      req.log.error("Sundus authentication request failed");
      res.status(500).json({ error: "Unable to complete this request. Please try again or contact your manager." });
    }
  });
}
function identifier(value: string) {
  try { return normalizeIdentifier(value); } catch { return fail(400, "Enter a valid phone number or email."); }
}
async function validLink(db: Client, token: string) {
  const { rows: [link] } = await db.query(`SELECT * FROM sundus_auth_links WHERE token_hash=$1
    AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL FOR UPDATE`, [tokenHash(token)]);
  if (!link || link.kind !== "reset" || !link.user_id) fail(400, "This reset link is invalid or expired. Ask your manager for a new link.");
  if (link.created_by) {
    const { rows: [creator] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE id=$1 AND active FOR SHARE", [link.created_by]);
    if (!creator || !manages(creator, link)) fail(400, "This link is invalid or expired. Ask your manager for a new link.");
  }
  return link;
}
route("get", "/account", async (req, res) => {
  const user = await transaction(db => account(db, req, false));
  res.json(SundusAccountResponse.parse({ user: user ? publicPerson(user) : null }));
});
route("post", "/login", async (req, res) => {
  const body = SundusLoginBody.parse(req.body);
  const id = identifier(body.identifier);
  await throttle(req, id);
  const setCookie = await transaction(async db => {
    const { rows: [user] } = await db.query<Account>(`SELECT a.*,u.pin_hash,(a.active AND u.active) AS active
      FROM sundus_auth_accounts a JOIN app_users u ON u.user_id=a.legacy_user_id WHERE a.identifier=$1 FOR UPDATE OF a,u`, [id]);
    const correct = await verifyPin(body.pin, user?.pin_hash || "");
    if (!user || !correct || !user.active || !user.legacy_user_id) fail(401, "Unable to verify. Check your details or contact your manager.");
    await db.query("DELETE FROM sundus_auth_attempts WHERE key=$1", [`account:${tokenHash(id)}`]);
    return issueSession(db, req, res, user.id);
  });
  setCookie(); res.json({ message: "Signed in." });
});
route("post", "/logout", async (req, res) => {
  await pool.query("DELETE FROM sundus_auth_sessions WHERE token_hash=$1", [sessionHash(req)]);
  res.clearCookie("sundus_session", { ...cookieOptions(req), maxAge: undefined });
  res.json({ message: "Signed out." });
});
route("post", "/link/validate", async (req, res) => {
  const body = SundusValidateLinkBody.parse(req.body);
  await throttle(req);
  const link = await transaction(db => validLink(db, body.token));
  res.json(SundusValidateLinkResponse.parse({ ...link, expiresAt: link.expires_at.toISOString() }));
});
route("post", "/link/accept", async (req, res) => {
  const body = SundusAcceptLinkBody.parse(req.body);
  await throttle(req);
  if (body.pin !== body.confirm) fail(400, "The PINs don’t match. Please try again.");
  const pinHash = await hashPin(body.pin);
  await transaction(async db => {
    const link = await validLink(db, body.token);
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [link.identifier]);
    if (link.kind === "reset") {
      const { rows: [target] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE id=$1 FOR UPDATE", [link.user_id]);
      if (!target?.active || target.role !== link.role || target.store_id !== link.store_id || target.team !== link.team) fail(400, "This link is invalid or expired. Ask your manager for a new link.");
      await db.query("UPDATE sundus_auth_accounts SET pin_hash=$2 WHERE id=$1", [target.id, pinHash]);
      await db.query("UPDATE app_users SET pin_hash=$2 WHERE user_id=$1", [target.legacy_user_id, pinHash]);
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
    } else {
      fail(403, "Account creation is disabled.");
    }
    await db.query("UPDATE sundus_auth_links SET consumed_at=now() WHERE id=$1", [link.id]);
    await db.query("DELETE FROM sundus_auth_attempts WHERE key=$1", [`account:${tokenHash(link.identifier)}`]);
    await db.query("DELETE FROM sundus_auth_sessions WHERE token_hash=$1", [sessionHash(req)]);
  });
  res.clearCookie("sundus_session", { ...cookieOptions(req), maxAge: undefined });
  res.json({ message: "Your PIN has been saved. Sign in to continue." });
});
route("post", "/pin", async (req, res) => {
  const body = SundusChangePinBody.parse(req.body);
  const initial = await transaction(db => account(db, req));
  await throttle(req, initial!.identifier);
  if (body.pin !== body.confirm) fail(400, "The PINs don’t match. Please try again.");
  await transaction(async db => {
    const user = (await account(db, req))!;
    if (!await verifyPin(body.currentPin, user.pin_hash)) fail(401, "Unable to verify. Check your details or contact your manager.");
    const updatedHash = await hashPin(body.pin);
    await db.query("UPDATE sundus_auth_accounts SET pin_hash=$2 WHERE id=$1", [user.id, updatedHash]);
    await db.query("UPDATE app_users SET pin_hash=$2 WHERE user_id=$1", [user.legacy_user_id, updatedHash]);
    await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1 AND token_hash<>$2", [user.id, sessionHash(req)]);
    await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE user_id=$1 AND consumed_at IS NULL", [user.id]);
  });
  res.json({ message: "PIN changed. Other sessions have been signed out." });
});
route("get", "/access", async (req, res) => {
  const result = await transaction(async db => {
    const actor = (await account(db, req))!; manager(actor);
    const scope = actor.role === "owner" ? "true" : actor.role === "store_manager" ? "role='store_staff' AND store_id=$1" : "role='online_agent' AND team=$1";
    const params = actor.role === "owner" ? [] : [actor.role === "store_manager" ? actor.store_id : actor.team];
    const users = await db.query<Account>(`SELECT * FROM sundus_auth_accounts WHERE ${scope} ORDER BY name`, params);
    const links = await db.query(`SELECT id,name,identifier,role,kind,expires_at,
      CASE WHEN consumed_at IS NOT NULL THEN 'accepted' WHEN revoked_at IS NOT NULL THEN 'revoked'
      WHEN expires_at<now() THEN 'expired' ELSE 'pending' END AS status
      FROM sundus_auth_links WHERE ${scope} ORDER BY created_at DESC LIMIT 100`, params);
    const stores = await db.query("SELECT store_id::text AS id,store_name AS name FROM stores ORDER BY store_id");
    return { users: users.rows.map(publicPerson), invitations: links.rows.map(l => ({ ...l, expiresAt: l.expires_at.toISOString() })), stores: stores.rows };
  });
  res.json(SundusAccessResponse.parse(result));
});
route("post", "/employees", async (req, res) => {
  const result = await transaction(async db => {
    // Same lock order as workspace mutations: prevent membership changes racing a snapshot.
    await db.query("SELECT id FROM sundus_live_state WHERE id=1 FOR UPDATE");
    const actor = (await account(db, req))!;
    if (!["owner","online_lead"].includes(actor.role)) fail(403, "Only the owner or an online lead can add employees.");
    const body = SundusCreateEmployeeBody.parse(req.body);
    if (actor.role === "online_lead" && (body.role !== "online_agent" || body.storeId || !actor.team))
      fail(403, "Online leads can only add online agents to their own team.");
    const name = body.name.trim(), email = identifier(body.email);
    if (!name) fail(400, "Enter the employee's name.");
    if (body.pin !== body.confirm) fail(400, "The PINs don’t match.");
    const assigned = await assignment(db, body.role, body.storeId, actor.role === "online_lead" ? actor.team! : "central");
    if (!body.role.startsWith("store_") && body.storeId) fail(400, "Online employees cannot be assigned a branch.");
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [email]);
    const duplicate = await db.query(`SELECT 1 FROM app_users WHERE lower(email)=$1
      UNION ALL SELECT 1 FROM sundus_auth_accounts WHERE identifier=$1`, [email]);
    if (duplicate.rowCount) fail(409, "An account with this email already exists.");
    const hashed = await hashPin(body.pin);
    const { rows: [legacy] } = await db.query(`INSERT INTO app_users
      (full_name,email,pin_hash,role,store_id,invited_by) VALUES($1,$2,$3,$4,$5,$6) RETURNING user_id`,
      [name,email,hashed,body.role,assigned.store_id,actor.legacy_user_id]);
    const { rows: [created] } = await db.query<Account>(`INSERT INTO sundus_auth_accounts
      (id,name,identifier,role,store_id,team,pin_hash,legacy_user_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [randomUUID(),name,email,body.role,assigned.store_id,assigned.team,hashed,legacy.user_id]);
    await db.query("UPDATE sundus_live_state SET revision=revision+1 WHERE id=1");
    return publicPerson(created);
  });
  res.status(201).json(result);
});
route("post", "/users/action", async (req, res) => {
  const body = SundusUserActionBody.parse(req.body);
  const result = await transaction(async db => {
    // Serialize with workspace hydration/mirroring so stale snapshots cannot restore access.
    await db.query("SELECT id FROM sundus_live_state WHERE id=1 FOR UPDATE");
    const actor = (await account(db, req))!; manager(actor);
    const { rows: [target] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE id=$1 FOR UPDATE", [body.id]);
    if (!target || !manages(actor, target)) fail(403, "Access not permitted.");
    if (body.action === "reset") {
      if (!target.active) fail(409, "Activate the account before creating a reset link.");
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
      return issueLink(db, target, actor.id, target.id);
    }
    if (actor.id === target.id) fail(403, "You cannot change your own access.");
    const leadEmployee = actor.role === "online_lead" && target.role === "online_agent" && !!actor.team && actor.team === target.team;
    if (actor.role !== "owner" && !(leadEmployee && ["profile","activate","deactivate"].includes(body.action)))
      fail(403, "You may only manage online agents in your own team.");
    if (body.action === "profile") {
      const name=body.name?.trim();if(!name)fail(400,"Enter the employee's name.");
      await db.query("UPDATE sundus_auth_accounts SET name=$2 WHERE id=$1",[target.id,name]);
      await db.query("UPDATE app_users SET full_name=$2 WHERE user_id=$1",[target.legacy_user_id,name]);
      await db.query("UPDATE sundus_live_state SET revision=revision+1 WHERE id=1");
      return {message:"Employee name updated."};
    }
    if (body.action === "role") {
      if (!body.role) fail(400, "Choose a role.");
      const assigned = await assignment(db, body.role!, body.storeId, body.team);
      await db.query("UPDATE sundus_auth_accounts SET role=$2,store_id=$3,team=$4 WHERE id=$1", [target.id, body.role, assigned.store_id, assigned.team]);
      await db.query("UPDATE app_users SET role=$2,store_id=$3 WHERE user_id=$1", [target.legacy_user_id, body.role, assigned.store_id ? Number(assigned.store_id) : null]);
    } else {
      await db.query("UPDATE sundus_auth_accounts SET active=$2 WHERE id=$1", [target.id, body.action === "activate"]);
      await db.query("UPDATE app_users SET active=$2 WHERE user_id=$1", [target.legacy_user_id, body.action === "activate"]);
    }
    await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
    await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE (user_id=$1 OR created_by=$1) AND consumed_at IS NULL", [target.id]);
    await db.query("UPDATE sundus_live_state SET revision=revision+1 WHERE id=1");
    return { message: "Account access updated. Sessions and outstanding links revoked." };
  });
  res.json(result);
});
export default router;

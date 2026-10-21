import { Router, type Request, type Response } from "express";
import cookieParser from "cookie-parser";
import { randomUUID } from "node:crypto";
import { pool, hashPin, verifyPin, normalizeIdentifier, tokenHash } from "@workspace/db";
import {
  SundusLoginBody, SundusValidateLinkBody, SundusAcceptLinkBody, SundusChangePinBody,
  SundusInviteBody, SundusInvitationActionBody, SundusUserActionBody,
  SundusAccountResponse, SundusAccessResponse, SundusValidateLinkResponse,
} from "@workspace/api-zod";
import { AuthError, fail, transaction, account, publicPerson, sessionHash, cookieOptions,
  issueSession, manages, manager, assignment, issueLink, throttle, type Client, type Account } from "../lib/sundus-auth";

const router = Router();
router.use(cookieParser());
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
      if (e instanceof Error && e.name === "ZodError") { res.status(400).json({ error: "Check the required fields and use a four-digit PIN." }); return; }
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
  if (!link) fail(400, "This link is invalid or expired. Ask your manager for a new link.");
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
    const { rows: [user] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE identifier=$1 FOR UPDATE", [id]);
    const correct = await verifyPin(body.pin, user?.pin_hash || "");
    if (!user || !correct || !user.active) fail(401, "Unable to verify. Check your details or contact your manager.");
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
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
    } else {
      if ((await db.query("SELECT 1 FROM sundus_auth_accounts WHERE identifier=$1", [link.identifier])).rowCount) fail(400, "This link is invalid or expired. Ask your manager for a new link.");
      await assignment(db, link.role, link.store_id, link.team);
      await db.query(`INSERT INTO sundus_auth_accounts(id,name,identifier,role,store_id,team,pin_hash)
        VALUES($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), link.name, link.identifier, link.role, link.store_id, link.team, pinHash]);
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
    await db.query("UPDATE sundus_auth_accounts SET pin_hash=$2 WHERE id=$1", [user.id, await hashPin(body.pin)]);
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
route("post", "/invitations", async (req, res) => {
  const body = SundusInviteBody.parse(req.body);
  const id = identifier(body.identifier);
  const result = await transaction(async db => {
    const actor = (await account(db, req))!; manager(actor);
    const target = { name: body.name.trim(), identifier: id, role: body.role, ...await assignment(db, body.role, body.storeId, body.team) };
    if (!target.name) fail(400, "Enter a name.");
    if (!manages(actor, target)) fail(403, "Access not permitted.");
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [id]);
    if ((await db.query("SELECT 1 FROM sundus_auth_accounts WHERE identifier=$1", [id])).rowCount) fail(409, "This account already exists. Use its reset action.");
    const pending = await db.query("SELECT role,store_id,team FROM sundus_auth_links WHERE identifier=$1 AND revoked_at IS NULL AND consumed_at IS NULL AND expires_at>now()", [id]);
    if (pending.rows.some(link => !manages(actor, link))) fail(403, "Access not permitted.");
    return issueLink(db, target, actor.id);
  });
  res.json(result);
});
route("post", "/invitations/action", async (req, res) => {
  const body = SundusInvitationActionBody.parse(req.body);
  const result = await transaction(async db => {
    const actor = (await account(db, req))!; manager(actor);
    const { rows: [link] } = await db.query("SELECT * FROM sundus_auth_links WHERE id=$1 FOR UPDATE", [body.id]);
    if (!link || !manages(actor, link)) fail(403, "Access not permitted.");
    if (link.consumed_at) fail(409, "This link has already been accepted.");
    if (body.action === "revoke") {
      await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE id=$1", [link.id]);
      return { message: "Link revoked." };
    }
    await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [link.identifier]);
    if (link.user_id) {
      const { rows: [target] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE id=$1 FOR UPDATE", [link.user_id]);
      if (!target?.active || !manages(actor, target)) fail(403, "Access not permitted.");
      return issueLink(db, target, actor.id, target.id);
    }
    if ((await db.query("SELECT 1 FROM sundus_auth_accounts WHERE identifier=$1", [link.identifier])).rowCount) fail(409, "This account already exists. Use its reset action.");
    return issueLink(db, link, actor.id);
  });
  res.json(result);
});
route("post", "/users/action", async (req, res) => {
  const body = SundusUserActionBody.parse(req.body);
  const result = await transaction(async db => {
    const actor = (await account(db, req))!; manager(actor);
    const { rows: [target] } = await db.query<Account>("SELECT * FROM sundus_auth_accounts WHERE id=$1 FOR UPDATE", [body.id]);
    if (!target || !manages(actor, target)) fail(403, "Access not permitted.");
    if (body.action === "reset") {
      if (!target.active) fail(409, "Activate the account before creating a reset link.");
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
      return issueLink(db, target, actor.id, target.id);
    }
    if (actor.role !== "owner" || actor.id === target.id) fail(403, "Only an owner can change other accounts. You cannot change your own access.");
    if (body.action === "role") {
      if (!body.role) fail(400, "Choose a role.");
      const assigned = await assignment(db, body.role!, body.storeId, body.team);
      await db.query("UPDATE sundus_auth_accounts SET role=$2,store_id=$3,team=$4 WHERE id=$1", [target.id, body.role, assigned.store_id, assigned.team]);
    } else {
      await db.query("UPDATE sundus_auth_accounts SET active=$2 WHERE id=$1", [target.id, body.action === "activate"]);
    }
    await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=$1", [target.id]);
    await db.query("UPDATE sundus_auth_links SET revoked_at=now() WHERE (user_id=$1 OR created_by=$1) AND consumed_at IS NULL", [target.id]);
    return { message: "Account access updated. Sessions and outstanding links revoked." };
  });
  res.json(result);
});
export default router;

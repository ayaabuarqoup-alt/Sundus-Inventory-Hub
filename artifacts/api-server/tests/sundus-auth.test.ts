import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import request from "supertest";
import app from "../src/app";
import { pool, hashPin, tokenHash, secretToken } from "@workspace/db";

// Real HTTP handlers + real development DB. Never mutate pre-existing records.
test("invitation-only auth: lifecycle, locks, CSRF, scope and concurrency", async () => {
  const prefix = `auth-test-${randomUUID()}`;
  const fixtureIds: string[] = [];
  const identifiers: string[] = [];
  const ips: string[] = [];
  let ipIndex = 1;
  const ipBlock = randomInt(1, 250);
  const nextIp = () => { const ip = `198.18.${ipBlock}.${ipIndex++}`; ips.push(ip); return ip; };
  const origin = "https://sundus-test.invalid";
  const post = (path: string, data: object = {}, cookie = "", ip = nextIp()) =>
    request(app).post(`/api/sundus-auth${path}`).set("Host", "sundus-test.invalid")
      .set("Origin", origin).set("X-Forwarded-Proto", "https").set("X-Forwarded-For", ip)
      .set("X-Sundus-Request", "1").set("Cookie", cookie).send(data);
  const get = (path: string, cookie = "") => request(app).get(`/api/sundus-auth${path}`).set("Cookie", cookie);
  const cookies = (response: request.Response) => {
    const list = response.headers["set-cookie"] as unknown as string[];
    assert.ok(list?.length, "session cookie issued");
    const cookie = list[0];
    assert.ok(cookie.includes("HttpOnly") && cookie.includes("Secure") && cookie.includes("SameSite=Lax"), "hardened cookie");
    return cookie.split(";")[0];
  };
  const newIdentifier = () => { const id = `${prefix}-${identifiers.length}@example.invalid`; identifiers.push(id); return id; };
  const baseline = async () => (await pool.query("SELECT (SELECT count(*)::int FROM stores) stores,(SELECT count(*)::int FROM items) items,(SELECT count(*)::int FROM app_users) app_users")).rows[0];
  const before = await baseline();
  const stores = (await pool.query("SELECT store_id::text AS id FROM stores ORDER BY store_id")).rows;
  assert.ok(stores.length >= 2, "existing stores are available read-only");
  const seed = async (role: string, store: string | null = null, team: string | null = null) => {
    const id = randomUUID(); fixtureIds.push(id); const identifier = newIdentifier();
    await pool.query(`INSERT INTO sundus_auth_accounts(id,name,identifier,role,store_id,team,pin_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7)`, [id, "Disposable test fixture", identifier, role, store, team, await hashPin("1937")]);
    return { id, identifier };
  };
  const login = async (identifier: string) => { const result = await post("/login", { identifier, pin: "1937" }); assert.equal(result.status, 200, "fixture login"); return cookies(result); };
  const tokenFrom = (response: request.Response) => {
    assert.equal(response.status, 200, "link issuance");
    assert.ok(typeof response.body.fragment === "string", "secret returned once");
    return response.body.fragment.slice("#invite=".length) as string;
  };
  try {
    assert.equal((await get("/account")).body.user, null);
    assert.equal((await get("/access")).status, 401);
    const owner = await seed("owner");
    const secondOwner = await seed("owner");
    const manager = await seed("store_manager", stores[0].id);
    const lead = await seed("online_lead", null, prefix);
    const staff = await seed("store_staff", stores[0].id);
    const outsider = await seed("store_staff", stores[1].id);
    const agent = await seed("online_agent", null, prefix);
    const ownerCookie = await login(owner.identifier);
    const owner2Cookie = await login(secondOwner.identifier);
    const managerCookie = await login(manager.identifier);
    const leadCookie = await login(lead.identifier);
    const staffCookie = await login(staff.identifier);
    const agentCookie = await login(agent.identifier);
    assert.equal((await get("/access", staffCookie)).status, 403);
    assert.equal((await get("/access", agentCookie)).status, 403);
    assert.equal((await post("/logout", {}, ownerCookie).set("Origin", "https://evil.invalid")).status, 403);
    assert.equal((await post("/logout", {}, ownerCookie).unset("X-Sundus-Request")).status, 403);
    assert.equal((await post("/logout", {}, ownerCookie).unset("Origin")).status, 403);
    assert.equal((await post("/login", { identifier: owner.identifier, pin: "12345" })).status, 400);
    assert.equal((await post("/users/action", { id: owner.id, action: "deactivate" }, ownerCookie)).status, 403);
    assert.equal((await post("/users/action", { id: owner.id, action: "role", role: "store_staff", storeId: stores[0].id }, ownerCookie)).status, 403);
    assert.equal((await post("/users/action", { id: outsider.id, action: "reset" }, managerCookie)).status, 403);
    assert.equal((await post("/users/action", { id: staff.id, action: "deactivate" }, managerCookie)).status, 403);
    assert.equal((await post("/users/action", { id: staff.id, action: "reset" }, leadCookie)).status, 403);
    const scope = await get("/access", managerCookie);
    assert.equal(scope.status, 200);
    assert.ok(scope.body.users.every((u: { role: string; storeId: string }) => u.role === "store_staff" && u.storeId === stores[0].id), "store scope");
    const teamScope = await get("/access", leadCookie);
    assert.ok(teamScope.body.users.every((u: { role: string; team: string }) => u.role === "online_agent" && u.team === prefix), "online scope");
    const invitedId = newIdentifier();
    const inviteData = { name: "Disposable invited fixture", identifier: invitedId, role: "store_staff", storeId: stores[0].id };
    assert.equal((await post("/invitations", { ...inviteData, role: "owner" }, managerCookie)).status, 403);
    assert.equal((await post("/invitations", { ...inviteData, storeId: stores[1].id }, managerCookie)).status, 403);
    const token = tokenFrom(await post("/invitations", inviteData, managerCookie));
    const valid = await post("/link/validate", { token });
    assert.equal(valid.status, 200); assert.equal(valid.body.identifier, invitedId);
    const invalid = await post("/link/validate", { token: secretToken() });
    assert.equal(invalid.status, 400); assert.ok(!invalid.body.identifier && !invalid.body.name, "invalid secret reveals no details");
    assert.equal((await post("/link/accept", { token, pin: "1937", confirm: "0000" })).status, 400);
    const accepted = await Promise.all([post("/link/accept", { token, pin: "1937", confirm: "1937" }), post("/link/accept", { token, pin: "1937", confirm: "1937" })]);
    assert.deepEqual(accepted.map(r => r.status).sort(), [200, 400], "exactly one concurrent redemption succeeds");
    assert.equal((await post("/link/validate", { token })).status, 400);
    const invitedCookie = await login(invitedId);
    const invitedCookie2 = await login(invitedId);
    // Rotation revokes the token presented at login.
    const rotation = await post("/login", { identifier: invitedId, pin: "1937" }, invitedCookie);
    assert.equal(rotation.status, 200);
    assert.equal((await get("/account", invitedCookie)).body.user, null);
    const rotatedCookie = cookies(rotation);
    assert.equal((await post("/pin", { currentPin: "1937", pin: "7391", confirm: "7391" }, rotatedCookie)).status, 200);
    assert.equal((await get("/account", invitedCookie2)).body.user, null);
    assert.ok((await get("/account", rotatedCookie)).body.user, "current session retained");
    const invitedUser = (await pool.query("SELECT id FROM sundus_auth_accounts WHERE identifier=$1", [invitedId])).rows[0];
    const resetToken = tokenFrom(await post("/users/action", { id: invitedUser.id, action: "reset" }, managerCookie));
    assert.equal((await get("/account", rotatedCookie)).body.user, null, "reset issuance revokes sessions");
    assert.equal((await post("/link/accept", { token: resetToken, pin: "1937", confirm: "1937" })).status, 200);
    assert.equal((await post("/link/accept", { token: resetToken, pin: "1937", confirm: "1937" })).status, 400);
    const finalCookie = await login(invitedId);
    assert.equal((await post("/logout", {}, finalCookie)).status, 200);
    assert.equal((await get("/account", finalCookie)).body.user, null);
    // Expiry and revocation.
    const expiredId = newIdentifier();
    const expToken = tokenFrom(await post("/invitations", { ...inviteData, identifier: expiredId }, ownerCookie));
    await pool.query("UPDATE sundus_auth_links SET expires_at=now()-interval '1 second' WHERE token_hash=$1", [tokenHash(expToken)]);
    assert.equal((await post("/link/accept", { token: expToken, pin: "1937", confirm: "1937" })).status, 400);
    const expiredLink = (await pool.query("SELECT id FROM sundus_auth_links WHERE token_hash=$1", [tokenHash(expToken)])).rows[0];
    const reissued = tokenFrom(await post("/invitations/action", { id: expiredLink.id, action: "reissue" }, ownerCookie));
    const replacement = (await pool.query("SELECT id FROM sundus_auth_links WHERE token_hash=$1", [tokenHash(reissued)])).rows[0];
    assert.equal((await post("/invitations/action", { id: replacement.id, action: "revoke" }, managerCookie)).status, 200);
    assert.equal((await post("/link/validate", { token: reissued })).status, 400);
    // Owners may manage other owners; deactivation invalidates their sessions.
    assert.equal((await post("/users/action", { id: secondOwner.id, action: "deactivate" }, ownerCookie)).status, 200);
    assert.equal((await get("/account", owner2Cookie)).body.user, null);
    assert.equal((await post("/users/action", { id: secondOwner.id, action: "activate" }, ownerCookie)).status, 200);
    // Session expiry.
    const expiryCookie = await login(outsider.identifier);
    await pool.query("UPDATE sundus_auth_sessions SET expires_at=now()-interval '1 second' WHERE user_id=$1", [outsider.id]);
    assert.equal((await get("/account", expiryCookie)).body.user, null);
    // Account lock persists across distinct IPs and correct PINs.
    for (let i = 0; i < 5; i++) assert.equal((await post("/login", { identifier: outsider.identifier, pin: "0000" })).status, 401);
    assert.equal((await post("/login", { identifier: outsider.identifier, pin: "1937" })).status, 429);
    const attemptKey = `account:${tokenHash(outsider.identifier)}`;
    await pool.query("UPDATE sundus_auth_attempts SET locked_until=now()-interval '1 second' WHERE key=$1", [attemptKey]);
    assert.equal((await post("/login", { identifier: outsider.identifier, pin: "0000" })).status, 429);
    const lock = (await pool.query("SELECT locked_until>now()+interval '40 seconds' AS progressive FROM sundus_auth_attempts WHERE key=$1", [attemptKey])).rows[0];
    assert.ok(lock.progressive, "progressive persistent lock");
    // Shared IP quota even when each account identifier differs.
    const limitedIp = nextIp();
    for (let i = 0; i < 30; i++) assert.equal((await post("/login", { identifier: newIdentifier(), pin: "0000" }, "", limitedIp)).status, 401);
    assert.equal((await post("/login", { identifier: newIdentifier(), pin: "0000" }, "", limitedIp)).status, 429);
    assert.deepEqual(await baseline(), before, "original data counts unchanged");
  } finally {
    // Only identifiers generated by this test, including invited accounts.
    await pool.query("DELETE FROM sundus_auth_links WHERE identifier=ANY($1::text[])", [identifiers]);
    await pool.query("DELETE FROM sundus_auth_accounts WHERE identifier=ANY($1::text[])", [identifiers]);
    await pool.query("DELETE FROM sundus_auth_attempts WHERE key=ANY($1::text[])", [[...identifiers.map(id => `account:${tokenHash(id)}`), ...ips.map(ip => `ip:${tokenHash(ip)}`)]]);
    await pool.end();
  }
});

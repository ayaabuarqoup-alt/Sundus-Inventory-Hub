import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import request from "supertest";
import app from "../src/app";
import { pool, hashPin, tokenHash, secretToken } from "@workspace/db";
import { editVersion } from "@workspace/sundus-domain/orderEditing";
import type { State } from "@workspace/sundus-domain/workflow";

test("fixed six-digit auth and live relational workspace: atomicity, scopes, reloads, history and recovery", async () => {
  const prefix = `live-test-${randomUUID()}`, base = randomInt(1000000, 9000000);
  const fixtureUsers: number[] = [], authIds: string[] = [], identifiers: string[] = [], ips: string[] = [];
  const storeIds = [base, base + 1], itemIds = [base, base + 1];
  const category = prefix;
  const pin = "908172"; // Disposable test-only credential; never a seeded user's PIN.
  const ip = () => { const value = `2001:db8:${base.toString(16).slice(0,4)}::${(ips.length + 1).toString(16)}`; ips.push(value); return value; };
  const post = (path: string, data: object, cookie = "", address = ip()) => request(app).post(`/api${path}`)
    .set("Host","sundus-test.invalid").set("Origin","https://sundus-test.invalid").set("X-Forwarded-Proto","https")
    .set("X-Forwarded-For",address).set("X-Sundus-Request","1").set("Cookie",cookie).send(data);
  const get = (path: string, cookie = "") => request(app).get(`/api${path}`).set("Cookie",cookie);
  const command = (cookie: string, value: object, requestId = randomUUID()) => post("/sundus-workspace/command",{command:value,requestId},cookie);
  const snapshot = async (cookie: string) => { const result = await get("/sundus-workspace",cookie); assert.equal(result.status,200,"workspace query succeeds"); return result.body as {state:State;actor:string;revision:number}; };
  const cookieOf = (response: request.Response) => {
    const raw = (response.headers["set-cookie"] as unknown as string[])[0];
    assert.ok(raw.includes("HttpOnly") && raw.includes("Secure") && raw.includes("SameSite=Lax"),"hardened cookie");
    return raw.split(";")[0];
  };
  const login = async (identifier: string, credential = pin, cookie = "") => {
    const response = await post("/sundus-auth/login",{identifier,pin:credential},cookie);
    assert.equal(response.status,200,"disposable account login succeeds"); return cookieOf(response);
  };
  const seed = async (role: string, store: number | null = null) => {
    const legacy = base + fixtureUsers.length, id = randomUUID(), identifier = `${prefix}-${fixtureUsers.length}@example.invalid`;
    fixtureUsers.push(legacy); authIds.push(id); identifiers.push(identifier);
    const hash = await hashPin(pin);
    await pool.query("INSERT INTO app_users(user_id,full_name,email,pin_hash,role,store_id) VALUES($1,$2,$3,$4,$5,$6)",[legacy,prefix,identifier,hash,role,store]);
    await pool.query("INSERT INTO sundus_auth_accounts(id,name,identifier,pin_hash,role,store_id,team,legacy_user_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [id,prefix,identifier,hash,role,store===null?null:String(store),role.startsWith("online_")?prefix:null,legacy]);
    return {id,legacy,identifier};
  };
  const original = (await pool.query("SELECT (SELECT count(*) FROM stores WHERE store_id<1000000) stores,(SELECT count(*) FROM items WHERE item_id<1000000) items,(SELECT count(*) FROM sales_orders) sales,(SELECT count(*) FROM app_users WHERE user_id BETWEEN 1 AND 7) users")).rows[0];
  let domainStores:number[] = [], domainProducts:number[] = [];
  try {
    for (const id of storeIds) await pool.query("INSERT INTO stores(store_id,store_name,city) VALUES($1,$2,$2)",[id,`${prefix}-${id}`]);
    for (const id of itemIds) await pool.query("INSERT INTO items(item_id,item_name,category,price_ils) VALUES($1,$2,$3,20)",[id,`${prefix}-${id}`,category]);
    for (const store of storeIds) for (const item of itemIds) await pool.query("INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated) VALUES($1,$2,1,now())",[store,item]);
    const owner=await seed("owner"), agent=await seed("online_agent"), agent2=await seed("online_agent"), manager=await seed("store_manager",storeIds[0]), lead=await seed("online_lead");
    assert.equal((await get("/sundus-workspace")).status,401);
    assert.equal((await post("/sundus-auth/login",{identifier:agent.identifier,pin:"1937"})).status,400,"four-digit PIN rejected");
    assert.equal((await post("/sundus-auth/invitations",{name:"No signup"})).status,403);
    const ownerCookie=await login(owner.identifier), agentCookie=await login(agent.identifier), agentSession2=await login(agent.identifier),
      agent2Cookie=await login(agent2.identifier), managerCookie=await login(manager.identifier), leadCookie=await login(lead.identifier);
    const employee = {name: `${prefix}-employee`, email: `${prefix}-employee@example.invalid`, role:"store_staff", storeId:String(storeIds[0]), pin, confirm:pin};
    for (const cookie of [agentCookie,managerCookie,leadCookie]) {
      assert.equal((await post("/sundus-auth/employees",employee,cookie)).status,403,"non-owner cannot create employees");
    }
    assert.equal((await post("/sundus-auth/employees",employee)).status,401,"anonymous creation denied");
    assert.equal((await post("/sundus-auth/employees",{...employee,storeId:null},ownerCookie)).status,400,"branch required");
    assert.equal((await post("/sundus-auth/employees",{...employee,role:"owner"},ownerCookie)).status,400,"cannot create owner through employee endpoint");
    assert.equal((await post("/sundus-auth/employees",{...employee,confirm:"111111"},ownerCookie)).status,400,"mismatch rejected");
    assert.equal((await post("/sundus-auth/employees",employee,ownerCookie).unset("X-Sundus-Request")).status,403,"creation requires CSRF header");
    const newEmployee = await post("/sundus-auth/employees",employee,ownerCookie);
    assert.equal(newEmployee.status,201,"owner creates real employee");
    authIds.push(newEmployee.body.id); identifiers.push(employee.email);
    const employeeRow = (await pool.query("SELECT user_id,pin_hash FROM app_users WHERE email=$1",[employee.email])).rows[0];
    fixtureUsers.push(employeeRow.user_id);
    assert.notEqual(employeeRow.pin_hash,pin,"PIN is hashed");
    assert.equal(newEmployee.body.pin_hash,undefined,"no hash returned");
    assert.equal((await post("/sundus-auth/employees",{...employee,email:employee.email.toUpperCase()},ownerCookie)).status,409,"duplicate normalized email rejected");
    const employeeCookie = await login(employee.email);
    assert.equal((await snapshot(employeeCookie)).actor,newEmployee.body.id,"new account can sign in and access workspace");
    const leadEmployee={...employee,name:`${prefix}-lead-agent`,email:`${prefix}-lead-agent@example.invalid`,role:"online_agent",storeId:null};
    identifiers.push(leadEmployee.email);
    const originalLeadTeam=(await pool.query("SELECT team FROM sundus_auth_accounts WHERE id=$1",[lead.id])).rows[0].team;
    await pool.query("UPDATE sundus_auth_accounts SET team=$1 WHERE id=$2",[`${prefix}-team`,lead.id]);
    const leadCreated=await post("/sundus-auth/employees",{...leadEmployee,team:"forged-other-team"},leadCookie);
    assert.equal(leadCreated.status,201,"online lead creates real agent");
    authIds.push(leadCreated.body.id);
    fixtureUsers.push((await pool.query("SELECT user_id FROM app_users WHERE email=$1",[leadEmployee.email])).rows[0].user_id);
    assert.equal(leadCreated.body.team,`${prefix}-team`,"team is derived from authenticated lead, never client");
    assert.equal(leadCreated.body.role,"online_agent");
    const createdAgentCookie=await login(leadEmployee.email);
    assert.equal((await snapshot(createdAgentCookie)).actor,leadCreated.body.id,"lead-created account can sign in");
    for(const role of ["online_lead","store_manager","store_staff"])
      assert.equal((await post("/sundus-auth/employees",{...leadEmployee,role},leadCookie)).status,403,"lead cannot escalate access");
    assert.equal((await post("/sundus-auth/employees",{...leadEmployee,storeId:String(storeIds[0])},leadCookie)).status,403);
    assert.equal((await post("/sundus-auth/employees",leadEmployee,agentCookie)).status,403,"agents cannot create accounts");
    assert.equal((await post("/sundus-auth/employees",leadEmployee,leadCookie)).status,409,"duplicate lead-created email rejected");
    const manageEmployee=(action:string,extra:object={})=>post("/sundus-auth/users/action",{id:leadCreated.body.id,action,...extra},leadCookie);
    assert.equal((await manageEmployee("profile",{name:"   "})).status,400,"blank employee name rejected");
    assert.equal((await manageEmployee("profile",{name:`${prefix}-renamed`})).status,200);
    assert.equal((await get("/sundus-auth/access",leadCookie)).body.users.find((u:any)=>u.id===leadCreated.body.id).name,`${prefix}-renamed`);
    assert.equal((await manageEmployee("role",{role:"owner"})).status,403,"lead cannot promote an agent");
    assert.equal((await post("/sundus-auth/users/action",{id:agent.id,action:"deactivate"},leadCookie)).status,403,"foreign-team employee is protected");
    assert.equal((await manageEmployee("deactivate")).status,200);
    assert.equal((await get("/sundus-workspace",createdAgentCookie)).status,401,"deactivation revokes existing sessions");
    assert.equal((await post("/sundus-auth/login",{identifier:leadEmployee.email,pin})).status,401,"deactivated agent cannot log in");
    assert.equal((await manageEmployee("activate")).status,200);
    assert.equal((await get("/sundus-workspace",createdAgentCookie)).status,401,"reactivation never restores old sessions");
    assert.equal((await snapshot(await login(leadEmployee.email))).actor,leadCreated.body.id);
    const stats=await get("/sundus-workspace/online-sales",leadCookie);
    assert.equal(stats.status,200);assert.equal(stats.body.data.team,`${prefix}-team`);
    assert.ok(stats.body.data.employees.some((e:any)=>e.id===leadCreated.body.id));
    assert.ok(!stats.body.data.employees.some((e:any)=>e.id===agent.id),"foreign employees excluded from statistics");
    for(const cookie of [agentCookie,managerCookie])assert.equal((await get("/sundus-workspace/online-sales",cookie)).status,403);
    assert.equal((await get("/sundus-workspace/online-sales")).status,401);
    assert.equal((await get("/sundus-workspace/online-sales?team=other",leadCookie)).status,400);
    assert.equal((await get("/sundus-workspace/online-sales?from=2026-02-30&to=2026-03-01",leadCookie)).status,400);
    await pool.query("UPDATE sundus_auth_accounts SET team=$1 WHERE id=$2",[originalLeadTeam,lead.id]);
    assert.equal((await command(ownerCookie,{kind:"tick"}).unset("X-Sundus-Request")).status,403);
    assert.equal((await command(ownerCookie,{kind:"tick"}).set("Origin","https://evil.invalid")).status,403);
    assert.equal((await command(agentCookie,{kind:"member",action:"agent_added"})).status,400);
    const initial=await snapshot(ownerCookie);
    domainStores=storeIds.map(id=>initial.state.owner!.stores.findIndex(s=>s.name[0]===`${prefix}-${id}`));
    domainProducts=itemIds.map(id=>initial.state.owner!.products.findIndex(p=>p.name[0]===`${prefix}-${id}`));
    assert.ok(domainStores.every(i=>i>=0)&&domainProducts.every(i=>i>=0));
    const importedCount=await pool.query(`SELECT count(*) AS count FROM sales_orders o
      WHERE NOT EXISTS(SELECT 1 FROM sundus_walkin_lines w WHERE w.order_id=o.order_id)
      AND NOT EXISTS(SELECT 1 FROM sundus_live_state s,
        LATERAL jsonb_each_text(COALESCE(s.metadata->'salesIds','{}'::jsonb)) e
        WHERE s.id=1 AND e.value::integer=o.order_id)`);
    assert.equal(initial.state.records.filter(r=>r.historical).length,Number(importedCount.rows[0].count),"historical imports exclude canonical walk-in receipts and already-linked online sales");
    const managerState=await snapshot(managerCookie);
    assert.ok(managerState.state.baseline.every(i=>i.store===domainStores[0]),"manager inventory branch-bound");
    const draft={product:domainProducts[0],store:domainStores[0],qty:"1",customerId:"",name:prefix,contact:"fixture@example.invalid",conversation:"",city:"Manual area"};
    const attempts=await Promise.all([
      command(agentCookie,{kind:"create",actor:owner.id,draft,token:randomUUID()}),
      command(agent2Cookie,{kind:"create",actor:owner.id,draft,token:randomUUID()}),
    ]);
    assert.ok(attempts.every(r=>r.status===200),"both requests handled");
    assert.equal(attempts.filter(r=>!r.body.error).length,1,"last unit reserved exactly once");
    const winner=attempts[0].body.error?agent2:agent, winnerCookie=attempts[0].body.error?agent2Cookie:agentCookie;
    const created=attempts.find(r=>!r.body.error)!.body.record;
    assert.equal(created.actorId,winner.id,"forged client actor is ignored");
    let available=(await pool.query("SELECT available_qty FROM available_stock WHERE store_id=$1 AND item_id=$2",[storeIds[0],itemIds[0]])).rows[0];
    assert.equal(Number(available.available_qty),0,"legacy availability view mirrors hold");
    assert.equal((await snapshot(winnerCookie)).state.records.some(r=>r.id===created.id),true,"reload sees saved reservation");
    assert.equal((await snapshot(leadCookie)).state.records.some(r=>r.id===created.id),true,"other session sees committed work");
    assert.equal((await command(winnerCookie,{kind:"act",actor:owner.id,id:created.id,action:"confirmed"})).body.error,undefined);
    assert.equal((await command(managerCookie,{kind:"act",id:created.id,action:"preparing"})).body.error,undefined);
    const sendId=randomUUID(), send={kind:"act",id:created.id,action:"sent"};
    assert.equal((await command(managerCookie,send,sendId)).body.error,undefined);
    assert.equal((await command(managerCookie,send,sendId)).body.error,undefined,"same request replay is idempotent");
    assert.equal(Number((await pool.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2",[storeIds[0],itemIds[0]])).rows[0].qty_on_hand),0,"Sent consumes once");
    assert.equal(Number((await pool.query("SELECT count(*) FROM sales_orders WHERE store_id=$1 AND item_id=$2",[storeIds[0],itemIds[0]])).rows[0].count),1);
    const movement={kind:"owner",action:"movement",actor:owner.id,token:randomUUID(),reason:"fixture count",product:domainProducts[0],store:domainStores[0],movement:"correction",quantity:3,expected:0};
    assert.equal((await command(agentCookie,movement)).body.error,"permission");
    assert.equal((await command(ownerCookie,movement)).body.error,undefined);
    assert.equal((await command(managerCookie,{...movement,store:domainStores[1],token:randomUUID(),expected:1})).body.error,"permission");
    const cart={kind:"allocate",mode:"Reserved",actor:owner.id,token:randomUUID(),city:"Entered area",customer:{name:prefix,contact:"fixture@example.invalid",customerId:"",conversation:""},
      requested:[{product:domainProducts[0],requested:1},{product:domainProducts[1],requested:1}],
      allocations:[{product:domainProducts[0],store:domainStores[0],quantity:1},{product:domainProducts[1],store:domainStores[1],quantity:1}],agreement:true};
    const saved=await command(agentCookie,cart); assert.equal(saved.status,200); assert.equal(saved.body.error,undefined,"multi-branch cart saved atomically");
    const group=saved.body.state.groups.find((g:{token:string})=>g.token===cart.token);
    assert.ok(group,"group metadata persisted");
    const full=await snapshot(ownerCookie);
    const invalidEdit={...cart,kind:"editOrder",mode:undefined,id:group.id,version:editVersion(full.state,group.id,agent.id),token:randomUUID(),
      requested:[{product:domainProducts[0],requested:999}],allocations:[{product:domainProducts[0],store:domainStores[0],quantity:999}]};
    const invalid=await command(agentCookie,invalidEdit);
    assert.ok(invalid.body.error,"overselling edit rejected");
    assert.equal((await snapshot(ownerCookie)).state.records.filter(r=>r.groupId===group.id).length,2,"no partial edit changes");
    const validEdit={...cart,kind:"editOrder",mode:undefined,id:group.id,version:editVersion(full.state,group.id,agent.id),token:randomUUID(),
      requested:[{product:domainProducts[0],requested:2},{product:domainProducts[1],requested:1}],
      allocations:[{product:domainProducts[0],store:domainStores[0],quantity:2},{product:domainProducts[1],store:domainStores[1],quantity:1}]};
    const edited=await command(agentCookie,validEdit);
    assert.equal(edited.body.error,undefined,"valid whole-order edit committed");
    assert.equal((await snapshot(agentCookie)).state.records.find(r=>r.groupId===group.id&&r.draft.product===domainProducts[0])?.draft.qty,"2");
    const lines=(await snapshot(agentCookie)).state.records.filter(r=>r.groupId===group.id);
    assert.equal((await command(managerCookie,{kind:"act",id:lines.find(r=>r.draft.store===domainStores[1])!.id,action:"cancelled",reason:"fixture"})).body.error,"permission");
    const first=lines.find(r=>r.draft.store===domainStores[0])!;
    assert.equal((await command(agentCookie,{kind:"act",id:first.id,action:"cancelled",reason:"fixture"})).body.error,undefined);
    const branchSnapshot=await snapshot(managerCookie);
    assert.equal(branchSnapshot.state.groups?.find(g=>g.id===group.id)?.editBlocked,true,"global terminal state blocks parent edit");
    // Expiry is committed by a real query and reflected in the legacy view.
    const expiration=await command(agentCookie,{kind:"create",draft:{...draft,qty:"1"},token:randomUUID()});
    assert.equal(expiration.body.error,undefined);
    const expiresId=expiration.body.record.id;
    const mapping=(await pool.query("SELECT metadata FROM sundus_live_state WHERE id=1")).rows[0].metadata.reservationIds;
    await pool.query("UPDATE reservations SET expires_at=now()-interval '1 second' WHERE reservation_id=$1",[mapping[expiresId]]);
    assert.equal((await snapshot(agentCookie)).state.records.find(r=>r.id===expiresId)?.status,"Expired");
    const remaining=lines.find(r=>r.draft.store===domainStores[1])!;
    assert.equal((await command(agentCookie,{kind:"act",id:remaining.id,action:"confirmed"})).body.error,undefined);
    await pool.query("UPDATE reservations SET expires_at=now()-interval '1 second' WHERE reservation_id=$1",[mapping[remaining.id]]);
    assert.equal((await snapshot(agentCookie)).state.records.find(r=>r.id===remaining.id)?.status,"Confirmed","confirmed never auto-expires");
    // All catalog/settings pages use the same transaction adapter, not local JSON-only writes.
    const catalogState=(await snapshot(ownerCookie)).state;
    const product={...catalogState.owner!.products[domainProducts[0]],name:[`${prefix}-edited`,`${prefix}-edited`],price:21};
    assert.equal((await command(ownerCookie,{kind:"owner",action:"product",product,reason:"fixture edit",token:randomUUID()})).body.error,undefined);
    assert.equal(Number((await pool.query("SELECT price_ils FROM items WHERE item_id=$1",[itemIds[0]])).rows[0].price_ils),21,"catalog mirrored to items");
    const newProduct={...product,id:catalogState.owner!.products.length,sku:`TEST-${prefix}`,name:[`${prefix}-new`,`${prefix}-new`]};
    assert.equal((await command(ownerCookie,{kind:"owner",action:"product",product:newProduct,reason:"fixture add",token:randomUUID()})).body.error,undefined);
    domainProducts.push(newProduct.id);
    itemIds.push((await pool.query("SELECT item_id FROM items WHERE item_name=$1",[`${prefix}-new`])).rows[0].item_id);
    const newStore={id:catalogState.owner!.stores.length,name:[`${prefix}-new-store`,`${prefix}-new-store`],address:"Fixture address",active:true};
    assert.equal((await command(ownerCookie,{kind:"owner",action:"store",store:newStore,reason:"fixture add",token:randomUUID()})).body.error,undefined);
    domainStores.push(newStore.id);
    storeIds.push((await pool.query("SELECT store_id FROM stores WHERE store_name=$1",[`${prefix}-new-store`])).rows[0].store_id);
    assert.equal((await command(ownerCookie,{kind:"owner",action:"settings",duration:7,notifications:false,reason:"fixture setting",token:randomUUID()})).body.error,undefined);
    assert.equal((await snapshot(ownerCookie)).state.owner?.duration,7,"settings persist across requests");
    assert.equal((await command(ownerCookie,{kind:"owner",action:"settings",duration:catalogState.owner!.duration,notifications:catalogState.owner!.notifications,reason:"restore fixture setting",token:randomUUID()})).body.error,undefined);
    const fakeMember={...catalogState.members![0],id:randomUUID()};
    assert.equal((await command(ownerCookie,{kind:"owner",action:"user",member:fakeMember,reason:"forbidden new account",token:randomUUID()})).status,403);
    // Auth safety: no self deactivation, PIN sync, rotation, scoped resets.
    assert.equal((await post("/sundus-auth/users/action",{id:owner.id,action:"deactivate"},ownerCookie)).status,403);
    assert.equal((await post("/sundus-auth/users/action",{id:owner.id,action:"reset"},managerCookie)).status,403);
    const rotated=await login(agent.identifier,pin,agentCookie);
    assert.equal((await get("/sundus-auth/account",agentCookie)).body.user,null);
    assert.equal((await post("/sundus-auth/pin",{currentPin:pin,pin:"817290",confirm:"817290"},rotated)).status,200);
    assert.equal((await get("/sundus-auth/account",agentSession2)).body.user,null);
    assert.ok((await pool.query("SELECT a.pin_hash=u.pin_hash AS matches FROM sundus_auth_accounts a JOIN app_users u ON u.user_id=a.legacy_user_id WHERE a.id=$1",[agent.id])).rows[0].matches,"both PIN stores synchronized");
    const reset=await post("/sundus-auth/users/action",{id:agent.id,action:"reset"},leadCookie);
    assert.equal(reset.status,200); const token=reset.body.fragment.slice("#reset=".length);
    assert.equal((await get("/sundus-auth/account",rotated)).body.user,null);
    const redeemed=await Promise.all([post("/sundus-auth/link/accept",{token,pin,confirm:pin}),post("/sundus-auth/link/accept",{token,pin,confirm:pin})]);
    assert.deepEqual(redeemed.map(r=>r.status).sort(),[200,400],"single-use reset under concurrency");
    const inviteToken=secretToken();
    await pool.query("INSERT INTO sundus_auth_links(id,token_hash,kind,name,identifier,role,expires_at) VALUES($1,$2,'invite',$3,$4,'owner',now()+interval '1 hour')",[randomUUID(),tokenHash(inviteToken),prefix,agent.identifier]);
    assert.equal((await post("/sundus-auth/link/accept",{token:inviteToken,pin,confirm:pin})).status,400,"legacy invite cannot create accounts");
    for(let i=0;i<5;i++)assert.equal((await post("/sundus-auth/login",{identifier:agent2.identifier,pin:"000000"})).status,401);
    assert.equal((await post("/sundus-auth/login",{identifier:agent2.identifier,pin})).status,429,"persistent per-account throttle");
    const limited=ip();
    for(let i=0;i<30;i++)assert.equal((await post("/sundus-auth/link/validate",{token:secretToken()},"",limited)).status,400);
    assert.equal((await post("/sundus-auth/link/validate",{token:secretToken()},"",limited)).status,429,"persistent IP throttle");
    const finalCookie=await login(agent.identifier);
    assert.equal((await post("/sundus-auth/logout",{},finalCookie)).status,200);
    assert.equal((await get("/sundus-auth/account",finalCookie)).body.user,null);
  } finally {
    // Cleanup only fixture-owned relational rows and corresponding metadata.
    const db=await pool.connect();
    try {
      await db.query("BEGIN");
      const row=(await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE")).rows[0];
      const meta=row.metadata;
      if(meta.state) {
        const s=meta.state;
        const recordIds=new Set(s.records.filter((r:any)=>authIds.includes(r.actorId)||domainProducts.includes(r.draft.product)).map((r:any)=>r.id));
        const reservationIds=new Set((await db.query("SELECT reservation_id FROM reservations WHERE created_by=ANY($1::int[])",[fixtureUsers])).rows.map(r=>r.reservation_id));
        for(const [key,id] of Object.entries(meta.reservationIds??{}))if(reservationIds.has(id))recordIds.add(key);
        s.records=s.records.filter((r:any)=>!recordIds.has(r.id));
        s.groups=(s.groups??[]).filter((g:any)=>!authIds.includes(g.actor));
        s.activities=s.activities.filter((e:any)=>!authIds.includes(e.user)&&!domainProducts.includes(e.product)&&!recordIds.has(e.ref));
        s.members=(s.members??[]).filter((m:any)=>!authIds.includes(m.id));
        s.baseline=s.baseline.filter((i:any)=>!domainStores.includes(i.store)&&!domainProducts.includes(i.product));
        s.owner.products=s.owner.products.filter((p:any)=>!domainProducts.includes(p.id));
        s.owner.stores=s.owner.stores.filter((p:any)=>!domainStores.includes(p.id));
        s.owner.categories=s.owner.categories.filter((p:any)=>p.name[0]!==category);
        s.owner.movements=s.owner.movements.filter((m:any)=>!authIds.includes(m.actor));
        for(const key of recordIds){delete meta.reservationIds?.[key as string];delete meta.salesIds?.[key as string];}
        meta.retired=(meta.retired??[]).filter((id:any)=>!reservationIds.has(id));
        await db.query("UPDATE sundus_live_state SET metadata=$1 WHERE id=1",[JSON.stringify(meta)]);
      }
      await db.query("DELETE FROM reservations WHERE created_by=ANY($1::int[])",[fixtureUsers]);
      await db.query("DELETE FROM sales_orders WHERE store_id=ANY($1::int[])",[storeIds]);
      await db.query("DELETE FROM stock_updates WHERE user_id=ANY($1::int[])",[fixtureUsers]);
      await db.query("DELETE FROM sundus_auth_links WHERE identifier=ANY($1::text[])",[identifiers]);
      await db.query("DELETE FROM sundus_auth_accounts WHERE id=ANY($1::uuid[])",[authIds]);
      await db.query("DELETE FROM store_inventory WHERE store_id=ANY($1::int[]) OR item_id=ANY($2::int[])",[storeIds,itemIds]);
      await db.query("DELETE FROM app_users WHERE user_id=ANY($1::int[])",[fixtureUsers]);
      await db.query("DELETE FROM stores WHERE store_id=ANY($1::int[])",[storeIds]);
      await db.query("DELETE FROM items WHERE item_id=ANY($1::int[])",[itemIds]);
      await db.query("DELETE FROM sundus_auth_attempts WHERE key=ANY($1::text[])",[[...identifiers.map(id=>`account:${tokenHash(id)}`),...ips.map(id=>`ip:${tokenHash(id)}`)]]);
      await db.query("COMMIT");
    } catch(e){await db.query("ROLLBACK");throw e;} finally{db.release();await pool.end();}
  }
});

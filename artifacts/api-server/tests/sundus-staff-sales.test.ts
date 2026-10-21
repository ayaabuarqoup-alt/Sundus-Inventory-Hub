import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID,randomInt } from "node:crypto";
import request from "supertest";
import app from "../src/app";
import { pool,hashPin,tokenHash } from "@workspace/db";

test("staff-only walk-in receipts share atomic inventory with online orders and survive retries/reloads",async()=>{
  const prefix=`walkin-${randomUUID()}`,base=randomInt(1000000,9000000),stores=[base,base+1],items=[base,base+1],users:number[]=[],authIds:string[]=[],emails:string[]=[];
  const pin="908172",ip=`2001:db8:${base.toString(16).slice(0,4)}::85`;
  const post=(path:string,body:object,cookie="")=>request(app).post(`/api${path}`).set("Host","sundus-test.invalid").set("Origin","https://sundus-test.invalid").set("X-Forwarded-Proto","https").set("X-Forwarded-For",ip).set("X-Sundus-Request","1").set("Cookie",cookie).send(body);
  const get=(cookie="",filter="")=>request(app).get(`/api/sundus-workspace/staff-sales${filter}`).set("Cookie",cookie);
  const command=(cookie:string,command:object)=>post("/sundus-workspace/command",{requestId:randomUUID(),command},cookie);
  const snapshot=(cookie:string)=>request(app).get("/api/sundus-workspace").set("Cookie",cookie);
  const login=async(email:string)=>{const response=await post("/sundus-auth/login",{identifier:email,pin});assert.equal(response.status,200);return (response.headers["set-cookie"] as unknown as string[])[0].split(";")[0];};
  const seed=async(role:string,store:number|null=null)=>{
    const legacy=base+users.length,id=randomUUID(),email=`${prefix}-${users.length}@example.invalid`,hash=await hashPin(pin);
    users.push(legacy);authIds.push(id);emails.push(email);
    await pool.query("INSERT INTO app_users(user_id,full_name,email,pin_hash,role,store_id) VALUES($1,$2,$3,$4,$5,$6)",[legacy,prefix,email,hash,role,store]);
    await pool.query("INSERT INTO sundus_auth_accounts(id,name,identifier,pin_hash,role,store_id,legacy_user_id,team) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[id,prefix,email,hash,role,store===null?null:String(store),legacy,role.startsWith("online_")?prefix:null]);
    return {id,legacy,email};
  };
  let domainStores:number[]=[],domainProducts:number[]=[];
  const trigger=`walkin_fail_${randomUUID().replaceAll("-","")}`;
  const original=(await pool.query("SELECT (SELECT count(*) FROM sales_orders) sales,(SELECT count(*) FROM store_inventory) stock,(SELECT count(*) FROM app_users) users")).rows[0];
  try{
    for(const store of stores)await pool.query("INSERT INTO stores(store_id,store_name,city) VALUES($1,$2,$2)",[store,`${prefix}-${store}`]);
    for(const item of items)await pool.query("INSERT INTO items(item_id,item_name,category,price_ils) VALUES($1,$2,$3,12.35)",[item,`${prefix}-${item}`,prefix]);
    for(const store of stores)for(const item of items)await pool.query("INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated) VALUES($1,$2,10,now())",[store,item]);
    const owner=await seed("owner"),agent=await seed("online_agent"),manager=await seed("store_manager",stores[0]);
    const ownerCookie=await login(owner.email),agentCookie=await login(agent.email),managerCookie=await login(manager.email);
    const staff=async(store:number)=>{
      const email=`${prefix}-staff-${store}@example.invalid`;emails.push(email);
      const response=await post("/sundus-auth/employees",{name:prefix,email,role:"store_staff",storeId:String(store),pin,confirm:pin},ownerCookie);
      assert.equal(response.status,201,"real owner-only employee creation preserved");
      const row=(await pool.query("SELECT id,legacy_user_id FROM sundus_auth_accounts WHERE identifier=$1",[email])).rows[0];
      authIds.push(row.id);users.push(row.legacy_user_id);return login(email);
    };
    const staffCookie=await staff(stores[0]),otherCookie=await staff(stores[1]);
    const loaded=(await snapshot(ownerCookie)).body.state;
    domainStores=loaded.owner.stores.filter((s:any)=>s.name[0].startsWith(prefix)).map((s:any)=>s.id);
    domainProducts=loaded.owner.products.filter((p:any)=>p.name[0].startsWith(prefix)).map((p:any)=>p.id);
    const sale=(quantity=1,productId=items[0],requestId=randomUUID(),price=1235)=>({requestId,lines:[{productId,quantity,expectedUnitCents:price}]});
    const save=(body:object,cookie=staffCookie)=>post("/sundus-workspace/staff-sales",body,cookie);
    const physical=async(item=items[0])=>Number((await pool.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2",[stores[0],item])).rows[0].qty_on_hand);
    assert.equal((await get()).status,401);
    for(const cookie of [ownerCookie,managerCookie,agentCookie]){assert.equal((await get(cookie)).status,403);assert.equal((await save(sale(),cookie)).status,403);}
    assert.equal((await request(app).post("/api/sundus-workspace/staff-sales").set("Cookie",staffCookie).send(sale())).status,403,"CSRF");
    assert.equal((await save({...sale(),storeId:stores[1],total:1,actor:owner.id})).status,400,"forged fields strictly rejected");
    assert.equal((await save(sale(11))).status,409);
    assert.equal((await save(sale(1,base+999))).body.error,"PRODUCT_UNAVAILABLE");
    const fixtureProduct=loaded.owner.products[domainProducts[0]],fixtureStore=loaded.owner.stores[domainStores[0]];
    assert.equal((await command(ownerCookie,{kind:"owner",action:"product",product:{...fixtureProduct,active:false},reason:"fixture",token:randomUUID()})).body.error,undefined);
    assert.equal((await save(sale())).body.error,"PRODUCT_UNAVAILABLE","inactive products cannot sell");
    await command(ownerCookie,{kind:"owner",action:"product",product:fixtureProduct,reason:"fixture restore",token:randomUUID()});
    assert.equal((await command(ownerCookie,{kind:"owner",action:"store",store:{...fixtureStore,active:false},reason:"fixture",token:randomUUID()})).body.error,undefined);
    assert.equal((await save(sale())).body.error,"PRODUCT_UNAVAILABLE","inactive branch cannot sell");
    await command(ownerCookie,{kind:"owner",action:"store",store:fixtureStore,reason:"fixture restore",token:randomUUID()});
    assert.equal((await save({requestId:randomUUID(),lines:[...sale().lines,...sale().lines]})).status,400,"duplicate aggregate lines rejected");
    const first=await save(sale(2));assert.equal(first.status,200);
    assert.equal(first.body.receipt.totalCents,2470);assert.equal(first.body.receipt.lines[0].lineCents,2470);
    assert.equal(await physical(),8);
    assert.equal(Number((await pool.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2",[stores[1],items[0]])).rows[0].qty_on_hand),10,"only canonical assigned branch deducted");
    const id=first.body.receipt.id;
    const repeated=await Promise.all([save(sale(2,items[0],id)),save(sale(2,items[0],id))]);
    assert.ok(repeated.every(r=>r.status===200&&r.body.receipt.id===id));assert.equal(await physical(),8,"double-click/network retry exactly once");
    assert.equal((await save(sale(1,items[0],id))).status,409,"same id different body");
    assert.equal((await save(sale(2,items[0],id),otherCookie)).status,409,"other branch cannot recover receipt");
    assert.equal((await get(otherCookie)).body.receipts.length,0,"other branch history hidden");
    const reloaded=await get(staffCookie);assert.equal(reloaded.body.receipts[0].id,id);assert.equal(reloaded.body.daily.transactions,1);assert.equal(reloaded.body.daily.units,2);
    assert.equal(reloaded.body.daily.grossCents,2470);
    assert.equal(reloaded.body.timezone,"Asia/Hebron");
    assert.equal((await request(app).delete("/api/sundus-workspace/staff-sales").set("Cookie",staffCookie)).status,403,"no cancellation/delete endpoint");
    await pool.query("UPDATE items SET price_ils=13.25 WHERE item_id=$1",[items[0]]);
    assert.equal((await save(sale())).body.error,"PRICE_CHANGED");assert.equal(await physical(),8);
    assert.equal((await save(sale(2,items[0],id))).status,200,"completed replay survives catalog price changes");
    const repriced=await save(sale(1,items[0],randomUUID(),1325));assert.equal(repriced.status,200);
    assert.equal((await get(staffCookie)).body.receipts.find((r:any)=>r.id===id).totalCents,2470,"receipt snapshot immutable after repricing");
    await pool.query("UPDATE items SET price_ils=12.35 WHERE item_id=$1",[items[0]]);
    // Last-unit walk-in/walk-in race.
    await pool.query("UPDATE store_inventory SET qty_on_hand=1 WHERE store_id=$1 AND item_id=$2",[stores[0],items[0]]);
    const race=await Promise.all([save(sale()),save(sale())]);
    assert.equal(race.filter(r=>r.status===200).length,1);assert.equal(await physical(),0);
    // Reserve stock vs walk-in uses the same lock and commits only one winner.
    await pool.query("UPDATE store_inventory SET qty_on_hand=1 WHERE store_id=$1 AND item_id=$2",[stores[0],items[0]]);
    const draft={product:domainProducts[0],store:domainStores[0],qty:"1",name:"Private fixture customer",contact:"private@example.invalid",customerId:"private",conversation:"private",city:"Fixture"};
    const onlineCommand={kind:"create",actor:agent.id,token:randomUUID(),draft};
    const mixed=await Promise.all([save(sale()),command(agentCookie,onlineCommand)]);
    const successes=Number(mixed[0].status===200)+Number(mixed[1].status===200&&!mixed[1].body.error);
    assert.equal(successes,1,"online/walk-in last unit cannot oversell");
    if(mixed[1].body.record)await command(agentCookie,{kind:"act",actor:agent.id,id:mixed[1].body.record.id,action:"cancelled",reason:"fixture"});
    // Expired holds release under the sales lock; confirmed holds remain committed.
    await pool.query("UPDATE store_inventory SET qty_on_hand=2 WHERE store_id=$1 AND item_id=$2",[stores[0],items[0]]);
    const hold=(await pool.query("INSERT INTO reservations(store_id,item_id,qty,status,created_by,expires_at) VALUES($1,$2,2,'reserved',$3,now()-interval '1 minute') RETURNING reservation_id",[stores[0],items[0],agent.legacy])).rows[0].reservation_id;
    assert.equal((await save(sale(2))).status,200,"expired unconfirmed hold released");
    assert.equal((await pool.query("SELECT status FROM reservations WHERE reservation_id=$1",[hold])).rows[0].status,"expired");
    await pool.query("UPDATE store_inventory SET qty_on_hand=2 WHERE store_id=$1 AND item_id=$2",[stores[0],items[0]]);
    await pool.query("UPDATE reservations SET status='ready' WHERE reservation_id=$1",[hold]);
    assert.equal((await save(sale())).body.error,"INSUFFICIENT_STOCK","confirmed hold cannot expire");
    await pool.query("UPDATE reservations SET status='cancelled' WHERE reservation_id=$1",[hold]);
    const multi={requestId:randomUUID(),lines:[...sale().lines,...sale(1,items[1]).lines]};
    const before=await physical();
    // Force a genuine DB error after the first line writes; transaction rolls it back.
    await pool.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture failure'; END; $$`);
    await pool.query(`CREATE TRIGGER ${trigger} BEFORE UPDATE ON store_inventory FOR EACH ROW WHEN (NEW.store_id=${stores[0]} AND NEW.item_id=${items[1]}) EXECUTE FUNCTION ${trigger}()`);
    assert.equal((await save(multi)).status,500);assert.equal(await physical(),before);
    assert.equal((await pool.query("SELECT 1 FROM sundus_walkin_receipts WHERE id=$1",[multi.requestId])).rowCount,0,"parent and first line rolled back");
    await pool.query(`DROP TRIGGER ${trigger} ON store_inventory`);await pool.query(`DROP FUNCTION ${trigger}()`);
    assert.equal((await save(multi)).status,200,"identical failed request safely retries");
    // Confirm/prep/handover remains independent; no customer PII delivered to staff.
    await pool.query("UPDATE store_inventory SET qty_on_hand=3 WHERE store_id=$1 AND item_id=$2",[stores[0],items[0]]);
    const online=await command(agentCookie,{...onlineCommand,token:randomUUID()});assert.ok(online.body.record);
    await command(agentCookie,{kind:"act",actor:agent.id,id:online.body.record.id,action:"confirmed"});
    const prep=await command(staffCookie,{kind:"act",actor:owner.id,id:online.body.record.id,action:"preparing"});
    assert.equal(prep.body.error,undefined);assert.equal(prep.body.record.draft.contact,"");assert.ok(!JSON.stringify(prep.body).includes("private@example.invalid"));
    assert.equal((await command(staffCookie,{kind:"act",id:online.body.record.id,action:"sent"})).body.error,undefined);
    assert.equal(await physical(),2,"handover consumes only its own stock once");
    const afterSnapshot=(await snapshot(ownerCookie)).body.state;
    const walkinIds=(await pool.query("SELECT l.order_id FROM sundus_walkin_lines l JOIN sundus_walkin_receipts r ON r.id=l.receipt_id WHERE r.store_id=$1",[stores[0]])).rows.map(r=>`SALE-${r.order_id}`);
    assert.ok(!afterSnapshot.records.some((r:any)=>walkinIds.includes(r.id)),"walk-in receipts never hydrate as online/imported records");
    assert.equal(await physical(),2,"workspace mirror never restores or double-deducts walk-in stock");
    // Local midnight boundaries use database timezone conversion, including DST.
    await pool.query("UPDATE sundus_walkin_receipts SET created_at=('2026-03-29 00:00:00'::timestamp AT TIME ZONE 'Asia/Hebron') WHERE id=$1",[id]);
    await pool.query("UPDATE sundus_walkin_receipts SET created_at=('2026-03-29 00:00:00'::timestamp AT TIME ZONE 'Asia/Hebron')-interval '1 millisecond' WHERE id=$1",[repriced.body.receipt.id]);
    assert.ok((await get(staffCookie,"?date=2026-03-29")).body.receipts.some((r:any)=>r.id===id));
    assert.ok(!(await get(staffCookie,"?date=2026-03-29")).body.receipts.some((r:any)=>r.id===repriced.body.receipt.id));
    assert.ok((await get(staffCookie,"?date=2026-03-28")).body.receipts.some((r:any)=>r.id===repriced.body.receipt.id));
    assert.equal((await get(staffCookie,"?date=2026-02-31")).status,400);
    assert.equal((await get(staffCookie,"?offset=-1")).status,400);
  }finally{
    await pool.query(`DROP TRIGGER IF EXISTS ${trigger} ON store_inventory`);await pool.query(`DROP FUNCTION IF EXISTS ${trigger}()`);
    const db=await pool.connect();
    try{
      await db.query("BEGIN");
      const {rows:[row]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      const meta=row.metadata,s=meta.state;
      if(s){
        const reservationIds=new Set((await db.query("SELECT reservation_id FROM reservations WHERE created_by=ANY($1::int[])",[users])).rows.map(r=>r.reservation_id));
        const keys=new Set(Object.entries(meta.reservationIds??{}).filter(([,id])=>reservationIds.has(id)).map(([key])=>key));
        s.records=s.records.filter((r:any)=>!keys.has(r.id)&&!authIds.includes(r.actorId));
        s.groups=(s.groups??[]).filter((g:any)=>!authIds.includes(g.actor));
        s.activities=s.activities.filter((e:any)=>!authIds.includes(e.user)&&!domainProducts.includes(e.product)&&!keys.has(e.ref));
        s.members=s.members.filter((m:any)=>!authIds.includes(m.id));
        s.baseline=s.baseline.filter((i:any)=>!domainStores.includes(i.store)&&!domainProducts.includes(i.product));
        s.owner.products=s.owner.products.filter((p:any)=>!domainProducts.includes(p.id));s.owner.stores=s.owner.stores.filter((p:any)=>!domainStores.includes(p.id));
        s.owner.categories=s.owner.categories.filter((c:any)=>c.name[0]!==prefix);
        s.owner.movements=s.owner.movements.filter((m:any)=>!authIds.includes(m.actor));
        for(const key of keys){delete meta.reservationIds?.[key];delete meta.salesIds?.[key];}
        meta.retired=(meta.retired??[]).filter((id:number)=>!reservationIds.has(id));
        await db.query("UPDATE sundus_live_state SET metadata=$1 WHERE id=1",[JSON.stringify(meta)]);
      }
      await db.query("DELETE FROM sundus_walkin_lines WHERE receipt_id IN (SELECT id FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[]))",[stores]);
      await db.query("DELETE FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM reservations WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM sales_orders WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM stock_updates WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM sundus_auth_links WHERE identifier=ANY($1::text[])",[emails]);
      await db.query("DELETE FROM sundus_auth_accounts WHERE id=ANY($1::uuid[])",[authIds]);
      await db.query("DELETE FROM store_inventory WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM app_users WHERE user_id=ANY($1::int[])",[users]);
      await db.query("DELETE FROM stores WHERE store_id=ANY($1::int[])",[stores]);await db.query("DELETE FROM items WHERE item_id=ANY($1::int[])",[items]);
      await db.query("DELETE FROM sundus_auth_attempts WHERE key=ANY($1::text[])",[[...emails.map(e=>`account:${tokenHash(e)}`),`ip:${tokenHash(ip)}`]]);
      await db.query("COMMIT");
      const final=(await db.query("SELECT (SELECT count(*) FROM sales_orders) sales,(SELECT count(*) FROM store_inventory) stock,(SELECT count(*) FROM app_users) users")).rows[0];
      assert.deepEqual(final,original,"all pre-existing rows preserved");
    }catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();await pool.end();}
  }
});

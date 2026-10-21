import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID,randomInt } from "node:crypto";
import request from "supertest";
import app from "../src/app";
import { pool,hashPin,tokenHash } from "@workspace/db";
import { editVersion } from "@workspace/sundus-domain/orderEditing";

test("assigned-branch preparation persists customer/checklist history and hands over atomically without duplicate stock",async()=>{
  const prefix=`prep-${randomUUID()}`,base=randomInt(1000000,9000000),stores=[base,base+1],items=[base,base+1,base+2];
  const users:number[]=[],authIds:string[]=[],emails:string[]=[],tokens:string[]=[];
  const pin="908172",ip=`2001:db8:${base.toString(16).slice(0,4)}::93`;
  const post=(path:string,body:object,cookie="")=>request(app).post(`/api${path}`).set("Host","sundus-test.invalid").set("Origin","https://sundus-test.invalid").set("X-Forwarded-Proto","https").set("X-Forwarded-For",ip).set("X-Sundus-Request","1").set("Cookie",cookie).send(body);
  const get=(cookie="",filter="")=>request(app).get(`/api/sundus-workspace/preparation${filter}`).set("Cookie",cookie);
  const workspace=(cookie:string)=>request(app).get("/api/sundus-workspace").set("Cookie",cookie);
  const command=(cookie:string,value:any)=>{if(value.token)tokens.push(value.token);return post("/sundus-workspace/command",{requestId:randomUUID(),command:value},cookie);};
  const login=async(email:string)=>{const result=await post("/sundus-auth/login",{identifier:email,pin});assert.equal(result.status,200);return (result.headers["set-cookie"] as unknown as string[])[0].split(";")[0];};
  const seed=async(role:string,store:number|null=null)=>{
    const legacy=base+users.length,id=randomUUID(),email=`${prefix}-${users.length}@example.invalid`,hash=await hashPin(pin);
    users.push(legacy);authIds.push(id);emails.push(email);
    await pool.query("INSERT INTO app_users(user_id,full_name,email,pin_hash,role,store_id) VALUES($1,$2,$3,$4,$5,$6)",[legacy,prefix,email,hash,role,store]);
    await pool.query("INSERT INTO sundus_auth_accounts(id,name,identifier,pin_hash,role,store_id,legacy_user_id,team) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",[id,prefix,email,hash,role,store===null?null:String(store),legacy,role.startsWith("online_")?prefix:null]);
    return {id,legacy,email};
  };
  let domainStores:number[]=[],domainProducts:number[]=[];
  const originalIds=(await pool.query("SELECT order_id FROM sales_orders")).rows.map(r=>r.order_id);
  try{
    for(const store of stores)await pool.query("INSERT INTO stores(store_id,store_name,city) VALUES($1,$2,$2)",[store,`${prefix}-${store}`]);
    for(const item of items)await pool.query("INSERT INTO items(item_id,item_name,category,price_ils) VALUES($1,$2,$3,12.35)",[item,`${prefix}-${item}`,prefix]);
    for(const store of stores)for(const item of items)await pool.query("INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated) VALUES($1,$2,20,now())",[store,item]);
    const owner=await seed("owner"),agent=await seed("online_agent"),lead=await seed("online_lead"),manager=await seed("store_manager",stores[0]),other=await seed("store_manager",stores[1]);
    const ownerCookie=await login(owner.email),agentCookie=await login(agent.email),leadCookie=await login(lead.email),managerCookie=await login(manager.email),otherCookie=await login(other.email);
    const staffEmail=`${prefix}-staff@example.invalid`;emails.push(staffEmail);
    assert.equal((await post("/sundus-auth/employees",{name:prefix,email:staffEmail,role:"store_staff",storeId:String(stores[0]),pin,confirm:pin},ownerCookie)).status,201);
    const staff=(await pool.query("SELECT id,legacy_user_id FROM sundus_auth_accounts WHERE identifier=$1",[staffEmail])).rows[0];
    users.push(staff.legacy_user_id);authIds.push(staff.id);
    const staffCookie=await login(staffEmail);
    const state=(await workspace(ownerCookie)).body.state;
    domainStores=state.owner.stores.filter((s:any)=>s.name[0].startsWith(prefix)).map((s:any)=>s.id);
    domainProducts=state.owner.products.filter((p:any)=>p.name[0].startsWith(prefix)).map((p:any)=>p.id);
    const customer={name:`${prefix} customer`,contact:"+970599000111",customerId:prefix,conversation:"Fixture channel recorded by salesperson"};
    const allocation={kind:"allocate",mode:"Confirmed",actor:agent.id,token:randomUUID(),customer,city:"Fixture city",
      requested:domainProducts.map((product,i)=>({product,requested:[2,1,4][i]})),
      allocations:domainProducts.map((product,i)=>({product,store:domainStores[0],quantity:[2,1,4][i]})),agreement:false};
    const created=await command(agentCookie,allocation);assert.equal(created.body.error,undefined);
    const orderId=created.body.record.groupId;
    assert.ok(orderId);
    const find=async(cookie=staffCookie)=>{
      const response=await get(cookie);assert.equal(response.status,200);
      return response.body.orders.find((o:any)=>o.id===orderId&&o.storeId===stores[0]);
    };
    const submit=(order:any,action:string,lines?:any[],cookie=staffCookie,requestId=randomUUID())=>post("/sundus-workspace/preparation",{requestId,orderId:order.id,storeId:order.storeId,version:order.version,action,...(lines?{lines}: {})},cookie);
    const prepared=(order:any)=>order.lines.map((l:any)=>({id:l.id,status:"Prepared",note:"Checked quantity"}));
    const physical=async(product=items[0])=>Number((await pool.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2",[stores[0],product])).rows[0].qty_on_hand);
    const saleCount=async()=>Number((await pool.query("SELECT count(*) AS n FROM sales_orders WHERE store_id=$1",[stores[0]])).rows[0].n);
    const map=(await pool.query("SELECT metadata FROM sundus_live_state WHERE id=1")).rows[0].metadata.reservationIds;
    const firstRecord=created.body.state.records.find((r:any)=>r.groupId===orderId);
    await pool.query("UPDATE reservations SET note='Fragile: keep upright' WHERE reservation_id=$1",[map[firstRecord.id]]);
    let order=await find();
    assert.equal(order.productCount,3);assert.equal(order.units,7);assert.equal(order.lines.length,3);
    assert.equal(order.subtotalCents,8645);assert.equal(order.finalTotalCents,null);assert.equal(order.deliveryCents,null);
    assert.equal(order.customer.name,customer.name);assert.equal(order.customer.contact,customer.contact);
    assert.equal(order.customer.city,"Fixture city");assert.equal(order.customer.address,null,"contact/city never invented as delivery address");
    assert.equal(order.customer.source,customer.conversation);assert.equal(order.customer.instructions,null);
    assert.ok(order.lines.some((l:any)=>l.instructions==="Fragile: keep upright"));
    assert.ok(order.lines.every((l:any)=>l.unitCents===1235&&l.lineCents===1235*l.quantity));
    assert.ok(!(await workspace(staffCookie)).text.includes(customer.contact),"general workspace remains redacted");
    assert.equal((await get()).status,401);
    for(const cookie of [agentCookie,leadCookie]){assert.equal((await get(cookie)).status,403);assert.equal((await submit(order,"start",undefined,cookie)).status,403);}
    assert.equal((await get(otherCookie,`?storeId=${stores[0]}`)).status,403);
    assert.equal((await get(otherCookie)).body.orders.some((o:any)=>o.id===orderId),false);
    assert.equal((await submit({...order,storeId:stores[1]},"start",undefined,otherCookie)).status,404,"direct id cannot cross branch");
    assert.equal((await submit(order,"start",undefined,otherCookie)).status,403);
    assert.ok((await get(ownerCookie,`?storeId=${stores[0]}`)).body.orders.some((o:any)=>o.id===orderId));
    const split=await command(agentCookie,{...allocation,token:randomUUID(),requested:[{product:domainProducts[2],requested:2}],
      allocations:[{product:domainProducts[2],store:domainStores[0],quantity:1},{product:domainProducts[2],store:domainStores[1],quantity:1}]});
    assert.equal(split.body.error,undefined);
    const splitId=split.body.record.groupId;
    const ownSplit=(await get(staffCookie)).body.orders.find((o:any)=>o.id===splitId);
    const otherSplit=(await get(otherCookie)).body.orders.find((o:any)=>o.id===splitId);
    assert.equal(ownSplit.lines.length,1);assert.equal(ownSplit.units,1);assert.equal(otherSplit.units,1);
    assert.notEqual(ownSplit.lines[0].id,otherSplit.lines[0].id,"same company order remains distinct branch portions");
    const splitStarted=(await submit(ownSplit,"start")).body.order;
    assert.equal((await submit(splitStarted,"save",prepared(otherSplit))).status,400,"foreign branch line IDs cannot enter a checklist");
    const incomplete=(await pool.query("INSERT INTO reservations(store_id,item_id,qty,status,created_by,expires_at) VALUES($1,$2,1,'ready',$3,now()+interval '1 hour') RETURNING reservation_id",
      [stores[1],items[1],agent.legacy])).rows[0].reservation_id;
    let incompleteView=(await get(otherCookie)).body.orders.find((o:any)=>o.id===`R-${incomplete}`);
    assert.equal(incompleteView.customer.name,null);assert.equal(incompleteView.customer.contact,null);
    assert.equal(incompleteView.subtotalCents,null,"legacy row has no saved order price");
    incompleteView=(await submit(incompleteView,"start",undefined,otherCookie)).body.order;
    assert.equal(incompleteView.lines[0].unitCents,null,"saving progress never converts catalog estimates into historical prices");
    assert.equal((await request(app).post("/api/sundus-workspace/preparation").set("Cookie",staffCookie).send({})).status,403);
    await pool.query("UPDATE items SET price_ils=14 WHERE item_id=ANY($1::int[])",[items]);
    assert.ok((await find()).lines.every((l:any)=>l.unitCents===1235),"saved prices survive catalog repricing");
    const started=await submit(order,"start",undefined,managerCookie);assert.equal(started.status,200);order=started.body.order;
    assert.equal(order.prepStatus,"Preparing");assert.equal(order.preparedLines,0);assert.equal(order.history.length,1);
    assert.equal(await physical(),20);assert.equal(await saleCount(),0,"start never consumes/sells");
    assert.equal((await submit(order,"ready")).status,409,"cannot ready unchecked lines");
    const issue=prepared(order);issue[0]={...issue[0],status:"Needs attention",note:""};
    assert.equal((await submit(order,"save",issue)).status,400,"issue note required");
    assert.equal((await submit(order,"save",prepared(order).slice(1))).status,400,"must reference exact branch line set");
    assert.equal((await submit(order,"save",prepared(order).map((l:any)=>({...l,quantity:99})))).status,400,"no quantity mutation through checklist");
    issue[0].note="One unit needs a physical check";
    let saved=await submit(order,"save",issue);assert.equal(saved.status,200);order=saved.body.order;
    assert.equal(order.prepStatus,"Needs attention");assert.equal(order.preparedLines,2);
    const resumed=await find(await login(staffEmail));assert.equal(resumed.version,order.version);assert.equal(resumed.lines[0].note,issue[0].note);
    assert.ok((await workspace(leadCookie)).text.includes(issue[0].note),"issue visible to assigned online team through shared activity");
    const concurrent=await Promise.all([submit(order,"save",prepared(order)),submit(order,"save",prepared(order).map((l:any)=>({...l,note:"Manager checked"})),managerCookie)]);
    assert.equal(concurrent.filter(r=>r.status===200).length,1);assert.equal(concurrent.filter(r=>r.status===409).length,1);
    order=await find();assert.equal(order.history.length,3,"one concurrent save, one audit event");
    assert.equal((await submit(order,"handover")).body.error,"READY_CONFIRMATION_REQUIRED");
    // A legacy incomplete approval cannot be bypassed by preparing or readying.
    const changeApproval=async(broken:boolean)=>{
      const db=await pool.connect();
      try{
        await db.query("BEGIN");const meta=(await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE")).rows[0].metadata;
        const group=meta.state.groups.find((g:any)=>g.id===orderId);
        group.approved[0].requested=broken?0:2;
        await db.query("UPDATE sundus_live_state SET metadata=$1 WHERE id=1",[JSON.stringify(meta)]);await db.query("COMMIT");
      }catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();}
    };
    await changeApproval(true);
    assert.equal((await submit(await find(),"ready")).body.error,"APPROVAL_REQUIRED");
    await changeApproval(false);
    const readyRequest=randomUUID(),ready=await submit(order,"ready",undefined,staffCookie,readyRequest);assert.equal(ready.status,200);
    const replay=await submit(order,"ready",undefined,staffCookie,readyRequest);assert.equal(replay.body.replayed,true);
    assert.equal(replay.body.order.history.length,ready.body.order.history.length);
    assert.equal((await submit(order,"start",undefined,staffCookie,readyRequest)).status,409,"same UUID different action rejected");
    order=ready.body.order;assert.equal(order.prepStatus,"Ready");assert.ok(order.lines.every((l:any)=>l.orderStatus==="Preparing"));
    assert.equal(await physical(),20);assert.equal(await saleCount(),0,"ready is not payment, Sent or stock movement");
    assert.equal((await command(managerCookie,{kind:"act",id:order.lines[0].id,action:"sent"})).status,409,"legacy route cannot bypass tracked portion handover");
    await pool.query("UPDATE reservations SET note='Updated wrapping instructions' WHERE reservation_id=$1",[map[firstRecord.id]]);
    const revisedInstructions=await find();
    assert.equal(revisedInstructions.invalidated,true,"changed stored instructions invalidate prior preparation");
    assert.equal(revisedInstructions.preparedLines,0);
    assert.equal((await submit(order,"handover")).body.error,"STALE_PREPARATION");
    order=(await submit(revisedInstructions,"save",prepared(revisedInstructions))).body.order;
    order=(await submit(order,"ready")).body.order;
    const extra=await command(agentCookie,{kind:"create",actor:agent.id,token:randomUUID(),draft:{...customer,city:"Fixture city",product:domainProducts[0],store:domainStores[0],qty:"1"}});
    assert.equal(extra.body.error,undefined);
    const awaiting=(await get(staffCookie)).body.orders.find((o:any)=>o.id===extra.body.record.id);
    assert.equal((await submit(awaiting,"start")).body.error,"AWAITING_CONFIRMATION");
    const movement=async(quantity:number)=>{
      const response=await command(ownerCookie,{kind:"owner",action:"movement",actor:owner.id,product:domainProducts[0],store:domainStores[0],movement:"correction",quantity,expected:await physical(),reason:"Fixture physical check",token:randomUUID()});
      assert.equal(response.body.error,undefined);
    };
    await movement(2);order=await find();assert.equal(order.shortage,true,"other held demand matters even when own qty fits");
    assert.equal((await submit(order,"handover")).body.error,"ALLOCATED_STOCK_SHORTAGE");assert.equal(await physical(),2);
    await movement(20);
    const full=(await workspace(agentCookie)).body.state;
    const edited=await command(agentCookie,{kind:"editOrder",actor:agent.id,id:orderId,version:editVersion(full,orderId,agent.id),token:randomUUID(),city:"Fixture city",customer,
      requested:domainProducts.map((product,i)=>({product,requested:[2,2,4][i]})),
      allocations:domainProducts.map((product,i)=>({product,store:domainStores[0],quantity:[2,2,4][i]})),agreement:true});
    assert.equal(edited.body.error,undefined,"existing edit remains functional");
    assert.equal((await submit(order,"handover")).body.error,"STALE_PREPARATION");
    order=await find();assert.equal(order.invalidated,true);assert.equal(order.preparedLines,0);assert.equal(order.units,8);
    assert.equal((await submit(order,"ready")).status,409,"old Prepared marks never transfer to edited quantities");
    order=(await submit(order,"start")).body.order;
    order=(await submit(order,"save",prepared(order))).body.order;
    order=(await submit(order,"ready")).body.order;
    assert.equal(order.prepStatus,"Ready");
    // Confirmed/preparing allocations do not auto-expire.
    await pool.query("UPDATE reservations SET expires_at=now()-interval '1 hour' WHERE reservation_id=ANY($1::int[])",[order.lines.map((l:any)=>map[l.id])]);
    assert.equal((await find()).prepStatus,"Ready");
    await movement(4);order=await find();
    const handoverId=randomUUID(),walkin={requestId:randomUUID(),lines:[{productId:items[0],quantity:1,expectedUnitCents:1400}]};
    const racing=await Promise.all([
      submit(order,"handover",undefined,staffCookie,handoverId),
      post("/sundus-workspace/staff-sales",walkin,staffCookie),
      command(agentCookie,{kind:"create",actor:agent.id,token:randomUUID(),draft:{...customer,product:domainProducts[0],store:domainStores[0],qty:"1"}}),
    ]);
    assert.equal(racing[0].status,200);assert.equal(racing[0].body.order.prepStatus,"Completed");
    const walkinWon=racing[1].status===200,onlineWon=racing[2].status===200&&!racing[2].body.error;
    assert.equal(Number(walkinWon)+Number(onlineWon),1,"only one unheld unit claimed beside handover");
    assert.equal(await physical(),walkinWon?1:2);assert.equal(await physical(items[1]),18);assert.equal(await physical(items[2]),16);
    const salesBefore=await saleCount();
    assert.equal((await submit(order,"handover",undefined,staffCookie,handoverId)).body.replayed,true);
    assert.equal(await saleCount(),salesBefore,"handover retry never duplicates canonical sale lines");
    order=await find();assert.equal(order.terminal,true);
    assert.equal((await submit(order,"save",prepared(order))).body.error,"ORDER_CLOSED");
    assert.equal(order.history.filter((h:any)=>h.id===handoverId).length,1);
    const extraMap=(await pool.query("SELECT metadata FROM sundus_live_state WHERE id=1")).rows[0].metadata.reservationIds;
    await pool.query("UPDATE reservations SET expires_at=now()-interval '1 hour' WHERE reservation_id=$1",[extraMap[extra.body.record.id]]);
    const expired=(await get(staffCookie)).body.orders.find((o:any)=>o.id===extra.body.record.id);
    assert.equal(expired.orderStatus,"Expired");assert.equal(expired.terminal,true);
    assert.equal((await submit(expired,"start")).body.error,"ORDER_CLOSED");
    const last=(await get(staffCookie)).body.orders.find((o:any)=>o.id===orderId);
    const again=(await get(staffCookie)).body.orders.find((o:any)=>o.id===orderId);
    assert.equal(last.version,again.version,"polling never increments preparation version");
  }finally{
    const db=await pool.connect();
    try{
      await db.query("BEGIN");
      const {rows:[row]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      const meta=row.metadata,s=meta.state;
      if(s){
        const reservationIds=new Set((await db.query("SELECT reservation_id FROM reservations WHERE created_by=ANY($1::int[])",[users])).rows.map(r=>r.reservation_id));
        const keys=new Set(Object.entries(meta.reservationIds??{}).filter(([,id])=>reservationIds.has(id)).map(([key])=>key));
        s.records=s.records.filter((r:any)=>!keys.has(r.id)&&!authIds.includes(r.actorId));s.groups=(s.groups??[]).filter((g:any)=>!authIds.includes(g.actor));
        s.activities=s.activities.filter((e:any)=>!authIds.includes(e.user)&&!domainProducts.includes(e.product)&&!keys.has(e.ref));
        s.members=s.members.filter((m:any)=>!authIds.includes(m.id));s.baseline=s.baseline.filter((i:any)=>!domainStores.includes(i.store)&&!domainProducts.includes(i.product));
        s.owner.products=s.owner.products.filter((p:any)=>!domainProducts.includes(p.id));s.owner.stores=s.owner.stores.filter((p:any)=>!domainStores.includes(p.id));
        s.owner.categories=s.owner.categories.filter((c:any)=>c.name[0]!==prefix);s.owner.movements=s.owner.movements.filter((m:any)=>!authIds.includes(m.actor));s.owner.tokens=s.owner.tokens.filter((token:string)=>!tokens.includes(token));
        for(const key of keys){delete meta.reservationIds?.[key];delete meta.salesIds?.[key];}
        meta.retired=(meta.retired??[]).filter((id:number)=>!reservationIds.has(id));
        for(const key of Object.keys(meta.preparation??{}))if(stores.some(store=>key.startsWith(`${store}:`)))delete meta.preparation[key];
        await db.query("UPDATE sundus_live_state SET metadata=$1 WHERE id=1",[JSON.stringify(meta)]);
      }
      await db.query("DELETE FROM sundus_walkin_lines WHERE receipt_id IN (SELECT id FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[]))",[stores]);
      await db.query("DELETE FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM reservations WHERE store_id=ANY($1::int[])",[stores]);await db.query("DELETE FROM sales_orders WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM stock_updates WHERE store_id=ANY($1::int[])",[stores]);await db.query("DELETE FROM sundus_auth_links WHERE identifier=ANY($1::text[])",[emails]);
      await db.query("DELETE FROM sundus_auth_accounts WHERE id=ANY($1::uuid[])",[authIds]);await db.query("DELETE FROM store_inventory WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM app_users WHERE user_id=ANY($1::int[])",[users]);await db.query("DELETE FROM stores WHERE store_id=ANY($1::int[])",[stores]);await db.query("DELETE FROM items WHERE item_id=ANY($1::int[])",[items]);
      await db.query("DELETE FROM sundus_auth_attempts WHERE key=ANY($1::text[])",[[...emails.map(e=>`account:${tokenHash(e)}`),`ip:${tokenHash(ip)}`]]);
      await db.query("COMMIT");
      assert.equal((await db.query("SELECT count(*) AS n FROM sales_orders WHERE order_id=ANY($1::int[])",[originalIds])).rows[0].n,String(originalIds.length),"pre-existing sales untouched");
    }catch(e){await db.query("ROLLBACK");throw e;}finally{db.release();await pool.end();}
  }
});

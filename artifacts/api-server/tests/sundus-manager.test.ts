import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt, randomBytes } from "node:crypto";
import request from "supertest";
import app from "../src/app";
import { pool, tokenHash } from "@workspace/db";
import { transferInput } from "../src/lib/manager-transfers";
import { businessDay } from "../src/lib/manager-transfers";

test("manager reports and transfer/loan lifecycle are scoped, atomic, audited and exactly once",async()=>{
  const prefix=`manager-${randomUUID()}`,base=randomInt(10000000,50000000),stores=[base,base+1,base+2],item=base;
  const authIds:string[]=[],users:number[]=[],cookies:string[]=[];
  const domainStores:number[]=[],domainProducts:number[]=[];
  const origin="https://manager-test.invalid";
  const get=(index:number,query="")=>request(app).get(`/api/sundus-workspace/manager${query}`).set("Cookie",cookies[index]??"");
  const post=(index:number,body:object)=>request(app).post("/api/sundus-workspace/transfers").set("Host","manager-test.invalid").set("Origin",origin).set("X-Forwarded-Proto","https").set("X-Sundus-Request","1").set("Cookie",cookies[index]??"").send(body);
  const sale=(qty:number)=>request(app).post("/api/sundus-workspace/staff-sales").set("Host","manager-test.invalid").set("Origin",origin).set("X-Forwarded-Proto","https").set("X-Sundus-Request","1").set("Cookie",cookies[4]).send({requestId:randomUUID(),lines:[{productId:item,quantity:qty,expectedUnitCents:1235}]});
  const stock=async(store:number)=>Number((await pool.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2",[store,item])).rows[0].qty_on_hand);
  const free=async(store:number)=>Number((await pool.query("SELECT available_qty FROM available_stock WHERE store_id=$1 AND item_id=$2",[store,item])).rows[0].available_qty);
  const detail=async(id:string)=>(await get(1)).body.data.transfers.find((t:any)=>t.id===id);
  const action=async(index:number,id:string,kind:string,qty?:number,extra:object={})=>{
    const transfer=await detail(id);
    return post(index,{requestId:randomUUID(),transferId:id,version:transfer.version,action:kind,...(qty?{lines:[{productId:item,quantity:qty}]}:{}),...extra});
  };
  try{
    const db=await pool.connect();
    try{
      await db.query("BEGIN");await db.query("SELECT id FROM sundus_live_state WHERE id=1 FOR UPDATE");
      for(let i=0;i<stores.length;i++)await db.query("INSERT INTO stores(store_id,store_name,city) VALUES($1,$2,'test')",[stores[i],`${prefix}-branch-${i}`]);
      await db.query("INSERT INTO items(item_id,item_name,category,price_ils) VALUES($1,$2,$3,12.35)",[item,`${prefix}-lamp`,prefix]);
      for(const store of stores)await db.query("INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated) VALUES($1,$2,$3,now())",[store,item,store===stores[0]?10:0]);
      const roles=["owner","store_manager","store_manager","store_manager","store_staff","online_agent"];
      for(let i=0;i<roles.length;i++){
        const store=i===1||i===4?stores[0]:i===2?stores[1]:i===3?stores[2]:null,id=randomUUID(),token=randomBytes(32).toString("base64url");
        const {rows:[u]}=await db.query("INSERT INTO app_users(full_name,email,pin_hash,role,store_id) VALUES($1,$2,'unused-test-login',$3,$4) RETURNING user_id",[`${prefix}-${i}`,`${prefix}-${i}@example.invalid`,roles[i],store]);
        users.push(u.user_id);authIds.push(id);cookies.push(`sundus_session=${token}`);
        await db.query("INSERT INTO sundus_auth_accounts(id,name,identifier,pin_hash,role,store_id,legacy_user_id,team) VALUES($1,$2,$3,'unused-test-login',$4,$5,$6,$7)",[id,`${prefix}-${i}`,`${prefix}-${i}@example.invalid`,roles[i],store?String(store):null,u.user_id,roles[i].startsWith("online_")?"central":null]);
        await db.query("INSERT INTO sundus_auth_sessions(token_hash,user_id,expires_at) VALUES($1,$2,now()+interval '1 hour')",[tokenHash(token),id]);
      }
      domainStores.push(...(await db.query("SELECT row_number() OVER(ORDER BY store_id)-1 AS index,store_id FROM stores")).rows.filter(r=>stores.includes(r.store_id)).map(r=>Number(r.index)));
      domainProducts.push(Number((await db.query("SELECT count(*) AS count FROM items WHERE item_id<$1",[item])).rows[0].count));
      await db.query("COMMIT");
    }catch(error){await db.query("ROLLBACK");throw error;}finally{db.release();}
    assert.equal((await get(99)).status,401);
    for(const index of [4,5])assert.equal((await get(index)).status,403);
    assert.equal((await get(1,`?storeId=${stores[1]}`)).status,403,"forged foreign branch report");
    assert.equal((await get(0,`?storeId=${stores[1]}`)).status,200,"owner authorized cross-branch report");
    const workspace=await request(app).get("/api/sundus-workspace").set("Cookie",cookies[0]);
    assert.equal(workspace.status,200);
    for(let i=0;i<stores.length;i++){
      assert.equal(workspace.body.state.owner.stores.find((s:any)=>s.id===domainStores[i]).databaseId,stores[i],"workspace branch index maps to its real database ID");
    }
    assert.equal((await get(1,"?from=2026-02-30&to=2026-03-02")).status,400);
    assert.equal((await request(app).post("/api/sundus-workspace/transfers").set("Cookie",cookies[1]).send({})).status,403,"CSRF");
    assert.equal(transferInput.safeParse({requestId:randomUUID(),action:"create",lines:[{productId:item,quantity:-1}]}).success,false);
    const initial=(await get(1)).body.data;
    assert.equal(initial.branch.id,stores[0]);assert.ok(initial.products.every((p:any)=>p.id===item));assert.equal(initial.sales.length,0);
    const today=businessDay(Date.now());
    const create=(qty:number,type="loan")=>({requestId:randomUUID(),action:"create",sourceId:stores[0],destinationId:stores[1],transferType:type,reason:prefix,...(type==="loan"?{returnDate:today}:{}),lines:[{productId:item,quantity:qty}]});
    assert.equal((await post(3,create(1))).status,403,"uninvolved branch cannot request stock");
    const loanRequest=create(4),loanResponse=await post(1,loanRequest);assert.equal(loanResponse.status,200);
    const loan=loanResponse.body.transferId;
    assert.equal((await detail(loan)).returnDate,today,"date-only loan deadlines do not shift with server timezone");
    assert.equal((await post(1,loanRequest)).body.transferId,loan,"creation retry does not duplicate");
    assert.equal(await stock(stores[0]),10);assert.equal(await free(stores[0]),10,"pending request holds nothing");
    const permanent=(await post(2,create(7,"permanent"))).body.transferId;
    assert.equal((await action(1,loan,"approve")).status,403);
    assert.equal((await action(0,loan,"approve")).status,200);
    assert.equal(await stock(stores[0]),10);assert.equal(await free(stores[0]),6,"approval holds without moving stock");
    assert.equal((await action(0,permanent,"approve")).status,409,"cannot allocate approved units twice");
    assert.equal((await sale(7)).status,409,"walk-in cannot consume approved transfer holds");
    const onlineAttempt=await request(app).post("/api/sundus-workspace/command")
      .set("Host","manager-test.invalid").set("Origin",origin).set("X-Forwarded-Proto","https")
      .set("X-Sundus-Request","1").set("Cookie",cookies[5])
      .send({requestId:randomUUID(),command:{kind:"create",token:randomUUID(),draft:{
        product:domainProducts[0],store:domainStores[0],qty:"7",customerId:"",
        name:prefix,contact:"fixture@example.invalid",conversation:"",city:"Test",
      }}});
    assert.equal(onlineAttempt.status,200);
    assert.equal(onlineAttempt.body.error,"quantity","online reservations also cannot consume approved transfer holds");
    assert.equal(await free(stores[0]),6);
    assert.equal((await sale(2)).status,200);
    assert.equal(await stock(stores[0]),8);assert.equal(await free(stores[0]),4,"walk-in consumes once and preserves holds");
    assert.equal((await action(2,loan,"dispatch",4)).status,403);
    const dispatchBody={requestId:randomUUID(),transferId:loan,version:(await detail(loan)).version,action:"dispatch",lines:[{productId:item,quantity:4}]};
    const concurrent=await Promise.all([post(1,dispatchBody),post(1,dispatchBody)]);
    assert.ok(concurrent.every(r=>r.status===200),"same request replay returns committed result");
    assert.equal(await stock(stores[0]),4);assert.equal(await stock(stores[1]),0,"in-transit not received");
    assert.equal((await action(1,loan,"receive",1)).status,403);
    assert.equal((await action(2,loan,"receive",5)).status,409);
    assert.equal((await action(2,loan,"receive",2)).status,200);assert.equal(await stock(stores[1]),2);
    assert.equal((await detail(loan)).status,"PartiallyReceived");
    assert.equal((await action(2,loan,"receive",2)).status,200);
    assert.equal((await detail(loan)).status,"ReturnDue");
    await pool.query("UPDATE sundus_transfers SET return_date=current_date-interval '3 days' WHERE id=$1",[loan]);
    assert.equal((await detail(loan)).overdue,true);
    assert.equal((await action(2,loan,"cancel",undefined,{reason:"already dispatched"})).status,409);
    assert.equal((await action(2,loan,"returnDispatch",1)).status,200);assert.equal(await stock(stores[1]),3);
    assert.equal((await detail(loan)).status,"ReturnInTransit");
    assert.equal((await action(1,loan,"returnReceive",1)).status,200);assert.equal(await stock(stores[0]),5);
    assert.equal((await detail(loan)).status,"PartiallyReturned");
    assert.equal((await action(2,loan,"returnDispatch",3)).status,200);
    assert.equal((await action(1,loan,"returnReceive",3)).status,200);
    assert.equal((await detail(loan)).status,"Returned");assert.equal(await stock(stores[0]),8);assert.equal(await stock(stores[1]),0);
    assert.equal((await action(0,permanent,"approve")).status,200);
    const version=(await detail(permanent)).version;
    const moves=await Promise.all([post(1,{requestId:randomUUID(),transferId:permanent,version,action:"dispatch",lines:[{productId:item,quantity:7}]}),post(1,{requestId:randomUUID(),transferId:permanent,version,action:"dispatch",lines:[{productId:item,quantity:7}]})]);
    assert.deepEqual(moves.map(r=>r.status).sort(),[200,409],"different concurrent requests do not double-dispatch");
    assert.equal(await stock(stores[0]),1);
    assert.equal((await action(2,permanent,"receive",7)).status,200);assert.equal(await stock(stores[1]),7);
    assert.equal((await action(2,permanent,"returnDispatch",1)).status,400);
    const cancelled=(await post(1,create(1,"permanent"))).body.transferId;
    assert.equal((await action(0,cancelled,"approve")).status,200);assert.equal(await free(stores[0]),0);
    assert.equal((await action(1,cancelled,"cancel",undefined,{reason:"no longer needed"})).status,200);
    assert.equal(await free(stores[0]),1);assert.equal(await stock(stores[0]),1,"cancel releases hold only");
    const reports=(await get(1,`?from=${today}&to=${today}`)).body.data;
    assert.equal(reports.summary.knownGrossCents,2470,"transfer and loan movements never count as revenue");
    assert.equal(reports.summary.units,2);assert.equal(reports.summary.cogsCents,null);assert.equal(reports.summary.netProfitCents,null);
    assert.equal(reports.performance.find((p:any)=>p.productId===item).units,2);
    const ownerReport=(await get(0,`?storeId=${stores[0]}&from=${today}&to=${today}`)).body.data;
    assert.deepEqual(ownerReport.summary,reports.summary,"owner sees the same selected-branch statistics");
    assert.deepEqual(ownerReport.performance,reports.performance,"owner sees the same branch best sellers");
    const otherBranch=(await get(0,`?storeId=${stores[2]}&from=${today}&to=${today}`)).body.data;
    assert.equal(otherBranch.summary.units,0,"switching owner branch does not leak sold units");
    assert.equal(reports.daily.reduce((n:number,d:any)=>n+d.knownGrossCents,0),2470);
    await pool.query("INSERT INTO sales_orders(order_id,store_id,item_id,qty,order_date,fulfilled_date,status) VALUES($1,$2,$3,1,$4,$4,'fulfilled')",[base,stores[0],item,today]);
    const legacy=(await get(1,`?from=${today}&to=${today}`)).body.data;
    assert.equal(legacy.summary.knownGrossCents,2470);assert.equal(legacy.summary.grossCents,null,"legacy prices are unknown, not current catalog values");
    assert.equal(legacy.summary.unknownRevenueLines,1);assert.equal(legacy.summary.units,3);
    assert.ok((await detail(loan)).events.length>=8);assert.equal((await get(3)).body.data.transfers.length,0);
  }finally{
    const db=await pool.connect();
    try{
      await db.query("BEGIN");
      const {rows:[locked]}=await db.query("SELECT metadata FROM sundus_live_state WHERE id=1 FOR UPDATE");
      const meta=locked.metadata,s=meta.state;
      if(s){
        s.records=s.records.filter((r:any)=>!authIds.includes(r.actorId)&&!domainStores.includes(r.draft.store));
        s.members=(s.members??[]).filter((m:any)=>!authIds.includes(m.id));
        s.baseline=s.baseline.filter((i:any)=>!domainStores.includes(i.store)&&!domainProducts.includes(i.product));
        s.groups=(s.groups??[]).filter((g:any)=>!authIds.includes(g.actor));
        s.activities=s.activities.filter((a:any)=>!authIds.includes(a.user)&&!domainProducts.includes(a.product));
        s.owner.products=s.owner.products.filter((p:any)=>!domainProducts.includes(p.id));
        s.owner.stores=s.owner.stores.filter((p:any)=>!domainStores.includes(p.id));
        s.owner.categories=s.owner.categories.filter((c:any)=>c.name[0]!==prefix);
        s.owner.movements=s.owner.movements.filter((m:any)=>!authIds.includes(m.actor));
        await db.query("UPDATE sundus_live_state SET metadata=$1 WHERE id=1",[JSON.stringify(meta)]);
      }
      await db.query("DELETE FROM sundus_transfer_events WHERE transfer_id IN(SELECT id FROM sundus_transfers WHERE source_store_id=ANY($1::int[]))",[stores]);
      await db.query("DELETE FROM sundus_transfer_lines WHERE transfer_id IN(SELECT id FROM sundus_transfers WHERE source_store_id=ANY($1::int[]))",[stores]);
      await db.query("DELETE FROM sundus_transfers WHERE source_store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM sundus_live_requests WHERE actor=ANY($1::uuid[])",[authIds]);
      await db.query("DELETE FROM sundus_walkin_lines WHERE receipt_id IN(SELECT id FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[]))",[stores]);
      await db.query("DELETE FROM sundus_walkin_receipts WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM stock_updates WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM reservations WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM sales_orders WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM store_inventory WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("DELETE FROM sundus_auth_sessions WHERE user_id=ANY($1::uuid[])",[authIds]);
      await db.query("DELETE FROM sundus_auth_accounts WHERE id=ANY($1::uuid[])",[authIds]);
      await db.query("DELETE FROM app_users WHERE user_id=ANY($1::int[])",[users]);
      await db.query("DELETE FROM items WHERE item_id=$1",[item]);
      await db.query("DELETE FROM stores WHERE store_id=ANY($1::int[])",[stores]);
      await db.query("COMMIT");
    }catch(error){await db.query("ROLLBACK");throw error;}finally{db.release();await pool.end();}
  }
});

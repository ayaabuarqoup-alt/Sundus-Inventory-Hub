import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, transition, inventoryFor, reconcile, HOUR, type State } from "./workflow";
import { ownerData, csvText, csvCell, filterReportRows, type OwnerCommand } from "./ownerLogic";
import { membersFor } from "./members";
const now=1750000000000,actor="owner-salma";
let counter=0;
const run=(s:State,c:Omit<OwnerCommand,"kind"|"actor"|"token"|"reason">|Record<string,unknown>)=>transition(s,{kind:"owner",actor,token:`t-${counter++}`,reason:"Test reason",...c} as OwnerCommand,now);
const correction=(s:State,quantity:number,token=`move-${counter++}`)=>transition(s,{kind:"owner",actor,token,reason:"Physical count",action:"movement",product:0,store:0,movement:"correction",quantity,expected:inventoryFor(s)[0].available+inventoryFor(s)[0].reserved},now);
test("owner guard blocks every owner command for all other roles",()=>{
 for(const id of ["agent-lina","lead-dalia","store-hala","store-sami","unknown"]){
  const s=seed(now);
  assert.equal(transition(s,{kind:"owner",actor:id,token:"x",reason:"x",action:"settings",duration:8,notifications:false},now).error,"permission");
 }
});
test("current owner cannot demote/deactivate self, while another owner is manageable",()=>{
 const s=seed(now),self=membersFor(s).find(m=>m.id===actor)!,other=membersFor(s).find(m=>m.id==="owner-karim")!;
 assert.equal(run(s,{action:"user",member:{...self,status:"inactive"}}).error,"self");
 assert.equal(run(s,{action:"user",member:{...self,role:"online_agent"}}).error,"self");
 const result=run(s,{action:"user",member:{...other,status:"inactive",role:"online_agent"}});
 assert.equal(result.error,undefined);assert.equal(membersFor(result.state).find(m=>m.id===other.id)?.status,"inactive");
 assert.deepEqual(result.state.records,s.records);
});
test("settings affect only future creates; extensions remain +6h and confirmed does not expire",()=>{
 const s=seed(now),expires=s.records.map(r=>r.expires);
 const updated=run(s,{action:"settings",duration:9,notifications:false}).state;
 assert.deepEqual(updated.records.map(r=>r.expires),expires);
 const created=transition(updated,{kind:"create",actor:"agent-lina",token:"new-after-settings",draft:{...s.records[0].draft,qty:"1"}},now);
 assert.equal(created.record!.expires,now+9*HOUR);
 const extended=transition(created.state,{kind:"act",actor,id:created.record!.id,action:"extended",reason:"Customer request"},now);
 assert.equal(extended.record!.expires,now+15*HOUR);
 const confirmed=transition(extended.state,{kind:"act",actor,id:created.record!.id,action:"confirmed"},now).state;
 assert.equal(reconcile(confirmed,now+48*HOUR).records.find(r=>r.id===created.record!.id)?.status,"Confirmed");
 for(const duration of [0,-1,1.5,73,NaN])assert.equal(run(s,{action:"settings",duration,notifications:true}).error,"duration");
});
test("movement increase/decrease/correction updates physical counts with immutable history and duplicate-token protection",()=>{
 let s=seed(now),before=inventoryFor(s)[0].available+inventoryFor(s)[0].reserved;
 const c:OwnerCommand={kind:"owner",actor,token:"stock-add",reason:"Delivery",action:"movement",product:0,store:0,movement:"increase",quantity:3,expected:before};
 s=transition(s,c,now).state;
 assert.equal(inventoryFor(s)[0].available+inventoryFor(s)[0].reserved,before+3);
 assert.deepEqual(transition(s,c,now).state,s);
 s=run(s,{action:"movement",product:0,store:0,movement:"decrease",quantity:2,expected:before+3}).state;
 assert.equal(inventoryFor(s)[0].available+inventoryFor(s)[0].reserved,before+1);
 s=correction(s,4).state;
 assert.equal(inventoryFor(s)[0].available+inventoryFor(s)[0].reserved,4);
 assert.equal(ownerData(s).movements.length,3);
 assert.equal(ownerData(s).movements[2].after,4);
 assert.equal(s.baseline[0].updated,now);
 assert.equal(run(s,{action:"movement",product:0,store:0,movement:"increase",quantity:1,expected:999}).error,"stale");
 for(const quantity of [-1,0.2,NaN])assert.equal(correction(s,quantity).error,"quantity");
});
test("physical correction below reserved is allowed, keep preserves shortage, cancel releases exactly once",()=>{
 const original=seed(now),r=original.records.find(r=>r.draft.product===0)!;
 let s=correction(original,0,"shortage-count").state;
 assert.equal(inventoryFor(s)[0].available,-1);assert.equal(inventoryFor(s)[0].reserved,1);
 assert.equal(s.records.find(x=>x.id===r.id)?.status,"Reserved");
 const kept=run(s,{action:"keep",id:r.id});assert.equal(kept.error,undefined);s=kept.state;
 assert.equal(inventoryFor(s)[0].available,-1);
 assert.ok(s.activities.some(e=>e.description?.[0]==="Stock shortage"));
 assert.ok(s.activities.some(e=>e.description?.[0]==="Reservation kept with shortage"));
 const cancelled=transition(s,{kind:"act",actor,id:r.id,action:"cancelled",reason:"No stock"},now);
 assert.equal(inventoryFor(cancelled.state)[0].available,0);
 assert.equal(inventoryFor(cancelled.state)[0].reserved,0);
 const again=transition(cancelled.state,{kind:"act",actor,id:r.id,action:"cancelled",reason:"Again"},now);
 assert.equal(again.error,"transition");assert.deepEqual(inventoryFor(again.state),inventoryFor(cancelled.state));
 assert.equal(ownerData(again.state).movements.length,1);
 assert.equal(again.state.activities.filter(e=>e.ref===r.id&&e.action==="cancelled").length,1);
});
test("correction accounts for consumed sent stock, not double subtracting it",()=>{
 let s=seed(now);const sent=s.records.find(r=>r.status==="Sent")!;const item=inventoryFor(s).find(i=>i.product===sent.draft.product&&i.store===sent.draft.store)!;
 s=run(s,{action:"movement",product:item.product,store:item.store,movement:"correction",quantity:3,expected:item.available+item.reserved}).state;
 const next=inventoryFor(s).find(i=>i.product===item.product&&i.store===item.store)!;assert.equal(next.available+next.reserved,3);
 assert.equal(reconcile(s,now+20*HOUR).records.find(r=>r.id===sent.id)?.status,"Sent");
});
test("owner uses valid workflow; shortages cannot be sent as negative physical stock",()=>{
 const s=seed(now),r=s.records[0];
 assert.equal(transition(s,{kind:"act",actor,id:r.id,action:"sent"},now).error,"transition");
 assert.equal(transition(s,{kind:"act",actor,id:r.id,action:"cancelled",reason:"  "},now).error,"reason");
 let next=correction(s,0).state;
 next=transition(next,{kind:"act",actor,id:r.id,action:"confirmed"},now).state;
 next=transition(next,{kind:"act",actor,id:r.id,action:"preparing"},now).state;
 assert.equal(transition(next,{kind:"act",actor,id:r.id,action:"sent"},now).error,"shortage");
});
test("catalog/stores/categories share state, deactivate without losing history, disable future reservations",()=>{
 for(const kind of ["product","category","store"] as const){
  const s=seed(now),d=ownerData(s);const value=kind==="product"?d.products[0]:kind==="category"?d.categories[0]:d.stores[0];
  const next=run(s,{action:kind,[kind]:{...value,active:false}}).state;
  assert.deepEqual(next.records,s.records);
  assert.equal(transition(next,{kind:"create",actor:"agent-lina",token:"disabled",draft:s.records[0].draft},now).error,"inactive");
 }
 let s=seed(now),d=ownerData(s);
 s=run(s,{action:"product",product:{...d.products[0],id:d.products.length,name:["New rug","سجادة جديدة"],sku:"UNIQUE-1"}}).state;
 assert.equal(s.baseline.filter(i=>i.product===15).length,4);
 s=run(s,{action:"store",store:{id:4,name:["New store","فرع جديد"],active:true,address:"Demo"}}).state;
 assert.equal(s.baseline.filter(i=>i.store===4).length,16);
 assert.equal(run(s,{action:"product",product:{...ownerData(s).products[15],sku:d.products[0].sku}}).error,"duplicate");
 const renamed=run(s,{action:"category",category:{...d.categories[0],name:["Fabric","أقمشة"]}}).state;
 assert.equal(ownerData(renamed).products[0].category[0],"Fabric");
});
test("user creation validates contacts and associations, preserves actor snapshots after deactivation",()=>{
 const s=seed(now),m=membersFor(s)[0];
 assert.equal(run(s,{action:"user",member:{...m,id:"new",email:"bad"}}).error,"email");
 assert.equal(run(s,{action:"user",member:{...m,id:"new"}}).error,"duplicate");
 assert.equal(run(s,{action:"user",member:{...m,id:"new",email:"new@example.invalid",role:"store_staff",store:999}}).error,"association");
 const result=run(s,{action:"user",member:{...m,status:"inactive"}});
 assert.equal(result.error,undefined);assert.deepEqual(result.state.records,s.records);
 assert.equal(transition(result.state,{kind:"create",actor:m.id,token:"inactive",draft:s.records[0].draft},now).error,"permission");
 assert.deepEqual(result.state.activities[0].actorName,s.activities[0].actorName);
});
test("financial stored order values survive price edits and CSV is escaped, complete and formula safe",()=>{
 const s=seed(now),d=ownerData(s),sent=s.records.find(r=>r.status==="Sent")!;
 const next=run(s,{action:"product",product:{...d.products[sent.draft.product],price:9999}}).state;
 assert.equal(next.records.find(r=>r.id===sent.id)?.total,sent.total);
 assert.equal(csvCell('a,"b"\nline'),'"a,""b""\nline"');
 for(const s of ["=SUM(A1)","+cmd","-2+3","@SUM(A1)"," \t=cmd"])assert.ok(csvCell(s).startsWith('"\''));
 const rows=Array.from({length:123},(_,i)=>[i,`Row ${i}`]);
 const csv=csvText(["ID","Name"],rows);assert.equal(csv.split("\r\n").length,124);assert.ok(csv.includes("Row 122"));assert.ok(csv.startsWith("\uFEFF"));
});
test("report filters compose across store, product/category, employee/role/status/date and export all matches",()=>{
 const s=seed(now),d=ownerData(s),blank={store:"",product:"",category:"",user:"",role:"",status:"",from:"",to:""};
 const rows=Array.from({length:145},(_,i)=>({time:now,store:i%2,product:i%2,user:i%2?"lead-dalia":"agent-lina",status:i%2?"Sent":"Reserved",id:i}));
 const filtered=filterReportRows(rows,{...blank,store:"1",product:"1",category:d.products[0].category[0],user:"agent-lina",role:"online_agent",status:"Reserved",from:"2025-06-15",to:"2025-06-15"},s);
 assert.equal(filtered.length,73);assert.equal(filtered.at(-1)?.id,144);
 assert.equal(csvText(["ID"],filtered.map(r=>[r.id])).split("\r\n").length,74);
 assert.equal(filterReportRows(rows,{...blank,store:"1",role:"online_lead"},s).length,0);
 assert.equal(filterReportRows(rows,{...blank,from:"2026-01-01"},s).length,0);
 assert.equal(filterReportRows(rows,{...blank,from:"2026-01-01",to:"2025-01-01"},s).length,0);
});
test("new Owner is available in shared members and business changes preserve structured audit fields",()=>{
 const s=seed(now),m=membersFor(s)[0];
 const created=run(s,{action:"user",member:{...m,id:"new-owner",name:["Maya Demo","مايا تجريبية"],role:"owner",email:"maya@example.invalid"}});
 assert.equal(created.error,undefined);
 const event=created.state.activities.at(-1)!;
 assert.equal(event.description?.[0],"User created · simulated");
 assert.equal(event.user,actor);assert.equal(event.actorRole,"owner");assert.equal(event.ref,"new-owner");
 assert.equal(event.before,null);assert.equal((event.after as typeof m).role,"owner");assert.equal(event.reason,"Test reason");
 const newOwnerAction=transition(created.state,{kind:"owner",actor:"new-owner",token:"new-owner-setting",action:"settings",duration:7,notifications:true,reason:"Policy"},now);
 assert.equal(newOwnerAction.error,undefined);assert.equal(ownerData(newOwnerAction.state).duration,7);
});
test("new catalog and store inventory can be stocked then reserved by the existing Agent workflow",()=>{
 let s=seed(now),d=ownerData(s);
 s=run(s,{action:"product",product:{...d.products[0],id:15,name:["New item","صنف جديد"],sku:"NEW-15"}}).state;
 s=run(s,{action:"store",store:{id:4,name:["New branch","فرع جديد"],active:true,address:""}}).state;
 s=run(s,{action:"movement",product:15,store:4,movement:"increase",quantity:5,expected:0}).state;
 const result=transition(s,{kind:"create",actor:"agent-lina",token:"new-product-reservation",draft:{...s.records[0].draft,product:15,store:4,qty:"2"}},now);
 assert.equal(result.error,undefined);assert.equal(result.record?.total,d.products[0].price*2);
 const item=inventoryFor(result.state).find(i=>i.product===15&&i.store===4)!;
 assert.equal(item.available,3);assert.equal(item.reserved,2);
});

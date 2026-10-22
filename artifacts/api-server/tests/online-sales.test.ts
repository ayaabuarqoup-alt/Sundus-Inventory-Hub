import test from "node:test";
import assert from "node:assert/strict";
import { onlineSalesReport } from "../src/lib/online-sales";
import type { Loaded } from "../src/lib/live-workspace";
import type { Account } from "../src/lib/sundus-auth";

const now=Date.parse("2026-10-22T12:00:00Z");
const actor={id:"lead",role:"online_lead",team:"central"} as Account;
function fixture(){
  const row=(id:string,extra:object={})=>({id,actorId:"agent",status:"Sent",changed:now,total:20,
    draft:{qty:"2",product:0,store:0,conversation:""},...extra});
  const first=row("first",{groupId:"cart"});
  return {state:{
    members:[{id:"agent",name:["Agent",""],role:"online_agent",team:"central",status:"active"},
      {id:"inactive",name:["Inactive colleague",""],role:"online_agent",team:"central",status:"inactive"},
      {id:"foreign",name:["Foreign",""],role:"online_agent",team:"other",status:"active"}],
    owner:{products:[{name:["Lamp",""]}],stores:[{name:["Branch A",""]},{name:["Branch B",""]}]},
    records:[first,first,row("second",{groupId:"cart",total:5,draft:{qty:"1",product:0,store:1,conversation:""}}),
      row("cancel",{status:"Cancelled",groupId:"mixed"}),row("pending",{status:"Reserved",groupId:"mixed"}),
      row("legacy",{historical:true,actorId:"legacy-history",total:999,draft:{qty:"3",product:0,store:0,conversation:"44"}}),
      row("walkin",{historical:true,total:999}),row("other-team",{actorId:"foreign",total:999}),
      row("inactive-sale",{actorId:"inactive",total:8,draft:{qty:"1",product:0,store:0,conversation:""}}),
      row("outside-period",{changed:now-86400000,total:999})],
  }} as unknown as Loaded;
}
test("online statistics deduplicate split carts and exclude walk-in/foreign/cancelled sales",()=>{
  const report=onlineSalesReport(fixture(),actor,"2026-10-22","2026-10-22",now);
  assert.equal(report.summary.knownRevenueCents,3300);
  assert.equal(report.summary.units,7);
  assert.equal(report.summary.orders,4);
  assert.equal(report.summary.salesOrders,3);
  assert.equal(report.summary.unpricedLines,1);
  assert.equal(report.summary.revenueCents,null,"never invent historical revenue from catalog estimates");
  assert.equal(report.statuses.find(s=>s.status==="Mixed")?.orders,1);
  assert.equal(report.daily.length,1);assert.equal(report.daily[0].knownRevenueCents,3300);
  assert.equal(report.employees.find(e=>e.id==="inactive")?.knownRevenueCents,800,"deactivation preserves sale history");
  assert.ok(!report.employees.some(e=>e.id==="foreign"));
  assert.equal(report.sales.filter(s=>s.orderId==="cart").length,2);
});
test("employee/date scoping cannot include other teams or invalid periods",()=>{
  const other=onlineSalesReport(fixture(),{...actor,team:"other"},"2026-10-22","2026-10-22",now);
  assert.equal(other.sales.length,1);assert.equal(other.summary.knownRevenueCents,99900);
  assert.throws(()=>onlineSalesReport(fixture(),actor,"2026-02-30","2026-03-01",now));
  assert.throws(()=>onlineSalesReport(fixture(),{...actor,role:"online_agent"},"2026-10-22","2026-10-22",now));
});

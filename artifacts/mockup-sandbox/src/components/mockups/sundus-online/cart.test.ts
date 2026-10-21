import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, transition, inventoryFor, reconcile, HOUR } from "./workflow";
import { validateAllocation, type AllocationCommand } from "./allocations";
import { membersFor } from "./members";
import { orderTotals } from "./branches";

const now=1750000000000;
let serial=0;
function cart(mode: "Reserved"|"Confirmed"): AllocationCommand {
  return {kind:"allocate", mode, actor:"agent-lina", token:`cart-${serial++}`,city:"Ramallah",
    customer:{name:"Mira",contact:"mira@example.invalid",customerId:"",conversation:""},
    requested:[{product:0,requested:3},{product:1,requested:2}],
    allocations:[{product:0,store:0,quantity:1},{product:0,store:1,quantity:2},{product:1,store:1,quantity:2}],
    agreement:false};
}
for(const mode of ["Reserved","Confirmed"] as const){
  test(`${mode}: reviewed multi-product/branch cart commits once with existing audit and one company order`,()=>{
    const state=seed(now), c=cart(mode), before=structuredClone(state);
    assert.equal(validateAllocation(state,c),undefined);
    assert.deepEqual(state,before,"draft validation cannot hold stock");
    const result=transition(state,c,now);
    assert.equal(result.error,undefined);
    const group=result.state.groups!.at(-1)!;
    const records=result.state.records.filter(r=>r.groupId===group.id);
    assert.equal(records.length,3);
    assert.equal(new Set(records.map(r=>r.portionId)).size,2);
    assert.ok(records.every(r=>r.status===mode));
    assert.equal(orderTotals(records).orders,1);
    assert.equal(orderTotals(records).revenue,0);
    assert.equal(result.state.activities.filter(e=>e.groupId===group.id&&e.action==="created").length,3);
    assert.equal(result.state.activities.filter(e=>e.groupId===group.id&&e.action==="confirmed").length,mode==="Confirmed"?3:0);
    for(const a of c.allocations){
      const old=inventoryFor(state).find(i=>i.product===a.product&&i.store===a.store)!;
      const updated=inventoryFor(result.state).find(i=>i.product===a.product&&i.store===a.store)!;
      assert.equal(updated.available,old.available-a.quantity);
      assert.equal(updated.reserved,old.reserved+a.quantity);
    }
    assert.deepEqual(transition(result.state,c,now).state,result.state);
    assert.deepEqual(transition(result.state,{...c,mode:mode==="Reserved"?"Confirmed":"Reserved"},now).state,result.state,"replay never changes original intent");
  });
  test(`${mode}: duplicate allocations and conflicting final branch roll back entire cart`,()=>{
    const state=seed(now),c=cart(mode);
    c.allocations.push({product:1,store:1,quantity:999});
    const result=transition(state,c,now);
    assert.equal(result.error,"stock");
    assert.deepEqual(result.state,state);
    const duplicate=cart(mode);
    duplicate.requested[0].requested=999;
    duplicate.allocations.push({product:0,store:0,quantity:999});
    assert.equal(transition(state,duplicate,now).error,"stock");
    assert.deepEqual(transition(state,duplicate,now).state,state);
  });
  test(`${mode}: partial consent is required and original quantities remain immutable`,()=>{
    const state=seed(now),c=cart(mode);
    c.requested[0].requested=4;
    assert.equal(transition(state,c,now).error,"agreement");
    assert.deepEqual(transition(state,c,now).state,state);
    c.agreement=true;
    assert.equal(validateAllocation(state,c),undefined);
    const result=transition(state,c,now);
    assert.equal(result.error,undefined);
    assert.equal(result.state.groups![0].requested[0].requested,4);
    assert.equal(result.state.groups![0].approved[0].requested,3);
    assert.ok(result.state.records.filter(r=>r.groupId).every(r=>r.status===mode));
  });
  test(`${mode}: manager/staff/inactive actors denied; central Agent/Lead and Owner preserved`,()=>{
    const state=seed(now);
    for(const m of membersFor(state).filter(m=>m.role.startsWith("store_"))){
      const result=transition(state,{...cart(mode),actor:m.id},now);
      assert.equal(result.error,"permission");
      assert.deepEqual(result.state,state);
    }
    for(const role of ["owner","online_lead","online_agent"]){
      const m=membersFor(state).find(m=>m.role===role&&m.status==="active")!;
      assert.equal(transition(state,{...cart(mode),actor:m.id},now).error,undefined);
      const inactive={...state,members:membersFor(state).map(x=>x.id===m.id?{...x,status:"inactive" as const}:x)};
      assert.equal(transition(inactive,{...cart(mode),actor:m.id},now).error,"permission");
    }
  });
  test(`${mode}: expiry and cancellation release once; confirmed stock survives clock and enters preparation`,()=>{
    const c=cart(mode),result=transition(seed(now),c,now);
    const records=result.state.records.filter(r=>r.groupId);
    assert.ok(records.every(r=>r.expires===now+6*HOUR));
    const later=reconcile(result.state,now+7*HOUR);
    assert.ok(later.records.filter(r=>r.groupId).every(r=>r.status===(mode==="Reserved"?"Expired":"Confirmed")));
    const balance=(s:typeof later)=>inventoryFor(s).find(i=>i.product===1&&i.store===1)!;
    assert.equal(balance(later).available,balance(result.state).available+(mode==="Reserved"?2:0));
    assert.equal(balance(later).reserved,balance(result.state).reserved-(mode==="Reserved"?2:0));
    assert.deepEqual(reconcile(later,now+8*HOUR),later);
    assert.deepEqual(transition(later,c,now+7*HOUR).state,later);
    const id=records[0].id;
    const act={kind:"act" as const,actor:c.actor,id,action:"cancelled" as const,reason:"Customer changed plans"};
    const cancelled=transition(result.state,act,now);
    assert.equal(cancelled.error,undefined);
    const old=inventoryFor(result.state).find(i=>i.product===0&&i.store===0)!;
    const released=inventoryFor(cancelled.state).find(i=>i.product===0&&i.store===0)!;
    assert.equal(released.available,old.available+1);
    assert.equal(released.reserved,old.reserved-1);
    assert.deepEqual(transition(cancelled.state,act,now).state,cancelled.state);
    if(mode==="Confirmed"){
      const preparing=transition(later,{kind:"act",actor:"store-hala",id,action:"preparing"},now+7*HOUR);
      assert.equal(preparing.error,undefined);
      const sent=transition(preparing.state,{kind:"act",actor:"store-sami",id,action:"sent"},now+7*HOUR);
      assert.equal(sent.error,undefined);
      assert.equal(orderTotals(sent.state.records.filter(r=>r.groupId)).revenue,records[0].total);
      assert.deepEqual(transition(sent.state,{kind:"act",actor:"store-sami",id,action:"sent"},now+7*HOUR).state,sent.state);
    }
  });
}
test("Cart modes preserve future-only duration settings and exactly +6h reservation extensions",()=>{
  const initial=transition(seed(now),cart("Reserved"),now);
  const old=initial.record!;
  const updated=transition(initial.state,{kind:"owner",actor:"owner-salma",token:"cart-duration",action:"settings",duration:9,notifications:false,reason:"Updated demo policy"},now);
  assert.equal(updated.error,undefined);
  assert.equal(updated.state.records.find(r=>r.id===old.id)!.expires,now+6*HOUR);
  const fresh=transition(updated.state,cart("Reserved"),now);
  assert.equal(fresh.record!.expires,now+9*HOUR);
  const extension=transition(fresh.state,{kind:"act",actor:"agent-lina",id:fresh.record!.id,action:"extended",reason:"Customer requested more time"},now);
  assert.equal(extension.record!.expires,now+15*HOUR);
  const confirmed=transition(updated.state,cart("Confirmed"),now);
  assert.equal(confirmed.error,undefined);
  assert.equal(reconcile(confirmed.state,now+24*HOUR).records.find(r=>r.id===confirmed.record!.id)!.status,"Confirmed");
  assert.equal(transition(confirmed.state,{kind:"act",actor:"agent-lina",id:confirmed.record!.id,action:"extended",reason:"Not allowed"},now).error,"transition");
});

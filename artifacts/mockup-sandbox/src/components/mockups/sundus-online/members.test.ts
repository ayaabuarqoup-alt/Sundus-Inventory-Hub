import { test } from "node:test";
import assert from "node:assert/strict";
import { seed, transition, type State } from "./workflow";
import { activeActors, manageMember, membersFor, safeScreen, validateMember, type MemberCommand, type MemberFields } from "./members";

const now=1750000000000;
const lead="lead-dalia";
const fields:MemberFields={name:"Fictional new agent",method:"email",email:"new@example.invalid",phone:"",notes:"Demo"};
const create:MemberCommand={kind:"member",action:"agent_added",actor:lead,token:"unique",fields};
const run=(s:State,c:MemberCommand)=>transition(s,c,now);
test("lead creates pending member with fixed role and duplicate token is idempotent",()=>{
  const initial=seed(now);
  const result=run(initial,create);
  assert.equal(result.error,undefined);
  const m=membersFor(result.state).at(-1)!;
  assert.equal(m.status,"pending");assert.equal(m.role,"online_agent");assert.equal(m.team,"online-a");
  const twice=run(result.state,create);
  assert.equal(twice.state.activities.length,result.state.activities.length);
  assert.equal(membersFor(twice.state).length,membersFor(initial).length+1);
  assert.equal(run(result.state,{...create,token:"another"}).error,"duplicate");
});
test("agent, owner, outsider lead, inactive lead denied; protected targets never editable",()=>{
  const s=seed(now);
  s.members=[...membersFor(s),
    {...membersFor(s)[0],id:"outside",team:"other"},
    {...membersFor(s)[2],id:"other-lead",team:"other"},
    {...membersFor(s)[2],id:"owner",role:"owner"},
    {...membersFor(s)[2],id:"inactive-lead",status:"inactive"}];
  for(const actor of ["agent-lina","agent-nour","agent-rami","owner","inactive-lead","unknown"])
    assert.equal(run(s,{...create,actor}).error,"permission");
  for(const id of ["outside","other-lead","owner",lead,"missing"]) {
    for(const action of ["agent_deactivated","agent_reactivated"] as const)
      assert.equal(run(s,{kind:"member",actor:lead,id,action}).error,"permission");
    assert.equal(run(s,{kind:"member",actor:lead,id,action:"agent_updated",fields}).error,"permission");
  }
  assert.equal(run(s,{kind:"member",actor:"other-lead",id:"agent-lina",action:"agent_updated",fields}).error,"permission");
});
test("required and optional contact validation, phone and email syntax",()=>{
  assert.equal(validateMember({...fields,name:" "}),"name");
  assert.equal(validateMember({...fields,email:"bad@"}),"email");
  assert.equal(validateMember({...fields,phone:"abc"}),"phone");
  assert.equal(validateMember({...fields,method:"phone",email:"",phone:"123"}),"phone");
  assert.equal(validateMember({...fields,method:"phone",email:"",phone:"+1 (202) 555-0104"}),undefined);
  for(const invalid of [{...fields,name:""},{...fields,email:"bad"},{...fields,phone:"no"}])
    assert.ok(run(seed(now),{...create,fields:invalid}).error);
});
test("pending deactivate/reactivate restores pending and active list excludes both statuses",()=>{
  let s=run(seed(now),create).state;
  const id=membersFor(s).at(-1)!.id;
  s=run(s,{kind:"member",actor:lead,id,action:"agent_deactivated"}).state;
  s=run(s,{kind:"member",actor:lead,id,action:"agent_reactivated"}).state;
  assert.equal(membersFor(s).find(m=>m.id===id)?.status,"pending");
  assert.ok(activeActors(membersFor(s)).every(m=>m.status==="active"));
  assert.ok(!activeActors(membersFor(s)).some(m=>["agent-nour","agent-rami",id].includes(m.id)));
});
test("deactivation preserves reservations and history; inactive and pending reservation commands denied",()=>{
  const original=seed(now);
  let s=run(original,{kind:"member",actor:lead,id:"agent-lina",action:"agent_deactivated",reason:"Mock pause"}).state;
  assert.deepEqual(s.records,original.records);
  assert.deepEqual(s.activities.slice(0,-1),original.activities);
  for(const actor of ["agent-lina","agent-nour","agent-rami"]) {
    assert.equal(transition(s,{kind:"create",actor,token:"blocked",draft:s.records[0].draft},now).error,"permission");
    assert.equal(transition(s,{kind:"act",actor,id:s.records[0].id,action:"confirmed"},now).error,"permission");
  }
  s=run(s,{kind:"member",actor:lead,id:"agent-lina",action:"agent_reactivated"}).state;
  assert.equal(membersFor(s).find(m=>m.id==="agent-lina")?.status,"active");
  assert.equal(transition(s,{kind:"act",actor:"agent-lina",id:s.records[0].id,action:"confirmed"},now).error,undefined);
});
test("four events have acting user, affected stable ID, bilingual description and timestamp",()=>{
  let s=run(seed(now),create).state;
  const id=membersFor(s).at(-1)!.id;
  s=run(s,{kind:"member",action:"agent_updated",actor:lead,id,fields:{...fields,name:"Changed mock name"}}).state;
  s=run(s,{kind:"member",action:"agent_deactivated",actor:lead,id,reason:"Local review"}).state;
  s=run(s,{kind:"member",action:"agent_reactivated",actor:lead,id}).state;
  const events=s.activities.slice(-4);
  assert.deepEqual(events.map(e=>e.action),["agent_added","agent_updated","agent_deactivated","agent_reactivated"]);
  for(const e of events) {assert.equal(e.user,lead);assert.equal(e.ref,id);assert.equal(e.time,now);assert.equal(e.description?.length,2);assert.ok(e.actorName);assert.ok(e.affectedName);}
  assert.equal(events[2].reason,"Local review");
  assert.equal(events[0].affectedName?.[0],fields.name);
});
test("editing display name never alters role, stable ID, reservation actor or historical label",()=>{
  const s=seed(now), before=s.activities.find(e=>e.user==="agent-lina")!;
  const updated=manageMember(s,{kind:"member",action:"agent_updated",actor:lead,id:"agent-lina",fields:{...fields,name:"New fictional name"}},now).state;
  assert.deepEqual(updated.records,s.records);
  assert.deepEqual(updated.activities[0],s.activities[0]);
  assert.equal(updated.activities.find(e=>e.id===before.id)?.actorName?.[0],before.actorName?.[0]);
  assert.equal(membersFor(updated).find(m=>m.id==="agent-lina")?.role,"online_agent");
  assert.equal(membersFor(updated).find(m=>m.id==="agent-lina")?.name[0],"New fictional name");
});
test("role switch resolves privileged screens back to stock",()=>{
  const members=membersFor(seed(now));
  for(const screen of ["management","activity"]) {
    assert.equal(safeScreen(screen,members,"agent-lina"),"stock");
    assert.equal(safeScreen(screen,members,"agent-nour"),"stock");
    assert.equal(safeScreen(screen,members,lead),screen);
  }
  assert.equal(safeScreen("team",members,"agent-lina"),"team");
});

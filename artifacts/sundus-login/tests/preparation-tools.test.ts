import test from "node:test";
import assert from "node:assert/strict";
import { preparationFixture } from "./preparation-fixture";
import { draftFromOrder,draftChanged,issueNoteMissing,phoneHref,canFinalize,preparationDay } from "../src/workspace/preparationTools";
test("preparation draft distinguishes three lines/products from seven units and never changes ordered quantities",()=>{
  const order=preparationFixture(),draft=draftFromOrder(order);
  assert.equal(draft.length,3);assert.equal(order.units,7);assert.equal(order.productCount,3);
  assert.ok(draft.every(l=>!("quantity"in l)));assert.equal(draftChanged(order,draft),false);
  draft[0].note="Checked";assert.equal(draftChanged(order,draft),true);assert.equal(order.lines[0].note,"");
  draft[0].status="Needs attention";draft[0].note=" ";
  assert.equal(issueNoteMissing(draft),true);draft[0].note="Missing packaging";assert.equal(issueNoteMissing(draft),false);
});
test("ready requires saved prepared lines, valid approval/stock, nonterminal and noninvalidated state",()=>{
  const order=preparationFixture();
  assert.equal(canFinalize(order),false);order.lines.forEach(l=>l.status="Prepared");assert.equal(canFinalize(order),true);
  for(const flag of ["shortage","terminal","invalidated","approvalMissing"] as const)assert.equal(canFinalize({...order,[flag]:true}),false);
  order.lines[0].orderStatus="Confirmed";assert.equal(canFinalize(order),false);
});
test("phone action only uses valid numeric contacts; missing customer fields stay missing; date is branch timezone",()=>{
  assert.equal(phoneHref("+970 (599) 000-111"),"tel:+970599000111");
  for(const value of [null,"","person@example.invalid","@customer","javascript:alert(1)","123"])assert.equal(phoneHref(value),null);
  assert.equal(preparationFixture().customer.address,null);
  assert.equal(preparationDay("2026-03-28T23:59:59Z"),"2026-03-29");
});

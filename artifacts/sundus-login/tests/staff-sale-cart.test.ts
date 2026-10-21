import test from "node:test";
import assert from "node:assert/strict";
import { reviewSale,saleTotal,definitiveSaleFailure } from "../src/workspace/staffSaleCart";
const catalog=[{productId:14,name:["Item","صنف"],code:"ITEM-14",category:["Decor","ديكور"],unitCents:1235,available:3,active:true}];
test("staff basket validates integers, availability and active products using cents",()=>{
  const draft=reviewSale(catalog,{14:3},"fixture-key");
  assert.equal(saleTotal(draft),3705);
  assert.throws(()=>reviewSale(catalog,{14:4},"id"));
  assert.throws(()=>reviewSale(catalog,{14:1.5},"id"));
  assert.throws(()=>reviewSale(catalog,{15:1},"id"));
  assert.throws(()=>reviewSale([{...catalog[0],active:false}],{14:1},"id"));
  assert.throws(()=>reviewSale(catalog,{},"id"));
  assert.equal(draft.lines[0].expectedUnitCents,1235);
});
test("reviewed prices are immutable; uncertain errors retain original retry identity",()=>{
  const draft=reviewSale(catalog,{14:1},"retained-key");
  const changed=reviewSale([{...catalog[0],unitCents:1500}],{14:1},"new-reviewed-key");
  assert.equal(draft.lines[0].expectedUnitCents,1235);assert.equal(changed.lines[0].expectedUnitCents,1500);
  for(const status of [undefined,408,429,500,503])assert.equal(definitiveSaleFailure(status),false);
  for(const status of [400,401,403,409])assert.equal(definitiveSaleFailure(status),true);
});

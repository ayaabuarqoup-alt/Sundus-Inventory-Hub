import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { seed } from "./workflow";
import { calendarDay, validRange, salesSummary, emptyDailyDraft, updateDailyDraft, draftQuantityValid, csvCell } from "./managerInventoryTools";

test("calendar ranges reject reversed, impossible, empty and excessive ranges",()=>{
  assert.equal(validRange("2026-02-01","2026-02-28"),true);
  for(const pair of [["2026-02-30","2026-03-01"],["2026-03-01","2026-02-01"],["","2026-02-01"],["2024-01-01","2026-01-01"]])assert.equal(validRange(pair[0],pair[1]),false);
  assert.equal(calendarDay(Number.NaN),"");
});
test("daily and bestselling analytics use selected branch Sent transition dates and separate historical estimates",()=>{
  const initial=seed(1750000000000), date=new Date("2026-10-19T12:00:00").getTime();
  const template=initial.records[0];
  assert.ok(template);
  const state={...initial,records:[
    {...template,id:"op",changed:date,status:"Sent" as const,total:184.5,historical:false,draft:{...template.draft,store:0,product:1,qty:"3"}},
    {...template,id:"imported",changed:date,status:"Sent" as const,total:78,historical:true,draft:{...template.draft,store:0}},
    {...template,id:"other",changed:date,status:"Sent" as const,total:900,historical:false,draft:{...template.draft,store:1}},
    {...template,id:"held",changed:date,status:"Confirmed" as const,total:1200,historical:false,draft:{...template.draft,store:0}},
    {...template,id:"past",changed:date-10*86400000,status:"Sent" as const,total:1000,historical:false,draft:{...template.draft,store:0}},
  ]};
  const result=salesSummary(state,0,"2026-10-19","2026-10-19");
  assert.equal(result.value,184.5);assert.equal(result.historical,78);assert.equal(result.historicalLines,1);
  assert.deepEqual(result.ranking,[[1,3]]);
  assert.deepEqual(result.daily,[{day:"2026-10-19",units:3,value:184.5}]);
  assert.equal(salesSummary(state,0,"bad","bad").value,0);
});
test("morning evening and restock drafts are immutable independent and resettable",()=>{
  const initial=emptyDailyDraft();
  const morning=updateDailyDraft(initial,"morning",2,{quantity:"0",notes:"counted"});
  const evening=updateDailyDraft(morning,"evening",2,{quantity:"7",notes:"closing"});
  const restock=updateDailyDraft(evening,"restock",2,{quantity:"3",notes:"review"});
  assert.deepEqual(initial,emptyDailyDraft());
  assert.equal(restock.morning[2].quantity,"0");assert.equal(restock.evening[2].quantity,"7");assert.equal(restock.restock[2].quantity,"3");
  const reset={...restock,morning:{}};
  assert.deepEqual(reset.morning,{});assert.equal(reset.evening[2].quantity,"7");assert.equal(reset.restock[2].quantity,"3");
  for(const value of ["","-1","1.4","Infinity","1e3","1000000"])assert.equal(draftQuantityValid(value),false);
  assert.equal(draftQuantityValid("0"),true);assert.equal(draftQuantityValid("0",true),false);assert.equal(draftQuantityValid("27",true),true);
  assert.equal(csvCell('=IMPORT("x")'),'"\'=IMPORT(""x"")"');
});
test("manager-only workspace isolates daily drafts and never submits them or duplicates stock movements",()=>{
  const branch=readFileSync(new URL("./BranchWorkspace.tsx",import.meta.url),"utf8");
  assert.ok(branch.includes('showManagerOverview(state, p.actor, section)'));
  assert.ok(branch.includes('${p.actor}-${scope}-${calendarDay(p.now)}'));
  const drafts=readFileSync(new URL("./ManagerDailyDrafts.tsx",import.meta.url),"utf8");
  assert.ok(!/localStorage|sessionStorage|p\.run|mutateAsync|fetch\(/.test(drafts));
  const insights=readFileSync(new URL("./ManagerInventoryInsights.tsx",import.meta.url),"utf8");
  assert.equal((insights.match(/<OwnerInventory /g)??[]).length,1);
});

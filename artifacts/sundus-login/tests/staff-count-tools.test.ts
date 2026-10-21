import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {countFixture} from "./staff-count-fixture";
import {seed} from "../src/workspace/workflow";
import {countProducts,countDay,countKey,validCount,counted,differences,reviewable,snapshot,readCount,reviewed,countCsv,countHash} from "../src/workspace/staffCountTools";
test("staff counts use active actual inventoried products and physical stock, never free stock or fallback samples",()=>{
 const {state}=countFixture(),held=seed(1750000000000).records[0];
 state.records=[{...held,draft:{...held.draft,product:0,store:0,qty:"3"},status:"Confirmed"}];
 const rows=countProducts(state,0);
 assert.equal(rows.length,2);assert.equal(rows[0].physical,7);assert.equal(rows[0].id,"REAL-A");
 assert.deepEqual(countProducts({...state,owner:undefined},0),[]);
 assert.deepEqual(countProducts(state,1),[]);
});
test("integer zero is counted; blanks are not; discrepancy reasons and every product are required",()=>{
 for(const v of ["0","1","999999"])assert.ok(validCount(v));
 for(const v of ["","-1","1.2","1e2","1000000"," NaN"])assert.equal(validCount(v),false);
 const s=snapshot(countProducts(countFixture().state,0),1);
 s.lines["REAL-A"]={quantity:"0",reason:""};assert.equal(counted(s).length,1);assert.equal(differences(s).length,1);assert.equal(reviewable(s),false);
 s.lines["REAL-B"]={quantity:"2",reason:""};assert.equal(reviewable(s),false);
 s.lines["REAL-A"].reason="Recount required";assert.equal(reviewable(s),true);
 s.lines["REAL-A"].quantity="";assert.equal(counted(s).length,1);assert.equal(reviewable(s),false);
});
test("snapshots freeze, reviewed history is a copy, revision does not mutate original state",()=>{
 const {state}=countFixture(),before=JSON.stringify(state),rows=countProducts(state,0),s=snapshot(rows,1);
 rows[0].physical=999;assert.equal(s.products[0].physical,7);
 s.lines={"REAL-A":{quantity:"7",reason:""},"REAL-B":{quantity:"2",reason:""}};
 const d=reviewed({current:s,history:[]},2);s.lines["REAL-A"].quantity="4";
 assert.equal(d.history[0].lines["REAL-A"].quantity,"7");assert.equal(d.current?.hash,countHash(d.current!));
 assert.throws(()=>reviewed(d,3));assert.equal(JSON.stringify(state),before);
});
test("storage is isolated by actor, branch, Hebron day and shift; malformed/blocked storage surfaces errors",()=>{
 const keys=[countKey("a",0,"2026-01-01","open"),countKey("b",0,"2026-01-01","open"),countKey("a",1,"2026-01-01","open"),countKey("a",0,"2026-01-02","open"),countKey("a",0,"2026-01-01","close")];
 assert.equal(new Set(keys).size,5);assert.equal(countDay(Date.parse("2026-03-28T23:59:59Z")),"2026-03-29");
 assert.deepEqual(readCount({getItem:()=>null},keys[0]),{current:null,history:[]});
 assert.throws(()=>readCount({getItem:()=>"{invalid"},keys[0]));
 assert.throws(()=>readCount({getItem:()=>{throw new Error("blocked");}},keys[0]));
});
test("CSV quotes values and escapes formula injections without claiming server review",()=>{
 const s=snapshot([{id:"=CMD",name:['A, "table"'],category:["Furniture"],physical:3}],1);
 s.lines["=CMD"]={quantity:"0",reason:" \t@SUM(1)"};
 const csv=countCsv(s,"Actual branch","open");
 assert.ok(csv.includes("\"'=CMD\""));assert.ok(csv.includes('A, ""table""'));assert.ok(csv.includes("\"' \t@SUM(1)\""));
 assert.ok(csv.includes("Local only; not sent to manager"));assert.ok(csv.includes("Actual branch"));
});
test("graduation stays frontend-only and uses scoped styles/local decorative asset, not mock navigation or backend mutations",()=>{
 const source=readFileSync(new URL("../src/workspace/StaffCountWorkspace.tsx",import.meta.url),"utf8");
 assert.ok(source.includes("Count with confidence."));
 assert.equal(/fetch\(|mutateAsync|p\.run\(|__mockup|createCountDemo|RAMALLAH BRANCH/.test(source),false);
 assert.ok(source.includes("import.meta.env.BASE_URL"));
 const css=readFileSync(new URL("../src/workspace/StaffCountWorkspace.css",import.meta.url),"utf8");
 assert.match(css,/^\.sundus-demo \{\s+\.staff-count-workspace \{/);assert.equal(/__mockup|(^|\n)(body|html|:root)/.test(css),false);
});

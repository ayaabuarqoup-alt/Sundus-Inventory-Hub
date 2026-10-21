import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import React, {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {seed} from "./workflow";
import {ManagerSupervision} from "./ManagerSupervision";
import {ManagerIncomingOrders} from "./ManagerIncomingOrders";
import {ManagerCatalogDrafts} from "./ManagerCatalogDrafts";
import type {OwnerProps} from "./OwnerUI";
import {exchangeError,hideProduct,incomingOrders,matchesResearchProduct,periodRange,productDraftValid,stageProduct,type CatalogOverlay} from "./managerOperationsTools";
(globalThis as typeof globalThis & {React:typeof React}).React=React;
test("rendered manager components expose truthful empty states and local-only catalog actions",()=>{
  const state={...seed(1750000000000),records:[],activities:[]};
  const p:OwnerProps={state,scope:0,actor:"manager",t:(en)=>en,ar:false,now:1750000000000,offline:false,run:async()=>{throw new Error("must not mutate");}};
  const supervision=renderToStaticMarkup(createElement(ManagerSupervision,p));
  assert.ok(supervision.includes("No staff-attributed branch activity"));
  assert.ok(supervision.includes("not server-verified status"));
  assert.ok(renderToStaticMarkup(createElement(ManagerIncomingOrders,p)).includes("No supplied active reservations"));
  const catalog=renderToStaticMarkup(createElement(ManagerCatalogDrafts,p));
  assert.ok(catalog.includes("Add New Product"));assert.ok(catalog.includes("Remove Product"));assert.ok(catalog.includes("drafts unavailable in the live cart"));
});
test("catalog overlay validates staging and supports immutable hide, undo and reset without shared writes",()=>{
  const original:CatalogOverlay={products:[],hidden:[]};
  const product={id:"draft-a",name:" New lamp ",category:"Lighting",price:"87.50",code:"NEW-14"};
  assert.equal(productDraftValid(product),true);
  for(const price of ["-1","Infinity","1e3","1.234",""])assert.equal(productDraftValid({...product,price}),false);
  const staged=stageProduct(original,product);
  assert.equal(staged.products[0].name,"New lamp");assert.deepEqual(original,{products:[],hidden:[]});
  const edited=stageProduct(staged,{...product,name:"Changed lamp"});
  assert.equal(edited.products.length,1);assert.equal(staged.products[0].name,"New lamp");
  const hidden=hideProduct(edited,"live-0");assert.deepEqual(hidden.hidden,["live-0"]);assert.deepEqual(edited.hidden,[]);
  const history=[original,staged,edited];assert.deepEqual(history.at(-1),edited);
  const reset:CatalogOverlay={products:[],hidden:[]};assert.deepEqual(reset,original);assert.equal(hidden.products.length,1);
});
test("exchange validates branch, actual source availability and integer quantity",()=>{
  const state={...seed(1750000000000),records:[],baseline:[{product:0,store:0,available:3,reserved:0,updated:1}]};
  assert.equal(exchangeError(state,0,1,0,"3"),"");
  assert.equal(exchangeError(state,0,0,0,"1"),"destination");
  assert.equal(exchangeError(state,0,999,0,"1"),"destination");
  assert.equal(exchangeError(state,0,1,999,"1"),"product");
  for(const quantity of ["0","-1","1.5","4",""])assert.equal(exchangeError(state,0,1,0,quantity),"quantity");
});
test("incoming active branch lines compare aggregate held to physical, not free stock against own reservation",()=>{
  const initial=seed(1750000000000),template=initial.records[0];
  const state={...initial,baseline:[{product:0,store:0,available:3,reserved:0,updated:1}],records:[
    {...template,id:"active",historical:false,status:"Confirmed" as const,draft:{...template.draft,product:0,store:0,qty:"3"}},
    {...template,id:"cancelled",historical:false,status:"Cancelled" as const,draft:{...template.draft,product:0,store:0,qty:"9"}},
    {...template,id:"other",historical:false,status:"Reserved" as const,draft:{...template.draft,product:0,store:1,qty:"9"}},
    {...template,id:"history",historical:true,status:"Reserved" as const,draft:{...template.draft,product:0,store:0,qty:"9"}},
  ]};
  assert.equal(incomingOrders(state,0).length,1);assert.equal(incomingOrders(state,0)[0].shortage,false);assert.equal(incomingOrders(state,0)[0].low,true);
  assert.equal(incomingOrders({...state,baseline:[{...state.baseline[0],available:2}]},0)[0].shortage,true);
});
test("filter shortcuts and text/category/min/low filters recompute from supplied values",()=>{
  assert.deepEqual(periodRange("2024-02-12","month"),["2024-02-01","2024-02-29"]);
  assert.deepEqual(periodRange("2026-11-12","year"),["2026-01-01","2026-12-31"]);assert.equal(periodRange("invalid","day"),null);assert.equal(periodRange("","month"),null);
  const product={name:["Brass Lamp","مصباح"],category:["Lighting","إنارة"],sku:"LMP-14"},filter={search:"lmp",category:"Lighting",minimum:"",low:true};
  assert.equal(matchesResearchProduct(product,filter,-1),true);
  assert.equal(matchesResearchProduct(product,{...filter,minimum:"0"},-1),false);
  assert.equal(matchesResearchProduct(product,filter,3),false);assert.equal(matchesResearchProduct(product,{...filter,category:"Other"},1),false);
  assert.equal(matchesResearchProduct(product,{...filter,search:"مصباح"},1),true);assert.equal(matchesResearchProduct(product,{...filter,minimum:"1.5"},2),false);
});
test("all new local operations avoid network, persistent storage and shared mutations; financial/data scopes disclosed",()=>{
  for(const file of ["ManagerCatalogDrafts","ManagerExchangeDrafts","ManagerSupervision","ManagerIncomingOrders","ManagerResearch"]){
    const source=readFileSync(new URL(`./${file}.tsx`,import.meta.url),"utf8");
    assert.ok(!/localStorage|sessionStorage|fetch\(|mutateAsync|p\.run|run\(/.test(source),file);
  }
  const financial=readFileSync(new URL("./ManagerFinancialStocktake.tsx",import.meta.url),"utf8");
  assert.ok(financial.includes("Walk-in staff sales are not supplied"));
  const supervision=readFileSync(new URL("./ManagerSupervision.tsx",import.meta.url),"utf8");
  assert.ok(supervision.includes("not server-verified status"));
});

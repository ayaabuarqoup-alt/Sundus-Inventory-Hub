import { useState } from "react";
import type { ManagerDashboard } from "@workspace/sundus-domain/managerTypes";
import { exportRows, ils } from "./managerConsoleTools";
import { useManagerText } from "./managerCopy";

type Mode="Inventory"|"Sales"|"Product Performance";
export function ManagerDataViews({data,mode,initialFilter=""}:{data:ManagerDashboard;mode:Mode;initialFilter?:string}){
  const tr=useManagerText();
  const [search,setSearch]=useState(""),[category,setCategory]=useState(""),[filter,setFilter]=useState(initialFilter),[rank,setRank]=useState("units"),[sort,setSort]=useState("name"),[desc,setDesc]=useState(false),[page,setPage]=useState(0);
  const categories=[...new Set(data.products.map(p=>p.category))].sort();
  const match=(name:string,cat:string,sku="")=>(!category||category===cat)&&`${name} ${cat} ${sku}`.toLowerCase().includes(search.toLowerCase());
  const productRows=data.products.filter(p=>match(p.name,p.category,p.sku)&&(!filter||(filter==="low"?p.available<=2:filter==="out"?p.available<=0:true)));
  const salesRows=data.sales.filter(p=>match(p.name,p.category)&&(!filter||p.channel===filter));
  const perfRows=data.products.filter(p=>p.active&&match(p.name,p.category,p.sku)).map(p=>({...p,...(data.performance.find(r=>r.productId===p.id)??{productId:p.id,units:0,knownRevenueCents:0,unknownRevenueLines:0,previousUnits:0,previousRevenueCents:0})})).filter(p=>filter!=="slow"||p.units===0).sort((a,b)=>(rank==="units"?b.units-a.units:b.knownRevenueCents-a.knownRevenueCents)||a.name.localeCompare(b.name));
  const inventory=[...productRows].sort((a,b)=>{const n=sort==="name"?a.name.localeCompare(b.name):a[sort as "available"|"onHand"|"reserved"]-b[sort as "available"|"onHand"|"reserved"];return desc?-n:n;});
  const sales=[...salesRows].sort((a,b)=>{const n=sort==="name"?a.name.localeCompare(b.name):sort==="quantity"?a.quantity-b.quantity:sort==="revenue"?(a.revenueCents??-1)-(b.revenueCents??-1):a.date.localeCompare(b.date);return desc?-n:n;});
  const count=mode==="Inventory"?inventory.length:mode==="Sales"?sales.length:perfRows.length;
  const pages=Math.max(1,Math.ceil(count/10)),current=Math.min(page,pages-1),slice=<T,>(rows:T[])=>rows.slice(current*10,current*10+10);
  const reset=()=>setPage(0);
  const order=(key:string)=>{setSort(key);setDesc(sort===key?!desc:false);reset();};
  const head=(label:string,key:string)=><th aria-sort={sort===key?(desc?"descending":"ascending"):"none"}><button onClick={()=>order(key)}>{tr(label)}{sort===key?(desc?" ↓":" ↑"):""}</button></th>;
  return <section className="mc-panel">
    <div className="mc-header"><div><h3>{tr(mode)}</h3><p className="mc-subtitle">{tr(mode==="Inventory"?"Actual branch stock. Available = physical on hand − reserved. Damaged stock is not separately tracked.":mode==="Sales"?"Valid saved walk-in and online sale lines. Missing revenue stays unavailable.":"Recorded units and saved revenue, never a proxy for profit.")}</p></div>
    {mode==="Sales"&&<button onClick={()=>exportRows(`branch-${data.branch.id}-sales-${data.from}-${data.to}.csv`,[["Branch","From","To","Reference","Date","Channel","Product","Units","Revenue ILS","Price status"],...sales.map(r=>[data.branch.name,data.from,data.to,r.reference,r.date,r.channel,r.name,r.quantity,r.revenueCents===null?"":(r.revenueCents/100).toFixed(2),r.revenueCents===null?"Unavailable":"Saved"])])}>{tr("Export filtered sales")}</button>}</div>
    <div className="mc-filters">
      <label>{tr("Search products")}<input value={search} onChange={e=>{setSearch(e.target.value);reset();}} placeholder={tr("Product, category or SKU")}/></label>
      <label>{tr("Category")}<select value={category} onChange={e=>{setCategory(e.target.value);reset();}}><option value="">{tr("All categories")}</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
      <label>{tr(mode==="Sales"?"Channel":"Show")}<select value={filter} onChange={e=>{setFilter(e.target.value);reset();}}><option value="">{tr("All records")}</option>{mode==="Inventory"?<><option value="low">{tr("Low stock · ≤2 available")}</option><option value="out">{tr("Out of stock · ≤0 available")}</option></>:mode==="Sales"?<><option value="walkin">{tr("Walk-in")}</option><option value="online">{tr("Online")}</option></>:<option value="slow">{tr("No sales recorded")}</option>}</select></label>
      {mode==="Product Performance"&&<label>{tr("Rank by")}<select value={rank} onChange={e=>{setRank(e.target.value);reset();}}><option value="units">{tr("Units sold")}</option><option value="revenue">{tr("Saved revenue")}</option></select></label>}
      <button onClick={()=>{setSearch("");setCategory("");setFilter("");reset();}}>{tr("Reset")}</button>
    </div>
    {mode==="Product Performance"&&rank==="revenue"&&data.summary.unknownRevenueLines>0&&<p className="mc-alert">Revenue ranking uses partial saved subtotals. Products with missing prices may rank lower than their complete revenue would suggest.</p>}
    <div className="mc-scroll"><table>
      <thead><tr>{mode!=="Product Performance"?head("Product","name"):<th>{tr("Rank / product")}</th>}{mode==="Inventory"?<>{head("On hand","onHand")}{head("Reserved","reserved")}{head("Available","available")}<th>{tr("Last update")}</th></>:mode==="Sales"?<>{head("Date","date")}<th>{tr("Channel / reference")}</th>{head("Units","quantity")}{head("Revenue","revenue")}</>:<><th>{tr("Units sold")}</th><th>{tr("Saved revenue")}</th><th>{tr("Previous equivalent period")}</th></>}</tr></thead>
      <tbody>{mode==="Inventory"?slice(inventory).map(r=><tr key={r.id}><td><strong>{r.name}</strong><small>{r.sku} · {r.category}{!r.active&&" · inactive"}</small></td><td>{r.onHand}</td><td>{r.reserved}</td><td><span className={`mc-pill ${r.available<=2?"warn":""}`}>{r.available}{r.available<=0?" · out":r.available<=2?" · low":""}</span></td><td>{r.updated||"Not recorded"}</td></tr>):mode==="Sales"?slice(sales).map(r=><tr key={r.id}><td><strong>{r.name}</strong><small>{r.category}</small></td><td>{r.date}</td><td>{r.channel==="online"?"Online":"Walk-in"}<small>{r.reference}</small></td><td>{r.quantity}</td><td>{r.revenueCents===null?"Unavailable · no saved price":ils(r.revenueCents)}</td></tr>):slice(perfRows).map((r,i)=><tr key={r.id}><td><strong>{current*10+i+1}. {r.name}</strong><small>{r.category} · {r.sku}</small>{r.units===0&&<small>No sales recorded in this period</small>}<meter aria-label={`${r.name} ${rank==="units"?"units sold":"saved revenue"}`} min={0} max={Math.max(1,...perfRows.map(p=>rank==="units"?p.units:p.knownRevenueCents))} value={rank==="units"?r.units:r.knownRevenueCents}/></td><td>{r.units}</td><td>{ils(r.knownRevenueCents)}{r.unknownRevenueLines>0&&<small>Partial · {r.unknownRevenueLines} unpriced lines</small>}</td><td>{data.previousSummary.transactions>0?<>{r.previousUnits} units<small>{data.previousFrom} — {data.previousTo}</small></>:"No previous sales data"}</td></tr>)}</tbody>
    </table></div>
    {!count&&<div className="mc-empty"><strong>No matching records.</strong><p>Reset filters or choose another period. No estimated records are shown.</p></div>}
    <div className="mc-pagination"><span>{count} · {current+1} / {pages}</span><div className="mc-actions"><button disabled={current===0} onClick={()=>setPage(current-1)}>{tr("Previous")}</button><button disabled={current>=pages-1} onClick={()=>setPage(current+1)}>{tr("Next")}</button></div></div>
  </section>;
}

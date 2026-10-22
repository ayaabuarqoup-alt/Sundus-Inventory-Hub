import type { OnlineSalesReport, OnlineSalesTotals } from "@workspace/sundus-domain/onlineSalesTypes";
import type { Loaded } from "./live-workspace";
import { fail, type Account } from "./sundus-auth";
import { businessDay } from "./manager-transfers";
import { reportRange } from "./manager-reports";

export function onlineSalesReport(loaded:Loaded,actor:Account,from?:string,to?:string,now=Date.now()):OnlineSalesReport {
  if(!["owner","online_lead"].includes(actor.role)||actor.role==="online_lead"&&!actor.team)fail(403,"Online lead access required.");
  const range=reportRange(from,to,now),members=loaded.state.members??[],catalog=loaded.state.owner!;
  const team=actor.role==="owner"?"all":actor.team!;
  const eligible=loaded.state.records.filter(r=>{
    // Imported walk-in sales have no Instagram conversation; modern records are online orders.
    if(r.historical&&!r.draft.conversation)return false;
    if(actor.role!=="owner"){
      const employee=members.find(m=>m.id===r.actorId);
      if(employee?.team!==actor.team&&!(r.historical&&r.actorId==="legacy-history"&&actor.team==="central"))return false;
    }
    const day=businessDay(r.changed);
    return day>=range.from&&day<=range.to;
  });
  const rows=[...new Map(eligible.map(r=>[r.id,r])).values()];
  const groups=new Map<string,Set<string>>();
  for(const r of rows){const key=r.groupId??r.id;const statuses=groups.get(key)??new Set<string>();statuses.add(r.status);groups.set(key,statuses);}
  const statuses=new Map<string,number>();
  for(const states of groups.values()){const status=states.size===1?[...states][0]:"Mixed";statuses.set(status,(statuses.get(status)??0)+1);}
  const sales:OnlineSalesReport["sales"]=rows.filter(r=>r.status==="Sent").map(r=>{
    const member=members.find(m=>m.id===r.actorId);
    const cents=r.historical||r.priceEstimated?null:Math.round(r.total*100);
    if(cents!==null&&(!Number.isSafeInteger(cents)||cents<0))fail(500,"Invalid saved revenue.");
    return {id:r.id,orderId:r.groupId??r.id,employeeId:r.actorId,employeeName:member?.name[0]??"Unassigned legacy history",
      productName:catalog.products[r.draft.product]?.name[0]??"Historical product",
      branchName:catalog.stores[r.draft.store]?.name[0]??"Historical branch",quantity:Number(r.draft.qty),
      revenueCents:cents,date:businessDay(r.changed)};
  }).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
  function totals(items:typeof sales):OnlineSalesTotals {
    const knownRevenueCents=items.reduce((sum,row)=>sum+(row.revenueCents??0),0);
    if(!Number.isSafeInteger(knownRevenueCents))fail(500,"Recorded totals exceed the supported range.");
    return {salesOrders:new Set(items.map(r=>r.orderId)).size,units:items.reduce((n,r)=>n+r.quantity,0),
      knownRevenueCents,unpricedLines:items.filter(r=>r.revenueCents===null).length};
  }
  const total=totals(sales),daily:OnlineSalesReport["daily"]=[];
  for(let date=range.from;date<=range.to;date=new Date(Date.parse(date+"T12:00:00Z")+86400000).toISOString().slice(0,10))
    daily.push({date,...totals(sales.filter(r=>r.date===date))});
  const employeeIds=new Set(sales.map(r=>r.employeeId));
  for(const member of members)if(member.role.startsWith("online_")&&(actor.role==="owner"||member.team===actor.team))employeeIds.add(member.id);
  return {from:range.from,to:range.to,timezone:"Asia/Hebron",team,
    summary:{...total,orders:groups.size,revenueCents:total.unpricedLines?null:total.knownRevenueCents},
    statuses:[...statuses].map(([status,orders])=>({status,orders})),daily,sales,
    employees:[...employeeIds].map(id=>({id,name:members.find(m=>m.id===id)?.name[0]??"Unassigned legacy history",...totals(sales.filter(r=>r.employeeId===id))}))
      .sort((a,b)=>b.knownRevenueCents-a.knownRevenueCents||a.name.localeCompare(b.name)),
    limitations:[
      "Only completed online sale items contribute units and revenue. Walk-in sales, transfers, cancelled and unfulfilled items are excluded.",
      "Orders with sales can include partially fulfilled multi-item orders. Order/status counts use item activity dates in the selected period; Mixed means different item statuses.",
      "Historical imports without saved prices have unknown revenue; saved subtotals are not complete revenue when unpriced lines exist.",
      "Employee attribution uses stored account links and current team membership. Unassigned legacy online history is shown separately for the central team.",
      "Recorded revenue is not payment collection or profit. Refund, cost and expense amounts are not inferred.",
    ]};
}

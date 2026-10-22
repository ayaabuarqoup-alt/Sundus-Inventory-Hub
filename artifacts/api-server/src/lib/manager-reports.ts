import type { PoolClient } from "@workspace/db";
import { inventoryFor } from "@workspace/sundus-domain/workflow";
import type { ManagerDashboard, ManagerSale, ManagerSummary } from "@workspace/sundus-domain/managerTypes";
import type { Account } from "./sundus-auth";
import { fail } from "./sundus-auth";
import type { Loaded } from "./live-workspace";
import { businessDay, validDay, transferList } from "./manager-transfers";

const dayOffset=(day:string,days:number)=>new Date(Date.parse(`${day}T12:00:00Z`)+days*86400000).toISOString().slice(0,10);
export function reportRange(from:string|undefined,to:string|undefined,now:number){
  to??=businessDay(now);from??=dayOffset(to,-6);
  if(!validDay(from)||!validDay(to)||from>to)fail(400,"Choose valid report dates in order.");
  const span=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
  if(span>366)fail(400,"Choose a period of at most 366 days.");
  return {from,to,previousFrom:dayOffset(from,-span),previousTo:dayOffset(from,-1)};
}
export function summarizeSales(rows:ManagerSale[]):ManagerSummary{
  const unknownRevenueLines=rows.filter(r=>r.revenueCents===null).length;
  const knownGrossCents=rows.reduce((sum,r)=>sum+(r.revenueCents??0),0);
  if(!Number.isSafeInteger(knownGrossCents))fail(500,"Recorded totals exceed the supported reporting range.");
  return {knownGrossCents,unknownRevenueLines,units:rows.reduce((sum,r)=>sum+r.quantity,0),
    transactions:new Set(rows.map(r=>r.reference)).size,grossCents:unknownRevenueLines?null:knownGrossCents,
    discountsCents:null,returnsCents:null,netCents:null,cogsCents:null,grossProfitCents:null,grossMargin:null,expensesCents:null,netProfitCents:null};
}
export async function managerReport(db:PoolClient,loaded:Loaded,actor:Account,storeId:number,range:ReturnType<typeof reportRange>):Promise<ManagerDashboard>{
  const scope=loaded.storeIds.indexOf(storeId);if(scope<0)fail(404,"Branch not found.");
  const inventory=inventoryFor(loaded.state),catalog=loaded.state.owner!;
  const all:ManagerSale[]=[];
  const walkins=(await db.query(`SELECT r.id,r.created_at,(r.created_at AT TIME ZONE 'Asia/Hebron')::date::text AS day,
    l.order_id,l.product_name,l.unit_cents,o.item_id,o.qty,i.category
    FROM sundus_walkin_receipts r JOIN sundus_walkin_lines l ON l.receipt_id=r.id JOIN sales_orders o ON o.order_id=l.order_id
    JOIN items i ON i.item_id=o.item_id WHERE r.store_id=$1 AND o.store_id=$1 AND o.status='fulfilled'
    AND (r.created_at AT TIME ZONE 'Asia/Hebron')::date BETWEEN $2::date AND $3::date`,[storeId,range.previousFrom,range.to])).rows;
  for(const row of walkins)all.push({id:`walkin-${row.order_id}`,reference:`walkin-${row.id}`,channel:"walkin",productId:row.item_id,
    name:row.product_name,category:row.category,quantity:row.qty,revenueCents:Number(row.unit_cents)*row.qty,date:row.day,at:row.created_at.toISOString()});
  const legacyChannels=new Map((await db.query(`SELECT o.order_id,o.dm_id FROM sales_orders o WHERE o.store_id=$1
    AND NOT EXISTS(SELECT 1 FROM sundus_walkin_lines l WHERE l.order_id=o.order_id)`,[storeId])).rows.map(row=>[Number(row.order_id),row.dm_id===null?"walkin" as const:"online" as const]));
  for(const r of loaded.state.records){
    if(r.draft.store!==scope||r.status!=="Sent")continue;
    const date=businessDay(r.changed);if(date<range.previousFrom||date>range.to)continue;
    const p=catalog.products[r.draft.product];if(!p)continue;
    all.push({id:`order-${r.id}`,reference:`online-${r.groupId??r.id}`,channel:r.historical?(legacyChannels.get(Number(r.id.replace("SALE-","")))??"online"):"online",
      productId:loaded.productIds[r.draft.product],name:p.name[0],category:p.category[0],quantity:Number(r.draft.qty),
      revenueCents:r.historical||r.priceEstimated?null:Math.round(r.total*100),date,at:new Date(r.changed).toISOString()});
  }
  // Each source is disjoint: hydrate excludes walk-in receipt lines; IDs remain stable for grouping/exports.
  const unique=[...new Map(all.map(row=>[row.id,row])).values()];
  const sales=unique.filter(r=>r.date>=range.from&&r.date<=range.to).sort((a,b)=>b.at.localeCompare(a.at)||a.id.localeCompare(b.id));
  const previous=unique.filter(r=>r.date>=range.previousFrom&&r.date<=range.previousTo);
  const dailyMap=new Map<string,{day:string;knownGrossCents:number;unknownRevenueLines:number;units:number}>();
  for(let day=range.from;day<=range.to;day=dayOffset(day,1))dailyMap.set(day,{day,knownGrossCents:0,unknownRevenueLines:0,units:0});
  for(const row of sales){const day=dailyMap.get(row.date)!;day.knownGrossCents+=row.revenueCents??0;day.unknownRevenueLines+=Number(row.revenueCents===null);day.units+=row.quantity;}
  const orderMap=new Map<string,{id:string;status:string;units:number;createdAt:string}>();
  const precedence=["Reserved","Confirmed","Preparing"];
  for(const r of loaded.state.records.filter(r=>!r.historical&&r.draft.store===scope&&precedence.includes(r.status))){
    const id=r.groupId??r.id,old=orderMap.get(id);
    orderMap.set(id,{id,status:old&&precedence.indexOf(old.status)<precedence.indexOf(r.status)?old.status:r.status,
      units:(old?.units??0)+Number(r.draft.qty),createdAt:old?.createdAt??new Date(r.created).toISOString()});
  }
  return {branch:{id:storeId,name:catalog.stores[scope].name[0]},timezone:"Asia/Hebron",...range,
    canApprove:actor.role==="owner",actorStoreId:actor.store_id?Number(actor.store_id):null,
    products:inventory.filter(p=>p.store===scope).map(i=>{const p=catalog.products[i.product];return {id:loaded.productIds[i.product],sku:p.sku,name:p.name[0],category:p.category[0],active:p.active,onHand:i.available+i.reserved,reserved:i.reserved,available:i.available,updated:new Date(i.updated).toISOString()};}),
    stores:catalog.stores.filter(s=>s.active).map(s=>({id:loaded.storeIds[s.id],name:s.name[0]})),
    availability:inventory.map(i=>({storeId:loaded.storeIds[i.store],productId:loaded.productIds[i.product],available:i.available})),
    sales,summary:summarizeSales(sales),previousSummary:summarizeSales(previous),daily:[...dailyMap.values()],
    performance:catalog.products.map(p=>{
      const id=loaded.productIds[p.id],current=sales.filter(s=>s.productId===id),prior=previous.filter(s=>s.productId===id);
      return {productId:id,name:p.name[0],category:p.category[0],units:current.reduce((n,r)=>n+r.quantity,0),
        knownRevenueCents:current.reduce((n,r)=>n+(r.revenueCents??0),0),unknownRevenueLines:current.filter(r=>r.revenueCents===null).length,
        previousUnits:prior.reduce((n,r)=>n+r.quantity,0),previousRevenueCents:prior.reduce((n,r)=>n+(r.revenueCents??0),0)};
    }),
    orders:[...orderMap.values()],transfers:await transferList(db,actor),
    limitations:["Gross values are saved transaction/order values, not proof of payment or audited accounts.",
      "Imported historical sales lack sale-price snapshots; their revenue is unknown, not current catalog price.",
      "Discounts, sales returns, damage costs, product cost snapshots and operating expenses are not recorded. Net sales, losses, COGS, profit and margins are unavailable.",
      "Loan returns and permanent transfers are stock movements, never sales or revenue.",
      "Only completed sales are included. Cancelled/unfulfilled orders are excluded; no refund amounts are inferred.",
      "Business dates use Asia/Hebron calendar midnight, not configurable opening or closing hours."],
  };
}

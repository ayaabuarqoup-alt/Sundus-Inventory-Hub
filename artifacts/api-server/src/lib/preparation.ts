import { tokenHash, type PoolClient } from "@workspace/db";
import { inventoryFor, type State } from "@workspace/sundus-domain/workflow";
import type { Reservation } from "@workspace/sundus-domain/data";
import type { Loaded, Metadata } from "./live-workspace";

export type LineState = "Pending"|"Preparing"|"Prepared"|"Needs attention";
export type Progress = {status:LineState;note:string;actor:string;time:number};
export type Preparation = {
  revision:number;basis:string;ready:boolean;lines:Record<string,Progress>;
  history:{id:string;action:string;actor:string;name:string;time:number;before:Record<string,Progress>;after:Record<string,Progress>}[];
};
export const portionKey=(orderId:string,storeId:number)=>`${storeId}:${orderId}`;
export const orderKey=(r:Reservation)=>r.groupId??r.id;
export function preparationBasis(state:State,lines:Reservation[],loaded:Loaded) {
  return tokenHash(JSON.stringify([
    state.groups?.find(g=>g.id===orderKey(lines[0]))?.revision??0,
    [...lines].sort((a,b)=>a.id.localeCompare(b.id)).map(r=>[r.id,r.draft.product,r.draft.store,r.draft.qty,r.total,r.status,r.changed,
      state.owner?.products[r.draft.product]?.sku,state.owner?.products[r.draft.product]?.name,
      r.draft.name,r.draft.contact,r.draft.city,r.draft.conversation,loaded.preparationSources?.[r.id]??null]),
  ]));
}
export function approvalMissing(state:State,lines:Reservation[]) {
  return lines.some(r=>{
    if(!r.groupId)return false;
    const g=state.groups?.find(g=>g.id===r.groupId);
    return !g||(!g.agreement&&g.requested.some(l=>(g.approved.find(a=>a.product===l.product)?.requested??0)<l.requested));
  });
}
export function shortage(state:State,lines:Reservation[]) {
  const stock=inventoryFor(state);
  return lines.some(r=>{
    const item=stock.find(i=>i.store===r.draft.store&&i.product===r.draft.product);
    return !item||item.available<0;
  });
}
export function portionLines(state:State,orderId:string,storeIndex:number){
  return state.records.filter(r=>!r.historical&&orderKey(r)===orderId&&r.draft.store===storeIndex);
}
export function flowActive(meta:Metadata,state:State,id:string,storeIds:number[]){
  const r=state.records.find(r=>r.id===id);
  return r&&!!meta.preparation?.[portionKey(orderKey(r),storeIds[r.draft.store])];
}
export async function preparationOrders(db:PoolClient,loaded:Loaded,state:State,storeId?:number){
  const source=(await db.query(`SELECT r.reservation_id,r.note,r.dm_id,d.customer_handle,d.message_text
    FROM reservations r LEFT JOIN instagram_dms d ON d.dm_id=r.dm_id`)).rows;
  // These source values stay outside State/general workspace responses. Changes
  // to real instructions/messages invalidate a prior checklist, without exposing
  // customer details through the separately redacted staff workspace endpoint.
  loaded.preparationSources=Object.fromEntries(Object.entries(loaded.meta.reservationIds??{}).map(([id,dbId])=>{
    const row=source.find(s=>s.reservation_id===dbId);
    return [id,row?{note:row.note,dmId:row.dm_id,handle:row.customer_handle,message:row.message_text}:null];
  }));
  const keys=[...new Set(state.records.filter(r=>!r.historical&&(storeId===undefined||loaded.storeIds[r.draft.store]===storeId))
    .map(r=>portionKey(orderKey(r),loaded.storeIds[r.draft.store])))];
  return keys.map(key=>{
    const first=state.records.find(r=>!r.historical&&portionKey(orderKey(r),loaded.storeIds[r.draft.store])===key)!;
    const lines=portionLines(state,orderKey(first),first.draft.store);
    const basis=preparationBasis(state,lines,loaded),saved=loaded.meta.preparation?.[key];
    const invalidated=!!saved&&saved.basis!==basis,valid=!!saved&&!invalidated;
    const terminal=lines.some(r=>["Sent","Cancelled","Expired"].includes(r.status));
    const stock=inventoryFor(state);
    const projected=lines.map(r=>{
      const p=state.owner!.products[r.draft.product];
      const row=source.find(s=>s.reservation_id===loaded.meta.reservationIds?.[r.id]);
      const quantity=Number(r.draft.qty);
      const hasSnapshot=!r.priceEstimated&&(loaded.meta.state?.records.some(old=>old.id===r.id&&Number.isFinite(old.total))??false);
      const cents=hasSnapshot?Math.round(r.total*100):null;
      const value=valid?saved.lines[r.id]:undefined;
      const inventory=stock.find(i=>i.store===r.draft.store&&i.product===r.draft.product);
      return {id:r.id,productId:loaded.productIds[r.draft.product],name:p.name,code:p.sku,quantity,
        unitCents:cents!==null&&Number.isSafeInteger(cents/quantity)?cents/quantity:null,lineCents:cents,
        instructions:row?.note??null,status:value?.status??"Pending",note:value?.note??"",
        shortage:!terminal&&(!inventory||inventory.available<0),orderStatus:r.status};
    });
    const linked=source.find(s=>s.reservation_id===loaded.meta.reservationIds?.[first.id]);
    const orderStatuses=[...new Set(lines.map(r=>r.status))];
    const prepStatus=lines.every(r=>r.status==="Sent")?"Completed":terminal?"Closed":
      lines.some(r=>r.status==="Reserved")?"Awaiting confirmation":
      projected.some(l=>l.status==="Needs attention"||l.shortage)?"Needs attention":
      valid&&saved.ready?"Ready":projected.some(l=>l.status!=="Pending")||lines.some(r=>r.status==="Preparing")?"Preparing":"Pending";
    return {id:orderKey(first),storeId:loaded.storeIds[first.draft.store],storeIndex:first.draft.store,branch:state.owner!.stores[first.draft.store].name,
      version:tokenHash(JSON.stringify([basis,saved?.revision??0])),invalidated,terminal,prepStatus,
      orderStatus:orderStatuses.length===1?orderStatuses[0]:"Mixed",created:new Date(Math.min(...lines.map(r=>r.created))).toISOString(),
      customer:{name:first.draft.name||null,contact:first.draft.contact||null,city:first.draft.city||null,
        address:null,instructions:null,handle:linked?.customer_handle??null,message:linked?.message_text??null,
        source:first.draft.conversation||(linked?.dm_id?"Instagram":null)},
      lines:projected,productCount:new Set(lines.map(r=>r.draft.product)).size,units:projected.reduce((n,l)=>n+l.quantity,0),
      preparedLines:projected.filter(l=>l.status==="Prepared").length,
      subtotalCents:projected.every(l=>l.lineCents!==null)?projected.reduce((n,l)=>n+l.lineCents!,0):null,
      discountsCents:null,deliveryCents:null,finalTotalCents:null,
      shortage:!terminal&&shortage(state,lines),approvalMissing:approvalMissing(state,lines),
      history:saved?.history??[]};
  });
}

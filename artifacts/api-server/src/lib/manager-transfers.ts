import { randomUUID } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { z } from "zod";
import { inventoryFor } from "@workspace/sundus-domain/workflow";
import type { BranchTransfer, TransferCommand } from "@workspace/sundus-domain/managerTypes";
import { fail, type Account } from "./sundus-auth";
import type { Loaded } from "./live-workspace";

export const transferInput=z.object({
  requestId:z.string().uuid(),action:z.enum(["create","approve","reject","cancel","dispatch","receive","returnDispatch","returnReceive"]),
  transferId:z.string().uuid().optional(),version:z.number().int().nonnegative().optional(),
  transferType:z.enum(["permanent","loan"]).optional(),sourceId:z.number().int().positive().optional(),
  destinationId:z.number().int().positive().optional(),reason:z.string().trim().max(1000).optional(),
  returnDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  lines:z.array(z.object({productId:z.number().int().positive(),quantity:z.number().int().min(1).max(10000)}).strict()).min(1).max(50).optional(),
}).strict();
export const businessDay=(time:number)=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Hebron",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(time));
export function validDay(day:string) {return /^\d{4}-\d{2}-\d{2}$/.test(day)&&!Number.isNaN(Date.parse(day))&&new Date(`${day}T12:00:00Z`).toISOString().startsWith(day);}
export function managerAccess(actor:Account) {if(!["owner","store_manager"].includes(actor.role))fail(403,"Manager or owner access required.");}
function involved(actor:Account,source:number,destination:number){return actor.role==="owner"||[source,destination].includes(Number(actor.store_id));}
function movementPermission(actor:Account,store:number){if(actor.role!=="owner"&&Number(actor.store_id)!==store)fail(403,"Only the responsible branch can confirm this movement.");}
function validateLines(body:TransferCommand){
  if(!body.lines?.length||new Set(body.lines.map(l=>l.productId)).size!==body.lines.length)fail(400,"Choose distinct products and positive quantities.");
  return body.lines!;
}
export function transferStatus(type:string,lines:{quantity:number;dispatched:number;received:number;return_dispatched:number;returned:number}[]) {
  if(type==="loan"){
    if(lines.every(l=>l.returned===l.quantity))return "Returned";
    if(lines.some(l=>l.return_dispatched>l.returned))return "ReturnInTransit";
    if(lines.some(l=>l.returned>0))return "PartiallyReturned";
    if(lines.every(l=>l.received===l.quantity))return "ReturnDue";
  } else if(lines.every(l=>l.received===l.quantity))return "Received";
  if(lines.some(l=>l.received>0))return "PartiallyReceived";
  if(lines.some(l=>l.dispatched>0))return "InTransit";
  return "Approved";
}
async function event(db:PoolClient,id:string,actor:Account,action:string,note:string,payload:object){
  await db.query("INSERT INTO sundus_transfer_events(transfer_id,actor_id,actor_name,action,note,payload) VALUES($1,$2,$3,$4,$5,$6)",[id,actor.id,actor.name,action,note,JSON.stringify(payload)]);
}
export async function transferCommand(db:PoolClient,actor:Account,loaded:Loaded,body:TransferCommand,now:number) {
  managerAccess(actor);
  const physical=inventoryFor(loaded.state);
  const available=(store:number,item:number)=>physical.find(p=>loaded.storeIds[p.store]===store&&loaded.productIds[p.product]===item)?.available;
  const validScope=(store:number)=>loaded.state.owner!.stores[loaded.storeIds.indexOf(store)]?.active;
  const product=(id:number)=>loaded.state.owner!.products[loaded.productIds.indexOf(id)];
  if(body.action==="create"){
    const {sourceId:source,destinationId:destination,transferType:type}=body;
    if(!source||!destination||source===destination||!type||!body.reason?.trim())fail(400,"Choose distinct branches, a transfer type and a reason.");
    if(!involved(actor,source,destination))fail(403,"Your branch must participate in this transfer.");
    if(!validScope(source)||!validScope(destination))fail(400,"Choose active branches.");
    if(type==="loan"&&(!body.returnDate||!validDay(body.returnDate)||body.returnDate<businessDay(now)))fail(400,"Choose a valid future or current return date.");
    if(type==="permanent"&&body.returnDate)fail(400,"Permanent transfers do not have loan return dates.");
    const lines=validateLines(body);
    for(const line of lines){
      if(!product(line.productId)?.active)fail(400,"Choose an active product.");
      const free=available(source,line.productId);
      if(free===undefined||free<line.quantity)fail(409,"Source stock is insufficient. Refresh and review the request.");
    }
    const id=randomUUID();
    await db.query(`INSERT INTO sundus_transfers(id,transfer_type,source_store_id,destination_store_id,reason,return_date,created_by)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,type,source,destination,body.reason,type==="loan"?body.returnDate:null,actor.id]);
    for(const line of lines){const p=product(line.productId)!;
      await db.query("INSERT INTO sundus_transfer_lines(transfer_id,item_id,product_name,product_code,quantity) VALUES($1,$2,$3,$4,$5)",[id,line.productId,p.name[0],p.sku,line.quantity]);
    }
    await event(db,id,actor,"create",body.reason!,{lines,allocation:"No stock held until owner approval"});
    return id;
  }
  if(!body.transferId||body.version===undefined)fail(400,"A transfer reference and current version are required.");
  const {rows:[header]}=await db.query("SELECT * FROM sundus_transfers WHERE id=$1 FOR UPDATE",[body.transferId]);
  if(!header||!involved(actor,header.source_store_id,header.destination_store_id))fail(404,"Transfer not found.");
  if(header.version!==body.version)fail(409,"Transfer changed. Refresh and review the latest quantities.");
  const {rows:lines}=await db.query("SELECT * FROM sundus_transfer_lines WHERE transfer_id=$1 ORDER BY item_id FOR UPDATE",[header.id]);
  let status=header.status;
  if(["approve","reject"].includes(body.action)){
    if(actor.role!=="owner")fail(403,"Only the owner may approve or reject stock transfers.");
    if(status!=="PendingApproval")fail(409,"Only pending requests can be approved or rejected.");
    if(body.action==="approve"){
      if(!validScope(header.source_store_id)||!validScope(header.destination_store_id))fail(409,"A branch is inactive.");
      for(const line of lines){
        if(!product(line.item_id)?.active||(available(header.source_store_id,line.item_id)??-1)<line.quantity)fail(409,"Source stock no longer covers this allocation.");
      }
      status="Approved";
    }else status="Rejected";
  }else if(body.action==="cancel"){
    if(!["PendingApproval","Approved"].includes(status)||lines.some(l=>l.dispatched>0))fail(409,"Dispatched transfers cannot be cancelled. Receive or return the stock instead.");
    if(!body.reason?.trim())fail(400,"Enter a cancellation reason.");
    status="Cancelled";
  }else{
    if(["PendingApproval","Rejected","Cancelled","Returned"].includes(status))fail(409,"This transfer is not open for stock movements.");
    const returning=body.action.startsWith("return");
    if(returning&&header.transfer_type!=="loan")fail(400,"Only temporary loans can be returned.");
    const outbound=body.action==="dispatch"||body.action==="returnDispatch";
    const store=body.action==="dispatch"||body.action==="returnReceive"?header.source_store_id:header.destination_store_id;
    movementPermission(actor,store);
    const movements:object[]=[];
    for(const input of validateLines(body)){
      const line=lines.find(l=>l.item_id===input.productId);if(!line)fail(400,"Product is not part of this transfer.");
      const remaining=body.action==="dispatch"?line.quantity-line.dispatched:body.action==="receive"?line.dispatched-line.received
        :body.action==="returnDispatch"?line.received-line.return_dispatched:line.return_dispatched-line.returned;
      if(input.quantity>remaining)fail(409,"Quantity exceeds the remaining movement balance.");
      if(outbound){
        const free=available(store,input.productId);
        // Dispatch consumes this transfer's approved hold. Returns require genuinely free destination stock.
        if(free===undefined||free<0||(body.action==="returnDispatch"&&free<input.quantity))fail(409,"Insufficient unreserved stock for this movement.");
      }
      const {rows:[stock]}=await db.query("SELECT qty_on_hand FROM store_inventory WHERE store_id=$1 AND item_id=$2 FOR UPDATE",[store,input.productId]);
      const before=stock?.qty_on_hand??0,after=before+(outbound?-input.quantity:input.quantity);
      if(after<0)fail(409,"Physical stock cannot become negative.");
      await db.query(`INSERT INTO store_inventory(store_id,item_id,qty_on_hand,last_updated,updated_by) VALUES($1,$2,$3,now(),$4)
        ON CONFLICT(store_id,item_id) DO UPDATE SET qty_on_hand=$3,last_updated=now(),updated_by=$4`,[store,input.productId,after,actor.legacy_user_id]);
      const {rows:[audit]}=await db.query("INSERT INTO stock_updates(store_id,item_id,old_qty,new_qty,reason,user_id) VALUES($1,$2,$3,$4,'manual',$5) RETURNING update_id",[store,input.productId,before,after,actor.legacy_user_id]);
      const column=({dispatch:"dispatched",receive:"received",returnDispatch:"return_dispatched",returnReceive:"returned"} as const)[body.action as "dispatch"|"receive"|"returnDispatch"|"returnReceive"];
      await db.query(`UPDATE sundus_transfer_lines SET ${column}=${column}+$3 WHERE transfer_id=$1 AND item_id=$2`,[header.id,input.productId,input.quantity]);
      line[column]+=input.quantity;
      movements.push({storeId:store,productId:input.productId,before,after,stockUpdateId:audit.update_id});
    }
    status=transferStatus(header.transfer_type,lines);
    await event(db,header.id,actor,body.action,body.reason??"",{lines:body.lines,movements});
  }
  if(["approve","reject","cancel"].includes(body.action))await event(db,header.id,actor,body.action,body.reason??"",{lines:[]});
  await db.query("UPDATE sundus_transfers SET status=$2,version=version+1 WHERE id=$1",[header.id,status]);
  return header.id as string;
}

export async function transferList(db:PoolClient,actor:Account):Promise<BranchTransfer[]>{
  managerAccess(actor);
  const headers=(await db.query(`SELECT t.*,t.return_date::text AS due_day,s.store_name AS source_name,d.store_name AS destination_name FROM sundus_transfers t
    JOIN stores s ON s.store_id=t.source_store_id JOIN stores d ON d.store_id=t.destination_store_id
    WHERE $1::boolean OR t.source_store_id=$2 OR t.destination_store_id=$2 ORDER BY t.created_at DESC,t.id`,[actor.role==="owner",Number(actor.store_id)||null])).rows;
  if(!headers.length)return [];
  const ids=headers.map(h=>h.id);
  const lines=(await db.query("SELECT * FROM sundus_transfer_lines WHERE transfer_id=ANY($1::uuid[]) ORDER BY item_id",[ids])).rows;
  const events=(await db.query("SELECT * FROM sundus_transfer_events WHERE transfer_id=ANY($1::uuid[]) ORDER BY id",[ids])).rows;
  return headers.map(h=>{
    const owned=lines.filter(l=>l.transfer_id===h.id);
    const due=h.due_day??null;
    return {id:h.id,type:h.transfer_type,sourceId:h.source_store_id,destinationId:h.destination_store_id,sourceName:h.source_name,destinationName:h.destination_name,
      reason:h.reason,returnDate:due,status:h.status,version:h.version,createdAt:h.created_at.toISOString(),
      overdue:h.transfer_type==="loan"&&!!due&&due<businessDay(Date.now())&&owned.some(l=>l.received>l.returned),
      lines:owned.map(l=>({productId:l.item_id,name:l.product_name,sku:l.product_code,quantity:l.quantity,dispatched:l.dispatched,received:l.received,returnDispatched:l.return_dispatched,returned:l.returned})),
      events:events.filter(e=>e.transfer_id===h.id).map(e=>({action:e.action,actor:e.actor_name,at:e.created_at.toISOString(),note:e.note,lines:e.payload.lines??[]}))};
  });
}

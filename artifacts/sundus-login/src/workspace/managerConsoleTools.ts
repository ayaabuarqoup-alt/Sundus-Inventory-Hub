import type { BranchTransfer, TransferAction } from "@workspace/sundus-domain/managerTypes";

export const ils=(cents:number)=>new Intl.NumberFormat("en-IL",{style:"currency",currency:"ILS"}).format(cents/100);
export function hebronDay(now=Date.now()){
  const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Hebron",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);
  return ["year","month","day"].map(k=>parts.find(p=>p.type===k)?.value).join("-");
}
export const dayShift=(day:string,n:number)=>new Date(Date.parse(`${day}T12:00:00Z`)+n*86400000).toISOString().slice(0,10);
export function periodStart(day:string,period:string){
  if(period==="month")return `${day.slice(0,7)}-01`;
  if(period==="week")return dayShift(day,-((new Date(`${day}T12:00:00Z`).getUTCDay()+6)%7));
  return day;
}
export function rangeValid(from:string,to:string){
  const start=Date.parse(from),end=Date.parse(to);
  return /^\d{4}-\d{2}-\d{2}$/.test(from)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&Number.isFinite(start)&&Number.isFinite(end)&&new Date(start).toISOString().slice(0,10)===from&&new Date(end).toISOString().slice(0,10)===to&&end>=start&&(end-start)/86400000<366;
}
export function remaining(l:BranchTransfer["lines"][number],action:TransferAction){
  return action==="dispatch"?l.quantity-l.dispatched:action==="receive"?l.dispatched-l.received:action==="returnDispatch"?l.received-l.returnDispatched:action==="returnReceive"?l.returnDispatched-l.returned:0;
}
export function actionAllowed(t:BranchTransfer,action:TransferAction,actorStoreId:number|null,owner:boolean){
  const involved=owner||actorStoreId===t.sourceId||actorStoreId===t.destinationId;
  if(action==="approve"||action==="reject")return owner&&t.status==="PendingApproval";
  if(action==="cancel")return involved&&["PendingApproval","Approved"].includes(t.status)&&t.lines.every(l=>l.dispatched===0);
  if(["PendingApproval","Rejected","Cancelled","Returned"].includes(t.status))return false;
  if((action==="returnDispatch"||action==="returnReceive")&&t.type!=="loan")return false;
  const source=action==="dispatch"||action==="returnReceive";
  return (owner||actorStoreId===(source?t.sourceId:t.destinationId))&&t.lines.some(l=>remaining(l,action)>0);
}
export const actionLabel:Record<TransferAction,string>={create:"Request transfer",approve:"Approve & reserve",reject:"Reject",cancel:"Cancel transfer",dispatch:"Confirm dispatch",receive:"Confirm actual receipt",returnDispatch:"Dispatch loan return",returnReceive:"Receive loan return"};
export const statusLabel=(status:string)=>status.replace(/([a-z])([A-Z])/g,"$1 $2");
export function csvCell(value:unknown){let text=String(value??"");if(/^[\s]*[=+\-@\t\r]/.test(text))text=`'${text}`;return `"${text.replaceAll('"','""')}"`;}
export function exportRows(name:string,rows:unknown[][]){
  const url=URL.createObjectURL(new Blob(["\ufeff"+rows.map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);
}

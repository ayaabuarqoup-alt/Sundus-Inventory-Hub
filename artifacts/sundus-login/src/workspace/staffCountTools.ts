import { inventoryFor, type State } from "./workflow";
export const countPrefix="sundus-staff-count:v1:";
let storageEpoch=0;
export const staffCountEpoch=()=>storageEpoch;
export type CountProduct={id:string;name:string[];category:string[];physical:number};
export type CountLine={quantity:string;reason:string};
export type CountSnapshot={at:number;products:CountProduct[];lines:Record<string,CountLine>;reviewedAt?:number;hash?:string};
export type CountDraft={current:CountSnapshot|null;history:CountSnapshot[]};
const memory=new Map<string,{draft:CountDraft;saved:boolean}>();
export const countMemory=(key:string)=>memory.get(key);
export const rememberCount=(key:string,draft:CountDraft,saved:boolean)=>memory.set(key,{draft:structuredClone(draft),saved});
export function countProducts(state:State,scope:number):CountProduct[]{
  if(!state.owner)return [];
  return inventoryFor(state).filter(i=>i.store===scope&&state.owner!.products[i.product]?.active).map(i=>{
    const p=state.owner!.products[i.product];
    return {id:p.sku,name:[...p.name],category:[...p.category],physical:i.available+i.reserved};
  });
}
export function countDay(now:number){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Hebron",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);}
export function countKey(actor:string,branch:number,day:string,shift:string){return `${countPrefix}${encodeURIComponent(actor)}:${branch}:${day}:${shift}`;}
export function validCount(value:string){return /^\d{1,6}$/.test(value)&&Number(value)<=999999;}
export function counted(s:CountSnapshot){return s.products.filter(p=>validCount(s.lines[p.id]?.quantity??""));}
export function differences(s:CountSnapshot){return counted(s).filter(p=>Number(s.lines[p.id].quantity)!==p.physical);}
export function reviewable(s:CountSnapshot){return s.products.length>0&&counted(s).length===s.products.length&&differences(s).every(p=>s.lines[p.id].reason.trim());}
export function snapshot(products:CountProduct[],at:number):CountSnapshot{return {at,products:structuredClone(products),lines:{}};}
export function readCount(storage:Pick<Storage,"getItem">,key:string):CountDraft{
  const raw=storage.getItem(key);if(!raw)return {current:null,history:[]};
  const d=JSON.parse(raw);
  const valid=(s:CountSnapshot)=>s&&Number.isFinite(s.at)&&Array.isArray(s.products)&&s.products.every(p=>typeof p.id==="string"&&Array.isArray(p.name)&&p.name.every(n=>typeof n==="string")&&Array.isArray(p.category)&&p.category.every(n=>typeof n==="string")&&Number.isFinite(p.physical))&&s.lines&&Object.values(s.lines).every(l=>typeof l.quantity==="string"&&(l.quantity===""||validCount(l.quantity))&&typeof l.reason==="string");
  if(!d||!Array.isArray(d.history)||d.history.some((s:CountSnapshot)=>!valid(s)||!s.reviewedAt)||(d.current!==null&&!valid(d.current)))throw new Error("Invalid local count");
  return d;
}
export function countHash(s:CountSnapshot){let h=2166136261;for(const c of JSON.stringify([s.at,s.products,s.lines,s.reviewedAt]))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0).toString(16);}
export function reviewed(d:CountDraft,at:number):CountDraft{
  if(!d.current||d.current.reviewedAt||!reviewable(d.current))throw new Error("Count incomplete");
  const current=structuredClone({...d.current,reviewedAt:at});current.hash=countHash(current);
  return {current,history:[...d.history,current]};
}
export function countCsv(s:CountSnapshot,branch="",shift=""){
  const cell=(v:unknown)=>{let text=String(v??"");if(/^[\s\u0000-\u001f]*[=+\-@]/.test(text)||/^[\t\r\n]/.test(text))text="'"+text;return `"${text.replaceAll('"','""')}"`;};
  return [["Branch","Shift","SKU","Product","Physical baseline","Count","Difference","Reason","Baseline UTC","Reviewed UTC","Local reference","Status"],...s.products.map(p=>[branch,shift,p.id,p.name[0],p.physical,s.lines[p.id]?.quantity??"",validCount(s.lines[p.id]?.quantity??"")?Number(s.lines[p.id].quantity)-p.physical:"",s.lines[p.id]?.reason??"",new Date(s.at).toISOString(),s.reviewedAt?new Date(s.reviewedAt).toISOString():"",s.hash??"","Local only; not sent to manager"])].map(row=>row.map(cell).join(",")).join("\r\n");
}
export function clearStaffCounts(){storageEpoch++;memory.clear();try{for(const key of Object.keys(sessionStorage))if(key.startsWith(countPrefix))sessionStorage.removeItem(key);}catch{/* Storage-unavailable drafts are memory-only. */}}

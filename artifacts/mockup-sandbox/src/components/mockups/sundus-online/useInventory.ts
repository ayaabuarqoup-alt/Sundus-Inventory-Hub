import {useRef,useState} from 'react';
import {initialInventory,validQuantity,expiry,products,type Draft,type Reservation} from './data';
export function useInventory(){
 const [inventory,setInventory]=useState(initialInventory);
 const inventoryRef=useRef(inventory);
 const [records,setRecords]=useState<Reservation[]>([]);
 const committed=useRef(new Map<string,Reservation>());
 const commit=(draft:Draft,token:string,offline:boolean,scenario:string):{record?:Reservation;error?:string}=>{
  if(committed.current.has(token)) return {record:committed.current.get(token)};
  if(offline||!navigator.onLine)return {error:'offline'};
  if(scenario==='error')return {error:'error'};
  const item=inventoryRef.current.find(i=>i.product===draft.product&&i.store===draft.store);
  if(scenario==='conflict')return {error:'conflict'};
  if(!item||!validQuantity(draft.qty,item.available))return {error:'quantity'};
  if(!draft.name.trim()||!draft.contact.trim())return {error:'customer'};
  const created=Date.now();
  // Draft updates are immutable; retain the submitted snapshot identity for clearing completed drafts.
  const record:Reservation={id:`SS-${created.toString(36).toUpperCase()}-${committed.current.size+1}`,draft,created,expires:expiry(created),total:products[draft.product].price*Number(draft.qty)};
  const next=inventoryRef.current.map(i=>i===item?{...i,available:i.available-Number(draft.qty),reserved:i.reserved+Number(draft.qty)}:i);
  inventoryRef.current=next;committed.current.set(token,record);setInventory(next);setRecords(r=>[...r,record]);return {record};
 };
 return {inventory,records,commit};
}

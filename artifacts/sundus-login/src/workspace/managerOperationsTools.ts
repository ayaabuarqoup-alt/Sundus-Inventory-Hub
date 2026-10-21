import { inventoryFor, type State } from "./workflow";
import { ownerData } from "./ownerLogic";
import { calendarDay } from "./managerInventoryTools";
export function matchesResearchProduct(product:{name:readonly string[];sku:string;category:readonly string[]},filter:{search:string;category:string;minimum:string;low:boolean},quantity:number|undefined) {
  if(quantity===undefined || (filter.minimum!==""&&!/^\d{1,6}$/.test(filter.minimum))) return false;
  return `${product.name.join(" ")} ${product.sku}`.toLowerCase().includes(filter.search.toLowerCase())&&(!filter.category||product.category[0]===filter.category)&&(filter.minimum===""||quantity>=Number(filter.minimum))&&(!filter.low||quantity<=2);
}
export function periodRange(value:string,mode:"day"|"month"|"year") {
  const date=new Date(`${value}T12:00:00`);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(date.getTime())||calendarDay(date.getTime())!==value)return null;
  const y=date.getFullYear(),m=date.getMonth();
  return mode==="day"?[value,value]:mode==="month"?[calendarDay(new Date(y,m,1).getTime()),calendarDay(new Date(y,m+1,0).getTime())]:[`${y}-01-01`,`${y}-12-31`];
}
export function incomingOrders(state:State,scope:number|undefined) {
  const inventory=inventoryFor(state);
  return state.records.filter(r=>r.draft.store===scope&&!r.historical&&["Reserved","Confirmed","Preparing"].includes(r.status)).map(r=>{
    const stock=inventory.find(i=>i.store===scope&&i.product===r.draft.product);
    return {record:r,known:!!stock,shortage:!!stock&&stock.available<0,low:!!stock&&stock.available>=0&&stock.available<=2};
  });
}
export function exchangeError(state:State,scope:number|undefined,destination:number,product:number,quantity:string) {
  const data=ownerData(state);
  if(scope===undefined||destination===scope||!data.stores.some(s=>s.id===destination&&s.active))return "destination";
  const row=inventoryFor(state).find(i=>i.store===scope&&i.product===product);
  if(!row||!data.products[product]?.active)return "product";
  if(!/^\d{1,6}$/.test(quantity)||Number(quantity)<1||Number(quantity)>row.available)return "quantity";
  return "";
}
export type StagedProduct={id:string;name:string;category:string;price:string;code:string};
export type CatalogOverlay={products:StagedProduct[];hidden:string[]};
export function productDraftValid(p:StagedProduct) {
  return p.name.trim().length>=2&&p.name.trim().length<=100&&p.category.trim().length>0&&p.category.length<=80&&/^\d{1,7}(\.\d{1,2})?$/.test(p.price)&&Number(p.price)>=0&&p.code.length<=40;
}
export function stageProduct(previous:CatalogOverlay,p:StagedProduct):CatalogOverlay {
  return {...previous,products:[...previous.products.filter(x=>x.id!==p.id),{...p,name:p.name.trim(),category:p.category.trim(),code:p.code.trim()}]};
}
export function hideProduct(previous:CatalogOverlay,id:string):CatalogOverlay {return {...previous,hidden:[...new Set([...previous.hidden,id])]};}

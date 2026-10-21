import {useEffect,useRef,useState} from "react";
import {ArrowUpRight,Check,CheckCheck,ChevronDown,MapPin,Package,Search,ShieldCheck} from "lucide-react";
import {Modal,products,stores,useS} from "./_shared";

// Frontend preview context only; no signed-in identity or backend stock is changed.
export function ManagerOrderActions(){
 const {t,ar,state,role,notify}=useS();
 const [currentStore]=useState(()=>{
  const params=new URLSearchParams(location.search);
  const raw=params.get("store_id")??params.get("store");
  const value=raw===null?0:Number(raw);
  return Number.isInteger(value)&&value>=0&&value<stores.length?value:0;
 });
 const [orders,setOrders]=useState([
  {id:"SD-2418",product:0,qty:1,customer:["Customer A · demo","زبون أ · تجربة"],approved:false,destination:null as number|null},
  {id:"SD-2417",product:2,qty:2,customer:["Customer B · demo","زبون ب · تجربة"],approved:false,destination:null as number|null},
  {id:"SD-2416",product:3,qty:3,customer:["Customer C · demo","زبون ج · تجربة"],approved:false,destination:null as number|null},
 ]);
 const [search,setSearch]=useState(""),[open,setOpen]=useState<string|null>(null);
 const [transfer,setTransfer]=useState<{id:string;destination:number}|null>(null);
 const menuArea=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement|null>(null);
 const destinations=stores.map((store,id)=>({store,id})).filter(({id})=>id!==currentStore);
 const blocked=state==="offline"||role!=="store_manager";
 useEffect(()=>{
  if(!open)return;
  const close=(event:PointerEvent)=>{if(!menuArea.current?.contains(event.target as Node))setOpen(null)};
  const key=(event:KeyboardEvent)=>{
   if(event.key==="Escape"){setOpen(null);trigger.current?.focus()}
   if(event.key==="ArrowDown"||event.key==="ArrowUp"){
    const items=Array.from(menuArea.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')??[]);
    const index=items.indexOf(document.activeElement as HTMLButtonElement);
    if(items.length){event.preventDefault();items[(index+(event.key==="ArrowDown"?1:-1)+items.length)%items.length].focus()}
   }
  };
  document.addEventListener("pointerdown",close);document.addEventListener("keydown",key);
  menuArea.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",key)};
 },[open]);
 const visible=orders.filter(o=>(o.id+products[o.product][0]+products[o.product][1]+o.customer.join(" ")).toLowerCase().includes(search.toLowerCase()));
 if(role!=="store_manager")return null;
 return <section className="space-y-6 pb-52">
  <div className="flex flex-wrap items-center justify-between gap-4 rounded-[24px] bg-[#e4e8d8] p-5 sm:p-7">
   <div><div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#596244]"><ShieldCheck size={16}/>{t("Branch workspace","مساحة عمل الفرع")}</div>
   <h2>{stores[currentStore][ar?1:0]} · {t("Orders to review","طلبات للمراجعة")}</h2>
   <p className="mt-2 max-w-xl text-sm text-[#6b6c5d]">{t("Approve here, or choose another branch. One clear next step.","وافق هنا، أو اختر فرعاً آخر. خطوة تالية واضحة.")}</p></div>
   <span className="inline-flex items-center gap-2 rounded-full bg-[#f8f7ef] px-4 py-3 text-sm font-bold"><MapPin size={16}/>{stores[currentStore][ar?1:0]}</span>
  </div>
  <div className="flex flex-wrap items-center justify-between gap-4">
   <div><h3>{t("Local orders","طلبات الفرع")}</h3><p className="text-sm text-[#767466]">{t("Your branch only · sample data","فرعك فقط · بيانات تجريبية")}</p></div>
   <label className="!m-0 !flex w-full items-center gap-2 rounded-2xl border border-[#deddd2] bg-[#faf9f4] px-4 sm:max-w-sm"><Search size={18} className="shrink-0"/><input className="!min-w-0 !border-0 !bg-transparent !px-0" aria-label={t("Search local orders","بحث طلبات الفرع")} placeholder={t("Order number, customer or product","رقم الطلب أو الزبون أو الصنف")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
  </div>
  <div className="grid items-start gap-5 lg:grid-cols-2">
   {visible.map(o=><article key={o.id} className="relative min-w-0 rounded-[24px] border border-[#dfdfd2] bg-[#faf9f4] p-5 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><span className="font-mono text-xs font-bold text-[#777366]">{o.id}</span>
    <span role="status" className={`rounded-full px-3 py-1.5 text-xs font-bold ${o.destination!==null?"bg-[#e2ecf3] text-[#3e6278]":o.approved?"bg-[#e1eddf] text-[#426649]":"bg-[#f2e8cf] text-[#82632d]"}`}>{o.destination!==null?t("Transferred · preview","محوّل · معاينة"):o.approved?t("Approved · preview","موافق عليه · معاينة"):t("Awaiting approval","بانتظار الموافقة")}</span></div>
    <div className="my-6 flex items-start gap-4"><span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#eceee1] text-[#626c4a]"><Package size={23}/></span><div className="min-w-0"><h3 className="!text-lg !leading-snug">{products[o.product][ar?1:0]}</h3><p className="mt-1 text-sm text-[#777366]">{o.customer[ar?1:0]} · {o.qty} {t("items","قطع")}</p></div></div>
    <div className="mb-5 flex items-center gap-2 border-t border-[#e8e6dd] pt-4 text-sm text-[#777366]"><MapPin size={15}/>{stores[currentStore][ar?1:0]}{o.destination!==null&&<><ArrowUpRight size={15}/>{stores[o.destination][ar?1:0]}</>}</div>
    <div className="grid gap-3 sm:grid-cols-2">
     <button className="!min-h-12 !justify-center !rounded-2xl !border-[#cedfcb] !bg-[#e3eddf] !px-3 !text-sm !text-[#375f40] disabled:opacity-60" disabled={blocked||o.approved||o.destination!==null} onClick={()=>{if(blocked||o.approved||o.destination!==null)return;setOpen(null);setOrders(list=>list.map(row=>row.id===o.id?{...row,approved:true}:row));notify(t("Local approval simulated. No actual order or stock changed.","تمت محاكاة الموافقة المحلية. لم يتغير طلب أو مخزون فعلي."))}}>{o.approved?<CheckCheck size={17}/>:<Check size={17}/>} {t("Approve Local Order","الموافقة على الطلب المحلي")}</button>
     <div className="relative min-w-0" ref={open===o.id?menuArea:undefined}>
      <button className="!min-h-12 !w-full !justify-center !rounded-2xl !border-[#ccdde8] !bg-[#e4edf4] !px-3 !text-sm !text-[#3d647d] disabled:opacity-60" aria-haspopup="menu" aria-expanded={open===o.id} aria-controls={open===o.id?`transfer-${o.id}`:undefined} disabled={blocked||o.approved||o.destination!==null} onClick={e=>{trigger.current=e.currentTarget;setOpen(open===o.id?null:o.id)}}><ArrowUpRight size={17}/>{t("Transfer Order","تحويل الطلب لفرع آخر")}<ChevronDown size={15}/></button>
      {open===o.id&&<div id={`transfer-${o.id}`} role="menu" aria-label={t("Destination branch","الفرع المستلم")} className="absolute inset-x-0 top-full z-50 mt-2 rounded-2xl border border-[#d8e2e8] bg-[#f8faf9] p-2 shadow-lg shadow-[#344d6020]">
       <div className="px-3 py-2 text-xs font-bold text-[#70808b]">{t("CHOOSE A DESTINATION","اختر الفرع المستلم")}</div>
       {destinations.map(({store,id})=><button role="menuitem" key={id} className="!min-h-12 !w-full !justify-start !rounded-xl !border-0 !bg-transparent !px-3 !text-[#3d647d] hover:!bg-[#e4edf4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#426740]" onClick={()=>{setTransfer({id:o.id,destination:id});setOpen(null)}}><MapPin size={16}/>{store[ar?1:0]}</button>)}
      </div>}
     </div>
    </div>
   </article>)}
  </div>
  {!visible.length&&<div className="rounded-3xl border border-dashed border-[#cecfbe] p-10 text-center"><Search size={30} className="mx-auto mb-3 text-[#69714d]"/><h3>{t("No matching orders","لا توجد طلبات مطابقة")}</h3><button className="mt-4" onClick={()=>setSearch("")}>{t("Clear search","مسح البحث")}</button></div>}
  <p className="flex items-start gap-2 text-xs leading-relaxed text-[#777366]"><ShieldCheck size={16} className="shrink-0"/>{t("Frontend preview only. Branch context comes from the demo URL, not real authentication. Approvals and transfers reset on reload; stock and actual reservations are unchanged.","معاينة واجهة فقط. يؤخذ الفرع من رابط التجربة وليس من تسجيل دخول حقيقي. تُصفّر الموافقات والتحويلات عند إعادة التحميل؛ لا يتغيّر المخزون أو الحجز الفعلي.")}</p>
  {transfer&&<Modal title={t("Transfer this order?","تحويل هذا الطلب؟")} onClose={()=>setTransfer(null)}><div className="my-5 space-y-3"><p>{transfer.id}</p><p className="font-bold">{stores[currentStore][ar?1:0]} → {stores[transfer.destination][ar?1:0]}</p><p className="text-sm text-[#777366]">{t("This simulates a branch transfer in this card only. No stock moves and no real message is sent.","تُحاكي هذه الخطوة تحويل الفرع في البطاقة فقط. لا ينتقل مخزون ولا تُرسل رسالة فعلية.")}</p></div><div className="flex flex-wrap gap-3"><button onClick={()=>setTransfer(null)}>{t("Cancel","إلغاء")}</button><button className="primary" disabled={blocked} onClick={()=>{if(blocked||transfer.destination===currentStore)return;setOrders(list=>list.map(row=>row.id===transfer.id&&!row.approved&&row.destination===null?{...row,destination:transfer.destination}:row));setTransfer(null);notify(t("Transfer simulated in this preview only.","تمت محاكاة التحويل في هذه المعاينة فقط."))}}>{t("Confirm transfer · preview","تأكيد التحويل · معاينة")}</button></div></Modal>}
 </section>;
}

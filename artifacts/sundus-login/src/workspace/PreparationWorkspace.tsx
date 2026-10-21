import { useEffect,useRef,useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Clock,Package,PackageCheck,Truck,ArrowLeft,Phone,AlertTriangle,Search } from "lucide-react";
import { useSundusPreparation,useSundusPreparationCommand,getSundusPreparationQueryKey,getSundusWorkspaceQueryKey,type PreparationOrder,type PreparationCommand } from "@workspace/api-client-react";
import { preparationKey,draftFromOrder,draftChanged,issueNoteMissing,phoneHref,preparationDay,canFinalize,type PrepDraft } from "./preparationTools";
import type { OwnerProps } from "./OwnerUI";
import "./PreparationWorkspace.css";

const labels:Record<string,[string,string]>={
  Pending:["Pending","بانتظار التجهيز"],Preparing:["Preparing","قيد التجهيز"],Prepared:["Prepared","مجهّز"],
  "Needs attention":["Needs attention","يحتاج متابعة"],"Awaiting confirmation":["Awaiting confirmation","بانتظار التأكيد"],
  Ready:["Ready for handover","جاهز للتسليم"],Completed:["Handed over","تم التسليم"],Closed:["Closed","مغلق"],
  Reserved:["Reserved","محجوز"],Confirmed:["Confirmed","مؤكد"],Sent:["Handed over","تم التسليم"],
  Cancelled:["Cancelled","ملغى"],Expired:["Expired","منتهي"],Mixed:["Mixed statuses","حالات متعددة"],
  start:["Preparation started","بدأ التجهيز"],save:["Progress saved","حُفظ التقدم"],ready:["Marked ready — not handed over","جاهز — لم يُسلّم"],handover:["Handover recorded","سُجل التسليم"],
};
function ConfirmPreparation({kind,t,busy,close,confirm}:{kind:"ready"|"handover";t:OwnerProps["t"];busy:boolean;close:()=>void;confirm:()=>void}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const before=document.activeElement as HTMLElement;ref.current?.showModal();return()=>before?.focus();},[]);
  return <dialog className="prep-confirm" ref={ref} aria-label={t("Confirm preparation action","تأكيد إجراء التجهيز")} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <h2>{kind==="ready"?t("All quantities checked and packed?","هل فُحصت كل الكميات وجُهزت؟"):t("Confirm actual handover","تأكيد التسليم الفعلي")}</h2>
    <p>{kind==="ready"?t("Ready is preparation only. It does not charge, dispatch, or complete the order, and does not deduct stock.","الجاهزية للتجهيز فقط. لا تسجل دفعاً أو شحناً أو اكتمال الطلب، ولا تخصم المخزون."):
      t("Only confirm after the complete branch portion is physically handed over. This records Sent and consumes its reserved stock once.","أكد فقط بعد التسليم الفعلي لجميع أصناف حصة الفرع. يُسجل الإرسال ويُخصم المخزون المحجوز مرة واحدة.")}</p>
    <div className="row"><button disabled={busy} onClick={close}>{t("Back","رجوع")}</button><button className="primary" disabled={busy} onClick={confirm}>{busy?t("Saving…","جارٍ الحفظ…"):t("Confirm","تأكيد")}</button></div>
  </dialog>;
}
export function PreparationWorkspace(p:OwnerProps){
  const {actor,ar,t,scope}=p,cache=useQueryClient();
  const mutation=useSundusPreparationCommand();
  const queryKey=[...getSundusPreparationQueryKey(),actor,scope];
  const query=useSundusPreparation(undefined,{query:{queryKey,refetchInterval:mutation.isPending?false:5000,refetchOnWindowFocus:true,retry:false}});
  const [stage,setStage]=useState("open"),[search,setSearch]=useState(""),[status,setStatus]=useState(""),[prep,setPrep]=useState(""),[date,setDate]=useState("");
  const [selected,setSelected]=useState(""),[base,setBase]=useState<PreparationOrder|null>(null),[lines,setLines]=useState<PrepDraft>([]);
  const [error,setError]=useState(""),[success,setSuccess]=useState(""),[confirm,setConfirm]=useState<"ready"|"handover"|null>(null);
  const [attempt,setAttempt]=useState<PreparationCommand|null>(null),[unknown,setUnknown]=useState(false);
  const inFlight=useRef(false);
  const orders=(query.data?.orders??[]).filter(o=>scope===undefined||o.storeIndex===scope);
  const latest=orders.find(o=>preparationKey(o)===selected);
  const dirty=!!base&&draftChanged(base,lines);
  const stale=!!base&&!!latest&&latest.version!==base.version;
  const removed=!!base&&!latest&&!query.isLoading&&!query.isError;
  const frozen=mutation.isPending||unknown||inFlight.current;
  const readOnly=!base||base.terminal||base.lines.some(l=>l.orderStatus!=="Preparing")||frozen||stale||removed||query.isError;
  const label=(value:string)=>labels[value]?t(...labels[value]):value;
  const missing=t("Not supplied","غير متوفر");
  const money=(cents:number|null)=>cents===null?missing:new Intl.NumberFormat(ar?"ar-PS":"en-GB",{style:"currency",currency:"ILS"}).format(cents/100);
  const stamp=(value:string|number)=>new Date(value).toLocaleString(ar?"ar-PS":"en-GB",{timeZone:"Asia/Hebron"});
  useEffect(()=>{
    if(latest&&!dirty&&!unknown&&!mutation.isPending&&latest.version!==base?.version){setBase(latest);setLines(draftFromOrder(latest));}
  },[latest?.version,dirty,unknown,mutation.isPending,base?.version]);
  useEffect(()=>{
    if(!dirty&&!unknown)return;
    const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue="";};
    window.addEventListener("beforeunload",guard);return()=>window.removeEventListener("beforeunload",guard);
  },[dirty,unknown]);
  function choose(order:PreparationOrder){
    if(unknown){setError(t("Resolve the pending request before changing orders.","عالج الطلب المعلق قبل تغيير الطلب."));return;}
    if(dirty&&!window.confirm(t("Discard unsaved checklist changes?","هل تريد تجاهل تغييرات القائمة غير المحفوظة؟")))return;
    setSelected(preparationKey(order));setBase(order);setLines(draftFromOrder(order));setError("");setSuccess("");setAttempt(null);
  }
  function reloadLatest(){
    if(!latest)return;
    if(dirty&&!window.confirm(t("Replace your unsaved checklist with the latest saved version?","هل تريد استبدال تغييراتك غير المحفوظة بأحدث نسخة محفوظة؟")))return;
    setBase(latest);setLines(draftFromOrder(latest));setError("");setAttempt(null);setUnknown(false);
  }
  async function send(action:PreparationCommand["action"],retry=false){
    if(!base||inFlight.current)return;
    if(action==="save"&&issueNoteMissing(lines)){setError(t("Describe every product marked Needs attention.","صف المشكلة لكل صنف يحتاج متابعة."));return;}
    const command=retry&&attempt?attempt:{requestId:crypto.randomUUID(),orderId:base.id,storeId:base.storeId,version:base.version,action,...(action==="save"?{lines}: {})};
    inFlight.current=true;setAttempt(command);setError("");setSuccess("");
    try{
      await cache.cancelQueries({queryKey});
      const response=await mutation.mutateAsync({data:command});
      cache.setQueryData(queryKey,(old:{orders:PreparationOrder[];timezone:string}|undefined)=>old?{...old,orders:old.orders.map(o=>preparationKey(o)===preparationKey(response.order)?response.order:o)}:old);
      setBase(response.order);setLines(draftFromOrder(response.order));setUnknown(false);setAttempt(null);setConfirm(null);
      setSuccess(response.replayed?t("Previous request was already saved. Current order loaded.","حُفظ الطلب السابق بالفعل. عُرضت الحالة الحالية."):t("Saved in the database.","حُفظ في قاعدة البيانات."));
      void cache.invalidateQueries({queryKey:getSundusWorkspaceQueryKey()});
      void cache.invalidateQueries({queryKey:getSundusPreparationQueryKey()});
    }catch(e){
      const failure=e as {status?:number;data?:{error?:string;order?:PreparationOrder}};
      if(failure.status&&failure.status>=400&&failure.status<500&&![408,429].includes(failure.status)&&failure.data?.error!=="IDEMPOTENCY_CONFLICT"){
        setUnknown(false);setAttempt(null);setConfirm(null);
        const current=failure.data?.order;
        if(current)cache.setQueryData(queryKey,(old:{orders:PreparationOrder[];timezone:string}|undefined)=>old?{...old,orders:old.orders.map(o=>preparationKey(o)===preparationKey(current)?current:o)}:old);
        const code=failure.data?.error;
        setError(code==="STALE_PREPARATION"?t("Another change was saved. Your unsaved checklist is retained; compare and reload explicitly.","حُفظ تغيير آخر. بقيت قائمتك غير المحفوظة؛ قارن ثم أعد تحميل النسخة صراحةً."):
          code==="ALLOCATED_STOCK_SHORTAGE"?t("Held demand exceeds physical stock. Report the issue; ready/handover is blocked.","المحجوز يتجاوز المخزون الفعلي. أبلغ عن المشكلة؛ الجاهزية والتسليم محظوران."):
          code==="ISSUE_NOTE_REQUIRED"?t("An issue note is required.","ملاحظة المشكلة مطلوبة."):
          t("Action rejected. Your changes were not saved. Check current status, approval, and stock; reload before trying again.","رُفض الإجراء ولم تُحفظ تغييراتك. تحقق من الحالة والموافقة والمخزون؛ أعد التحميل قبل المحاولة."));
        void query.refetch();
      }else{
        setUnknown(true);setConfirm(null);
        setError(t("Save outcome unknown. Keep your changes here and retry the same request; no success has been assumed.","نتيجة الحفظ غير معروفة. احتفظ بتغييراتك هنا وأعد نفس الطلب؛ لم يُفترض النجاح."));
      }
    }finally{inFlight.current=false;}
  }
  const stageOf=(o:PreparationOrder)=>o.terminal?"closed":o.prepStatus==="Ready"?"ready":"open";
  const priority=(o:PreparationOrder)=>o.shortage||o.prepStatus==="Needs attention"?0:o.prepStatus==="Preparing"?1:o.prepStatus==="Pending"?2:o.prepStatus==="Awaiting confirmation"?3:4;
  const visible=orders.filter(o=>(stage==="all"||stageOf(o)===stage)&&(!status||o.orderStatus===status)&&(!prep||o.prepStatus===prep)&&(!date||preparationDay(o.created)===date)&&`${o.id} ${o.customer.name??""}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>priority(a)-priority(b)||a.created.localeCompare(b.created));
  return <div className="preparation-workspace" dir={ar?"rtl":"ltr"}>
    <section className="prep-heading"><PackageCheck size={32}/><div><h2>{t("Online Orders / Orders to Prepare","الطلبات الإلكترونية / طلبات التجهيز")}</h2><p>{t("Find it. Check every quantity. Pack it with care.","اعثر عليها. تحقق من كل كمية. غلّفها بعناية.")}</p></div></section>
    <p className="prep-note">{t("Assigned branch portions only · Ready is not payment, shipment or completion. Issues are recorded in shared activity; no external messages are sent.","حصص فرعك فقط · الجاهزية ليست دفعاً أو شحناً أو اكتمالاً. تُسجل المشكلات في النشاط المشترك؛ لا تُرسل رسائل خارجية.")}</p>
    {query.isLoading&&<p role="status">{t("Loading assigned orders…","جارٍ تحميل طلبات الفرع…")}</p>}
    {query.isError&&<div className="prep-alert" role="alert">{t("Unable to refresh orders. Unsaved changes are retained.","تعذر تحديث الطلبات. بقيت التغييرات غير المحفوظة.")}<button onClick={()=>void query.refetch()}>{t("Retry","إعادة المحاولة")}</button></div>}
    {error&&<p className="prep-alert" role="alert">{error}</p>}{success&&<p className="prep-success" role="status">{success}</p>}
    {unknown&&attempt&&<button className="primary" disabled={mutation.isPending} onClick={()=>void send(attempt.action,true)}>{t("Retry same request","إعادة نفس الطلب")}</button>}
    {!base?<><div className="prep-stages">{[["open","Needs preparation","بحاجة للتجهيز",Clock],["ready","Ready for handover","جاهز للتسليم",Truck],["closed","Completed / closed","مكتمل / مغلق",PackageCheck]].map(([key,en,arabic,Icon])=>{
      const Glyph=Icon as typeof Clock;return <button key={key as string} className={stage===key?"active":""} onClick={()=>setStage(key as string)} aria-pressed={stage===key}><Glyph size={23}/><span>{t(en as string,arabic as string)}</span><strong>{orders.filter(o=>stageOf(o)===key).length}</strong></button>;
    })}</div><div className="prep-filters"><label><Search size={16}/><input aria-label={t("Search orders","البحث في الطلبات")} value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("Order number or customer name","رقم الطلب أو اسم الزبون")}/></label>
      <label>{t("Order status","حالة الطلب")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("All","الكل")}</option>{[...new Set(orders.map(o=>o.orderStatus))].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label>{t("Preparation status","حالة التجهيز")}<select value={prep} onChange={e=>setPrep(e.target.value)}><option value="">{t("All","الكل")}</option>{[...new Set(orders.map(o=>o.prepStatus))].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
      <label>{t("Order date · Asia/Hebron","تاريخ الطلب · Asia/Hebron")}<input type="date" value={date} onChange={e=>setDate(e.target.value)}/></label><button onClick={()=>{setStage("all");setSearch("");setStatus("");setPrep("");setDate("");}}>{t("Show all / clear filters","عرض الكل / مسح المرشحات")}</button>
    </div>
    {!query.isLoading&&!visible.length&&<div className="prep-empty"><PackageCheck size={35}/><h3>{t("No orders match this selection.","لا طلبات مطابقة لهذا الاختيار.")}</h3></div>}
    <div className="prep-list">{visible.map(o=><article className={`prep-card ${o.shortage?"attention":stageOf(o)}`} key={preparationKey(o)}><div className="prep-card-title"><bdi>{o.id}</bdi><span className="prep-badge">{label(o.prepStatus)}</span></div><h3>{o.customer.name??missing}</h3><p>{o.customer.contact??missing}</p><small>{o.branch[ar?1:0]} · {stamp(o.created)}</small>
      <div className="prep-card-counts"><strong>{o.productCount} {t("product types","أنواع أصناف")}</strong><strong>{o.units} {t("total units","وحدات إجمالاً")}</strong></div>
      <p>{t("Order status","حالة الطلب")}: {label(o.orderStatus)} · {t("Recorded merchandise subtotal","مجموع الأصناف المسجل")}: {money(o.subtotalCents)}</p>
      {o.customer.city&&<p>{t("City / area","المدينة / المنطقة")}: {o.customer.city}</p>}
      {(o.shortage||o.invalidated)&&<p className="prep-warning">{o.shortage?t("Allocated stock shortage — needs attention","عجز في المخزون المحجوز — يحتاج متابعة"):t("Order changed — recheck every quantity","تغيّر الطلب — أعد فحص كل كمية")}</p>}
      <button className="primary" onClick={()=>choose(o)}>{t("Open preparation","فتح التجهيز")}</button></article>)}</div></>:
    <section className="prep-detail">
      <button disabled={frozen} onClick={()=>{if(dirty&&!window.confirm(t("Discard unsaved changes?","تجاهل التغييرات غير المحفوظة؟")))return;setBase(null);setSelected("");setLines([]);setError("");setSuccess("");}}><ArrowLeft size={16}/>{t("Back to orders","العودة للطلبات")}</button>
      <div className="prep-card-title"><h2><bdi>{base.id}</bdi></h2><span className="prep-badge">{label(base.prepStatus)}</span></div>
      <p>{base.branch[ar?1:0]} · {stamp(base.created)} · Asia/Hebron · {label(base.orderStatus)}</p>
      {(stale||removed)&&<div className="prep-alert" role="alert">{t("The saved order changed. Your local checklist has NOT been overwritten. Reload the latest version before saving.","تغيّر الطلب المحفوظ. لم تُستبدل قائمتك المحلية. أعد تحميل أحدث نسخة قبل الحفظ.")}{latest&&<button disabled={frozen} onClick={reloadLatest}>{t("Discard draft and load latest","تجاهل المسودة وتحميل الأحدث")}</button>}</div>}
      {stale&&latest&&<details className="prep-history"><summary>{t("Compare latest saved checklist","مقارنة أحدث قائمة محفوظة")}</summary>{latest.lines.map(line=><p key={line.id}>{line.name[ar?1:0]} · {line.quantity} {t("units","وحدات")} · {label(line.status)}<br/>{line.note||t("No note recorded","لا توجد ملاحظة")}</p>)}</details>}
      {base.invalidated&&<p className="prep-alert">{t("Order contents or lifecycle changed since the last checklist. Previous Prepared/Ready marks are invalid. Recheck all current lines.","تغيّرت محتويات الطلب أو حالته. علامات التجهيز والجاهزية السابقة غير صالحة. أعد فحص جميع الأسطر الحالية.")}</p>}
      {(latest??base).shortage&&<p className="prep-alert"><AlertTriangle size={18}/>{t("Total active holds exceed physical branch stock. Do not reassign or change quantities here. Record an issue for the online team/Owner.","إجمالي الحجوزات الفعالة يتجاوز مخزون الفرع الفعلي. لا تغيّر الفرع أو الكميات هنا. سجل مشكلة للفريق الإلكتروني/المالك.")}</p>}
      {base.approvalMissing&&<p className="prep-alert">{t("Customer approval for reduced quantities is missing. Ask the online team to resolve it.","موافقة الزبون على الكميات المخفضة غير مسجلة. اطلب من الفريق الإلكتروني معالجتها.")}</p>}
      <section className="prep-customer"><h3>{t("Customer & fulfillment information","معلومات الزبون والتنفيذ")}</h3><dl>
        {[[t("Full name","الاسم الكامل"),base.customer.name],[t("Phone / contact","الهاتف / التواصل"),base.customer.contact],[t("Customer handle","معرف الزبون"),base.customer.handle],[t("Delivery address","عنوان التسليم"),base.customer.address],[t("City / area (not a street address)","المدينة / المنطقة (ليست عنواناً تفصيلياً)"),base.customer.city],[t("Customer instructions","تعليمات الزبون"),base.customer.instructions],[t("Customer message","رسالة الزبون"),base.customer.message],[t("Recorded source / conversation","المصدر / المحادثة المسجلة"),base.customer.source]].map(([key,value])=><div key={key!}><dt>{key}</dt><dd>{value||missing}</dd></div>)}
      </dl>{phoneHref(base.customer.contact)&&<a className="prep-call" href={phoneHref(base.customer.contact)!}><Phone size={16}/>{t("Call customer","الاتصال بالزبون")}</a>}</section>
      <div className="prep-progress"><strong>{lines.filter(l=>l.status==="Prepared").length} / {lines.length} {t("product lines prepared","أسطر أصناف مجهّزة")}</strong><span>{base.productCount} {t("product types","أنواع أصناف")} · {base.units} {t("total units","وحدات إجمالاً")}</span>{dirty&&<b>{t("Unsaved changes","تغييرات غير محفوظة")}</b>}</div>
      {base.lines.map(line=>{const draft=lines.find(l=>l.id===line.id)!;return <article className="prep-product" key={line.id}><div className="prep-product-placeholder"><Package size={28}/><small>{t("No image supplied","لا توجد صورة")}</small></div><div className="prep-product-body"><small>{line.code} · <bdi>{line.id}</bdi></small><h3>{line.name[ar?1:0]}</h3><p>{t("Unit price","سعر الوحدة")}: {money(line.unitCents)} · {t("Line total","مجموع السطر")}: {money(line.lineCents)}</p><p>{t("Variants / attributes","المقاسات / الخصائص")}: {missing}</p><p>{t("Product instructions","تعليمات الصنف")}: {line.instructions??missing}</p>
        <label>{t("Preparation status","حالة التجهيز")}<select aria-label={`${t("Status","الحالة")} ${line.name[ar?1:0]}`} disabled={readOnly} value={draft.status} onChange={e=>setLines(old=>old.map(l=>l.id===line.id?{...l,status:e.target.value as typeof l.status}:l))}>{["Pending","Preparing","Prepared","Needs attention"].map(s=><option key={s} value={s}>{label(s)}</option>)}</select></label>
        <label>{t("Issue / preparation note","مشكلة / ملاحظة تجهيز")}<textarea aria-label={`${t("Note","ملاحظة")} ${line.name[ar?1:0]}`} readOnly={readOnly} value={draft.note} maxLength={2000} required={draft.status==="Needs attention"} onChange={e=>setLines(old=>old.map(l=>l.id===line.id?{...l,note:e.target.value}:l))}/></label>
      </div><div className="prep-quantity"><small>{t("QUANTITY","الكمية")}</small><strong>{line.quantity}</strong><span>{t("units","وحدات")}</span></div></article>;})}
      <div className="prep-summary"><p>{t("Recorded merchandise subtotal","مجموع الأصناف المسجل")}: <strong>{money(base.subtotalCents)}</strong></p><p>{t("Discounts","الخصومات")}: {money(base.discountsCents)} · {t("Delivery fees","رسوم التوصيل")}: {money(base.deliveryCents)}</p><p>{t("Final total including fees","المجموع النهائي شاملاً الرسوم")}: {money(base.finalTotalCents)}</p><small>{t("Only stored order prices are shown. Missing fees, attributes and customer fields are not invented.","تُعرض أسعار الطلب المحفوظة فقط. لا تُختلق رسوم أو خصائص أو بيانات زبون مفقودة.")}</small></div>
      {!base.terminal&&<div className="prep-actions">
        {base.lines.some(l=>l.orderStatus==="Confirmed")&&<button className="primary" disabled={frozen||stale||removed||query.isError||base.approvalMissing||base.lines.some(l=>l.orderStatus==="Reserved")} onClick={()=>void send("start")}>{t("Start preparation","بدء التجهيز")}</button>}
        {base.lines.some(l=>l.orderStatus==="Reserved")&&<p>{t("Awaiting online-team confirmation. Preparation cannot start yet.","بانتظار تأكيد الفريق الإلكتروني. لا يمكن بدء التجهيز بعد.")}</p>}
        {base.lines.every(l=>l.orderStatus==="Preparing")&&<><button className="primary" disabled={readOnly||!dirty||issueNoteMissing(lines)} onClick={()=>void send("save")}>{mutation.isPending?t("Saving…","جارٍ الحفظ…"):t("Save preparation progress","حفظ تقدم التجهيز")}</button>
          <button disabled={readOnly||dirty||!canFinalize(latest??base)||base.prepStatus==="Ready"} onClick={()=>setConfirm("ready")}>{t("Mark ready for handover","جاهز للتسليم")}</button>
          <button disabled={readOnly||dirty||!canFinalize(latest??base)||base.prepStatus!=="Ready"} onClick={()=>setConfirm("handover")}>{t("Record actual handover","تسجيل التسليم الفعلي")}</button></>}
      </div>}
      {base.terminal&&<p className="prep-note">{t("This portion is closed and read-only. No further preparation changes are allowed.","هذه الحصة مغلقة وللقراءة فقط. لا يُسمح بتغييرات تجهيز إضافية.")}</p>}
      <details className="prep-history"><summary>{t("Preparation history","سجل التجهيز")} ({base.history.length})</summary>{!base.history.length&&<p>{t("No preparation updates recorded yet.","لم تُسجل تحديثات تجهيز بعد.")}</p>}{[...base.history].reverse().map(event=><article key={event.id}><strong>{label(event.action)}</strong><p>{event.name} · {stamp(event.time)}</p>{Object.entries(event.after).map(([id,after])=><p key={id}><bdi>{id}</bdi>: {label(event.before[id]?.status??"Pending")} → {label(after.status)}<br/>{t("Before note","الملاحظة السابقة")}: {event.before[id]?.note||"—"}<br/>{t("After note","الملاحظة الجديدة")}: {after.note||"—"}</p>)}</article>)}</details>
    </section>}
    {confirm&&<ConfirmPreparation kind={confirm} t={t} busy={mutation.isPending} close={()=>setConfirm(null)} confirm={()=>void send(confirm)}/>}
  </div>;
}

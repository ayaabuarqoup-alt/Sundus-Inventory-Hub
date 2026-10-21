import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Search,ShoppingBag,Minus,Plus,Trash2,ArrowRight,Package,Check,ShieldCheck,Clock3,ReceiptText } from "lucide-react";
import { useSundusStaffSales,useSundusCompleteStaffSale,getSundusStaffSalesQueryKey,getSundusWorkspaceQueryKey,type StaffProduct,type StaffReceipt,type StaffSaleInput } from "@workspace/api-client-react";
import { reviewSale,saleTotal,definitiveSaleFailure } from "./staffSaleCart";
import type { T } from "./ui";
import "./StaffSales.css";

function SaleDialog({title,close,children}:{title:string;close:()=>void;children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const before=document.activeElement as HTMLElement;ref.current?.showModal();return()=>before?.focus();},[]);
  return <dialog ref={ref} className="staff-sale-dialog" aria-label={title} onCancel={e=>{e.preventDefault();close();}}>
    <div className="staff-sales"><div className="ss-section-heading"><h2>{title}</h2><button aria-label="Close / إغلاق" onClick={close}>×</button></div>{children}</div>
  </dialog>;
}
export function StaffSales({actor,ar,t,active,branchScope}:{actor:string;ar:boolean;t:T;active:boolean;branchScope?:number}){
  const cache=useQueryClient(),storageKey=`sundus-sale:${actor}`;
  const [tab,setTab]=useState("sell"),[search,setSearch]=useState(""),[category,setCategory]=useState(""),[date,setDate]=useState(""),[offset,setOffset]=useState(0);
  const [cart,setCart]=useState<Record<number,number>>({}),[detail,setDetail]=useState<StaffProduct|null>(null),[qty,setQty]=useState("1");
  const [draft,setDraft]=useState<StaffSaleInput|null>(null),[review,setReview]=useState(false),[receipt,setReceipt]=useState<StaffReceipt|null>(null),[error,setError]=useState("");
  const [uncertain,setUncertain]=useState(false);
  const mutation=useSundusCompleteStaffSale();
  const busy=useRef(false);
  const query=useSundusStaffSales({...(tab==="daily"?{date:"today"}:tab==="history"&&date?{date}:{}),offset},
    {query:{queryKey:[...getSundusStaffSalesQueryKey(),actor,branchScope,tab,date,offset],enabled:active,refetchInterval:mutation.isPending?false:5000,retry:false}});
  const data=query.data,catalog=data?.catalog??[],entries=catalog.filter(p=>(cart[p.productId]??0)>0);
  const money=(cents:number)=>new Intl.NumberFormat(ar?"ar-PS":"en-GB",{style:"currency",currency:"ILS",minimumFractionDigits:2}).format(cents/100);
  const time=(value:string)=>new Date(value).toLocaleString(ar?"ar-PS":"en-GB",{timeZone:"Asia/Hebron"});
  const name=(p:StaffProduct)=>p.name[ar?1:0]??p.name[0];
  const locked=uncertain||mutation.isPending;
  const total=entries.reduce((sum,p)=>sum+p.unitCents*cart[p.productId],0),units=entries.reduce((sum,p)=>sum+cart[p.productId],0);
  useEffect(()=>{
    try{
      const pending=sessionStorage.getItem(storageKey);
      if(pending){const saved=JSON.parse(pending) as StaffSaleInput;if(saved.requestId&&Array.isArray(saved.lines)){
        setDraft(saved);setCart(Object.fromEntries(saved.lines.map(l=>[l.productId,l.quantity])));setUncertain(true);setReview(true);
      }}
    }catch{setError(t("Pending request could not be restored. Check sales history before recording this visit again.","تعذر استعادة الطلب المعلق. افحص سجل المبيعات قبل تسجيل الزيارة مرة أخرى."));}
  },[storageKey]);
  function change(p:StaffProduct,next:number){
    if(locked)return;
    if(!Number.isInteger(next)||next<0||next>10000||(next>0&&next>p.available)){setError(t("Quantity exceeds live sellable stock. Review your basket.","الكمية تتجاوز المخزون المتاح للبيع. راجع السلة."));return;}
    setCart(old=>{const copy={...old};if(next)copy[p.productId]=next;else delete copy[p.productId];return copy;});setDraft(null);setError("");
  }
  function openReview(){
    if(uncertain){setReview(true);return;}
    try{setDraft(reviewSale(catalog,cart,crypto.randomUUID()));setError("");setReview(true);}
    catch{setError(t("Stock changed or the basket is empty. Review quantities.","تغيّر المخزون أو السلة فارغة. راجع الكميات."));}
  }
  async function confirm(){
    if(!draft||busy.current)return;
    busy.current=true;setError("");
    // Persist the exact payload BEFORE sending: timeout/reload recovery reuses it.
    try{sessionStorage.setItem(storageKey,JSON.stringify(draft));}catch{
      busy.current=false;setError(t("Browser storage is unavailable. Enable session storage before confirming.","تخزين الجلسة غير متاح. فعّله قبل التأكيد."));return;
    }
    try{
      const result=await mutation.mutateAsync({data:draft});
      sessionStorage.removeItem(storageKey);setUncertain(false);setCart({});setDraft(null);setReview(false);setReceipt(result.receipt);
      await Promise.all([cache.invalidateQueries({queryKey:getSundusWorkspaceQueryKey()}),cache.invalidateQueries({queryKey:getSundusStaffSalesQueryKey()})]);
    }catch(e){
      const failure=e as {status?:number;data?:{error?:string}};
      if(definitiveSaleFailure(failure.status)&&failure.data?.error!=="IDEMPOTENCY_CONFLICT"){
        sessionStorage.removeItem(storageKey);setUncertain(false);setDraft(null);setReview(false);
        const code=failure.data?.error;
        setError(code==="PRICE_CHANGED"?t("Prices changed. No sale was saved. Review the updated prices and confirm again.","تغيّرت الأسعار. لم يُحفظ البيع. راجع الأسعار الجديدة وأكّد من جديد."):
          code==="INSUFFICIENT_STOCK"||code==="PRODUCT_UNAVAILABLE"?t("Stock changed or a product is unavailable. No sale was saved; adjust the basket.","تغيّر المخزون أو الصنف غير متاح. لم يُحفظ البيع؛ عدّل السلة."):
          t("Sale rejected. Your basket is retained. Check permissions and refresh before reviewing again.","رُفض البيع. بقيت السلة. تحقق من الصلاحيات وحدّث البيانات قبل المراجعة."));
        void query.refetch();
      }else{
        setUncertain(true);setError(t("Completion is not yet known. Keep this basket locked and retry the SAME request to recover its receipt safely. Do not record this visit again.","نتيجة البيع غير معروفة بعد. تبقى السلة مقفلة؛ أعد نفس الطلب لاستعادة الإيصال بأمان. لا تسجل الزيارة مجدداً."));
      }
    }finally{busy.current=false;}
  }
  const photo=(p:StaffProduct)=><div className="ss-image"><Package size={35} strokeWidth={1}/><span>{t("No catalog image supplied","لا توجد صورة للصنف")}</span><small>{p.category[ar?1:0]}</small></div>;
  const filtered=catalog.filter(p=>p.active&&(!category||p.category[0]===category)&&`${p.name.join(" ")} ${p.code}`.toLowerCase().includes(search.toLowerCase()));
  const receiptLines=(value:StaffReceipt)=><>{value.lines.map(line=><div className="ss-review-line" key={line.productId}><span>{line.name}<small>{line.code} · {line.quantity} × {money(line.unitCents)}</small></span><strong>{money(line.lineCents)}</strong></div>)}<div className="ss-total"><span>{t("Total","المجموع")}</span><strong>{money(value.totalCents)}</strong></div></>;
  return <div className="staff-sales" dir={ar?"rtl":"ltr"}>
    <div className="ss-breadcrumb"><span><i/>{data?.branch[ar?1:0]} / {t("STORE STAFF","موظف الفرع")}</span><span><ShieldCheck size={14}/>{t("Your assigned branch","فرعك المعيّن")}</span></div>
    <header className="ss-heading"><div><p className="ss-eyebrow">{t("AT THE COUNTER","عند نقطة البيع")}</p><h1>{t("A good visit. One clear sale.","زيارة طيّبة. وبيع واضح.")}</h1><p>{t("Browse. Build the basket. Review together.","تصفّح الأصناف. جهّز السلة. ثم راجعها.")}</p></div><span className="ss-mark"><ShoppingBag size={33} strokeWidth={1.4}/></span></header>
    <div className="ss-disclosure"><ShieldCheck size={19}/><div><strong>{t("LIVE BRANCH CHECKOUT","نقطة بيع الفرع الفعلية")}</strong><p>{t("Stock excludes active online holds. Confirmed sales are saved in the database. Online preparation stays separate.","المخزون يستثني الحجوزات الإلكترونية الفعالة. تُحفظ المبيعات المؤكدة في قاعدة البيانات. تجهيز الطلبات الإلكترونية مستقل.")}</p></div></div>
    <div className="ss-tabs" role="group" aria-label={t("Sales sections","أقسام المبيعات")}>{[["sell","New sale","بيع جديد"],["daily","Today’s sales","مبيعات اليوم"],["history","Sales history","سجل المبيعات"]].map(([key,en,arabic])=><button key={key} className={tab===key?"active":""} aria-pressed={tab===key} onClick={()=>{setTab(key);setOffset(0);}}>{key==="sell"?<ShoppingBag size={16}/>:key==="daily"?<Clock3 size={16}/>:<ReceiptText size={16}/>} {t(en,arabic)}</button>)}</div>
    {error&&<div className="ss-error" role="alert">{error}</div>}
    {query.isError&&<div className="ss-error" role="alert">{t("Live catalog unavailable. Your basket is retained; refresh before creating a new sale.","الكتالوج الفعلي غير متاح. بقيت السلة؛ حدّث قبل إنشاء بيع جديد.")}<button onClick={()=>void query.refetch()}>{t("Retry","إعادة المحاولة")}</button></div>}
    {uncertain&&<button onClick={()=>setReview(true)}>{t("Recover pending sale · same request","استعادة البيع المعلق · نفس الطلب")}</button>}
    {query.isLoading&&!data?<p role="status">{t("Loading branch catalog…","جارٍ تحميل كتالوج الفرع…")}</p>:tab==="sell"?<div className="ss-layout"><section className="ss-catalog">
      <div className="ss-section-heading"><div><h2>{t("Find their next favourite.","اعثر على قطعتهم المفضّلة.")}</h2><p>{filtered.length} {t("products · live catalog","صنفاً · الكتالوج الفعلي")}</p></div><span className="ss-pill">{data?.branch[ar?1:0]}</span></div>
      <div className="ss-search"><label><Search size={18}/><input aria-label={t("Search catalog","البحث في الكتالوج")} value={search} onChange={e=>setSearch(e.target.value)} placeholder={t("Search product or code…","ابحث بالصنف أو الرمز…")}/></label><select aria-label={t("Category","الفئة")} value={category} onChange={e=>setCategory(e.target.value)}><option value="">{t("All categories","كل الفئات")}</option>{[...new Set(catalog.map(p=>p.category[0]))].map(c=><option key={c} value={c}>{catalog.find(p=>p.category[0]===c)?.category[ar?1:0]}</option>)}</select></div>
      {filtered.length?<div className="ss-grid">{filtered.map(p=><button className="ss-product" key={p.productId} disabled={locked||query.isError} onClick={()=>{setDetail(p);setQty("1");}}>{photo(p)}<div className="ss-product-copy"><small>{p.code}</small><h3>{name(p)}</h3><strong>{money(p.unitCents)}</strong><div><span className={p.available<=2?"ss-low":""}>{p.available} {t("sellable units","وحدة متاحة للبيع")}</span><Plus size={17}/></div></div></button>)}</div>:<div className="ss-empty"><Search/><h3>{t("No products match.","لا أصناف مطابقة.")}</h3></div>}
      <p className="ss-footnote">{t("Descriptions, attributes and photography were not supplied; none have been invented.","لم تُرفق أوصاف أو خصائص أو صور، ولم تُضف معلومات مختلقة.")}</p>
    </section><aside className="ss-cart"><div className="ss-cart-top"><div><span className="ss-eyebrow">{t("ONE VISIT. ONE TRANSACTION.","زيارة واحدة. معاملة واحدة.")}</span><h2>{t("Your basket","سلة البيع")}</h2></div><span className="ss-count">{units}</span></div>
      {!entries.length?<div className="ss-empty"><ShoppingBag size={36}/><h3>{t("Room for something lovely.","مكان لقطعة جميلة.")}</h3><p>{t("Open a product to choose its quantity. No customer details needed.","افتح الصنف لتحديد كميته. لا حاجة لبيانات الزبون.")}</p></div>:entries.map(p=><div className="ss-cart-line" key={p.productId}><div><small>{p.code}</small><h3>{name(p)}</h3><p>{money(p.unitCents)} {t("each","للوحدة")}</p></div><button disabled={locked} className="ss-delete" aria-label={`${t("Remove","حذف")} ${name(p)}`} onClick={()=>change(p,0)}><Trash2 size={16}/></button><div className="ss-stepper"><button disabled={locked} aria-label={t("Decrease","إنقاص")} onClick={()=>change(p,cart[p.productId]-1)}><Minus size={14}/></button><span>{cart[p.productId]}</span><button disabled={locked||cart[p.productId]>=p.available} aria-label={t("Increase","زيادة")} onClick={()=>change(p,cart[p.productId]+1)}><Plus size={14}/></button></div><strong>{money(p.unitCents*cart[p.productId])}</strong></div>)}
      <div className="ss-total"><span>{t("Total","المجموع")}</span><strong>{money(total)}</strong></div><button className="primary ss-checkout" disabled={mutation.isPending||(!uncertain&&(!entries.length||query.isError))} onClick={openReview}>{t("Review sale","مراجعة البيع")}<ArrowRight size={17}/></button><p className="ss-footnote">{t("Nothing is finalized until explicit confirmation. Online orders never enter this cart.","لا يكتمل شيء قبل التأكيد الصريح. لا تُضاف الطلبات الإلكترونية إلى هذه السلة.")}</p>
    </aside></div>:data&&<section className="ss-dashboard"><div className="ss-section-heading"><div><p className="ss-eyebrow">{t("WALK-IN SALES ONLY","المبيعات داخل الفرع فقط")}</p><h2>{tab==="daily"?t("A clear picture of today.","صورة واضحة لليوم."):t("Every sale, in its own place.","كل عملية بيع في مكانها.")}</h2></div>{tab==="history"&&<label>{t("Date","التاريخ")}<input type="date" value={date} onChange={e=>{setDate(e.target.value);setOffset(0);}}/></label>}</div>
      <div className="ss-metrics"><div><small>{t("Today’s gross recorded sales","إجمالي المبيعات المسجلة اليوم")}</small><strong>{money(data.daily.grossCents)}</strong></div><div><small>{t("Completed transactions","المعاملات المكتملة")}</small><strong>{data.daily.transactions}</strong></div><div><small>{t("Units sold today","الوحدات المباعة اليوم")}</small><strong>{data.daily.units}</strong></div></div>
      <p className="ss-footnote">{data.today} · {data.timezone} · {t("Calendar day, midnight to midnight; opening hours are not configured. Refunds/cancellations are not tracked for walk-in receipts; net sales cannot be calculated. Imported history and online sales are excluded.","يوم تقويمي من منتصف الليل لمنتصف الليل؛ ساعات العمل غير مهيأة. المرتجعات والإلغاءات غير متتبعة لهذه الإيصالات؛ لا يمكن حساب الصافي. السجل المستورد والمبيعات الإلكترونية مستثناة.")}</p>
      {!data.receipts.length&&<p>{t("No completed walk-in sales for this selection.","لا مبيعات داخلية مكتملة لهذا الاختيار.")}</p>}
      {data.receipts.map(s=><button className="ss-receipt-row" key={s.id} onClick={()=>setReceipt(s)}><span><bdi>{s.id}</bdi><small>{time(s.time)} · {s.employee}</small></span><span>{s.lines.reduce((n,l)=>n+l.quantity,0)} {t("units","وحدة")}</span><span className="ss-pill">{t("Completed","مكتمل")}</span><strong>{money(s.totalCents)}</strong><ArrowRight size={16}/></button>)}
      <div className="ss-tabs"><button disabled={!offset} onClick={()=>setOffset(n=>Math.max(0,n-100))}>{t("Newer","الأحدث")}</button><button disabled={data.receipts.length<100||offset>=100000} onClick={()=>setOffset(n=>n+100)}>{t("Older","الأقدم")}</button></div>
    </section>}
    {detail&&<SaleDialog title={t("Product details","تفاصيل الصنف")} close={()=>setDetail(null)}><div className="ss-detail">{photo(detail)}<small>{detail.code} · {detail.category[ar?1:0]}</small><h2>{name(detail)}</h2><strong>{money(detail.unitCents)}</strong><p>{t("No description or additional attributes supplied in the catalog.","لم يرد وصف أو خصائص إضافية في الكتالوج.")}</p><div className="ss-disclosure">{detail.available} {t("sellable units, excluding online holds. Rechecked at confirmation.","وحدة متاحة بعد استثناء الحجوزات. يُعاد التحقق عند التأكيد.")}</div><label>{t("Quantity to add","الكمية للإضافة")}<input type="number" min={1} value={qty} onChange={e=>setQty(e.target.value)}/></label><button className="primary" disabled={!/^\d+$/.test(qty)||Number(qty)<1||Number(qty)+(cart[detail.productId]??0)>detail.available} onClick={()=>{change(detail,Number(qty)+(cart[detail.productId]??0));setDetail(null);}}>{t("Add to basket","إضافة إلى السلة")}</button></div></SaleDialog>}
    {review&&draft&&<SaleDialog title={t("Review this visit’s sale","مراجعة مبيعات هذه الزيارة")} close={()=>{if(!mutation.isPending)setReview(false);}}><div className="ss-detail"><p>{data?.branch[ar?1:0]} · {t("Walk-in sale · no customer details required.","بيع داخل الفرع · لا حاجة لبيانات الزبون.")}</p>{draft.lines.map(line=><div className="ss-review-line" key={line.productId}><span>{catalog.find(p=>p.productId===line.productId)?.name[ar?1:0]??`ITEM-${line.productId}`}<small>{line.quantity} × {money(line.expectedUnitCents)}</small></span><strong>{money(line.quantity*line.expectedUnitCents)}</strong></div>)}<div className="ss-total"><span>{t("Total","المجموع")}</span><strong>{money(saleTotal(draft))}</strong></div><p className="ss-disclosure">{t("Confirmation saves one completed sale and deducts branch stock. Completed receipts cannot be edited or deleted.","التأكيد يحفظ بيعاً مكتملًا ويخصم مخزون الفرع. لا يمكن تعديل الإيصال أو حذفه.")}</p>{error&&<p role="alert" className="ss-error">{error}</p>}<button className="primary" disabled={mutation.isPending} onClick={()=>void confirm()}>{mutation.isPending?t("Saving…","جارٍ الحفظ…"):uncertain?t("Retry same request","إعادة نفس الطلب"):t("Confirm sale","تأكيد البيع")}</button></div></SaleDialog>}
    {receipt&&<SaleDialog title={t("Saved receipt","إيصال محفوظ")} close={()=>setReceipt(null)}><div className="ss-detail"><div className="ss-receipt-mark"><Check size={30}/></div><h2>{t("Sale completed.","اكتمل البيع.")}</h2><p><bdi>{receipt.id}</bdi> · {time(receipt.time)} · Asia/Hebron</p><p>{receipt.branch} · {receipt.employee}</p>{receiptLines(receipt)}<p className="ss-disclosure">{t("Saved in the database. Completed receipts are read-only; refunds and cancellations are not implemented.","محفوظ في قاعدة البيانات. الإيصال المكتمل للقراءة فقط؛ المرتجعات والإلغاءات غير مطبقة.")}</p><button className="primary" onClick={()=>{setReceipt(null);setTab("sell");}}>{t("Start a new sale","بدء بيع جديد")}</button><button onClick={()=>{setReceipt(null);setTab("daily");setOffset(0);}}>{t("View today’s sales","عرض مبيعات اليوم")}</button></div></SaleDialog>}
  </div>;
}

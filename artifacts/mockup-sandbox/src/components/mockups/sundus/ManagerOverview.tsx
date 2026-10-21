import {useEffect,useState} from 'react';
import {AlertTriangle,ArrowDownUp,CheckCircle2,ChevronDown,ChevronUp,MapPin,Package,Search,ShieldCheck} from 'lucide-react';
import {products,useS} from './_shared';
import './ManagerOverview.css';

const opening=[8,3,12,18,4,7,9,5,11,14,6,8,10,7,13];
// Independent, clearly labeled report examples, never presented as live fulfillment.
const orders=[
  {store:0,status:'Completed',qty:3},
  {store:0,status:'Completed',qty:2},
  {store:0,status:'Completed',qty:4},
  {store:0,status:'Cancelled',qty:2},
  {store:0,status:'Cancelled',qty:1},
  {store:0,status:'Pending',qty:3},
  {store:0,status:'Pending',qty:2},
];
const movements=[
  {store:0,product:2,delta:4},
  {store:0,product:4,delta:-1},
  {store:0,product:8,delta:2},
  {store:1,product:1,delta:6},
];
export function ManagerOverview(){
  const {t,ar}=useS();
  const [thresholds,setThresholds]=useState<string[]>(()=>products.map(()=> '4'));
  const [values,setValues]=useState(opening);
  const [search,setSearch]=useState('');
  const [onlyLow,setOnlyLow]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const [history,setHistory]=useState(false);
  const [storageNote,setStorageNote]=useState(false);
  const [saved,setSaved]=useState<number|null>(null);
  useEffect(()=>{
    try{
      const raw=sessionStorage.getItem('sundus-manager-alerts:ramallah:v1');
      if(raw){
        const parsed:unknown=JSON.parse(raw);
        if(Array.isArray(parsed)&&parsed.length===products.length&&parsed.every(v=>typeof v==='string'&&/^\d+$/.test(v)&&Number(v)<=999))setThresholds(parsed);
      }
      // Read only the existing opening-count drafts; never overwrite shared stock.
      setValues(opening.map((v,i)=>{
        const raw=sessionStorage.getItem(`sundus-count-demo:v1:ramallah:open:${i}`);
        if(!raw)return v;
        const item=JSON.parse(raw);
        return Number.isInteger(item.value)&&item.value>=0&&item.value<=999?item.value:v;
      }));
    }catch{setStorageNote(true)}
  },[]);
  const updateThreshold=(i:number,value:string)=>{
    if(value!==''&&!/^\d{1,3}$/.test(value))return;
    setSaved(null);
    setThresholds(current=>{
      const next=current.map((v,j)=>i===j?value:v);
      if(value!==''){
        try{sessionStorage.setItem('sundus-manager-alerts:ramallah:v1',JSON.stringify(next));setSaved(i)}
        catch{setStorageNote(true)}
      }
      return next;
    });
  };
  const low=(i:number)=>thresholds[i]!==''&&values[i]<Number(thresholds[i]);
  const branchOrders=orders.filter(o=>o.store===0);
  const completed=branchOrders.filter(o=>o.status==='Completed');
  const cancelled=branchOrders.filter(o=>o.status==='Cancelled');
  const fulfilled=completed.reduce((n,o)=>n+o.qty,0);
  const pending=branchOrders.filter(o=>o.status==='Pending').reduce((n,o)=>n+o.qty,0);
  const success=Math.round(completed.length/(completed.length+cancelled.length)*100);
  const branchMovements=movements.filter(m=>m.store===0);
  const filtered=products.map((p,i)=>({p,i})).filter(({p,i})=>(!onlyLow||low(i))&&`${p[0]} ${p[1]} SD-${1001+i}`.toLowerCase().includes(search.toLowerCase()));
  const visible=expanded?filtered:filtered.slice(0,4);
  const count=values.filter((_,i)=>low(i)).length;
  return <section className="manager-overview grid min-w-0 gap-5" aria-label={t('Ramallah branch overview','ملخص فرع رام الله')}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><div className="mb-2 flex items-center gap-2 text-xs font-extrabold tracking-wide text-[var(--olive)]"><MapPin size={15}/>{t('RAMALLAH · YOUR BRANCH','رام الله · فرعك')}</div><h2 className="text-2xl!">{t('Your shift, at a glance.','ورديتك، بنظرة واحدة.')}</h2></div>
      <span className="flex items-center gap-2 rounded-full bg-[var(--sage)] px-3 py-2 text-xs font-bold text-[var(--olive)]"><ShieldCheck size={15}/>{t('Branch-only demo','تجربة خاصة بالفرع')}</span>
    </div>
    <div className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--paper)]">
      <div className="grid md:grid-cols-[1.2fr_1fr]">
        <div className="border-b border-[var(--line)] p-5 md:border-b-0 md:border-e md:p-6">
          <div className="mb-4 flex items-center justify-between gap-2"><h3>{t('Sales performance','أداء المبيعات')}</h3><span className="text-xs text-[var(--muted)]">{t('Today · sample data','اليوم · بيانات نموذجية')}</span></div>
          <div className="flex flex-wrap items-end gap-x-7 gap-y-3"><div><strong className="text-4xl font-black text-[var(--olive)]">{fulfilled}</strong><p className="mt-1 text-sm">{t('items fulfilled','قطع تم تسليمها')}</p></div><span className="pb-4 text-[var(--muted)]">/</span><div><strong className="text-3xl font-black">{pending}</strong><p className="mt-1 text-sm">{t('items pending','قطع قيد التجهيز')}</p></div></div>
          <p className="mt-4 text-xs leading-relaxed text-[var(--muted)]">{t('Illustrative Ramallah orders only. Not connected to live orders or the Tasks preview.','طلبات توضيحية لرام الله فقط. لا ترتبط بالطلبات الفعلية أو بمعاينة المهام.')}</p>
        </div>
        <div className="grid divide-y divide-[var(--line)]">
          <div className="flex items-center gap-3 p-5"><span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--sage)] text-[var(--olive)]"><CheckCircle2 size={22}/></span><div className="min-w-0 flex-1"><h3 className="text-sm!">{t('Order success','نجاح الطلبات')}</h3><p className="mt-1 text-xs text-[var(--muted)]">{completed.length} {t('completed','مكتمل')} · {cancelled.length} {t('cancelled','ملغى')}</p></div><span className="rounded-xl bg-[var(--sage)] px-3 py-2 text-lg font-black text-[var(--olive)]">{success}%</span></div>
          <div className="flex flex-wrap items-center justify-between gap-2 p-5"><div className="flex items-center gap-3"><ArrowDownUp size={21}/><div><h3 className="text-sm!">{t('Inventory movement','حركة المخزون')}</h3><p className="mt-1 text-xs text-[var(--muted)]">{branchMovements.length} {t('sample updates today · this branch','تحديثات نموذجية اليوم · هذا الفرع')}</p></div></div><button className="min-h-12! text-xs!" aria-expanded={history} onClick={()=>setHistory(!history)}>{t('Details','التفاصيل')}{history?<ChevronUp size={15}/>:<ChevronDown size={15}/>}</button></div>
        </div>
      </div>
      {history&&<div className="border-t border-[var(--line)] bg-[var(--cream)] p-5"><p className="mb-3 text-xs text-[var(--muted)]">{t('Illustrative movement log only; these examples do not modify counted quantities.','سجل حركة توضيحي فقط؛ هذه الأمثلة لا تعدّل الكميات المعدودة.')}</p>{branchMovements.map((m,i)=><div key={i} className="flex justify-between gap-3 border-t border-[var(--line)] py-3 text-sm"><span>{products[m.product][ar?1:0]}</span><bdi className="font-extrabold">{m.delta>0?'+':''}{m.delta}</bdi></div>)}</div>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl!">{t('Stock watch','مراقبة المخزون')}</h2><p className="mt-1 text-xs text-[var(--muted)]">{t('Opening counts · set a different alert for each item in Ramallah.','جرد الافتتاح · اضبط تنبيهاً مختلفاً لكل صنف في رام الله.')}</p></div><button aria-pressed={onlyLow} onClick={()=>{setOnlyLow(!onlyLow);setExpanded(false)}} className={onlyLow?'primary':''}><AlertTriangle size={16}/>{count} {t('low-stock alerts','تنبيهات انخفاض')}</button></div>
    <label className="relative m-0!"><span className="sr-only">{t('Search stock by product or SKU','البحث في المخزون بالاسم أو الرمز')}</span><Search className="pointer-events-none absolute end-4 top-4 text-[var(--muted)]" size={18}/><input className="w-full! pe-12!" value={search} onChange={e=>{setSearch(e.target.value);setExpanded(false)}} placeholder={t('Search product or SKU…','ابحث بالاسم أو الرمز…')}/></label>
    <div className="grid min-w-0 gap-3 md:grid-cols-2">
      {visible.map(({p,i})=><article key={i} className={`manager-stock-card relative isolate min-w-0 overflow-hidden rounded-3xl border p-5 ${low(i)?'border-[#dba28e] bg-[#f7e7df]':'border-[#cbd8bd] bg-[#e9efdf]'}`}>
        {low(i)&&<div aria-hidden="true" className="manager-stock-pulse pointer-events-none absolute inset-0 -z-10 bg-[#e9b3a0]/40"/>}
        <div className="flex items-start justify-between gap-3"><div className="min-w-0"><bdi className="text-xs font-bold text-[var(--muted)]">SD-{1001+i}</bdi><h3 className="mt-2! text-base! leading-relaxed!">{p[ar?1:0]}</h3></div><span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--paper)]/70">{low(i)?<AlertTriangle size={20} className="text-[#944633]"/>:<Package size={20} className="text-[var(--olive)]"/>}</span></div>
        <div className="my-4 flex items-end gap-3"><strong className="text-4xl font-black">{values[i]}</strong><span className={`pb-1 text-xs font-bold ${low(i)?'text-[#944633]':'text-[var(--olive)]'}`}>{low(i)?t('Low stock · check this item','مخزون منخفض · راجع الصنف'):t('Stock above alert level','المخزون ضمن الحد الآمن')}</span></div>
        <label className="m-0! flex flex-wrap items-center justify-between gap-2 border-t border-[var(--ink)]/10 pt-3"><span className="text-xs font-bold leading-relaxed">{t('Low stock alert when Qty <','تنبيه عند انخفاض الكمية عن')}<small className="block font-normal text-[var(--muted)]">{t('Ramallah only · 0–999','رام الله فقط · ٠–٩٩٩')}</small></span><input aria-label={t(`Low stock threshold for ${p[0]} in Ramallah`,`حد تنبيه انخفاض ${p[1]} في رام الله`)} className="w-20! min-w-0! bg-[var(--paper)]! text-center! font-black!" type="number" inputMode="numeric" min={0} max={999} step={1} value={thresholds[i]} onChange={e=>updateThreshold(i,e.target.value)} onBlur={()=>{if(thresholds[i]==='')updateThreshold(i,'4')}}/></label>
        <p className="mt-2 min-h-4 text-xs text-[var(--muted)]">{thresholds[i]===''?t('Enter a whole number from 0 to 999.','أدخل عدداً صحيحاً من ٠ إلى ٩٩٩.'):saved===i?t('Threshold updated in this tab.','تم تحديث الحد في هذا التبويب.'):t('Local alert preference · no notification sent','تفضيل تنبيه محلي · لا يُرسل أي إشعار')}</p>
      </article>)}
    </div>
    {filtered.length===0&&<div className="rounded-3xl border border-dashed border-[var(--line)] p-7 text-center"><ShieldCheck className="mx-auto mb-3 text-[var(--olive)]" size={28}/><h3>{t('Nothing needs attention here.','لا يوجد ما يستدعي الانتباه هنا.')}</h3><p className="mt-2 text-sm">{t('Try another search or show all stock.','جرّب بحثاً آخر أو اعرض كل المخزون.')}</p><button className="mt-4!" onClick={()=>{setOnlyLow(false);setSearch('')}}>{t('Show all stock','عرض كل المخزون')}</button></div>}
    {filtered.length>4&&<button className="w-full!" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>{expanded?t('Show fewer items','عرض أصناف أقل'):t(`Show all ${filtered.length} items`,`عرض كل الأصناف (${filtered.length})`)}{expanded?<ChevronUp size={16}/>:<ChevronDown size={16}/>}</button>}
    <p role="status" className="text-xs leading-relaxed text-[var(--muted)]">{storageNote?t('Browser storage is unavailable. Changes work here until you leave.','تخزين المتصفح غير متاح. تعمل التعديلات هنا حتى مغادرة الصفحة.'):t('Alert preferences are stored only in this browser tab for Ramallah. Stock is read-only here. Reports are illustrative, not real business results.','تُحفظ تفضيلات التنبيه في هذا التبويب لرام الله فقط. المخزون للقراءة هنا. التقارير توضيحية وليست نتائج أعمال فعلية.')}</p>
    <div className="border-t border-[var(--line)] pt-2"/>
  </section>;
}

import {useEffect,useState,useSyncExternalStore} from 'react';
import {Minus,Plus,Check,ClipboardCheck,HardDrive,AlertCircle,WifiOff,Sofa,Lamp,Ruler,Flower2,UtensilsCrossed,Shirt} from 'lucide-react';
import {Shell,useS,products} from './_shared';
import {createCountDemo,type SaveStatus} from './count-demo';

const categories = [
  {en:'All items',ar:'كل الأصناف',icon:ClipboardCheck,items:products.map((_,i)=>i)},
  {en:'Furniture',ar:'الأثاث',icon:Sofa,items:[1,4,10]},
  {en:'Lighting',ar:'الإضاءة',icon:Lamp,items:[2]},
  {en:'Rugs',ar:'السجاد',icon:Ruler,items:[0]},
  {en:'Decor',ar:'الديكور',icon:Flower2,items:[7,8,14]},
  {en:'Tableware',ar:'أدوات المائدة',icon:UtensilsCrossed,items:[5,9,11]},
  {en:'Textiles',ar:'المنسوجات',icon:Shirt,items:[3,6,12,13]},
];

export function Count(){return <Shell screen="Count"><CountContent/></Shell>}

function CountContent(){
  const [shift,setShift]=useState('open');
  return <CountInventory key={shift} shift={shift} setShift={setShift}/>;
}

function CountInventory({shift,setShift}:{shift:string;setShift:(value:string)=>void}){
  const {t,ar,state}=useS();
  const [category,setCategory]=useState(0);
  const [demo]=useState(()=>createCountDemo(shift));
  const {values,touched,saved}=useSyncExternalStore(demo.subscribe,demo.getSnapshot);
  useEffect(()=>{demo.setOffline(state==='offline')},[demo,state]);
  useEffect(()=>()=>demo.dispose(),[demo]);
  const change=demo.change;
  const selected=categories[category];
  const statusText=(status:SaveStatus)=>({
    sample:t('Sample count · not checked','عدد تجريبي · لم يُتحقق منه'),
    saving:t('Saving in this tab…','جارٍ الحفظ في هذا التبويب…'),
    saved:t('Saved in this tab · demo','محفوظ في هذا التبويب · تجربة'),
    queued:t('Offline · queued in this tab only','غير متصل · في قائمة محلية بهذا التبويب'),
    error:t('Not saved · keep this page open','لم يُحفظ · أبقِ هذه الصفحة مفتوحة'),
  })[status];

  return <div className="grid min-w-0 gap-5">
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--sage)] p-5 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--cream)] text-[var(--olive)]"><ClipboardCheck size={26}/></span>
          <div><h2 className="text-xl!">{t('Ramallah store','فرع رام الله')}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t('Count a shelf. Adjust an item. Keep going.','عدّ الرف. عدّل العدد. وانتقل للقطعة التالية.')}</p></div>
        </div>
        <select aria-label={t('Count type','نوع الجرد')} value={shift} onChange={e=>setShift(e.target.value)}>
          <option value="open">{t('Opening count','جرد الافتتاح')}</option>
          <option value="close">{t('Closing count','جرد الإغلاق')}</option>
        </select>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <strong>{t(`${touched.length} of ${products.length} checked`,`${touched.length} من ${products.length} تم التحقق منها`)}</strong>
        <span className="flex items-center gap-1.5 text-[var(--olive)]"><HardDrive size={15}/>{t('Per-item local auto-save','حفظ محلي تلقائي لكل صنف')}</span>
      </div>
      <progress className="mt-2 h-2 w-full overflow-hidden rounded-full accent-[var(--olive)]" max={products.length} value={touched.length} aria-label={t('Items checked','الأصناف المتحقق منها')}/>
    </section>

    <div className="flex items-start gap-2.5 rounded-2xl border border-[var(--line)] px-4 py-3 text-xs leading-relaxed text-[var(--muted)]">
      <HardDrive className="mt-0.5 shrink-0" size={16}/>
      <p>{t('Local demo only. Each edit is kept in this tab’s session storage, then marked saved after a short pause. Pending edits survive navigation in this tab; closing the tab clears them. No server sync or real stock changes. Count reserved pieces too.','تجربة محلية فقط. يُحفظ كل تعديل في تخزين جلسة هذا التبويب، ويُعلَّم كمحفوظ بعد توقف قصير. تبقى التعديلات عند التنقل في التبويب نفسه؛ وتُمسح عند إغلاقه. لا مزامنة مع خادم ولا تعديل للمخزون الفعلي. احتسب القطع المحجوزة أيضاً.')}</p>
    </div>

    <div className="flex min-w-0 gap-2 overflow-x-auto pb-2" role="group" aria-label={t('Product categories','فئات المنتجات')}>
      {categories.map((c,i)=>{const Icon=c.icon;return <button key={c.en} aria-pressed={category===i} onClick={()=>setCategory(i)} className={`shrink-0 gap-2! rounded-2xl! px-4! py-3! text-sm! ${category===i?'border-[var(--olive)]! bg-[var(--olive)]! text-[var(--paper)]!':'border-[var(--line)]! bg-[var(--paper)]! text-[var(--ink)]!'}`}><Icon size={17}/>{t(c.en,c.ar)}<span className={`rounded-lg px-1.5 text-xs ${category===i?'bg-[var(--paper)]/15':'bg-[var(--sage)]'}`}>{c.items.length}</span></button>})}
    </div>

    <section className="overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--paper)]" aria-label={t(selected.en,selected.ar)}>
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-4 md:px-6">
        <h2 className="text-lg!">{t(selected.en,selected.ar)}</h2>
        <span className="text-xs text-[var(--muted)]">{t('On-hand quantity · 0–999','العدد الفعلي · ٠–٩٩٩')}</span>
      </div>
      {selected.items.map(i=>{
        const p=products[i],status=saved[i];
        const Icon=status==='error'?AlertCircle:status==='queued'?WifiOff:status==='saved'?Check:HardDrive;
        return <article key={p[0]} className="grid gap-4 border-b border-[var(--line)] p-5 last:border-0 md:grid-cols-[1fr_auto] md:items-center md:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-black!">{p[ar?1:0]}</h3>{i<3&&<span className="rounded-md bg-[var(--yellow)] px-2 py-0.5 text-[10px] font-extrabold text-[#735b26]">{t('BEST SELLER','الأكثر مبيعاً')}</span>}</div>
            <p className="mt-1 text-xs text-[var(--muted)]"><bdi>SD-{1001+i}</bdi><span className="px-2">·</span>{p[2]} {t('ILS','₪')}</p>
            <div className={`mt-2 flex min-h-5 flex-wrap items-center gap-1.5 text-xs ${status==='error'?'text-[#934b3c]':status==='queued'?'text-[#806422]':'text-[var(--olive)]'}`} role="status" aria-live="polite">
              <Icon size={14}/><span>{statusText(status)}</span>
              {status==='error'&&<button className="min-h-12! rounded-xl! px-3! py-1! text-xs!" onClick={()=>demo.retry(i)}>{t('Retry local save','إعادة الحفظ محلياً')}</button>}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2.5" dir="ltr">
            <button className="size-14! min-h-14! rounded-2xl! border-[#934b3c]! bg-[#934b3c]! p-0! text-[var(--paper)]! hover:bg-[#7d3d31]!" aria-label={t(`Decrease ${p[0]}`,`إنقاص ${p[1]}`)} disabled={values[i]===0} onClick={()=>change(i,v=>v-1)}><Minus size={26} strokeWidth={3}/></button>
            <input className="h-14! w-20! rounded-2xl! px-1! text-center! text-2xl! font-black! tabular-nums" aria-label={t(`On-hand count for ${p[0]}`,`العدد الفعلي لـ ${p[1]}`)} type="number" inputMode="numeric" min={0} max={999} step={1} value={values[i]} onChange={e=>{if(e.target.value!==''&&e.target.validity.valid)change(i,()=>Number(e.target.value))}}/>
            <button className="size-14! min-h-14! rounded-2xl! border-[#427247]! bg-[#427247]! p-0! text-[var(--paper)]! hover:bg-[#355f39]!" aria-label={t(`Increase ${p[0]}`,`زيادة ${p[1]}`)} disabled={values[i]===999} onClick={()=>change(i,v=>v+1)}><Plus size={26} strokeWidth={3}/></button>
          </div>
        </article>;
      })}
    </section>
  </div>;
}

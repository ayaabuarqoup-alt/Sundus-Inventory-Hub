import {useState} from 'react';
import {Check,PackageCheck,Clock,Truck,Ruler,Lamp,Shirt,ArrowRight,Inbox,MapPin} from 'lucide-react';
import {Shell,useS,products} from './_shared';

const taskProducts=[0,2,3];
const categoryIcons=[Ruler,Lamp,Shirt];
const stages=[
  {en:'New',ar:'جديد',detail:'To prepare',detailAr:'بانتظار التجهيز',icon:Clock,tone:'bg-[#f5e6d3] text-[#92531d]',edge:'border-[#c98642]!',badge:'bg-[#a86025]'},
  {en:'Prepared',ar:'مجهّز',detail:'Awaiting shipment',detailAr:'بانتظار الشحن',icon:Truck,tone:'bg-[#e2eaf0] text-[#365f7c]',edge:'border-[#6386a0]!',badge:'bg-[#456b86]'},
  {en:'Completed',ar:'مكتمل',detail:'Delivered',detailAr:'تم التسليم',icon:PackageCheck,tone:'bg-[var(--sage)] text-[var(--olive)]',edge:'border-[var(--olive)]!',badge:'bg-[var(--olive)]'},
];

export function Tasks(){return <Shell screen="Tasks"><TasksContent/></Shell>}

function TasksContent(){
  const {t,ar,state,notify}=useS();
  const [done,setDone]=useState<number[]>([]);
  const [completed,setCompleted]=useState<number[]>([]);
  const [tab,setTab]=useState(0);
  const stageOf=(i:number)=>completed.includes(i)?2:done.includes(i)?1:0;
  const counts=stages.map((_,stage)=>taskProducts.filter((_,i)=>stageOf(i)===stage).length);
  const visible=taskProducts.map((p,i)=>({p,i})).filter(({i})=>stageOf(i)===tab);
  const advance=(i:number)=>{
    if(tab===0)setDone(current=>current.includes(i)?current:[...current,i]);
    if(tab===1)setCompleted(current=>current.includes(i)?current:[...current,i]);
    notify(t('Task moved in this preview only. No team notification or shipment was sent.','نُقلت المهمة في هذه المعاينة فقط. لم يُرسل إشعار للفريق أو طلب شحن.'));
  };

  return <div className="grid min-w-0 gap-5">
    <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[var(--line)] bg-[var(--sage)] p-5 md:p-6">
      <div className="flex items-center gap-3"><span className="grid size-12 place-items-center rounded-2xl bg-[var(--cream)] text-[var(--olive)]"><PackageCheck size={26}/></span><div><h2 className="text-xl!">{t('For the online team','للفريق الإلكتروني')}</h2><p className="mt-1 text-sm text-[var(--muted)]">{t('Find it. Check it. Pack it with care.','اعثر عليها. افحصها. غلّفها بعناية.')}</p></div></div>
      <span className="rounded-xl bg-[var(--cream)] px-3 py-2 text-sm font-extrabold text-[var(--olive)]">{completed.length} / 3 {t('delivered','تم تسليمها')}</span>
    </section>
    <p className="flex items-start gap-2 px-1 text-xs leading-relaxed text-[var(--muted)]"><Clock className="mt-0.5 shrink-0" size={15}/>{t('Local preview only · status changes reset when you leave. No reservations, shipments or team notifications are updated.', 'معاينة محلية فقط · تُعاد الحالات عند مغادرة الصفحة. لا تعديل للحجوزات أو الشحنات ولا إشعارات للفريق.')}{state==='offline'&&t(' These demo actions also work offline; nothing is queued for server sync.',' تعمل هذه الإجراءات التجريبية دون اتصال؛ ولا تُضاف إلى أي قائمة مزامنة مع خادم.')}</p>
    <div className="grid gap-2 md:grid-cols-3" role="group" aria-label={t('Fulfillment status','حالة التجهيز')}>
      {stages.map((stage,i)=>{const Icon=stage.icon;return <button key={stage.en} onClick={()=>setTab(i)} aria-pressed={tab===i} className={`justify-start! gap-3! rounded-2xl! border-2! px-4! py-3! text-start! ${tab===i?`${stage.edge} bg-[var(--paper)]!`:'border-transparent! bg-[var(--paper)]!'} `}>
        <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${stage.tone}`}><Icon size={21}/></span>
        <span className="flex-1"><span className="block text-sm font-black">{t(stage.en,stage.ar)}</span><span className="block text-xs font-semibold text-[var(--muted)]">{t(stage.detail,stage.detailAr)}</span></span>
        <span className={`grid min-w-7 place-items-center rounded-lg px-2 py-1 text-xs text-[var(--paper)] ${stage.badge}`}>{counts[i]}</span>
      </button>})}
    </div>

    <div className="flex items-center justify-between gap-3 px-1"><h2 className="text-lg!">{t(stages[tab].detail,stages[tab].detailAr)}</h2><span className="text-xs text-[var(--muted)]">{visible.length} {t('tasks','مهام')}</span></div>
    <section className="grid gap-4" aria-label={t(stages[tab].detail,stages[tab].detailAr)}>
      {visible.length===0?<div className="grid justify-items-center gap-3 rounded-3xl border border-dashed border-[var(--line)] bg-[var(--paper)] px-5 py-10 text-center" role="status">
        <span className={`grid size-14 place-items-center rounded-2xl ${stages[tab].tone}`}><Inbox size={28}/></span>
        <h3>{t('Nothing in this stage.','لا توجد مهام في هذه المرحلة.')}</h3>
        <p className="max-w-md text-sm text-[var(--muted)]">{t(tab===0?'Everything has been prepared. Check awaiting shipment for the next step.':tab===1?'Prepared items will appear here when you mark them ready.':'Delivered items will appear here after the handover is confirmed.',tab===0?'تم تجهيز كل القطع. انتقل إلى «بانتظار الشحن» للخطوة التالية.':tab===1?'تظهر القطع هنا بعد تعليمها كجاهزة.':'تظهر القطع هنا بعد تأكيد التسليم.')}</p>
        <button onClick={()=>setTab(tab===0?1:0)}>{t(tab===0?'View awaiting shipment':'View new tasks',tab===0?'عرض ما ينتظر الشحن':'عرض المهام الجديدة')}</button>
      </div>:visible.map(({p,i})=>{const Icon=categoryIcons[i];return <article key={p} className="rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-extrabold ${stages[tab].tone}`}><Clock size={13}/>{tab===0?(i===0?t('Customer waiting','الزبون ينتظر'):t('Prepare today','تجهيز اليوم')):t(stages[tab].detail,stages[tab].detailAr)}</span>
          <bdi className="text-xs font-bold text-[var(--muted)]">SD-{2418-i}</bdi>
        </div>
        <div className="mt-5 flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-[var(--line)] bg-[var(--cream)] text-[var(--olive)]"><Icon size={24}/></span>
          <div className="min-w-0"><h3 className="text-lg! font-black! text-[var(--ink)]">{products[p][ar?1:0]}</h3><p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-[var(--muted)]"><MapPin size={12}/>{t('1 item · Ramallah · requested by Lina','قطعة واحدة · رام الله · طلبت لينا التجهيز')}</p></div>
        </div>
        <div className="mt-4 rounded-2xl bg-[var(--cream)] px-4 py-3 text-sm">{i===0?t('Roll carefully. Keep the label visible for pickup.','لفّها بعناية. اترك الملصق ظاهراً للاستلام.'):i===1?t('Check the bulb and wrap the brass base.','افحص اللمبة وغلّف القاعدة النحاسية.'):t('Check the colour: olive. Pack in a clean bag.','تأكد من اللون: زيتوني. ضعها في كيس نظيف.')}</div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-xs text-[var(--muted)]"><Check size={14}/>{t(tab===0?'Check item and quantity before packing.':tab===1?'Packed and set aside for handover.':'Delivery confirmed in this demo.',tab===0?'تحقّق من الصنف والعدد قبل التغليف.':tab===1?'مغلّفة وجاهزة للتسليم.':'تأكيد التسليم في هذه التجربة.')}</span>
          {tab<2?<button className={`w-full! rounded-xl! md:w-auto! ${tab===0?'border-[var(--olive)]! bg-[var(--olive)]! text-[var(--paper)]!':'border-[#456b86]! bg-[#456b86]! text-[var(--paper)]!'}`} onClick={()=>advance(i)}>{tab===0?<Check size={18}/>:<PackageCheck size={18}/>} {tab===0?t('Mark prepared','تم التجهيز'):t('Confirm delivered · demo','تأكيد التسليم · تجربة')}<ArrowRight size={16}/></button>:<span className="flex items-center gap-2 rounded-xl bg-[var(--sage)] px-4 py-3 text-sm font-extrabold text-[var(--olive)]"><PackageCheck size={18}/>{t('Delivered · demo','تم التسليم · تجربة')}</span>}
        </div>
      </article>})}
    </section>
    <aside className="flex items-start gap-3 rounded-2xl bg-[var(--sage)] px-5 py-4 text-sm"><PackageCheck size={22} className="shrink-0 text-[var(--olive)]"/><p>{t('A good handover makes someone’s day. No customer details needed here — the online team handles the conversation.','التجهيز المرتّب يسعد الزبون. لا تحتاج تفاصيل الزبون هنا — الفريق الإلكتروني يتابع المحادثة.')}</p></aside>
  </div>;
}

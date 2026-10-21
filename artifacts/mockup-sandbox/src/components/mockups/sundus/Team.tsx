import {useState,type FormEvent} from 'react';
import {Plus,Users,Pencil,Trash2,RotateCcw,MapPin,ShieldCheck,UserRound,LockKeyhole} from 'lucide-react';
import {Shell,useS,stores,roles,roleNames,Modal,type Role} from './_shared';
import {ManagerOverview} from './ManagerOverview';

type Person={en:string;ar:string;role:Role;store:number;active:boolean;pending?:boolean};

export function Team(){return <Shell screen="Team"><TeamContent/></Shell>}

function TeamContent(){
  const {t,ar,role,state,notify}=useS();
  const [invite,setInvite]=useState(false);
  const [deactivate,setDeactivate]=useState<number|null>(null);
  const [filter,setFilter]=useState('all');
  const [edit,setEdit]=useState<number|null>(null);
  const [error,setError]=useState('');
  const [people,setPeople]=useState<Person[]>([
    {en:'Rana Khalil',ar:'رنا خليل',role:'store_manager',store:0,active:true},
    {en:'Yazan Nasser',ar:'يزن ناصر',role:'store_staff',store:0,active:true},
    {en:'Hala Odeh',ar:'هالة عودة',role:'store_staff',store:0,active:true},
    {en:'Lina Masri',ar:'لينا المصري',role:'online_lead',store:-1,active:true},
    {en:'Sami Mansour',ar:'سامي منصور',role:'store_manager',store:1,active:true},
    {en:'Nour Hamdan',ar:'نور حمدان',role:'store_manager',store:2,active:true},
    {en:'Dima Salim',ar:'ديما سليم',role:'store_manager',store:3,active:true},
    {en:'Maha Faris',ar:'مها فارس',role:'online_agent',store:-1,active:true},
    {en:'Sundus Darwish',ar:'سندس درويش',role:'owner',store:-1,active:true},
  ]);
  const owner=role==='owner';
  const canManage=(p:Person)=>owner?p.role!=='owner':role==='store_manager'&&p.role==='store_staff'&&p.store===0;
  const visible=people.map((p,i)=>({p,i})).filter(({p})=>owner?(filter==='all'||p.store===Number(filter)):p.store===0);
  const closeEdit=()=>{setEdit(null);setError('')};
  const saveEdit=(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if(edit===null||!canManage(people[edit])||state==='offline')return;
    const d=new FormData(e.currentTarget);
    const en=String(d.get('en')||'').trim(),nameAr=String(d.get('ar')||'').trim();
    if(en.length<2||nameAr.length<2||en.length>80||nameAr.length>80){
      setError(t('Enter both full names, between 2 and 80 characters.','أدخل الاسمين الكاملين، من حرفين إلى ٨٠ حرفاً.'));
      return;
    }
    setPeople(current=>current.map((p,i)=>i===edit?{...p,en,ar:nameAr}:p));
    closeEdit();
    notify(t('Teammate updated locally · preview only.','تم تعديل الزميل محلياً · معاينة فقط.'));
  };

  return <div className="grid gap-5">
    {role==='store_manager'&&<ManagerOverview/>}
    <div className="card sage row between">
      <div className="row"><Users size={30}/><div>
        <h2>{owner?t('Everyone, together','الجميع معاً'):t('Your Ramallah team','فريقك في رام الله')}</h2>
        <p className="mt-1 text-sm">{owner?t('Owner view · All stores and online team','عرض المالك · كل الفروع والفريق الإلكتروني'):t('Manager view · Manage your own store’s staff only.','عرض المدير · إدارة موظفي فرعك فقط.')}</p>
      </div></div>
      <button className="primary" disabled={state==='offline'||(!owner&&role!=='store_manager')} onClick={()=>{setError('');setInvite(true)}}><Plus size={18}/>{t('Invite teammate','دعوة زميل')}</button>
    </div>
    {!owner&&<>
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <h2 className="text-lg!">{t('People at your store','زملاؤك في الفرع')} <span className="ms-1 text-sm font-semibold text-[var(--muted)]">({visible.length})</span></h2>
        <span className="flex items-center gap-1.5 text-xs text-[var(--olive)]"><MapPin size={14}/>{t('Ramallah only','فرع رام الله فقط')}</span>
      </div>
      <p className="px-1 text-xs leading-relaxed text-[var(--muted)]">{t('Local demo · edits, invitations and access changes reset when you leave. No account is changed and no invitation is sent.','تجربة محلية · تُعاد التعديلات والدعوات وحالات الوصول عند المغادرة. لا يتغيّر أي حساب ولا تُرسل أي دعوة.')}</p>
    </>}
    {owner&&<select aria-label={t('Team scope','نطاق الفريق')} value={filter} onChange={e=>setFilter(e.target.value)}>
      <option value="all">{t('Everyone','الجميع')}</option>{stores.map((s,i)=><option key={i} value={i}>{s[ar?1:0]}</option>)}<option value="-1">{t('Online & owner','الفريق الإلكتروني والمالك')}</option>
    </select>}

    {/* Keep the existing owner directory/list; the card refactor is manager-only. */}
    <section className={owner?'card':'grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3'} aria-label={t('Staff directory','دليل الموظفين')}>
      {visible.map(({p,i})=>owner?<div key={i} className="countrow">
        <div className="person"><span className="avatar">{(ar?p.ar:p.en).split(' ').map(x=>x[0]).join('')}</span><div><h3>{ar?p.ar:p.en}</h3><p className="muted">{t(...roleNames[p.role])} · {p.store<0?t('All stores','كل الفروع'):stores[p.store][ar?1:0]}</p></div></div>
        <div className="row"><span className={`chip ${p.pending?'yellow':!p.active?'neutral':''}`}>{p.pending?t('Invited','مدعو'):p.active?t('Active','نشط'):t('Inactive','معطّل')}</span>{canManage(p)&&<button disabled={state==='offline'} onClick={()=>p.active?setDeactivate(i):(setPeople(current=>current.map((x,j)=>j===i?{...x,active:true}:x)),notify(t('Reactivated · simulated','أُعيد تفعيله · محاكاة')))}>{p.active?t('Deactivate','تعطيل'):t('Reactivate','إعادة التفعيل')}</button>}</div>
      </div>:<article key={i} className={`flex min-w-0 flex-col rounded-3xl border border-[var(--line)] bg-[var(--paper)] p-5 ${!p.active?'border-dashed':''}`}>
        <div className="flex items-start justify-between gap-3">
          <span aria-hidden="true" className={`grid size-16 shrink-0 place-items-center rounded-[22px] text-xl font-black ${p.role==='store_manager'?'bg-[var(--olive)] text-[var(--paper)]':'bg-[var(--sage)] text-[var(--olive)]'}`}>{(ar?p.ar:p.en).split(' ').map(x=>x[0]).join('')}</span>
          <span className={`mt-1 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-extrabold ${p.pending?'bg-[var(--yellow)] text-[#806422]':p.active?'bg-[var(--sage)] text-[var(--olive)]':'bg-[var(--cream)] text-[var(--muted)]'}`}><span className="size-1.5 rounded-full bg-current"/>{p.pending?t('Invited','مدعو'):p.active?t('Active','نشط'):t('Inactive','معطّل')}</span>
        </div>
        <h3 className="mt-4! break-words text-xl! font-black!">{ar?p.ar:p.en}</h3>
        <p className="mt-1 flex items-center gap-1.5 text-sm font-extrabold text-[var(--olive)]">{p.role==='store_manager'?<ShieldCheck size={15}/>:<UserRound size={15}/>} {t(...roleNames[p.role])}</p>
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]"><MapPin size={13}/>{stores[p.store][ar?1:0]}</p>
        <div className="mt-5 flex flex-1 items-end justify-between gap-2 border-t border-[var(--line)] pt-3">
          <span className="pb-3 text-xs text-[var(--muted)]">{canManage(p)?t('Store staff access','صلاحية موظف الفرع'):t('Manager access','صلاحية مدير الفرع')}</span>
          {canManage(p)?<div className="flex gap-1.5">
            <button className="size-12! min-h-12! shrink-0 rounded-xl! p-0!" disabled={state==='offline'} aria-label={t(`Edit ${p.en}`,`تعديل ${p.ar}`)} title={t(`Edit ${p.en}`,`تعديل ${p.ar}`)} onClick={()=>{setError('');setEdit(i)}}><Pencil size={19}/></button>
            {p.active?<button className="size-12! min-h-12! shrink-0 rounded-xl! border-transparent! bg-[var(--red)]! p-0! text-[#934b3c]!" disabled={state==='offline'} aria-label={t(`Deactivate ${p.en}`,`تعطيل ${p.ar}`)} title={t(`Deactivate ${p.en} · keep their record`,`تعطيل ${p.ar} · الاحتفاظ بالسجل`)} onClick={()=>setDeactivate(i)}><Trash2 size={19}/></button>:<button className="size-12! min-h-12! shrink-0 rounded-xl! p-0! text-[var(--olive)]!" disabled={state==='offline'} aria-label={t(`Reactivate ${p.en}`,`إعادة تفعيل ${p.ar}`)} title={t(`Reactivate ${p.en}`,`إعادة تفعيل ${p.ar}`)} onClick={()=>{setPeople(current=>current.map((x,j)=>j===i?{...x,active:true}:x));notify(t('Reactivated locally · preview only.','أُعيد تفعيله محلياً · معاينة فقط.'))}}><RotateCcw size={19}/></button>}
          </div>:<span className="grid size-12 place-items-center text-[var(--muted)]" title={t('Only staff in your own store can be managed.','يمكنك إدارة موظفي فرعك فقط.')}><LockKeyhole size={17}/></span>}
        </div>
      </article>)}
      {visible.length===0&&<div className="grid justify-items-center gap-3 rounded-3xl border border-dashed border-[var(--line)] p-8 text-center md:col-span-2 xl:col-span-3"><Users size={32}/><h3>{t('No teammates in this view yet.','لا يوجد أعضاء في هذا العرض بعد.')}</h3><p className="text-sm text-[var(--muted)]">{t('Choose another store or invite a teammate.','اختر فرعاً آخر أو ادعُ زميلاً.')}</p></div>}
    </section>
    {!owner&&<div className="flex items-start gap-2 rounded-2xl bg-[var(--sage)] px-4 py-3 text-xs text-[var(--olive)]"><ShieldCheck size={17} className="shrink-0"/><p>{t('Deactivation keeps the staff record. You can reactivate them here. Managers cannot change their own access or manage other branches.','التعطيل يحتفظ بسجل الموظف ويمكنك إعادة تفعيله هنا. لا يمكن للمدير تعديل صلاحياته أو إدارة الفروع الأخرى.')}</p></div>}

    {edit!==null&&canManage(people[edit])&&<Modal title={t('Edit teammate','تعديل بيانات الزميل')} onClose={closeEdit}>
      <form onSubmit={saveEdit}>
        <p className="mb-5 text-sm text-[var(--muted)]">{t('Update their display names. Role and store stay the same. Local preview only.','عدّل اسمي العرض. يبقى الدور والفرع دون تغيير. معاينة محلية فقط.')}</p>
        <label>{t('Full name · English','الاسم الكامل · الإنجليزية')}<input name="en" dir="ltr" required minLength={2} maxLength={80} autoComplete="off" defaultValue={people[edit].en} aria-invalid={!!error} aria-describedby={error?'team-edit-error':undefined}/></label>
        <label>{t('Full name · Arabic','الاسم الكامل · العربية')}<input name="ar" dir="rtl" required minLength={2} maxLength={80} autoComplete="off" defaultValue={people[edit].ar} aria-invalid={!!error} aria-describedby={error?'team-edit-error':undefined}/></label>
        <div className="mb-4 rounded-2xl bg-[var(--sage)] px-4 py-3 text-sm font-bold">{t(...roleNames[people[edit].role])} · {stores[people[edit].store][ar?1:0]}</div>
        {error&&<p id="team-edit-error" role="alert" className="mb-4 text-sm font-bold text-[#934b3c]">{error}</p>}
        <div className="flex flex-wrap gap-2"><button type="button" onClick={closeEdit}>{t('Cancel','إلغاء')}</button><button className="primary flex-1" type="submit" disabled={state==='offline'}><ShieldCheck size={17}/>{t('Save changes · demo','حفظ التعديلات · تجربة')}</button></div>
      </form>
    </Modal>}

    {invite&&<Modal title={t('A new teammate.','زميل جديد.')} onClose={()=>setInvite(false)}>
      <form onSubmit={e=>{
        e.preventDefault();
        if(state==='offline'||(!owner&&role!=='store_manager'))return;
        const d=new FormData(e.currentTarget),name=String(d.get('name')||'').trim(),contact=String(d.get('contact')||'').trim();
        if(name.length<2||(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)&&!/^\+?[\d\s()-]{7,24}$/.test(contact))){
          setError(t('Enter a full name and a valid phone number or email.','أدخل اسماً كاملاً ورقم هاتف أو بريداً إلكترونياً صالحاً.'));return;
        }
        setPeople(current=>[...current,{en:name,ar:name,role:owner?(d.get('role')||'store_staff') as Role:'store_staff',store:owner?Number(d.get('store')):0,active:true,pending:true}]);
        setInvite(false);setError('');
        notify(t('Invitation preview created. No message was sent.','أُنشئت دعوة تجريبية. لم تُرسل أي رسالة.'));
      }}>
        <label>{t('Name','الاسم')}<input name="name" required minLength={2} maxLength={80} placeholder={t('Teammate’s name','اسم الزميل')}/></label>
        <label>{t('Phone or email','الهاتف أو البريد')}<input name="contact" required maxLength={120} placeholder="059 812 3456"/></label>
        {owner&&<><label>{t('Role','الدور')}<select name="role">{roles.map(r=><option value={r} key={r}>{t(...roleNames[r])}</option>)}</select></label><label>{t('Store / team','الفرع / الفريق')}<select name="store">{stores.map((s,i)=><option value={i} key={i}>{s[ar?1:0]}</option>)}<option value="-1">{t('Online / all stores','إلكتروني / كل الفروع')}</option></select></label></>}
        {!owner&&<div className="note">{t('Store staff · Ramallah. Your invitation is limited to your own store.','موظف الفرع · رام الله. الدعوة متاحة لفرعك فقط.')}</div>}
        {error&&<p role="alert" className="mt-3 text-sm font-bold text-[#934b3c]">{error}</p>}
        <button className="primary mt-5 w-full" disabled={state==='offline'}>{t('Create invitation · demo','إنشاء دعوة · تجربة')}</button>
      </form>
    </Modal>}

    {deactivate!==null&&canManage(people[deactivate])&&<Modal title={t('Deactivate teammate?','تعطيل الزميل؟')} onClose={()=>setDeactivate(null)}>
      <p className="font-extrabold">{ar?people[deactivate].ar:people[deactivate].en}</p>
      <p className="mt-3 text-sm">{t('In the real app, this would remove sign-in access while keeping their record and previous counts. Here, only the local preview changes. Nothing is deleted.','في التطبيق الفعلي، يوقف التعطيل تسجيل الدخول مع الاحتفاظ بالسجل والجردات السابقة. هنا تتغيّر المعاينة المحلية فقط. لا يُحذف أي سجل.')}</p>
      <div className="mt-6 flex flex-wrap gap-2"><button onClick={()=>setDeactivate(null)}>{t('Keep active','إبقاء نشطاً')}</button><button className="danger" disabled={state==='offline'} onClick={()=>{
        if(!canManage(people[deactivate]))return;
        setPeople(current=>current.map((p,i)=>i===deactivate?{...p,active:false,pending:false}:p));
        setDeactivate(null);notify(t('Teammate deactivated · simulated','تم تعطيل الزميل · محاكاة'));
      }}><Trash2 size={17}/>{t('Deactivate · demo','تعطيل · تجربة')}</button></div>
    </Modal>}
  </div>;
}

import { useEffect, useRef, useState } from "react";
import { isLead, memberErrors, validateMember, type Member, type MemberCommand, type MemberFields, type MemberStatus } from "./members";
import { dateText, type T } from "./ui";

const statuses: Record<MemberStatus,[string,string]> = {active:["Active","نشط"],inactive:["Inactive","غير نشط"],pending:["Invitation Pending","الدعوة معلّقة"]};
const blank: MemberFields = {name:"",method:"email",email:"",phone:"",notes:""};
export function MemberManagement({members,actor,ar,t,offline,run}:{
  members:Member[]; actor:string; ar:boolean; t:T; offline:boolean;
  run:(command:MemberCommand)=>{error?:string};
}) {
  const [search,setSearch] = useState("");
  const [status,setStatus] = useState("");
  const [view,setView] = useState("normal");
  const [mode,setMode] = useState<""|"add"|"edit"|"deactivate"|"reactivate">("");
  const [id,setId] = useState("");
  const [fields,setFields] = useState(blank);
  const [review,setReview] = useState(false);
  const [token,setToken] = useState("");
  const [error,setError] = useState("");
  const [feedback,setFeedback] = useState("");
  const [reason,setReason] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const focusReturn = useRef<HTMLElement|null>(null);
  const allowed = isLead(members,actor);
  useEffect(() => {
    if (mode && allowed) { focusReturn.current=document.activeElement as HTMLElement; dialog.current?.showModal(); }
    else { dialog.current?.close(); focusReturn.current?.focus(); }
  },[mode,allowed]);
  const lead = members.find(m => m.id === actor);
  const team = members.filter(m => m.team === lead?.team && m.role === "online_agent");
  const filtered = team.filter(m => (!status || m.status === status) && `${m.name.join(" ")} ${m.email} ${m.phone}`.toLowerCase().includes(search.toLowerCase()));
  const selected = members.find(m => m.id === id);
  const open = (next: typeof mode, m?:Member) => {
    setId(m?.id ?? ""); setFields(m ? {name:m.name[ar?1:0],method:m.method,email:m.email,phone:m.phone,notes:m.notes} : blank);
    setError("");setFeedback("");setReason("");setReview(false);setToken(crypto.randomUUID());setMode(next);
  };
  const reset = () => {setSearch("");setStatus("");setView("normal");};
  const submit = () => {
    if (offline) {setError("offline");return;}
    if (mode === "add" || mode === "edit") {
      const issue=validateMember(fields); if(issue){setError(issue);return;}
      if(mode === "add" && !review){setError("");setReview(true);return;}
    }
    const c:MemberCommand = mode === "add" ? {kind:"member",action:"agent_added",actor,fields,token}
      : mode === "edit" ? {kind:"member",action:"agent_updated",actor,id,fields}
      : {kind:"member",action:mode === "deactivate" ? "agent_deactivated" : "agent_reactivated",actor,id,reason};
    const result=run(c);
    if(result.error){setError(result.error);return;}
    setFeedback(mode === "add"
      ? t("Agent added to the mock team. Invitation Pending. No invitation was sent.","تمت إضافة الموظف إلى الفريق التجريبي. الدعوة معلّقة. لم يتم إرسال أي دعوة.")
      : t("Changes saved locally. Activity recorded; reservation history preserved.","حُفظت التغييرات محلياً وسُجّل النشاط؛ تم الاحتفاظ بسجل الحجوزات."));
    setMode("");
  };
  if(!allowed) return null;
  return <section className="card">
    <div className="row between"><div><div className="eyebrow">{t("YOUR ASSIGNED TEAM · LOCAL DEMO","فريقك المعيّن · تجربة محلية")}</div><h2>{t("Online Team","فريق الأونلاين")}</h2></div>
      <button className="primary" disabled={offline} onClick={()=>open("add")}>{t("Add Online Agent","إضافة موظف أونلاين")}</button></div>
    <p className="muted">{t("Fictional teammates. Manage access without changing a single promise.","أعضاء وهميون. إدارة الوصول مع الاحتفاظ بجميع الحجوزات.")}</p>
    {feedback && <p role="status" className="note">{feedback}</p>}
    <div className="reservation-filters">
      <label>{t("Search name or contact","بحث بالاسم أو وسيلة الاتصال")}<input value={search} onChange={e=>setSearch(e.target.value)}/></label>
      <label>{t("Account status","حالة الحساب")}<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">{t("All statuses","كل الحالات")}</option>{Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{t(...v)}</option>)}</select></label>
      <button onClick={reset}>{t("Reset filters","إعادة ضبط المرشحات")}</button>
    </div>
    {view === "loading" ? <div role="status" aria-busy="true"><p>{t("Loading team preview…","جارٍ تحميل عرض الفريق…")}</p><div className="skeleton" style={{height:120}}/><button onClick={reset}>{t("Finish loading preview","إنهاء معاينة التحميل")}</button></div>
      : view === "error" ? <div role="alert" className="note"><h3>{t("Team could not be displayed.","تعذّر عرض الفريق.")}</h3><button onClick={reset}>{t("Retry","إعادة المحاولة")}</button></div>
      : !filtered.length || view === "empty" ? <div className="note"><h3>{t("No agents to show.","لا موظفين للعرض.")}</h3><p>{t("Try another search or add a fictional teammate.","جرّب بحثاً آخر أو أضف عضواً وهمياً.")}</p><button onClick={reset}>{t("Reset view","إعادة ضبط العرض")}</button></div>
      : <div className="member-list">{filtered.map(m=><article className="member-card" key={m.id}>
        <div><span className={`status-badge ${m.status === "inactive" ? "status-Cancelled" : ""}`}>{t(...statuses[m.status])}</span><h3>{m.name[ar?1:0]}</h3><small>{t("Online Agent","موظف أونلاين")} · <bdi>online_agent</bdi></small><small><bdi>{m.email}</bdi></small><small><bdi>{m.phone}</bdi></small></div>
        <div><small>{t("Date added","تاريخ الإضافة")}: {dateText(m.added,ar)}</small><small>{t("Added by","أُضيف بواسطة")}: {members.find(a=>a.id === m.addedBy)?.name[ar?1:0] ?? m.addedBy}</small></div>
        <div className="row"><button disabled={offline} onClick={()=>open("edit",m)}>{t("Edit","تعديل")}</button><button disabled={offline} onClick={()=>open(m.status === "inactive" ? "reactivate" : "deactivate",m)}>{m.status === "inactive" ? t("Reactivate","إعادة التفعيل") : t("Deactivate","تعطيل")}</button></div>
      </article>)}</div>}
    <details className="form-actions"><summary>{t("Prototype review states","حالات مراجعة النموذج")}</summary><label>{t("Team view only","عرض الفريق فقط")}<select value={view} onChange={e=>setView(e.target.value)}>{[["normal","Normal","عادي"],["loading","Loading","تحميل"],["empty","Empty","فارغ"],["error","Error","خطأ"]].map(([v,en,a])=><option key={v} value={v}>{t(en,a)}</option>)}</select></label></details>
    <dialog ref={dialog} className="member-dialog" dir={ar?"rtl":"ltr"} aria-labelledby="member-title" onCancel={()=>setMode("")}>
      <h2 id="member-title">{mode === "add" ? t("Add Online Agent","إضافة موظف أونلاين") : mode === "edit" ? t("Edit agent details","تعديل بيانات الموظف") : mode === "deactivate" ? t("Deactivate agent?","تعطيل الموظف؟") : t("Restore account status?","استعادة حالة الحساب؟")}</h2>
      <form onSubmit={e=>{e.preventDefault();submit();}} noValidate>
        {(mode === "add" || mode === "edit") && !review ? <>
          <label>{t("Full name · required","الاسم الكامل · مطلوب")}<input autoFocus value={fields.name} maxLength={100} aria-invalid={error==="name"} onChange={e=>setFields({...fields,name:e.target.value})}/>{error==="name" && <small>{t(...memberErrors.name)}</small>}</label>
          <label>{t("Primary contact method","وسيلة الاتصال الأساسية")}<select value={fields.method} onChange={e=>setFields({...fields,method:e.target.value as "email"|"phone"})}><option value="email">{t("Email","البريد الإلكتروني")}</option><option value="phone">{t("Phone","الهاتف")}</option></select></label>
          {(["email","phone"] as const).map(k=><label key={k}>{k==="email" ? t("Email","البريد الإلكتروني") : t("Phone","الهاتف")} · {fields.method===k ? t("required","مطلوب") : t("optional","اختياري")}<input type={k==="email"?"email":"tel"} dir="ltr" value={fields[k]} maxLength={160} aria-invalid={error===k} onChange={e=>setFields({...fields,[k]:e.target.value})}/>{error===k && <small>{t(...memberErrors[k])}</small>}</label>)}
          <label>{t("Notes · optional","ملاحظات · اختياري")}<textarea value={fields.notes} maxLength={500} onChange={e=>setFields({...fields,notes:e.target.value})}/></label>
          <p>{t("Role · fixed","الدور · ثابت")}: <bdi>online_agent</bdi></p>
        </> : review ? <div className="note"><h3>{t("Review before adding","المراجعة قبل الإضافة")}</h3><p>{fields.name}</p><p><bdi>{fields.email}</bdi> · <bdi>{fields.phone}</bdi></p><p>{fields.notes}</p><p>online_agent</p><p>{t("Invitation Pending. This demo sends no email or SMS.","الدعوة معلّقة. هذه التجربة لا ترسل بريداً أو رسائل نصية.")}</p></div>
        : <><p>{selected?.name[ar?1:0]}</p><p>{t("Reservations and historical activity will be preserved. Pending invitations remain pending when restored.","سيتم الاحتفاظ بالحجوزات وسجل النشاط. تبقى الدعوات المعلّقة كما هي عند الاستعادة.")}</p><label>{t("Reason · optional","السبب · اختياري")}<textarea value={reason} maxLength={500} onChange={e=>setReason(e.target.value)}/></label></>}
        {error && <p role="alert" className="note error">{t(...(memberErrors[error] ?? memberErrors.transition))}</p>}
        <div className="row form-actions"><button type="button" onClick={()=>setMode("")}>{t("Cancel","إلغاء")}</button>{review && <button type="button" onClick={()=>setReview(false)}>{t("Back to edit","العودة للتعديل")}</button>}<button className="primary" type="submit" disabled={offline}>{mode==="add" && !review ? t("Review agent","مراجعة الموظف") : t("Confirm","تأكيد")}</button></div>
      </form>
    </dialog>
  </section>;
}

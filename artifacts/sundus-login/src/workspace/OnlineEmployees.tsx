import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { UserPlus, Search, Pencil, UserX, UserCheck } from "lucide-react";
import { useSundusAccess, useSundusUserAction, getSundusAccessQueryKey, getSundusWorkspaceQueryKey, getSundusOnlineSalesQueryKey, type Person } from "@workspace/api-client-react";
import { AddEmployee } from "./AddEmployee";
import "./onlineLead.css";

type T = (en: string, ar: string) => string;
type Pending = { person: Person; kind: "profile" | "deactivate" | "activate" };
const errorText = (e: unknown) => (e as { data?: { error?: string } })?.data?.error;
const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map(s => s[0]).join("").toUpperCase();

export function OnlineEmployees({ actor, ar, t, offline }: { actor: string; ar: boolean; t: T; offline: boolean }) {
  const access = useSundusAccess({ query: { queryKey: [...getSundusAccessQueryKey(), actor], refetchInterval: 5000 } });
  const blocked=offline||access.isError;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "inactive">("all");
  const [adding, setAdding] = useState(false);
  const [dialog, setDialog] = useState<Pending>();
  const agents = useMemo(() => (access.data?.users ?? []).filter(u => u.role === "online_agent"), [access.data]);
  const shown = agents.filter(u => (status === "all" || (status === "active") === u.active)
    && (u.name + " " + u.identifier).toLowerCase().includes(search.trim().toLowerCase()));
  const activeCount = agents.filter(a => a.active).length;
  return <section className="lead-panel" aria-labelledby="lead-employees-title">
    <div className="lead-head">
      <div><div className="eyebrow">{t("Your online team", "فريقك الإلكتروني")}</div>
        <h2 id="lead-employees-title">{t("Employees", "الموظفون")}</h2>
        <p className="muted">{access.data ? t(`${activeCount} active, ${agents.length - activeCount} inactive`, `${activeCount} نشط، ${agents.length - activeCount} غير نشط`) : t("Online agents you lead.", "الموظفون الإلكترونيون في فريقك.")}</p></div>
      <button className="primary" disabled={blocked} onClick={() => setAdding(true)}><UserPlus size={17}/>{t("Add new employee", "إضافة موظف جديد")}</button>
    </div>
    {access.isError&&access.data&&<p className="note error" role="alert">{t("Updates are unavailable. These records may be outdated.","التحديثات غير متاحة. قد تكون هذه السجلات قديمة.")}<button onClick={()=>access.refetch()}>{t("Retry","إعادة المحاولة")}</button></p>}
    <div className="lead-filters">
      <label className="search"><Search size={17}/><span className="sr-only">{t("Search employees", "ابحث عن موظف")}</span><input aria-label={t("Search employees", "ابحث عن موظف")} placeholder={t("Name or email", "الاسم أو البريد")} value={search} onChange={e => setSearch(e.target.value)}/></label>
      <div className="seg" role="group" aria-label={t("Status filter", "تصفية الحالة")}>
        {(["all", "active", "inactive"] as const).map(s => <button key={s} aria-pressed={status === s} className={status === s ? "active" : ""} onClick={() => setStatus(s)}>{s === "all" ? t("All", "الكل") : s === "active" ? t("Active", "نشط") : t("Inactive", "غير نشط")}</button>)}
      </div>
    </div>
    {access.isLoading ? <div className="lead-skel" role="status" aria-label={t("Loading employees", "جارٍ تحميل الموظفين")}><i/><i/><i/></div>
      : access.isError && !access.data ? <div className="note error" role="alert"><p>{t("Could not load your employees.", "تعذر تحميل الموظفين.")}</p><button onClick={() => access.refetch()}>{t("Retry", "إعادة المحاولة")}</button></div>
      : !agents.length ? <div className="lead-empty"><h3>{t("No online employees yet.", "لا يوجد موظفون إلكترونيون بعد.")}</h3><p className="muted">{t("Add your first agent to give them a private login.", "أضف أول موظف لتمنحه حساب دخول خاصاً.")}</p><button className="primary" disabled={offline} onClick={() => setAdding(true)}>{t("Add new employee", "إضافة موظف جديد")}</button></div>
      : !shown.length ? <div className="lead-empty"><h3>{t("No employee matches.", "لا يوجد موظف مطابق.")}</h3><button onClick={() => { setSearch(""); setStatus("all"); }}>{t("Clear filters", "مسح التصفية")}</button></div>
      : <ul className="lead-people" aria-label={t("Employee list", "قائمة الموظفين")}>
        {shown.map(p => <li key={p.id} className={p.active ? "" : "inactive"}>
          <span className="avatar" aria-hidden>{initials(p.name)}</span>
          <div className="who"><strong>{p.name}</strong><small dir="ltr">{p.identifier}</small></div>
          <span className={`chip ${p.active ? "" : "neutral"}`}>{p.active ? t("Active", "نشط") : t("Inactive", "غير نشط")}</span>
          <div className="acts">
            <button disabled={blocked} aria-label={t(`Edit ${p.name}`, `تعديل ${p.name}`)} onClick={() => setDialog({ person: p, kind: "profile" })}><Pencil size={15}/>{t("Edit name", "تعديل الاسم")}</button>
            {p.active ? <button className="danger" disabled={blocked} aria-label={t(`Remove ${p.name}`, `إزالة ${p.name}`)} onClick={() => setDialog({ person: p, kind: "deactivate" })}><UserX size={15}/>{t("Remove access", "إزالة الوصول")}</button>
              : <button disabled={blocked} aria-label={t(`Reactivate ${p.name}`, `إعادة تفعيل ${p.name}`)} onClick={() => setDialog({ person: p, kind: "activate" })}><UserCheck size={15}/>{t("Reactivate", "إعادة التفعيل")}</button>}
          </div>
        </li>)}
      </ul>}
    <p className="muted lead-foot">{t("Removing an employee deactivates their login. Their orders and sales history stay in records.", "إزالة الموظف توقف حساب دخوله فقط. تبقى طلباته وسجل مبيعاته محفوظة.")}</p>
    {adding && <AddEmployee ar={ar} onlineOnly close={() => setAdding(false)}/>}
    {dialog && <EmployeeAction key={dialog.person.id + dialog.kind} pending={dialog} t={t} offline={blocked} close={() => setDialog(undefined)}/>}
  </section>;
}

function EmployeeAction({ pending, t, offline, close }: { pending: Pending; t: T; offline: boolean; close: () => void }) {
  const { person, kind } = pending;
  const mutation = useSundusUserAction();
  const cache = useQueryClient();
  const [name, setName] = useState(person.name);
  const [error, setError] = useState("");
  const busy = mutation.isPending;
  const submit = async () => {
    setError("");
    const trimmed = name.trim();
    if (kind === "profile" && !trimmed) { setError(t("Name is required.", "الاسم مطلوب.")); return; }
    try {
      await mutation.mutateAsync({ data: kind === "profile" ? { id: person.id, action: "profile", name: trimmed } : { id: person.id, action: kind } });
      await Promise.all([getSundusAccessQueryKey(), getSundusWorkspaceQueryKey(), getSundusOnlineSalesQueryKey()].map(queryKey => cache.invalidateQueries({ queryKey })));
      close();
    } catch (e) { setError(errorText(e) || t("Could not confirm the update. Refresh the employee list before retrying.", "تعذر تأكيد التحديث. حدّث قائمة الموظفين قبل إعادة المحاولة.")); }
  };
  const title = kind === "profile" ? t(`Edit ${person.name}`, `تعديل ${person.name}`) : kind === "deactivate" ? t(`Remove ${person.name} from your team?`, `إزالة ${person.name} من فريقك؟`) : t(`Reactivate ${person.name}?`, `إعادة تفعيل ${person.name}؟`);
  const modal=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const previous=document.activeElement as HTMLElement|null,element=modal.current;
    if(element){if(typeof element.showModal==="function")element.showModal();else element.open=true;}
    return ()=>{if(element&&typeof element.close==="function")element.close();previous?.focus();};
  },[]);
  return <dialog ref={modal} className="lead-action-dialog" aria-labelledby="lead-action-title" onCancel={e=>{e.preventDefault();if(!busy)close();}}>
    <div className="card modal">
      <h2 id="lead-action-title">{title}</h2>
      <form onSubmit={e => { e.preventDefault(); void submit(); }}>
        {kind === "profile" ? <>
          <label>{t("Full name", "الاسم الكامل")}<input autoFocus required maxLength={150} disabled={busy} value={name} onChange={e => setName(e.target.value)}/></label>
          <p className="muted">{t("Email, role and team can't be changed here.", "لا يمكن تغيير البريد أو الدور أو الفريق هنا.")}</p>
        </> : kind === "deactivate" ? <p>{t(`${person.name} will be signed out and can no longer log in. This is not a permanent delete: their orders, reservations and sales history are preserved, and you can reactivate them later.`, `سيتم تسجيل خروج ${person.name} ولن يتمكن من الدخول. هذا ليس حذفاً نهائياً: تبقى طلباته وحجوزاته وسجل مبيعاته محفوظة، ويمكنك إعادة تفعيله لاحقاً.`)}</p>
          : <p>{t(`${person.name} will be able to sign in again with their existing PIN.`, `سيتمكن ${person.name} من الدخول مجدداً برمزه الحالي.`)}</p>}
        {error && <p className="note error" role="alert">{error}</p>}
        <div className="row" style={{ marginTop: 20 }}>
          <button type="button" disabled={busy} onClick={close}>{t("Cancel", "إلغاء")}</button>
          <button type="submit" className={kind === "deactivate" ? "danger" : "primary"} disabled={busy || offline}>
            {busy ? t("Saving…", "جارٍ الحفظ…") : kind === "profile" ? t("Save name", "حفظ الاسم") : kind === "deactivate" ? t("Deactivate access", "إيقاف الوصول") : t("Reactivate", "إعادة التفعيل")}</button>
        </div>
      </form>
    </div>
  </dialog>;
}

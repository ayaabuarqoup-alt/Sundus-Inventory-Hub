import { useEffect, useState, type FormEvent } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LockKeyhole, Package, Globe } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import { useSundusAccount, useSundusLogin, useSundusLogout, useSundusChangePin, useSundusAccess,
  useSundusUserAction, useSundusValidateLink, useSundusAcceptLink, type Person, type Role, type IssuedLink } from "@workspace/api-client-react";
import { SignedInWorkspace } from "./SignedInWorkspace";
import { pinPairValid } from "./auth-input";
import { clearStaffCounts } from "./workspace/staffCountTools";
import { AddEmployee } from "./workspace/AddEmployee";
import "./sundus.css";

const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
const initialToken = new URLSearchParams(window.location.hash.slice(1)).get("reset") || "";
if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
type Translate = (en: string, ar: string) => string;
type Runner = (work: () => Promise<unknown>, success?: string) => Promise<void>;
const roleLabels: Record<Role, [string,string]> = {
  owner: ["Owner","المالك"], store_manager:["Store manager","مدير الفرع"], store_staff:["Store staff","موظف الفرع"],
  online_lead:["Online lead","مسؤول الفريق الإلكتروني"], online_agent:["Online agent","موظف إلكتروني"],
};
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>; };
function Pin({ name, label, current = false }: {name:string;label:string;current?:boolean}) {
  return <label>{label}<input name={name} type="password" inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} required placeholder="••••••" autoComplete={current ? "current-password" : "new-password"}/></label>;
}
function TeamAccess() {
  const [arabic,setArabic]=useState(()=>localStorage.getItem("sundus-language")==="ar");
  const t:Translate=(en,ar)=>arabic?ar:en;
  const [help,setHelp]=useState(false),[notice,setNotice]=useState(""),[error,setError]=useState(""),[token,setToken]=useState(initialToken);
  const account=useSundusAccount(),login=useSundusLogin(),logout=useSundusLogout(),validate=useSundusValidateLink(),accept=useSundusAcceptLink();
  const cache=useQueryClient();
  useEffect(()=>{document.documentElement.lang=arabic?"ar":"en";localStorage.setItem("sundus-language",arabic?"ar":"en");},[arabic]);
  useEffect(()=>{if(token)validate.mutate({data:{token}});},[token]);
  const run:Runner=async(work,success)=>{setError("");setNotice("");try{await work();if(success)setNotice(success);}catch{setError(t("Unable to complete this request. Check your details, wait and retry, or contact your manager.","تعذّر إكمال الطلب. تحقّق من بياناتك وانتظر ثم حاول مجدداً، أو تواصل مع مديرك."));}};
  const feedback=<>{notice&&<p className="note" role="status">{notice}</p>}{error&&<p className="note error" role="alert">{error}</p>}</>;
  const user=account.data?.user;
  if(user&&!account.isError&&!token) return <SignedInWorkspace key={user.id} accountId={user.id} arabic={arabic} setArabic={setArabic}
    account={<Account user={user} t={t} run={run}/>} feedback={feedback} logoutPending={logout.isPending}
    onLogout={()=>void run(async()=>{await logout.mutateAsync();clearStaffCounts();cache.clear();await account.refetch();})}/>;
  return <div className="sundus-auth-shell"><div className="sundus" dir={arabic?"rtl":"ltr"}>
    <header><div className="brand"><span className="brandmark"><Package size={25}/></span>{t("Sundus Stock","مخزون سندس")}</div><button onClick={()=>setArabic(!arabic)}><Globe size={16}/>{arabic?"English":"العربية"}</button></header>
    <main>{feedback}{account.isLoading?<p className="note" role="status">{t("Loading…","جارٍ التحميل…")}</p>:account.isError?<section className="note error"><p>{t("Unable to load your account.","تعذّر تحميل حسابك.")}</p><button onClick={()=>account.refetch()}>{t("Try again","حاول مجدداً")}</button></section>:
      <div className="auth"><aside className="auth-art"><div><div className="eyebrow">{t("A good day starts together","نبدأ يومنا معاً")}</div><h2>{t("Less guessing. More helping.","تخمين أقل. مساعدة أكثر.")}</h2></div><div className="abstract" aria-hidden="true"><i/><i/><i/></div><p>{t("Four stores, a small online team, and one clear view of what’s available.","أربعة فروع، فريق إلكتروني صغير، وصورة واضحة عن المتوفر.")}</p></aside>
      <section className="auth-form"><span className="chip"><LockKeyhole size={14}/>{t("Your team’s space","مساحة فريقك")}</span><div className="spacer"/>
        <h1>{token?t("Reset your PIN.","أعد تعيين رمزك."):t("Welcome back.","أهلاً بعودتك.")}</h1>
        {token?<>{validate.isPending?<p>{t("Checking reset link…","جارٍ التحقق من رابط إعادة التعيين…")}</p>:validate.isError?<p className="note error">{t("This reset link is invalid or expired.","رابط إعادة التعيين غير صالح أو منتهي.")}</p>:validate.data&&<form onSubmit={e=>{const data=values(e);if(!pinPairValid(data.pin,data.confirm)){setError(t("The PINs don’t match.","الرمزان غير متطابقين."));return;}void run(async()=>{await accept.mutateAsync({data:{token,pin:data.pin,confirm:data.confirm}});setToken("");await account.refetch();},t("PIN saved. Sign in to continue.","حُفظ الرمز. سجّل الدخول للمتابعة."));}}>
          <p>{validate.data.name}</p><Pin name="pin" label={t("New 6-digit PIN","رمز جديد من ٦ أرقام")}/><Pin name="confirm" label={t("Enter PIN again","أعد إدخال الرمز")}/><button className="primary full" disabled={accept.isPending}>{t("Save PIN","حفظ الرمز")}</button></form>}
          <button onClick={()=>setToken("")}>{t("Back to sign in","العودة للدخول")}</button></>:<>
          <p className="muted">{t("Sign in and make yourself at home.","سجّل دخولك. أنت بين أهلك.")}</p>
          <form onSubmit={e=>{const data=values(e);void run(async()=>{await login.mutateAsync({data:{identifier:data.identifier,pin:data.pin}});await account.refetch();});}}>
            <label>{t("Phone number or email","رقم الهاتف أو البريد الإلكتروني")}<input name="identifier" required maxLength={254} autoComplete="username" placeholder="name@sundus.example"/></label>
            <Pin name="pin" current label={t("Your 6-digit PIN","رمزك المكوّن من ٦ أرقام")}/>
            <button className="primary full" disabled={login.isPending}>{login.isPending?t("Signing in…","جارٍ الدخول…"):t("Sign in","دخول")}<ArrowRight size={18}/></button>
          </form><div className="spacer"/><button className="full" aria-expanded={help} onClick={()=>setHelp(!help)}>{t("Forgot your PIN?","نسيت رمز الدخول؟")}</button>
          {help&&<p className="note" style={{marginTop:12}}>{t("Ask your manager for a private PIN reset link. No email or SMS is sent automatically.","اطلب من مديرك رابطاً خاصاً لإعادة تعيين الرمز. لا يُرسل بريد أو رسالة تلقائياً.")}</p>}
          <div className="spacer"/><p className="muted">{t("Use your assigned account. The owner and authorized online leads create employee accounts; no public signup.","استخدم حسابك المخصص. ينشئ المالك ومسؤولو الفريق الإلكتروني المصرّح لهم حسابات الموظفين؛ لا تسجيل عام.")}</p>
        </>}
      </section></div>}
    </main></div></div>;
}
function Account({user,t,run}:{user:Person;t:Translate;run:Runner}) {
  const change=useSundusChangePin();const[mismatch,setMismatch]=useState(false);
  return <div className="stack"><div className="pagehead"><div className="eyebrow">{t("Your team’s space","مساحة فريقك")}</div><h1>{t("Welcome, ","أهلاً، ")}{user.name}.</h1></div>
    <div className="two"><section className="card stack"><h2>{t("My account","حسابي")}</h2><p dir="ltr">{user.identifier}</p><p>{t(...roleLabels[user.role])}</p><p>{user.storeId?t("Store: ","الفرع: ")+user.storeId:user.team}</p><p className="muted">{t("This is your real account. Workspace access follows these permissions.","هذا حسابك الحقيقي. صلاحيات مساحة العمل تتبع هذه الصلاحيات.")}</p></section>
    <section className="card"><h2>{t("Change my PIN","تغيير رمز الدخول")}</h2><form style={{marginTop:20}} onSubmit={e=>{const form=e.currentTarget,data=values(e);setMismatch(!pinPairValid(data.pin,data.confirm));if(!pinPairValid(data.pin,data.confirm))return;void run(async()=>{await change.mutateAsync({data:{currentPin:data.currentPin,pin:data.pin,confirm:data.confirm}});form.reset();},t("PIN changed. Other sessions signed out.","تغيّر الرمز. سُجّل خروج الجلسات الأخرى."));}}>
      <Pin name="currentPin" current label={t("Current PIN","الرمز الحالي")}/><Pin name="pin" label={t("New 6-digit PIN","رمز جديد من ٦ أرقام")}/><Pin name="confirm" label={t("Enter PIN again","أعد إدخال الرمز")}/>{mismatch&&<p role="alert" className="note error">{t("The PINs don’t match.","الرمزان غير متطابقين.")}</p>}<button className="primary" disabled={change.isPending}>{t("Save new PIN","حفظ الرمز الجديد")}</button>
    </form></section></div>{["owner","store_manager","online_lead"].includes(user.role)&&<Access user={user} t={t} run={run}/>}</div>;
}
function Access({user,t,run}:{user:Person;t:Translate;run:Runner}) {
  const [addingEmployee,setAddingEmployee]=useState(false);
  const query=useSundusAccess(),action=useSundusUserAction();const[link,setLink]=useState("");
  const[edit,setEdit]=useState<Person|null>(null),[role,setRole]=useState<Role>("store_staff");
  const complete=async(work:Promise<IssuedLink>)=>{setLink("");const result=await work;if(result.fragment)setLink(`${location.origin}/${result.fragment}`);await query.refetch();};
  return <section className="card stack"><h2>{t("Team access","صلاحيات الفريق")}</h2><p className="muted">{t("The owner can add employees. Online leads can add online agents to their own team. Public signup is disabled.","يمكن للمالك إضافة موظفين، ولمسؤول الفريق الإلكتروني إضافة موظفين إلكترونيين إلى فريقه. التسجيل العام معطّل.")}</p>
    {["owner","online_lead"].includes(user.role)&&<button className="primary" onClick={()=>setAddingEmployee(true)}>{t("Add employee","إضافة موظف")}</button>}
    {addingEmployee&&["owner","online_lead"].includes(user.role)&&<AddEmployee ar={t("en","ar")==="ar"} onlineOnly={user.role==="online_lead"} close={()=>setAddingEmployee(false)}/>}
    {query.isError?<p role="alert">{t("Unable to load access details.","تعذّر تحميل الصلاحيات.")}<button onClick={()=>query.refetch()}>{t("Retry","إعادة المحاولة")}</button></p>:query.isLoading?<p>{t("Loading…","جارٍ التحميل…")}</p>:query.data?.users.map(person=><div className="access-row" key={person.id}><div><strong>{person.name}</strong><p dir="ltr">{person.identifier}</p><small>{t(...roleLabels[person.role])} · {person.active?t("Active","نشط"):t("Inactive","غير نشط")}</small></div><div className="row">
      <button disabled={action.isPending||!person.active} onClick={()=>void run(()=>complete(action.mutateAsync({data:{id:person.id,action:"reset"}})))}>{t("Reset PIN","إعادة تعيين الرمز")}</button>
      {user.role==="owner"&&person.id!==user.id&&<><button onClick={()=>{setEdit(person);setRole(person.role);}}>{t("Edit role","تعديل الدور")}</button><button disabled={action.isPending} onClick={()=>void run(()=>complete(action.mutateAsync({data:{id:person.id,action:person.active?"deactivate":"activate"}})))}>{person.active?t("Deactivate","تعطيل"):t("Activate","تفعيل")}</button></>}
    </div></div>)}
    {edit&&<form onSubmit={e=>{const data=values(e);void run(async()=>{await complete(action.mutateAsync({data:{id:edit.id,action:"role",role,storeId:data.storeId||null,team:data.team||null}}));setEdit(null);});}}>
      <label>{t("Role","الدور")}<select value={role} onChange={e=>setRole(e.target.value as Role)}>{Object.entries(roleLabels).map(([r,n])=><option key={r} value={r}>{t(...n)}</option>)}</select></label>
      {role.startsWith("store_")&&<label>{t("Store","الفرع")}<select name="storeId" required defaultValue={edit.storeId||""}><option value="">{t("Choose store","اختر الفرع")}</option>{query.data?.stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {role.startsWith("online_")&&<label>{t("Team","الفريق")}<input name="team" required defaultValue={edit.team||"central"}/></label>}
      <div className="row"><button className="primary" disabled={action.isPending}>{t("Save access","حفظ الصلاحيات")}</button><button type="button" onClick={()=>setEdit(null)}>{t("Cancel","إلغاء")}</button></div>
    </form>}
    {link&&<div className="note stack"><p>{t("Copy this private reset link now. It expires in 48 hours. No message was sent.","انسخ رابط إعادة التعيين الخاص الآن. ينتهي خلال ٤٨ ساعة. لم تُرسل رسالة.")}</p><input readOnly aria-label={t("Private reset link","رابط إعادة التعيين الخاص")} value={link} dir="ltr" onFocus={e=>e.target.select()}/><button onClick={()=>run(()=>navigator.clipboard.writeText(link),t("Link copied.","نُسخ الرابط."))}>{t("Copy link","نسخ الرابط")}</button><button onClick={()=>setLink("")}>{t("Dismiss","إغلاق")}</button></div>}
  </section>;
}
export default function App(){return <QueryClientProvider client={client}><ErrorBoundary><TeamAccess/></ErrorBoundary></QueryClientProvider>;}

import { useEffect, useState, type FormEvent } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, LockKeyhole, KeyRound, Package, Globe, Wifi } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import {
  useSundusAccount, useSundusLogin, useSundusLogout, useSundusValidateLink,
  useSundusAcceptLink, useSundusChangePin, useSundusAccess, useSundusInvite,
  useSundusInvitationAction, useSundusUserAction,
  type Person, type Role, type IssuedLink,
} from "@workspace/api-client-react";
import "./sundus.css";
import { invitationTokenFromLink, pinPairValid } from "./auth-input";
import { SignedInWorkspace } from "./SignedInWorkspace";

const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 0 }, mutations: { retry: false } } });
// Consume fragments immediately; never send invitation secrets in URLs, analytics, or storage.
const initialToken = new URLSearchParams(window.location.hash.slice(1)).get("invite") || "";
if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
type Translate = (en: string, ar: string) => string;
const roleLabels: Record<Role, [string, string]> = {
  owner: ["Owner", "المالك"], store_manager: ["Store manager", "مدير الفرع"], store_staff: ["Store staff", "موظف الفرع"],
  online_lead: ["Online lead", "مسؤول الفريق الإلكتروني"], online_agent: ["Online agent", "موظف إلكتروني"],
};
const values = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>; };
function Pin({ name, label, current = false }: { name: string; label: string; current?: boolean }) {
  return <label>{label}<input name={name} type="password" inputMode="numeric" pattern="[0-9]{4}" minLength={4} maxLength={4} required placeholder="••••" autoComplete={current ? "current-password" : "new-password"} /></label>;
}
function TeamAccess() {
  const [arabic, setArabic] = useState(() => localStorage.getItem("sundus-language") === "ar");
  const t: Translate = (en, ar) => arabic ? ar : en;
  const [token, setToken] = useState(initialToken);
  const [invitation, setInvitation] = useState(!!initialToken);
  const [help, setHelp] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [online, setOnline] = useState(navigator.onLine);
  const query = useSundusAccount();
  const login = useSundusLogin();
  const logout = useSundusLogout();
  const validate = useSundusValidateLink();
  const accept = useSundusAcceptLink();
  const cache = useQueryClient();
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  useEffect(() => { document.documentElement.lang = arabic ? "ar" : "en"; localStorage.setItem("sundus-language", arabic ? "ar" : "en"); }, [arabic]);
  useEffect(() => { if (token) validate.mutate({ data: { token } }); }, [token]); // Token never persisted.
  const run = async (work: () => Promise<unknown>, success?: string) => {
    setError(""); setNotice("");
    try { await work(); if (success) setNotice(success); }
    catch { setError(t("Unable to complete this request. Check your details, wait a little and try again, or contact your manager.", "تعذّر إكمال الطلب. تحقّق من بياناتك وانتظر قليلاً ثم حاول مجدداً، أو تواصل مع مديرك.")); }
  };
  const user = query.data?.user;
  if (user && !query.isError && !query.isLoading && !invitation) {
    return <SignedInWorkspace key={user.id} arabic={arabic} setArabic={setArabic}
      account={<Account user={user} t={t} run={run}/>}
      feedback={<>{notice && <p className="note" role="status">{notice}</p>}{error && <p className="note error" role="alert">{error}</p>}</>}
      logoutPending={logout.isPending}
      onLogout={() => { void run(async () => { await logout.mutateAsync(); cache.clear(); await query.refetch(); }); }}
    />;
  }
  return <div className="sundus-auth-shell"><div className="sundus" dir={arabic ? "rtl" : "ltr"}>
    <header><div className="brand"><span className="brandmark"><Package size={25}/></span>{t("Sundus Stock", "مخزون سندس")}</div>
      <div className="row"><span className="chip connection"><Wifi size={14}/>{online ? t("Connected", "متصل") : t("Offline", "غير متصل")}</span>
        <button onClick={() => setArabic(!arabic)}><Globe size={16}/>{arabic ? "English" : "العربية"}</button>
        {user && <button disabled={logout.isPending} onClick={() => run(async () => { await logout.mutateAsync(); cache.clear(); await query.refetch(); })}>{t("Sign out", "خروج")}</button>}
      </div>
    </header>
    <main>
      {!online && <p className="note warning" role="status">{t("Sign-in needs a connection. Reconnect to continue.", "تسجيل الدخول يحتاج اتصالاً. أعد الاتصال للمتابعة.")}</p>}
      {notice && <p className="note" role="status">{notice}</p>}
      {error && <p className="note error" role="alert">{error}</p>}
      {query.isLoading ? <section className="card statebox" role="status">{t("Getting everything in place…", "نرتّب المعلومات لك…")}</section> :
        query.isError ? <section className="card stack"><h2>{t("We couldn’t load this just now.", "تعذّر تحميل المعلومات الآن.")}</h2><button onClick={() => query.refetch()}>{t("Try again", "حاول مجدداً")}</button></section> :
        user && !invitation ? <Account user={user} t={t} run={run} /> :
        <div className="auth"><aside className="auth-art">
          <div><div className="eyebrow">{invitation ? t("A warm welcome", "أهلاً وسهلاً") : t("A good day starts together", "نبدأ يومنا معاً")}</div>
          <h2>{invitation ? t("A new shift. A familiar feeling.", "وردية جديدة. وشعور مألوف.") : t("Less guessing. More helping.", "تخمين أقل. مساعدة أكثر.")}</h2></div>
          <div className="abstract" aria-hidden="true"><i/><i/><i/></div>
          <p>{invitation ? t("Your invitation is the start of something good. Choose a PIN that stays private.", "دعوتك بداية طيبة. اختر رمز دخول يبقى خاصاً بك.") : t("Four stores, a small online team, and one clear view of what’s available.", "أربعة فروع، فريق إلكتروني صغير، وصورة واضحة عن المتوفر.")}</p>
        </aside><section className="auth-form">
          <span className="chip">{invitation ? <KeyRound size={14}/> : <LockKeyhole size={14}/>}
            {invitation ? t("Invitation · valid for 48 hours", "دعوة · صالحة لمدة ٤٨ ساعة") : t("Your team’s space", "مساحة فريقك")}</span>
          <div className="spacer"/><h1>{invitation ? t("Your place on the team.", "مكانك بين الفريق.") : t("Welcome back.", "أهلاً بعودتك.")}</h1>
          {!invitation ? <>
            <p className="muted">{t("Sign in and make yourself at home.", "سجّل دخولك. أنت بين أهلك.")}</p>
            <form onSubmit={e => { const data = values(e); void run(async () => { await login.mutateAsync({ data: { identifier: data.identifier, pin: data.pin } }); await query.refetch(); }); }}>
              <label>{t("Phone number or email", "رقم الهاتف أو البريد الإلكتروني")}<input name="identifier" required placeholder={t("059 812 3456 or name@sundus.ps", "059 812 3456 أو name@sundus.ps")} autoComplete="username" maxLength={254}/></label>
              <Pin name="pin" current label={t("Your 4-digit PIN", "رمزك المكوّن من ٤ أرقام")}/>
              <button className="primary full" disabled={login.isPending || !online}>{login.isPending ? t("Signing in…", "جارٍ الدخول…") : t("Sign in", "دخول")}<ArrowRight size={18}/></button>
            </form><div className="spacer"/>
            <button className="full" onClick={() => setHelp(!help)} aria-expanded={help}>{t("Forgot your PIN?", "نسيت رمز الدخول؟")}</button>
            {help && <p className="note" style={{ marginTop: 12 }}>{t("Ask your manager for a new PIN reset link. They will share it with you privately; this app does not send messages.", "اطلب من مديرك رابطاً جديداً لإعادة تعيين الرمز. سيشاركه معك بشكل خاص؛ التطبيق لا يرسل رسائل.")}</p>}
            <div className="spacer"/><p className="muted">{t("New to the team? Accounts are invitation-only.", "جديد في الفريق؟ الحسابات بالدعوة فقط.")}</p>
            <button className="full" style={{ marginTop: 12 }} onClick={() => setInvitation(true)}>{t("Accept an invitation", "قبول دعوة")}</button>
            <small style={{ display: "block", marginTop: 20 }}>{t("Ready for your first shift? Your manager can invite you. First setup is completed privately by the workspace administrator.", "جاهز لأول وردية؟ اطلب من مديرك دعوتك. يُكمل مسؤول مساحة العمل الإعداد الأول بشكل خاص.")}</small>
          </> : <>
            {!token ? <><p className="note">{t("Open the private invitation link your manager shared, or paste it below. Need a link? Contact your manager.", "افتح رابط الدعوة الخاص الذي شاركه مديرك، أو الصقه أدناه. تحتاج رابطاً؟ تواصل مع مديرك.")}</p>
              <form onSubmit={e => { const data = values(e); const secret = invitationTokenFromLink(data.link); if (secret) { setToken(secret); setError(""); } else { setError(t("Please paste a valid invitation link.", "يرجى لصق رابط دعوة صالح.")); } }}>
                <label>{t("Private invitation link", "رابط الدعوة الخاص")}<input type="url" name="link" required autoComplete="off"/></label><button className="primary full">{t("Check invitation", "التحقق من الدعوة")}</button>
              </form></> : validate.isPending ? <p role="status">{t("Checking your invitation…", "جارٍ التحقق من دعوتك…")}</p> :
              validate.isError ? <p className="note error" role="alert">{t("This link could not be verified. It may be expired or already used. Wait a little or ask your manager for a new link.", "تعذّر التحقق من الرابط. ربما انتهت صلاحيته أو استُخدم. انتظر قليلاً أو اطلب رابطاً جديداً من مديرك.")}</p> :
              validate.data && <>
                <p className="muted">{validate.data.name} · {t(...roleLabels[validate.data.role])}</p>
                <p className="muted">{validate.data.kind === "reset" ? t("Set a new PIN for your account.", "عيّن رمز دخول جديداً لحسابك.") : t("Choose your private PIN to join the team.", "اختر رمزك الخاص للانضمام إلى الفريق.")}</p>
                <form onSubmit={e => { const data = values(e); if (!pinPairValid(data.pin, data.confirm)) { setError(t("The PINs don’t match. Please try again.", "الرمزان غير متطابقين. حاول مجدداً.")); return; } void run(async () => { await accept.mutateAsync({ data: { token, pin: data.pin, confirm: data.confirm } }); setToken(""); setInvitation(false); validate.reset(); await query.refetch(); }, t("Your PIN is saved. Sign in to continue.", "حُفظ رمزك. سجّل الدخول للمتابعة.")); }}>
                  <label>{t("Invited phone or email", "الهاتف أو البريد المدعو")}<input value={validate.data.identifier} readOnly dir="ltr"/></label>
                  <Pin name="pin" label={t("Choose a 4-digit PIN", "اختر رمزاً من ٤ أرقام")}/>
                  <Pin name="confirm" label={t("Enter PIN again", "أعد إدخال الرمز")}/>
                  <button className="primary full" disabled={accept.isPending || !online}>{accept.isPending ? t("Saving…", "جارٍ الحفظ…") : t("Save PIN and continue", "حفظ الرمز والمتابعة")}</button>
                </form><small>{t("Your PIN stays private. Never share it.", "رمزك خاص بك. لا تشاركه مع أحد.")}</small>
              </>}
            <button style={{ marginTop: 16 }} onClick={() => { setInvitation(false); setToken(""); validate.reset(); setError(""); }}>{t("Back to sign in", "العودة للدخول")}</button>
          </>}
        </section></div>}
    </main>
  </div></div>;
}
type Runner = (work: () => Promise<unknown>, success?: string) => Promise<void>;
function Account({ user, t, run }: { user: Person; t: Translate; run: Runner }) {
  const change = useSundusChangePin();
  const [pinMismatch, setPinMismatch] = useState(false);
  return <div className="stack">
    <div className="pagehead"><div className="eyebrow">{t("Your team’s space", "مساحة فريقك")}</div><h1>{t("Welcome, ", "أهلاً، ")}{user.name}.</h1><p>{t("Your account and team access, in one place.", "حسابك وصلاحيات فريقك في مكان واحد.")}</p></div>
    <div className="two"><section className="card stack"><h2>{t("My account", "حسابي")}</h2><p dir="ltr">{user.identifier}</p><span>{t(...roleLabels[user.role])}</span>{user.storeId && <p>{t("Store", "الفرع")}: {user.storeId}</p>}{user.team && <p>{t("Team", "الفريق")}: {user.team}</p>}<p className="muted">{t("You are signed in securely. Inventory screens are not part of this account app.", "سجّلت الدخول بأمان. شاشات المخزون ليست جزءاً من تطبيق الحساب هذا.")}</p></section>
    <section className="card"><h2>{t("Change my PIN", "تغيير رمز الدخول")}</h2><form style={{ marginTop: 20 }} onSubmit={e => { const form = e.currentTarget; const data = values(e); setPinMismatch(!pinPairValid(data.pin, data.confirm)); if (!pinPairValid(data.pin, data.confirm)) return; void run(async () => { await change.mutateAsync({ data: { currentPin: data.currentPin, pin: data.pin, confirm: data.confirm } }); form.reset(); }, t("PIN changed. Other sessions have been signed out.", "تغيّر الرمز. سُجّل خروج الجلسات الأخرى.")); }}>
      <Pin name="currentPin" current label={t("Current PIN", "الرمز الحالي")}/><Pin name="pin" label={t("New 4-digit PIN", "رمز جديد من ٤ أرقام")}/><Pin name="confirm" label={t("Enter PIN again", "أعد إدخال الرمز")}/>
      {pinMismatch && <p className="note error" role="alert">{t("The PINs don’t match. Please try again.", "الرمزان غير متطابقين. حاول مجدداً.")}</p>}
      <button className="primary" disabled={change.isPending}>{t("Save new PIN", "حفظ الرمز الجديد")}</button></form></section></div>
    {["owner", "store_manager", "online_lead"].includes(user.role) && <Management user={user} t={t} run={run}/>}
  </div>;
}
function Management({ user, t, run }: { user: Person; t: Translate; run: Runner }) {
  const access = useSundusAccess();
  const invite = useSundusInvite();
  const linkAction = useSundusInvitationAction();
  const userAction = useSundusUserAction();
  const [issued, setIssued] = useState("");
  const [editing, setEditing] = useState<Person | null>(null);
  const [role, setRole] = useState<Role>(user.role === "online_lead" ? "online_agent" : "store_staff");
  const [editRole, setEditRole] = useState<Role>("store_staff");
  const roles: Role[] = user.role === "owner" ? Object.keys(roleLabels) as Role[] : [user.role === "online_lead" ? "online_agent" : "store_staff"];
  const complete = async (work: Promise<IssuedLink>) => { setIssued(""); const result = await work; if (result.fragment) setIssued(`${window.location.origin}/${result.fragment}`); await access.refetch(); };
  const busy = invite.isPending || linkAction.isPending || userAction.isPending;
  const scopeFields = (chosen: Role, target?: Person) => <>{chosen.startsWith("store_") && <label>{t("Store", "الفرع")}<select name="storeId" required defaultValue={target?.storeId || user.storeId || ""} disabled={user.role !== "owner"}><option value="">{t("Choose store", "اختر الفرع")}</option>{access.data?.stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></label>}{chosen.startsWith("online_") && <label>{t("Online team", "الفريق الإلكتروني")}<input name="team" required maxLength={100} defaultValue={target?.team || user.team || ""} readOnly={user.role !== "owner"}/></label>}</>;
  return <section className="stack"><h2>{t("Team access", "صلاحيات الفريق")}</h2>
    {access.isLoading ? <p role="status">{t("Loading team…", "جارٍ تحميل الفريق…")}</p> : access.isError ? <div className="note error"><p>{t("Unable to load access details.", "تعذّر تحميل الصلاحيات.")}</p><button onClick={() => access.refetch()}>{t("Try again", "حاول مجدداً")}</button></div> : <>
      {issued && <div className="card stack" role="status"><h3>{t("Copy this private link now", "انسخ الرابط الخاص الآن")}</h3><p>{t("Shown once. Valid for 48 hours. Deliver it privately yourself; no message has been sent.", "يظهر مرة واحدة. صالح لمدة ٤٨ ساعة. شاركه بنفسك بشكل خاص؛ لم تُرسل أي رسالة.")}</p><input aria-label={t("Private link", "الرابط الخاص")} readOnly value={issued} dir="ltr" onFocus={e => e.target.select()}/><div className="row"><button onClick={() => run(() => navigator.clipboard.writeText(issued), t("Link copied.", "نُسخ الرابط."))}>{t("Copy link", "نسخ الرابط")}</button><button onClick={() => setIssued("")}>{t("Dismiss", "إغلاق")}</button></div></div>}
      <section className="card"><h3>{t("Invite a teammate", "دعوة عضو للفريق")}</h3><form style={{ marginTop: 20 }} onSubmit={e => { const form = e.currentTarget; const data = values(e); void run(async () => { await complete(invite.mutateAsync({ data: { name: data.name, identifier: data.identifier, role, storeId: user.role === "store_manager" ? user.storeId : data.storeId || null, team: data.team || null } })); form.reset(); }); }}>
        <div className="two"><label>{t("Full name", "الاسم الكامل")}<input name="name" required maxLength={100}/></label><label>{t("Phone number or email", "رقم الهاتف أو البريد الإلكتروني")}<input name="identifier" required maxLength={254}/></label><label>{t("Role", "الدور")}<select value={role} onChange={e => setRole(e.target.value as Role)}>{roles.map(r => <option key={r} value={r}>{t(...roleLabels[r])}</option>)}</select></label>{scopeFields(role)}</div>
        <button className="primary" disabled={busy}>{t("Create invitation link", "إنشاء رابط دعوة")}</button></form></section>
      <section className="card stack"><h3>{t("Accounts", "الحسابات")}</h3>{!access.data?.users.length && <p className="muted">{t("No teammates in this view yet.", "لا يوجد أعضاء في هذا العرض بعد.")}</p>}
        {access.data?.users.map(person => <div className="access-row" key={person.id}><div><strong>{person.name}</strong><p dir="ltr">{person.identifier}</p><small>{t(...roleLabels[person.role])} · {person.active ? t("Active", "نشط") : t("Inactive", "غير نشط")}</small></div><div className="row">
          <button disabled={busy || !person.active} onClick={() => { if (window.confirm(t("Create a reset link and sign out this account’s sessions?", "إنشاء رابط إعادة تعيين وتسجيل خروج جلسات هذا الحساب؟"))) void run(() => complete(userAction.mutateAsync({ data: { id: person.id, action: "reset" } }))); }}>{t("Reset PIN", "إعادة تعيين الرمز")}</button>
          {user.role === "owner" && user.id !== person.id && <><button disabled={busy} onClick={() => { setEditing(person); setEditRole(person.role); }}>{t("Edit role", "تعديل الدور")}</button><button disabled={busy} onClick={() => { if (window.confirm(t("Change this account’s access? Existing sessions will be revoked.", "تغيير صلاحيات هذا الحساب؟ ستُلغى الجلسات الحالية."))) void run(() => complete(userAction.mutateAsync({ data: { id: person.id, action: person.active ? "deactivate" : "activate" } })), t("Account updated.", "تم تحديث الحساب.")); }}>{person.active ? t("Deactivate", "تعطيل") : t("Activate", "تفعيل")}</button></>}
        </div></div>)}
      </section>
      {editing && <section className="card"><h3>{t("Edit access for ", "تعديل صلاحيات ")}{editing.name}</h3><form onSubmit={e => { const data = values(e); void run(async () => { await complete(userAction.mutateAsync({ data: { id: editing.id, action: "role", role: editRole, storeId: data.storeId || null, team: data.team || null } })); setEditing(null); }, t("Role updated.", "تم تحديث الدور.")); }}><label>{t("Role", "الدور")}<select value={editRole} onChange={e => setEditRole(e.target.value as Role)}>{roles.map(r => <option key={r} value={r}>{t(...roleLabels[r])}</option>)}</select></label>{scopeFields(editRole, editing)}<div className="row"><button className="primary" disabled={busy}>{t("Save access", "حفظ الصلاحيات")}</button><button type="button" onClick={() => setEditing(null)}>{t("Cancel", "إلغاء")}</button></div></form></section>}
      <section className="card stack"><h3>{t("Invitations and reset links", "الدعوات وروابط إعادة التعيين")}</h3>{!access.data?.invitations.length && <p className="muted">{t("No invitations yet.", "لا توجد دعوات بعد.")}</p>}
        {access.data?.invitations.map(link => <div className="access-row" key={link.id}><div><strong>{link.name}</strong><p dir="ltr">{link.identifier}</p><small>{t(...roleLabels[link.role])} · {link.kind === "reset" ? t("PIN reset", "إعادة تعيين الرمز") : t("Invitation", "دعوة")} · {t(link.status, ({ pending: "قيد الانتظار", accepted: "مقبولة", revoked: "ملغاة", expired: "منتهية" })[link.status] || link.status)}</small><p><small>{t("Expires", "تنتهي")}: {new Date(link.expiresAt).toLocaleString()}</small></p></div>
          {link.status !== "accepted" && <div className="row">{link.status === "pending" && <button disabled={busy} onClick={() => run(() => complete(linkAction.mutateAsync({ data: { id: link.id, action: "revoke" } })), t("Link revoked.", "أُلغي الرابط."))}>{t("Revoke", "إلغاء")}</button>}<button disabled={busy} onClick={() => run(() => complete(linkAction.mutateAsync({ data: { id: link.id, action: "reissue" } })))}>{t("Reissue link", "إصدار رابط جديد")}</button></div>}
        </div>)}</section>
    </>}
  </section>;
}
export default function App() { return <QueryClientProvider client={client}><ErrorBoundary><TeamAccess/></ErrorBoundary></QueryClientProvider>; }

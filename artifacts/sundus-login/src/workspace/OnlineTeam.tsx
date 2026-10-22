import { useEffect, useState, type ReactNode } from "react";
import { Package, Wifi, WifiOff } from "lucide-react";
import "./online.css";
import { Stock } from "./Stock";
import { Team, ActivityLog } from "./Team";
import { useInventory } from "./useInventory";
import { isLead } from "./members";
import { Owner } from "./Owner";
import { isOwner, ownerData, roleNames } from "./ownerLogic";
import { CatalogContext } from "./CatalogContext";
import { BranchWorkspace } from "./BranchWorkspace";
import { branchMember } from "./branches";
import { AllocateOrder } from "./AllocateOrder";
import { OnlineEmployees } from "./OnlineEmployees";
import { OnlineSales } from "./OnlineSales";

export function OnlineTeam({ accountId, ar, setAr, accountControls, feedback }: {
  accountId: string; ar: boolean; setAr: (value: boolean) => void; accountControls: ReactNode; feedback: ReactNode;
}) {
  const live = useInventory(accountId);
  const { state, actor, members, inventory, records, activities, now, run } = live;
  const [screen, setScreen] = useState<"stock" | "allocate" | "team" | "activity" | "employees" | "sales">("allocate");
  const [offline, setOffline] = useState(!navigator.onLine);
  const [cartEntry, setCartEntry] = useState<{ id: string; product: number; quantity: number }>();
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update); window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const owner = !!state && isOwner(state, actor);
  const branch = state ? branchMember(state, actor) : undefined;
  const lead = isLead(members, actor);
  const busy = offline || live.pending;
  const content = <div className="sundus online" dir={ar ? "rtl" : "ltr"} lang={ar ? "ar" : "en"}>
    <header><div className="brand"><span className="brandmark"><Package size={25}/></span><span>{t("sundus", "سندس")}<small style={{ display: "block", fontSize: 10, letterSpacing: 2 }}>{t("STOCK, TOGETHER", "المخزون يجمعنا")}</small></span></div>
      <div className="nav-current">{owner ? t("Owner workspace", "مساحة المالك") : branch ? t("Branch workspace", "مساحة عمل الفرع") : t("Central online team", "فريق الأونلاين المركزي")}</div>
      <div className="row"><span className="chip connection">{offline ? <WifiOff size={14}/> : <Wifi size={14}/>}{offline ? t("Offline", "غير متصل") : t("Live database", "قاعدة بيانات مباشرة")}</span><button onClick={() => setAr(!ar)}>{ar ? "English" : "العربية"}</button>{accountControls}</div>
    </header>
    <main>{feedback}
      {live.loading ? <p className="note" role="status">{t("Loading your workspace…", "جارٍ تحميل مساحة عملك…")}</p> :
        live.failed || !state ? <section className="note error" role="alert"><p>{t("Unable to load the workspace. Sign in again if your session expired.", "تعذّر تحميل مساحة العمل. سجّل الدخول مجدداً إذا انتهت جلستك.")}</p><button onClick={live.refresh}>{t("Retry", "إعادة المحاولة")}</button></section> : <>
        <div className="pagehead"><div className="eyebrow">{t("Sundus Home & Living", "سندس للمنزل والحياة")} / {t(...roleNames[members.find(m => m.id === actor)!.role])}</div>
          <h1>{owner ? t("Sundus Stock. The company view.", "سندس ستوك. رؤية الشركة.") : screen === "stock" ? t("A little clarity. More in stock.", "المخزون واضح. والعمل أسهل.") : t("A promise you can keep.", "وعد يمكنك الوفاء به.")}</h1>
          <p>{t("Four stores. One team. Everything in its place.", "أربعة فروع. فريق واحد. كل شيء في مكانه.")}</p>
        </div>
        <p className="note">{t("Connected to shared stock and orders. Saved changes are visible to your team. Your access follows your signed-in account.", "متصل بالمخزون والطلبات المشتركة. التغييرات المحفوظة تظهر لفريقك. الصلاحيات مرتبطة بحساب دخولك.")}</p>
        {live.pending && <p className="note" role="status">{t("Saving transaction…", "جارٍ حفظ العملية…")}</p>}
        {live.error && <p className="note error" role="alert">{t(live.error, "تعذّر الحفظ. حدّث البيانات وحاول مجدداً؛ لم يُحفظ جزء من العملية.")}</p>}
        {offline && <p className="note warning">{t("Offline. Reconnect before saving.", "غير متصل. أعد الاتصال قبل الحفظ.")}</p>}
        {!owner && !branch && <nav className="team-nav" aria-label={t("Online team navigation", "تنقل الفريق الإلكتروني")}>
          <button className={screen === "stock" ? "active" : ""} onClick={() => setScreen("stock")}>{t("Stock", "المخزون")}</button>
          <button className={screen === "allocate" ? "active" : ""} onClick={() => setScreen("allocate")}>{t("Order cart", "سلة الطلب")}</button>
          <button className={screen === "team" ? "active" : ""} onClick={() => setScreen("team")}>{lead ? t("Team reservations", "حجوزات الفريق") : t("My reservations", "حجوزاتي")}</button>
          {lead && <button className={screen === "activity" ? "active" : ""} onClick={() => setScreen("activity")}>{t("Activity log", "سجل النشاط")}</button>}
          {lead && <button className={screen === "employees" ? "active" : ""} onClick={() => setScreen("employees")}>{t("Employees", "الموظفون")}</button>}
          {lead && <button className={screen === "sales" ? "active" : ""} onClick={() => setScreen("sales")}>{t("Online sales statistics", "إحصاءات مبيعات الأونلاين")}</button>}
        </nav>}
        {owner && <Owner state={state} actor={actor} ar={ar} t={t} now={now} offline={busy} run={run}/>}
        {branch && <BranchWorkspace state={state} actor={actor} ar={ar} t={t} now={now} offline={busy} run={run}/>}
        {!owner && !branch && <>
          <div hidden={screen !== "allocate"}><AllocateOrder entry={cartEntry} state={state} actor={actor} ar={ar} t={t} now={now} offline={busy} run={run} scenario="normal" onOrders={() => setScreen("team")}/></div>
          {screen === "stock" && <Stock inventory={inventory} ar={ar} t={t} state="normal" reset={live.refresh}
            onReserve={(product, _store, quantity) => { setCartEntry({ id: crypto.randomUUID(), product, quantity: Number(quantity) }); setScreen("allocate"); }}
            onCart={(product, quantity) => { setCartEntry({ id: crypto.randomUUID(), product, quantity: Number(quantity) }); setScreen("allocate"); }}/>}
          {screen === "team" && <Team state={state} groups={state.groups} members={members} records={records} entries={activities} actor={actor} ar={ar} t={t} now={now} offline={busy} run={run}/>}
          {screen === "activity" && <ActivityLog members={members} entries={activities} ar={ar} t={t}/>}
          {lead && screen === "employees" && <OnlineEmployees actor={actor} ar={ar} t={t} offline={busy}/>}
          {lead && screen === "sales" && <OnlineSales actor={actor} t={t}/>}
        </>}
      </>}
    </main>
  </div>;
  return state ? <CatalogContext.Provider value={ownerData(state)}>{content}</CatalogContext.Provider> : content;
}

import { useEffect, useState, type ReactNode } from "react";
import { Package, Wifi, WifiOff } from "lucide-react";
import "./online.css";
import { Stock } from "./Stock";
import { Reserve } from "./Reserve";
import { Team, ActivityLog } from "./Team";
import { useInventory } from "./useInventory";
import { actors } from "./workflow";
import { activeActors, isLead, safeScreen } from "./members";
import { MemberManagement } from "./MemberManagement";
import { dateText } from "./ui";
import { type Draft } from "./data";
import { Owner } from "./Owner";
import { isOwner, ownerData, roleNames } from "./ownerLogic";
import { CatalogContext } from "./CatalogContext";
import { BranchWorkspace } from "./BranchWorkspace";
import { branchMember } from "./branches";
import { AllocateOrder } from "./AllocateOrder";

export function OnlineTeam({ ar, setAr, accountControls, feedback }: {
  ar: boolean;
  setAr: (value: boolean) => void;
  accountControls: ReactNode;
  feedback: ReactNode;
}) {
  const [actor, setActor] = useState<string>(actors[0].id);
  const [screen, setScreen] = useState<
    "stock" | "reserve" | "team" | "activity" | "management" | "allocate"
  >("allocate");
  const [stockState, setStockState] = useState("normal");
  const [scenario, setScenario] = useState("normal");
  const [mockOffline, setMockOffline] = useState(false);
  const [realOffline, setRealOffline] = useState(!navigator.onLine);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [token, setToken] = useState("");
  const [flow, setFlow] = useState(0);
  const [cartEntry, setCartEntry] = useState<{
    id: string;
    product: number;
    quantity: number;
  }>();
  const {
    state,
    inventory,
    records,
    activities,
    members,
    now,
    advance,
    run,
    commit,
  } = useInventory();
  const t = (en: string, arabic: string) => (ar ? arabic : en);
  const offline = mockOffline || realOffline;
  const lead = isLead(members, actor);
  const owner = isOwner(state, actor);
  const branch = branchMember(state, actor);
  const operational = owner || !!branch;
  useEffect(() => {
    if (safeScreen(screen, members, actor) !== screen) setScreen("stock");
    if (!activeActors(members).some((m) => m.id === actor)) {
      setActor(activeActors(members)[0]?.id ?? "");
      setScreen("stock");
    }
  }, [members, actor, screen]);
  useEffect(() => {
    const update = () => setRealOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const begin = (product: number, store: number, qty: string) => {
    setDraft({
      product,
      store,
      qty,
      customerId: "",
      name: "",
      contact: "",
      conversation: "",
    });
    setToken(crypto.randomUUID());
    setFlow((n) => n + 1);
    setScreen("reserve");
  };
  const switchActor = (id: string) => {
    if (!activeActors(members).some((m) => m.id === id)) return;
    setActor(id);
    setCartEntry(undefined);
    setScreen("stock");
    setFlow((n) => n + 1);
    setToken(crypto.randomUUID());
    if (records.some((r) => r.draft === draft)) setDraft(null);
  };
  return (
    <CatalogContext.Provider value={ownerData(state)}>
      <div
        className="sundus online"
        dir={ar ? "rtl" : "ltr"}
        lang={ar ? "ar" : "en"}
      >
        <header>
          <div className="brand">
            <span className="brandmark">
              <Package size={25} />
            </span>
            <span>
              {t("sundus", "سندس")}
              <small
                style={{ display: "block", fontSize: 10, letterSpacing: 2 }}
              >
                {t("STOCK, TOGETHER", "المخزون يجمعنا")}
              </small>
            </span>
          </div>
          <div className="nav-current">
            {owner
              ? t("Owner workspace", "مساحة المالك")
              : branch
                ? t("Branch workspace", "مساحة عمل الفرع")
                : t("Central online team", "فريق الأونلاين المركزي")}
          </div>
          <div className="row">
            <span className="chip connection">
              {offline ? <WifiOff size={14} /> : <Wifi size={14} />}{" "}
              {offline
                ? t("Offline", "غير متصل")
                : t("Local demo", "تجربة محلية")}
            </span>
            <button
              onClick={() => setAr(!ar)}
            >
              {ar ? "English" : "العربية"}
            </button>
            {accountControls}
          </div>
        </header>
        <main>
          {feedback}
          <div className="pagehead">
            <div className="eyebrow">
              {t("Sundus Home & Living", "سندس للمنزل والحياة")} /{" "}
              {owner
                ? t("Owner", "المالك")
                : branch
                  ? t(...roleNames[branch.role])
                  : lead
                    ? t("Online lead", "مسؤول المبيعات الإلكترونية")
                    : t("Online agent", "موظف المبيعات الإلكترونية")}
            </div>
            <h1>
              {owner
                ? t(
                    "Sundus Stock. The company view.",
                    "سندس ستوك. رؤية الشركة.",
                  )
                : screen === "stock"
                  ? t(
                      "A little clarity. More in stock.",
                      "المخزون واضح. والعمل أسهل.",
                    )
                  : t("A promise you can keep.", "وعد يمكنك الوفاء به.")}
            </h1>
            <p>
              {t(
                "Four stores. One team. Everything in its place.",
                "أربعة فروع. فريق واحد. كل شيء في مكانه.",
              )}
            </p>
          </div>
          <div className="note demo-notice">
            <span>
              <strong>{t("FRONTEND DEMO", "تجربة واجهة فقط")}</strong> ·{" "}
              {t(
                "Fictional data. No real orders or messages. Memory only; resets on reload or sign-out. Demo roles never change your real account or access.",
                "بيانات وهمية. لا طلبات أو رسائل حقيقية. في الذاكرة فقط؛ تُصفّر عند إعادة التحميل أو الخروج. الأدوار التجريبية لا تغيّر حسابك الحقيقي أو صلاحياته.",
              )}
            </span>
            <label className="owner-role-switch">
              {t("Demo role / teammate", "الدور التجريبي / الموظف")}
              <select
                aria-label={t("Switch demo role", "تبديل الدور التجريبي")}
                value={actor}
                onChange={(e) => switchActor(e.target.value)}
              >
                {activeActors(members).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name[ar ? 1 : 0]} · {t(...roleNames[a.role])}
                    {a.store !== undefined
                      ? ` · ${ownerData(state).stores[a.store]?.name[ar ? 1 : 0] ?? ""}`
                      : ""}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {!operational && (
            <nav
              className="team-nav"
              aria-label={t("Online team navigation", "تنقل الفريق الإلكتروني")}
            >
              <button
                className={
                  screen === "stock" || screen === "reserve" ? "active" : ""
                }
                onClick={() => setScreen("stock")}
              >
                {t("Stock", "المخزون")}
              </button>
              <button
                className={screen === "allocate" ? "active" : ""}
                onClick={() => setScreen("allocate")}
              >
                {t("Order cart", "سلة الطلب")}
              </button>
              <button
                className={screen === "team" ? "active" : ""}
                onClick={() => setScreen("team")}
              >
                {lead
                  ? t("Team reservations", "حجوزات الفريق")
                  : t("My reservations", "حجوزاتي")}
              </button>
              {lead && (
                <button
                  className={screen === "management" ? "active" : ""}
                  onClick={() => setScreen("management")}
                >
                  {t("Online Team", "فريق الأونلاين")}
                </button>
              )}
              {lead && (
                <button
                  className={screen === "activity" ? "active" : ""}
                  onClick={() => setScreen("activity")}
                >
                  {t("Activity log", "سجل النشاط")}
                </button>
              )}
            </nav>
          )}
          {offline && (
            <p className="note warning" role="status">
              {t(
                "Offline. Browsing and drafting remain available; changes are blocked. Local expiry still runs.",
                "غير متصل. التصفح والمسودات متاحة؛ التغييرات محظورة. يستمر الانتهاء المحلي.",
              )}
            </p>
          )}
          {owner && (
            <Owner
              key={actor}
              state={state}
              actor={actor}
              ar={ar}
              t={t}
              now={now}
              offline={offline}
              run={run}
            />
          )}
          {branch && (
            <BranchWorkspace
              key={actor}
              state={state}
              actor={actor}
              ar={ar}
              t={t}
              now={now}
              offline={offline}
              run={run}
            />
          )}
          {!operational && (
            <div hidden={screen !== "allocate"}>
              <AllocateOrder
                key={actor}
                entry={cartEntry}
                state={state}
                actor={actor}
                ar={ar}
                t={t}
                now={now}
                offline={offline}
                run={run}
                scenario={scenario}
                onOrders={() => setScreen("team")}
              />
            </div>
          )}
          {!operational && screen === "stock" && (
            <>
              {draft && (
                <div className="row" style={{ marginBottom: 20 }}>
                  <button onClick={() => setScreen("reserve")}>
                    {t("Continue reservation draft", "متابعة مسودة الحجز")}
                  </button>
                </div>
              )}
              <Stock
                onCart={(product, quantity) => {
                  setCartEntry({
                    id: crypto.randomUUID(),
                    product,
                    quantity: Number(quantity),
                  });
                  setScreen("allocate");
                }}
                inventory={inventory}
                ar={ar}
                t={t}
                onReserve={begin}
                state={stockState}
                reset={() => setStockState("normal")}
              />
            </>
          )}
          {!operational && screen === "reserve" && draft && (
            <Reserve
              onAllocate={() => setScreen("allocate")}
              key={flow}
              draft={draft}
              setDraft={setDraft}
              inventory={inventory}
              ar={ar}
              t={t}
              offline={offline}
              scenario={scenario}
              onStock={() => {
                setScreen("stock");
                if (records.some((r) => r.draft === draft)) setDraft(null);
              }}
              onAnother={() => begin(draft.product, draft.store, "1")}
              commit={() => commit(draft, token, offline, scenario, actor)}
            />
          )}
          {!operational && screen === "team" && (
            <Team
              state={state}
              groups={state.groups}
              members={members}
              key={actor}
              records={records}
              entries={activities}
              actor={actor}
              ar={ar}
              t={t}
              now={now}
              offline={offline}
              run={run}
            />
          )}
          {screen === "activity" && lead && (
            <ActivityLog
              members={members.filter(
                (m) => m.team === members.find((a) => a.id === actor)?.team,
              )}
              entries={activities.filter((e) => {
                const team = members.find((a) => a.id === actor)?.team;
                const affected =
                  members.find((m) => m.id === e.ref) ??
                  members.find(
                    (m) =>
                      m.id === records.find((r) => r.id === e.ref)?.actorId,
                  );
                return affected?.team === team;
              })}
              ar={ar}
              t={t}
            />
          )}
          {screen === "management" && lead && (
            <MemberManagement
              key={actor}
              members={members}
              actor={actor}
              ar={ar}
              t={t}
              offline={offline}
              run={run}
            />
          )}
        </main>
        <footer className="review">
          <strong>
            {t(
              "PROTOTYPE REVIEW · NOT PRODUCT NAVIGATION",
              "مراجعة النموذج · ليست قائمة التطبيق",
            )}
          </strong>
          <label>
            {t("Demo role / teammate", "الدور التجريبي / الموظف")}
            <select value={actor} onChange={(e) => switchActor(e.target.value)}>
              {activeActors(members).map((a) => (
                <option value={a.id} key={a.id}>
                  {a.name[ar ? 1 : 0]} · {t(...roleNames[a.role])}
                  {a.store !== undefined
                    ? ` · ${ownerData(state).stores[a.store]?.name[ar ? 1 : 0] ?? ""}`
                    : ""}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Stock view only", "عرض المخزون فقط")}
            <select
              value={stockState}
              onChange={(e) => setStockState(e.target.value)}
            >
              {[
                ["normal", "Normal", "عادي"],
                ["loading", "Loading", "تحميل"],
                ["empty", "Empty", "فارغ"],
                ["error", "Error", "خطأ"],
              ].map(([v, en, a]) => (
                <option key={v} value={v}>
                  {t(en, a)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("Creation simulation", "محاكاة الإنشاء")}
            <select
              value={scenario}
              onChange={(e) => setScenario(e.target.value)}
            >
              {[
                ["normal", "Normal", "عادي"],
                ["conflict", "Stock conflict", "تعارض المخزون"],
                ["error", "Submit error", "خطأ الإرسال"],
              ].map(([v, en, a]) => (
                <option key={v} value={v}>
                  {t(en, a)}
                </option>
              ))}
            </select>
          </label>
          <button
            aria-pressed={mockOffline}
            onClick={() => setMockOffline(!mockOffline)}
          >
            {mockOffline
              ? t("Reconnect · demo", "إعادة الاتصال · تجربة")
              : t("Simulate offline", "محاكاة عدم الاتصال")}
          </button>
          <div className="demo-clock">
            <strong>{t("Demo clock", "الساعة التجريبية")}</strong>
            <span>{dateText(now, ar)}</span>
            <button onClick={() => advance(1)}>
              {t("Advance demo time +1h", "تقديم وقت التجربة +١ ساعة")}
            </button>
            <button onClick={() => advance(6)}>
              {t("Advance demo time +6h", "تقديم وقت التجربة +٦ ساعات")}
            </button>
            <small>
              {t(
                "Device time + demo offset. No background server jobs.",
                "وقت الجهاز + تقديم تجريبي. لا مهام خادم خلفية.",
              )}
            </small>
          </div>
        </footer>
      </div>
    </CatalogContext.Provider>
  );
}
export default OnlineTeam;

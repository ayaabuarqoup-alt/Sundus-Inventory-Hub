import { useState } from "react";
import {
  LayoutDashboard,
  Users,
  Tags,
  Store,
  FileText,
  History,
  Settings,
} from "lucide-react";
import "./owner.css";
import { ownerData, isOwner } from "./ownerLogic";
import { OwnerDashboard } from "./OwnerDashboard";
import { OwnerManage } from "./OwnerManage";
import { BranchWorkspace } from "./BranchWorkspace";
import { OwnerReports, OwnerActivity } from "./OwnerReports";
import { Field, ReviewDialog, type OwnerProps } from "./OwnerUI";
import { ManagerConsole } from "./ManagerConsole";
function OwnerSettings(p: OwnerProps) {
  const { state, t, actor, run, offline } = p,
    d = ownerData(state);
  const [duration, setDuration] = useState(String(d.duration)),
    [notifications, setNotifications] = useState(d.notifications),
    [reason, setReason] = useState(""),
    [review, setReview] = useState(false),
    [token, setToken] = useState("");
  return (
    <section className="card">
      <div className="eyebrow">
        {t("RULES FOR WHAT COMES NEXT", "قواعد لما يأتي لاحقاً")}
      </div>
      <h2>{t("System Settings", "إعدادات النظام")}</h2>
      <p className="note">
        {t(
          "Preferences are saved to the database. Notification delivery is not configured; no messages are sent.",
          "تُحفظ التفضيلات في قاعدة البيانات. خدمة إرسال الإشعارات غير مهيأة؛ لا تُرسل رسائل.",
        )}
      </p>
      <form
        className="owner-form"
        onSubmit={(e) => {
          e.preventDefault();
          setToken(crypto.randomUUID());
          setReview(true);
        }}
      >
        <Field
          label={t(
            "Reservation duration · hours (1–72)",
            "مدة الحجز · بالساعات (١–٧٢)",
          )}
          type="number"
          min={1}
          max={72}
          value={duration}
          onChange={setDuration}
        />
        <p>
          {t("Current duration", "المدة الحالية")}: {d.duration}{" "}
          {t("hours", "ساعات")}.{" "}
          {t(
            "Only reservations created after saving use the new duration. Existing expiry timestamps never change. Extensions always add exactly 6 hours.",
            "الحجوزات المنشأة بعد الحفظ فقط تستخدم المدة الجديدة. لا تتغير أوقات انتهاء الحجوزات القائمة. التمديد يضيف دائماً ٦ ساعات بالضبط.",
          )}
        </p>
        <label>
          {t("Notification preferences (delivery unavailable)", "تفضيلات الإشعارات (الإرسال غير متاح)")}
          <select
            value={String(notifications)}
            onChange={(e) => setNotifications(e.target.value === "true")}
          >
            <option value="true">
              {t(
                "Show local alert preference as enabled",
                "إظهار تفضيل التنبيهات المحلية كمفعل",
              )}
            </option>
            <option value="false">
              {t(
                "Show local alert preference as disabled",
                "إظهار تفضيل التنبيهات المحلية كمعطل",
              )}
            </option>
          </select>
        </label>
        <Field
          label={t("Reason", "السبب")}
          value={reason}
          onChange={setReason}
        />
        <button className="primary" disabled={offline}>
          {t("Review settings", "مراجعة الإعدادات")}
        </button>
      </form>
      {review && (
        <ReviewDialog
          title={t("Update settings", "تحديث الإعدادات")}
          t={t}
          offline={offline}
          onClose={() => setReview(false)}
          onSave={async () =>
            (await run({
              kind: "owner",
              actor,
              token,
              action: "settings",
              duration: Number(duration),
              notifications,
              reason,
            })).error
          }
          review={
            <>
              <p>
                {t("Duration", "المدة")}: {d.duration} → {duration}{" "}
                {t("hours", "ساعات")}
              </p>
              <p>
                {t("Notification preference", "تفضيل الإشعارات")}:{" "}
                {d.notifications ? t("Enabled", "مفعل") : t("Disabled", "معطل")}{" "}
                → {notifications ? t("Enabled", "مفعل") : t("Disabled", "معطل")}
              </p>
              <p>{reason}</p>
              <p className="note">
                {t(
                  "Future reservations only. Existing records are unchanged.",
                  "الحجوزات المستقبلية فقط. لا تتغير السجلات القائمة.",
                )}
              </p>
            </>
          }
        >
          <p>
            {t(
              "Only future reservations are affected.",
              "تتأثر الحجوزات المستقبلية فقط.",
            )}
          </p>
          <p>
            {d.duration} → {duration} {t("hours", "ساعات")}
          </p>
        </ReviewDialog>
      )}
    </section>
  );
}
export function Owner(p: OwnerProps) {
  const [section, setSection] = useState("dashboard"),
    [tab, setTab] = useState<"products" | "categories">("products");
  const [area, setArea] = useState("company");
  if (!isOwner(p.state, p.actor)) return null;
  const items = [
    ["dashboard", "Dashboard", "لوحة المتابعة", LayoutDashboard],
    ["users", "User Management", "إدارة المستخدمين", Users],
    ["products", "Products & Categories", "الأصناف والفئات", Tags],
    ["stores", "Stores", "الفروع", Store],
    ["transfers", "Branch transfers", "التحويلات بين الفروع", Store],
    ["reports", "Reports", "التقارير", FileText],
    ["activity", "Activity Log", "سجل النشاط", History],
    ["settings", "System Settings", "إعدادات النظام", Settings],
  ] as const;
  const tabs = (
    <nav className="team-nav" aria-label={p.t("Workspace area", "منطقة العمل")}>
      <button
        className={area === "company" ? "active" : ""}
        onClick={() => setArea("company")}
      >
        {p.t("Company-wide / All branches", "الشركة / كل الفروع")}
      </button>
      <button
        className={area === "branch" ? "active" : ""}
        onClick={() => setArea("branch")}
      >
        {p.t("Branch workspace", "مساحة عمل الفرع")}
      </button>
    </nav>
  );
  if (area === "branch")
    return (
      <>
        {tabs}
        <BranchWorkspace {...p} />
      </>
    );
  return (
    <>
      {tabs}
      <div className="owner-layout">
        <nav
          className="owner-nav"
          aria-label={p.t("Owner navigation", "تنقل المالك")}
        >
          {items.map(([key, en, ar, Icon]) => (
            <button
              key={key}
              className={section === key ? "active" : ""}
              aria-current={section === key ? "page" : undefined}
              onClick={() => setSection(key)}
            >
              <Icon size={17} />
              {p.t(en, ar)}
            </button>
          ))}
        </nav>
        <div className="owner-content" key={section}>
          {section === "dashboard" && <OwnerDashboard {...p} />}{" "}
          {section === "users" && <OwnerManage {...p} kind="users" />}
          {section === "products" && (
            <>
              <div className="team-nav">
                {(["products", "categories"] as const).map((k) => (
                  <button
                    key={k}
                    className={tab === k ? "active" : ""}
                    onClick={() => setTab(k)}
                  >
                    {k === "products"
                      ? p.t("Products", "الأصناف")
                      : p.t("Categories", "الفئات")}
                  </button>
                ))}
              </div>
              <OwnerManage key={tab} {...p} kind={tab} />
            </>
          )}
          {section === "stores" && <OwnerManage {...p} kind="stores" />}
          {section === "transfers" && <ManagerConsole {...p} transfersOnly/>}
          {section === "reports" && <OwnerReports {...p} />}{" "}
          {section === "activity" && <OwnerActivity {...p} />}{" "}
          {section === "settings" && <OwnerSettings {...p} />}
        </div>
      </div>
    </>
  );
}

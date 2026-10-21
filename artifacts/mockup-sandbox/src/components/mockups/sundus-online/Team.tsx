import { useState } from "react";
import { actionReasonMissing } from "./actionGates";
import { useCatalog } from "./CatalogContext";
import {
  OrderCards,
  OrderDetailSections,
  approvalMissing,
} from "./OrderPresentation";
import { OrderRowActions } from "./OrderEditControl";
import type { OrderGroup } from "./allocations";
import { uniqueOrderCount, orderKey } from "./branches";
import { isLead, memberActionNames, seedMembers, type Member } from "./members";
import { customers, type Reservation, type Status } from "./data";
import {
  actors,
  eligible,
  HOUR,
  type Action,
  type Activity,
  type Command,
  type State,
} from "./workflow";
import { Summary, dateText, type T } from "./ui";

export const statusNames: Record<Status, [string, string]> = {
  Reserved: ["Reserved", "محجوز"],
  Confirmed: ["Confirmed", "مؤكد"],
  Preparing: ["Preparing", "قيد التجهيز"],
  Sent: ["Sent", "أُرسل"],
  Cancelled: ["Cancelled", "ملغى"],
  Expired: ["Expired", "منتهي"],
};
const actionNames: Record<Activity["action"], [string, string]> = {
  owner: ["Owner management", "إدارة المالك"],
  ...memberActionNames,
  created: ["Reservation created", "إنشاء الحجز"],
  confirmed: ["Reservation confirmed", "تأكيد الحجز"],
  extended: ["Reservation extended", "تمديد الحجز"],
  cancelled: ["Reservation cancelled", "إلغاء الحجز"],
  preparing: ["Order moved to Preparing", "بدء تجهيز الطلب"],
  sent: ["Order marked as Sent", "إرسال الطلب"],
  expired: ["Reservation expired", "انتهاء الحجز"],
};
const localDay = (time: number) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const userName = (id: string, ar: boolean) =>
  actors.find((a) => a.id === id)?.name[ar ? 1 : 0] ||
  (ar ? "النظام التجريبي" : "Demo system");
function History({
  entries,
  ar,
  t,
}: {
  entries: Activity[];
  ar: boolean;
  t: T;
}) {
  return (
    <ol className="history">
      {[...entries]
        .sort((a, b) => b.time - a.time)
        .map((e) => (
          <li key={e.id}>
            <strong>{t(...(e.description ?? actionNames[e.action]))}</strong> ·{" "}
            <bdi>{e.ref}</bdi>
            <small>
              {e.actorName?.[ar ? 1 : 0] ?? userName(e.user, ar)} ·{" "}
              {dateText(e.time, ar)}
            </small>
            {e.affectedName && (
              <p>
                {t("Affected agent", "الموظف المعني")}:{" "}
                {e.affectedName[ar ? 1 : 0]}
              </p>
            )}
            {e.reason && (
              <p>
                {t("Reason", "السبب")}:{" "}
                {e.reason === "seed-extension"
                  ? t(
                      "Customer requested more time.",
                      "طلب الزبون وقتاً إضافياً.",
                    )
                  : e.reason === "seed-cancellation"
                    ? t("Customer changed their plans.", "غيّر الزبون خطته.")
                    : e.reason === "customer-approved-partial"
                      ? t(
                          "Customer explicitly approved partial quantities.",
                          "وافق الزبون صراحةً على الكميات الجزئية.",
                        )
                      : e.reason === "customer-requested-full"
                        ? t(
                            "Full requested quantities allocated.",
                            "تم توزيع الكميات المطلوبة كاملةً.",
                          )
                        : e.reason}
              </p>
            )}
          </li>
        ))}
    </ol>
  );
}
export function ActivityLog({
  members = seedMembers(0),
  entries,
  ar,
  t,
}: {
  members?: Member[];
  entries: Activity[];
  ar: boolean;
  t: T;
}) {
  const [action, setAction] = useState("");
  const [user, setUser] = useState("");
  const [date, setDate] = useState("");
  const filtered = entries.filter(
    (e) =>
      (!action || e.action === action) &&
      (!user || e.user === user) &&
      (!date || localDay(e.time) === date),
  );
  return (
    <section className="card">
      <div className="eyebrow">
        {t("ONLINE LEAD / TEAM HISTORY", "مسؤول الفريق / سجل الفريق")}
      </div>
      <h2>{t("Every promise has a story.", "لكل وعد حكاية.")}</h2>
      <div className="reservation-filters">
        <label>
          {t("Action", "الإجراء")}
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{t("All actions", "كل الإجراءات")}</option>
            {Object.entries(actionNames).map(([key, n]) => (
              <option value={key} key={key}>
                {t(...n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("User", "المستخدم")}
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">{t("All users", "كل المستخدمين")}</option>
            {[
              ...new Set([
                ...members.map((a) => a.id),
                ...entries.map((e) => e.user),
                "system",
              ]),
            ].map((id) => (
              <option key={id} value={id}>
                {members.find((m) => m.id === id)?.name[ar ? 1 : 0] ??
                  userName(id, ar)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Activity date", "تاريخ النشاط")}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <button
          onClick={() => {
            setAction("");
            setUser("");
            setDate("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      {filtered.length ? (
        <History entries={filtered} ar={ar} t={t} />
      ) : (
        <div className="note">
          <h3>{t("No matching activity.", "لا نشاط مطابق.")}</h3>
          <p>
            {t(
              "Try another date or reset the filters.",
              "جرّب تاريخاً آخر أو أعد ضبط المرشحات.",
            )}
          </p>
        </div>
      )}
    </section>
  );
}
type Props = {
  state: State;
  groups?: OrderGroup[];
  members: Member[];
  records: Reservation[];
  entries: Activity[];
  actor: string;
  ar: boolean;
  t: T;
  now: number;
  offline: boolean;
  run: (c: Command) => { state: State; error?: string };
};
export function Team({
  state,
  groups,
  members,
  records,
  entries,
  actor,
  ar,
  t,
  now,
  offline,
  run,
}: Props) {
  const lead = isLead(members, actor);
  const { products, stores } = useCatalog();
  const current = members.find((m) => m.id === actor);
  const teammates = members.filter((m) => m.team === current?.team);
  const displayName = (id: string) =>
    members.find((m) => m.id === id)?.name[ar ? 1 : 0] ?? userName(id, ar);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [store, setStore] = useState("");
  const [agent, setAgent] = useState("");
  const [date, setDate] = useState("");
  const [urgency, setUrgency] = useState("");
  const [selected, setSelected] = useState("");
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState("");
  const visible = records.filter(
    (r) =>
      (lead && teammates.some((m) => m.id === r.actorId)) ||
      r.actorId === actor,
  );
  const alert = (r: Reservation) =>
    r.status === "Reserved" && r.expires - now <= HOUR
      ? "expiry"
      : r.status === "Confirmed" && now - r.changed >= 2 * HOUR
        ? "preparation"
        : r.status === "Preparing" && now - r.changed >= 3 * HOUR
          ? "dispatch"
          : "";
  const urgencyName = (key: string) =>
    key === "expiry"
      ? t("Approaching expiry", "يقترب الانتهاء")
      : key === "preparation"
        ? t("Delayed preparation", "تأخر التجهيز")
        : t("Delayed dispatch", "تأخر الإرسال");
  const customerName = (r: Reservation) =>
    customers.find((c) => c.id === r.draft.customerId)?.name[ar ? 1 : 0] ||
    r.draft.name;
  const filtered = visible.filter(
    (r) =>
      (!status || r.status === status) &&
      (!store || r.draft.store === Number(store) - 1) &&
      (!agent || r.actorId === agent) &&
      (!date || localDay(r.created) === date) &&
      (!urgency || alert(r) === urgency) &&
      `${r.id} ${r.groupId ?? ""} ${r.draft.name} ${customerName(r)} ${products[r.draft.product].name.join(" ")} ${products[r.draft.product].sku}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const [editingId, setEditingId] = useState("");
  const detail =
    visible.find((r) => r.id === selected) ??
    (editingId ? visible.find((r) => orderKey(r) === editingId) : undefined);
  const remaining = (r: Reservation) => {
    const minutes = Math.max(0, Math.ceil((r.expires - now) / 60000));
    return t(
      `${Math.floor(minutes / 60)}h ${minutes % 60}m remaining`,
      `${Math.floor(minutes / 60)} س ${minutes % 60} د متبقية`,
    );
  };
  const act = (action: Exclude<Action, "created" | "expired">) => {
    if (!detail) return;
    if (actionReasonMissing(action, reason)) {
      setFeedback(
        t(
          "Enter a non-empty reason before cancelling or extending.",
          "أدخل سبباً غير فارغ قبل الإلغاء أو التمديد.",
        ),
      );
      return;
    }
    if (
      action === "cancelled" &&
      !window.confirm(
        t(
          "Cancel this reservation? Reserved stock will be released once.",
          "إلغاء هذا الحجز؟ تُحرر الكمية المحجوزة مرة واحدة.",
        ),
      )
    )
      return;
    const result = run({
      kind: "act",
      actor,
      id: detail.id,
      action,
      reason: reason.trim(),
    });
    setFeedback(
      result.error === "reason"
        ? t("Enter a non-empty reason.", "أدخل سبباً غير فارغ.")
        : result.error
          ? t(
              "Action unavailable. The record may have expired or changed.",
              "الإجراء غير متاح. ربما انتهت المهلة أو تغيرت الحالة.",
            )
          : t(
              "Updated. Activity recorded immediately.",
              "تم التحديث وتسجيل النشاط فوراً.",
            ),
    );
    if (!result.error) setReason("");
  };
  return (
    <section className="card">
      <div className="eyebrow">
        {lead
          ? t("TEAM WORKSPACE", "مساحة الفريق")
          : t("YOUR WORKSPACE", "مساحتك")}
      </div>
      <h2>
        {lead
          ? t("The team’s promises, in one place.", "وعود الفريق في مكان واحد.")
          : t(
              "Your promises. All accounted for.",
              "وعودك. جميعها تحت المتابعة.",
            )}
      </h2>
      <p className="muted">
        {t(
          "Reserved → Confirmed → Preparing → Sent. Cancel before Sent; extend only before confirmation and expiry.",
          "محجوز ← مؤكد ← قيد التجهيز ← أُرسل. الإلغاء قبل الإرسال؛ التمديد قبل التأكيد والانتهاء فقط.",
        )}
      </p>
      {lead && (
        <details>
          <summary>{t("Attention thresholds", "حدود المتابعة")}</summary>
          <p className="note">
            {t(
              "Demo thresholds: expiry within 1h · preparation after 2h Confirmed · dispatch after 3h Preparing. Timed from the latest status change.",
              "حدود التجربة: انتهاء خلال ساعة · تأخر التجهيز بعد ساعتين من التأكيد · تأخر الإرسال بعد ٣ ساعات من بدء التجهيز. تُحسب من آخر تغيير للحالة.",
            )}
          </p>
        </details>
      )}
      <div className="reservation-filters">
        <label>
          {t("Search reservations", "بحث الحجوزات")}
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(
              "Reference, customer, product",
              "المرجع، الزبون، الصنف",
            )}
          />
        </label>
        <label>
          {t("Status", "الحالة")}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("All statuses", "كل الحالات")}</option>
            {Object.entries(statusNames).map(([key, n]) => (
              <option key={key} value={key}>
                {t(...n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Store", "الفرع")}
          <select value={store} onChange={(e) => setStore(e.target.value)}>
            <option value="">{t("All stores", "كل الفروع")}</option>
            {stores.map((s, i) => (
              <option key={i} value={i + 1}>
                {s[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Creation date", "تاريخ الإنشاء")}
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        {lead && (
          <>
            <label>
              {t("Responsible teammate", "الموظف المسؤول")}
              <select value={agent} onChange={(e) => setAgent(e.target.value)}>
                <option value="">
                  {t("All teammates", "كل أعضاء الفريق")}
                </option>
                {teammates.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name[ar ? 1 : 0]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("Attention needed", "بحاجة للمتابعة")}
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value)}
              >
                <option value="">{t("All orders", "كل الطلبات")}</option>
                {["expiry", "preparation", "dispatch"].map((k) => (
                  <option key={k} value={k}>
                    {urgencyName(k)}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}
        <button
          onClick={() => {
            setSearch("");
            setStatus("");
            setStore("");
            setDate("");
            setAgent("");
            setUrgency("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      <p>
        {filtered.length} {t("reservations", "حجز")}
      </p>
      <p>
        {uniqueOrderCount(filtered)} {t("unique orders", "طلبات فريدة")}
      </p>
      <p className="note">
        {t(
          "Edit eligible orders from their overview or details. Orders with any Sent, Cancelled or Expired portion cannot be edited.",
          "عدّل الطلبات المؤهلة من ملخصها أو تفاصيلها. لا يمكن تعديل طلب يحتوي أي جزء أُرسل أو أُلغي أو انتهى.",
        )}
      </p>
      <OrderCards
        controls={(id) => (
          <OrderRowActions
            onWorkspaceChange={(id) => setEditingId(id ?? "")}
            state={state}
            actor={actor}
            ar={ar}
            t={t}
            now={now}
            offline={offline}
            run={run}
            id={id}
          />
        )}
        records={visible.filter(
          (r) =>
            filtered.some((f) => orderKey(f) === orderKey(r)) ||
            orderKey(r) === editingId,
        )}
        onSelect={(id) => {
          setSelected(id);
          setReason("");
          setFeedback("");
        }}
        ar={ar}
        t={t}
      />
      {!filtered.length && (
        <div className="note">
          <h3>{t("Nothing here just yet.", "لا شيء هنا بعد.")}</h3>
          <p>
            {t(
              "Reset your filters or create a reservation from Stock.",
              "أعد ضبط المرشحات أو أنشئ حجزاً من المخزون.",
            )}
          </p>
        </div>
      )}
      {detail && (
        <section
          className="order-workflow-detail team-detail"
          aria-label={t("Reservation details", "تفاصيل الحجز")}
        >
          <OrderDetailSections
            records={visible.filter((r) => orderKey(r) === orderKey(detail))}
            groups={groups}
            selected={detail.id}
            controls={(id) => (
              <OrderRowActions
                onWorkspaceChange={(id) => setEditingId(id ?? "")}
                state={state}
                actor={actor}
                ar={ar}
                t={t}
                now={now}
                offline={offline}
                run={run}
                id={id}
              />
            )}
            onSelect={(id) => {
              setSelected(id);
              setReason("");
              setFeedback("");
            }}
            t={t}
            ar={ar}
          />
          <h3>
            {t(
              "Selected allocation · actions & history",
              "التوزيع المحدد · الإجراءات والسجل",
            )}
          </h3>
          <div className="row between">
            <h2>
              <bdi>{detail.id}</bdi>
            </h2>
            <button onClick={() => setSelected("")}>
              {t("Close details", "إغلاق التفاصيل")}
            </button>
          </div>
          {detail.groupId && (
            <p className="note">
              {t("Company order", "طلب الشركة")}: <bdi>{detail.groupId}</bdi> ·{" "}
              {t(
                "Actions below affect this reservation line only. Other branch portions are unchanged.",
                "الإجراءات أدناه تخص سطر الحجز هذا فقط. لا تتغير أجزاء الفروع الأخرى.",
              )}
            </p>
          )}
          <div className="progress-path">
            {(["Reserved", "Confirmed", "Preparing", "Sent"] as Status[]).map(
              (s) => (
                <span key={s} className={s === detail.status ? "current" : ""}>
                  {t(...statusNames[s])}
                </span>
              ),
            )}
          </div>
          <span className={`status-badge status-${detail.status}`}>
            {t(...statusNames[detail.status])}
          </span>
          <details className="order-line-metadata">
            <summary>
              {t("Line information & timestamps", "معلومات السطر والمواعيد")}
            </summary>
            <Summary
              total={detail.total}
              draft={{ ...detail.draft, name: customerName(detail) }}
              ar={ar}
              t={t}
            />
            <p>
              {t("Responsible", "المسؤول")}: {displayName(detail.actorId)}
            </p>
            <p>
              {t("Created", "أُنشئ")}: {dateText(detail.created, ar)}
            </p>
            <p>
              {t("Reservation expiry", "انتهاء الحجز")}:{" "}
              {dateText(detail.expires, ar)}{" "}
              {detail.status === "Reserved"
                ? ` · ${remaining(detail)}`
                : t(" · not an active countdown", " · ليست مهلة فعالة")}
            </p>
            <p>
              {t("Status changed", "تغيرت الحالة")}:{" "}
              {dateText(detail.changed, ar)}
            </p>
          </details>
          {(lead || alert(detail) === "expiry") && alert(detail) && (
            <p className="note warning">{urgencyName(alert(detail))}</p>
          )}
          <p className="note">
            {t(
              "Confirm and extend: Reserved before expiry only. Cancel: Reserved, Confirmed or Preparing only. Confirmed orders never auto-expire.",
              "التأكيد والتمديد: محجوز وقبل الانتهاء فقط. الإلغاء: محجوز أو مؤكد أو قيد التجهيز فقط. الطلب المؤكد لا ينتهي تلقائياً.",
            )}
          </p>
          <label>
            {t(
              "Reason · required for extension or cancellation",
              "السبب · مطلوب للتمديد أو الإلغاء",
            )}
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
            />
          </label>
          {!reason.trim() && (
            <p className="muted" role="status">
              {t(
                "Enter a reason to enable cancellation and extension.",
                "أدخل سبباً لتفعيل الإلغاء والتمديد.",
              )}
            </p>
          )}
          <div className="row form-actions">
            <button
              className="primary"
              disabled={
                offline ||
                !eligible(detail, "confirmed", now) ||
                approvalMissing(detail, groups)
              }
              onClick={() => act("confirmed")}
            >
              {t("Confirm order", "تأكيد الطلب")}
            </button>
            <button
              disabled={
                offline ||
                actionReasonMissing("extended", reason) ||
                !eligible(detail, "extended", now)
              }
              onClick={() => act("extended")}
            >
              {t("Extend +6 hours", "تمديد +٦ ساعات")}
            </button>
            <button
              disabled={
                offline ||
                actionReasonMissing("cancelled", reason) ||
                !eligible(detail, "cancelled", now)
              }
              onClick={() => act("cancelled")}
            >
              {t("Cancel reservation", "إلغاء الحجز")}
            </button>
          </div>
          {detail.status === "Reserved" && approvalMissing(detail, groups) && (
            <p className="note warning" role="status">
              {t(
                "Confirmation is unavailable until customer approval is recorded. Edit the order to approve the revised quantities.",
                "التأكيد غير متاح قبل تسجيل موافقة الزبون. عدّل الطلب لاعتماد الكميات المعدلة.",
              )}
            </p>
          )}
          <div className="note form-actions">
            <strong>
              {t("Store simulation · demo only", "محاكاة الفرع · تجربة فقط")}
            </strong>
            <div className="row form-actions">
              <button
                disabled={offline || !eligible(detail, "preparing", now)}
                onClick={() => act("preparing")}
              >
                {t("Demo: mark Preparing", "تجربة: بدء التجهيز")}
              </button>
              <button
                disabled={offline || !eligible(detail, "sent", now)}
                onClick={() => act("sent")}
              >
                {t("Demo: mark Sent", "تجربة: إرسال الطلب")}
              </button>
            </div>
          </div>
          {feedback && (
            <p role="status" className="note">
              {feedback}
            </p>
          )}
          <details>
            <summary>{t("Reservation history", "سجل الحجز")}</summary>
            <History
              entries={entries.filter((e) => e.ref === detail.id)}
              ar={ar}
              t={t}
            />
          </details>
        </section>
      )}
    </section>
  );
}

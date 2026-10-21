import { useState } from "react";
import { actionReasonMissing } from "./actionGates";
import { ownerData, heldStatus } from "./ownerLogic";
import { eligible, inventoryFor, type Action } from "./workflow";
import { statusNames } from "./Team";
import {
  Empty,
  Field,
  ReviewDialog,
  Timestamp,
  memberName,
  type OwnerProps,
} from "./OwnerUI";
import { OwnerHistory } from "./OwnerReports";
import {
  OrderCards,
  OrderDetailSections,
  approvalMissing,
} from "./OrderPresentation";
import { OrderRowActions } from "./OrderEditControl";
import { uniqueOrderCount, orderKey } from "./branches";
export function OwnerOrders(p: OwnerProps) {
  const { state, ar, t, actor, now, run, offline } = p,
    d = ownerData(state);
  const staff=state.members?.find(m=>m.id===actor)?.role==="store_staff";
  const [search, setSearch] = useState(""),
    [store, setStore] = useState(
      p.scope === undefined ? "" : String(p.scope + 1),
    ),
    [status, setStatus] = useState(""),
    [user, setUser] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [selected, setSelected] = useState("");
  const [action, setAction] = useState<Exclude<
      Action,
      "created" | "expired"
    > | null>(null),
    [reason, setReason] = useState("");
  const rows = state.records.filter(
    (r) =>
      (!store || r.draft.store === Number(store) - 1) &&
      (!status || r.status === status) &&
      (!user || r.actorId === user) &&
      (!from || r.created >= new Date(from).getTime()) &&
      (!to || r.created < new Date(to).getTime() + 86400000) &&
      `${r.id} ${r.groupId ?? ""} ${r.draft.name} ${r.draft.contact} ${d.products[r.draft.product].name.join(" ")}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const [editingId, setEditingId] = useState("");
  const detail =
    state.records.find((r) => r.id === selected) ??
    (editingId
      ? state.records.find((r) => orderKey(r) === editingId)
      : undefined);
  const blocked =
    !!detail &&
    (p.blockedConfirmation?.includes(detail.id) ||
      approvalMissing(detail, state.groups));
  const matchingParents = new Set(rows.map(orderKey));
  const parentRows = state.records.filter(
    (r) => matchingParents.has(orderKey(r)) || orderKey(r) === editingId,
  );
  const actions: Record<
    Exclude<Action, "created" | "expired">,
    [string, string]
  > = {
    confirmed: ["Confirm order", "تأكيد الطلب"],
    preparing: ["Start preparing", "بدء التجهيز"],
    sent: ["Mark sent", "تسجيل الإرسال"],
    extended: ["Extend exactly +6h", "تمديد ٦ ساعات بالضبط"],
    cancelled: ["Cancel reservation", "إلغاء الحجز"],
  };
  const stock = detail
    ? inventoryFor(state).find(
        (i) =>
          i.product === detail.draft.product && i.store === detail.draft.store,
      )
    : undefined;
  return (
    <section className="card">
      <div className="eyebrow">
        {p.scope === undefined
          ? t("COMPANY-WIDE WORKFLOW", "سير العمل على مستوى الشركة")
          : t("BRANCH WORKFLOW", "سير عمل الفرع")}
      </div>
      <h2>{t("Orders & Reservations", "الطلبات والحجوزات")}</h2>
      <details>
        <summary>{t("Workflow & permissions", "سير العمل والصلاحيات")}</summary>
        <p className="note">
          {t(
            "Edit active orders from their overview or details. Any Sent, Cancelled or Expired portion locks the entire order. Branch managers edit only their assigned branch.",
            "عدّل الطلبات النشطة من ملخصها أو تفاصيلها. أي جزء أُرسل أو أُلغي أو انتهى يمنع تعديل الطلب كاملاً. مدير الفرع يعدّل فرعه فقط.",
          )}
        </p>
        <p className="note">
          {t(
            "Reserved → Confirmed → Preparing → Sent. Only Reserved auto-expires. Cancellation requires a reason; every change is logged.",
            "محجوز ← مؤكد ← قيد التجهيز ← أُرسل. المحجوز فقط ينتهي تلقائياً. الإلغاء يتطلب سبباً؛ تُسجل كل التغييرات.",
          )}
        </p>
      </details>
      <div className="reservation-filters">
        <Field
          label={t(
            "Customer, identifier or product",
            "الزبون، المرجع أو الصنف",
          )}
          required={false}
          value={search}
          onChange={setSearch}
        />
        <label>
          {t("Store", "الفرع")}
          <select
            disabled={p.scope !== undefined}
            value={store}
            onChange={(e) => setStore(e.target.value)}
          >
            <option value="">{t("All stores", "كل الفروع")}</option>
            {d.stores.map((s) => (
              <option key={s.id} value={s.id + 1}>
                {s.name[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Status", "الحالة")}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("All statuses", "كل الحالات")}</option>
            {Object.entries(statusNames).map(([s, n]) => (
              <option key={s} value={s}>
                {t(...n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Employee", "الموظف")}
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">{t("All employees", "كل الموظفين")}</option>
            {state.members?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <Field
          label={t("Created from", "أُنشئ من")}
          type="date"
          required={false}
          value={from}
          onChange={setFrom}
        />
        <Field
          label={t("Created through", "أُنشئ حتى")}
          type="date"
          required={false}
          value={to}
          onChange={setTo}
        />
        <button
          onClick={() => {
            setSearch("");
            setStore(p.scope === undefined ? "" : String(p.scope + 1));
            setStatus("");
            setUser("");
            setFrom("");
            setTo("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      <p>
        {uniqueOrderCount(rows)} {t("unique orders", "طلبات فريدة")} ·{" "}
        {rows.length} {t("reservation lines", "أسطر حجز")}
      </p>
      <OrderCards
        showCustomer={!staff}
        controls={(id) => (
          <OrderRowActions
            {...p}
            id={id}
            onWorkspaceChange={(id) => setEditingId(id ?? "")}
          />
        )}
        records={parentRows}
        onSelect={(id) => {
          setSelected(id);
          setReason("");
        }}
        t={t}
        ar={ar}
      />
      {!rows.length && <Empty t={t} />}
      {detail && (
        <section className="order-workflow-detail">
          <OrderDetailSections
            showCustomer={!staff}
            records={state.records.filter(
              (r) => orderKey(r) === orderKey(detail),
            )}
            groups={state.groups}
            scope={p.scope}
            selected={detail.id}
            controls={(id) => (
              <OrderRowActions
                {...p}
                id={id}
                onWorkspaceChange={(id) => setEditingId(id ?? "")}
              />
            )}
            onSelect={(id) => {
              setSelected(id);
              setReason("");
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
          {detail.groupId && (
            <p className="note">
              {t("Company order", "طلب الشركة")}: <bdi>{detail.groupId}</bdi> ·{" "}
              {t(
                "Actions below affect this reservation line only, not other products or branches.",
                "الإجراءات أدناه تخص سطر الحجز هذا فقط، وليس الأصناف أو الفروع الأخرى.",
              )}
            </p>
          )}
          <div className="row between">
            <h3>
              <bdi>{detail.id}</bdi>
            </h3>
            <button onClick={() => setSelected("")}>
              {t("Close details", "إغلاق التفاصيل")}
            </button>
          </div>
          <div className="progress-path">
            {Object.entries(statusNames)
              .slice(0, 4)
              .map(([s, n]) => (
                <span key={s} className={detail.status === s ? "current" : ""}>
                  {t(...n)}
                </span>
              ))}
          </div>
          <details className="order-line-metadata">
            <summary>
              {t("Line information & timestamps", "معلومات السطر والمواعيد")}
            </summary>
            <p>
              {d.products[detail.draft.product].name[ar ? 1 : 0]} ·{" "}
              {detail.draft.qty} {t("units", "قطعة")} ·{" "}
              {d.stores[detail.draft.store].name[ar ? 1 : 0]}
            </p>
            {!staff&&<p>
              {detail.draft.name} · {detail.draft.contact} ·{" "}
              {detail.draft.conversation}
            </p>}
            {!staff&&<p>
              {t("Customer city / area", "مدينة / منطقة الزبون")}:{" "}
              {detail.draft.city ??
                t(
                  "Not recorded in the imported historical record",
                  "غير مسجلة في هذا السجل التاريخي المستورد",
                )}
            </p>}
            <p>
              {t("Created", "أُنشئ")}:{" "}
              <Timestamp time={detail.created} ar={ar} /> ·{" "}
              {t("Reservation expiry", "انتهاء الحجز")}:{" "}
              {detail.historical ? t("Not applicable · imported sale", "لا ينطبق · بيع مستورد") : <Timestamp time={detail.expires} ar={ar} />}
            </p>
            <p>
              {t("Status / responsible employee", "الحالة / الموظف المسؤول")}:{" "}
              {t(...statusNames[detail.status])} ·{" "}
              {memberName(state.members, detail.actorId, ar)}
            </p>
            <p>
              {t(
                "Order value (not revenue until sent)",
                "قيمة الطلب (ليست إيراداً حتى الإرسال)",
              )}
              : {detail.total.toLocaleString()} ILS
            </p>
          </details>
          {stock && stock.available < 0 && heldStatus(detail.status) && (
            <p className="note warning">
              {t(
                "Physical stock does not cover reserved demand. Shortage",
                "المخزون الفعلي لا يغطي الطلب المحجوز. العجز",
              )}
              : {-stock.available}
            </p>
          )}
          <Field
            label={t(
              "Reason · required for extension or cancellation",
              "السبب · مطلوب للتمديد أو الإلغاء",
            )}
            value={reason}
            required={false}
            onChange={setReason}
          />
          {!reason.trim() && (
            <p className="muted" role="status">
              {t(
                "Enter a reason to enable cancellation and extension.",
                "أدخل سبباً لتفعيل الإلغاء والتمديد.",
              )}
            </p>
          )}
          <div className="row">
            {Object.entries(actions).map(([key, n]) => (
              <button
                key={key}
                disabled={
                  offline ||
                  actionReasonMissing(key, reason) ||
                  (key === "confirmed" && !!blocked) ||
                  !eligible(detail, key as Action, now) ||
                  (state.members?.find((m) => m.id === actor)?.role ===
                    "store_staff" &&
                    !["preparing", "sent", "cancelled"].includes(key))
                }
                onClick={() => {
                  if (actionReasonMissing(key, reason)) return;
                  setAction(key as typeof action);
                }}
              >
                {t(...n)}
              </button>
            ))}
          </div>
          {detail.status === "Reserved" && blocked && (
            <p className="note warning" role="status">
              {t(
                "Confirmation is unavailable: customer approval is missing. Edit the order and record approval of the revised quantities first.",
                "التأكيد غير متاح: موافقة الزبون مفقودة. عدّل الطلب وسجّل الموافقة على الكميات المعدلة أولاً.",
              )}
            </p>
          )}
          <details>
            <summary>{t("Record history", "سجل العملية")}</summary>
            <OwnerHistory
              {...p}
              entries={state.activities.filter((e) => e.ref === detail.id)}
            />
          </details>
        </section>
      )}
      {detail && action && (
        <ReviewDialog
          title={t(...actions[action])}
          t={t}
          offline={offline}
          validationError={
            actionReasonMissing(action, reason) ? "reason" : undefined
          }
          onClose={() => {
            setAction(null);
            setReason("");
          }}
          onSave={async () =>
            actionReasonMissing(action, reason)
              ? "reason"
              : (await run({
                  kind: "act",
                  actor,
                  id: detail.id,
                  action,
                  reason: reason.trim(),
                })).error
          }
          review={
            <>
              <bdi>{detail.id}</bdi>
              <p>
                {t(...statusNames[detail.status])} · {t(...actions[action])}
              </p>
              <p>{reason}</p>
              {action === "extended" && (
                <p>
                  {t("New expiry", "الانتهاء الجديد")}:{" "}
                  <Timestamp time={detail.expires + 21600000} ar={ar} />
                </p>
              )}
              {action === "cancelled" && (
                <p className="note warning">
                  {t(
                    "Cancellation is terminal and releases the reserved quantity once.",
                    "الإلغاء نهائي ويحرر الكمية المحجوزة مرة واحدة.",
                  )}
                </p>
              )}
            </>
          }
        >
          <p>
            {t(
              "Review this management action before applying it.",
              "راجع إجراء الإدارة قبل تطبيقه.",
            )}
          </p>
          <Field
            label={t(
              "Reason (required for cancellation or extension)",
              "السبب (مطلوب للإلغاء أو التمديد)",
            )}
            value={reason}
            required={action === "cancelled" || action === "extended"}
            onChange={setReason}
          />
        </ReviewDialog>
      )}
    </section>
  );
}

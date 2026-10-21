import { useState } from "react";
import { ownerData, csvText, roleNames, filterReportRows } from "./ownerLogic";
import { inventoryFor, type Activity } from "./workflow";
import { statusNames } from "./Team";
import { memberActionNames } from "./members";
import { dateText } from "./ui";
import { orderKey } from "./branches";
import {
  Table,
  Empty,
  Field,
  Roles,
  Timestamp,
  memberName,
  type OwnerProps,
} from "./OwnerUI";
export const businessActions: Record<string, [string, string]> = {
  ...memberActionNames,
  owner: ["Owner management", "إدارة المالك"],
  created: ["Reservation created", "إنشاء الحجز"],
  confirmed: ["Order confirmed", "تأكيد الطلب"],
  extended: ["Reservation extended", "تمديد الحجز"],
  cancelled: ["Reservation cancelled", "إلغاء الحجز"],
  expired: ["Reservation expired", "انتهاء الحجز"],
  preparing: ["Preparation started", "بدء التجهيز"],
  sent: ["Order sent", "إرسال الطلب"],
};
export function OwnerHistory(p: OwnerProps & { entries: Activity[] }) {
  const { entries, ar, t, state } = p,
    d = ownerData(state);
  const value = (v: unknown): string => {
    if (v === null || v === undefined) return "—";
    if (typeof v === "boolean")
      return v ? t("Enabled", "مفعل") : t("Disabled", "معطل");
    if (typeof v === "object") {
      const obj = v as Record<string, unknown>;
      if ("name" in obj) {
        const n = obj.name as string[];
        return `${n[ar ? 1 : 0]}${"role" in obj ? ` · ${t(...roleNames[obj.role as keyof typeof roleNames])}` : ""}${"status" in obj ? ` · ${obj.status === "active" ? t("Active", "فعال") : obj.status === "pending" ? t("Pending", "معلق") : t("Inactive", "غير فعال")}` : ""}${"active" in obj ? ` · ${obj.active ? t("Active", "فعال") : t("Inactive", "غير فعال")}` : ""}${"sku" in obj ? ` · ${obj.sku} · ${obj.price} ILS · ${(obj.category as string[])[ar ? 1 : 0]}` : ""}${"email" in obj ? ` · ${obj.email} · ${obj.phone} · ${obj.team}` : ""}${"address" in obj ? ` · ${obj.address}` : ""}`;
      }
      if ("duration" in obj)
        return `${t("Hours", "الساعات")}: ${obj.duration} · ${t("Notifications", "الإشعارات")}: ${value(obj.notifications)}`;
      return JSON.stringify(v);
    }
    return typeof v === "string" && v in statusNames
      ? t(...statusNames[v as keyof typeof statusNames])
      : String(v);
  };
  return entries.length ? (
    <ol className="history">
      {entries
        .slice()
        .sort((a, b) => b.time - a.time)
        .map((e) => (
          <li key={e.id}>
            <strong>
              {t(...(e.description ?? businessActions[e.action]))}
            </strong>{" "}
            · <bdi>{e.ref}</bdi>
            {e.groupId && (
              <small>
                {t("Company order", "طلب الشركة")}: <bdi>{e.groupId}</bdi>
              </small>
            )}
            <small>
              <Timestamp time={e.time} ar={ar} /> ·{" "}
              {e.actorName?.[ar ? 1 : 0] ??
                memberName(state.members, e.user, ar)}{" "}
              ·{" "}
              {e.actorRole && e.actorRole in roleNames
                ? t(...roleNames[e.actorRole as keyof typeof roleNames])
                : e.user === "system"
                  ? t("System", "النظام")
                  : ""}
            </small>
            {e.store !== undefined && (
              <small>
                {d.stores[e.store]?.name[ar ? 1 : 0]} ·{" "}
                {e.product !== undefined
                  ? d.products[e.product]?.name[ar ? 1 : 0]
                  : ""}
              </small>
            )}
            {(e.before !== undefined || e.after !== undefined) && (
              <p>
                {t("Before", "قبل")}: {value(e.before)}
                <br />
                {t("After", "بعد")}: {value(e.after)}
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
                          "Customer explicitly approved the partial quantities.",
                          "وافق الزبون صراحةً على الكميات الجزئية.",
                        )
                      : e.reason === "customer-requested-full"
                        ? t(
                            "Full requested quantities allocated.",
                            "توزيع كامل الكميات المطلوبة.",
                          )
                        : e.reason}
              </p>
            )}
          </li>
        ))}
    </ol>
  ) : (
    <Empty t={t} />
  );
}
export function OwnerActivity(p: OwnerProps) {
  const { state, ar, t } = p,
    d = ownerData(state);
  const [search, setSearch] = useState(""),
    [store, setStore] = useState(
      p.scope === undefined ? "" : String(p.scope + 1),
    ),
    [user, setUser] = useState(""),
    [role, setRole] = useState(""),
    [action, setAction] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const entries = state.activities.filter(
    (e) =>
      (!store || e.store === Number(store) - 1) &&
      (!user || e.user === user) &&
      (!role ||
        (e.actorRole ?? state.members?.find((m) => m.id === e.user)?.role) ===
          role) &&
      (!action || (e.description?.[0] ?? e.action) === action) &&
      (!from || e.time >= new Date(from).getTime()) &&
      (!to || e.time < new Date(to).getTime() + 86400000) &&
      `${e.ref} ${e.groupId ?? ""} ${e.reason ?? ""} ${e.actorName?.join(" ")} ${e.description?.join(" ") ?? businessActions[e.action].join(" ")} ${e.product !== undefined ? d.products[e.product]?.name.join(" ") : ""}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <section className="card">
      <div className="eyebrow">{t("A SHARED RECORD", "سجل مشترك")}</div>
      <h2>{t("Activity Log", "سجل النشاط")}</h2>
      <p className="muted">
        {t(
          "Saved database changes across every role. Historical imported sales remain read-only.",
          "تغييرات محفوظة في قاعدة البيانات لكل الأدوار. سجل المبيعات المستورد للقراءة فقط.",
        )}
      </p>
      <div className="reservation-filters">
        <Field
          label={t(
            "Search product, entity or reason",
            "بحث بالصنف أو السجل أو السبب",
          )}
          value={search}
          required={false}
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
          {t("Actor", "المنفذ")}
          <select value={user} onChange={(e) => setUser(e.target.value)}>
            <option value="">{t("All actors", "كل المنفذين")}</option>
            {state.members?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name[ar ? 1 : 0]}
              </option>
            ))}
            <option value="system">{t("System", "النظام")}</option>
          </select>
        </label>
        <Roles value={role} onChange={setRole} t={t} all />
        <label>
          {t("Action type", "نوع الإجراء")}
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{t("All actions", "كل الإجراءات")}</option>
            {[
              ...new Map(
                state.activities.map((e) => [
                  e.description?.[0] ?? e.action,
                  e.description ?? businessActions[e.action],
                ]),
              ).entries(),
            ].map(([id, name]) => (
              <option key={id} value={id}>
                {t(...name)}
              </option>
            ))}
          </select>
        </label>
        <Field
          label={t("From", "من")}
          value={from}
          onChange={setFrom}
          type="date"
          required={false}
        />
        <Field
          label={t("Through", "حتى")}
          value={to}
          onChange={setTo}
          type="date"
          required={false}
        />
        <button
          onClick={() => {
            setSearch("");
            setStore(p.scope === undefined ? "" : String(p.scope + 1));
            setUser("");
            setRole("");
            setAction("");
            setFrom("");
            setTo("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      <p>
        {entries.length} {t("events", "حدث")}
      </p>
      <OwnerHistory {...p} entries={entries} />
    </section>
  );
}
type ReportRow = {
  order?: string;
  time: number;
  store: number;
  product: number;
  user: string;
  status: string;
  values: (string | number)[];
};
export function OwnerReports(p: OwnerProps) {
  const { state, ar, t } = p,
    d = ownerData(state);
  const [type, setType] = useState("stock"),
    [store, setStore] = useState(
      p.scope === undefined ? "" : String(p.scope + 1),
    ),
    [product, setProduct] = useState(""),
    [category, setCategory] = useState(""),
    [user, setUser] = useState(""),
    [role, setRole] = useState(""),
    [status, setStatus] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  const types: Record<string, [string, string]> = {
    stock: ["Stock levels", "مستويات المخزون"],
    low: ["Low stock", "المخزون المنخفض"],
    short: ["Stock discrepancies", "عجز المخزون"],
    movements: ["Inventory movements", "حركات المخزون"],
    reservations: ["Reservations & orders", "الحجوزات والطلبات"],
    terminal: ["Expired & cancelled", "المنتهية والملغاة"],
    sales: ["Sales & revenue", "المبيعات والإيراد"],
    performance: ["Employee performance", "أداء الموظفين"],
  };
  const inventoryReport = ["stock", "low", "short"].includes(type),
    movementReport = type === "movements",
    commercial = ["sales", "performance"].includes(type);
  const headers = inventoryReport
    ? [
        t("Product", "الصنف"),
        t("SKU", "رمز الصنف"),
        t("Store", "الفرع"),
        t("On hand", "الفعلي"),
        t("Reserved", "المحجوز"),
        t("Available", "المتاح"),
        t("Updated", "آخر تحديث"),
      ]
    : movementReport
      ? [
          t("Time", "الوقت"),
          t("Product", "الصنف"),
          t("Store", "الفرع"),
          t("Type", "النوع"),
          t("Previous", "السابق"),
          t("Movement", "الحركة"),
          t("Result", "الناتج"),
          t("Reason", "السبب"),
        ]
      : [
          t("Company order", "طلب الشركة"),
          t("Branch portion", "جزء الفرع"),
          t("Reference", "المرجع"),
          t("Date", "التاريخ"),
          t("Product", "الصنف"),
          t("Store", "الفرع"),
          t("Employee", "الموظف"),
          t("Status", "الحالة"),
          t("Quantity", "الكمية"),
          t("Value · ILS", "القيمة · شيكل"),
        ];
  const source: ReportRow[] = inventoryReport
    ? inventoryFor(state)
        .filter(
          (i) =>
            type === "stock" ||
            (type === "low" ? i.available <= 2 : i.available < 0),
        )
        .map((i) => ({
          time: i.updated,
          store: i.store,
          product: i.product,
          user: "",
          status: "",
          values: [
            d.products[i.product].name[ar ? 1 : 0],
            d.products[i.product].sku,
            d.stores[i.store].name[ar ? 1 : 0],
            i.available + i.reserved,
            i.reserved,
            i.available,
            dateText(i.updated, ar),
          ],
        }))
    : movementReport
      ? d.movements.map((m) => ({
          time: m.time,
          store: m.store,
          product: m.product,
          user: m.actor,
          status: "",
          values: [
            dateText(m.time, ar),
            d.products[m.product].name[ar ? 1 : 0],
            d.stores[m.store].name[ar ? 1 : 0],
            m.type === "increase"
              ? t("Increase", "زيادة")
              : m.type === "decrease"
                ? t("Decrease", "نقص")
                : t("Physical correction", "تصحيح فعلي"),
            m.before,
            m.after - m.before,
            m.after,
            m.reason,
          ],
        }))
      : state.records
          .filter((r) =>
            commercial
              ? r.status === "Sent"
              : type === "terminal"
                ? ["Cancelled", "Expired"].includes(r.status)
                : true,
          )
          .map((r) => ({
            order: orderKey(r),
            time: commercial ? r.changed : r.created,
            store: r.draft.store,
            product: r.draft.product,
            user: r.actorId,
            status: r.status,
            values: [
              orderKey(r),
              r.portionId ?? `${r.id}-B${r.draft.store + 1}`,
              r.id,
              dateText(commercial ? r.changed : r.created, ar),
              d.products[r.draft.product].name[ar ? 1 : 0],
              d.stores[r.draft.store].name[ar ? 1 : 0],
              memberName(state.members, r.actorId, ar),
              t(...statusNames[r.status]),
              Number(r.draft.qty),
              r.total,
            ],
          }));
  const rows = filterReportRows(
    source,
    { store, product, category, user, role, status, from, to },
    state,
  );
  const exportCSV = () => {
    const blob = new Blob(
      [
        csvText(
          headers,
          rows.map((r) => r.values),
        ),
      ],
      { type: "text/csv;charset=utf-8;" },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sundus-${type}-${ar ? "ar" : "en"}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const groups = (key: "store" | "user" | "status" | "day") => {
    const map = new Map<
      string,
      { count: number; total: number; orders: Set<string> }
    >();
    for (const r of rows) {
      const orderStatuses = new Set(
        rows.filter((x) => x.order === r.order).map((x) => x.status),
      );
      const id =
        key === "day"
          ? new Date(r.time).toISOString().slice(0, 10)
          : key === "status"
            ? orderStatuses.size === 1
              ? r.status
              : "Mixed"
            : String(r[key]);
      const old = map.get(id) ?? {
        count: 0,
        total: 0,
        orders: new Set<string>(),
      };
      const orders = new Set(old.orders);
      orders.add(r.order ?? "");
      map.set(id, {
        count: orders.size,
        total: old.total + Number(r.values.at(-1)),
        orders,
      });
    }
    return [...map];
  };
  return (
    <section className="card">
      <div className="row between">
        <div>
          <div className="eyebrow">
            {t("FROM THE SAME SHARED RECORDS", "من السجلات المشتركة نفسها")}
          </div>
          <h2>{t("Reports", "التقارير")}</h2>
          <p className="muted">{t("Imported sales history is read-only. Imported monetary values use current catalog prices because historical price snapshots are unavailable; new order prices are saved at creation.", "سجل المبيعات المستورد للقراءة فقط. قيمه المالية تُحسب بأسعار الكتالوج الحالية لغياب الأسعار التاريخية؛ أسعار الطلبات الجديدة تُحفظ عند الإنشاء.")}</p>
        </div>
        <button disabled={!rows.length} onClick={exportCSV}>
          {t("Export filtered CSV", "تصدير النتائج بصيغة CSV")} · {rows.length}
        </button>
      </div>
      <div className="reservation-filters">
        <label>
          {t("Report", "التقرير")}
          <select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setStatus("");
              setUser("");
              setRole("");
            }}
          >
            {Object.entries(types).map(([id, n]) => (
              <option key={id} value={id}>
                {t(...n)}
              </option>
            ))}
          </select>
        </label>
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
          {t("Product", "الصنف")}
          <select value={product} onChange={(e) => setProduct(e.target.value)}>
            <option value="">{t("All products", "كل الأصناف")}</option>
            {d.products.map((x) => (
              <option key={x.id} value={x.id + 1}>
                {x.name[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("Category", "الفئة")}
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">{t("All categories", "كل الفئات")}</option>
            {d.categories.map((x) => (
              <option key={x.id} value={x.name[0]}>
                {x.name[ar ? 1 : 0]}
              </option>
            ))}
          </select>
        </label>
        {!inventoryReport && (
          <>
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
            <Roles value={role} onChange={setRole} t={t} all />
          </>
        )}
        {!inventoryReport && !movementReport && !commercial && (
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
        )}
        <Field
          label={
            inventoryReport
              ? t("Updated from", "تحديث من")
              : commercial
                ? t("Sent from", "إرسال من")
                : t("From", "من")
          }
          value={from}
          onChange={setFrom}
          type="date"
          required={false}
        />
        <Field
          label={t("Through", "حتى")}
          value={to}
          onChange={setTo}
          type="date"
          required={false}
        />
        <button
          onClick={() => {
            setStore(p.scope === undefined ? "" : String(p.scope + 1));
            setProduct("");
            setCategory("");
            setUser("");
            setRole("");
            setStatus("");
            setFrom("");
            setTo("");
          }}
        >
          {t("Reset filters", "إعادة ضبط المرشحات")}
        </button>
      </div>
      {commercial && (
        <div className="note">
          <strong>
            {t(
              "DATABASE RECORDS · imported historical values are estimates",
              "سجلات قاعدة البيانات · القيم التاريخية المستوردة تقديرية",
            )}
          </strong>
          <p>
            {t(
              "New sales use saved Sent line prices. Imported sales use current catalog prices because historical prices were not supplied. Performance shows sent lines and distinct associated orders, not staff productivity.",
              "المبيعات الجديدة تستخدم أسعار الأسطر المرسلة المحفوظة. المبيعات المستوردة تستخدم أسعار الكتالوج الحالية لعدم توفر الأسعار التاريخية. الأداء يعرض الأسطر المرسلة والطلبات الفريدة المرتبطة، وليس إنتاجية الموظف.",
            )}
          </p>
          <h3>
            {rows
              .reduce((n, r) => n + Number(r.values.at(-1)), 0)
              .toLocaleString()}{" "}
            ILS · {t("Revenue (imported values estimated)", "الإيراد (قيم السجل المستورد تقديرية)")}
          </h3>
        </div>
      )}
      {!inventoryReport && !movementReport && (
        <p className="note">
          {new Set(rows.map((r) => r.order)).size}{" "}
          {t("unique company orders represented", "طلبات شركة فريدة ممثلة")}.{" "}
          {t(
            "Revenue adds Sent lines only. Branch order counts can overlap; never sum them for the company total.",
            "الإيراد يجمع الأسطر المرسلة فقط. أعداد الطلبات بين الفروع قد تتداخل؛ لا تجمعها لحساب إجمالي الشركة.",
          )}
        </p>
      )}
      {!inventoryReport && !movementReport && (
        <div className="owner-split">
          {(commercial ? ["store", "user", "day"] : ["store", "status"]).map(
            (key) => (
              <div key={key}>
                <h3>
                  {key === "store"
                    ? t("By store", "حسب الفرع")
                    : key === "user"
                      ? t("By employee", "حسب الموظف")
                      : key === "day"
                        ? t("Daily sales", "المبيعات اليومية")
                        : t("By status", "حسب الحالة")}
                </h3>
                <Table
                  headers={[
                    t("Group", "المجموعة"),
                    t("Orders", "الطلبات"),
                    ...(commercial ? [t("ILS", "شيكل")] : []),
                  ]}
                >
                  {groups(key as "store" | "user" | "day" | "status").map(
                    ([id, g]) => (
                      <tr key={id}>
                        <td>
                          {key === "store"
                            ? d.stores[Number(id)].name[ar ? 1 : 0]
                            : key === "user"
                              ? memberName(state.members, id, ar)
                              : key === "status"
                                ? id === "Mixed"
                                  ? t("Mixed statuses", "حالات متعددة")
                                  : t(
                                      ...statusNames[
                                        id as keyof typeof statusNames
                                      ],
                                    )
                                : id}
                        </td>
                        <td>{g.count}</td>
                        {commercial && <td>{g.total.toLocaleString()}</td>}
                      </tr>
                    ),
                  )}
                </Table>
              </div>
            ),
          )}
        </div>
      )}
      <p>
        {rows.length}{" "}
        {t(
          "filtered rows · export includes all rows",
          "صفوف مصفاة · التصدير يشمل جميع الصفوف",
        )}
      </p>
      <Table headers={headers}>
        {rows.map((r, i) => (
          <tr key={i}>
            {r.values.map((v, j) => (
              <td key={j}>{v}</td>
            ))}
          </tr>
        ))}
      </Table>
      {!rows.length && <Empty t={t} />}
    </section>
  );
}

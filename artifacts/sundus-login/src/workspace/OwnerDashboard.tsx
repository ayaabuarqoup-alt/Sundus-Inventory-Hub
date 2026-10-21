import { useState } from "react";
import { ownerData, heldStatus } from "./ownerLogic";
import { inventoryFor, HOUR } from "./workflow";
import { statusNames } from "./Team";
import { Table, Field, Empty, memberName, type OwnerProps } from "./OwnerUI";
import { StoreSalesChart } from "./OwnerCharts";
import { uniqueOrderCount, orderStatuses, orderKey } from "./branches";
export function OwnerDashboard(p: OwnerProps) {
  const { state, t, ar, now } = p,
    d = ownerData(state);
  const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  const [from, setFrom] = useState(day(now - 6 * 86400000)),
    [to, setTo] = useState(day(now));
  const active = new Set(d.stores.filter((s) => s.active).map((s) => s.id));
  const inventory = inventoryFor(state).filter((i) => active.has(i.store));
  const records = state.records.filter((r) => !r.historical && active.has(r.draft.store));
  const period = state.records.filter(
    (r) =>
      r.changed >= new Date(from).getTime() &&
      r.changed < new Date(to).getTime() + 86400000,
  );
  const sales = period.filter((r) => r.status === "Sent"),
    holds = records.filter((r) => heldStatus(r.status));
  const summaries = orderStatuses(records);
  const companySummaries = orderStatuses(state.records);
  const salesByStore = d.stores.map((s) => ({
    name: s.name[ar ? 1 : 0],
    value: sales
      .filter((r) => r.draft.store === s.id)
      .reduce((n, r) => n + r.total, 0),
  }));
  const delayed = records.filter(
    (r) =>
      (r.status === "Confirmed" && now - r.changed >= 2 * HOUR) ||
      (r.status === "Preparing" && now - r.changed >= 3 * HOUR),
  );
  const stats: [string, number, string][] = [
    [
      t("Active products", "الأصناف الفعالة"),
      d.products.filter(
        (p) =>
          p.active &&
          d.categories.some((c) => c.active && c.name[0] === p.category[0]),
      ).length,
      t("Catalog ready to reserve", "كتالوج جاهز للحجز"),
    ],
    [
      t("Active stores", "الفروع الفعالة"),
      active.size,
      t("Company-wide coverage", "تغطية الشركة"),
    ],
    [
      t("Physical stock", "المخزون الفعلي"),
      inventory.reduce((n, i) => n + i.available + i.reserved, 0),
      t("On-hand units", "وحدات فعلية"),
    ],
    [
      t("Available / net", "المتاح / الصافي"),
      inventory.reduce((n, i) => n + i.available, 0),
      t("Shortages remain visible", "العجز يبقى ظاهراً"),
    ],
    [
      t("Reserved units", "الوحدات المحجوزة"),
      inventory.reduce((n, i) => n + i.reserved, 0),
      `${holds.length} ${t("active reservations", "حجوزات فعالة")}`,
    ],
    [
      t("Low-stock lines", "أسطر مخزون منخفض"),
      inventory.filter((i) => i.available <= 2).length,
      t("Available ≤2 per product / store", "المتاح ≤٢ لكل صنف / فرع"),
    ],
    [
      t("Expiring within 1h", "تنتهي خلال ساعة"),
      holds.filter((r) => r.status === "Reserved" && r.expires - now <= HOUR)
        .length,
      t("Unconfirmed only", "غير المؤكدة فقط"),
    ],
    [
      t("Shortage units", "وحدات العجز"),
      inventory.reduce((n, i) => n + Math.max(0, -i.available), 0),
      `${inventory.filter((i) => i.available < 0).length} ${t("affected stock lines", "أسطر مخزون متأثرة")}`,
    ],
  ];
  return (
    <>
      <section className="card">
        <div className="eyebrow">
          {t("OWNER / COMPANY OVERVIEW", "المالك / نظرة الشركة")}
        </div>
        <h2>
          {t("The whole picture. Room to act.", "الصورة كاملة. والقرار أوضح.")}
        </h2>
        <p className="muted">
          {t(
            "Live operational counts across active stores. Commercial figures below use the selected period.",
            "أرقام تشغيلية حية للفروع الفعالة. الأرقام التجارية أدناه للفترة المحددة.",
          )}
        </p>
        <div className="owner-metrics">
          {stats.map(([label, value, help]) => (
            <div className="owner-metric" key={label}>
              <small>{label}</small>
              <strong>{value.toLocaleString(ar ? "ar-PS" : "en-GB")}</strong>
              <small>{help}</small>
            </div>
          ))}
        </div>
        <div className="owner-split">
          <div>
            <h3>
              {t("Orders by current status", "الطلبات حسب الحالة الحالية")}
            </h3>
            <Table headers={[t("Status", "الحالة"), t("Orders", "الطلبات")]}>
              {[
                ...Object.entries(statusNames),
                ["Mixed", ["Mixed statuses", "حالات متعددة"]] as [
                  string,
                  [string, string],
                ],
              ].map(([s, n]) => (
                <tr key={s}>
                  <td>{t(...n)}</td>
                  <td>{summaries.filter((r) => r.status === s).length}</td>
                </tr>
              ))}
            </Table>
          </div>
          <div className="note warning">
            <h3>{t("Needs a closer look", "يحتاج متابعة")}</h3>
            <p>
              <strong>{uniqueOrderCount(delayed)}</strong>{" "}
              {t("delayed orders", "طلبات متأخرة")}
            </p>
            <p>
              {t(
                "Confirmed for ≥2h or Preparing for ≥3h. Review in Orders & Reservations.",
                "مؤكد منذ ساعتين أو قيد التجهيز منذ ٣ ساعات. راجع الطلبات والحجوزات.",
              )}
            </p>
            {delayed.map((r) => (
              <p key={r.id}>
                <bdi>{r.id}</bdi> · {t(...statusNames[r.status])}
              </p>
            ))}
            <p>
              {t(
                "Physical corrections and affected reservations are managed in Inventory.",
                "تُدار التصحيحات الفعلية والحجوزات المتأثرة في المخزون.",
              )}
            </p>
          </div>
        </div>
      </section>
      <section className="card" style={{ marginTop: 20 }}>
        <div className="row between">
          <h2>{t("Commercial snapshot", "لمحة تجارية")}</h2>
          <span className="chip yellow">
            {t("DATABASE RECORDS · historical values estimated", "سجلات قاعدة البيانات · القيم التاريخية تقديرية")}
          </span>
        </div>
        <div className="reservation-filters">
          <Field
            label={t("From", "من")}
            type="date"
            value={from}
            onChange={setFrom}
          />
          <Field
            label={t("Through", "حتى")}
            type="date"
            value={to}
            onChange={setTo}
          />
        </div>
        <p>
          {t(
            "New sales use saved order prices. Imported sales use current catalog prices because the seed has no historical price snapshots; imported values are estimates, not audited revenue.",
            "المبيعات الجديدة تستخدم أسعار الطلب المحفوظة. السجل المستورد يُحسب بأسعار الكتالوج الحالية لغياب الأسعار التاريخية؛ قيمه تقديرية وليست إيراداً مدققاً.",
          )}
        </p>
        <div className="owner-metrics">
          <div className="owner-metric">
            <small>{t("Revenue · ILS (includes estimates)", "الإيراد · شيكل (يتضمن تقديرات)")}</small>
            <strong>
              {sales.reduce((n, r) => n + r.total, 0).toLocaleString()}
            </strong>
          </div>
          <div className="owner-metric">
            <small>{t("Completed orders", "طلبات مكتملة")}</small>
            <strong>
              {
                companySummaries.filter(
                  (g) =>
                    g.status === "Sent" &&
                    (() => {
                      const completed = Math.max(
                        ...state.records
                          .filter((r) => orderKey(r) === g.id)
                          .map((r) => r.changed),
                      );
                      return (
                        completed >= new Date(from).getTime() &&
                        completed < new Date(to).getTime() + 86400000
                      );
                    })(),
                ).length
              }
            </strong>
          </div>
          <div className="owner-metric">
            <small>
              {t("Orders with cancelled lines", "طلبات بأسطر ملغاة")}
            </small>
            <strong>
              {uniqueOrderCount(period.filter((r) => r.status === "Cancelled"))}
            </strong>
          </div>
          <div className="owner-metric">
            <small>
              {t("Orders with expired holds", "طلبات بحجوزات منتهية")}
            </small>
            <strong>
              {uniqueOrderCount(period.filter((r) => r.status === "Expired"))}
            </strong>
          </div>
        </div>
        <StoreSalesChart data={salesByStore} t={t} ar={ar} />
        <p className="note">
          {t(
            "Commercial totals include historical sales from inactive branches. Revenue is additive across branches; shared orders are counted once company-wide, so branch order counts are not additive.",
            "الإجماليات التجارية تشمل المبيعات التاريخية للفروع غير الفعالة. يُجمع الإيراد عبر الفروع؛ تُحسب الطلبات المشتركة مرة واحدة للشركة، لذلك أعداد الطلبات بالفروع ليست قابلة للجمع.",
          )}
        </p>
        <div className="owner-split">
          <div>
            <h3>{t("Sales by store", "المبيعات حسب الفرع")}</h3>
            <Table
              headers={[
                t("Store", "الفرع"),
                t("Orders with sent lines", "طلبات بأسطر مرسلة"),
                t("ILS", "شيكل"),
              ]}
            >
              {d.stores.map((s) => (
                <tr key={s.id}>
                  <td>{s.name[ar ? 1 : 0]}</td>
                  <td>
                    {uniqueOrderCount(
                      sales.filter((r) => r.draft.store === s.id),
                    )}
                  </td>
                  <td>
                    {sales
                      .filter((r) => r.draft.store === s.id)
                      .reduce((n, r) => n + r.total, 0)
                      .toLocaleString()}
                  </td>
                </tr>
              ))}
            </Table>
          </div>
          <div>
            <h3>
              {t(
                "Orders with sent lines by employee",
                "الطلبات بأسطر مرسلة حسب الموظف · تجريبي",
              )}
            </h3>
            <Table
              headers={[
                t("Employee", "الموظف"),
                t("Orders", "الطلبات"),
                t("ILS", "شيكل"),
              ]}
            >
              {[...new Set(sales.map((r) => r.actorId))].map((id) => (
                <tr key={id}>
                  <td>{memberName(state.members, id, ar)}</td>
                  <td>
                    {uniqueOrderCount(sales.filter((r) => r.actorId === id))}
                  </td>
                  <td>
                    {sales
                      .filter((r) => r.actorId === id)
                      .reduce((n, r) => n + r.total, 0)
                      .toLocaleString()}
                  </td>
                </tr>
              ))}
            </Table>
            {!sales.length && <Empty t={t} />}
          </div>
        </div>
        <h3>{t("Daily sales", "المبيعات اليومية")}</h3>
        <Table
          headers={[
            t("Sent date", "تاريخ الإرسال"),
            t("Orders", "الطلبات"),
            t("ILS", "شيكل"),
          ]}
        >
          {[...new Set(sales.map((r) => day(r.changed)))].sort().map((date) => (
            <tr key={date}>
              <td>{date}</td>
              <td>
                {uniqueOrderCount(sales.filter((r) => day(r.changed) === date))}
              </td>
              <td>
                {sales
                  .filter((r) => day(r.changed) === date)
                  .reduce((n, r) => n + r.total, 0)}
              </td>
            </tr>
          ))}
        </Table>
        {new Set(sales.map((r) => day(r.changed))).size < 2 && (
          <p className="note">
            {t(
              "Trend comparison unavailable: fewer than two days have completed sales in this period.",
              "مقارنة الاتجاه غير متاحة: التجربة تتضمن أقل من يومين بمبيعات مكتملة في هذه الفترة.",
            )}
          </p>
        )}
      </section>
    </>
  );
}

import type { ReactNode } from "react";
import type { Reservation } from "./data";
import type { OrderGroup } from "./allocations";
import { aggregateStatus, orderKey } from "./branches";
import { useCatalog } from "./CatalogContext";
import { statusNames } from "./Team";
import { dateText, type T } from "./ui";
import { OrderGroups } from "./OrderGroups";
export function approvalMissing(
  record: Reservation,
  groups: OrderGroup[] = [],
) {
  if (!record.groupId) return false;
  const group = groups.find((g) => g.id === record.groupId);
  return (
    !group ||
    (!group.agreement &&
      group.requested.some(
        (r) =>
          (group.approved.find((a) => a.product === r.product)?.requested ??
            0) < r.requested,
      ))
  );
}
type Props = {
  showCustomer?: boolean;
  records: Reservation[];
  t: T;
  ar: boolean;
  controls: (id: string) => ReactNode;
  onSelect: (id: string) => void;
};
export function OrderCards({ records, t, ar, controls, onSelect, showCustomer=true }: Props) {
  const { stores } = useCatalog();
  return (
    <div className="order-card-list">
      {[...new Set(records.map(orderKey))].reverse().map((id) => {
        const lines = records.filter((r) => orderKey(r) === id),
          first = lines[0],
          status = aggregateStatus(lines);
        return (
          <article className="order-parent-card" key={id}>
            <div className="order-card-heading">
              <bdi>{id}</bdi>
              <span className={`status-badge status-${status}`}>
                {status === "Mixed"
                  ? t("Mixed statuses", "حالات متعددة")
                  : t(...statusNames[status])}
              </span>
            </div>
            {showCustomer&&<h3>{first.draft.name || t("Customer not recorded", "اسم الزبون غير مسجل")}</h3>}
            {first.historical && <small>{t("Imported history · read-only · monetary values estimated", "سجل مستورد · للقراءة فقط · قيم مالية تقديرية")}</small>}
            <div className="order-card-meta">
              <span>
                {t("Created", "أُنشئ")}{" "}
                {dateText(Math.min(...lines.map((r) => r.created)), ar)}
              </span>
              <span>
                {new Set(lines.map((r) => r.draft.product)).size}{" "}
                {t("products", "أصناف")}
              </span>
              <span>
                {[...new Set(lines.map((r) => r.draft.store))]
                  .map((store) => stores[store][ar ? 1 : 0])
                  .join(" · ")}
              </span>
            </div>
            <div className="row">
              <button
                onClick={() => {
                  onSelect(first.id);
                  requestAnimationFrame(() =>
                    document
                      .getElementById("order-detail-heading")
                      ?.scrollIntoView({ block: "start", behavior: "smooth" }),
                  );
                }}
              >
                {t("View details", "عرض التفاصيل")}
              </button>
              {controls(id)}
            </div>
          </article>
        );
      })}
    </div>
  );
}
export function OrderDetailSections({
  records,
  t,
  ar,
  controls,
  onSelect,
  groups,
  scope,
  selected,
  showCustomer=true,
}: Props & { groups?: OrderGroup[]; scope?: number; selected: string }) {
  const { products, stores } = useCatalog(),
    first = records[0];
  if (!first) return null;
  const status = aggregateStatus(records),
    ids = [...new Set(records.map((r) => r.draft.product))];
  return (
    <div className="order-details-layout">
      <div className="row between" id="order-detail-heading">
        <h2>
          {t("Order details", "تفاصيل الطلب")} · <bdi>{orderKey(first)}</bdi>
        </h2>
        {controls(orderKey(first))}
      </div>
      {showCustomer&&<section className="order-detail-section">
        <h3>{t("Customer", "الزبون")}</h3>
        <strong>{first.draft.name}</strong>
        <p>
          {first.draft.contact} ·{" "}
          {first.draft.city || t("City not recorded", "المدينة غير مسجلة")}
        </p>
        {first.draft.conversation && <p>{first.draft.conversation}</p>}
      </section>}
      <section className="order-detail-section">
        <h3>{t("Products", "الأصناف")}</h3>
        {ids.map((product) => (
          <div className="order-product-line" key={product}>
            <div>
              <strong>{products[product].name[ar ? 1 : 0]}</strong>
              <small>{products[product].sku}</small>
            </div>
            <span>
              {records
                .filter((r) => r.draft.product === product)
                .reduce((n, r) => n + Number(r.draft.qty), 0)}{" "}
              {t("units", "قطعة")}
            </span>
            <strong>
              {records
                .filter((r) => r.draft.product === product)
                .reduce((n, r) => n + r.total, 0)
                .toLocaleString()}{" "}
              ILS
            </strong>
          </div>
        ))}
      </section>
      <section className="order-detail-section">
        <h3>{t("Branch allocations", "توزيع الفروع")}</h3>
        <p className="muted">
          {t(
            "Choose a line to view its workflow actions and history below.",
            "اختر سطراً لعرض إجراءاته وسجله أدناه.",
          )}
        </p>
        {records.map((r) => (
          <button
            className={`allocation-select ${selected === r.id ? "selected" : ""}`}
            key={r.id}
            onClick={() => onSelect(r.id)}
          >
            <span>
              <strong>{stores[r.draft.store][ar ? 1 : 0]}</strong>
              <small>
                {products[r.draft.product].name[ar ? 1 : 0]} × {r.draft.qty}
              </small>
            </span>
            <span className={`status-badge status-${r.status}`}>
              {t(...statusNames[r.status])}
            </span>
          </button>
        ))}
      </section>
      <section className="order-detail-section">
        <h3>{t("Order status", "حالة الطلب")}</h3>
        <span className={`status-badge status-${status}`}>
          {status === "Mixed"
            ? t("Mixed statuses", "حالات متعددة")
            : t(...statusNames[status])}
        </span>
        <p>
          {t(
            "Only Reserved expires automatically. Actions below apply to the selected allocation.",
            "المحجوز فقط ينتهي تلقائياً. الإجراءات أدناه تخص سطر التوزيع المحدد.",
          )}
        </p>
        {first.groupId && (
          <details>
            <summary>
              {t(
                "Requested quantities, approvals & edit history",
                "الكميات المطلوبة والموافقات وسجل التعديلات",
              )}
            </summary>
            <OrderGroups
              records={records}
              groups={groups}
              scope={scope}
              t={t}
              ar={ar}
            />
          </details>
        )}
      </section>
    </div>
  );
}

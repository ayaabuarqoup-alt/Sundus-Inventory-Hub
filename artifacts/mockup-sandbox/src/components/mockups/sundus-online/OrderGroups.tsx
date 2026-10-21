import type { Reservation } from "./data";
import type { ReactNode } from "react";
import type { OrderGroup } from "./allocations";
import { aggregateStatus, orderKey } from "./branches";
import { useCatalog } from "./CatalogContext";
import { statusNames } from "./Team";
import { Table } from "./OwnerUI";
import type { T } from "./ui";
export function OrderGroups({
  records,
  groups = [],
  scope,
  t,
  ar,
  controls,
}: {
  records: Reservation[];
  groups?: OrderGroup[];
  scope?: number;
  t: T;
  ar: boolean;
  controls?: (id: string) => ReactNode;
}) {
  const catalog = useCatalog(),
    keys = [...new Set(records.filter((r) => r.groupId).map(orderKey))];
  return (
    <>
      {keys.map((id) => {
        const lines = records.filter((r) => orderKey(r) === id),
          group = groups.find((g) => g.id === id),
          status = aggregateStatus(lines);
        return (
          <section className="note" key={id} style={{ marginBlock: 16 }}>
            <div className="row between">
              <h3>
                <bdi>{id}</bdi>
              </h3>
              <span className="chip">
                {scope === undefined
                  ? t("Overall order", "الطلب الإجمالي")
                  : t("Branch portion", "جزء الفرع")}
                :{" "}
                {status === "Mixed"
                  ? t("Mixed statuses", "حالات متعددة")
                  : t(...statusNames[status])}
              </span>
            </div>
            <p>
              {t("Customer city / area", "مدينة / منطقة الزبون")}:{" "}
              {group?.city ?? "—"} ·{" "}
              {t(
                "Line actions are available in reservation details below.",
                "إجراءات الأسطر متاحة في تفاصيل الحجوزات أدناه.",
              )}
            </p>
            {controls?.(id)}
            {scope === undefined && group?.originalApproval && (
              <p>
                {t("Original approval snapshot", "الموافقة الأصلية المحفوظة")}:{" "}
                {group.originalApproval.approved
                  .map(
                    (r) =>
                      `${catalog.products[r.product]?.name[ar ? 1 : 0]} × ${r.requested}`,
                  )
                  .join(" · ")}{" "}
                ·{" "}
                {group.originalApproval.agreement
                  ? t("Explicit partial approval", "موافقة صريحة على طلب جزئي")
                  : t("Original full order", "الطلب الأصلي الكامل")}
              </p>
            )}
            {scope === undefined && group?.currentRequested && (
              <p>
                {t("Latest requested quantities", "آخر كميات مطلوبة")}:{" "}
                {group.currentRequested
                  .map(
                    (r) =>
                      `${catalog.products[r.product]?.name[ar ? 1 : 0]} × ${r.requested}`,
                  )
                  .join(" · ")}
              </p>
            )}
            {!!group?.revision && (
              <p className="note">
                {t("Edited order · revision", "طلب معدّل · مراجعة")}{" "}
                {group.revision}.{" "}
                {t(
                  "Review updated quantities and branch preparation details below.",
                  "راجع الكميات المعدلة وتفاصيل تجهيز الفروع أدناه.",
                )}
              </p>
            )}
            {scope === undefined && !!group?.edits?.length && (
              <details>
                <summary>
                  {t(
                    "Customer approval & edit history",
                    "سجل موافقات الزبون والتعديلات",
                  )}
                </summary>
                {group.edits.map((e) => (
                  <div className="note" key={e.token}>
                    <strong>
                      {new Date(e.time).toLocaleString(ar ? "ar" : "en")} ·{" "}
                      {e.agreement
                        ? t(
                            "Explicit customer approval recorded",
                            "سُجلت موافقة الزبون الصريحة",
                          )
                        : t(
                            "No new customer approval recorded",
                            "لم تُسجل موافقة جديدة",
                          )}
                    </strong>
                    <p>
                      {t("Before", "قبل")}:{" "}
                      {e.before
                        .map(
                          (r) =>
                            `${catalog.products[r.draft.product]?.name[ar ? 1 : 0]} / ${catalog.stores[r.draft.store][ar ? 1 : 0]} × ${r.draft.qty}`,
                        )
                        .join(" · ")}
                    </p>
                    <p>
                      {t("After", "بعد")}:{" "}
                      {e.after
                        .map(
                          (r) =>
                            `${catalog.products[r.draft.product]?.name[ar ? 1 : 0]} / ${catalog.stores[r.draft.store][ar ? 1 : 0]} × ${r.draft.qty}`,
                        )
                        .join(" · ")}
                    </p>
                  </div>
                ))}
              </details>
            )}
            {scope === undefined && group && (
              <>
                <p>
                  {group.requested.some(
                    (r) =>
                      (group.approved.find((a) => a.product === r.product)
                        ?.requested ?? 0) < r.requested,
                  )
                    ? group.agreement
                      ? t(
                          "Customer explicitly agreed to the partial quantities.",
                          "وافق الزبون صراحةً على الكميات الجزئية.",
                        )
                      : t(
                          "Customer agreement missing — confirmation blocked.",
                          "موافقة الزبون مفقودة — التأكيد محظور.",
                        )
                    : t(
                        "Full requested quantities allocated.",
                        "تم توزيع كامل الكميات المطلوبة.",
                      )}
                </p>
                <Table
                  headers={[
                    t("Product", "الصنف"),
                    t("Original request", "الطلب الأصلي"),
                    t("Customer-approved", "موافقة الزبون"),
                  ]}
                >
                  {group.requested.map((r) => (
                    <tr key={r.product}>
                      <td>{catalog.products[r.product].name[ar ? 1 : 0]}</td>
                      <td>{r.requested}</td>
                      <td>
                        {group.approved.find((a) => a.product === r.product)
                          ?.requested ?? 0}
                      </td>
                    </tr>
                  ))}
                </Table>
              </>
            )}
            <Table
              headers={[
                t("Branch / portion", "الفرع / الجزء"),
                t("Product / reference", "الصنف / المرجع"),
                t("Allocated quantity", "الكمية الموزعة"),
                t("Preparation / line status", "التجهيز / حالة السطر"),
              ]}
            >
              {lines.map((r) => (
                <tr key={r.id}>
                  <td>
                    {catalog.stores[r.draft.store][ar ? 1 : 0]}
                    <small>{r.portionId}</small>
                  </td>
                  <td>
                    {catalog.products[r.draft.product].name[ar ? 1 : 0]}
                    <small>{r.id}</small>
                  </td>
                  <td>{r.draft.qty}</td>
                  <td>{t(...statusNames[r.status])}</td>
                </tr>
              ))}
            </Table>
            <div className="row">
              {[...new Set(lines.map((r) => r.draft.store))].map((store) => {
                const portion = aggregateStatus(
                  lines.filter((r) => r.draft.store === store),
                );
                return (
                  <span className="chip" key={store}>
                    {catalog.stores[store][ar ? 1 : 0]} ·{" "}
                    {portion === "Mixed"
                      ? t("Mixed statuses", "حالات متعددة")
                      : t(...statusNames[portion])}
                  </span>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

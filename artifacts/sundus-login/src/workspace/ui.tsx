import { fresh, type Draft } from "./data";
import { useCatalog } from "./CatalogContext";
export type T = (en: string, ar: string) => string;
export const dateText = (ms: number, ar: boolean) =>
  new Intl.DateTimeFormat(ar ? "ar-PS" : "en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(ms);
export function Fresh({
  updated,
  ar,
  t,
}: {
  updated: number;
  ar: boolean;
  t: T;
}) {
  const state = fresh(updated);
  return (
    <div className="fresh-time">
      <span className={`chip ${state === "green" ? "" : state}`}>
        <i className="dot" />
        {state === "green"
          ? t("Fresh", "محدّث")
          : state === "yellow"
            ? t("Check first", "تحقّق أولاً")
            : t("Needs a count", "يحتاج جرداً")}
      </span>
      <small>
        {t("Updated ", "آخر تحديث ")}
        {dateText(updated, ar)}
      </small>
    </div>
  );
}
export function Summary({
  draft,
  ar,
  t,
  total,
}: {
  draft: Draft;
  ar: boolean;
  t: T;
  total?: number;
}) {
  const { products, stores } = useCatalog();
  const p = products[draft.product];
  const fields = [
    [t("Product", "الصنف"), `${p.name[ar ? 1 : 0]} · ${p.sku}`],
    [t("Store", "الفرع"), stores[draft.store][ar ? 1 : 0]],
    [t("Quantity", "الكمية"), draft.qty],
    [t("Customer", "الزبون"), draft.name],
    [
      t("City / area", "المدينة / المنطقة"),
      draft.city ||
        t(
          "Not recorded in this historical demo record",
          "غير مسجلة في هذا السجل التجريبي التاريخي",
        ),
    ],
    [t("Contact · demo", "التواصل · تجريبي"), draft.contact],
    [
      t("Conversation / channel", "المحادثة / القناة"),
      draft.conversation || t("Not linked · manual", "غير مرتبطة · يدوي"),
    ],
    [
      t("Total", "المجموع"),
      `${new Intl.NumberFormat(ar ? "ar-PS" : "en-GB").format(total ?? p.price * Number(draft.qty))} ILS`,
    ],
  ];
  return (
    <dl className="summary">
      {fields.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

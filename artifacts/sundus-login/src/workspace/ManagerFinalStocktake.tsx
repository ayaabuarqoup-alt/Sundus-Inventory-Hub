import { ManagerFinancialStocktake } from "./ManagerFinancialStocktake";
import { ManagerInventoryInsights } from "./ManagerInventoryInsights";
import type { OwnerProps } from "./OwnerUI";

export function ManagerFinalStocktake(p:OwnerProps & {from:string;to:string}) {
  return <section className="mt-6 min-w-0 space-y-5" aria-label={p.t("Step 3 · Final stocktake panels","الخطوة ٣ · لوحات الجرد النهائية")}>
    <div><div className="eyebrow">{p.t("STEP 3 · BRANCH STOCKTAKE","الخطوة ٣ · جرد الفرع")}</div>
      <h2>{p.t("The final picture.","الصورة النهائية.")}</h2>
      <p className="muted text-sm">{p.t("Current branch data only. Missing cost, damage and return records remain explicitly unavailable.","بيانات الفرع الحالي فقط. تبقى بيانات التكلفة والتلف والمرتجعات المفقودة غير متوفرة بوضوح.")}</p></div>
    <section aria-label={p.t("Financial Stocktake","الجرد المالي")} className="min-w-0 rounded-3xl border border-[#dce1d0] bg-[#f5f5ed] p-3 sm:p-5">
      <h3 className="mb-4">{p.t("Financial Stocktake","الجرد المالي")}</h3>
      <ManagerFinancialStocktake {...p}/>
    </section>
    <section aria-label={p.t("Inventory Stocktake","جرد المخزون")} className="min-w-0 rounded-3xl border border-[#dce1d0] bg-[#f5f5ed] p-3 sm:p-5">
      <h3>{p.t("Inventory Stocktake","جرد المخزون")}</h3>
      <ManagerInventoryInsights {...p}/>
    </section>
  </section>;
}

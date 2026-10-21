import { useState } from "react";
import { inventoryFor } from "./workflow";
import { ownerData } from "./ownerLogic";
import { OwnerInventory } from "./OwnerInventory";
import { Table, type OwnerProps } from "./OwnerUI";
import { salesSummary, validRange } from "./managerInventoryTools";
import { ManagerTabs, ManagerPanel } from "./ManagerTabs";

export function ManagerInventoryInsights(p:OwnerProps & {from:string;to:string}) {
  const [tab,setTab]=useState("stock");
  const {t,ar,state,scope}=p, data=ownerData(state);
  const rows=inventoryFor(state).filter(i=>i.store===scope);
  const best=salesSummary(state,scope,p.from,p.to).ranking;
  return <>
    <ManagerTabs value={tab} change={setTab} label={t("Inventory views","عروض المخزون")} items={[["stock",t("Stock & movements","المخزون والحركات")],["best",t("Bestsellers","الأكثر مبيعاً")],["exceptions",t("Damaged & returned","التالف والمرتجع")],["low",t("Low stock & shortages","المخزون المنخفض والعجز")]]}/>
    <ManagerPanel label={t("Stock & movements","المخزون والحركات")} hidden={tab!=="stock"}><OwnerInventory {...p}/></ManagerPanel>
    {tab==="best" && <section className="card"><h3>{t("Bestsellers","الأكثر مبيعاً")}</h3><p className="muted">{t("Ranked by operational Sent units in the selected dates, not revenue. Imported history excluded. Stock is the current snapshot.","حسب الوحدات التشغيلية المرسلة للفترة المحددة وليس الإيراد. التاريخ المستورد مستثنى. المخزون بيانات حالية.")}</p><Table headers={[t("Product","الصنف"),t("Sent units","وحدات مرسلة"),t("Physical / Held / Available","الفعلي / المحجوز / المتاح")]}>{best.map(([id,qty])=>{const stock=rows.find(i=>i.product===id);return <tr key={id}><td>{data.products[id]?.name[ar?1:0]}</td><td>{qty}</td><td>{stock?`${stock.available+stock.reserved} / ${stock.reserved} / ${stock.available}`:t("Not stocked","غير مخزن")}</td></tr>;})}</Table>{!best.length && <p className="note">{validRange(p.from,p.to)?t("No recorded operational Sent units in this period.","لا توجد وحدات إرسال تشغيلية لهذه الفترة."):t("Correct the date range to view bestsellers.","صحح نطاق التاريخ لعرض الأكثر مبيعاً.")}</p>}</section>}
    {tab==="exceptions" && <section className="card"><h3>{t("Damaged & returned inventory","المخزون التالف والمرتجع")}</h3><p className="my-4 text-xl font-semibold">{t("Not recorded","غير مسجل")}</p><p className="muted">{t("There is no damage or returns dataset in the current system. No quantities or loss amounts are inferred from stock corrections, cancellations or shortages.","لا توجد مجموعة بيانات للتلف أو المرتجعات في النظام الحالي. لا تُستنتج كميات أو خسائر من تصحيحات المخزون أو الإلغاءات أو العجز.")}</p></section>}
    {tab==="low" && <section className="card"><h3>{t("Low Stock Alerts","تنبيهات انخفاض المخزون")}</h3><p className="muted">{t("Current branch snapshot · Available ≤2. Negative values show shortages. These figures are not filtered by sales dates.","بيانات الفرع الحالية · المتاح ≤٢. القيم السالبة توضح العجز. لا تُرشح هذه الأرقام حسب تواريخ المبيعات.")}</p><Table headers={[t("Product","الصنف"),t("Physical","الفعلي"),t("Reserved","المحجوز"),t("Available","المتاح")]}>{rows.filter(i=>i.available<=2).map(i=><tr key={i.product}><td>{data.products[i.product]?.name[ar?1:0]}</td><td>{i.available+i.reserved}</td><td>{i.reserved}</td><td><strong>{i.available}</strong>{i.available<0?` · ${t("Shortage","عجز")}`:""}</td></tr>)}</Table>{!rows.some(i=>i.available<=2)&&<p className="note">{t("No branch lines at or below two available units.","لا توجد أسطر بالفرع بوحدتين متاحتين أو أقل.")}</p>}</section>}
  </>;
}

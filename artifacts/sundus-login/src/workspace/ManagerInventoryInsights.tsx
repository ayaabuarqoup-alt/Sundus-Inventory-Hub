import { useState } from "react";
import { inventoryFor } from "./workflow";
import { ownerData } from "./ownerLogic";
import { OwnerInventory } from "./OwnerInventory";
import { Table, type OwnerProps } from "./OwnerUI";
import { salesSummary, validRange } from "./managerInventoryTools";
import { ManagerTabs, ManagerPanel } from "./ManagerTabs";

export function ManagerInventoryInsights(p:OwnerProps & {from:string;to:string}) {
  const [tab,setTab]=useState("stock");
  const [threshold,setThreshold]=useState("2");
  const {t,ar,state,scope}=p, data=ownerData(state);
  const rows=inventoryFor(state).filter(i=>i.store===scope);
  const best=salesSummary(state,scope,p.from,p.to).ranking;
  const validThreshold=/^\d{1,3}$/.test(threshold),limit=Number(threshold);
  const low=validThreshold?rows.filter(i=>i.available<=limit).sort((a,b)=>a.available-b.available):[];
  return <>
    <div className="mt-3 flex flex-wrap gap-2 text-sm" aria-live="polite"><span className="chip">{rows.length} {t("stocked products","أصناف مخزّنة")}</span><span className={`rounded-full px-3 py-1 ${rows.some(i=>i.available<0)?"bg-red-50 text-red-800":"bg-emerald-50 text-emerald-800"}`}>{rows.filter(i=>i.available<0).length} {t("shortages","حالات عجز")}</span></div>
    <ManagerTabs value={tab} change={setTab} label={t("Inventory views","عروض المخزون")} items={[["stock",t("Stock & movements","المخزون والحركات")],["best",`${t("Bestsellers","الأكثر مبيعاً")} · ${best.length}`],["exceptions",t("Damaged & returned · Not recorded","التالف والمرتجع · غير مسجل")],["low",`${t("Low stock & shortages","المخزون المنخفض والعجز")} · ${validThreshold?low.length:"—"}`]]}/>
    <ManagerPanel label={t("Stock & movements","المخزون والحركات")} hidden={tab!=="stock"}><OwnerInventory {...p}/></ManagerPanel>
    {tab==="best" && <section className="card"><h3>{t("Bestsellers","الأكثر مبيعاً")}</h3><p className="muted">{t("Ranked by operational Sent units in the selected dates, not revenue. Imported history excluded. Stock is the current snapshot.","حسب الوحدات التشغيلية المرسلة للفترة المحددة وليس الإيراد. التاريخ المستورد مستثنى. المخزون بيانات حالية.")}</p><Table headers={[t("Product","الصنف"),t("Sent units","وحدات مرسلة"),t("Physical / Held / Available","الفعلي / المحجوز / المتاح")]}>{best.map(([id,qty])=>{const stock=rows.find(i=>i.product===id);return <tr key={id}><td>{data.products[id]?.name[ar?1:0]}</td><td>{qty}</td><td>{stock?`${stock.available+stock.reserved} / ${stock.reserved} / ${stock.available}`:t("Not stocked","غير مخزن")}</td></tr>;})}</Table>{!best.length && <p className="note">{validRange(p.from,p.to)?t("No recorded operational Sent units in this period.","لا توجد وحدات إرسال تشغيلية لهذه الفترة."):t("Correct the date range to view bestsellers.","صحح نطاق التاريخ لعرض الأكثر مبيعاً.")}</p>}</section>}
    {tab==="exceptions" && <section className="card"><h3>{t("Damaged & returned inventory","المخزون التالف والمرتجع")}</h3><p className="my-4 text-xl font-semibold">{t("Not recorded","غير مسجل")}</p><p className="muted">{t("There is no damage or returns dataset in the current system. No quantities or loss amounts are inferred from stock corrections, cancellations or shortages.","لا توجد مجموعة بيانات للتلف أو المرتجعات في النظام الحالي. لا تُستنتج كميات أو خسائر من تصحيحات المخزون أو الإلغاءات أو العجز.")}</p></section>}
    {tab==="low" && <section className="card"><h3>{t("Low Stock Alerts","تنبيهات انخفاض المخزون")}</h3>
      <label className="my-3 block max-w-xs">{t("Local alert threshold · Available units","حد التنبيه المحلي · الوحدات المتاحة")}<input type="number" min="0" max="999" step="1" value={threshold} aria-invalid={!validThreshold} onChange={e=>setThreshold(e.target.value)}/></label>
      <p className="muted">{t("Current branch availability, after active reservations. This local threshold changes alerts only, not stock. These figures are not filtered by sales dates.","المتاح الحالي في الفرع بعد الحجوزات الفعالة. يغيّر هذا الحد المحلي التنبيهات فقط دون المخزون. لا تُرشح الأرقام حسب تواريخ المبيعات.")}</p>
      {!validThreshold?<p role="alert" className="note warning">{t("Enter a whole number from 0 to 999.","أدخل عدداً صحيحاً من ٠ إلى ٩٩٩.")}</p>:<>
        <Table headers={[t("Product","الصنف"),t("Physical","الفعلي"),t("Reserved","المحجوز"),t("Available","المتاح")]}>{low.map(i=><tr key={i.product}><td>{data.products[i.product]?.name[ar?1:0]}</td><td>{i.available+i.reserved}</td><td>{i.reserved}</td><td><strong>{i.available}</strong><span className={`ms-2 inline-block rounded-full px-2 py-1 text-xs font-semibold motion-safe:transition-colors ${i.available<=0?"bg-red-50 text-red-800":"bg-orange-50 text-orange-900"}`}>{i.available<0?t("Shortage","عجز"):i.available===0?t("No free stock","لا مخزون حر"):i.available===1?t("Last piece","آخر قطعة"):t("Running low","مخزون منخفض")}</span></td></tr>)}</Table>
        {!low.length&&<p className="note">{t("No branch products at or below the selected threshold.","لا أصناف بالفرع عند حد التنبيه المحدد أو دونه.")}</p>}
      </>}</section>}
  </>;
}

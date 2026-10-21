import { useState } from "react";
import { ManagerTabs, ManagerPanel } from "./ManagerTabs";
import { ManagerFinancialStocktake } from "./ManagerFinancialStocktake";
import { ManagerDailyDrafts } from "./ManagerDailyDrafts";
import { ManagerInventoryInsights } from "./ManagerInventoryInsights";
import { calendarDay, validRange } from "./managerInventoryTools";
import type { OwnerProps } from "./OwnerUI";

export function ManagerInventoryOverview(p:OwnerProps) {
  const {t,now}=p;
  const [tab,setTab]=useState("financial");
  const [from,setFrom]=useState(calendarDay(now-6*86400000)),[to,setTo]=useState(calendarDay(now));
  const rangeValid=validRange(from,to);
  return <div className="min-w-0">
    <section className="card">
      <div className="eyebrow">{t("MANAGER / BRANCH INVENTORY","المدير / مخزون الفرع")}</div>
      <h2>{t("Count, understand, plan.","اجرد، افهم، وخطّط.")}</h2>
      <p className="muted">{t("Shared stock and recorded fulfillment, with separate local daily drafts.","المخزون المشترك والتنفيذ المسجل، مع مسودات يومية محلية مستقلة.")}</p>
      <ManagerTabs value={tab} change={setTab} label={t("Manager inventory sections","أقسام مخزون المدير")} items={[["financial",t("Financial stocktake","الجرد المالي")],["inventory",t("Inventory & movements","المخزون والحركات")],["daily",t("Daily workflow","العمل اليومي")]]}/>
      {tab!=="daily" && <div className="grid gap-3 sm:grid-cols-2"><label>{t("From · branch browser date","من · تاريخ المتصفح المحلي")}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t("Through · inclusive","حتى · شامل")}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>}
      {tab!=="daily" && !rangeValid && <p role="alert" className="note warning">{t("Choose valid dates in order, no more than 366 days apart.","اختر تاريخين صالحين بالترتيب، بفارق لا يزيد عن ٣٦٦ يوماً.")}</p>}
    </section>
    <div className="mt-4 min-w-0">
      <ManagerPanel label={t("Financial stocktake","الجرد المالي")} hidden={tab!=="financial"}><ManagerFinancialStocktake {...p} from={from} to={to}/></ManagerPanel>
      <ManagerPanel label={t("Inventory & movements","المخزون والحركات")} hidden={tab!=="inventory"}><ManagerInventoryInsights {...p} from={from} to={to}/></ManagerPanel>
      <ManagerPanel label={t("Daily workflow","العمل اليومي")} hidden={tab!=="daily"}><ManagerDailyDrafts {...p}/></ManagerPanel>
    </div>
  </div>;
}

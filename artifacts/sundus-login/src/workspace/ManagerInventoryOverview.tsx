import { useState } from "react";
import { ManagerFinalStocktake } from "./ManagerFinalStocktake";
import { ManagerDailyDrafts } from "./ManagerDailyDrafts";
import { calendarDay, validRange } from "./managerInventoryTools";
import type { OwnerProps } from "./OwnerUI";
import { ManagerResearch } from "./ManagerResearch";
import { ManagerSupervision } from "./ManagerSupervision";
import { ManagerCatalogDrafts } from "./ManagerCatalogDrafts";
import { ManagerExchangeDrafts } from "./ManagerExchangeDrafts";
import { ManagerIncomingOrders } from "./ManagerIncomingOrders";

export function ManagerInventoryOverview(p:OwnerProps) {
  const {t,now}=p;
  const [from,setFrom]=useState(calendarDay(now-6*86400000)),[to,setTo]=useState(calendarDay(now));
  const rangeValid=validRange(from,to);
  return <div className="min-w-0">
    <section className="card">
      <div className="eyebrow">{t("MANAGER / BRANCH INVENTORY","المدير / مخزون الفرع")}</div>
      <h2>{t("Count, understand, plan.","اجرد، افهم، وخطّط.")}</h2>
      <p className="muted">{t("Shared stock and recorded fulfillment, with separate local daily drafts.","المخزون المشترك والتنفيذ المسجل، مع مسودات يومية محلية مستقلة.")}</p>
      <div className="grid gap-3 sm:grid-cols-2"><label>{t("From · branch browser date","من · تاريخ المتصفح المحلي")}<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t("Through · inclusive","حتى · شامل")}<input type="date" value={to} onChange={e=>setTo(e.target.value)}/></label></div>
      {!rangeValid && <p role="alert" className="note warning">{t("Choose valid dates in order, no more than 366 days apart.","اختر تاريخين صالحين بالترتيب، بفارق لا يزيد عن ٣٦٦ يوماً.")}</p>}
    </section>
    <div className="mt-4 min-w-0">
      <section aria-label={t("Step 1 · Manager tools","الخطوة ١ · أدوات المدير")} className="space-y-4">
        <ManagerSupervision {...p}/>
        <ManagerResearch {...p} from={from} to={to} setRange={(start,end)=>{setFrom(start);setTo(end);}}/>
        <details className="card"><summary className="cursor-pointer font-semibold">{t("Catalog actions & inter-branch exchange · Local tools","أدوات الكتالوج والتبادل بين الفروع · محلية")}</summary><div className="mt-4 space-y-4"><ManagerCatalogDrafts {...p}/><ManagerExchangeDrafts {...p}/></div></details>
      </section>
      <ManagerIncomingOrders {...p}/>
      <details className="card mt-4"><summary className="cursor-pointer font-semibold">{t("Daily workflow · Morning, evening & restock drafts","العمل اليومي · مسودات الجرد الصباحي والمسائي والتزويد")}</summary><ManagerDailyDrafts {...p}/></details>
      <ManagerFinalStocktake {...p} from={from} to={to}/>
    </div>
  </div>;
}

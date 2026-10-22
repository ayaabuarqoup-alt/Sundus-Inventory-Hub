import { useEffect, useState } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import type { OwnerProps } from "./OwnerUI";
import { isOwner } from "./ownerLogic";
import { ManagerDataViews } from "./ManagerDataViews";
import { ManagerTransfers } from "./ManagerTransfers";
import { ManagerTrend } from "./ManagerTrend";
import { OwnerInventory } from "./OwnerInventory";
import { useManagerConsole } from "./useManagerConsole";
import { hebronDay, ils, periodStart, rangeValid } from "./managerConsoleTools";
import "./managerConsole.css";
import { ManagerLocale, useManagerText } from "./managerCopy";

type Section="Overview"|"Inventory"|"Sales"|"Product Performance"|"Branch Transfers"|"Financial Reports";
const sections:Section[]=["Overview","Inventory","Sales","Product Performance","Branch Transfers","Financial Reports"];
export function ManagerConsole(p:OwnerProps&{transfersOnly?:boolean;onOrders?:()=>void}){
  return <ManagerLocale.Provider value={p.ar}><ManagerConsoleContent key={p.actor} {...p}/></ManagerLocale.Provider>;
}
function ManagerConsoleContent(p:OwnerProps&{transfersOnly?:boolean;onOrders?:()=>void}){
  const tr=useManagerText();
  const owner=isOwner(p.state,p.actor),authorized=owner||p.state.members?.some(m=>m.id===p.actor&&m.role==="store_manager"&&m.status==="active"&&m.store!==undefined)===true;
  const [store,setStore]=useState<number|undefined>(),[section,setSection]=useState<Section>(p.transfersOnly?"Branch Transfers":"Overview"),[filter,setFilter]=useState("");
  const [directory,setDirectory]=useState<{id:number;name:string}[]>([]);
  const today=hebronDay(p.now);
  const [period,setPeriod]=useState("today"),[from,setFrom]=useState(today),[to,setTo]=useState(today);
  useEffect(()=>{if(period!=="custom"){setFrom(periodStart(today,period));setTo(today);}},[today,period]);
  const live=useManagerConsole(p.actor,owner,store,from,to,authorized);
  const data=live.data,valid=rangeValid(from,to),locked=live.busy||!!live.pending||!!live.storageError||p.offline||live.query.isError;
  useEffect(()=>{if(data?.stores)setDirectory(data.stores);},[data?.stores]);
  const navigate=(next:Section,value="")=>{setSection(next);setFilter(value);};
  if(!authorized)return null;
  const low=data?.products.filter(x=>x.active&&x.available<=2).length??0;
  const out=data?.products.filter(x=>x.active&&x.available<=0).length??0;
  const pending=data?.transfers.filter(t=>t.status==="PendingApproval").length??0;
  const transit=data?.transfers.filter(t=>t.lines.some(l=>l.dispatched>l.received||l.returnDispatched>l.returned)).length??0;
  const overdue=data?.transfers.filter(t=>t.overdue).length??0;
  const loans=data?.transfers.filter(t=>t.type==="loan"&&t.lines.some(l=>l.received>l.returned)).length??0;
  const best=data?.performance.filter(r=>r.units>0).slice().sort((a,b)=>b.units-a.units).slice(0,5)??[];
  const feedback=live.error?(p.ar?(live.error.includes("Confirmation unavailable")?tr("Server confirmation unavailable. Retry the exact saved request; do not create a new movement."):live.error.includes("The transfer changed")?tr("The transfer changed. Review the refreshed server state before submitting a new action."):p.t(live.error,"تعذّر حفظ الطلب. راجع الصلاحيات والمدخلات ثم حاول مجدداً.")):live.error):"";
  return <div className="manager-console" dir={p.ar?"rtl":"ltr"} lang={p.ar?"ar":"en"}>
    <header className="mc-header"><div><div className="eyebrow">{tr(owner?"OWNER / BRANCH COORDINATION":"YOUR BRANCH / LIVE OPERATIONS")}</div><h2>{data?.branch.name??tr(owner?"Branch transfers":"Branch operations")}</h2><p className="mc-subtitle">{owner?p.t("Select a branch to review its transfers. No all-branch report is loaded.","اختر فرعاً لمراجعة تحويلاته. لا تُحمّل تقارير لجميع الفروع."):p.t("Your assigned branch, one clear picture. Stock and sales come from saved branch records.","صورة واضحة لفرعك المعيّن. المخزون والمبيعات من سجلات الفرع المحفوظة.")}</p></div><span className="mc-pill">{tr(live.query.isFetching?"Refreshing…":data?"Live · refreshes every 5s":"Awaiting branch data")}</span></header>
    {owner&&<label>{tr("Authorized branch")}<select value={store??""} disabled={live.busy||!!live.pending} onChange={e=>setStore(e.target.value?Number(e.target.value):undefined)}><option value="">{tr("Select a branch")}</option>{directory.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
    {owner&&store===undefined&&live.query.isError&&<div className="mc-alert" role="alert"><p>{p.t("The authorized branch directory could not be loaded. No guessed branch IDs are used.","تعذّر تحميل قائمة الفروع المصرّح بها. لا تُستخدم معرّفات فروع تخمينية.")}</p><button onClick={()=>void live.query.refetch()}>{tr("Retry live data")}</button></div>}
    {!p.transfersOnly&&<nav className="mc-nav" aria-label={p.t("Manager console","لوحة المدير")}>{sections.map(s=><button key={s} aria-current={section===s?"page":undefined} onClick={()=>navigate(s)}>{tr(s)}</button>)}</nav>}
    {!p.transfersOnly&&<div className="mc-filters"><label>{tr("Business period")}<select value={period} onChange={e=>{const v=e.target.value;setPeriod(v);if(v!=="custom"){setFrom(periodStart(today,v));setTo(today);}}}><option value="today">{tr("Today")}</option><option value="week">{tr("This week · Monday onwards")}</option><option value="month">{tr("This month")}</option><option value="custom">{tr("Custom dates")}</option></select></label><label>{tr("From · Asia/Hebron")}<input type="date" value={from} onChange={e=>{setFrom(e.target.value);setPeriod("custom");}}/></label><label>{tr("Through · inclusive")}<input type="date" value={to} onChange={e=>{setTo(e.target.value);setPeriod("custom");}}/></label><button disabled={!live.enabled||live.query.isFetching} onClick={()=>void live.query.refetch()} aria-label={tr("Refresh branch data")}><RefreshCw size={15}/></button></div>}
    {!valid&&<p className="mc-alert" role="alert">{p.t("Choose valid ordered dates spanning at most 366 days. Reports are hidden until the range is valid.","اختر تاريخين صالحين بالترتيب ضمن ٣٦٦ يوماً كحد أقصى. تُخفى التقارير حتى تصحيح الفترة.")}</p>}
    {feedback&&<p className="mc-alert" role="alert">{feedback}</p>}
    {live.message&&<p role="status" className="note">{p.ar?tr("Transfer confirmed by the server."):live.message}</p>}
    {live.storageError&&<div className="mc-alert" role="alert"><strong>{tr("Browser recovery storage unavailable")}</strong><p>{p.ar?(live.storageError.includes("No request has been sent")?tr("No request has been sent. Transfers are disabled until recovery storage is restored."):"تعذّر مسح تخزين الاسترداد. التحويلات معطلة حتى استعادة الوصول إلى التخزين."):live.storageError}</p><button onClick={live.checkStorage}>{tr("Check recovery storage")}</button></div>}
    {live.pending&&<div className="mc-alert" role="alert"><strong>{tr("Unconfirmed request")} · <bdi>{live.pending.requestId}</bdi></strong><p>{p.t("This exact request is saved for this signed-in account. Other transfer actions and branch switching are blocked until it is resolved. Checking the dashboard alone does not confirm a commit.","حُفظ هذا الطلب نفسه للحساب الحالي. تُحظر التحويلات الأخرى وتغيير الفرع حتى حسمه. تحديث اللوحة وحده لا يعني تأكيد الحفظ.")}</p><button disabled={live.busy||!!live.storageError||p.offline} onClick={()=>void live.submit(live.pending!)}>{tr("Retry exact saved request")}</button></div>}
    {owner&&store===undefined?<div className="mc-empty"><strong>{tr("Choose a branch to begin.")}</strong><p>{p.t("Only the selected branch’s authorized records will be requested.","تُطلب فقط سجلات الفرع المحدد والمصرح بها.")}</p></div>:live.query.isError?<div className="mc-alert" role="alert"><h3>{tr("Branch data could not be loaded.")}</h3><p>{p.t("No sample values are substituted. Check your connection or sign in again if your session expired.","لا تُستبدل البيانات بقيم تجريبية. تحقق من الاتصال أو سجّل الدخول مجدداً إذا انتهت الجلسة.")}</p><button onClick={()=>void live.query.refetch()}>{tr("Retry live data")}</button></div>:!data&&valid?<div aria-label={tr("Loading branch data")} aria-busy="true"><div className="mc-metrics"><div className="mc-skeleton"/><div className="mc-skeleton"/><div className="mc-skeleton"/></div><div className="mc-skeleton"/></div>:data&&<>
      {section==="Overview"&&<>
        <div className="mc-metrics">
          <button className="mc-metric" onClick={()=>navigate("Sales")}><span>{tr(data.summary.unknownRevenueLines>0?"Partial saved sales subtotal":"Recorded gross sales")} <ArrowUpRight size={14}/></span><strong>{ils(data.summary.knownGrossCents)}</strong><small>{from} — {to}{data.summary.unknownRevenueLines>0?` · ${data.summary.unknownRevenueLines} ${p.t("lines without saved prices","أسطر دون أسعار محفوظة")}`:` · ${p.t("saved prices only","الأسعار المحفوظة فقط")}`}</small></button>
          <button className="mc-metric" onClick={()=>navigate("Product Performance")}><span>{tr("Units sold")} <ArrowUpRight size={14}/></span><strong>{data.summary.units}</strong><small>{data.summary.transactions} {p.t("recorded transactions · selected period","عمليات مسجلة · الفترة المحددة")}</small></button>
          <button className="mc-metric" onClick={()=>navigate("Inventory","low")}><span>{tr("Stock needs attention")} <ArrowUpRight size={14}/></span><strong>{low}</strong><small>{p.ar?`المتاح ≤٢ · منها ${out} أصناف نافدة`:`≤2 available · including ${out} out-of-stock products`}</small></button>
        </div>
        <div className="mc-columns"><ManagerTrend data={data}/><section className="mc-panel"><h3>{tr("The branch to-do list")}</h3>{([["Pending approval",pending,"PendingApproval"],["Stock in transit",transit,"transit"],["Overdue loans",overdue,"overdue"],["Outstanding loans",loans,"outstanding"]] as const).map(([label,count,value])=><div className="mc-list-row" key={label}><span>{tr(label)}</span><button onClick={()=>navigate("Branch Transfers",value)}>{count} <ArrowUpRight size={13}/></button></div>)}<div className="mc-list-row"><span>{tr("Assigned active orders")}<small>{tr("Continue existing order preparation")}</small></span><button disabled={!p.onOrders} onClick={p.onOrders}>{data.orders.length} <ArrowUpRight size={13}/></button></div></section></div>
        <section className="mc-panel"><div className="mc-header"><h3>{tr("What customers are taking home")}</h3><button onClick={()=>navigate("Product Performance")}>{tr("Product performance →")}</button></div>{best.length?best.map((r,i)=><div className="mc-list-row" key={r.productId}><span><strong>{i+1}. {r.name}</strong><small>{r.category}</small></span><span>{r.units} {tr("Units")}</span></div>):<div className="mc-empty">{p.t("No product sales recorded for the selected period.","لم تُسجل مبيعات أصناف في الفترة المحددة.")}</div>}</section>
      </>}
      {(["Inventory","Sales","Product Performance"] as string[]).includes(section)&&<ManagerDataViews key={`${section}-${filter}-${data.branch.id}`} data={data} mode={section as "Inventory"|"Sales"|"Product Performance"} initialFilter={filter}/>}
      {section==="Inventory"&&<details className="mc-panel"><summary>{tr("Authorized stock adjustments & movement history")}</summary><p className="mc-subtitle">{p.t("Use the existing stock-movement workflow. Every posted adjustment requires a reason and confirmation.","استخدم مسار حركات المخزون الحالي. يحتاج كل تعديل مسجل إلى سبب وتأكيد.")}</p><OwnerInventory {...p}/></details>}
      {section==="Branch Transfers"&&<ManagerTransfers key={`${data.branch.id}-${filter}`} data={data} disabled={locked} initialFilter={filter} feedback={live.storageError?p.t(live.storageError,"لم يُرسل الطلب. تخزين الاسترداد غير متاح؛ ارجع للتحقق من التخزين."):feedback} submit={live.submit}/>}
      {section==="Financial Reports"&&<><section className="mc-panel"><h3>{tr("Financial reports")} · {data.branch.name}</h3><p className="mc-subtitle">{p.t("Saved branch sales only","المبيعات المحفوظة للفرع فقط")} · {data.from} — {data.to}. {p.t("Transfers and loan returns are not revenue.","التحويلات وإعادة الإعارات ليست إيرادات.")}</p><div className="mc-list-row"><strong>{tr(data.summary.unknownRevenueLines>0?"Partial saved subtotal":"Gross sales")}</strong><strong>{ils(data.summary.knownGrossCents)}</strong></div>{data.summary.unknownRevenueLines>0&&<p className="mc-alert">{p.ar?`الإجمالي الكامل غير متاح: ${data.summary.unknownRevenueLines} أسطر دون إيراد محفوظ. تُستبعد الأسعار الإلكترونية التاريخية المقدرة؛ وتظل القطع المباعة الصحيحة محسوبة.`:`Complete gross sales unavailable: ${data.summary.unknownRevenueLines} sale lines have no saved revenue. Historical estimated online prices are excluded; their valid sold units still count.`}</p>}{["Discounts","Returns / refunds","Net sales","Cost of goods sold","Gross profit","Gross margin","Operating expenses","Net profit / loss"].map(label=><div className="mc-list-row" key={label}><span>{tr(label)}</span><span>{tr("Unavailable · not reliably recorded")}</span></div>)}<button onClick={()=>navigate("Sales")}>{tr("Review or export underlying sales")}</button></section><ManagerTrend data={data}/></>}
      {data.limitations.length>0&&<details className="mc-panel"><summary>{tr("About these records & financial limitations")}</summary><ul>{data.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul></details>}
    </>}
  </div>;
}

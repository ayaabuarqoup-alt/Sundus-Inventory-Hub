import { useState } from "react";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import { salesSummary, validRange } from "./managerInventoryTools";
import { periodRange, matchesResearchProduct } from "./managerOperationsTools";
import { ManagerTabs } from "./ManagerTabs";
import { Table, type OwnerProps } from "./OwnerUI";
export function ManagerResearch(p:OwnerProps & {from:string;to:string;setRange:(from:string,to:string)=>void}) {
  const {t,ar,state,scope}=p,d=ownerData(state);
  const [mode,setMode]=useState("sales"),[search,setSearch]=useState(""),[category,setCategory]=useState(""),[min,setMin]=useState("0"),[low,setLow]=useState(false);
  const validMin=min===""||/^\d{1,6}$/.test(min);
  const stock=inventoryFor(state).filter(i=>i.store===scope);
  const sales=salesSummary(state,scope,p.from,p.to);
  const filtered=d.products.filter(product=>{
    const inv=stock.find(i=>i.product===product.id),qty=sales.ranking.find(([id])=>id===product.id)?.[1]??0;
    return matchesResearchProduct(product,{search,category,minimum:min,low:mode==="stock"&&low},mode==="stock"?inv?.available:qty)&&(mode==="stock"||qty>0);
  });
  const ids=new Set(filtered.map(p=>p.id));
  const filteredValue=salesSummary({...state,records:state.records.filter(r=>ids.has(r.draft.product))},scope,p.from,p.to).value;
  return <section className="card mt-4">
    <h3>{t("Advanced search & filters","البحث والمرشحات المتقدمة")}</h3>
    <ManagerTabs label={t("Research data","بيانات البحث")} value={mode} change={setMode} items={[["sales",t("Sales","المبيعات")],["stock",t("Current stock","المخزون الحالي")]]}/>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><label>{t("Product or SKU","الصنف أو الرمز")}<input value={search} onChange={e=>setSearch(e.target.value)}/></label><label>{t("Category","الفئة")}<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">{t("All categories","كل الفئات")}</option>{[...new Set(d.products.map(p=>p.category[0]))].map(c=><option key={c} value={c}>{d.products.find(p=>p.category[0]===c)?.category[ar?1:0]}</option>)}</select></label><label>{mode==="sales"?t("Minimum sent units","أقل وحدات مرسلة"):t("Minimum available · blank for any","أقل متاح · فارغ للكل")}<input type="number" value={min} min={0} max={999999} onChange={e=>setMin(e.target.value)}/></label>{mode==="stock"&&<label><input type="checkbox" checked={low} onChange={e=>{setLow(e.target.checked);if(e.target.checked)setMin("0");}}/>{t("Low stock ≤2","مخزون منخفض ≤٢")}</label>}</div>
    <div className="my-3 flex flex-wrap gap-2">{(["day","month","year"] as const).map(period=><button key={period} disabled={!periodRange(p.from,period)} onClick={()=>{const range=periodRange(p.from,period);if(range)p.setRange(range[0],range[1]);}}>{period==="day"?t("Selected day","اليوم المحدد"):period==="month"?t("Selected month","الشهر المحدد"):t("Selected year","السنة المحددة")}</button>)}<button onClick={()=>{setSearch("");setCategory("");setMin("0");setLow(false);}}>{t("Reset filters","مسح المرشحات")}</button></div>
    <p className="muted text-sm">{mode==="sales"?t("Available operational Sent records only; walk-in staff sales are not supplied here. Selected dates apply. Imported estimates excluded. Costs: Not recorded; no cost basis to calculate profit.","سجلات الإرسال التشغيلية المتاحة فقط؛ مبيعات الموظفين المباشرة غير متوفرة هنا. تُطبق التواريخ. التقديرات المستوردة مستثناة. التكلفة غير مسجلة؛ لا أساس لاحتساب الربح."):t("Current snapshot only, not stock history. Sales dates do not filter stock. Use the Low Stock tab below to include negative shortages.","المخزون الحالي فقط وليس السجل التاريخي. تواريخ المبيعات لا ترشح المخزون. استخدم تبويب المخزون المنخفض أدناه لإظهار العجز السالب.")}</p>
    {mode==="sales"&&<p><strong>{t("Filtered Sent value","قيمة الإرسال المرشحة")}: {validRange(p.from,p.to)?filteredValue.toLocaleString(ar?"ar-PS":"en-GB"):"—"} ₪</strong> · {t("Costs: Not recorded","التكلفة: غير مسجلة")}</p>}
    {!validMin&&<p role="alert">{t("Enter a whole minimum from 0 to 999999.","أدخل حداً صحيحاً من ٠ إلى ٩٩٩٩٩٩.")}</p>}
    <Table headers={[t("Product","الصنف"),t("Sent units · selected dates","وحدات مرسلة · للفترة"),t("Available now","المتاح الآن")]}>{filtered.map(product=><tr key={product.id}><td>{product.name[ar?1:0]}</td><td>{sales.ranking.find(([id])=>id===product.id)?.[1]??0}</td><td>{stock.find(i=>i.product===product.id)?.available??"—"}</td></tr>)}</Table>
    {!filtered.length&&<p className="note">{t("No matching supplied records. Adjust filters.","لا توجد سجلات متاحة مطابقة. عدّل المرشحات.")}</p>}
  </section>;
}

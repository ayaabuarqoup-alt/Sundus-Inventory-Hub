import { useState } from "react";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import { Table, type OwnerProps } from "./OwnerUI";
import { ManagerTabs } from "./ManagerTabs";
import { csvCell, draftQuantityValid, emptyDailyDraft, updateDailyDraft, type DraftMode } from "./managerInventoryTools";

export function ManagerDailyDrafts(p:OwnerProps) {
  const {state,scope,t,ar}=p, data=ownerData(state);
  const rows=inventoryFor(state).filter(i=>i.store===scope);
  const [mode,setMode]=useState<DraftMode>("morning"),[draft,setDraft]=useState(emptyDailyDraft),[message,setMessage]=useState("");
  const [target,setTarget]=useState("4");
  const entries=Object.entries(draft[mode]);
  const invalid=entries.some(([,line])=>!draftQuantityValid(line.quantity,mode==="restock"));
  function exportList(){
    if (!entries.length || invalid) return;
    const lines=[["Draft mode","Product","Quantity","Notes"],...entries.filter(([,line])=>draftQuantityValid(line.quantity,mode==="restock")).map(([id,line])=>[mode,data.products[Number(id)]?.name[ar?1:0]??id,line.quantity,line.notes])];
    const url=URL.createObjectURL(new Blob(["\uFEFF"+lines.map(row=>row.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download=`sundus-${mode}-DRAFT.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    setMessage(t("Draft CSV downloaded. No stock was changed and no order was submitted.","تم تنزيل ملف المسودة. لم يتغير المخزون ولم يُرسل أي طلب."));
  }
  return <section className="card">
    <h2>{t("Daily workflow · Local drafts","العمل اليومي · مسودات محلية")}</h2>
    <p className="note">{t("Not an official stocktake. Drafts stay only in this workspace’s memory, separately for this user, branch and day. Leaving Inventory, reloading or signing out clears them. No stock movement is submitted.","ليست سجلات جرد رسمية. المسودات في ذاكرة مساحة العمل لهذا المستخدم والفرع واليوم فقط. مغادرة المخزون أو إعادة التحميل أو الخروج يمسحها. لا تُرسل أي حركة مخزون.")}</p>
    <ManagerTabs label={t("Draft mode","نوع المسودة")} value={mode} change={v=>{setMode(v as DraftMode);setMessage("");}} items={[["morning",t("Morning opening","الافتتاح الصباحي")],["evening",t("Evening closing","الإغلاق المسائي")],["restock",t("Restock planning","تخطيط إعادة التزويد")]]}/>
    {mode==="restock" && <div className="mb-4 flex flex-wrap items-end gap-3"><label>{t("Suggested target (available units)","الهدف المقترح (وحدات متاحة)")}<input type="number" min={1} max={999999} value={target} onChange={e=>setTarget(e.target.value)}/></label><button disabled={!draftQuantityValid(target,true)} onClick={()=>{setDraft(current=>{
      let next=current;
      rows.filter(r=>r.available<=2).forEach(r=>{ if(!current.restock[r.product])next=updateDailyDraft(next,"restock",r.product,{quantity:String(Math.max(1,Number(target)-r.available)),notes:""}); });
      return next;
    });setMessage(t("Suggestions added for low stock. Review quantities; this is not an order.","أُضيفت اقتراحات للمخزون المنخفض. راجع الكميات؛ هذا ليس طلباً."));}}>{t("Suggest low-stock quantities","اقتراح كميات للمخزون المنخفض")}</button></div>}
    <p className="muted text-sm">{t("Physical and held quantities below are the current shared snapshot, not frozen opening/closing records. Blank quantities mean not counted. Variance = your draft count − current physical.","الكميات الفعلية والمحجوزة بيانات مشتركة حالية وليست سجلات افتتاح أو إغلاق ثابتة. الخانة الفارغة تعني لم يُعدّ. الفرق = عدد المسودة − الفعلي الحالي.")}</p>
    <Table headers={[t("Product","الصنف"),t("Physical / Held","الفعلي / المحجوز"),mode==="restock"?t("Suggested quantity","الكمية المقترحة"):t("Counted / Variance","المعدود / الفرق"),t("Notes","ملاحظات")]}>
      {rows.map(row=>{
        const line=draft[mode][row.product]??{quantity:"",notes:""};
        return <tr key={row.product}><td>{data.products[row.product]?.name[ar?1:0]}</td><td>{row.available+row.reserved} / {row.reserved}</td><td><input aria-label={`${t("Quantity","الكمية")} ${data.products[row.product]?.name[ar?1:0]}`} type="number" min={mode==="restock"?1:0} max={999999} value={line.quantity} className="w-24" onChange={e=>setDraft(current=>{
          const value=e.target.value;
          if(!value && !line.notes){const next={...current,[mode]:{...current[mode]}};delete next[mode][row.product];return next;}
          return updateDailyDraft(current,mode,row.product,{...line,quantity:value});
        })}/>{mode!=="restock" && <small className="block">{draftQuantityValid(line.quantity)?Number(line.quantity)-row.available-row.reserved:"—"}</small>}</td><td><input aria-label={`${t("Notes","ملاحظات")} ${data.products[row.product]?.name[ar?1:0]}`} maxLength={500} value={line.notes} className="w-36 max-w-full" onChange={e=>setDraft(current=>updateDailyDraft(current,mode,row.product,{...line,notes:e.target.value}))}/></td></tr>;
      })}
    </Table>
    {!rows.length && <p>{t("No inventory lines in this branch.","لا توجد أسطر مخزون في هذا الفرع.")}</p>}
    {invalid && <p className="note warning" role="alert">{mode==="restock"?t("Enter a whole quantity from 1 to 999999 for every drafted line.","أدخل عدداً صحيحاً من ١ إلى ٩٩٩٩٩٩ لكل سطر مسودة."):t("Enter a whole count from 0 to 999999 for every drafted line.","أدخل عدداً صحيحاً من ٠ إلى ٩٩٩٩٩٩ لكل سطر مسودة.")}</p>}
    <div className="mt-4 flex flex-wrap gap-2"><button disabled={!entries.length} onClick={()=>{setDraft(current=>({...current,[mode]:{}}));setMessage(t("This local draft was cleared. Other modes are unchanged.","مُسحت هذه المسودة المحلية. لم تتغير الأنواع الأخرى."));}}>{t("Clear this draft","مسح هذه المسودة")}</button><button disabled={!entries.length || invalid} onClick={exportList}>{t("Download draft CSV","تنزيل مسودة CSV")}</button></div>
    {message && <p role="status" className="note mt-3">{message}</p>}
  </section>;
}

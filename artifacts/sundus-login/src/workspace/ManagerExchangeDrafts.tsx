import { useState } from "react";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import { exchangeError } from "./managerOperationsTools";
import type { OwnerProps } from "./OwnerUI";
type Preview={id:string;destination:number;product:number;quantity:string;cancelled:boolean};
export function ManagerExchangeDrafts({state,scope,t,ar}:OwnerProps){
  const d=ownerData(state),stock=inventoryFor(state).filter(i=>i.store===scope&&i.available>0&&d.products[i.product]?.active);
  const [destination,setDestination]=useState(""),[product,setProduct]=useState(""),[quantity,setQuantity]=useState(""),[error,setError]=useState(""),[requests,setRequests]=useState<Preview[]>([]);
  const reset=()=>{setDestination("");setProduct("");setQuantity("");setError("");};
  const errors:Record<string,string>={destination:t("Choose a different active branch.","اختر فرعاً فعالاً مختلفاً."),product:t("Choose an active product currently stocked here.","اختر منتجاً فعالاً مخزناً في هذا الفرع."),quantity:t("Enter a whole positive quantity within current source availability.","أدخل كمية صحيحة موجبة ضمن المتاح الحالي بفرع المصدر.")};
  return <section className="card mt-4"><h3>{t("Inter-Branch Product Exchange","تبادل المنتجات بين الفروع")}</h3><p className="note">{t("LOCAL PREVIEW ONLY. Destination stock is unknown. No hold, transfer, supplier order or branch request is sent. Availability must be rechecked before any authorized real action.","معاينة محلية فقط. مخزون الوجهة غير معروف. لا يُرسل حجز أو نقل أو طلب مورد أو فرع. يجب مراجعة المتاح قبل أي إجراء فعلي مصرح به.")}</p>
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();const problem=exchangeError(state,scope,Number(destination||-1),Number(product||-1),quantity);if(problem){setError(errors[problem]);return;}setRequests(current=>[...current,{id:crypto.randomUUID(),destination:Number(destination),product:Number(product),quantity,cancelled:false}]);reset();}}>
      <label>{t("Destination branch","الفرع الوجهة")}<select required value={destination} onChange={e=>setDestination(e.target.value)}><option value="">{t("Choose destination","اختر الوجهة")}</option>{d.stores.filter(s=>s.active&&s.id!==scope).map(s=><option key={s.id} value={s.id}>{s.name[ar?1:0]}</option>)}</select></label>
      <label>{t("Source product","منتج المصدر")}<select required value={product} onChange={e=>setProduct(e.target.value)}><option value="">{t("Choose available product","اختر منتجاً متاحاً")}</option>{stock.map(i=><option key={i.product} value={i.product}>{d.products[i.product].name[ar?1:0]} · {i.available}</option>)}</select></label>
      <label>{t("Quantity","الكمية")}<input required type="number" min={1} max={stock.find(i=>i.product===Number(product))?.available??999999} step={1} value={quantity} onChange={e=>setQuantity(e.target.value)}/></label>
      <div className="flex flex-wrap items-end gap-2"><button type="submit">{t("Create local preview","إنشاء معاينة محلية")}</button><button type="button" onClick={reset}>{t("Clear form","مسح النموذج")}</button></div>{error&&<p role="alert">{error}</p>}
    </form>
    {!requests.length&&<p className="muted">{t("No local exchange previews.","لا توجد معاينات تبادل محلية.")}</p>}
    <ul className="mt-4 space-y-3">{requests.map(r=><li key={r.id} className="note"><strong>{d.products[r.product]?.name[ar?1:0]} × {r.quantity} → {d.stores.find(s=>s.id===r.destination)?.name[ar?1:0]}</strong><p>{r.cancelled?t("Cancelled local draft","مسودة محلية ملغاة"):exchangeError(state,scope,r.destination,r.product,r.quantity)?t("Local preview · source availability changed; needs recheck","معاينة محلية · تغير المتاح بالمصدر؛ تحتاج مراجعة"):t("Local preview · not submitted, no stock held","معاينة محلية · غير مرسلة ولا حجز للمخزون")}</p><button onClick={()=>setRequests(current=>current.map(v=>v.id===r.id?{...v,cancelled:!v.cancelled}:v))}>{r.cancelled?t("Restore local preview","استعادة المعاينة المحلية"):t("Cancel local preview","إلغاء المعاينة المحلية")}</button></li>)}</ul>
    <button className="mt-3" disabled={!requests.length} onClick={()=>{setRequests([]);reset();}}>{t("Clear preview list","مسح قائمة المعاينات")}</button>
  </section>;
}

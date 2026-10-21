import { incomingOrders } from "./managerOperationsTools";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import type { OwnerProps } from "./OwnerUI";

export function ManagerIncomingOrders({state,scope,t,ar}:OwnerProps){
  const d=ownerData(state),rows=incomingOrders(state,scope),stock=inventoryFor(state).filter(i=>i.store===scope);
  return <section className="card mt-4">
    <h3>{t("Incoming reservations · Assigned active lines","الحجوزات الواردة · الأسطر الفعالة المعيّنة")}</h3>
    <p className="muted text-sm">{t("Current supplied branch reservations only: Reserved, Confirmed and Preparing. Sent, cancelled, expired and historical lines excluded. Source channels beyond these records are not supplied.","حجوزات الفرع الحالية المتاحة فقط: محجوز ومؤكد وقيد التجهيز. تُستثنى الأسطر المرسلة والملغاة والمنتهية والتاريخية. قنوات الطلب الأخرى غير متوفرة هنا.")}</p>
    <ul className="mt-3 space-y-3">{rows.map(({record:r,shortage,low,known})=>{
      const inv=stock.find(i=>i.product===r.draft.product);
      return <li key={r.id} className="note">
        <div className="flex flex-wrap justify-between gap-2">
          <strong>{d.products[r.draft.product]?.name[ar?1:0]} × {r.draft.qty}</strong>
          <span className={`chip ${!known?"yellow":shortage?"red":""}`}>{!known?t("Coverage unknown · stock not supplied","تغطية غير معروفة · لا توجد بيانات مخزون"):shortage?t("Restock Needed · fulfillment shortage","يلزم تزويد · عجز تنفيذ"):t("Sufficient Stock · current holds covered","مخزون كافٍ · يغطي الحجوزات الحالية")}</span>
        </div>
        {low&&<p className="text-sm">{t("Low free stock (≤2); replenishment may be useful, but current holds are covered.","المتاح الحر منخفض (≤٢)؛ قد يفيد التزويد لكن الحجوزات الحالية مغطاة.")}</p>}
        <details className="mt-2">
          <summary className="cursor-pointer">{t("View read-only details","عرض تفاصيل للقراءة")}</summary>
          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
            <div><dt>{t("Reference / status","المرجع / الحالة")}</dt><dd className="break-all">{r.id} · {r.status==="Reserved"?t("Reserved","محجوز"):r.status==="Confirmed"?t("Confirmed","مؤكد"):t("Preparing","قيد التجهيز")}</dd></div>
            <div><dt>{t("Recorded date","تاريخ التسجيل")}</dt><dd>{new Date(r.created).toLocaleString(ar?"ar-PS":"en-GB")}</dd></div>
            <div><dt>{t("Physical / aggregate held / free","الفعلي / مجموع المحجوز / الحر")}</dt><dd>{inv?`${inv.available+inv.reserved} / ${inv.reserved} / ${inv.available}`:t("Unknown","غير معروف")}</dd></div>
          </dl>
          <p className="muted text-xs">{t("Coverage compares physical stock with aggregate active holds, not each line’s held quantity against free stock. No guarantee for another branch.","تُقارن التغطية بالمخزون الفعلي ومجموع الحجوزات الفعالة، وليس كمية السطر المحجوزة بالمتاح الحر. لا ضمان لفرع آخر.")}</p>
        </details>
      </li>;
    })}</ul>
    {!rows.length&&<p className="note">{t("No supplied active reservations assigned to this branch.","لا توجد حجوزات فعالة متاحة معيّنة لهذا الفرع.")}</p>}
  </section>;
}

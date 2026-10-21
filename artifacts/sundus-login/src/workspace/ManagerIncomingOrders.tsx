import { useState } from "react";
import { ownerData } from "./ownerLogic";
import { inventoryFor } from "./workflow";
import { managerRestockGroups } from "./managerRestockGroups";
import type { OwnerProps } from "./OwnerUI";

export function ManagerIncomingOrders({state,scope,t,ar}:OwnerProps) {
  const [filter,setFilter]=useState("all");
  const data=ownerData(state), orders=managerRestockGroups(state,scope);
  const stock=inventoryFor(state).filter(line=>line.store===scope);
  const visible=orders.filter(order=>filter==="all"||order.coverage===filter);
  const labels={
    restock:t("Restock Needed","يلزم إعادة التزويد"),
    sufficient:t("Sufficient Stock","مخزون كافٍ"),
    unknown:t("Stock unknown","المخزون غير معروف"),
  };
  return <section className="card mt-4 min-w-0" aria-label={t("Online Orders & Restock Analysis","طلبات الأونلاين وحالة التموين")}>
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><div className="eyebrow">{t("STEP 2 · ASSIGNED BRANCH","الخطوة ٢ · الفرع المعيّن")}</div>
        <h3>{t("Online Orders & Restock Analysis","طلبات الأونلاين وحالة التموين")}</h3></div>
      <span className="chip" role="status">{orders.length} {t("incoming orders","طلبات واردة")} · {orders.reduce((n,o)=>n+o.units,0)} {t("units","وحدات")}</span>
    </div>
    <p className="muted text-sm">{t("Reserved, Confirmed and Preparing orders only. Badges recalculate from the latest loaded branch stock; existing background refresh is unchanged.","الطلبات المحجوزة والمؤكدة وقيد التجهيز فقط. تُحسب الشارات فوراً من أحدث مخزون فرع محمّل؛ يبقى التحديث الخلفي الحالي دون تغيير.")}</p>
    <div className="my-4 flex flex-wrap gap-2" role="group" aria-label={t("Filter stock coverage","تصفية تغطية المخزون")}>
      {["all","restock","sufficient","unknown"].map(key=><button type="button" key={key} aria-pressed={filter===key} className={`${filter===key?"primary":""} motion-safe:transition-colors motion-safe:duration-150`} onClick={()=>setFilter(key)}>
        {key==="all"?t("All orders","كل الطلبات"):labels[key as keyof typeof labels]} · {key==="all"?orders.length:orders.filter(order=>order.coverage===key).length}
      </button>)}
    </div>
    <ul className="space-y-3">{visible.map(order=><li key={order.id} className="rounded-2xl border border-[#dce1d0] p-4 motion-safe:transition-colors motion-safe:duration-200">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><strong className="break-all">{order.id}</strong><p className="muted text-sm">{order.products} {t("product types","أنواع منتجات")} · {order.units} {t("units","وحدات")} · {new Date(order.created).toLocaleString(ar?"ar-PS":"en-GB")}</p></div>
        <span className={`rounded-full px-3 py-1 text-sm font-semibold ring-1 ring-inset motion-safe:transition-colors ${order.coverage==="restock"?"bg-orange-50 text-orange-900 ring-orange-300":order.coverage==="sufficient"?"bg-emerald-50 text-emerald-900 ring-emerald-300":"bg-amber-50 text-amber-900 ring-amber-300"}`}>{labels[order.coverage]}</span>
      </div>
      <details className="mt-2"><summary className="cursor-pointer font-semibold">{t("View products & stock coverage","عرض المنتجات وتغطية المخزون")}</summary>
        <ul className="mt-3 space-y-3">{order.lines.map(({record,...coverage})=>{
          const inv=stock.find(line=>line.product===record.draft.product);
          return <li key={record.id} className="border-t border-[#e5e6dc] pt-3">
            <div className="flex flex-wrap justify-between gap-2"><strong>{data.products[record.draft.product]?.name[ar?1:0]??t("Product unavailable","الصنف غير متوفر")} × {record.draft.qty}</strong><span>{record.status==="Reserved"?t("Reserved","محجوز"):record.status==="Confirmed"?t("Confirmed","مؤكد"):t("Preparing","قيد التجهيز")}</span></div>
            <p className="muted text-sm">{t("Physical / held / available","الفعلي / المحجوز / المتاح")}: {inv?`${inv.available+inv.reserved} / ${inv.reserved} / ${inv.available}`:t("Not supplied","غير متوفر")}</p>
            {coverage.shortage&&<p className="text-sm font-semibold text-orange-800">{t("Active holds exceed physical stock. Restock or authorized review is needed.","الحجوزات تتجاوز المخزون الفعلي. يلزم التزويد أو مراجعة مخوّلة.")}</p>}
            {coverage.low&&<p className="text-sm text-amber-800">{t("Low free stock (≤2). Current holds are covered.","المتاح الحر منخفض (≤٢). الحجوزات الحالية مغطاة.")}</p>}
          </li>;
        })}</ul>
      </details>
    </li>)}</ul>
    {!visible.length&&<p className="note" role="status">{orders.length?t("No orders match this stock filter.","لا توجد طلبات تطابق هذه التصفية."):t("No incoming online orders assigned to this branch.","لا توجد طلبات إلكترونية واردة لهذا الفرع.")}</p>}
    <p className="muted mt-4 text-xs">{t("Coverage compares physical stock with all active holds, including each order’s own reservation. This read-only panel does not reserve, transfer or change stock.","تُقارن التغطية بالمخزون الفعلي ومجموع الحجوزات الفعالة، بما فيها حجز الطلب نفسه. هذه لوحة للقراءة فقط لا تحجز أو تنقل أو تغيّر المخزون.")}</p>
  </section>;
}

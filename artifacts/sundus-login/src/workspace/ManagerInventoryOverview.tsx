import { BarChart3, ClipboardCheck, AlertTriangle } from "lucide-react";
import { managerOverviewMetrics } from "./managerOverviewMetrics";
import type { OwnerProps } from "./OwnerUI";

export function ManagerInventoryOverview({ state, scope, t }: OwnerProps) {
  const metrics = managerOverviewMetrics(state, scope);
  return <section className="mb-5 grid min-w-0 gap-3 md:grid-cols-2" aria-label={t("Manager inventory overview", "ملخص مخزون مدير الفرع")}>
    <article className="card md:row-span-2">
      <div className="flex items-center justify-between gap-3"><h3>{t("Sales Performance", "أداء المبيعات")}</h3><BarChart3 size={20}/></div>
      <p className="muted">{t("Your branch · All recorded operational orders", "فرعك · جميع الطلبات التشغيلية المسجلة")}</p>
      <div className="my-5 text-4xl font-semibold tabular-nums">{metrics.sentOrders}</div>
      <strong>{t("Orders with Sent lines", "طلبات تحتوي أسطراً مرسلة")}</strong>
      <dl className="mt-4 grid grid-cols-2 gap-4">
        <div><dt className="text-sm">{t("Sent units", "الوحدات المرسلة")}</dt><dd className="mt-1 text-xl font-semibold">{metrics.sentUnits}</dd></div>
        <div><dt className="text-sm">{t("Orders with cancelled lines", "طلبات تحتوي أسطراً ملغاة")}</dt><dd className="mt-1 text-xl font-semibold">{metrics.cancelled}</dd></div>
      </dl>
      <p className="muted mt-4 text-xs">{t("Sent is a fulfillment status, not payment or audited revenue. Imported historical sales are excluded; split orders may appear in both status counts.", "الإرسال حالة تنفيذ وليس إثبات دفع أو إيراد مدقق. المبيعات التاريخية المستوردة مستثناة؛ قد يظهر الطلب المجزأ في الحالتين.")}</p>
    </article>
    <article className="card">
      <div className="flex items-center justify-between gap-3"><h3>{t("Inventory Monitoring", "مراقبة المخزون")}</h3><ClipboardCheck size={20}/></div>
      <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-3">
        {[[t("Physical", "الفعلي"), metrics.physical], [t("Reserved", "المحجوز"), metrics.reserved], [t("Available / net", "المتاح / الصافي"), metrics.available]].map(([label, value]) => <div key={label}><dt className="text-xs">{label}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      <p className="muted mt-3 text-xs">{t("Shared stock snapshot. Negative availability remains visible.", "بيانات المخزون المشتركة. يبقى المتاح السالب ظاهراً.")}</p>
    </article>
    <article className="card">
      <div className="flex items-center justify-between gap-3"><h3>{t("Low Stock Alerts", "تنبيهات انخفاض المخزون")}</h3><AlertTriangle size={20}/></div>
      <div className="mt-3 flex items-baseline gap-3"><strong className="text-2xl tabular-nums">{metrics.low}</strong><span>{t("stock lines at 2 units or fewer", "أسطر مخزون بوحدتين أو أقل")}</span></div>
      <p className="muted text-xs">{metrics.shortage} {t("shortage lines. Use the inventory filters below to review low stock or shortages.", "أسطر عجز. استخدم مرشحات المخزون أدناه لمراجعة المخزون المنخفض أو العجز.")}</p>
    </article>
  </section>;
}

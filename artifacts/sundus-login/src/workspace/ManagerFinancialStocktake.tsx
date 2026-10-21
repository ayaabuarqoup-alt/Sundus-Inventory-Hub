import { salesSummary, validRange } from "./managerInventoryTools";
import { Table, type OwnerProps } from "./OwnerUI";

export function ManagerFinancialStocktake(p:OwnerProps & {from:string;to:string}) {
  const {t,state,scope,from,to}=p, summary=salesSummary(state,scope,from,to);
  const valid=validRange(from,to);
  const money=(n:number)=>`${n.toLocaleString(p.ar?"ar-PS":"en-GB",{minimumFractionDigits:2,maximumFractionDigits:2})} ${t("ILS","₪")}`;
  return <div className="grid min-w-0 gap-4">
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card"><div className="eyebrow">{t("SELECTED PERIOD · OPERATIONAL SALES","الفترة المحددة · المبيعات التشغيلية")}</div><h3>{t("Total Sales Revenue","إجمالي إيرادات المبيعات")}</h3><p className="my-4 break-words text-3xl font-semibold tabular-nums">{valid?money(summary.value):"—"}</p><p className="muted text-sm">{t("Fulfilled order value from supplied operational Sent lines, not audited or paid revenue. Walk-in staff sales are not supplied here. Uses saved totals and the Sent transition date, in the browser’s local calendar. Research text/category filters only affect the research results above, not these period totals.","قيمة الطلبات المنفذة من أسطر الإرسال التشغيلية المتاحة، وليست إيراداً مدققاً أو مثبت الدفع. مبيعات الموظفين المباشرة غير متوفرة هنا. تُستخدم القيم المحفوظة وتاريخ الإرسال حسب تقويم المتصفح المحلي. مرشحات البحث النصية والفئة تؤثر على نتائج البحث أعلاه فقط، وليس إجماليات الفترة هذه.")}</p></section>
      <section className="card"><div className="eyebrow">{t("COST & EXCEPTIONS","التكلفة والاستثناءات")}</div><h3>{t("Financial Losses","الخسائر المالية")}</h3><p className="my-4 text-2xl font-semibold">{t("Not recorded","غير مسجلة")}</p><p className="muted text-sm">{t("No cost, damage or return dataset is available. Losses cannot be calculated from cancellations or low stock. This is unknown, not zero.","لا تتوفر بيانات تكلفة أو تلف أو مرتجعات. لا يمكن احتساب الخسائر من الإلغاءات أو انخفاض المخزون. القيمة غير معروفة وليست صفراً.")}</p></section>
    </div>
    <section className="card"><h3>{t("Daily sales analytics","تحليل المبيعات اليومي")}</h3><p className="muted text-sm">{t("Sent lines only. Days without recorded Sent lines are omitted; they are not proof the branch made no sales.","الأسطر المرسلة فقط. لا تُعرض الأيام دون أسطر إرسال مسجلة؛ وهذا لا يثبت عدم حدوث مبيعات.")}</p>
      <Table headers={[t("Date","التاريخ"),t("Units sent","وحدات مرسلة"),t("Saved line value","قيمة الأسطر المحفوظة")]}>{summary.daily.map(row=><tr key={row.day}><td>{row.day}</td><td>{row.units}</td><td>{money(row.value)}</td></tr>)}</Table>
      {!summary.daily.length && <p className="note">{valid?t("No operational Sent lines in this period.","لا توجد أسطر إرسال تشغيلية لهذه الفترة."):t("Correct the date range to view analytics.","صحح نطاق التاريخ لعرض التحليل.")}</p>}
    </section>
    <section className="card"><h3>{t("Imported history · Separate estimate","السجل المستورد · تقدير منفصل")}</h3><p className="my-3 text-xl font-semibold">{valid?money(summary.historical):"—"}</p><p className="muted text-sm">{summary.historicalLines} {t("imported Sent lines in this period. Original prices were not supplied; values use current catalog estimates and are excluded from the total and daily analytics above.","أسطر إرسال مستوردة لهذه الفترة. لم تُوفر الأسعار الأصلية؛ تعتمد القيم على تقديرات الكتالوج الحالية وتُستثنى من الإجمالي والتحليل اليومي أعلاه.")}</p></section>
  </div>;
}

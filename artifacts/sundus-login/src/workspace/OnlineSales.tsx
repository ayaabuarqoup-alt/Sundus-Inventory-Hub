import { useMemo, useState } from "react";
import { useSundusOnlineSales, getSundusOnlineSalesQueryKey } from "@workspace/api-client-react";
import type { OnlineSalesReport } from "@workspace/sundus-domain/onlineSalesTypes";
import "./onlineLead.css";

type T = (en: string, ar: string) => string;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
export function hebronToday(now = new Date()) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron", year: "numeric", month: "2-digit", day: "2-digit" }).format(now); }
export function monthRange(now = new Date()) { const today = hebronToday(now); return { from: today.slice(0, 8) + "01", to: today }; }
export function rangeError(from: string, to: string): "format" | "order" | "span" | null {
  if (!ISO.test(from) || !ISO.test(to) || isNaN(Date.parse(from)) || isNaN(Date.parse(to))) return "format";
  const days = (Date.parse(to) - Date.parse(from)) / 86400000;
  return days < 0 ? "order" : days + 1 > 366 ? "span" : null;
}
const money = (c: number) => (c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " ILS";

export function OnlineSales({ actor, t }: { actor: string; t: T }) {
  const initial = useMemo(() => monthRange(), []);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [employee, setEmployee] = useState("all");
  const invalid = rangeError(from, to);
  const params = { from, to };
  const query = useSundusOnlineSales(params, { query: { queryKey: [...getSundusOnlineSalesQueryKey(params), actor], enabled: !invalid, refetchInterval: 30000 } });
  const report = !invalid && !query.isError ? query.data?.data as OnlineSalesReport | undefined : undefined;
  const sales = report ? report.sales.filter(s => employee === "all" || s.employeeId === employee) : [];
  const maxUnits = Math.max(1, ...(report?.daily ?? []).map(d => d.units));
  const reset = () => { setFrom(initial.from); setTo(initial.to); setEmployee("all"); };
  return <section className="lead-panel" aria-labelledby="lead-sales-title">
    <div className="lead-head"><div><div className="eyebrow">{t("Online orders, all branches", "طلبات الأونلاين، كل الفروع")}</div>
      <h2 id="lead-sales-title">{t("Online sales statistics", "إحصاءات مبيعات الأونلاين")}</h2>
      <p className="muted">{t("Recorded sales from completed (Sent) items. Walk-in sales, transfers, refunds and cancellations are excluded. Not payments or profit.", "مبيعات مسجلة من البنود المكتملة (مرسلة). لا تشمل مبيعات الفروع المباشرة أو التحويلات أو المرتجعات أو الإلغاءات. ليست مدفوعات ولا أرباحاً.")}</p></div></div>
    <div className="lead-filters">
      <label>{t("From", "من")}<input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)}/></label>
      <label>{t("To", "إلى")}<input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)}/></label>
      <button onClick={reset}>{t("This month", "هذا الشهر")}</button>
    </div>
    {invalid ? <p className="note warning" role="alert">{invalid === "span" ? t("Choose a range of 366 days or fewer.", "اختر مدة 366 يوماً أو أقل.") : invalid === "order" ? t("Start date must be before end date.", "يجب أن يسبق تاريخ البداية تاريخ النهاية.") : t("Enter valid dates.", "أدخل تواريخ صحيحة.")}</p>
      : query.isLoading ? <div className="lead-skel" role="status" aria-label={t("Loading statistics", "جارٍ تحميل الإحصاءات")}><i/><i/><i/></div>
      : query.isError || !report ? <div className="note error" role="alert"><p>{(query.error as { data?: { error?: string } } | null)?.data?.error || t("Could not load sales statistics.", "تعذر تحميل إحصاءات المبيعات.")}</p><button onClick={() => query.refetch()}>{t("Retry", "إعادة المحاولة")}</button></div>
      : <>
        <div className="lead-metrics">
          <div className="card hero"><small>{t("Recorded gross", "الإجمالي المسجل")}</small>
            <strong>{report.summary.revenueCents === null ? t("Incomplete", "غير مكتمل") : money(report.summary.revenueCents)}</strong>
            {report.summary.revenueCents === null && <small>{t(`Known: ${money(report.summary.knownRevenueCents)} · ${report.summary.unpricedLines} lines missing a price`, `المعروف: ${money(report.summary.knownRevenueCents)} · ${report.summary.unpricedLines} بنود بلا سعر`)}</small>}</div>
          <div className="card"><small>{t("Sales orders", "طلبات مبيعة")}</small><strong>{report.summary.salesOrders}</strong><small>{t("with at least one completed item", "فيها بند مكتمل واحد على الأقل")}</small></div>
          <div className="card"><small>{t("Units sold", "القطع المبيعة")}</small><strong>{report.summary.units}</strong></div>
          <div className="card"><small>{t("All orders seen", "كل الطلبات")}</small><strong>{report.summary.orders}</strong><small>{report.from} – {report.to}</small></div>
        </div>
        {!!report.statuses.length && <div className="lead-status" aria-label={t("Orders by status", "الطلبات حسب الحالة")}>{report.statuses.map(s => <span className="chip neutral" key={s.status}>{s.status}: {s.orders}</span>)}</div>}
        <div className="lead-split">
          <div className="card"><h3>{t("Daily trend (units)", "الاتجاه اليومي (قطع)")}</h3>
            {report.daily.length ? <div className="lead-bars" role="list">{report.daily.map(d => <div role="listitem" key={d.date} title={`${d.date}: ${d.units}`}><span style={{ transform: `scaleY(${d.units / maxUnits})` }}/><small>{d.date.slice(5)}</small></div>)}</div> : <p className="muted">{t("No completed sales in this period.", "لا توجد مبيعات مكتملة في هذه الفترة.")}</p>}</div>
          <div className="card"><h3>{t("By employee", "حسب الموظف")}</h3>
            {report.employees.length ? <table className="lead-table"><thead><tr><th>{t("Employee", "الموظف")}</th><th>{t("Orders", "طلبات")}</th><th>{t("Units", "قطع")}</th><th>{t("Gross", "الإجمالي")}</th></tr></thead>
              <tbody>{report.employees.map(e => <tr key={e.id}><td>{e.id === "legacy-history" ? t("Earlier records (unassigned)", "سجلات سابقة (غير مسندة)") : e.name}</td><td>{e.salesOrders}</td><td>{e.units}</td><td>{money(e.knownRevenueCents)}{e.unpricedLines ? " *" : ""}</td></tr>)}</tbody></table>
              : <p className="muted">{t("No employee sales yet.", "لا توجد مبيعات للموظفين بعد.")}</p>}</div>
        </div>
        <div className="card">
          <div className="row between"><h3>{t("Sold items", "البنود المبيعة")}</h3>
            <label className="inline">{t("Table filter", "تصفية الجدول")}<select value={employee} onChange={e => setEmployee(e.target.value)}><option value="all">{t("All employees", "كل الموظفين")}</option>{report.employees.map(e => <option key={e.id} value={e.id}>{e.id === "legacy-history" ? t("Earlier records (unassigned)", "سجلات سابقة (غير مسندة)") : e.name}</option>)}</select></label></div>
          {employee !== "all" && <p className="muted">{t("This filter affects the table below only; totals above cover the whole team.", "هذه التصفية للجدول فقط؛ المجاميع أعلاه للفريق كله.")}</p>}
          {sales.length ? <div className="lead-scroll"><table className="lead-table"><thead><tr><th>{t("Date", "التاريخ")}</th><th>{t("Order", "الطلب")}</th><th>{t("Employee", "الموظف")}</th><th>{t("Product", "الصنف")}</th><th>{t("Branch", "الفرع")}</th><th>{t("Qty", "الكمية")}</th><th>{t("Gross", "الإجمالي")}</th></tr></thead>
            <tbody>{sales.map(s => <tr key={s.id}><td>{s.date}</td><td dir="ltr">{s.orderId}</td><td>{s.employeeName}</td><td>{s.productName}</td><td>{s.branchName}</td><td>{s.quantity}</td><td>{s.revenueCents === null ? t("No price", "بلا سعر") : money(s.revenueCents)}</td></tr>)}</tbody></table></div>
            : <p className="muted">{t("No sold items for this view.", "لا توجد بنود مبيعة لهذا العرض.")}</p>}
        </div>
        {!!report.limitations.length && <ul className="lead-limits">{report.limitations.map(l => <li key={l}>{l}</li>)}</ul>}
      </>}
  </section>;
}

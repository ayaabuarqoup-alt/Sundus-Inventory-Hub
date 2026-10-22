import { useState } from "react";
import { useSundusManagerDashboard, getSundusManagerDashboardQueryKey } from "@workspace/api-client-react";
import type { ManagerDashboard } from "@workspace/sundus-domain/managerTypes";
import { ownerData, isOwner } from "./ownerLogic";
import type { OwnerProps } from "./OwnerUI";
import { hebronDay, periodStart, rangeValid, ils } from "./managerConsoleTools";
import { ManagerLocale } from "./managerCopy";
import { ManagerDataViews } from "./ManagerDataViews";
import "./OwnerBranchReports.css";

/** Maps a workspace store index to the real server database id. Never derives it. */
export function branchDatabaseId(p: Pick<OwnerProps, "state" | "scope">): number | undefined {
  if (p.scope === undefined) return undefined;
  const id = ownerData(p.state).stores.find((s) => s.id === p.scope)?.databaseId;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : undefined;
}

export type BestSeller = ManagerDashboard["performance"][number];
export const rankBestSellers = (rows: ManagerDashboard["performance"]): BestSeller[] =>
  rows.filter((r) => r.units > 0).sort((a, b) => b.units - a.units || b.knownRevenueCents - a.knownRevenueCents || a.name.localeCompare(b.name));

export function channelSplit(data: ManagerDashboard) {
  const base = () => ({ units: 0, knownCents: 0, missing: 0, refs: new Set<string>() });
  const out = { online: base(), walkin: base() };
  for (const s of data.sales) {
    const c = out[s.channel];
    c.units += s.quantity;
    c.refs.add(s.reference);
    if (s.revenueCents === null) c.missing++;
    else c.knownCents += s.revenueCents;
  }
  return out;
}

export function OwnerBranchReports(p: OwnerProps) {
  const today = hebronDay(p.now);
  const [from, setFrom] = useState(periodStart(today, "month"));
  const [to, setTo] = useState(today);
  const [drill, setDrill] = useState(false);
  const owner = isOwner(p.state, p.actor);
  const storeId = branchDatabaseId(p);
  const valid = rangeValid(from, to);
  const params = { storeId, from, to };
  const enabled = owner && storeId !== undefined && valid;
  const query = useSundusManagerDashboard(params, {
    query: { queryKey: [...getSundusManagerDashboardQueryKey(params), p.actor], enabled, refetchInterval: 15000, retry: false },
    request: { credentials: "same-origin" },
  });
  if (!owner) return null;
  const store = p.scope === undefined ? undefined : ownerData(p.state).stores.find((s) => s.id === p.scope);
  if (p.scope === undefined)
    return (
      <section className="obr" data-testid="branch-report-choose">
        <div className="obr-prompt">
          <div className="eyebrow">{p.t("BRANCH REPORT", "تقرير الفرع")}</div>
          <h3>{p.t("Choose a branch to see its sales report", "اختر فرعاً لعرض تقرير مبيعاته")}</h3>
          <p>{p.t("Use the Selected branch menu above. Company-wide operational reports remain below.", "استخدم قائمة الفرع المحدد في الأعلى. تبقى التقارير التشغيلية العامة في الأسفل.")}</p>
        </div>
      </section>
    );
  const raw = (query.data as { data?: unknown } | undefined)?.data as ManagerDashboard | undefined;
  const data = enabled && raw && raw.branch?.id === storeId ? raw : undefined;
  const best = data ? rankBestSellers(data.performance) : [];
  const split = data ? channelSplit(data) : undefined;
  const partial = !!data && data.summary.unknownRevenueLines > 0;
  return (
    <section className="obr" data-testid="branch-report">
      <header className="obr-head">
        <div>
          <div className="eyebrow">{p.t("BRANCH REPORT", "تقرير الفرع")}</div>
          <h3>{store?.name[p.ar ? 1 : 0]}{store && !store.active && <span className="obr-tag">{p.t("Inactive", "غير فعال")}</span>}</h3>
          <small>{p.t("Read-only. Saved sales records only; nothing is estimated.", "للقراءة فقط. سجلات المبيعات المحفوظة فقط؛ لا شيء تقديري.")}</small>
        </div>
        <div className="obr-dates">
          <label>{p.t("From", "من")}<input type="date" data-testid="input-report-from" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>{p.t("To", "إلى")}<input type="date" data-testid="input-report-to" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="button" onClick={() => { setFrom(periodStart(today, "month")); setTo(today); }}>{p.t("This month", "هذا الشهر")}</button>
        </div>
      </header>
      {storeId === undefined ? (
        <p className="note warning" role="alert">{p.t("This branch has no server record yet, so its report cannot be loaded.", "لا يوجد سجل خادم لهذا الفرع بعد، لذا لا يمكن تحميل تقريره.")}</p>
      ) : !valid ? (
        <p className="note warning" role="alert">{p.t("Choose a valid range: start on or before end, within 366 days.", "اختر فترة صالحة: البداية قبل النهاية أو تساويها، وضمن ٣٦٦ يوماً.")}</p>
      ) : query.isError ? (
        <div className="note error" role="alert">
          <p>{p.t("Unable to load this branch report.", "تعذّر تحميل تقرير الفرع.")}</p>
          <button type="button" onClick={() => void query.refetch()}>{p.t("Retry", "إعادة المحاولة")}</button>
        </div>
      ) : !data ? (
        <div className="obr-skeleton" role="status" aria-label={p.t("Loading report", "جارٍ تحميل التقرير")}><i /><i /><i /><i /></div>
      ) : (
        <>
          <div className="obr-metrics">
            <div data-testid="metric-revenue"><span>{p.t("Saved revenue", "الإيراد المحفوظ")}</span><strong>{ils(data.summary.knownGrossCents)}</strong>
              {partial && <small className="obr-warn">{p.t(`Partial · ${data.summary.unknownRevenueLines} lines missing a saved price`, `جزئي · ${data.summary.unknownRevenueLines} سطر بلا سعر محفوظ`)}</small>}</div>
            <div data-testid="metric-units"><span>{p.t("Units sold", "الوحدات المباعة")}</span><strong>{data.summary.units}</strong></div>
            <div data-testid="metric-transactions"><span>{p.t("Transactions", "المعاملات")}</span><strong>{data.summary.transactions}</strong></div>
          </div>
          <table className="obr-table" data-testid="table-channels">
            <thead><tr><th>{p.t("Channel", "القناة")}</th><th>{p.t("Transactions", "المعاملات")}</th><th>{p.t("Units", "الوحدات")}</th><th>{p.t("Saved revenue", "الإيراد المحفوظ")}</th></tr></thead>
            <tbody>
              {(["walkin", "online"] as const).map((k) => split && (
                <tr key={k}><td>{k === "online" ? p.t("Online", "إلكتروني") : p.t("In-store", "داخل الفرع")}</td><td>{split[k].refs.size}</td><td>{split[k].units}</td>
                  <td>{ils(split[k].knownCents)}{split[k].missing > 0 && <small className="obr-warn">{p.t(`Partial · ${split[k].missing} unpriced`, `جزئي · ${split[k].missing} بلا سعر`)}</small>}</td></tr>
              ))}
            </tbody>
          </table>
          <h4>{p.t("Best sellers by units", "الأكثر مبيعاً حسب الوحدات")}</h4>
          {best.length === 0 ? (
            <div className="obr-empty" data-testid="best-sellers-empty"><strong>{p.t("No sales recorded in this period.", "لا مبيعات مسجلة في هذه الفترة.")}</strong><p>{p.t("Try a wider date range.", "جرّب فترة أوسع.")}</p></div>
          ) : (
            <table className="obr-table" data-testid="table-best-sellers">
              <thead><tr><th>#</th><th>{p.t("Product", "المنتج")}</th><th>{p.t("Units", "الوحدات")}</th><th>{p.t("Saved revenue", "الإيراد المحفوظ")}</th></tr></thead>
              <tbody>{best.map((r, i) => (
                <tr key={r.productId} data-testid={`row-best-${r.productId}`}><td>{i + 1}</td><td><strong>{r.name}</strong><small>{r.category}</small></td><td>{r.units}</td>
                  <td>{ils(r.knownRevenueCents)}{r.unknownRevenueLines > 0 && <small className="obr-warn">{p.t("Partial", "جزئي")}</small>}</td></tr>
              ))}</tbody>
            </table>
          )}
          <button type="button" aria-expanded={drill} onClick={() => setDrill(!drill)}>{drill ? p.t("Hide underlying sales", "إخفاء المبيعات المصدرية") : p.t("Review underlying sales", "مراجعة المبيعات المصدرية")}</button>
          {drill && <div className="manager-console"><ManagerLocale.Provider value={p.ar}><ManagerDataViews data={data} mode="Sales" /></ManagerLocale.Provider></div>}
        </>
      )}
    </section>
  );
}

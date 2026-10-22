import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ManagerDashboard } from "@workspace/sundus-domain/managerTypes";
import { ils } from "./managerConsoleTools";
import { useManagerText } from "./managerCopy";

export function ManagerTrend({data}:{data:ManagerDashboard}){
  const tr=useManagerText();
  const rows=data.daily.map(row=>({...row,time:Date.parse(`${row.day}T12:00:00Z`)}));
  const partial=rows.some(r=>r.unknownRevenueLines>0);
  return <section className="mc-panel">
    <h3>{tr(partial?"Daily sales · partial saved subtotal":"Daily recorded sales")}</h3>
    <p className="mc-subtitle">{tr("Saved revenue")} · ILS · {data.from} — {data.to}. {tr("Missing historical prices are excluded, not estimated.")}</p>
    {!rows.length?<div className="mc-empty"><strong>No sales recorded in this period.</strong><p>Select a wider date range to explore saved history.</p></div>:<>
      <div role="img" aria-label="Daily saved revenue trend. Full values and missing-price counts are available in the table below." style={{height:225,marginTop:20}}>
        <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}>
          <CartesianGrid vertical={false} stroke="#ded8cc"/>
          <XAxis type="number" dataKey="time" scale="time" domain={["dataMin","dataMax"]} tickFormatter={v=>new Intl.DateTimeFormat("en",{month:"short",day:"numeric",timeZone:"UTC"}).format(v)} tick={{fontSize:10}}/>
          <YAxis type="number" domain={[0,"auto"]} tickFormatter={v=>ils(Number(v))} width={85} tick={{fontSize:10}}/>
          <Tooltip labelFormatter={v=>new Date(Number(v)).toISOString().slice(0,10)} formatter={(v:number)=>[ils(v),"Saved subtotal"]}/>
          <Area type="linear" dataKey="knownGrossCents" name="Saved subtotal" stroke="#3C7686" fill="#8CCEDE" fillOpacity={.35} isAnimationActive={false} dot={rows.length<10}/>
        </AreaChart></ResponsiveContainer>
      </div>
      <details><summary>{tr("Accessible daily sales table")}</summary><div className="mc-scroll"><table><thead><tr>{["Business date","Saved subtotal · ILS","Units","Lines without a saved price"].map(s=><th key={s}>{tr(s)}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.day}><td>{r.day}</td><td>{ils(r.knownGrossCents)}{r.unknownRevenueLines>0&&` · ${tr("Partial")}`}</td><td>{r.units}</td><td>{r.unknownRevenueLines}</td></tr>)}</tbody></table></div></details>
    </>}
  </section>;
}

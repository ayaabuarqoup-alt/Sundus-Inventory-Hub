import type { T } from "./ui";
export function StoreSalesChart({ data, t, ar }: { data: {name:string;value:number}[];t:T;ar:boolean }) {
  const max=Math.max(1,...data.map(d=>d.value)),width=Math.max(420,data.length*100),height=220;
  const fmt=(n:number)=>n.toLocaleString(ar?"ar-PS":"en-GB",{maximumFractionDigits:2});
  return <figure style={{margin:"18px 0"}} aria-label={t("Sales by store. ILS; sent orders only.","المبيعات حسب الفرع. شيكل؛ الطلبات المرسلة فقط.")}>
    <div style={{overflowX:"auto"}}><svg role="img" aria-labelledby="store-sales-title store-sales-desc" viewBox={`0 0 ${width} ${height}`} style={{width:"100%",minWidth:350,height:220}}>
      <title id="store-sales-title">{t("Sales by store · ILS","المبيعات حسب الفرع · شيكل")}</title><desc id="store-sales-desc">{data.map(d=>`${d.name}: ${fmt(d.value)} ILS`).join("، ")}</desc>
      <line x1={50} y1={170} x2={width-10} y2={170} stroke="var(--line)"/>
      <text x={42} y={174} textAnchor="end" fontSize={11} fill="var(--muted)">0</text><text x={42} y={36} textAnchor="end" fontSize={11} fill="var(--muted)">{fmt(max)}</text>
      {data.map((d,i)=>{const step=(width-60)/data.length,x=50+(ar?data.length-1-i:i)*step+step*.22,h=d.value/max*120;return <g key={`${d.name}-${i}`}>
        <rect x={x} y={170-h} width={step*.56} height={h} rx={3} fill="var(--olive)"/>
        <text x={x+step*.28} y={162-h} textAnchor="middle" fontSize={12} fill="var(--ink)">{fmt(d.value)}</text><text x={x+step*.28} y={195} textAnchor="middle" fontSize={12} fill="var(--ink)">{d.name}</text>
      </g>;})}
    </svg></div><figcaption className="muted micro">{t("Selected period · Sent order totals by store · ILS. Imported historical values are estimates at current catalog prices.","الفترة المحددة · قيم الطلبات المرسلة حسب الفرع · شيكل. قيم السجل المستورد تقديرية بأسعار الكتالوج الحالية.")}</figcaption>
  </figure>;
}

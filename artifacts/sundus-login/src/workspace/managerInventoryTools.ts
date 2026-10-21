import type { State } from "./workflow";
export function calendarDay(value: number) {
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}` : "";
}
export function validRange(from: string, to: string) {
  const parse = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && calendarDay(new Date(`${s}T12:00:00`).getTime()) === s;
  return !!(parse(from) && parse(to) && from <= to && (new Date(`${to}T12:00:00`).getTime()-new Date(`${from}T12:00:00`).getTime())/86400000 <= 366);
}
export function salesSummary(state: State, scope: number | undefined, from: string, to: string) {
  const daily = new Map<string,{day:string; units:number; value:number}>();
  const ranking = new Map<number,number>();
  let value = 0, historical = 0, historicalLines = 0;
  if (!validRange(from,to)) return { value, historical, historicalLines, daily: [], ranking: [] };
  for (const r of state.records) {
    const day = calendarDay(r.changed);
    if (r.draft.store !== scope || r.status !== "Sent" || !day || day < from || day > to) continue;
    if (r.historical) { historical += r.total; historicalLines++; continue; }
    const row = daily.get(day) ?? {day, units:0, value:0};
    row.units += Number(r.draft.qty); row.value += r.total; value += r.total;
    daily.set(day,row); ranking.set(r.draft.product,(ranking.get(r.draft.product)??0)+Number(r.draft.qty));
  }
  return { value, historical, historicalLines, daily:[...daily.values()].sort((a,b)=>b.day.localeCompare(a.day)), ranking:[...ranking].sort((a,b)=>b[1]-a[1] || a[0]-b[0]) };
}
export type DraftLine = { quantity: string; notes: string };
export type DraftMode = "morning" | "evening" | "restock";
export type DailyDraft = Record<DraftMode, Record<number,DraftLine>>;
export const emptyDailyDraft = (): DailyDraft => ({morning:{}, evening:{}, restock:{}});
export function draftQuantityValid(value: string, positive = false) { return /^\d{1,6}$/.test(value) && Number(value) >= (positive ? 1 : 0); }
export function updateDailyDraft(draft:DailyDraft, mode:DraftMode, product:number, line:DraftLine):DailyDraft {
  return {...draft,[mode]:{...draft[mode],[product]:{...line}}};
}
export function csvCell(value:string) { return `"${value.replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')}"`; }

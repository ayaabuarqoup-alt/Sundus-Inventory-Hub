import { inventoryFor, type State } from "./workflow";
import { orderKey } from "./branches";

export function showManagerOverview(state: State, actor: string, section: string) {
  return section === "inventory" && state.members?.some(m => m.id === actor && m.role === "store_manager" && m.status === "active") === true;
}
export function managerOverviewMetrics(state: State, scope: number | undefined) {
  const inventory = inventoryFor(state).filter(i => i.store === scope);
  const records = state.records.filter(r => r.draft.store === scope && !r.historical);
  const sent = records.filter(r => r.status === "Sent");
  return {
    sentOrders: new Set(sent.map(orderKey)).size,
    sentUnits: sent.reduce((sum, r) => sum + Number(r.draft.qty), 0),
    cancelled: new Set(records.filter(r => r.status === "Cancelled").map(orderKey)).size,
    physical: inventory.reduce((sum, i) => sum + i.available + i.reserved, 0),
    reserved: inventory.reduce((sum, i) => sum + i.reserved, 0),
    available: inventory.reduce((sum, i) => sum + i.available, 0),
    low: inventory.filter(i => i.available <= 2).length,
    shortage: inventory.filter(i => i.available < 0).length,
  };
}

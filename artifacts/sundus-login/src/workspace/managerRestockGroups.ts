import { incomingOrders } from "./managerOperationsTools";
import type { State } from "./workflow";

export function managerRestockGroups(state: State, scope: number | undefined) {
  const groups = new Map<string, ReturnType<typeof incomingOrders>>();
  for (const line of incomingOrders(state, scope)) {
    const key = line.record.groupId ?? line.record.id;
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  return [...groups].map(([id, lines]) => ({
    id, lines,
    units: lines.reduce((sum, line) => sum + Number(line.record.draft.qty), 0),
    products: new Set(lines.map(line => line.record.draft.product)).size,
    created: Math.min(...lines.map(line => line.record.created)),
    coverage: lines.some(line => line.shortage) ? "restock" as const
      : lines.some(line => !line.known) ? "unknown" as const : "sufficient" as const,
  })).sort((a, b) => (a.coverage === "restock" ? 0 : 1) - (b.coverage === "restock" ? 0 : 1) || b.created - a.created || a.id.localeCompare(b.id));
}

import type { Draft, Reservation } from "./data";
import { membersFor } from "./members";
import { ownerData } from "./ownerLogic";
import { inventoryFor, transition, type State } from "./workflow";
import type { OrderRevision } from "./orderEditing";
export type RequestLine = { product: number; requested: number };
export type Allocation = { product: number; store: number; quantity: number };
export type OrderGroup = {
  revision?: number;
  holdDeadline?: number;
  currentRequested?: RequestLine[];
  edits?: OrderRevision[];
  editBlocked?: boolean;
  originalApproval?: {
    requested: RequestLine[];
    approved: RequestLine[];
    agreement: boolean;
  };
  id: string;
  token: string;
  actor: string;
  city: string;
  requested: RequestLine[];
  approved: RequestLine[];
  agreement: boolean;
  created: number;
};
export type AllocationCommand = {
  kind: "allocate";
  mode?: "Reserved" | "Confirmed";
  actor: string;
  token: string;
  city: string;
  customer: Pick<Draft, "name" | "contact" | "customerId" | "conversation">;
  requested: RequestLine[];
  allocations: Allocation[];
  agreement: boolean;
};
const distances = [
  [3, 52, 38, 22],
  [52, 3, 89, 74],
  [38, 89, 3, 25],
  [22, 74, 25, 3],
];
const cityAliases = [
  ["ramallah", "رام الله"],
  ["nablus", "نابلس"],
  ["hebron", "الخليل"],
  ["bethlehem", "بيت لحم"],
];
export function mockDistances(city: string): number[] | null {
  const input = city.trim().toLowerCase();
  const index = cityAliases.findIndex((names) =>
    names.some((n) => input.includes(n)),
  );
  return index < 0 ? null : distances[index].slice();
}
export function recommendBranches(
  state: State,
  city: string,
  requests: RequestLine[],
) {
  const km = mockDistances(city),
    d = ownerData(state),
    stock = inventoryFor(state);
  if (!km) return [];
  return d.stores
    .filter((s) => s.active && km[s.id] !== undefined)
    .map((s) => ({
      store: s.id,
      km: km[s.id],
      eligible:
        requests.length > 0 &&
        requests.every(
          (r) =>
            r.requested > 0 &&
            (stock.find((i) => i.product === r.product && i.store === s.id)
              ?.available ?? 0) >= r.requested,
        ),
    }))
    .sort((a, b) => a.km - b.km);
}
export function validateAllocation(
  state: State,
  c: AllocationCommand,
): string | undefined {
  if (c.mode !== undefined && c.mode !== "Reserved" && c.mode !== "Confirmed")
    return "allocation";
  if (!c.city.trim() || !c.customer.name.trim() || !c.customer.contact.trim())
    return "customer";
  if (
    !c.requested.length ||
    new Set(c.requested.map((r) => r.product)).size !== c.requested.length
  )
    return "request";
  const d = ownerData(state),
    stock = inventoryFor(state);
  if (
    c.requested.some(
      (r) =>
        !Number.isSafeInteger(r.requested) ||
        r.requested < 1 ||
        !d.products.some(
          (p) =>
            p.id === r.product &&
            p.active &&
            d.categories.some(
              (cat) => cat.active && cat.name[0] === p.category[0],
            ),
        ),
    )
  )
    return "request";
  if (!c.allocations.length) return "allocation";
  const totals = new Map<string, number>(),
    approved = new Map<number, number>();
  for (const a of c.allocations) {
    if (
      !Number.isSafeInteger(a.quantity) ||
      a.quantity <= 0 ||
      !c.requested.some((r) => r.product === a.product) ||
      !d.stores.some((s) => s.id === a.store && s.active)
    )
      return "allocation";
    const key = `${a.product}:${a.store}`;
    totals.set(key, (totals.get(key) ?? 0) + a.quantity);
    approved.set(a.product, (approved.get(a.product) ?? 0) + a.quantity);
  }
  for (const [key, quantity] of totals) {
    const [product, store] = key.split(":").map(Number);
    if (
      quantity >
      (stock.find((i) => i.product === product && i.store === store)
        ?.available ?? 0)
    )
      return "stock";
  }
  if (c.requested.some((r) => (approved.get(r.product) ?? 0) > r.requested))
    return "allocation";
  if (
    c.requested.some((r) => (approved.get(r.product) ?? 0) < r.requested) &&
    c.agreement !== true
  )
    return "agreement";
  return undefined;
}
export function proposeAllocations(
  state: State,
  city: string,
  requested: RequestLine[],
  scope?: number,
) {
  const ranked = recommendBranches(state, city, requested).filter(
    (r) => scope === undefined || r.store === scope,
  );
  if (!ranked.length)
    return {
      known: false,
      allocations: [] as Allocation[],
      shortages: requested.map((r) => ({ ...r })),
    };
  const full = ranked.find((r) => r.eligible);
  const stock = inventoryFor(state);
  const allocations: Allocation[] = [],
    shortages: RequestLine[] = [];
  for (const r of requested) {
    let left = r.requested;
    for (const branch of full ? [full] : ranked) {
      const quantity = Math.min(
        left,
        Math.max(
          0,
          stock.find((i) => i.product === r.product && i.store === branch.store)
            ?.available ?? 0,
        ),
      );
      if (quantity > 0)
        allocations.push({ product: r.product, store: branch.store, quantity });
      left -= quantity;
      if (left <= 0) break;
    }
    if (left > 0) shortages.push({ product: r.product, requested: left });
  }
  return { known: true, allocations, shortages };
}
export function createAllocatedOrder(
  state: State,
  c: AllocationCommand,
  now: number,
): { state: State; error?: string; record?: Reservation } {
  const member = membersFor(state).find(
    (m) => m.id === c.actor && m.status === "active",
  );
  if (
    !member ||
    !["owner", "online_lead", "online_agent"].includes(member.role)
  )
    return { state, error: "permission" };
  const duplicate = state.groups?.find((g) => g.token === c.token);
  if (duplicate)
    return duplicate.actor === c.actor
      ? { state, record: state.records.find((r) => r.groupId === duplicate.id) }
      : { state, error: "permission" };
  const error = validateAllocation(state, c);
  if (error) return { state, error };
  const allocations = new Map<string, Allocation>();
  c.allocations.forEach((a) => {
    const key = `${a.product}:${a.store}`;
    allocations.set(key, {
      ...a,
      quantity: (allocations.get(key)?.quantity ?? 0) + a.quantity,
    });
  });
  let next = state;
  const groupId = `SO-${now.toString(36).toUpperCase()}-${(state.groups?.length ?? 0) + 1}`,
    ids: string[] = [];
  for (const a of allocations.values()) {
    const result = transition(
      next,
      {
        kind: "create",
        actor: c.actor,
        token: `allocation:${c.token}:${a.product}:${a.store}`,
        draft: {
          ...c.customer,
          city: c.city.trim(),
          product: a.product,
          store: a.store,
          qty: String(a.quantity),
        },
      },
      now,
    );
    if (result.error || !result.record)
      return { state, error: result.error ?? "allocation" };
    // A child token must not refer to an unrelated pre-existing reservation.
    if (state.records.some((r) => r.id === result.record!.id))
      return { state, error: "duplicate" };
    next = result.state;
    ids.push(result.record.id);
  }
  const group: OrderGroup = {
    id: groupId,
    token: c.token,
    actor: c.actor,
    city: c.city.trim(),
    requested: c.requested.map((r) => ({ ...r })),
    approved: c.requested.map((r) => ({
      product: r.product,
      requested: [...allocations.values()]
        .filter((a) => a.product === r.product)
        .reduce((n, a) => n + a.quantity, 0),
    })),
    agreement: c.agreement,
    created: now,
  };
  next = {
    ...next,
    groups: [...(next.groups ?? []), group],
    records: next.records.map((r) =>
      ids.includes(r.id)
        ? { ...r, groupId, portionId: `${groupId}-B${r.draft.store + 1}` }
        : r,
    ),
    activities: next.activities.map((e) =>
      ids.includes(e.ref)
        ? {
            ...e,
            groupId,
            reason: group.requested.some(
              (r) =>
                (group.approved.find((a) => a.product === r.product)
                  ?.requested ?? 0) < r.requested,
            )
              ? "customer-approved-partial"
              : "customer-requested-full",
          }
        : e,
    ),
  };
  if (c.mode === "Confirmed") {
    // Use the same transition and audit path, on the unpublished transaction.
    // Any failure rolls back every line, group and audit entry.
    for (const id of ids) {
      const result = transition(
        next,
        { kind: "act", actor: c.actor, id, action: "confirmed" },
        now,
      );
      if (result.error) return { state, error: result.error };
      next = result.state;
    }
  }
  return {
    state: next,
    record: next.records.find((r) => r.groupId === groupId),
  };
}

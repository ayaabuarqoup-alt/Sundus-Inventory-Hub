import { membersFor } from "./members";
import { ownerData, type OwnerCommand } from "./ownerLogic";
import type { State, Command } from "./workflow";
import type { Reservation } from "./data";
export function branchMember(state: State, actor: string) {
  return membersFor(state).find(
    (m) =>
      m.id === actor &&
      m.status === "active" &&
      ["store_manager", "store_staff"].includes(m.role),
  );
}
export function mayOperateBranch(state: State, actor: string, store: number) {
  const m = membersFor(state).find(
    (m) => m.id === actor && m.status === "active",
  );
  return (
    !!m &&
    (m.role === "owner" ||
      (["store_manager", "store_staff"].includes(m.role) && m.store === store))
  );
}
export function mayManageBranchCommand(state: State, c: OwnerCommand) {
  const m = branchMember(state, c.actor);
  if (!m || m.store === undefined) return false;
  if (c.action === "movement")
    return m.role === "store_manager" && c.store === m.store;
  if (c.action === "keep")
    return state.records.some(
      (r) => r.id === c.id && r.draft.store === m.store,
    );
  if (c.action === "user") {
    const old = membersFor(state).find((u) => u.id === c.member.id);
    return (
      m.role === "store_manager" &&
      c.member.id !== m.id &&
      c.member.role === "store_staff" &&
      c.member.store === m.store &&
      (!old || (old.role === "store_staff" && old.store === m.store))
    );
  }
  return false;
}
// Projection for rendering only. Mutations always receive the full canonical state.
export function scopedState(
  state: State,
  actor: string,
  requested?: number,
): State {
  const member = membersFor(state).find(
    (m) => m.id === actor && m.status === "active",
  );
  const scope =
    member?.role === "owner" ? requested : branchMember(state, actor)?.store;
  if (member?.role === "owner" && scope === undefined) return state;
  if (scope === undefined)
    return {
      ...state,
      baseline: [],
      records: [],
      activities: [],
      members: [],
      groups: [],
      owner: { ...ownerData(state), movements: [] },
    };
  const records = state.records.filter((r) => r.draft.store === scope),
    ids = new Set(records.map((r) => r.actorId));
  ids.add(actor);
  const d = ownerData(state);
  return {
    ...state,
    baseline: state.baseline.filter((i) => i.store === scope),
    records,
    activities: state.activities.filter((e) => e.store === scope),
    members: membersFor(state).filter(
      (m) =>
        (m.store === scope && m.role.startsWith("store_")) || ids.has(m.id),
    ),
    groups: state.groups
      ?.filter((g) => records.some((r) => r.groupId === g.id))
      .map((g) => ({
        ...g,
        requested: [],
        approved: [],
        currentRequested: [],
        originalApproval: undefined,
        edits: undefined,
        editBlocked: state.records.some(
          (r) =>
            r.groupId === g.id &&
            !["Reserved", "Confirmed", "Preparing"].includes(r.status),
        ),
      })),
    owner: { ...d, movements: d.movements.filter((m) => m.store === scope) },
  };
}
export function commandInScope(state: State, c: Command, scope: number) {
  if (c.kind === "editOrder")
    return c.scope === scope && c.allocations.every((a) => a.store === scope);
  if (c.kind === "act")
    return state.records.some((r) => r.id === c.id && r.draft.store === scope);
  if (c.kind === "owner") {
    if (c.action === "movement") return c.store === scope;
    if (c.action === "keep")
      return state.records.some(
        (r) => r.id === c.id && r.draft.store === scope,
      );
    if (c.action === "user") {
      const old = membersFor(state).find((m) => m.id === c.member.id);
      return (
        c.member.store === scope &&
        c.member.role.startsWith("store_") &&
        (!old || (old.store === scope && old.role.startsWith("store_")))
      );
    }
  }
  return false;
}
export const orderKey = (r: Reservation) => r.groupId ?? r.id;
export const uniqueOrderCount = (records: Reservation[]) =>
  new Set(records.map(orderKey)).size;
export function aggregateStatus(
  records: Reservation[],
): Reservation["status"] | "Mixed" {
  const statuses = new Set(records.map((r) => r.status));
  return statuses.size === 1 ? records[0].status : "Mixed";
}
export function orderTotals(records: Reservation[]) {
  return {
    orders: uniqueOrderCount(records),
    lines: records.length,
    revenue: records
      .filter((r) => r.status === "Sent")
      .reduce((n, r) => n + r.total, 0),
  };
}
export function orderStatuses(records: Reservation[]) {
  return [...new Set(records.map(orderKey))].map((id) => ({
    id,
    status: aggregateStatus(records.filter((r) => orderKey(r) === id)),
  }));
}

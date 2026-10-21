import type { Reservation } from "./data";
import { membersFor } from "./members";
import { ownerData } from "./ownerLogic";
import {
  validateAllocation,
  type AllocationCommand,
  type OrderGroup,
  type RequestLine,
} from "./allocations";
import type { State } from "./workflow";
export type EditOrderCommand = Omit<AllocationCommand, "kind" | "mode"> & {
  kind: "editOrder";
  id: string;
  version: string;
  scope?: number;
};
export type OrderRevision = {
  token: string;
  actor: string;
  time: number;
  agreement: boolean;
  requested: RequestLine[];
  before: Reservation[];
  after: Reservation[];
};
export const orderLines = (s: State, id: string) =>
  s.records.filter((r) => (r.groupId ?? r.id) === id);
export const sumRequests = (lines: Reservation[]): RequestLine[] =>
  Array.from(
    lines.reduce(
      (m, r) =>
        m.set(
          r.draft.product,
          (m.get(r.draft.product) ?? 0) + Number(r.draft.qty),
        ),
      new Map<number, number>(),
    ),
    ([product, requested]) => ({ product, requested }),
  );
export function editScope(s: State, actor: string, scope?: number) {
  const m = membersFor(s).find((m) => m.id === actor && m.status === "active");
  return m?.role === "store_manager" ? m.store : scope;
}
export function editableLines(
  s: State,
  id: string,
  actor: string,
  scope?: number,
) {
  const branch = editScope(s, actor, scope);
  return orderLines(s, id).filter(
    (r) => branch === undefined || r.draft.store === branch,
  );
}
export function canEditOrder(
  s: State,
  id: string,
  actor: string,
  scope?: number,
) {
  const m = membersFor(s).find((m) => m.id === actor && m.status === "active"),
    all = orderLines(s, id),
    lines = editableLines(s, id, actor, scope);
  if (
    !m ||
    !lines.length ||
    s.groups?.find((g) => g.id === id)?.editBlocked ||
    all.some((r) => r.historical || !["Reserved", "Confirmed", "Preparing"].includes(r.status))
  )
    return false;
  if (m.role === "owner") return true;
  if (m.role === "store_manager")
    return (
      m.store !== undefined && lines.every((r) => r.draft.store === m.store)
    );
  if (m.role === "online_agent") return all.every((r) => r.actorId === actor);
  return (
    m.role === "online_lead" &&
    all.every((r) =>
      membersFor(s).some((a) => a.id === r.actorId && a.team === m.team),
    )
  );
}
export function editVersion(
  s: State,
  id: string,
  actor: string,
  scope?: number,
) {
  return JSON.stringify([
    s.groups?.find((g) => g.id === id)?.revision ?? 0,
    editableLines(s, id, actor, scope),
  ]);
}
export function creditedState(
  s: State,
  id: string,
  actor: string,
  scope?: number,
): State {
  const ids = new Set(editableLines(s, id, actor, scope).map((r) => r.id));
  return { ...s, records: s.records.filter((r) => !ids.has(r.id)) };
}
export function editOrder(
  s: State,
  c: EditOrderCommand,
  now: number,
): { state: State; error?: string; record?: Reservation } {
  if (!canEditOrder(s, c.id, c.actor, c.scope))
    return { state: s, error: "permission" };
  const existing = s.groups?.find((g) => g.id === c.id);
  const prior = s.groups
    ?.flatMap((g) => g.edits ?? [])
    .find((e) => e.token === c.token);
  if (prior)
    return prior.actor === c.actor && existing?.edits?.includes(prior)
      ? { state: s, record: orderLines(s, c.id)[0] }
      : { state: s, error: "permission" };
  if (c.version !== editVersion(s, c.id, c.actor, c.scope))
    return { state: s, error: "stale" };
  const scope = editScope(s, c.actor, c.scope),
    all = orderLines(s, c.id),
    old = editableLines(s, c.id, c.actor, c.scope);
  if (scope !== undefined && c.allocations.some((a) => a.store !== scope))
    return { state: s, error: "permission" };
  const credit = creditedState(s, c.id, c.actor, c.scope);
  const error = validateAllocation(credit, { ...c, kind: "allocate" });
  if (error) return { state: s, error };
  const combined = new Map<
    string,
    { product: number; store: number; quantity: number }
  >();
  c.allocations.forEach((a) => {
    const key = `${a.product}:${a.store}`;
    combined.set(key, {
      ...a,
      quantity: (combined.get(key)?.quantity ?? 0) + a.quantity,
    });
  });
  const approved = new Map<number, number>();
  for (const a of combined.values())
    approved.set(a.product, (approved.get(a.product) ?? 0) + a.quantity);
  const previous = sumRequests(old);
  const changed =
    previous.some((r) => approved.get(r.product) !== r.requested) ||
    [...approved.keys()].some((p) => !previous.some((r) => r.product === p));
  if (changed && old.some((r) => r.status !== "Reserved") && !c.agreement)
    return { state: s, error: "agreement" };
  const revision = (existing?.revision ?? 0) + 1,
    d = ownerData(s);
  const reserved = all.filter((r) => r.status === "Reserved");
  const deadline =
    existing?.holdDeadline ??
    Math.min(...(reserved.length ? reserved : all).map((r) => r.expires));
  const after = [...combined.values()].map((a, i): Reservation => {
    const match = old.find(
      (r) => r.draft.product === a.product && r.draft.store === a.store,
    );
    const base = match ?? old[0];
    const unchanged = match && Number(match.draft.qty) === a.quantity;
    return {
      ...base,
      id: match?.id ?? `${c.id}-E${revision}-${i}`,
      token: match?.token ?? `edit:${c.token}:${i}`,
      groupId: c.id,
      portionId: `${c.id}-B${a.store + 1}`,
      draft: {
        ...base.draft,
        ...c.customer,
        city: c.city.trim(),
        product: a.product,
        store: a.store,
        qty: String(a.quantity),
      },
      status: match
        ? match.status === "Preparing" && !unchanged
          ? "Confirmed"
          : match.status
        : old.every((r) => r.status === "Reserved")
          ? "Reserved"
          : "Confirmed",
      expires: match?.expires ?? deadline,
      changed: unchanged ? base.changed : now,
      total:
        a.quantity *
        (match
          ? match.total / Number(match.draft.qty)
          : d.products[a.product].price),
    };
  });
  if (after.some((r) => r.status === "Reserved" && r.expires <= now))
    return { state: s, error: "stale" };
  const oldIds = new Set(old.map((r) => r.id)),
    remaining = all.filter((r) => !oldIds.has(r.id)),
    merged = [...remaining, ...after];
  const scopedRequests = new Map(
    (existing?.currentRequested ?? existing?.requested ?? sumRequests(all)).map(
      (r) => [r.product, r.requested],
    ),
  );
  for (const r of [...c.requested, ...sumRequests(merged)])
    scopedRequests.set(
      r.product,
      Math.max(scopedRequests.get(r.product) ?? 0, r.requested),
    );
  const entry: OrderRevision = {
    token: c.token,
    actor: c.actor,
    time: now,
    agreement: c.agreement,
    requested: c.requested.map((r) => ({ ...r })),
    before: old,
    after,
  };
  const group: OrderGroup = {
    ...(existing ?? {
      id: c.id,
      token: `legacy:${c.id}`,
      actor: old[0].actorId,
      city: old[0].draft.city ?? "",
      requested: sumRequests(all),
      approved: sumRequests(all),
      agreement: false,
      created: old[0].created,
    }),
    originalApproval: existing?.originalApproval ?? {
      requested: existing?.requested ?? sumRequests(all),
      approved: existing?.approved ?? sumRequests(all),
      agreement: existing?.agreement ?? false,
    },
    city:
      scope === undefined ? c.city.trim() : (existing?.city ?? c.city.trim()),
    approved: sumRequests(merged),
    currentRequested:
      scope === undefined
        ? c.requested.map((r) => ({ ...r }))
        : Array.from(scopedRequests, ([product, requested]) => ({
            product,
            requested,
          })),
    agreement: c.agreement || existing?.agreement === true,
    revision,
    holdDeadline: deadline,
    edits: [...(existing?.edits ?? []), entry],
  };
  const actor = membersFor(s).find((m) => m.id === c.actor)!;
  return {
    state: {
      ...s,
      groups: [...(s.groups ?? []).filter((g) => g.id !== c.id), group],
      records: [...s.records.filter((r) => !oldIds.has(r.id)), ...after],
      activities: [
        ...s.activities,
        ...[...new Set([...old, ...after].map((r) => r.draft.store))].map(
          (store) => ({
            id: `edit-${c.token}-${store}`,
            ref:
              after.find((r) => r.draft.store === store)?.id ??
              old.find((r) => r.draft.store === store)!.id,
            groupId: c.id,
            action: "owner" as const,
            user: c.actor,
            actorRole: actor.role,
            actorName: [...actor.name],
            time: now,
            store,
            before: old.filter((r) => r.draft.store === store),
            after: after.filter((r) => r.draft.store === store),
            description: [
              "Order edited; changed preparation lines need review.",
              "تم تعديل الطلب؛ أسطر التجهيز المعدّلة تتطلب مراجعة.",
            ] as [string, string],
          }),
        ),
      ],
    },
    record: after[0],
  };
}

import {
  activeActors,
  manageMember,
  membersFor,
  seedMembers,
  type Member,
  type MemberAction,
  type MemberCommand,
} from "./members";
import { editOrder, type EditOrderCommand } from "./orderEditing";
import {
  ownerData,
  ownerTransition,
  type OwnerData,
  type OwnerCommand,
} from "./ownerLogic";
import {
  createAllocatedOrder,
  type AllocationCommand,
  type OrderGroup,
} from "./allocations";
import { branchMember, mayOperateBranch } from "./branches";
import {
  initialInventory,
  validQuantity,
  type Draft,
  type Inventory,
  type Reservation,
  type Status,
} from "./data";

export const HOUR = 3600000;
export const actors = [
  {
    id: "agent-lina",
    name: ["Lina Nasser · fictional", "لينا ناصر · وهمية"],
    role: "agent",
  },
  {
    id: "agent-omar",
    name: ["Omar Khalil · fictional", "عمر خليل · وهمي"],
    role: "agent",
  },
  {
    id: "lead-dalia",
    name: ["Dalia Salim · fictional", "داليا سليم · وهمية"],
    role: "lead",
  },
] as const;
export type Action =
  | "created"
  | "confirmed"
  | "extended"
  | "cancelled"
  | "preparing"
  | "sent"
  | "expired";
export type Activity = {
  groupId?: string;
  id: string;
  ref: string;
  action: Action | MemberAction | "owner";
  actorRole?: string;
  store?: number;
  product?: number;
  before?: unknown;
  after?: unknown;
  actorName?: string[];
  affectedName?: string[];
  description?: [string, string];
  user: string;
  time: number;
  reason?: string;
};
export type State = {
  groups?: OrderGroup[];
  owner?: OwnerData;
  members?: Member[];
  baseline: Inventory[];
  records: Reservation[];
  activities: Activity[];
};
export type Command =
  | EditOrderCommand
  | AllocationCommand
  | OwnerCommand
  | MemberCommand
  | { kind: "tick" }
  | { kind: "create"; actor: string; draft: Draft; token: string }
  | {
      kind: "act";
      actor: string;
      id: string;
      action: Exclude<Action, "created" | "expired">;
      reason?: string;
    };
export const canManage = (actor: string, r: Reservation) =>
  actors.some(
    (a) => a.id === actor && (a.role === "lead" || r.actorId === actor),
  );
export function eligible(r: Reservation, action: Action, now: number) {
  if (r.historical) return false;
  if (action === "confirmed" || action === "extended")
    return r.status === "Reserved" && r.expires > now;
  if (action === "cancelled")
    return ["Reserved", "Confirmed", "Preparing"].includes(r.status);
  if (action === "preparing") return r.status === "Confirmed";
  if (action === "sent") return r.status === "Preparing";
  return false;
}
function event(
  state: State,
  r: Reservation,
  action: Action,
  user: string,
  time: number,
  reason?: string,
  previous?: unknown,
): State {
  return {
    ...state,
    activities: [
      ...state.activities,
      {
        id: `event-${state.activities.length + 1}`,
        ref: r.id,
        groupId: r.groupId,
        action,
        user,
        time,
        reason,
        actorName: membersFor(state)
          .find((m) => m.id === user)
          ?.name.slice(),
        actorRole:
          membersFor(state).find((m) => m.id === user)?.role ?? "system",
        store: r.draft.store,
        product: r.draft.product,
        before: previous ?? null,
        after: action === "extended" ? r.expires : r.status,
      },
    ],
  };
}
export function reconcile(state: State, now: number): State {
  let next = state;
  for (const r of state.records) {
    if (r.status === "Reserved" && r.expires <= now) {
      const expired: Reservation = {
        ...r,
        status: "Expired",
        changed: r.expires,
      };
      next = {
        ...next,
        records: next.records.map((item) =>
          item.id === r.id ? expired : item,
        ),
      };
      next = event(
        next,
        expired,
        "expired",
        "system",
        r.expires,
        undefined,
        r.status,
      );
    }
  }
  return next;
}
// Inventory is a projection, never an incremental release. Sent consumes units.
export function inventoryFor(state: State): Inventory[] {
  return state.baseline.map((item) => {
    const relevant = state.records.filter(
      (r) => !r.historical && r.draft.product === item.product && r.draft.store === item.store,
    );
    const held = relevant
      .filter((r) => ["Reserved", "Confirmed", "Preparing"].includes(r.status))
      .reduce((sum, r) => sum + Number(r.draft.qty), 0);
    const sent = relevant
      .filter((r) => r.status === "Sent")
      .reduce((sum, r) => sum + Number(r.draft.qty), 0);
    const transferHeld = item.transferHeld ?? 0;
    return { ...item, available: item.available - held - sent - transferHeld, reserved: held + transferHeld };
  });
}
export function transition(
  input: State,
  command: Command,
  now: number,
): { state: State; error?: string; record?: Reservation } {
  let state = reconcile(input, now);
  if (command.kind === "tick") return { state };
  if (command.kind === "allocate")
    return createAllocatedOrder(state, command, now);
  if (command.kind === "editOrder") return editOrder(state, command, now);
  if (command.kind === "owner") return ownerTransition(state, command, now);
  if (command.kind === "member") return manageMember(state, command, now);
  const member = activeActors(membersFor(state)).find(
    (a) => a.id === command.actor,
  );
  if (!member) return { state, error: "permission" };
  if (command.kind === "create") {
    if (!["online_agent", "online_lead", "owner"].includes(member.role))
      return { state, error: "permission" };
    const duplicate = state.records.find((r) => r.token === command.token);
    if (duplicate)
      return duplicate.actorId === command.actor
        ? { state, record: duplicate }
        : { state, error: "permission" };
    const { draft } = command;
    const catalog = ownerData(state);
    const product = catalog.products.find((p) => p.id === draft.product);
    if (
      !product?.active ||
      !catalog.stores.some((s) => s.id === draft.store && s.active) ||
      !catalog.categories.some(
        (c) => c.name[0] === product.category[0] && c.active,
      )
    )
      return { state, error: "inactive" };
    const stock = inventoryFor(state).find(
      (i) => i.product === draft.product && i.store === draft.store,
    );
    if (!stock || !validQuantity(draft.qty, stock.available))
      return { state, error: "quantity" };
    if (!draft.name.trim() || !draft.contact.trim())
      return { state, error: "customer" };
    const record: Reservation = {
      id: `SS-${now.toString(36).toUpperCase()}-${state.records.length + 1}`,
      draft,
      actorId: command.actor,
      status: "Reserved",
      created: now,
      changed: now,
      expires: now + catalog.duration * HOUR,
      total: product.price * Number(draft.qty),
      token: command.token,
    };
    state = event(
      { ...state, records: [...state.records, record] },
      record,
      "created",
      command.actor,
      now,
    );
    return { state, record };
  }
  const r = state.records.find((item) => item.id === command.id);
  const branch = branchMember(state, command.actor);
  if (
    !r ||
    (branch
      ? !mayOperateBranch(state, command.actor, r.draft.store)
      : !(
          member.role === "owner" ||
          r.actorId === member.id ||
          (member.role === "online_lead" &&
            membersFor(state).some(
              (m) => m.id === r.actorId && m.team === member.team,
            ))
        ))
  )
    return { state, error: "permission" };
  if (
    branch &&
    branch.role === "store_staff" &&
    !["preparing", "sent", "cancelled"].includes(command.action)
  )
    return { state, error: "permission" };
  if (r.groupId && command.action === "confirmed") {
    const group = state.groups?.find((g) => g.id === r.groupId);
    if (
      !group ||
      (!group.agreement &&
        group.requested.some(
          (req) =>
            (group.approved.find((a) => a.product === req.product)?.requested ??
              0) < req.requested,
        ))
    )
      return { state, error: "agreement" };
  }
  if (!eligible(r, command.action, now)) return { state, error: "transition" };
  if (command.action === "sent") {
    const item = inventoryFor(state).find(
      (i) => i.product === r.draft.product && i.store === r.draft.store,
    );
    if (!item || item.available + item.reserved < Number(r.draft.qty))
      return { state, error: "shortage" };
  }
  const reason = command.reason?.trim();
  if (["extended", "cancelled"].includes(command.action) && !reason)
    return { state, error: "reason" };
  const status: Partial<Record<Action, Status>> = {
    confirmed: "Confirmed",
    cancelled: "Cancelled",
    preparing: "Preparing",
    sent: "Sent",
  };
  const record: Reservation =
    command.action === "extended"
      ? { ...r, expires: r.expires + 6 * HOUR }
      : { ...r, status: status[command.action]!, changed: now };
  state = event(
    {
      ...state,
      records: state.records.map((item) => (item.id === r.id ? record : item)),
    },
    record,
    command.action,
    command.actor,
    now,
    reason,
    command.action === "extended" ? r.expires : r.status,
  );
  return { state, record };
}
export function seed(now: number): State {
  let state: State = {
    baseline: initialInventory().map((i) => ({
      ...i,
      available: i.available + i.reserved,
      reserved: 0,
    })),
    records: [],
    activities: [],
    members: seedMembers(now),
  };
  const statuses: Status[] = [
    "Reserved",
    "Reserved",
    "Confirmed",
    "Preparing",
    "Sent",
    "Cancelled",
    "Expired",
  ];
  statuses.forEach((status, index) => {
    const created = now - (index === 0 ? 5.5 : 8) * HOUR;
    const actor = actors[index % 3].id;
    const draft: Draft = {
      product: index,
      store: 0,
      qty: "1",
      customerId: `c${(index % 3) + 1}`,
      name: `Demo customer ${String.fromCharCode(65 + (index % 3))}`,
      contact: "customer@example.invalid",
      conversation: index % 2 ? "WhatsApp · WA-018" : "Instagram · IG-021",
    };
    const result = transition(
      state,
      { kind: "create", actor, draft, token: `seed-${index}` },
      created,
    );
    state = result.state;
    const id = result.record!.id;
    const act = (
      action: Exclude<Action, "created" | "expired">,
      time: number,
      reason?: string,
    ) => {
      state = transition(
        state,
        { kind: "act", actor, id, action, reason },
        time,
      ).state;
    };
    if (index === 1) act("extended", created + HOUR, "seed-extension");
    if (["Confirmed", "Preparing", "Sent"].includes(status))
      act("confirmed", created + HOUR);
    if (["Preparing", "Sent"].includes(status))
      act("preparing", created + 2 * HOUR);
    if (status === "Sent") act("sent", created + 3 * HOUR);
    if (status === "Cancelled")
      act("cancelled", created + HOUR, "seed-cancellation");
  });
  return reconcile(state, now);
}

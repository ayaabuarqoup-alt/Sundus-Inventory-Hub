import { test } from "node:test";
import assert from "node:assert/strict";
import {
  seed,
  transition,
  inventoryFor,
  reconcile,
  HOUR,
  type State,
} from "./workflow";
import {
  ownerData,
  type OwnerCommand,
  filterReportRows,
  csvText,
} from "./ownerLogic";
import { membersFor, activeActors } from "./members";
import {
  scopedState,
  commandInScope,
  orderTotals,
  orderStatuses,
  aggregateStatus,
  uniqueOrderCount,
} from "./branches";
import {
  mockDistances,
  recommendBranches,
  validateAllocation,
  type AllocationCommand,
} from "./allocations";
const now = 1750000000000;
const owner = "owner-salma",
  manager = "store-hala",
  staff = "store-sami",
  agent = "agent-lina";
let serial = 0;
function command(patch: Partial<AllocationCommand> = {}): AllocationCommand {
  return {
    kind: "allocate",
    actor: agent,
    token: `group-${serial++}`,
    city: "Ramallah",
    customer: {
      name: "Demo customer",
      contact: "demo@example.invalid",
      customerId: "",
      conversation: "",
    },
    requested: [
      { product: 0, requested: 3 },
      { product: 1, requested: 2 },
    ],
    allocations: [
      { product: 0, store: 0, quantity: 1 },
      { product: 0, store: 1, quantity: 2 },
      { product: 1, store: 1, quantity: 2 },
    ],
    agreement: false,
    ...patch,
  };
}
function move(s: State, actor: string, store: number, quantity = 1) {
  const i = inventoryFor(s).find((i) => i.product === 0 && i.store === store)!;
  return transition(
    s,
    {
      kind: "owner",
      actor,
      token: `movement-${serial++}`,
      action: "movement",
      store,
      product: 0,
      movement: "increase",
      quantity,
      expected: i.available + i.reserved,
      reason: "Delivery",
    },
    now,
  );
}
function allocated() {
  const s = seed(now),
    c = command(),
    result = transition(s, c, now);
  assert.equal(result.error, undefined);
  return { s: result.state, c, group: result.state.groups!.at(-1)! };
}
test("all four branches have assigned managers and staff in the demo role selector", () => {
  const s = seed(now),
    members = activeActors(membersFor(s));
  for (let store = 0; store < 4; store++)
    for (const role of ["store_manager", "store_staff"])
      assert.ok(members.some((m) => m.store === store && m.role === role));
  assert.ok(
    members
      .filter((m) => m.role.startsWith("online_"))
      .every((m) => m.team === "online-a" && m.store === undefined),
  );
});
test("stock movements stay independent by branch; only own manager or Owner may change inventory", () => {
  const initial = seed(now),
    before = inventoryFor(initial);
  const result = move(initial, manager, 0, 3);
  assert.equal(result.error, undefined);
  assert.equal(
    inventoryFor(result.state)[0].available,
    before[0].available + 3,
  );
  assert.deepEqual(
    inventoryFor(result.state).filter((i) => i.store !== 0),
    before.filter((i) => i.store !== 0),
  );
  assert.equal(ownerData(result.state).movements[0].store, 0);
  for (const actor of [manager, staff, agent, "lead-dalia"])
    assert.equal(move(initial, actor, 1).error, "permission");
  assert.equal(move(initial, staff, 0).error, "permission");
  assert.equal(move(initial, "branch-manager-1", 1).error, undefined);
  assert.equal(move(initial, owner, 3).error, undefined);
});
test("branch projections cannot expose another branch, even with a forged requested scope", () => {
  const { s } = allocated();
  const view = scopedState(s, manager, 1);
  assert.ok(view.baseline.every((i) => i.store === 0));
  assert.ok(view.records.every((r) => r.draft.store === 0));
  assert.ok(view.activities.every((e) => e.store === 0));
  assert.ok(
    membersFor(view)
      .filter((m) => m.role.startsWith("store_"))
      .every((m) => m.store === 0),
  );
  assert.equal(scopedState(s, "unknown", 0).records.length, 0);
  assert.equal(scopedState(s, owner).records.length, s.records.length);
  assert.ok(scopedState(s, owner, 1).records.every((r) => r.draft.store === 1));
  const mixed = move(move(s, owner, 0).state, owner, 1).state;
  assert.ok(
    ownerData(scopedState(mixed, staff, 2)).movements.every(
      (m) => m.store === 0,
    ),
  );
});
test("manager can create/edit/disable only their staff; escalation and cross-branch reassignment rejected", () => {
  const s = seed(now),
    template = membersFor(s).find((m) => m.id === staff)!;
  const c: OwnerCommand = {
    kind: "owner",
    actor: manager,
    token: "staff-create",
    action: "user",
    reason: "Local demo",
    member: {
      ...template,
      id: "local-new",
      name: ["New staff", "موظف جديد"],
      email: "local-new@example.invalid",
    },
  };
  const created = transition(s, c, now);
  assert.equal(created.error, undefined);
  assert.equal(
    membersFor(created.state).find((m) => m.id === "local-new")?.store,
    0,
  );
  assert.equal(
    transition(created.state, c, now).state.members?.length,
    created.state.members?.length,
  );
  for (const role of [
    "owner",
    "online_lead",
    "online_agent",
    "store_manager",
  ] as const)
    assert.equal(
      transition(s, { ...c, member: { ...c.member, role } }, now).error,
      "permission",
    );
  assert.equal(
    transition(s, { ...c, member: { ...c.member, store: 1 } }, now).error,
    "permission",
  );
  for (const id of [manager, "branch-staff-1", "owner-karim", agent])
    assert.equal(
      transition(s, { ...c, member: { ...c.member, id } }, now).error,
      "permission",
    );
  assert.equal(transition(s, { ...c, actor: staff }, now).error, "permission");
  const disabled = transition(
    s,
    {
      ...c,
      token: "disable-own-staff",
      member: { ...template, status: "inactive" },
    },
    now,
  );
  assert.equal(disabled.error, undefined);
  assert.deepEqual(disabled.state.records, s.records);
  assert.equal(disabled.state.activities.at(-1)?.actorRole, "store_manager");
});
test("manager and staff cannot access shared catalog/settings; scoped Owner commands cannot escape selected branch", () => {
  const s = seed(now),
    d = ownerData(s);
  for (const actor of [manager, staff]) {
    const base = {
      kind: "owner" as const,
      actor,
      reason: "Attempt",
      token: "forbidden",
    };
    for (const c of [
      { ...base, action: "settings", duration: 12, notifications: false },
      {
        ...base,
        action: "product",
        product: { ...d.products[0], active: false },
      },
      { ...base, action: "store", store: { ...d.stores[0], active: false } },
      {
        ...base,
        action: "category",
        category: { ...d.categories[0], active: false },
      },
    ] as OwnerCommand[])
      assert.equal(transition(s, c, now).error, "permission");
  }
  const cross = s.records[0];
  assert.equal(
    commandInScope(
      s,
      { kind: "act", actor: owner, id: cross.id, action: "confirmed" },
      1,
    ),
    false,
  );
  assert.equal(
    commandInScope(
      s,
      { kind: "act", actor: owner, id: cross.id, action: "confirmed" },
      0,
    ),
    true,
  );
  assert.equal(
    commandInScope(
      s,
      {
        kind: "owner",
        actor: owner,
        token: "s",
        reason: "x",
        action: "settings",
        duration: 7,
        notifications: true,
      },
      0,
    ),
    false,
  );
});
test("atomic multi-product/multi-branch allocation uses existing reservation records and group identifiers", () => {
  const initial = seed(now),
    c = command(),
    before = inventoryFor(initial),
    result = transition(initial, c, now);
  assert.equal(result.error, undefined);
  const group = result.state.groups![0],
    lines = result.state.records.filter((r) => r.groupId === group.id);
  assert.equal(lines.length, 3);
  assert.equal(uniqueOrderCount(lines), 1);
  assert.equal(new Set(lines.map((r) => r.portionId)).size, 2);
  assert.ok(
    lines.every(
      (r) =>
        r.status === "Reserved" &&
        r.expires === now + 6 * HOUR &&
        r.actorId === agent,
    ),
  );
  assert.deepEqual(group.requested, c.requested);
  assert.deepEqual(group.approved, c.requested);
  for (const a of c.allocations) {
    const prev = before.find(
      (i) => i.product === a.product && i.store === a.store,
    )!;
    const next = inventoryFor(result.state).find(
      (i) => i.product === a.product && i.store === a.store,
    )!;
    assert.equal(next.available, prev.available - a.quantity);
    assert.equal(next.reserved, prev.reserved + a.quantity);
  }
  assert.ok(
    result.state.activities
      .slice(-3)
      .every((e) => e.groupId === group.id && e.store !== undefined),
  );
});
test("aggregate validation rejects duplicate-allocation oversell and commits no portion on any conflict", () => {
  const s = seed(now),
    available = inventoryFor(s).find(
      (i) => i.product === 0 && i.store === 1,
    )!.available;
  const c = command({
    requested: [{ product: 0, requested: available + 1 }],
    allocations: [
      { product: 0, store: 1, quantity: available },
      { product: 0, store: 1, quantity: 1 },
    ],
  });
  const result = transition(s, c, now);
  assert.equal(result.error, "stock");
  assert.deepEqual(result.state, s);
  const conflict = command({
    allocations: [
      { product: 0, store: 0, quantity: 1 },
      { product: 0, store: 1, quantity: 2 },
      { product: 1, store: 1, quantity: 999 },
    ],
  });
  assert.deepEqual(transition(s, conflict, now).state, s);
  const merged = transition(
    s,
    command({
      requested: [{ product: 0, requested: 2 }],
      allocations: [
        { product: 0, store: 1, quantity: 1 },
        { product: 0, store: 1, quantity: 1 },
      ],
    }),
    now,
  );
  assert.equal(merged.error, undefined);
  assert.equal(merged.state.records.filter((r) => r.groupId).length, 1);
  assert.equal(merged.record?.draft.qty, "2");
});
test("partial allocation cannot reserve before explicit agreement; immutable original and approved quantities remain distinct", () => {
  const s = seed(now),
    c = command({
      requested: [
        { product: 0, requested: 19 },
        { product: 1, requested: 2 },
      ],
      allocations: [{ product: 0, store: 0, quantity: 1 }],
    });
  assert.equal(validateAllocation(s, c), "agreement");
  const blocked = transition(s, c, now);
  assert.equal(blocked.error, "agreement");
  assert.deepEqual(blocked.state, s);
  const result = transition(s, { ...c, agreement: true }, now);
  assert.equal(result.error, undefined);
  assert.deepEqual(result.state.groups![0].approved, [
    { product: 0, requested: 1 },
    { product: 1, requested: 0 },
  ]);
  assert.deepEqual(result.state.groups![0].requested, c.requested);
  const tampered = {
    ...result.state,
    groups: result.state.groups!.map((g) => ({ ...g, agreement: false })),
  };
  assert.equal(
    transition(
      tampered,
      { kind: "act", actor: agent, id: result.record!.id, action: "confirmed" },
      now,
    ).error,
    "agreement",
  );
  assert.equal(
    transition(
      result.state,
      { kind: "act", actor: agent, id: result.record!.id, action: "confirmed" },
      now,
    ).error,
    undefined,
  );
});
test("allocation validates customer/city, product/request integrity, branch state and integer quantities", () => {
  const s = seed(now);
  for (const c of [
    command({ city: "" }),
    command({
      customer: { name: "", contact: "x", customerId: "", conversation: "" },
    }),
  ])
    assert.equal(transition(s, c, now).error, "customer");
  for (const requested of [
    [],
    [{ product: 0, requested: 0 }],
    [{ product: 0, requested: 1.5 }],
    [
      { product: 0, requested: 2 },
      { product: 0, requested: 2 },
    ],
    [{ product: 999, requested: 1 }],
  ])
    assert.equal(transition(s, command({ requested }), now).error, "request");
  for (const allocations of [
    [],
    [{ product: 0, store: 0, quantity: 0 }],
    [{ product: 0, store: 0, quantity: -1 }],
    [{ product: 0, store: 0, quantity: 1.5 }],
    [{ product: 0, store: 99, quantity: 1 }],
    [{ product: 8, store: 0, quantity: 1 }],
  ])
    assert.equal(
      transition(s, command({ allocations, agreement: true }), now).error,
      "allocation",
    );
  const inactive = {
    ...s,
    owner: {
      ...ownerData(s),
      stores: ownerData(s).stores.map((x) =>
        x.id === 1 ? { ...x, active: false } : x,
      ),
    },
  };
  assert.equal(transition(inactive, command(), now).error, "allocation");
  assert.equal(
    transition(s, command({ actor: staff }), now).error,
    "permission",
  );
});
test("group idempotency survives expiry and repeated submit; another actor cannot reuse its token", () => {
  const s = seed(now),
    c = command(),
    first = transition(s, c, now),
    again = transition(first.state, c, now);
  assert.deepEqual(again.state, first.state);
  assert.equal(
    transition(first.state, { ...c, actor: "agent-omar" }, now).error,
    "permission",
  );
  const expired = transition(first.state, c, now + 7 * HOUR);
  assert.equal(expired.state.groups!.length, 1);
  assert.equal(expired.state.records.filter((r) => r.groupId).length, 3);
  assert.ok(
    expired.state.records
      .filter((r) => r.groupId)
      .every((r) => r.status === "Expired"),
  );
});
test("branch operators act only on their own portions; staff cannot confirm/extend; central Lead/Agent retain access", () => {
  let { s } = allocated();
  const own = s.records.find((r) => r.groupId && r.draft.store === 0)!,
    other = s.records.find((r) => r.groupId && r.draft.store === 1)!;
  for (const actor of [manager, staff])
    assert.equal(
      transition(
        s,
        {
          kind: "act",
          actor,
          id: other.id,
          action: "cancelled",
          reason: "Attempt",
        },
        now,
      ).error,
      "permission",
    );
  for (const action of ["confirmed", "extended"] as const)
    assert.equal(
      transition(
        s,
        { kind: "act", actor: staff, id: own.id, action, reason: "x" },
        now,
      ).error,
      "permission",
    );
  assert.equal(
    transition(
      s,
      { kind: "act", actor: manager, id: own.id, action: "sent" },
      now,
    ).error,
    "transition",
  );
  s = transition(
    s,
    { kind: "act", actor: manager, id: own.id, action: "confirmed" },
    now,
  ).state;
  s = transition(
    s,
    { kind: "act", actor: staff, id: own.id, action: "preparing" },
    now,
  ).state;
  s = transition(
    s,
    { kind: "act", actor: staff, id: own.id, action: "sent" },
    now,
  ).state;
  assert.equal(s.records.find((r) => r.id === own.id)?.status, "Sent");
  assert.equal(
    transition(
      s,
      { kind: "act", actor: "lead-dalia", id: other.id, action: "confirmed" },
      now,
    ).error,
    undefined,
  );
  assert.equal(
    transition(
      s,
      { kind: "act", actor: "agent-omar", id: other.id, action: "confirmed" },
      now,
    ).error,
    "permission",
  );
  assert.equal(aggregateStatus(s.records.filter((r) => r.groupId)), "Mixed");
});
test("future-only duration and +6h extension rules apply to allocated lines; confirmed portions never auto-expire", () => {
  const old = allocated(),
    before = old.s.records.map((r) => r.expires);
  const setting = transition(
    old.s,
    {
      kind: "owner",
      actor: owner,
      action: "settings",
      token: "duration",
      reason: "Policy",
      duration: 10,
      notifications: false,
    },
    now,
  ).state;
  assert.deepEqual(
    setting.records.map((r) => r.expires),
    before,
  );
  const result = transition(
    setting,
    command({
      requested: [{ product: 0, requested: 1 }],
      allocations: [{ product: 0, store: 2, quantity: 1 }],
    }),
    now,
  );
  assert.equal(result.record?.expires, now + 10 * HOUR);
  const extended = transition(
    result.state,
    {
      kind: "act",
      actor: agent,
      id: result.record!.id,
      action: "extended",
      reason: "Customer",
    },
    now,
  );
  assert.equal(extended.record?.expires, now + 16 * HOUR);
  const confirmed = transition(
    extended.state,
    { kind: "act", actor: agent, id: result.record!.id, action: "confirmed" },
    now,
  );
  assert.equal(
    reconcile(confirmed.state, now + 48 * HOUR).records.find(
      (r) => r.id === result.record!.id,
    )?.status,
    "Confirmed",
  );
});
test("shortage correction preserves other branches and keep/cancel releases only the selected line once", () => {
  const { s } = allocated(),
    r = s.records.find(
      (r) => r.groupId && r.draft.store === 1 && r.draft.product === 0,
    )!,
    i = inventoryFor(s).find((i) => i.product === 0 && i.store === 1)!;
  const c: OwnerCommand = {
    kind: "owner",
    actor: "branch-manager-1",
    token: "physical",
    reason: "Counted zero",
    action: "movement",
    store: 1,
    product: 0,
    movement: "correction",
    quantity: 0,
    expected: i.available + i.reserved,
  };
  const corrected = transition(s, c, now);
  assert.equal(corrected.error, undefined);
  assert.deepEqual(
    inventoryFor(corrected.state).filter((i) => i.store !== 1),
    inventoryFor(s).filter((i) => i.store !== 1),
  );
  const kept = transition(
    corrected.state,
    {
      kind: "owner",
      actor: "branch-staff-1",
      token: "keep",
      reason: "Waiting for stock",
      action: "keep",
      id: r.id,
    },
    now,
  );
  assert.equal(kept.error, undefined);
  assert.equal(
    inventoryFor(kept.state).find((i) => i.store === 1 && i.product === 0)
      ?.available,
    -2,
  );
  const cancelled = transition(
    kept.state,
    {
      kind: "act",
      actor: "branch-staff-1",
      id: r.id,
      action: "cancelled",
      reason: "Cannot fulfill",
    },
    now,
  );
  assert.equal(
    inventoryFor(cancelled.state).find((i) => i.store === 1 && i.product === 0)
      ?.available,
    0,
  );
  const repeat = transition(
    cancelled.state,
    {
      kind: "act",
      actor: "branch-staff-1",
      id: r.id,
      action: "cancelled",
      reason: "Repeat",
    },
    now,
  );
  assert.equal(repeat.error, "transition");
  assert.equal(
    repeat.state.activities.filter(
      (e) => e.ref === r.id && e.action === "cancelled",
    ).length,
    1,
  );
  assert.equal(
    ownerData(transition(repeat.state, c, now).state).movements.length,
    1,
  );
});
test("company revenue sums only Sent lines and reconciles all branch totals; multi-branch order counts once", () => {
  let { s, group } = allocated();
  const lines = s.records.filter((r) => r.groupId === group.id);
  assert.deepEqual(orderTotals(lines), { orders: 1, lines: 3, revenue: 0 });
  for (const line of lines.slice(0, 2))
    for (const action of ["confirmed", "preparing", "sent"] as const)
      s = transition(
        s,
        { kind: "act", actor: owner, id: line.id, action },
        now,
      ).state;
  const updated = s.records.filter((r) => r.groupId === group.id),
    total = orderTotals(updated);
  assert.equal(total.orders, 1);
  assert.equal(
    total.revenue,
    lines.slice(0, 2).reduce((n, r) => n + r.total, 0),
  );
  assert.equal(
    [0, 1, 2, 3].reduce(
      (n, store) =>
        n + orderTotals(updated.filter((r) => r.draft.store === store)).revenue,
      0,
    ),
    total.revenue,
  );
  assert.deepEqual(orderStatuses(updated), [{ id: group.id, status: "Mixed" }]);
  const rows = updated.map((r) => ({
    time: r.changed,
    store: r.draft.store,
    product: r.draft.product,
    user: r.actorId,
    status: r.status,
    id: r.id,
    order: r.groupId,
    total: r.total,
  }));
  const filtered = filterReportRows(
    rows,
    {
      store: "2",
      product: "",
      category: "",
      user: "",
      role: "",
      status: "Sent",
      from: "",
      to: "",
    },
    s,
  );
  assert.equal(filtered.length, 1);
  assert.ok(
    csvText(
      ["Order", "Line", "Value"],
      filtered.map((r) => [r.order, r.id, r.total]),
    ).includes(group.id),
  );
});
test("mock nearest eligible recommendation is advisory, uses availability, handles unknown/manual areas", () => {
  const s = seed(now),
    copy = structuredClone(s);
  assert.deepEqual(mockDistances("رام الله"), [3, 52, 38, 22]);
  assert.equal(mockDistances("Unlisted village"), null);
  const rows = recommendBranches(s, "Nablus", [{ product: 0, requested: 1 }]);
  assert.equal(rows.find((r) => r.eligible)?.store, 1);
  assert.equal(
    recommendBranches(s, "Nablus", [{ product: 0, requested: 999 }]).some(
      (r) => r.eligible,
    ),
    false,
  );
  assert.deepEqual(s, copy);
  assert.equal(
    transition(s, command({ city: "Unlisted village" }), now).error,
    undefined,
  );
});

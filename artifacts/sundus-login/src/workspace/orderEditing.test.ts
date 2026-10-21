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
import { proposeAllocations, type AllocationCommand } from "./allocations";
import {
  canEditOrder,
  editVersion,
  orderLines,
  editableLines,
  sumRequests,
  type EditOrderCommand,
} from "./orderEditing";
import { scopedState, orderTotals } from "./branches";
import { ownerData } from "./ownerLogic";
const now = 1750000000000;
let serial = 0;
function setup(mode: "Reserved" | "Confirmed" | "Preparing" = "Reserved") {
  const c: AllocationCommand = {
    kind: "allocate",
    mode: mode === "Reserved" ? "Reserved" : "Confirmed",
    actor: "agent-lina",
    token: `source-${serial++}`,
    city: "Ramallah",
    customer: {
      name: "Rana",
      contact: "rana@example.invalid",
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
  };
  let s = transition(seed(now), c, now).state;
  const id = s.groups![0].id;
  if (mode === "Preparing")
    for (const r of orderLines(s, id))
      s = transition(
        s,
        { kind: "act", id: r.id, actor: c.actor, action: "preparing" },
        now,
      ).state;
  return { s, id };
}
function edit(
  s: State,
  id: string,
  actor = "agent-lina",
  scope?: number,
): EditOrderCommand {
  const lines = editableLines(s, id, actor, scope);
  return {
    kind: "editOrder",
    id,
    actor,
    scope,
    token: `edit-${serial++}`,
    version: editVersion(s, id, actor, scope),
    city: "Ramallah",
    customer: {
      name: "Rana",
      contact: "rana@example.invalid",
      customerId: "",
      conversation: "",
    },
    requested: sumRequests(lines),
    allocations: lines.map((r) => ({
      product: r.draft.product,
      store: r.draft.store,
      quantity: Number(r.draft.qty),
    })),
    agreement: false,
  };
}
for (const status of ["Reserved", "Confirmed", "Preparing"] as const) {
  test(`${status}: whole-order add/remove/quantity edit replaces holds atomically, keeps history and expiry`, () => {
    const { s, id } = setup(status),
      c = edit(s, id),
      before = structuredClone(s);
    c.requested = [
      { product: 0, requested: 2 },
      { product: 2, requested: 1 },
    ];
    c.allocations = [
      { product: 0, store: 0, quantity: 2 },
      { product: 2, store: 0, quantity: 1 },
    ];
    c.agreement = true;
    const result = transition(s, c, now + 1000);
    assert.equal(result.error, undefined);
    assert.deepEqual(s, before);
    const rows = orderLines(result.state, id);
    assert.equal(rows.length, 2);
    assert.ok(
      rows.every(
        (r) => r.status === (status === "Reserved" ? "Reserved" : "Confirmed"),
      ),
    );
    assert.ok(rows.every((r) => r.expires === now + 6 * HOUR));
    assert.equal(orderTotals(rows).orders, 1);
    assert.equal(orderTotals(rows).revenue, 0);
    const group = result.state.groups!.find((g) => g.id === id)!;
    assert.deepEqual(group.requested, s.groups![0].requested);
    assert.deepEqual(group.originalApproval!.approved, s.groups![0].approved);
    assert.equal(group.edits!.length, 1);
    assert.equal(group.edits![0].before.length, 3);
    assert.equal(group.edits![0].after.length, 2);
    for (const [product, store, delta] of [
      [0, 0, -1],
      [0, 1, 2],
      [1, 1, 2],
      [2, 0, -1],
    ]) {
      const get = (state: State) =>
        inventoryFor(state).find(
          (i) => i.product === product && i.store === store,
        )!;
      assert.equal(get(result.state).available, get(s).available + delta);
      assert.equal(get(result.state).reserved, get(s).reserved - delta);
    }
    assert.deepEqual(
      transition(result.state, c, now + 1000).state,
      result.state,
    );
    const afterClock = reconcile(result.state, now + 7 * HOUR);
    assert.ok(
      orderLines(afterClock, id).every(
        (r) => r.status === (status === "Reserved" ? "Expired" : "Confirmed"),
      ),
    );
    assert.deepEqual(reconcile(afterClock, now + 8 * HOUR), afterClock);
  });
}
test("Confirmed/Preparing quantity edits require renewed approval, unchanged allocations preserve preparation", () => {
  for (const status of ["Confirmed", "Preparing"] as const) {
    const { s, id } = setup(status),
      c = edit(s, id);
    c.requested[0].requested = 2;
    c.allocations[1].quantity = 1;
    assert.equal(transition(s, c, now).error, "agreement");
    assert.deepEqual(transition(s, c, now).state, s);
    const unchanged = transition(s, edit(s, id), now);
    assert.equal(unchanged.error, undefined);
    assert.ok(
      orderLines(unchanged.state, id).every((r) => r.status === status),
    );
    c.agreement = true;
    assert.equal(transition(s, c, now).error, undefined);
  }
});
test("Edits credit own holds but cannot steal other reservations; malformed and stale edits roll back", () => {
  const { s, id } = setup(),
    c = edit(s, id);
  assert.equal(transition(s, c, now).error, undefined);
  const huge = {
    ...c,
    requested: [{ product: 0, requested: 999 }],
    allocations: [{ product: 0, store: 0, quantity: 999 }],
  };
  assert.equal(transition(s, huge, now).error, "stock");
  assert.deepEqual(transition(s, huge, now).state, s);
  for (const allocations of [
    [{ product: 0, store: 0, quantity: -1 }],
    [{ product: 0, store: 99, quantity: 1 }],
    [],
  ]) {
    assert.deepEqual(transition(s, { ...c, allocations }, now).state, s);
    assert.ok(transition(s, { ...c, allocations }, now).error);
  }
  const saved = transition(s, { ...c, agreement: true }, now).state;
  const stale = transition(saved, { ...c, token: "stale-other" }, now);
  assert.equal(stale.error, "stale");
  assert.deepEqual(stale.state, saved);
  const acted = transition(
    s,
    {
      kind: "act",
      id: orderLines(s, id)[0].id,
      actor: "agent-lina",
      action: "extended",
      reason: "More time",
    },
    now,
  ).state;
  assert.equal(transition(acted, c, now).error, "stale");
});
test("Any terminal portion blocks the whole group, including hidden other-branch terminals", () => {
  for (const status of ["Sent", "Cancelled", "Expired"] as const) {
    const { s, id } = setup(),
      rows = orderLines(s, id),
      terminal = {
        ...s,
        records: s.records.map((r) =>
          r.id === rows[1].id ? { ...r, status } : r,
        ),
      };
    for (const actor of [
      "agent-lina",
      "lead-dalia",
      "owner-salma",
      "store-hala",
    ]) {
      assert.equal(
        canEditOrder(
          terminal,
          id,
          actor,
          actor === "store-hala" ? 0 : undefined,
        ),
        false,
      );
      assert.equal(
        transition(
          terminal,
          edit(terminal, id, actor, actor === "store-hala" ? 0 : undefined),
          now,
        ).error,
        "permission",
      );
    }
    assert.equal(
      canEditOrder(scopedState(terminal, "store-hala"), id, "store-hala", 0),
      false,
    );
  }
});
test("Role guards preserve Agent ownership, Lead team access, Owner and branch-manager scope; staff cannot edit", () => {
  const { s, id } = setup();
  for (const actor of ["agent-omar", "store-sami", "store-manager-2"]) {
    assert.equal(transition(s, edit(s, id, actor), now).error, "permission");
  }
  for (const actor of ["agent-lina", "lead-dalia", "owner-salma"]) {
    assert.equal(transition(s, edit(s, id, actor), now).error, undefined);
  }
  const branch = scopedState(s, "store-hala"),
    c = edit(branch, id, "store-hala", 0),
    others = orderLines(s, id).filter((r) => r.draft.store !== 0);
  c.requested = [{ product: 0, requested: 2 }];
  c.allocations = [{ product: 0, store: 0, quantity: 2 }];
  const saved = transition(s, c, now);
  assert.equal(saved.error, undefined);
  assert.deepEqual(
    orderLines(saved.state, id).filter((r) => r.draft.store !== 0),
    others,
  );
  assert.equal(
    scopedState(saved.state, "store-hala").groups![0].edits,
    undefined,
  );
  assert.equal(
    scopedState(saved.state, "store-hala").groups![0].originalApproval,
    undefined,
  );
  const cross = { ...c, allocations: [{ product: 0, store: 1, quantity: 2 }] };
  assert.equal(transition(s, cross, now).error, "permission");
  assert.deepEqual(transition(s, cross, now).state, s);
});
test("Legacy single-line edits migrate to the same order identifier and preserve expiry; cancellation releases once", () => {
  const s = seed(now),
    r = s.records.find(
      (r) => r.status === "Reserved" && r.actorId === "agent-lina",
    )!;
  const c = edit(s, r.id),
    result = transition(s, c, now);
  assert.equal(result.error, undefined);
  const line = orderLines(result.state, r.id)[0];
  assert.equal(line.expires, r.expires);
  assert.equal(line.groupId, r.id);
  const action = {
    kind: "act" as const,
    actor: "agent-lina",
    id: line.id,
    action: "cancelled" as const,
    reason: "Changed plans",
  };
  const cancelled = transition(result.state, action, now);
  const balance = (state: State) =>
    inventoryFor(state).find(
      (i) => i.product === line.draft.product && i.store === line.draft.store,
    )!;
  assert.equal(
    balance(cancelled.state).available,
    balance(result.state).available + Number(line.draft.qty),
  );
  assert.deepEqual(
    transition(cancelled.state, action, now).state,
    cancelled.state,
  );
});
test("Nearest proposal considers full cart, then nearby-first split, shortage and unknown locations", () => {
  let s = seed(now);
  s = {
    ...s,
    records: [],
    baseline: s.baseline.map((i) => ({
      ...i,
      available:
        i.product < 2
          ? i.store === 0
            ? 1
            : i.store === 3
              ? 4
              : 2
          : i.available,
      reserved: 0,
    })),
  };
  const requested = [
    { product: 0, requested: 3 },
    { product: 1, requested: 3 },
  ];
  const full = proposeAllocations(s, "Ramallah", requested);
  assert.ok(full.known);
  assert.ok(full.allocations.every((a) => a.store === 3));
  assert.equal(full.shortages.length, 0);
  const split = proposeAllocations(s, "Ramallah", [
    { product: 0, requested: 7 },
  ]);
  assert.deepEqual(
    split.allocations.map((a) => [a.store, a.quantity]),
    [
      [0, 1],
      [3, 4],
      [2, 2],
    ],
  );
  const partial = proposeAllocations(s, "Ramallah", [
    { product: 0, requested: 12 },
  ]);
  assert.equal(partial.shortages[0].requested, 3);
  assert.equal(
    partial.allocations.reduce((n, a) => n + a.quantity, 0),
    9,
  );
  assert.equal(proposeAllocations(s, "Unknown area", requested).known, false);
  assert.deepEqual(
    proposeAllocations(s, "Unknown area", requested).allocations,
    [],
  );
  assert.ok(
    proposeAllocations(s, "Ramallah", requested, 0).allocations.every(
      (a) => a.store === 0,
    ),
  );
  for (const mode of ["Reserved", "Confirmed"] as const) {
    const c: AllocationCommand = {
      kind: "allocate",
      mode,
      actor: "agent-lina",
      token: `proposal-${mode}`,
      city: "Ramallah",
      customer: {
        name: "Rana",
        contact: "demo@example.invalid",
        customerId: "",
        conversation: "",
      },
      requested: [{ product: 0, requested: 12 }],
      allocations: partial.allocations,
      agreement: false,
    };
    assert.equal(transition(s, c, now).error, "agreement");
    const approved = transition(s, { ...c, agreement: true }, now);
    assert.equal(approved.error, undefined);
    assert.equal(approved.state.groups![0].requested[0].requested, 12);
    assert.equal(approved.state.groups![0].approved[0].requested, 9);
  }
});
test("Editing credits sold-out own holds without borrowing another order; retained prices and preparation clocks stay intact", () => {
  const { s, id } = setup("Preparing"),
    d = ownerData(s);
  const tight = {
    ...s,
    owner: {
      ...d,
      products: d.products.map((p) => ({ ...p, price: p.price + 17 })),
    },
    baseline: s.baseline.map((i) =>
      i.product === 0 && i.store === 1 ? { ...i, available: 2 } : i,
    ),
  };
  assert.equal(
    inventoryFor(tight).find((i) => i.product === 0 && i.store === 1)!
      .available,
    0,
  );
  const result = transition(tight, edit(tight, id), now + HOUR);
  assert.equal(result.error, undefined);
  for (const r of orderLines(s, id)) {
    const updated = orderLines(result.state, id).find((a) => a.id === r.id)!;
    assert.equal(updated.total, r.total);
    assert.equal(updated.changed, r.changed);
  }
  const huge = edit(tight, id);
  huge.allocations[1].quantity = 3;
  huge.requested[0].requested = 4;
  huge.agreement = true;
  assert.equal(transition(tight, huge, now).error, "stock");
  assert.deepEqual(transition(tight, huge, now).state, tight);
});

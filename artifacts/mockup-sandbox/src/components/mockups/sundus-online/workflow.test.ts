import { test } from "node:test";
import assert from "node:assert/strict";
import {
  actors,
  HOUR,
  seed,
  transition,
  inventoryFor,
  reconcile,
  type State,
  type Action,
} from "./workflow";
import { initialInventory, type Draft, type Status } from "./data";

const now = 1750000000000;
const agent = actors[0].id,
  other = actors[1].id,
  lead = actors[2].id;
const draft: Draft = {
  product: 0,
  store: 0,
  qty: "2",
  customerId: "",
  name: "Test customer",
  contact: "fiction@example.invalid",
  conversation: "",
};
const empty = (): State => ({
  baseline: initialInventory().map((i) => ({ ...i, reserved: 0 })),
  records: [],
  activities: [],
});
const create = () =>
  transition(
    empty(),
    { kind: "create", actor: agent, draft, token: "test" },
    now,
  ).state;
const act = (
  state: State,
  action: Exclude<Action, "created" | "expired">,
  time = now,
  reason?: string,
  actor: string = agent,
) =>
  transition(
    state,
    { kind: "act", actor, id: state.records[0].id, action, reason },
    time,
  );

test("creation reserves stock for exactly six hours and attributes stable actor; duplicate is idempotent", () => {
  const state = create(),
    r = state.records[0];
  assert.equal(r.status, "Reserved");
  assert.equal(r.actorId, agent);
  assert.equal(r.expires, now + 6 * HOUR);
  assert.equal(inventoryFor(state)[0].available, 4);
  assert.equal(inventoryFor(state)[0].reserved, 2);
  assert.equal(
    transition(
      state,
      { kind: "create", actor: agent, draft, token: "test" },
      now,
    ).state.records.length,
    1,
  );
  assert.equal(state.activities[0].action, "created");
});
test("entire transition matrix, including terminals and invalid transitions", () => {
  const valid: Record<Status, string[]> = {
    Reserved: ["confirmed", "extended", "cancelled"],
    Confirmed: ["preparing", "cancelled"],
    Preparing: ["sent", "cancelled"],
    Sent: [],
    Cancelled: [],
    Expired: [],
  };
  for (const status of Object.keys(valid) as Status[]) {
    const state = create();
    state.records[0] = { ...state.records[0], status };
    for (const action of [
      "confirmed",
      "extended",
      "cancelled",
      "preparing",
      "sent",
    ] as const) {
      assert.equal(
        !act(state, action, now, "valid reason").error,
        valid[status].includes(action),
        `${status} → ${action}`,
      );
    }
  }
});
test("permissions enforced centrally for every action and invalid actors", () => {
  for (const action of [
    "confirmed",
    "extended",
    "cancelled",
    "preparing",
    "sent",
  ] as const) {
    assert.equal(
      act(create(), action, now, "reason", other).error,
      "permission",
    );
    assert.equal(
      act(create(), action, now, "reason", "unknown").error,
      "permission",
    );
  }
  assert.equal(
    act(create(), "extended", now, "lead intervention", lead).error,
    undefined,
  );
  assert.equal(
    act(create(), "cancelled", now, "lead intervention", lead).error,
    undefined,
  );
  assert.equal(
    transition(
      empty(),
      { kind: "create", actor: "unknown", draft, token: "x" },
      now,
    ).error,
    "permission",
  );
});
test("extension uses existing expiry +6h, trims reason, blank reasons rejected", () => {
  const state = create();
  for (const action of ["extended", "cancelled"] as const)
    assert.equal(act(state, action, now, " \n ").error, "reason");
  const result = act(state, "extended", now + 2 * HOUR, "  customer request  ");
  assert.equal(result.record?.expires, now + 12 * HOUR);
  assert.equal(result.state.activities.at(-1)?.reason, "customer request");
  assert.equal(
    act(result.state, "extended", now + 3 * HOUR, "again").record?.expires,
    now + 18 * HOUR,
  );
});
test("actions reconcile elapsed holds first; expiry and cancellation release exactly once", () => {
  for (const action of ["confirmed", "extended", "cancelled"] as const) {
    const result = act(create(), action, now + 6 * HOUR, "reason");
    assert.equal(result.error, "transition");
    assert.equal(result.state.records[0].status, "Expired");
    const again = reconcile(result.state, now + 20 * HOUR);
    assert.equal(
      again.activities.filter((e) => e.action === "expired").length,
      1,
    );
    assert.equal(inventoryFor(again)[0].available, 6);
  }
  const cancelled = act(create(), "cancelled", now, "Changed mind").state;
  const repeat = act(cancelled, "cancelled", now + 20 * HOUR, "Again");
  assert.equal(repeat.error, "transition");
  assert.equal(inventoryFor(repeat.state)[0].available, 6);
  assert.equal(
    repeat.state.activities.filter((e) => e.action === "cancelled").length,
    1,
  );
});
test("confirmation survives clock; preparing → sent consumes rather than releases stock", () => {
  let state = act(create(), "confirmed").state;
  state = reconcile(state, now + 30 * HOUR);
  assert.equal(state.records[0].status, "Confirmed");
  assert.equal(inventoryFor(state)[0].available, 4);
  state = act(state, "preparing", now + 31 * HOUR).state;
  assert.equal(inventoryFor(state)[0].reserved, 2);
  state = act(state, "sent", now + 32 * HOUR).state;
  assert.equal(inventoryFor(state)[0].available, 4);
  assert.equal(inventoryFor(state)[0].reserved, 0);
  assert.deepEqual(
    state.activities.map((e) => e.action),
    ["created", "confirmed", "preparing", "sent"],
  );
  assert.ok(
    state.activities.every(
      (e) => e.ref === state.records[0].id && e.user === agent,
    ),
  );
});
test("all seeded statuses, actors, seven event kinds and inventory reconcile", () => {
  const state = seed(now);
  assert.deepEqual(
    new Set(state.records.map((r) => r.status)),
    new Set([
      "Reserved",
      "Confirmed",
      "Preparing",
      "Sent",
      "Cancelled",
      "Expired",
    ]),
  );
  assert.equal(new Set(state.records.map((r) => r.actorId)).size, 3);
  assert.equal(new Set(state.activities.map((e) => e.action)).size, 7);
  for (const item of inventoryFor(state)) {
    const rs = state.records.filter(
      (r) => r.draft.product === item.product && r.draft.store === item.store,
    );
    const active = rs
      .filter((r) => !["Cancelled", "Expired"].includes(r.status))
      .reduce((n, r) => n + Number(r.draft.qty), 0);
    assert.equal(
      item.available,
      state.baseline.find(
        (b) => b.product === item.product && b.store === item.store,
      )!.available - active,
    );
    assert.ok(item.available >= 0);
  }
  const expired = reconcile(state, now + 48 * HOUR);
  assert.deepEqual(reconcile(expired, now + 72 * HOUR), expired);
});

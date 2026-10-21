import { test } from "node:test";
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup as renderMarkup } from "react-dom/server";
import { CatalogContext } from "./CatalogContext";
import { ownerData } from "./ownerLogic";
import {
  OrderCards,
  OrderDetailSections,
  approvalMissing,
} from "./OrderPresentation";
import {
  OrderEditControl,
  OrderRowActions,
  editSnapshot,
} from "./OrderEditControl";
import { cancellableLines } from "./OrderCancelControl";
import { actionReasonMissing } from "./actionGates";
import { ReviewDialog } from "./OwnerUI";
import { readFileSync } from "node:fs";
import { AllocateOrder } from "./AllocateOrder";
import { seed, transition, inventoryFor } from "./workflow";
import { orderKey, uniqueOrderCount, scopedState } from "./branches";
import { sumRequests, creditedState } from "./orderEditing";
// The standalone tsx test loader uses classic JSX; Vite uses its React plugin.
(globalThis as typeof globalThis & { React: typeof React }).React = React;
const now = 1750000000000;
const initial = seed(now);
const result = transition(
  initial,
  {
    kind: "allocate",
    actor: "agent-lina",
    token: "presentation",
    city: "Ramallah",
    customer: {
      name: "Rana",
      contact: "rana@example.invalid",
      customerId: "",
      conversation: "",
    },
    requested: [{ product: 0, requested: 3 }],
    allocations: [
      { product: 0, store: 0, quantity: 1 },
      { product: 0, store: 1, quantity: 2 },
    ],
    agreement: false,
  },
  now,
);
const state = result.state,
  group = state.groups![0],
  groupLines = state.records.filter((r) => r.groupId === group.id);
const t = (en: string, _ar: string) => en;
const renderToStaticMarkup = (node: React.ReactNode) => renderMarkup(
  createElement(CatalogContext.Provider, { value: ownerData(state) }, node),
);
const common = {
  state,
  actor: "agent-lina",
  t,
  ar: false,
  now,
  offline: false,
  run: async () => ({ state }),
};
test("Presentation renders one compact parent card per order, including legacy records, without product tables", () => {
  const html = renderToStaticMarkup(
    createElement(OrderCards, {
      records: state.records,
      t,
      ar: false,
      controls: () => null,
      onSelect: () => {},
    }),
  );
  assert.equal(
    (html.match(/class="order-parent-card"/g) ?? []).length,
    uniqueOrderCount(state.records),
  );
  assert.equal((html.match(new RegExp(group.id, "g")) ?? []).length, 1);
  assert.ok(html.includes("Rana"));
  assert.ok(html.includes("View details"));
  assert.equal(html.includes("<table"), false);
  assert.equal(html.includes("rana@example.invalid"), false);
});
test("Details expose Customer, Products, Branch allocations and Order status, with per-line selection", () => {
  const html = renderToStaticMarkup(
    createElement(OrderDetailSections, {
      records: groupLines,
      groups: state.groups,
      selected: groupLines[0].id,
      t,
      ar: false,
      controls: () => null,
      onSelect: () => {},
    }),
  );
  for (const heading of [
    "Customer",
    "Products",
    "Branch allocations",
    "Order status",
  ])
    assert.ok(html.includes(heading));
  assert.equal((html.match(/class="allocation-select/g) ?? []).length, 2);
  assert.ok(html.includes("Requested quantities, approvals"));
});
test("Role-specific edit presentation preserves ownership, staff denial and terminal locking", () => {
  const render = (actor: string, s = state) =>
    renderToStaticMarkup(
      createElement(OrderEditControl, {
        ...common,
        state: s,
        actor,
        id: group.id,
      }),
    );
  assert.ok(render("agent-lina").includes("Edit order"));
  assert.ok(render("lead-dalia").includes("Edit order"));
  assert.ok(render("owner-salma").includes("Edit order"));
  assert.equal(render("agent-omar"), "");
  assert.equal(render("store-sami"), "");
  const terminal = {
    ...state,
    records: state.records.map((r) =>
      r.id === groupLines[0].id ? { ...r, status: "Sent" as const } : r,
    ),
  };
  assert.equal(render("owner-salma", terminal), "");
});
test("Confirmation UI guard matches missing-group and missing-partial-approval business guards", () => {
  assert.equal(approvalMissing(groupLines[0], state.groups), false);
  assert.equal(approvalMissing(groupLines[0], []), true);
  const partial = {
    ...group,
    requested: [{ product: 0, requested: 5 }],
    agreement: false,
  };
  assert.equal(approvalMissing(groupLines[0], [partial]), true);
  assert.equal(
    approvalMissing(groupLines[0], [{ ...partial, agreement: true }]),
    false,
  );
  const legacy = state.records.find((r) => !r.groupId)!;
  assert.equal(approvalMissing(legacy, []), false);
  assert.equal(orderKey(legacy), legacy.id);
});
test("Cart keeps five numbered stages in DOM order, supports Arabic labels, and creates no stock during render", () => {
  const before = structuredClone(state);
  const html = renderToStaticMarkup(
    createElement(AllocateOrder, {
      ...common,
      scenario: "normal",
      onOrders: () => {},
    }),
  );
  const headings = [
    "Customer &amp; city",
    "Find &amp; add products",
    "Your cart",
    "Recommended branches",
    "Order actions",
  ];
  let previous = -1;
  for (const heading of headings) {
    const pos = html.indexOf(heading);
    assert.ok(pos > previous, heading);
    previous = pos;
  }
  assert.equal((html.match(/class="cart-stage-title"/g) ?? []).length, 5);
  const arabic = renderToStaticMarkup(
    createElement(OrderCards, {
      records: groupLines,
      t: (_en, ar) => ar,
      ar: true,
      controls: () => null,
      onSelect: () => {},
    }),
  );
  assert.ok(arabic.includes("عرض التفاصيل"));
  assert.ok(arabic.includes("محجوز"));
  assert.deepEqual(state, before);
});
test("Editing a previously reduced Reserved order exposes the missing approval checkbox even when the current cart is fully allocated", () => {
  const missing = {
    ...state,
    groups: [
      { ...group, requested: [{ product: 0, requested: 5 }], agreement: false },
    ],
  };
  const html = renderToStaticMarkup(
    createElement(AllocateOrder, {
      ...common,
      state: missing,
      scenario: "normal",
      onOrders: () => {},
      edit: {
        id: group.id,
        version: "ui-snapshot",
        lines: groupLines,
        requested: sumRequests(groupLines),
      },
    }),
  );
  assert.ok(html.includes('type="checkbox"'));
  assert.ok(html.includes("cannot be confirmed until customer approval"));
  assert.ok(html.includes("Save changes"));
});
test("Create actions are direct, with no review dialog; editing shows Save instead of creation actions", () => {
  const create = renderToStaticMarkup(
    createElement(AllocateOrder, {
      ...common,
      scenario: "normal",
      onOrders: () => {},
    }),
  );
  assert.ok(create.includes("Reserve for customer"));
  assert.ok(create.includes("Confirm order for preparation"));
  assert.equal(create.includes("<dialog"), false);
  assert.equal(create.includes("Review entire order"), false);
  const editing = renderToStaticMarkup(
    createElement(AllocateOrder, {
      ...common,
      edit: editSnapshot(common, state, group.id),
      scenario: "normal",
      onOrders: () => {},
    }),
  );
  assert.ok(editing.includes("Save changes"));
  assert.equal(editing.includes("<dialog"), false);
  assert.equal(editing.includes("Confirm order for preparation"), false);
});
test("UI cancellation options match existing canonical permission/status guards, including branch staff and scope", () => {
  for (const member of state.members!.filter((m) => m.status === "active")) {
    const visible = cancellableLines(state, group.id, member.id, now).map(
      (r) => r.id,
    );
    const permitted = groupLines
      .filter(
        (r) =>
          !transition(
            state,
            {
              kind: "act",
              actor: member.id,
              id: r.id,
              action: "cancelled",
              reason: "Customer requested cancellation",
            },
            now,
          ).error,
      )
      .map((r) => r.id);
    assert.deepEqual(visible, permitted, member.id);
  }
  const branch = scopedState(state, "store-sami");
  assert.ok(
    cancellableLines(branch, group.id, "store-sami", now).every(
      (r) => r.draft.store === 0,
    ),
  );
  const row = renderToStaticMarkup(
    createElement(OrderRowActions, { ...common, id: group.id }),
  );
  assert.ok(row.includes("Edit order"));
  assert.ok(row.includes("Cancel"));
  const staff = renderToStaticMarkup(
    createElement(OrderRowActions, {
      ...common,
      state: branch,
      scope: 0,
      actor: "store-sami",
      id: group.id,
    }),
  );
  assert.ok(staff.includes("Cancel"));
  assert.equal(staff.includes("Edit order"), false);
});
test("After saving, the refreshed editor snapshot supports a second atomic edit without closing/reopening", () => {
  const first = editSnapshot(common, state, group.id);
  const command = {
    kind: "editOrder" as const,
    id: group.id,
    actor: common.actor,
    token: "workspace-save-1",
    version: first.version,
    city: "Ramallah",
    customer: { ...groupLines[0].draft },
    requested: [{ product: 0, requested: 4 }],
    allocations: [
      { product: 0, store: 0, quantity: 2 },
      { product: 0, store: 1, quantity: 2 },
    ],
    agreement: false,
  };
  const saved = transition(state, command, now);
  assert.equal(saved.error, undefined);
  const current = editSnapshot(common, saved.state, group.id);
  assert.notEqual(current.version, first.version);
  assert.equal(
    current.lines.reduce((n, r) => n + Number(r.draft.qty), 0),
    4,
  );
  const again = transition(
    saved.state,
    {
      ...command,
      token: "workspace-save-2",
      version: current.version,
      requested: [{ product: 0, requested: 3 }],
      allocations: [
        { product: 0, store: 0, quantity: 1 },
        { product: 0, store: 1, quantity: 2 },
      ],
    },
    now,
  );
  assert.equal(again.error, undefined);
  assert.equal(
    transition(
      saved.state,
      { ...command, token: "workspace-stale", version: first.version },
      now,
    ).error,
    "stale",
  );
});
test("Workspace CSS explicitly centers dialogs and constrains desktop/mobile viewport size", () => {
  const css = readFileSync(new URL("./orders.css", import.meta.url), "utf8");
  assert.match(
    css,
    /dialog\.member-dialog\s*\{[^}]*inset:\s*0;[^}]*margin:\s*auto;/s,
  );
  assert.match(css, /max-height:\s*calc\(100dvh - 40px\)/);
  assert.match(css, /max-width:\s*calc\(100vw - 16px\)/);
});
test("Both reason-required actions reject blank/whitespace without blocking optional-reason actions", () => {
  for (const action of ["extended", "cancelled"]) {
    for (const reason of ["", " ", "\n\t"])
      assert.equal(actionReasonMissing(action, reason), true);
    assert.equal(
      actionReasonMissing(action, "  Customer requested this  "),
      false,
    );
    assert.equal(actionReasonMissing(action, "  طلب الزبون  "), false);
  }
  for (const action of ["confirmed", "preparing", "sent"])
    assert.equal(actionReasonMissing(action, ""), false);
  const source = readFileSync(
    new URL("./Team.tsx", import.meta.url),
    "utf8",
  ).split("const act =")[1];
  const gateIndex = source.indexOf("actionReasonMissing(action, reason)");
  assert.ok(
    gateIndex >= 0 && gateIndex < source.indexOf("window.confirm("),
    "reason preflight must precede native confirmation",
  );
  const owner = readFileSync(
    new URL("./OwnerOrders.tsx", import.meta.url),
    "utf8",
  );
  assert.match(
    owner,
    /if \(actionReasonMissing\(key, reason\)\) return;\s*setAction/,
  );
});
test("Owner review cannot advance to confirmation with a missing trimmed reason", () => {
  for (const reason of ["", " \t ", "Customer changed plans"]) {
    let saves = 0;
    const html = renderToStaticMarkup(
      createElement(ReviewDialog, {
        title: "Cancel reservation",
        t: common.t,
        offline: false,
        onClose: () => {},
        onSave: () => {
          saves++;
          return undefined;
        },
        validationError: actionReasonMissing("cancelled", reason)
          ? "reason"
          : undefined,
        children: createElement("p", null, reason),
        review: createElement("p", null, "Confirm cancellation"),
      }),
    );
    assert.equal(
      /<button class="primary" disabled=""/.test(html),
      !reason.trim(),
    );
    assert.equal(saves, 0);
  }
});
test("Editor shows real stock alongside credited edit capacity across successive quantity saves", () => {
  let current = state;
  let previousAvailable: number | undefined, capacity: number | undefined;
  for (const quantity of [1, 2, 3]) {
    const snapshot = editSnapshot(common, current, group.id);
    const changed = transition(
      current,
      {
        kind: "editOrder",
        id: group.id,
        actor: common.actor,
        token: `stock-readout-${quantity}`,
        version: snapshot.version,
        city: "Ramallah",
        customer: { ...groupLines[0].draft },
        requested: [{ product: 0, requested: quantity + 2 }],
        allocations: [
          { product: 0, store: 0, quantity },
          { product: 0, store: 1, quantity: 2 },
        ],
        agreement: false,
      },
      now,
    );
    assert.equal(changed.error, undefined);
    current = changed.state;
    const actual = inventoryFor(current).find(
      (i) => i.product === 0 && i.store === 0,
    )!;
    const reusable = inventoryFor(
      creditedState(current, group.id, common.actor),
    ).find((i) => i.product === 0 && i.store === 0)!;
    if (previousAvailable !== undefined)
      assert.equal(actual.available, previousAvailable - 1);
    if (capacity !== undefined) assert.equal(reusable.available, capacity);
    previousAvailable = actual.available;
    capacity = reusable.available;
    const html = renderToStaticMarkup(
      createElement(AllocateOrder, {
        ...common,
        state: current,
        edit: editSnapshot(common, current, group.id),
        scenario: "normal",
        onOrders: () => {},
      }),
    );
    assert.ok(html.includes("Current available / reserved"));
    assert.ok(html.includes(`${actual.available} / ${actual.reserved}`));
    assert.ok(
      html.includes("Available for this edit · includes reusable holds"),
    );
    assert.ok(html.includes("it is not free stock"));
  }
});

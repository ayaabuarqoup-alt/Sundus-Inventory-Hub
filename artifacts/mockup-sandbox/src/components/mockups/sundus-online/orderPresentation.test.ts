import { test } from "node:test";
import assert from "node:assert/strict";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  OrderCards,
  OrderDetailSections,
  approvalMissing,
} from "./OrderPresentation";
import { OrderEditControl } from "./OrderEditControl";
import { AllocateOrder } from "./AllocateOrder";
import { seed, transition } from "./workflow";
import { orderKey, uniqueOrderCount } from "./branches";
import { sumRequests } from "./orderEditing";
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
const common = {
  state,
  actor: "agent-lina",
  t,
  ar: false,
  now,
  offline: false,
  run: () => ({ state }),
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
    "Summary &amp; review",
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
  assert.ok(html.includes("Review &amp; save changes"));
});
